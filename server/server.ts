import { WebSocketServer, WebSocket } from 'ws';
import type { Server as HttpServer } from 'node:http';
import type { ClientMessage, ServerMessage, PlayerSnapshot, GaitType } from '../src/network/protocol.ts';

export interface ServerOptions {
  server?: HttpServer;
  port?: number;
  tickRate?: number; // Snapshot broadcast rate in Hz (default 20)
}

export function createMultiplayerServer(options: ServerOptions = {}) {
  const tickRate = options.tickRate ?? 20;
  const tickInterval = 1000 / tickRate;

  let wss: WebSocketServer;
  if (options.server) {
    wss = new WebSocketServer({ noServer: true });
    options.server.on('upgrade', (req, socket, head) => {
      // Only handle requests targeting /ws or root when standalone
      const url = req.url ?? '';
      if (url.startsWith('/ws')) {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      }
    });
  } else {
    wss = new WebSocketServer({ port: options.port ?? 3000 });
  }

  const players = new Map<WebSocket, PlayerSnapshot>();
  let nextId = 1;

  function broadcast(msg: ServerMessage, skipWs?: WebSocket) {
    const payload = JSON.stringify(msg);
    for (const client of players.keys()) {
      if (client !== skipWs && client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  wss.on('connection', (ws) => {
    const id = `p_${nextId++}_${Math.random().toString(36).slice(2, 7)}`;
    const newPlayer: PlayerSnapshot = {
      id,
      name: `Player ${id.slice(-4)}`,
      modelIndex: 0,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      speed: 0,
      gait: 'idle',
      seated: false,
      time: Date.now(),
    };

    // Send welcome with current players
    const existingPlayers: Record<string, PlayerSnapshot> = {};
    for (const p of players.values()) {
      existingPlayers[p.id] = p;
    }

    const welcomeMsg: ServerMessage = {
      type: 'welcome',
      id,
      players: existingPlayers,
    };
    ws.send(JSON.stringify(welcomeMsg));

    players.set(ws, newPlayer);

    // Notify other players
    const joinedMsg: ServerMessage = {
      type: 'player_joined',
      id,
      player: newPlayer,
    };
    broadcast(joinedMsg, ws);

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString()) as ClientMessage;
        if (msg.type === 'state') {
          const current = players.get(ws);
          if (current) {
            current.x = msg.x;
            current.y = msg.y;
            current.z = msg.z;
            current.yaw = msg.yaw;
            current.speed = msg.speed;
            current.gait = msg.gait as GaitType;
            current.seated = msg.seated;
            current.time = Date.now();
          }
        } else if (msg.type === 'join') {
          const current = players.get(ws);
          if (current) {
            if (msg.name) current.name = msg.name;
            if (typeof msg.modelIndex === 'number') current.modelIndex = msg.modelIndex;
            broadcast({ type: 'player_joined', id: current.id, player: current }, ws);
          }
        } else if (msg.type === 'ping') {
          const pongMsg: ServerMessage = {
            type: 'pong',
            clientTime: msg.clientTime,
            serverTime: Date.now(),
          };
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(pongMsg));
          }
        } else if (msg.type === 'chat') {
          const sender = players.get(ws);
          if (sender && msg.text && typeof msg.text === 'string') {
            const text = msg.text.trim().slice(0, 200);
            if (text) {
              const chatMsg: ServerMessage = {
                type: 'chat',
                id: sender.id,
                name: sender.name,
                text,
                serverTime: Date.now(),
              };
              // Broadcast to all including sender so they see their own message
              const payload = JSON.stringify(chatMsg);
              for (const client of players.keys()) {
                if (client.readyState === WebSocket.OPEN) client.send(payload);
              }
            }
          }
        }
      } catch (err) {
        console.warn('[MultiplayerServer] invalid message format', err);
      }
    });

    ws.on('close', () => {
      const leaving = players.get(ws);
      if (leaving) {
        players.delete(ws);
        broadcast({ type: 'player_left', id: leaving.id });
      }
    });

    ws.on('error', (err) => {
      console.warn(`[MultiplayerServer] client ${id} error:`, err);
    });
  });

  // Broadcast snapshot at fixed tick rate
  const timer = setInterval(() => {
    if (players.size === 0) return;
    const snap: Record<string, PlayerSnapshot> = {};
    for (const p of players.values()) {
      snap[p.id] = p;
    }
    const msg: ServerMessage = {
      type: 'snapshot',
      serverTime: Date.now(),
      players: snap,
    };
    broadcast(msg);
  }, tickInterval);

  return {
    wss,
    close: () => {
      clearInterval(timer);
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

// Allow direct CLI execution: node --loader ts-node server/server.ts
if (process.argv[1]?.endsWith('server.ts') || process.argv[1]?.endsWith('server.js')) {
  const port = Number(process.env.PORT) || 3000;
  console.log(`[HoLife] Starting standalone multiplayer server on port ${port}...`);
  createMultiplayerServer({ port });
}
