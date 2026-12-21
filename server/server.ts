import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createHttpServer, type Server as HttpServer, type IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { handleNpcReplyRequest } from './ai.ts';
import {
  cleanLook,
  cleanModelIndex,
  cleanName,
  cleanState,
  cleanText,
  MAX_CHAT,
  MAX_MESSAGE_BYTES,
  type PlayerSnapshot,
  type ServerMessage,
} from '../src/network/protocol.ts';
import {
  cleanEmote,
  cleanId,
  cleanRtc,
  EMOTE_BURST,
  EMOTE_REFILL_MS,
  RTC_BURST,
  RTC_REFILL_MS,
  TokenBucket,
} from '../src/network/socialProtocol.ts';

export interface ServerOptions {
  server?: HttpServer;
  port?: number;
  tickRate?: number; // Snapshot broadcast rate in Hz (default 20)
  /** Milliseconds between liveness pings; a client that misses one is dropped (default 10 s). */
  heartbeatMs?: number;
}

/** Chat flood limit: a burst of this many lines, then one more every CHAT_REFILL_MS. */
const CHAT_BURST = 5;
const CHAT_REFILL_MS = 1500;

interface Connection {
  readonly snap: PlayerSnapshot;
  /** Has sent a position. Until then nobody else is told about this player (it would show at the gate, 0,0). */
  ready: boolean;
  /** Answered the last liveness ping. */
  alive: boolean;
  chatTokens: number;
  chatRefilled: number;
  /** Flood limits on emotes and on voice signalling. */
  readonly emotes: TokenBucket;
  readonly signals: TokenBucket;
}

