// The campus past the front, and the town round it: roads and paths from OpenStreetMap, the campus lawn, the
// football pitch (Ho Poly Park) and trees.
// [osm] every road centreline and surface, the university's outline, the pitch; [guess] road widths where OSM
// gives none, the pitch markings (standard sizes fitted inside the OSM outline), where the trees stand.
// Roads and lawns are flat and never solid. Goalposts are solid. The trees themselves are drawn by nature.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rect } from '../collision.ts';
import { distanceToRing, pointInRing, type Ring } from '../walls.ts';
import { approachRoads, LATERITE, outsideLawnRing } from './approach.ts';
import { ASOGLI_PAVING, asogliWings } from './asogli.ts';
import { bestRect, type Footprint } from './footprints.ts';
import { GrassMask, GROWTH } from './grass.ts';
import { flatRing, LAYER, lambert, roadStrip, seeded, single } from './kit.ts';
import { ACCESS_HALF_WIDTH, APPROACH, BOULEVARD, BOUNDS, EAST, ROUNDABOUT, WEST, type Point2 } from './layout.ts';
import { groundMaterial, pavementMaterial, type TreeSpot } from './nature.ts';
import { OSM_CAMPUS, OSM_PITCHES, OSM_ROADS, type OsmRoad } from './osmData.ts';
import { OSM_TOWN_ROADS } from './osmTown.ts';
import { filletRing } from './paving.ts';
import { perimeterPaths } from './perimeter.ts';

const TARMAC = 0x3d3e40; // the same as the campus and approach roads
const CONCRETE = 0x8f8b84;
const PAVING = 0x9a958c;
/** [photo] HTU's grey interlocking pavers: OSM's paving_stones and sett on campus. paving.ts draws them, with kerbs. */
export const PAVERS = 0xb2aa9e;
const EARTH = 0xb07448; // the same as the approach roads' shoulders
const PITCH = 0xd6dca0; // [guess] worn, yellower grass than the lawns (a tint on the grass texture)
const LINE = 0xeeeee6;

/** The ground the scene is drawn on, out to Mawuli School (north-east) and Mirage (south-west): the town fills it (osmTown.ts). */
export const GROUND = { minX: -720, maxX: 580, minZ: -1350, maxZ: 1500 };

/** OSM ways drawn by hand elsewhere, with more detail from the photos. */
const BUILT_BY_HAND = new Set([
  348801091, // west service road and the drive round the auditorium into the car park: WEST.serviceRoad and WEST.drive
  1102436855, // east service road: EAST.serviceRoad
  348801092, // the roundabout's ring: campus.ts
  628586397, // the stub to the auditorium's porch: the forecourt there (campus.ts, WEST.porchApron)
  170289413, // Gbalave Street: APPROACH.gbalave
  638685916, // Wudake Avenue: APPROACH.wudakeNW
  170277419, // its southern arm: APPROACH.wudakeS
]);

/** A road as drawn: centreline, width, colour, layer. */
export interface RoadLine {
  line: Point2[];
  width: number;
  color: number;
  layer: number;
  /** Traffic drives on it, so people walk on its sidewalk or verge, not on it (crowd.ts). */
  carriageway?: boolean;
}

/**
 * OSM highway types that traffic drives. Not footways, paths or steps, nor the campus's paved walks (paving stones and
 * sett, which OSM tags as service roads but people walk all over).
 */
