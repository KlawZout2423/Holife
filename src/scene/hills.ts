// The real shape of the ground under the town: the hill at Mawuli School, the dip at Nogora Junction, the campus
// falling away behind to Mirage, about 57 m from the lowest walkable spot to the highest.
// [copernicus][alos][icesat-2] tools/hills_ground.py measures the bare ground (docs/hills.md); tools/hills_bake.ts shapes
// it to the streets and buildings (roads level from side to side, level ground under every building) and writes the file
// read here.
//
// THE GAME STAYS FLAT. Everything in src/ works on a level town, y = 0 under the gate and everywhere else: seats, doors,
// collisions, jumps, the height a person stands at. The hills are put in as the picture is drawn (hillShader.ts): every
// vertex is raised by hills.at(x, z), whatever it belongs to. So nothing needs to know about the hills to stand on them;
// only what feels a slope (driving.ts, player.ts) or looks along one (camera.ts) asks for it. Without the file (the Node
// tests, or if it fails to load) the town is simply level.
//
// The surface is made of flat triangles, small where the ground bends and large where it doesn't: a right-triangulated
// irregular network (Evans, Kirkpatrick and Townsend 2001; the same scheme as Mapbox's Martini) on a 2 m grid. A
// triangle is halved, from its right-angled corner to the middle of its long side, wherever that middle is `kept`.
// Every halving keeps its neighbours matched, so there are no cracks, and whatever lies on the ground (roads, lawns,
// lines) is cut along the same triangles (cut, hillFit.ts) and so stays exactly as far above it as it was drawn.
export const HILLS = {
  url: 'terrain/hills.bin',
  /** The grid: its first corner, its spacing (m), its points. It reaches 600 m past the walkable world (layout.ts BOUNDS), to where the fog closes. */
  minX: -1232,
  minZ: -1968,
  cell: 2,
  cols: 1153,
  rows: 2049,
  /** Cells along the side of a starting square (two triangles each): a power of two. */
  tile: 128,
  /** Heights are stored in steps of this many metres. */
  unit: 0.005,
} as const;

export interface HillGrid {
  minX: number;
  minZ: number;
  cell: number;
  cols: number;
  rows: number;
  tile: number;
  unit: number;
}

/**
 * Calls `fn` for every grid point that can halve a triangle, largest triangles first (or smallest first): the point v,
 * the ends a and b of the side it halves, and the right-angled corners p and q on either side of it (-1 past the edge),
 * which must be kept for that side to exist at all. The starting squares' own corners are left out.
 */
export function eachSplit(g: HillGrid, largestFirst: boolean, fn: (v: number, a: number, b: number, p: number, q: number) => void): void {
  const { cols, rows, tile } = g;
  const centres = (s: number) => {
    const h = s / 2;
    for (let j = h; j < rows; j += s) {
      for (let i = h; i < cols; i += s) {
        const nw = (j - h) * cols + i - h;
        const ne = nw + s;
        const sw = nw + s * cols;
        const se = sw + s;
        // which way the square's diagonal runs: the starting squares all the same way, then turn about
        if (s === tile || ((((i - h) / s + (j - h) / s) & 1) === 0)) fn(j * cols + i, nw, se, ne, sw);
        else fn(j * cols + i, ne, sw, nw, se);
      }
    }
  };
  const sides = (s: number) => {
    const h = s / 2;
    for (let j = 0; j < rows; j += s) {
      for (let i = h; i < cols; i += s) {
        const v = j * cols + i;
        fn(v, v - h, v + h, j > 0 ? v - h * cols : -1, j < rows - 1 ? v + h * cols : -1);
      }
    }
    for (let j = h; j < rows; j += s) {
      for (let i = 0; i < cols; i += s) {
        const v = j * cols + i;
        fn(v, v - h * cols, v + h * cols, i > 0 ? v - h : -1, i < cols - 1 ? v + h : -1);
      }
    }
  };
  if (largestFirst) {
    for (let s = tile; s >= 2; s /= 2) {
      centres(s);
      sides(s);
    }
  } else {
    for (let s = 2; s <= tile; s *= 2) {
      sides(s);
      centres(s);
    }
  }
}

/** A corner of a polygon to cut: x, y, z, then anything else that varies across it (normals, texture places, colours). */
export type Corner = number[];

