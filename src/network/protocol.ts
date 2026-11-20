/**
 * Ho Life Multiplayer Protocol
 * Defines network messages exchanged between client and server.
 */

export type GaitType = 'idle' | 'walk' | 'jog' | 'sprint';

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  gait: GaitType;
  seated?: boolean;
}

export interface PlayerSnapshot extends PlayerState {
  id: string;
  name: string;
  modelIndex: number;
  time?: number;
}

export type ClientMessage =
  | { type: 'join'; name?: string; modelIndex?: number }
  | ({ type: 'state' } & PlayerState)
  | { type: 'ping'; clientTime: number }
  | { type: 'chat'; text: string };

export type ServerMessage =
  | { type: 'welcome'; id: string; players: Record<string, PlayerSnapshot> }
  | { type: 'player_joined'; id: string; player: PlayerSnapshot }
  | { type: 'player_left'; id: string }
  | { type: 'snapshot'; serverTime: number; players: Record<string, PlayerSnapshot> }
  | { type: 'pong'; clientTime: number; serverTime: number }
  | { type: 'chat'; id: string; name: string; text: string; serverTime: number };
