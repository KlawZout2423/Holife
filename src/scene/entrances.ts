// Ways in (2026-11-23): the step up to every door and the open corridor along the front of a campus block.
//
// Every building that can be walked into stands on a plinth: its floor is PLINTH over the ground, so a door has a
// landing level with the floor, a step down to the ground, and a concrete canopy over it (campus porches stand on
// two columns). A rectangular campus block (classrooms, offices, halls) instead has an open corridor down the side
// with the door: inside the OSM outline (which is the roof's), floored at the plinth, on a row of columns, with a
// step along its edge and at both ends, and a door into every room off it. Upper floors have the same corridor
// behind a parapet, as the multi-storey blocks do.
// [photo] Google Maps photospheres of HTU (Krelov Franklin, Dec 2022 / Jan 2023): single-storey blocks with a
// covered corridor on columns along the front, four-storey blocks with a corridor on every floor and a parapet,
// low walls and steps at the edge. [guess] every size here, until the user's own photos.
//
// Pure planning (planPorch, planCorridor) and drawing into any quad sink (drawPorch, drawCorridor); interiors.ts
// plans, footprints.ts draws the outside.
import { FOOTPRINTS } from './layout.ts';

/** Floor top of every building you can walk into, over the ground: two 15 cm steps. [guess] */
export const PLINTH = 0.3;

export const PORCH = {
  riser: 0.15,
  /** Half a metre: the ground grid's square (ground.ts), so the step is always read under a foot. */
  tread: 0.5,
  /** The landing, out from the wall. */
  landing: { town: 0.9, campus: 1.2 },
  /** How far the landing runs past each side of the door. */
  wider: { town: 0.35, campus: 0.6 },
  /** The canopy: its underside this far over the door's head, its thickness, how far past the landing it reaches. */
  canopy: { over: 0.3, thick: 0.12, beyond: 0.15 },
  column: 0.3,
};

export const CORRIDOR = {
  depth: 2.4,
  column: 0.35,
  /** About this far between columns; the number of bays is odd, so the middle of the front is an opening. */
  bay: 3.6,
  /** A door off the corridor into each room: double doors into a classroom, a single one into an office or a hall's room. */
  roomDoor: { classroom: 1.5, room: 1.25 },
  parapet: 1.0,
  slab: 0.2,
  /** Only outlines filling this share of their rectangle get a corridor, */
  fill: 0.96,
  /** ...with at least this much room left behind it (m, wall to wall), */
  minRoom: 6.0,
  /** ...and at least this long. */
  minLength: 10,
};

type P2 = [number, number];

/** Something to draw quads into, wound to face along n (footprints.ts Batch). */
export interface QuadSink {
  quad(p: readonly number[], n: readonly [number, number, number], color: number): void;
}

export interface Porch {
  /** Rings on the ground (four corners): the landing (top at PLINTH), or null if there's only room for the step. */
  landing: number[] | null;
  /** The step (top at PORCH.riser). */
  step: number[];
  /** The canopy over the landing, its underside at canopyY; null without a landing. */
  canopy: number[] | null;
  canopyY: number;
  /** Middles of the columns holding the canopy up (campus). */
  columns: P2[];
  /** Everything above as one ring: nothing else may be built on it. */
  apron: number[];
}

export interface Corridor {
  /** The outline's side the corridor runs along: from (ax, az) to (bx, bz), outward normal (nx, nz). */
  ax: number;
  az: number;
  bx: number;
  bz: number;
  nx: number;
  nz: number;
  depth: number;
  /** Distances along a→b of the columns' middles; each stands just inside the line. */
  columns: number[];
}

/**
 * A rectangle against a wall line: from t0 to t1 along it (from a, unit direction t), from o0 to o1 out from it
 * (unit normal n): four corners, [x0, z0, ...].
 */
export function strip(a: P2, t: P2, n: P2, t0: number, t1: number, o0: number, o1: number): number[] {
  const at = (tt: number, oo: number) => [a[0] + t[0] * tt + n[0] * oo, a[1] + t[1] * tt + n[1] * oo];
  return [...at(t0, o0), ...at(t1, o0), ...at(t1, o1), ...at(t0, o1)];
}

/** A square of side `w` round (x, z), square to the unit direction t. */
export function squareAt(x: number, z: number, t: P2, w: number): number[] {
  const h = w / 2;
  const n: P2 = [t[1], -t[0]];
  return [[-h, -h], [h, -h], [h, h], [-h, h]].flatMap(([a, o]) => [x + t[0] * a + n[0] * o, z + t[1] * a + n[1] * o]);
}

/**
 * The steps outside a door: a landing, a step and a canopy where there is room (`ok` says whether a point on the
 * ground is free), else just a step, else null. `door` is the opening on the outside face of the wall, `top` the
 * height of its head.
 */
