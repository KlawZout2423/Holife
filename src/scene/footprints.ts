// Buildings from OpenStreetMap outlines (osmData.ts): the rest of the campus past the roundabout, and the town
// round it. Every outline is used as it is, at whatever angle it stands. Buildings in the walkable world have a
// real door and an inside (interiors.ts); the rest are solid through walls.ts.
// [osm] outline, name, storeys where tagged; [list] names and storeys from the footprint list (FOOTPRINTS.fromList);
// [photo] the older campus blocks are cream with grey sheet roofs, the octagon has green roofs; [guess] the rest:
// heights where nobody says, colours of town houses, windows, doors and name boards.
//
// A near-rectangular outline gets a hipped sheet roof over its best-fitting rectangle; anything else a flat
// concrete roof. Real surfaces: walls (wallKit.ts) are render, bare blocks or flaking paint, streaked by rain, with red
// earth splashed up their feet, sills and hoods at the windows near a road and a fascia board along the eaves; roofs
// (nature.ts) are corrugated zinc (older town houses) or painted long-span sheets (newer houses, the HTU blocks), the
// corrugations running down each slope; flat roofs are concrete. All buildings together are six draw calls (walls,
// two kinds of sheet roof, flat roofs, windows and doors, name boards), plus one per 48 m square for the insides,
// drawn only near the camera.
import * as THREE from 'three';
import type { Rect } from '../collision.ts';
import { pointInRing, shoelace, type Ring } from '../walls.ts';
import { approachRoads } from './approach.ts';
import { drawCorridor, drawPlinthBand, drawPorch } from './entrances.ts';
import { drawInterior, INSIDE, planInterior, solidPieces, WINDOW, type InteriorPlan } from './interiors.ts';
import { canvasTexture, fitText, lambert, single, withSeats } from './kit.ts';
import { pavementMaterial, plasterMaterial, sheetMaterial, SHEETS, type SheetKind } from './nature.ts';
import { NearOpenings } from './nearOpenings.ts';
import { doorFor, openingsMaterial, openingUv, windowFor } from './openings.ts';
import { QuadBatch } from './quadBatch.ts';
import { RealProps } from './realProps.ts';
import { BOUNDS, FOOTPRINTS, OCTAGON, TOWN, type FacadeName } from './layout.ts';
import { drawFacade, facadeHeight, FacadeParts, glassSpans, PARAPET } from './modern.ts';
import { ChunkedBatch } from './props.ts';
import { OSM_BUILDINGS, type OsmBuilding } from './osmData.ts';
import { OSM_TOWN_BUILDINGS, type OsmTownBuilding } from './osmTown.ts';
import { indoorMaterial, townWall, wallMaterial, type WallLook } from './wallKit.ts';

/** One building ready to draw: its outline and everything decided about it. */
export interface Footprint {
  id: number;
  name?: string;
  kind: string;
  campus: boolean;
  /** The school (or hospital) whose grounds it stands in, from OSM (osmTown.ts): Mawuli School's houses, say. */
  site?: string;
  levels: number;
  /** Ground to the eaves (or the top of the parapet on a flat roof). */
  height: number;
  ring: number[];
  /** The top of the roof: what the camera must stay in front of. */
  top: number;
  /** The best-fitting rectangle, when the outline fills enough of it for a hipped roof. */
  roofRect: OrientedRect | null;
  /** Its door and inside, when it can be walked into (set by buildFootprints). */
  interior?: InteriorPlan | null;
  /** A modern building's look (modern.ts): glass and aluminium panels, a flat roof behind a fascia. */
  facade?: FacadeName;
  /** Where its front is glass: [from, to] along the door side (set by buildFootprints, read by interiors.ts). */
  glass?: [number, number][];
}

/** A rectangle at any angle: centre, unit vector along its long side, half the length and half the width. */
export interface OrientedRect {
  cx: number;
  cz: number;
  ux: number;
  uz: number;
  halfL: number;
  halfW: number;
}

const CAMPUS_WALLS = [0xe6dccb, 0xefe4c8, 0xf3efe6, 0xe9e0cf]; // [photo] cream and off-white
const TOWN_WALLS = [0xefe6d2, 0xf2efe8, 0xe8d9a8, 0xe8c9a6, 0xbfd2dc, 0xcadcb6, 0xe2c4bc, 0xbab5ab, 0xe6dccb]; // [guess]
interface RoofLook {
  color: number;
  sheet: SheetKind;
}
/** [photo] grey long-span sheets, a few red. */
const CAMPUS_ROOFS: RoofLook[] = [0x8d9094, 0x8d9094, 0x8d9094, 0x7f8a8f, 0x9a4a32].map((color) => ({ color, sheet: 'span' }));
/** [guess] Town: rusted and grey galvanised zinc on the older houses, painted long-span on the newer ones. */
const TOWN_ROOFS: RoofLook[] = [
  { color: 0x7a5236, sheet: 'zinc' }, // rusted
  { color: 0x6e4a33, sheet: 'zinc' }, // rusted dark
  { color: 0x8d9094, sheet: 'zinc' }, // galvanised, still grey
  { color: 0x8a6a4c, sheet: 'zinc' }, // rust coming through
  { color: 0x9a4a32, sheet: 'span' }, // red
  { color: 0x6f7b85, sheet: 'span' }, // grey-blue
  { color: 0x4f6f8f, sheet: 'span' }, // blue
  { color: 0x5d7f62, sheet: 'span' }, // green
];
const GREEN_ROOF = 0x8fcaa6; // [photo] the octagon
const FLAT_ROOF = 0xe4e0d8; // times the concrete photo's own grey
const SOFFIT = 0xd8d0c0;
/** [guess] Fascia boards: white or cream on the campus, any house paint or dark timber in town. */
const CAMPUS_FASCIAS = [0xece7db, 0xece7db, 0xd8d2c4];
const TOWN_FASCIAS = [0xe6e0d3, 0x5f4634, 0x4d3a2d, 0x7a3b2c, 0xcfc7b6, 0x3f5f4a];
const FASCIA = 0.2;
/** Window sills and hoods. */
const TRIM = 0xd9d3c6;
/** Buildings this near a road (m) get the sills and hoods; from further off nobody can tell. */
const ROADSIDE = 24;
const LETTERS = '#1d5fb4'; // [photo] the same blue as the auditorium's name

