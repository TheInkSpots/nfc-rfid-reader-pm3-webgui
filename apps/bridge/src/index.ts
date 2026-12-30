import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import {
  BridgeStatus,
  BridgeStatusSchema,
  ClientMessage,
  ClientMessageSchema,
  MockCardProfile,
  PollMode,
  ServerMessage,
  ServerMessageSchema,
  parseApduOutput,
  parseCardOutput,
  parseHwTune,
  parseHwVersion,
  parseTraceList,
  parseWaveformSamples,
} from '@pm3/shared';
import { loadCommandCatalog } from './catalogLoader.js';
import { MockPM3Transport } from './mockTransport.js';
import { SerialMutex } from './mutex.js';
import { discoverSerialPorts, inspectInstalledFirmware } from './serial.js';
import { LocalStorageManager } from './storage.js';
import { PM3Transport, PersistentPM3Transport, runFirmwareFlash } from './transport.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(__dirname, '../../..');
const PORT = Number(process.env.BRIDGE_PORT ?? 8080);

const mutex = new SerialMutex();
const storage = new LocalStorageManager(path.join(WORKSPACE_ROOT, 'data'));
storage.seedSampleWorkspaceFiles();

const clients = new Set<WebSocket>();

function broadcast(msg: ServerMessage): void {
  const validated = ServerMessageSchema.parse(msg);
  const payload = JSON.stringify(validated);
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function sendTo(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(ServerMessageSchema.parse(msg)));
}

const onStream = (chunk: string, stream: 'stdout' | 'stderr' | 'system') => {
  broadcast({ type: 'output_chunk', id: null, chunk, stream });
};

const hardwareTransport = new PersistentPM3Transport(mutex, storage.getDumpsDir(), onStream);
const mockTransport = new MockPM3Transport(mutex, onStream);

let activeTransport: PM3Transport = mockTransport;
let cachedFirmware = await inspectInstalledFirmware();

let pollingState: { active: boolean; mode: PollMode; intervalMs: number } = {
  active: false,
  mode: 'hf',
  intervalMs: 1800,
};
let pollTimer: NodeJS.Timeout | null = null;
let lastPolledUid: string | null = null;

function getBridgeStatus(): BridgeStatus {
  const m = mutex.getStatus();
  return BridgeStatusSchema.parse({
    mode: activeTransport.mode,
    connected: activeTransport.isConnected(),
    port: activeTransport.getPort(),
    busy: m.busy,
    currentCommand: m.currentLabel,
    activeMockCard: mockTransport.getProfile(),
    polling: pollingState,
    firmwareBuild: cachedFirmware,
  });
}

function broadcastStatus(): void {
  broadcast({ type: 'status', status: getBridgeStatus() });
}

function detectParserKind(command: string, explicit?: string): string {
  if (explicit && explicit !== 'auto') return explicit;
  const lower = command.trim().toLowerCase();
  if (/^(hf search|lf search|hf 14a reader|hf 14a info|emv scan|emv pse|emv exec|hf mfdes info|hf felica info|lf em 410x reader|lf hid reader|lf t55xx detect|auto)\b/.test(lower)) {
    return 'card';
  }
  if (/^hw\s+(version|ver)\b/.test(lower)) return 'hw_version';
  if (/^(hw|hf|lf)\s+tune\b/.test(lower)) return 'hw_tune';
  if (/^trace\s+list\b/.test(lower)) return 'trace';
  if (/^(data\s+print|data\s+samples)\b/.test(lower)) return 'waveform';
  if (/^hf\s+14a\s+apdu\b/.test(lower)) return 'apdu';
  return 'none';
}