export function planPorch(
  door: { ax: number; az: number; bx: number; bz: number; nx: number; nz: number; width: number },
  campus: boolean,
  top: number,
  ok: (x: number, z: number) => boolean,
): Porch | null {
  const t: P2 = [(door.bx - door.ax) / door.width, (door.bz - door.az) / door.width];
  const n: P2 = [door.nx, door.nz];
  const a: P2 = [door.ax, door.az];
  const side = campus ? PORCH.wider.campus : PORCH.wider.town;
  const deep = campus ? PORCH.landing.campus : PORCH.landing.town;
  const [t0, t1] = [-side, door.width + side];
  const fits = (o: number) =>
    [t0, (t0 + t1) / 2, t1].every((tt) => [o * 0.5, o].every((oo) => ok(a[0] + t[0] * tt + n[0] * oo, a[1] + t[1] * tt + n[1] * oo)));
  const canopyY = top + PORCH.canopy.over;
  if (fits(deep + PORCH.tread)) {
    const c = PORCH.column;
    const at = (tt: number, oo: number): P2 => [a[0] + t[0] * tt + n[0] * oo, a[1] + t[1] * tt + n[1] * oo];
    return {
      landing: strip(a, t, n, t0, t1, 0, deep),
      step: strip(a, t, n, t0, t1, deep, deep + PORCH.tread),
      canopy: strip(a, t, n, t0, t1, 0, deep + PORCH.canopy.beyond),
      canopyY,
      columns: campus ? [at(t0 + c / 2 + 0.05, deep - c / 2 - 0.05), at(t1 - c / 2 - 0.05, deep - c / 2 - 0.05)] : [],
      apron: strip(a, t, n, t0 - 0.3, t1 + 0.3, 0, deep + PORCH.tread + 0.3),
    };
  }
  if (fits(PORCH.tread)) {
    return { landing: null, step: strip(a, t, n, t0, t1, 0, PORCH.tread), canopy: null, canopyY, columns: [], apron: strip(a, t, n, t0 - 0.3, t1 + 0.3, 0, PORCH.tread + 0.3) };
  }
  return null;
}

/**
 * The corridor along the outline's side a→b (outward normal n): its columns, an odd number of bays so the middle
 * of the front is open, and that middle opening (the block's way in) as [from, to] along a→b.
 */
export function planCorridor(a: P2, b: P2, n: P2): { corridor: Corridor; door: [number, number] } {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const c = CORRIDOR.column;
  let bays = Math.max(3, Math.round((len - c) / CORRIDOR.bay));
  if (bays % 2 === 0) bays += (len - c) / bays > CORRIDOR.bay ? 1 : -1;
  bays = Math.max(3, bays);
  const span = (len - c) / bays;
  const columns = Array.from({ length: bays + 1 }, (_, k) => c / 2 + k * span);
  const mid = (bays - 1) / 2;
  return {
    corridor: { ax: a[0], az: a[1], bx: b[0], bz: b[1], nx: n[0], nz: n[1], depth: CORRIDOR.depth, columns },
    door: [columns[mid] + c / 2, columns[mid + 1] - c / 2],
  };
}

/** The corridor's frame: a, the unit direction along it, its length. */
function along(c: Corridor): { a: P2; t: P2; n: P2; len: number } {
  const len = Math.hypot(c.bx - c.ax, c.bz - c.az);
  return { a: [c.ax, c.az], t: [(c.bx - c.ax) / len, (c.bz - c.az) / len], n: [c.nx, c.nz], len };
}

/** The columns' outlines on the ground (for collision and the camera). */
export function corridorColumns(c: Corridor): number[][] {
  const { a, t, n } = along(c);
  const w = CORRIDOR.column;
  return c.columns.map((s) => squareAt(a[0] + t[0] * s - n[0] * (w / 2 + 0.02), a[1] + t[1] * s - n[1] * (w / 2 + 0.02), t, w));
}

/** The ground in front of the corridor and round its ends (its step), plus a margin: nothing else goes here. */
export function corridorApron(c: Corridor): number[] {
  const { a, t, n, len } = along(c);
  return strip(a, t, n, -PORCH.tread - 0.3, len + PORCH.tread + 0.3, -c.depth, PORCH.tread + 0.3);
}

/**
 * A block standing on the ground ring `r` (four corners) from y0 to y1: its top, its bottom if asked, and its four
 * sides facing out of it.
 */
export function drawBlock(sink: QuadSink, r: readonly number[], y0: number, y1: number, color: number, opts: { top?: number; bottom?: number; skip?: number } = {}): void {
  const cx = (r[0] + r[2] + r[4] + r[6]) / 4;
  const cz = (r[1] + r[3] + r[5] + r[7]) / 4;
  const ring = (y: number) => [r[0], y, r[1], r[2], y, r[3], r[4], y, r[5], r[6], y, r[7]];
  if (opts.top !== undefined) sink.quad(ring(y1), [0, 1, 0], opts.top);
  if (opts.bottom !== undefined) sink.quad(ring(y0), [0, -1, 0], opts.bottom);
  for (let i = 0; i < 8; i += 2) {
    if (opts.skip === i / 2) continue; // the side against a wall: never seen
    const j = (i + 2) % 8;
    const [ax, az, bx, bz] = [r[i], r[i + 1], r[j], r[j + 1]];
    let [nx, nz] = [bz - az, -(bx - ax)];
    const len = Math.hypot(nx, nz) || 1;
    [nx, nz] = [nx / len, nz / len];
    if (((ax + bx) / 2 - cx) * nx + ((az + bz) / 2 - cz) * nz < 0) [nx, nz] = [-nx, -nz];
    sink.quad([ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az], [nx, 0, nz], color);
  }
}

