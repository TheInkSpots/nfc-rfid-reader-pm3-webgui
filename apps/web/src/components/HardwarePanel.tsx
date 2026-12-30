import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Gauge,
  RefreshCw,
  Wrench,
  Zap,
} from 'lucide-react';
import { UseBridgeResult } from '../lib/wsClient';

export const HardwarePanel: React.FC<{ bridge: UseBridgeResult }> = ({ bridge }) => {
  const { status, ports, lastHwVersion, lastHwTune, tuneHistory } = bridge;
  const connected = Boolean(status?.connected);
  const busy = Boolean(status?.busy);

  const [flashPort, setFlashPort] = useState('');
  const [flashStatus, setFlashStatus] = useState<string | null>(null);
  const [flashing, setFlashing] = useState(false);

  const fw = status?.firmwareBuild;
  const resolvedFlashPort = flashPort || ports.find((p) => p.isProxmark3)?.path || '';

  const triggerFlash = async (target: 'bootrom' | 'fullimage' | 'all') => {
    setFlashing(true);
    setFlashStatus(`Flashing ${target} on ${resolvedFlashPort || '(no port)'}...`);
    const res = await bridge.flashFirmware(target, resolvedFlashPort || undefined, false);
    setFlashStatus(res.ok ? `Flash ${target} succeeded!` : `Error: ${res.error ?? 'Flash failed'}`);
    setFlashing(false);
  };

  return (
    <div className="space-y-5">
      {/* Diagnostics & Version Lock */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-slate-100">Device Status &amp; Firmware Lock</h2>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!connected || busy}
                onClick={() => void bridge.runCommand('hw version', { parseAs: 'hw_version' })}
                className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
              >
                hw version
              </button>
              <button
                type="button"
                disabled={!connected || busy}
                onClick={() => void bridge.runCommand('hw status')}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                hw status
              </button>
            </div>
          </div>

          {lastHwVersion ? (
            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <InfoTile label="Target Platform" value={lastHwVersion.platform} highlight={lastHwVersion.platform === 'PM3GENERIC'} />
                <InfoTile
                  label="Client / OS Lock"
                  value={
                    lastHwVersion.versionMatch === true
                      ? 'Matched OK'
                      : lastHwVersion.versionMatch === false
                        ? 'MISMATCH!'
                        : 'Unknown'
                  }
                  highlight={lastHwVersion.versionMatch === true}
                  danger={lastHwVersion.versionMatch === false}
                />
                {lastHwVersion.mcu && <InfoTile label="MCU" value={lastHwVersion.mcu} />}
                {lastHwVersion.flashSizeKb && <InfoTile label="Flash Size" value={`${lastHwVersion.flashSizeKb} KB`} />}
              </div>
              {lastHwVersion.clientVersion && <InfoTile label="Client" value={lastHwVersion.clientVersion} />}
              {lastHwVersion.bootromVersion && <InfoTile label="Bootrom" value={lastHwVersion.bootromVersion} />}
              {lastHwVersion.osVersion && <InfoTile label="OS" value={lastHwVersion.osVersion} />}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-800 p-8 text-center text-xs text-slate-500">
              Click <strong>hw version</strong> to verify Client/Firmware version match and PM3GENERIC platform.
            </div>
          )}
        </section>

        {/* Antenna Tuning Gauges */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-slate-100">Antenna Tuning (`hw tune`)</h2>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!connected || busy}
                onClick={() => void bridge.runCommand('hw tune', { parseAs: 'hw_tune' })}
                className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
              >
                Measure LF + HF (`hw tune`)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <VoltageGauge
              label="LF 125 kHz"
              mv={lastHwTune?.lf125VoltageMv ?? null}
              maxMv={45000}
              ok={lastHwTune?.lfAntennaOk ?? null}
            />
            <VoltageGauge
              label="LF 134 kHz"
              mv={lastHwTune?.lf134VoltageMv ?? null}
              maxMv={45000}
              ok={lastHwTune?.lfAntennaOk ?? null}
            />
            <VoltageGauge
              label="HF 13.56 MHz"
              mv={lastHwTune?.hfVoltageMv ?? null}
              maxMv={45000}
              ok={lastHwTune?.hfAntennaOk ?? null}
            />
          </div>

          {tuneHistory.length > 1 && (
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-2.5">
              <div className="mb-1 text-[10px] uppercase tracking-wider text-slate-400">
                Recent Tuning Trend (LF 125 kHz cyan / HF 13.56 MHz amber)
              </div>
              <svg viewBox="0 0 300 60" className="h-14 w-full">
                <polyline
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="2"
                  points={tuneHistory
                    .map((t, i) => {
                      const x = (i / Math.max(1, tuneHistory.length - 1)) * 300;
                      const y = 55 - Math.min(50, ((t.lf125VoltageMv ?? 0) / 45000) * 50);
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />
                <polyline
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="2"
                  points={tuneHistory
                    .map((t, i) => {
                      const x = (i / Math.max(1, tuneHistory.length - 1)) * 300;
                      const y = 55 - Math.min(50, ((t.hfVoltageMv ?? 0) / 45000) * 50);
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />
              </svg>
            </div>
          )}
        </section>
      </div>

      {/* Serial Port Discovery & Firmware Flasher */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Firmware Maintenance &amp; PM3GENERIC Platform Safety Check
            </h2>
          </div>
          <button
            type="button"
            onClick={() => bridge.refreshPorts()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Re-scan Ports &amp; Firmware
          </button>
        </div>

        <div className="grid gap-3 md:grid-cols-2 text-xs">
          <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-1.5">
            <div className="font-semibold text-slate-200">Local Firmware Bundle</div>
            <div className="font-mono text-[11px] text-slate-400">
              Dir: {fw?.firmwareDir ?? 'Not found'}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  fw?.detectedPlatform === 'PM3GENERIC'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {fw?.detectedPlatform === 'PM3GENERIC' ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5" />
                )}
                Platform: {fw?.detectedPlatform ?? 'UNKNOWN'}
              </span>
              <span className="text-slate-400">
                bootrom.elf: {fw?.hasBootrom ? 'OK' : 'Missing'} • fullimage.elf:{' '}
                {fw?.hasFullimage ? 'OK' : 'Missing'}
              </span>
            </div>
            {fw?.detectedPlatform === 'PM3RDV4' && (
              <div className="mt-2 rounded border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                Flashing is automatically blocked while <strong>PM3RDV4</strong> is installed so your{' '}
                <strong>Proxmark3 Easy</strong> cannot be soft-bricked. Reinstall first:
                <code className="mt-1 block rounded bg-slate-900 p-1.5 font-mono text-[10px] text-cyan-300">
                  macOS: brew uninstall proxmark3 &amp;&amp; brew install --build-from-source proxmark3 --with-generic
                </code>
                <code className="mt-1 block rounded bg-slate-900 p-1.5 font-mono text-[10px] text-cyan-300">
                  Windows/Source: make PLATFORM=PM3GENERIC LED_ORDER=PM3EASY
                </code>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-2.5">
            <div className="font-semibold text-slate-200">Flash Proxmark3 Easy via USB</div>
            <select
              value={resolvedFlashPort}
              onChange={(e) => setFlashPort(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-200"
            >
              <option value="">Select Proxmark3 port (/dev/cu.usbmodem* or COM*)...</option>
              {ports.map((p) => (
                <option key={p.path} value={p.path}>
                  {p.isProxmark3 ? '★ PM3: ' : '⚠ Non-PM3: '}
                  {p.path} ({p.productName ?? 'Unknown'})
                </option>
              ))}
            </select>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={flashing || !resolvedFlashPort}
                onClick={() => void triggerFlash('bootrom')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-40"
              >
                <Zap className="h-3.5 w-3.5" /> Flash Bootrom
              </button>
              <button
                type="button"
                disabled={flashing || !resolvedFlashPort}
                onClick={() => void triggerFlash('fullimage')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-40"
              >
                <Zap className="h-3.5 w-3.5" /> Flash Fullimage
              </button>
              <button
                type="button"
                disabled={flashing || !resolvedFlashPort}
                onClick={() => void triggerFlash('all')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
              >
                <Zap className="h-3.5 w-3.5" /> Flash All
              </button>
            </div>

            {flashStatus && (
              <div className="rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-300">
                {flashStatus}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

const InfoTile: React.FC<{
  label: string;
  value: string;
  highlight?: boolean;
  danger?: boolean;
}> = ({ label, value, highlight, danger }) => (
  <div className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
    <div className="text-[10px] uppercase tracking-wider text-slate-400">{label}</div>
    <div
      className={`mt-0.5 break-all font-mono text-xs font-medium ${
        danger ? 'text-rose-400' : highlight ? 'text-emerald-300' : 'text-slate-100'
      }`}
    >
      {value}
    </div>
  </div>
);

const VoltageGauge: React.FC<{
  label: string;
  mv: number | null;
  maxMv: number;
  ok: boolean | null;
}> = ({ label, mv, maxMv, ok }) => {
  const volts = mv !== null ? (mv / 1000).toFixed(2) : '--';
  const pct = mv !== null ? Math.min(100, Math.round((mv / maxMv) * 100)) : 0;

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-400">{label}</span>
        {ok !== null && (
          <span className={ok ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
            {ok ? 'OK' : 'LOW'}
          </span>
        )}
      </div>
      <div className="font-mono text-xl font-bold text-slate-100">
        {volts} <span className="text-xs font-normal text-slate-400">V</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full transition-all ${
            ok === false ? 'bg-amber-500' : 'bg-cyan-500'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};
