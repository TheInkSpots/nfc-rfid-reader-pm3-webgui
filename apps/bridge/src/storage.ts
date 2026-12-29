import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  CardResult,
  ScanHistoryItem,
  ScanHistoryItemSchema,
  WorkspaceFile,
  WorkspaceFileSchema,
} from '@pm3/shared';

export interface HexBlock {
  blockIndex: number;
  sector: number;
  isTrailer: boolean;
  hex: string;
  ascii: string;
  trailer?: {
    keyA: string;
    accessBits: string;
    keyB: string;
  };
}

export interface FileInspection {
  file: WorkspaceFile;
  totalBytes: number;
  isMifareClassic1k: boolean;
  isMifareClassic4k: boolean;
  blocks: HexBlock[];
  textPreview?: string;
}

export class LocalStorageManager {
  private readonly rootDir: string;
  private readonly dumpsDir: string;
  private readonly keysDir: string;
  private readonly historyPath: string;

  constructor(rootDir: string) {
    this.rootDir = rootDir;
    this.dumpsDir = path.join(rootDir, 'dumps');
    this.keysDir = path.join(rootDir, 'keys');
    this.historyPath = path.join(rootDir, 'history.json');
    this.ensureDirs();
  }

  private ensureDirs(): void {
    fs.mkdirSync(this.dumpsDir, { recursive: true });
    fs.mkdirSync(this.keysDir, { recursive: true });
  }

  public getDumpsDir(): string {
    return this.dumpsDir;
  }

  public getKeysDir(): string {
    return this.keysDir;
  }

  private dirForKind(kind: 'dump' | 'key'): string {
    return kind === 'dump' ? this.dumpsDir : this.keysDir;
  }