const DRIVEN = new Set(['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'service', 'track']);

/** [guess] widths by OSM highway type, where OSM gives none. */
/**
 * [photo] OSM ways wider than their type says: the walk from the south up to the auditorium's porch is about 9 m kerb
 * to kerb (the 2021 photo up it, its people for scale; the drone shot).
 */
const WIDER: Record<number, number> = {
  314563754: 9,
  1339060852: 28, // the graded laterite road to Mirage (GRADED)
  632083575: 28,
  632083558: 24, // [satellite] the laterite road on south-east from Mirage: about 24 m (Google, 0.3 m a pixel, +/- 3 m)
  1550585876: 45, // [satellite] the junction at Mirage, opened out into about 45 m of bare earth
};

/**
 * [satellite] The laterite road from behind the campus to Mirage was graded out during 2026: a strip of bare earth
 * 22 m across in Sentinel-2's pass of 27 January was 34 m in those of 8 and 15 December, so about 30 m really (the
 * picture's 10 m pixels blur it; +/- 5 m). Drawn 28 m, which leaves the one house beside it (OSM 740787052) clear.
 * It is earthworks, not tarmac. This OSM way is graded only from `from` on; the rest of the road is in WIDER.
 */
const GRADED = { id: 366523176, width: 28, from: [-616.8, -286.6] as Point2 };

/** A road's line with its width, cut in two where the graded stretch starts. */
function stretches(r: OsmRoad, width: number): [readonly number[], number][] {
  if (r.id !== GRADED.id) return [[r.line, width]];
  const i = r.line.findIndex((v, k) => k % 2 === 0 && v === GRADED.from[0] && r.line[k + 1] === GRADED.from[1]);
  return i <= 0 ? [[r.line, width]] : [[r.line.slice(0, i + 2), width], [r.line.slice(i), GRADED.width]];
}

const WIDTHS: Record<string, number> = { primary: 9, secondary: 8, tertiary: 7, unclassified: 6, residential: 6, service: 4.5, track: 3, footway: 2, path: 1.6, steps: 2 };

/** Driven roads mostly inside HTU's campus outline are tarred asphalt, not rough laterite earth. */
function isCampusRoad(r: OsmRoad): boolean {
  if (!DRIVEN.has(r.highway) || r.highway === 'track') return false;
  const total = r.line.length / 2;
  if (total === 0) return false;
  let inside = 0;
  for (let i = 0; i < r.line.length; i += 2) {
    if (pointInRing(r.line[i], r.line[i + 1], OSM_CAMPUS)) inside++;
  }
  return inside * 2 > total;
}

function styleOf(r: OsmRoad): { color: number; layer: number } {
  const s = r.surface ?? '';
  if (s === 'asphalt' || s === 'paved') return { color: TARMAC, layer: LAYER.tarmac };
  if (s.startsWith('concrete')) return { color: CONCRETE, layer: LAYER.concrete };
  if (s === 'paving_stones' || s === 'sett') return { color: PAVERS, layer: LAYER.paving };
  if (isCampusRoad(r)) return { color: TARMAC, layer: LAYER.tarmac };
  return { color: EARTH, layer: LAYER.earth }; // ground, dirt, compacted, or not tagged: earth, as most side roads in Ho
}

/** The OSM roads and paths this file draws: not built by hand, not Poly Street, not grass tracks, inside the ground. */
export function osmRoadLines(): RoadLine[] {
  const out: RoadLine[] = [];
  for (const r of [...OSM_ROADS, ...OSM_TOWN_ROADS]) {
    if (BUILT_BY_HAND.has(r.id) || r.name === 'Poly Street' || r.surface === 'grass') continue;
    const { color, layer } = styleOf(r);
    const earth = color === EARTH;
    const width = WIDER[r.id] ?? r.width ?? (WIDTHS[r.highway] ?? 4) - (earth && r.highway === 'residential' ? 1 : 0);
    const carriageway = DRIVEN.has(r.highway) && layer !== LAYER.paving;
    for (const [line, wide] of stretches(r, width)) {
      for (const run of splitRuns(line)) out.push({ line: run, width: wide, color, layer, carriageway });
    }
  }
  return out;
}

/**
 * A flat line of numbers as runs of points inside GROUND, each split again where it turns by more than 50°
 * (roadStrip mitres every bend, and a sharp one would throw a long spike out).
 */
function splitRuns(flat: readonly number[]): Point2[][] {
  const g = GROUND;
  const runs: Point2[][] = [];
  let run: Point2[] = [];
  for (let i = 0; i < flat.length; i += 2) {
    const p: Point2 = [flat[i], flat[i + 1]];
    if (p[0] < g.minX || p[0] > g.maxX || p[1] < g.minZ || p[1] > g.maxZ) {
      if (run.length >= 2) runs.push(run);
      run = [];
      continue;
    }
    if (run.length >= 2) {
      const [a, b] = [run[run.length - 2], run[run.length - 1]];
      const turn = Math.abs(angleBetween(b[0] - a[0], b[1] - a[1], p[0] - b[0], p[1] - b[1]));
      if (turn > (50 * Math.PI) / 180) {
        runs.push(run);
        run = [b];
      }
    }
    if (run.length && run[run.length - 1][0] === p[0] && run[run.length - 1][1] === p[1]) continue;
    run.push(p);
  }
  if (run.length >= 2) runs.push(run);
  return runs;
}

function angleBetween(ax: number, az: number, bx: number, bz: number): number {
  return Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
}

/** Every road in the scene, hand-built and OSM, as centrelines with widths: for keeping trees off them and placing name boards. */
export function allRoads(): RoadLine[] {
  const b = BOULEVARD;
  const hand: RoadLine[] = [
    ...approachRoads().map(([line, width]) =>
      LATERITE.includes(line)
        ? { line, width, color: EARTH, layer: LAYER.earth, carriageway: true }
        : { line, width, color: TARMAC, layer: LAYER.tarmac, carriageway: true },
    ),
    // boulevard, its walls and paths: as wide as out to its footpaths, so its lanes are on them (not a carriageway)
    { line: [[0, 60], [0, ROUNDABOUT.z]], width: 2 * b.wallX + 4, color: TARMAC, layer: LAYER.tarmac },
    ...[EAST.serviceRoad, WEST.serviceRoad, EAST.drive].map((a) => ({ ...areaLine(a), carriageway: true })),
    { line: WEST.drive.line, width: WEST.drive.width, color: PAVERS, layer: LAYER.paving },
    ...perimeterPaths().map(({ line, width }) => ({ line, width, color: CONCRETE, layer: LAYER.concrete })), // through the small gate
  ];
  return [...hand, ...osmRoadLines()];
}

/** A rectangular area as a straight road along its longer side. */
function areaLine(a: Rect): RoadLine {
  const [cx, cz] = [(a.minX + a.maxX) / 2, (a.minZ + a.maxZ) / 2];
  const alongX = a.maxX - a.minX >= a.maxZ - a.minZ;
  const line: Point2[] = alongX ? [[a.minX, cz], [a.maxX, cz]] : [[cx, a.minZ], [cx, a.maxZ]];
  return { line, width: alongX ? a.maxZ - a.minZ : a.maxX - a.minX, color: TARMAC, layer: LAYER.tarmac };
}

/**
 * A grid over a road list's segments, so roadDistance looks only at the roads near a point: with the town out to
 * Mawuli and Mirage there are ~900 road pieces, and the house plans ask for the nearest one ~10^6 times.
 */
interface RoadGrid {
  /** The list it was made for, as it was: a changed list gets a new grid. */
  length: number;
  first: RoadLine;
  seg: Float64Array; // ax, az, bx, bz, half width: 5 numbers a segment
  cells: Map<number, number[]>;
  c0: [number, number];
  c1: [number, number];
  seen: Uint32Array;
  stamp: number;
}
const GRID_CELL = 24;
const GRIDS = new WeakMap<readonly RoadLine[], RoadGrid>();
const cellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);

function roadGrid(roads: readonly RoadLine[]): RoadGrid {
  const had = GRIDS.get(roads);
  if (had && had.length === roads.length && had.first === roads[0]) return had;
  const seg: number[] = [];
  for (const r of roads) for (let k = 1; k < r.line.length; k++) seg.push(r.line[k - 1][0], r.line[k - 1][1], r.line[k][0], r.line[k][1], r.width / 2);
  const cells = new Map<number, number[]>();
  const c0: [number, number] = [Infinity, Infinity];
  const c1: [number, number] = [-Infinity, -Infinity];
  for (let s = 0; s < seg.length / 5; s++) {
    const [ax, az, bx, bz, h] = seg.slice(s * 5, s * 5 + 5);
    const x0 = Math.floor((Math.min(ax, bx) - h) / GRID_CELL);
    const x1 = Math.floor((Math.max(ax, bx) + h) / GRID_CELL);
    const z0 = Math.floor((Math.min(az, bz) - h) / GRID_CELL);
    const z1 = Math.floor((Math.max(az, bz) + h) / GRID_CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const key = cellKey(cx, cz);
        const list = cells.get(key);
        if (list) list.push(s);
        else cells.set(key, [s]);
      }
    }
    [c0[0], c0[1], c1[0], c1[1]] = [Math.min(c0[0], x0), Math.min(c0[1], z0), Math.max(c1[0], x1), Math.max(c1[1], z1)];
  }
  const grid: RoadGrid = { length: roads.length, first: roads[0], seg: Float64Array.from(seg), cells, c0, c1, seen: new Uint32Array(seg.length / 5), stamp: 0 };
  GRIDS.set(roads, grid);
  return grid;
}

