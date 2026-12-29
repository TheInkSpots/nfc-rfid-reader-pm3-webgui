import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApduResponse,
  BridgeStatus,
  CardResult,
  ClientMessage,
  HwTune,
  HwVersion,
  MockCardProfile,
  PollMode,
  ScanHistoryItem,
  SerialPortInfo,
  ServerMessage,
  ServerMessageSchema,
  TraceFrame,
  WaveformData,
} from '@pm3/shared';

export type CommandResultEvent = Extract<ServerMessage, { type: 'command_result' }>;

export interface UseBridgeResult {
  wsConnected: boolean;
  status: BridgeStatus | null;
  ports: SerialPortInfo[];
  lastError: string | null;
  clearError: () => void;
  lastCard: CardResult | null;
  lastHwVersion: HwVersion | null;
  lastHwTune: HwTune | null;
  tuneHistory: HwTune[];
  lastTrace: TraceFrame[];
  lastWaveform: WaveformData | null;
  lastApdu: ApduResponse | null;
  apduLog: ApduResponse[];
  lastResult: CommandResultEvent | null;
  history: ScanHistoryItem[];
  setHistory: React.Dispatch<React.SetStateAction<ScanHistoryItem[]>>;
  subscribeTerminal: (cb: (chunk: string, stream: 'stdout' | 'stderr' | 'system') => void) => () => void;
  runCommand: (
    command: string,
    opts?: {
      parseAs?: 'auto' | 'card' | 'hw_version' | 'hw_tune' | 'trace' | 'waveform' | 'apdu' | 'none';
      timeoutMs?: number;
      requestMeta?: Record<string, string>;
    }
  ) => Promise<CommandResultEvent>;
  abort: () => void;
  connectDevice: (mode: 'hardware' | 'mock', port?: string) => void;
  disconnectDevice: () => void;
  refreshPorts: () => void;
  setMockCard: (profile: MockCardProfile) => void;
  setPolling: (active: boolean, mode?: PollMode, intervalMs?: number) => void;
  flashFirmware: (target: 'bootrom' | 'fullimage' | 'all', port?: string, force?: boolean) => Promise<CommandResultEvent>;
  sendTerminalInput: (data: string) => void;
}

const WS_URL =
  import.meta.env.VITE_BRIDGE_WS_URL ??
  `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`;

