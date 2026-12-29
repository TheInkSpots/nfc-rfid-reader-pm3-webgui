import React, { useEffect, useRef, useState } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import { ChevronDown, ChevronUp, Eraser, Send, Terminal as TermIcon } from 'lucide-react';
import { UseBridgeResult } from '../lib/wsClient';

export const TerminalDock: React.FC<{ bridge: UseBridgeResult }> = ({ bridge }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);

  const [expanded, setExpanded] = useState(true);
  const [tall, setTall] = useState(false);
  const [cmdInput, setCmdInput] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const term = new Terminal({
      cursorBlink: true,
      convertEol: true,
      fontSize: 12,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      theme: {
        background: '#020617',
        foreground: '#e2e8f0',
        cursor: '#22d3ee',
        cyan: '#22d3ee',
        green: '#4ade80',
        yellow: '#facc15',
        red: '#fb7185',
      },
    });

    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el);
    fit.fit();

    term.writeln('\x1b[36mProxmark3 Iceman Live Console (xterm.js)\x1b[0m — type a command below or click any GUI action.');

    termRef.current = term;
    fitRef.current = fit;

    const unsub = bridge.subscribeTerminal((chunk, stream) => {
      if (stream === 'stderr') {
        term.write(`\x1b[31m${chunk}\x1b[0m`);
      } else if (stream === 'system') {
        term.write(`\x1b[36m${chunk}\x1b[0m`);
      } else {
        term.write(chunk);
      }
    });

    const onResize = () => {
      try {
        fit.fit();
      } catch {
        // ignore when hidden
      }
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      unsub();
      term.dispose();
    };
  }, [bridge.subscribeTerminal]);

  useEffect(() => {
    if (expanded) {
      const id = window.setTimeout(() => {
        try {
          fitRef.current?.fit();
        } catch {
          // ignore
        }
      }, 60);
      return () => clearTimeout(id);
    }
  }, [expanded, tall]);

  const submitCommand = () => {
    const trimmed = cmdInput.trim();
    if (!trimmed) return;
    setCmdHistory((prev) => [trimmed, ...prev.slice(0, 99)]);
    setHistIdx(-1);
    setCmdInput('');
    void bridge.runCommand(trimmed, { parseAs: 'auto' });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      submitCommand();
    } else if (e.key === 'ArrowUp' && cmdHistory.length > 0) {
      e.preventDefault();
      const next = Math.min(cmdHistory.length - 1, histIdx + 1);
      setHistIdx(next);
      setCmdInput(cmdHistory[next]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = histIdx - 1;
      if (next < 0) {
        setHistIdx(-1);
        setCmdInput('');
      } else {
        setHistIdx(next);
        setCmdInput(cmdHistory[next]);
      }
    }
  };

  return (
    <div className="border-t border-slate-800 bg-slate-950">
      {/* Terminal header */}
      <div className="flex items-center justify-between border-b border-slate-800/80 bg-slate-900 px-3 py-1.5 text-xs">
        <div className="flex items-center gap-2 text-slate-300">
          <TermIcon className="h-3.5 w-3.5 text-cyan-400" />
          <span className="font-semibold">Live `pm3` Console</span>
          <span className="font-mono text-[11px] text-slate-500">
            {bridge.status?.connected ? bridge.status.port : 'disconnected'}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => termRef.current?.clear()}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <Eraser className="h-3 w-3" /> Clear
          </button>
          {expanded && (
            <button
              type="button"
              onClick={() => setTall((t) => !t)}
              className="rounded px-2 py-0.5 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              {tall ? 'Compact' : 'Expand'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800"
          >
            {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            {expanded ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      {/* Terminal viewport */}
      <div className={expanded ? (tall ? 'h-80' : 'h-48') : 'hidden'}>
        <div ref={containerRef} className="h-full w-full px-2 py-1" />
      </div>

      {/* Direct pm3 command bar */}
      <div className="flex items-center gap-2 border-t border-slate-800/80 bg-slate-900/80 px-3 py-1.5">
        <span className="font-mono text-xs font-semibold text-cyan-400">pm3 --&gt;</span>
        <input
          value={cmdInput}
          onChange={(e) => setCmdInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Enter any Iceman command (e.g. hf search, lf search, emv scan, hw tune, hf mf autopwn)..."
          className="flex-1 bg-transparent font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none"
        />
        <button
          type="button"
          onClick={submitCommand}
          disabled={!bridge.status?.connected || !cmdInput.trim()}
          className="inline-flex items-center gap-1 rounded-md bg-cyan-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
        >
          <Send className="h-3 w-3" /> Send
        </button>
      </div>
    </div>
  );
};
