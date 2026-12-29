import React, { useEffect, useRef, useState } from 'react';
import { Activity, ExternalLink, ListTree, ZoomIn, ZoomOut } from 'lucide-react';
import { UseBridgeResult } from '../lib/wsClient';

const TRACE_PROTOCOLS = [
  { id: '14a', label: 'ISO 14443-A' },
  { id: 'mf', label: 'MIFARE Classic' },
  { id: '14b', label: 'ISO 14443-B' },
  { id: '15', label: 'ISO 15693' },
  { id: 'felica', label: 'FeliCa' },
  { id: '7816', label: 'ISO 7816 APDU' },
  { id: 'iclass', label: 'iCLASS' },
  { id: 'hitag', label: 'Hitag' },
];

export const SignalTracePanel: React.FC<{ bridge: UseBridgeResult }> = ({ bridge }) => {
  const { lastWaveform, lastTrace, status } = bridge;
  const busy = Boolean(status?.busy);
  const connected = Boolean(status?.connected);

  const [traceProto, setTraceProto] = useState('14a');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Render interactive waveform canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, w, h);

    // Grid
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    for (let y = 0; y <= 4; y++) {
      const py = (h / 4) * y;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
      ctx.stroke();
    }
    for (let x = 0; x <= 10; x++) {
      const px = (w / 10) * x;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();
    }

    // Center zero line
    ctx.strokeStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const samples = lastWaveform?.samples ?? [];
    if (samples.length === 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = '12px monospace';
      ctx.fillText('No waveform loaded — click "Capture LF & Load Samples" or "Read GraphBuffer".', 20, h / 2 - 8);
      return;
    }

    const visibleCount = Math.max(16, Math.floor(samples.length / zoom));
    const maxStart = Math.max(0, samples.length - visibleCount);
    const startIdx = Math.min(maxStart, Math.floor(pan * maxStart));
    const slice = samples.slice(startIdx, startIdx + visibleCount);

    const maxAbs = Math.max(128, Math.abs(lastWaveform?.min ?? 0), Math.abs(lastWaveform?.max ?? 0));

    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    slice.forEach((val, idx) => {
      const x = (idx / Math.max(1, slice.length - 1)) * w;
      const y = h / 2 - (val / maxAbs) * (h * 0.42);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }, [lastWaveform, zoom, pan]);

  return (
    <div className="space-y-5">
      {/* Waveform Canvas */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">LF / Data Buffer Waveform Viewer</h2>
            {lastWaveform && (
              <span className="font-mono text-[11px] text-slate-400">
                {lastWaveform.samples.length} samples (min {lastWaveform.min}, max {lastWaveform.max})
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!connected || busy}
              onClick={() => void bridge.runCommand('lf read; data samples', { parseAs: 'waveform' })}
              className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
            >
              Capture LF &amp; Load Samples
            </button>
            <button
              type="button"
              disabled={!connected || busy}
              onClick={() => void bridge.runCommand('data print', { parseAs: 'waveform' })}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              Read GraphBuffer
            </button>
            <button
              type="button"
              disabled={!connected || busy}
              onClick={() => void bridge.runCommand('data plot')}
              title="Open native macOS Qt data plot window"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-300 hover:border-cyan-500/40 hover:text-white disabled:opacity-40"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Native Qt Plot
            </button>
          </div>
        </div>

        <canvas
          ref={canvasRef}
          width={960}
          height={230}
          className="w-full rounded-lg border border-slate-800 bg-slate-950"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, z / 1.5))}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 hover:text-white"
            >
              <ZoomOut className="h-3.5 w-3.5" /> Out
            </button>
            <span className="font-mono">{zoom.toFixed(1)}x</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(16, z * 1.5))}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 hover:text-white"
            >
              <ZoomIn className="h-3.5 w-3.5" /> In
            </button>
          </div>
          <label className="flex flex-1 max-w-md items-center gap-2">
            <span>Pan:</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={pan}
              onChange={(e) => setPan(Number(e.target.value))}
              className="w-full accent-cyan-500"
            />
          </label>
        </div>
      </section>

      {/* Protocol Trace Decoder Table */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ListTree className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">Decoded Protocol Trace (`trace list`)</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={traceProto}
              onChange={(e) => setTraceProto(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
            >
              {TRACE_PROTOCOLS.map((p) => (
                <option key={p.id} value={p.id}>
                  -t {p.id} ({p.label})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!connected || busy}
              onClick={() => void bridge.runCommand(`trace list -t ${traceProto}`, { parseAs: 'trace' })}
              className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
            >
              Load Trace
            </button>
            <button
              type="button"
              disabled={!connected || busy}
              onClick={() => void bridge.runCommand('hf 14a sniff')}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              Start 14a Sniff
            </button>
          </div>
        </div>

        {lastTrace.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 p-8 text-center text-xs text-slate-500">
            No trace frames loaded. Click <strong>Load Trace</strong> after a scan or sniff.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left font-mono text-xs">
              <thead className="bg-slate-950 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Start</th>
                  <th className="px-3 py-2">End</th>
                  <th className="px-3 py-2">Dir</th>
                  <th className="px-3 py-2">Hex Payload</th>
                  <th className="px-3 py-2">CRC</th>
                  <th className="px-3 py-2">Annotation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-slate-900/40">
                {lastTrace.map((f) => (
                  <tr key={f.index} className="hover:bg-slate-800/40">
                    <td className="px-3 py-1.5 text-slate-500">{f.index}</td>
                    <td className="px-3 py-1.5 text-slate-400">{f.start}</td>
                    <td className="px-3 py-1.5 text-slate-400">{f.end}</td>
                    <td className="px-3 py-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          f.src === 'Rdr'
                            ? 'bg-cyan-500/20 text-cyan-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {f.src}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 text-slate-100">{f.dataHex}</td>
                    <td className="px-3 py-1.5">
                      {f.crcOk === true && <span className="text-emerald-400">ok</span>}
                      {f.crcOk === false && <span className="text-rose-400">!crc</span>}
                    </td>
                    <td className="px-3 py-1.5 text-slate-300">{f.annotation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
