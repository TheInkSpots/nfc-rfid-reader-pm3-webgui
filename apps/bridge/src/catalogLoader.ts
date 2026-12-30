import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { CommandCatalogEntry, parseMarkdownCommandCatalog } from '@pm3/shared';
import { buildBinaryEnv, resolveProxmarkBinary } from './serial.js';

const execFileAsync = promisify(execFile);

const FALLBACK_CATALOG: CommandCatalogEntry[] = [
  { command: 'hw status', category: 'hw', subcategory: 'hw', offline: false, description: 'Show runtime status information about the connected Proxmark3' },
  { command: 'hw version', category: 'hw', subcategory: 'hw', offline: true, description: 'Show version information about the connected Proxmark3' },
  { command: 'hw tune', category: 'hw', subcategory: 'hw', offline: false, description: 'Measure antenna tuning (LF & HF voltage)' },
  { command: 'hw ping', category: 'hw', subcategory: 'hw', offline: false, description: 'Test if the Proxmark3 is responsive' },
  { command: 'hf search', category: 'hf', subcategory: 'hf', offline: false, description: 'Search for known HF tags (13.56 MHz)' },
  { command: 'hf tune', category: 'hf', subcategory: 'hf', offline: false, description: 'Continuously measure HF antenna tuning' },
  { command: 'hf 14a reader', category: 'hf', subcategory: 'hf 14a', offline: false, description: 'Act like an ISO14443-A reader' },
  { command: 'hf 14a apdu', category: 'hf', subcategory: 'hf 14a', offline: false, description: 'Send ISO 7816-4 APDU to ISO 14443-4 card' },
  { command: 'hf 14a sniff', category: 'hf', subcategory: 'hf 14a', offline: false, description: 'Sniff ISO 14443-A traffic' },
  { command: 'hf mf autopwn', category: 'hf', subcategory: 'hf mf', offline: false, description: 'Automated key recovery and dump for MIFARE Classic' },
  { command: 'hf mf chk', category: 'hf', subcategory: 'hf mf', offline: false, description: 'Check MIFARE Classic keys against dictionary' },
  { command: 'hf mf dump', category: 'hf', subcategory: 'hf mf', offline: false, description: 'Dump MIFARE Classic tag memory to file' },
  { command: 'hf mf restore', category: 'hf', subcategory: 'hf mf', offline: false, description: 'Restore dump to MIFARE Classic tag' },
  { command: 'hf mf sim', category: 'hf', subcategory: 'hf mf', offline: false, description: 'Simulate MIFARE Classic card' },
  { command: 'hf mf cload', category: 'hf', subcategory: 'hf mf', offline: false, description: 'Load dump into Gen1A magic card' },
  { command: 'hf mfu info', category: 'hf', subcategory: 'hf mfu', offline: false, description: 'Get info about MIFARE Ultralight / NTAG' },
  { command: 'hf mfu dump', category: 'hf', subcategory: 'hf mfu', offline: false, description: 'Dump MIFARE Ultralight / NTAG memory' },
  { command: 'hf mfdes info', category: 'hf', subcategory: 'hf mfdes', offline: false, description: 'Get MIFARE DESFire tag information' },
  { command: 'hf mfdes lsapp', category: 'hf', subcategory: 'hf mfdes', offline: false, description: 'List MIFARE DESFire applications' },
  { command: 'hf felica info', category: 'hf', subcategory: 'hf felica', offline: false, description: 'Get FeliCa (ISO 18092) card information' },
  { command: 'hf 15 info', category: 'hf', subcategory: 'hf 15', offline: false, description: 'Get ISO 15693 tag information' },
  { command: 'hf iclass info', category: 'hf', subcategory: 'hf iclass', offline: false, description: 'Get HID iCLASS tag information' },
  { command: 'emv scan', category: 'emv', subcategory: 'emv', offline: false, description: 'Scan EMV card and save data' },
  { command: 'emv pse', category: 'emv', subcategory: 'emv', offline: false, description: 'Execute PPSE/PSE selection on EMV card' },
  { command: 'emv exec', category: 'emv', subcategory: 'emv', offline: false, description: 'Execute EMV contactless transaction flow' },
  { command: 'lf search', category: 'lf', subcategory: 'lf', offline: false, description: 'Search for known LF tags (125/134 kHz)' },
  { command: 'lf tune', category: 'lf', subcategory: 'lf', offline: false, description: 'Continuously measure LF antenna tuning' },
  { command: 'lf read', category: 'lf', subcategory: 'lf', offline: false, description: 'Read LF signal into BigBuf' },
  { command: 'lf em 410x reader', category: 'lf', subcategory: 'lf em 410x', offline: false, description: 'Read EM410x tag' },
  { command: 'lf em 410x clone', category: 'lf', subcategory: 'lf em 410x', offline: false, description: 'Clone EM410x ID to T55x7/Q5' },
  { command: 'lf em 410x sim', category: 'lf', subcategory: 'lf em 410x', offline: false, description: 'Simulate EM410x tag' },
  { command: 'lf hid reader', category: 'lf', subcategory: 'lf hid', offline: false, description: 'Read HID Prox tag' },
  { command: 'lf hid clone', category: 'lf', subcategory: 'lf hid', offline: false, description: 'Clone HID Prox tag to T55x7' },
  { command: 'lf t55xx detect', category: 'lf', subcategory: 'lf t55xx', offline: false, description: 'Detect T55x7 transponder configuration' },
  { command: 'lf t55xx dump', category: 'lf', subcategory: 'lf t55xx', offline: false, description: 'Dump T55x7 memory blocks' },
  { command: 'lf t55xx wipe', category: 'lf', subcategory: 'lf t55xx', offline: false, description: 'Wipe T55x7 to factory defaults' },
  { command: 'data plot', category: 'data', subcategory: 'data', offline: true, description: 'Show graph window (Qt plot)' },
  { command: 'data samples', category: 'data', subcategory: 'data', offline: false, description: 'Download samples from device BigBuf' },
  { command: 'data print', category: 'data', subcategory: 'data', offline: true, description: 'Print samples from GraphBuffer' },
  { command: 'trace list -t 14a', category: 'trace', subcategory: 'trace', offline: true, description: 'List and decode ISO 14443-A protocol trace' },
  { command: 'trace list -t mf', category: 'trace', subcategory: 'trace', offline: true, description: 'List and decode MIFARE protocol trace' },
  { command: 'trace list -t 7816', category: 'trace', subcategory: 'trace', offline: true, description: 'List and decode ISO 7816 APDU trace' },
];

let cachedCatalog: CommandCatalogEntry[] | null = null;

/**
 * Loads the complete Iceman command tree directly from the installed `proxmark3 -m`
 * binary so 100% of command families and subcommands are searchable in the Web UI.
 */
export async function loadCommandCatalog(): Promise<CommandCatalogEntry[]> {
  if (cachedCatalog) return cachedCatalog;

  try {
    const bin = resolveProxmarkBinary();
    const { stdout } = await execFileAsync(bin, ['-m'], {
      maxBuffer: 16 * 1024 * 1024,
      timeout: 8000,
      env: buildBinaryEnv(bin),
      windowsHide: true,
    });
    const parsed = parseMarkdownCommandCatalog(stdout);
    if (parsed.length > 50) {
      cachedCatalog = parsed;
      return parsed;
    }
  } catch {
    // Fall back to curated baseline if proxmark3 is absent in environment
  }

  cachedCatalog = FALLBACK_CATALOG;
  return FALLBACK_CATALOG;
}
