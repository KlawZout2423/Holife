// Potholes and speed ramps on Poly Road: what a Ho road feels like under a keke's wheels. Each is a shape in the
// ground's height (RoadBumps.at, added to WorldInfo.ground), so the keke's three wheels follow it (a pothole under one
// wheel jolts and tips it, a ramp lifts the nose then the back) and people walking over them step up and down.
//
// [guess] all of it: where they are, how many and how big. Ghanaian town roads commonly have tarmac speed ramps right
// across them where people cross (school and university gates, junctions), and potholes worn into the wheel tracks.
// Poly Road's own are not surveyed.
//
// A pothole is drawn as a patch of red laterite showing through broken tarmac, on top of the road (its dip can't be
// cut into the road's surface); its depth is kept shallow so a wheel doesn't sink far below what's drawn.
import * as THREE from 'three';
import { lambert, LAYER, seeded, single } from './kit.ts';
import { APPROACH, BOUNDS, type Point2 } from './layout.ts';
import { groundMaterial, pavementMaterial } from './nature.ts';

export interface Pothole {
  x: number;
  z: number;
  /** Radius, m. */
  r: number;
  /** Deepest in the middle, m. */
  depth: number;
}

export interface Ramp {
  /** The middle of the ramp, on the road's centreline. */
  x: number;
  z: number;
  /** Along the road (unit). */
  ux: number;
  uz: number;
  /** Half the road's width: the ramp runs right across it. */
  half: number;
  /** How long it is along the road, and how high in the middle, m. */
  length: number;
  height: number;
}

/** [guess] */
export const BUMPS = {
  /** Speed ramps on Poly Road: metres along it from the merge outside the gate (negative: back from Nogora Junction). */
  ramps: [12, -18],
  ramp: { length: 3.2, height: 0.08, stripe: 0.4 },
  /** A pothole every so often along Poly Road, in a wheel track, this likely at each place. */
  potholes: { every: 11, chance: 0.75, r: [0.3, 0.55] as const, depth: [0.025, 0.055] as const },
  /** Wheel tracks: how far either side of the centreline (lane middles ±1.9 m, wheels 0.55 either side of those). */
  tracks: [1.3, 2.4],
  /** None this close to a ramp, or to Nogora Junction's middle. */
  clear: 5,
};

/** How far below the road a pothole is, `d` m from its middle. Smooth all the way in from its edge. */
export function potholeDip(d: number, r: number, depth: number): number {
  if (d >= r) return 0;
  const q = 1 - (d / r) ** 2;
  return -depth * q * q;
}

/** How far above the road a ramp is, `u` m along the road from its middle. Smooth onto the road at both ends. */
export function rampRise(u: number, length: number, height: number): number {
  if (Math.abs(u) >= length / 2) return 0;
  const c = Math.cos((Math.PI * u) / length);
  return height * c * c;
}

/** Grid squares for finding the bumps near a point, m. */
const CELL = 4;

/** The bumps, for the ground's height. */
export class RoadBumps {
  readonly potholes: readonly Pothole[];
  readonly ramps: readonly Ramp[];
  private readonly grid = new Map<number, { holes: Pothole[]; ramps: Ramp[] }>();

  constructor(potholes: readonly Pothole[], ramps: readonly Ramp[]) {
    this.potholes = potholes;
    this.ramps = ramps;
    const put = (minX: number, maxX: number, minZ: number, maxZ: number, f: (cell: { holes: Pothole[]; ramps: Ramp[] }) => void) => {
      for (let i = Math.floor(minX / CELL); i <= Math.floor(maxX / CELL); i++) {
        for (let j = Math.floor(minZ / CELL); j <= Math.floor(maxZ / CELL); j++) {
          const k = key(i, j);
          let cell = this.grid.get(k);
          if (!cell) this.grid.set(k, (cell = { holes: [], ramps: [] }));
          f(cell);
        }
      }
    };
    for (const p of potholes) put(p.x - p.r, p.x + p.r, p.z - p.r, p.z + p.r, (c) => c.holes.push(p));
    for (const r of ramps) {
      const reach = r.half + r.length / 2;
      put(r.x - reach, r.x + reach, r.z - reach, r.z + reach, (c) => c.ramps.push(r));
    }
  }

