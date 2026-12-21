// Inside the buildings (Prototype 007): every OSM building in the walkable world that has room for one gets a real
// door on the side facing the nearest road, walls 0.2 m thick with their inside faces, a floor and a ceiling, and
// (in rectangular ones) partition walls with doorways and furniture against the walls: a sitting room, bedrooms,
// classrooms, offices, halls of residence. Only the ground floor is fitted out; upper floors stay painted on.
// [osm] the outlines; [guess] everything inside, from how Ghanaian houses and HTU blocks usually are.
//
// planInterior() decides (pure, testable); drawInterior() adds the inside to a batch; footprints.ts draws the
// outside wall with its door opening and wires the collision outlines in.
import * as THREE from 'three';
import { distanceToRing, pointInRing, type Ring } from '../walls.ts';
import { CORRIDOR, corridorApron, corridorColumns, planCorridor, planPorch, PLINTH, type Corridor, type Porch } from './entrances.ts';
import type { Footprint } from './footprints.ts';
import { seeded, type Seat } from './kit.ts';
import { alongYaw, plasticChairGeometry, type StaticBatch, UNIT_BOX } from './props.ts';
import type { PropName, RealProps } from './realProps.ts';

/** [guess] sizes inside. */
export const INSIDE = {
  wall: 0.2, // rendered block wall, outside face to inside face
  floor: PLINTH, // the floor's top: the building stands on a plinth, a step or two up (entrances.ts)
  ceiling: 3.0, // the ground floor's ceiling, in every building
  door: { town: 1.0, campus: 1.8, height: 2.2 }, // height over the floor
  partition: 0.12,
  doorway: { width: 1.0, height: 2.1 }, // a little wider than a real 0.9 m opening, so the player doesn't snag
  /** Outlines smaller than this (m²) are sheds and stay solid. */
  minArea: 15,
};

/** Ground-floor windows of a building with an inside, inside and out: sill height over the ground, and height. [guess] */
export const WINDOW = { sill: INSIDE.floor + 0.8, height: 1.3 };

/** Seat heights in the furniture are from the old floor (5 cm up): this lifts them onto the plinth's floor. */
const LIFT = INSIDE.floor - 0.05;

type P2 = [number, number];

/** A box square to a building's own axes: u0..u1 along its length, v0..v1 across, y up from the floor. */
export interface FrameBox {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  y: number;
  h: number;
  color: number;
  /** The player bumps into it. */
  solid: boolean;
  /** Draw it with this geometry instead of a box, placed at the middle, turned by `yaw` (world). */
  geometry?: 'chair';
  yaw?: number;
  /** The real model drawn in its place (realProps.ts `fill`): its width runs along u or v, its user faces `yaw` (world). */
  model?: { name: PropName; yaw: number; along: 'u' | 'v'; h?: number };
  /** Already shown by another box's model: drawn only when there are no models. */
  covered?: boolean;
}

/** A building's own axes: u along (ux, uz) from (cx, cz), v across. */
export interface Frame {
  cx: number;
  cz: number;
  ux: number;
  uz: number;
}

export interface InteriorPlan {
  id: number;
  /** The OSM outline, the outside face of the walls (`shell`: the outline, or with a corridor its front pulled back
   * behind it), and the walls' inside. */
  outline: number[];
  shell: number[];
  inner: number[];
  /** The door: which side of the outline (index into it), its two ends on the outside line, and the way out. */
  side: number;
  door: { ax: number; az: number; bx: number; bz: number; nx: number; nz: number; width: number };
  /** The openings in the shell's side `side` (the door, or a corridor's room doors): [from, to] along it. */
  openings: [number, number][];
  /** The landing and steps outside the door, or null (none fit; a corridor is its own step). */
  porch: Porch | null;
  /** The open corridor along the front of a campus block, or null. */
  corridor: Corridor | null;
  frame: Frame | null;
  boxes: FrameBox[];
  seats: Seat[];
  /** Collision outlines: the walls with the door left open, partitions with their doorways, furniture. */
  rings: number[][];
  /** What the camera stays in front of: outside walls up to the roof, partitions up to the ceiling. */
  occluders: { ring: number[]; top: number }[];
  /** A clear spot in every room, and the middle of every doorway between rooms (for the tests). */
  rooms: P2[];
  doorways: P2[];
  /** In front of the door, outside: nothing may be built here (stalls, poles, compound walls). */
  apron: number[];
}

export const toWorld = (f: Frame, u: number, v: number): P2 => [f.cx + f.ux * u - f.uz * v, f.cz + f.uz * u + f.ux * v];
export const toFrame = (f: Frame, x: number, z: number): P2 => [(x - f.cx) * f.ux + (z - f.cz) * f.uz, -(x - f.cx) * f.uz + (z - f.cz) * f.ux];

/** Outward normal of side i of a ring with a positive shoelace sum. */
function normalOf(r: Ring, i: number): P2 {
  const j = (i + 2) % r.length;
  const [dx, dz] = [r[j] - r[i], r[j + 1] - r[i + 1]];
  const len = Math.hypot(dx, dz) || 1;
  return [dz / len, -dx / len];
}

/** The ring moved `d` inwards, corners mitred (and the mitre capped where a corner is very sharp). */
export function insetRing(r: Ring, d: number): number[] {
  const out: number[] = [];
  const n = r.length;
  for (let i = 0; i < n; i += 2) {
    const [ax, az] = normalOf(r, (i - 2 + n) % n);
    const [bx, bz] = normalOf(r, i);
    const k = d / Math.max(0.3, 1 + ax * bx + az * bz);
    out.push(r[i] - (ax + bx) * k, r[i + 1] - (az + bz) * k);
  }
  return out;
}

/** Where a straight line u = c (in the frame) crosses into and out of a ring: pairs of v, inside between each pair. */
function crossings(fr: Frame, ring: Ring, c: number): [number, number][] {
  const vs: number[] = [];
  for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length;
    const [u0, v0] = toFrame(fr, ring[i], ring[i + 1]);
    const [u1, v1] = toFrame(fr, ring[j], ring[j + 1]);
    if ((u0 - c) * (u1 - c) >= 0 || u0 === u1) continue;
    vs.push(v0 + ((c - u0) / (u1 - u0)) * (v1 - v0));
  }
  vs.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let k = 0; k + 1 < vs.length; k += 2) out.push([vs[k], vs[k + 1]]);
  return out;
}

/** A frame box's outline on the ground, in world coordinates. */
export function boxRing(fr: Frame, b: { u0: number; u1: number; v0: number; v1: number }): number[] {
  return [toWorld(fr, b.u0, b.v0), toWorld(fr, b.u1, b.v0), toWorld(fr, b.u1, b.v1), toWorld(fr, b.u0, b.v1)].flat();
}

/** A strip of wall along a ring's side, from outside point a..b to inside point a'..b'. */
const quadRing = (a: P2, b: P2, bi: P2, ai: P2): number[] => [...a, ...b, ...bi, ...ai];

/** Where segment a..b crosses segment c..d: the parameter along a..b (0..1), or null. */
function crossParam(a: P2, b: P2, c: P2, d: P2): number | null {
  const [rx, rz] = [b[0] - a[0], b[1] - a[1]];
  const [sx, sz] = [d[0] - c[0], d[1] - c[1]];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return Math.max(0, Math.min(1, t));
}

/** The stretches of segment a..b that lie inside any of `rings`, as merged parameters 0..1. */
function insideSpans(a: P2, b: P2, rings: readonly Ring[]): [number, number][] {
  const ts = [0, 1];
  for (const o of rings) {
    for (let k = 0; k < o.length; k += 2) {
      const j = (k + 2) % o.length;
      const t = crossParam(a, b, [o[k], o[k + 1]], [o[j], o[j + 1]]);
      if (t !== null) ts.push(t);
    }
  }
  ts.sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let k = 0; k + 1 < ts.length; k++) {
    const [t0, t1] = [ts[k], ts[k + 1]];
    if (t1 - t0 < 1e-9) continue;
    const m = (t0 + t1) / 2;
    const [x, z] = [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m];
    if (!rings.some((o) => pointInRing(x, z, o))) continue;
    const last = out[out.length - 1];
    if (last && t0 - last[1] < 1e-9) last[1] = t1;
    else out.push([t0, t1]);
  }
  return out;
}

