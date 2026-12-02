// Buildings from OpenStreetMap outlines (osmData.ts): the rest of the campus past the roundabout, and the town
// round it. Every outline is used as it is, at whatever angle it stands. Buildings in the walkable world have a
// real door and an inside (interiors.ts); the rest are solid through walls.ts.
// [osm] outline, name, storeys where tagged; [list] names and storeys from the footprint list (FOOTPRINTS.fromList);
// [photo] the older campus blocks are cream with grey sheet roofs, the octagon has green roofs; [guess] the rest:
// heights where nobody says, colours of town houses, windows, doors and name boards.
//
// A near-rectangular outline gets a hipped sheet roof over its best-fitting rectangle; anything else a flat
// concrete roof. Real surfaces (nature.ts): walls are painted cement plaster with red earth splashed up their feet;
// roofs are corrugated zinc (older town houses) or painted long-span sheets (newer houses, the HTU blocks), the
// corrugations running down each slope; flat roofs are concrete. All buildings together are six draw calls (walls,
// two kinds of sheet roof, flat roofs, windows and doors, name boards), plus one per 48 m square for the insides,
// drawn only near the camera.
import * as THREE from 'three';
import type { Rect } from '../collision.ts';
import { pointInRing, shoelace, type Ring } from '../walls.ts';
import { approachRoads } from './approach.ts';
import { drawCorridor, drawPlinthBand, drawPorch, PLINTH } from './entrances.ts';
import { drawInterior, INSIDE, planInterior, solidPieces, WINDOW, type InteriorPlan } from './interiors.ts';
import { canvasTexture, fitText, lambert, single, withSeats } from './kit.ts';
import { pavementMaterial, plasterMaterial, sheetMaterial, SHEETS, type SheetKind } from './nature.ts';
import { doorFor, openingsMaterial, openingUv, windowFor } from './openings.ts';
import { RealProps } from './realProps.ts';
import { BOUNDS, FOOTPRINTS, OCTAGON, type FacadeName } from './layout.ts';
import { drawFacade, facadeHeight, FacadeParts, glassSpans, PARAPET } from './modern.ts';
import { ChunkedBatch } from './props.ts';
import { OSM_BUILDINGS, type OsmBuilding } from './osmData.ts';
import { terrainHeight } from './terrainField.ts';