async function executeAndBroadcast(params: {
  id: string;
  command: string;
  timeoutMs?: number;
  parseAs?: string;
  requestMeta?: Record<string, string>;
  fromPolling?: boolean;
}): Promise<void> {
  broadcast({ type: 'command_started', id: params.id, command: params.command });
  broadcastStatus();

  try {
    const res = await activeTransport.run(params.command, {
      timeoutMs: params.timeoutMs,
    });

    const parserKind = detectParserKind(params.command, params.parseAs);
    const resultMsg: ServerMessage = {
      type: 'command_result',
      id: params.id,
      command: params.command,
      ok: true,
      durationMs: res.durationMs,
      rawOutput: res.rawOutput,
      cleanOutput: res.cleanOutput,
    };

    if (parserKind === 'card') {
      const card = parseCardOutput(params.command, res.rawOutput);
      resultMsg.card = card;

      if (card.status === 'detected') {
        const dedupKey = `${card.family}:${card.uid ?? card.cardName}`;
        if (!params.fromPolling || dedupKey !== lastPolledUid) {
          lastPolledUid = dedupKey;
          const item = storage.addHistory(card);
          broadcast({ type: 'history_added', item });
        }
      } else if (params.fromPolling) {
        lastPolledUid = null;
      }
    } else if (parserKind === 'hw_version') {
      resultMsg.hwVersion = parseHwVersion(res.rawOutput);
    } else if (parserKind === 'hw_tune') {
      resultMsg.hwTune = parseHwTune(res.rawOutput);
    } else if (parserKind === 'trace') {
      resultMsg.trace = parseTraceList(res.rawOutput);
    } else if (parserKind === 'waveform') {
      resultMsg.waveform = parseWaveformSamples(res.rawOutput, params.command);
    } else if (parserKind === 'apdu') {
      const reqHex =
        params.requestMeta?.requestHex ??
        params.command.match(/-d\s+([0-9A-Fa-f\s]+)/i)?.[1] ??
        '';
      resultMsg.apdu = parseApduOutput(reqHex, res.rawOutput);
    }

    broadcast(resultMsg);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    broadcast({
      type: 'command_result',
      id: params.id,
      command: params.command,
      ok: false,
      durationMs: 0,
      rawOutput: '',
      cleanOutput: '',
      error: message,
    });
  } finally {
    broadcastStatus();
  }
}

function stopPolling(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  pollingState = { ...pollingState, active: false };
  lastPolledUid = null;
}

function startPolling(mode: PollMode, intervalMs: number): void {
  stopPolling();
  pollingState = { active: true, mode, intervalMs };

  let toggle = false;
  const tick = async () => {
    if (!pollingState.active || !activeTransport.isConnected() || mutex.isBusy()) {
      return;
    }
    let cmd = 'hf search';
    if (pollingState.mode === 'lf') cmd = 'lf search';
    else if (pollingState.mode === 'dual') {
      cmd = toggle ? 'lf search' : 'hf search';
      toggle = !toggle;
    }

    await executeAndBroadcast({
      id: `poll-${Date.now()}`,
      command: cmd,
      timeoutMs: 8000,
      parseAs: 'card',
      fromPolling: true,
    });
  };

  pollTimer = setInterval(() => {
    void tick();
  }, intervalMs);
  void tick();
}

