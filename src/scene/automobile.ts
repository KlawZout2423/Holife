// The Automobile Department quarter, down the road from the roundabout towards the Octagon (map: the workshops).
// [osm] the outlines: Automobile Department 314562087, Amatrol Lab 314562884 (with the service centre on its road end),
//   the hut 1418371251 at the yard's gate, the Taxi Rank 1332494117; all turned about 2.7 degrees off the scene's axes.
// [satellite] Esri 2019: three long sheds side by side along the road, a grey yard between the two western ones, two
//   small green-roofed labs at the yard's far end.
// [photo] Google Maps photospheres, Dec 2022 / Jan 2023 (Krelov Franklin), at the roundabout, the yard's gate and the
//   road past the Octagon:
//   - the Automobile Department: three storeys, white, its road end a blank gable wall; open walkways with solid fronts
//     on every floor along the side that faces the yard, square columns from the ground to the roof;
//   - the "HTU-JMTC Vehicle Service Centre" (Ho Technical University with Japan Motors Trading Company: the banner says
//     "An Industry-Academia Collaboration"): one storey across the road end of the Amatrol Lab, white over a red base,
//     a veranda on red-and-white posts under the roof's overhang, red fascia boards, big red workshop doors in the gable
//     ends; the Amatrol Lab's long two-storey block runs back behind it beside the yard, walkways facing the yard;
//   - the yard: walled from the road by a low red wall with white piers, a small white hut with a teal hipped roof at
//     the gate, cars and a white bus inside;
//   - in front: bare red earth to the road, a white kerb along the road's edge;
//   - the taxi rank: a flat canopy on thin posts, open all round, a small white office beside it (OSM 1332494118).
// [guess] every size the photos don't give; the classroom inside the department (where AUT 141 is taught, life.ts);
//   which walls have doors and windows; the benches under the canopy.
//
// Everything here is drawn in a few merged meshes. What is solid is given as outlines at the true angle
// (userData.solidRings, walls.ts), plus small upright boxes (columns, posts, piers): an OSM outline within
// FOOTPRINTS.margin of something solid gives way (footprints.ts), so the hand-built version is the one you see.
import * as THREE from 'three';
import { blockers, canvasTexture, fitText, flatRing, lambert, LAYER, railingWalls, single, withSeats, type BoxSpec, type Seat, type WallRun } from './kit.ts';
import { WALL, type Area } from './layout.ts';
import { groundShape, pavementMaterial, plasterMaterial, sheetMaterial } from './nature.ts';
import { buildOctagon } from './octagon.ts';
import type { Fixture } from './afeti.ts';
import { shadeFill } from './buildings.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { OPENING_CELLS, openingsMaterial, type DoorKind, type WindowKind } from './openings.ts';
import { StaticBatch, UNIT_BOX } from './props.ts';
import { type PropName, RealProps } from './realProps.ts';
import { buildCars, CAR_SIZE, type CarSpot } from './cars.ts';

/** [osm] The quarter's frame: the outlines' long sides run this far (radians) off the scene's z axis. */
export const PHI = 0.047;
const ORIGIN = { x: -30, z: -240 };
const COS = Math.cos(PHI);
const SIN = Math.sin(PHI);

/**
 * From the quarter's own frame to the scene: lx along the road (towards the roundabout), lz along the sheds (towards
 * the road). Local (1, 0) is scene (cos, -sin), local (0, 1) is scene (sin, cos): a turn of PHI about y.
 */
export function quarterToWorld(lx: number, lz: number): { x: number; z: number } {
  return { x: ORIGIN.x + lx * COS + lz * SIN, z: ORIGIN.z - lx * SIN + lz * COS };
}

/** An area in the quarter's frame, as a scene ring (wound like OSM's: +x+z corner, -x+z, -x-z, +x-z). */
function ringOf(a: Area): number[] {
  return [[a.maxX, a.maxZ], [a.minX, a.maxZ], [a.minX, a.minZ], [a.maxX, a.minZ]].flatMap(([x, z]) => {
    const p = quarterToWorld(x, z);
    return [p.x, p.z];
  });
}

/** A polygon given in the quarter's frame, as a scene ring. */
function polyOf(points: readonly (readonly [number, number])[]): number[] {
  return points.flatMap(([x, z]) => {
    const p = quarterToWorld(x, z);
    return [p.x, p.z];
  });
}

const FLOOR = 3.4; // [guess] floor to floor
const SLAB = 0.2;
const PLINTH = 0.15; // walkways and verandas: a step up from the yard
const WHITE = 0xf1eee6; // [photo]
const RED = 0xa3241d; // [photo] the service centre's base, posts and doors
const GREY = 0xb3aea4; // plinths, kerbs' shadows
const TEAL = 0x3f8f8b; // [photo] the hut's roof
const ROOF = 0xb8b1a3; // [satellite] the sheds' long-span roofs, faded to a light tan
/** [osm] The Avic Lab's (1331660926) side nearest the road, in the quarter's frame: it stays an OSM building. */
const AVIC_NORTH = -26.8;

/** [osm] Everything's place, in the quarter's frame (see quarterToWorld). */
export const AUTO = {
  dept: {
    /** [osm] The department's outline. */
    outline: { minX: 8.0, maxX: 23.5, minZ: -37.8, maxZ: 33.9 } as Area,
    /** [photo] the walkway along the yard side, on every floor; [guess] 2.4 m deep. */
    walk: 2.4,
    storeys: 3,
    /** Behind the walkway: rooms on every floor. */
    rooms: { minX: 10.4, maxX: 23.5, minZ: -37.8, maxZ: 33.9 } as Area,
    /** [guess] The ground floor's road end is a classroom; its door opens off the walkway. */
    classroom: { minZ: 22.5, maxZ: 33.9 },
    door: { minZ: 30.5, maxZ: 31.7 },
    /** A way in for the tests: from the yard, across the walkway, through the door, to the back of the room. */
    toClassroom: [[4, 31.1], [9.2, 31.1], [12, 31.1], [12, 24]] as [number, number][],
    roofRise: 2.2,
  },
  /** [osm] The Amatrol Lab's long block, behind the service centre; [photo] two storeys, walkways towards the yard. */
  lab: { outline: { minX: -38.0, maxX: -19.5, minZ: -37.1, maxZ: 28.0 } as Area, walk: 2.4, storeys: 2, roofRise: 2.6 },
  /** [osm] The road end of the Amatrol Lab's outline; [photo] the HTU-JMTC Vehicle Service Centre, one storey. */
  jmtc: { outline: { minX: -35.6, maxX: -12.9, minZ: 28.0, maxZ: 37.45 } as Area, veranda: 35.2, eaves: 3.8, roofRise: 2.2 },
  /** [osm] the hut at the yard's gate. */
  hut: { outline: { minX: -11.4, maxX: -5.7, minZ: 30.7, maxZ: 35.3 } as Area, eaves: 2.7 },
  /** [photo] the yard's front wall and its gate; [guess] where exactly. */
  fence: { z: 33, gate: [-5.7, 1.5] as [number, number], base: 0.7, pier: 1.45 },
  /** [satellite] the yard: from the front wall to the far end, between the lab and the department. */
  yard: [[-12.9, 33], [8, 33], [8, -37.8], [-19.5, -37.1], [-19.5, 28], [-12.9, 28]] as [number, number][],
  /**
   * [photo] red earth from the buildings to the road; [osm] its edge 1 m in from the road's (6 m wide, grounds.ts).
   * The kerb runs along that edge, broken where the drive goes in to the yard's gate.
   */
  forecourt: {
    ring: [[-36, 37.45], [-12.9, 37.45], [-12.9, 33], [8, 33], [8, 33.9], [23.5, 33.9], [23.5, 57.6], [0.24, 51], [-7.11, 49.8], [-18.87, 50.7], [-36, 42.4]] as [number, number][],
    kerb: [[23.5, 57.6], [0.24, 51], [-7.11, 49.8], [-18.87, 50.7], [-36, 42.4]] as [number, number][],
    drive: [-6.5, 2.3] as [number, number],
  },
};

