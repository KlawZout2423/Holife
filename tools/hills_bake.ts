// Fits the bare ground to the town that stands on it, and writes public/terrain/hills.bin for src/scene/hills.ts.
// The second of two steps (docs/hills.md); the first, tools/hills_ground.py, measures the bare ground.
//
//   npm run hills
//
// Run it again after moving roads or buildings (tests/hillsTown.test.ts fails when the file no longer fits the town).
//
// The height maps see nothing smaller than about 60 m, so on the bare ground every road would lean with the hillside
// and every floor would slope. Here the game's own roads, roofs and paving are laid over it and hills_solver.ts finds
// the smoothest ground close to it on which they are level, as the people who built them did.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { linePaths } from '../src/busRoute.ts';
import { collidersFromScene } from '../src/colliders.ts';
import { buildApproach } from '../src/scene/approach.ts';
import { buildAutoQuarter } from '../src/scene/automobile.ts';
import { buildCampus } from '../src/scene/campus.ts';
import { buildDownloadedDetails } from '../src/scene/downloadedDetails.ts';
import { bestRect, osmFootprints } from '../src/scene/footprints.ts';
import { buildGate } from '../src/scene/gate.ts';
import { allRoads, GROUND, type RoadLine } from '../src/scene/grounds.ts';
import { HILLS, Hills, packHills } from '../src/scene/hills.ts';
import { LAYER } from '../src/scene/kit.ts';
import { BOUNDS } from '../src/scene/layout.ts';
import { OSM_CAMPUS, OSM_PITCHES } from '../src/scene/osmData.ts';
import { OSM_TOWN_AREAS } from '../src/scene/osmTown.ts';
import { surveyMawuli } from '../src/scene/mawuli.ts';
import { buildNogora } from '../src/scene/nogora.ts';
import { buildNov29Decor } from '../src/scene/nov29Decor.ts';
import { buildPerimeter } from '../src/scene/perimeter.ts';
import { buildShowroom } from '../src/scene/showroom.ts';
import { distanceToRing, pointInRing, type Ring } from '../src/walls.ts';
import { solveEarthworks, type Plot } from './hills_solver.ts';

/** How the ground is shaped. Distances in metres; the weights only mean something against each other. */
export const SHAPING = {
  /** How much the ground keeps to its measured height: in the open, close to anything built, on plots. */
  keep: { open: 1, near: 0.15, plot: 0.3 },
  /** Roads are laid first, on the bare ground; then this is how firmly they stay put while the plots are cut in beside them. */
  road: { laying: 0.5, laid: 24 },
  /** From this far to this far off anything built, `keep` goes from `near` to `open`. */
  nearTo: [2, 16],
  /** How much it resists bending: steps become banks about 8 m long. */
  bend: 16,
  /** How much a road resists leaning sideways and bending along its length; a footpath is softer. */
  roadTilt: 600,
  pathTilt: 20,
  roadRun: 200,
  /** Level this far past a road's edge. */
  verge: 1.5,
  /** A side road is free to lean this close to the edge of the road it meets, so that road keeps its own climb. */
  giveWay: 8,
  /** An earth road wider than this (the graded one to Mirage, its junction) follows the hillside more: its tilt is divided by the square of how much wider it is. */
  wide: 12,
  /** A paved road wider than that (the boulevard) was built level whatever stands beside it: its tilt counts this many times over. */
  broad: 8,
  /** How much paved yards and the strips between buildings resist sloping: slopes spread out evenly over them. */
  yard: 4,
  gap: 0.6,
  /** Banks steeper than this are eased, in so many rounds, up to this many times harder. */
  bank: { slope: 0.16, rounds: 4, most: 60 },
  /** Roads climbing harder than this are eased in the same rounds, this much at first and up to so many times that. */
  climb: { slope: 0.1, start: 2, most: 60 },
  /** Ground moved more than this (m) lets go of its measured height, so a big cut or fill gets a long bank. */
  moved: 0.4,
  /**
   * [user] However steep the land, builders here fill under a building with sand until its floor is level; they don't
   * dig it in. So a plot comes up to the highest ground and road under and beside it (`side`: 1 the highest point, 0.5
   * the middle) and holds there this firmly, and the low side stands on the fill. The compound is levelled with it:
   * open ground this many points out (`yard`, the nearest first) is brought down to the floor, this firmly.
   */
  fill: { side: 0.96, keep: 24, yard: [24, 8] },
  /**
   * Buildings whose height above the gate is known from pictures as well as from the maps, and how firmly they keep to
   * it: the banks and steps beside them take the difference up instead.
   * [photo] the user's, square on from across the boulevard (2026-11-25): the floor lines of the auditorium's near block
   * and of the face behind it meet at the eye, 4.5 m over its floor, and the wall's foot is 1.8 m over that floor
   * (0.9 to 2.5). [copernicus][alos] the ground under the Asogli block is 5 m over the ground under the auditorium.
   */
  known: [
    { x: -42, z: -29, h: -0.3, name: 'G. M. Afeti Auditorium and F. O. Kwami Block' },
    { x: 25, z: -23, h: 4.4, name: 'Asogli Complex' },
  ],
  knownKeep: 60,
  /** Buildings closer than this share a plot if the ground falls less than `together` across them both. */
  touching: 0.6,
  together: 1.2,
  /** Campus buildings within this distance share a level quad terrace (prevents shared 2 m grid cells twisting corners). */
  campusTouching: 2.0,
  campusTogether: 1.4,
  /** The hand-built row of shops on Poly Road climbs with the street, a shop at a time (length over width, length, fall). */
  row: { aspect: 4, length: 35, fall: 0.8 },
  /** How far the simplified surface may be from this: on roads and plots, in the open, and beyond the walkable world. */
  slack: { built: 0.03, open: 0.06, far: 0.25 },
};

const { minX, minZ, cell, cols, rows } = HILLS;
const gridX = (i: number) => minX + i * cell;
const gridZ = (j: number) => minZ + j * cell;

