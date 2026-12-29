import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, HelpCircle, Play, Search } from 'lucide-react';
import { CommandCatalogEntry } from '@pm3/shared';
import { UseBridgeResult } from '../lib/wsClient';

const CATEGORIES = [
  'all',
  'hf',
  'lf',
  'hw',
  'emv',
  'nfc',
  'smart',
  'data',
  'trace',
  'analyse',
  'wiegand',
  'script',
  'prefs',
];

export const CommandExplorer: React.FC<{ bridge: UseBridgeResult }> = ({ bridge }) => {
  const [commands, setCommands] = useState<CommandCatalogEntry[]>([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [selected, setSelected] = useState<CommandCatalogEntry | null>(null);
  const [argsInput, setArgsInput] = useState('');
  const [helpText, setHelpText] = useState<string>('');
  const [loadingHelp, setLoadingHelp] = useState(false);

  useEffect(() => {
    fetch('/api/catalog')
      .then((r) => r.json())
      .then((d: { commands?: CommandCatalogEntry[] }) => {
        setCommands(d.commands ?? []);
      })
      .catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return commands.filter((c) => {
      if (category !== 'all' && c.category !== category) return false;
      if (!q) return true;
      return (
        c.command.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.subcategory.toLowerCase().includes(q)
      );
    });
  }, [commands, query, category]);

  const fetchHelp = async (cmd: CommandCatalogEntry) => {
    setSelected(cmd);
    setArgsInput('');
    setLoadingHelp(true);
    setHelpText('');
    const res = await bridge.runCommand(`${cmd.command} -h`, { parseAs: 'none', timeoutMs: 8000 });
    setHelpText(res.cleanOutput || res.error || '(no help output)');
    setLoadingHelp(false);
  };

  const runSelected = () => {
    if (!selected) return;
    const fullCmd = argsInput.trim() ? `${selected.command} ${argsInput.trim()}` : selected.command;
    void bridge.runCommand(fullCmd, { parseAs: 'auto' });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Left: Searchable Iceman catalog */}
      <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Full Iceman Command Catalog ({filtered.length} / {commands.length})
            </h2>
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search any Iceman command (e.g. mfdes, t55xx, hardnested, iclass, emv)..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded px-2 py-0.5 font-mono text-[11px] uppercase transition ${
                category === cat
                  ? 'bg-cyan-600 text-white'
                  : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="max-h-[430px] overflow-y-auto divide-y divide-slate-800/70 rounded-lg border border-slate-800 bg-slate-950/60">
          {filtered.slice(0, 250).map((c) => (
            <button
              key={c.command}
              type="button"
              onClick={() => void fetchHelp(c)}
              className={`flex w-full items-start justify-between gap-2 px-3 py-2 text-left text-xs transition ${
                selected?.command === c.command ? 'bg-cyan-500/15' : 'hover:bg-slate-800/60'
              }`}
            >
              <div className="min-w-0">
                <div className="font-mono font-semibold text-cyan-300">{c.command}</div>
                <div className="truncate text-[11px] text-slate-400">{c.description}</div>
              </div>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] ${
                  c.offline ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {c.offline ? 'offline' : 'hw'}
              </span>
            </button>
          ))}
          {filtered.length > 250 && (
            <div className="p-2.5 text-center text-[11px] text-slate-500">
              Showing first 250 of {filtered.length} matches — narrow your search to view more.
            </div>
          )}
        </div>
      </div>

      {/* Right: Inline `-h` Help & Runner */}
      <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-cyan-400" />
          <h2 className="text-sm font-semibold text-slate-100">Command Runner &amp; Live Help (`-h`)</h2>
        </div>

        {!selected ? (
          <div className="rounded-lg border border-dashed border-slate-800 py-20 text-center text-xs text-slate-500">
            Select any command from the catalog on the left to inspect its live `-h` flags and run it directly.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
              <div className="font-mono text-sm font-bold text-cyan-300">{selected.command}</div>
              <div className="mt-1 text-xs text-slate-300">{selected.description}</div>
            </div>

            <div className="flex gap-2">
              <input
                value={argsInput}
                onChange={(e) => setArgsInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && runSelected()}
                placeholder="Optional arguments / flags (e.g. --1k -v -f dump.bin)"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={!bridge.status?.connected || bridge.status?.busy}
                onClick={runSelected}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" /> Run
              </button>
            </div>

            <div>
              <div className="mb-1 text-[11px] font-medium text-slate-400">
                `{selected.command} -h` Output:
              </div>
              <pre className="max-h-[360px] overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
                {loadingHelp ? 'Loading live help...' : helpText}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
