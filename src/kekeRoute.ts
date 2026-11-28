// The AI keke drivers' way round town (kekeAI.ts). A grid over the whole world, each square marked once, when it is
// first looked at, as somewhere a keke fits or not and how much a driver would rather not go there (grass, earth, close
// to a wall), and an A* search over it that runs a few thousand squares a frame, so a long trip never stalls a frame.
// Pure: no three.js, no DOM. What is solid and what the ground is are the caller's (routineGame.ts: world.walls,
// world.colliders, world.surface). Only things that never move are in the grid; other kekes and cars are dodged as
// they come (kekeAI.ts look-ahead), not planned round.
//
// The rules of the road (Ghana drives on the right): on a two-way road a route keeps to the right-hand side for the
// way it is going, and round a roundabout with the island on the driver's left. Crossing a road, turning at a
// junction, or a narrow track with no lanes are free; the wrong side costs a driver as much as going ten times as far,
// so a route goes the long way round to a turn rather than up the oncoming lane, and only uses it to get round
// something stopped in its own (kekeAI.ts detour).
import type { Rect } from './collision.ts';

export interface Pt {
  x: number;
  z: number;
}

export interface RouteWorld {
  bounds: Rect;
  /** True where a circle of radius r at (x, z) cuts into something that never moves. */
  solid(x: number, z: number, r: number): boolean;
  /** How much a driver would rather not drive over the ground here, 1 or more: tarmac 1, earth and grass more. */
  cost(x: number, z: number): number;
  /** The rule of the road at (x, z) (lanesOf), or null where there is none. */
  lane?(x: number, z: number): Lane | null;
}

/**
 * The rule of the road at a point: on a two-way road (`dx, dz` along it, the point `side` m to its left of the middle,
 * the road `half` m each side), round a roundabout (its middle), or at a junction (none: any way across).
 */
export type Lane =
  | { kind: 'road'; dx: number; dz: number; side: number; half: number }
  | { kind: 'ring'; x: number; z: number }
  | { kind: 'junction' };

/** [guess] game feel: the rules of the road, as costs a route pays. */
export const LANE = {
  /** A route on the wrong side of the road pays this many times over. */
  wrong: 10,
  /** m over the middle line before it counts as the wrong side. */
  slack: 0.4,
  /** How far along the road a move must go to count as driving along it, not across (cos of the angle). */
  along: 0.4,
  /** A little more for being off the middle of its own lane (the lane's middle: half the side's width, so far). */
  centre: 0.25,
  lane: { min: 1.2, max: 3.8 },
  /** Roads narrower than this (m) are one track: no sides. */
  twoWay: 4.5,
};

/** How much a move in direction (mx, mz) (unit) pays for the rule of the road `lane`: 1 if it keeps it. */
export function laneFactor(lane: Lane | null, mx: number, mz: number, x = 0, z = 0): number {
  if (!lane || lane.kind === 'junction') return 1;
  if (lane.kind === 'ring') {
    // the island on the left: the driver's left (mz, -mx) points in towards it
    const cx = lane.x - x;
    const cz = lane.z - z;
    const d = Math.hypot(cx, cz);
    return d > 1e-6 && (cx * mz - cz * mx) / d < -0.3 ? LANE.wrong : 1;
  }
  const along = mx * lane.dx + mz * lane.dz;
  if (Math.abs(along) < LANE.along) return 1; // across the road
  const right = along > 0 ? -lane.side : lane.side; // how far right of the middle, for the way it's going
  if (right < -LANE.slack) return LANE.wrong;
  const want = Math.min(LANE.lane.max, Math.max(LANE.lane.min, lane.half / 2));
  return 1 + LANE.centre * Math.min(1, Math.abs(right - want) / want);
}

/** A road for the rules (grounds.ts RoadLine has more): its middle line and full width. */
export interface LaneRoad {
  line: readonly (readonly [number, number])[];
  width: number;
}

/**
 * The rule of the road anywhere, from the roads' middle lines and the roundabouts: the nearest road a point is on (if
 * it's on two that run different ways, a junction), and inside a roundabout's ring, the ring.
 */
