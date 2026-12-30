import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CardResultSchema,
  parseApduOutput,
  parseCardOutput,
  parseHwTune,
  parseHwVersion,
  parseMarkdownCommandCatalog,
  parseTraceList,
  parseWaveformSamples,
  stripAnsi,
} from '@pm3/shared';
import { MockPM3Transport } from '../apps/bridge/src/mockTransport.js';
import { SerialMutex } from '../apps/bridge/src/mutex.js';
import { buildBinaryEnv, parseWindowsPnPPorts } from '../apps/bridge/src/serial.js';

const FIXTURES_DIR = path.resolve(__dirname, 'fixtures');
const readFixture = (name: string) => fs.readFileSync(path.join(FIXTURES_DIR, name), 'utf8');

describe('ANSI sanitization', () => {
  it('strips color codes and normalizes line endings', () => {
    const raw = '\x1b[32m[+]\x1b[0m  UID: DE AD BE EF\r\n\x1b[31m[-]\x1b[0m error\r\n';
    expect(stripAnsi(raw)).toBe('[+]  UID: DE AD BE EF\n[-] error\n');
  });
});

describe('Fixture-based card parsers + Zod validation', () => {
  it('parses MIFARE Classic 1K (with magic & PRNG flags)', () => {
    const res = parseCardOutput('hf search', readFixture('hf_search_mifare_classic.txt'));
    expect(() => CardResultSchema.parse(res)).not.toThrow();
    expect(res.status).toBe('detected');
    expect(res.frequency).toBe('HF');
    expect(res.family).toBe('MIFARE_CLASSIC');
    expect(res.uid).toBe('DE AD BE EF');
    expect(res.atqa).toBe('00 04');
    expect(res.sak).toBe('08');
    expect(res.magicType).toBe('Gen 1a');
    expect(res.prng).toBe('weak');
  });

  it('parses MIFARE DESFire EV2', () => {
    const res = parseCardOutput('hf search', readFixture('hf_search_desfire.txt'));
    expect(res.status).toBe('detected');
    expect(res.family).toBe('MIFARE_DESFIRE');
    expect(res.uid).toBe('04 52 8A 92 4B 61 80');
    expect(res.ats).toBe('06 75 77 81 02 80');
    expect(res.desfire?.appIds).toEqual(['001122', 'F51101']);
  });

  it('parses EMV payment card', () => {
    const res = parseCardOutput('emv scan', readFixture('hf_search_emv.txt'));
    expect(res.status).toBe('detected');
    expect(res.family).toBe('EMV');
    expect(res.emv?.pan).toBe('4111 **** **** 1111');
    expect(res.emv?.aids[0]?.aid).toBe('A0000000031010');
    expect(res.emv?.applicationLabel).toBe('VISA CREDIT');
  });

  it('parses FeliCa transit card', () => {
    const res = parseCardOutput('hf search', readFixture('hf_search_felica.txt'));
    expect(res.status).toBe('detected');
    expect(res.family).toBe('FELICA');
    expect(res.felica?.idm).toBe('01 10 04 12 34 56 78 9A');
    expect(res.felica?.systemCode).toBe('00 03');
  });

  it('parses LF EM410x tag', () => {
    const res = parseCardOutput('lf search', readFixture('lf_search_em410x.txt'));
    expect(res.status).toBe('detected');
    expect(res.frequency).toBe('LF');
    expect(res.family).toBe('EM410X');
    expect(res.lf?.cardId).toBe('0F0368568B');
  });

  it('parses LF HID Prox H10301 tag', () => {
    const res = parseCardOutput('lf search', readFixture('lf_search_hid.txt'));
    expect(res.status).toBe('detected');
    expect(res.family).toBe('HID_PROX');
    expect(res.lf?.facilityCode).toBe('118');
    expect(res.lf?.cardNumber).toBe('42051');
  });

  it('handles No Tag Found gracefully as a typed no_card state', () => {
    const res = parseCardOutput('hf search', readFixture('no_card.txt'));
    expect(res.status).toBe('no_card');
    expect(res.frequency).toBe('HF');
    expect(res.cardName).toBe('No Card Detected');
  });
});

