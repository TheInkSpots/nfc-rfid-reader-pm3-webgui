import { MockCardProfile, stripAnsi } from '@pm3/shared';
import { SerialMutex } from './mutex.js';
import { PM3Transport, RunOptions, RunResult } from './transport.js';

const MOCK_OUTPUTS: Record<MockCardProfile, { hf: string; lf: string; reader14a: string }> = {
  mifare_classic_1k: {
    hf: `[=] Checking for known tags...
\x1b[32m[+]\x1b[0m  UID: DE AD BE EF
\x1b[32m[+]\x1b[0m ATQA: 00 04
\x1b[32m[+]\x1b[0m  SAK: 08 [2]
\x1b[32m[+]\x1b[0m Possible types:
\x1b[32m[+]\x1b[0m    MIFARE Classic 1K
[=] proprietary non iso14443-4 card found, RATS not supported
\x1b[32m[+]\x1b[0m Magic capabilities : Gen 1a
\x1b[32m[+]\x1b[0m Prng detection: weak
[?] Hint: try \`hf mf\` commands
\x1b[32m[+]\x1b[0m Valid ISO 14443-A tag found`,
    reader14a: `\x1b[32m[+]\x1b[0m  UID: DE AD BE EF
\x1b[32m[+]\x1b[0m ATQA: 00 04
\x1b[32m[+]\x1b[0m  SAK: 08 [2]
\x1b[32m[+]\x1b[0m Magic capabilities : Gen 1a
\x1b[32m[+]\x1b[0m Prng detection: weak`,
    lf: `[=] NOTE: some demods output possible binary
[!] No known 125/134 kHz tags found!`,
  },
  mifare_desfire_ev2: {
    hf: `[=] Checking for known tags...
\x1b[32m[+]\x1b[0m  UID: 04 52 8A 92 4B 61 80
\x1b[32m[+]\x1b[0m ATQA: 03 44
\x1b[32m[+]\x1b[0m  SAK: 20 [1]
\x1b[32m[+]\x1b[0m  ATS: 06 75 77 81 02 80
\x1b[32m[+]\x1b[0m Possible types:
\x1b[32m[+]\x1b[0m    MIFARE DESFire EV2 4K
\x1b[32m[+]\x1b[0m Free memory: 3840 bytes
\x1b[32m[+]\x1b[0m AID: 0x001122
\x1b[32m[+]\x1b[0m AID: 0xF51101
[?] Hint: try \`hf mfdes\` commands
\x1b[32m[+]\x1b[0m Valid ISO 14443-A tag found`,
    reader14a: `\x1b[32m[+]\x1b[0m  UID: 04 52 8A 92 4B 61 80
\x1b[32m[+]\x1b[0m ATQA: 03 44
\x1b[32m[+]\x1b[0m  SAK: 20 [1]
\x1b[32m[+]\x1b[0m  ATS: 06 75 77 81 02 80`,
    lf: `[!] No known 125/134 kHz tags found!`,
  },
  emv_visa: {
    hf: `[=] Checking for known tags...
\x1b[32m[+]\x1b[0m  UID: 08 1A 2B 3C
\x1b[32m[+]\x1b[0m ATQA: 00 04
\x1b[32m[+]\x1b[0m  SAK: 20 [1]
\x1b[32m[+]\x1b[0m  ATS: 0B 78 80 70 02 4B 49 4E 47 00
\x1b[32m[+]\x1b[0m Possible types:
\x1b[32m[+]\x1b[0m    ISO 14443-4 Smartcard / EMV Payment Card (PPSE 2PAY.SYS.DDF01)
\x1b[32m[+]\x1b[0m AID: A0000000031010, Label: VISA CREDIT
\x1b[32m[+]\x1b[0m AID: A0000000032010, Label: VISA ELECTRON
\x1b[32m[+]\x1b[0m Application Label: VISA CREDIT
\x1b[32m[+]\x1b[0m PAN: 4111 **** **** 1111
\x1b[32m[+]\x1b[0m Expiration Date: 28/12
[?] Hint: try \`emv scan\` or \`hf 14a apdu\` commands
\x1b[32m[+]\x1b[0m Valid ISO 14443-A tag found`,
    reader14a: `\x1b[32m[+]\x1b[0m  UID: 08 1A 2B 3C
\x1b[32m[+]\x1b[0m ATQA: 00 04
\x1b[32m[+]\x1b[0m  SAK: 20 [1]
\x1b[32m[+]\x1b[0m  ATS: 0B 78 80 70 02 4B 49 4E 47 00`,
    lf: `[!] No known 125/134 kHz tags found!`,
  },
  felica_suica: {
    hf: `[=] Checking for known tags...
\x1b[32m[+]\x1b[0m Valid ISO 18092 / FeliCa tag found
\x1b[32m[+]\x1b[0m         IDm: 01 10 04 12 34 56 78 9A
\x1b[32m[+]\x1b[0m         PMm: 03 01 4B 02 4F 49 93 FF
\x1b[32m[+]\x1b[0m System Code: 00 03 (Suica / Transit)
[?] Hint: try \`hf felica\` commands`,
    reader14a: `[!] iso14443a card select failed`,
    lf: `[!] No known 125/134 kHz tags found!`,
  },
  mifare_ultralight: {
    hf: `[=] Checking for known tags...
\x1b[32m[+]\x1b[0m  UID: 04 C3 91 2A 5D 48 80
\x1b[32m[+]\x1b[0m ATQA: 00 44
\x1b[32m[+]\x1b[0m  SAK: 00 [2]
\x1b[32m[+]\x1b[0m Possible types:
\x1b[32m[+]\x1b[0m    NTAG 215 (MIFARE Ultralight EV1 / NTAG)
[?] Hint: try \`hf mfu\` commands
\x1b[32m[+]\x1b[0m Valid ISO 14443-A tag found`,
    reader14a: `\x1b[32m[+]\x1b[0m  UID: 04 C3 91 2A 5D 48 80
\x1b[32m[+]\x1b[0m ATQA: 00 44
\x1b[32m[+]\x1b[0m  SAK: 00 [2]`,
    lf: `[!] No known 125/134 kHz tags found!`,
  },
  lf_em410x: {
    hf: `[!] No known/supported 13.56 MHz tags found`,
    reader14a: `[!] iso14443a card select failed`,
    lf: `[=] NOTE: some demods output possible binary
\x1b[32m[+]\x1b[0m EM 410x ID 0F0368568B
\x1b[32m[+]\x1b[0m EM410x ( RF/64 )
[=] -------- Possible de-scramble patterns ---------
\x1b[32m[+]\x1b[0m Unique TAG ID      : F0C0166AD1
\x1b[32m[+]\x1b[0m Modulation         : Manchester RF/64
[?] Hint: try \`lf em 410x\` commands
\x1b[32m[+]\x1b[0m Valid EM410x ID found!`,
  },
  lf_hid_prox: {
    hf: `[!] No known/supported 13.56 MHz tags found`,
    reader14a: `[!] iso14443a card select failed`,
    lf: `[=] Checking for known LF tags...
\x1b[32m[+]\x1b[0m [H10301] HID H10301 26-bit                FC: 118  CN: 42051  parity ( ok )
\x1b[32m[+]\x1b[0m Raw: 000000000000002004EC9486
\x1b[32m[+]\x1b[0m Modulation: FSK2a RF/50
[?] Hint: try \`lf hid\` commands
\x1b[32m[+]\x1b[0m Valid HID Prox ID found!`,
  },
  lf_t5577: {
    hf: `[!] No known/supported 13.56 MHz tags found`,
    reader14a: `[!] iso14443a card select failed`,
    lf: `[=] Checking for known LF tags...
\x1b[32m[+]\x1b[0m Chip type......... T55x7
\x1b[32m[+]\x1b[0m Modulation........ ASK
\x1b[32m[+]\x1b[0m Bit rate.......... 2 - RF/64
\x1b[32m[+]\x1b[0m Valid T55xx tag found!
[?] Hint: try \`lf t55xx dump\` or \`lf t55xx wipe\``,
  },
  no_card: {
    hf: `[=] Checking for known tags...
[!] No known/supported 13.56 MHz tags found`,
    reader14a: `[!] iso14443a card select failed`,
    lf: `[=] Checking for known LF tags...
[!] No known 125/134 kHz tags found!`,
  },
};