/** [osm] The taxi rank's shelter (scene axes: its outline is within a degree of them). */
const RANK = { minX: 7.2, maxX: 12.1, minZ: -201, maxZ: -190.6, height: 2.9 };

/**
 * [osm] The campus outline down the west side, from where the wall along Poly Road meets it (layout.ts WEST.fence)
 * towards its next corner; [guess] the wall runs on to here, past the Automobile Department. `gate`: [osm] where a road
 * (way 628782145) leaves the campus through it.
 */
export const WEST_WALL = { from: [-135.1, 10.5] as [number, number], to: [-163.54, -300] as [number, number], gate: [-158.17, -241.43] as [number, number], opening: 9 };

/** Car yaws in the quarter (cars.ts: nose to +z is yaw 0). */
const NOSE = { east: Math.PI / 2 + PHI, west: PHI - Math.PI / 2, road: PHI, back: PHI + Math.PI };
const carAt = (lx: number, lz: number, yaw: number, kind: CarSpot['kind'], color: number): CarSpot => ({ ...quarterToWorld(lx, lz), yaw, kind, color });

/**
 * [photo] The workshops: HTU's automobile workshop (htu.edu.gh, Aug 2025: cars in a big shed, banners on the walls)
 * and the photospheres' yard full of cars. [guess] two open steel sheds in the yard, how they're laid out, and what's
 * in them: one car up on a two-post lift, cars stripped to their shells on stands (wheels off and stacked), engines on
 * stands, toolboxes, a bench, drums; an old stripped car rusting out in the open. `aisle` is a free spot down each.
 */
export const AUTO_WORKSHOP = (() => {
  const sheds = [
    // [osm] its far end 2 m short of the small block 1331660925, which keeps its OSM building
    { area: { minX: -17.5, maxX: -11, minZ: -26, maxZ: 12 } as Area, aisle: [-14.25, -0.6] as [number, number], eaves: 4.0, rise: 1.0, perSide: 7 },
    // [osm] its far end 3 m short of the Avic Lab, which keeps its OSM building (footprints.ts margin)
    { area: { minX: -6, maxX: 6, minZ: -24, maxZ: -8 } as Area, aisle: [0, -16] as [number, number], eaves: 4.2, rise: 1.2, perSide: 3 },
  ];
  const hangars = sheds.map((s) => {
    const a = s.area;
    const zs = Array.from({ length: s.perSide }, (_, k) => a.minZ + 0.15 + (k * (a.maxZ - a.minZ - 0.3)) / (s.perSide - 1));
    const local = zs.flatMap((z) => [[a.minX + 0.15, z], [a.maxX - 0.15, z]] as [number, number][]);
    const world = (p: readonly [number, number]): [number, number] => {
      const w = quarterToWorld(p[0], p[1]);
      return [w.x, w.z];
    };
    return { ...s, ring: ringOf(a), local, columns: local.map(world), aisle: world(s.aisle) };
  });
  return {
    hangars,
    lifted: [carAt(-14.25, 8.7, NOSE.west, 'hatch', 0x2d5e9e)],
    stripped: [
      carAt(-14.25, 2.4, NOSE.west, 'saloon', 0x8d9196), // grey primer
      carAt(-14.25, -16.4, NOSE.west, 'saloon', 0xd8d6cf),
      carAt(-2.5, -16, NOSE.road, 'saloon', 0x6b1f1a),
      carAt(-16.5, -34.5, NOSE.road, 'saloon', 0x7a4a36), // out in the open, rusting
    ],
  };
})();

/**
 * [photo] cars in for service and a white bus in the yard, customers' cars on the forecourt; [guess] where. Drawn
 * with the campus's cars (campus.ts), each in its own solid box.
 */
export const AUTO_YARD_CARS: CarSpot[] = [
  carAt(3.5, 18, NOSE.east, 'saloon', 0xb9bdc2),
  carAt(3.5, 12.5, NOSE.east, 'hatch', 0x8a1f1f),
  carAt(3.5, 7, NOSE.east, 'saloon', 0x1e2c4a),
  carAt(-9, 18, NOSE.road, 'trotro', 0xf0f0ee),
  carAt(-6, 2, NOSE.road, 'pickup', 0xd9d9d6),
  // waiting in the sheds
  carAt(-14.25, -3.9, NOSE.west, 'saloon', 0xeef0f2),
  carAt(-14.25, -22.7, NOSE.west, 'taxi', 0xe6e6e6),
  carAt(2.5, -12, NOSE.road, 'hatch', 0x15171a),
  // customers' cars nosed in at the service centre's veranda, 2.5 m off it (more than FOOTPRINTS.margin: campus.ts
  // builds them without this quarter, and a car that close would make the Amatrol Lab's OSM outline give way)
  carAt(-31.5, 42.3, NOSE.back, 'hatch', 0xeef0f2),
  carAt(-27.8, 42.3, NOSE.back, 'saloon', 0xb9bdc2),
  carAt(-24.1, 42.3, NOSE.back, 'suv', 0x15171a),
];

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const TURN = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, PHI);

/** The parts of the quarter, gathered into a few meshes. */
class Quarter {
  readonly walls = new StaticBatch(); // painted plaster: walls, slabs, columns, furniture
  readonly roofs = new StaticBatch(); // long-span sheets
  readonly openings = new StaticBatch(); // windows and doors from the openings atlas
  readonly signs: THREE.BufferGeometry[] = []; // lettering, on the sign atlas
  readonly solid: number[][] = []; // outlines at any angle (walls.ts)
  readonly posts: BoxSpec[] = []; // small upright solid boxes (scene axes)
  readonly seats: Seat[] = [];
  readonly treesOut: number[][] = [];
  readonly occluders: { ring: number[]; top: number }[] = [];
  readonly indoors: { ring: number[]; floor: number; ceiling: number }[] = [];
  readonly soffits: THREE.BufferGeometry[] = []; // pale undersides of overhead slabs (buildings.ts soffits)
  readonly props = new RealProps(); // real models in world coordinates (realProps.ts)
  readonly lamps: Fixture[] = []; // lit after dark (world.ts collects userData.fixtures)
  private readonly m = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  /** A box in the quarter's frame: lx/lz its middle, w along lx, d along lz, from y up h. */
  box(lx: number, lz: number, w: number, d: number, y: number, h: number, color: number, into: StaticBatch = this.walls): void {
    const p = quarterToWorld(lx, lz);
    this.m.compose(this.v.set(p.x, y, p.z), TURN, this.s.set(w, h, d));
    into.add(UNIT_BOX, this.m.clone(), color);
  }

  /** A real model filling a box in the quarter's frame, w along lx and d along lz; its user faces `faces` (world yaw). */
  piece(name: PropName, lx: number, lz: number, w: number, d: number, y: number, h: number, faces: number, tint?: number): void {
    const p = quarterToWorld(lx, lz);
    const across = Math.abs(Math.sin(faces - PHI)) > 0.7; // facing along lx: its width runs along lz
    this.props.fill(name, { x: p.x, z: p.z, y, rotY: faces, w: across ? d : w, d: across ? w : d, h, tint });
  }

  /** The underside of a slab over an area of the quarter whose bottom is at y: a pale ceiling just under it. */
  soffit(a: Area, y: number): void {
    const p = quarterToWorld((a.minX + a.maxX) / 2, (a.minZ + a.maxZ) / 2);
    this.soffits.push(new THREE.PlaneGeometry(a.maxX - a.minX, a.maxZ - a.minZ).rotateX(Math.PI / 2).rotateY(PHI).translate(p.x, y - 0.02, p.z));
  }

