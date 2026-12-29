import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Download,
  FileCode2,
  FolderOpen,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { WorkspaceFile } from '@pm3/shared';
import { UseBridgeResult } from '../lib/wsClient';

interface HexBlock {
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

interface FileInspection {
  file: WorkspaceFile;
  totalBytes: number;
  isMifareClassic1k: boolean;
  isMifareClassic4k: boolean;
  blocks: HexBlock[];
  textPreview?: string;
}

export const FilesHistoryPanel: React.FC<{ bridge: UseBridgeResult }> = ({ bridge }) => {
  const [subTab, setSubTab] = useState<'files' | 'history'>('files');
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [selected, setSelected] = useState<FileInspection | null>(null);
  const [historySearch, setHistorySearch] = useState('');

  const refreshFiles = useCallback(async () => {
    try {
      const res = await fetch('/api/files');
      const data = (await res.json()) as { files?: WorkspaceFile[] };
      setFiles(data.files ?? []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshFiles();
  }, [refreshFiles]);

  const inspectFile = async (f: WorkspaceFile) => {
    const res = await fetch(`/api/files/${f.kind}/${encodeURIComponent(f.name)}/inspect`);
    if (res.ok) {
      setSelected((await res.json()) as FileInspection);
    }
  };

  const deleteFile = async (f: WorkspaceFile) => {
    await fetch(`/api/files/${f.kind}/${encodeURIComponent(f.name)}`, { method: 'DELETE' });
    if (selected?.file.name === f.name) setSelected(null);
    await refreshFiles();
  };

  const handleUpload = async (kind: 'dump' | 'key', fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const file = fileList[0];
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const contentBase64 = btoa(binary);

    await fetch(`/api/files/${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: file.name, contentBase64 }),
    });
    await refreshFiles();
  };

  const deleteHistoryItem = async (id: string) => {
    await fetch(`/api/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
    bridge.setHistory((prev) => prev.filter((i) => i.id !== id));
  };

  const clearAllHistory = async () => {
    await fetch('/api/history', { method: 'DELETE' });
    bridge.setHistory([]);
  };

  const exportHistoryJson = () => {
    const blob = new Blob([JSON.stringify(bridge.history, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pm3-scan-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredHistory = bridge.history.filter((item) => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.card.cardName.toLowerCase().includes(q) ||
      (item.card.uid ?? '').toLowerCase().includes(q) ||
      item.card.family.toLowerCase().includes(q) ||
      item.note.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab('files')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium ${
            subTab === 'files'
              ? 'bg-cyan-600 text-white'
              : 'border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <FolderOpen className="h-3.5 w-3.5" />
          Dumps &amp; Key Dictionaries ({files.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('history')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium ${
            subTab === 'history'
              ? 'bg-cyan-600 text-white'
              : 'border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          Scan History ({bridge.history.length})
        </button>
      </div>

      {subTab === 'files' ? (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* File list */}
          <div className="lg:col-span-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100">Workspace Files</h3>
              <div className="flex gap-1.5">
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-cyan-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-cyan-500">
                  <Upload className="h-3 w-3" /> Dump
                  <input
                    type="file"
                    accept=".bin,.eml,.json,.mfd"
                    className="hidden"
                    onChange={(e) => void handleUpload('dump', e.target.files)}
                  />
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700">
                  <Upload className="h-3 w-3" /> Key .dic
                  <input
                    type="file"
                    accept=".dic,.txt"
                    className="hidden"
                    onChange={(e) => void handleUpload('key', e.target.files)}
                  />
                </label>
              </div>
            </div>

            <div className="space-y-1.5 max-h-[460px] overflow-y-auto">
              {files.map((f) => (
                <div
                  key={`${f.kind}-${f.name}`}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
                    selected?.file.name === f.name
                      ? 'border-cyan-500/50 bg-cyan-500/10'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void inspectFile(f)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          f.kind === 'dump'
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {f.kind}
                      </span>
                      <span className="truncate font-mono text-slate-100">{f.name}</span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-400">
                      {f.size} bytes • {new Date(f.mtime).toLocaleString()}
                    </div>
                  </button>
                  <div className="ml-2 flex items-center gap-1">
                    <a
                      href={`/api/files/${f.kind}/${encodeURIComponent(f.name)}`}
                      download={f.name}
                      title="Download"
                      className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void deleteFile(f)}
                      title="Delete"
                      className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Hex & MIFARE Sector Viewer */}
          <div className="lg:col-span-8 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileCode2 className="h-4 w-4 text-cyan-400" />
                <h3 className="text-sm font-semibold text-slate-100">
                  {selected ? selected.file.name : 'Hex & MIFARE Sector Inspector'}
                </h3>
              </div>
              {selected && (
                <span className="font-mono text-[11px] text-slate-400">
                  {selected.totalBytes} bytes
                  {selected.isMifareClassic1k
                    ? ' • MIFARE Classic 1K (16 sectors)'
                    : selected.isMifareClassic4k
                      ? ' • MIFARE Classic 4K (40 sectors)'
                      : ''}
                </span>
              )}
            </div>

            {!selected ? (
              <div className="rounded-lg border border-dashed border-slate-800 py-20 text-center text-xs text-slate-500">
                Click any dump (`.bin`/`.eml`) or key dictionary (`.dic`) on the left to inspect its blocks, sector trailers, or keys.
              </div>
            ) : selected.textPreview && selected.file.kind === 'key' ? (
              <pre className="max-h-[460px] overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-amber-200">
                {selected.textPreview}
              </pre>
            ) : (
              <div className="max-h-[460px] overflow-auto rounded-lg border border-slate-800 bg-slate-950">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="sticky top-0 bg-slate-900 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="px-2.5 py-2">Sec</th>
                      <th className="px-2.5 py-2">Blk</th>
                      <th className="px-2.5 py-2">Hex Data (16 bytes)</th>
                      <th className="px-2.5 py-2">ASCII / Trailer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {selected.blocks.map((b) => (
                      <tr
                        key={b.blockIndex}
                        className={b.isTrailer ? 'bg-amber-500/10' : 'hover:bg-slate-900/60'}
                      >
                        <td className="px-2.5 py-1 text-slate-400">S{String(b.sector).padStart(2, '0')}</td>
                        <td className="px-2.5 py-1 text-slate-500">{String(b.blockIndex).padStart(2, '0')}</td>
                        <td className="px-2.5 py-1 text-slate-100">
                          {b.trailer ? (
                            <span>
                              <span className="text-emerald-400">{b.hex.slice(0, 17)}</span>{' '}
                              <span className="text-amber-300">{b.hex.slice(18, 29)}</span>{' '}
                              <span className="text-fuchsia-400">{b.hex.slice(30)}</span>
                            </span>
                          ) : (
                            b.hex
                          )}
                        </td>
                        <td className="px-2.5 py-1 text-slate-400">
                          {b.trailer ? (
                            <span className="text-[10px]">
                              <span className="text-emerald-400">KeyA</span> /{' '}
                              <span className="text-amber-300">ACL</span> /{' '}
                              <span className="text-fuchsia-400">KeyB</span>
                            </span>
                          ) : (
                            b.ascii
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Persistent Scan History */
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
              <input
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Filter by UID, card type, family..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={exportHistoryJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" /> Export JSON
              </button>
              <button
                type="button"
                onClick={() => void clearAllHistory()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear All
              </button>
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 py-12 text-center text-xs text-slate-500">
              No scanned cards recorded yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-[460px] overflow-y-auto">
              {filteredHistory.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                        {item.card.frequency}
                      </span>
                      <span className="font-semibold text-slate-100">{item.card.cardName}</span>
                      {item.card.uid && (
                        <span className="font-mono text-cyan-300">{item.card.uid}</span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {new Date(item.timestamp).toLocaleString()} • {item.card.family}
                      {item.card.atqa ? ` • ATQA ${item.card.atqa}` : ''}
                      {item.card.sak ? ` • SAK ${item.card.sak}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteHistoryItem(item.id)}
                    className="rounded p-1.5 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
