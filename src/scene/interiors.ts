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
import type { Footprint } from './footprints.ts';
import { seeded, type Seat } from './kit.ts';
import { alongYaw, plasticChairGeometry, type StaticBatch, UNIT_BOX } from './props.ts';
import type { RealProps } from './realProps.ts';

/** [guess] sizes inside. */
export const INSIDE = {
  wall: 0.2, // rendered block wall, outside face to inside face
  floor: 0.05,
  ceiling: 3.0, // the ground floor's ceiling, in every building
  door: { town: 1.0, campus: 1.8, height: 2.2 },
  partition: 0.12,
  doorway: { width: 1.0, height: 2.1 }, // a little wider than a real 0.9 m opening, so the player doesn't snag
  /** Outlines smaller than this (m²) are sheds and stay solid. */
  minArea: 15,
};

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
  /** The outside of the walls (the OSM outline) and their inside. */
  outline: number[];
  inner: number[];
  /** The door: which side of the outline (index into it), its two ends on the outside line, and the way out. */
  side: number;
  door: { ax: number; az: number; bx: number; bz: number; nx: number; nz: number; width: number };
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
 * says how far a point is from the nearest road, for putting the door on the street side.
 */
export function planInterior(f: Footprint, others: readonly Ring[], nearRoad: (x: number, z: number) => number): InteriorPlan | null {
  const T = INSIDE.wall;
  const r = f.ring;
  const inner = insetRing(r, T);
  const width = f.campus ? INSIDE.door.campus : INSIDE.door.town;

  // The door: on the side nearest a road that is long enough, opens onto clear ground and into the room.
  let best: { i: number; score: number } | null = null;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    const len = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
    if (len < width + 1.4) continue;
    const [nx, nz] = normalOf(r, i);
    const [mx, mz] = [(r[i] + r[j]) / 2, (r[i + 1] + r[j + 1]) / 2];
    const out: P2 = [mx + nx * 1.0, mz + nz * 1.0];
    const into: P2 = [mx - nx * 1.0, mz - nz * 1.0];
    if (others.some((o) => pointInRing(out[0], out[1], o) || distanceToRing(out[0], out[1], o) < 0.6)) continue;
    if (!pointInRing(into[0], into[1], inner) || distanceToRing(into[0], into[1], inner) < 0.45) continue;
    const score = nearRoad(mx + nx * 2, mz + nz * 2);
    if (!best || score < best.score) best = { i, score };
  }
  if (!best) return null;
  const side = best.i;
  const j = (side + 2) % r.length;
  const [nx, nz] = normalOf(r, side);
  const len = Math.hypot(r[j] - r[side], r[j + 1] - r[side + 1]);
  const [tx, tz] = [(r[j] - r[side]) / len, (r[j + 1] - r[side + 1]) / len];
  const [t0, t1] = [len / 2 - width / 2, len / 2 + width / 2];
  const door = { ax: r[side] + tx * t0, az: r[side + 1] + tz * t0, bx: r[side] + tx * t1, bz: r[side + 1] + tz * t1, nx, nz, width };
  const doorMid: P2 = [(door.ax + door.bx) / 2, (door.az + door.bz) / 2];
  const doorIn: P2 = [doorMid[0] - nx * 1.0, doorMid[1] - nz * 1.0];

  // Collision and camera: every side of the outline as a wall strip, the door side in two pieces.
  const rings: number[][] = [];
  const occluders: { ring: number[]; top: number }[] = [];
  const P = (k: number): P2 => [r[k % r.length], r[(k + 1) % r.length]];
  const I = (k: number): P2 => [inner[k % inner.length], inner[(k + 1) % inner.length]];
  for (let i = 0; i < r.length; i += 2) {
    if (i === side) {
      const d0: P2 = [door.ax, door.az];
      const d1: P2 = [door.bx, door.bz];
      rings.push(quadRing(P(i), d0, [d0[0] - nx * T, d0[1] - nz * T], I(i)));
      rings.push(quadRing(d1, P(i + 2), I(i + 2), [d1[0] - nx * T, d1[1] - nz * T]));
    } else {
      rings.push(quadRing(P(i), P(i + 2), I(i + 2), I(i)));
    }
  }
  for (const ring of rings) occluders.push({ ring, top: f.top });

  const plan: InteriorPlan = {
    id: f.id,
    outline: [...r],
    inner,
    side,
    door,
    frame: null,
    boxes: [],
    seats: [],
    rings,
    occluders,
    rooms: [doorIn],
    doorways: [],
    apron: quadRing(
      [door.ax - tx * 0.3, door.az - tz * 0.3],
      [door.bx + tx * 0.3, door.bz + tz * 0.3],
      [door.bx + tx * 0.3 + nx * 1.6, door.bz + tz * 0.3 + nz * 1.6],
      [door.ax - tx * 0.3 + nx * 1.6, door.az - tz * 0.3 + nz * 1.6],
    ),
  };
  if (f.roofRect) furnish(plan, f, doorIn);
  return plan;
}