  /** A lamp on a wall or under a roof at (lx, y, lz), its pool on the ground at (plx, plz); quarter frame. */
  lamp(lx: number, y: number, lz: number, plx: number, plz: number): void {
    const p = quarterToWorld(lx, lz);
    const q = quarterToWorld(plx, plz);
    this.lamps.push({ kind: 'porch', x: p.x, y, z: p.z, px: q.x, pz: q.z });
  }

  /** A box over an area of the quarter. */
  over(a: Area, y: number, h: number, color: number): void {
    this.box((a.minX + a.maxX) / 2, (a.minZ + a.maxZ) / 2, a.maxX - a.minX, a.maxZ - a.minZ, y, h, color);
  }

  /** A solid outline over an area of the quarter. */
  block(a: Area): void {
    this.solid.push(ringOf(a));
  }

  /** A small solid upright (a column, a post, a table) at (lx, lz), w along lx by d along lz: the box round it, turned. */
  post(lx: number, lz: number, w: number, h: number, d = w): void {
    const p = quarterToWorld(lx, lz);
    this.posts.push({ x: p.x, z: p.z, w: w * COS + d * SIN, d: w * SIN + d * COS, h });
  }

  /**
   * The same, solid only as an outline: for a column within FOOTPRINTS.margin of an OSM building that stays (an
   * upright box there would make it give way, footprints.ts osmFootprints).
   */
  postRing(lx: number, lz: number, size: number): void {
    const r = size / 2;
    this.block({ minX: lx - r, maxX: lx + r, minZ: lz - r, maxZ: lz + r });
  }

  /**
   * A window or door from the atlas on a wall face: centre (lx, lz) on the face, facing (fx, fz) in the quarter's
   * frame, w wide, from y0 up h. `tint` multiplies the picture (the service centre's doors are red).
   */
  opening(kind: WindowKind | DoorKind, lx: number, lz: number, fx: number, fz: number, w: number, y0: number, h: number, tint = 0xffffff): void {
    const p = quarterToWorld(lx + fx * 0.03, lz + fz * 0.03);
    const yaw = PHI + Math.atan2(fx, fz); // the plane faces +z; turn it to face (fx, fz), then into the quarter
    this.openings.placed(openingPlane(kind), { x: p.x, z: p.z, y: y0 + h / 2, rotY: yaw, scale: [w, h, 1] }, tint);
  }

  /** A roof triangle from quarter points, wound so it faces up whichever order they come in. */
  triUp(into: StaticBatch, a: readonly number[], b: readonly number[], c: readonly number[], color: number, uv?: readonly number[]): void {
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); // y of (b - a) x (c - a), in the quarter's frame
    if (ny > 0) this.tri(into, a, b, c, color, uv);
    else this.tri(into, a, c, b, color, uv && [uv[0], uv[1], uv[4], uv[5], uv[2], uv[3]]);
  }

  /** Upward triangles straight from quarter points [lx, y, lz] (gable ends, roof slopes). */
  tri(into: StaticBatch, a: readonly number[], b: readonly number[], c: readonly number[], color: number, uv?: readonly number[]): void {
    const w = (q: readonly number[]) => {
      const p = quarterToWorld(q[0], q[2]);
      return [p.x, q[1], p.z];
    };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...w(a), ...w(b), ...w(c)], 3));
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv as number[], 2));
    g.computeVertexNormals();
    into.add(g, new THREE.Matrix4(), color);
  }

  /** Both faces of a triangle (a gable end is seen from the walkway below the roof as well as from outside). */
  tri2(a: readonly number[], b: readonly number[], c: readonly number[], color: number): void {
    this.tri(this.walls, a, b, c, color);
    this.tri(this.walls, a, c, b, color);
  }

  /**
   * A gabled sheet roof over an area of the quarter: the ridge along lz (`alongZ`) or lx, eaves at y on the area's
   * edges, `over` metres of overhang all round, the slope carried on through the overhang. UVs in 2 m sheets down the
   * slope (nature.ts SHEETS.span), so the profile runs down it.
   */
  gable(a: Area, y: number, rise: number, alongZ: boolean, over: number, color: number): void {
    const [w0, w1, l0, l1] = alongZ ? [a.minX, a.maxX, a.minZ - over, a.maxZ + over] : [a.minZ, a.maxZ, a.minX - over, a.maxX + over];
    const mid = (w0 + w1) / 2;
    const half = (w1 - w0) / 2;
    const drop = (rise / half) * over;
    const pt = (across: number, along: number, h: number) => (alongZ ? [across, h, along] : [along, h, across]);
    const tile = 2;
    const slope = Math.hypot(half + over, rise + drop);
    const len = l1 - l0;
    const t = (uv: number[]) => uv.map((v) => v / tile); // u along the eaves, v up the slope (footprints.ts)
    for (const out of [w0 - over, w1 + over]) {
      const e0 = pt(out, l0, y - drop);
      const e1 = pt(out, l1, y - drop);
      const r0 = pt(mid, l0, y + rise);
      const r1 = pt(mid, l1, y + rise);
      this.triUp(this.roofs, e0, r0, r1, color, t([0, 0, 0, slope, len, slope]));
      this.triUp(this.roofs, e0, r1, e1, color, t([0, 0, len, slope, len, 0]));
    }
  }
}

const planes = new Map<string, THREE.BufferGeometry>();

/** A unit square facing +z showing one window or door of the atlas (openings.ts). */
function openingPlane(kind: WindowKind | DoorKind): THREE.BufferGeometry {
  let g = planes.get(kind);
  if (!g) {
    const [x, y, w, h] = OPENING_CELLS[kind];
    const [W, H] = [2048, 1024];
    g = new THREE.PlaneGeometry(1, 1);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * w) / W, 1 - (y + h) / H + (uv.getY(i) * h) / H);
    planes.set(kind, g);
  }
  return g;
}

/**
 * [photo] The Automobile Department: three storeys of rooms behind open walkways on the yard side, the road end a
 * blank gable wall. Its ground floor's road end is a classroom you can walk into ([guess]).
 */