export function useBridge(): UseBridgeResult {
  const wsRef = useRef<WebSocket | null>(null);
  const pendingRef = useRef<Map<string, (res: CommandResultEvent) => void>>(new Map());
  const termListenersRef = useRef<Set<(chunk: string, stream: 'stdout' | 'stderr' | 'system') => void>>(new Set());

  const [wsConnected, setWsConnected] = useState(false);
  const [status, setStatus] = useState<BridgeStatus | null>(null);
  const [ports, setPorts] = useState<SerialPortInfo[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastCard, setLastCard] = useState<CardResult | null>(null);
  const [lastHwVersion, setLastHwVersion] = useState<HwVersion | null>(null);
  const [lastHwTune, setLastHwTune] = useState<HwTune | null>(null);
  const [tuneHistory, setTuneHistory] = useState<HwTune[]>([]);
  const [lastTrace, setLastTrace] = useState<TraceFrame[]>([]);
  const [lastWaveform, setLastWaveform] = useState<WaveformData | null>(null);
  const [lastApdu, setLastApdu] = useState<ApduResponse | null>(null);
  const [apduLog, setApduLog] = useState<ApduResponse[]>([]);
  const [lastResult, setLastResult] = useState<CommandResultEvent | null>(null);
  const [history, setHistory] = useState<ScanHistoryItem[]>([]);

  // Initial REST history load
  useEffect(() => {
    fetch('/api/history')
      .then((r) => r.json())
      .then((d: { items?: ScanHistoryItem[] }) => {
        if (Array.isArray(d.items)) setHistory(d.items);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | null = null;

    const connectWs = () => {
      if (closed) return;
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setLastError(null);
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = ServerMessageSchema.parse(JSON.parse(String(evt.data)));
          switch (parsed.type) {
            case 'status':
              setStatus(parsed.status);
              break;
            case 'ports':
              setPorts(parsed.ports);
              break;
            case 'output_chunk':
              for (const cb of termListenersRef.current) {
                cb(parsed.chunk, parsed.stream);
              }
              break;
            case 'command_result': {
              setLastResult(parsed);
              if (!parsed.ok && parsed.error) setLastError(parsed.error);
              if (parsed.card) setLastCard(parsed.card);
              if (parsed.hwVersion) setLastHwVersion(parsed.hwVersion);
              if (parsed.hwTune) {
                setLastHwTune(parsed.hwTune);
                setTuneHistory((prev) => [...prev.slice(-29), parsed.hwTune!]);
              }
              if (parsed.trace) setLastTrace(parsed.trace);
              if (parsed.waveform) setLastWaveform(parsed.waveform);
              if (parsed.apdu) {
                setLastApdu(parsed.apdu);
                setApduLog((prev) => [parsed.apdu!, ...prev.slice(0, 49)]);
              }
              const resolver = pendingRef.current.get(parsed.id);
              if (resolver) {
                pendingRef.current.delete(parsed.id);
                resolver(parsed);
              }
              break;
            }
            case 'history_added':
              setHistory((prev) => [parsed.item, ...prev.slice(0, 499)]);
              break;
            case 'error':
              setLastError(parsed.message);
              break;
          }
        } catch (err) {
          console.error('Malformed WS payload:', err);
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        wsRef.current = null;
        if (!closed) {
          reconnectTimer = window.setTimeout(connectWs, 1500);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connectWs();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const send = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setLastError('Local bridge WebSocket is not connected. Start the bridge with `pnpm dev`.');
      return false;
    }
    ws.send(JSON.stringify(msg));
    return true;
  }, []);

  const subscribeTerminal = useCallback(
    (cb: (chunk: string, stream: 'stdout' | 'stderr' | 'system') => void) => {
      termListenersRef.current.add(cb);
      return () => {
        termListenersRef.current.delete(cb);
      };
    },
    []
  );

  const runCommand = useCallback(
    (
      command: string,
      opts?: {
        parseAs?: 'auto' | 'card' | 'hw_version' | 'hw_tune' | 'trace' | 'waveform' | 'apdu' | 'none';
        timeoutMs?: number;
        requestMeta?: Record<string, string>;
      }
    ): Promise<CommandResultEvent> => {
      const id = `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      return new Promise((resolve) => {
        pendingRef.current.set(id, resolve);
        const ok = send({
          type: 'run_command',
          id,
          command,
          parseAs: opts?.parseAs ?? 'auto',
          timeoutMs: opts?.timeoutMs,
          requestMeta: opts?.requestMeta,
        });
        if (!ok) {
          pendingRef.current.delete(id);
          resolve({
            type: 'command_result',
            id,
            command,
            ok: false,
            durationMs: 0,
            rawOutput: '',
            cleanOutput: '',
            error: 'Bridge WebSocket disconnected',
          });
        }
      });
    },
    [send]
  );

  const flashFirmware = useCallback(
    (target: 'bootrom' | 'fullimage' | 'all', port?: string, force?: boolean): Promise<CommandResultEvent> => {
      const id = `flash-${Date.now()}`;
      return new Promise((resolve) => {
        pendingRef.current.set(id, resolve);
        const ok = send({
          type: 'flash_firmware',
          id,
          target,
          port,
          force,
        });
        if (!ok) {
          pendingRef.current.delete(id);
          resolve({
            type: 'command_result',
            id,
            command: `flash ${target}`,
            ok: false,
            durationMs: 0,
            rawOutput: '',
            cleanOutput: '',
            error: 'Bridge WebSocket disconnected',
          });
        }
      });
    },
    [send]
  );

  return {
    wsConnected,
    status,
    ports,
    lastError,
    clearError: () => setLastError(null),
    lastCard,
    lastHwVersion,
    lastHwTune,
    tuneHistory,
    lastTrace,
    lastWaveform,
    lastApdu,
    apduLog,
    lastResult,
    history,
    setHistory,
    subscribeTerminal,
    runCommand,
    abort: () => send({ type: 'abort' }),
    connectDevice: (mode, port) => send({ type: 'connect', mode, port }),
    disconnectDevice: () => send({ type: 'disconnect' }),
    refreshPorts: () => send({ type: 'refresh_ports' }),
    setMockCard: (profile) => send({ type: 'set_mock_card', profile }),
    setPolling: (active, mode, intervalMs) => send({ type: 'set_polling', active, mode, intervalMs }),
    flashFirmware,
    sendTerminalInput: (data) => send({ type: 'terminal_input', data }),
  };
}
