import { stripAnsi } from './ansi.js';
import {
  ApduResponse,
  ApduResponseSchema,
  CardFamily,
  CardResult,
  CardResultSchema,
  HwTune,
  HwTuneSchema,
  HwVersion,
  HwVersionSchema,
  TraceFrame,
  TraceFrameSchema,
  WaveformData,
  WaveformDataSchema,
} from './schemas.js';

const NO_CARD_PATTERNS = [
  /No known\/supported 13\.56 MHz tags found/i,
  /No known 125\/134 kHz tags found/i,
  /Can't select card/i,
  /No tag found/i,
  /No card found/i,
  /Can't select any tag/i,
  /iso14443a card select failed/i,
  /No EM410x tag found/i,
  /No HID Prox tag found/i,
  /Could not detect modulation automatically/i,
];

function normalizeHex(val: string | undefined): string | undefined {
  if (!val) return undefined;
  const cleaned = val
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\(.*?\)/g, '')
    .trim();
  return cleaned.length > 0 ? cleaned.toUpperCase() : undefined;
}

export function parseCardOutput(command: string, rawStdout: string): CardResult {
  const clean = stripAnsi(rawStdout);
  const now = new Date().toISOString();
  const cmdLower = command.trim().toLowerCase();

  // Check for explicit no-card responses (when no UID / ID / IDm was extracted)
  const uidMatch =
    clean.match(/\[\+\]\s*UID\s*:\s*([0-9A-Fa-f ]+)/i) ??
    clean.match(/UID\s*:\s*([0-9A-Fa-f]{2}(?:\s+[0-9A-Fa-f]{2})+)/i);
  const atqaMatch = clean.match(/ATQA\s*:\s*([0-9A-Fa-f ]+)/i);
  const sakMatch = clean.match(/SAK\s*:\s*([0-9A-Fa-f]{2})/i);
  const atsMatch = clean.match(/ATS\s*:\s*([0-9A-Fa-f ]+)/i);
  const prngMatch = clean.match(/Prng detection\s*:\s*(.+)/i);
  const magicMatch = clean.match(/Magic capabilities\s*:\s*(.+)/i);

  // FeliCa
  const idmMatch = clean.match(/IDm\s*[:.]*\s*([0-9A-Fa-f ]+)/i);
  const pmmMatch = clean.match(/PMm\s*[:.]*\s*([0-9A-Fa-f ]+)/i);
  const sysCodeMatch = clean.match(/System Code\s*[:.]*\s*([0-9A-Fa-f ]+)/i);

  // LF EM410x / HID / Indala / AWID / T55xx / FDX-B
  const emIdMatch =
    clean.match(/EM\s*410x\s*ID\s*([0-9A-Fa-f]+)/i) ??
    clean.match(/EM410x\s+pattern\s+found[\s\S]*?ID\s*:\s*([0-9A-Fa-f]+)/i);
  const hidMatch = clean.match(/HID Prox|H10301|Indala|AWID/i);
  const fcMatch = clean.match(/\bFC\s*[:=]\s*(\d+)/i);
  const cnMatch = clean.match(/\bCN\s*[:=]\s*(\d+)/i);
  const hidFormatMatch = clean.match(/\[([A-Za-z0-9_-]+)\]\s*(?:HID|Indala|AWID)/i);
  const hidRawMatch = clean.match(/Raw\s*:\s*([0-9A-Fa-f]+)/i);
  const t55xxMatch = clean.match(/T55x7|T5577|T5555|Q5/i);
  const lfModMatch = clean.match(/Modulation\s*:\s*([A-Za-z0-9/ _-]+)/i);

  // EMV fields
  const emvAids: Array<{ aid: string; label?: string; priority?: string }> = [];
  const aidRegex = /AID\s*[:=]\s*([0-9A-Fa-f]{10,32})(?:.*?(?:Label|Name)\s*[:=]\s*([^\n\r,]+))?/gi;
  let aidExec: RegExpExecArray | null;
  while ((aidExec = aidRegex.exec(clean)) !== null) {
    const aid = aidExec[1].toUpperCase();
    if (!emvAids.some((a) => a.aid === aid)) {
      emvAids.push({ aid, label: aidExec[2]?.trim() });
    }
  }
  const emvAppLabelMatch =
    clean.match(/Application Label\s*:\s*(.+)/i) ??
    clean.match(/Preferred Name\s*:\s*(.+)/i);
  const emvPanMatch =
    clean.match(/PAN\s*[:=]\s*([0-9 *X-]{12,24})/i) ??
    clean.match(/Application Primary Account Number.*?:\s*([0-9 *X-]{12,24})/i);
  const emvExpMatch = clean.match(/Expiration Date\s*:\s*([0-9/-]+)/i);
  const emvHolderMatch = clean.match(/Cardholder Name\s*:\s*(.+)/i);

  // DESFire fields
  const desfireMatch = /DESFire/i.test(clean);
  const desfireVerMatch = clean.match(/(MIFARE DESFire[^\n\r]*)/i);
  const desfireMemMatch = clean.match(/Free memory\s*:\s*([^\n\r]+)/i);
  const desfireAppIds: string[] = [];
  const aidDesfireRegex = /AID\s*:\s*(?:0x)?([0-9A-Fa-f]{6})\b/gi;
  let dExec: RegExpExecArray | null;
  while ((dExec = aidDesfireRegex.exec(clean)) !== null) {
    const id = dExec[1].toUpperCase();
    if (!desfireAppIds.includes(id)) desfireAppIds.push(id);
  }

  // Hints
  const hints: string[] = [];
  for (const line of clean.split('\n')) {
    const m = line.match(/\[\?\]\s*(.+)/);
    if (m && m[1].trim()) {
      hints.push(m[1].trim());
    }
  }

  const hasAnyTagSignal = Boolean(
    uidMatch ||
      idmMatch ||
      emIdMatch ||
      (hidMatch && (fcMatch || cnMatch || hidRawMatch)) ||
      (t55xxMatch && /Chip type|Configuration|Valid T55xx/i.test(clean)) ||
      emvAids.length > 0 ||
      emvPanMatch ||
      desfireMatch
  );

  if (!hasAnyTagSignal) {
    const isNoCard = NO_CARD_PATTERNS.some((re) => re.test(clean));
    return CardResultSchema.parse({
      status: isNoCard ? 'no_card' : 'no_card',
      frequency: cmdLower.startsWith('lf') ? 'LF' : cmdLower.startsWith('hf') || cmdLower.startsWith('emv') ? 'HF' : 'UNKNOWN',
      family: 'UNKNOWN',
      cardName: 'No Card Detected',
      hints,
      command,
      rawOutput: clean,
      timestamp: now,
    });
  }

  // Classify frequency & family
  let frequency: 'HF' | 'LF' | 'UNKNOWN' = 'UNKNOWN';
  let family: CardFamily = 'UNKNOWN';
  let cardName = 'Unknown Tag';

  if (emIdMatch) {
    frequency = 'LF';
    family = 'EM410X';
    cardName = 'EM410x (125 kHz)';
  } else if (/HID Prox|H10301/i.test(clean)) {
    frequency = 'LF';
    family = 'HID_PROX';
    cardName = 'HID Prox (125 kHz)';
  } else if (/Indala/i.test(clean)) {
    frequency = 'LF';
    family = 'INDALA';
    cardName = 'Indala (125 kHz)';
  } else if (/AWID/i.test(clean)) {
    frequency = 'LF';
    family = 'AWID';
    cardName = 'AWID (125 kHz)';
  } else if (t55xxMatch && /Chip type|Valid T55xx|T55x7|T5577/i.test(clean)) {
    frequency = 'LF';
    family = 'T55XX';
    cardName = 'T55x7 / T5577 Transponder (125 kHz)';
  } else if (/FDX-B/i.test(clean)) {
    frequency = 'LF';
    family = 'FDX_B';
    cardName = 'FDX-B Animal ID (134.2 kHz)';
  } else if (emvAids.length > 0 || emvPanMatch || /EMV|PPSE|2PAY\.SYS\.DDF01/i.test(clean)) {
    frequency = 'HF';
    family = 'EMV';
    cardName = emvAppLabelMatch?.[1]?.trim() || 'EMV Payment Card (ISO 14443-A / 7816-4)';
  } else if (desfireMatch) {
    frequency = 'HF';
    family = 'MIFARE_DESFIRE';
    cardName = desfireVerMatch?.[1]?.trim() || 'MIFARE DESFire';
  } else if (idmMatch || /FeliCa|ISO\s*18092/i.test(clean)) {
    frequency = 'HF';
    family = 'FELICA';
    cardName = 'FeliCa (Sony ISO 18092)';
  } else if (/MIFARE Classic/i.test(clean)) {
    frequency = 'HF';
    family = 'MIFARE_CLASSIC';
    const sizeMatch = clean.match(/MIFARE Classic\s*(1K|4K|Mini|EV1[^\n\r]*)/i);
    cardName = sizeMatch ? `MIFARE Classic ${sizeMatch[1].trim()}` : 'MIFARE Classic';
  } else if (/Ultralight|NTAG/i.test(clean)) {
    frequency = 'HF';
    family = 'MIFARE_ULTRALIGHT';
    const ntMatch = clean.match(/(NTAG\s*\d+[A-Za-z]*|MIFARE Ultralight[^\n\r]*)/i);
    cardName = ntMatch ? ntMatch[1].trim() : 'MIFARE Ultralight / NTAG';
  } else if (/iCLASS|Picopass/i.test(clean)) {
    frequency = 'HF';
    family = 'ICLASS';
    cardName = 'HID iCLASS / Picopass';
  } else if (/ISO\s*15693|ISO15693/i.test(clean)) {
    frequency = 'HF';
    family = 'ISO15693';
    cardName = 'ISO 15693 (Vicinity)';
  } else if (/ISO\s*14443-B|14b/i.test(clean)) {
    frequency = 'HF';
    family = 'ISO14443B';
    cardName = 'ISO 14443-B';
  } else if (uidMatch) {
    frequency = 'HF';
    family = 'ISO14443A';
    cardName = 'ISO 14443-A Tag';
  }

  const lfObj =
    frequency === 'LF'
      ? {
          chipset:
            family === 'EM410X'
              ? 'EM410x'
              : family === 'HID_PROX'
                ? 'HID Prox'
                : family === 'T55XX'
                  ? 'T55x7'
                  : family,
          cardId: emIdMatch?.[1]?.toUpperCase() ?? hidRawMatch?.[1]?.toUpperCase(),
          facilityCode: fcMatch?.[1],
          cardNumber: cnMatch?.[1],
          format: hidFormatMatch?.[1],
          modulation: lfModMatch?.[1]?.trim(),
          rawHex: hidRawMatch?.[1]?.toUpperCase() ?? emIdMatch?.[1]?.toUpperCase(),
        }
      : undefined;

  const felicaObj =
    family === 'FELICA'
      ? {
          idm: normalizeHex(idmMatch?.[1]),
          pmm: normalizeHex(pmmMatch?.[1]),
          systemCode: normalizeHex(sysCodeMatch?.[1]),
        }
      : undefined;

  const emvObj =
    family === 'EMV' || emvAids.length > 0 || emvPanMatch
      ? {
          aids: emvAids,
          pan: emvPanMatch?.[1]?.trim(),
          expiry: emvExpMatch?.[1]?.trim(),
          cardholderName: emvHolderMatch?.[1]?.trim(),
          applicationLabel: emvAppLabelMatch?.[1]?.trim(),
        }
      : undefined;

  const desfireObj =
    family === 'MIFARE_DESFIRE'
      ? {
          chipVersion: desfireVerMatch?.[1]?.trim(),
          freeMemory: desfireMemMatch?.[1]?.trim(),
          appIds: desfireAppIds,
        }
      : undefined;

  return CardResultSchema.parse({
    status: 'detected',
    frequency,
    family,
    cardName,
    uid: normalizeHex(uidMatch?.[1]) ?? felicaObj?.idm ?? lfObj?.cardId,
    atqa: normalizeHex(atqaMatch?.[1]),
    sak: normalizeHex(sakMatch?.[1]),
    ats: normalizeHex(atsMatch?.[1]),
    prng: prngMatch?.[1]?.trim(),
    magicType: magicMatch?.[1]?.trim(),
    felica: felicaObj,
    emv: emvObj,
    desfire: desfireObj,
    lf: lfObj,
    hints,
    command,
    rawOutput: clean,
    timestamp: now,
  });
}

