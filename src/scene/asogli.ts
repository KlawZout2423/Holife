// Asogli Complex, V-Block (map no. 4): the block across the boulevard from the auditorium, and the one you walk into.
// [satellite] a ring of wings round a courtyard under a low hipped roof (layout.ts EAST.asogli).
// [photo] Which face is which, worked out 2026-11-26 from the 2021 photo from the walk to the auditorium (its camera
//   fitted to the auditorium's front: about (-38.5, -117), looking 17 degrees left of +z; the block's corner with the
//   campus face lands at the left end of the blank block), the older drone shot (the same face runs parallel to the
//   drive and its hedge), and the user's photos at night (2026-11-25: 6, 13, 16, 17, 18, all taken from the footpath
//   on the far side of the boulevard, the street lights' side, looking east across the boulevard's railing wall):
//   - The boulevard face, from the campus corner to the road end: a blank block with a few small vents; a bay of
//     arched loggias, two a floor up three floors, arched windows below; the stair tower standing out of the face,
//     a big dark window a floor, "V / ASOGLI COMPLEX" over the arched way in at its foot, rising to a stepped crown;
//     six bays of open corridors on three floors (rooms' windows and doors behind slotted white fronts, an open walk
//     with railings in some bays on the ground floor); a narrow end block with small windows.
//   - The face into the campus: open corridors the same way (photo 16, the drone shot), cars nosed in below them.
//   - The road end: mostly plain wall between upright strips, three small windows in a row, then two, then two, on
//     each floor, and balconies stacked in a recess at the far corner (2021 from the gate).
//   - Four storeys (ground and three), not five: three rows of corridor windows and three of arches in every photo.
// [guess] everything inside, laid out the way Ghanaian university blocks round a courtyard usually are: a covered
//   walk round the courtyard on every floor, lecture rooms off it with their doors on the walk, rows of tables and
//   plastic chairs facing a whiteboard; arched passages through the wings into the courtyard; the stairs in the
//   hall behind the tower. Only the ground floor is fitted out; the upper floors are their windows and corridors. The
//   first flight of stairs climbs to its landing (ground.ts reads floors up to 2.4 m), the rest is drawn.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blockers, boxes, canvasTexture, fitText, lambert, placed, single, withSeats, type BoxSpec, type Placement, type Seat } from './kit.ts';
import { BOULEVARD, EAST, type Area } from './layout.ts';
import { PLASTER_LIFT, shadeFill } from './buildings.ts';
import { leafyShrubs, plasterMaterial } from './nature.ts';
import { Glazing, type Fixture } from './afeti.ts';
import { openingsMaterial, openingUv, type DoorKind, type WindowKind } from './openings.ts';
import { plasticChairGeometry } from './props.ts';
import { PROP_MODELS, RealProps } from './realProps.ts';

const A = EAST.asogli;
const C = EAST.asogliCourt;
const H = EAST.asogliHeight;
const FLOOR = 3.6;
/** The upper floors (the ground floor is 0). */
const UPSTAIRS = [1, 2, 3];
const T = 0.25; // walls
// [photo] 2021, photo 1 (both blocks' faces turned the same way, so in the same light): the wall is a little redder
// and bluer than the auditorium's cream, red/green x1.12 and blue/green x1.03, about 0.9 as bright. Rendered beside the
// auditorium's cream, this tint gives that.
const PINK = 0xeed6cd;
const WHITE = 0xf3efe6; // [photo] the corridors' fronts, the piers, the slabs
const PAINT = 0xefe8da; // inside, between the rooms
const TERRAZZO = 0xc2bbae;
/** [photo] How far the tower rises over the eaves (photo 17: about two thirds of a floor), and how far back over the stair hall. */
const TOWER_UP = 2.2;
const TOWER_BACK = A.minX + 3.2;

/** [guess] The plan, as lines: walls stand on these, rooms lie between. */
export const ASOGLI = {
  /**
   * [photo] The boulevard face's parts as [south, north] in z, from the corner with the campus face to the road end.
   * Measured on the 2021 photo from the walk to the auditorium (its camera fitted to the auditorium's front) and on
   * the drone shot; the corridors are six bays like the photos at night; [guess] to a metre or so.
   */
  face: {
    block: [A.minZ, -56] as [number, number],
    arched: [-56, -51.15] as [number, number],
    tower: [-51.15, -44] as [number, number],
    corridor: [-44, -22.4] as [number, number],
    end: [-22.4, A.maxZ] as [number, number],
  },
  /** The open corridors: their bays, and how far in from the face the rooms' wall stands. [guess] from the photos. */
  bay: 3.6,
  depth: 2.3,
  /** The rooms' wall behind the boulevard face's corridor. */
  west: { wall: A.minX + 2.3 },
  /** The corridor along the campus face: the rooms' wall behind it, and where it runs (the corner block to the end block). */
  south: { wall: A.minZ + 2.3, from: A.minX + 2.3, to: A.maxX - 2.3 },
  /** The covered walk round the courtyard: the rooms' wall stands this far back from the courtyard's edge. */
  walk: 2.4,
  floor: 0.06,
  ceiling: 3.3,
  /**
   * Arched ways through the wings into the courtyard: off the boulevard's corridor (in a bay left open), from the car
   * park, off the campus corridor. [guess] where.
   */
  passages: { west: [-36.5, -33.5] as [number, number], north: [38.4, 41.6] as [number, number], south: [28.8, 31.8] as [number, number], height: 3.0 },
  /** [photo] The stair tower's front part, standing out of the boulevard face by 1.4 m. */
  tower: { minX: A.minX - 1.4, maxX: A.minX, minZ: -51.15, maxZ: -44 } as Area,
  /** The stair hall: the tower and the hall behind it, to the walk round the courtyard (inside the walls). */
  stairHall: { minX: A.minX - 1.4 + T, maxX: C.minX - 2.4 - T, minZ: -51.15 + T, maxZ: -44 - T } as Area,
  /** The stairs: two flights of 9 risers of 0.2 m on 0.5 m treads, 1.4 m wide, a landing between at 1.8 m. */
  stairs: { rise: 0.2, tread: 0.5, steps: 9, width: 1.4 },
  /** The stair hall's door onto the walk round the courtyard, and its door into the boulevard corridor. */
  hallDoors: { walk: -45.8, corridor: [A.minX + 0.35, A.minX + 1.95] as [number, number] },
  /**
   * [photo] The balconies stacked at the far end of the road end, from x `minX` to the far side: upstairs the wall
   * stands `depth` back behind white fronts; the ground floor's wall is on the face. [guess] the depth.
   */
  loggia: { minX: 49.6, depth: 1.8 },
  /** [photo] The arched loggias' two columns (z), each arch `w` wide and `up` to its crown above its floor. */
  arches: [-54.85, -52.3] as [number, number],
  arch: { w: 1.9, up: 2.75 },
  /** [photo] Ground floor bays of the corridors with a railing along the front (the rest open), counted from the tower / the corner block. */
  railed: { west: [1, 3, 5], south: [0, 1, 3, 4, 6, 7, 8] },
};

const F = ASOGLI.face;
const tw = ASOGLI.tower;
const TM = (tw.minZ + tw.maxZ) / 2; // the tower's middle, on the face

/**
 * The wings, the parts of the block that are rooms and corridors (the courtyard between them is lawn), and the
 * stair tower: no grass grows and no tree stands in these (grounds.ts).
 */
export function asogliWings(): Area[] {
  return [
    { minX: A.minX, maxX: C.minX, minZ: A.minZ, maxZ: A.maxZ },
    { minX: C.maxX, maxX: A.maxX, minZ: A.minZ, maxZ: A.maxZ },
    { minX: C.minX, maxX: C.maxX, minZ: A.minZ, maxZ: C.minZ },
    { minX: C.minX, maxX: C.maxX, minZ: C.maxZ, maxZ: A.maxZ },
    ASOGLI.tower,
  ];
}

/**
 * Paved walks to the ways in. [photo] the drone shot: a paved apron from the drive to the tower's arch, lawn along the
 * rest of the boulevard face. [guess] a walk to the corridor's open bay at the passage; from the car park to the arch
 * in the road end; from the service road to the passage off the campus corridor.
 */