// [guess] colours inside.
const PAINT = [0xf1ead8, 0xe8efe6, 0xf3e3c9, 0xdfe8ef, 0xf2f0ea, 0xe9dccb];
const CAMPUS_PAINT = [0xf1ead8, 0xeceae2];
const FLOORS = [0xa8a094, 0xb59b7c, 0x9d8f80, 0xc4b8a4];
const CAMPUS_FLOOR = 0xbdb6a8; // terrazzo
const CEILING = 0xeeece6;
const WOOD = 0x7a5537;
const FABRIC = [0x7b2d26, 0x2f4f6f, 0x5b6b3a, 0x8a6d3b, 0x4a3b5c];
const BEDDING = [0xe9e4da, 0xd7c6a5, 0xc9d8e6, 0xe7c9c3];
const CHAIRS = [0xffffff, 0xd2453a, 0x2f79c6, 0x3c9a63]; // multiply the real chair's white plastic

/**
 * Decides one building's inside, or returns null when it should stay solid (no side with room for a door that
 * opens onto clear ground and into a room). `others` are the outlines of the buildings round it; `nearRoad`
 * says how far a point is from the edge of the nearest road, for putting the door on the street side. A
 * rectangular campus block gets an open corridor along its door side when one fits (entrances.ts), with a door
 * off it into each room; any other building a landing and steps outside its door.
 */
export function planInterior(f: Footprint, others: readonly Ring[], nearRoad: (x: number, z: number) => number): InteriorPlan | null {
  // A modern building's shopfront (modern.ts) goes on a long side with room in front for its canopy, if one has.
  if (f.facade) return planOne(f, others, nearRoad, false, true) || planOne(f, others, nearRoad, false);
  return (corridorFits(f) && planOne(f, others, nearRoad, true)) || planOne(f, others, nearRoad, false);
}

/** A campus block with rooms off a corridor: four corners filling their rectangle, deep and long enough. */
function corridorFits(f: Footprint): boolean {
  const rr = f.roofRect;
  if (!f.campus || !rr || f.ring.length !== 8 || f.facade) return false; // a modern building has a shopfront instead
  const role = roleOf(f);
  if (role !== 'classrooms' && role !== 'offices' && role !== 'bedrooms') return false; // (and never a bank)
  const r = f.ring;
  let twice = 0;
  for (let i = 0; i < 8; i += 2) twice += r[i] * r[(i + 3) % 8] - r[(i + 2) % 8] * r[i + 1];
  const fill = Math.abs(twice) / 2 / (4 * rr.halfL * rr.halfW);
  return fill >= CORRIDOR.fill && 2 * rr.halfW - 2 * INSIDE.wall - CORRIDOR.depth >= CORRIDOR.minRoom && 2 * rr.halfL >= CORRIDOR.minLength;
}

function planOne(f: Footprint, others: readonly Ring[], nearRoad: (x: number, z: number) => number, withCorridor: boolean, shopfront = false): InteriorPlan | null {
  const T = INSIDE.wall;
  const r = f.ring;
  const rr = f.roofRect;
  const width = f.campus ? INSIDE.door.campus : INSIDE.door.town;
  const free = (x: number, z: number, gap: number) => !others.some((o) => pointInRing(x, z, o) || distanceToRing(x, z, o) < gap);
  const outlineInner = insetRing(r, T);

  // The door: on the side nearest a road that is long enough, opens onto clear ground and into the room. A corridor
  // runs along one of the long sides, with clear ground off the road all along it for its step.
  let best: { i: number; score: number } | null = null;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    const len = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
    if (len < width + 1.4) continue;
    const [tx, tz] = [(r[j] - r[i]) / len, (r[j + 1] - r[i + 1]) / len];
    if ((withCorridor || shopfront) && rr && Math.abs(tx * rr.ux + tz * rr.uz) < 0.9) continue;
    const [nx, nz] = normalOf(r, i);
    const [mx, mz] = [(r[i] + r[j]) / 2, (r[i + 1] + r[j + 1]) / 2];
    const out: P2 = [mx + nx * 1.0, mz + nz * 1.0];
    const into: P2 = [mx - nx * 1.0, mz - nz * 1.0];
    if (!free(out[0], out[1], 0.6)) continue;
    if (shopfront && ![2, 4, 6].every((d) => free(mx + nx * d, mz + nz * d, 1.0))) continue;
    if (!pointInRing(into[0], into[1], outlineInner) || distanceToRing(into[0], into[1], outlineInner) < 0.45) continue;
    if (withCorridor) {
      const edge = [0.05, 0.3, 0.7, 0.95].map((k): P2 => [r[i] + tx * len * k + nx * 0.4, r[i + 1] + tz * len * k + nz * 0.4]);
      if (!edge.every(([x, z]) => free(x, z, 0.3) && nearRoad(x, z) >= 0)) continue;
    }
    const score = nearRoad(mx + nx * 2, mz + nz * 2);
    if (!best || score < best.score) best = { i, score };
  }
  if (!best) return null;
  const side = best.i;
  const j = (side + 2) % r.length;
  const [nx, nz] = normalOf(r, side);
  const len = Math.hypot(r[j] - r[side], r[j + 1] - r[side + 1]);
  const [tx, tz] = [(r[j] - r[side]) / len, (r[j + 1] - r[side + 1]) / len];

  // With a corridor the front wall stands back behind it, and the way in is the opening between the middle columns;
  // else the door is in the middle of the side, with a landing and steps outside it where they fit.
  const shell = [...r];
  let [t0, t1] = [len / 2 - width / 2, len / 2 + width / 2];
  let corridor: Corridor | null = null;
  if (withCorridor) {
    const c = planCorridor([r[side], r[side + 1]], [r[j], r[j + 1]], [nx, nz]);
    corridor = c.corridor;
    [t0, t1] = c.door;
    for (const k of [side, j]) [shell[k], shell[k + 1]] = [shell[k] - nx * corridor.depth, shell[k + 1] - nz * corridor.depth];
  }
  const inner = insetRing(shell, T);
  const door = { ax: r[side] + tx * t0, az: r[side + 1] + tz * t0, bx: r[side] + tx * t1, bz: r[side + 1] + tz * t1, nx, nz, width: t1 - t0 };
  const doorMid: P2 = [(door.ax + door.bx) / 2, (door.az + door.bz) / 2];
  const doorIn: P2 = [doorMid[0] - nx * 1.0, doorMid[1] - nz * 1.0];
  const porch = corridor ? null : planPorch(door, f.campus, INSIDE.floor + INSIDE.door.height, (x, z) => free(x, z, 0.3) && nearRoad(x, z) >= 0);

  // Collision and camera: every side of the walls as a strip, except the one with the openings (frontWall, once the
  // rooms' doors are known), and the corridor's columns.
  const rings: number[][] = [];
  const occluders: { ring: number[]; top: number }[] = [];
  const P = (k: number): P2 => [shell[k % shell.length], shell[(k + 1) % shell.length]];
  const I = (k: number): P2 => [inner[k % inner.length], inner[(k + 1) % inner.length]];
  // Two OSM footprints can overlap (especially after a house is nudged off the road). Only the later ring drops the
  // shared stretch; the earlier one keeps a wall there. Dropping the whole side left a see-through gap wherever a
  // neighbour covered only part of it, so the camera could look through the house into the next one. Split each side
  // at the overlap instead and keep every stretch that is still this house's wall.
  const later = others.filter((o) => o[0] > shell[0] || (o[0] === shell[0] && o[1] > shell[1]));
  for (let i = 0; i < shell.length; i += 2) {
    if (i === side) continue;
    const [out0, out1] = [P(i), P(i + 2)];
    const [in0, in1] = [I(i), I(i + 2)];
    const len = Math.hypot(in1[0] - in0[0], in1[1] - in0[1]);
    if (len < 1e-6) continue;
    const [idx, idz] = [(in1[0] - in0[0]) / len, (in1[1] - in0[1]) / len];
    const olen = Math.hypot(out1[0] - out0[0], out1[1] - out0[1]);
    const [odx, odz] = olen > 1e-6 ? [(out1[0] - out0[0]) / olen, (out1[1] - out0[1]) / olen] : [idx, idz];
    const covered = later.length ? insideSpans(in0, in1, later).map(([a, b]): [number, number] => [a * len, b * len]) : [];
    for (const [t0, t1] of solidPieces(covered, len)) {
      if (t1 - t0 < 1e-3) continue;
      const a: P2 = [out0[0] + odx * t0, out0[1] + odz * t0];
      const b: P2 = [out0[0] + odx * t1, out0[1] + odz * t1];
      const bi: P2 = [in0[0] + idx * t1, in0[1] + idz * t1];
      const ai: P2 = [in0[0] + idx * t0, in0[1] + idz * t0];
      const ring = quadRing(a, b, bi, ai);
      rings.push(ring);
      occluders.push({ ring, top: f.top });
    }
  }
  if (corridor) {
    for (const ring of corridorColumns(corridor)) {
      rings.push(ring);
      occluders.push({ ring, top: f.height });
    }
  }

  const plan: InteriorPlan = {
    id: f.id,
    outline: [...r],
    shell,
    inner,
    side,
    door,
    openings: corridor ? [] : [[t0, t1]],
    porch,
    corridor,
    frame: null,
    boxes: [],
    seats: [],
    rings,
    occluders,
    rooms: [doorIn],
    doorways: [],
    apron: corridor
      ? corridorApron(corridor)
      : (porch?.apron ??
        quadRing(
          [door.ax - tx * 0.3, door.az - tz * 0.3],
          [door.bx + tx * 0.3, door.bz + tz * 0.3],
          [door.bx + tx * 0.3 + nx * 1.6, door.bz + tz * 0.3 + nz * 1.6],
          [door.ax - tx * 0.3 + nx * 1.6, door.az - tz * 0.3 + nz * 1.6],
        )),
  };
  if (rr) furnish(plan, f, doorIn, furnishing(f, nearRoad));
  if (corridor && plan.openings.length === 0) {
    const w = CORRIDOR.roomDoor.room; // no room got a door of its own: one in the middle
    plan.openings.push([len / 2 - w / 2, len / 2 + w / 2]);
  }
  frontWall(plan, f.top);
  return plan;
}