/** One building ready to draw: its outline and everything decided about it. */
export interface Footprint {
  id: number;
  name?: string;
  kind: string;
  campus: boolean;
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
  /** Pad elevation (m) on sloped terrain (entrance-side reference); 0 on flat ground. */
  padY?: number;
  /** Foundation bottom elevation (m), extending below the lowest terrain corner. */
  baseY?: number;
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

/** Storeys, height and roof for one OSM building. */
export function footprintOf(b: OsmBuilding): Footprint {
  const f = FOOTPRINTS;
  const list = f.fromList[b.id] ?? {};
  const area = ringArea(b.ring);
  const levels = b.levels ?? list.levels ?? (area > (b.campus ? f.twoStoreysFrom.campus : f.twoStoreysFrom.town) ? 2 : 1);
  const rect = bestRect(b.ring);
  const fits = area / (4 * rect.halfL * rect.halfW) >= 0.85 && rect.halfW <= 20;
  const facade = list.facade;
  // A modern building's fascia stands taller than a storey, its flat roof hidden behind it.
  const height = facade ? facadeHeight(facade, levels, f.storey) : Math.round(levels) * f.storey + f.parapet;
  return {
    id: b.id,
    name: list.name ?? b.name,
    kind: b.kind,
    campus: b.campus,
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
  for (const osm of OSM_BUILDINGS) {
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

/** Collects triangles with a colour per vertex, to become one mesh. */
class Batch {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly uv: number[] = [];
  private readonly c = new THREE.Color();

  /** A flat quad p0 p1 p2 p3 (in order round its edge) facing along (nx, ny, nz); `uv` gives each corner's (u, v). */
  quad(p: readonly number[], n: readonly [number, number, number], color: number, uv?: readonly number[]): void {
    this.tri(p, 0, 1, 2, n, color, uv);
    this.tri(p, 0, 2, 3, n, color, uv);
  }

  /** A triangle of points i, j, k from the flat list p, wound to face along n. */
  tri(p: readonly number[], i: number, j: number, k: number, n: readonly [number, number, number], color: number, uv?: readonly number[]): void {
    const a = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
    const b = [p[j * 3], p[j * 3 + 1], p[j * 3 + 2]];
    const c = [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]];
    const cross = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    ];
    const keep = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] >= 0;
    const [q, r] = keep ? [b, c] : [c, b];
    const [qi, ri] = keep ? [j, k] : [k, j];
    this.pos.push(...a, ...q, ...r);
    if (uv) this.uv.push(uv[i * 2], uv[i * 2 + 1], uv[qi * 2], uv[qi * 2 + 1], uv[ri * 2], uv[ri * 2 + 1]);
    else this.uv.push(0, 0, 0, 0, 0, 0);
    this.c.setHex(color);
    for (let v = 0; v < 3; v++) {
      this.nor.push(n[0], n[1], n[2]);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
  }

  geometry(withUv = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (withUv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}

/** The batches the roofs go into: one per kind of sheet, and concrete for the flat ones. */
type Roofs = Record<SheetKind, Batch> & { flat: Batch };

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

/** Walls, windows and a door for one building: a real opening when it has an inside, else a painted door. */
function addWalls(f: Footprint, walls: Batch, openings: Batch, floorBatch?: Batch): void {
  const r = f.ring;
  const wall = pick(f.campus ? CAMPUS_WALLS : TOWN_WALLS, f.id, 1);
  const plan = f.interior;
  const pad = f.padY ?? 0;
  const base = f.baseY ?? 0;
  const topY = pad + f.height;
  // Windows and door from the Blender atlas (openings.ts); a long-span roof means a newer house.
  const windowUv = openingUv(windowFor(f.id, f.campus, roofLook(f).sheet === 'span'));
  const door = doorFor(f.id, f.campus);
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
  const Fy = pad + (plan ? INSIDE.floor : 0);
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
        walls.quad([a[0], base, a[1], b[0], base, b[1], b[0], topY, b[1], a[0], topY, a[1]], n, wall);
      }
      for (const [o0, o1] of plan.openings) {
        const [a, b] = [at(o0), at(o1)];
        walls.quad([a[0], H, a[1], b[0], H, b[1], b[0], topY, b[1], a[0], topY, a[1]], n, wall);
        walls.quad([a[0], base, a[1], b[0], base, b[1], b[0], Fy, b[1], a[0], Fy, a[1]], n, wall);
      }
    } else {
      walls.quad([ax, base, az, bx, base, bz, bx, topY, bz, ax, topY, az], n, wall);
    }

    // Windows: 1.2 m wide, 1.3 m tall, about one every 3 m along each side, on every floor. [guess] On the
    // ground floor of a building with an inside they sit as high over its floor as the others over theirs.
    const count = Math.floor((len - 1.2) / 3);
    if (count < 1) continue;
    const off = 0.04;
    for (let floor = 0; floor < f.levels; floor++) {
      const y0 = pad + (floor === 0 && plan ? WINDOW.sill : floor * FOOTPRINTS.storey + 0.95);
      for (let k = 0; k < count; k++) {
        const t = ((k + 0.5) / count) * len;
        if (floor === 0 && plan && i === plan.side && plan.openings.some(([o0, o1]) => t + 0.6 > o0 - 0.4 && t - 0.6 < o1 + 0.4)) continue;
        if (floor === 0 && !plan && i === doorSide && Math.abs(t - len / 2) < 1.8) continue; // the painted door goes here
        const [cx, cz] = [ax + tx * t + nx * off, az + tz * t + nz * off];
        openings.quad([cx - tx * 0.6, y0, cz - tz * 0.6, cx + tx * 0.6, y0, cz + tz * 0.6, cx + tx * 0.6, y0 + 1.3, cz + tz * 0.6, cx - tx * 0.6, y0 + 1.3, cz - tz * 0.6], n, 0xffffff, windowUv);
      }
    }
    if (i === doorSide && !plan) {
      const [cx, cz] = [ax + tx * (len / 2) + nx * off, az + tz * (len / 2) + nz * off];
      const w = f.campus ? 0.95 : 0.475; // campus blocks get double doors
      const h = f.campus ? 2.2 : 2.15;
      openings.quad([cx - tx * w, pad, cz - tz * w, cx + tx * w, pad, cz + tz * w, cx + tx * w, pad + h, cz + tz * w, cx - tx * w, pad + h, cz - tz * w], n, door.tint, openingUv(door.kind));
    }
  }

  // The ways in (entrances.ts): the plinth the floor stands on, and the steps and landing at the door, or the
  // corridor along the front.
  if (!plan) return;
  drawPlinthBand(walls, shell, wall, (i) => sideNormal(shell, i), base, pad + PLINTH);
  if (plan.porch) drawPorch(walls, plan.porch, wall, pad, base, floorBatch ?? walls);
  if (plan.corridor) drawCorridor(walls, plan.corridor, f.levels, f.height, wall);
}

/** What a building's roof is made of and its colour, kept from run to run by its OSM id. */
function roofLook(f: Footprint): RoofLook {
  if (f.id === OCTAGON.id) return { color: GREEN_ROOF, sheet: 'span' };
  return pick(f.campus ? CAMPUS_ROOFS : TOWN_ROOFS, f.id, 2);
}

/**
 * A hipped roof over the building's rectangle, with eaves and a soffit under them; or a flat concrete roof on the
 * outline. Sheet UVs are in tiles of the sheet photo: u along the eaves, v up the slope, so the corrugations run
 * from the eaves to the ridge as real sheets are laid.
 */
function addRoof(f: Footprint, roofs: Roofs): void {
  const look = roofLook(f);
  const sheets = roofs[look.sheet];
  const tile = SHEETS[look.sheet].tile;
  // A modern building's roof is flat and low behind its fascia (modern.ts draws the parapet round it).
  const h = (f.padY ?? 0) + (f.facade ? f.height - PARAPET : f.height);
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
}

/** The octagon's central hall: eight-sided, taller than its four arms, with a green pyramid roof. */
function addOctagonHall(f: Footprint, walls: Batch, roofs: Roofs): void {
  let [cx, cz] = [0, 0];
  for (let i = 0; i < f.ring.length; i += 2) [cx, cz] = [cx + f.ring[i], cz + f.ring[i + 1]];
  [cx, cz] = [cx / (f.ring.length / 2), cz / (f.ring.length / 2)];
  const o = OCTAGON;
  // Corners of the hall line up with the inside corners of the cross (the arms run at 45° between them).
  const r0 = bestRect(f.ring);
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

/** Name boards on the named campus buildings: blue letters on cream, high on the side nearest a road. */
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
  kept.forEach((f, k) => {
    if (!mayEnter(f)) return;
    const b = boxes[k];
    const others = kept
      .filter((_, m) => m !== k && boxes[m].minX < b.maxX + 3 && boxes[m].maxX > b.minX - 3 && boxes[m].minZ < b.maxZ + 3 && boxes[m].maxZ > b.minZ - 3)
      .map((o) => o.ring);
    f.interior = planInterior(f, others, nearRoad);
    if (f.facade) f.glass = glassSpans(f);
    // Fit building pad to entrance-side terrain elevation and extend foundation below lowest corner.
    let minH = Infinity;
    let maxH = -Infinity;
    for (let i = 0; i < f.ring.length; i += 2) {
      const h = terrainHeight(f.ring[i], f.ring[i + 1]);
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
    }
    if (maxH > 0.01) {
      const door = f.interior?.door;
      const pad = door
        ? terrainHeight((door.ax + door.bx) / 2, (door.az + door.bz) / 2)
        : terrainHeight((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2);
      f.padY = pad;
      f.baseY = Math.min(minH, pad) - 0.35;
      f.top += pad;
      if (f.interior) {
        f.interior.padY = pad;
        for (const s of f.interior.seats) s.y += pad;
        for (const o of f.interior.occluders) o.top += pad;
      }
    }
  });
  const walls = new Batch();
  const slopedFloors = new Batch();
  const roofs: Roofs = { zinc: new Batch(), span: new Batch(), flat: new Batch() };
  const openings = new Batch();
  const insides = new ChunkedBatch(48);
  const indoorProps = new RealProps();
  const modern = new FacadeParts();
  for (const f of kept) {
    const pad = f.padY ?? 0;
    const floorBatch = pad > 0 ? slopedFloors : undefined;
    if (f.facade) {
      drawFacade(f, modern);
      // the landing and step at its door, without the porch's own canopy (the facade has its own)
      if (f.interior?.porch) drawPorch(walls, { ...f.interior.porch, canopy: null, columns: [] }, 0xb9bab6, pad, f.baseY ?? 0, floorBatch ?? walls);
    } else addWalls(f, walls, openings, floorBatch);
    addRoof(f, roofs);
    if (f.id === OCTAGON.id) addOctagonHall(f, walls, roofs);
    if (f.interior) {
      const b = ringBox(f.ring);
      // drawInterior already emits the coloured floor into `insides`. Emitting the same triangle into
      // `slopedFloors` too made the two different-looking floors fight on every sloped building.
      drawInterior(f.interior, f, insides.at((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2), indoorProps);
    }
  }
  const wallMesh = single('osm buildings', walls.geometry(), plasterMaterial(0xffffff, 1, true));
  wallMesh.userData.solidRings = kept.flatMap((f) => (f.interior ? f.interior.rings : [f.ring]));
  wallMesh.userData.occluders = kept.flatMap((f) => (f.interior ? f.interior.occluders : [{ ring: f.ring, top: f.top }]));
  wallMesh.userData.indoors = kept.filter((f) => f.interior).map((f) => ({
    ring: f.ring,
    floor: (f.padY ?? 0) + INSIDE.floor,
    ceiling: (f.padY ?? 0) + INSIDE.ceiling,
  }));
  wallMesh.userData.interiors = kept.flatMap((f) => (f.interior ? [f.interior] : [])); // for the tests
  withSeats(wallMesh, kept.flatMap((f) => f.interior?.seats ?? []));
  scene.add(wallMesh);
  if (slopedFloors.pos.length > 0) {
    const floorMesh = single('osm sloped floors', slopedFloors.geometry(), plasterMaterial(0xffffff, 1, true));
    floorMesh.userData.floor = true;
    scene.add(floorMesh);
  }
  insides.addTo(scene, 'osm insides', lambert({ vertexColors: true }), 60);
  indoorProps.addTo(scene, 'osm insides: chairs', 60);
  scene.add(single('osm roofs: zinc sheets', roofs.zinc.geometry(true), sheetMaterial('zinc')));
  scene.add(single('osm roofs: long-span sheets', roofs.span.geometry(true), sheetMaterial('span')));
  scene.add(single('osm roofs: concrete', roofs.flat.geometry(), pavementMaterial('concrete', 0xffffff, 1, true)));
  scene.add(single('osm windows and doors', openings.geometry(true), openingsMaterial()));
  modern.addTo(scene);
  addNameBoards(scene, kept.filter((f) => f.campus && f.name && !f.facade), nearRoad);
  return kept;
}
