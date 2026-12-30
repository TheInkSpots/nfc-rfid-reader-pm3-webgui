import { ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { stripAnsi } from '@pm3/shared';
import { SerialMutex } from './mutex.js';
import { buildBinaryEnv, inspectInstalledFirmware, resolveProxmarkBinary } from './serial.js';

export interface RunOptions {
  timeoutMs?: number;
  onChunk?: (chunk: string, stream: 'stdout' | 'stderr' | 'system') => void;
}

export interface RunResult {
  command: string;
  rawOutput: string;
  cleanOutput: string;
  durationMs: number;
  aborted?: boolean;
}

export interface PM3Transport {
  readonly mode: 'hardware' | 'mock';
  isConnected(): boolean;
  getPort(): string | null;
  connect(port?: string): Promise<void>;
  disconnect(): Promise<void>;
  run(command: string, opts?: RunOptions): Promise<RunResult>;
  sendRawInput(data: string): void;
  abort(): void;
}

/**
 * Persistent `proxmark3 -p <port> -f` child process transport guarded by SerialMutex.
 * Uses deterministic `rem __PM3_DONE_<id>__` sentinel framing for zero-overhead
 * command execution with real-time streaming output and Ctrl+C abort.
 */
export class PersistentPM3Transport implements PM3Transport {
  public readonly mode = 'hardware' as const;
  private proc: ChildProcessWithoutNullStreams | null = null;
  private port: string | null = null;
  private connected = false;
  private readonly mutex: SerialMutex;
  private readonly onStream: (chunk: string, stream: 'stdout' | 'stderr' | 'system') => void;
  private readonly cwd: string;

  private activeResolve: ((res: { raw: string; aborted?: boolean }) => void) | null = null;
  private activeReject: ((err: Error) => void) | null = null;
  private activeMarker: string | null = null;
  private activeBuffer = '';
  private activeOnChunk: RunOptions['onChunk'] | null = null;
  private activeTimer: NodeJS.Timeout | null = null;

  constructor(
    mutex: SerialMutex,
    cwd: string,
    onStream: (chunk: string, stream: 'stdout' | 'stderr' | 'system') => void
  ) {
    this.mutex = mutex;
    this.cwd = cwd;
    this.onStream = onStream;
  }

  public isConnected(): boolean {
    return this.connected && this.proc !== null && !this.proc.killed;
  }

  public getPort(): string | null {
    return this.port;
  }

  public async connect(port?: string): Promise<void> {
    if (!port) {
      throw new Error('Serial port is required (e.g. /dev/cu.usbmodemiceman1 on macOS or COM3 on Windows)');
    }
    await this.disconnect();

    const bin = resolveProxmarkBinary();
    this.onStream(`\r\n[bridge] Launching persistent pm3 session: ${bin} -p ${port} -f\r\n`, 'system');

    const child = spawn(bin, ['-p', port, '-f'], {
      cwd: this.cwd,
      env: buildBinaryEnv(bin),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    this.proc = child;
    this.port = port;

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');

    await new Promise<void>((resolve, reject) => {
      let startupBuf = '';
      let settled = false;

      const finish = (ok: boolean, err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(startupTimer);
        if (ok) {
          this.connected = true;
          resolve();
        } else {
          this.connected = false;
          this.cleanupProcess();
          reject(err ?? new Error('Failed to connect to Proxmark3'));
        }
      };

      const startupTimer = setTimeout(() => {
        if (this.proc && !this.proc.killed) {
          finish(true);
        } else {
          finish(false, new Error(`Timed out waiting for Proxmark3 on ${port}`));
        }
      }, 4500);

      const handleData = (data: string, stream: 'stdout' | 'stderr') => {
        if (!settled) {
          startupBuf += data;
          this.onStream(data, stream);
          const clean = stripAnsi(startupBuf);
          if (/pm3\s*-->/i.test(clean)) {
            finish(true);
            return;
          }
          if (
            /ERROR:\s*(?:cannot open|cannot communicate)|Resource busy|invalid serial port|Capabilities structure version/i.test(
              clean
            )
          ) {
            finish(false, new Error(clean.trim().split('\n').slice(-4).join(' | ')));
            return;
          }
          return;
        }
        this.handleStreamData(data, stream);
      };

      child.stdout.on('data', (chunk: string) => handleData(chunk, 'stdout'));
      child.stderr.on('data', (chunk: string) => handleData(chunk, 'stderr'));

      child.on('error', (err) => {
        if (!settled) {
          finish(false, new Error(`Unable to start proxmark3 binary (${bin}): ${err.message}`));
        } else {
          this.onStream(`\r\n[bridge] pm3 process error: ${err.message}\r\n`, 'stderr');
          this.failActive(err);
          this.connected = false;
        }
      });

      child.on('exit', (code, signal) => {
        const msg = `pm3 process exited (code=${code ?? 'null'}, signal=${signal ?? 'none'})`;
        this.onStream(`\r\n[bridge] ${msg}\r\n`, 'system');
        if (!settled) {
          finish(false, new Error(msg));
        } else {
          this.connected = false;
          this.proc = null;
          this.failActive(new Error(msg));
        }
      });
    });
  }

  private handleStreamData(data: string, stream: 'stdout' | 'stderr'): void {
    // Strip our internal sentinel lines from user-visible terminal stream
    const visible = this.activeMarker
      ? data
          .replace(new RegExp(`rem\\s+${this.activeMarker}\\r?\\n?`, 'g'), '')
          .replace(new RegExp(`\\[\\+\\][^\\n]*remark:\\s*${this.activeMarker}\\r?\\n?`, 'g'), '')
      : data;

    if (visible.length > 0) {
      this.onStream(visible, stream);
      this.activeOnChunk?.(visible, stream);
    }

    if (!this.activeMarker || !this.activeResolve) return;

    this.activeBuffer += data;
    const clean = stripAnsi(this.activeBuffer);
    const markerIdx = clean.indexOf(`remark: ${this.activeMarker}`);
    if (markerIdx !== -1) {
      // Slice everything before the sentinel `rem` command echo/output
      const rawBeforeSentinel = this.stripSentinelFromRaw(this.activeBuffer, this.activeMarker);
      const resolve = this.activeResolve;
      this.clearActive();
      resolve({ raw: rawBeforeSentinel });
    }
  }

  private stripSentinelFromRaw(raw: string, marker: string): string {
    const lines = raw.split('\n');
    const kept: string[] = [];
    for (const line of lines) {
      const cleanLine = stripAnsi(line);
      if (cleanLine.includes(marker)) break;
      kept.push(line);
    }
    // Trim trailing prompt echo line if present
    while (kept.length > 0 && /^\s*\[(?:usb|bt|offline)[^\]]*\]\s*pm3\s*-->\s*$/i.test(stripAnsi(kept[kept.length - 1]))) {
      kept.pop();
    }
    return kept.join('\n').trim();
  }

  private clearActive(): void {
    if (this.activeTimer) clearTimeout(this.activeTimer);
    this.activeTimer = null;
    this.activeResolve = null;
    this.activeReject = null;
    this.activeMarker = null;
    this.activeBuffer = '';
    this.activeOnChunk = null;
  }

  private failActive(err: Error): void {
    const reject = this.activeReject;
    this.clearActive();
    reject?.(err);
  }

  public async run(command: string, opts: RunOptions = {}): Promise<RunResult> {
    const trimmed = command.trim();
    if (!trimmed) {
      return { command: trimmed, rawOutput: '', cleanOutput: '', durationMs: 0 };
    }
    if (!this.isConnected() || !this.proc) {
      throw new Error('Proxmark3 is not connected. Connect a serial port (/dev/cu.usbmodem* or COM*) or enable Demo/Mock mode.');
    }

    const timeoutMs = opts.timeoutMs ?? inferDefaultTimeout(trimmed);

    return this.mutex.runExclusive(trimmed, async () => {
      if (!this.proc || !this.isConnected()) {
        throw new Error('Proxmark3 session disconnected before command started');
      }

      const startedAt = Date.now();
      const marker = `__PM3_DONE_${crypto.randomBytes(6).toString('hex')}__`;
      this.activeMarker = marker;
      this.activeBuffer = '';
      this.activeOnChunk = opts.onChunk ?? null;

      const outcome = await new Promise<{ raw: string; aborted?: boolean }>((resolve, reject) => {
        this.activeResolve = resolve;
        this.activeReject = reject;

        this.activeTimer = setTimeout(() => {
          const partial = this.stripSentinelFromRaw(this.activeBuffer, marker);
          this.sendInterruptSignal();
          this.clearActive();
          reject(
            new Error(
              `Command "${trimmed}" timed out after ${Math.round(timeoutMs / 1000)}s.\n${stripAnsi(partial).slice(-500)}`
            )
          );
        }, timeoutMs);

        // Write command + deterministic sentinel remark
        this.proc!.stdin.write(`${trimmed}\nrem ${marker}\n`);
      });

      const cleanOutput = stripAnsi(outcome.raw);
      return {
        command: trimmed,
        rawOutput: outcome.raw,
        cleanOutput,
        durationMs: Date.now() - startedAt,
        aborted: outcome.aborted,
      };
    });
  }

  public sendRawInput(data: string): void {
    if (!this.proc || !this.isConnected()) return;
    if (data === '\u0003') {
      this.abort();
      return;
    }
    this.proc.stdin.write(data);
  }

  private sendInterruptSignal(): void {
    if (!this.proc || this.proc.killed) return;
    try {
      // Many Iceman loops (hf tune, sniff) break on Enter; on POSIX also send SIGINT
      // (on Windows child.kill('SIGINT') terminates the entire process).
      this.proc.stdin.write('\n');
      if (process.platform !== 'win32') {
        this.proc.kill('SIGINT');
      }
    } catch {
      // ignore
    }
  }

  public abort(): void {
    this.onStream('\r\n[bridge] ^C Interrupting active command...\r\n', 'system');
    const partial = this.activeMarker
      ? this.stripSentinelFromRaw(this.activeBuffer, this.activeMarker)
      : this.activeBuffer;
    this.sendInterruptSignal();

    if (this.activeResolve) {
      const resolve = this.activeResolve;
      this.clearActive();
      resolve({ raw: partial, aborted: true });
    }
  }

  public async disconnect(): Promise<void> {
    this.failActive(new Error('Disconnected'));
    await this.cleanupProcess();
    this.connected = false;
    this.port = null;
  }

  private async cleanupProcess(): Promise<void> {
    const child = this.proc;
    this.proc = null;
    if (!child || child.killed) return;

    await new Promise<void>((resolve) => {
      const forceKill = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        resolve();
      }, 1500);

      child.once('exit', () => {
        clearTimeout(forceKill);
        resolve();
      });

      try {
        child.stdin.write('quit\n');
        // On Windows, SIGTERM invokes TerminateProcess immediately before `quit` runs.
        if (process.platform !== 'win32') {
          child.kill('SIGTERM');
        }
      } catch {
        clearTimeout(forceKill);
        resolve();
      }
    });
  }
}