const OVERHANG = 0.5; // [guess] eaves past the walls

/** [guess] How high a hipped roof rises over its walls: about 24°, as on the sheet roofs in the photos. */
const roofRise = (r: OrientedRect) => Math.min(0.45 * (r.halfW + OVERHANG), 3.5);

/** Repeatable pick from a list, by OSM id, so a building keeps its colours from run to run. */
const pick = <T>(list: readonly T[], id: number, salt: number): T => list[Math.abs(Math.imul(id ^ salt, 2654435761) >>> 7) % list.length];

/** Area of a ring in m². */
export const ringArea = (r: Ring) => Math.abs(shoelace(r)) / 2;

/** The smallest rectangle round a ring, trying each side's direction (enough for building outlines). */
export function bestRect(r: Ring): OrientedRect {
  let best: OrientedRect | null = null;
  let bestArea = Infinity;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    const len = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
    if (len < 1e-6) continue;
    const ux = (r[j] - r[i]) / len;
    const uz = (r[j + 1] - r[i + 1]) / len;
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let k = 0; k < r.length; k += 2) {
      const u = r[k] * ux + r[k + 1] * uz;
      const v = -r[k] * uz + r[k + 1] * ux;
      [u0, u1, v0, v1] = [Math.min(u0, u), Math.max(u1, u), Math.min(v0, v), Math.max(v1, v)];
    }
    const area = (u1 - u0) * (v1 - v0);
    if (area >= bestArea) continue;
    bestArea = area;
    const [cu, cv] = [(u0 + u1) / 2, (v0 + v1) / 2];
    const rect = { cx: cu * ux - cv * uz, cz: cu * uz + cv * ux, ux, uz, halfL: (u1 - u0) / 2, halfW: (v1 - v0) / 2 };
    best = rect.halfL >= rect.halfW ? rect : { ...rect, ux: -uz, uz: ux, halfL: rect.halfW, halfW: rect.halfL };
  }
  return best!;
}

/** Does the ring come within `margin` of the rectangle (cross it, touch it, or hold it)? */
export function ringNearRect(r: Ring, b: Rect, margin: number): boolean {
  const [x0, x1, z0, z1] = [b.minX - margin, b.maxX + margin, b.minZ - margin, b.maxZ + margin];
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    if (segmentHitsBox(r[i], r[i + 1], r[j], r[j + 1], x0, x1, z0, z1)) return true;
  }
  return pointInRing((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, r);
}

/** Liang–Barsky: does the segment from (ax, az) to (bx, bz) pass through the box? */
function segmentHitsBox(ax: number, az: number, bx: number, bz: number, x0: number, x1: number, z0: number, z1: number): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dz = bz - az;
  for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dz, az - z0], [dz, z1 - az]]) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

function ringBox(r: Ring): Rect {
  const b = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (let i = 0; i < r.length; i += 2) {
    b.minX = Math.min(b.minX, r[i]);
    b.maxX = Math.max(b.maxX, r[i]);
    b.minZ = Math.min(b.minZ, r[i + 1]);
    b.maxZ = Math.max(b.maxZ, r[i + 1]);
  }
  return b;
}

/** A school's or the university's: drawn in the institutional look (cream walls, long-span roofs, name boards). */
const institutional = (f: { campus: boolean; site?: string }) => f.campus || f.site !== undefined;