type Role = 'house' | 'bedrooms' | 'classrooms' | 'offices' | 'dining' | 'prayer';

function roleOf(f: Footprint): Role {
  const name = f.name ?? '';
  if (/mosque|chapel|church|ministry/i.test(name)) return 'prayer';
  if (/hall|dormitor|hostel|annex/i.test(name) || f.kind === 'dormitory') return 'bedrooms';
  if (/bank|office|loan|clinic|library|reading/i.test(name)) return 'offices';
  if (/kitchen|canteen|jcr/i.test(name)) return 'dining';
  return f.campus ? 'classrooms' : 'house';
}

/** Partitions with doorways along the building's length, then furniture in each room. */
function furnish(plan: InteriorPlan, f: Footprint, doorIn: P2): void {
  const rr = f.roofRect!;
  const fr: Frame = { cx: rr.cx, cz: rr.cz, ux: rr.ux, uz: rr.uz };
  plan.frame = fr;
  const rand = seeded(f.id % 100000);
  const T = INSIDE.wall;
  const Pw = INSIDE.partition / 2;
  const role = roleOf(f);
  const paint = (f.campus ? CAMPUS_PAINT : PAINT)[f.id % (f.campus ? CAMPUS_PAINT.length : PAINT.length)];
  const [uMin, uMax] = [-rr.halfL + T, rr.halfL - T];
  const [vMin, vMax] = [-rr.halfW + T, rr.halfW - T];
  const L = uMax - uMin;
  const W = vMax - vMin;
  const doorF = toFrame(fr, (plan.door.ax + plan.door.bx) / 2, (plan.door.az + plan.door.bz) / 2);
  const alongU = Math.abs(plan.door.nx * fr.ux + plan.door.nz * fr.uz) < 0.5; // door in a long side

  // How many rooms: houses split every 4–5 m, campus blocks into rooms of about 8 m when narrow enough.
  let parts = 0;
  if (role === 'house' || role === 'bedrooms' || role === 'offices') parts = L >= 11 ? 2 : L >= 6 ? 1 : 0;
  else if (role === 'classrooms' && W <= 14) parts = Math.min(5, Math.max(0, Math.round(L / 8) - 1));
  const cuts: number[] = [];
  for (let k = 1; k <= parts; k++) {
    let c = uMin + (L * k) / (parts + 1);
    if (alongU && Math.abs(c - doorF[0]) < plan.door.width / 2 + 0.75) c = doorF[0] + Math.sign(c - doorF[0] || 1) * (plan.door.width / 2 + 0.75);
    const prev = cuts.length ? cuts[cuts.length - 1] : uMin;
    if (c - prev < 2.4 || uMax - c < 2.4) continue;
    cuts.push(c);
  }
  // Each partition spans the inside wall to wall where it crosses, with a doorway near one end.
  const doorways: P2[] = [];
  const keepOut: { u: number; v: number; r: number }[] = [{ ...pt(toFrame(fr, doorIn[0], doorIn[1])), r: 1.25 }];
  const rooms: [number, number][] = [];
  let from = uMin;
  cuts.forEach((c, k) => {
    const spans = crossings(fr, plan.inner, c);
    const span = spans.sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
    if (!span || span[1] - span[0] < 1.8) return;
    const [va, vb] = span;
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
    const box = (v0: number, v1: number, y: number, h: number): FrameBox => ({ u0: c - Pw, u1: c + Pw, v0, v1, y, h, color: paint, solid: y === 0 });
    plan.boxes.push(box(va, vd - dw / 2, 0, INSIDE.ceiling), box(vd + dw / 2, vb, 0, INSIDE.ceiling), box(vd - dw / 2, vd + dw / 2, INSIDE.doorway.height, INSIDE.ceiling - INSIDE.doorway.height));
    for (const b of plan.boxes.slice(-3, -1)) {
      const ring = boxRing(fr, b);
      plan.rings.push(ring);
      plan.occluders.push({ ring, top: INSIDE.ceiling });
    }
    doorways.push(toWorld(fr, c, vd));
    keepOut.push({ u: c - 0.7, v: vd, r: 0.85 }, { u: c + 0.7, v: vd, r: 0.85 });
    rooms.push([from, c - Pw]);
    from = c + Pw;
  });
  rooms.push([from, uMax]);
  plan.doorways = doorways;
  for (const [a, b] of rooms) keepOut.push({ u: (a + b) / 2, v: (vMin + vMax) / 2, r: 0.55 });
  plan.rooms = [doorIn, ...rooms.map(([a, b]): P2 => toWorld(fr, (a + b) / 2, (vMin + vMax) / 2)).filter(([x, z]) => pointInRing(x, z, plan.inner))];

  const doorRoom = rooms.findIndex(([a, b]) => {
    const u = toFrame(fr, doorIn[0], doorIn[1])[0];
    return u >= a && u <= b;
  });
  const placer = new Placer(plan, fr, keepOut, rand);
  rooms.forEach(([a, b], k) => {
    const room = { u0: a, u1: b, v0: vMin, v1: vMax };
    if (role === 'classrooms') classroom(placer, room);
    else if (role === 'prayer') placer.rug(room, 0x2e6b4f);
    else if (role === 'dining') for (let n = 0; n < 4; n++) placer.place(room, DINING);
    else if (role === 'offices') for (const t of [OFFICE_DESK, OFFICE_DESK, CUPBOARD, OFFICE_DESK]) placer.place(room, t);
    else if (role === 'bedrooms' || k !== doorRoom || rooms.length === 1) {
      for (const t of rooms.length === 1 ? [SOFA, BED, TV, CUPBOARD] : [BED, WARDROBE, DESK]) placer.place(room, t);
      placer.rug(room, FABRIC[(f.id + k) % FABRIC.length]);
    } else {
      for (const t of [SOFA, TV, DINING, CUPBOARD]) placer.place(room, t);
      placer.rug(room, FABRIC[(f.id + k + 2) % FABRIC.length]);
    }
  });
}

