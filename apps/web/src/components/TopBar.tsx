import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Plug,
  Radio,
  RefreshCw,
  Square,
  Unplug,
} from 'lucide-react';
import { MockCardProfile, PollMode } from '@pm3/shared';
import { UseBridgeResult } from '../lib/wsClient';

const MOCK_PROFILES: Array<{ value: MockCardProfile; label: string }> = [
  { value: 'mifare_classic_1k', label: 'MIFARE Classic 1K (Magic Gen1a)' },
  { value: 'mifare_desfire_ev2', label: 'MIFARE DESFire EV2 4K' },
  { value: 'emv_visa', label: 'EMV Visa Contactless' },
  { value: 'felica_suica', label: 'FeliCa Suica / Transit' },
  { value: 'mifare_ultralight', label: 'NTAG 215 / Ultralight' },
  { value: 'lf_em410x', label: 'LF EM410x (125 kHz)' },
  { value: 'lf_hid_prox', label: 'LF HID Prox H10301' },
  { value: 'lf_t5577', label: 'LF T5577 Rewritable' },
  { value: 'no_card', label: 'Empty Field (No Card)' },
];

export const TopBar: React.FC<{ bridge: UseBridgeResult }> = ({ bridge }) => {
  const { status, ports, wsConnected } = bridge;
  const [selectedPort, setSelectedPort] = useState<string>('');
  const [pollMode, setPollMode] = useState<PollMode>('hf');

  const isMock = status?.mode === 'mock';
  const isConnected = Boolean(status?.connected);
  const effectivePort = selectedPort || ports.find((p) => p.isProxmark3)?.path || ports[0]?.path || '';

  return (
    <header className="border-b border-slate-800 bg-slate-900/95 backdrop-blur px-4 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Brand & WS status */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold tracking-tight text-slate-100">
                Proxmark3 Iceman Workbench
              </h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  wsConnected
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${wsConnected ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                {wsConnected ? 'Bridge Online' : 'Bridge Offline'}
              </span>
              {status?.firmwareBuild && (
                <span
                  title={status.firmwareBuild.warning ?? `Installed firmware: ${status.firmwareBuild.detectedPlatform}`}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    status.firmwareBuild.detectedPlatform === 'PM3GENERIC'
                      ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                      : status.firmwareBuild.detectedPlatform === 'PM3RDV4'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {status.firmwareBuild.detectedPlatform === 'PM3RDV4' && <AlertTriangle className="h-3 w-3" />}
                  {status.firmwareBuild.detectedPlatform}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              {status?.busy
                ? `Running: ${status.currentCommand}`
                : isConnected
                  ? `${isMock ? 'Simulated Hardware' : status?.port} • Read/Write Unlocked`
                  : 'Disconnected'}
            </p>
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Mode toggle: Hardware vs Demo/Mock */}
          <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => bridge.connectDevice('hardware', effectivePort || undefined)}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                !isMock
                  ? 'bg-cyan-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              USB Hardware
            </button>
            <button
              type="button"
              onClick={() => bridge.connectDevice('mock')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                isMock
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Demo / Mock
            </button>
          </div>

          {/* Hardware port selector OR Mock card selector */}
          {!isMock ? (
            <div className="flex items-center gap-1.5">
              <select
                value={effectivePort}
                onChange={(e) => setSelectedPort(e.target.value)}
                className="h-8 max-w-[260px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                {ports.length === 0 && <option value="">No /dev/cu.usbmodem* detected</option>}
                {ports.map((p) => (
                  <option key={p.path} value={p.path}>
                    {p.isProxmark3 ? '★ PM3: ' : '⚠ Other: '}
                    {p.path} {p.productName ? `(${p.productName})` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => bridge.refreshPorts()}
                title="Refresh serial ports"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500 hover:text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              {isConnected ? (
                <button
                  type="button"
                  onClick={() => bridge.disconnectDevice()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => bridge.connectDevice('hardware', effectivePort || undefined)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-cyan-600 px-3 text-xs font-medium text-white hover:bg-cyan-500"
                >
                  <Plug className="h-3.5 w-3.5" />
                  Connect
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-violet-400" />
              <select
                value={status?.activeMockCard ?? 'mifare_classic_1k'}
                onChange={(e) => bridge.setMockCard(e.target.value as MockCardProfile)}
                className="h-8 rounded-lg border border-violet-500/40 bg-slate-950 px-2.5 text-xs text-violet-200 focus:border-violet-400 focus:outline-none"
              >
                {MOCK_PROFILES.map((m) => (
                  <option key={m.value} value={m.value}>
                    Virtual Card: {m.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Continuous Auto-Poll */}
          <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 p-0.5">
            <select
              value={status?.polling.active ? status.polling.mode : pollMode}
              onChange={(e) => {
                const mode = e.target.value as PollMode;
                setPollMode(mode);
                if (status?.polling.active) {
                  bridge.setPolling(true, mode, 1800);
                }
              }}
              className="h-7 rounded bg-transparent px-1.5 text-xs text-slate-300 focus:outline-none"
            >
              <option value="hf">HF</option>
              <option value="lf">LF</option>
              <option value="dual">Dual</option>
            </select>
            <button
              type="button"
              disabled={!isConnected}
              onClick={() => bridge.setPolling(!status?.polling.active, pollMode, 1800)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition disabled:opacity-40 ${
                status?.polling.active
                  ? 'bg-emerald-600 text-white animate-pulse'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              {status?.polling.active ? 'Polling...' : 'Auto-Poll'}
            </button>
          </div>

          {/* Emergency Abort / Ctrl+C */}
          <button
            type="button"
            onClick={() => bridge.abort()}
            disabled={!status?.busy && !status?.polling.active}
            title="Abort active command (Ctrl+C)"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 text-xs font-medium text-rose-300 hover:bg-rose-500/25 disabled:opacity-35"
          >
            <Square className="h-3 w-3 fill-current" />
            Abort (^C)
          </button>
        </div>
      </div>

      {/* Warning Banner for PM3RDV4 firmware build */}
      {status?.firmwareBuild.warning && (
        <div className="mt-2 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>{status.firmwareBuild.warning}</span>
        </div>
      )}
    </header>
  );
};