export const ASOGLI_PAVING: Area[] = [
  { minX: EAST.drive.maxX, maxX: A.minX, minZ: tw.minZ - 1.4, maxZ: tw.maxZ + 1.4 },
  { minX: EAST.drive.maxX, maxX: A.minX, minZ: ASOGLI.passages.west[0], maxZ: ASOGLI.passages.west[1] },
  { minX: 34, maxX: ASOGLI.passages.north[1], minZ: A.maxZ, maxZ: -15 },
  { minX: ASOGLI.passages.south[0], maxX: ASOGLI.passages.south[1], minZ: -69, maxZ: A.minZ },
];

/** The rooms' wall round the courtyard walk: the courtyard grown by the walk. */
const IW: Area = { minX: C.minX - ASOGLI.walk, maxX: C.maxX + ASOGLI.walk, minZ: C.minZ - ASOGLI.walk, maxZ: C.maxZ + ASOGLI.walk };
/** The outer walls' inside lines: the rooms' far ends (behind the corridors on the boulevard and campus faces). */
const OW: Area = { minX: ASOGLI.west.wall, maxX: A.maxX, minZ: ASOGLI.south.wall, maxZ: A.maxZ };

/** A room off the walk: its floor, the wall its door is in ('n' = towards -z ... as faces), and where the board is. */
interface Room {
  area: Area;
  door: { side: 'n' | 's' | 'e' | 'w'; at: number };
  board: 'n' | 's' | 'e' | 'w' | null;
}

/** [guess] The ground floor's rooms, round from the stair hall; their doors open onto the walk round the courtyard. */
export function asogliRooms(): Room[] {
  const r: Room[] = [];
  const P = ASOGLI.passages;
  const w = (z0: number, z1: number): Room => ({ area: { minX: OW.minX, maxX: IW.minX, minZ: z0, maxZ: z1 }, door: { side: 'e', at: z1 - 1.3 }, board: 'n' });
  const e = (z0: number, z1: number): Room => ({ area: { minX: IW.maxX, maxX: OW.maxX, minZ: z0, maxZ: z1 }, door: { side: 'w', at: z1 - 1.3 }, board: 'n' });
  // The wing along the boulevard, north of the stair hall: a room either side of the passage.
  r.push(w(F.tower[1], P.west[0]), w(P.west[1], IW.maxZ));
  // The road end: a room at the corner, a lecture room, the passage, a big lecture room at the far corner.
  const n = (x0: number, x1: number, at: number): Room => ({ area: { minX: x0, maxX: x1, minZ: IW.maxZ, maxZ: OW.maxZ }, door: { side: 'n', at }, board: 'w' });
  r.push(n(OW.minX, C.minX, IW.minX + 1.2), n(C.minX, P.north[0], P.north[0] - 1.3), n(P.north[1], OW.maxX, IW.maxX - 1.2));
  // The far wing.
  r.push(e(IW.minZ, -44.5), e(-44.5, -38), e(-38, -31.5), e(-31.5, IW.maxZ));
  // The wing into the campus: a room behind the arched loggias, the passage, two lecture halls.
  const s = (x0: number, x1: number, at: number): Room => ({ area: { minX: x0, maxX: x1, minZ: OW.minZ, maxZ: IW.minZ }, door: { side: 's', at }, board: 'e' });
  r.push(s(OW.minX, P.south[0], IW.minX + 0.9), s(P.south[1], 41, P.south[1] + 1.3), s(41, OW.maxX, IW.maxX - 1.2));
  return r;
}

/** Which of the walk's walls a room's door is in: the room's side facing the walk. */
function doorWall(r: Room): 'road' | 'campus' | 'boulevard' | 'far' {
  return ({ n: 'road', s: 'campus', e: 'boulevard', w: 'far' } as const)[r.door.side];
}

/** Where each of the walk's walls stands, on its walk side. */
const WALL_AT = { road: IW.maxZ, campus: IW.minZ, boulevard: IW.minX, far: IW.maxX };

/** Windows and doors on the openings atlas: one draw call. */
class Openings {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  add(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, kind: WindowKind | DoorKind): void {
    const [cx, cz] = [x + nx * 0.03, z + nz * 0.03];
    const [rx, rz] = [nz * (w / 2), -nx * (w / 2)];
    const p = [[cx + rx, y, cz + rz], [cx - rx, y, cz - rz], [cx - rx, y + h, cz - rz], [cx + rx, y + h, cz + rz]];
    const t = openingUv(kind);
    for (const i of [0, 2, 1, 0, 3, 2]) {
      this.pos.push(...p[i]);
      this.nor.push(nx, 0, nz);
      this.uv.push(t[i * 2], t[i * 2 + 1]);
    }
  }
  mesh(name: string): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(this.pos.length).fill(1), 3));
    return single(name, g, openingsMaterial());
  }
}

/** Collected parts. */
interface Out {
  solid: BoxSpec[]; // pink walls that reach the ground
  over: BoxSpec[]; // pink walls over the openings, up off the ground
  inside: BoxSpec[]; // the rooms' partitions (solid) in cream
  white: BoxSpec[]; // piers (solid, reach the ground)
  slabs: BoxSpec[]; // corridor floors, overhead
  trim: BoxSpec[]; // white beams under the slabs and bands along the eaves, overhead
  fronts: BoxSpec[]; // the slotted fronts along the corridors and across the loggias, one per bay
  railings: BoxSpec[]; // white railings along the ground floor's open corridors
  floors: THREE.BufferGeometry[];
  ceilings: THREE.BufferGeometry[];
  openings: Openings;
  glass: Glazing; // [photo] the outside windows and glass doors: aluminium, many lit after dark (afeti.ts)
  fixtures: Fixture[];
  arches: THREE.BufferGeometry[]; // arched windows
  archTops: THREE.BufferGeometry[]; // the round heads over the ways in and the loggias' arches
  shade: THREE.BufferGeometry[]; // the loggias' insides, in shade
  indoors: { ring: number[]; floor: number; ceiling: number }[];
}

const flat = (a: Area, y: number, up: boolean): THREE.BufferGeometry =>
  new THREE.PlaneGeometry(a.maxX - a.minX, a.maxZ - a.minZ).rotateX(up ? -Math.PI / 2 : Math.PI / 2).translate((a.minX + a.maxX) / 2, y, (a.minZ + a.maxZ) / 2);
const ringOf = (a: Area) => [a.minX, a.minZ, a.maxX, a.minZ, a.maxX, a.maxZ, a.minX, a.maxZ];
const boxOf = (a: Area, y0: number, y1: number, color?: number): BoxSpec => ({ x: (a.minX + a.maxX) / 2, z: (a.minZ + a.maxZ) / 2, w: a.maxX - a.minX, d: a.maxZ - a.minZ, h: y1 - y0, y: y0, color });

/**
 * A wall `thick` thick standing on a line along x (at z = `at`) or along z (at x = `at`), from a to b, `h` high,
 * with gaps [from, to, height] in it: the pieces between the gaps reach the ground (solid), the parts over them don't.
 */
function wall(solid: BoxSpec[], over: BoxSpec[], alongX: boolean, at: number, a: number, b: number, h: number, gaps: [number, number, number][] = [], color?: number, thick = T): void {
  const piece = (u0: number, u1: number, y0: number, y1: number): BoxSpec =>
    alongX ? { x: (u0 + u1) / 2, z: at, w: u1 - u0, d: thick, h: y1 - y0, y: y0, color } : { x: at, z: (u0 + u1) / 2, w: thick, d: u1 - u0, h: y1 - y0, y: y0, color };
  let from = Math.min(a, b);
  for (const [g0, g1, gh] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (g0 > from + 0.01) solid.push(piece(from, g0, 0, h));
    if (gh < h) over.push(piece(g0, g1, gh, h));
    from = g1;
  }
  if (Math.max(a, b) > from + 0.01) solid.push(piece(from, Math.max(a, b), 0, h));
}

/** Evenly spaced points from a to b, about `ASOGLI.bay` apart: the piers between a corridor's bays. */
const bays = (a: number, b: number, every = ASOGLI.bay) => {
  const n = Math.max(1, Math.round((b - a) / every));
  return Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
};