function generateSyntheticWaveform(): string {
  // 256 samples of realistic Manchester-modulated 125 kHz ASK envelope
  const samples: number[] = [];
  const bits = [1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 1, 0, 0, 1, 0, 1];
  for (let i = 0; i < 256; i++) {
    const bitIdx = Math.floor(i / 16) % bits.length;
    const half = (i % 16) < 8;
    const level = bits[bitIdx] ? (half ? 95 : -90) : (half ? -90 : 95);
    const carrierRipple = Math.round(Math.sin(i * 1.4) * 14);
    samples.push(Math.max(-127, Math.min(127, level + carrierRipple)));
  }
  const lines: string[] = [];
  for (let i = 0; i < samples.length; i += 16) {
    lines.push(samples.slice(i, i + 16).join(' '));
  }
  return lines.join('\n');
}

/**
 * Rich MockPM3Transport for offline unit tests AND live Demo/Mock Hardware Mode
 * in the Web UI (allowing full UI exploration without physical hardware).
 */
export class MockPM3Transport implements PM3Transport {
  public readonly mode = 'mock' as const;
  private connected = false;
  private activeProfile: MockCardProfile = 'mifare_classic_1k';
  private readonly mutex: SerialMutex;
  private readonly onStream: (chunk: string, stream: 'stdout' | 'stderr' | 'system') => void;
  private aborted = false;