function department(q: Quarter): void {
  const D = AUTO.dept;
  const o = D.outline;
  const R = D.rooms;
  const top = D.storeys * FLOOR; // the roof slab's underside
  const eaves = top + SLAB;
  const len = o.maxZ - o.minZ;
  const T = 0.25;
  const bays = 20;
  const bay = (len - 2 * T) / bays;
  const bayZ = (k: number) => o.minZ + T + k * bay; // column lines, k = 1 .. bays - 1
  // The walls: the rooms' wall on the walkway, the far wall, the two ends (full width, up into the gables).
  q.box(R.minX + T / 2, (o.minZ + o.maxZ) / 2, T, len, FLOOR, top - FLOOR, WHITE); // upstairs, whole length
  q.box(R.minX + T / 2, (o.minZ + D.door.minZ) / 2, T, D.door.minZ - o.minZ, 0, FLOOR, WHITE); // ground floor, to the door
  q.box(R.minX + T / 2, (D.door.maxZ + o.maxZ) / 2, T, o.maxZ - D.door.maxZ, 0, FLOOR, WHITE); // past the door
  q.box(R.minX + T / 2, (D.door.minZ + D.door.maxZ) / 2, T, D.door.maxZ - D.door.minZ, 2.3, FLOOR - 2.3, WHITE); // over it
  q.box(o.maxX - T / 2, (o.minZ + o.maxZ) / 2, T, len, 0, top, WHITE);
  for (const z of [o.maxZ - T / 2, o.minZ + T / 2]) q.box((o.minX + o.maxX) / 2, z, o.maxX - o.minX, T, 0, top, WHITE);
  // Floors: the walkway's plinth and slabs, the classroom's floor, the roof slab over everything.
  q.box(o.minX + D.walk / 2, (o.minZ + o.maxZ) / 2, D.walk, len, 0, PLINTH, GREY);
  q.over({ minX: R.minX + T, maxX: o.maxX - T, minZ: D.classroom.minZ, maxZ: o.maxZ - T }, 0, PLINTH, 0xc9c3b6);
  const walkway: Area = { minX: o.minX, maxX: R.minX, minZ: o.minZ + T, maxZ: o.maxZ - T };
  for (let f = 1; f < D.storeys; f++) {
    q.box(o.minX + D.walk / 2, (o.minZ + o.maxZ) / 2, D.walk, len, f * FLOOR, SLAB, WHITE);
    q.soffit(walkway, f * FLOOR);
  }
  q.soffit({ minX: R.minX + T, maxX: o.maxX - T, minZ: D.classroom.minZ + T, maxZ: o.maxZ - T }, FLOOR - 0.05); // the classroom's ceiling
  q.over(o, top, SLAB, WHITE);
  q.soffit(walkway, top);
  for (const z of [26, 12, -2, -16]) q.lamp(R.minX - 0.1, FLOOR - 0.3, z, R.minX - 1.9, z); // [guess] a bulb every few bays, its pool on the walkway's edge
  // [photo] solid white fronts to the walkways upstairs, columns all the way up, a beam along the top.
  for (let f = 1; f < D.storeys; f++) q.box(o.minX + 0.08, (o.minZ + o.maxZ) / 2, 0.15, len - 2 * T, f * FLOOR + SLAB, 1.0, WHITE);
  for (let k = 1; k < bays; k++) {
    q.box(o.minX + 0.2, bayZ(k), 0.35, 0.35, 0, top, WHITE);
    // [osm] the Avic Lab stands just off the walkway's far end: there the columns are solid as outlines only.
    if (bayZ(k) < AVIC_NORTH + 1.7) q.postRing(o.minX + 0.2, bayZ(k), 0.35);
    else q.post(o.minX + 0.2, bayZ(k), 0.35, top);
  }
  // Windows on the far side, a door and a window on the walkway in every bay, on every floor; none on the ends.
  for (let f = 0; f < D.storeys; f++) {
    const y = f * FLOOR + (f === 0 ? PLINTH : SLAB);
    for (let k = 0; k < bays; k++) {
      const z0 = bayZ(k);
      q.opening('campus', o.maxX, z0 + bay / 2, 1, 0, 1.9, y + 0.9, 1.3);
      const inClassroom = f === 0 && z0 + bay > D.classroom.minZ;
      if (inClassroom) continue;
      q.opening('double', R.minX, z0 + 0.95, -1, 0, 1.2, y, 2.2);
      q.opening('campus', R.minX, z0 + 2.45, -1, 0, 1.6, y + 0.9, 1.3);
    }
  }
  // The classroom's windows onto the walkway, seen from both sides.
  for (const z of [24.5, 27.5]) {
    q.opening('campus', R.minX, z, -1, 0, 1.8, PLINTH + 0.9, 1.3);
    q.opening('campus', R.minX + T, z, 1, 0, 1.8, PLINTH + 0.9, 1.3);
  }
  // The roof: a low gable along the block, its ends filled.
  q.gable(o, eaves, D.roofRise, true, 0.6, ROOF);
  const mid = (o.minX + o.maxX) / 2;
  for (const z of [o.maxZ, o.minZ]) q.tri2([o.minX, eaves, z], [o.maxX, eaves, z], [mid, eaves + D.roofRise, z], WHITE);

  // Solid: the block south of the classroom, and the classroom's own walls round its door.
  const cr = D.classroom;
  q.block({ minX: R.minX, maxX: o.maxX, minZ: o.minZ, maxZ: cr.minZ + T });
  q.block({ minX: o.minX, maxX: R.minX, minZ: o.minZ, maxZ: o.minZ + T }); // the walkway's far end
  q.block({ minX: o.minX, maxX: o.maxX, minZ: o.maxZ - T, maxZ: o.maxZ }); // the road end, across the walkway too
  q.block({ minX: o.maxX - T, maxX: o.maxX, minZ: cr.minZ, maxZ: o.maxZ });
  q.block({ minX: R.minX, maxX: R.minX + T, minZ: cr.minZ, maxZ: D.door.minZ });
  q.block({ minX: R.minX, maxX: R.minX + T, minZ: D.door.maxZ, maxZ: o.maxZ });
  q.indoors.push({ ring: ringOf({ minX: R.minX, maxX: o.maxX, minZ: cr.minZ, maxZ: o.maxZ }), floor: PLINTH, ceiling: FLOOR - 0.05 });
  classroom(q, { minX: R.minX + T, maxX: o.maxX - T, minZ: cr.minZ + T, maxZ: o.maxZ - T });
  const all = ringOf({ minX: o.minX - 0.6, maxX: o.maxX + 0.6, minZ: o.minZ - 0.6, maxZ: o.maxZ + 0.6 });
  q.treesOut.push(all);
  q.occluders.push({ ring: ringOf(o), top: eaves + D.roofRise });
}

/**
 * [guess] The classroom, laid out like the Asogli Complex's (asogli.ts): a whiteboard on the far wall, the lecturer's
 * table, rows of tables with two plastic chairs each facing it, an aisle along the back and down the door's side.
 */
function classroom(q: Quarter, r: Area): void {
  const front = r.maxX;
  const fl = PLINTH;
  const midZ = (r.minZ + r.maxZ) / 2;
  q.box(front - 0.03, midZ, 0.05, 3.6, fl + 0.95, 1.2, 0xf7f7f4);
  q.piece('table', front - 1.5, midZ, 0.7, 1.4, fl, 0.76, PHI + Math.PI / 2);
  q.post(front - 1.5, midZ, 0.7, 0.76, 1.4);
  const [c0, c1] = [r.minZ + 0.4, r.maxZ - 1.2]; // the door is near the room's road end
  const n = Math.floor((c1 - c0 + 0.3) / 2.1);
  const yaw = PHI - Math.PI / 2; // facing +lx (seat yaw: the sitter's front is local -Z, turned to face the board)
  for (let d = 3.0; d < r.maxX - r.minX - 2.4; d += 2.0) {
    for (let k = 0; k < n; k++) {
      const sc = c0 + 0.9 + k * 2.1;
      q.piece('table', front - d, sc, 0.45, 1.8, fl, 0.74, yaw);
      q.post(front - d, sc, 0.45, 0.74, 1.8);
      for (const ds of [-0.45, 0.45]) {
        const p = quarterToWorld(front - d - 0.6, sc + ds);
        q.props.add('chair', { x: p.x, z: p.z, y: fl, rotY: yaw, tint: 0x2f79c6 });
        q.posts.push({ x: p.x, z: p.z, w: 0.42, d: 0.42, h: 0.45 });
        q.seats.push({ x: p.x, y: fl + 0.45, z: p.z, yaw });
      }
    }
  }
}

/**
 * [photo] The Amatrol Lab's long block: two storeys of rooms behind walkways facing the yard, white over the service
 * centre's red base, its walkway closed at the road end by the service centre's back wall.
 */