/** How far (x, z) is from the edge of the nearest road; negative on the road. */
export function roadDistance(roads: readonly RoadLine[], x: number, z: number): number {
  if (roads.length > 16) return gridRoadDistance(roadGrid(roads), x, z);
  return scanRoadDistance(roads, x, z);
}

/**
 * The same answer from the grid: rings of cells outwards from the point's own. A segment not met by ring k has its
 * box (grown by its half width) wholly outside the rings so far, so its edge is at least k cells away: stop there.
 */
function gridRoadDistance(g: RoadGrid, x: number, z: number): number {
  if (g.seg.length === 0) return Infinity;
  if (++g.stamp === 0xffffffff) [g.stamp, g.seen] = [1, new Uint32Array(g.seen.length)];
  const [cx, cz] = [Math.floor(x / GRID_CELL), Math.floor(z / GRID_CELL)];
  const reach = Math.max(Math.abs(cx - g.c0[0]), Math.abs(cx - g.c1[0]), Math.abs(cz - g.c0[1]), Math.abs(cz - g.c1[1]));
  const s = g.seg;
  let best = Infinity;
  const visit = (key: number) => {
    const list = g.cells.get(key);
    if (!list) return;
    for (const i of list) {
      if (g.seen[i] === g.stamp) continue;
      g.seen[i] = g.stamp;
      const o = i * 5;
      const [ax, az, ex, ez] = [s[o], s[o + 1], s[o + 2] - s[o], s[o + 3] - s[o + 1]];
      const len2 = ex * ex + ez * ez;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2)) : 0;
      best = Math.min(best, Math.hypot(x - ax - t * ex, z - az - t * ez) - s[o + 4]);
    }
  };
  for (let k = 0; k <= reach; k++) {
    if (k === 0) visit(cellKey(cx, cz));
    else {
      for (let d = -k; d <= k; d++) {
        visit(cellKey(cx + d, cz - k));
        visit(cellKey(cx + d, cz + k));
      }
      for (let d = -k + 1; d <= k - 1; d++) {
        visit(cellKey(cx - k, cz + d));
        visit(cellKey(cx + k, cz + d));
      }
    }
    if (best <= k * GRID_CELL) return best;
  }
  return best;
}

