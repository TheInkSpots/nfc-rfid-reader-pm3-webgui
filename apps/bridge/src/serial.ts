import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  FirmwareBuildInfo,
  FirmwareBuildInfoSchema,
  SerialPortInfo,
  SerialPortInfoSchema,
} from '@pm3/shared';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(__dirname, '../../..');

const PM3_VENDOR_IDS = new Set([0x9ac4, 0x2d2d]);

/**
 * Parses JSON output from PowerShell `Get-CimInstance Win32_PnPEntity` for Windows COM ports.
 */
export function parseWindowsPnPPorts(jsonOutput: string): SerialPortInfo[] {
  const trimmed = jsonOutput.trim();
  if (!trimmed) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return [];
  }

  const rows = Array.isArray(parsed) ? parsed : [parsed];
  const results: SerialPortInfo[] = [];

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as {
      Name?: unknown;
      DeviceID?: unknown;
      Manufacturer?: unknown;
    };
    const name = typeof rec.Name === 'string' ? rec.Name : '';
    const deviceId = typeof rec.DeviceID === 'string' ? rec.DeviceID : '';
    const manufacturer = typeof rec.Manufacturer === 'string' ? rec.Manufacturer : undefined;

    const comMatch = name.match(/\((COM\d+)\)/i) ?? deviceId.match(/\b(COM\d+)\b/i);
    if (!comMatch) continue;
    const portPath = comMatch[1].toUpperCase();

    const vidHex = deviceId.match(/VID_([0-9A-Fa-f]{4})/i)?.[1];
    const pidHex = deviceId.match(/PID_([0-9A-Fa-f]{4})/i)?.[1];
    const vidNum = vidHex ? Number.parseInt(vidHex, 16) : Number.NaN;
    const serialNumber = deviceId.split('\\')[2];
    const productName = name.replace(/\s*\(COM\d+\)\s*$/i, '').trim() || 'USB Serial Device';

    const isProxmark3 =
      (!Number.isNaN(vidNum) && PM3_VENDOR_IDS.has(vidNum)) ||
      name.toLowerCase().includes('proxmark') ||
      (manufacturer?.toLowerCase().includes('proxmark') ?? false) ||
      deviceId.toLowerCase().includes('iceman');

    results.push(
      SerialPortInfoSchema.parse({
        path: portPath,
        vendorName: manufacturer,
        productName,
        serialNumber,
        vendorId: vidHex ? `0x${vidHex.toLowerCase()}` : undefined,
        productId: pidHex ? `0x${pidHex.toLowerCase()}` : undefined,
        isProxmark3,
      })
    );
  }

  return results;
}

/**
 * Discovers serial ports across macOS (/dev/cu.* via `ioreg`), Windows (COM* via CIM),
 * and Linux (/dev/ttyACM* / /dev/ttyUSB*) and flags verified Proxmark3 devices.
 */