function lab(q: Quarter): void {
  const L = AUTO.lab;
  const o = L.outline;
  const wall = o.maxX - L.walk; // the rooms' wall on the walkway
  const top = L.storeys * FLOOR;
  const eaves = top + SLAB;
  const len = o.maxZ - o.minZ;
  const T = 0.25;
  const bays = 18;
  const bay = (len - T) / bays;
  const bayZ = (k: number) => o.minZ + T + k * bay;
  q.over({ minX: o.minX, maxX: wall, minZ: o.minZ, maxZ: o.maxZ }, 0, top, WHITE); // the rooms, as one solid block
  for (const [x, w] of [[wall + 0.015, 0.03], [o.minX - 0.015, 0.03]] as const) q.box(x, (o.minZ + o.maxZ) / 2, w, len, 0, 1.0, RED);
  q.box(o.maxX - L.walk / 2, (o.minZ + o.maxZ) / 2, L.walk, len, 0, PLINTH, GREY);
  q.box(o.maxX - L.walk / 2, (o.minZ + o.maxZ) / 2, L.walk, len, FLOOR, SLAB, WHITE);
  for (const y of [FLOOR, top]) q.soffit({ minX: wall, maxX: o.maxX, minZ: o.minZ + T, maxZ: o.maxZ }, y);
  for (const z of [18, 4, -10, -24]) q.lamp(wall + 0.1, FLOOR - 0.3, z, wall + 1.9, z);
  q.box(o.maxX - 0.08, (o.minZ + o.maxZ) / 2, 0.15, len - T, FLOOR + SLAB, 1.0, WHITE);
  q.over(o, top, SLAB, WHITE);
  q.box((o.minX + o.maxX) / 2, o.minZ + T / 2, o.maxX - o.minX, T, 0, top, WHITE); // the far end, across the walkway
  for (let k = 1; k < bays; k++) {
    q.box(o.maxX - 0.2, bayZ(k), 0.35, 0.35, 0, top, WHITE);
    q.box(o.maxX - 0.2, bayZ(k), 0.37, 0.37, 0, 1.0, RED);
    q.post(o.maxX - 0.2, bayZ(k), 0.37, top);
  }
  for (let f = 0; f < L.storeys; f++) {
    const y = f * FLOOR + (f === 0 ? PLINTH : SLAB);
    for (let k = 0; k < bays; k++) {
      const z0 = bayZ(k);
      q.opening('campus', o.minX, z0 + bay / 2, -1, 0, 1.9, y + 0.9, 1.3);
      q.opening('wood', wall, z0 + 0.9, 1, 0, 1.0, y, 2.2);
      q.opening('campus', wall, z0 + 2.4, 1, 0, 1.6, y + 0.9, 1.3);
    }
  }
  q.gable(o, eaves, L.roofRise, true, 0.6, ROOF);
  const mid = (o.minX + o.maxX) / 2;
  for (const z of [o.maxZ, o.minZ]) q.tri2([o.minX, eaves, z], [o.maxX, eaves, z], [mid, eaves + L.roofRise, z], WHITE);
  q.block({ minX: o.minX, maxX: wall, minZ: o.minZ, maxZ: o.maxZ });
  q.block({ minX: wall, maxX: o.maxX, minZ: o.minZ, maxZ: o.minZ + T });
  q.treesOut.push(ringOf({ minX: o.minX - 0.6, maxX: o.maxX + 0.6, minZ: o.minZ - 0.6, maxZ: o.maxZ }));
  q.occluders.push({ ring: ringOf(o), top: eaves + L.roofRise });
}

/**
 * [photo] The HTU-JMTC Vehicle Service Centre: one storey across the road, white over a red base; a veranda on posts
 * (red to a metre, white above) under the roof's overhang, the banner hung between the posts, a red door; big red
 * workshop doors in both gable ends; red fascia boards.
 */
function serviceCentre(q: Quarter): void {
  const J = AUTO.jmtc;
  const o = J.outline;
  const body: Area = { minX: o.minX, maxX: o.maxX, minZ: o.minZ, maxZ: J.veranda };
  const w = o.maxX - o.minX;
  const midX = (o.minX + o.maxX) / 2;
  q.over(body, 0, J.eaves, WHITE);
  // The red base round the walls (a skin just proud of them).
  q.box(midX, J.veranda + 0.015, w, 0.03, 0, 1.1, RED);
  for (const x of [o.minX - 0.015, o.maxX + 0.015]) q.box(x, (body.minZ + body.maxZ) / 2, 0.03, body.maxZ - body.minZ, 0, 1.1, RED);
  // The veranda: its floor, posts and the beam they carry.
  q.box(midX, (J.veranda + o.maxZ) / 2, w, o.maxZ - J.veranda, 0, PLINTH, GREY);
  const posts = 7;
  const postX = (k: number) => o.minX + 0.35 + (k * (w - 0.7)) / (posts - 1);
  for (let k = 0; k < posts; k++) {
    q.box(postX(k), o.maxZ - 0.3, 0.35, 0.35, 0, 1.0, RED);
    q.box(postX(k), o.maxZ - 0.3, 0.33, 0.33, 1.0, J.eaves - 1.0, WHITE);
    q.post(postX(k), o.maxZ - 0.3, 0.35, J.eaves);
  }
  q.box(midX, o.maxZ - 0.3, w, 0.3, J.eaves - 0.4, 0.4, WHITE);
  q.soffit({ minX: o.minX, maxX: o.maxX, minZ: J.veranda, maxZ: o.maxZ }, J.eaves);
  for (const x of [-31.5, -24, -16.5]) q.lamp(x, J.eaves - 0.45, J.veranda + 0.1, x, J.veranda + 1.9);
  q.lamp(o.minX - 0.1, 3.4, (body.minZ + body.maxZ) / 2, o.minX - 2, (body.minZ + body.maxZ) / 2); // [photo] over the west door
  // The front: windows either side of the red door. The gable ends: a big red workshop door each.
  for (const x of [-33.5, -30.2, -22.6, -19.3, -16]) q.opening('louvre', x, J.veranda, 0, 1, 1.6, 1.1, 1.3);
  q.opening('steel', -26.6, J.veranda, 0, 1, 2.4, PLINTH, 2.5);
  q.box(-26.6, J.veranda + 0.04, 2.5, 0.05, PLINTH, 2.55, RED);
  for (const [x, fx] of [[o.minX, -1], [o.maxX, 1]] as const) q.box(x + fx * 0.04, (body.minZ + body.maxZ) / 2, 0.05, 3.6, 0, 3.1, RED);
  // The roof, its overhang over the veranda, red fascia along the eaves and up the gables.
  const over = 0.4;
  q.gable(o, J.eaves, J.roofRise, false, over, ROOF);
  const midZ = (o.minZ + o.maxZ) / 2;
  for (const x of [o.minX, o.maxX]) q.tri2([x, J.eaves, o.minZ], [x, J.eaves, o.maxZ], [x, J.eaves + J.roofRise, midZ], WHITE);
  const drop = (J.roofRise / ((o.maxZ - o.minZ) / 2)) * over;
  for (const z of [o.minZ - over, o.maxZ + over]) q.box(midX, z, w + 2 * over, 0.05, J.eaves - drop - 0.25, 0.25, RED);
  // Solid: the walls, and the veranda's posts.
  q.block(body);
  q.treesOut.push(ringOf({ minX: o.minX - 0.6, maxX: o.maxX + 0.6, minZ: o.minZ, maxZ: o.maxZ + 0.6 }));
  q.occluders.push({ ring: ringOf(body), top: J.eaves + J.roofRise });
  q.signs.push(signPlane('jmtc'));
}

/** The banner or the department's board, on its own slot of one canvas (see signAtlas). */
function signPlane(which: 'jmtc' | 'dept'): THREE.BufferGeometry {
  const [lx, lz, fx, w, h, y, v0, v1] =
    which === 'jmtc'
      ? [-21.0, AUTO.jmtc.outline.maxZ - 0.12, 0, 4.8, 1.2, 2.25, 0.5, 1] // between the posts, under the beam
      : [AUTO.dept.outline.minX - 0.02, 24, -1, 6.4, 0.8, FLOOR + SLAB + 0.1, 0.25, 0.5]; // on the walkway's front
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), v0 + uv.getY(i) * (v1 - v0));
  const p = quarterToWorld(lx, lz);
  const yaw = PHI + (fx === 0 ? 0 : Math.atan2(fx, 0));
  g.rotateY(yaw);
  g.translate(p.x, y + h / 2, p.z);
  return g;
}

/**
 * One 1024 x 512 canvas for the quarter's lettering, each slot the shape of its board: the service centre's banner
 * (top half, 4:1), the department's board (8:1), the taxi rank's (8:1). [photo] the banner: white, "HTU-JMTC" in red,
 * a blue band with "Vehicle Service Centre", "An Industry-Academia Collaboration" under it; [guess] the boards.
 */