async function handleClientMessage(ws: WebSocket, raw: string): Promise<void> {
  let msg: ClientMessage;
  try {
    msg = ClientMessageSchema.parse(JSON.parse(raw));
  } catch (err) {
    sendTo(ws, {
      type: 'error',
      message: `Invalid WebSocket message: ${err instanceof Error ? err.message : String(err)}`,
    });
    return;
  }

  switch (msg.type) {
    case 'refresh_ports': {
      const ports = await discoverSerialPorts();
      cachedFirmware = await inspectInstalledFirmware();
      broadcast({ type: 'ports', ports });
      broadcastStatus();
      break;
    }

    case 'connect': {
      stopPolling();
      try {
        if (activeTransport.isConnected()) {
          await activeTransport.disconnect();
        }
        if (msg.mode === 'mock') {
          activeTransport = mockTransport;
          await mockTransport.connect();
        } else {
          let targetPort = msg.port;
          if (!targetPort) {
            const ports = await discoverSerialPorts();
            const pm3Port = ports.find((p) => p.isProxmark3);
            if (!pm3Port) {
              throw new Error(
                'No Proxmark3 USB device detected (/dev/cu.usbmodem* on macOS or COM* on Windows). Check the side micro-USB port, use a data cable, or switch to Demo/Mock mode.'
              );
            }
            targetPort = pm3Port.path;
          }
          activeTransport = hardwareTransport;
          await hardwareTransport.connect(targetPort);
        }
      } catch (err) {
        sendTo(ws, {
          type: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
      broadcastStatus();
      break;
    }

    case 'disconnect': {
      stopPolling();
      await activeTransport.disconnect();
      broadcastStatus();
      break;
    }

    case 'set_mock_card': {
      mockTransport.setProfile(msg.profile as MockCardProfile);
      lastPolledUid = null;
      broadcastStatus();
      break;
    }

    case 'set_polling': {
      if (msg.active) {
        startPolling(msg.mode ?? pollingState.mode, msg.intervalMs ?? pollingState.intervalMs);
      } else {
        stopPolling();
      }
      broadcastStatus();
      break;
    }

    case 'run_command': {
      void executeAndBroadcast({
        id: msg.id,
        command: msg.command,
        timeoutMs: msg.timeoutMs,
        parseAs: msg.parseAs,
        requestMeta: msg.requestMeta,
      });
      break;
    }

    case 'abort': {
      stopPolling();
      activeTransport.abort();
      broadcastStatus();
      break;
    }

    case 'terminal_input': {
      activeTransport.sendRawInput(msg.data);
      break;
    }

    case 'flash_firmware': {
      stopPolling();
      const targetPort = msg.port ?? hardwareTransport.getPort();
      if (!targetPort) {
        sendTo(ws, {
          type: 'error',
          message: 'Select a real Proxmark3 port (/dev/cu.usbmodem* or COM*) before flashing.',
        });
        return;
      }

      broadcast({ type: 'command_started', id: msg.id, command: `flash ${msg.target}` });
      await hardwareTransport.disconnect();
      broadcastStatus();

      const flashRes = await runFirmwareFlash({
        target: msg.target,
        port: targetPort,
        force: msg.force,
        onChunk: (chunk, stream) => broadcast({ type: 'output_chunk', id: msg.id, chunk, stream }),
      });

      broadcast({
        type: 'command_result',
        id: msg.id,
        command: `flash ${msg.target}`,
        ok: flashRes.ok,
        durationMs: 0,
        rawOutput: flashRes.rawOutput,
        cleanOutput: flashRes.rawOutput,
        error: flashRes.error,
      });
      broadcastStatus();
      break;
    }
  }
}

// REST helpers
function setCors(res: http.ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  setCors(res);
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

async function readRequestBody(req: http.IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

const server = http.createServer(async (req, res) => {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const pathname = url.pathname;

  try {
    if (req.method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, { ok: true, status: getBridgeStatus() });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/catalog') {
      const catalog = await loadCommandCatalog();
      sendJson(res, 200, { commands: catalog });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/ports') {
      const ports = await discoverSerialPorts();
      sendJson(res, 200, { ports });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/files') {
      sendJson(res, 200, { files: storage.listFiles() });
      return;
    }

    const fileInspectMatch = pathname.match(/^\/api\/files\/(dump|key)\/([^/]+)\/inspect$/);
    if (req.method === 'GET' && fileInspectMatch) {
      const kind = fileInspectMatch[1] as 'dump' | 'key';
      const name = decodeURIComponent(fileInspectMatch[2]);
      sendJson(res, 200, storage.inspectFile(kind, name));
      return;
    }

    const fileItemMatch = pathname.match(/^\/api\/files\/(dump|key)\/([^/]+)$/);
    if (fileItemMatch) {
      const kind = fileItemMatch[1] as 'dump' | 'key';
      const name = decodeURIComponent(fileItemMatch[2]);
      if (req.method === 'GET') {
        const { file, buffer } = storage.readFile(kind, name);
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${file.name}"`,
        });
        res.end(buffer);
        return;
      }
      if (req.method === 'DELETE') {
        storage.deleteFile(kind, name);
        sendJson(res, 200, { ok: true });
        return;
      }
    }

    const fileUploadMatch = pathname.match(/^\/api\/files\/(dump|key)$/);
    if (req.method === 'POST' && fileUploadMatch) {
      const kind = fileUploadMatch[1] as 'dump' | 'key';
      const body = JSON.parse((await readRequestBody(req)).toString('utf8')) as {
        name: string;
        contentBase64: string;
      };
      const buf = Buffer.from(body.contentBase64, 'base64');
      const saved = storage.saveFile(kind, body.name, buf);
      sendJson(res, 201, { file: saved });
      return;
    }

    if (pathname === '/api/history') {
      if (req.method === 'GET') {
        sendJson(res, 200, { items: storage.getHistory() });
        return;
      }
      if (req.method === 'DELETE') {
        storage.clearHistory();
        sendJson(res, 200, { ok: true });
        return;
      }
    }

    const historyItemMatch = pathname.match(/^\/api\/history\/([^/]+)$/);
    if (historyItemMatch) {
      const id = decodeURIComponent(historyItemMatch[1]);
      if (req.method === 'PATCH') {
        const body = JSON.parse((await readRequestBody(req)).toString('utf8')) as { note: string };
        const updated = storage.updateHistoryNote(id, body.note ?? '');
        sendJson(res, updated ? 200 : 404, updated ? { item: updated } : { error: 'Not found' });
        return;
      }
      if (req.method === 'DELETE') {
        storage.deleteHistory(id);
        sendJson(res, 200, { ok: true });
        return;
      }
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
});

const wss = new WebSocketServer({ server });

wss.on('connection', async (ws) => {
  clients.add(ws);
  sendTo(ws, { type: 'status', status: getBridgeStatus() });
  const ports = await discoverSerialPorts();
  sendTo(ws, { type: 'ports', ports });

  ws.on('message', (data) => {
    void handleClientMessage(ws, data.toString());
  });

  ws.on('close', () => {
    clients.delete(ws);
  });

  ws.on('error', () => {
    clients.delete(ws);
  });
});

// Auto-connect to real Proxmark3 if present, otherwise start ready in Mock/Demo mode
async function bootstrap(): Promise<void> {
  const ports = await discoverSerialPorts();
  const pm3Port = ports.find((p) => p.isProxmark3);
  if (pm3Port) {
    try {
      activeTransport = hardwareTransport;
      await hardwareTransport.connect(pm3Port.path);
      console.log(`[bridge] Connected to Proxmark3 on ${pm3Port.path}`);
    } catch (err) {
      console.warn(`[bridge] Auto-connect failed, falling back to Demo/Mock mode:`, err);
      activeTransport = mockTransport;
      await mockTransport.connect();
    }
  } else {
    activeTransport = mockTransport;
    await mockTransport.connect();
    console.log('[bridge] No Proxmark3 detected — started in Demo/Mock Hardware Mode');
  }

  server.listen(PORT, () => {
    console.log(`[bridge] Local WebSocket & REST Bridge listening on http://localhost:${PORT}`);
    console.log(`[bridge] Firmware platform detected: ${cachedFirmware.detectedPlatform}`);
    if (cachedFirmware.warning) {
      console.warn(`[bridge] WARNING: ${cachedFirmware.warning}`);
    }
  });
}

async function shutdown(signal: string): Promise<void> {
  console.log(`\n[bridge] Received ${signal}, shutting down cleanly...`);
  stopPolling();
  await hardwareTransport.disconnect();
  await mockTransport.disconnect();
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

void bootstrap();