/** Storeys, height and roof for one OSM building. */
export function footprintOf(b: OsmBuilding | OsmTownBuilding): Footprint {
  const f = FOOTPRINTS;
  const list = f.fromList[b.id] ?? {};
  const area = ringArea(b.ring);
  const site = 'site' in b ? b.site : undefined;
  const big = b.campus || site ? f.twoStoreysFrom.campus : f.twoStoreysFrom.town;
  const levels = b.levels ?? list.levels ?? TOWN.levels[b.id] ?? (area > big ? 2 : 1);
  const rect = bestRect(b.ring);
  const fits = area / (4 * rect.halfL * rect.halfW) >= 0.85 && rect.halfW <= 20;
  const facade = list.facade;
  // A modern building's fascia stands taller than a storey, its flat roof hidden behind it.
  const height = facade ? facadeHeight(facade, levels, f.storey) : TOWN.tall[b.id] ?? Math.round(levels) * f.storey + f.parapet;
  return {
    id: b.id,
    name: list.name ?? b.name,
    kind: b.kind,
    campus: b.campus,
    ...(site ? { site } : {}),
    levels,
    height,
    top: b.id === OCTAGON.id ? OCTAGON.hallHeight + OCTAGON.roofRise : facade ? height + 0.6 : height + (fits ? roofRise(rect) : 0),
    ring: b.ring,
    roofRect: fits ? rect : null,
    ...(facade ? { facade } : {}),
  };
}

/**
 * Every OSM building, minus those within FOOTPRINTS.margin of something solid built by hand (`blockers`):
 * where the two overlap, the hand-built version (from photos) is the one kept.
 */
export function osmFootprints(blockers: readonly Rect[]): { kept: Footprint[]; skipped: number[] } {
  const kept: Footprint[] = [];
  const skipped: number[] = [];
  const m = FOOTPRINTS.margin;
  for (const osm of [...OSM_BUILDINGS, ...OSM_TOWN_BUILDINGS]) {
    const b = osm.campus ? osm : { ...osm, ring: offTheRoad(osm.ring) };
    const box = ringBox(b.ring);
    const clash = blockers.some((r) => r.maxX + m > box.minX && r.minX - m < box.maxX && r.maxZ + m > box.minZ && r.minZ - m < box.maxZ && ringNearRect(b.ring, r, m));
    if (clash) skipped.push(b.id);
    else kept.push(footprintOf(b));
  }
  return { kept, skipped };
}

/**
 * [guess] A few town houses in OSM reach onto Poly Road's tarmac or right up to it (its outlines and its
 * centrelines are each good to a few metres, and houses don't stand in the road). Such a house moves straight
 * back from the road until it stands ROAD_GAP clear of the tarmac, leaving the gutter and a strip to walk on.
 */
const ROAD_GAP = 1.0;
export function offTheRoad(ring: readonly number[]): number[] {
  let r = [...ring];
  for (let pass = 0; pass < 3; pass++) {
    let worst = { d: Infinity, nx: 0, nz: 0 };
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      for (let t = 0; t < 1; t += 0.125) {
        const [x, z] = [r[i] + t * (r[j] - r[i]), r[i + 1] + t * (r[j + 1] - r[i + 1])];
        for (const [line, width] of approachRoads()) {
          for (let k = 1; k < line.length; k++) {
            const [[ax, az], [bx, bz]] = [line[k - 1], line[k]];
            const [ex, ez] = [bx - ax, bz - az];
            const s = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
            const [cx, cz] = [ax + s * ex, az + s * ez];
            const len = Math.hypot(x - cx, z - cz);
            const d = len - width / 2;
            if (d < worst.d && len > 1e-6) worst = { d, nx: (x - cx) / len, nz: (z - cz) / len };
          }
        }
      }
    }
    if (worst.d >= ROAD_GAP) break;
    const push = ROAD_GAP - worst.d + 0.01;
    r = r.map((v, i) => Math.round((v + push * (i % 2 === 0 ? worst.nx : worst.nz)) * 100) / 100);
  }
  return r;
}

/** The batches the roofs go into: one per kind of sheet, and concrete for the flat ones. */
type Roofs = Record<SheetKind, QuadBatch> & { flat: QuadBatch };

/** What one building is drawn into: walls (and porches), windows and doors, roofs. */
interface Sink {
  walls: QuadBatch;
  openings: QuadBatch;
  roofs: Roofs;
}
const newSink = (): Sink => ({ walls: new QuadBatch(), openings: new QuadBatch(), roofs: { zinc: new QuadBatch(), span: new QuadBatch(), flat: new QuadBatch() } });

/** The town past osmData.ts's box (osmTown.ts): about 2000 houses out to Mawuli School and Mirage. */
const TOWN_IDS = new Set(OSM_TOWN_BUILDINGS.map((b) => b.id));
/**
 * The town's buildings are drawn in squares this big (m), each one hidden from this far off (m, from its middle): past
 * the fog (600 m, world.ts) plus half a square's diagonal. Out there in one mesh they would be drawn every frame,
 * wherever the camera looks; in squares, three.js skips those out of view, and LOD those beyond the fog.
 */
const TOWN_SQUARE = 256;
const TOWN_HIDE = 800;

class TownSquares {
  private readonly squares = new Map<string, { sink: Sink; x: number; z: number }>();

  at(ring: readonly number[]): Sink {
    const b = ringBox(ring);
    const [ix, iz] = [Math.floor((b.minX + b.maxX) / 2 / TOWN_SQUARE), Math.floor((b.minZ + b.maxZ) / 2 / TOWN_SQUARE)];
    const key = `${ix},${iz}`;
    let sq = this.squares.get(key);
    if (!sq) {
      sq = { sink: newSink(), x: (ix + 0.5) * TOWN_SQUARE, z: (iz + 0.5) * TOWN_SQUARE };
      this.squares.set(key, sq);
    }
    return sq.sink;
  }