function scanRoadDistance(roads: readonly RoadLine[], x: number, z: number): number {
  let best = Infinity;
  for (const r of roads) {
    for (let k = 1; k < r.line.length; k++) {
      const [ax, az] = r.line[k - 1];
      const [bx, bz] = r.line[k];
      const ex = bx - ax;
      const ez = bz - az;
      const len2 = ex * ex + ez * ez;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2)) : 0;
      best = Math.min(best, Math.hypot(x - ax - t * ex, z - az - t * ez) - r.width / 2);
    }
  }
  return best;
}

export function buildGrounds(scene: THREE.Scene): void {
  buildRoads(scene);
  buildCampusLawn(scene);
  buildPitch(scene);
}

/** OSM roads and paths: one draw call per surface, with round patches where a road turns sharply. */
function buildRoads(scene: THREE.Scene): void {
  const groups = new Map<number, THREE.BufferGeometry[]>();
  for (const r of osmRoadLines()) {
    if (r.color === PAVERS) continue; // paving.ts, with their kerbs (campus.ts buildCampus)
    const list = groups.get(r.color) ?? [];
    list.push(roadStrip(r.line, r.width, r.layer));
    for (const [x, z] of [r.line[0], r.line[r.line.length - 1]]) {
      list.push(new THREE.CircleGeometry(r.width / 2, 12).toNonIndexed().rotateX(-Math.PI / 2).translate(x, r.layer, z).deleteAttribute('uv'));
    }
    groups.set(r.color, list);
  }
  for (const [color, list] of groups) {
    // Earth roads get the laterite texture, a little paler than the ground: packed down and dusty.
    // Asphalt roads get the asphalt texture; concrete and paving get the concrete texture.
    let material: THREE.Material;
    if (color === EARTH) {
      material = groundMaterial('earth', 0xffffff, 1.15);
    } else if (color === TARMAC) {
      material = pavementMaterial('asphalt');
    } else if (color === CONCRETE || color === PAVING) {
      material = pavementMaterial('concrete', new THREE.Color(color).getHex());
    } else {
      material = lambert({ color });
    }
    scene.add(single(`osm roads ${color.toString(16)}`, mergeGeometries(list), material));
  }
}