/**
 * An open corridor along a face: its floors and roof slab, the beams under them at each pier, the piers, the slotted
 * fronts upstairs, white railings in the ground floor's `railed` bays, and on the rooms' wall behind a door and a
 * window a bay upstairs, a glass door or a louvre window a bay downstairs. `face` is the face's line, `back` the
 * rooms' wall's, `n` the way out (-1 or +1, along x when `alongX` is false), [a, b] its length.
 */
function corridor(o: Out, alongX: boolean, face: number, back: number, n: number, a: number, b: number, railed: readonly number[], skip: (u: number) => boolean): void {
  const at = (u: number, v: number) => (alongX ? { x: u, z: v } : { x: v, z: u });
  const [lo, hi] = [Math.min(face, back), Math.max(face, back)];
  const area: Area = alongX ? { minX: a, maxX: b, minZ: lo, maxZ: hi } : { minX: lo, maxX: hi, minZ: a, maxZ: b };
  const ps = bays(a, b);
  for (const k of [...UPSTAIRS, 4]) {
    const y = k * FLOOR;
    o.slabs.push(boxOf(area, y - 0.25, y));
    for (const u of ps.slice(1, -1)) {
      const len = hi - lo - 0.2;
      o.trim.push({ ...at(u, (lo + hi) / 2), w: alongX ? 0.3 : len, d: alongX ? len : 0.3, h: 0.4, y: y - 0.65 });
    }
  }
  // The band along the eaves over the top floor's corridor.
  const edge = face - n * 0.15;
  o.trim.push({ ...at((a + b) / 2, edge), w: alongX ? b - a : 0.3, d: alongX ? 0.3 : b - a, h: H - 4 * FLOOR, y: 4 * FLOOR });
  const pier = face - n * 0.2;
  for (const u of ps) o.white.push({ ...at(u, pier), w: 0.4, d: 0.4, h: 4 * FLOOR });
  const front = face - n * 0.08;
  for (let k = 0; k + 1 < ps.length; k++) {
    const [u0, u1] = [ps[k] + 0.2, ps[k + 1] - 0.2];
    const mid = (u0 + u1) / 2;
    for (const f of UPSTAIRS) o.fronts.push({ ...at(mid, front), w: alongX ? u1 - u0 : 0.15, d: alongX ? 0.15 : u1 - u0, h: 1.05, y: f * FLOOR });
    if (railed.includes(k)) o.railings.push({ ...at(mid, face - n * 0.12), w: alongX ? u1 - u0 : 0.05, d: alongX ? 0.05 : u1 - u0, h: 1.0 });
    // On the rooms' wall: downstairs a glass door or a louvre window, upstairs a door and a window.
    if (skip(mid)) continue;
    const [nx, nz] = alongX ? [0, n] : [n, 0];
    const p = (du: number) => at(mid + du, back);
    if (k % 2 === 0) o.glass.add(p(0).x, 0.15, p(0).z, nx, nz, 2.0, 2.3, 'double');
    else o.openings.add(p(0).x, 1.0, p(0).z, nx, nz, 1.4, 1.3, 'louvre');
    for (const f of UPSTAIRS) {
      o.openings.add(p(-1.05).x, f * FLOOR + 0.05, p(-1.05).z, nx, nz, 0.9, 2.15, 'wood');
      o.glass.add(p(0.55).x, f * FLOOR + 0.95, p(0.55).z, nx, nz, 1.7, 1.35, 'sliding');
    }
  }
  o.floors.push(flat(area, ASOGLI.floor, true));
  o.indoors.push({ ring: ringOf(area), floor: ASOGLI.floor, ceiling: FLOOR - 0.3 });
}