/** The side with the openings, as solid strips between them, outside face to inside, for collision and the camera. */
function frontWall(plan: InteriorPlan, top: number): void {
  const { shell, inner, side } = plan;
  const T = INSIDE.wall;
  const j = (side + 2) % shell.length;
  const a: P2 = [shell[side], shell[side + 1]];
  const len = Math.hypot(shell[j] - a[0], shell[j + 1] - a[1]);
  const [tx, tz] = [(shell[j] - a[0]) / len, (shell[j + 1] - a[1]) / len];
  const [nx, nz] = normalOf(shell, side);
  const at = (t: number): P2 => [a[0] + tx * t, a[1] + tz * t];
  const inAt = (t: number): P2 => [a[0] + tx * t - nx * T, a[1] + tz * t - nz * T];
  for (const [p0, p1] of solidPieces(plan.openings, len)) {
    const i0: P2 = p0 === 0 ? [inner[side], inner[side + 1]] : inAt(p0);
    const i1: P2 = p1 === len ? [inner[j], inner[j + 1]] : inAt(p1);
    const ring = quadRing(at(p0), at(p1), i1, i0);
    plan.rings.push(ring);
    plan.occluders.push({ ring, top });
  }
}

/** The stretches of a wall `len` long between its openings, in order. */
export function solidPieces(openings: readonly [number, number][], len: number): [number, number][] {
  const out: [number, number][] = [];
  let from = 0;
  for (const [o0, o1] of [...openings].sort((p, q) => p[0] - q[0])) {
    if (o0 - from > 1e-3) out.push([from, o0]);
    from = Math.max(from, o1);
  }
  if (len - from > 1e-3) out.push([from, len]);
  return out;
}

type Role = 'house' | 'bedrooms' | 'classrooms' | 'offices' | 'dining' | 'prayer' | 'bank';

function roleOf(f: Footprint): Role {
  const name = f.name ?? '';
  if (/mosque|chapel|church|ministry/i.test(name)) return 'prayer';
  if (/hall|dormitor|hostel|annex/i.test(name) || f.kind === 'dormitory') return 'bedrooms';
  if (/bank/i.test(name)) return 'bank';
  if (/office|loan|clinic|library|reading/i.test(name)) return 'offices';
  if (/kitchen|canteen|jcr/i.test(name)) return 'dining';
  return f.campus ? 'classrooms' : 'house';
}

/**
 * How much furniture a building gets. Homes in town (houses, and hostels off campus) are furnished only where they
 * stand by a road, where you can see in through the windows; the rest keep their rooms and doorways but stand empty,
 * as GTA leaves most of its houses closed shells. The user, 2026-12-21: "remove the furnitures in most houses far
 * away, and the ones close to the road can maintain". The town's 17,000 pieces of furniture had been 9 million
 * triangles, nine times the town itself. Campus buildings, banks, offices, chop bars and churches keep theirs: lectures
 * need the classroom seats (lifeGame.ts lifeVenues), and the rest are places people go into.
 */
export type Furnishing = 'full' | 'one' | 'none';

/** How far (m) a home's nearest wall may stand from a road and still be furnished: footprints.ts's ROADSIDE. */
export const FURNISHED_FROM_ROAD = 24;
/** What a furnished home by the road gets: everything, or one piece a room. */
export const ROADSIDE_HOMES: Furnishing = 'one';

export function furnishing(f: Footprint, nearRoad: (x: number, z: number) => number): Furnishing {
  const role = roleOf(f);
  if (f.campus || (role !== 'house' && role !== 'bedrooms')) return 'full';
  // The outline's box: its middle, and how far that reaches (as footprints.ts measures its roadside walls).
  let [minX, minZ, maxX, maxZ] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < f.ring.length; i += 2) {
    [minX, maxX] = [Math.min(minX, f.ring[i]), Math.max(maxX, f.ring[i])];
    [minZ, maxZ] = [Math.min(minZ, f.ring[i + 1]), Math.max(maxZ, f.ring[i + 1])];
  }
  const reach = Math.max(maxX - minX, maxZ - minZ) / 2;
  return nearRoad((minX + maxX) / 2, (minZ + maxZ) / 2) - reach < FURNISHED_FROM_ROAD ? ROADSIDE_HOMES : 'none';
}

