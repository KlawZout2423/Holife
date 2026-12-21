// Jumping, falling off edges and climbing up onto things, for the player on foot. No physics engine: the solids are
// the colliders' rectangles (colliders.ts), each with the height of its top, so a kerb is stepped onto, a crate is
// jumped onto, a table is climbed and a wall stays a wall.
//
// The numbers match the 'fly' student's clips (HoLife-rocketbox-spike/tools/fly_c_anims.py): JumpUp, Fall and Land
// are one CMU take (13_42, "jump") cut at take-off and touch-down, and Climb is CMU 01_02 ("playground - climb"),
// 14.9-17.8 s, up onto a platform 0.63 m high.
import type { Rect } from './collision.ts';

export const GRAVITY = 9.81;
/** How long the Fall clip lasts (s): the mocap's flight, so a jump on flat ground plays it through exactly once. */
export const FLIGHT = 0.633;
/** Take-off speed (m/s) for that flight: 3.1 m/s, a jump of 0.49 m. */
export const JUMP_SPEED = (GRAVITY * FLIGHT) / 2;
/** The crouch before take-off (the JumpUp clip, s), and how much faster than the mocap it plays: a game jump can't wait. */
export const CROUCH = 0.4;
export const CROUCH_RATE = 1.6;
/** On the move he springs straight off: the crouch starts this far into its clip. */
export const RUN_UP_FROM = 0.55;
/** Something this little above the feet is stepped up onto (a kerb, a step); anything higher blocks. */
export const STEP_UP = 0.3;
/** In the air the legs tuck up: a box stops blocking once the feet are within this of its top, and he lands on it. */
export const AIR_CLEAR = 0.15;
/** Walk off an edge higher than this and he falls; lower (a kerb, a keke's floor: 0.4 m), he just steps down. */
export const STEP_DOWN = 0.45;

/** Ledges he climbs: their tops this far above his feet (lower ones he jumps onto: a jump clears 0.49 m). */
export const CLIMB_MIN = 0.35;
export const CLIMB_MAX = 1.3;
/** How far ahead of his middle (m) the ledge's edge may be. He can't stand closer than his radius (0.35). */
export const CLIMB_REACH = 0.7;
/** How far in from the edge he stands once he's up. */
export const CLIMB_IN = 0.3;
/** Within this of square on to the edge (radians, 50°), he climbs it; he's turned square as he does. */
const CLIMB_SQUARE = Math.cos((50 * Math.PI) / 180);
/** The climb plays this much faster than the mocap, which takes its time (2.9 s). */
export const CLIMB_RATE = 1.2;
/**
 * The Climb clip: its length (s) and the root's path through it, as two smoothsteps (start s, length s) for the
 * forward travel and the rise, fitted in fly_c_anims.py where the pelvis passes 10% and 90% of each. The clip has that
 * path taken out, so it plays in place; the player is moved along it, scaled to the real ledge.
 */
export const CLIMB = { duration: 2.9, rise: 0.633, forward: 0.546, up: [0.667, 1.698], fwd: [1.114, 1.972] } as const;

const inside = (r: Rect, x: number, z: number) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;

/** The highest top over (x, z) that is no more than `lift` above the feet at `y`, or `base` (the ground) if none is. */
export function floorUnder(x: number, z: number, y: number, rects: readonly Rect[], base: number, lift = STEP_UP): number {
  let floor = base;
  for (const r of rects) {
    if (r.top === undefined || r.top <= floor || r.top > y + lift || !inside(r, x, z)) continue;
    floor = r.top;
  }
  return floor;
}

/** The rects that still block with the feet at `y` (he's over the rest, or can step onto them), into `out`. */
export function blocking(rects: readonly Rect[], y: number, lift: number, out: Rect[]): Rect[] {
  out.length = 0;
  for (const r of rects) if (r.top === undefined || r.top > y + lift) out.push(r);
  return out;
}

/** A ledge to climb: its top, the way into it (nx, nz: a unit axis), and how far its edge is from him. */
export interface Ledge {
  readonly top: number;
  readonly nx: number;
  readonly nz: number;
  readonly edge: number;
}

/**
 * The ledge he'd climb from (x, z), feet at y, facing `yaw` (his front is (-sin yaw, -cos yaw)): the nearest edge of a
 * box in front of him, near enough and square enough on, its top knee to chest high, with room to stand on it
 * CLIMB_IN in from the edge (inside the box, nothing taller on it, and `room` there: no wall). Else null.
 */