/** The part of the grid worked on: the town and 60 m round it. Past that the bare ground stays as measured. */
const WORK = {
  i0: Math.floor((GROUND.minX - 60 - minX) / cell),
  i1: Math.ceil((GROUND.maxX + 60 - minX) / cell),
  j0: Math.floor((GROUND.minZ - 60 - minZ) / cell),
  j1: Math.ceil((GROUND.maxZ + 60 - minZ) / cell),
};
const wide = WORK.i1 - WORK.i0 + 1;
const deep = WORK.j1 - WORK.j0 + 1;
const workX = (i: number) => gridX(WORK.i0 + i);
const workZ = (j: number) => gridZ(WORK.j0 + j);
/** A point of the part worked on, as a point of the whole grid. */
const onGrid = (v: number) => (WORK.j0 + Math.floor(v / wide)) * cols + WORK.i0 + (v % wide);

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// --- the bare ground ------------------------------------------------------------------------------------------------

/** tools/hills/ground.json on the hills' grid, smoothly (Catmull-Rom) between its points. */
export function bareGround(): Float64Array {
  const g = JSON.parse(readFileSync(new URL('./hills/ground.json', import.meta.url), 'utf8')) as { minX: number; minZ: number; step: number; cols: number; rows: number; cm: number[] };
  const at = (i: number, j: number) => g.cm[Math.min(g.rows - 1, Math.max(0, j)) * g.cols + Math.min(g.cols - 1, Math.max(0, i))] / 100;
  const spline = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const out = new Float64Array(cols * rows);
  const column = new Float64Array(4);
  for (let j = 0; j < rows; j++) {
    const w = (gridZ(j) - g.minZ) / g.step;
    const q = Math.min(g.rows - 2, Math.floor(w));
    for (let i = 0; i < cols; i++) {
      const u = (gridX(i) - g.minX) / g.step;
      const p = Math.min(g.cols - 2, Math.floor(u));
      for (let k = 0; k < 4; k++) column[k] = spline(at(p - 1, q - 1 + k), at(p, q - 1 + k), at(p + 1, q - 1 + k), at(p + 2, q - 1 + k), u - p);
      out[j * cols + i] = spline(column[0], column[1], column[2], column[3], w - q);
    }
  }
  return out;
}

// --- what stands on it ----------------------------------------------------------------------------------------------

/** The town as the earthworks need it, in 1 m squares over the part worked on. */
export interface Survey {
  /** 1 where there is a roof (or a slab, or an awning) over a person's head, in the parts of the town built by hand. */
  roofed: Uint8Array;
  /** 1 on hand-laid paving, concrete and tarmac. */
  paved: Uint8Array;
  wide: number;
  deep: number;
  /** Outlines of the OpenStreetMap buildings the game draws, and of the models set down whole beside them. */
  buildings: Ring[];
  /** Pitches and courts: flat, but free to lean with the ground. */
  pitches: Ring[];
  roads: RoadLine[];
}

/**
 * The outlines of the big models put down in the town (an apartment block, a coach): rigid, so they need level ground
 * too. The models only load in the browser; their solid parts are known here. The furniture stands in buildings.
 */
function modelRings(): Ring[] {
  const models = new THREE.Scene();
  buildNov29Decor(models);
  buildDownloadedDetails(models);
  const rings: Ring[] = [];
  models.traverse((o) => {
    for (const r of (o.userData.solidRings as Ring[] | undefined) ?? []) {
      const b = bestRect(r);
      if (2 * b.halfL > 2.5) rings.push(r);
    }
  });
  return rings;
}

export function surveyTown(): Survey {
  const scene = new THREE.Scene();
  buildApproach(scene);
  buildGate(scene);
  buildCampus(scene);
  buildAutoQuarter(scene);
  buildPerimeter(scene);
  buildNogora(scene);
  buildShowroom(scene);
  surveyMawuli(scene); // the portico and its apron, not the walls
  const solids = collidersFromScene(scene);
  const [w, d] = [(wide - 1) * cell, (deep - 1) * cell];
  const [x0, z0] = [workX(0), workZ(0)];
  const s: Survey = {
    roofed: new Uint8Array(w * d), paved: new Uint8Array(w * d), wide: w, deep: d,
    buildings: [...osmFootprints(solids).kept.map((f) => f.ring), ...modelRings()],
    pitches: [...OSM_PITCHES, ...OSM_TOWN_AREAS.filter((a) => a.kind === 'pitch')].map((p) => p.ring),
    roads: allRoads(),
  };
  const cover = (mask: Uint8Array, p: readonly THREE.Vector3[]) => {
    const [a, b, c] = p;
    const j0 = Math.max(0, Math.ceil(Math.min(a.z, b.z, c.z) - z0 - 0.5));
    const j1 = Math.min(d - 1, Math.floor(Math.max(a.z, b.z, c.z) - z0 - 0.5));
    for (let j = j0; j <= j1; j++) {
      // where this row of square middles crosses the triangle
      const z = z0 + j + 0.5;
      let [from, to] = [Infinity, -Infinity];
      for (const [e, f] of [[a, b], [b, c], [c, a]]) {
        if (Math.min(e.z, f.z) > z || Math.max(e.z, f.z) < z || e.z === f.z) continue;
        const x = e.x + ((z - e.z) / (f.z - e.z)) * (f.x - e.x);
        [from, to] = [Math.min(from, x), Math.max(to, x)];
      }
      for (let i = Math.max(0, Math.ceil(from - x0 - 0.5)); i <= Math.min(w - 1, Math.floor(to - x0 - 0.5)); i++) mask[j * w + i] = 1;
    }
  };
  // Models that only load in the browser are known here by the boxes that keep people out of them.
  for (const r of solids) {
    if (r.maxX - r.minX < 3 || r.maxZ - r.minZ < 3 || (r.top ?? 0) < 1.9) continue;
    const [p, q, t, u] = [[r.minX, r.minZ], [r.maxX, r.minZ], [r.maxX, r.maxZ], [r.minX, r.maxZ]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    cover(s.roofed, [p, q, t]);
    cover(s.roofed, [p, t, u]);
  }
  scene.updateMatrixWorld(true);
  const [m, n, e1, e2] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  scene.traverseVisible((o) => {
    const mesh = o as THREE.InstancedMesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    const corners = index ? index.count : pos.count;
    for (let k = 0; k < (mesh.isInstancedMesh ? mesh.count : 1); k++) {
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(k, m);
        m.premultiply(mesh.matrixWorld);
      } else m.copy(mesh.matrixWorld);
      for (let t = 0; t + 2 < corners; t += 3) {
        for (let c = 0; c < 3; c++) p[c].fromBufferAttribute(pos as THREE.BufferAttribute, index ? index.getX(t + c) : t + c).applyMatrix4(m);
        const low = Math.min(p[0].y, p[1].y, p[2].y);
        const high = Math.max(p[0].y, p[1].y, p[2].y);
        if (low < 1.9 && !(low > LAYER.earth + 0.005 && high < LAYER.lines - 0.005)) continue;
        n.crossVectors(e1.subVectors(p[1], p[0]), e2.subVectors(p[2], p[0]));
        if (Math.abs(n.y) > 0.3 * n.length()) cover(low < 1.9 ? s.paved : s.roofed, p);
      }
    }
  });
  return s;
}