const pt = ([u, v]: P2) => ({ u, v });

/** A piece of furniture with its back to a wall: `w` along the wall, `d` out into the room (clear space included). */
interface Template {
  w: number;
  d: number;
  parts: { a0: number; a1: number; o0: number; o1: number; y: number; h: number; color: number | 'fabric' | 'bedding' | 'wood' | 'chair'; solid?: boolean; chair?: 'out' | 'in' | 'left' | 'right' }[];
  /** Places to sit, in the template's own coordinates, facing out of the wall, into it, or along it. */
  seats?: { a: number; o: number; y: number; face: 'out' | 'in' | 'left' | 'right' }[];
}

const SOFA: Template = {
  w: 1.9, d: 1.85, // 0.85 deep plus a clear metre in front to get up into
  parts: [
    { a0: 0, a1: 1.9, o0: 0, o1: 0.85, y: 0, h: 0.42, color: 'fabric', solid: true },
    { a0: 0, a1: 1.9, o0: 0, o1: 0.2, y: 0.42, h: 0.45, color: 'fabric' },
    { a0: 0, a1: 0.15, o0: 0.2, o1: 0.85, y: 0.42, h: 0.2, color: 'fabric' },
    { a0: 1.75, a1: 1.9, o0: 0.2, o1: 0.85, y: 0.42, h: 0.2, color: 'fabric' },
  ],
  seats: [{ a: 0.55, o: 0.5, y: 0.45, face: 'out' }, { a: 1.35, o: 0.5, y: 0.45, face: 'out' }],
};
const TV: Template = {
  w: 1.3, d: 0.9,
  parts: [
    { a0: 0, a1: 1.3, o0: 0, o1: 0.42, y: 0, h: 0.5, color: 'wood', solid: true },
    { a0: 0.15, a1: 1.15, o0: 0.15, o1: 0.21, y: 0.5, h: 0.6, color: 0x111111 },
  ],
};
const DINING: Template = {
  w: 4.0, d: 1.4, // room behind each chair to get up
  parts: [
    { a0: 1.55, a1: 2.45, o0: 0.05, o1: 0.95, y: 0, h: 0.75, color: 'wood', solid: true },
    { a0: 0.92, a1: 1.38, o0: 0.28, o1: 0.72, y: 0, h: 0, color: 'chair', chair: 'right' },
    { a0: 2.62, a1: 3.08, o0: 0.28, o1: 0.72, y: 0, h: 0, color: 'chair', chair: 'left' },
  ],
  seats: [{ a: 1.15, o: 0.5, y: 0.45, face: 'right' }, { a: 2.85, o: 0.5, y: 0.45, face: 'left' }],
};
const CUPBOARD: Template = { w: 1.2, d: 1.1, parts: [{ a0: 0, a1: 1.2, o0: 0, o1: 0.5, y: 0, h: 1.9, color: 'wood', solid: true }] };
const WARDROBE: Template = { w: 1.3, d: 1.2, parts: [{ a0: 0, a1: 1.3, o0: 0, o1: 0.6, y: 0, h: 2.0, color: 'wood', solid: true }] };
const BED: Template = {
  w: 1.5, d: 3.0, // a metre clear at the foot, where you sit and get up
  parts: [
    { a0: 0, a1: 1.5, o0: 0, o1: 2.05, y: 0, h: 0.32, color: 'wood', solid: true },
    { a0: 0.05, a1: 1.45, o0: 0.08, o1: 2.0, y: 0.32, h: 0.2, color: 'bedding' },
    { a0: 0.2, a1: 1.3, o0: 0.12, o1: 0.48, y: 0.52, h: 0.1, color: 0xf4f1ea },
    { a0: 0, a1: 1.5, o0: 0, o1: 0.07, y: 0, h: 1.0, color: 'wood' },
  ],
  seats: [{ a: 0.75, o: 1.85, y: 0.5, face: 'out' }], // on the foot of the bed
};
const DESK: Template = {
  w: 1.1, d: 2.1,
  parts: [
    { a0: 0, a1: 1.1, o0: 0, o1: 0.55, y: 0, h: 0.75, color: 'wood', solid: true },
    { a0: 0.32, a1: 0.78, o0: 0.72, o1: 1.18, y: 0, h: 0, color: 'chair', chair: 'in' },
  ],
  seats: [{ a: 0.55, o: 0.95, y: 0.45, face: 'in' }],
};
const OFFICE_DESK: Template = {
  w: 1.4, d: 2.25,
  parts: [
    { a0: 0, a1: 1.4, o0: 0, o1: 0.7, y: 0, h: 0.75, color: 'wood', solid: true },
    { a0: 0.25, a1: 0.75, o0: 0.08, o1: 0.14, y: 0.75, h: 0.38, color: 0x1a1a1a }, // a monitor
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
      this.plan.boxes.push({ ...b, y: p.y, h: p.h, color, solid: !!p.solid });
      if (p.solid) this.plan.rings.push(boxRing(fr, b));
    }
    for (const s of t.seats ?? []) {
      const [x, z] = toWorld(fr, ...map(s.a, s.o));
      this.plan.seats.push({ x, z, y: s.y, yaw: yawOf(face[s.face]) });
    }
    void wall;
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
  classroom(room: { u0: number; u1: number; v0: number; v1: number }): void {
    const fr = this.fr;
    const cv = (room.v0 + room.v1) / 2;
    const boardW = Math.min(3, room.v1 - room.v0 - 1);
    if (boardW > 1) this.plan.boxes.push({ u0: room.u0, u1: room.u0 + 0.04, v0: cv - boardW / 2, v1: cv + boardW / 2, y: 0.9, h: 1.2, color: 0x2f5d46, solid: false });
    // The lecturer's table, with a walkway either side of it: 1.0 m to the board, 1.25 m to the front row, so a
    // doorway at the board end of the room opens onto a strip across the front rather than a dead end.
    const teacher = { u0: room.u0 + 1.0, u1: room.u0 + 1.6, v0: cv - 0.7, v1: cv + 0.7 };
    if (this.fits(teacher, room)) this.solidBox(teacher, 0.76, WOOD);
    const yaw = Math.atan2(fr.ux, fr.uz); // facing -u, the board
    const AISLE = 1.4;
    for (let u = room.u0 + 3.1; u + 1.8 < room.u1; u += 2.1) {
      // The longest stretch of this row that fits: desk, bench, room behind the bench to stand up (0.75 m behind,
      // 0.35 either way), and the aisle past its v-max end. The aisle is part of the fit, so where the room
      // narrows (a notch in the outline) the row gets shorter rather than walling off the room beyond it.
      let [vs, ve] = [room.v0 + 0.1, room.v1 - AISLE];
      const row = (a = vs, b = ve) => ({ u0: u - 0.25, u1: u + 1.75, v0: a, v1: b + AISLE - 0.05 });
      while (ve - vs >= 1.3 && !this.fits(row(), room)) {
        if (this.fits(row(vs + 0.5), room)) vs += 0.5;
        else if (this.fits(row(vs, ve - 0.5), room)) ve -= 0.5;
        else [vs, ve] = [vs + 0.25, ve - 0.25];
      }
      if (ve - vs < 1.3) continue;
      this.taken.push(row());
      this.solidBox({ u0: u - 0.25, u1: u + 0.25, v0: vs, v1: ve }, 0.74, 0x9a7b55); // desk
      this.solidBox({ u0: u + 0.42, u1: u + 0.72, v0: vs, v1: ve }, 0.44, 0x7a5c3e); // bench
      for (let v = vs + 0.35; v <= ve - 0.3; v += 0.65) {
        const [x, z] = toWorld(fr, u + 0.57, v);
        this.plan.seats.push({ x, z, y: 0.44, yaw });
      }
    }
  }

  private solidBox(b: { u0: number; u1: number; v0: number; v1: number }, h: number, color: number): void {
    this.taken.push(b);
    this.plan.boxes.push({ ...b, y: 0, h, color, solid: true });
    this.plan.rings.push(boxRing(this.fr, b));
  }
}