function signAtlas(): THREE.CanvasTexture | null {
  return canvasTexture(1024, 512, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 1024, 256);
    ctx.strokeStyle = '#1f4fa0';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 1018, 250);
    ctx.fillStyle = '#1f4fa0';
    for (const x of [70, 954]) {
      ctx.beginPath();
      ctx.arc(x, 72, 38, 0, Math.PI * 2);
      ctx.fill();
    }
    fitText(ctx, 'HTU-JMTC', 512, 72, 600, 96, '#d11f1f', 3);
    ctx.fillStyle = '#1f4fa0';
    ctx.fillRect(24, 128, 976, 70);
    fitText(ctx, 'Vehicle Service Centre', 512, 165, 900, 56, '#ffffff');
    fitText(ctx, 'An Industry-Academia Collaboration', 512, 226, 860, 34, '#1f4fa0');
    ctx.fillStyle = '#20356b';
    ctx.fillRect(0, 256, 1024, 128);
    fitText(ctx, 'AUTOMOBILE DEPARTMENT', 512, 322, 980, 84, '#ffffff', 3);
    ctx.fillStyle = '#f2c94c';
    ctx.fillRect(0, 384, 1024, 128);
    fitText(ctx, 'TAXI RANK', 512, 450, 900, 96, '#1d1d1d', 6);
  });
}

/** [photo] The hut at the yard's gate: white over a red base, a teal hipped roof; a window each way, its door inside. */
function hut(q: Quarter): void {
  const H = AUTO.hut;
  const o = H.outline;
  const [cx, cz] = [(o.minX + o.maxX) / 2, (o.minZ + o.maxZ) / 2];
  q.over(o, 0, H.eaves, WHITE);
  q.box(cx, cz, o.maxX - o.minX + 0.04, o.maxZ - o.minZ + 0.04, 0, 0.9, RED);
  q.opening('louvre', cx, o.maxZ, 0, 1, 1.4, 1.0, 1.1);
  q.opening('louvre', o.maxX, cz, 1, 0, 1.2, 1.0, 1.1);
  q.opening('steel', cx, o.minZ, 0, -1, 0.9, 0, 2.1, 0x6e2424);
  q.lamp(cx + 0.8, 2.4, o.minZ - 0.1, cx + 0.8, o.minZ - 1.8);
  // A hipped roof: four slopes up to a short ridge, 0.5 m out over the walls.
  const r: Area = { minX: o.minX - 0.5, maxX: o.maxX + 0.5, minZ: o.minZ - 0.5, maxZ: o.maxZ + 0.5 };
  const y = H.eaves - 0.2;
  const rise = 1.4;
  const inset = (r.maxZ - r.minZ) / 2;
  const top = y + rise;
  const [a, b, c, d] = [[r.minX, y, r.minZ], [r.maxX, y, r.minZ], [r.maxX, y, r.maxZ], [r.minX, y, r.maxZ]];
  const [p0, p1] = [[r.minX + inset, top, cz], [r.maxX - inset, top, cz]];
  for (const [u, v, w] of [[d, c, p1], [d, p1, p0], [b, a, p0], [b, p0, p1], [a, d, p0], [c, b, p1]]) q.triUp(q.roofs, u, v, w, TEAL);
  q.block(o);
  q.treesOut.push(ringOf({ minX: o.minX - 0.6, maxX: o.maxX + 0.6, minZ: o.minZ - 0.6, maxZ: o.maxZ + 0.6 }));
  q.occluders.push({ ring: ringOf(o), top });
}

/** [photo] The yard's front wall: a low red wall with white piers, from the service centre to the hut, and from the gate to the department. */
function fence(q: Quarter): void {
  const F = AUTO.fence;
  const runs: [number, number][] = [[AUTO.jmtc.outline.maxX, AUTO.hut.outline.minX], [F.gate[1], AUTO.dept.outline.minX]];
  for (const [x0, x1] of runs) {
    const len = x1 - x0;
    q.box((x0 + x1) / 2, F.z, len, 0.22, 0, F.base, RED);
    q.box((x0 + x1) / 2, F.z, len + 0.02, 0.26, F.base, 0.05, WHITE);
    const n = Math.max(1, Math.round(len / 2.5));
    for (let k = 0; k <= n; k++) q.box(x0 + (k * len) / n, F.z, 0.34, 0.34, 0, F.pier, WHITE);
    q.block({ minX: x0, maxX: x1, minZ: F.z - 0.17, maxZ: F.z + 0.17 });
  }
  // The gate's two piers, taller, red at the foot.
  for (const x of F.gate) {
    q.box(x, F.z, 0.5, 0.5, 0, 2.0, WHITE);
    q.box(x, F.z, 0.52, 0.52, 0, 0.7, RED);
    q.post(x, F.z, 0.5, 2.0);
  }
}

/** [photo] Red earth in front of the sheds, a white kerb along the road's edge (broken for the drive into the yard). */
function forecourt(scene: THREE.Scene, q: Quarter): void {
  const f = AUTO.forecourt;
  const ring = polyOf(f.ring);
  const earth = groundShape('automobile forecourt', flatRing(ring, LAYER.earth), 'earth');
  earth.userData.paved = [ring];
  scene.add(earth);
  q.treesOut.push(ring);
  const yard = polyOf(AUTO.yard);
  const concrete = single('automobile yard', flatRing(yard, LAYER.concrete), pavementMaterial('concrete', 0xf0ece4));
  concrete.userData.paved = [yard];
  scene.add(concrete);
  q.treesOut.push(yard);
  // The kerb: white blocks along the edge, 0.15 m up (a step, not a wall).
  for (let k = 1; k < f.kerb.length; k++) {
    const [[x0, z0], [x1, z1]] = [f.kerb[k - 1], f.kerb[k]];
    const pieces: [number, number][] = [[0, 1]];
    if (Math.min(x0, x1) < f.drive[1] && Math.max(x0, x1) > f.drive[0]) {
      const t = (x: number) => (x - x0) / (x1 - x0);
      const [ta, tb] = [t(f.drive[0]), t(f.drive[1])].sort((a, b) => a - b);
      pieces.splice(0, 1, [0, Math.max(0, ta)], [Math.min(1, tb), 1]);
    }
    for (const [t0, t1] of pieces) {
      if (t1 - t0 < 0.01) continue;
      const [ax, az, bx, bz] = [x0 + (x1 - x0) * t0, z0 + (z1 - z0) * t0, x0 + (x1 - x0) * t1, z0 + (z1 - z0) * t1];
      const a = quarterToWorld(ax, az);
      const b = quarterToWorld(bx, bz);
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      q.walls.placed(UNIT_BOX, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, rotY: Math.atan2(-(b.z - a.z), b.x - a.x), scale: [len, 0.15, 0.2] }, 0xe9e6de);
    }
  }
}

/**
 * [photo] The taxi rank: a flat canopy on thin posts, open all round; [guess] two benches back to back under it, one
 * facing the taxis' queue (layout.ts TAXIS, on its road side), one the office.
 */