export class Hills {
  readonly grid: HillGrid;
  /** The height at every grid point (m above the gate), rows of rising x from the smallest z. */
  readonly h: Float32Array;
  /** 1 at the points that halve a triangle. */
  readonly kept: Uint8Array;
  private readonly lows: Float32Array[] = [];
  private readonly highs: Float32Array[] = [];
  private readonly sizes: [number, number][] = [];

  constructor(h: Float32Array, kept: Uint8Array, grid: HillGrid = HILLS) {
    this.grid = grid;
    this.h = h;
    this.kept = kept;
    this.measureRanges();
  }

  /** Simplifies a full grid of heights: points closer than `slack` (m, or one for each point) to the middles of their sides are dropped. */
  static from(full: Float32Array | Float64Array, slack: number | Float32Array, grid: HillGrid = HILLS): Hills {
    const { unit } = grid;
    const h = new Float32Array(full.length);
    const q = new Float32Array(full.length);
    for (let v = 0; v < full.length; v++) q[v] = h[v] = Math.round(full[v] / unit) * unit;
    const error = new Float32Array(full.length); // in slacks
    eachSplit(grid, false, (v, a, b, p, r) => {
      const e = Math.max(error[v], Math.abs(q[v] - (q[a] + q[b]) / 2) / (typeof slack === 'number' ? slack : slack[v]));
      error[v] = e;
      if (p >= 0 && error[p] < e) error[p] = e;
      if (r >= 0 && error[r] < e) error[r] = e;
    });
    const kept = new Uint8Array(full.length);
    eachSplit(grid, true, (v, a, b) => {
      if (error[v] > 1) kept[v] = 1;
      else h[v] = (h[a] + h[b]) / 2;
    });
    return new Hills(h, kept, grid);
  }

  /** The height of the ground at (x, z), m above the gate; past the grid, the height at its edge. */
  at(x: number, z: number): number {
    const { minX, minZ, cell, cols, rows } = this.grid;
    const u = Math.min(cols - 1, Math.max(0, (x - minX) / cell));
    const w = Math.min(rows - 1, Math.max(0, (z - minZ) / cell));
    const i = Math.min(cols - 2, Math.floor(u));
    const j = Math.min(rows - 2, Math.floor(w));
    const f = u - i;
    const g = w - j;
    const h = this.h;
    const v = j * cols + i;
    // The smallest squares' diagonals turn about like the larger ones': \ in even squares, / in odd ones. hillShader.ts
    // does the same sum on the graphics card.
    if (((i + j) & 1) === 0) {
      return f > g ? h[v] + f * (h[v + 1] - h[v]) + g * (h[v + cols + 1] - h[v + 1]) : h[v] + g * (h[v + cols] - h[v]) + f * (h[v + cols + 1] - h[v + cols]);
    }
    return f + g < 1
      ? h[v] + f * (h[v + 1] - h[v]) + g * (h[v + cols] - h[v])
      : h[v + cols + 1] + (1 - f) * (h[v + cols] - h[v + cols + 1]) + (1 - g) * (h[v + 1] - h[v + cols + 1]);
  }

  /** How steeply the ground rises towards +x and towards +z at (x, z) (m per m), over the `span` m either side. */
  slope(x: number, z: number, span = 3): { x: number; z: number } {
    return {
      x: (this.at(x + span, z) - this.at(x - span, z)) / (2 * span),
      z: (this.at(x, z + span) - this.at(x, z - span)) / (2 * span),
    };
  }