/**
 * [osm] The university's land inside the front wall, as lawn, and west of the gate out to the wall along Poly Road
 * (westLawnRing). East of the gate, outside the wall, approach.ts lays the lawn up to Gbalave Street.
 */
function buildCampusLawn(scene: THREE.Scene): void {
  const inside = clipBelowZ(OSM_CAMPUS, -0.2);
  scene.add(single('campus lawn', mergeGeometries([flatRing(inside, LAYER.lawn), flatRing(westLawnRing(), LAYER.lawn)]), groundMaterial('grass')));
}

/**
 * [osm][satellite][photo] The campus's land west of the gate past the front's line (z -0.2): the lawn behind the wall
 * along Poly Road, round to where the wall meets the campus outline again (WEST.fence), and back along that outline.
 */
export function westLawnRing(): number[] {
  const f = WEST.fence;
  const [lx, lz] = f[f.length - 1];
  // The campus outline runs on from the wall's far end: down to the front's line.
  let next = 0;
  for (let i = 0; i < OSM_CAMPUS.length; i += 2) if (Math.hypot(OSM_CAMPUS[i] - lx, OSM_CAMPUS[i + 1] - lz) < 0.5) next = (i + 2) % OSM_CAMPUS.length;
  const [nx, nz] = [OSM_CAMPUS[next], OSM_CAMPUS[next + 1]];
  const t = (-0.2 - lz) / (nz - lz);
  const ring = [f[1][0], -0.2];
  for (const [x, z] of f.slice(1)) ring.push(x, z);
  ring.push(lx + t * (nx - lx), -0.2);
  return ring;
}

/** The part of a ring with z <= limit (Sutherland–Hodgman against one line). */
export function clipBelowZ(ring: readonly number[], limit: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length;
    const [ax, az, bx, bz] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
    const aIn = az <= limit;
    const bIn = bz <= limit;
    if (aIn) out.push(ax, az);
    if (aIn !== bIn) {
      const t = (limit - az) / (bz - az);
      out.push(ax + t * (bx - ax), limit);
    }
  }
  return out;
}

/**
 * Ho Poly Park: [osm] the outline of the field; [guess] a full-size pitch's markings fitted inside it, goals at
 * both ends. Goalposts are solid (small rings in userData.solidRings).
 */
function buildPitch(scene: THREE.Scene): void {
  const pitch = OSM_PITCHES.find((p) => p.sport === 'soccer');
  if (pitch) drawFootballPitch(scene, pitch.ring);
}

/**
 * A football pitch on an OSM outline: worn grass, standard markings fitted inside it with 4 m to run off, and white
 * goals (solid posts). `inset` shrinks the markings further, for a pitch inside a running track.
 */
