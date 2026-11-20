import * as THREE from 'three';
import type { ClientMessage, ServerMessage, PlayerSnapshot, GaitType } from './protocol.ts';
import { RemotePlayer } from './remotePlayer.ts';
import type { PlayerProfile } from './identity.ts';

export interface NetworkClientOptions {
  scene: THREE.Scene;
  profile?: PlayerProfile;
  url?: string;
  anisotropy?: number;
  sendRate?: number; // Hz (default 20)
  onChat?: (id: string, name: string, text: string) => void;
}

export class NetworkClient {
  private ws: WebSocket | null = null;
  private readonly scene: THREE.Scene;
  private readonly url: string;
  private readonly anisotropy: number;
  private readonly sendInterval: number;
  private profile: PlayerProfile | null = null;
  private readonly onChat: ((id: string, name: string, text: string) => void) | undefined;

  readonly remotePlayers = new Map<string, RemotePlayer>();
  myId: string | null = null;
  connected = false;
  pingMs = 0;

  private lastSendTime = 0;
  private lastPingTime = 0;
  private reconnectTimer: number | null = null;
  private disposed = false;

  constructor(options: NetworkClientOptions) {
    this.scene = options.scene;
    this.profile = options.profile ?? null;
    this.anisotropy = options.anisotropy ?? 1;
    this.sendInterval = 1000 / (options.sendRate ?? 20);
    this.onChat = options.onChat;

    // Default URL calculation
    if (options.url) {
      this.url = options.url;
    } else {
      const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
      const proto = isHttps ? 'wss:' : 'ws:';
      const host = typeof window !== 'undefined' ? window.location.host : 'localhost:5173';
      this.url = `${proto}//${host}/ws`;
    }

    this.connect();
  }

  private connect(): void {
    if (this.disposed || typeof WebSocket === 'undefined') return;

    try {
      this.ws = new WebSocket(this.url);
    } catch (err) {
      console.warn('[NetworkClient] failed to initiate WebSocket connection:', err);
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.connected = true;
      console.log(`[NetworkClient] connected to ${this.url}`);
      if (this.profile && this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'join', name: this.profile.name, modelIndex: this.profile.avatarIndex }));
      }
    };

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as ServerMessage;
        this.handleMessage(msg);
      } catch (err) {
        console.warn('[NetworkClient] error handling message:', err);
      }
    };

    this.ws.onclose = () => {
      this.connected = false;
      this.myId = null;
      this.clearRemotePlayers();
      console.log('[NetworkClient] disconnected, will retry...');
      this.scheduleReconnect();
    };

    this.ws.onerror = (err) => {
      console.warn('[NetworkClient] WebSocket error:', err);
    };
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 2000);
  }

  private handleMessage(msg: ServerMessage): void {
    if (msg.type === 'welcome') {
      this.myId = msg.id;
      // Add existing players
      for (const [id, snap] of Object.entries(msg.players)) {
        if (id !== this.myId && !this.remotePlayers.has(id)) {
          this.remotePlayers.set(id, new RemotePlayer(this.scene, snap, this.anisotropy));
        }
      }
    } else if (msg.type === 'player_joined') {
      if (msg.id !== this.myId && !this.remotePlayers.has(msg.id)) {
        this.remotePlayers.set(msg.id, new RemotePlayer(this.scene, msg.player, this.anisotropy));
      }
    } else if (msg.type === 'player_left') {
      const p = this.remotePlayers.get(msg.id);
      if (p) {
        p.dispose(this.scene);
        this.remotePlayers.delete(msg.id);
      }
    } else if (msg.type === 'snapshot') {
      for (const [id, snap] of Object.entries(msg.players)) {
        if (id === this.myId) continue;
        let p = this.remotePlayers.get(id);
        if (!p) {
          p = new RemotePlayer(this.scene, snap, this.anisotropy);
          this.remotePlayers.set(id, p);
        } else {
          p.applySnapshot(snap);
        }
      }
    } else if (msg.type === 'pong') {
      this.pingMs = Math.round(performance.now() - msg.clientTime);
    } else if (msg.type === 'chat') {
      this.onChat?.(msg.id, msg.name, msg.text);
    }
  }

  setProfile(profile: PlayerProfile): void {
    this.profile = profile;
    if (this.connected && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'join', name: profile.name, modelIndex: profile.avatarIndex }));
    }
  }

  sendChat(text: string): void {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const msg: ClientMessage = { type: 'chat', text: text.trim().slice(0, 200) };
    this.ws.send(JSON.stringify(msg));
  }

  /**
   * Called each game tick to send the local player's updated state.
   */
  sendState(x: number, y: number, z: number, yaw: number, speed: number, gait: GaitType, seated = false): void {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const now = performance.now();
    if (now - this.lastSendTime >= this.sendInterval) {
      this.lastSendTime = now;
      const msg: ClientMessage = {
        type: 'state',
        x: Math.round(x * 1000) / 1000,
        y: Math.round(y * 1000) / 1000,
        z: Math.round(z * 1000) / 1000,
        yaw: Math.round(yaw * 1000) / 1000,
        speed: Math.round(speed * 100) / 100,
        gait,
        seated,
      };
      this.ws.send(JSON.stringify(msg));
    }

    // Ping every 3 seconds
    if (now - this.lastPingTime >= 3000) {
      this.lastPingTime = now;
      this.ws.send(JSON.stringify({ type: 'ping', clientTime: now }));
    }
  }

  /**
   * Updates all remote players (interpolates positions, animates CharacterBodies).
   */
  update(dt: number): void {
    for (const player of this.remotePlayers.values()) {
      player.update(dt);
    }
  }

  private clearRemotePlayers(): void {
    for (const player of this.remotePlayers.values()) {
      player.dispose(this.scene);
    }
    this.remotePlayers.clear();
  }

  dispose(): void {
    this.disposed = true;
    if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer);
    this.clearRemotePlayers();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
