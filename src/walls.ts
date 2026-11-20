// Collision against outlines at any angle: building footprints from OpenStreetMap, which are not square to
// the boulevard. Each outline is a ring of wall segments, and the player is a circle that gets pushed back
// out of any segment it touches. collision.ts runs this after its box sweep, in steps short enough that the
// player's centre can never cross a segment in one step, so a ring cannot be tunnelled through.
import type { GroundPosition } from './collision.ts';

/** A closed outline on the ground: [x0, z0, x1, z1, ...], last point joined back to the first. */
export type Ring = readonly number[];

// How far outside a wall a pushed-out player is left, and how deep an overlap has to be to count as one.
// The tolerance is much bigger than the skin, so a player resting against a wall is never "inside" it.
const SKIN = 1e-4;
const TOLERANCE = 1e-3;
const ITERATIONS = 6;

const key = (ix: number, iz: number) => (ix + 32768) * 65536 + (iz + 32768);

export class Walls {
  /** ax, az, bx, bz, then the outward normal nx, nz, for every segment. */
  private readonly segs: Float64Array;
  private readonly rings: Ring[];
  /** minX, minZ, maxX, maxZ of every ring. */
  private readonly boxes: Float64Array;
  private readonly segCells = new Map<number, number[]>();
  private readonly ringCells = new Map<number, number[]>();
  private readonly seen: Uint32Array;
  private readonly cell: number;
  private stamp = 0;