export async function discoverSerialPorts(): Promise<SerialPortInfo[]> {
  const byPath = new Map<string, SerialPortInfo>();

  if (process.platform === 'darwin') {
    try {
      const { stdout } = await execFileAsync('ioreg', ['-r', '-c', 'IOUSBHostDevice', '-l'], {
        maxBuffer: 8 * 1024 * 1024,
        timeout: 4000,
      });

      const blocks = stdout.split(/\+-o /);
      for (const block of blocks) {
        const calloutMatch = block.match(/"IOCalloutDevice"\s*=\s*"([^"]+)"/);
        if (!calloutMatch) continue;
        const devPath = calloutMatch[1];
        if (!devPath.startsWith('/dev/cu.')) continue;

        const vendorName = block.match(/"USB Vendor Name"\s*=\s*"([^"]+)"/)?.[1];
        const productName = block.match(/"USB Product Name"\s*=\s*"([^"]+)"/)?.[1];
        const serialNumber = block.match(/"USB Serial Number"\s*=\s*"([^"]+)"/)?.[1];
        const vidNum = Number(block.match(/"idVendor"\s*=\s*(\d+)/)?.[1] ?? NaN);
        const pidNum = Number(block.match(/"idProduct"\s*=\s*(\d+)/)?.[1] ?? NaN);

        const isProxmark3 =
          (vendorName?.toLowerCase().includes('proxmark') ?? false) ||
          (productName?.toLowerCase().includes('proxmark') ?? false) ||
          devPath.toLowerCase().includes('iceman') ||
          (!Number.isNaN(vidNum) && PM3_VENDOR_IDS.has(vidNum));

        byPath.set(
          devPath,
          SerialPortInfoSchema.parse({
            path: devPath,
            vendorName,
            productName,
            serialNumber,
            vendorId: !Number.isNaN(vidNum) ? `0x${vidNum.toString(16).padStart(4, '0')}` : undefined,
            productId: !Number.isNaN(pidNum) ? `0x${pidNum.toString(16).padStart(4, '0')}` : undefined,
            isProxmark3,
          })
        );
      }
    } catch {
      // Fallback to /dev scan below
    }
  } else if (process.platform === 'win32') {
    try {
      const psScript =
        "Get-CimInstance Win32_PnPEntity -Filter \"PNPClass='Ports'\" | Select-Object Name,DeviceID,Manufacturer | ConvertTo-Json -Compress";
      const { stdout } = await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', psScript],
        {
          maxBuffer: 4 * 1024 * 1024,
          timeout: 12000,
          windowsHide: true,
        }
      );
      for (const port of parseWindowsPnPPorts(stdout)) {
        byPath.set(port.path, port);
      }
    } catch (err) {
      console.warn('[bridge] Windows serial port discovery failed:', err instanceof Error ? err.message : err);
    }
  }

  // Fallback glob over /dev for macOS /dev/cu.usbmodem* or Linux /dev/ttyACM*
  if (process.platform !== 'win32') {
    try {
      const devEntries = fs.readdirSync('/dev');
      for (const entry of devEntries) {
        const isMacModem = entry.startsWith('cu.usbmodem') || entry.startsWith('cu.usbserial');
        const isLinuxAcm = entry.startsWith('ttyACM') || entry.startsWith('ttyUSB');
        if (!isMacModem && !isLinuxAcm) continue;

        const fullPath = `/dev/${entry}`;
        if (!byPath.has(fullPath)) {
          const isProxmark3 = entry.toLowerCase().includes('iceman');
          byPath.set(
            fullPath,
            SerialPortInfoSchema.parse({
              path: fullPath,
              productName: isProxmark3 ? 'Proxmark3 (Iceman)' : 'USB Serial Device',
              isProxmark3,
            })
          );
        }
      }
    } catch {
      // Ignore /dev access issues
    }
  }

  // Sort Proxmark3 devices first
  return Array.from(byPath.values()).sort((a, b) => {
    if (a.isProxmark3 !== b.isProxmark3) return a.isProxmark3 ? -1 : 1;
    return a.path.localeCompare(b.path);
  });
}

/**
 * Builds a child process env that includes the binary's directory on PATH so
 * bundled Windows DLLs next to `proxmark3.exe` resolve cleanly regardless of cwd.
 */
export function buildBinaryEnv(bin: string, baseEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...baseEnv, TERM: 'xterm-256color' };
  const binDir = path.dirname(bin);
  if (binDir && binDir !== '.') {
    const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
    env[pathKey] = env[pathKey] ? `${binDir}${path.delimiter}${env[pathKey]}` : binDir;
  }
  return env;
}

/**
 * Resolves the `proxmark3` CLI binary, preferring the repo-local bundled build
 * for the current OS (`vendor/pm3-win/bin/proxmark3.exe` on Windows,
 * `vendor/pm3/bin/proxmark3` on macOS/Linux) before falling back to system installs or PATH.
 */
export function resolveProxmarkBinary(): string {
  if (process.env.PM3_BIN) return process.env.PM3_BIN;

  const candidates =
    process.platform === 'win32'
      ? [
          path.join(WORKSPACE_ROOT, 'vendor/pm3-win/bin/proxmark3.exe'),
          path.join(WORKSPACE_ROOT, 'vendor/pm3/bin/proxmark3.exe'),
          path.join(WORKSPACE_ROOT, 'proxmark3/client/proxmark3.exe'),
        ]
      : [
          path.join(WORKSPACE_ROOT, 'vendor/pm3/bin/proxmark3'),
          '/opt/homebrew/bin/proxmark3',
          '/usr/local/bin/proxmark3',
        ];

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return process.platform === 'win32' ? 'proxmark3.exe' : 'proxmark3';
}

/**
 * Inspects the bundled `vendor/pm3-win` / `vendor/pm3` (or Homebrew fallback) client &
 * firmware images to detect whether the firmware was compiled for PM3GENERIC or PM3RDV4.
 */