export function drawFootballPitch(scene: THREE.Scene, ring: readonly number[], name = '', inset = 0): void {
  const pre = name ? `${name} ` : '';
  scene.add(single(`${pre}pitch grass`, flatRing(ring, LAYER.paving), groundMaterial('grass', PITCH, 1.3)));

  const r = bestRect(ring as number[]);
  const L = Math.min(r.halfL - 4 - inset, 52.5); // [guess] half the length of the markings, run-off of at least 4 m
  const W = Math.min(r.halfW - 4 - inset, 34); // [guess] half the width
  const [ux, uz, vx, vz] = [r.ux, r.uz, -r.uz, r.ux];
  const at = (u: number, v: number): Point2 => [r.cx + ux * u + vx * v, r.cz + uz * u + vz * v];
  const lines: THREE.BufferGeometry[] = [];
  const seg = (u0: number, v0: number, u1: number, v1: number) => lines.push(roadStrip([at(u0, v0), at(u1, v1)], 0.12, LAYER.lines));
  const box = (u0: number, v0: number, u1: number, v1: number) => {
    seg(u0, v0, u1, v0);
    seg(u1, v0, u1, v1);
    seg(u1, v1, u0, v1);
    seg(u0, v1, u0, v0);
  };
  box(-L, -W, L, W);
  seg(0, -W, 0, W);
  const circle = (cu: number, cv: number, rad: number, from = 0, to = Math.PI * 2) => {
    const n = 40;
    for (let k = 0; k < n; k++) {
      const a0 = from + ((to - from) * k) / n;
      const a1 = from + ((to - from) * (k + 1)) / n;
      seg(cu + rad * Math.cos(a0), cv + rad * Math.sin(a0), cu + rad * Math.cos(a1), cv + rad * Math.sin(a1));
    }
  };
  circle(0, 0, 9.15);
  for (const s of [-1, 1]) {
    box(s * L, -20.15, s * (L - 16.5), 20.15); // penalty area
    box(s * L, -9.15, s * (L - 5.5), 9.15); // goal area
    circle(s * (L - 11), 0, 0.2); // penalty spot
  }
  scene.add(single(`${pre}pitch lines`, mergeGeometries(lines), lambert({ color: LINE })));

  // Goals: white posts and crossbar, 7.32 m by 2.44 m, on the goal lines.
  const parts: THREE.BufferGeometry[] = [];
  const rings: number[][] = [];
  const angle = Math.atan2(uz, ux);
  for (const s of [-1, 1]) {
    for (const v of [-3.66, 3.66]) {
      const [x, z] = at(s * L, v);
      parts.push(new THREE.BoxGeometry(0.12, 2.44, 0.12).rotateY(-angle).translate(x, 1.22, z));
      rings.push(square(x, z, 0.08, angle));
    }
    const [x, z] = at(s * L, 0);
    parts.push(new THREE.BoxGeometry(0.12, 0.12, 7.44).rotateY(-angle).translate(x, 2.44, z));
  }
  const goals = single(`${pre}goals`, mergeGeometries(parts), lambert({ color: 0xffffff }));
  goals.userData.solidRings = rings;
  scene.add(goals);
}

/** A square of half-size h round (x, z), turned by `angle` (radians, from +x towards +z), as a ring. */
function square(x: number, z: number, h: number, angle: number): number[] {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const out: number[] = [];
  for (const [u, v] of [[-h, -h], [h, -h], [h, h], [-h, h]]) out.push(x + u * c - v * s, z + u * s + v * c);
  return out;
}

/**
 * Where a tree may stand: off every road and path, at least 3 m from any building, off the pitch, clear of
 * anything solid built by hand, and at least 1.2 m from every outline in `keepClear` (compound walls and the
 * ground in front of their gates, street.ts).
 */
export function treeSpace(buildings: readonly Footprint[], roads: readonly RoadLine[], solids: readonly Rect[], keepClear: readonly Ring[] = []): (x: number, z: number) => boolean {
  const cell = 24;
  const grid = new Map<string, number[][]>();
  const near = new Map<string, number[][]>();
  const add = (ring: Ring, into = grid) => {
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < ring.length; i += 2) [x0, x1, z0, z1] = [Math.min(x0, ring[i]), Math.max(x1, ring[i]), Math.min(z0, ring[i + 1]), Math.max(z1, ring[i + 1])];
    for (let ix = Math.floor((x0 - 3) / cell); ix <= Math.floor((x1 + 3) / cell); ix++) {
      for (let iz = Math.floor((z0 - 3) / cell); iz <= Math.floor((z1 + 3) / cell); iz++) {
        const k = `${ix},${iz}`;
        const list = into.get(k);
        if (list) list.push(ring as number[]);
        else into.set(k, [ring as number[]]);
      }
    }
  };
  for (const b of buildings) add(b.ring);
  for (const p of OSM_PITCHES) add(p.ring);
  // The auditorium is hollow now (auditorium.ts): only its walls are solid, so its outline keeps trees out of the hall.
  const au = WEST.auditorium;
  add([au.minX, au.minZ, au.maxX, au.minZ, au.maxX, au.maxZ, au.minX, au.maxZ]);
  // So is the Asogli Complex (asogli.ts): its wings keep trees out, its courtyard doesn't.
  for (const w of asogliWings()) add([w.minX, w.minZ, w.maxX, w.minZ, w.maxX, w.maxZ, w.minX, w.maxZ]);
  for (const r of keepClear) add(r, near);
  return (x, z) => {
    const k = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
    for (const ring of grid.get(k) ?? []) {
      if (pointInRing(x, z, ring) || distanceToRing(x, z, ring) < 3) return false;
    }
    for (const ring of near.get(k) ?? []) {
      if (pointInRing(x, z, ring) || distanceToRing(x, z, ring) < 1.2) return false;
    }
    if (solids.some((s) => x > s.minX - 2 && x < s.maxX + 2 && z > s.minZ - 2 && z < s.maxZ + 2)) return false;
    return roadDistance(roads, x, z) > 1.5;
  };
}