export function buildAsogli(scene: THREE.Scene): void {
  const o: Out = { solid: [], over: [], inside: [], white: [], slabs: [], trim: [], fronts: [], railings: [], floors: [], ceilings: [], openings: new Openings(), glass: new Glazing(0.6, 0.35), fixtures: [], arches: [], archTops: [], shade: [], indoors: [] };
  const P = ASOGLI.passages;
  const ph = P.height;
  const rooms = asogliRooms();
  const doorW = 1.2;
  const doorH = 2.3;
  const sh = ASOGLI.stairHall;
  const L = ASOGLI.loggia;
  const tH = H + TOWER_UP;
  const ceil = ASOGLI.ceiling;
  const head = (x: number, z: number, w: number, yaw: number, top: number) => o.archTops.push(new THREE.PlaneGeometry(w, w / 2).rotateY(yaw).translate(x, top - w / 4, z));

  // --- the boulevard face's solid parts: the blank block at the corner and the end block at the road end ---
  o.solid.push(boxOf({ minX: A.minX, maxX: OW.minX, minZ: F.block[0], maxZ: F.block[1] }, 0, H, PINK));
  o.solid.push(boxOf({ minX: A.minX, maxX: OW.minX, minZ: F.end[0], maxZ: F.end[1] }, 0, H, PINK));
  // ... and the campus face's end block at the far corner.
  o.solid.push(boxOf({ minX: ASOGLI.south.to, maxX: A.maxX - T, minZ: A.minZ, maxZ: OW.minZ }, 0, H, PINK));

  // --- the arched loggias: the face's wall with two arches a floor upstairs, a loggia behind each floor ---
  // [photo] photos 13, 16, 17 at night: each arch open to its crown, a white slotted balcony front across its foot, the
  // room's window lit behind; the ground floor two arched windows with grilles, in the face.
  const [ab0, ab1] = F.arched;
  const AR = ASOGLI.arch;
  o.solid.push({ x: A.minX + T / 2, z: (ab0 + ab1) / 2, w: T, d: ab1 - ab0, h: FLOOR, color: PINK });
  const edges = [ab0, ...ASOGLI.arches.flatMap((c) => [c - AR.w / 2, c + AR.w / 2]), ab1];
  for (let k = 0; k < edges.length; k += 2) o.over.push({ x: A.minX + T / 2, z: (edges[k] + edges[k + 1]) / 2, w: T, d: edges[k + 1] - edges[k], h: H - FLOOR, y: FLOOR, color: PINK });
  for (const c of ASOGLI.arches) {
    for (const f of UPSTAIRS) {
      const y0 = f * FLOOR;
      o.over.push({ x: A.minX + T / 2, z: c, w: T, d: AR.w, h: (f === 3 ? H : y0 + FLOOR) - (y0 + AR.up), y: y0 + AR.up, color: PINK });
      o.fronts.push({ x: A.minX + 0.14, z: c, w: 0.12, d: AR.w, h: 1.0, y: y0 });
      o.glass.add(OW.minX, y0 + 0.9, c, -1, 0, 1.3, 1.45, 'sliding', { curtains: false });
      head(A.minX - 0.02, c, AR.w, -Math.PI / 2, y0 + AR.up);
      head(A.minX + T + 0.02, c, AR.w, Math.PI / 2, y0 + AR.up);
    }
    archWindow(o, c, 0.35);
  }
  // In the loggias' shade: their back wall and sides darker than the sunlit face, so the arches read as openings.
  for (const f of UPSTAIRS) {
    const y0 = f * FLOOR;
    o.shade.push(new THREE.PlaneGeometry(ab1 - ab0, FLOOR - 0.25).rotateY(-Math.PI / 2).translate(OW.minX - 0.012, y0 + (FLOOR - 0.25) / 2, (ab0 + ab1) / 2));
    for (const [z, yaw] of [[ab0 + 0.012, 0], [ab1 - 0.012, Math.PI]] as const) {
      o.shade.push(new THREE.PlaneGeometry(OW.minX - A.minX - T, FLOOR - 0.25).rotateY(yaw).translate((A.minX + T + OW.minX) / 2, y0 + (FLOOR - 0.25) / 2, z));
    }
  }
  const loggia: Area = { minX: A.minX + T, maxX: OW.minX, minZ: ab0, maxZ: ab1 };
  for (const f of [...UPSTAIRS, 4]) o.slabs.push(boxOf(loggia, f * FLOOR - 0.25, f * FLOOR));
  // [photo] A ledge across the bay under each floor's arches.
  for (const f of UPSTAIRS) o.trim.push({ x: A.minX - 0.1, z: (ab0 + ab1) / 2, w: 0.2, d: ab1 - ab0 - 0.4, h: 0.16, y: f * FLOOR - 0.2 });

  // --- the stair tower: out of the face, an arched way in under the name, up through the roof to its crown ---
  wall(o.solid, o.over, false, tw.minX + T / 2, tw.minZ, tw.maxZ, tH, [[TM - 1.3, TM + 1.3, 2.9]], PINK);
  wall(o.solid, o.over, true, tw.minZ + T / 2, tw.minX + T, A.minX, tH, [], PINK);
  wall(o.solid, o.over, true, tw.maxZ - T / 2, tw.minX + T, A.minX, tH, [], PINK);
  o.over.push(boxOf({ minX: tw.minX, maxX: TOWER_BACK, minZ: tw.minZ, maxZ: tw.maxZ }, H - 0.6, tH, PINK));
  head(tw.minX - 0.02, TM, 2.6, -Math.PI / 2, 2.9);
  head(tw.minX + T + 0.02, TM, 2.6, Math.PI / 2, 2.9);
  for (const f of UPSTAIRS) {
    // [photo] the stairs' big window a floor, dark at night; a narrow window up each side.
    o.glass.add(tw.minX, f * FLOOR + 0.5, TM, -1, 0, 2.6, 2.4, 'sliding', { lit: false, curtains: false });
    for (const [z, n] of [[tw.minZ, -1], [tw.maxZ, 1]] as const) o.glass.add((tw.minX + A.minX) / 2, f * FLOOR + 0.5, z, 0, n, 0.45, 2.1, 'tall', { lit: false, curtains: false });
  }
  // [photo] A lamp over the way in.
  o.over.push({ x: tw.minX - 0.12, z: TM, w: 0.22, d: 0.36, h: 0.18, y: 2.94, color: 0x3a3d40 });
  o.fixtures.push({ kind: 'porch', x: tw.minX - 0.35, y: 2.9, z: TM, px: tw.minX - 1.8, pz: TM });

  // --- the corridors: along the boulevard face from the tower to the end block, along the campus face ---
  const westBack = OW.minX;
  wall(o.solid, o.over, false, westBack + T / 2, F.corridor[0], F.corridor[1], H, [[P.west[0], P.west[1], ph]], PINK);
  corridor(o, false, A.minX, westBack, -1, F.corridor[0], F.corridor[1], ASOGLI.railed.west, (u) => u > P.west[0] && u < P.west[1]);
  head(westBack - 0.02, (P.west[0] + P.west[1]) / 2, P.west[1] - P.west[0], -Math.PI / 2, ph);
  const S = ASOGLI.south;
  wall(o.solid, o.over, true, S.wall + T / 2, OW.minX, A.maxX - T, H, [[P.south[0], P.south[1], ph]], PINK);
  corridor(o, true, A.minZ, S.wall, -1, S.from, S.to, ASOGLI.railed.south, (u) => u > P.south[0] && u < P.south[1]);
  head((P.south[0] + P.south[1]) / 2, S.wall - 0.02, P.south[1] - P.south[0], Math.PI, ph);
  // The room behind the loggias: its wall on that side.
  wall(o.solid, o.over, false, OW.minX + T / 2, S.wall + T, IW.minZ - T, H, [], PINK);

  // --- the road end, the far side, the loggias at the far corner of the road end ---
  wall(o.solid, o.over, true, A.maxZ - T / 2, OW.minX, L.minX, H, [[P.north[0], P.north[1], ph]], PINK);
  head((P.north[0] + P.north[1]) / 2, A.maxZ + 0.02, P.north[1] - P.north[0], 0, ph);
  wall(o.solid, o.over, false, A.maxX - T / 2, A.minZ, A.maxZ, H, [], PINK);
  const lw = A.maxX - T - L.minX; // the loggia's width, to the far wall's inside
  const lx = (L.minX + A.maxX - T) / 2;
  wall(o.solid, o.over, true, A.maxZ - T / 2, L.minX, A.maxX, FLOOR, [], PINK);
  o.over.push({ x: lx, z: A.maxZ - (L.depth + T / 2), w: lw, d: T, h: H - FLOOR, y: FLOOR, color: PINK }); // the wall behind
  o.over.push({ x: L.minX + T / 2, z: A.maxZ - L.depth / 2, w: T, d: L.depth, h: H - FLOOR, y: FLOOR, color: PINK }); // its side
  for (const f of [...UPSTAIRS, 4]) o.slabs.push({ x: lx, z: A.maxZ - L.depth / 2, w: lw, d: L.depth, h: 0.25, y: f * FLOOR - 0.25 });
  for (const f of UPSTAIRS) o.fronts.push({ x: lx, z: A.maxZ - 0.08, w: lw - 0.2, d: 0.15, h: 1.05, y: f * FLOOR });

  // [photo] Upright strips standing out of the faces: either side of the road end's plain wall; on the boulevard face
  // where the corridors meet the end block, and at the corner; on the campus face where its corridor ends.
  for (const [x, z] of [[OW.minX, A.maxZ + 0.15], [L.minX, A.maxZ + 0.15]]) o.solid.push({ x, z, w: 0.7, d: 0.3, h: H - 0.25, color: PINK });
  for (const z of [F.end[0] + 0.35, A.minZ + 0.35]) o.solid.push({ x: A.minX - 0.15, z, w: 0.3, d: 0.7, h: H - 0.25, color: PINK });
  o.solid.push({ x: S.to + 0.25, z: A.minZ - 0.15, w: 0.5, d: 0.3, h: H - 0.25, color: PINK });

  // --- the rooms' wall round the courtyard walk, full height, a door into each room and the passages through ---
  // Each room's door is in the walk's wall on that room's side: a room facing -z ('n') opens through the road-side
  // wall, and so on round (doorWall). The campus side's wall carries on west as the stair hall's wall, to the tower.
  const gaps: Record<'road' | 'campus' | 'boulevard' | 'far', [number, number, number][]> = { road: [], campus: [], boulevard: [], far: [] };
  for (const r of rooms) gaps[doorWall(r)].push([r.door.at - doorW / 2, r.door.at + doorW / 2, doorH]);
  gaps.road.push([P.north[0], P.north[1], ph]);
  gaps.campus.push([P.south[0], P.south[1], ph]);
  gaps.boulevard.push([P.west[0], P.west[1], ph], [ASOGLI.hallDoors.walk - doorW / 2, ASOGLI.hallDoors.walk + doorW / 2, doorH]);
  wall(o.solid, o.over, true, IW.maxZ + T / 2, OW.minX, OW.maxX, H, gaps.road, PINK);
  wall(o.solid, o.over, true, IW.minZ - T / 2, A.minX, OW.maxX, H, gaps.campus, PINK);
  wall(o.solid, o.over, false, IW.maxX + T / 2, IW.minZ, IW.maxZ, H, gaps.far, PINK);
  wall(o.solid, o.over, false, IW.minX - T / 2, IW.minZ, IW.maxZ, H, gaps.boulevard, PINK);
  // The stair hall's side towards the corridor: a door through on the ground floor (and drawn upstairs).
  const [cd0, cd1] = ASOGLI.hallDoors.corridor;
  wall(o.solid, o.over, true, tw.maxZ - T / 2, A.minX, IW.minX - T, H, [[cd0, cd1, 2.4]], PINK);
  for (const f of UPSTAIRS) o.openings.add((cd0 + cd1) / 2, f * FLOOR + 0.05, tw.maxZ, 0, 1, 1.2, 2.3, 'wood');

  // --- partitions between the rooms and along the passages, to the ceiling ---
  const across = (z: number, x0: number, x1: number) => wall(o.inside, o.over, true, z, x0, x1, ceil, [], PAINT, 0.15);
  const along = (x: number, z0: number, z1: number) => wall(o.inside, o.over, false, x, z0, z1, ceil, [], PAINT, 0.15);
  for (const z of [P.west[0], P.west[1]]) across(z, OW.minX + T, IW.minX - T);
  for (const z of [-44.5, -38, -31.5]) across(z, IW.maxX + T, OW.maxX - T);
  for (const x of [C.minX, P.north[0], P.north[1]]) along(x, IW.maxZ + T, OW.maxZ - T);
  for (const x of [P.south[0], P.south[1], 41]) along(x, OW.minZ + T, IW.minZ - T);

  // --- floors, ceilings, the inside for the camera ---
  const insideOf = (a: Area): Area => ({ minX: a.minX + T, maxX: a.maxX - T, minZ: a.minZ + T, maxZ: a.maxZ - T });
  const fl = ASOGLI.floor;
  const walkRing: Area[] = [
    { minX: IW.minX, maxX: IW.maxX, minZ: C.maxZ, maxZ: IW.maxZ },
    { minX: IW.minX, maxX: IW.maxX, minZ: IW.minZ, maxZ: C.minZ },
    { minX: IW.minX, maxX: C.minX, minZ: C.minZ, maxZ: C.maxZ },
    { minX: C.maxX, maxX: IW.maxX, minZ: C.minZ, maxZ: C.maxZ },
  ];
  const passages: Area[] = [
    { minX: OW.minX, maxX: IW.minX, minZ: P.west[0], maxZ: P.west[1] },
    { minX: P.north[0], maxX: P.north[1], minZ: IW.maxZ, maxZ: OW.maxZ },
    { minX: P.south[0], maxX: P.south[1], minZ: OW.minZ, maxZ: IW.minZ },
  ];
  for (const a of [...walkRing, ...passages]) {
    o.floors.push(flat(a, fl, true));
    o.indoors.push({ ring: ringOf(a), floor: fl, ceiling: FLOOR - 0.3 });
  }
  for (const a of passages) o.ceilings.push(flat(insideOf(a), ceil, false));
  for (const r of rooms) {
    const a = insideOf(r.area);
    o.floors.push(flat(a, fl, true));
    o.ceilings.push(flat(a, ceil, false));
    o.indoors.push({ ring: ringOf(a), floor: fl, ceiling: ceil });
  }
  o.floors.push(flat(sh, fl, true));
  o.indoors.push({ ring: ringOf(sh), floor: fl, ceiling: H - 1 });

  // --- the walk round the courtyard upstairs: a floor slab on each floor, a slotted white front between the piers ---
  const front = (alongX: boolean, at: number, a: number, b: number, y: number) => {
    const xs = bays(a, b);
    for (let k = 0; k + 1 < xs.length; k++) {
      const [u0, u1] = [xs[k] + 0.2, xs[k + 1] - 0.2];
      o.fronts.push(alongX ? { x: (u0 + u1) / 2, z: at, w: u1 - u0, d: 0.15, h: 1.05, y } : { x: at, z: (u0 + u1) / 2, w: 0.15, d: u1 - u0, h: 1.05, y });
    }
  };
  for (const f of [...UPSTAIRS, 4]) for (const a of walkRing) o.slabs.push(boxOf(a, f * FLOOR - 0.25, f * FLOOR));
  for (const f of UPSTAIRS) {
    const y = f * FLOOR;
    front(true, C.maxZ - 0.08, C.minX, C.maxX, y);
    front(true, C.minZ + 0.08, C.minX, C.maxX, y);
    front(false, C.minX + 0.08, C.minZ, C.maxZ, y);
    front(false, C.maxX - 0.08, C.minZ, C.maxZ, y);
  }
  // The band along the courtyard's eaves.
  const band = H - 4 * FLOOR;
  o.trim.push(
    { x: (C.minX + C.maxX) / 2, z: C.minZ + 0.15, w: C.maxX - C.minX, d: 0.3, h: band, y: 4 * FLOOR },
    { x: (C.minX + C.maxX) / 2, z: C.maxZ - 0.15, w: C.maxX - C.minX, d: 0.3, h: band, y: 4 * FLOOR },
    { x: C.minX + 0.15, z: (C.minZ + C.maxZ) / 2, w: 0.3, d: C.maxZ - C.minZ, h: band, y: 4 * FLOOR },
    { x: C.maxX - 0.15, z: (C.minZ + C.maxZ) / 2, w: 0.3, d: C.maxZ - C.minZ, h: band, y: 4 * FLOOR },
  );
  for (const x of bays(C.minX, C.maxX)) o.white.push({ x, z: C.minZ, w: 0.4, d: 0.4, h: H - 0.1 }, { x, z: C.maxZ, w: 0.4, d: 0.4, h: H - 0.1 });
  for (const z of bays(C.minZ, C.maxZ).slice(1, -1)) o.white.push({ x: C.minX, z, w: 0.4, d: 0.4, h: H - 0.1 }, { x: C.maxX, z, w: 0.4, d: 0.4, h: H - 0.1 });

  // --- windows on the outside faces ---
  const ys = [0, ...UPSTAIRS].map((k) => k * FLOOR + 1.0);
  // `panes` windows side by side on a face facing (nx, nz), centred on (x, z).
  const row = (x: number, z: number, nx: number, nz: number, y: number, panes: number, w: number, h: number, kind: WindowKind = 'sliding', opts?: { lit?: boolean; curtains?: boolean }) => {
    for (let k = 0; k < panes; k++) {
      const d = (k - (panes - 1) / 2) * (w + 0.08);
      const [px, pz] = [x + Math.abs(nz) * d, z + Math.abs(nx) * d];
      if (kind === 'louvre') o.openings.add(px, y, pz, nx, nz, w, h, kind);
      else o.glass.add(px, y, pz, nx, nz, w, h, kind, opts);
    }
  };
  // The far side (no photo shows it): pairs, but not upstairs where it is the loggias' side.
  for (const y of ys) {
    for (const u of bays(A.minZ, A.maxZ).slice(0, -1).map((v, k, all) => (v + (all[k + 1] ?? A.maxZ)) / 2)) {
      if (y > FLOOR && u > A.maxZ - L.depth - 0.6) continue;
      for (const d of [-0.7, 0.7]) o.glass.add(A.maxX, y, u + d, 1, 0, 1.0, 1.2, 'sliding');
    }
  }
  for (const [k, y] of ys.entries()) {
    // [photo] The road end: three small windows, two, two; the loggia's ground floor.
    row(25.4, A.maxZ, 0, 1, y + 0.1, 3, 0.8, 1.05);
    row(34.5, A.maxZ, 0, 1, y + 0.1, 2, 0.8, 1.05);
    row(45.2, A.maxZ, 0, 1, y + 0.1, 2, 0.8, 1.05);
    if (k === 0) row(53, A.maxZ, 0, 1, y + 0.1, 2, 0.8, 1.05);
    // [photo] The boulevard face's end block: small windows in a row (louvres on the ground floor); the blank block's
    // few small square vents, on both its faces; the campus face's end block like the boulevard's.
    const endZ = (F.end[0] + 0.7 + F.end[1]) / 2;
    if (k === 0) {
      row(A.minX, endZ, -1, 0, y, 3, 0.6, 0.9, 'louvre');
      row(S.to + 0.5 + (A.maxX - S.to - 0.5) / 2, A.minZ, 0, -1, y, 2, 0.6, 0.9, 'louvre');
    } else {
      row(A.minX, endZ, -1, 0, y + 0.1, 3, 0.7, 1.0);
      row(S.to + 0.5 + (A.maxX - S.to - 0.5) / 2, A.minZ, 0, -1, y + 0.1, 2, 0.6, 1.0);
    }
    row(A.minX, (F.block[0] + 0.7 + F.block[1]) / 2, -1, 0, y + 0.7, 1, 0.5, 0.5, 'louvre');
    row((A.minX + OW.minX) / 2, A.minZ, 0, -1, y + 0.7, 1, 0.5, 0.5, 'louvre');
  }
  // The loggias at the road end: a door and a window off each balcony, on the wall behind.
  for (const f of UPSTAIRS) {
    const z = A.maxZ - L.depth;
    o.openings.add(51.2, f * FLOOR + 0.05, z, 0, 1, 0.9, 2.15, 'wood');
    o.glass.add(53.8, f * FLOOR + 1.0, z, 0, 1, 1.3, 1.3, 'sliding');
  }
  // Round the courtyard: louvre windows between the doors downstairs, a door and a window per bay upstairs.
  const walkFaces: [boolean, number, number, number, number][] = [
    [true, IW.maxZ, -1, IW.minX + 1, IW.maxX - 1],
    [true, IW.minZ, 1, IW.minX + 1, IW.maxX - 1],
    [false, IW.minX, 1, IW.minZ + 1, IW.maxZ - 1],
    [false, IW.maxX, -1, IW.minZ + 1, IW.maxZ - 1],
  ];
  for (const [alongX, at, n, a, b] of walkFaces) {
    for (const u of bays(a, b)) {
      const near = rooms.some((r) => Math.abs(r.door.at - u) < 1.6 && Math.abs(WALL_AT[doorWall(r)] - at) < 0.1);
      const passage = alongX
        ? (u > P.north[0] - 1.6 && u < P.north[1] + 1.6 && at === IW.maxZ) || (u > P.south[0] - 1.6 && u < P.south[1] + 1.6 && at === IW.minZ)
        : at === IW.minX && ((u > P.west[0] - 1.6 && u < P.west[1] + 1.6) || Math.abs(u - ASOGLI.hallDoors.walk) < 1.6);
      const [x, z] = alongX ? [u, at] : [at, u];
      const [nx, nz] = alongX ? [0, n] : [n, 0];
      if (!near && !passage) o.openings.add(x, 1.0, z, nx, nz, 1.4, 1.3, 'louvre');
      for (const f of UPSTAIRS) {
        o.openings.add(alongX ? x - 0.8 : x, f * FLOOR + 0.05, alongX ? z : z - 0.8, nx, nz, 0.9, 2.15, 'wood');
        o.openings.add(alongX ? x + 0.8 : x, f * FLOOR + 1.0, alongX ? z : z + 0.8, nx, nz, 1.2, 1.3, 'louvre');
      }
    }
  }

  // --- the roof: low and hipped all round the ring, wide eaves, its underside pale ---
  roof(scene);

  // --- the stairs, in the hall behind the tower ---
  stairs(scene);

  // --- draw it all ---
  const plaster = plasterMaterial(0xffffff, PLASTER_LIFT);
  scene.add(boxes('asogli walls', o.solid, PINK, { solid: true, material: plaster }));
  scene.add(boxes('asogli walls overhead', o.over, PINK, { material: plaster }));
  scene.add(boxes('asogli partitions', o.inside, PAINT, { solid: true, material: plasterMaterial(0xffffff, PLASTER_LIFT) }));
  scene.add(boxes('asogli piers', o.white, WHITE, { solid: true }));
  scene.add(boxes('asogli corridor floors', o.slabs, WHITE));
  scene.add(boxes('asogli beams and bands', o.trim, WHITE));
  const under = lambert({ color: 0xe6e1d6 });
  const soffit = single('asogli corridor soffits', mergeGeometries(o.slabs.map((b) => new THREE.PlaneGeometry(b.w, b.d).rotateX(Math.PI / 2).translate(b.x, (b.y ?? 0) - 0.02, b.z))), under);
  shadeFill(soffit, under, 0.24);
  scene.add(soffit);
  const slots = slotTexture();
  scene.add(boxes('asogli corridor fronts', o.fronts, 0xffffff, { material: lambert({ map: slots ?? undefined, color: slots ? 0xffffff : WHITE }) }));
  const bars = railingTexture();
  scene.add(boxes('asogli railings', o.railings, 0xffffff, { material: lambert(bars ? { map: bars, alphaTest: 0.5, side: THREE.DoubleSide } : { color: WHITE }) }));
  // (as tall as a person: the player climbs solids 0.35 to 1.3 m high, and these are railings, not steps)
  scene.add(blockers('asogli railings outline', o.railings.map((b) => ({ ...b, w: Math.max(b.w, 0.3), d: Math.max(b.d, 0.3), h: 1.9 }))));
  scene.add(single('asogli floors', mergeGeometries(o.floors), lambert({ color: TERRAZZO })));
  const ceilingMaterial = lambert({ color: 0xf2f0ea, emissive: 0x6a675f });
  scene.add(single('asogli ceilings', mergeGeometries(o.ceilings), ceilingMaterial));
  scene.add(o.openings.mesh('asogli windows'));
  const archFrame = archTexture(false);
  scene.add(single('asogli arched windows', mergeGeometries(o.arches), lambert(archFrame ? { map: archFrame, alphaTest: 0.5 } : { color: 0xf3efe6 })));
  const heads = archTexture(true);
  if (heads) {
    const m = plasterMaterial(PINK, PLASTER_LIFT);
    m.alphaMap = heads;
    m.alphaTest = 0.5;
    m.side = THREE.DoubleSide;
    scene.add(single('asogli arches', mergeGeometries(o.archTops), m));
  }
  scene.add(single('asogli loggia shade', mergeGeometries(o.shade), plasterMaterial(0xbfa59c, PLASTER_LIFT)));
  signs(scene);
  const glass = o.glass.mesh('asogli glazing');
  glass.userData.fixtures = o.fixtures; // world.ts lights them after dark
  scene.add(glass);
  grounds(scene);
  lectureRooms(scene, rooms);
  const holder = new THREE.Object3D();
  holder.name = 'asogli inside';
  holder.userData.indoors = o.indoors;
  scene.add(holder);
}