function classroom(placer: Placer, room: { u0: number; u1: number; v0: number; v1: number }): void {
  placer.classroom(room);
}

const rectOf = ([ua, va]: P2, [ub, vb]: P2) => ({ u0: Math.min(ua, ub), u1: Math.max(ua, ub), v0: Math.min(va, vb), v1: Math.max(va, vb) });

/**
 * Adds the inside of one building to `batch`: the inside faces of its walls (painted windows where the outside
 * has them, on the ground floor), the door's reveals and an open door leaf, the floor and the ceiling, the
 * partitions and the furniture.
 */
export function drawInterior(plan: InteriorPlan, f: Footprint, batch: StaticBatch, props?: RealProps): void {
  const T = INSIDE.wall;
  const C = INSIDE.ceiling;
  const Fy = INSIDE.floor;
  const r = plan.outline;
  const inner = plan.inner;
  const paint = (f.campus ? CAMPUS_PAINT : PAINT)[f.id % (f.campus ? CAMPUS_PAINT.length : PAINT.length)];
  const floor = f.campus ? CAMPUS_FLOOR : FLOORS[f.id % FLOORS.length];
  const { door } = plan;
  const H = INSIDE.door.height;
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
      const d0 = [door.ax - door.nx * T, door.az - door.nz * T];
      const d1 = [door.bx - door.nx * T, door.bz - door.nz * T];
      wallQuad(ax, az, d0[0], d0[1], Fy, C, n, paint);
      wallQuad(d1[0], d1[1], bx, bz, Fy, C, n, paint);
      wallQuad(d0[0], d0[1], d1[0], d1[1], H, C, n, paint);
      // Reveals: the two jambs and the underside of the lintel, in the outside wall's thickness.
      const [tx, tz] = [(door.bx - door.ax) / door.width, (door.bz - door.az) / door.width];
      quad([[door.ax, Fy, door.az], [d0[0], Fy, d0[1]], [d0[0], H, d0[1]], [door.ax, H, door.az]], [tx, 0, tz], paint);
      quad([[door.bx, Fy, door.bz], [d1[0], Fy, d1[1]], [d1[0], H, d1[1]], [door.bx, H, door.bz]], [-tx, 0, -tz], paint);
      quad([[door.ax, H, door.az], [door.bx, H, door.bz], [d1[0], H, d1[1]], [d0[0], H, d0[1]]], [0, -1, 0], paint);
      quad([[door.ax, Fy, door.az], [door.bx, Fy, door.bz], [d1[0], Fy, d1[1]], [d0[0], Fy, d0[1]]], [0, 1, 0], floor); // threshold
      // The door stands open, folded back against the inside wall (two leaves on a double door).
      const leaves = f.campus ? [[d0, -1, door.width / 2], [d1, 1, door.width / 2]] : [[d0, -1, door.width]];
      for (const [p, sgn, w] of leaves as [number[], number, number][]) {
        const [ex, ez] = [p[0] + sgn * tx * (w / 2 + 0.03) - door.nx * 0.04, p[1] + sgn * tz * (w / 2 + 0.03) - door.nz * 0.04];
        batch.placed(UNIT_BOX, { x: ex, z: ez, y: Fy, rotY: alongYaw(tx, tz), scale: [w, H - 0.05, 0.04] }, 0x5a3d2a);
      }
    } else {
      wallQuad(ax, az, bx, bz, Fy, C, n, paint);
    }
    // Painted windows on the inside, where the outside has them on the ground floor: daylight colour.
    const len = Math.hypot(r[(i + 2) % r.length] - r[i], r[(i + 3) % r.length] - r[i + 1]);
    const count = Math.floor((len - 1.2) / 3);
    const ilen = Math.hypot(bx - ax, bz - az);
    for (let k = 0; k < count; k++) {
      const t = ((k + 0.5) / count) * ilen;
      if (i === plan.side && Math.abs(t - ilen / 2) < 1.8) continue;
      const [tx, tz] = [(bx - ax) / ilen, (bz - az) / ilen];
      const [cx, cz] = [ax + tx * t - onx * 0.02, az + tz * t - onz * 0.02];
      wallQuad(cx - tx * 0.6, cz - tz * 0.6, cx + tx * 0.6, cz + tz * 0.6, 0.95, 2.25, n, 0xcfe1ec);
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
    if (b.geometry === 'chair' && props) props.add('chair', { x, z, y: Fy, rotY: b.yaw ?? 0, tint: b.color });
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