  constructor(
    mutex: SerialMutex,
    onStream: (chunk: string, stream: 'stdout' | 'stderr' | 'system') => void
  ) {
    this.mutex = mutex;
    this.onStream = onStream;
  }

  public setProfile(profile: MockCardProfile): void {
    this.activeProfile = profile;
  }

  public getProfile(): MockCardProfile {
    return this.activeProfile;
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public getPort(): string | null {
    return this.connected ? 'mock://proxmark3-easy-generic' : null;
  }

  public async connect(): Promise<void> {
    this.connected = true;
    this.onStream(
      '\r\n\x1b[36m[mock]\x1b[0m Connected to simulated Proxmark3 Easy (PM3GENERIC 512KB)\r\n[usb] pm3 --> ',
      'system'
    );
  }

  public async disconnect(): Promise<void> {
    this.connected = false;
    this.onStream('\r\n\x1b[36m[mock]\x1b[0m Disconnected simulated Proxmark3\r\n', 'system');
  }

  public sendRawInput(data: string): void {
    if (data === '\u0003') this.abort();
  }

  public abort(): void {
    this.aborted = true;
    this.onStream('\r\n[mock] ^C Aborted active command\r\n[usb] pm3 --> ', 'system');
  }

  public async run(command: string, opts: RunOptions = {}): Promise<RunResult> {
    const trimmed = command.trim();
    if (!this.connected) {
      throw new Error('Mock transport is not connected');
    }

    return this.mutex.runExclusive(trimmed, async () => {
      const startedAt = Date.now();
      this.aborted = false;

      // Small realistic latency (skip delay in vitest)
      const delayMs = process.env.VITEST ? 0 : 90;
      if (delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs));
      }

      const raw = this.simulateCommand(trimmed);
      this.onStream(`${trimmed}\r\n${raw.replace(/\n/g, '\r\n')}\r\n[usb] pm3 --> `, 'stdout');
      opts.onChunk?.(raw, 'stdout');

      return {
        command: trimmed,
        rawOutput: raw,
        cleanOutput: stripAnsi(raw),
        durationMs: Date.now() - startedAt,
        aborted: this.aborted,
      };
    });
  }

  private simulateCommand(cmd: string): string {
    const lower = cmd.toLowerCase();
    const card = MOCK_OUTPUTS[this.activeProfile];

    if (lower.endsWith(' -h') || lower.endsWith(' --help')) {
      const base = cmd.replace(/\s+(-h|--help)$/i, '');
      return `[=] Help for \`${base}\` (Simulated Iceman CLI)\nusage:\n    ${base} [-h] [options...]\n\noptions:\n    -h, --help                     This help\n    -v, --verbose                  Verbose output\n    -f, --file <fn>                Specify filename`;
    }

    if (lower === 'hw version' || lower === 'hw ver') {
      return ` [ Proxmark3 RFID instrument ]

 [ CLIENT ]
  client: RRG/Iceman/master/v4.23346 2026-09-18 00:22:18
  compiled with Clang/LLVM OS:OSX ARCH:aarch64

 [ PROXMARK3 ]
  uC: AT91SAM7S512 Rev B
  Embedded Processor: ARM7TDMI
  Nonvolatile Program Memory Size: 512K bytes
  Platform: PM3GENERIC (Proxmark3 Easy)

 [ ARM ]
  bootrom: RRG/Iceman/master/v4.23346 2026-09-18 00:22:18
       os: RRG/Iceman/master/v4.23346 2026-09-18 00:22:18`;
    }

    if (lower === 'hw status') {
      return `[=] --- Hardware Status ---
[+] Memory: 512 KB (PM3GENERIC)
[+] BigBuf: 40000 bytes
[+] Trace buffer: 2048 bytes
[+] USB CDC Speed: Full-Speed (12 Mbps)
[+] LF/HF FPGA Images: Loaded OK`;
    }

    if (lower.startsWith('hw tune') || lower.startsWith('hf tune') || lower.startsWith('lf tune')) {
      const jitter = () => (Math.random() - 0.5) * 0.8;
      const lf125 = (28.4 + jitter()).toFixed(2);
      const lf134 = (14.9 + jitter()).toFixed(2);
      const hf = (26.2 + jitter()).toFixed(2);
      return `[=] Measuring antenna characteristics, please wait...
\x1b[32m[+]\x1b[0m LF antenna: ${lf125} V @ 125.00 kHz
\x1b[32m[+]\x1b[0m LF antenna: ${lf134} V @ 134.88 kHz
\x1b[32m[+]\x1b[0m LF optimal: ${lf125} V @ 125.00 kHz
\x1b[32m[+]\x1b[0m Approx. Q factor (*): 9.4 by peak voltage
\x1b[32m[+]\x1b[0m LF antenna is OK
\x1b[32m[+]\x1b[0m HF antenna: ${hf} V @ 13.56 MHz
\x1b[32m[+]\x1b[0m Approx. Q factor (*): 11.2 by peak voltage
\x1b[32m[+]\x1b[0m HF antenna is OK`;
    }

    if (lower === 'auto') {
      return this.activeProfile.startsWith('lf_') ? card.lf : card.hf;
    }

    if (lower.startsWith('hf search')) return card.hf;
    if (lower.startsWith('lf search')) return card.lf;
    if (lower.startsWith('hf 14a reader') || lower.startsWith('hf 14a info')) return card.reader14a;

    if (lower.startsWith('hf 14a apdu')) {
      const hexMatch = cmd.match(/-d\s+([0-9A-Fa-f\s]+)/i);
      const req = (hexMatch?.[1] ?? '').replace(/\s+/g, '').toUpperCase();
      if (req.includes('325041592E5359532E4444463031')) {
        // Select PPSE (2PAY.SYS.DDF01) from doc/BASIC.md
        return `[=] >>> ${req}
[+] <<< 6F 2E 84 0E 32 50 41 59 2E 53 59 53 2E 44 44 46 30 31 A5 1C BF 0C 19 61 17 4F 07 A0 00 00 00 03 10 10 50 0B 56 49 53 41 20 43 52 45 44 49 54 87 01 01 90 00`;
      }
      if (req.includes('A0000000031010')) {
        // Select Visa AID
        return `[=] >>> ${req}
[+] <<< 6F 23 84 07 A0 00 00 00 03 10 10 A5 18 50 0B 56 49 53 41 20 43 52 45 44 49 54 9F 38 06 9F 66 04 9F 02 06 90 00`;
      }
      if (req.startsWith('80A8')) {
        // GPO
        return `[=] >>> ${req}
[+] <<< 77 1E 82 02 20 00 94 04 08 01 01 00 9F 26 08 A1 B2 C3 D4 E5 F6 07 18 9F 36 02 00 42 90 00`;
      }
      if (req.startsWith('00B2')) {
        // Read Record
        return `[=] >>> ${req}
[+] <<< 70 1B 5A 08 41 11 11 11 11 11 11 11 5F 24 03 28 12 31 5F 20 08 4A 4F 48 4E 20 44 4F 45 90 00`;
      }
      if (req.startsWith('905A')) {
        // DESFire Select Application
        return `[=] >>> ${req}
[+] <<< 91 00`;
      }
      return `[=] >>> ${req || '00 A4 04 00'}
[+] <<< 90 00`;
    }

    if (lower.startsWith('emv scan') || lower.startsWith('emv pse') || lower.startsWith('emv exec')) {
      return MOCK_OUTPUTS.emv_visa.hf;
    }

    if (lower.startsWith('hf mfdes info') || lower.startsWith('hf mfdes lsapp')) {
      return MOCK_OUTPUTS.mifare_desfire_ev2.hf;
    }

    if (lower.startsWith('hf felica info')) {
      return MOCK_OUTPUTS.felica_suica.hf;
    }

    if (lower.startsWith('hf mf chk') || lower.startsWith('hf mf autopwn')) {
      return `[=] Running MIFARE Classic key recovery (simulated)
[+] Loaded 10 keys from mfc_default_keys.dic
[+] Sector 00 | Key A: A0A1A2A3A4A5 (FOUND) | Key B: FFFFFFFFFFFF (FOUND)
[+] Sector 01..15 | Key A: FFFFFFFFFFFF (FOUND) | Key B: FFFFFFFFFFFF (FOUND)
[+] Found all 32 keys!
[+] Saved dump to sample_mifare_1k_DEADBEEF.bin`;
    }

    if (lower.startsWith('hf mf dump') || lower.startsWith('hf mf restore') || lower.startsWith('hf mf cload') || lower.startsWith('hf mf sim')) {
      return `[+] Executed \`${cmd}\` cleanly (simulated)
[+] 64 blocks processed (1024 bytes) — OK`;
    }

    if (lower.startsWith('lf em 410x reader')) return MOCK_OUTPUTS.lf_em410x.lf;
    if (lower.startsWith('lf hid reader')) return MOCK_OUTPUTS.lf_hid_prox.lf;
    if (lower.startsWith('lf t55xx detect') || lower.startsWith('lf t55xx dump')) {
      return `${MOCK_OUTPUTS.lf_t5577.lf}
[+] Page 0 Block 0: 00148040 (Config: ASK, RF/64, MaxBlk 2)
[+] Page 0 Block 1: FF80F036
[+] Page 0 Block 2: 8568B120`;
    }

    if (lower.startsWith('trace list')) {
      return `[=] Recorded activity (trace len = 142 bytes)
 Start |        End | Src | Data (! denotes parity error)     | CRC | Annotation
-------+------------+-----+-----------------------------------+-----+---------------------------
     0 |        992 | Rdr | 26                                |     | REQA
  2224 |       4592 | Tag | 04  00                            |     | ATQA
  7040 |       9504 | Rdr | 93  20                            |     | ANTICOLL
 10736 |      16624 | Tag | DE  AD  BE  EF  2B                |     | UID + BCC
 19072 |      29552 | Rdr | 93  70  DE  AD  BE  EF  2B  A1  3C| ok  | SELECT_UID
 30784 |      34336 | Tag | 08  B6  DD                        | ok  | SAK (MIFARE Classic 1K)
 37120 |      41792 | Rdr | 60  00  F5  7B                    | ok  | AUTH-A(0)
 43024 |      47712 | Tag | 12  34  56  78                    |     | Tag Nonce (NT)`;
    }

    if (lower.startsWith('data print') || lower.startsWith('data samples') || lower.startsWith('lf read')) {
      return `[+] Downloaded 256 samples from GraphBuffer (simulated LF ASK/Manchester)\n${generateSyntheticWaveform()}`;
    }

    if (lower === 'data plot') {
      return `[+] Native Qt plot window launched (simulated — in hardware mode opens the native Qt window when built with Qt)`;
    }

    return `[+] Executed \`${cmd}\` in Mock/Demo mode (OK)`;
  }
}