// --- the plots ------------------------------------------------------------------------------------------------------

/**
 * Every building's and pitch's plot, as the grid points of the part worked on that each one holds. Outlines and road
 * lines in OpenStreetMap are each a few metres out, so some houses reach into the road: the road keeps its points.
 * (Roofs built by hand may stand over one: the main gate does.)
 */
export function plotsOf(s: Survey, base: Float64Array, onRoad: Uint8Array, onCarriageway: Uint8Array = onRoad): { plots: Plot[]; names: string[] } {
  const owner = new Int32Array(wide * deep).fill(-1);
  const away = new Float32Array(wide * deep).fill(Infinity);
  const groups: { leans: boolean; name: string }[] = [];
  const height = (v: number) => base[onGrid(v)];
  const isRow = (length: number, width: number, fall: number) => length > SHAPING.row.length && length > SHAPING.row.aspect * width && fall > SHAPING.row.fall;

  // Roofs built by hand: squares joined by a side or a corner are one building, the courtyards inside it too.
  const [cw, cd] = [wide - 1, deep - 1];
  const under = new Uint8Array(cw * cd);
  for (let j = 0; j < s.deep; j++) {
    for (let i = 0; i < s.wide; i++) {
      if (!s.roofed[j * s.wide + i]) continue;
      under[(j >> 1) * cw + (i >> 1)] = 1;
    }
  }
  const seen = new Uint8Array(cw * cd);
  for (let c0 = 0; c0 < under.length; c0++) {
    if (!under[c0] || seen[c0]) continue;
    const squares = [c0];
    seen[c0] = 1;
    let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let k = 0; k < squares.length; k++) {
      const [i, j] = [squares[k] % cw, Math.floor(squares[k] / cw)];
      [a0, a1, b0, b1] = [Math.min(a0, i), Math.max(a1, i), Math.min(b0, j), Math.max(b1, j)];
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const c = (j + dj) * cw + i + di;
          if (i + di < 0 || i + di >= cw || j + dj < 0 || j + dj >= cd || !under[c] || seen[c]) continue;
          seen[c] = 1;
          squares.push(c);
        }
      }
    }
    // The courtyards: what can't be reached from outside without crossing the building.
    const [bw, bd] = [a1 - a0 + 3, b1 - b0 + 3];
    const box = new Uint8Array(bw * bd);
    for (const c of squares) box[(Math.floor(c / cw) - b0 + 1) * bw + (c % cw) - a0 + 1] = 1;
    const outside = [0];
    box[0] = 2;
    while (outside.length) {
      const c = outside.pop()!;
      const [i, j] = [c % bw, Math.floor(c / bw)];
      for (const [p, q] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
        if (p < 0 || q < 0 || p >= bw || q >= bd || box[q * bw + p]) continue;
        box[q * bw + p] = 2;
        outside.push(q * bw + p);
      }
    }
    const k = groups.length;
    const midX = workX((a0 + a1 + 1) / 2);
    const midZ = workZ((b0 + b1 + 1) / 2);
    const campusHand = pointInRing(midX, midZ, OSM_CAMPUS);
    let [low, high] = [Infinity, -Infinity];
    for (let j = 1; j < bd - 1; j++) {
      for (let i = 1; i < bw - 1; i++) {
        if (box[j * bw + i] === 2) continue;
        const v = (b0 + j - 1) * wide + a0 + i - 1;
        for (const q of [v, v + 1, v + wide, v + wide + 1]) {
          owner[q] = k;
          away[q] = 0;
          [low, high] = [Math.min(low, height(q)), Math.max(high, height(q))];
        }
      }
    }
    // For hand-built campus blocks (Amatrol Lab, Automobile Dept, Octagon, etc.) that are NOT on the boulevard/drives,
    // extend 1 cell collar onto non-road squares so angled corners and roof eaves never drop off the flat plot.
    if (campusHand && Math.abs(midX) > 25 && midZ < -120) {
      const collar: number[] = [];
      for (let j = 1; j < bd - 1; j++) {
        for (let i = 1; i < bw - 1; i++) {
          if (box[j * bw + i] === 2) continue;
          const v = (b0 + j - 1) * wide + a0 + i - 1;
          for (const d of [-1, 1, -wide, wide, -wide - 1, -wide + 1, wide - 1, wide + 1]) {
            const q = v + d;
            if (q >= 0 && q < owner.length && owner[q] === -1 && !onCarriageway[q]) collar.push(q);
          }
        }
      }
      for (const q of collar) {
        owner[q] = k;
        away[q] = cell;
        [low, high] = [Math.min(low, height(q)), Math.max(high, height(q))];
      }
    }
    const [l, w] = [Math.max(a1 - a0, b1 - b0) + 1, Math.min(a1 - a0, b1 - b0) + 1].map((v) => v * cell);
    groups.push({ leans: isRow(l, w, high - low), name: `hand-built at ${midX.toFixed(0)}, ${midZ.toFixed(0)}` });
  }

  const ringInCampus = (r: Ring): boolean => {
    let [cx, cz] = [0, 0];
    for (let i = 0; i < r.length; i += 2) { cx += r[i]; cz += r[i + 1]; }
    return pointInRing(cx / (r.length / 2), cz / (r.length / 2), OSM_CAMPUS);
  };

  // Outlines: every grid point whose squares the building reaches into, which is about the cell size from it.
  // For campus buildings, footpaths never steal building corners or overhang cells (only driven carriageways outside the wall do).
  const claim = (ring: Ring, reach: number, k: number, campusBldg = false) => {
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < ring.length; i += 2) [x0, x1, z0, z1] = [Math.min(x0, ring[i]), Math.max(x1, ring[i]), Math.min(z0, ring[i + 1]), Math.max(z1, ring[i + 1])];
    const at = (v: number, from: number, n: number) => Math.min(n - 1, Math.max(0, (v - from) / cell));
    for (let j = Math.floor(at(z0 - reach, workZ(0), deep)); j <= Math.ceil(at(z1 + reach, workZ(0), deep)); j++) {
      for (let i = Math.floor(at(x0 - reach, workX(0), wide)); i <= Math.ceil(at(x1 + reach, workX(0), wide)); i++) {
        const [x, z] = [workX(i), workZ(j)];
        const d = pointInRing(x, z, ring) ? 0 : distanceToRing(x, z, ring);
        const v = j * wide + i;
        const blockedByRoad = campusBldg ? d > 0.5 && onCarriageway[v] === 1 : onRoad[v] === 1;
        if (d > reach || d >= away[v] || blockedByRoad) continue;
        owner[v] = k;
        away[v] = d;
      }
    }
  };
  const ringFall = (r: Ring) => {
    let [low, high] = [Infinity, -Infinity];
    for (let i = 0; i < r.length; i += 2) {
      const h = height(Math.min(deep - 1, Math.max(0, Math.round((r[i + 1] - workZ(0)) / cell))) * wide + Math.min(wide - 1, Math.max(0, Math.round((r[i] - workX(0)) / cell))));
      [low, high] = [Math.min(low, h), Math.max(high, h)];
    }
    return [low, high];
  };
  // Buildings that touch share a plot, the least sloping pairs first, as long as the fall across them all stays small.
  // On HTU Campus, closely spaced blocks (e.g. GCB/Zenith/Student Loan/Reading Room) share a single level quad terrace
  // so adjacent 2 m cells never twist their corners into crooked roofs.
  const isCampus = s.buildings.map(ringInCampus);
  const falls = s.buildings.map(ringFall);
  const parent = s.buildings.map((_, k) => k);
  const root = (k: number): number => (parent[k] === k ? k : (parent[k] = root(parent[k])));
  const pairs = [
    ...touchingPairs(s.buildings, SHAPING.touching).map(([a, b]) => [a, b, SHAPING.together] as const),
    ...touchingPairs(s.buildings, SHAPING.campusTouching)
      .filter(([a, b]) => isCampus[a] && isCampus[b])
      .map(([a, b]) => [a, b, SHAPING.campusTogether] as const),
  ];
  for (const [, a, b, limit] of pairs
    .map(([a, b, limit]) => [Math.max(falls[a][1], falls[b][1]) - Math.min(falls[a][0], falls[b][0]), a, b, limit] as const)
    .sort((p, q) => p[0] - q[0])) {
    const [p, q] = [root(a), root(b)];
    const [low, high] = [Math.min(falls[p][0], falls[q][0]), Math.max(falls[p][1], falls[q][1])];
    if (p === q || high - low > limit) continue;
    parent[p] = q;
    falls[q] = [low, high];
  }
  const groupOf = new Map<number, number>();
  s.buildings.forEach((ring, k) => {
    const r = root(k);
    let g = groupOf.get(r);
    if (g === undefined) {
      g = groups.length;
      groupOf.set(r, g);
      groups.push({ leans: false, name: `building at ${ring[0].toFixed(0)}, ${ring[1].toFixed(0)}` });
    }
    claim(ring, isCampus[k] ? cell * 1.15 : cell, g, isCampus[k]);
  });
  for (const ring of s.pitches) {
    claim(ring, 1, groups.length, false);
    groups.push({ leans: true, name: `pitch at ${ring[0].toFixed(0)}, ${ring[1].toFixed(0)}` });
  }

  const points: number[][] = groups.map(() => []);
  owner.forEach((k, v) => k >= 0 && points[k].push(v));
  const used = groups.map((g, k) => ({ ...g, points: Int32Array.from(points[k]) })).filter((g) => g.points.length > 0);
  return { plots: used, names: used.map((g) => g.name) };
}

