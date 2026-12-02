/**
 * The player's settings: graphics quality, volumes, how the camera turns, the FPS readout. Kept in localStorage so
 * they last between visits; anything missing or odd in what's stored falls back to the default.
 *
 * Read them with getSettings() (at startup, or whenever), change them with updateSettings(), and hear about
 * changes with onSettings(). What a quality level means for drawing is qualityProfile().
 */

export type Quality = 'low' | 'medium' | 'high';
export const QUALITIES: readonly Quality[] = ['low', 'medium', 'high'];

export interface Settings {
  quality: Quality;
  /** Footsteps and the sounds of the town, 0 to 1. */
  volume: number;
  /** Other players' voices, 0 to 1. */
  voiceVolume: number;
  /** How far the camera turns for a given mouse or thumb movement: 1 is the game's own speed. */
  lookSpeed: number;
  /** Moving the mouse up looks down. */
  invertLook: boolean;
  /** The frame-rate readout in the corner. */
  showFps: boolean;
}

export const LOOK_SPEED_MIN = 0.3;
export const LOOK_SPEED_MAX = 3;

/** A phone with little memory or few cores will struggle on the medium profile; start that one on low.
 *  Note: many mid-range 8-core Android phones report deviceMemory=4 (or browsers cap it at 4 for privacy),
 *  so only treat <= 2 GB RAM or <= 4 CPU cores (without >4 GB RAM) as low-end. */
export function detectLowEnd(touch: boolean): boolean {
  if (!touch || typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const memory = nav.deviceMemory;
  const cores = nav.hardwareConcurrency;
  if (typeof memory === 'number' && memory > 0 && memory <= 2) return true;
  if (typeof cores === 'number' && cores > 0 && cores <= 4) {
    return !(typeof memory === 'number' && memory > 4);
  }
  return false;
}

/** The defaults: a phone starts on medium quality (low on weak hardware), anything else on high. */
export function defaultSettings(touch: boolean, lowEnd = false): Settings {
  return { quality: lowEnd ? 'low' : touch ? 'medium' : 'high', volume: 0.8, voiceVolume: 1, lookSpeed: 1, invertLook: false, showFps: false };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);

/** Settings from storage (or anywhere), every field checked: a bad or missing one takes its default. */
export function cleanSettings(raw: unknown, defaults: Settings): Settings {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    quality: QUALITIES.includes(r.quality as Quality) ? (r.quality as Quality) : defaults.quality,
    volume: num(r.volume, 0, 1, defaults.volume),
    voiceVolume: num(r.voiceVolume, 0, 1, defaults.voiceVolume),
    lookSpeed: num(r.lookSpeed, LOOK_SPEED_MIN, LOOK_SPEED_MAX, defaults.lookSpeed),
    invertLook: bool(r.invertLook, defaults.invertLook),
    showFps: bool(r.showFps, defaults.showFps),
  };
}

export interface QualityProfile {
  /** Pixels drawn per CSS pixel, at most (the game steps lower by itself if frames are slow). */
  pixelRatio: number;
  /** Hardware MSAA antialiasing on WebGL edges (buildings, road markings, silhouettes). */
  antialias: boolean;
  /** Grass tufts round the player. */
  grass: boolean;
  /** Real-time sun shadows (the lighting code decides how). */
  shadows: boolean;
  /**
   * How many of the lamps nearest the player are real three.js lights after dark (nightLights.ts). They are in the
   * scene by day too (at nothing), so each one costs every lit pixel all day; and changing the number changes every
   * material's shader, so it is set once, at start-up.
   */
  realLights: number;
}

/** What a quality level means on a screen with this many device pixels per CSS pixel. */
export function qualityProfile(q: Quality, devicePixelRatio: number): QualityProfile {
  const dpr = devicePixelRatio > 0 ? devicePixelRatio : 1;
  if (q === 'low') return { pixelRatio: Math.min(dpr, 1) * 0.8, antialias: false, grass: false, shadows: false, realLights: 1 };
  if (q === 'medium') return { pixelRatio: Math.min(dpr, 1.75), antialias: true, grass: true, shadows: false, realLights: 1 };
  return { pixelRatio: Math.min(dpr, 2), antialias: true, grass: true, shadows: true, realLights: 2 };
}

/** Reading and writing; localStorage in the browser, a stand-in in tests. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Any browser storage that can be reached (private windows and blocked site data throw), else null. */
export function browserStorage(): StorageLike | null {
  try {
    const s = typeof localStorage !== 'undefined' ? localStorage : null;
    if (!s) return null;
    s.getItem('holife.probe');
    return s;
  } catch {
    return null;
  }
}

export const SETTINGS_KEY = 'holife.settings.v1';

/** Settings kept in a storage, with listeners for changes. One per game (getSettings() uses the browser's). */
export class SettingsStore {
  private value: Settings;
  private readonly storage: StorageLike | null;
  private readonly listeners: ((s: Settings) => void)[] = [];
  readonly defaults: Settings;

  constructor(storage: StorageLike | null, touch: boolean, lowEnd = false) {
    this.storage = storage;
    this.defaults = defaultSettings(touch, lowEnd);
    let raw: unknown = null;
    try {
      const text = storage?.getItem(SETTINGS_KEY);
      raw = text ? JSON.parse(text) : null;
    } catch {
      raw = null;
    }
    this.value = cleanSettings(raw, this.defaults);
  }

  get(): Settings {
    return { ...this.value };
  }

  /** Changes some settings (each checked), saves them and tells the listeners. */
  update(patch: Partial<Settings>): Settings {
    this.value = cleanSettings({ ...this.value, ...patch }, this.defaults);
    try {
      this.storage?.setItem(SETTINGS_KEY, JSON.stringify(this.value));
    } catch {
      // Storage full or blocked: the change still applies for this visit.
    }
    for (const fn of this.listeners) fn(this.get());
    return this.get();
  }

  reset(): Settings {
    return this.update(this.defaults);
  }

  /** Called with the new settings after every change. */
  onChange(fn: (s: Settings) => void): void {
    this.listeners.push(fn);
  }
}

let store: SettingsStore | null = null;

function theStore(): SettingsStore {
  if (!store) {
    const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    store = new SettingsStore(browserStorage(), touch, detectLowEnd(touch));
  }
  return store;
}

/** The player's settings now. */
export const getSettings = (): Settings => theStore().get();
/** Changes some settings, saves them and tells everyone listening. */
export const updateSettings = (patch: Partial<Settings>): Settings => theStore().update(patch);
/** Puts every setting back to its default. */
export const resetSettings = (): Settings => theStore().reset();
/** Called after every change, with the new settings. */
export const onSettings = (fn: (s: Settings) => void): void => theStore().onChange(fn);
