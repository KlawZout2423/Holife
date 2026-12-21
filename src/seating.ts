// Places to sit (WorldInfo.seats: benches, picnic tables, vendors' stools) and the maths of getting onto and off them.
// A Seat is a plain object read every frame, so a seat that moves (a taxi's back seat, a keke's bench) just has its
// x, y, z and yaw updated each frame and whoever sits there goes with it.
import type { Seat } from './scene/kit.ts';

export type { Seat };

/** How close (m) you must be to a seat to be offered it. */
export const SIT_REACH = 1.6;

/** How far from a vehicle its temporary exit room reaches, so the camera follows you out but not across the map. */
const EXIT_REACH = 8;
/** How far the roof lifts, by the end of getting out, above the normal outdoor boom. */
const EXIT_LIFT = 3.2;
/** Keep the real roof until the feet are at the door, then ease it away (the slide's first two-thirds). */
const EXIT_HOLD = 0.4;

/** Seats somebody is on. NPCs and other players will claim seats here too, so two people never share one. */
export const taken = new Set<Seat>();

/**
 * Who rides on a seat that moves (a townsperson on a keke's bench): followCarrier moves them along the moment it moves
 * the seat, so whatever order the game steps things in, nobody is drawn where their seat was a frame ago.
 */
export const riders = new Map<Seat, () => void>();

/**
 * The nearest free seat within reach of (x, z), or null. A seat in a vehicle is as near as its nearest door: by a
 * keke's front door you get the driver's seat, by its back door the bench, though the bench is the nearer seat.
 */
export function nearestSeat(seats: readonly Seat[], x: number, z: number, reach = SIT_REACH): Seat | null {
  let best: Seat | null = null;
  let bestD = reach;
  let bestSeatD = Infinity;
  for (const s of seats) {
    if (taken.has(s)) continue;
    if (Math.abs(s.x - x) > reach + 2 || Math.abs(s.z - z) > reach + 2) continue;
    const b = boardingOf(s);
    const seatD = Math.hypot(s.x - x, s.z - z);
    let d = seatD;
    if (b) for (const w of b.ways) {
      const door = onCarrier(b.carrier, w.door.x, w.door.z);
      d = Math.min(d, Math.hypot(door.x - x, door.z - z));
    }
    // Side-by-side seats share a door: when two seats are equally near a door, pick the one you're standing beside.
    if (d < bestD || (d === bestD && seatD < bestSeatD)) {
      best = s;
      bestD = d;
      bestSeatD = seatD;
    }
  }
  return best ?? seatAlongside(seats, x, z, reach);
}

/**
 * No seat or door in reach, but a vehicle's side is: the coach has no door by its driver's window, so out there you
 * get the nearest free seat and walk round to its door (`walkRound`). Not from in front or behind.
 */