/** Pairs of outlines that come within `gap` of each other. */
function touchingPairs(rings: readonly Ring[], gap: number): [number, number][] {
  const boxes = rings.map((r) => {
    const b = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < r.length; i += 2) [b[0], b[1], b[2], b[3]] = [Math.min(b[0], r[i]), Math.max(b[1], r[i]), Math.min(b[2], r[i + 1]), Math.max(b[3], r[i + 1])];
    return b;
  });
  const order = rings.map((_, k) => k).sort((a, b) => boxes[a][0] - boxes[b][0]);
  const near = (p: Ring, q: Ring) => {
    for (let i = 0; i < p.length; i += 2) if (pointInRing(p[i], p[i + 1], q) || distanceToRing(p[i], p[i + 1], q) < gap) return true;
    return false;
  };
  const out: [number, number][] = [];
  for (let m = 0; m < order.length; m++) {
    const a = order[m];
    for (let k = m + 1; k < order.length && boxes[order[k]][0] < boxes[a][1] + gap; k++) {
      const b = order[k];
      if (boxes[b][2] < boxes[a][3] + gap && boxes[b][3] > boxes[a][2] - gap && (near(rings[a], rings[b]) || near(rings[b], rings[a]))) out.push([a, b]);
    }
  }
  return out;
}

