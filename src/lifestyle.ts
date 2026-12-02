/**
 * The kind of life the player is living, chosen when they pick a room.
 *
 * It is deliberately tiny: a saved label, a few room grades, and a work nudge. It never changes movement, fares or
 * collision. The network sends the same label in the player state, so other players can see how somebody carries
 * themselves without a new system.
 */
import type { StorageLike } from './settings.ts';

export const LIFESTYLE_KEY = 'holife.lifestyle.v1';

export type Lifestyle = 'plain' | 'comfortable' | 'luxury';
const VALUES: readonly Lifestyle[] = ['plain', 'comfortable', 'luxury'];

/** Registration dues in pesewas: GH₵ 20, paid once to the department clerk. */
export const DUES = 2_000;

/** Monthly room grades, in pesewas. Always inspect before paying; the game says this in the modal. */
export const ROOM_GRADES: readonly {
  id: string;
  name: string;
  price: number;
  lifestyle: Lifestyle;
  detail: string;
}[] = [
  { id: 'shared', name: 'Shared hostel room', price: 12_000, lifestyle: 'plain', detail: 'A clean bed in a shared room near campus.' },
  { id: 'studio', name: 'Studio loft', price: 32_000, lifestyle: 'comfortable', detail: 'Your own room, desk and small kitchen.' },
  { id: 'premium', name: 'Premium apartment', price: 55_000, lifestyle: 'luxury', detail: 'A quiet, furnished apartment with a balcony.' },
];

/** The value kept for this tab, updated whenever the save is read or a room is chosen. */
let current: Lifestyle = 'plain';

export function cleanLifestyle(value: unknown): Lifestyle | null {
  return VALUES.includes(value as Lifestyle) ? (value as Lifestyle) : null;
}

export function readLifestyle(storage: StorageLike | null): Lifestyle {
  try {
    const raw = storage?.getItem(LIFESTYLE_KEY) ?? '';
    let value: unknown = raw;
    if (raw && raw.trimStart().startsWith('{')) {
      const parsed = JSON.parse(raw) as { lifestyle?: unknown } | null;
      value = parsed?.lifestyle;
    }
    current = cleanLifestyle(value) ?? 'plain';
    return current;
  } catch {
    current = 'plain';
    return current;
  }
}

export function writeLifestyle(storage: StorageLike | null, lifestyle: Lifestyle): void {
  current = cleanLifestyle(lifestyle) ?? 'plain';
  try {
    storage?.setItem(LIFESTYLE_KEY, JSON.stringify({ v: 1, lifestyle: current }));
  } catch {
    // storage blocked or full: the in-memory label still works for this session
  }
}

export function currentLifestyle(): Lifestyle {
  return current;
}

export function setCurrentLifestyle(lifestyle: Lifestyle): void {
  current = cleanLifestyle(lifestyle) ?? 'plain';
}

export function lifestyleLabel(lifestyle: Lifestyle): string {
  return lifestyle === 'luxury' ? 'Luxury life' : lifestyle === 'comfortable' ? 'Comfortable life' : 'Student life';
}

export interface RoomChoice {
  ok: boolean;
  room?: (typeof ROOM_GRADES)[number];
  reason?: string;
}

/** Pick a room only if the player can pay for it; the caller spends the cash and saves the resulting trait. */
export function chooseRoom(id: string, cash: number): RoomChoice {
  const room = ROOM_GRADES.find((r) => r.id === id);
  if (!room) return { ok: false, reason: 'That room is no longer available.' };
  if (!Number.isFinite(cash) || cash < room.price) return { ok: false, reason: 'Not enough cash for that room yet.' };
  return { ok: true, room };
}

/** A side notice, not a toast: the status is meant to make the player want to work, not interrupt play. */
export function workNudge(lifestyle: Lifestyle): string {
  if (lifestyle === 'luxury') return 'Luxury life: rent is due every month. Bus runs and fares keep it going.';
  if (lifestyle === 'comfortable') return 'Comfortable life: a little extra work pays for the good things.';
  return 'Student life: a shared room keeps costs low while you find your feet.';
}