/** Partitions with doorways along the building's length, then furniture in each room (as `level` allows). */
function furnish(plan: InteriorPlan, f: Footprint, doorIn: P2, level: Furnishing): void {
  const rr = f.roofRect!;
  const fr: Frame = { cx: rr.cx, cz: rr.cz, ux: rr.ux, uz: rr.uz };
  plan.frame = fr;
  const rand = seeded(f.id % 100000);
  const T = INSIDE.wall;
  const Pw = INSIDE.partition / 2;
  const role = roleOf(f);
  const paint = (f.campus ? CAMPUS_PAINT : PAINT)[f.id % (f.campus ? CAMPUS_PAINT.length : PAINT.length)];
  const Fy = INSIDE.floor;
  const C = INSIDE.ceiling;
  // With a corridor the rooms stop at its wall, on the frame's v-max side (front +1) or v-min side (-1).
  const cor = plan.corridor;
  const front = cor ? (cor.nx * -fr.uz + cor.nz * fr.ux > 0 ? 1 : -1) : 0;
  const [uMin, uMax] = [-rr.halfL + T, rr.halfL - T];
  const [vMin, vMax] = [-rr.halfW + T + (front < 0 ? cor!.depth : 0), rr.halfW - T - (front > 0 ? cor!.depth : 0)];
  const L = uMax - uMin;
  const W = vMax - vMin;
  const doorF = toFrame(fr, (plan.door.ax + plan.door.bx) / 2, (plan.door.az + plan.door.bz) / 2);
  const alongU = !cor && Math.abs(plan.door.nx * fr.ux + plan.door.nz * fr.uz) < 0.5; // door in a long side

  // How many rooms: houses split every 4–5 m, campus blocks into rooms of about 8 m when narrow enough; off a
  // corridor, offices and halls' rooms every 4 m or so.
  let parts = 0;
  if (cor && role !== 'classrooms') parts = Math.min(8, Math.max(1, Math.round(L / 4) - 1));
  else if (role === 'house' || role === 'bedrooms' || role === 'offices') parts = L >= 11 ? 2 : L >= 6 ? 1 : 0;
  else if (role === 'classrooms' && W <= 14) parts = Math.min(5, Math.max(0, Math.round(L / 8) - 1));
  const cuts: number[] = [];
  // A bank: the banking hall round the door, and the manager's office and the strongroom past a partition at one end.
  if (role === 'bank' && L >= 14) cuts.push(doorF[0] < (uMin + uMax) / 2 ? uMin + 0.72 * L : uMin + 0.28 * L);
  for (let k = 1; k <= parts; k++) {
    let c = uMin + (L * k) / (parts + 1);
    if (alongU && Math.abs(c - doorF[0]) < plan.door.width / 2 + 0.75) c = doorF[0] + Math.sign(c - doorF[0] || 1) * (plan.door.width / 2 + 0.75);
    const prev = cuts.length ? cuts[cuts.length - 1] : uMin;
    if (c - prev < 2.4 || uMax - c < 2.4) continue;
    cuts.push(c);
  }
  // Each partition spans the inside wall to wall where it crosses, with a doorway near one end.
  const doorways: P2[] = [];
  const doorFrames: P2[] = [];
  const keepOut: { u: number; v: number; r: number }[] = [{ ...pt(toFrame(fr, doorIn[0], doorIn[1])), r: 1.25 }];
  const rooms: [number, number][] = [];
  let from = uMin;
  cuts.forEach((c, k) => {
    const spans = crossings(fr, plan.inner, c);
    const span = spans.sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
    if (!span || span[1] - span[0] < 1.8) return;
    const [va, vb] = span;
    const box = (v0: number, v1: number, y: number, h: number): FrameBox => ({ u0: c - Pw, u1: c + Pw, v0, v1, y, h, color: paint, solid: y === 0 });
    if (cor) {
      // Off a corridor every room has its own door (roomDoors), so the partition runs wall to wall.
      const b = box(va, vb, 0, C - Fy);
      plan.boxes.push(b);
      const ring = boxRing(fr, b);
      plan.rings.push(ring);
      plan.occluders.push({ ring, top: C });
      rooms.push([from, c - Pw]);
      from = c + Pw;
      return;
    }
    const dw = INSIDE.doorway.width;
    // The doorway goes near one end (alternating), else the other, else the middle: wherever there is clear floor on
    // both sides of it. In an L- or T-shaped outline one end of a partition can run into a corner of the outside wall.
    const clear = (u: number, v: number) => {
      const [x, z] = toWorld(fr, u, v);
      return pointInRing(x, z, plan.inner) && distanceToRing(x, z, plan.inner) >= 0.45;
    };
    const ends = [va + 0.4 + dw / 2, vb - 0.4 - dw / 2];
    const vd = [...(k % 2 === 0 ? ends : ends.reverse()), (va + vb) / 2].find((v) =>
      [-0.8, 0.8].every((du) => [v - dw / 2 + 0.1, v, v + dw / 2 - 0.1].every((w) => clear(c + du, w))),
    );
    if (vd === undefined) return;
    plan.boxes.push(box(va, vd - dw / 2, 0, C - Fy), box(vd + dw / 2, vb, 0, C - Fy), box(vd - dw / 2, vd + dw / 2, INSIDE.doorway.height, C - Fy - INSIDE.doorway.height));
    for (const b of plan.boxes.slice(-3, -1)) {
      const ring = boxRing(fr, b);
      plan.rings.push(ring);
      plan.occluders.push({ ring, top: INSIDE.ceiling });
    }
    doorways.push(toWorld(fr, c, vd));
    doorFrames.push([c, vd]);
    keepOut.push({ u: c - 0.7, v: vd, r: 0.85 }, { u: c + 0.7, v: vd, r: 0.85 });
    rooms.push([from, c - Pw]);
    from = c + Pw;
  });
  rooms.push([from, uMax]);
  plan.doorways = doorways;
  // A doorway is no use if furniture blocks the way from its neck to the room's clear spot. Keep a walkable aisle
  // from each doorway into the room on either side; the old neck discs alone allowed a cupboard and a table to
  // pinch the route to a gap the player cannot pass.
  for (let k = 0; k < doorFrames.length; k++) {
    const [c, vd] = doorFrames[k];
    for (const room of [rooms[k], rooms[k + 1]]) {
      if (!room) continue;
      const uc = (room[0] + room[1]) / 2;
      const vc = (vMin + vMax) / 2;
      // Straight there; or, where an L-shaped house's corner is in the way, across from the doorway and then along.
      const bend = c + Math.sign(uc - c) * 0.7;
      const inside = (u0: number, v0: number, u1: number, v1: number, gap: number) =>
        [0.25, 0.5, 0.75, 1].every((t) => {
          const [x, z] = toWorld(fr, u0 + (u1 - u0) * t, v0 + (v1 - v0) * t);
          return pointInRing(x, z, plan.inner) && distanceToRing(x, z, plan.inner) >= gap;
        });
      // (The way round need only stay in the house: the room's middle can be close to the inner corner's wall.)
      if (!inside(c, vd, uc, vc, 0.35) && inside(bend, vd, bend, vc, 0.1) && inside(bend, vc, uc, vc, 0.1)) {
        const disc = (u: number, v: number) => keepOut.push({ u, v, r: 0.85 });
        const [n, m] = [Math.ceil(Math.abs(vc - vd)), Math.ceil(Math.abs(uc - bend))];
        for (let i = 0; i <= n; i++) disc(bend, vd + ((vc - vd) * i) / Math.max(1, n));
        for (let i = 1; i <= m; i++) disc(bend + ((uc - bend) * i) / m, vc);
        continue;
      }
      for (let t = 0.25; t <= 1; t += 0.25) keepOut.push({ u: c + (uc - c) * t, v: vd + (vc - vd) * t, r: 0.85 });
    }
  }
  for (const [a, b] of rooms) keepOut.push({ u: (a + b) / 2, v: (vMin + vMax) / 2, r: 0.55 });
  plan.rooms = [doorIn, ...rooms.map(([a, b]): P2 => toWorld(fr, (a + b) / 2, (vMin + vMax) / 2)).filter(([x, z]) => pointInRing(x, z, plan.inner))];

  // Off a corridor: a door into each room through the corridor wall, near the back of a classroom (the board is at
  // its u-min end), else in the middle.
  if (cor) {
    const s = plan.shell;
    const i = plan.side;
    const j = (i + 2) % s.length;
    const len = Math.hypot(s[j] - s[i], s[j + 1] - s[i + 1]);
    const [tx, tz] = [(s[j] - s[i]) / len, (s[j + 1] - s[i + 1]) / len];
    const w = role === 'classrooms' ? CORRIDOR.roomDoor.classroom : CORRIDOR.roomDoor.room;
    const vWall = front > 0 ? vMax : vMin; // the wall's inside face
    for (const [a, b] of rooms) {
      const uc = role === 'classrooms' && b - a >= w + 2.4 ? b - 0.9 - w / 2 : (a + b) / 2;
      const [x, z] = toWorld(fr, uc, vWall);
      const t = (x - s[i]) * tx + (z - s[i + 1]) * tz;
      if (t - w / 2 < 0.35 || t + w / 2 > len - 0.35) continue;
      plan.openings.push([t - w / 2, t + w / 2]);
      keepOut.push({ u: uc, v: vWall - front * 0.8, r: 1.0 });
    }
  }

  const doorRoom = rooms.findIndex(([a, b]) => {
    const u = toFrame(fr, doorIn[0], doorIn[1])[0];
    return u >= a && u <= b;
  });
  const placer = new Placer(plan, fr, keepOut, rand);
  rooms.forEach(([a, b], k) => {
    const room = { u0: a, u1: b, v0: vMin, v1: vMax };
    if (role === 'bank' && k === doorRoom) bankHall(plan, fr, room, doorF[1] > (vMin + vMax) / 2 ? 1 : -1, BANK_ACCENT[f.facade ?? ''] ?? 0x2f5d8c);
    else if (role === 'bank') for (const t of [OFFICE_DESK, CUPBOARD, OFFICE_DESK]) placer.place(room, t);
    else if (role === 'classrooms') placer.classroom(room, front < 0);
    else if (role === 'prayer') placer.rug(room, 0x2e6b4f);
    else if (role === 'dining') for (let n = 0; n < 4; n++) placer.place(room, DINING);
    else if (role === 'offices') for (const t of [OFFICE_DESK, OFFICE_DESK, CUPBOARD, OFFICE_DESK]) placer.place(room, t);
    else if (level === 'none') return; // a home away from the road: rooms and doorways, nothing in them
    else if (role === 'bedrooms' || k !== doorRoom || rooms.length === 1) {
      for (const t of some(rooms.length === 1 ? [SOFA, BED, TV, CUPBOARD] : [BED, WARDROBE, DESK], level)) placer.place(room, t);
      placer.rug(room, FABRIC[(f.id + k) % FABRIC.length]);
    } else {
      for (const t of some([SOFA, TV, DINING, CUPBOARD], level)) placer.place(room, t);
      placer.rug(room, FABRIC[(f.id + k + 2) % FABRIC.length]);
    }
  });
}

