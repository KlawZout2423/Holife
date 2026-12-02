/**
 * Ho Life Multiplayer Protocol
 * Defines network messages exchanged between client and server, and the limits the server holds clients to.
 */

import type { Lifestyle } from '../lifestyle.ts';
import { cleanLifestyle } from '../lifestyle.ts';
import type { SocialClientMessage, SocialServerMessage } from './socialProtocol.ts';

export type GaitType = 'idle' | 'walk' | 'jog' | 'sprint';
const GAITS: readonly GaitType[] = ['idle', 'walk', 'jog', 'sprint'];

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  gait: GaitType;
  seated?: boolean;
  /** The vehicle they're driving, or null: everybody else moves their copy of it along with them. */
  ride?: RideState | null;
  /** The room grade's social status, shown on remote name tags; never changes movement or fares. */
  lifestyle?: Lifestyle;
}

/**
 * A vehicle somebody drives: which one (the same index in everybody's world, as every client builds the same town),
 * where it is and how it's leaning, how fast and how its wheels are turned, and whether its horn is going.
 */
export interface RideState {
  fleet: 'keke' | 'car' | 'bike';
  index: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  steer: number;
  horn: boolean;
}
const FLEETS: readonly RideState['fleet'][] = ['keke', 'car', 'bike'];
/** Vehicles in a fleet, at most (indices past it are refused), and the fastest a car may be said to go, m/s. */
const MAX_VEHICLE_INDEX = 63;
const MAX_RIDE_SPEED = 80;

export interface PlayerSnapshot extends PlayerState {
  id: string;
  name: string;
  modelIndex: number;
  /** Their skin tone and clothes (outfits.ts encodeLook), if they've chosen them. */
  look?: string;
  time?: number;
  /** Has joined voice chat (voice.ts links to people who have). */
  voice?: boolean;
}

export type ClientMessage =
  | { type: 'join'; name?: string; modelIndex?: number; look?: string }
  | ({ type: 'state' } & PlayerState)
  | { type: 'ping'; clientTime: number }
  | { type: 'chat'; text: string }
  | SocialClientMessage;

export type ServerMessage =
  | { type: 'welcome'; id: string; players: Record<string, PlayerSnapshot> }
  | { type: 'player_joined'; id: string; player: PlayerSnapshot }
  | { type: 'player_left'; id: string }
  | { type: 'snapshot'; serverTime: number; players: Record<string, PlayerSnapshot> }
  | { type: 'pong'; clientTime: number; serverTime: number }
  | { type: 'chat'; id: string; name: string; text: string; serverTime: number }
  | SocialServerMessage;

/** Longest player name and chat line, in characters. The client's inputs use the same limits. */
export const MAX_NAME = 20;
export const MAX_CHAT = 200;
/** Largest message the server reads, in bytes (a state update is about 120; a voice offer 2-3 KB, see MAX_SDP). */
export const MAX_MESSAGE_BYTES = 16 * 1024;
/** Avatar indices a client may ask for (identity.ts has fewer; unknown ones fall back to the first). */
export const MAX_MODEL_INDEX = 63;
/** Positions beyond this many metres from the gate are refused (the walkable world is well inside it). */
const MAX_COORD = 5000;
/** Faster than any gait (sprint is about 6.3 m/s); a larger speed is clamped to it. */
const MAX_SPEED = 12;

// Control characters (newlines, tabs, ANSI escapes, bidi overrides) would let a name or message break the
// layout of the chat log and the badge, or spoof other text.
const CONTROL = /[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g;

/** A display string from a client: control characters removed, whitespace collapsed, at most `max` characters. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return Array.from(value.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('').trim();
}

/**
 * A player's look from a client (outfits.ts encodeLook: "skin.top.bottom.dye"), or null. Only its form is checked
 * here; each client reads it with decodeLook, which also checks the palette ranges.
 */
export function cleanLook(value: unknown): string | null {
  return typeof value === 'string' && /^\d{1,2}\.\d{1,2}\.\d{1,2}\.[01]$/.test(value) ? value : null;
}

/** A player name from a client, or null if there is nothing usable in it. */
export function cleanName(value: unknown): string | null {
  return cleanText(value, MAX_NAME) || null;
}

/** An avatar index from a client, or null if it is not a whole number in range. */
export function cleanModelIndex(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_MODEL_INDEX ? value : null;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A ride from a client, checked like a position; null if it isn't one (on foot, or anything malformed). */
export function cleanRide(value: unknown): RideState | null {
  if (!value || typeof value !== 'object') return null;
  const r = value as Record<string, unknown>;
  const { index, x, y, z, yaw, pitch, roll, speed, steer } = r;
  if (!FLEETS.includes(r.fleet as RideState['fleet'])) return null;
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index > MAX_VEHICLE_INDEX) return null;
  if (!finite(x) || !finite(y) || !finite(z) || !finite(yaw)) return null;
  if (Math.abs(x) > MAX_COORD || Math.abs(y) > MAX_COORD || Math.abs(z) > MAX_COORD) return null;
  const tilt = (v: unknown) => (finite(v) ? Math.max(-0.5, Math.min(0.5, v)) : 0);
  return {
    fleet: r.fleet as RideState['fleet'],
    index,
    x,
    y,
    z,
    yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)),
    pitch: tilt(pitch),
    roll: tilt(roll),
    speed: finite(speed) ? Math.max(-MAX_RIDE_SPEED, Math.min(MAX_RIDE_SPEED, speed)) : 0,
    steer: tilt(steer),
    horn: r.horn === true,
  };
}

/**
 * A movement update from a client, checked: every number finite and in range, a known gait. Null if it can't be
 * used at all (a missing or impossible position), so one bad client can't put NaN into everybody's world.
 */
export function cleanState(msg: Record<string, unknown>): PlayerState | null {
  const { x, y, z, yaw, speed, gait, seated, ride, lifestyle } = msg;
  if (!finite(x) || !finite(y) || !finite(z) || !finite(yaw)) return null;
  if (Math.abs(x) > MAX_COORD || Math.abs(y) > MAX_COORD || Math.abs(z) > MAX_COORD) return null;
  const clean: PlayerState = {
    x,
    y,
    z,
    yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)),
    speed: finite(speed) ? Math.min(MAX_SPEED, Math.max(0, speed)) : 0,
    gait: GAITS.includes(gait as GaitType) ? (gait as GaitType) : 'idle',
    seated: seated === true,
    ride: cleanRide(ride), // null clears the last one when they get out
  };
  const life = cleanLifestyle(lifestyle);
  if (life) clean.lifestyle = life; // absent/invalid stays absent, so old clients and snapshots are unchanged
  return clean;
}
