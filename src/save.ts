/**
 * The saved game: where the player was standing, which way they faced, how long they've played, and the story's
 * progress. Written to localStorage every few seconds while playing and when the page is closed, so Continue on the
 * title screen puts you back where you left off.
 *
 * Story code keeps its progress here with storyGet()/storySet() on getGameSave(); onBegin() says when a run starts
 * (Continue keeps the story, New game clears it).
 */

import { browserStorage, type StorageLike } from './settings.ts';

export interface SaveData {
  v: 1;
  x: number;
  z: number;
  /** Characters face (-sin yaw, -cos yaw). */
  yaw: number;
  /** Seconds played, all told. */
  played: number;
  /** When it was written, in ms since 1970. */
  at: number;
  /** Story progress: whatever the story code keeps, as plain JSON. */
  story: Record<string, unknown>;
}

export const SAVE_KEY = 'holife.save.v1';
/** Seconds between automatic saves while playing. */
export const AUTOSAVE_S = 5;
/** Positions further than this from the gate are refused (the world is well inside it). */
const MAX_COORD = 5000;

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A save read back from storage, checked; null if it isn't one (or is from a different version). */
export function cleanSave(raw: unknown): SaveData | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || !finite(r.x) || !finite(r.z) || Math.abs(r.x) > MAX_COORD || Math.abs(r.z) > MAX_COORD) return null;
  const story = r.story && typeof r.story === 'object' && !Array.isArray(r.story) ? (r.story as Record<string, unknown>) : {};
  return {
    v: 1,
    x: r.x,
    z: r.z,
    yaw: finite(r.yaw) ? Math.atan2(Math.sin(r.yaw), Math.cos(r.yaw)) : 0,
    played: finite(r.played) && r.played > 0 ? r.played : 0,
    at: finite(r.at) ? r.at : 0,
    story,
  };
}

/** "12 min", "3 h 05 min": how long somebody has played. */
export function formatPlayed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${Math.max(1, m)} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

export class GameSave {
  /** The save there was when the game opened (what Continue resumes), or null. */
  readonly previous: SaveData | null;
  private readonly storage: StorageLike | null;
  private readonly now: () => number;
  private data: SaveData;
  private sinceWrite = 0;
  private started = false;
  private readonly beginListeners: ((fresh: boolean) => void)[] = [];

  constructor(storage: StorageLike | null, now: () => number = Date.now) {
    this.storage = storage;
    this.now = now;
    let raw: unknown = null;
    try {
      const text = storage?.getItem(SAVE_KEY);
      raw = text ? JSON.parse(text) : null;
    } catch {
      raw = null;
    }
    this.previous = cleanSave(raw);
    // Until a run begins, story code sees the saved progress (Continue is what most people pick).
    this.data = this.previous ? { ...this.previous, story: { ...this.previous.story } } : { v: 1, x: 0, z: 0, yaw: 0, played: 0, at: 0, story: {} };
  }

  /** A run has begun (and is being saved). */
  get running(): boolean {
    return this.started;
  }

  /** Seconds played, all told. */
  get played(): number {
    return this.data.played;
  }

  /**
   * Starts a run. `fresh` (New game) throws away the old position and story; otherwise (Continue) both carry on.
   * From now on track() saves.
   */
  begin(fresh: boolean): void {
    if (fresh) this.data = { v: 1, x: 0, z: 0, yaw: 0, played: 0, at: 0, story: {} };
    this.started = true;
    this.sinceWrite = 0;
    for (const fn of this.beginListeners) fn(fresh);
  }

  /** Each frame while playing: where the player is. Saves every AUTOSAVE_S seconds. */
  track(x: number, z: number, yaw: number, dt: number): void {
    if (!this.started) return;
    this.data.x = x;
    this.data.z = z;
    this.data.yaw = yaw;
    this.data.played += dt;
    this.sinceWrite += dt;
    if (this.sinceWrite >= AUTOSAVE_S) this.flush();
  }

  /** Writes now (the page is closing, or the player went back to the title). */
  flush(): void {
    if (!this.started) return;
    this.sinceWrite = 0;
    this.data.at = this.now();
    try {
      this.storage?.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // Storage full or blocked: carry on unsaved.
    }
  }

  /** Story progress under `key`, or undefined. */
  storyGet<T = unknown>(key: string): T | undefined {
    return this.data.story[key] as T | undefined;
  }

  /** Records story progress (plain JSON) and saves at once, as story steps are rare and worth keeping. */
  storySet(key: string, value: unknown): void {
    if (value === undefined) delete this.data.story[key];
    else this.data.story[key] = JSON.parse(JSON.stringify(value));
    this.flush();
  }

  /** Called when a run begins: `fresh` for New game (story cleared), false for Continue. */
  onBegin(fn: (fresh: boolean) => void): void {
    this.beginListeners.push(fn);
  }
}

let save: GameSave | null = null;

/** The game's save (in the browser's storage). */
export function getGameSave(): GameSave {
  save ??= new GameSave(browserStorage());
  return save;
}