/** A room's furniture as `level` allows: all of it, or only the first (the bed, or the sofa). */
const some = <T>(list: readonly T[], level: Furnishing): readonly T[] => (level === 'one' ? list.slice(0, 1) : list);

const pt = ([u, v]: P2) => ({ u, v });

/** [photo] GCB's yellow; [guess] Zenith's red: the banking hall's back wall and counter front. */
const BANK_ACCENT: Record<string, number> = { gcb: 0xf6b800, zenith: 0xd2232a };

/**
 * A banking hall: the tellers' counter across the back with a glass screen at each window, the bank's colour on the
 * wall behind it, a chair for each teller, and rows of chairs for the customers waiting, facing the counter (places to
 * sit). `front` is +1 when the door is on the hall's v-max side. [guess] the layout, as Ghanaian branches are.
 */
function bankHall(plan: InteriorPlan, fr: Frame, room: { u0: number; u1: number; v0: number; v1: number }, front: 1 | -1, accent: number): void {
  const back = front > 0 ? room.v0 : room.v1;
  const v = (d: number) => back + front * d; // d: out from the back wall
  const span = (d0: number, d1: number) => (front > 0 ? [v(d0), v(d1)] : [v(d1), v(d0)]) as [number, number];
  const box = (u0: number, u1: number, d0: number, d1: number, y: number, h: number, color: number, solid = false) => {
    const [v0, v1] = span(d0, d1);
    const b: FrameBox = { u0, u1, v0, v1, y, h, color, solid };
    plan.boxes.push(b);
    if (solid) plan.rings.push(boxRing(fr, b));
  };
  const C = INSIDE.ceiling - INSIDE.floor;
  const W = room.v1 - room.v0;
  if (W < 6 || room.u1 - room.u0 < 5) return;
  // the bank's colour on the back wall, and a white band over it
  box(room.u0 + 0.05, room.u1 - 0.05, 0, 0.03, 0, C - 0.4, accent);
  box(room.u0 + 0.05, room.u1 - 0.05, 0, 0.03, C - 0.4, 0.4, 0xf4f5f3);
  // the counter, leaving a way through for the staff at one end, and its screens
  const [c0, c1] = [room.u0 + 0.5, room.u1 - 1.3];
  const [d0, d1] = [2.1, 2.75];
  box(c0, c1, d0, d1, 0, 1.05, 0xf0efeb, true);
  box(c0 - 0.03, c1 + 0.03, d0 - 0.05, d1 + 0.05, 1.05, 0.05, 0x5b5f66);
  box(c0, c1, d1, d1 + 0.02, 0.1, 0.8, accent);
  const windows = Math.max(1, Math.floor((c1 - c0) / 1.7));
  const yawOf = (fx: number, fz: number) => Math.atan2(-fx, -fz);
  const [toFrontX, toFrontZ] = [-fr.uz * front, fr.ux * front]; // the world direction of +v times front
  for (let k = 0; k < windows; k++) {
    const u = c0 + ((k + 0.5) / windows) * (c1 - c0);
    box(u - 0.75, u + 0.75, d0 + 0.3, d0 + 0.32, 1.1, 0.85, 0xc9dde4); // the screen
    box(u + 0.73, u + 0.79, d0 + 0.2, d0 + 0.42, 1.1, 0.85, 0x5b5f66); // its post
    // the teller's chair behind, facing out over the counter
    const vt = v(1.25);
    plan.boxes.push({ u0: u - 0.23, u1: u + 0.23, v0: vt - 0.23, v1: vt + 0.23, y: 0, h: 0, color: 0x2b2f35, solid: false, geometry: 'chair', yaw: yawOf(toFrontX, toFrontZ) });
    plan.rings.push(boxRing(fr, { u0: u - 0.13, u1: u + 0.13, v0: vt - 0.13, v1: vt + 0.13 }));
    const [x, z] = toWorld(fr, u, vt);
    plan.seats.push({ x, z, y: 0.45 + LIFT, yaw: yawOf(toFrontX, toFrontZ) });
  }
  // customers' chairs in two rows facing the counter, an aisle down the middle
  const rows = W >= 10 ? [5.0, 6.1] : [4.6];
  const um = (room.u0 + room.u1) / 2;
  for (const d of rows) {
    for (let u = room.u0 + 1.2; u < room.u1 - 1.0; u += 0.62) {
      if (Math.abs(u - um) < 0.7) continue;
      const vv = v(d);
      plan.boxes.push({ u0: u - 0.23, u1: u + 0.23, v0: vv - 0.23, v1: vv + 0.23, y: 0, h: 0, color: 0x56606c, solid: false, geometry: 'chair', yaw: yawOf(-toFrontX, -toFrontZ) });
      plan.rings.push(boxRing(fr, { u0: u - 0.13, u1: u + 0.13, v0: vv - 0.13, v1: vv + 0.13 }));
      const [x, z] = toWorld(fr, u, vv);
      plan.seats.push({ x, z, y: 0.45 + LIFT, yaw: yawOf(-toFrontX, -toFrontZ) });
    }
  }
}

/** A piece of furniture with its back to a wall: `w` along the wall, `d` out into the room (clear space included). */
interface Template {
  w: number;
  d: number;
  parts: {
    a0: number; a1: number; o0: number; o1: number; y: number; h: number;
    color: number | 'fabric' | 'bedding' | 'wood' | 'chair'; solid?: boolean; chair?: 'out' | 'in' | 'left' | 'right';
    /** The real model drawn in this box's place, facing out of the wall; `modelH` if it stands higher than the box. */
    model?: PropName; modelH?: number;
    /** Part of what another part's model already shows: drawn only when there are no models. */
    covered?: boolean;
  }[];
  /** Places to sit, in the template's own coordinates, facing out of the wall, into it, or along it. */
  seats?: { a: number; o: number; y: number; face: 'out' | 'in' | 'left' | 'right' }[];
}