  /** One LOD per square: its meshes (in world coordinates, the LOD's own offset cancelled), hidden past TOWN_HIDE. */
  addTo(scene: THREE.Scene, materials: { walls: THREE.Material; zinc: THREE.Material; span: THREE.Material; flat: THREE.Material; openings: THREE.Material }): void {
    for (const { sink, x, z } of this.squares.values()) {
      const group = new THREE.Group();
      group.position.set(-x, 0, -z);
      const add = (name: string, batch: QuadBatch, material: THREE.Material, uv = false) => {
        if (batch.pos.length > 0) group.add(single(name, batch.geometry(uv), material));
      };
      add('osm town buildings', sink.walls, materials.walls);
      add('osm town roofs: zinc sheets', sink.roofs.zinc, materials.zinc, true);
      add('osm town roofs: long-span sheets', sink.roofs.span, materials.span, true);
      add('osm town roofs: concrete', sink.roofs.flat, materials.flat);
      add('osm town windows and doors', sink.openings, materials.openings, true);
      if (group.children.length === 0) continue;
      const lod = new THREE.LOD();
      lod.name = 'osm town square';
      lod.position.set(x, 0, z);
      lod.addLevel(group, 0);
      lod.addLevel(new THREE.Object3D(), TOWN_HIDE);
      scene.add(lod);
    }
  }
}

/** Unit normal of a triangle's plane, pointing up (for roofs). */
function upNormal(p: readonly number[]): [number, number, number] {
  const e1 = [p[3] - p[0], p[4] - p[1], p[5] - p[2]];
  const e2 = [p[6] - p[0], p[7] - p[1], p[8] - p[2]];
  let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  if (n[1] < 0) n = n.map((v) => -v);
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / len, n[1] / len, n[2] / len];
}

/** The outward normal of the side from point i to the next, for a ring with a positive shoelace sum. */
export function sideNormal(r: Ring, i: number): [number, number] {
  const j = (i + 2) % r.length;
  const dx = r[j] - r[i];
  const dz = r[j + 1] - r[i + 1];
  const len = Math.hypot(dx, dz) || 1;
  return [dz / len, -dx / len];
}

/** The curtains people hang at home. [guess] */
const CURTAINS = [0xb5443c, 0xd9b36a, 0x5c7fa3, 0xe8ddc6, 0x7d5a86, 0x5f8f6a];

/** A wall's own weather left off: sills, boards and steps, too small or too low to show it. */
const bare = (kind: WallLook['kind'], seed: number): WallLook => ({ kind, base: -20, top: 60, seed });

/** A concrete sill under a window and a hood over it, standing out from the wall (the quads that can be seen). */
function drawSillAndHood(walls: QuadBatch, c: readonly [number, number], t: readonly [number, number], n: readonly [number, number, number], y0: number, y1: number): void {
  const at = (along: number, out: number, y: number) => [c[0] + t[0] * along + n[0] * out, y, c[1] + t[1] * along + n[2] * out];
  const [sill, hood] = [0.72, 0.78];
  walls.quad([...at(-sill, 0, y0), ...at(sill, 0, y0), ...at(sill, 0.1, y0), ...at(-sill, 0.1, y0)], [0, 1, 0], TRIM);
  walls.quad([...at(-sill, 0.1, y0 - 0.08), ...at(sill, 0.1, y0 - 0.08), ...at(sill, 0.1, y0), ...at(-sill, 0.1, y0)], n, TRIM);
  walls.quad([...at(-hood, 0, y1), ...at(hood, 0, y1), ...at(hood, 0.22, y1), ...at(-hood, 0.22, y1)], [0, -1, 0], TRIM);
  walls.quad([...at(-hood, 0.22, y1), ...at(hood, 0.22, y1), ...at(hood, 0.22, y1 + 0.08), ...at(-hood, 0.22, y1 + 0.08)], n, TRIM);
  walls.quad([...at(-hood, 0, y1 + 0.08), ...at(hood, 0, y1 + 0.08), ...at(hood, 0.22, y1 + 0.08), ...at(-hood, 0.22, y1 + 0.08)], [0, 1, 0], TRIM);
}