  /** How far the road at (x, z) is above (ramps) or below (potholes) its flat surface, m. */
  at(x: number, z: number): number {
    const cell = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!cell) return 0;
    let h = 0;
    for (const p of cell.holes) h += potholeDip(Math.hypot(x - p.x, z - p.z), p.r, p.depth);
    for (const r of cell.ramps) {
      const dx = x - r.x;
      const dz = z - r.z;
      const across = Math.abs(-dx * r.uz + dz * r.ux);
      if (across <= r.half) h += rampRise(dx * r.ux + dz * r.uz, r.length, r.height);
    }
    return h;
  }
}

const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

/** The point `s` m along a line, and the way it runs there. */
function along(line: readonly Point2[], s: number): { x: number; z: number; ux: number; uz: number } {
  let left = s;
  for (let k = 1; k < line.length; k++) {
    const [ax, az] = line[k - 1];
    const [bx, bz] = line[k];
    const len = Math.hypot(bx - ax, bz - az);
    if (left <= len || k === line.length - 1) {
      const t = Math.max(0, Math.min(1, left / len));
      return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, ux: (bx - ax) / len, uz: (bz - az) / len };
    }
    left -= len;
  }
  const [x, z] = line[0];
  return { x, z, ux: 0, uz: 1 };
}

function lengthOf(line: readonly Point2[]): number {
  let n = 0;
  for (let k = 1; k < line.length; k++) n += Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]);
  return n;
}

/** Where Poly Road's ramps and potholes are (the same every run). */
export function planBumps(seed = 4242): { potholes: Pothole[]; ramps: Ramp[] } {
  const a = APPROACH;
  const road = a.road;
  const total = lengthOf(road);
  const toJunction = Math.hypot(a.junction.x - road[0][0], a.junction.z - road[0][1]);
  const ramps: Ramp[] = BUMPS.ramps.map((s) => {
    const p = along(road, s < 0 ? toJunction + s : s);
    return { ...p, half: a.roadWidth / 2, length: BUMPS.ramp.length, height: BUMPS.ramp.height };
  });
  const r = seeded(seed);
  const between = (lo: number, hi: number) => lo + (hi - lo) * r();
  const potholes: Pothole[] = [];
  const P = BUMPS.potholes;
  for (let s = P.every; s < total - 4; s += P.every) {
    const roll = r();
    const at = s + between(-4, 4);
    const side = r() < 0.5 ? -1 : 1;
    const track = BUMPS.tracks[r() < 0.5 ? 0 : 1];
    const rad = between(P.r[0], P.r[1]);
    const depth = between(P.depth[0], P.depth[1]);
    if (roll > P.chance) continue;
    const p = along(road, at);
    // (uz, -ux) is square to the way the road runs: out to a wheel track on one side or the other
    const x = p.x + side * track * p.uz;
    const z = p.z - side * track * p.ux;
    if (x < BOUNDS.minX + 2 || x > BOUNDS.maxX - 2 || z < BOUNDS.minZ + 2 || z > BOUNDS.maxZ - 2) continue; // only where people go
    // Potholes only on the urban built-up section (gate to just past Nogora Junction).
    // The road extension towards Mirage is new tarmac and gets potholes once it has buildings and shoulders.
    if (z > 280) continue;
    if (Math.hypot(x - a.junction.x, z - a.junction.z) < BUMPS.clear + 4) continue;
    if (ramps.some((q) => Math.hypot(x - q.x, z - q.z) < BUMPS.clear + q.half)) continue;
    potholes.push({ x, z, r: rad, depth });
  }
  return { potholes, ramps };
}