export function lanesOf(roads: readonly LaneRoad[], rings: readonly { x: number; z: number; r: number }[] = []): (x: number, z: number) => Lane | null {
  interface Seg {
    ax: number;
    az: number;
    dx: number;
    dz: number;
    len: number;
    half: number;
    road: number;
  }
  const segs: Seg[] = [];
  roads.forEach((r, road) => {
    if (r.width < LANE.twoWay) return;
    for (let k = 0; k + 1 < r.line.length; k++) {
      const [ax, az] = r.line[k];
      const [bx, bz] = r.line[k + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-6) continue;
      segs.push({ ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, half: r.width / 2, road });
    }
  });
  const size = 16;
  const cells = new Map<number, Seg[]>();
  const key = (ix: number, iz: number) => (ix + 32768) * 65536 + (iz + 32768);
  for (const g of segs) {
    const x0 = Math.min(g.ax, g.ax + g.dx * g.len) - g.half;
    const x1 = Math.max(g.ax, g.ax + g.dx * g.len) + g.half;
    const z0 = Math.min(g.az, g.az + g.dz * g.len) - g.half;
    const z1 = Math.max(g.az, g.az + g.dz * g.len) + g.half;
    for (let ix = Math.floor(x0 / size); ix <= Math.floor(x1 / size); ix++) {
      for (let iz = Math.floor(z0 / size); iz <= Math.floor(z1 / size); iz++) {
        const k = key(ix, iz);
        const list = cells.get(k);
        if (list) list.push(g);
        else cells.set(k, [g]);
      }
    }
  }
  return (x, z) => {
    for (const ring of rings) if (Math.hypot(x - ring.x, z - ring.z) < ring.r) return { kind: 'ring', x: ring.x, z: ring.z };
    let best: Seg | null = null;
    let bestD = Infinity;
    let bestSide = 0;
    const on: Seg[] = [];
    for (const g of cells.get(key(Math.floor(x / size), Math.floor(z / size))) ?? []) {
      const t = Math.max(0, Math.min(g.len, (x - g.ax) * g.dx + (z - g.az) * g.dz));
      const px = g.ax + g.dx * t;
      const pz = g.az + g.dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d > g.half) continue;
      on.push(g);
      if (d < bestD) {
        best = g;
        bestD = d;
        bestSide = (x - px) * g.dz - (z - pz) * g.dx; // + to its left: left of (dx, dz) is (dz, -dx)
      }
    }
    if (!best) return null;
    // on another road too, one that runs a different way: a junction, crossed any way
    const b = best;
    if (on.some((g) => g.road !== b.road && Math.abs(g.dx * b.dx + g.dz * b.dz) < 0.85)) return { kind: 'junction' };
    return { kind: 'road', dx: b.dx, dz: b.dz, side: bestSide, half: b.half };
  };
}

/** [guess] game feel, all of it. */
export const ROUTE = {
  /** m per square: a 3 m gap between two walls always has a square a keke fits in. */
  cell: 1.5,
  /** m: half a keke's width (0.65, driving.ts RE.footprint) and a margin. A square nearer a wall than this is no go. */
  body: 1.0,
  /** m: nearer a wall than this costs more, so a route keeps to the middle of a road, not the kerb. */
  berth: 1.6,
  berthCost: 1.8,
  /** The search's lean towards the stop: a route a few % longer, found looking at far fewer squares. */
  weight: 1.25,
  /** m round the trip's own box that the search may wander, looking for a way round. */
  margin: 120,
  /** Squares looked at before giving up on a route (the driver then heads straight for the stop). */
  maxNodes: 150000,
  /**
   * When that finds nothing (the only way out of somewhere goes further round than `margin`): the whole town, and
   * how many squares that may look at.
   */
  wide: 2000,
  wideNodes: 400000,
  /** m: how far from the stop, and from the keke, to look for a square a keke fits in. */
  snap: 8,
};

const SQRT2 = Math.SQRT2;
const DIRS: readonly [number, number][] = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

