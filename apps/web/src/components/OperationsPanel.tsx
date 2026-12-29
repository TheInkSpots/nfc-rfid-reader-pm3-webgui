import React, { useState } from 'react';
import { CreditCard, KeyRound, Radio, Send } from 'lucide-react';
import { APDU_PRESETS, buildApduHex } from '../lib/apdu';
import { UseBridgeResult } from '../lib/wsClient';

export const OperationsPanel: React.FC<{ bridge: UseBridgeResult }> = ({ bridge }) => {
  const [subTab, setSubTab] = useState<'mifare' | 'apdu' | 'lf'>('mifare');
  const busy = Boolean(bridge.status?.busy);
  const connected = Boolean(bridge.status?.connected);

  // MIFARE inputs
  const [mfType, setMfType] = useState<'--1k' | '--4k' | '--mini'>('--1k');
  const [mfDumpFile, setMfDumpFile] = useState('sample_mifare_1k_DEADBEEF.bin');
  const [mfUid, setMfUid] = useState('DEADBEEF');
  const [mfDict, setMfDict] = useState('mfc_default_keys.dic');

  // LF inputs
  const [emId, setEmId] = useState('0F0368568B');
  const [hidRaw, setHidRaw] = useState('2004EC9486');
  const [hidFc, setHidFc] = useState('118');
  const [hidCn, setHidCn] = useState('42051');

  // APDU Composer inputs (from doc/BASIC.md)
  const [cla, setCla] = useState('00');
  const [ins, setIns] = useState('A4');
  const [p1, setP1] = useState('04');
  const [p2, setP2] = useState('00');
  const [apduData, setApduData] = useState('325041592E5359532E4444463031');
  const [le, setLe] = useState('00');
  const [apduFlags, setApduFlags] = useState('-s -k');

  const assembledApdu = buildApduHex({ cla, ins, p1, p2, data: apduData, le });

  const runApdu = () => {
    const cmd = `hf 14a apdu ${apduFlags} -d ${assembledApdu}`.trim();
    void bridge.runCommand(cmd, { parseAs: 'apdu', requestMeta: { requestHex: assembledApdu } });
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'mifare', label: 'MIFARE Classic / Ultralight / DESFire', icon: KeyRound },
          { id: 'apdu', label: 'EMV & ISO 7816-4 APDU Lab', icon: CreditCard },
          { id: 'lf', label: 'LF 125/134 kHz (EM410x / HID / T55xx)', icon: Radio },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as 'mifare' | 'apdu' | 'lf')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
                subTab === t.id
                  ? 'bg-cyan-600 text-white'
                  : 'border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* MIFARE Tab */}
      {subTab === 'mifare' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-100">MIFARE Classic Operations</h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-slate-400">Card Size</span>
                <select
                  value={mfType}
                  onChange={(e) => setMfType(e.target.value as '--1k' | '--4k' | '--mini')}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200"
                >
                  <option value="--1k">1K (16 sectors)</option>
                  <option value="--4k">4K (40 sectors)</option>
                  <option value="--mini">Mini (5 sectors)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Key Dictionary (.dic)</span>
                <input
                  value={mfDict}
                  onChange={(e) => setMfDict(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-slate-200"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Dump Filename</span>
                <input
                  value={mfDumpFile}
                  onChange={(e) => setMfDumpFile(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-slate-200"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Target / Sim UID (Hex)</span>
                <input
                  value={mfUid}
                  onChange={(e) => setMfUid(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-slate-200"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <OpBtn
                label="Autopwn (Keys + Dump)"
                cmd={`hf mf autopwn ${mfType}`}
                disabled={!connected || busy}
                primary
                onClick={() => void bridge.runCommand(`hf mf autopwn ${mfType}`)}
              />
              <OpBtn
                label="Check Keys (.dic)"
                cmd={`hf mf chk ${mfType} -f ${mfDict}`}
                disabled={!connected || busy}
                onClick={() => void bridge.runCommand(`hf mf chk ${mfType} -f ${mfDict}`)}
              />
              <OpBtn
                label="Dump Memory"
                cmd={`hf mf dump ${mfType} -f ${mfDumpFile}`}
                disabled={!connected || busy}
                onClick={() => void bridge.runCommand(`hf mf dump ${mfType} -f ${mfDumpFile}`)}
              />
              <OpBtn
                label="Restore Dump"
                cmd={`hf mf restore ${mfType} -f ${mfDumpFile}`}
                disabled={!connected || busy}
                onClick={() => void bridge.runCommand(`hf mf restore ${mfType} -f ${mfDumpFile}`)}
              />
              <OpBtn
                label="Clone to Gen1A Magic"
                cmd={`hf mf cload -f ${mfDumpFile}`}
                disabled={!connected || busy}
                onClick={() => void bridge.runCommand(`hf mf cload -f ${mfDumpFile}`)}
              />
              <OpBtn
                label="Simulate Card"
                cmd={`hf mf sim ${mfType} -u ${mfUid}`}
                disabled={!connected || busy}
                onClick={() => void bridge.runCommand(`hf mf sim ${mfType} -u ${mfUid}`)}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-100">Ultralight / NTAG, DESFire & Other HF</h3>
            <div className="grid grid-cols-2 gap-2">
              <OpBtn label="Ultralight / NTAG Info" cmd="hf mfu info" disabled={!connected || busy} onClick={() => void bridge.runCommand('hf mfu info', { parseAs: 'card' })} />
              <OpBtn label="Ultralight / NTAG Dump" cmd="hf mfu dump" disabled={!connected || busy} onClick={() => void bridge.runCommand('hf mfu dump')} />
              <OpBtn label="DESFire Info" cmd="hf mfdes info" disabled={!connected || busy} onClick={() => void bridge.runCommand('hf mfdes info', { parseAs: 'card' })} />
              <OpBtn label="DESFire List Apps" cmd="hf mfdes lsapp" disabled={!connected || busy} onClick={() => void bridge.runCommand('hf mfdes lsapp')} />
              <OpBtn label="DESFire Free Mem" cmd="hf mfdes freemem" disabled={!connected || busy} onClick={() => void bridge.runCommand('hf mfdes freemem')} />
              <OpBtn label="FeliCa Info" cmd="hf felica info" disabled={!connected || busy} onClick={() => void bridge.runCommand('hf felica info', { parseAs: 'card' })} />
              <OpBtn label="ISO 15693 Info" cmd="hf 15 info" disabled={!connected || busy} onClick={() => void bridge.runCommand('hf 15 info', { parseAs: 'card' })} />
              <OpBtn label="HID iCLASS Info" cmd="hf iclass info" disabled={!connected || busy} onClick={() => void bridge.runCommand('hf iclass info', { parseAs: 'card' })} />
            </div>
          </div>
        </div>
      )}

      {/* EMV & ISO 7816-4 APDU Lab */}
      {subTab === 'apdu' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-100">EMV Quick Flows & Presets (doc/BASIC.md)</h3>
            <div className="grid grid-cols-2 gap-2">
              <OpBtn label="EMV Scan" cmd="emv scan" primary disabled={!connected || busy} onClick={() => void bridge.runCommand('emv scan', { parseAs: 'card' })} />
              <OpBtn label="EMV Select PPSE" cmd="emv pse -s" disabled={!connected || busy} onClick={() => void bridge.runCommand('emv pse -s', { parseAs: 'card' })} />
              <OpBtn label="EMV Exec Flow" cmd="emv exec -s" disabled={!connected || busy} onClick={() => void bridge.runCommand('emv exec -s', { parseAs: 'card' })} />
              <OpBtn label="EMV Search AIDs" cmd="emv search -s" disabled={!connected || busy} onClick={() => void bridge.runCommand('emv search -s', { parseAs: 'card' })} />
            </div>

            <div className="pt-2 space-y-1.5 max-h-80 overflow-y-auto pr-1">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                ISO 7816-4 APDU Templates
              </div>
              {APDU_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    setCla(preset.cla);
                    setIns(preset.ins);
                    setP1(preset.p1);
                    setP2(preset.p2);
                    setApduData(preset.data);
                    setLe(preset.le);
                    setApduFlags(preset.flags);
                  }}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-left hover:border-cyan-500/40 transition"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-200">{preset.name}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                      {preset.category}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{preset.description}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-4">
            <h3 className="text-sm font-semibold text-slate-100">ISO/IEC 7816-4 APDU Composer</h3>

            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 text-xs">
              {[
                { label: 'CLA', val: cla, set: setCla },
                { label: 'INS', val: ins, set: setIns },
                { label: 'P1', val: p1, set: setP1 },
                { label: 'P2', val: p2, set: setP2 },
                { label: 'Le', val: le, set: setLe },
                { label: 'PM3 Flags', val: apduFlags, set: setApduFlags },
              ].map((f) => (
                <label key={f.label} className="space-y-1">
                  <span className="text-slate-400">{f.label}</span>
                  <input
                    value={f.val}
                    onChange={(e) => f.set(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-slate-100"
                  />
                </label>
              ))}
            </div>

            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Command Data Field (Hex — Lc auto-calculated)</span>
              <input
                value={apduData}
                onChange={(e) => setApduData(e.target.value)}
                placeholder="e.g. 325041592E5359532E4444463031"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-slate-100"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
              <div className="font-mono text-xs text-cyan-300 break-all">
                hf 14a apdu {apduFlags} -d {assembledApdu}
              </div>
              <button
                type="button"
                disabled={!connected || busy}
                onClick={runApdu}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                Transmit APDU
              </button>
            </div>

            {/* APDU Exchange Log */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-400">APDU Response Log (SW1 / SW2 Decoded)</div>
              {bridge.apduLog.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                  Select a preset (like EMV Step 1: Select PPSE) and click <strong>Transmit APDU</strong>.
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {bridge.apduLog.map((entry, idx) => (
                    <div key={idx} className="rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">TX &gt;&gt;&gt; {entry.requestHex}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            entry.statusHex === '9000' || entry.statusHex === '9100'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          SW: {entry.statusHex || 'N/A'} — {entry.statusMeaning}
                        </span>
                      </div>
                      <div className="break-all text-cyan-200">
                        RX &lt;&lt;&lt; {entry.dataHex || '(empty payload)'}{' '}
                        <span className="text-emerald-400">{entry.sw1} {entry.sw2}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* LF Operations Tab */}
      {subTab === 'lf' && (
        <div className="grid gap-4 lg:grid-cols-3">
          {/* EM410x */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-100">EM410x (125 kHz)</h3>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">EM410x 5-Byte ID (Hex)</span>
              <input
                value={emId}
                onChange={(e) => setEmId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-slate-100"
              />
            </label>
            <div className="grid gap-2">
              <OpBtn label="Read EM410x" cmd="lf em 410x reader" primary disabled={!connected || busy} onClick={() => void bridge.runCommand('lf em 410x reader', { parseAs: 'card' })} />
              <OpBtn label="Clone to T55x7" cmd={`lf em 410x clone --id ${emId}`} disabled={!connected || busy} onClick={() => void bridge.runCommand(`lf em 410x clone --id ${emId}`)} />
              <OpBtn label="Simulate EM410x" cmd={`lf em 410x sim --id ${emId}`} disabled={!connected || busy} onClick={() => void bridge.runCommand(`lf em 410x sim --id ${emId}`)} />
            </div>
          </div>

          {/* HID Prox */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-100">HID Prox (125 kHz)</h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-slate-400">Facility Code</span>
                <input value={hidFc} onChange={(e) => setHidFc(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-slate-100" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Card Number</span>
                <input value={hidCn} onChange={(e) => setHidCn(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-slate-100" />
              </label>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Raw Hex (Optional)</span>
              <input value={hidRaw} onChange={(e) => setHidRaw(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-slate-100" />
            </label>
            <div className="grid gap-2">
              <OpBtn label="Read HID Prox" cmd="lf hid reader" primary disabled={!connected || busy} onClick={() => void bridge.runCommand('lf hid reader', { parseAs: 'card' })} />
              <OpBtn label="Clone H10301 (FC/CN)" cmd={`lf hid clone -w H10301 --fc ${hidFc} --cn ${hidCn}`} disabled={!connected || busy} onClick={() => void bridge.runCommand(`lf hid clone -w H10301 --fc ${hidFc} --cn ${hidCn}`)} />
              <OpBtn label="Simulate Raw HID" cmd={`lf hid sim -r ${hidRaw}`} disabled={!connected || busy} onClick={() => void bridge.runCommand(`lf hid sim -r ${hidRaw}`)} />
            </div>
          </div>

          {/* T55xx & Other LF */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-100">T55x7 / T5577 & Other LF</h3>
            <div className="grid gap-2">
              <OpBtn label="T55xx Detect" cmd="lf t55xx detect" primary disabled={!connected || busy} onClick={() => void bridge.runCommand('lf t55xx detect', { parseAs: 'card' })} />
              <OpBtn label="T55xx Dump Blocks" cmd="lf t55xx dump" disabled={!connected || busy} onClick={() => void bridge.runCommand('lf t55xx dump')} />
              <OpBtn label="T55xx Wipe to Factory" cmd="lf t55xx wipe" disabled={!connected || busy} onClick={() => void bridge.runCommand('lf t55xx wipe')} />
              <OpBtn label="Indala Reader" cmd="lf indala reader" disabled={!connected || busy} onClick={() => void bridge.runCommand('lf indala reader', { parseAs: 'card' })} />
              <OpBtn label="AWID Reader" cmd="lf awid reader" disabled={!connected || busy} onClick={() => void bridge.runCommand('lf awid reader', { parseAs: 'card' })} />
              <OpBtn label="FDX-B Animal ID" cmd="lf fdx reader" disabled={!connected || busy} onClick={() => void bridge.runCommand('lf fdx reader', { parseAs: 'card' })} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const OpBtn: React.FC<{
  label: string;
  cmd: string;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
}> = ({ label, cmd, onClick, disabled, primary }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`rounded-lg px-3 py-2 text-left text-xs transition disabled:opacity-40 ${
      primary
        ? 'bg-cyan-600 text-white hover:bg-cyan-500'
        : 'border border-slate-700 bg-slate-950/80 text-slate-200 hover:border-cyan-500/40 hover:bg-slate-800'
    }`}
  >
    <div className="font-medium">{label}</div>
    <div className="mt-0.5 truncate font-mono text-[10px] opacity-70">{cmd}</div>
  </button>
);
