import React from 'react';
import {
  Copy,
  CreditCard,
  Layers,
  Radio,
  Scan,
  ShieldAlert,
  Sparkles,
  Wifi,
} from 'lucide-react';
import { UseBridgeResult } from '../lib/wsClient';

export const ScannerPanel: React.FC<{
  bridge: UseBridgeResult;
  onJumpToTab: (tab: string) => void;
}> = ({ bridge, onJumpToTab }) => {
  const { lastCard, status } = bridge;
  const busy = Boolean(status?.busy);
  const connected = Boolean(status?.connected);

  const copyText = (val?: string) => {
    if (!val) return;
    void navigator.clipboard.writeText(val);
  };

  const scanActions = [
    { label: 'HF Search (13.56 MHz)', cmd: 'hf search', accent: 'bg-cyan-600 hover:bg-cyan-500' },
    { label: 'LF Search (125/134 kHz)', cmd: 'lf search', accent: 'bg-amber-600 hover:bg-amber-500' },
    { label: 'Auto Detect (HF+LF)', cmd: 'auto', accent: 'bg-indigo-600 hover:bg-indigo-500' },
    { label: 'ISO 14443-A Reader', cmd: 'hf 14a reader', accent: 'bg-slate-800 hover:bg-slate-700 border border-slate-700' },
    { label: 'EMV Contactless Scan', cmd: 'emv scan', accent: 'bg-slate-800 hover:bg-slate-700 border border-slate-700' },
    { label: 'DESFire Info', cmd: 'hf mfdes info', accent: 'bg-slate-800 hover:bg-slate-700 border border-slate-700' },
    { label: 'FeliCa Info', cmd: 'hf felica info', accent: 'bg-slate-800 hover:bg-slate-700 border border-slate-700' },
    { label: 'T55xx Detect', cmd: 'lf t55xx detect', accent: 'bg-slate-800 hover:bg-slate-700 border border-slate-700' },
  ];

  return (
    <div className="space-y-5">
      {/* Quick Scan Bar */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Scan className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">Quick Tag Detection</h2>
          </div>
          <span className="text-xs text-slate-400">
            Single-flight mutex active • Place tag on antenna & scan
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {scanActions.map((a) => (
            <button
              key={a.cmd}
              type="button"
              disabled={!connected || busy}
              onClick={() => void bridge.runCommand(a.cmd, { parseAs: 'card' })}
              className={`rounded-lg px-3 py-2.5 text-left text-xs font-medium text-white transition disabled:opacity-40 ${a.accent}`}
            >
              <div>{a.label}</div>
              <div className="mt-0.5 font-mono text-[10px] opacity-75">{a.cmd}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Card Inspector */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">Card Inspector (Zod-Validated)</h2>
          </div>
          {lastCard && (
            <span className="font-mono text-[11px] text-slate-400">
              {lastCard.command} • {new Date(lastCard.timestamp).toLocaleTimeString()}
            </span>
          )}
        </div>

        {!lastCard ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-700 py-12 text-center">
            <Wifi className="mb-2 h-8 w-8 text-slate-600" />
            <p className="text-sm text-slate-300">No card scanned yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Click <strong>HF Search</strong> or <strong>LF Search</strong> above, or enable <strong>Auto-Poll</strong> in the top bar.
            </p>
          </div>
        ) : lastCard.status === 'no_card' ? (
          <div className="flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-950/60 p-4">
            <Radio className="h-5 w-5 text-slate-500" />
            <div>
              <div className="text-sm font-medium text-slate-200">No Tag Detected in RF Field</div>
              <div className="text-xs text-slate-400">
                Reposition the card over the {lastCard.frequency === 'LF' ? '125 kHz LF' : '13.56 MHz HF'} antenna and scan again.
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Summary header */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-cyan-500/30 bg-cyan-500/10 p-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-cyan-500/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-300">
                    {lastCard.frequency}
                  </span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                    {lastCard.family}
                  </span>
                  {lastCard.magicType && (
                    <span className="inline-flex items-center gap-1 rounded bg-fuchsia-500/20 px-2 py-0.5 text-[11px] font-medium text-fuchsia-300">
                      <Sparkles className="h-3 w-3" /> Magic: {lastCard.magicType}
                    </span>
                  )}
                </div>
                <h3 className="mt-1.5 text-lg font-bold text-white">{lastCard.cardName}</h3>
              </div>

              {lastCard.uid && (
                <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      {lastCard.frequency === 'LF' ? 'Card ID' : lastCard.family === 'FELICA' ? 'IDm' : 'UID'}
                    </div>
                    <div className="font-mono text-base font-bold tracking-wider text-cyan-300">
                      {lastCard.uid}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(lastCard.uid)}
                    title="Copy UID"
                    className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Key Protocol Fields Grid */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {lastCard.atqa && <FieldBox label="ATQA" value={lastCard.atqa} />}
              {lastCard.sak && <FieldBox label="SAK" value={lastCard.sak} />}
              {lastCard.ats && <FieldBox label="ATS" value={lastCard.ats} span2 />}
              {lastCard.prng && <FieldBox label="PRNG" value={lastCard.prng} />}
              {lastCard.felica?.pmm && <FieldBox label="PMm" value={lastCard.felica.pmm} span2 />}
              {lastCard.felica?.systemCode && <FieldBox label="System Code" value={lastCard.felica.systemCode} />}
              {lastCard.lf?.chipset && <FieldBox label="LF Chipset" value={lastCard.lf.chipset} />}
              {lastCard.lf?.facilityCode && <FieldBox label="Facility Code (FC)" value={lastCard.lf.facilityCode} />}
              {lastCard.lf?.cardNumber && <FieldBox label="Card Number (CN)" value={lastCard.lf.cardNumber} />}
              {lastCard.lf?.modulation && <FieldBox label="Modulation" value={lastCard.lf.modulation} />}
              {lastCard.lf?.rawHex && <FieldBox label="Raw Hex" value={lastCard.lf.rawHex} span2 />}
            </div>

            {/* EMV Details */}
            {lastCard.emv && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3.5 space-y-2">
                <div className="text-xs font-semibold text-emerald-300">EMV Payment Application Details</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {lastCard.emv.applicationLabel && <FieldBox label="App Label" value={lastCard.emv.applicationLabel} />}
                  {lastCard.emv.pan && <FieldBox label="PAN" value={lastCard.emv.pan} />}
                  {lastCard.emv.expiry && <FieldBox label="Expiry" value={lastCard.emv.expiry} />}
                </div>
                {lastCard.emv.aids.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] text-slate-400">Discovered AIDs (PPSE):</div>
                    <div className="flex flex-wrap gap-1.5">
                      {lastCard.emv.aids.map((a) => (
                        <span
                          key={a.aid}
                          className="rounded border border-emerald-500/30 bg-slate-950 px-2 py-1 font-mono text-[11px] text-emerald-200"
                        >
                          {a.aid} {a.label ? `(${a.label})` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* DESFire Details */}
            {lastCard.desfire && (
              <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-3.5 space-y-2">
                <div className="text-xs font-semibold text-sky-300">MIFARE DESFire Details</div>
                <div className="grid grid-cols-2 gap-2">
                  {lastCard.desfire.freeMemory && <FieldBox label="Free Memory" value={lastCard.desfire.freeMemory} />}
                  {lastCard.desfire.appIds.length > 0 && (
                    <FieldBox label="Applications (AIDs)" value={lastCard.desfire.appIds.join(', ')} />
                  )}
                </div>
              </div>
            )}

            {/* Contextual Quick Actions */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-slate-400 mr-1">Next actions:</span>
              {lastCard.family === 'MIFARE_CLASSIC' && (
                <>
                  <ActionChip label="Autopwn Keys + Dump" onClick={() => void bridge.runCommand('hf mf autopwn')} disabled={busy} />
                  <ActionChip label="Check Default Keys" onClick={() => void bridge.runCommand('hf mf chk --1k')} disabled={busy} />
                  <ActionChip label="Open MIFARE Lab" onClick={() => onJumpToTab('operations')} />
                </>
              )}
              {(lastCard.family === 'EMV' || lastCard.family === 'MIFARE_DESFIRE') && (
                <>
                  <ActionChip label="Open APDU / Smartcard Lab" onClick={() => onJumpToTab('operations')} />
                  <ActionChip label="Run EMV Exec" onClick={() => void bridge.runCommand('emv exec -s')} disabled={busy} />
                </>
              )}
              {lastCard.frequency === 'LF' && (
                <>
                  <ActionChip label="Capture LF Waveform" onClick={() => { onJumpToTab('signal'); void bridge.runCommand('data samples', { parseAs: 'waveform' }); }} disabled={busy} />
                  <ActionChip label="Open LF Clone/Sim" onClick={() => onJumpToTab('operations')} />
                </>
              )}
              <ActionChip label="View Trace" onClick={() => { onJumpToTab('signal'); void bridge.runCommand('trace list -t 14a', { parseAs: 'trace' }); }} disabled={busy} />
            </div>

            {lastCard.hints.length > 0 && (
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-400">
                <div className="mb-1 flex items-center gap-1.5 font-medium text-slate-300">
                  <Layers className="h-3.5 w-3.5 text-cyan-400" /> Iceman Hints
                </div>
                {lastCard.hints.map((h, i) => (
                  <div key={i} className="font-mono text-[11px]">{h}</div>
                ))}
              </div>
            )}

            {/* Raw sanitized output toggle */}
            <details className="rounded-lg border border-slate-800 bg-slate-950/60">
              <summary className="cursor-pointer px-3 py-2 text-xs text-slate-400 hover:text-slate-200">
                Raw ANSI-stripped output
              </summary>
              <pre className="max-h-56 overflow-auto border-t border-slate-800 p-3 font-mono text-[11px] text-slate-300">
                {lastCard.rawOutput}
              </pre>
            </details>
          </div>
        )}
      </section>

      {bridge.lastError && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span className="whitespace-pre-wrap">{bridge.lastError}</span>
          </div>
          <button
            type="button"
            onClick={() => bridge.clearError()}
            className="rounded px-2 py-0.5 text-rose-300 hover:bg-rose-500/20"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
};

const FieldBox: React.FC<{ label: string; value: string; span2?: boolean }> = ({ label, value, span2 }) => (
  <div className={`rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 ${span2 ? 'col-span-2' : ''}`}>
    <div className="text-[10px] uppercase tracking-wider text-slate-400">{label}</div>
    <div className="mt-0.5 break-all font-mono text-xs font-medium text-slate-100">{value}</div>
  </div>
);

const ActionChip: React.FC<{ label: string; onClick: () => void; disabled?: boolean }> = ({
  label,
  onClick,
  disabled,
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-40"
  >
    {label}
  </button>
);