export async function inspectInstalledFirmware(): Promise<FirmwareBuildInfo> {
  const bundledWinFirmwareDir = path.join(WORKSPACE_ROOT, 'vendor/pm3-win/share/proxmark3/firmware');
  const bundledFirmwareDir = path.join(WORKSPACE_ROOT, 'vendor/pm3/share/proxmark3/firmware');
  const candidateDirs = (
    process.platform === 'win32'
      ? [process.env.PM3_FIRMWARE_DIR, bundledWinFirmwareDir, bundledFirmwareDir]
      : [
          process.env.PM3_FIRMWARE_DIR,
          bundledFirmwareDir,
          '/opt/homebrew/share/proxmark3/firmware',
          '/usr/local/share/proxmark3/firmware',
        ]
  ).filter((d): d is string => Boolean(d));

  let firmwareDir: string | null = null;
  for (const dir of candidateDirs) {
    if (fs.existsSync(dir)) {
      firmwareDir = dir;
      break;
    }
  }

  const hasBootrom = firmwareDir ? fs.existsSync(path.join(firmwareDir, 'bootrom.elf')) : false;
  const hasFullimage = firmwareDir ? fs.existsSync(path.join(firmwareDir, 'fullimage.elf')) : false;

  let detectedPlatform: 'PM3GENERIC' | 'PM3RDV4' | 'PM5' | 'UNKNOWN' = 'UNKNOWN';
  let clientVersion: string | undefined;

  // 1. Check client version from active binary
  try {
    const bin = resolveProxmarkBinary();
    const { stdout } = await execFileAsync(bin, ['--version'], {
      timeout: 3000,
      env: buildBinaryEnv(bin),
      windowsHide: true,
    });
    const line = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.startsWith('Client:'));
    if (line) clientVersion = line.replace(/^Client:\s*/, '');
  } catch {
    // proxmark3 binary may not be available in CI
  }

  // 2. If using Homebrew firmware on macOS, check Homebrew INSTALL_RECEIPT.json
  const usingHomebrew =
    process.platform === 'darwin' &&
    Boolean(firmwareDir && (firmwareDir.startsWith('/opt/homebrew') || firmwareDir.startsWith('/usr/local')));
  if (usingHomebrew) {
    const cellarRoots = ['/opt/homebrew/Cellar/proxmark3', '/usr/local/Cellar/proxmark3'];
    for (const root of cellarRoots) {
      if (!fs.existsSync(root)) continue;
      try {
        const versions = fs.readdirSync(root);
        for (const ver of versions) {
          const receiptPath = path.join(root, ver, 'INSTALL_RECEIPT.json');
          if (!fs.existsSync(receiptPath)) continue;
          const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8')) as {
            used_options?: string[];
          };
          const opts = receipt.used_options ?? [];
          if (opts.includes('--with-pm5')) detectedPlatform = 'PM5';
          else if (opts.includes('--with-generic')) detectedPlatform = 'PM3GENERIC';
          else detectedPlatform = 'PM3RDV4';
        }
      } catch {
        // Ignore parse errors
      }
    }
  }

  // 3. Inspect fullimage.elf binary markers (authoritative for bundled vendor builds and Homebrew)
  if (hasFullimage && firmwareDir) {
    try {
      const buf = fs.readFileSync(path.join(firmwareDir, 'fullimage.elf'));
      if (buf.includes('RDV40_SPIFFS') || buf.includes('I love Proxmark3 RDV4')) {
        detectedPlatform = 'PM3RDV4';
      } else if (detectedPlatform === 'UNKNOWN') {
        detectedPlatform = 'PM3GENERIC';
      }
    } catch {
      // Ignore read errors
    }
  }

  let warning: string | undefined;
  if (detectedPlatform === 'PM3RDV4') {
    warning =
      'Installed firmware is built for PM3RDV4 (not PM3GENERIC). Do NOT flash a Proxmark3 Easy with this build! Rebuild for PM3GENERIC before flashing.';
  } else if (!firmwareDir) {
    warning =
      'Proxmark3 firmware directory not found (expected vendor/pm3-win/share/proxmark3/firmware, vendor/pm3/share/proxmark3/firmware, or PM3_FIRMWARE_DIR).';
  }

  return FirmwareBuildInfoSchema.parse({
    firmwareDir,
    hasBootrom,
    hasFullimage,
    detectedPlatform,
    clientVersion,
    warning,
  });
}