/** [photo] An arched opening's size: its width (its head a half circle of that), its height to the crown. */
const ARCH = { w: 1.7, h: 2.5 };

/** An arched window on the boulevard face, its sill at y0: the white frame and fanlight, the glazing behind. */
function archWindow(o: Out, z: number, y0: number): void {
  o.arches.push(new THREE.PlaneGeometry(ARCH.w, ARCH.h).rotateY(-Math.PI / 2).translate(A.minX - 0.06, y0 + ARCH.h / 2, z));
  o.glass.add(A.minX, y0, z, -1, 0, ARCH.w - 0.26, ARCH.h - ARCH.w / 2 - 0.02, 'tall', { curtains: false });
}

/** [photo] The corridors' white fronts: two long dark slots along each. */
function slotTexture(): THREE.CanvasTexture | null {
  return canvasTexture(256, 64, (ctx) => {
    ctx.fillStyle = '#f3efe6';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#3d3a36';
    for (const y of [20, 38]) ctx.fillRect(14, y, 228, 5);
  });
}

/** [photo] The ground floor's railings (photos 6, 17): white steel, a rail top and bottom, close upright bars. */
function railingTexture(): THREE.CanvasTexture | null {
  return canvasTexture(256, 64, (ctx) => {
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = '#f4f2ec';
    ctx.fillRect(0, 0, 256, 5);
    ctx.fillRect(0, 56, 256, 5);
    for (let x = 2; x < 256; x += 11) ctx.fillRect(x, 0, 3, 61);
  });
}