/** Walls, windows and a door for one building: a real opening when it has an inside, else a painted door. */
function addWalls(f: Footprint, walls: QuadBatch, openings: QuadBatch, near: NearOpenings, roadside: boolean): void {
  const r = f.ring;
  const wall = pick(institutional(f) ? CAMPUS_WALLS : TOWN_WALLS, f.id, 1);
  const plan = f.interior;
  const made = townWall(f.id, institutional(f), roofLook(f).sheet === 'span');
  const look: WallLook = { ...made, base: 0, top: f.height };
  walls.wear(look);
  // Windows and door from the Blender atlas (openings.ts); a long-span roof means a newer house.
  const windowKind = windowFor(f.id, institutional(f), roofLook(f).sheet === 'span');
  const windowUv = openingUv(windowKind);
  const door = doorFor(f.id, institutional(f));
  let doorSide = -1;
  let longest = 0;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    const len = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
    if (len > longest) [longest, doorSide] = [len, i];
  }
  if (plan) doorSide = plan.side;
  // A building with an inside: its walls stand round the shell (with a corridor, the front set back behind it).
  const shell = plan ? plan.shell : r;
  const Fy = plan ? INSIDE.floor : 0;
  const H = Fy + INSIDE.door.height;
  for (let i = 0; i < shell.length; i += 2) {
    const j = (i + 2) % shell.length;
    const [ax, az, bx, bz] = [shell[i], shell[i + 1], shell[j], shell[j + 1]];
    const [nx, nz] = sideNormal(shell, i);
    const n: [number, number, number] = [nx, 0, nz];
    const len = Math.hypot(bx - ax, bz - az);
    const [tx, tz] = [(bx - ax) / len, (bz - az) / len];
    const at = (t: number) => [ax + tx * t, az + tz * t];
    if (plan && i === plan.side) {
      // Full height between the openings; over each, from its head up, and under it the face of the plinth.
      for (const [p0, p1] of solidPieces(plan.openings, len)) {
        const [a, b] = [at(p0), at(p1)];
        walls.quad([a[0], 0, a[1], b[0], 0, b[1], b[0], f.height, b[1], a[0], f.height, a[1]], n, wall);
      }
      for (const [o0, o1] of plan.openings) {
        const [a, b] = [at(o0), at(o1)];
        walls.quad([a[0], H, a[1], b[0], H, b[1], b[0], f.height, b[1], a[0], f.height, a[1]], n, wall);
        walls.quad([a[0], 0, a[1], b[0], 0, b[1], b[0], Fy, b[1], a[0], Fy, a[1]], n, wall);
      }
    } else {
      walls.quad([ax, 0, az, bx, 0, bz, bx, f.height, bz, ax, f.height, az], n, wall);
    }

    // Windows: 1.2 m wide, 1.3 m tall, about one every 3 m along each side, on every floor. [guess] On the
    // ground floor of a building with an inside they sit as high over its floor as the others over theirs.
    const count = Math.floor((len - 1.2) / 3);
    if (count < 1) continue;
    const off = 0.04;
    for (let floor = 0; floor < f.levels; floor++) {
      const y0 = floor === 0 && plan ? WINDOW.sill : floor * FOOTPRINTS.storey + 0.95;
      for (let k = 0; k < count; k++) {
        const t = ((k + 0.5) / count) * len;
        if (floor === 0 && plan && i === plan.side && plan.openings.some(([o0, o1]) => t + 0.6 > o0 - 0.4 && t - 0.6 < o1 + 0.4)) continue;
        if (floor === 0 && !plan && i === doorSide && Math.abs(t - len / 2) < 1.8) continue; // the painted door goes here
        const [cx, cz] = [ax + tx * t + nx * off, az + tz * t + nz * off];
        openings.quad([cx - tx * 0.6, y0, cz - tz * 0.6, cx + tx * 0.6, y0, cz + tz * 0.6, cx + tx * 0.6, y0 + 1.3, cz + tz * 0.6, cx - tx * 0.6, y0 + 1.3, cz - tz * 0.6], n, 0xffffff, windowUv);
        near.add(windowKind, ax + tx * t, y0, az + tz * t, nx, nz); // the real thing, when somebody is close by
        if (roadside) {
          walls.wear(bare('paint', made.seed));
          drawSillAndHood(walls, [ax + tx * t, az + tz * t], [tx, tz], n, y0, y0 + 1.3);
          walls.wear(look);
        }
      }
    }
    if (i === doorSide && !plan) {
      const [cx, cz] = [ax + tx * (len / 2) + nx * off, az + tz * (len / 2) + nz * off];
      const w = f.campus ? 0.95 : 0.475; // campus blocks get double doors
      const h = f.campus ? 2.2 : 2.15;
      openings.quad([cx - tx * w, 0, cz - tz * w, cx + tx * w, 0, cz + tz * w, cx + tx * w, h, cz + tz * w, cx - tx * w, h, cz - tz * w], n, door.tint, openingUv(door.kind));
      if (door.kind !== 'double') near.add(door.kind, ax + tx * (len / 2), 0, az + tz * (len / 2), nx, nz, door.tint);
    }
  }

  // The ways in (entrances.ts): the plinth the floor stands on, and the steps and landing at the door, or the
  // corridor along the front.
  if (!plan) return;
  drawPlinthBand(walls, shell, wall, (i) => sideNormal(shell, i));
  walls.wear(bare('cement', made.seed));
  if (plan.porch) drawPorch(walls, plan.porch, wall);
  walls.wear({ ...look, dado: 0 });
  if (plan.corridor) drawCorridor(walls, plan.corridor, f.levels, f.height, wall);
}

/** What a building's roof is made of and its colour, kept from run to run by its OSM id. */
function roofLook(f: Footprint): RoofLook {
  if (f.id === OCTAGON.id) return { color: GREEN_ROOF, sheet: 'span' };
  return pick(institutional(f) ? CAMPUS_ROOFS : TOWN_ROOFS, f.id, 2);
}