/** The town as squares: what each costs to drive over (Infinity where a keke does not fit), worked out once each. */
export class DriveGrid {
  readonly cell: number;
  readonly nx: number;
  readonly nz: number;
  private readonly world: RouteWorld;
  private readonly minX: number;
  private readonly minZ: number;
  /** -1 not yet looked at; else the square's cost (Infinity: blocked). */
  private readonly costs: Float32Array;
  /** Each square's rule of the road, once looked at (undefined: not yet; null: none). */
  private readonly lanes: (Lane | null | undefined)[];
  /** How many squares have been looked at so far (for tests and the debug HUD). */
  marked = 0;

  constructor(world: RouteWorld, cell = ROUTE.cell) {
    this.world = world;
    this.cell = cell;
    this.minX = world.bounds.minX;
    this.minZ = world.bounds.minZ;
    this.nx = Math.max(1, Math.ceil((world.bounds.maxX - world.bounds.minX) / cell));
    this.nz = Math.max(1, Math.ceil((world.bounds.maxZ - world.bounds.minZ) / cell));
    this.costs = new Float32Array(this.nx * this.nz).fill(-1);
    this.lanes = new Array(this.nx * this.nz);
  }

  /** What a move from square i in direction (mx, mz) (unit) pays for the rule of the road there: 1 if it keeps it. */
  laneAt(i: number, mx: number, mz: number): number {
    if (!this.world.lane) return 1;
    let l = this.lanes[i];
    const p = this.at(i);
    if (l === undefined) this.lanes[i] = l = this.world.lane(p.x, p.z);
    return laneFactor(l, mx, mz, p.x, p.z);
  }

  /** The square a point is in, or -1 off the grid. */
  index(x: number, z: number): number {
    const ix = this.ix(x);
    const iz = this.iz(z);
    return ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz ? -1 : iz * this.nx + ix;
  }

  ix(x: number): number {
    return Math.floor((x - this.minX) / this.cell);
  }
  iz(z: number): number {
    return Math.floor((z - this.minZ) / this.cell);
  }
  /** The middle of square (ix, iz). */
  at(i: number): Pt {
    const ix = i % this.nx;
    const iz = (i - ix) / this.nx;
    return { x: this.minX + (ix + 0.5) * this.cell, z: this.minZ + (iz + 0.5) * this.cell };
  }

  /** What square i costs to drive over (Infinity where a keke does not fit), looked at the first time it's asked. */
  costOf(i: number): number {
    const c = this.costs[i];
    if (c >= 0) return c;
    const p = this.at(i);
    const b = this.world.bounds;
    let k: number;
    if (p.x - ROUTE.body < b.minX || p.x + ROUTE.body > b.maxX || p.z - ROUTE.body < b.minZ || p.z + ROUTE.body > b.maxZ) k = Infinity;
    else if (this.world.solid(p.x, p.z, ROUTE.body)) k = Infinity;
    else k = Math.max(1, this.world.cost(p.x, p.z)) * (this.world.solid(p.x, p.z, ROUTE.berth) ? ROUTE.berthCost : 1);
    this.costs[i] = k;
    this.marked++;
    return k;
  }