describe('Hardware, Trace, Waveform, APDU & Catalog parsers', () => {
  it('parses hw version and checks Client/OS version match & PM3GENERIC platform', () => {
    const ver = parseHwVersion(readFixture('hw_version_generic.txt'));
    expect(ver.platform).toBe('PM3GENERIC');
    expect(ver.versionMatch).toBe(true);
    expect(ver.flashSizeKb).toBe(512);
  });

  it('parses hw tune LF/HF antenna voltages', () => {
    const tune = parseHwTune(readFixture('hw_tune.txt'));
    expect(tune.lf125VoltageMv).toBe(28450);
    expect(tune.lf134VoltageMv).toBe(14900);
    expect(tune.hfVoltageMv).toBe(26180);
    expect(tune.lfAntennaOk).toBe(true);
    expect(tune.hfAntennaOk).toBe(true);
  });

  it('parses trace list frames with TX/RX and CRC status', () => {
    const frames = parseTraceList(readFixture('trace_list_14a.txt'));
    expect(frames.length).toBe(6);
    expect(frames[0]).toMatchObject({ src: 'Rdr', dataHex: '26', annotation: 'REQA' });
    expect(frames[4]).toMatchObject({ src: 'Rdr', crcOk: true, annotation: 'SELECT_UID' });
  });

  it('parses ISO 7816-4 APDU response & SW1/SW2', () => {
    const apdu = parseApduOutput(
      '00A404000E325041592E5359532E444446303100',
      '[+] <<< 6F 04 84 02 90 00'
    );
    expect(apdu.statusHex).toBe('9000');
    expect(apdu.dataHex).toBe('6F 04 84 02');
    expect(apdu.statusMeaning).toContain('OK');
  });

  it('parses waveform numeric samples', () => {
    const wf = parseWaveformSamples('[+] samples\n-100 -50 0 50 100\n90 -90');
    expect(wf.samples).toEqual([-100, -50, 0, 50, 100, 90, -90]);
    expect(wf.min).toBe(-100);
    expect(wf.max).toBe(100);
  });

  it('parses proxmark3 -m and -t markdown command catalogs', () => {
    const md = `### hf mf\n|command |offline |description\n|------- |------- |-----------\n|\`hf mf autopwn          \`|N       |\`Automated MIFARE Classic key recovery\`\ndata plot |Y |Show graph window\n`;
    const entries = parseMarkdownCommandCatalog(md);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ command: 'hf mf autopwn', category: 'hf', offline: false, description: 'Automated MIFARE Classic key recovery' });
    expect(entries[1]).toMatchObject({ command: 'data plot', category: 'data', offline: true });
  });
});

describe('SerialMutex & MockPM3Transport', () => {
  it('enforces single-flight serial execution order', async () => {
    const mutex = new SerialMutex();
    const order: string[] = [];

    const p1 = mutex.runExclusive('first', async () => {
      order.push('start-1');
      await new Promise((r) => setTimeout(r, 25));
      order.push('end-1');
      return 1;
    });

    const p2 = mutex.runExclusive('second', async () => {
      order.push('start-2');
      order.push('end-2');
      return 2;
    });

    const results = await Promise.all([p1, p2]);
    expect(results).toEqual([1, 2]);
    expect(order).toEqual(['start-1', 'end-1', 'start-2', 'end-2']);
  });

  it('runs commands offline via MockPM3Transport across virtual card profiles', async () => {
    const mutex = new SerialMutex();
    const transport = new MockPM3Transport(mutex, () => {});
    await transport.connect();

    transport.setProfile('emv_visa');
    const emvRes = await transport.run('hf search');
    const parsedEmv = parseCardOutput('hf search', emvRes.rawOutput);
    expect(parsedEmv.family).toBe('EMV');

    transport.setProfile('no_card');
    const emptyRes = await transport.run('hf search');
    const parsedEmpty = parseCardOutput('hf search', emptyRes.rawOutput);
    expect(parsedEmpty.status).toBe('no_card');

    await transport.disconnect();
    expect(transport.isConnected()).toBe(false);
  });
});

describe('Windows serial port parsing & binary env', () => {
  it('parses single and array Win32_PnPEntity JSON payloads and detects Proxmark3 VID/PID', () => {
    const single = JSON.stringify({
      Name: 'USB Serial Device (COM3)',
      DeviceID: 'USB\\VID_9AC4&PID_4B8F\\ICEMAN',
      Manufacturer: 'Microsoft',
    });
    expect(parseWindowsPnPPorts(single)).toEqual([
      {
        path: 'COM3',
        vendorName: 'Microsoft',
        productName: 'USB Serial Device',
        serialNumber: 'ICEMAN',
        vendorId: '0x9ac4',
        productId: '0x4b8f',
        isProxmark3: true,
      },
    ]);

    const multi = JSON.stringify([
      {
        Name: 'Communications Port (COM1)',
        DeviceID: 'ACPI\\PNP0501\\0',
        Manufacturer: '(Standard port types)',
      },
      {
        Name: 'Proxmark3 (COM7)',
        DeviceID: 'USB\\VID_2D2D&PID_504D\\123456',
        Manufacturer: 'Proxmark',
      },
    ]);
    const ports = parseWindowsPnPPorts(multi);
    expect(ports).toHaveLength(2);
    expect(ports[0].isProxmark3).toBe(false);
    expect(ports[1]).toMatchObject({ path: 'COM7', vendorId: '0x2d2d', isProxmark3: true });
  });

  it('prepends the binary directory to PATH so sibling DLLs resolve', () => {
    const env = buildBinaryEnv('C:\\pm3\\bin\\proxmark3.exe', { PATH: 'C:\\Windows\\System32' });
    expect(env.PATH?.startsWith('C:\\pm3\\bin')).toBe(true);
    expect(env.TERM).toBe('xterm-256color');
  });
});