export function parseHwVersion(rawStdout: string): HwVersion {
  const clean = stripAnsi(rawStdout);
  const clientMatch = clean.match(/^\s*client:\s*(.+)$/im);
  const bootromMatch = clean.match(/^\s*bootrom:\s*(.+)$/im);
  const osMatch = clean.match(/^\s*os:\s*(.+)$/im);
  const mcuMatch = clean.match(/uC:\s*(.+)/i);
  const flashMatch = clean.match(/External flash:\s*(.+)|Flash memory:\s*(\d+)\s*KB|AT91SAM7S(\d+)/i);

  let platform: 'PM3GENERIC' | 'PM3RDV4' | 'PM5' | 'UNKNOWN' = 'UNKNOWN';
  if (/PM3GENERIC|Proxmark3 Easy|Generic/i.test(clean)) {
    platform = 'PM3GENERIC';
  } else if (/PM3RDV4|RDV4/i.test(clean)) {
    platform = 'PM3RDV4';
  } else if (/PM5|Proxmark5/i.test(clean)) {
    platform = 'PM5';
  }

  let flashSizeKb: number | undefined;
  if (flashMatch) {
    const num = Number(flashMatch[2] ?? flashMatch[3]);
    if (!Number.isNaN(num) && num > 0) flashSizeKb = num;
  }

  const clientHash = clientMatch?.[1]?.match(/v\d+\.\d+(?:-[a-z0-9]+)?/i)?.[0];
  const osHash = osMatch?.[1]?.match(/v\d+\.\d+(?:-[a-z0-9]+)?/i)?.[0];
  const versionMatch =
    clientHash && osHash ? clientHash.toLowerCase() === osHash.toLowerCase() : null;

  return HwVersionSchema.parse({
    clientVersion: clientMatch?.[1]?.trim(),
    bootromVersion: bootromMatch?.[1]?.trim(),
    osVersion: osMatch?.[1]?.trim(),
    platform,
    versionMatch,
    mcu: mcuMatch?.[1]?.trim(),
    flashSizeKb,
    rawOutput: clean,
  });
}

