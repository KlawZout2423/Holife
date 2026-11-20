// Places to sit (WorldInfo.seats: benches, picnic tables, vendors' stools) and the maths of getting onto and off them.
// A Seat is a plain object read every frame, so a seat that moves (a taxi's back seat, a keke's bench) just has its
// x, y, z and yaw updated each frame and whoever sits there goes with it.
import type { Seat } from './scene/kit.ts';

export type { Seat };

/** How close (m) you must be to a seat to be offered it. */
export const SIT_REACH = 1.6;

/** Seats somebody is on. NPCs and other players will claim seats here too, so two people never share one. */
export const taken = new Set<Seat>();

/** The nearest free seat within reach of (x, z), or null. */
export function nearestSeat(seats: readonly Seat[], x: number, z: number, reach = SIT_REACH): Seat | null {
  let best: Seat | null = null;
  let bestD = reach;
  for (const s of seats) {
    if (taken.has(s)) continue;
    const d = Math.hypot(s.x - x, s.z - z);
    if (d <= bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/** A point in a character's own frame (front -Z) turned by `yaw` and added to (x, z): where it lands in the world. */
export function fromLocal(x: number, z: number, yaw: number, lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return { x: x + lx * c + lz * s, z: z - lx * s + lz * c };
}

/** How far (m) the hip joint sits above the seat: the thickness of thigh and buttock under it. */
export const HIP_ABOVE_SEAT = 0.1;

/**
 * Where the character's root (its feet) goes so that, in the seated pose, its hips are over the seat: `hips` is
 * where the seated pose puts the hips in the character's own frame (CharacterBody.sitHips).
 */
export function seatedRoot(seat: Seat, hips: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  const p = fromLocal(seat.x, seat.z, seat.yaw, -hips.x, -hips.z);
  return { x: p.x, y: seat.y + HIP_ABOVE_SEAT - hips.y, z: p.z };
}

/** A clear place to stand next to a seat, and which way to face there. */
export interface Spot {
  x: number;
  z: number;
  yaw: number;
}

/**
 * Where to get up to (or walk to before sitting): in front of the seat, or behind it if the front is blocked
 * (a picnic table), else to either side. `isClear` says if the player fits at a point. Null if there's no room.
 */
export function standSpot(seat: Seat, isClear: (x: number, z: number) => boolean): Spot | null {
  const tries: [number, number, number][] = [
    // [right, forward, turn]: distances in the seat's frame, and the facing relative to the seat's
    [0, 0.75, 0],
    [0, 0.95, 0],
    [0, -0.75, Math.PI],
    [0, -0.95, Math.PI],
    [-0.9, 0, 0],
    [0.9, 0, 0],
  ];
  for (const [right, forward, turn] of tries) {
    const p = fromLocal(seat.x, seat.z, seat.yaw, right, -forward);
    if (isClear(p.x, p.z)) return { x: p.x, z: p.z, yaw: seat.yaw + turn };
  }
  return null;
}