function taxiRank(q: Quarter): void {
  const r = RANK;
  const [cx, cz] = [(r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2];
  const [w, d] = [r.maxX - r.minX + 0.4, r.maxZ - r.minZ + 0.4];
  const box = (b: BoxSpec, color: number) => q.walls.box(b, color);
  box({ x: cx, z: cz, w, d, h: 0.12, y: r.height + 0.43 }, 0xe7e4dc); // the canopy's top
  q.soffits.push(new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2).translate(cx, r.height + 0.41, cz));
  for (const z of [cz - 2.5, cz + 2.5]) q.lamps.push({ kind: 'porch', x: cx, y: r.height + 0.3, z, px: cx, pz: z });
  for (const [x, z, bw, bd] of [[cx, r.minZ - 0.2, w, 0.08], [cx, r.maxZ + 0.2, w, 0.08], [r.minX - 0.2, cz, 0.08, d], [r.maxX + 0.2, cz, 0.08, d]]) {
    box({ x, z, w: bw, d: bd, h: 0.55, y: r.height }, 0xf1eee6); // its fascia
  }
  for (const x of [r.minX + 0.15, r.maxX - 0.15]) {
    for (const z of [r.minZ + 0.15, cz - 1.7, cz + 1.7, r.maxZ - 0.15]) {
      box({ x, z, w: 0.12, h: r.height, d: 0.12 }, 0x2f4a3a);
      q.posts.push({ x, z, w: 0.14, d: 0.14, h: r.height });
    }
  }
  // The benches: a concrete seat on two blocks, the sitter facing out.
  for (const [x, face] of [[cx - 0.85, -1], [cx + 0.85, 1]] as const) {
    const [z0, z1] = [r.minZ + 0.9, r.maxZ - 0.9];
    box({ x, z: (z0 + z1) / 2, w: 0.45, d: z1 - z0, h: 0.06, y: 0.4 }, 0xa8a59e);
    for (const z of [z0 + 0.4, (z0 + z1) / 2, z1 - 0.4]) box({ x, z, w: 0.35, d: 0.25, h: 0.4 }, 0x9a968e);
    q.posts.push({ x, z: (z0 + z1) / 2, w: 0.45, d: z1 - z0, h: 0.45 });
    const yaw = Math.atan2(-face, 0); // the sitter's front is local -Z: facing (face, 0)
    for (let z = z0 + 0.5; z <= z1 - 0.45; z += 1.1) q.seats.push({ x: x + face * 0.05, y: 0.46, z, yaw });
  }
  q.signs.push(rankSign());
  q.treesOut.push([r.maxX + 1, r.maxZ + 1, r.minX - 1, r.maxZ + 1, r.minX - 1, r.minZ - 1, r.maxX + 1, r.minZ - 1]);
}

/** "TAXI RANK" on the canopy's fascia, facing the taxis' queue (-x). */
function rankSign(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(4.4, 0.55);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) * 0.25);
  g.rotateY(-Math.PI / 2);
  g.translate(RANK.minX - 0.26, RANK.height + 0.27, (RANK.minZ + RANK.maxZ) / 2);
  return g;
}

/**
 * [photo] The campus wall (white, piers, brown railings: the user's photos along Poly Road) carried on down the
 * campus's west side, with a gate where the road goes out.
 */
function westWall(scene: THREE.Scene, q: Quarter): void {
  const W = WEST_WALL;
  const [ax, az] = W.from;
  const [bx, bz] = W.to;
  const len = Math.hypot(bx - ax, bz - az);
  const [ux, uz] = [(bx - ax) / len, (bz - az) / len];
  const g = (W.gate[0] - ax) * ux + (W.gate[1] - az) * uz; // how far along the gate is
  const at = (t: number): [number, number] => [ax + ux * t, az + uz * t];
  const runs: WallRun[] = [
    { from: at(0), to: at(g - W.opening / 2) },
    { from: at(g + W.opening / 2), to: at(len) },
  ];
  railingWalls(scene, 'campus wall, west side', runs, WALL);
  for (const t of [g - W.opening / 2, g + W.opening / 2, len]) {
    const [x, z] = at(t);
    q.walls.box({ x, z, w: 0.6, d: 0.6, h: 2.6 }, WHITE);
    q.posts.push({ x, z, w: 0.6, d: 0.6, h: 2.6 });
  }
  // Keep trees off its line (a metre and a half either side).
  const [nx, nz] = [-uz * 1.5, ux * 1.5];
  for (const r of runs) {
    const [[x0, z0], [x1, z1]] = [r.from, r.to];
    q.treesOut.push([x0 + nx, z0 + nz, x1 + nx, z1 + nz, x1 - nx, z1 - nz, x0 - nx, z0 - nz]);
  }
}

const STAND = new THREE.ConeGeometry(1, 1, 4).translate(0, 0.5, 0);
const STEEL = 0x5d6266;
const SHED_ROOF = 0x9aa3a8; // [guess] galvanised long-span

/** Where a point lies on a car: `along` its length (+ to its nose), `side` across it (+ to its left). */
function onCar(c: CarSpot, along: number, side: number): { x: number; z: number } {
  const [fx, fz] = [Math.sin(c.yaw), Math.cos(c.yaw)];
  return { x: c.x + fx * along + fz * side, z: c.z + fz * along - fx * side };
}

/** The box round a car turned `yaw`, for the solid blockers. */
function carBox(c: CarSpot, h: number, y = 0): BoxSpec {
  const s = CAR_SIZE[c.kind];
  const [ax, az] = [Math.abs(Math.sin(c.yaw)), Math.abs(Math.cos(c.yaw))];
  return { x: c.x, z: c.z, w: s.length * ax + s.width * az, d: s.length * az + s.width * ax, h, y };
}