/** [guess] colours: concrete landings and steps, the terrazzo of corridor floors, painted soffits. */
export const ENTRANCE_COLORS = { landing: 0xb7b1a5, step: 0xa59f93, terrazzo: 0xbdb6a8, soffit: 0xe9e5dc };

/** The landing, step, canopy and columns outside one door. `wall` is the building's paint. */
export function drawPorch(sink: QuadSink, p: Porch, wall: number, padY = 0, baseY = 0, floorSink: QuadSink = sink): void {
  const C = ENTRANCE_COLORS;
  // strip() rings start along the wall line, so side 0 is the one against the wall.
  if (p.landing) drawBlock(floorSink, p.landing, baseY, padY + PLINTH, C.landing, { top: C.landing, skip: 0 });
  drawBlock(floorSink, p.step, baseY, padY + PORCH.riser, C.step, { top: C.step, skip: 0 });
  if (p.canopy) drawBlock(sink, p.canopy, padY + p.canopyY, padY + p.canopyY + PORCH.canopy.thick, wall, { top: C.landing, bottom: C.soffit, skip: 0 });
  const t: P2 = p.landing ? [p.landing[2] - p.landing[0], p.landing[3] - p.landing[1]] : [1, 0];
  const tl = Math.hypot(t[0], t[1]) || 1;
  for (const [x, z] of p.columns) drawBlock(sink, squareAt(x, z, [t[0] / tl, t[1] / tl], PORCH.column), padY + PLINTH, padY + p.canopyY, wall);
}

/**
 * The corridor along a block: its floor at the plinth with a step along the edge and at both ends, the columns up
 * to the top floor's slab, a slab over every floor (its underside the ceiling below, its top the corridor floor
 * above), a parapet along each upper floor and a fascia from the top slab up to the eaves.
 */
export function drawCorridor(sink: QuadSink, c: Corridor, levels: number, height: number, wall: number): void {
  const C = ENTRANCE_COLORS;
  const { a, t, n, len } = along(c);
  const D = c.depth;
  const S = FOOTPRINTS.storey;
  const tr = PORCH.tread;
  // Floor and steps.
  drawBlock(sink, strip(a, t, n, 0, len, -D, 0), 0, PLINTH, C.step, { top: C.terrazzo, skip: 0 });
  drawBlock(sink, strip(a, t, n, -tr, len + tr, 0, tr), 0, PORCH.riser, C.step, { top: C.step, skip: 0 });
  drawBlock(sink, strip(a, t, n, -tr, 0, -D, 0), 0, PORCH.riser, C.step, { top: C.step });
  drawBlock(sink, strip(a, t, n, len, len + tr, -D, 0), 0, PORCH.riser, C.step, { top: C.step });
  // Columns, full height to the top slab.
  const top = levels * S;
  for (const ring of corridorColumns(c)) drawBlock(sink, ring, PLINTH, top - CORRIDOR.slab, wall);
  // Slabs, parapets, fascia.
  for (let k = 1; k <= levels; k++) {
    const y = k * S;
    drawBlock(sink, strip(a, t, n, 0, len, -D, 0), y - CORRIDOR.slab, y, wall, { top: C.terrazzo, bottom: C.soffit, skip: 0 });
    if (k < levels) drawBlock(sink, strip(a, t, n, 0, len, -0.15, 0), y, y + CORRIDOR.parapet, wall, { top: wall });
  }
  if (height > top) drawBlock(sink, strip(a, t, n, 0, len, -0.15, 0), top, height, wall, { top: wall });
}

/** A darker band round the foot of the walls, the height of the plinth: ring `r`, `wall` the paint. */
export function drawPlinthBand(sink: QuadSink, r: readonly number[], wall: number, normalOf: (i: number) => [number, number], baseY = 0, topY = PLINTH): void {
  const dark = shade(wall, 0.7);
  const out = 0.02;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    const [nx, nz] = normalOf(i);
    const [ax, az, bx, bz] = [r[i] + nx * out, r[i + 1] + nz * out, r[j] + nx * out, r[j + 1] + nz * out];
    sink.quad([ax, baseY, az, bx, baseY, bz, bx, topY, bz, ax, topY, az], [nx, 0, nz], dark);
  }
}

function shade(hex: number, k: number): number {
  const r = Math.round(((hex >> 16) & 255) * k);
  const g = Math.round(((hex >> 8) & 255) * k);
  const b = Math.round((hex & 255) * k);
  return (r << 16) | (g << 8) | b;
}
