// Horns: the player's (H while in the driver's seat of a keke, a car or the coach, or the horn button on a phone),
// and the AI drivers', who toot at somebody standing in the road in front of them. audio.ts makes the sounds; this
// decides who sounds which horn, and when. Remote players' horns come in with their vehicle (network/rides.ts).
import type { HornKind, SoundEngine } from './audio.ts';
import type { Motion } from './driving.ts';
import type { Carrier } from './seating.ts';

/** A fleet's vehicles as far as the horns are concerned. */
export interface HornFleet {
  readonly spots: readonly Carrier[];
  readonly motions: readonly Motion[];
  readonly driven: number;
}

/**
 * [guess] An AI driver held up `after` seconds by somebody in the road gives a toot of `seconds`, then waits `gap`
 * (between its two numbers, s) before tooting again; heard up to `hear` metres away, fading with distance.
 */
export const HONK = { after: 1.2, gap: [4, 8] as const, seconds: 0.3, hear: 60 };

/** One AI driver's patience: how long it has been held up, and how long until it may toot again. */
export interface Patience {
  held: number;
  wait: number;
}

/**
 * Whether an AI driver toots now, and how loud for a listener `distance` m away (0 when it doesn't). `blocked` is
 * whether it stopped for somebody this frame; `random` (0..1) picks the wait before the next toot.
 */
export function honkNow(p: Patience, blocked: boolean, dt: number, distance: number, random: number): number {
  p.wait = Math.max(0, p.wait - dt);
  p.held = blocked ? p.held + dt : 0;
  if (p.held < HONK.after || p.wait > 0 || distance > HONK.hear) return 0;
  p.wait = HONK.gap[0] + (HONK.gap[1] - HONK.gap[0]) * random;
  const near = 1 - distance / HONK.hear;
  return near * near;
}

/** A remote player's horn this frame. */
export interface RemoteHorn {
  id: string;
  kind: HornKind;
  pressed: boolean;
  /** From the listener, m. */
  distance: number;
}

/** How loud a horn is `distance` m away, 0..1: [guess] full beside it, fading to nothing at `HONK.hear` * 1.5. */
export function hornLevel(distance: number): number {
  const near = Math.max(0, 1 - distance / (HONK.hear * 1.5));
  return near * near;
}

export class Horns {
  private readonly audio: SoundEngine | null;
  private readonly patience = new Map<string, Patience>();
  /** Remote horns lately heard, and for how many frames each has been gone (let go, then forgotten). */
  private readonly remote = new Map<string, { kind: HornKind; gone: number }>();

  constructor(audio: SoundEngine | null) {
    this.audio = audio;
  }

  /** The player's own horn, every frame: `kind` of what they drive (null on foot), `pressed` while H is held. */
  mine(kind: HornKind | null, pressed: boolean): void {
    this.audio?.horn('me', kind ?? 'car', kind && pressed ? 1 : 0);
  }

  /**
   * Remote players' horns, every frame: whoever drives with their horn going is heard (fading with distance); a horn
   * whose driver got out, drove off the list or left the game is let go, so none is ever left stuck on.
   */
  theirs(list: readonly RemoteHorn[]): void {
    const now = new Set<string>();
    for (const r of list) {
      now.add(r.id);
      this.remote.set(r.id, { kind: r.kind, gone: 0 });
      this.audio?.horn(`remote:${r.id}`, r.kind, r.pressed ? hornLevel(r.distance) : 0);
    }
    for (const [id, h] of this.remote) {
      if (now.has(id)) continue;
      this.audio?.horn(`remote:${id}`, h.kind, 0);
      if (++h.gone > 40) this.remote.delete(id);
    }
  }

  /** The AI drivers of a fleet (`tag` tells fleets apart), heard from `ear`. */
  ai(tag: string, fleet: HornFleet, kind: (i: number) => HornKind, ear: { x: number; z: number }, dt: number): void {
    fleet.spots.forEach((s, i) => {
      if (i === fleet.driven) return;
      const id = `${tag}:${i}`;
      let p = this.patience.get(id);
      if (!p) this.patience.set(id, (p = { held: 0, wait: 0 }));
      const loud = honkNow(p, fleet.motions[i].blocked && fleet.motions[i].engine, dt, Math.hypot(s.x - ear.x, s.z - ear.z), Math.random());
      if (loud > 0) this.audio?.honk(kind(i), loud, HONK.seconds);
    });
  }
}