  /** The lowest and highest ground within about r m of (x, z), from coarse squares: never too narrow, often a little wide. */
  range(x: number, z: number, r: number): { low: number; high: number } {
    const { minX, minZ, cell } = this.grid;
    let k = 0;
    let side = cell * RANGE_CELLS;
    while (side < r && k < this.sizes.length - 1) {
      side *= 2;
      k++;
    }
    const [nx, nz] = this.sizes[k];
    const clamp = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(v)));
    const [i0, i1] = [clamp((x - r - minX) / side, nx), clamp((x + r - minX) / side, nx)];
    const [j0, j1] = [clamp((z - r - minZ) / side, nz), clamp((z + r - minZ) / side, nz)];
    let low = Infinity;
    let high = -Infinity;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        low = Math.min(low, this.lows[k][j * nx + i]);
        high = Math.max(high, this.highs[k][j * nx + i]);
      }
    }
    return { low, high };
  }

  private measureRanges(): void {
    const { cols, rows } = this.grid;
    let [nx, nz] = [Math.ceil((cols - 1) / RANGE_CELLS), Math.ceil((rows - 1) / RANGE_CELLS)];
    let low = new Float32Array(nx * nz).fill(Infinity);
    let high = new Float32Array(nx * nz).fill(-Infinity);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const h = this.h[j * cols + i];
        // a point on the line between two squares belongs to both
        for (let b = Math.floor((j - 1) / RANGE_CELLS); b <= Math.floor(j / RANGE_CELLS); b++) {
          for (let a = Math.floor((i - 1) / RANGE_CELLS); a <= Math.floor(i / RANGE_CELLS); a++) {
            if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
            const c = b * nx + a;
            if (h < low[c]) low[c] = h;
            if (h > high[c]) high[c] = h;
          }
        }
      }
    }
    for (;;) {
      this.lows.push(low);
      this.highs.push(high);
      this.sizes.push([nx, nz]);
      if (nx === 1 && nz === 1) return;
      const [mx, mz] = [Math.ceil(nx / 2), Math.ceil(nz / 2)];
      const l2 = new Float32Array(mx * mz).fill(Infinity);
      const h2 = new Float32Array(mx * mz).fill(-Infinity);
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          const c = (j >> 1) * mx + (i >> 1);
          l2[c] = Math.min(l2[c], low[j * nx + i]);
          h2[c] = Math.max(h2[c], high[j * nx + i]);
        }
      }
      [low, high, nx, nz] = [l2, h2, mx, mz];
    }
  }

  /** The triangles of starting square (ti, tj): three grid points each, all the same way round (facing up). */
  triangles(ti: number, tj: number): number[] {
    const { cols, tile } = this.grid;
    const { kept } = this;
    const out: number[] = [];
    const walk = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number): void => {
      const [mx, mz] = [(ax + bx) >> 1, (az + bz) >> 1];
      if (Math.abs(ax - cx) + Math.abs(az - cz) > 1 && kept[mz * cols + mx]) {
        walk(cx, cz, ax, az, mx, mz);
        walk(bx, bz, cx, cz, mx, mz);
      } else out.push(az * cols + ax, bz * cols + bx, cz * cols + cx);
    };
    const [x0, z0] = [ti * tile, tj * tile];
    const [x1, z1] = [x0 + tile, z0 + tile];
    walk(x0, z0, x1, z1, x1, z0); // anticlockwise seen from above (x to the right, z towards you): faces up
    walk(x1, z1, x0, z0, x0, z1);
    return out;
  }

  /**
   * Cuts a flat polygon, as seen from above, along the triangles it crosses: each piece handed to `out` lies over one
   * of them. Pieces past the grid's edge are left whole. An upright polygon (a wall) is cut where the triangles' sides
   * cross it.
   */
  cut(polygon: readonly Corner[], out: (piece: readonly Corner[]) => void): void {
    const { minX, minZ, cell, cols, rows, tile } = this.grid;
    const { kept } = this;
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of polygon) [x0, x1, z0, z1] = [Math.min(x0, p[0]), Math.max(x1, p[0]), Math.min(z0, p[2]), Math.max(z1, p[2])];
    const walk = (poly: readonly Corner[], ax: number, az: number, bx: number, bz: number, cx: number, cz: number): void => {
      const [mx, mz] = [(ax + bx) >> 1, (az + bz) >> 1];
      if (Math.abs(ax - cx) + Math.abs(az - cz) <= 1 || !kept[mz * cols + mx]) {
        out(poly);
        return;
      }
      // the line from the right-angled corner c to the middle m: straight along the grid or at 45 degrees to it
      const [wx, wz] = [minX + cx * cell, minZ + cz * cell];
      const [nx, nz] = [-Math.sign(mz - cz), Math.sign(mx - cx)];
      const towardsA = Math.sign(nx * (ax - cx) + nz * (az - cz));
      const [inA, inB] = halves(poly, nx * towardsA, nz * towardsA, (nx * wx + nz * wz) * towardsA);
      if (inA) walk(inA, cx, cz, ax, az, mx, mz);
      if (inB) walk(inB, bx, bz, cx, cz, mx, mz);
    };
    const side = tile * cell;
    const [nx, nz] = [(cols - 1) / tile, (rows - 1) / tile];
    const [ti0, ti1] = [Math.floor((x0 - minX) / side), Math.floor((x1 - minX) / side)];
    const [tj0, tj1] = [Math.floor((z0 - minZ) / side), Math.floor((z1 - minZ) / side)];
    let columns: readonly Corner[] | null = polygon;
    for (let ti = ti0; ti <= ti1 && columns; ti++) {
      // this column of squares, and what is left of the polygon past it
      const [column, right]: Halves = ti < ti1 ? halves(columns, -1, 0, -(minX + (ti + 1) * side)) : [columns, null];
      columns = right;
      let rest: readonly Corner[] | null = column;
      for (let tj = tj0; tj <= tj1 && rest; tj++) {
        const [piece, below]: Halves = tj < tj1 ? halves(rest, 0, -1, -(minZ + (tj + 1) * side)) : [rest, null];
        rest = below;
        if (!piece) continue;
        if (ti < 0 || tj < 0 || ti >= nx || tj >= nz) {
          out(piece);
          continue;
        }
        const [a, b, c, d] = [ti * tile, tj * tile, (ti + 1) * tile, (tj + 1) * tile];
        // the starting square's two triangles, either side of the line x - z = constant
        const [upper, lower] = halves(piece, 1, -1, minX + a * cell - (minZ + b * cell));
        if (upper) walk(upper, a, b, c, d, c, b);
        if (lower) walk(lower, c, d, a, b, a, d);
      }
    }
  }
}