/**
 * An arched opening's white frame round its head and down its sides, a fanlight of dark glass in the head with white
 * bars fanning out (the window below shows through: the Glazing behind); or the round head over a way in (`head`).
 */
function archTexture(head: boolean): THREE.CanvasTexture | null {
  const tall = Math.round((128 * ARCH.h) / ARCH.w);
  return canvasTexture(128, head ? 64 : tall, (ctx) => {
    if (head) {
      // Wall white where it stays, black where the arch is open (an alpha map).
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 128, 64);
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.arc(64, 64, 60, Math.PI, 0);
      ctx.fill();
      return;
    }
    ctx.clearRect(0, 0, 128, tall);
    ctx.fillStyle = '#f3efe6';
    ctx.beginPath();
    ctx.arc(64, 64, 64, Math.PI, 0);
    ctx.rect(0, 64, 128, tall - 64);
    ctx.fill();
    ctx.fillStyle = '#2f3a44';
    ctx.beginPath();
    ctx.arc(64, 64, 55, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.clearRect(9, 66, 110, tall - 66);
    ctx.strokeStyle = '#f3efe6';
    ctx.lineWidth = 4;
    for (const a of [0.25, 0.5, 0.75]) {
      ctx.beginPath();
      ctx.moveTo(64, 64);
      ctx.lineTo(64 - 55 * Math.cos(Math.PI * a), 64 - 55 * Math.sin(Math.PI * a));
      ctx.stroke();
    }
    ctx.fillStyle = '#f3efe6';
    ctx.fillRect(9, 61, 110, 5); // the transom at the spring
    // [photo] grilles over the ground floor's arched windows
    ctx.fillStyle = 'rgba(40, 40, 40, 0.9)';
    for (let x = 22; x < 110; x += 14) ctx.fillRect(x, 70, 2, tall - 74);
  });
}