// --- the earthworks -------------------------------------------------------------------------------------------------

/** The ground fitted to the town, on the whole grid, and which points have something built on them (1 a road, 2 a plot, 3 a yard). */
export function shapeGround(s: Survey, base: Float64Array, log: (line: string) => void = () => {}): { h: Float64Array; built: Uint8Array; plots: Plot[]; names: string[] } {
  const S = SHAPING;
  const n = wide * deep;
  const built = new Uint8Array(cols * rows);

  const tilt = { a: new Float32Array(n), b: new Float32Array(n), c: new Float32Array(n) };
  const lay = roadLayer(s.roads);
  const { plots, names } = plotsOf(s, base, lay.points.on, lay.points.driven);
  log(`${plots.length} plots, ${plots.filter((p) => p.leans).length} of them free to lean`);
  for (let v = 0; v < n; v++) {
    const t = lay.squares.tilt[v];
    if (t > 0) {
      const [nx, nz] = [-lay.squares.tz[v], lay.squares.tx[v]];
      tilt.a[v] = t * nx * nx;
      tilt.b[v] = t * nx * nz;
      tilt.c[v] = t * nz * nz;
    }
  }
  const onRoad: number[] = [];
  for (let v = 0; v < n; v++) {
    const [i, j] = [v % wide, Math.floor(v / wide)];
    if (lay.points.run[v] > 0 && i > 0 && j > 0 && i < wide - 1 && j < deep - 1) onRoad.push(v);
    if (lay.points.on[v]) built[onGrid(v)] = 1;
  }
  for (let j = 0; j < s.deep; j += 2) {
    for (let i = 0; i < s.wide; i += 2) {
      const k = j * s.wide + i;
      if (s.paved[k] + s.paved[k + 1] + s.paved[k + s.wide] + s.paved[k + s.wide + 1] < 2) continue;
      const v = (j >> 1) * wide + (i >> 1);
      if (lay.squares.tilt[v] < S.yard) {
        tilt.a[v] += S.yard;
        tilt.c[v] += S.yard;
      }
      for (const q of [v, v + 1, v + wide, v + wide + 1]) if (!built[onGrid(q)]) built[onGrid(q)] = 3;
    }
  }
  for (const p of plots) for (const v of p.points) built[onGrid(v)] = 2;

  // The roads by themselves first: they follow the land, and the buildings are cut into it beside them.
  const low = new Float64Array(n);
  for (let v = 0; v < n; v++) low[v] = base[onGrid(v)];
  const pick = (from: Float32Array) => Float32Array.from(onRoad, (v) => from[v]);
  const run = { points: Int32Array.from(onRoad), weight: pick(lay.points.run), tx: pick(lay.points.tx), tz: pick(lay.points.tz) };
  const keep = new Float32Array(n).fill(S.keep.open);
  for (let v = 0; v < n; v++) if (lay.points.on[v]) keep[v] = S.road.laying;
  const works = { cols: wide, rows: deep, base: low, keep, bend: S.bend, tilt, run };
  const roads = solveEarthworks({ ...works, plots: [] });
  log(`roads laid in ${roads.steps} steps`);

  // Then everything. Close to anything built the ground gives way more easily, and slopes are spread out between one
  // thing and the next.
  const off = distanceFrom(n, wide, (v) => built[onGrid(v)] > 0);
  const close = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    close[v] = lay.points.on[v] ? S.road.laid : built[onGrid(v)] === 2 ? S.keep.plot : S.keep.near + (S.keep.open - S.keep.near) * smooth(S.nearTo[0], S.nearTo[1], off[v]);
    keep[v] = close[v];
    if (lay.points.on[v]) low[v] = roads.h[v];
  }
  for (const p of plots) {
    if (p.leans) continue;
    const reach = new Set(p.points);
    for (const v of p.points) for (const d of [1, -1, wide, -wide]) if (built[onGrid(v + d)] !== 2) reach.add(v + d);
    const ground = Float64Array.from(reach, (v) => low[v]).sort();
    const floor = ground[Math.round(S.fill.side * (ground.length - 1))];
    for (const v of p.points) {
      low[v] = floor;
      keep[v] = close[v] = S.fill.keep;
    }
  }
  for (const k of S.known) {
    const v = Math.round((k.z - workZ(0)) / cell) * wide + Math.round((k.x - workX(0)) / cell);
    const plot = plots.find((p) => p.points.includes(v));
    if (!plot) throw new Error(`nothing stands where the ${k.name} should`);
    for (const q of plot.points) {
      low[q] = k.h;
      keep[q] = close[q] = S.knownKeep;
    }
  }
  // The compounds, the nearest points of every plot first. A road only comes down beside the known ones: their own drives.
  // On HTU Campus plots, only pin uphill compound earth (`low[q] > floor`) so downhill lawns ease out smoothly
  // instead of pinning sheer 50-79% grass cliffs 2 m outside Kwami, Auditorium, and Asogli.
  const known = new Set(S.known.map((k) => plots.findIndex((p) => p.points.includes(Math.round((k.z - workZ(0)) / cell) * wide + Math.round((k.x - workX(0)) / cell)))));
  const campusPlot = new Set<number>();
  plots.forEach((p, k) => {
    const v0 = p.points[0];
    if (v0 !== undefined && pointInRing(workX(v0 % wide), workZ(Math.floor(v0 / wide)), OSM_CAMPUS)) campusPlot.add(k);
  });
  const yardOf = new Int32Array(n).fill(-1);
  const visited = new Int32Array(n).fill(-1);
  plots.forEach((p, k) => p.points.forEach((v) => { yardOf[v] = k; visited[v] = k; }));
  let edge = plots.flatMap((p) => (p.leans ? [] : [...p.points]));
  for (const firmly of S.fill.yard) {
    const next: number[] = [];
    for (const v of edge) {
      const k = visited[v];
      const floor = low[plots[k].points[0]];
      const softDownhill = campusPlot.has(k);
      for (const d of [1, -1, wide, -wide, wide + 1, wide - 1, 1 - wide, -1 - wide]) {
        const q = v + d;
        if (visited[q] !== -1 || (built[onGrid(q)] === 1 && !known.has(k))) continue;
        visited[q] = k;
        next.push(q);
        if (!softDownhill || low[q] > floor) {
          yardOf[q] = k;
          low[q] = Math.min(low[q], floor);
          keep[q] = close[q] = firmly;
        }
      }
    }
    edge = next;
  }
  const firm = { ...tilt };
  const ease = new Float32Array(n);
  const between = (v: number) => off[v] < S.nearTo[1] + 8 && lay.squares.tilt[v] < S.pathTilt / 2; // not on the roads: their climb is the land's
  for (let v = 0; v < n; v++) ease[v] = between(v) ? S.gap : 0;
  const climb = new Float32Array(n); // the same for roads, along their own direction only
  let h = roads.h;
  for (let round = 0; round <= S.bank.rounds; round++) {
    const { tx, tz } = lay.squares;
    tilt.a = firm.a.map((t, v) => t + ease[v] + climb[v] * tx[v] * tx[v]);
    tilt.b = firm.b.map((t, v) => t + climb[v] * tx[v] * tz[v]);
    tilt.c = firm.c.map((t, v) => t + ease[v] + climb[v] * tz[v] * tz[v]);
    const solved = solveEarthworks({ ...works, tilt, plots }, { start: h, settle: round < S.bank.rounds ? 2e-3 : 3e-4 });
    h = solved.h;
    let steep = 0;
    for (let v = 0; v < n - wide; v++) {
      if (v % wide === wide - 1) continue;
      const slope = Math.hypot(h[v + 1] + h[v + wide + 1] - h[v] - h[v + wide], h[v + wide] + h[v + wide + 1] - h[v] - h[v + 1]) / (2 * cell);
      if (slope > 2 * S.bank.slope) steep++;
      // a steep square is held back harder each round (and let go again if that turned out too much)
      if (between(v)) ease[v] = Math.min(S.gap * S.bank.most, Math.max(S.gap, ease[v] * (slope / S.bank.slope) ** 1.5));
      else if (lay.squares.tilt[v] > 0 && (climb[v] > 0 || slope > S.climb.slope)) climb[v] = Math.min(S.climb.start * S.climb.most, Math.max(S.climb.start, climb[v]) * (slope / S.climb.slope) ** 1.5);
    }
    for (let v = 0; v < n; v++) {
      // plots and their compounds hold, however far they were filled or cut
      if (yardOf[v] >= 0) continue;
      // a road lets go only where it is being eased
      if (!lay.points.on[v] || climb[v] > 0) keep[v] = close[v] / (1 + ((h[v] - low[v]) / S.moved) ** 2);
    }
    log(`round ${round}: settled in ${solved.steps} steps; ${((steep * cell * cell) / 1e4).toFixed(1)} ha steeper than ${(200 * S.bank.slope).toFixed(0)}%`);
  }
  const out = Float64Array.from(base);
  for (let v = 0; v < n; v++) out[onGrid(v)] = h[v];
  return { h: out, built, plots: plots.map((p) => ({ ...p, points: p.points.map(onGrid) })), names };
}