  /** The cost of the square at a point in the world, or Infinity off the grid. */
  costAt(x: number, z: number): number {
    const ix = this.ix(x);
    const iz = this.iz(z);
    if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) return Infinity;
    return this.costOf(iz * this.nx + ix);
  }

  /** The drivable square nearest (x, z), within `reach` metres, or -1. */
  nearestFree(x: number, z: number, reach = ROUTE.snap): number {
    const cx = this.ix(x);
    const cz = this.iz(z);
    const rings = Math.ceil(reach / this.cell);
    let best = -1;
    let bestD = Infinity;
    for (let r = 0; r <= rings; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue; // this ring only
          const ix = cx + dx;
          const iz = cz + dz;
          if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) continue;
          const i = iz * this.nx + ix;
          if (!Number.isFinite(this.costOf(i))) continue;
          const p = this.at(i);
          const d = Math.hypot(p.x - x, p.z - z);
          if (d < bestD && d <= reach) {
            bestD = d;
            best = i;
          }
        }
      }
      if (best >= 0 && bestD <= r * this.cell) break; // nothing in a further ring can be nearer
    }
    return best;
  }

  /**
   * Whether a keke can run straight from a to b: every square on the way drivable, and none of them worse to drive
   * over than `worst` (so a short cut never goes across a lawn the route went round).
   */
  lineFree(a: Pt, b: Pt, worst = Infinity): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(d / (this.cell * 0.5)));
    const mx = d > 1e-9 ? (b.x - a.x) / d : 0;
    const mz = d > 1e-9 ? (b.z - a.z) / d : 0;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const c = this.costAt(x, z);
      if (!Number.isFinite(c) || c > worst) return false;
      // nor up the wrong side of a road
      const i = this.index(x, z);
      if (i >= 0 && this.laneAt(i, mx, mz) >= LANE.wrong) return false;
    }
    return true;
  }

  /** Starts a search for a way from `from` to `to`; step() it a little each frame. */
  search(from: Pt, to: Pt, wide = false): RouteJob {
    return new RouteJob(this, from, to, wide);
  }

  /**
   * A small grid round (x, z), `half` m each way, that also sees whatever `solid` does (other kekes and cars, where
   * they are now), for a way round them back onto the route. Made fresh each time: none of it is kept.
   */
  around(x: number, z: number, half: number, solid: (x: number, z: number, r: number) => boolean): DriveGrid {
    const b = this.world.bounds;
    const w = this.world;
    return new DriveGrid(
      {
        bounds: { minX: Math.max(b.minX, x - half), maxX: Math.min(b.maxX, x + half), minZ: Math.max(b.minZ, z - half), maxZ: Math.min(b.maxZ, z + half) },
        solid: (px, pz, r) => w.solid(px, pz, r) || solid(px, pz, r),
        cost: (px, pz) => w.cost(px, pz),
        lane: w.lane ? (px, pz) => w.lane!(px, pz) : undefined,
      },
      this.cell,
    );
  }
}

export type RouteStatus = 'searching' | 'found' | 'failed';

/** One search for a route, run a slice at a time (step). */
export class RouteJob {
  status: RouteStatus = 'searching';
  /** The way, from the keke to the stop, once found: corners only, short cuts taken. */
  path: Pt[] = [];
  /** Squares looked at so far. */
  expanded = 0;
  private readonly grid: DriveGrid;
  private readonly from: Pt;
  private readonly to: Pt;
  private readonly goal: number;
  private readonly gx: number;
  private readonly gz: number;
  private readonly box: [number, number, number, number];
  private readonly most: number;
  /** Searched the whole town (ROUTE.wide), not just round the trip. */
  readonly wide: boolean;
  private readonly g = new Map<number, number>();
  private readonly parent = new Map<number, number>();
  private readonly closed = new Set<number>();
  private readonly heap: number[] = [];
  private readonly heapF: number[] = [];

  constructor(grid: DriveGrid, from: Pt, to: Pt, wide = false) {
    this.wide = wide;
    this.most = wide ? ROUTE.wideNodes : ROUTE.maxNodes;
    this.grid = grid;
    this.from = from;
    this.to = to;
    this.goal = grid.nearestFree(to.x, to.z);
    const start = grid.nearestFree(from.x, from.z, 4);
    this.gx = this.goal >= 0 ? this.goal % grid.nx : 0;
    this.gz = this.goal >= 0 ? (this.goal - this.gx) / grid.nx : 0;
    const m = Math.ceil((wide ? ROUTE.wide : ROUTE.margin) / grid.cell);
    this.box = [
      Math.max(0, Math.min(grid.ix(from.x), grid.ix(to.x)) - m),
      Math.max(0, Math.min(grid.iz(from.z), grid.iz(to.z)) - m),
      Math.min(grid.nx - 1, Math.max(grid.ix(from.x), grid.ix(to.x)) + m),
      Math.min(grid.nz - 1, Math.max(grid.iz(from.z), grid.iz(to.z)) + m),
    ];
    if (this.goal < 0 || start < 0) {
      this.status = 'failed';
      return;
    }
    const s = grid.at(start);
    const g0 = Math.hypot(s.x - from.x, s.z - from.z);
    this.g.set(start, g0);
    this.parent.set(start, -1);
    this.push(start, g0 + this.h(start));
  }