/** Draws the ramps and potholes on Poly Road and returns them for the ground's height. */
export function buildRoadBumps(scene: THREE.Scene, plan = planBumps()): RoadBumps {
  const top = LAYER.tarmac;
  if (plan.ramps.length) {
    const hump: THREE.BufferGeometry[] = [];
    const paint: THREE.BufferGeometry[] = [];
    for (const q of plan.ramps) {
      hump.push(rampGeometry(q, top + 0.002, -q.half, q.half));
      // White bands across the hump, as painted on many Ghanaian ramps [guess], so a driver sees it coming.
      const w = BUMPS.ramp.stripe;
      for (let c = -q.half + w / 2; c + w <= q.half; c += 2 * w) paint.push(rampGeometry(q, top + 0.008, c, c + w));
    }
    // The older worn tarmac on the ramps and broken pothole rims; the open road uses the new asphalt_02.
    scene.add(single('speed ramps', mergeAll(hump), pavementMaterial('asphaltWorn', 0xffffff, 1.08)));
    scene.add(single('speed ramp paint', mergeAll(paint), lambert({ color: 0xe9e4d6 })));
  }
  if (plan.potholes.length) {
    const rims: THREE.BufferGeometry[] = [];
    const holes: THREE.BufferGeometry[] = [];
    const r = seeded(7);
    for (const p of plan.potholes) {
      // Longer one way than the other, its edge bitten out in lumps large and small.
      const [turn, lump, n] = [r() * 6, 2 + Math.floor(r() * 3), 30];
      const round = (k: number) => 0.86 + 0.09 * Math.sin(2 * ((k / n) * 2 * Math.PI) + turn) + 0.06 * Math.sin((lump + 1) * ((k / n) * 2 * Math.PI) + 2 * turn);
      const rim = Array.from({ length: n }, (_, k) => round(k) + 0.09 * (r() - 0.5));
      rims.push(blob(p, rim, 1.0, top + 0.005));
      holes.push(blob(p, rim.map((v) => v - 0.05 - 0.13 * r()), 0.94, top + 0.01));
    }
    // Broken edges darker than the road; in the hole the red earth of the road's bed, dulled by dust and grit.
    const rim = pavementMaterial('asphaltWorn', 0x8f8a86, 0.8);
    scene.add(single('pothole rims', mergeAll(rims), rim));
    scene.add(single('potholes', mergeAll(holes), groundMaterial('earth', 0xbcefff, 0.9)));
  }
  return new RoadBumps(plan.potholes, plan.ramps);
}

/** The hump of ramp `q` between `from` and `to` m across the road, its surface at base + rampRise. */
function rampGeometry(q: Ramp, base: number, from: number, to: number): THREE.BufferGeometry {
  const steps = 14;
  const pos: number[] = [];
  // across the road is (-uz, ux)
  const point = (u: number, c: number): number[] => [q.x + q.ux * u - q.uz * c, base + rampRise(u, q.length, q.height), q.z + q.uz * u + q.ux * c];
  for (let i = 0; i < steps; i++) {
    const u0 = -q.length / 2 + (q.length * i) / steps;
    const u1 = -q.length / 2 + (q.length * (i + 1)) / steps;
    const [a, b, c, d] = [point(u0, from), point(u1, from), point(u1, to), point(u0, to)];
    // two triangles facing up
    pos.push(...a, ...c, ...b, ...a, ...d, ...c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  if (facesDown(g)) flip(g);
  return g;
}

/** An irregular round patch at height y: radius r × scale × shape[k] round its edge. */
function blob(p: Pothole, shape: readonly number[], scale: number, y: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const n = shape.length;
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2;
    const a1 = ((k + 1) / n) * Math.PI * 2;
    const r0 = p.r * scale * shape[k];
    const r1 = p.r * scale * shape[(k + 1) % n];
    // centre, then the edge clockwise seen from above (x right, z down the screen): faces up
    pos.push(p.x, y, p.z, p.x + Math.cos(a1) * r1, y, p.z + Math.sin(a1) * r1, p.x + Math.cos(a0) * r0, y, p.z + Math.sin(a0) * r0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  if (facesDown(g)) flip(g);
  return g;
}

function facesDown(g: THREE.BufferGeometry): boolean {
  const n = g.getAttribute('normal');
  let sum = 0;
  for (let i = 0; i < n.count; i++) sum += n.getY(i);
  return sum < 0;
}

/** Turns every triangle over (swaps two corners). */
function flip(g: THREE.BufferGeometry): void {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let t = 0; t < p.count; t += 3) {
    const [x, y, z] = [p.getX(t + 1), p.getY(t + 1), p.getZ(t + 1)];
    p.setXYZ(t + 1, p.getX(t + 2), p.getY(t + 2), p.getZ(t + 2));
    p.setXYZ(t + 2, x, y, z);
  }
  g.computeVertexNormals();
}

function mergeAll(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const g of list) pos.push(...(g.getAttribute('position').array as Float32Array));
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}