function seatAlongside(seats: readonly Seat[], x: number, z: number, reach: number): Seat | null {
  let best: Seat | null = null;
  let bestD = reach;
  let bestSeatD = Infinity;
  for (const s of seats) {
    const b = boardingOf(s);
    if (!b?.body || taken.has(s)) continue;
    const c = b.carrier;
    const [dx, dz, cos, sin] = [x - c.x, z - c.z, Math.cos(c.yaw), Math.sin(c.yaw)];
    const lz = dx * sin + dz * cos;
    if (lz < b.body.minZ || lz > b.body.maxZ) continue;
    const lx = dx * cos - dz * sin;
    const d = Math.max(b.body.minX - lx, lx - b.body.maxX, 0);
    const seatD = Math.hypot(s.x - x, s.z - z);
    if (d < bestD || (d === bestD && seatD < bestSeatD)) {
      best = s;
      bestD = d;
      bestSeatD = seatD;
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
    [-0.6, 0.7, 0],
    [0.6, 0.7, 0],
    [-0.6, 0.85, 0],
    [0.6, 0.85, 0],
    [0, -0.75, Math.PI],
    [0, -0.95, Math.PI],
    [-0.9, 0, 0],
    [0.9, 0, 0],
    [-1.05, 0, 0],
    [1.05, 0, 0],
  ];
  for (const [right, forward, turn] of tries) {
    const p = fromLocal(seat.x, seat.z, seat.yaw, right, -forward);
    if (isClear(p.x, p.z)) return { x: p.x, z: p.z, yaw: seat.yaw + turn };
  }
  const b = boardingOf(seat);
  if (b) {
    for (const w of b.ways) {
      const d = onCarrier(b.carrier, w.door.x, w.door.z);
      if (isClear(d.x, d.z)) return { x: d.x, z: d.z, yaw: facingFront(b.carrier) };
    }
  }
  return null;
}

// --- seats in vehicles ------------------------------------------------------------------------------------------
// A vehicle seat isn't walked up to like a bench. You go to a door beside the vehicle, step up into it to stand in
// front of the seat, turn your back to it and sit down; getting out is the same backwards (Sketchbook's entry
// points, MIT, github.com/swift502/Sketchbook). Its numbers are in the vehicle's own frame, so they move with it.

/**
 * Where a vehicle is: x, z on the ground and its yaw (front +z at yaw 0, as for the cars). A vehicle that's driven
 * also has the height of the road under it (y) and how it leans (pitch, nose up positive; roll, its left side up
 * positive: radians, a few degrees at most); one that's never moved can leave them out (0).
 */
export interface Carrier {
  x: number;
  z: number;
  yaw: number;
  y?: number;
  pitch?: number;
  roll?: number;
}

/** A point in a vehicle's own frame (front +z, its right-hand side -x), in the world. */
export function onCarrier(c: Carrier, lx: number, lz: number): { x: number; z: number } {
  const cos = Math.cos(c.yaw);
  const sin = Math.sin(c.yaw);
  return { x: c.x + lx * cos + lz * sin, z: c.z - lx * sin + lz * cos };
}

/**
 * A point in a vehicle's own frame, height and all, in the world: leant by its roll, then its pitch, turned by its
 * yaw and lifted onto the road (the same as three.js's Euler(-pitch, yaw, roll, 'YXZ')).
 */
export function onCarrier3(c: Carrier, lx: number, ly: number, lz: number): { x: number; y: number; z: number } {
  const r = c.roll ?? 0;
  const p = c.pitch ?? 0;
  let x = lx;
  let y = ly;
  let z = lz;
  if (r !== 0) [x, y] = [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)];
  if (p !== 0) [y, z] = [y * Math.cos(p) + z * Math.sin(p), -y * Math.sin(p) + z * Math.cos(p)];
  const cos = Math.cos(c.yaw);
  const sin = Math.sin(c.yaw);
  return { x: c.x + x * cos + z * sin, y: (c.y ?? 0) + y, z: c.z - x * sin + z * cos };
}

/** One way into a seat, in the vehicle's frame: the door beside it (on the ground) and where you stand inside. */
export interface Way {
  door: { x: number; z: number };
  feet: { x: number; z: number };
  /** A point inside the vehicle passed between the door and the seat (the coach's entrance), in its frame. */
  via?: { x: number; z: number };
}