/** [photo] The name over the way in from the car park, and the block's letter and name on the tower. */
function signs(scene: THREE.Scene): void {
  const tex = canvasTexture(512, 64, (ctx) => {
    ctx.fillStyle = '#f3efe6';
    ctx.fillRect(0, 0, 512, 64);
    fitText(ctx, 'ASOGLI COMPLEX', 256, 34, 490, 44, '#1d5fb4', 3);
  });
  const x = (ASOGLI.passages.north[0] + ASOGLI.passages.north[1]) / 2;
  const plate = new THREE.PlaneGeometry(4.2, 0.52).translate(x, ASOGLI.passages.height + 0.45, A.maxZ + 0.04);
  scene.add(single('asogli name', plate, lambert(tex ? { map: tex } : { color: 0xf3efe6 })));
  // [photo] On the tower over its way in (the user's photos at night, 2026-11-25): a big "V", the block's letter, over
  // "ASOGLI COMPLEX", in dark grey letters standing on the wall, facing the boulevard.
  const v = canvasTexture(512, 208, (ctx) => {
    ctx.clearRect(0, 0, 512, 208);
    ctx.shadowColor = 'rgba(40, 30, 30, 0.45)';
    ctx.shadowOffsetX = 3;
    ctx.shadowOffsetY = 5;
    ctx.shadowBlur = 3;
    fitText(ctx, 'V', 256, 70, 200, 132, '#3b3838', 0);
    fitText(ctx, 'ASOGLI COMPLEX', 256, 172, 480, 52, '#3b3838', 4);
  });
  const name = new THREE.PlaneGeometry(2.2, 0.894).rotateY(-Math.PI / 2).translate(tw.minX - 0.03, 3.64, TM); // (over the lamp, under the window)
  scene.add(single('asogli tower name', name, lambert(v ? { map: v, alphaTest: 0.3 } : { color: 0x3b3838 })));
}

/**
 * Round the block. [photo] the drone shot: lawn along the boulevard face between the drive and the block, with shrubs
 * along its foot, a paved apron to the tower (ASOGLI_PAVING); lawn and a few round shrubs below the campus face's
 * corridor where the cars stop. The user's photos at night show flowering shrubs at the foot of the arched bay and the
 * corridors. [photo] photo 6: a grey electricity cabinet on the verge behind the boulevard's west railing wall,
 * across from the block's road end; [guess] where along it.
 * (The fence the photos show is the boulevard's railing wall, BOULEVARD.wall: they were taken from its far side.)
 */
export const ASOGLI_CABINET = { x: -BOULEVARD.wallX - BOULEVARD.wall.thickness / 2 - 0.25, z: -9.5 };

function grounds(scene: THREE.Scene): void {
  const greens = [0x3f6a2e, 0x4a7a33, 0x56853a];
  const shrubs: Placement[] = [];
  const beds: BoxSpec[] = [];
  const bed = (x: number, z: number, w: number, d: number, n: number, alongZ: boolean, seed: number) => {
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n - 0.5;
      const big = (k + seed) % 3 === 0; // an oleander now and then, taller than the rest
      const s = big ? 0.95 : 0.65;
      shrubs.push({ x: alongZ ? x : x + t * w, y: s * (big ? 1.2 : 0.9), z: alongZ ? z + t * d : z, scale: [s * 0.85, s * (big ? 1.2 : 0.9), s * 0.85], rotY: k * 1.7 + seed, color: greens[(k + seed) % 3] });
    }
    beds.push({ x, z, w, d, h: 1.4 });
  };
  // Along the boulevard face: in front of the corridor's railed bays, and the arched bay's windows.
  const ps = bays(ASOGLI.face.corridor[0], ASOGLI.face.corridor[1]);
  for (const k of ASOGLI.railed.west) bed(A.minX - 0.75, (ps[k] + ps[k + 1]) / 2, 1.0, ps[k + 1] - ps[k] - 0.6, 2, true, k);
  bed(A.minX - 0.75, (ASOGLI.face.block[0] + ASOGLI.face.block[1]) / 2 + 1, 1.0, 4.5, 3, true, 7);
  // Along the campus face's corridor, west of the passage, where no car stops.
  const sp = bays(ASOGLI.south.from, ASOGLI.south.to);
  for (const k of [0, 1]) bed((sp[k] + sp[k + 1]) / 2, A.minZ - 0.75, sp[k + 1] - sp[k] - 0.8, 1.0, 2, false, k + 3);
  scene.add(leafyShrubs('asogli shrubs', shrubs, greens[0]));
  scene.add(blockers('asogli shrub beds', beds));
  // The electricity cabinet: a steel box on a plinth against the wall, its door rusted brown.
  const c = ASOGLI_CABINET;
  scene.add(boxes('asogli cabinet', [
    { x: c.x, z: c.z, w: 0.45, d: 0.85, h: 0.15, color: 0xb8b2a6 },
    { x: c.x, z: c.z, w: 0.42, d: 0.8, h: 1.55, y: 0.15, color: 0x8f8c86 },
    { x: c.x - 0.22, z: c.z, w: 0.03, d: 0.66, h: 1.3, y: 0.27, color: 0x7a4e36 },
  ], 0xffffff, { solid: true }));
}

/**
 * The roof: low hips all round the ring. Each slope runs from an eave (out past the walls, outside or over the
 * courtyard) up to the ridge along the middle of its wing; the corners meet in hips outside and valleys inside.
 */
function roof(scene: THREE.Scene): void {
  const over = 1.0;
  const eave = H - 0.25;
  const top = H + 1.8;
  const out: Area = { minX: A.minX - over, maxX: A.maxX + over, minZ: A.minZ - over, maxZ: A.maxZ + over };
  const inn: Area = { minX: C.minX + over, maxX: C.maxX - over, minZ: C.minZ + over, maxZ: C.maxZ - over };
  const ridge: Area = { minX: (A.minX + C.minX) / 2, maxX: (A.maxX + C.maxX) / 2, minZ: (A.minZ + C.minZ) / 2, maxZ: (A.maxZ + C.maxZ) / 2 };
  const corners = (a: Area, y: number) => [[a.minX, y, a.minZ], [a.maxX, y, a.minZ], [a.maxX, y, a.maxZ], [a.minX, y, a.maxZ]];
  const [o, r, i] = [corners(out, eave), corners(ridge, top), corners(inn, eave)];
  const pos: number[] = [];
  const quad = (p: number[][]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) pos.push(...p[k]);
  };
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    quad([o[k], r[k], r[j], o[j]]); // outer slope
    quad([r[k], i[k], i[j], r[j]]); // inner slope, down to the courtyard
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  scene.add(single('asogli roof', g, lambert({ color: 0xc8cbc6, side: THREE.DoubleSide, flatShading: true })));
  // A white fascia round the eaves, outside and in.
  const fascia: BoxSpec[] = [];
  for (const a of [out, inn]) {
    fascia.push({ x: (a.minX + a.maxX) / 2, z: a.minZ, w: a.maxX - a.minX, d: 0.08, h: 0.35, y: eave - 0.3 }, { x: (a.minX + a.maxX) / 2, z: a.maxZ, w: a.maxX - a.minX, d: 0.08, h: 0.35, y: eave - 0.3 });
    fascia.push({ x: a.minX, z: (a.minZ + a.maxZ) / 2, w: 0.08, d: a.maxZ - a.minZ, h: 0.35, y: eave - 0.3 }, { x: a.maxX, z: (a.minZ + a.maxZ) / 2, w: 0.08, d: a.maxZ - a.minZ, h: 0.35, y: eave - 0.3 });
  }
  scene.add(boxes('asogli fascia', fascia, WHITE));
  // [photo] The tower's crown: over its parapet it steps in twice, a white coping on each step.
  const [cx, cz] = [(tw.minX + TOWER_BACK) / 2, TM];
  const [w, d] = [TOWER_BACK - tw.minX, tw.maxZ - tw.minZ];
  const y0 = H + TOWER_UP;
  scene.add(boxes('asogli tower crown', [
    { x: cx, z: cz, w: w - 0.8, d: d - 1.2, h: 0.75, y: y0, color: PINK },
    { x: cx, z: cz, w: w - 1.6, d: d - 3.2, h: 0.5, y: y0 + 0.85, color: PINK },
  ], PINK, { material: plasterMaterial(0xffffff, PLASTER_LIFT) }));
  scene.add(boxes('asogli tower roof', [
    { x: cx, z: cz, w: w + 0.3, d: d + 0.3, h: 0.25, y: y0 - 0.1 },
    { x: cx, z: cz, w: w - 0.6, d: d - 1.0, h: 0.12, y: y0 + 0.75 },
    { x: cx, z: cz, w: w - 1.4, d: d - 3.0, h: 0.12, y: y0 + 1.35 },
  ], WHITE));
}