/**
 * A hipped roof over the building's rectangle, with eaves and a soffit under them; or a flat concrete roof on the
 * outline. Sheet UVs are in tiles of the sheet photo: u along the eaves, v up the slope, so the corrugations run
 * from the eaves to the ridge as real sheets are laid.
 */
function addRoof(f: Footprint, roofs: Roofs, walls: QuadBatch): void {
  const look = roofLook(f);
  const sheets = roofs[look.sheet];
  const tile = SHEETS[look.sheet].tile;
  // A modern building's roof is flat and low behind its fascia (modern.ts draws the parapet round it).
  const h = f.facade ? f.height - PARAPET : f.height;
  const rr = f.facade ? null : f.roofRect;
  if (!rr) {
    // Flat roof: the outline itself, triangulated, at the top of the walls. The octagon's are its green sheets.
    const contour: THREE.Vector2[] = [];
    for (let i = 0; i < f.ring.length; i += 2) contour.push(new THREE.Vector2(f.ring[i], f.ring[i + 1]));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const p = [contour[a].x, h, contour[a].y, contour[b].x, h, contour[b].y, contour[c].x, h, contour[c].y];
      if (f.id === OCTAGON.id) sheets.tri(p, 0, 1, 2, [0, 1, 0], GREEN_ROOF, [p[0], p[2], p[3], p[5], p[6], p[8]].map((v) => v / tile));
      else roofs.flat.tri(p, 0, 1, 2, [0, 1, 0], FLAT_ROOF);
    }
    return;
  }
  const L = rr.halfL + OVERHANG;
  const W = rr.halfW + OVERHANG;
  const rise = roofRise(rr);
  const k = Math.hypot(W, rise) / W; // slope length per metre of run
  const [ux, uz, vx, vz] = [rr.ux, rr.uz, -rr.uz, rr.ux];
  const at = (u: number, v: number, y: number) => [rr.cx + ux * u + vx * v, y, rr.cz + uz * u + vz * v];
  const ridge = L - W;
  const c = [at(-L, -W, h), at(L, -W, h), at(L, W, h), at(-L, W, h)];
  const r0 = at(-ridge, 0, h + rise);
  const r1 = at(ridge, 0, h + rise);
  const t = (uv: number[]) => uv.map((v) => v / tile);
  const up = W * k; // eaves to ridge, along the slope
  // The two long sides: u along the ridge, v up from the eaves.
  const sides: [number[][], number[]][] = [
    [[c[0], c[1], r1, r0], t([-L, 0, L, 0, ridge, up, -ridge, up])],
    [[c[2], c[3], r0, r1], t([L, 0, -L, 0, -ridge, up, ridge, up])],
  ];
  for (const [q, uv] of sides) {
    const p = q.flat();
    sheets.quad(p, upNormal(p), look.color, uv);
  }
  // The hip ends: u across the building, v up from the eaves towards the ridge's end.
  const ends: [number[][], number[]][] = [
    [[c[1], c[2], r1], t([-W, 0, W, 0, 0, up])],
    [[c[3], c[0], r0], t([W, 0, -W, 0, 0, up])],
  ];
  for (const [q, uv] of ends) {
    const p = q.flat();
    sheets.tri(p, 0, 1, 2, upNormal(p), look.color, uv);
  }
  // Underside of the eaves, seen from the street: the same sheets from below.
  sheets.quad(c.flat(), [0, -1, 0], SOFFIT, t([-L, -W, L, -W, L, W, -L, W]));
  // The fascia board the gutter would hang on, along all four eaves.
  walls.wear(bare('paint', 0));
  const board = pick(institutional(f) ? CAMPUS_FASCIAS : TOWN_FASCIAS, f.id, 3);
  for (const [p, q, nx, nz] of [[c[0], c[1], -vx, -vz], [c[1], c[2], ux, uz], [c[2], c[3], vx, vz], [c[3], c[0], -ux, -uz]] as const) {
    walls.quad([p[0], h - FASCIA, p[2], q[0], h - FASCIA, q[2], q[0], h + 0.01, q[2], p[0], h + 0.01, p[2]], [nx, 0, nz], board);
  }
}

/** The octagon's central hall: eight-sided, taller than its four arms, with a green pyramid roof. */
function addOctagonHall(f: Footprint, walls: QuadBatch, roofs: Roofs): void {
  let [cx, cz] = [0, 0];
  for (let i = 0; i < f.ring.length; i += 2) [cx, cz] = [cx + f.ring[i], cz + f.ring[i + 1]];
  [cx, cz] = [cx / (f.ring.length / 2), cz / (f.ring.length / 2)];
  const o = OCTAGON;
  // Corners of the hall line up with the inside corners of the cross (the arms run at 45° between them).
  const r0 = bestRect(f.ring);
  walls.wear({ ...townWall(f.id, true, true), base: 0, top: o.hallHeight });
  const a0 = Math.atan2(r0.uz, r0.ux) + Math.PI / 8;
  const pts: [number, number][] = [];
  for (let k = 0; k < 8; k++) pts.push([cx + o.hallRadius * Math.cos(a0 + (k * Math.PI) / 4), cz + o.hallRadius * Math.sin(a0 + (k * Math.PI) / 4)]);
  for (let k = 0; k < 8; k++) {
    const [ax, az] = pts[k];
    const [bx, bz] = pts[(k + 1) % 8];
    const mx = (ax + bx) / 2 - cx;
    const mz = (az + bz) / 2 - cz;
    const len = Math.hypot(mx, mz);
    walls.quad([ax, 0, az, bx, 0, bz, bx, o.hallHeight, bz, ax, o.hallHeight, az], [mx / len, 0, mz / len], CAMPUS_WALLS[1]);
    const p = [ax, o.hallHeight, az, bx, o.hallHeight, bz, cx, o.hallHeight + o.roofRise, cz];
    // u along the eave, v up the slope to the apex (in tiles of the sheet photo).
    const tile = SHEETS.span.tile;
    const run = Math.hypot((ax + bx) / 2 - cx, (az + bz) / 2 - cz);
    const half = Math.hypot(bx - ax, bz - az) / 2;
    const up = Math.hypot(run, o.roofRise);
    roofs.span.tri(p, 0, 1, 2, upNormal(p), GREEN_ROOF, [-half, 0, half, 0, 0, up].map((v) => v / tile));
  }
}