export function parseHwTune(rawStdout: string): HwTune {
  const clean = stripAnsi(rawStdout);
  const lf125Match =
    clean.match(/LF antenna:\s*([0-9.]+)\s*V\s*@\s*125\.00\s*kHz/i) ??
    clean.match(/125\.00\s*kHz\s*:\s*([0-9.]+)\s*V/i);
  const lf134Match =
    clean.match(/LF antenna:\s*([0-9.]+)\s*V\s*@\s*134\.\d+\s*kHz/i) ??
    clean.match(/134\.\d+\s*kHz\s*:\s*([0-9.]+)\s*V/i);
  const lfPeakMatch = clean.match(/optimal\s*:\s*([0-9.]+)\s*V\s*@\s*([0-9.]+)\s*kHz/i);
  const hfMatch =
    clean.match(/HF antenna:\s*([0-9.]+)\s*V\s*@\s*13\.56\s*MHz/i) ??
    clean.match(/13\.56\s*MHz\s*:\s*([0-9.]+)\s*V/i);

  const toMv = (m: RegExpMatchArray | null, idx = 1): number | null => {
    if (!m || !m[idx]) return null;
    const v = Number(m[idx]);
    return Number.isFinite(v) ? Math.round(v * 1000) : null;
  };

  const lf125VoltageMv = toMv(lf125Match);
  const lf134VoltageMv = toMv(lf134Match);
  const lfPeakVoltageMv = toMv(lfPeakMatch, 1) ?? lf125VoltageMv;
  const lfPeakFreqKhz = lfPeakMatch?.[2] ? Number(lfPeakMatch[2]) : null;
  const hfVoltageMv = toMv(hfMatch);

  const lfAntennaOk = /LF antenna is OK/i.test(clean)
    ? true
    : /LF antenna is unusable|LF antenna.*marginal/i.test(clean)
      ? false
      : lfPeakVoltageMv !== null
        ? lfPeakVoltageMv >= 10000
        : null;

  const hfAntennaOk = /HF antenna is OK/i.test(clean)
    ? true
    : /HF antenna is unusable|HF antenna.*marginal/i.test(clean)
      ? false
      : hfVoltageMv !== null
        ? hfVoltageMv >= 10000
        : null;

  return HwTuneSchema.parse({
    lf125VoltageMv,
    lf134VoltageMv,
    lfPeakVoltageMv,
    lfPeakFreqKhz,
    hfVoltageMv,
    lfAntennaOk,
    hfAntennaOk,
    timestamp: new Date().toISOString(),
    rawOutput: clean,
  });
}