  /** Looks at up to `budget` more squares. */
  step(budget = 3000): RouteStatus {
    if (this.status !== 'searching') return this.status;
    const grid = this.grid;
    const nx = grid.nx;
    const cell = grid.cell;
    const [bx0, bz0, bx1, bz1] = this.box;
    for (let n = 0; n < budget; n++) {
      const i = this.pop();
      if (i < 0) {
        this.status = 'failed';
        return this.status;
      }
      if (this.closed.has(i)) continue;
      this.closed.add(i);
      this.expanded++;
      if (i === this.goal) {
        this.finish(i);
        return this.status;
      }
      if (this.expanded > this.most) {
        this.status = 'failed';
        return this.status;
      }
      const ix = i % nx;
      const iz = (i - ix) / nx;
      const gi = this.g.get(i)!;
      const ci = grid.costOf(i);
      const here = Number.isFinite(ci) ? ci : 1; // the start square may be against a wall
      for (const [dx, dz] of DIRS) {
        const jx = ix + dx;
        const jz = iz + dz;
        if (jx < bx0 || jz < bz0 || jx > bx1 || jz > bz1) continue;
        const j = jz * nx + jx;
        if (this.closed.has(j)) continue;
        const cj = grid.costOf(j);
        if (!Number.isFinite(cj)) continue;
        // no squeezing between two blocked squares across a corner
        if (dx && dz && (!Number.isFinite(grid.costOf(iz * nx + jx)) || !Number.isFinite(grid.costOf(jz * nx + ix)))) continue;
        const diag = dx && dz ? SQRT2 : 1;
        const step = diag * cell * (here + cj) * 0.5 * grid.laneAt(j, dx / diag, dz / diag);
        const gj = gi + step;
        const old = this.g.get(j);
        if (old !== undefined && old <= gj) continue;
        this.g.set(j, gj);
        this.parent.set(j, i);
        this.push(j, gj + this.h(j));
      }
    }
    return this.status;
  }

  /** Octile distance to the goal, weighted (ROUTE.weight). */
  private h(i: number): number {
    const nx = this.grid.nx;
    const ix = i % nx;
    const iz = (i - ix) / nx;
    const dx = Math.abs(ix - this.gx);
    const dz = Math.abs(iz - this.gz);
    return (Math.max(dx, dz) + (SQRT2 - 1) * Math.min(dx, dz)) * this.grid.cell * ROUTE.weight;
  }

  private finish(end: number): void {
    const cells: number[] = [];
    for (let i = end; i >= 0; i = this.parent.get(i) ?? -1) cells.push(i);
    cells.reverse();
    const grid = this.grid;
    const pts = [{ x: this.from.x, z: this.from.z }, ...cells.slice(1).map((i) => grid.at(i))];
    const last = pts[pts.length - 1];
    if (Math.hypot(last.x - this.to.x, last.z - this.to.z) > 0.1 && grid.lineFree(last, this.to)) pts.push({ x: this.to.x, z: this.to.z });
    // Short cuts: from each corner, straight to the furthest later point the keke can reach without going over worse
    // ground than the route there did.
    const costs = pts.map((p) => grid.costAt(p.x, p.z));
    const out: Pt[] = [pts[0]];
    let a = 0;
    while (a < pts.length - 1) {
      let worst = 1;
      let pick = a + 1;
      for (let k = a + 1; k < pts.length && k <= a + 40; k++) {
        if (Number.isFinite(costs[k])) worst = Math.max(worst, costs[k]);
        if (grid.lineFree(pts[a], pts[k], worst * 1.01)) pick = k;
      }
      out.push(pts[pick]);
      a = pick;
    }
    this.path = out;
    this.status = 'found';
  }