const SOFA: Template = {
  w: 1.9, d: 1.85, // 0.85 deep plus a clear metre in front to get up into
  parts: [
    { a0: 0, a1: 1.9, o0: 0, o1: 0.85, y: 0, h: 0.42, color: 'fabric', solid: true, model: 'sofa', modelH: 0.8 },
    { a0: 0, a1: 1.9, o0: 0, o1: 0.2, y: 0.42, h: 0.45, color: 'fabric', covered: true },
    { a0: 0, a1: 0.15, o0: 0.2, o1: 0.85, y: 0.42, h: 0.2, color: 'fabric', covered: true },
    { a0: 1.75, a1: 1.9, o0: 0.2, o1: 0.85, y: 0.42, h: 0.2, color: 'fabric', covered: true },
  ],
  seats: [{ a: 0.55, o: 0.5, y: 0.45, face: 'out' }, { a: 1.35, o: 0.5, y: 0.45, face: 'out' }],
};
const TV: Template = {
  w: 1.3, d: 0.9,
  parts: [
    { a0: 0, a1: 1.3, o0: 0, o1: 0.5, y: 0, h: 0.6, color: 'wood', solid: true, model: 'counter' },
    { a0: 0.38, a1: 0.92, o0: 0.02, o1: 0.48, y: 0.6, h: 0.55, color: 0x111111, model: 'tv' },
  ],
};
const DINING: Template = {
  w: 4.0, d: 1.4, // room behind each chair to get up
  parts: [
    { a0: 1.55, a1: 2.45, o0: 0.05, o1: 0.95, y: 0, h: 0.75, color: 'wood', solid: true, model: 'table' },
    { a0: 0.92, a1: 1.38, o0: 0.28, o1: 0.72, y: 0, h: 0, color: 'chair', chair: 'right' },
    { a0: 2.62, a1: 3.08, o0: 0.28, o1: 0.72, y: 0, h: 0, color: 'chair', chair: 'left' },
  ],
  seats: [{ a: 1.15, o: 0.5, y: 0.45, face: 'right' }, { a: 2.85, o: 0.5, y: 0.45, face: 'left' }],
};
const CUPBOARD: Template = { w: 1.2, d: 1.1, parts: [{ a0: 0, a1: 1.2, o0: 0, o1: 0.5, y: 0, h: 1.18, color: 'wood', solid: true, model: 'cupboard' }] };
const WARDROBE: Template = { w: 1.3, d: 1.2, parts: [{ a0: 0, a1: 1.3, o0: 0, o1: 0.6, y: 0, h: 2.0, color: 'wood', solid: true, model: 'wardrobe' }] };
const BED: Template = {
  w: 1.5, d: 3.0, // a metre clear at the foot, where you sit and get up
  parts: [
    { a0: 0, a1: 1.5, o0: 0, o1: 2.05, y: 0, h: 0.32, color: 'wood', solid: true, model: 'bed', modelH: 1.0 },
    { a0: 0.05, a1: 1.45, o0: 0.08, o1: 2.0, y: 0.32, h: 0.2, color: 'bedding', covered: true },
    { a0: 0.2, a1: 1.3, o0: 0.12, o1: 0.48, y: 0.52, h: 0.1, color: 0xf4f1ea, covered: true },
    { a0: 0, a1: 1.5, o0: 0, o1: 0.07, y: 0, h: 1.0, color: 'wood', covered: true },
  ],
  seats: [{ a: 0.75, o: 1.85, y: 0.5, face: 'out' }], // on the foot of the bed
};
const DESK: Template = {
  w: 1.1, d: 2.1,
  parts: [
    { a0: 0, a1: 1.1, o0: 0, o1: 0.55, y: 0, h: 0.75, color: 'wood', solid: true, model: 'table' },
    { a0: 0.32, a1: 0.78, o0: 0.72, o1: 1.18, y: 0, h: 0, color: 'chair', chair: 'in' },
  ],
  seats: [{ a: 0.55, o: 0.95, y: 0.45, face: 'in' }],
};
const OFFICE_DESK: Template = {
  w: 1.4, d: 2.25,
  parts: [
    { a0: 0, a1: 1.4, o0: 0, o1: 0.7, y: 0, h: 0.75, color: 'wood', solid: true, model: 'table' },
    { a0: 0.25, a1: 0.75, o0: 0.04, o1: 0.22, y: 0.75, h: 0.42, color: 0x1a1a1a, model: 'monitor' },
    { a0: 0.47, a1: 0.93, o0: 0.87, o1: 1.33, y: 0, h: 0, color: 'chair', chair: 'in' },
  ],
  seats: [{ a: 0.7, o: 1.1, y: 0.45, face: 'in' }],
};

/** Puts furniture against the walls of a room wherever it fits, clear of doors, doorways and other pieces. */
class Placer {
  private readonly taken: { u0: number; u1: number; v0: number; v1: number }[] = [];
  private readonly plan: InteriorPlan;
  private readonly fr: Frame;
  private readonly keepOut: readonly { u: number; v: number; r: number }[];
  private readonly rand: () => number;

  constructor(plan: InteriorPlan, fr: Frame, keepOut: readonly { u: number; v: number; r: number }[], rand: () => number) {
    this.plan = plan;
    this.fr = fr;
    this.keepOut = keepOut;
    this.rand = rand;
  }