export function ledgeAhead(x: number, z: number, y: number, yaw: number, rects: readonly Rect[], room: (x: number, z: number) => boolean = () => true): Ledge | null {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  let best: Ledge | null = null;
  for (const r of rects) {
    if (r.top === undefined) continue;
    const h = r.top - y;
    if (h < CLIMB_MIN || h > CLIMB_MAX) continue;
    // each side of the box: the way into it, how far he is from that side, and whether he's in front of it
    const sides = [
      { nx: 1, nz: 0, edge: r.minX - x, along: z, lo: r.minZ, hi: r.maxZ },
      { nx: -1, nz: 0, edge: x - r.maxX, along: z, lo: r.minZ, hi: r.maxZ },
      { nx: 0, nz: 1, edge: r.minZ - z, along: x, lo: r.minX, hi: r.maxX },
      { nx: 0, nz: -1, edge: z - r.maxZ, along: x, lo: r.minX, hi: r.maxX },
    ];
    for (const s of sides) {
      if (s.edge < 0 || s.edge > CLIMB_REACH || (best && s.edge >= best.edge)) continue;
      if (fx * s.nx + fz * s.nz < CLIMB_SQUARE) continue;
      if (s.along < s.lo + 0.1 || s.along > s.hi - 0.1) continue; // not in front of this side
      const sx = x + s.nx * (s.edge + CLIMB_IN);
      const sz = z + s.nz * (s.edge + CLIMB_IN);
      if (!inside(r, sx, sz) || !room(sx, sz)) continue;
      if (rects.some((o) => o !== r && inside(o, sx, sz) && (o.top === undefined || o.top > r.top! + AIR_CLEAR))) continue;
      best = { top: r.top, nx: s.nx, nz: s.nz, edge: s.edge };
    }
  }
  return best;
}

const smooth = (t: number, [start, length]: readonly [number, number] | readonly number[]) => {
  const u = Math.min(1, Math.max(0, (t - start) / length));
  return u * u * (3 - 2 * u);
};

/** How far along the climb's forward travel and its rise the root is (0..1 each) at clip time t (s). */
export function climbPath(t: number): { forward: number; up: number } {
  if (t >= CLIMB.duration) return { forward: 1, up: 1 };
  return { forward: smooth(t, CLIMB.fwd), up: smooth(t, CLIMB.up) };
}

/**
 * [bake] The climb every Rocketbox body borrows (character.ts BORROWED_MOVES: Mixamo "Climbing To Top", baked in place
 * by tools/mixamo/bake_anims.py, set `life`): a jump up to hang on the edge, a pull-up, and a walk onto the top of a
 * 1.30 m ledge. `fwd` and `up` are the root's path out of the bake's report (life/report.json), every 0.1 s from 0 to
 * `duration`, as fractions of the whole (1.18 m forward, 1.30 m up), never going back; the player is moved along it,
 * scaled to the real ledge. The clip stands still after `duration` (4.0 s in all), so it is cut there.
 */
export const CLIMB_UP = {
  duration: 3.4,
  step: 0.1,
  fwd: [0, 0, 0, 0, 0.007, 0.007, 0.007, 0.007, 0.009, 0.011, 0.011, 0.011, 0.011, 0.011, 0.041, 0.082, 0.119, 0.15, 0.17,
    0.171, 0.192, 0.285, 0.341, 0.391, 0.471, 0.565, 0.672, 0.756, 0.813, 0.867, 0.92, 0.96, 0.98, 0.992, 1],
  up: [0, 0, 0, 0, 0, 0, 0.12, 0.34, 0.34, 0.34, 0.392, 0.5, 0.5, 0.5, 0.5, 0.522, 0.608, 0.662, 0.662, 0.662, 0.662, 0.68,
    0.782, 0.972, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
} as const;

/** How far along the borrowed climb's path (0..1 forward, 0..1 up) the root is t seconds into the clip. */
export function climbUpPath(t: number): { forward: number; up: number } {
  const n = CLIMB_UP.fwd.length - 1;
  const x = Math.max(0, Math.min(n, t / CLIMB_UP.step));
  const i = Math.min(n - 1, Math.floor(x));
  const f = x - i;
  const at = (a: readonly number[]) => a[i] + (a[i + 1] - a[i]) * f;
  return { forward: at(CLIMB_UP.fwd), up: at(CLIMB_UP.up) };
}