export function parseTraceList(rawStdout: string): TraceFrame[] {
  const clean = stripAnsi(rawStdout);
  const frames: TraceFrame[] = [];
  const lines = clean.split('\n');

  // Matches standard Iceman trace list table rows:
  //       0 |     992 | Rdr | 26                                |     | REQA
  //    2224 |    4592 | Tag | 04  00                            |     |
  //    7040 |    9504 | Rdr | 93  20                            |     | ANTICOLL
  const rowRegex =
    /^\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(Rdr|Tag)\s*\|\s*([0-9A-Fa-f !]+?)\s*\|\s*(ok|!crc|[^|]*)\s*\|\s*(.*)$/i;

  for (const line of lines) {
    const m = line.match(rowRegex);
    if (!m) continue;
    const crcRaw = m[5].trim().toLowerCase();
    let crcOk: boolean | null = null;
    if (crcRaw === 'ok') crcOk = true;
    else if (crcRaw.includes('!') || crcRaw === 'bad' || crcRaw === 'err') crcOk = false;

    frames.push(
      TraceFrameSchema.parse({
        index: frames.length,
        start: Number(m[1]),
        end: Number(m[2]),
        src: m[3].toLowerCase() === 'rdr' ? 'Rdr' : m[3].toLowerCase() === 'tag' ? 'Tag' : 'Unknown',
        dataHex: m[4].replace(/\s+/g, ' ').trim().toUpperCase(),
        crcOk,
        annotation: m[6].trim(),
      })
    );
  }
  return frames;
}

