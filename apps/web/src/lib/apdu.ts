export interface ApduPreset {
  name: string;
  category: 'EMV' | 'DESFire' | 'ISO7816';
  description: string;
  cla: string;
  ins: string;
  p1: string;
  p2: string;
  data: string;
  le: string;
  flags: string;
}

/**
 * ISO/IEC 7816-4 APDU presets directly aligned with doc/BASIC.md:
 * EMV Contactless (PPSE -> Select AID -> GPO -> Read Record) and MIFARE DESFire ISO-wrapped.
 */
export const APDU_PRESETS: ApduPreset[] = [
  {
    name: 'EMV Step 1: Select PPSE',
    category: 'EMV',
    description: 'Select 2PAY.SYS.DDF01 to discover contactless payment applications',
    cla: '00',
    ins: 'A4',
    p1: '04',
    p2: '00',
    data: '325041592E5359532E4444463031',
    le: '00',
    flags: '-s -k',
  },
  {
    name: 'EMV Step 2: Select Visa AID',
    category: 'EMV',
    description: 'Select Visa Credit/Debit application (A0000000031010)',
    cla: '00',
    ins: 'A4',
    p1: '04',
    p2: '00',
    data: 'A0000000031010',
    le: '00',
    flags: '-k',
  },
  {
    name: 'EMV Step 2b: Select Mastercard AID',
    category: 'EMV',
    description: 'Select Mastercard application (A0000000041010)',
    cla: '00',
    ins: 'A4',
    p1: '04',
    p2: '00',
    data: 'A0000000041010',
    le: '00',
    flags: '-k',
  },
  {
    name: 'EMV Step 3: Get Processing Options (GPO)',
    category: 'EMV',
    description: 'Request AIP/AFL and cryptogram with empty PDOL (83 00)',
    cla: '80',
    ins: 'A8',
    p1: '00',
    p2: '00',
    data: '8300',
    le: '00',
    flags: '-k',
  },
  {
    name: 'EMV Step 4: Read Record (SFI 1, Rec 1)',
    category: 'EMV',
    description: 'Read cardholder record 1 from SFI 1 (P2 = 0x0C)',
    cla: '00',
    ins: 'B2',
    p1: '01',
    p2: '0C',
    data: '',
    le: '00',
    flags: '-k',
  },
  {
    name: 'DESFire: Select Application (0x001122)',
    category: 'DESFire',
    description: 'ISO 7816-4 wrapped DESFire SelectApplication (INS=5A)',
    cla: '90',
    ins: '5A',
    p1: '00',
    p2: '00',
    data: '221100',
    le: '00',
    flags: '-s -k',
  },
  {
    name: 'DESFire: Get Version',
    category: 'DESFire',
    description: 'Retrieve hardware/software version & storage size (INS=60)',
    cla: '90',
    ins: '60',
    p1: '00',
    p2: '00',
    data: '',
    le: '00',
    flags: '-s -k',
  },
  {
    name: 'DESFire: Get Application IDs',
    category: 'DESFire',
    description: 'List 3-byte Application IDs on the PICC (INS=6A)',
    cla: '90',
    ins: '6A',
    p1: '00',
    p2: '00',
    data: '',
    le: '00',
    flags: '-s -k',
  },
  {
    name: 'DESFire: Commit Transaction',
    category: 'DESFire',
    description: 'Atomic anti-tearing CommitTransaction (INS=C7)',
    cla: '90',
    ins: 'C7',
    p1: '00',
    p2: '00',
    data: '',
    le: '00',
    flags: '-k',
  },
  {
    name: 'ISO 7816: Select NDEF Tag App',
    category: 'ISO7816',
    description: 'Select NFC Forum Type 4 NDEF Application (D2760000850101)',
    cla: '00',
    ins: 'A4',
    p1: '04',
    p2: '00',
    data: 'D2760000850101',
    le: '00',
    flags: '-s -k',
  },
];

export function buildApduHex(fields: {
  cla: string;
  ins: string;
  p1: string;
  p2: string;
  data: string;
  le: string;
}): string {
  const clean = (s: string) => s.replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  const cla = clean(fields.cla).padStart(2, '0').slice(0, 2);
  const ins = clean(fields.ins).padStart(2, '0').slice(0, 2);
  const p1 = clean(fields.p1).padStart(2, '0').slice(0, 2);
  const p2 = clean(fields.p2).padStart(2, '0').slice(0, 2);
  const data = clean(fields.data);
  const le = clean(fields.le);

  let hex = `${cla}${ins}${p1}${p2}`;
  if (data.length > 0) {
    const byteLen = Math.floor(data.length / 2);
    const lc = byteLen.toString(16).padStart(2, '0').toUpperCase();
    hex += `${lc}${data}`;
  }
  if (le.length > 0) {
    hex += le.padStart(2, '0').slice(0, 2);
  }
  return hex;
}