/** How far each point is (m, near enough) from the nearest one that `is`. */
function distanceFrom(n: number, across: number, is: (v: number) => boolean): Float32Array {
  const d = new Float32Array(n).fill(1e9);
  for (let v = 0; v < n; v++) if (is(v)) d[v] = 0;
  const [side, corner] = [cell, cell * Math.SQRT2];
  const pass = (v: number, s: number) => {
    const i = v % across;
    const back = i > 0;
    const on = i < across - 1;
    const inside = (q: number) => q >= 0 && q < n;
    if (s > 0 ? back : on) d[v] = Math.min(d[v], d[v - s] + side);
    if (!inside(v - s * across)) return;
    d[v] = Math.min(d[v], d[v - s * across] + side, s > 0 ? (back ? d[v - across - 1] + corner : 1e9) : on ? d[v + across + 1] + corner : 1e9, s > 0 ? (on ? d[v - across + 1] + corner : 1e9) : back ? d[v + across - 1] + corner : 1e9);
  };
  for (let v = 0; v < n; v++) pass(v, 1);
  for (let v = n - 1; v >= 0; v--) pass(v, -1);
  return d;
}

interface RoadLayer {
  /** For each square of the grid: how hard it resists leaning across the road, and the road's direction there. */
  squares: { tilt: Float32Array; tx: Float32Array; tz: Float32Array };
  /** For each point: how hard it resists bending along the road, its direction, whether on any road/path, and whether on a driven carriageway. */
  points: { run: Float32Array; tx: Float32Array; tz: Float32Array; on: Uint8Array; driven: Uint8Array };
}