/** Hand-built parts of the scene that have their own trees, from photos: the front campus and the approach. */
const OWN_TREES: Rect[] = [
  { minX: -66, maxX: 66, minZ: -186, maxZ: 0 }, // the front campus, gate to roundabout (campus.ts)
  { minX: -60, maxX: 60, minZ: 0, maxZ: 175 }, // the approach outside the gate (approach.ts)
];

/** Smooth noise over the ground, 0..1, with features about `scale` metres across: where the groves are. */
function groveNoise(x: number, z: number, scale: number): number {
  const h = (i: number, j: number) => {
    let n = Math.imul(i, 73856093) ^ Math.imul(j, 19349663);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const fx = x / scale;
  const fz = z / scale;
  const [i, j] = [Math.floor(fx), Math.floor(fz)];
  const s = (t: number) => t * t * (3 - 2 * t);
  const [tx, tz] = [s(fx - i), s(fz - j)];
  const a = h(i, j) + (h(i + 1, j) - h(i, j)) * tx;
  const b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * tx;
  return a + (b - a) * tz;
}

/**
 * [guess] Trees for everywhere the hand-built scene does not already plant them: groves and single trees where
 * a slow noise says so (thick on campus land, thinner in town, with open lawns between), and rows of shade
 * trees along both sides of the campus roads. No two trees closer than 4.5 m, counting `planted`.
 */
export function treeSpots(clear: (x: number, z: number) => boolean, planted: readonly TreeSpot[]): TreeSpot[] {
  const rand = seeded(2026);
  const out: TreeSpot[] = [];
  const near = new Map<string, TreeSpot[]>();
  const keyOf = (x: number, z: number) => `${Math.floor(x / 5)},${Math.floor(z / 5)}`;
  const free = (x: number, z: number) => {
    const [i, j] = [Math.floor(x / 5), Math.floor(z / 5)];
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        for (const t of near.get(`${i + di},${j + dj}`) ?? []) if (Math.hypot(t.x - x, t.z - z) < 4.5) return false;
      }
    }
    return true;
  };
  const plant = (t: TreeSpot) => {
    const k = keyOf(t.x, t.z);
    const list = near.get(k);
    if (list) list.push(t);
    else near.set(k, [t]);
  };
  for (const t of planted) plant(t);
  const tryPlant = (t: TreeSpot) => {
    if (OWN_TREES.some((a) => t.x > a.minX && t.x < a.maxX && t.z > a.minZ && t.z < a.maxZ)) return;
    if (!free(t.x, t.z) || !clear(t.x, t.z)) return;
    plant(t);
    out.push(t);
  };

  // Rows along the campus roads, one each side, every 12 m or so, with gaps.
  for (const r of osmRoadLines()) {
    if (r.width < 4 || r.color === EARTH) continue;
    for (let k = 1; k < r.line.length; k++) {
      const [ax, az] = r.line[k - 1];
      const [bx, bz] = r.line[k];
      const len = Math.hypot(bx - ax, bz - az);
      const [nx, nz] = [-(bz - az) / len, (bx - ax) / len];
      for (let d = 6; d < len - 4; d += 11 + rand() * 3) {
        const [cx, cz] = [ax + ((bx - ax) * d) / len, az + ((bz - az) * d) / len];
        if (!pointInRing(cx, cz, OSM_CAMPUS)) continue;
        for (const side of [-1, 1]) {
          if (rand() < 0.3) continue;
          const off = r.width / 2 + 3 + rand() * 1.5;
          tryPlant({ x: cx + nx * off * side, z: cz + nz * off * side, kind: rand() < 0.75 ? 'shade' : 'tall', size: 1 + rand() * 0.2 });
        }
      }
    }
  }

  // Groves and single trees everywhere else.
  const step = 8;
  for (let x = GROUND.minX + step / 2; x < GROUND.maxX; x += step) {
    for (let z = GROUND.minZ + step / 2; z < GROUND.maxZ; z += step) {
      const tx = x + (rand() - 0.5) * step * 0.9;
      const tz = z + (rand() - 0.5) * step * 0.9;
      const campus = pointInRing(tx, tz, OSM_CAMPUS);
      const grove = groveNoise(tx + 1000, tz + 1000, 60) * 0.7 + groveNoise(tx, tz, 23) * 0.3;
      const chance = campus ? 0.04 + 0.7 * smoothstep(0.42, 0.72, grove) : 0.02 + 0.3 * smoothstep(0.5, 0.8, grove);
      if (rand() > chance) continue;
      const roll = rand();
      const kind = roll < (campus ? 0.1 : 0.2) ? 'palm' : roll < 0.38 ? 'tall' : 'shade';
      tryPlant({ x: tx, z: tz, kind, size: 0.85 + grove * 0.5 });
    }
  }
  return out;
}

