import * as THREE from 'three';
import { MAX_CHAT, type ClientMessage, type ServerMessage, type GaitType, type RideState } from './protocol.ts';
import { RemotePlayer } from './remotePlayer.ts';
import type { PlayerProfile } from './identity.ts';
import type { Lifestyle } from '../lifestyle.ts';
import type { SocialClientMessage, SocialServerMessage } from './socialProtocol.ts';

export const DEFAULT_PRODUCTION_SERVER = 'wss://holife.onrender.com/ws';

/**
 * Resolves the WebSocket URL for multiplayer:
 * 1. Explicit `?server=...` URL or options.url, when supplied.
 * 2. `import.meta.env.VITE_MULTIPLAYER_URL`, when configured.
 * 3. Local development server (/ws), when running under Vite dev mode.
 * 4. Default production fallback: `wss://holife.onrender.com/ws`.
 */
export function resolveServerUrl(explicitUrl?: string): string {
  if (explicitUrl) return explicitUrl;

  const envUrl = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_MULTIPLAYER_URL : undefined;
  if (envUrl) return envUrl;

  const isDev = typeof import.meta !== 'undefined' ? Boolean(import.meta.env?.DEV) : false;
  if (isDev) {
    const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const proto = isHttps ? 'wss:' : 'ws:';
    const host = typeof window !== 'undefined' ? window.location.host : 'localhost:5173';
    return `${proto}//${host}/ws`;
  }

  return DEFAULT_PRODUCTION_SERVER;
}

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
  /** Emotes and voice signals from other players (socialHub.ts sets this). */
  onSocial: ((msg: SocialServerMessage) => void) | null = null;
  myId: string | null = null;
  connected = false;
  pingMs = 0;

  private lastSendTime = 0;
  private lastPingTime = 0;
  private reconnectTimer: number | null = null;
  /** Seconds before the next reconnect try: 2, doubling to 30 while the server stays away. */
  private retryDelay = 2;
  private warnedOffline = false;
  private disposed = false;

  constructor(options: NetworkClientOptions) {
    this.scene = options.scene;
    this.profile = options.profile ?? null;
    this.anisotropy = options.anisotropy ?? 1;
    this.sendInterval = 1000 / (options.sendRate ?? 20);
    this.onChat = options.onChat;

    // Default URL calculation
    this.url = resolveServerUrl(options.url);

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
      this.retryDelay = 2;
      this.warnedOffline = false;
      console.log(`[NetworkClient] connected to ${this.url}`);
      if (this.profile && this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'join', name: this.profile.name, modelIndex: this.profile.avatarIndex, look: this.profile.look }));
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
      const wasConnected = this.connected;
      this.connected = false;
      this.myId = null;
      this.clearRemotePlayers();
      // Say so once, not every retry: with no server (vite preview, a static host) this repeats for good.
      if (wasConnected) console.log('[NetworkClient] disconnected, will retry...');
      else if (!this.warnedOffline) console.log(`[NetworkClient] no multiplayer server at ${this.url}; playing alone, retrying in the background`);
      this.warnedOffline = true;
      this.scheduleReconnect();
    };

    // (A failed connection also fires onclose, which reports it.)
    this.ws.onerror = () => {};
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer !== null) return;
    const delay = this.retryDelay;
    this.retryDelay = Math.min(30, this.retryDelay * 2);
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay * 1000);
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
    } else if (msg.type === 'emote' || msg.type === 'rtc') {
      this.onSocial?.(msg);
    }
  }

  setProfile(profile: PlayerProfile): void {
    this.profile = profile;
    if (this.connected && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'join', name: profile.name, modelIndex: profile.avatarIndex, look: profile.look }));
    }
  }

  /** Tried and found no server (it keeps retrying in the background). */
  get offline(): boolean {
    return !this.connected && this.warnedOffline;
  }

  /** Sends a chat line; false if there is no connection to send it on. */
  /** Sends an emote or a voice message; false if there is no connection to send it on. */
  sendSocial(msg: SocialClientMessage): boolean {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  sendChat(text: string): boolean {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    const msg: ClientMessage = { type: 'chat', text: text.trim().slice(0, MAX_CHAT) };
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  /**
   * Called each game tick to send the local player's updated state.
   */
  sendState(
    x: number, y: number, z: number, yaw: number, speed: number, gait: GaitType,
    seated = false, ride: RideState | null = null, lifestyle?: Lifestyle,
  ): void {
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
        ride: ride && {
          ...ride,
          x: Math.round(ride.x * 1000) / 1000,
          y: Math.round(ride.y * 1000) / 1000,
          z: Math.round(ride.z * 1000) / 1000,
          yaw: Math.round(ride.yaw * 1000) / 1000,
          pitch: Math.round(ride.pitch * 1000) / 1000,
          roll: Math.round(ride.roll * 1000) / 1000,
          speed: Math.round(ride.speed * 100) / 100,
          steer: Math.round(ride.steer * 1000) / 1000,
        },
      };
      const safeLifestyle = lifestyle === 'plain' || lifestyle === 'comfortable' || lifestyle === 'luxury' ? lifestyle : null;
      if (safeLifestyle) msg.lifestyle = safeLifestyle;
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