/** The roads on the grid, the widest first: where a smaller one comes up to it, it gives way. */
function roadLayer(roads: readonly RoadLine[]): RoadLayer {
  const S = SHAPING;
  const n = wide * deep;
  const order = [...roads].sort((a, b) => b.width - a.width || Number(b.carriageway ?? false) - Number(a.carriageway ?? false));
  const zeros = () => new Float32Array(n);
  const out: RoadLayer = { squares: { tilt: zeros(), tx: zeros(), tz: zeros() }, points: { run: zeros(), tx: zeros(), tz: zeros(), on: new Uint8Array(n), driven: new Uint8Array(n) } };
  for (const [half, layer] of [[0.5, out.squares], [0, out.points]] as const) {
    // the nearest edge of a wider road so far, and that road's direction there
    const edge = new Float32Array(n).fill(Infinity);
    const [ex, ez] = [zeros(), zeros()];
    const best = new Float32Array(n).fill(Infinity);
    const [bx, bz] = [zeros(), zeros()];
    for (const r of order) {
      const reach = r.width / 2 + S.verge + cell + S.giveWay;
      const touched: number[] = [];
      for (let k = 1; k < r.line.length; k++) {
        const [[x0, z0], [x1, z1]] = [r.line[k - 1], r.line[k]];
        const len = Math.hypot(x1 - x0, z1 - z0);
        if (len < 1e-6) continue;
        const [tx, tz] = [(x1 - x0) / len, (z1 - z0) / len];
        const span = (a: number, b: number, from: number, count: number) => [Math.max(0, Math.ceil((Math.min(a, b) - reach - from) / cell - half)), Math.min(count - 1, Math.floor((Math.max(a, b) + reach - from) / cell - half))];
        const [i0, i1] = span(x0, x1, workX(0), wide);
        const [j0, j1] = span(z0, z1, workZ(0), deep);
        for (let j = j0; j <= j1; j++) {
          for (let i = i0; i <= i1; i++) {
            const [px, pz] = [workX(i + half) - x0, workZ(j + half) - z0];
            const t = Math.min(len, Math.max(0, px * tx + pz * tz));
            const d = Math.hypot(px - t * tx, pz - t * tz);
            const v = j * wide + i;
            if (d > reach || d >= best[v]) continue;
            if (best[v] === Infinity) touched.push(v);
            best[v] = d;
            bx[v] = tx;
            bz[v] = tz;
          }
        }
      }
      const driven = r.carriageway || r.width >= 4;
      const broad = r.layer !== LAYER.earth && r.width > S.wide ? S.broad : 1;
      const loose = r.layer === LAYER.earth ? Math.max(1, r.width / S.wide) ** 2 : 1;
      for (const v of touched) {
        const past = best[v] - r.width / 2;
        // free to lean beside a wider road, unless it is the same road carrying straight on
        const along = Math.abs(bx[v] * ex[v] + bz[v] * ez[v]);
        const own = Math.max(smooth(0, S.giveWay, edge[v]), smooth(0.8, 0.97, along) * (edge[v] < Infinity ? 1 : 0));
        const on = 1 - smooth(S.verge, S.verge + 2 * cell, past);
        const weight = (on * own) / loose;
        const strength = weight * broad * (driven ? S.roadTilt : S.pathTilt);
        if ('tilt' in layer) {
          if (strength > layer.tilt[v]) {
            layer.tilt[v] = strength;
            layer.tx[v] = bx[v];
            layer.tz[v] = bz[v];
          }
        } else {
          const along = weight * (driven ? S.roadRun : S.pathTilt);
          if (along > layer.run[v]) {
            layer.run[v] = along;
            layer.tx[v] = bx[v];
            layer.tz[v] = bz[v];
          }
          if (past < cell) layer.on[v] = 1;
          if (r.carriageway && past < 0.5) layer.driven[v] = 1;
        }
        if (past < edge[v]) {
          edge[v] = past;
          ex[v] = bx[v];
          ez[v] = bz[v];
        }
        best[v] = Infinity;
      }
    }
  }
  return out;
}

// --- the surface ----------------------------------------------------------------------------------------------------

/** The shaped ground as the triangles the game draws: coarser the farther from anything built. */
export function simplify(h: Float64Array, built: Uint8Array): Hills {
  const slack = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const v = j * cols + i;
      const [x, z] = [gridX(i), gridZ(j)];
      const past = Math.max(BOUNDS.minX - x, x - BOUNDS.maxX, BOUNDS.minZ - z, z - BOUNDS.maxZ, 0);
      slack[v] = built[v] && past < 60 ? SHAPING.slack.built : SHAPING.slack.open + (SHAPING.slack.far - SHAPING.slack.open) * smooth(20, 300, past);
    }
  }
  return Hills.from(h, slack);
}

/** The plots as the earthworks see them, for a town already surveyed. */
export function townPlots(s: Survey): { plots: Plot[]; names: string[] } {
  const lay = roadLayer(s.roads);
  const { plots, names } = plotsOf(s, bareGround(), lay.points.on, lay.points.driven);
  return { plots: plots.map((p) => ({ ...p, points: p.points.map(onGrid) })), names };
}

/** How the surface came out where people walk and drive: grades as m per m, with the place of each. */
export interface Measured {
  triangles: number;
  /** Along the middles of the roads for cars, the steepest first. */
  climbs: [number, string][];
  /** From side to side of them, the most level first. */
  leans: number[];
  /** The steepest place on the coach's way out and back. */
  coach: { out: [number, string]; back: [number, string] };
  /** The most a plot that should be level is out (m), and which one. */
  uneven: [number, string];
  /** How far open ground right beside each building stands over its floor (m), the worst first: it would look dug in. */
  dug: [number, string][];
}