type Halves = [readonly Corner[] | null, readonly Corner[] | null];

/** Cells along the side of the smallest squares range() looks in. */
const RANGE_CELLS = 8;
/** Closer than this to a cutting line (m) is on it: no slivers thinner than a tenth of a millimetre. */
const ON_LINE = 1e-4;

/** The parts of a polygon where nx·x + nz·z is at least d, and at most d; null for a side with nothing (or only an edge) on it. */
function halves(poly: readonly Corner[], nx: number, nz: number, d: number): Halves {
  let low = Infinity;
  let high = -Infinity;
  for (const p of poly) {
    const s = nx * p[0] + nz * p[2] - d;
    if (s < low) low = s;
    if (s > high) high = s;
  }
  if (low >= -ON_LINE) return [poly, null];
  if (high <= ON_LINE) return [null, poly];
  const over: Corner[] = [];
  const under: Corner[] = [];
  for (let k = 0; k < poly.length; k++) {
    const p = poly[k];
    const q = poly[(k + 1) % poly.length];
    const sp = nx * p[0] + nz * p[2] - d;
    const sq = nx * q[0] + nz * q[2] - d;
    if (sp >= -ON_LINE) over.push(p);
    if (sp <= ON_LINE) under.push(p);
    if ((sp > ON_LINE && sq < -ON_LINE) || (sp < -ON_LINE && sq > ON_LINE)) {
      // always worked out from the same end, so two polygons sharing this side get the same point to the last bit
      const swap = p[0] > q[0] || (p[0] === q[0] && (p[2] > q[2] || (p[2] === q[2] && p[1] > q[1])));
      const [a, b, sa, sb] = swap ? [q, p, sq, sp] : [p, q, sp, sq];
      const t = sa / (sa - sb);
      const m = a.map((v, i) => v + (b[i] - v) * t);
      over.push(m);
      under.push(m);
    }
  }
  return [over.length >= 3 ? over : null, under.length >= 3 ? under : null];
}

const MAGIC = 0x314c4948; // "HIL1"

/**
 * The surface as a file: the starting squares' corners (16 bits each), one bit for every other point that could be
 * kept (those whose two right-angled corners are), and the height of each one that is, as the difference from the
 * middle of its side: mostly a single byte. Everything left out is worked out again by unpackHills.
 */