export function createMultiplayerServer(options: ServerOptions = {}) {
  const tickRate = options.tickRate ?? 20;
  const tickInterval = 1000 / tickRate;
  const heartbeatMs = options.heartbeatMs ?? 10_000;

  let wss: WebSocketServer;
  let onUpgrade: ((req: IncomingMessage, socket: Duplex, head: Buffer) => void) | null = null;
  if (options.server) {
    wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
    onUpgrade = (req, socket, head) => {
      // Only /ws: Vite's own hot-reload socket shares this HTTP server.
      if (new URL(req.url ?? '/', 'http://localhost').pathname !== '/ws') return;
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    };
    options.server.on('upgrade', onUpgrade);
  } else {
    wss = new WebSocketServer({ port: options.port ?? 3000, maxPayload: MAX_MESSAGE_BYTES });
  }

  const players = new Map<WebSocket, Connection>();
  /** Sockets by player id, for voice signals addressed to one player. */
  const sockets = new Map<string, WebSocket>();
  let nextId = 1;

  function send(ws: WebSocket, msg: ServerMessage) {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }

  function broadcast(msg: ServerMessage, skipWs?: WebSocket) {
    const payload = JSON.stringify(msg);
    for (const client of players.keys()) {
      if (client !== skipWs && client.readyState === WebSocket.OPEN) client.send(payload);
    }
  }

  /** Everyone who has a position, by id. */
  function readyPlayers(): Record<string, PlayerSnapshot> {
    const out: Record<string, PlayerSnapshot> = {};
    for (const c of players.values()) if (c.ready) out[c.snap.id] = c.snap;
    return out;
  }

  wss.on('connection', (ws) => {
    const id = `p_${nextId++}_${Math.random().toString(36).slice(2, 7)}`;
    const conn: Connection = {
      snap: { id, name: `Player ${id.slice(-4)}`, modelIndex: 0, x: 0, y: 0, z: 0, yaw: 0, speed: 0, gait: 'idle', seated: false, voice: false, time: Date.now() },
      ready: false,
      alive: true,
      chatTokens: CHAT_BURST,
      chatRefilled: Date.now(),
      emotes: new TokenBucket(EMOTE_BURST, EMOTE_REFILL_MS),
      signals: new TokenBucket(RTC_BURST, RTC_REFILL_MS),
    };
    send(ws, { type: 'welcome', id, players: readyPlayers() });
    players.set(ws, conn);
    sockets.set(id, ws);

    ws.on('pong', () => {
      conn.alive = true;
    });

    ws.on('message', (data) => {
      let msg: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(data.toString());
        if (!parsed || typeof parsed !== 'object') return;
        msg = parsed as Record<string, unknown>;
      } catch {
        return; // not JSON: ignore it
      }
      const snap = conn.snap;
      if (msg.type === 'state') {
        const state = cleanState(msg);
        if (!state) return;
        Object.assign(snap, state, { time: Date.now() });
        if (!conn.ready) {
          conn.ready = true;
          broadcast({ type: 'player_joined', id, player: snap }, ws);
        }
      } else if (msg.type === 'join') {
        // Name and avatar reach the others in the next snapshot.
        const name = cleanName(msg.name);
        const model = cleanModelIndex(msg.modelIndex);
        if (name) snap.name = name;
        if (model !== null) snap.modelIndex = model;
        const look = cleanLook(msg.look);
        if (look) snap.look = look;
      } else if (msg.type === 'ping') {
        if (typeof msg.clientTime === 'number' && Number.isFinite(msg.clientTime)) {
          send(ws, { type: 'pong', clientTime: msg.clientTime, serverTime: Date.now() });
        }
      } else if (msg.type === 'chat') {
        const now = Date.now();
        const refill = Math.floor((now - conn.chatRefilled) / CHAT_REFILL_MS);
        if (refill > 0) {
          conn.chatTokens = Math.min(CHAT_BURST, conn.chatTokens + refill);
          conn.chatRefilled += refill * CHAT_REFILL_MS;
        }
        const text = cleanText(msg.text, MAX_CHAT);
        if (!text || conn.chatTokens <= 0) return;
        conn.chatTokens--;
        // To everyone including the sender, so they see their own line in the same order as everybody else.
        broadcast({ type: 'chat', id, name: snap.name, text, serverTime: now });
      } else if (msg.type === 'emote') {
        // To the others only: the sender shows its own at once. A bad target is dropped, not the emote.
        const emote = cleanEmote(msg.emote);
        if (!emote || !conn.ready || !conn.emotes.take()) return;
        const target = cleanId(msg.target);
        broadcast(target ? { type: 'emote', id, emote, target } : { type: 'emote', id, emote }, ws);
      } else if (msg.type === 'voice') {
        // Reaches the others in the next snapshot; voice.ts links up the people near each other who are in.
        snap.voice = msg.on === true;
      } else if (msg.type === 'rtc') {
        // Setting up a voice link: passed to the one player it's for, stamped with who it's from.
        const to = cleanId(msg.to);
        const data = cleanRtc(msg.data);
        const target = to && to !== id ? sockets.get(to) : undefined;
        if (!target || !data || !conn.signals.take()) return;
        send(target, { type: 'rtc', from: id, data });
      }
    });

    ws.on('close', () => {
      players.delete(ws);
      sockets.delete(id);
      if (conn.ready) broadcast({ type: 'player_left', id });
    });

    ws.on('error', (err) => {
      console.warn(`[MultiplayerServer] client ${id} error:`, err.message);
    });
  });

  // Snapshots at a fixed rate: only worth sending once there is somebody else to see.
  const timer = setInterval(() => {
    if (players.size < 2) return;
    broadcast({ type: 'snapshot', serverTime: Date.now(), players: readyPlayers() });
  }, tickInterval);

  // A phone that drops off a hotspot often never sends a close; without this its player would stand there for good.
  const heartbeat = setInterval(() => {
    for (const [ws, conn] of players) {
      if (!conn.alive) {
        ws.terminate(); // fires 'close', which tells the others
        continue;
      }
      conn.alive = false;
      try {
        ws.ping();
      } catch {}
    }
  }, heartbeatMs);

  return {
    wss,
    close: () => {
      clearInterval(timer);
      clearInterval(heartbeat);
      if (options.server && onUpgrade) options.server.off('upgrade', onUpgrade);
      for (const client of players.keys()) {
        try {
          client.terminate();
        } catch {}
      }
      players.clear();
      wss.close();
    },
    getPlayerCount: () => players.size,
  };
}

// Direct CLI execution (npm run server): a standalone HTTP + WebSocket server for a built game hosted elsewhere.
if (process.argv[1]?.endsWith('server.ts') || process.argv[1]?.endsWith('server.js')) {
  const port = Number(process.env.PORT) || 3000;
  const httpServer = createHttpServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (path === '/api/npc-reply') {
      handleNpcReplyRequest(req, res);
      return;
    }
    if (path === '/health') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  });
  createMultiplayerServer({ server: httpServer });
  httpServer.listen(port, () => {
    console.log(`[HoLife] Standalone multiplayer + AI server listening on port ${port}...`);
  });
}