export function measure(hills: Hills, town: { plots: Plot[]; names: string[] }, roads: readonly RoadLine[]): Measured {
  const b = BOUNDS;
  const beyond = (x: number, z: number) => x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ;
  let triangles = 0;
  for (let tj = 0; tj < (rows - 1) / HILLS.tile; tj++) for (let ti = 0; ti < (cols - 1) / HILLS.tile; ti++) triangles += hills.triangles(ti, tj).length / 3;
  const climbs: [number, string][] = [];
  const leans: number[] = [];
  for (const r of roads) {
    if (!r.carriageway) continue;
    for (let k = 1; k < r.line.length; k++) {
      const [[x0, z0], [x1, z1]] = [r.line[k - 1], r.line[k]];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const [tx, tz] = [(x1 - x0) / len, (z1 - z0) / len];
      for (let d = 4; d < len - 4; d += 8) {
        const [x, z] = [x0 + tx * d, z0 + tz * d];
        if (beyond(x, z)) continue;
        climbs.push([Math.abs(hills.at(x + 4 * tx, z + 4 * tz) - hills.at(x - 4 * tx, z - 4 * tz)) / 8, `${x.toFixed(0)}, ${z.toFixed(0)} (${r.width} m wide)`]);
        const w = r.width / 2;
        leans.push(Math.abs(hills.at(x - tz * w, z + tx * w) - hills.at(x + tz * w, z - tx * w)) / r.width);
      }
    }
  }
  climbs.sort((p, q) => q[0] - p[0]);
  leans.sort((p, q) => p - q);
  const steepest = (path: { pts: { x: number; z: number }[] }): [number, string] => {
    let worst: [number, string] = [0, ''];
    for (let k = 8; k < path.pts.length; k++) {
      const [p, q] = [path.pts[k - 8], path.pts[k]];
      if (beyond(p.x, p.z) || beyond(q.x, q.z)) continue;
      const g = Math.abs(hills.at(q.x, q.z) - hills.at(p.x, p.z)) / Math.max(1, Math.hypot(q.x - p.x, q.z - p.z));
      if (g > worst[0]) worst = [g, `${p.x.toFixed(0)}, ${p.z.toFixed(0)}`];
    }
    return worst;
  };
  const bus = linePaths(0);
  let uneven: [number, string] = [0, ''];
  town.plots.forEach((p, k) => {
    if (p.leans || beyond(gridX(p.points[0] % cols), gridZ(Math.floor(p.points[0] / cols)))) return;
    let [low, high] = [Infinity, -Infinity];
    for (const v of p.points) [low, high] = [Math.min(low, hills.h[v]), Math.max(high, hills.h[v])];
    if (high - low > uneven[0]) uneven = [high - low, town.names[k]];
  });
  // Open ground: not a road, and not the next building's own terrace, which may well stand higher.
  const owner = new Int32Array(cols * rows).fill(-1);
  town.plots.forEach((p, k) => p.points.forEach((v) => (owner[v] = k)));
  const road = new Uint8Array(cols * rows);
  roadLayer(roads).points.on.forEach((on, v) => on && (road[onGrid(v)] = 1));
  const around = [1, -1, cols, -cols, cols + 1, cols - 1, 1 - cols, -1 - cols];
  const dug: [number, string][] = [];
  town.plots.forEach((p, k) => {
    if (town.names[k].startsWith('pitch') || beyond(gridX(p.points[0] % cols), gridZ(Math.floor(p.points[0] / cols)))) return;
    let over = 0;
    for (const v of p.points) {
      for (const d of around) {
        const q = v + d;
        if (owner[q] >= 0 || road[q] || around.some((e) => owner[q + e] >= 0 && owner[q + e] !== k)) continue;
        over = Math.max(over, hills.h[q] - hills.h[v]);
      }
    }
    dug.push([over, town.names[k]]);
  });
  dug.sort((p, q) => q[0] - p[0]);
  return { triangles, climbs, leans, coach: { out: steepest(bus.out), back: steepest(bus.back) }, uneven, dug };
}

/** What to look at after a run: how steep the roads came out, how level the plots, how big the file. */
export function report(m: Measured, bytes: number): string[] {
  const pc = (v: number) => `${(v * 100).toFixed(1)}%`;
  const part = (list: number[], f: number) => pc(list[Math.floor(f * (list.length - 1))]);
  const climbs = m.climbs.map(([g]) => g).reverse();
  return [
    `${m.triangles} triangles, ${(bytes / 1024).toFixed(0)} KB`,
    `roads: half climb under ${part(climbs, 0.5)}, nine in ten under ${part(climbs, 0.9)}, 99 in 100 under ${part(climbs, 0.99)}; steepest ${m.climbs.slice(0, 6).map(([g, at]) => `${pc(g)} at ${at}`).join('; ')}`,
    `roads lean from side to side: half under ${part(m.leans, 0.5)}, nine in ten under ${part(m.leans, 0.9)}, 99 in 100 under ${part(m.leans, 0.99)}`,
    `the coach's way out: steepest ${pc(m.coach.out[0])} at ${m.coach.out[1]}; back: ${pc(m.coach.back[0])} at ${m.coach.back[1]}`,
    `plots: the least level is ${(m.uneven[0] * 100).toFixed(1)} cm out (${m.uneven[1]})`,
    `open ground over the floor beside it by more than 30 cm: ${m.dug.filter(([d]) => d > 0.3).length} of ${m.dug.length} buildings; worst ${m.dug.slice(0, 6).map(([d, at]) => `${d.toFixed(2)} m at the ${at}`).join('; ')}`,
  ];
}

function main(): void {
  const log = (line: string) => console.log(line);
  log('building the town to see what stands where');
  const survey = surveyTown();
  log(`${survey.buildings.length} buildings from the map, ${survey.roads.length} stretches of road`);
  const shaped = shapeGround(survey, bareGround(), log);
  const hills = simplify(shaped.h, shaped.built);
  const file = packHills(hills);
  report(measure(hills, shaped, survey.roads), file.length).forEach(log);
  const out = new URL('../public/terrain/hills.bin', import.meta.url);
  writeFileSync(out, file);
  log(`wrote ${out.pathname}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

/** For checks: which grid points are on a road, and which on paving. */
export function shapeInfo(s: Survey): { on: Uint8Array; paved: Uint8Array } {
  const [on, paved] = [new Uint8Array(cols * rows), new Uint8Array(cols * rows)];
  roadLayer(s.roads).points.on.forEach((o, v) => o && (on[onGrid(v)] = 1));
  for (let j = 0; j < s.deep; j++) for (let i = 0; i < s.wide; i++) if (s.paved[j * s.wide + i]) paved[onGrid((j >> 1) * wide + (i >> 1))] = 1;
  return { on, paved };
}