  private push(i: number, f: number): void {
    const h = this.heap;
    const hf = this.heapF;
    let k = h.length;
    h.push(i);
    hf.push(f);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (hf[p] <= f) break;
      h[k] = h[p];
      hf[k] = hf[p];
      k = p;
    }
    h[k] = i;
    hf[k] = f;
  }

  private pop(): number {
    const h = this.heap;
    const hf = this.heapF;
    if (!h.length) return -1;
    const top = h[0];
    const i = h.pop()!;
    const f = hf.pop()!;
    if (h.length) {
      let k = 0;
      const n = h.length;
      for (;;) {
        const l = 2 * k + 1;
        if (l >= n) break;
        const r = l + 1;
        const c = r < n && hf[r] < hf[l] ? r : l;
        if (hf[c] >= f) break;
        h[k] = h[c];
        hf[k] = hf[c];
        k = c;
      }
      h[k] = i;
      hf[k] = f;
    }
    return top;
  }
}

/** What the drivers need of the world (world.ts WorldInfo has all of it). */
export interface SenseWorld {
  bounds: Rect;
  colliders: readonly Rect[];
  walls: {
    overlaps(x: number, z: number, r: number, ignore?: unknown): boolean;
    overlapsFixed(x: number, z: number, r: number): boolean;
  };
  surface?(x: number, z: number): string;
  indoors?(x: number, z: number): unknown;
}

/** [guess] How much a driver would rather not drive on each ground (ground.ts GroundKind): roads first, lawns last. */
export const GROUND_COST: Readonly<Record<string, number>> = { asphalt: 1, concrete: 1.3, earth: 1.6, grass: 5 };

/**
 * The drivers' senses of a world: one route grid for all of them (only what never moves, and the rules of the road
 * on `roads` and round `rings`), and for each keke or car a look at everything solid, other vehicles included, that
 * never sees its own outline (`owner`: its spot).
 */
export function driverSenses(
  world: SenseWorld,
  roads: readonly LaneRoad[] = [],
  rings: readonly { x: number; z: number; r: number }[] = [],
): {
  routes: DriveGrid;
  solidFor(owner: unknown): (x: number, z: number, r: number) => boolean;
} {
  const lane = roads.length || rings.length ? lanesOf(roads, rings) : undefined;
  const boxes = boxIndex(world.colliders);
  const b = world.bounds;
  const out = (x: number, z: number, r: number) => x - r < b.minX || x + r > b.maxX || z - r < b.minZ || z + r > b.maxZ;
  const routes = new DriveGrid({
    bounds: b,
    solid: (x, z, r) => out(x, z, r) || boxes(x, z, r) || world.walls.overlapsFixed(x, z, r) || (world.indoors?.(x, z) ?? null) !== null,
    cost: (x, z) => GROUND_COST[world.surface?.(x, z) ?? 'asphalt'] ?? 1.5,
    lane,
  });
  return {
    routes,
    solidFor: (owner) => (x, z, r) => out(x, z, r) || boxes(x, z, r) || world.walls.overlaps(x, z, r, owner),
  };
}

/** Every box in a list, filed by 8 m squares, for quick "does a circle here hit one" questions. */
export function boxIndex(boxes: readonly Rect[], cellSize = 8): (x: number, z: number, r: number) => boolean {
  const cells = new Map<number, Rect[]>();
  const key = (ix: number, iz: number) => (ix + 32768) * 65536 + (iz + 32768);
  for (const b of boxes) {
    for (let ix = Math.floor(b.minX / cellSize); ix <= Math.floor(b.maxX / cellSize); ix++) {
      for (let iz = Math.floor(b.minZ / cellSize); iz <= Math.floor(b.maxZ / cellSize); iz++) {
        const k = key(ix, iz);
        const list = cells.get(k);
        if (list) list.push(b);
        else cells.set(k, [b]);
      }
    }
  }
  return (x, z, r) => {
    for (let ix = Math.floor((x - r) / cellSize); ix <= Math.floor((x + r) / cellSize); ix++) {
      for (let iz = Math.floor((z - r) / cellSize); iz <= Math.floor((z + r) / cellSize); iz++) {
        const list = cells.get(key(ix, iz));
        if (!list) continue;
        for (const b of list) {
          // circle against box: the nearest point of the box to the centre
          const px = Math.max(b.minX, Math.min(x, b.maxX));
          const pz = Math.max(b.minZ, Math.min(z, b.maxZ));
          if ((px - x) ** 2 + (pz - z) ** 2 < r * r - 1e-6) return true;
        }
      }
    }
    return false;
  };
}