export interface Boarding {
  readonly carrier: Carrier;
  /** The seat in the vehicle's frame (x, z under the hips, y the top of the seat). */
  readonly at: { x: number; y: number; z: number };
  /** Height of the floor the sitter stands on and rests their feet on, over the vehicle's base (carrier.y). */
  readonly floor: number;
  /**
   * The underside of the vehicle's roof over a point in its frame, over its base, or null where there's no roof: you
   * duck under it.
   */
  readonly roof?: (lx: number, lz: number) => number | null;
  /** The ways in and out, the nearer door first when there's a choice. */
  readonly ways: readonly Way[];
  /** The vehicle's solid body, in its frame: coming from its other side, you walk round it to the door (`walkRound`). */
  readonly body?: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
  /**
   * Where nobody can walk, in its frame (a car's whole shell; a keke's nose, back and driver's box): walking by, its
   * roof over these is no roof to duck under (player.ts ceilingAt).
   */
  readonly solid?: readonly { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }[];
  /**
   * Too low inside to stand up in (the cars, the coach): getting in, you crouch by the door and slide onto the seat;
   * getting out, you swing out at seat height and stand up outside (player.ts). A keke you step up into and out of.
   */
  readonly slide?: boolean;
  /** The driver's seat: sitting in it takes the controls. */
  readonly driver?: boolean;
  /** Where the hands hold on while seated (a handlebar's grips), in the vehicle's frame; moved as it steers. */
  readonly grips?: { left: { x: number; y: number; z: number }; right: { x: number; y: number; z: number } };
  /** A seat you ride astride (a motorbike's): where the soles rest, in the vehicle's frame, the knees out round the tank. */
  readonly pegs?: { left: { x: number; y: number; z: number }; right: { x: number; y: number; z: number } };
  /** Astride, how far (radians) the rider leans forward from the hips to reach the bars. */
  readonly lean?: number;
}

export type VehicleSeat = Seat & { readonly boarding: Boarding };

/** The seat's vehicle boarding, or null for a seat on the ground. */
export function boardingOf(seat: Seat): Boarding | null {
  return (seat as Partial<VehicleSeat>).boarding ?? null;
}

/**
 * The inside of a vehicle, as the room the follow camera must stay in while a passenger sits there. Without this the
 * boom swings out through the roof or the side of a coach, so the passenger watches the roof from above. Drivers keep
 * the old chase view, so their seat is never a room. Heights are absolute; the inverse of `onCarrier` turns a world
 * point back into the vehicle's own frame.
 */
export function vehicleRoom(
  seat: Seat,
  x: number,
  z: number,
): { floor: number; ceiling: number } | null {
  const b = boardingOf(seat);
  if (!b || !b.roof || b.driver) return null;
  const c = b.carrier;
  const dx = x - c.x;
  const dz = z - c.z;
  const cos = Math.cos(c.yaw);
  const sin = Math.sin(c.yaw);
  const roof = b.roof(dx * cos - dz * sin, dx * sin + dz * cos);
  if (roof == null) return null;
  return { floor: (c.y ?? 0) + b.floor, ceiling: (c.y ?? 0) + roof };
}

/**
 * The room to use while getting out of a vehicle. The real roof ends at the body, but the boom must not jump from
 * under it to the open sky the moment the player's feet reach the door: keep a small room round the vehicle and ease
 * its ceiling up as the exit proceeds. `progress` is 0 at the seat and 1 on the road.
 */
export function vehicleExitRoom(
  seat: Seat,
  x: number,
  z: number,
  progress: number,
): { floor: number; ceiling: number } | null {
  const b = boardingOf(seat);
  if (!b || !b.roof || b.driver) return null;
  const c = b.carrier;
  if (Math.hypot(x - c.x, z - c.z) > EXIT_REACH) return null;
  const inside = vehicleRoom(seat, x, z);
  const p = Math.max(0, Math.min(1, progress));
  if (p === 0 && inside) return inside;
  const roof = inside?.ceiling ?? (() => {
    const at = b.roof(b.at.x, b.at.z) ?? b.roof(0, 0);
    return at == null ? null : (c.y ?? 0) + at;
  })();
  if (roof == null) return null;
  const q = Math.max(0, Math.min(1, (p - EXIT_HOLD) / (1 - EXIT_HOLD)));
  const open = q * q * (3 - 2 * q); // ease in and out, so neither the first nor the last frame jumps
  return { floor: inside?.floor ?? (c.y ?? 0) + b.floor, ceiling: roof + EXIT_LIFT * open };
}