  private sanitizeName(name: string): string {
    const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!base || base === '.' || base === '..') {
      throw new Error('Invalid file name');
    }
    return base;
  }

  public listFiles(): WorkspaceFile[] {
    this.ensureDirs();
    const results: WorkspaceFile[] = [];

    for (const kind of ['dump', 'key'] as const) {
      const dir = this.dirForKind(kind);
      const entries = fs.readdirSync(dir);
      for (const name of entries) {
        if (name.startsWith('.')) continue;
        const full = path.join(dir, name);
        const stat = fs.statSync(full);
        if (!stat.isFile()) continue;
        results.push(
          WorkspaceFileSchema.parse({
            name,
            kind,
            size: stat.size,
            mtime: stat.mtime.toISOString(),
            ext: path.extname(name).toLowerCase(),
          })
        );
      }
    }

    return results.sort((a, b) => b.mtime.localeCompare(a.mtime));
  }

  public saveFile(kind: 'dump' | 'key', rawName: string, content: Buffer): WorkspaceFile {
    this.ensureDirs();
    const name = this.sanitizeName(rawName);
    const full = path.join(this.dirForKind(kind), name);
    fs.writeFileSync(full, content);
    const stat = fs.statSync(full);
    return WorkspaceFileSchema.parse({
      name,
      kind,
      size: stat.size,
      mtime: stat.mtime.toISOString(),
      ext: path.extname(name).toLowerCase(),
    });
  }

  public readFile(kind: 'dump' | 'key', rawName: string): { file: WorkspaceFile; buffer: Buffer } {
    const name = this.sanitizeName(rawName);
    const full = path.join(this.dirForKind(kind), name);
    if (!fs.existsSync(full)) {
      throw new Error(`File not found: ${name}`);
    }
    const stat = fs.statSync(full);
    return {
      file: WorkspaceFileSchema.parse({
        name,
        kind,
        size: stat.size,
        mtime: stat.mtime.toISOString(),
        ext: path.extname(name).toLowerCase(),
      }),
      buffer: fs.readFileSync(full),
    };
  }

  public deleteFile(kind: 'dump' | 'key', rawName: string): void {
    const name = this.sanitizeName(rawName);
    const full = path.join(this.dirForKind(kind), name);
    if (fs.existsSync(full)) {
      fs.unlinkSync(full);
    }
  }

  public inspectFile(kind: 'dump' | 'key', rawName: string): FileInspection {
    const { file, buffer } = this.readFile(kind, rawName);

    // If .dic, .txt, .json, or .eml, provide text preview (and convert .eml hex lines to binary for block view)
    let rawBytes = buffer;
    let textPreview: string | undefined;

    if (file.ext === '.dic' || file.ext === '.txt' || file.ext === '.json') {
      textPreview = buffer.toString('utf8').slice(0, 64_000);
    } else if (file.ext === '.eml') {
      const text = buffer.toString('utf8');
      textPreview = text.slice(0, 64_000);
      const hexLines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => /^[0-9A-Fa-f]{8,64}$/.test(l));
      if (hexLines.length > 0) {
        rawBytes = Buffer.from(hexLines.join(''), 'hex');
      }
    }

    const isMifareClassic1k = rawBytes.length === 1024;
    const isMifareClassic4k = rawBytes.length === 4096;
    const blocks: HexBlock[] = [];
    const maxBytes = Math.min(rawBytes.length, 4096);

    for (let offset = 0; offset < maxBytes; offset += 16) {
      const slice = rawBytes.subarray(offset, Math.min(offset + 16, maxBytes));
      const blockIndex = offset / 16;

      let sector = Math.floor(blockIndex / 4);
      let isTrailer = (isMifareClassic1k || isMifareClassic4k) && blockIndex % 4 === 3;
      if (isMifareClassic4k && blockIndex >= 128) {
        sector = 32 + Math.floor((blockIndex - 128) / 16);
        isTrailer = (blockIndex - 128) % 16 === 15;
      }

      const hexParts: string[] = [];
      let ascii = '';
      for (const b of slice) {
        hexParts.push(b.toString(16).padStart(2, '0').toUpperCase());
        ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : '.';
      }

      const block: HexBlock = {
        blockIndex,
        sector,
        isTrailer,
        hex: hexParts.join(' '),
        ascii,
      };

      if (isTrailer && slice.length === 16) {
        block.trailer = {
          keyA: hexParts.slice(0, 6).join(''),
          accessBits: hexParts.slice(6, 10).join(' '),
          keyB: hexParts.slice(10, 16).join(''),
        };
      }

      blocks.push(block);
    }

    return {
      file,
      totalBytes: rawBytes.length,
      isMifareClassic1k,
      isMifareClassic4k,
      blocks,
      textPreview,
    };
  }

  public getHistory(): ScanHistoryItem[] {
    if (!fs.existsSync(this.historyPath)) return [];
    try {
      const raw = JSON.parse(fs.readFileSync(this.historyPath, 'utf8'));
      if (!Array.isArray(raw)) return [];
      return raw.map((item) => ScanHistoryItemSchema.parse(item));
    } catch {
      return [];
    }
  }

  private writeHistory(items: ScanHistoryItem[]): void {
    this.ensureDirs();
    fs.writeFileSync(this.historyPath, JSON.stringify(items.slice(0, 500), null, 2));
  }

  public addHistory(card: CardResult, note = ''): ScanHistoryItem {
    const item = ScanHistoryItemSchema.parse({
      id: crypto.randomUUID(),
      timestamp: card.timestamp || new Date().toISOString(),
      card,
      note,
    });
    const list = this.getHistory();
    list.unshift(item);
    this.writeHistory(list);
    return item;
  }

  public updateHistoryNote(id: string, note: string): ScanHistoryItem | null {
    const list = this.getHistory();
    const found = list.find((i) => i.id === id);
    if (!found) return null;
    found.note = note;
    this.writeHistory(list);
    return found;
  }

  public deleteHistory(id: string): void {
    const list = this.getHistory().filter((i) => i.id !== id);
    this.writeHistory(list);
  }

  public clearHistory(): void {
    this.writeHistory([]);
  }

  /**
   * Seeds sample demo files on first run if dumps/keys folders are completely empty,
   * making offline Hex/Sector viewer testing immediate.
   */
  public seedSampleWorkspaceFiles(): void {
    this.ensureDirs();
    const dumps = fs.readdirSync(this.dumpsDir).filter((f) => !f.startsWith('.'));
    const keys = fs.readdirSync(this.keysDir).filter((f) => !f.startsWith('.'));

    if (keys.length === 0) {
      const sampleDic = [
        '# Common MIFARE Classic Default Keys',
        'FFFFFFFFFFFF',
        'A0A1A2A3A4A5',
        'D3F7D3F7D3F7',
        '000000000000',
        'B0B1B2B3B4B5',
        '4D3A99C351DD',
        '1A982C7E459A',
        'AABBCCDDEEFF',
        '714C5C886E97',
      ].join('\n');
      fs.writeFileSync(path.join(this.keysDir, 'mfc_default_keys.dic'), sampleDic);
    }

    if (dumps.length === 0) {
      // Build a valid 1024-byte MIFARE Classic 1K sample dump
      const buf = Buffer.alloc(1024, 0x00);
      // Block 0: Manufacturer block (UID DE AD BE EF + BCC + SAK 08 + ATQA 04 00)
      Buffer.from('DEADBEEF2B0804000177A28B4E585001', 'hex').copy(buf, 0);
      // Block 1: Sample ASCII text
      Buffer.from('PM3 ICEMAN DEMO ', 'ascii').copy(buf, 16);
      // Sector trailers (every 4th block)
      for (let sector = 0; sector < 16; sector++) {
        const trailerOffset = (sector * 4 + 3) * 16;
        const keyA = sector === 0 ? 'A0A1A2A3A4A5' : 'FFFFFFFFFFFF';
        const access = 'FF078069';
        const keyB = 'FFFFFFFFFFFF';
        Buffer.from(`${keyA}${access}${keyB}`, 'hex').copy(buf, trailerOffset);
      }
      fs.writeFileSync(path.join(this.dumpsDir, 'sample_mifare_1k_DEADBEEF.bin'), buf);
    }
  }
}
