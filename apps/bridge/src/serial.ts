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
 * Discovers macOS serial ports (/dev/cu.*) and enriches them via `ioreg` so
 * real Proxmark3 devices are clearly distinguished from other USB CDC devices
 * (such as LG Monitor Controls).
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
  }

  // Fallback glob over /dev for /dev/cu.usbmodem* or Linux /dev/ttyACM*
  try {
    const devEntries = fs.readdirSync('/dev');
    for (const entry of devEntries) {
      const isMacModem = entry.startsWith('cu.usbmodem') || entry.startsWith('cu.usbserial');
      const isLinuxAcm = entry.startsWith('ttyACM');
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

  // Sort Proxmark3 devices first
  return Array.from(byPath.values()).sort((a, b) => {
    if (a.isProxmark3 !== b.isProxmark3) return a.isProxmark3 ? -1 : 1;
    return a.path.localeCompare(b.path);
  });
}

/**
 * Resolves the `proxmark3` CLI binary, preferring the repo-local bundled build
 * (`vendor/pm3/bin/proxmark3`) before falling back to Homebrew or PATH.
 */
export function resolveProxmarkBinary(): string {
  if (process.env.PM3_BIN) return process.env.PM3_BIN;
  const candidates = [
    path.join(WORKSPACE_ROOT, 'vendor/pm3/bin/proxmark3'),
    '/opt/homebrew/bin/proxmark3',
    '/usr/local/bin/proxmark3',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return 'proxmark3';
}

/**
 * Inspects the bundled `vendor/pm3` (or Homebrew fallback) client & firmware images
 * to detect whether the firmware was compiled for PM3GENERIC or PM3RDV4.
 */
export async function inspectInstalledFirmware(): Promise<FirmwareBuildInfo> {
  const bundledFirmwareDir = path.join(WORKSPACE_ROOT, 'vendor/pm3/share/proxmark3/firmware');
  const candidateDirs = [
    process.env.PM3_FIRMWARE_DIR,
    bundledFirmwareDir,
    '/opt/homebrew/share/proxmark3/firmware',
    '/usr/local/share/proxmark3/firmware',
  ].filter((d): d is string => Boolean(d));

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
    const { stdout } = await execFileAsync(resolveProxmarkBinary(), ['--version'], { timeout: 3000 });
    const line = stdout
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l.startsWith('Client:'));
    if (line) clientVersion = line.replace(/^Client:\s*/, '');
  } catch {
    // proxmark3 binary may not be available in CI
  }

  // 2. If using Homebrew firmware, check Homebrew INSTALL_RECEIPT.json
  const usingHomebrew = Boolean(
    firmwareDir && (firmwareDir.startsWith('/opt/homebrew') || firmwareDir.startsWith('/usr/local'))
  );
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

  // 3. Inspect fullimage.elf binary markers (authoritative for bundled vendor/pm3 and Homebrew)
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
      'Proxmark3 firmware directory not found (expected vendor/pm3/share/proxmark3/firmware or Homebrew install).';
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