export function inferDefaultTimeout(command: string): number {
  const lower = command.toLowerCase();
  if (/autopwn|hardnested|nested|darkside|chk|dump|restore|sniff|bruteforce|tune/.test(lower)) {
    return 120_000;
  }
  if (/search|emv|mfdes|felica|14a|15|iclass|t55xx/.test(lower)) {
    return 15_000;
  }
  return 10_000;
}

export async function runFirmwareFlash(opts: {
  target: 'bootrom' | 'fullimage' | 'all';
  port: string;
  force?: boolean;
  onChunk: (chunk: string, stream: 'stdout' | 'stderr' | 'system') => void;
}): Promise<{ ok: boolean; rawOutput: string; error?: string }> {
  const fw = await inspectInstalledFirmware();
  if (!fw.firmwareDir) {
    return { ok: false, rawOutput: '', error: fw.warning ?? 'Firmware directory not found' };
  }
  if (fw.detectedPlatform === 'PM3RDV4' && !opts.force) {
    return {
      ok: false,
      rawOutput: '',
      error:
        'BLOCKED FOR SAFETY: Installed firmware is PM3RDV4, NOT PM3GENERIC. Flashing RDV4 firmware onto a Proxmark3 Easy will prevent it from booting. Rebuild with PLATFORM=PM3GENERIC (or on macOS: `brew uninstall proxmark3 && brew install --build-from-source proxmark3 --with-generic`), or pass force=true only if you actually own an RDV4.',
    };
  }

  const args = ['-p', opts.port, '--flash'];
  if (opts.target === 'bootrom' || opts.target === 'all') {
    if (!fw.hasBootrom) return { ok: false, rawOutput: '', error: 'bootrom.elf not found' };
    args.push('--unlock-bootloader', '--image', path.join(fw.firmwareDir, 'bootrom.elf'));
  }
  if (opts.target === 'fullimage' || opts.target === 'all') {
    if (!fw.hasFullimage) return { ok: false, rawOutput: '', error: 'fullimage.elf not found' };
    args.push('--image', path.join(fw.firmwareDir, 'fullimage.elf'));
  }
  if (opts.force) {
    args.push('--force');
  }

  const bin = resolveProxmarkBinary();
  opts.onChunk(`\r\n[flash] Running: ${bin} ${args.join(' ')}\r\n`, 'system');

  return new Promise((resolve) => {
    const child = spawn(bin, args, {
      env: buildBinaryEnv(bin),
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let raw = '';

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');

    child.stdout.on('data', (chunk: string) => {
      raw += chunk;
      opts.onChunk(chunk, 'stdout');
    });
    child.stderr.on('data', (chunk: string) => {
      raw += chunk;
      opts.onChunk(chunk, 'stderr');
    });

    child.on('error', (err) => {
      resolve({ ok: false, rawOutput: raw, error: err.message });
    });
    child.on('exit', (code) => {
      resolve({
        ok: code === 0,
        rawOutput: raw,
        error: code === 0 ? undefined : `Flasher exited with code ${code}`,
      });
    });
  });
}