/** OSM names that are what a building is for, not what it is called: no board for them. */
const UNBOARDED = /^(pantry|bathroom|washroom|shed|toilet|kitchen|store)$/i;

/** Name boards on the named campus and school buildings: blue letters on cream, high on the side nearest a road. */
function addNameBoards(scene: THREE.Scene, named: Footprint[], nearRoad: (x: number, z: number) => number): void {
  if (named.length === 0) return;
  const rowH = 64;
  const tex = canvasTexture(1024, rowH * named.length, (ctx) => {
    ctx.fillStyle = '#efe4c8';
    ctx.fillRect(0, 0, 1024, rowH * named.length);
    named.forEach((f, k) => fitText(ctx, f.name!.toUpperCase(), 512, k * rowH + rowH / 2 + 2, 980, 46, LETTERS, 3));
  });
  if (!tex) return; // no canvas (tests)
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  named.forEach((f, k) => {
    const r = f.ring;
    // The longer sides are candidates; take the one whose middle is nearest a road.
    let longest = 0;
    for (let i = 0; i < r.length; i += 2) longest = Math.max(longest, Math.hypot(r[(i + 2) % r.length] - r[i], r[(i + 3) % r.length] - r[i + 1]));
    let side = 0;
    let bestD = Infinity;
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      const len = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
      if (len < 0.6 * longest) continue;
      const [nx, nz] = sideNormal(r, i);
      const d = nearRoad((r[i] + r[j]) / 2 + nx * 3, (r[i + 1] + r[j + 1]) / 2 + nz * 3);
      if (d < bestD) [bestD, side] = [d, i];
    }
    const j = (side + 2) % r.length;
    const len = Math.hypot(r[j] - r[side], r[j + 1] - r[side + 1]);
    const [tx, tz] = [(r[j] - r[side]) / len, (r[j + 1] - r[side + 1]) / len];
    const [nx, nz] = sideNormal(r, side);
    const w = Math.min(len * 0.8, 1.2 + f.name!.length * 0.42);
    const hgt = (w / 1024) * rowH * 1.6; // letters a little taller than the atlas aspect, read from below
    const y = f.height - hgt - 0.25;
    const [cx, cz] = [(r[side] + r[j]) / 2 + nx * 0.06, (r[side + 1] + r[j + 1]) / 2 + nz * 0.06];
    // Someone outside looks along -n, and with this winding their right hand points along -t: the text runs that way.
    const p = [
      [cx + tx * (w / 2), y, cz + tz * (w / 2)],
      [cx - tx * (w / 2), y, cz - tz * (w / 2)],
      [cx - tx * (w / 2), y + hgt, cz - tz * (w / 2)],
      [cx + tx * (w / 2), y + hgt, cz + tz * (w / 2)],
    ];
    const v0 = 1 - (k + 1) / named.length;
    const v1 = 1 - k / named.length;
    const quadUv = [[0, v0], [1, v0], [1, v1], [0, v1]];
    // Both triangles face along n: (p1 - p0) × (p2 - p0) is a multiple of -t × up, which is n for every side of a
    // ring with a positive shoelace sum.
    for (const idx of [0, 1, 2, 0, 2, 3]) {
      pos.push(...p[idx]);
      uv.push(...quadUv[idx]);
      nor.push(nx, 0, nz);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  scene.add(single('osm name boards', g, lambert({ map: tex })));
}

/**
 * Can this building have an inside? Big enough, not the octagon (its hall is special), and wholly in the walkable
 * world with room to walk round it: a door on a building that straddles the edge could open onto ground the player
 * can't reach.
 */
function mayEnter(f: Footprint): boolean {
  if (f.id === OCTAGON.id || ringArea(f.ring) < INSIDE.minArea) return false;
  const b = ringBox(f.ring);
  const m = 1.5;
  return b.minX > BOUNDS.minX + m && b.maxX < BOUNDS.maxX - m && b.minZ > BOUNDS.minZ + m && b.maxZ < BOUNDS.maxZ - m;
}

/**
 * Adds the OSM buildings that do not clash with anything solid already in the scene, and returns them. Those in
 * the walkable world get a door and an inside (interiors.ts). The walls mesh carries the collision outlines in
 * userData.solidRings (walls.ts): a building with an inside is its wall strips, door open, and its furniture; any
 * other is its whole outline. userData.indoors lists the insides, for WorldInfo.indoors.
 */
export function buildFootprints(scene: THREE.Scene, blockers: readonly Rect[], nearRoad: (x: number, z: number) => number): Footprint[] {
  const { kept } = osmFootprints(blockers);
  const boxes = kept.map((f) => ringBox(f.ring));
  // Outlines built by hand from photos round an OSM house (nogora.ts): its door must not open onto them.
  const builtRings: number[][] = [];
  scene.traverse((o) => {
    if (o.userData.doorsKeepOff) builtRings.push(...(o.userData.solidRings as number[][]));
  });
  const builtBoxes = builtRings.map(ringBox);
  kept.forEach((f, k) => {
    if (!mayEnter(f)) return;
    const b = boxes[k];
    const near = (o: { minX: number; maxX: number; minZ: number; maxZ: number }) => o.minX < b.maxX + 3 && o.maxX > b.minX - 3 && o.minZ < b.maxZ + 3 && o.maxZ > b.minZ - 3;
    const others = [
      ...kept.filter((_, m) => m !== k && near(boxes[m])).map((o) => o.ring),
      ...builtRings.filter((_, m) => near(builtBoxes[m])),
    ];
    f.interior = planInterior(f, others, nearRoad);
    if (f.facade) f.glass = glassSpans(f);
  });
  const main = newSink();
  const { walls, openings, roofs } = main;
  const town = new TownSquares();
  const near = new NearOpenings();
  const insides = new ChunkedBatch(48);
  const indoorProps = new RealProps();
  const modern = new FacadeParts();
  for (const f of kept) {
    if (f.facade) {
      drawFacade(f, modern);
      // the landing and step at its door, without the porch's own canopy (the facade has its own)
      walls.wear(bare('cement', 0));
      if (f.interior?.porch) drawPorch(walls, { ...f.interior.porch, canopy: null, columns: [] }, 0xb9bab6);
    } else {
      const sink = TOWN_IDS.has(f.id) ? town.at(f.ring) : main;
      const box = ringBox(f.ring);
      const reach = Math.max(box.maxX - box.minX, box.maxZ - box.minZ) / 2;
      const roadside = nearRoad((box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2) - reach < ROADSIDE;
      addWalls(f, sink.walls, sink.openings, near, roadside);
    }
    const under = TOWN_IDS.has(f.id) && !f.facade ? town.at(f.ring) : main;
    addRoof(f, under.roofs, under.walls);
    if (f.id === OCTAGON.id) addOctagonHall(f, walls, roofs);
    if (f.interior) {
      const b = ringBox(f.ring);
      const home = !institutional(f);
      const cloth = CURTAINS[f.id % CURTAINS.length];
      drawInterior(f.interior, f, insides.at((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2), indoorProps, (x, y, z, nx, nz) => {
        near.add('inside', x, y, z, nx, nz);
        if (home) near.add('curtains', x, y, z, nx, nz, cloth);
      });
    }
  }
  const wallMesh = single('osm buildings', walls.geometry(), wallMaterial(true));
  // Every building's outlines, insides and seats ride on this one mesh, the town's included (drawn in squares below).
  wallMesh.userData.solidRings = kept.flatMap((f) => (f.interior ? f.interior.rings : [f.ring]));
  wallMesh.userData.occluders = kept.flatMap((f) => (f.interior ? f.interior.occluders : [{ ring: f.ring, top: f.top }]));
  wallMesh.userData.indoors = kept.filter((f) => f.interior).map((f) => ({ ring: f.ring, floor: INSIDE.floor, ceiling: INSIDE.ceiling }));
  wallMesh.userData.interiors = kept.flatMap((f) => (f.interior ? [f.interior] : [])); // for the tests
  withSeats(wallMesh, kept.flatMap((f) => f.interior?.seats ?? []));
  scene.add(wallMesh);
  insides.addTo(scene, 'osm insides', indoorMaterial(), 60);
  indoorProps.addTo(scene, 'osm insides: chairs', 60);
  const materials = {
    walls: wallMesh.material as THREE.Material,
    zinc: sheetMaterial('zinc'),
    span: sheetMaterial('span'),
    flat: pavementMaterial('concrete', 0xffffff, 1, true),
    openings: openingsMaterial(),
  };
  scene.add(single('osm roofs: zinc sheets', roofs.zinc.geometry(true), materials.zinc));
  scene.add(single('osm roofs: long-span sheets', roofs.span.geometry(true), materials.span));
  scene.add(single('osm roofs: concrete', roofs.flat.geometry(), materials.flat));
  scene.add(single('osm windows and doors', openings.geometry(true), materials.openings));
  town.addTo(scene, materials);
  near.addTo(scene);
  modern.addTo(scene);
  addNameBoards(scene, kept.filter((f) => institutional(f) && f.name && !f.facade && !UNBOARDED.test(f.name)), nearRoad);
  return kept;
}
