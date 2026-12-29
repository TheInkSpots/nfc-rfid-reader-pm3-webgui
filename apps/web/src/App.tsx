import React, { useState } from 'react';
import {
  Activity,
  BookOpen,
  Cpu,
  FolderOpen,
  KeyRound,
  Scan,
} from 'lucide-react';
import { CommandExplorer } from './components/CommandExplorer';
import { FilesHistoryPanel } from './components/FilesHistoryPanel';
import { HardwarePanel } from './components/HardwarePanel';
import { OperationsPanel } from './components/OperationsPanel';
import { ScannerPanel } from './components/ScannerPanel';
import { SignalTracePanel } from './components/SignalTracePanel';
import { TerminalDock } from './components/TerminalDock';
import { TopBar } from './components/TopBar';
import { useBridge } from './lib/wsClient';

type TabId = 'scanner' | 'operations' | 'signal' | 'files' | 'explorer' | 'hardware';

const TABS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'scanner', label: 'Scanner & Inspector', icon: Scan },
  { id: 'operations', label: 'MIFARE / APDU / LF', icon: KeyRound },
  { id: 'signal', label: 'Waveform & Trace', icon: Activity },
  { id: 'files', label: 'Dumps, Keys & History', icon: FolderOpen },
  { id: 'explorer', label: 'Command Explorer', icon: BookOpen },
  { id: 'hardware', label: 'Hardware & Flash', icon: Cpu },
];

export default function App() {
  const bridge = useBridge();
  const [activeTab, setActiveTab] = useState<TabId>('scanner');

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
      <TopBar bridge={bridge} />

      {/* Main layout: Sidebar + Scrollable Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <nav className="w-52 shrink-0 border-r border-slate-800 bg-slate-900/50 p-2.5 flex flex-col gap-1">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                  active
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100 border border-transparent'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}

          <div className="mt-auto rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-[11px] text-slate-400 space-y-1">
            <div className="font-semibold text-slate-300">Architecture</div>
            <div>Browser ↔ WS :8080 ↔ pm3</div>
            <div className="font-mono text-[10px] text-slate-500">
              Zod-validated • SerialMutex
            </div>
          </div>
        </nav>

        <main className="min-w-0 flex-1 overflow-y-auto p-5">
          {activeTab === 'scanner' && (
            <ScannerPanel bridge={bridge} onJumpToTab={(t) => setActiveTab(t as TabId)} />
          )}
          {activeTab === 'operations' && <OperationsPanel bridge={bridge} />}
          {activeTab === 'signal' && <SignalTracePanel bridge={bridge} />}
          {activeTab === 'files' && <FilesHistoryPanel bridge={bridge} />}
          {activeTab === 'explorer' && <CommandExplorer bridge={bridge} />}
          {activeTab === 'hardware' && <HardwarePanel bridge={bridge} />}
        </main>
      </div>

      <TerminalDock bridge={bridge} />
    </div>
  );
}