/**
 * A dog-leg stair against the stair hall's south wall: the first flight climbs towards the courtyard (+x) to a
 * landing at 1.8 m, the second climbs back towards the boulevard to the first floor. You can walk up the first flight
 * to the landing (userData.floor, read by ground.ts); the second is drawn, and solid.
 */
function stairs(scene: THREE.Scene): void {
  const s = ASOGLI.stairs;
  const hall = ASOGLI.stairHall;
  const z0 = hall.minZ; // the wall's inside
  const run = s.steps * s.tread;
  const rise = s.steps * s.rise;
  const landing = 1.6;
  const xLanding = hall.maxX - landing; // the top of the first flight
  const xStart = xLanding - run; // its foot
  const stone = 0xb9b2a5;
  const climb: BoxSpec[] = [];
  for (let k = 1; k <= s.steps; k++) climb.push({ x: xStart + (k - 0.5) * s.tread, z: z0 + s.width / 2, w: s.tread, d: s.width, h: k * s.rise, color: stone });
  climb.push({ x: xLanding + landing / 2, z: z0 + s.width, w: landing, d: 2 * s.width, h: rise, color: stone });
  const flight = boxes('asogli stairs', climb, stone);
  flight.userData.floor = true;
  scene.add(flight);
  const zUp = z0 + 1.5 * s.width; // the second flight's middle
  const second: BoxSpec[] = [];
  for (let k = 1; k <= s.steps; k++) second.push({ x: xLanding - (k - 0.5) * s.tread, z: zUp, w: s.tread, d: s.width, h: s.rise, y: rise + (k - 1) * s.rise, color: stone });
  scene.add(boxes('asogli stairs up', second, stone));
  // The second flight's sloping underside, so it doesn't float.
  const under = new THREE.BoxGeometry(Math.hypot(run, rise), 0.22, s.width).rotateZ(-Math.atan2(rise, run)).translate(xStart + run / 2, rise * 1.5 - 0.3, zUp);
  scene.add(single('asogli stair underside', under, lambert({ color: stone })));
  // Between the flights: a wall from the ground up to the second flight's steps.
  scene.add(boxes('asogli stair wall', [{ x: xStart + run / 2, z: z0 + s.width + 0.06, w: run, d: 0.12, h: rise + 1.0, color: PAINT }], PAINT, { solid: true }));
  scene.add(blockers('asogli stairs up footprint', [{ x: xStart + run / 2, z: zUp, w: run, d: s.width, h: 2 }]));
  // A steel handrail up the second flight's open side.
  const rail = new THREE.BoxGeometry(Math.hypot(run, rise), 0.05, 0.05).rotateZ(-Math.atan2(rise, run)).translate(xStart + run / 2, rise * 1.5 + 0.95, z0 + 2 * s.width - 0.05);
  scene.add(single('asogli stair rail', rail, lambert({ color: 0x3a3d40 })));
}

/**
 * The lecture rooms: a whiteboard on the front wall and a lecturer's table before it; rows of tables, two plastic
 * chairs at each, facing the board, an aisle down the side the door is on. Tables are solid; the chairs are seats.
 */
function lectureRooms(scene: THREE.Scene, rooms: readonly Room[]): void {
  const tables: BoxSpec[] = []; // what's solid: the real tables stand in these (realProps.ts)
  const real = new RealProps();
  const [tw, th, td] = PROP_MODELS.table.size;
  const boards: BoxSpec[] = [];
  const chairs: Placement[] = [];
  const seats: Seat[] = [];
  const feet: BoxSpec[] = []; // each chair's legs: solid, and what the seat stands on
  const fl = ASOGLI.floor;
  for (const r of rooms) {
    if (!r.board) continue;
    const a = { minX: r.area.minX + T, maxX: r.area.maxX - T, minZ: r.area.minZ + T, maxZ: r.area.maxZ - T };
    // Room axes: `f` points from the back of the room to the board; `s` across it.
    const [fx, fz] = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[r.board];
    const front = fx !== 0 ? (fx > 0 ? a.maxX : a.minX) : fz > 0 ? a.maxZ : a.minZ;
    const back = fx !== 0 ? (fx > 0 ? a.minX : a.maxX) : fz > 0 ? a.minZ : a.maxZ;
    const [s0, s1] = fx !== 0 ? [a.minZ, a.maxZ] : [a.minX, a.maxX];
    const depth = Math.abs(front - back);
    const width = s1 - s0;
    // The board, and the lecturer's table.
    const mid = (s0 + s1) / 2;
    const at = (d: number, s: number) => (fx !== 0 ? { x: front - fx * d, z: s } : { x: s, z: front - fz * d });
    const yaw = Math.atan2(-fx, -fz); // facing the board
    /** One table, its user facing the board or (the lecturer) the room; a single model each, as there are hundreds. */
    const table = (d: number, s: number, w: number, deep: number, h: number) => {
      const p = at(d, s);
      tables.push({ ...p, w: fx !== 0 ? deep : w, d: fx !== 0 ? w : deep, h, y: fl });
      real.add('table', { ...p, y: fl, rotY: yaw, scale: [w / tw, h / th, deep / td] });
    };
    const bw = Math.min(3.6, width - 1.2);
    boards.push({ ...at(0.04, mid), w: fx !== 0 ? 0.05 : bw, d: fx !== 0 ? bw : 0.05, h: 1.2, y: fl + 0.95, color: 0xf7f7f4 });
    table(1.5, mid, 1.4, 0.7, 0.76);
    // The rows: an aisle of 1.1 m on the side the door is on, tables of 1.8 m across the rest.
    // The door's wall: facing -z ('n') is the room's z-min wall, facing -x ('w') its x-min wall, and so on.
    const doorSide = fx !== 0 ? (r.door.side === 'n' ? s0 : r.door.side === 's' ? s1 : r.door.at) : r.door.side === 'w' ? s0 : r.door.side === 'e' ? s1 : r.door.at;
    const doorNearStart = Math.abs(doorSide - s0) < Math.abs(doorSide - s1);
    const [c0, c1] = doorNearStart ? [s0 + 1.2, s1 - 0.4] : [s0 + 0.4, s1 - 1.2];
    const n = Math.floor((c1 - c0 + 0.3) / 2.1);
    if (n < 1) continue;
    // Rows 2 m apart: room behind each chair to stand up (seating.ts standSpot, 0.75 m back) before the next table.
    for (let d = 3.0; d < depth - 1.8; d += 2.0) {
      for (let k = 0; k < n; k++) {
        const sc = c0 + 0.9 + k * 2.1;
        table(d, sc, 1.8, 0.45, 0.74);
        for (const ds of [-0.45, 0.45]) {
          const p = at(d + 0.6, sc + ds);
          chairs.push({ x: p.x, z: p.z, y: fl, rotY: yaw });
          feet.push({ x: p.x, z: p.z, w: 0.42, d: 0.42, h: 0.45 });
          seats.push({ x: p.x, y: fl + 0.45, z: p.z, yaw });
        }
      }
    }
  }
  scene.add(blockers('asogli tables', tables));
  real.addTo(scene, 'asogli tables', 45);
  scene.add(boxes('asogli whiteboards', boards, 0xf7f7f4));
  scene.add(blockers('asogli chair footprints', feet));
  scene.add(withSeats(placed('asogli chairs', plasticChairGeometry(), chairs, 0x2f79c6, { material: lambert() }), seats));
}