const smoothstep = (e0: number, e1: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * Which 1 m squares grow grass (grass.ts): lawn on the campus land inside the wall, the lawn outside it and the
 * pitch; weeds on bare earth everywhere else; nothing on roads, paths, paving, or under anything solid.
 */
export function grassMask(solids: readonly Rect[], rings: readonly (readonly number[])[]): GrassMask {
  const b = BOUNDS;
  const mask = new GrassMask({ minX: b.minX - 40, maxX: b.maxX + 40, minZ: b.minZ - 40, maxZ: b.maxZ + 40 });
  mask.fillRing(clipBelowZ(OSM_CAMPUS, -0.2), GROWTH.lawn);
  mask.fillRing(outsideLawnRing(), GROWTH.lawn);
  mask.fillRing(westLawnRing(), GROWTH.lawn);
  for (const p of OSM_PITCHES) mask.fillRing(p.ring, GROWTH.lawn);
  for (const r of allRoads()) mask.fillLine(r.line, r.width + 0.4, GROWTH.bare);
  for (const [line, width] of approachRoads()) mask.fillLine(line, width + 2 * APPROACH.shoulder, GROWTH.bare);
  const s = APPROACH.splitEnd;
  const paved: Rect[] = [
    WEST.apron, WEST.path, WEST.serviceRoad, WEST.carPark, WEST.canopyRow, WEST.backDrive, EAST.path, EAST.drive, EAST.serviceRoad, EAST.carPark, EAST.asogliPark, EAST.benches,
    { minX: -ACCESS_HALF_WIDTH - 2.6, maxX: ACCESS_HALF_WIDTH + 2.6, minZ: 0, maxZ: s }, // split carriageways and their paths
  ];
  for (const r of [...paved, ...asogliWings(), ...ASOGLI_PAVING]) mask.fillRect(r, GROWTH.bare, 0.2);
  mask.fillDisc(0, ROUNDABOUT.z, ROUNDABOUT.road, GROWTH.bare);
  mask.fillLine(WEST.drive.line, WEST.drive.width + 0.4, GROWTH.bare);
  mask.fillRect(WEST.porchApron, GROWTH.bare, 0.2);
  for (const [x, z, sx, sz, r] of WEST.lawnCorners) mask.fillRing(filletRing(x, z, sx, sz, r), GROWTH.bare);
  for (const r of solids) mask.fillRect(r, GROWTH.bare, 0.2);
  for (const r of rings) mask.fillRing(r, GROWTH.bare);
  return mask;
}