  /** Is the frame rectangle inside the room, inside the walls, off the keep-out discs and the pieces placed so far? */
  fits(b: { u0: number; u1: number; v0: number; v1: number }, room: { u0: number; u1: number; v0: number; v1: number }): boolean {
    if (b.u0 < room.u0 + 0.02 || b.u1 > room.u1 - 0.02 || b.v0 < room.v0 + 0.02 || b.v1 > room.v1 - 0.02) return false;
    for (const [u, v] of [[b.u0, b.v0], [b.u1, b.v0], [b.u1, b.v1], [b.u0, b.v1], [(b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2]]) {
      const [x, z] = toWorld(this.fr, u, v);
      if (!pointInRing(x, z, this.plan.inner) || distanceToRing(x, z, this.plan.inner) < 0.02) return false;
    }
    for (const k of this.keepOut) {
      const du = Math.max(b.u0 - k.u, 0, k.u - b.u1);
      const dv = Math.max(b.v0 - k.v, 0, k.v - b.v1);
      if (Math.hypot(du, dv) < k.r) return false;
    }
    return !this.taken.some((o) => o.u0 < b.u1 + 0.1 && o.u1 > b.u0 - 0.1 && o.v0 < b.v1 + 0.1 && o.v1 > b.v0 - 0.1);
  }

  /** Tries the template along each wall of the room in turn (in a shuffled order) and keeps the first spot that fits. */
  place(room: { u0: number; u1: number; v0: number; v1: number }, t: Template): boolean {
    // Furniture stands 3 cm off the walls: fits() turns down anything closer than 2 cm to the room's edge.
    const g = 0.03;
    const off = { u0: room.u0 + g, u1: room.u1 - g, v0: room.v0 + g, v1: room.v1 - g };
    const walls = [0, 1, 2, 3].sort(() => this.rand() - 0.5);
    for (const wall of walls) {
      const along = wall < 2 ? off.v1 - off.v0 : off.u1 - off.u0;
      const steps = Math.floor((along - t.w) / 0.3);
      const order = Array.from({ length: Math.max(0, steps + 1) }, (_, i) => i).sort(() => this.rand() - 0.5);
      for (const k of order) {
        const s = k * 0.3;
        const map = this.mapper(off, wall, s);
        const box = rectOf(map(0, 0), map(t.w, t.d));
        if (!this.fits(box, room)) continue;
        this.taken.push(box);
        this.put(t, map, wall);
        return true;
      }
    }
    return false;
  }

  /** (a, o) in a template against `wall` at `s` along it, to frame (u, v). Walls: 0 u-min, 1 u-max, 2 v-min, 3 v-max. */
  private mapper(room: { u0: number; u1: number; v0: number; v1: number }, wall: number, s: number): (a: number, o: number) => P2 {
    switch (wall) {
      case 0: return (a, o) => [room.u0 + o, room.v0 + s + a];
      case 1: return (a, o) => [room.u1 - o, room.v1 - s - a];
      case 2: return (a, o) => [room.u1 - s - a, room.v0 + o];
      default: return (a, o) => [room.u0 + s + a, room.v1 - o];
    }
  }

  private put(t: Template, map: (a: number, o: number) => P2, wall: number): void {
    const fr = this.fr;
    // Directions in the world: out of the wall (o grows) and along it (a grows).
    const dir = (da: number, doo: number): P2 => {
      const [u0, v0] = map(0, 0);
      const [u1, v1] = map(da, doo);
      const [x0, z0] = toWorld(fr, u0, v0);
      const [x1, z1] = toWorld(fr, u1, v1);
      const len = Math.hypot(x1 - x0, z1 - z0);
      return [(x1 - x0) / len, (z1 - z0) / len];
    };
    const face = { out: dir(0, 1), in: dir(0, -1), right: dir(1, 0), left: dir(-1, 0) };
    const yawOf = ([fx, fz]: P2) => Math.atan2(-fx, -fz);
    const fabric = FABRIC[Math.floor(this.rand() * FABRIC.length)];
    const bedding = BEDDING[Math.floor(this.rand() * BEDDING.length)];
    for (const p of t.parts) {
      const b = rectOf(map(p.a0, p.o0), map(p.a1, p.o1));
      if (p.chair) {
        const [u, v] = [(b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2];
        const yaw = yawOf(face[p.chair]);
        this.plan.boxes.push({ ...b, y: 0, h: 0, color: CHAIRS[Math.floor(this.rand() * CHAIRS.length)], solid: false, geometry: 'chair', yaw });
        this.plan.rings.push(boxRing(fr, { u0: u - 0.13, u1: u + 0.13, v0: v - 0.13, v1: v + 0.13 }));
        continue;
      }
      const color = p.color === 'fabric' ? fabric : p.color === 'bedding' ? bedding : p.color === 'wood' ? WOOD : (p.color as number);
      // The model faces out of the wall, its width along it (walls 0 and 1 run along v).
      const model = p.model && { name: p.model, yaw: yawOf(face.out), along: wall < 2 ? 'v' as const : 'u' as const, h: p.modelH };
      this.plan.boxes.push({ ...b, y: p.y, h: p.h, color, solid: !!p.solid, model, covered: p.covered });
      if (p.solid) this.plan.rings.push(boxRing(fr, b));
    }
    for (const s of t.seats ?? []) {
      const [x, z] = toWorld(fr, ...map(s.a, s.o));
      this.plan.seats.push({ x, z, y: s.y + LIFT, yaw: yawOf(face[s.face]) });
    }
  }

  /** A rug in the middle of the room (walkable). */
  rug(room: { u0: number; u1: number; v0: number; v1: number }, color: number): void {
    const [cu, cv] = [(room.u0 + room.u1) / 2, (room.v0 + room.v1) / 2];
    const [hu, hv] = [Math.min(1.3, (room.u1 - room.u0) / 2 - 0.6), Math.min(1.0, (room.v1 - room.v0) / 2 - 0.6)];
    if (hu < 0.5 || hv < 0.4) return;
    const b = { u0: cu - hu, u1: cu + hu, v0: cv - hv, v1: cv + hv };
    for (const [u, v] of [[b.u0, b.v0], [b.u1, b.v1], [b.u0, b.v1], [b.u1, b.v0]]) if (!pointInRing(...toWorld(this.fr, u, v), this.plan.inner)) return;
    this.plan.boxes.push({ ...b, y: 0, h: 0.012, color, solid: false });
  }

  /**
   * A lecture room: a board on the room's u-min wall, the lecturer's table in front of it, and rows of long desks
   * with a bench behind each, facing the board. An aisle runs down the v-max side; each row is cut short wherever
   * it would block a door or doorway. Students sit along the benches, 0.65 m apart.
   */
  classroom(room: { u0: number; u1: number; v0: number; v1: number }, aisleLow = false): void {
    const fr = this.fr;
    const cv = (room.v0 + room.v1) / 2;
    const boardW = Math.min(3, room.v1 - room.v0 - 1);
    if (boardW > 1) this.plan.boxes.push({ u0: room.u0, u1: room.u0 + 0.04, v0: cv - boardW / 2, v1: cv + boardW / 2, y: 0.9, h: 1.2, color: 0x2f5d46, solid: false });
    // The lecturer's table, with a walkway either side of it: 1.0 m to the board, 1.25 m to the front row, so a
    // doorway at the board end of the room opens onto a strip across the front rather than a dead end.
    const teacher = { u0: room.u0 + 1.0, u1: room.u0 + 1.6, v0: cv - 0.7, v1: cv + 0.7 };
    const yaw = Math.atan2(fr.ux, fr.uz); // facing -u, the board
    if (this.fits(teacher, room)) this.solidBox(teacher, 0.76, WOOD, { name: 'table', yaw, along: 'v' });
    const AISLE = 1.4;
    for (let u = room.u0 + 3.1; u + 1.8 < room.u1; u += 2.1) {
      // The longest stretch of this row that fits: desk, bench, room behind the bench to stand up (0.75 m behind,
      // 0.35 either way), and the aisle past its v-max end. The aisle is part of the fit, so where the room
      // narrows (a notch in the outline) the row gets shorter rather than walling off the room beyond it.
      // The aisle is on the side with the doors: v-max, or v-min (`aisleLow`) when a corridor runs along that side.
      let [vs, ve] = aisleLow ? [room.v0 + AISLE, room.v1 - 0.1] : [room.v0 + 0.1, room.v1 - AISLE];
      const row = (a = vs, b = ve) => (aisleLow ? { u0: u - 0.25, u1: u + 1.75, v0: a - AISLE + 0.05, v1: b } : { u0: u - 0.25, u1: u + 1.75, v0: a, v1: b + AISLE - 0.05 });
      while (ve - vs >= 1.3 && !this.fits(row(), room)) {
        if (this.fits(row(vs + 0.5), room)) vs += 0.5;
        else if (this.fits(row(vs, ve - 0.5), room)) ve -= 0.5;
        else [vs, ve] = [vs + 0.25, ve - 0.25];
      }
      if (ve - vs < 1.3) continue;
      this.taken.push(row());
      this.solidBox({ u0: u - 0.25, u1: u + 0.25, v0: vs, v1: ve }, 0.74, 0x9a7b55, { name: 'table', yaw, along: 'v' }); // desk
      this.solidBox({ u0: u + 0.42, u1: u + 0.72, v0: vs, v1: ve }, 0.44, 0x7a5c3e, { name: 'bench', yaw, along: 'v' }); // bench
      for (let v = vs + 0.35; v <= ve - 0.3; v += 0.65) {
        const [x, z] = toWorld(fr, u + 0.57, v);
        this.plan.seats.push({ x, z, y: 0.44 + LIFT, yaw });
      }
    }
  }

  private solidBox(b: { u0: number; u1: number; v0: number; v1: number }, h: number, color: number, model?: FrameBox['model']): void {
    this.taken.push(b);
    this.plan.boxes.push({ ...b, y: 0, h, color, solid: true, model });
    this.plan.rings.push(boxRing(this.fr, b));
  }
}

const rectOf = ([ua, va]: P2, [ub, vb]: P2) => ({ u0: Math.min(ua, ub), u1: Math.max(ua, ub), v0: Math.min(va, vb), v1: Math.max(va, vb) });

/**
 * Adds the inside of one building to `batch`: the inside faces of its walls (painted windows where the outside
 * has them, on the ground floor), the door's reveals and an open door leaf, the floor and the ceiling, the
 * partitions and the furniture.
 */
export function drawInterior(
  plan: InteriorPlan, f: Footprint, batch: StaticBatch, props?: RealProps,
  /** Told where each window is on the inside: the middle of its foot on the wall, and the way into the room. */
  windowAt?: (x: number, y: number, z: number, nx: number, nz: number) => void,
): void {
  const T = INSIDE.wall;
  const C = INSIDE.ceiling;
  const Fy = INSIDE.floor;
  const r = plan.shell;
  const inner = plan.inner;
  const paint = (f.campus ? CAMPUS_PAINT : PAINT)[f.id % (f.campus ? CAMPUS_PAINT.length : PAINT.length)];
  const floor = f.campus ? CAMPUS_FLOOR : FLOORS[f.id % FLOORS.length];
  const H = Fy + INSIDE.door.height;
  const quad = (p: number[][], n: [number, number, number], color: number) => {
    // Wind the quad so its face points along n, then two triangles.
    const [a, b, c] = p;
    const cross = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
    const q = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] >= 0 ? p : [p[0], p[3], p[2], p[1]];
    batch.triangles([...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]], color, n[1] < -0.5 ? LIT_UP : undefined);
  };
  const wallQuad = (ax: number, az: number, bx: number, bz: number, y0: number, y1: number, n: [number, number, number], color: number) =>
    quad([[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], n, color);

  for (let i = 0; i < inner.length; i += 2) {
    const j = (i + 2) % inner.length;
    const [ax, az, bx, bz] = [inner[i], inner[i + 1], inner[j], inner[j + 1]];
    const [onx, onz] = normalOf(r, i);
    const n: [number, number, number] = [-onx, 0, -onz]; // into the room
    if (i === plan.side) {
      // The wall with the openings: the stretches between them, then over and round each one. A modern building's
      // shopfront is glass (modern.ts), so the inside face is left off where it is.
      const len = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
      const [tx, tz] = [(r[j] - r[i]) / len, (r[j + 1] - r[i + 1]) / len];
      const outAt = (t: number) => [r[i] + tx * t, r[i + 1] + tz * t];
      const inAt = (t: number) => [r[i] + tx * t - onx * T, r[i + 1] + tz * t - onz * T];
      const glass = f.glass ?? [];
      for (const [p0, p1] of solidPieces([...plan.openings, ...glass].sort((x, y) => x[0] - y[0]), len)) {
        const a = p0 === 0 ? [ax, az] : inAt(p0);
        const b = p1 === len ? [bx, bz] : inAt(p1);
        wallQuad(a[0], a[1], b[0], b[1], Fy, C, n, paint);
      }
      for (const [o0, o1] of plan.openings) {
        const [q0, q1, d0, d1] = [outAt(o0), outAt(o1), inAt(o0), inAt(o1)];
        if (f.facade) continue; // glass doors and transom (modern.ts)
        wallQuad(d0[0], d0[1], d1[0], d1[1], H, C, n, paint);
        // Reveals: the two jambs and the underside of the lintel, in the outside wall's thickness; the threshold.
        quad([[q0[0], Fy, q0[1]], [d0[0], Fy, d0[1]], [d0[0], H, d0[1]], [q0[0], H, q0[1]]], [tx, 0, tz], paint);
        quad([[q1[0], Fy, q1[1]], [d1[0], Fy, d1[1]], [d1[0], H, d1[1]], [q1[0], H, q1[1]]], [-tx, 0, -tz], paint);
        quad([[q0[0], H, q0[1]], [q1[0], H, q1[1]], [d1[0], H, d1[1]], [d0[0], H, d0[1]]], [0, -1, 0], paint);
        quad([[q0[0], Fy, q0[1]], [q1[0], Fy, q1[1]], [d1[0], Fy, d1[1]], [d0[0], Fy, d0[1]]], [0, 1, 0], floor);
        // The door stands open, folded back against the inside wall (two leaves on a double door). Off a corridor
        // the doorways stand open: a leaf folded back could reach through the partition next to it.
        if (plan.corridor) continue;
        const w = o1 - o0;
        const leaves = f.campus ? [[d0, -1, w / 2], [d1, 1, w / 2]] : [[d0, -1, w]];
        for (const [p, sgn, lw] of leaves as [number[], number, number][]) {
          const [ex, ez] = [p[0] + sgn * tx * (lw / 2 + 0.03) - onx * 0.04, p[1] + sgn * tz * (lw / 2 + 0.03) - onz * 0.04];
          batch.placed(UNIT_BOX, { x: ex, z: ez, y: Fy, rotY: alongYaw(tx, tz), scale: [lw, INSIDE.door.height - 0.05, 0.04] }, 0x5a3d2a);
        }
      }
    } else {
      wallQuad(ax, az, bx, bz, Fy, C, n, paint);
    }
    // Painted windows on the inside, where the outside has them on the ground floor: daylight colour.
    const len = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
    const count = Math.floor((len - 1.2) / 3);
    const ilen = Math.hypot(bx - ax, bz - az);
    for (let k = 0; k < count; k++) {
      const t = ((k + 0.5) / count) * ilen;
      if (i === plan.side && plan.openings.some(([o0, o1]) => t + 0.6 > o0 - 0.4 && t - 0.6 < o1 + 0.4)) continue;
      if (i === plan.side && f.facade) continue; // the shopfront: the windows are its glass
      const [tx, tz] = [(bx - ax) / ilen, (bz - az) / ilen];
      const [cx, cz] = [ax + tx * t - onx * 0.02, az + tz * t - onz * 0.02];
      wallQuad(cx - tx * 0.6, cz - tz * 0.6, cx + tx * 0.6, cz + tz * 0.6, WINDOW.sill, WINDOW.sill + WINDOW.height, n, 0xcfe1ec);
      windowAt?.(ax + tx * t, WINDOW.sill, az + tz * t, n[0], n[2]);
    }
  }
  // Floor and ceiling over the inside outline.
  const contour: THREE.Vector2[] = [];
  for (let i = 0; i < inner.length; i += 2) contour.push(new THREE.Vector2(inner[i], inner[i + 1]));
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
    const p = [a, b, c].map((k) => contour[k]);
    quadTri(batch, p, Fy, [0, 1, 0], floor);
    quadTri(batch, p, C, [0, -1, 0], CEILING, LIT_UP);
  }
  // Partitions and furniture.
  // Plastic chairs are the real model (realProps.ts) when there is somewhere to put it, else the simple shape.
  const chair = plasticChairGeometry();
  const fr = plan.frame;
  if (!fr) return;
  const yaw = alongYaw(fr.ux, fr.uz);
  for (const b of plan.boxes) {
    const [x, z] = toWorld(fr, (b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2);
    if (b.covered && props) continue;
    if (b.model && props) {
      const { name, yaw: faces, along } = b.model;
      const [du, dv] = [b.u1 - b.u0, b.v1 - b.v0];
      props.fill(name, { x, z, y: Fy + b.y, rotY: faces, w: along === 'u' ? du : dv, h: b.model.h ?? b.h, d: along === 'u' ? dv : du });
    } else if (b.geometry === 'chair' && props) props.add('chair', { x, z, y: Fy, rotY: b.yaw ?? 0, tint: b.color });
    else if (b.geometry === 'chair') batch.placed(chair, { x, z, y: Fy, rotY: b.yaw ?? 0 }, b.color);
    else batch.placed(UNIT_BOX, { x, z, y: Fy + b.y, rotY: yaw, scale: [b.u1 - b.u0, Math.max(b.h, 0.005), b.v1 - b.v0] }, b.color);
  }
}

function quadTri(batch: StaticBatch, p: THREE.Vector2[], y: number, n: [number, number, number], color: number, litAs?: [number, number, number]): void {
  const [a, b, c] = p.map((v) => [v.x, y, v.y]);
  const cross = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); // y part of (b - a) × (c - a)
  const tri = cross * n[1] >= 0 ? [a, b, c] : [a, c, b];
  batch.triangles(tri.flat(), color, litAs);
}