export function packHills(hills: Hills): Uint8Array<ArrayBuffer> {
  const { grid: g, h, kept } = hills;
  const bits: number[] = [];
  const rises: number[] = [];
  let [bit, byte] = [0, 0];
  eachSplit(g, true, (v, a, b, p, q) => {
    if (!couldBeKept(g, kept, p) || !couldBeKept(g, kept, q)) return;
    if (kept[v]) {
      byte |= 1 << bit;
      const d = Math.round(h[v] / g.unit) - Math.round((h[a] + h[b]) / 2 / g.unit);
      if (d > 127 || d < -127) rises.push(128, d & 255, (d >> 8) & 255);
      else rises.push(d & 255);
    }
    if (++bit === 8) {
      bits.push(byte);
      [bit, byte] = [0, 0];
    }
  });
  if (bit) bits.push(byte);
  const corners = cornersOf(g);
  const out = new Uint8Array(12 + corners.length * 2 + bits.length + rises.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, corners.length, true);
  view.setUint32(8, bits.length, true);
  corners.forEach((v, k) => view.setInt16(12 + k * 2, Math.round(h[v] / g.unit), true));
  out.set(bits, 12 + corners.length * 2);
  out.set(rises, 12 + corners.length * 2 + bits.length);
  return out;
}

export function unpackHills(file: ArrayBuffer, g: HillGrid = HILLS): Hills {
  const view = new DataView(file);
  const corners = cornersOf(g);
  if (file.byteLength < 12 || view.getUint32(0, true) !== MAGIC || view.getUint32(4, true) !== corners.length) throw new Error('not a hills file for this grid');
  const h = new Float32Array(g.cols * g.rows);
  const kept = new Uint8Array(g.cols * g.rows);
  corners.forEach((v, k) => (h[v] = view.getInt16(12 + k * 2, true) * g.unit));
  const bytes = new Uint8Array(file);
  const firstBit = (12 + corners.length * 2) * 8;
  let bit = firstBit;
  let at = 12 + corners.length * 2 + view.getUint32(8, true);
  eachSplit(g, true, (v, a, b, p, q) => {
    const middle = (h[a] + h[b]) / 2;
    h[v] = middle;
    if (!couldBeKept(g, kept, p) || !couldBeKept(g, kept, q)) return;
    const on = (bytes[bit >> 3] >> (bit & 7)) & 1;
    bit++;
    if (!on) return;
    let d = (bytes[at++] << 24) >> 24;
    if (d === -128) {
      d = ((bytes[at] | (bytes[at + 1] << 8)) << 16) >> 16;
      at += 2;
    }
    kept[v] = 1;
    h[v] = (Math.round(middle / g.unit) + d) * g.unit;
  });
  if (at !== file.byteLength) throw new Error('the hills file is cut short');
  return new Hills(h, kept, g);
}

/** The corners of the starting squares. */
function cornersOf(g: HillGrid): number[] {
  const out: number[] = [];
  for (let j = 0; j < g.rows; j += g.tile) for (let i = 0; i < g.cols; i += g.tile) out.push(j * g.cols + i);
  return out;
}

/** Whether the point v is there to halve a triangle from: kept, a corner of a starting square, or past the edge (-1). */
function couldBeKept(g: HillGrid, kept: Uint8Array, v: number): boolean {
  return v < 0 || kept[v] === 1 || ((v % g.cols) % g.tile === 0 && Math.floor(v / g.cols) % g.tile === 0);
}

let underfoot: Hills | null = null;

/** The hills the town is drawn on from now on (main.ts); null for a level one. */
export function setHills(hills: Hills | null): void {
  underfoot = hills;
}

/** The hills the town is drawn on, if any. */
export const hillsNow = (): Hills | null => underfoot;

/** How far the ground at (x, z) is raised when it is drawn (m): for what feels a slope or looks along one. 0 in a level town. */
export function rise(x: number, z: number): number {
  return underfoot ? underfoot.at(x, z) : 0;
}

/** How steeply the ground climbs at (x, z) in the direction (dx, dz), a unit vector (m per m; negative downhill). */
export function climb(x: number, z: number, dx: number, dz: number, span = 1.5): number {
  return underfoot ? (underfoot.at(x + dx * span, z + dz * span) - underfoot.at(x - dx * span, z - dz * span)) / (2 * span) : 0;
}

/** Fetches the hills; null (a level town) if they can't be had. */
export async function loadHills(url: string = HILLS.url): Promise<Hills | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status}`);
    return unpackHills(await r.arrayBuffer());
  } catch (e) {
    console.warn(`[hills] ${url} did not load (${e}); the town is level`);
    return null;
  }
}