/** A seated person in a vehicle faces its front: a character's front is local -Z, so that's the vehicle's yaw + PI. */
export function facingFront(c: Carrier): number {
  return Math.atan2(Math.sin(c.yaw + Math.PI), Math.cos(c.yaw + Math.PI));
}

/** Puts a vehicle seat where its vehicle is now. */
export function followCarrier(seat: Seat): void {
  const b = boardingOf(seat);
  if (!b) return;
  const p = onCarrier3(b.carrier, b.at.x, b.at.y, b.at.z);
  seat.x = p.x;
  seat.y = p.y;
  seat.z = p.z;
  seat.yaw = facingFront(b.carrier);
  riders.get(seat)?.();
}

/** The way out (or in) whose door is clear, nearest to (x, z); null if every door is blocked. */
export function chooseWay(b: Boarding, x: number, z: number, isClear: (x: number, z: number) => boolean): Way | null {
  let best: Way | null = null;
  let bd = Infinity;
  for (const w of b.ways) {
    const d = onCarrier(b.carrier, w.door.x, w.door.z);
    if (!isClear(d.x, d.z)) continue;
    const dist = Math.hypot(d.x - x, d.z - z);
    if (dist < bd) {
      bd = dist;
      best = w;
    }
  }
  return best;
}

/** How wide of a vehicle's corners you walk, and how near its sides (a little under the player's radius: standing right
 *  against it is still outside it). */
const ROUND = { corner: 0.6, side: 0.3 };

/** Whether the straight line from a to b passes through the box. */
function crosses(a: { x: number; z: number }, b: { x: number; z: number }, box: NonNullable<Boarding['body']>, grow: number): boolean {
  let [t0, t1] = [0, 1];
  for (const [p, q, lo, hi] of [[a.x, b.x, box.minX - grow, box.maxX + grow], [a.z, b.z, box.minZ - grow, box.maxZ + grow]]) {
    if (Math.abs(q - p) < 1e-9) {
      if (p <= lo || p >= hi) return false;
      continue;
    }
    const [u, v] = [(lo - p) / (q - p), (hi - p) / (q - p)];
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t1 - t0 > 1e-9;
}

/**
 * The walk from (x, z) to a way's door on foot: straight there, or round the vehicle's nearer end when its body is in
 * between. Returns the next point to walk to (world), the metres left, and how many corners are still to be turned.
 */
export function walkRound(b: Boarding, way: Way, x: number, z: number): { x: number; z: number; left: number; corners: number } {
  const c = b.carrier;
  const [dx, dz, cos, sin] = [x - c.x, z - c.z, Math.cos(c.yaw), Math.sin(c.yaw)];
  const from = { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
  const to = way.door;
  const length = (pts: { x: number; z: number }[]) => pts.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - pts[i].x, p.z - pts[i].z), 0);
  let best = [from, to];
  const body = b.body;
  if (body && crosses(from, to, body, ROUND.side)) {
    const m = ROUND.corner;
    const [l, r, f, k] = [body.maxX + m, body.minX - m, body.maxZ + m, body.minZ - m];
    const corner = [{ x: l, z: f }, { x: r, z: f }, { x: r, z: k }, { x: l, z: k }]; // in order round it
    let shortest = Infinity;
    for (let i = 0; i < 4; i++) {
      for (const turn of [0, 1, 3]) { // one corner, or two one after the other, either way about
        const path = turn ? [from, corner[i], corner[(i + turn) % 4], to] : [from, corner[i], to];
        if (path.slice(1).some((p, j) => crosses(path[j], p, body, ROUND.side))) continue;
        const n = length(path);
        if (n < shortest) [shortest, best] = [n, path];
      }
    }
  }
  return { ...onCarrier(c, best[1].x, best[1].z), left: length(best), corners: best.length - 2 };
}

/** A character's yaw for walking in direction (dx, dz): its front is local -Z. */
export function yawToward(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}