  /** `cell` is the size of the grid squares the walls are filed under, for quick lookups. */
  constructor(rings: readonly Ring[], cell = 16) {
    this.cell = cell;
    this.rings = rings.filter((r) => r.length >= 6);
    const count = this.rings.reduce((n, r) => n + r.length / 2, 0);
    this.segs = new Float64Array(count * 6);
    this.boxes = new Float64Array(this.rings.length * 4);
    this.seen = new Uint32Array(Math.max(count, this.rings.length));
    let s = 0;
    this.rings.forEach((r, ri) => {
      // Outward normals depend on the winding: (dz, -dx) points out of a ring with a positive shoelace sum.
      const sign = shoelace(r) >= 0 ? 1 : -1;
      let minX = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxZ = -Infinity;
      for (let i = 0; i < r.length; i += 2) {
        const j = (i + 2) % r.length;
        const [ax, az, bx, bz] = [r[i], r[i + 1], r[j], r[j + 1]];
        const len = Math.hypot(bx - ax, bz - az) || 1;
        this.segs.set([ax, az, bx, bz, (sign * (bz - az)) / len, (sign * -(bx - ax)) / len], s * 6);
        this.insert(this.segCells, s, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
        s++;
        minX = Math.min(minX, ax);
        minZ = Math.min(minZ, az);
        maxX = Math.max(maxX, ax);
        maxZ = Math.max(maxZ, az);
      }
      this.boxes.set([minX, minZ, maxX, maxZ], ri * 4);
      this.insert(this.ringCells, ri, minX, minZ, maxX, maxZ);
    });
  }

  /** How many wall segments there are, across all rings. */
  get segmentCount(): number {
    return this.segs.length / 6;
  }

  /**
   * Pushes a circle of radius r at pos out of every wall segment it overlaps, a few rounds so inside corners
   * settle. Mutates pos.x / pos.z only. Returns true if it moved the circle.
   */
  pushOut(pos: GroundPosition, r: number): boolean {
    const near = this.query(this.segCells, pos.x - 2 * r, pos.z - 2 * r, pos.x + 2 * r, pos.z + 2 * r);
    let moved = false;
    for (let round = 0; round < ITERATIONS; round++) {
      let pushed = false;
      for (const s of near) {
        const o = s * 6;
        const [cx, cz] = closest(this.segs, o, pos.x, pos.z);
        let dx = pos.x - cx;
        let dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        const d = Math.sqrt(d2);
        if (d < 1e-9) {
          dx = this.segs[o + 4]; // exactly on the wall: out along its normal
          dz = this.segs[o + 5];
        } else {
          dx /= d;
          dz /= d;
        }
        const push = r + SKIN - d;
        pos.x += dx * push;
        pos.z += dz * push;
        pushed = true;
      }
      if (!pushed) break;
      moved = true;
    }
    return moved;
  }

  /** True if a circle of radius r at (x, z) cuts into a wall by more than the tolerance, or its centre is inside a ring. */
  overlaps(x: number, z: number, r: number): boolean {
    const reach = r - TOLERANCE;
    for (const s of this.query(this.segCells, x - r, z - r, x + r, z + r)) {
      const [cx, cz] = closest(this.segs, s * 6, x, z);
      if ((x - cx) ** 2 + (z - cz) ** 2 < reach * reach) return true;
    }
    return this.insideRing(x, z) >= 0;
  }

  /** The index of a ring whose inside contains (x, z), or -1. */
  insideRing(x: number, z: number): number {
    for (const ri of this.query(this.ringCells, x, z, x, z)) {
      const b = ri * 4;
      if (x < this.boxes[b] || z < this.boxes[b + 1] || x > this.boxes[b + 2] || z > this.boxes[b + 3]) continue;
      if (pointInRing(x, z, this.rings[ri])) return ri;
    }
    return -1;
  }

  private insert(cells: Map<number, number[]>, item: number, minX: number, minZ: number, maxX: number, maxZ: number): void {
    const c = this.cell;
    for (let ix = Math.floor(minX / c); ix <= Math.floor(maxX / c); ix++) {
      for (let iz = Math.floor(minZ / c); iz <= Math.floor(maxZ / c); iz++) {
        const k = key(ix, iz);
        const list = cells.get(k);
        if (list) list.push(item);
        else cells.set(k, [item]);
      }
    }
  }

  /** Every item filed under a cell that the box touches, each once. */
  private query(cells: Map<number, number[]>, minX: number, minZ: number, maxX: number, maxZ: number): number[] {
    const c = this.cell;
    const out: number[] = [];
    if (++this.stamp === 0xffffffff) {
      this.seen.fill(0);
      this.stamp = 1;
    }
    for (let ix = Math.floor(minX / c); ix <= Math.floor(maxX / c); ix++) {
      for (let iz = Math.floor(minZ / c); iz <= Math.floor(maxZ / c); iz++) {
        const list = cells.get(key(ix, iz));
        if (!list) continue;
        for (const item of list) {
          if (this.seen[item] === this.stamp) continue;
          this.seen[item] = this.stamp;
          out.push(item);
        }
      }
    }
    return out;
  }
}

/** The point on segment `o` of `segs` closest to (x, z). */
function closest(segs: Float64Array, o: number, x: number, z: number): [number, number] {
  const ax = segs[o];
  const az = segs[o + 1];
  const ex = segs[o + 2] - ax;
  const ez = segs[o + 3] - az;
  const len2 = ex * ex + ez * ez;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2)) : 0;
  return [ax + t * ex, az + t * ez];
}

/** Twice the signed area of a ring in (x, z); positive when it runs clockwise seen from above. */
export function shoelace(r: Ring): number {
  let s = 0;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    s += r[i] * r[j + 1] - r[j] * r[i + 1];
  }
  return s;
}

/** Even-odd test: is (x, z) inside the ring? */
export function pointInRing(x: number, z: number, r: Ring): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const zi = r[i + 1];
    const zj = r[j + 1];
    if (zi > z !== zj > z && x < ((r[j] - r[i]) * (z - zi)) / (zj - zi) + r[i]) inside = !inside;
  }
  return inside;
}

/** The shortest distance from (x, z) to the outline of a ring (0 on it; inside counts the same as outside). */
export function distanceToRing(x: number, z: number, r: Ring): number {
  let best = Infinity;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    const ex = r[j] - r[i];
    const ez = r[j + 1] - r[i + 1];
    const len2 = ex * ex + ez * ez;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - r[i]) * ex + (z - r[i + 1]) * ez) / len2)) : 0;
    best = Math.min(best, Math.hypot(x - r[i] - t * ex, z - r[i + 1] - t * ez));
  }
  return best;
}