/** The two open sheds, the car on the lift, the stripped cars on their stands, and what lies about. */
function workshops(scene: THREE.Scene, q: Quarter): void {
  const W = AUTO_WORKSHOP;
  for (const h of W.hangars) {
    const a = h.area;
    // Steel columns, a tie across at the eaves on each pair, beams along both sides, a ridge beam, the roof.
    for (const [x, z] of h.local) {
      q.box(x, z, 0.25, 0.25, 0, h.eaves, STEEL);
      q.post(x, z, 0.25, h.eaves);
    }
    for (let k = 0; k < h.local.length; k += 2) q.box((a.minX + a.maxX) / 2, h.local[k][1], a.maxX - a.minX, 0.15, h.eaves - 0.3, 0.3, STEEL);
    for (const x of [a.minX + 0.15, a.maxX - 0.15]) q.box(x, (a.minZ + a.maxZ) / 2, 0.18, a.maxZ - a.minZ, h.eaves - 0.3, 0.3, STEEL);
    q.box((a.minX + a.maxX) / 2, (a.minZ + a.maxZ) / 2, 0.15, a.maxZ - a.minZ, h.eaves + h.rise - 0.2, 0.2, STEEL);
    q.gable(a, h.eaves, h.rise, true, 0.3, SHED_ROOF);
    const mid = (a.minX + a.maxX) / 2;
    for (const z of [a.minZ, a.maxZ]) q.tri2([a.minX, h.eaves, z], [a.maxX, h.eaves, z], [mid, h.eaves + h.rise, z], SHED_ROOF);
    // Fluorescent tubes under the ridge.
    for (let z = a.minZ + 4; z < a.maxZ - 2; z += 12) q.lamp(mid, h.eaves - 0.35, z, mid, z);
    // Oil on the floor.
    for (let z = a.minZ + 3; z < a.maxZ - 2; z += 7) q.box(mid + ((z * 7) % 3) - 1, z, 1.6, 1.1, LAYER.concrete, 0.004, 0x6f6c66);
    q.treesOut.push(ringOf({ minX: a.minX - 1, maxX: a.maxX + 1, minZ: a.minZ - 1, maxZ: a.maxZ + 1 }));
    q.occluders.push({ ring: h.ring, top: h.eaves + h.rise });
  }
  // The car on the lift: two blue posts beside it, the arms under its sills, raised to head height and more.
  const LIFT = 1.7;
  for (const c of W.lifted) {
    for (const side of [-1.35, 1.35]) {
      const p = onCar(c, 0.1, side);
      q.walls.box({ x: p.x, z: p.z, w: 0.32, d: 0.32, h: 3.6 }, 0x1f4fa0);
      q.posts.push({ x: p.x, z: p.z, w: 0.34, d: 0.34, h: 3.6 });
      for (const along of [0.9, -0.9]) {
        const e = onCar(c, along, side * 0.45);
        q.walls.placed(UNIT_BOX, { x: (p.x + e.x) / 2, z: (p.z + e.z) / 2, y: LIFT - 0.08, rotY: Math.atan2(-(e.z - p.z), e.x - p.x), scale: [Math.hypot(e.x - p.x, e.z - p.z), 0.08, 0.12] }, 0x3c3f44);
      }
    }
    q.posts.push(carBox(c, 3.5)); // not to be walked under
  }
  const lifted = buildCars('automobile workshop: car on the lift', W.lifted);
  lifted.position.y = LIFT;
  scene.add(lifted);
  // Stripped cars: the shell on four stands, its wheels off and stacked beside it.
  const SHELL = 0.42;
  for (const c of W.stripped) {
    for (const along of [1.3, -1.2]) {
      for (const side of [-0.62, 0.62]) {
        const p = onCar(c, along, side);
        q.walls.placed(STAND, { x: p.x, z: p.z, rotY: c.yaw + Math.PI / 4, scale: [0.13, SHELL, 0.13] }, 0xb3261e);
      }
    }
    const pile = onCar(c, -0.4, 1.75);
    for (let k = 0; k < 4; k++) {
      q.props.fill('tyre', { x: pile.x + (k % 2) * 0.03, z: pile.z, y: k * 0.185, rotY: k * 1.7, w: 0.62, h: 0.185, d: 0.62 });
    }
    q.posts.push(carBox(c, 1.6));
    const t = onCar(c, -0.4, 1.75);
    q.posts.push({ x: t.x, z: t.z, w: 0.64, d: 0.64, h: 0.8 });
  }
  const shells = buildCars('automobile workshop: stripped cars', W.stripped);
  for (const o of [...shells.children]) if (/ (trim|metal)$/.test(o.name)) shells.remove(o); // no tyres, no rims
  shells.position.y = SHELL;
  scene.add(shells);
  // Engines on stands, toolboxes, a bench and drums, in the quarter's frame.
  const engine = (lx: number, lz: number) => {
    q.box(lx, lz, 0.8, 0.08, 0, 0.06, 0xb3261e);
    q.box(lx, lz, 0.08, 0.8, 0, 0.06, 0xb3261e);
    q.box(lx, lz, 0.08, 0.08, 0, 0.7, 0xb3261e);
    q.box(lx, lz, 0.55, 0.5, 0.62, 0.45, 0x55585c); // the block
    q.box(lx, lz, 0.5, 0.42, 1.07, 0.18, 0x3a3d40); // its head
    q.post(lx, lz, 0.8, 1.25);
  };
  const toolbox = (lx: number, lz: number) => {
    // A big chest on the floor with a smaller one on it, opening toward the yard.
    q.piece('toolChest', lx, lz, 0.7, 0.4, 0, 0.46, PHI);
    q.piece('toolChest', lx, lz, 0.6, 0.34, 0.46, 0.37, PHI);
    q.post(lx, lz, 0.7, 0.83, 0.45);
  };
  const bench = (lx: number, lz: number, len: number) => {
    q.piece('table', lx, lz, 0.7, len, 0, 0.9, PHI + Math.PI / 2, 0xcfc4b4);
    q.post(lx, lz, 0.7, 0.9, len);
  };
  const drum = (lx: number, lz: number, color: number) => {
    const p = quarterToWorld(lx, lz);
    q.props.fill('oilDrum', { ...p, rotY: lx * 3 + lz, w: 0.58, h: 0.88, d: 0.58, tint: color });
    q.post(lx, lz, 0.6, 0.88);
  };
  engine(-14.5, -10.1);
  engine(2.5, -19.5);
  toolbox(-12.0, -8.4);
  toolbox(-16.6, 7.0);
  bench(-16.95, -10.1, 4.0);
  bench(-5.25, -20, 3.0);
  for (const [lx, lz, c] of [[-11.8, -11.6, 0xffffff], [-11.8, -12.3, 0x5a5a5a], [-12.5, -12.0, 0xffffff], [4.9, -22.8, 0x5a5a5a]] as const) drum(lx, lz, c);
  // A pile of old tyres against the second shed's back.
  for (let k = 0; k < 5; k++) {
    const p = quarterToWorld(3.9, -22.6);
    q.props.fill('tyre', { x: p.x + (k % 3) * 0.03, z: p.z - (k % 2) * 0.03, y: k * 0.185, rotY: k * 2.1, w: 0.66, h: 0.185, d: 0.66 });
  }
  q.post(3.9, -22.6, 0.7, 1.0);
}

/**
 * The user's 27–28 November workshop models: a covered car in the yard, a chain-link bay at its far end, and the rim,
 * airduct and rat in the sheds where those things belong. All are visual baked props: no outline, collider, gate or
 * road changes. Positions are in the quarter's own frame (`quarterToWorld`), away from the gate and the mapped roads.
 */
function addNewAutoProps(scene: THREE.Scene, p: RealProps): void {
  const at = (lx: number, lz: number) => quarterToWorld(lx, lz);
  p.add('coveredCar', { ...at(4, -30), y: 0, rotY: NOSE.road });
  p.add('fence', { ...at(6, -21), y: 0, rotY: NOSE.road + Math.PI / 2 });
  p.add('rim', { ...at(-17.2, -6.5), y: 0, rotY: NOSE.west });
  p.add('airduct', { ...at(4.6, -10.5), y: 0, rotY: NOSE.road });
  p.add('rat', { ...at(-18.8, -34.4), y: 0.02, rotY: NOSE.road });
  p.addTo(scene, 'automobile quarter props', 110, 'workshop');
}

/** Builds the quarter into the scene (world.ts, after the campus and before the OSM buildings). */
export function buildAutoQuarter(scene: THREE.Scene): void {
  const q = new Quarter();
  department(q);
  lab(q);
  serviceCentre(q);
  hut(q);
  fence(q);
  forecourt(scene, q);
  taxiRank(q);
  westWall(scene, q);
  workshops(scene, q);
  addNewAutoProps(scene, q.props);
  buildOctagon(scene); // octagon.ts: the Octagon across the road, rebuilt from its photos
  scene.add(q.walls.mesh('automobile quarter', plasterMaterial(0xffffff, 1, true)));
  const soffitMat = lambert({ color: 0xe6e1d6 });
  const soffits = single('automobile quarter soffits', mergeGeometries(q.soffits.map((g) => (g.index ? g.toNonIndexed() : g))), soffitMat);
  shadeFill(soffits, soffitMat, 0.24);
  scene.add(soffits);
  const roofMat = sheetMaterial('span');
  roofMat.side = THREE.DoubleSide; // seen from the walkways under the eaves too
  scene.add(q.roofs.mesh('automobile quarter roofs', roofMat));
  scene.add(q.openings.mesh('automobile quarter windows and doors', openingsMaterial()));
  const atlas = signAtlas();
  if (atlas) {
    const geoms = [signPlane('dept'), ...q.signs];
    for (const g of geoms) g.deleteAttribute('normal');
    const merged = new THREE.BufferGeometry();
    const pos: number[] = [];
    const uv: number[] = [];
    for (const g of geoms) {
      const ng = g.index ? g.toNonIndexed() : g;
      pos.push(...(ng.getAttribute('position').array as Float32Array));
      uv.push(...(ng.getAttribute('uv').array as Float32Array));
    }
    merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    merged.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    merged.computeVertexNormals();
    scene.add(single('automobile quarter signs', merged, lambert({ map: atlas })));
  }
  scene.add(blockers('automobile quarter posts', q.posts));
  const holder = withSeats(new THREE.Object3D(), q.seats);
  holder.name = 'automobile quarter outlines';
  holder.userData.solidRings = q.solid;
  holder.userData.treesOut = q.treesOut;
  holder.userData.occluders = q.occluders;
  holder.userData.indoors = q.indoors;
  holder.userData.fixtures = q.lamps;
  scene.add(holder);
}