/** Ceilings and lintel soffits face down but are lit as if facing up, so they read as white, not earth-brown. */
const LIT_UP: [number, number, number] = [0, 1, 0];

/** Answers "am I inside a building, and how high is its ceiling?" quickly, from a grid of outlines. */
export class Indoors {
  private readonly cells = new Map<number, number[]>();
  private readonly spaces: readonly { ring: readonly number[]; floor: number; ceiling: number }[];
  private readonly cell: number;

  constructor(spaces: readonly { ring: readonly number[]; floor: number; ceiling: number }[], cell = 16) {
    this.spaces = spaces;
    this.cell = cell;
    spaces.forEach((s, k) => {
      let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (let i = 0; i < s.ring.length; i += 2) [x0, x1, z0, z1] = [Math.min(x0, s.ring[i]), Math.max(x1, s.ring[i]), Math.min(z0, s.ring[i + 1]), Math.max(z1, s.ring[i + 1])];
      for (let ix = Math.floor(x0 / cell); ix <= Math.floor(x1 / cell); ix++) {
        for (let iz = Math.floor(z0 / cell); iz <= Math.floor(z1 / cell); iz++) {
          const key = (ix + 32768) * 65536 + (iz + 32768);
          const list = this.cells.get(key);
          if (list) list.push(k);
          else this.cells.set(key, [k]);
        }
      }
    });
  }

  at(x: number, z: number): { floor: number; ceiling: number } | null {
    const key = (Math.floor(x / this.cell) + 32768) * 65536 + (Math.floor(z / this.cell) + 32768);
    for (const k of this.cells.get(key) ?? []) {
      const s = this.spaces[k];
      if (pointInRing(x, z, s.ring)) return { floor: s.floor, ceiling: s.ceiling };
    }
    return null;
  }
}