export function parseWaveformSamples(rawStdout: string, source = 'data print'): WaveformData {
  const clean = stripAnsi(rawStdout);
  const samples: number[] = [];

  for (const line of clean.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('[') || trimmed.startsWith('#')) continue;
    // Accept integer or float lists (comma/space separated) or indexed `0: -12`
    const strippedIndex = trimmed.replace(/^\d+\s*:\s*/, '');
    if (/^[-+]?\d+(?:[,\s]+[-+]?\d+)*$/.test(strippedIndex)) {
      const nums = strippedIndex.split(/[,\s]+/).map(Number);
      for (const n of nums) {
        if (Number.isFinite(n) && n >= -256 && n <= 256) {
          samples.push(n);
        }
      }
    }
  }

  let min = 0;
  let max = 0;
  if (samples.length > 0) {
    min = Math.min(...samples);
    max = Math.max(...samples);
  }

  return WaveformDataSchema.parse({
    samples,
    min,
    max,
    source,
    timestamp: new Date().toISOString(),
  });
}

const SW_MEANINGS: Record<string, string> = {
  '9000': 'OK — Command completed normally',
  '6100': 'More response bytes available (GET RESPONSE)',
  '6283': 'Selected file invalidated',
  '6300': 'Verification failed / Authentication error',
  '6700': 'Wrong length (Lc/Le)',
  '6982': 'Security status not satisfied',
  '6983': 'Authentication method blocked',
  '6984': 'Referenced data invalidated',
  '6985': 'Conditions of use not satisfied',
  '6A81': 'Function not supported',
  '6A82': 'File or application not found',
  '6A83': 'Record not found',
  '6A86': 'Incorrect P1 or P2',
  '6D00': 'Instruction (INS) not supported or invalid',
  '6E00': 'Class (CLA) not supported',
  '6F00': 'Technical / unknown internal error',
  '9100': 'DESFire OK — Operation succeeded',
  '91AF': 'DESFire Additional frame expected (AF)',
  '91AE': 'DESFire Authentication error',
  '919D': 'DESFire Permission denied',
  '91A0': 'DESFire Application ID not found',
  '91F0': 'DESFire File not found',
};

export function parseApduOutput(requestHex: string, rawStdout: string): ApduResponse {
  const clean = stripAnsi(rawStdout);
  // Iceman `hf 14a apdu` typically outputs:
  // <<< 6F 2E 84 0E ... 90 00
  // or `APDU response: ...`
  const rxMatch =
    clean.match(/<<<\s*([0-9A-Fa-f ]+)/) ??
    clean.match(/APDU\s*response\s*:\s*([0-9A-Fa-f ]+)/i) ??
    clean.match(/\[\+\]\s*([0-9A-Fa-f]{2}(?:\s+[0-9A-Fa-f]{2})+)\s*$/m);

  const bytes = rxMatch
    ? rxMatch[1]
        .trim()
        .split(/\s+/)
        .filter((b) => /^[0-9A-Fa-f]{2}$/.test(b))
        .map((b) => b.toUpperCase())
    : [];

  const sw1 = bytes.length >= 2 ? bytes[bytes.length - 2] : '';
  const sw2 = bytes.length >= 2 ? bytes[bytes.length - 1] : '';
  const statusHex = sw1 && sw2 ? `${sw1}${sw2}` : '';
  const dataHex = bytes.length >= 2 ? bytes.slice(0, -2).join(' ') : bytes.join(' ');
  const statusMeaning =
    SW_MEANINGS[statusHex] ??
    (sw1 === '61'
      ? `Response bytes still available (${parseInt(sw2, 16)} bytes)`
      : sw1 === '6C'
        ? `Wrong Le length — retry with Le=${sw2}`
        : statusHex
          ? `Status ${statusHex}`
          : 'No APDU response parsed');

  return ApduResponseSchema.parse({
    requestHex: requestHex.trim().toUpperCase(),
    responseHex: bytes.join(' '),
    dataHex,
    sw1,
    sw2,
    statusHex,
    statusMeaning,
    rawOutput: clean,
  });
}
