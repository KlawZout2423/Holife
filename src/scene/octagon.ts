// The Octagon (IT Department), OSM way 314562254, built by hand from its photos.
// [osm] the outline: four wings 16 m by 8 m at right angles, an X round an eight-sided hall whose corners are the
//   wings' inner corners (corners 0, 3, 4, 7, 8, 11, 12, 15 of the outline).
// [photo] Wikimedia Commons, "Octagon (Information Technology department)", 2024; the Google Maps photospheres at
//   the mouth of its east court (Jan 2023) and on the road past it (Dec 2022): single-storey wings, cream walls, white
//   square columns along a veranda under the roof's overhang, brown doors, dark windows, blue notice boards, white
//   breeze-block screens across the verandas' ends; pale green sheet roofs with brown fascia boards; the hall taller,
//   a band of windows high round it, a green pyramid roof with a lantern (a short drum of windows under its own little
//   roof) on top; a flat canopy with a pink fascia over the hall's door, into the east court. The court: grey pavers,
//   white kerbs, beds of red-flowered ixora, a blue "A" block sign at its mouth.
// [guess] the insides: computer labs in the two east wings (IT), lecture rooms in the west ones, a lecture hall in
//   the middle, furnished like HTU's other blocks (asogli.ts); the verandas facing the east and west courts; sizes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PLASTER_LIFT, shadeFill } from './buildings.ts';
import { blockers, canvasTexture, fitText, flatRing, lambert, LAYER, single, withSeats, type BoxSpec, type Placement, type Seat } from './kit.ts';
import { OCTAGON } from './layout.ts';
import { leafyShrubs, paversMaterial, plasterMaterial, sheetMaterial } from './nature.ts';
import { OPENING_CELLS, openingsMaterial, type DoorKind, type WindowKind } from './openings.ts';
import { OSM_BUILDINGS } from './osmData.ts';
import { plasticChairGeometry, StaticBatch, UNIT_BOX } from './props.ts';
import { PROP_MODELS, RealProps } from './realProps.ts';
import type { Fixture } from './afeti.ts';

type P2 = [number, number];

const RING = OSM_BUILDINGS.find((b) => b.id === OCTAGON.id)?.ring ?? [];
const pt = (k: number): P2 => [RING[2 * (k % 16)], RING[2 * (k % 16) + 1]];

const CREAM = 0xf0e2c2; // [photo] the walls
const WHITE = 0xf4f1ea; // [photo] the columns, the screens, the canopy
const BROWN = 0x6b4a2f; // [photo] fascia boards, doors
const GREEN = 0x8fbf9c; // [photo] the sheets, a pale sage
const PINK = 0xe6c3b4; // [photo] the canopy's fascia
const GREY = 0xb9b4aa; // plinths
const SHRUB = 0x3d7434;

const PLINTH = 0.25; // [photo] the verandas a step up from the court
const EAVES = 3.3; // [guess] the wings' eaves
const RISE = 1.6; // [guess] their roofs' rise
const VERANDA = 2.2; // [guess]
const T = 0.25; // walls
const HUB_EAVES = 5.6; // [photo] the hall's eaves stand clear of the wings' ridges, a band of windows below them
const HUB_RISE = 3.6;

/** A wing: from the middle of its inner end (on the hall) out along u to its far end, v across it. */
interface Arm {
  o: P2;
  u: P2;
  v: P2;
  length: number;
  width: number;
  /** Which side (+1 along v, -1 against) its veranda is on. */
  side: number;
  /** [guess] what its rooms are. */
  kind: 'lab' | 'lecture';
}

/** [osm] The wings, each as [inner corner, far corner, far corner, inner corner], and the court its veranda faces. */
const ARM_CORNERS: { k: [number, number, number, number]; verandaAt: number; kind: Arm['kind'] }[] = [
  { k: [0, 1, 2, 3], verandaAt: 3, kind: 'lab' }, // south-east: veranda on the east court
  { k: [4, 5, 6, 7], verandaAt: 4, kind: 'lab' }, // north-east: on the east court
  { k: [8, 9, 10, 11], verandaAt: 11, kind: 'lecture' }, // north-west: on the west court
  { k: [12, 13, 14, 15], verandaAt: 12, kind: 'lecture' }, // south-west: on the west court
];

function armOf(c: (typeof ARM_CORNERS)[number]): Arm {
  const [a, b, e, d] = c.k.map(pt);
  const o: P2 = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2];
  const far: P2 = [(b[0] + e[0]) / 2, (b[1] + e[1]) / 2];
  const length = Math.hypot(far[0] - o[0], far[1] - o[1]);
  const u: P2 = [(far[0] - o[0]) / length, (far[1] - o[1]) / length];
  const v: P2 = [-u[1], u[0]]; // u turned as a box turns (see box): a frame, not a mirror image
  const width = Math.hypot(d[0] - a[0], d[1] - a[1]);
  const w = pt(c.verandaAt);
  const side = Math.sign((w[0] - o[0]) * v[0] + (w[1] - o[1]) * v[1]);
  return { o, u, v, length, width, side, kind: c.kind };
}

const at = (a: Arm, u: number, v: number): P2 => [a.o[0] + a.u[0] * u + a.v[0] * v, a.o[1] + a.u[1] * u + a.v[1] * v];
const yawOf = (a: Arm) => Math.atan2(-a.u[1], a.u[0]); // turns a box's x onto u (and its z onto v)

/** The plan: where things are, for the tests and the rest of the world. */
export const OCTAGON_PLAN = (() => {
  if (RING.length === 0) return null as never;
  const arms = ARM_CORNERS.map(armOf);
  const corners = [0, 3, 4, 7, 8, 11, 12, 15].map(pt);
  const centre: P2 = [corners.reduce((s, p) => s + p[0], 0) / 8, corners.reduce((s, p) => s + p[1], 0) / 8];
  // The hall's door: in the middle of its east face (corners 3 to 4), into the east court.
  const [e0, e1] = [pt(3), pt(4)];
  const door: P2 = [(e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2];
  const el = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]);
  const doorAlong: P2 = [(e1[0] - e0[0]) / el, (e1[1] - e0[1]) / el];
  const out: P2 = [door[0] - centre[0], door[1] - centre[1]].map((x, _, a) => x / Math.hypot(a[0], a[1])) as P2;
  const ahead = (d: number): P2 => [door[0] + out[0] * d, door[1] + out[1] * d];
  // Into each wing's two rooms: from the veranda's outer edge, across it, through the room's door, into the room.
  const rooms = arms.flatMap((a) => roomsOf(a).map((r) => [at(a, r.door, a.side * (a.width / 2 - 0.4)), at(a, r.door, a.side * (a.width / 2 - VERANDA - 1.0)), at(a, r.u0 + 0.8, a.side * (a.width / 2 - VERANDA - 1.0))] as P2[]));
  const screens = arms.map((a) => at(a, a.length - T / 2, a.side * (a.width / 2 - VERANDA / 2)));
  return { arms: arms.map((a) => ({ ...a })), hub: { corners, centre, door, doorAlong }, ways: { hall: [ahead(6), ahead(0.5), ahead(-2.5)] as P2[], rooms }, screens };
})();

/** A wing's two rooms, along u: [from, to], and where along u its door is: by the board, at the hall end. */
function roomsOf(a: Arm): { u0: number; u1: number; door: number }[] {
  const mid = a.length / 2;
  return [
    { u0: T, u1: mid, door: T + 1.4 },
    { u0: mid, u1: a.length - T, door: mid + 1.4 },
  ];
}

/** The east court, between the two east wings, from the hall's door out to the path (way 1337161369). */
export const OCTAGON_COURT = (() => {
  if (RING.length === 0) return null as never;
  const [p2, p3, p4, p5] = [pt(2), pt(3), pt(4), pt(5)];
  const { centre, door, doorAlong } = OCTAGON_PLAN.hub;
  const len = Math.hypot(door[0] - centre[0], door[1] - centre[1]);
  const n: P2 = [(door[0] - centre[0]) / len, (door[1] - centre[1]) / len];
  const reach = 3.4;
  const col = (s: number): P2 => [door[0] + n[0] * reach + doorAlong[0] * s, door[1] + n[1] * reach + doorAlong[1] * s];
  return {
    ring: [p4[0], p4[1], p5[0], p5[1], -62.7, -150.1, -66.6, -180.5, p2[0], p2[1], p3[0], p3[1]],
    centre: [-72, -165] as P2,
    canopy: { wall: door, n, t: doorAlong, reach, half: 3.2, height: 3.0 },
    columns: [col(-2.6), col(2.6)],
  };
})();

/** The parts, gathered into a few meshes. */
class Parts {
  readonly walls = new StaticBatch();
  readonly roofs = new StaticBatch();
  readonly openings = new StaticBatch();
  readonly screens: THREE.BufferGeometry[] = [];
  readonly soffits: THREE.BufferGeometry[] = [];
  readonly solid: number[][] = [];
  readonly posts: BoxSpec[] = [];
  readonly seats: Seat[] = [];
  readonly lamps: Fixture[] = [];
  readonly indoors: { ring: number[]; floor: number; ceiling: number }[] = [];
  readonly treesOut: number[][] = [];
  /** The tables and screens: real models, drawn where `post` makes them solid. */
  readonly real = new RealProps();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private static readonly UP = new THREE.Vector3(0, 1, 0);

  /** A box centred at (x, z), turned `yaw` (its x along (cos, -sin)), w along its x, d along its z. */
  box(x: number, z: number, yaw: number, w: number, d: number, y: number, h: number, color: number, into = this.walls): void {
    this.m.compose(this.p.set(x, y, z), this.q.setFromAxisAngle(Parts.UP, yaw), this.s.set(w, h, d));
    into.add(UNIT_BOX, this.m.clone(), color);
  }

  /** A box in a wing's frame: centred at (u, v), w along u, d along v. */
  armBox(a: Arm, u: number, v: number, w: number, d: number, y: number, h: number, color: number): void {
    const [x, z] = at(a, u, v);
    this.box(x, z, yawOf(a), w, d, y, h, color);
  }

  /** A solid outline over [u0, u1] x [v0, v1] of a wing. */
  armBlock(a: Arm, u0: number, u1: number, v0: number, v1: number): void {
    this.solid.push([at(a, u1, v1), at(a, u0, v1), at(a, u0, v0), at(a, u1, v0)].flat());
  }

  /** A solid strip of wall from p to q, `t` thick, on the side `inward` points to. */
  wallStrip(p: P2, q: P2, t: number, inward: P2): void {
    const [ix, iz] = [inward[0] * t, inward[1] * t];
    this.solid.push([p[0], p[1], q[0], q[1], q[0] + ix, q[1] + iz, p[0] + ix, p[1] + iz]);
  }

  /**
   * A small upright solid (a column, a desk, a chair) at (x, z), w along its x, d along its z, turned `yaw` as box()
   * turns. Colliders are axis-aligned, so a long desk turned in a diagonal wing would become a box round it that
   * swallows its own chairs (a 4.8 x 0.7 lab bench made a 4.8 x 5.7 box), and even a chair's box reaches past the
   * spot 0.7 m before it where its sitter stands up (the player is a square, collision.ts): anything turned and bigger
   * than a column is solid as its turned outline instead.
   */
  post(x: number, z: number, w: number, d: number, h: number, yaw = 0): void {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const square = Math.abs(Math.sin(2 * yaw)) < 0.05;
    if (square || Math.max(w, d) < 0.3) {
      const [ac, as] = [Math.abs(c), Math.abs(s)];
      this.posts.push({ x, z, w: w * ac + d * as, d: w * as + d * ac, h });
      return;
    }
    // Its x along (cos, -sin), its z along (sin, cos); wound as armBlock's.
    const corner = (sx: number, sz: number): P2 => [x + (sx * w * c + sz * d * s) / 2, z + (-sx * w * s + sz * d * c) / 2];
    this.solid.push([corner(1, 1), corner(-1, 1), corner(-1, -1), corner(1, -1)].flat());
  }

  /** A lecture table for two, 1.8 m by 0.45, its users facing `yaw`: one model each, as there are dozens. */
  table(x: number, z: number, yaw: number): void {
    const [w, h, d] = PROP_MODELS.table.size;
    this.real.add('table', { x, z, y: PLINTH, rotY: yaw, scale: [1.8 / w, 0.74 / h, 0.45 / d] });
  }

  /** A window or door on a wall face at (x, z), facing (fx, fz), w wide, from y0 up h. */
  opening(kind: WindowKind | DoorKind, x: number, z: number, fx: number, fz: number, w: number, y0: number, h: number, tint = 0xffffff): void {
    this.openings.placed(openingPlane(kind), { x: x + fx * 0.03, z: z + fz * 0.03, y: y0 + h / 2, rotY: Math.atan2(fx, fz), scale: [w, h, 1] }, tint);
  }

  /** A triangle, wound to face up (roofs) or, with `both`, drawn both ways (gables). */
  tri(into: StaticBatch, a: readonly number[], b: readonly number[], c: readonly number[], color: number, uv?: readonly number[]): void {
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const [q, r, uq, ur] = ny > 0 ? [b, c, 1, 2] : [c, b, 2, 1];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...q, ...r], 3));
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute([uv[0], uv[1], uv[uq * 2], uv[uq * 2 + 1], uv[ur * 2], uv[ur * 2 + 1]], 2));
    g.computeVertexNormals();
    into.add(g, new THREE.Matrix4(), color);
  }

  /** An upright triangle seen from both sides (a gable end). */
  gableEnd(a: readonly number[], b: readonly number[], c: readonly number[], color: number): void {
    for (const [p, q] of [[b, c], [c, b]]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...p, ...q], 3));
      g.computeVertexNormals();
      this.walls.add(g, new THREE.Matrix4(), color);
    }
  }

  /** The underside of a slab over [u0, u1] x [v0, v1] of a wing, at y: a pale ceiling. */
  armSoffit(a: Arm, u0: number, u1: number, v0: number, v1: number, y: number): void {
    const [x, z] = at(a, (u0 + u1) / 2, (v0 + v1) / 2);
    this.soffits.push(new THREE.PlaneGeometry(u1 - u0, v1 - v0).rotateX(Math.PI / 2).rotateY(yawOf(a)).translate(x, y - 0.02, z));
  }
}

const planes = new Map<string, THREE.BufferGeometry>();
function openingPlane(kind: WindowKind | DoorKind): THREE.BufferGeometry {
  let g = planes.get(kind);
  if (!g) {
    const [x, y, w, h] = OPENING_CELLS[kind];
    g = new THREE.PlaneGeometry(1, 1);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * w) / 2048, 1 - (y + h) / 1024 + (uv.getY(i) * h) / 1024);
    planes.set(kind, g);
  }
  return g;
}

/**
 * A wing: rooms along its back, the veranda on its court side under the roof's overhang, white columns at the
 * veranda's edge, a breeze-block screen across its far end; a roof hipped at the far end, butting the hall's wall.
 */
function wing(p: Parts, a: Arm): void {
  const hw = a.width / 2;
  const s = a.side;
  const wallV = s * (hw - VERANDA); // the rooms' wall on the veranda
  const backV = -s * hw;
  const L = a.length;
  const yaw = yawOf(a);
  const [rv0, rv1] = [Math.min(wallV, backV), Math.max(wallV, backV)]; // the rooms, across
  const mid = (rv0 + rv1) / 2;
  // Floors: the plinth under it all.
  p.armBox(a, L / 2, 0, L, a.width, 0, PLINTH, GREY);
  // Walls: the back, the far end, the veranda wall (doors cut), and the wall between the two rooms.
  p.armBox(a, L / 2, backV + s * (T / 2), L, T, 0, EAVES, CREAM);
  p.armBox(a, L - T / 2, mid, T, rv1 - rv0, 0, EAVES, CREAM);
  p.armBox(a, L / 2, mid, T, rv1 - rv0, 0, EAVES, CREAM);
  const rooms = roomsOf(a);
  const doors = rooms.map((r) => r.door);
  const pieces: [number, number][] = [];
  let from = 0;
  for (const d of doors) {
    pieces.push([from, d - 0.6]);
    from = d + 0.6;
  }
  pieces.push([from, L]);
  for (const [u0, u1] of pieces) {
    p.armBox(a, (u0 + u1) / 2, wallV - s * (T / 2), u1 - u0, T, 0, EAVES, CREAM);
    p.armBlock(a, u0, u1, wallV - s * T, wallV);
  }
  for (const d of doors) p.armBox(a, d, wallV - s * (T / 2), 1.2, T, 2.3, EAVES - 2.3, CREAM); // over each door
  p.armBlock(a, 0, L, backV, backV + s * T);
  p.armBlock(a, L - T, L, rv0, rv1);
  p.armBlock(a, L / 2 - T / 2, L / 2 + T / 2, rv0, rv1);
  // The veranda: columns at its edge, the screen across its far end, a beam over the columns.
  const edge = s * (hw - 0.2);
  const n = Math.max(3, Math.round(L / 3.2));
  for (let k = 1; k < n; k++) {
    // evenly along the veranda (the screen stands at its far end), but never in front of a door
    let u = (k * (L - 0.4)) / n + 0.2;
    for (const d of doors) if (Math.abs(u - d) < 1.1) u = d + (u >= d ? 1.1 : -1.1);
    const [x, z] = at(a, u, edge);
    p.box(x, z, yaw, 0.25, 0.25, 0, EAVES, WHITE);
    p.post(x, z, 0.25, 0.25, EAVES, yaw);
  }
  p.armBox(a, L / 2, edge, L, 0.2, EAVES - 0.3, 0.3, WHITE);
  const screenV = s * (hw - VERANDA / 2);
  const [sx, sz] = at(a, L - T / 2, screenV);
  p.box(sx, sz, yaw, T, VERANDA, PLINTH, EAVES - PLINTH - 0.3, WHITE);
  p.armBlock(a, L - T, L, Math.min(screenV - s * VERANDA / 2, screenV + s * VERANDA / 2), Math.max(screenV - s * VERANDA / 2, screenV + s * VERANDA / 2));
  // The screen's pattern on both faces.
  for (const f of [1, -1]) {
    const g = new THREE.PlaneGeometry(VERANDA - 0.1, EAVES - PLINTH - 0.4);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.6);
    const [fx, fz] = [a.u[0] * f, a.u[1] * f];
    const [px, pz] = at(a, L - T / 2 + f * (T / 2 + 0.01), screenV);
    g.rotateY(Math.atan2(fx, fz)).translate(px, PLINTH + (EAVES - PLINTH - 0.4) / 2 + 0.05, pz);
    p.screens.push(g);
  }
  // Windows on the back (two to a room), a door and a window to each room on the veranda, a window in the far end.
  const out: P2 = [a.v[0] * -s, a.v[1] * -s];
  const ver: P2 = [a.v[0] * s, a.v[1] * s];
  for (const r of rooms) {
    for (const t of [0.3, 0.7]) {
      const [x, z] = at(a, r.u0 + (r.u1 - r.u0) * t, backV);
      p.opening('louvre', x, z, out[0], out[1], 1.6, 1.0, 1.3);
    }
    const [dx, dz] = at(a, r.door, wallV);
    p.opening('wood', dx, dz, ver[0], ver[1], 1.1, PLINTH, 2.1);
    const rest = r.u1 - (r.door + 0.6);
    const [wx, wz] = at(a, r.door + 0.6 + rest * 0.35, wallV);
    p.opening('louvre', wx, wz, ver[0], ver[1], 1.6, 1.0, 1.3);
    // [photo] a blue notice board on the veranda wall
    const [bx, bz] = at(a, r.door + 0.6 + rest * 0.78, wallV + s * 0.02);
    p.box(bx, bz, yaw, 1.3, 0.04, 1.2, 0.8, 0x2a5fa0);
  }
  const [ex, ez] = at(a, L, mid);
  p.opening('louvre', ex, ez, a.u[0], a.u[1], 1.6, 1.0, 1.3);
  // Inside: each room is indoors, ceiled, and furnished; a lamp over each door on the veranda.
  for (const r of rooms) {
    const v0 = Math.min(wallV - s * T, backV + s * T);
    const v1 = Math.max(wallV - s * T, backV + s * T);
    const room = { u0: r.u0 + T / 2, u1: r.u1 - T / 2, v0, v1 };
    p.indoors.push({ ring: [at(a, room.u1, room.v1), at(a, room.u0, room.v1), at(a, room.u0, room.v0), at(a, room.u1, room.v0)].flat(), floor: PLINTH, ceiling: EAVES - 0.1 });
    p.armSoffit(a, room.u0, room.u1, room.v0, room.v1, EAVES - 0.1);
    if (a.kind === 'lab') lab(p, a, room, s);
    else lectureRoom(p, a, room, s);
    const [lx, lz] = at(a, r.door, wallV + s * 0.1);
    const [qx, qz] = at(a, r.door, wallV + s * 1.4);
    p.lamps.push({ kind: 'porch', x: lx, y: EAVES - 0.5, z: lz, px: qx, pz: qz });
  }
  p.armSoffit(a, 0, L, Math.min(wallV, s * hw), Math.max(wallV, s * hw), EAVES - 0.3);
  // The roof: over the whole width, 0.5 m out at the sides and the far end, hipped there; brown fascia round it.
  const o = 0.5;
  const drop = (RISE / hw) * o;
  const y0 = EAVES - drop;
  const top = EAVES + RISE;
  const P = (u: number, v: number, y: number) => {
    const [x, z] = at(a, u, v);
    return [x, y, z];
  };
  const ridgeEnd = L + o - (hw + o);
  const tile = 2;
  const slope = Math.hypot(hw + o, RISE + drop);
  for (const sv of [-1, 1]) {
    const e0 = P(0, sv * (hw + o), y0);
    const e1 = P(L + o, sv * (hw + o), y0);
    const r0 = P(0, 0, top);
    const r1 = P(ridgeEnd, 0, top);
    p.tri(p.roofs, e0, e1, r1, GREEN, [0, 0, (L + o) / tile, 0, ridgeEnd / tile, slope / tile]);
    p.tri(p.roofs, e0, r1, r0, GREEN, [0, 0, ridgeEnd / tile, slope / tile, 0, slope / tile]);
  }
  p.tri(p.roofs, P(L + o, -(hw + o), y0), P(L + o, hw + o, y0), P(ridgeEnd, 0, top), GREEN, [0, 0, a.width / tile, 0, a.width / (2 * tile), slope / tile]);
  for (const sv of [-1, 1]) p.armBox(a, (L + o) / 2, sv * (hw + o), L + o, 0.05, y0 - 0.25, 0.25, BROWN);
  p.armBox(a, L + o, 0, 0.05, a.width + 2 * o, y0 - 0.25, 0.25, BROWN);
  p.treesOut.push([at(a, L + 1, hw + 1), at(a, -1, hw + 1), at(a, -1, -hw - 1), at(a, L + 1, -hw - 1)].flat());
}

interface Room {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

/** [guess] A computer lab: benches of PCs along both long walls and down the middle, a chair at each. */
function lab(p: Parts, a: Arm, r: Room, s: number): void {
  const yaw = yawOf(a);
  const chair = plasticChairGeometry();
  const seat = (u: number, v: number, fu: number, fv: number) => {
    const [x, z] = at(a, u, v);
    const [fx, fz] = [a.u[0] * fu + a.v[0] * fv, a.u[1] * fu + a.v[1] * fv];
    const sy = Math.atan2(-fx, -fz);
    p.walls.placed(chair, { x, z, y: PLINTH, rotY: sy }, 0x2b2b2b);
    p.post(x, z, 0.42, 0.42, 0.45, yaw);
    p.seats.push({ x, y: PLINTH + 0.45, z, yaw: sy });
  };
  const desk = (u0: number, u1: number, v: number, facing: number) => {
    const len = u1 - u0;
    const [x, z] = at(a, (u0 + u1) / 2, v);
    const sits = Math.atan2(a.v[0] * facing, a.v[1] * facing); // the way the sitters face: -facing along v
    p.real.fill('table', { x, z, y: PLINTH, rotY: sits, w: len, h: 0.75, d: 0.7 });
    p.post(x, z, len, 0.7, 0.8, yaw);
    for (let u = u0 + 0.6; u < u1 - 0.3; u += 1.15) {
      const [mx, mz] = at(a, u, v - facing * 0.15);
      p.real.add('monitor', { x: mx, z: mz, y: PLINTH + 0.75, rotY: sits });
      p.armBox(a, u, v + facing * 0.12, 0.42, 0.15, PLINTH + 0.75, 0.02, 0x2a2c30); // the keyboard
      seat(u, v + facing * 0.75, 0, -facing); // facing: the side of the desk the sitter sits on (+1: +v)
    }
  };
  // b: across the room from its back wall (b 0) to the veranda wall; the aisle by the veranda wall stays clear.
  const back = s > 0 ? r.v0 : r.v1;
  const vb = (b: number) => back + s * b;
  // Along the back wall, the sitters facing it; then a row down the middle, its sitters facing the same way, with
  // room behind each chair to get up (seating.ts standSpot) and the aisle by the veranda wall clear.
  // The middle desk sits so that a chair's stand spot behind it (0.75 m and a body's radius) clears the veranda wall:
  // in a 4.7 m room 3.2 m from the back left no room, and the middle chairs, hemmed in by their neighbours, stranded.
  desk(r.u0 + 0.4, r.u1 - 0.4, vb(0.45), s);
  desk(r.u0 + 2.4, r.u1 - 0.6, vb(Math.min(3.2, Math.abs(r.v1 - r.v0) - 1.95)), s);
}

/** [guess] A lecture room: a whiteboard at the hall end, rows of tables with two plastic chairs each facing it. */
function lectureRoom(p: Parts, a: Arm, r: Room, s: number): void {
  const yaw = yawOf(a);
  const chair = plasticChairGeometry();
  const front = r.u0 + 0.05; // the board on the wall nearer the hall
  const midV = (r.v0 + r.v1) / 2;
  p.armBox(a, front, midV, 0.05, 3.0, PLINTH + 0.95, 1.2, 0xf7f7f4);
  const sy = Math.atan2(a.u[0], a.u[1]); // facing -u: front is local -Z, so yaw = atan2(-fx, -fz) with f = -u
  for (let d = 2.8; d < r.u1 - r.u0 - 1.0; d += 2.0) { // 2 m a row: room behind each chair to get up (seating.ts standSpot)
    for (const v of [midV - 1.15, midV + 1.15]) {
      const [tx, tz] = at(a, front + d, v);
      p.table(tx, tz, sy);
      p.post(tx, tz, 0.45, 1.8, 0.74, yaw);
      for (const dv of [-0.45, 0.45]) {
        const [x, z] = at(a, front + d + 0.6, v + dv);
        p.walls.placed(chair, { x, z, y: PLINTH, rotY: sy }, 0x2f79c6);
        p.post(x, z, 0.42, 0.42, 0.45, yaw);
        p.seats.push({ x, y: PLINTH + 0.45, z, yaw: sy });
      }
    }
  }
  void s;
}

/**
 * The hall: eight walls on OSM's corners, taller than the wings, a band of windows high round it, the door and its
 * canopy on the east face; a pyramid roof, the lantern on top; inside, a lecture hall facing the west face.
 */
function hall(p: Parts): void {
  const { corners, centre, door, doorAlong } = OCTAGON_PLAN.hub;
  const [cx, cz] = centre;
  const ring = corners.flat();
  const HT = 0.3;
  for (let k = 0; k < 8; k++) {
    const [a, b] = [corners[k], corners[(k + 1) % 8]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [tx, tz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    let [ix, iz] = [-tz, tx];
    const [mx, mz] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (ix * (cx - mx) + iz * (cz - mz) < 0) [ix, iz] = [-ix, -iz];
    const yaw = Math.atan2(-tz, tx);
    const isDoor = Math.hypot(mx - door[0], mz - door[1]) < 0.01;
    const freeFace = k % 2 === 1; // corners[k] to corners[k+1]: 0-3 is a wing's end, 3-4 a free face, and so on
    const box = (t0: number, t1: number, y: number, h: number) => {
      const c: P2 = [a[0] + tx * (t0 + t1) / 2 + ix * HT / 2, a[1] + tz * (t0 + t1) / 2 + iz * HT / 2];
      p.box(c[0], c[1], yaw, t1 - t0, HT, y, h, CREAM);
    };
    if (isDoor) {
      box(0, len / 2 - 0.9, 0, HUB_EAVES);
      box(len / 2 + 0.9, len, 0, HUB_EAVES);
      box(len / 2 - 0.9, len / 2 + 0.9, 2.5, HUB_EAVES - 2.5);
      p.wallStrip(a, [a[0] + tx * (len / 2 - 0.9), a[1] + tz * (len / 2 - 0.9)], HT, [ix, iz]);
      p.wallStrip([a[0] + tx * (len / 2 + 0.9), a[1] + tz * (len / 2 + 0.9)], b, HT, [ix, iz]);
      p.opening('double', mx, mz, -ix, -iz, 1.8, PLINTH, 2.25);
    } else {
      box(0, len, 0, HUB_EAVES);
      p.wallStrip(a, b, HT, [ix, iz]);
      if (freeFace) for (const t of [0.3, 0.7]) p.opening('louvre', a[0] + tx * len * t, a[1] + tz * len * t, -ix, -iz, 1.5, 1.0, 1.3);
    }
    // The band of windows high round the hall, above the wings' roofs.
    for (const t of [0.25, 0.5, 0.75]) p.opening('louvre', a[0] + tx * len * t, a[1] + tz * len * t, -ix, -iz, 1.6, EAVES + RISE + 0.1, 0.7);
    p.box(mx - ix * 0.02, mz - iz * 0.02, yaw, len + 0.6, 0.05, HUB_EAVES - 0.3, 0.25, BROWN); // fascia (under the eaves)
  }
  // The floor, the ceiling, indoors.
  p.walls.add(flatRing(ring, PLINTH), new THREE.Matrix4(), GREY);
  p.soffits.push(flatRing(ring, HUB_EAVES - 0.25).rotateX(0)); // (faces up: drawn below as a ceiling, see soffit)
  p.indoors.push({ ring, floor: PLINTH, ceiling: HUB_EAVES - 0.3 });
  // The roof: a pyramid from 0.6 m out round the eaves; the lantern on top.
  const R0 = Math.max(...corners.map(([x, z]) => Math.hypot(x - cx, z - cz)));
  const a0 = Math.atan2(corners[0][1] - cz, corners[0][0] - cx);
  const ring8 = (r: number, k: number): P2 => [cx + r * Math.cos(a0 + (k * Math.PI) / 4), cz + r * Math.sin(a0 + (k * Math.PI) / 4)];
  const ro = R0 + 0.6;
  const yE = HUB_EAVES - (HUB_RISE / R0) * 0.6;
  const apex = [cx, HUB_EAVES + HUB_RISE, cz];
  for (let k = 0; k < 8; k++) {
    const [a, b] = [ring8(ro, k), ring8(ro, k + 1)];
    const side = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const up = Math.hypot(ro * Math.cos(Math.PI / 8), HUB_RISE + (HUB_EAVES - yE));
    p.tri(p.roofs, [a[0], yE, a[1]], [b[0], yE, b[1]], apex, GREEN, [0, 0, side / 2, 0, side / 4, up / 2]);
  }
  const [rd, y0, y1] = [2.2, HUB_EAVES + HUB_RISE * (1 - 2.2 / R0) - 0.15, HUB_EAVES + HUB_RISE * (1 - 2.2 / R0) + 1.1];
  for (let k = 0; k < 8; k++) {
    const [a, b] = [ring8(rd, k), ring8(rd, k + 1)];
    p.gableEnd([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], 0xf2ead8);
    p.gableEnd([a[0], y0, a[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], 0xf2ead8);
    const [mx, mz] = [(a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cz];
    const ml = Math.hypot(mx, mz);
    p.opening('louvre', cx + (mx / ml) * (ml + 0.03), cz + (mz / ml) * (ml + 0.03), mx / ml, mz / ml, 1.1, y0 + 0.35, 0.6);
    const [c0, c1] = [ring8(2.7, k), ring8(2.7, k + 1)];
    p.tri(p.roofs, [c0[0], y1, c0[1]], [c1[0], y1, c1[1]], [cx, y1 + 0.9, cz], GREEN, [0, 0, 1, 0, 0.5, 0.7]);
  }
  // Inside: a lecture hall facing the west face (corners 4.. 5: away from the door), a board on it.
  const [w0, w1] = [corners[5], corners[6]];
  const wm: P2 = [(w0[0] + w1[0]) / 2, (w0[1] + w1[1]) / 2];
  const toFront: P2 = [(wm[0] - cx), (wm[1] - cz)];
  const fl = Math.hypot(toFront[0], toFront[1]);
  const f: P2 = [toFront[0] / fl, toFront[1] / fl]; // towards the board
  const g: P2 = [-f[1], f[0]];
  const yawBoard = Math.atan2(-g[1], g[0]);
  p.box(wm[0] - f[0] * (HT + 0.03), wm[1] - f[1] * (HT + 0.03), yawBoard, 3.6, 0.05, PLINTH + 0.95, 1.2, 0xf7f7f4);
  const chair = plasticChairGeometry();
  const sy = Math.atan2(-f[0], -f[1]);
  for (let d = 2.6; d < fl + 4.5; d += 2.0) {
    const half = Math.min(4.2, Math.sqrt(Math.max(0, (R0 - 1.6) ** 2 - (fl - d) ** 2)));
    for (let w = -half + 0.9; w <= half - 0.9; w += 2.1) {
      const [tx, tz] = [wm[0] - f[0] * d + g[0] * w, wm[1] - f[1] * d + g[1] * w];
      if (Math.hypot(tx - door[0], tz - door[1]) < 3) continue; // keep the way in clear
      p.table(tx, tz, sy);
      p.post(tx, tz, 1.8, 0.45, 0.74, yawBoard);
      for (const dw of [-0.45, 0.45]) {
        const [x, z] = [tx - f[0] * 0.6 + g[0] * dw, tz - f[1] * 0.6 + g[1] * dw];
        p.walls.placed(chair, { x, z, y: PLINTH, rotY: sy }, 0x2f79c6);
        p.post(x, z, 0.42, 0.42, 0.45, yawBoard);
        p.seats.push({ x, y: PLINTH + 0.45, z, yaw: sy });
      }
    }
  }
  void doorAlong;
  p.treesOut.push(ring);
}

/** The east court: pavers, beds of ixora along the wings and either side of the way in, the canopy, the "A" sign. */
function court(scene: THREE.Scene, p: Parts): void {
  const C = OCTAGON_COURT;
  const pavers = single('octagon court', flatRing(C.ring, LAYER.paving), paversMaterial());
  pavers.userData.paved = [C.ring];
  scene.add(pavers);
  p.treesOut.push(C.ring);
  const shrubs: Placement[] = [];
  // Beds in two kerbed islands, either side of the walk from the court's mouth to the door.
  const K = C.canopy;
  for (const side of [-1, 1]) {
    for (let d = 6; d <= 11; d += 1.25) {
      for (const w of [3.4, 4.6]) {
        const [x, z] = [K.wall[0] + K.n[0] * d + K.t[0] * side * w, K.wall[1] + K.n[1] * d + K.t[1] * side * w];
        shrubs.push({ x, z, y: 0.12, scale: [0.55, 0.6, 0.55], rotY: d * 2.3 + w, color: SHRUB });
      }
    }
    // the kerb round the bed
    const [bx, bz] = [K.wall[0] + K.n[0] * 8.5 + K.t[0] * side * 4, K.wall[1] + K.n[1] * 8.5 + K.t[1] * side * 4];
    const yaw = Math.atan2(-K.n[1], K.n[0]);
    for (const [ln, lw, dn, dw] of [[6.6, 0.15, 0, -1.25], [6.6, 0.15, 0, 1.25], [0.15, 2.65, -3.3, 0], [0.15, 2.65, 3.3, 0]] as const) {
      p.box(bx + K.n[0] * dn + K.t[0] * dw, bz + K.n[1] * dn + K.t[1] * dw, yaw, ln, lw, 0, 0.2, 0xe9e6de);
    }
    p.walls.add(flatRing([bx + K.n[0] * 3.25 + K.t[0] * 1.2, bz + K.n[1] * 3.25 + K.t[1] * 1.2, bx - K.n[0] * 3.25 + K.t[0] * 1.2, bz - K.n[1] * 3.25 + K.t[1] * 1.2, bx - K.n[0] * 3.25 - K.t[0] * 1.2, bz - K.n[1] * 3.25 - K.t[1] * 1.2, bx + K.n[0] * 3.25 - K.t[0] * 1.2, bz + K.n[1] * 3.25 - K.t[1] * 1.2], 0.12), new THREE.Matrix4(), 0x6b4a33);
  }
  scene.add(leafyShrubs('octagon court shrubs', shrubs, SHRUB));
  // The canopy: a slab on two columns out from the door, a pink fascia round its three open sides.
  const along = (o: number, s: number): P2 => [K.wall[0] + K.n[0] * o + K.t[0] * s, K.wall[1] + K.n[1] * o + K.t[1] * s];
  const yaw = Math.atan2(K.n[0], K.n[1]); // a box's x along t, its z along n
  const slab = (o0: number, o1: number, s0: number, s1: number, y: number, h: number, color: number) => {
    const [x, z] = along((o0 + o1) / 2, (s0 + s1) / 2);
    p.box(x, z, yaw, s1 - s0, o1 - o0, y, h, color);
  };
  slab(0, K.reach + 0.4, -K.half, K.half, K.height, 0.2, WHITE);
  slab(K.reach + 0.25, K.reach + 0.4, -K.half, K.half, K.height - 0.15, 0.5, PINK);
  for (const s of [-K.half, K.half]) slab(0, K.reach + 0.4, s - 0.075, s + 0.075, K.height - 0.15, 0.5, PINK);
  const [ux, uz] = along((K.reach + 0.4) / 2, 0);
  p.soffits.push(new THREE.PlaneGeometry(2 * K.half, K.reach + 0.4).rotateX(Math.PI / 2).rotateY(yaw).translate(ux, K.height - 0.02, uz));
  for (const [x, z] of C.columns) {
    p.box(x, z, yaw, 0.3, 0.3, 0, K.height, WHITE);
    p.posts.push({ x, z, w: 0.32, d: 0.32, h: K.height });
  }
  for (const s of [-1.5, 1.5]) {
    const [x, z] = along(K.reach - 0.5, s);
    p.lamps.push({ kind: 'porch', x, y: K.height - 0.1, z, px: x, pz: z });
  }
  // [photo] the "A" block sign at the court's mouth: a blue board on a post.
  const [sx, sz] = along(13.5, -5.2);
  p.box(sx, sz, yaw, 0.08, 0.08, 0, 1.4, 0x9a9da2);
  p.post(sx, sz, 0.1, 0.1, 1.4);
  const sign = new THREE.PlaneGeometry(1.0, 0.55);
  sign.rotateY(Math.atan2(K.n[0], K.n[1])).translate(sx + K.n[0] * 0.05, 1.4 + 0.28, sz + K.n[1] * 0.05);
  const uv = sign.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + uv.getX(i) * 0.5, uv.getY(i) * 0.25);
  p.screens.push(sign);
}

/**
 * One canvas: breeze blocks (white, a dark square hole each, crossed by white bars) in its left half, the "A" sign in
 * the bottom of its right half (blue, a white A and a white icon of a block), the name board above it.
 */
function atlas(): THREE.CanvasTexture | null {
  return canvasTexture(1024, 512, (ctx) => {
    ctx.fillStyle = '#f4f2ec';
    ctx.fillRect(0, 0, 512, 512);
    const cell = 512 / 12;
    for (let i = 0; i < 12; i++) {
      for (let j = 0; j < 12; j++) {
        const [x, y] = [i * cell + 6, j * cell + 6];
        ctx.fillStyle = '#4d4b46';
        ctx.fillRect(x, y, cell - 12, cell - 12);
        ctx.fillStyle = '#e9e6de';
        ctx.fillRect(x + (cell - 12) / 2 - 3, y, 6, cell - 12);
        ctx.fillRect(x, y + (cell - 12) / 2 - 3, cell - 12, 6);
      }
    }
    ctx.fillStyle = '#1f74a8';
    ctx.fillRect(512, 384, 512, 128);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(526, 396, 484, 104);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(600, 420, 90, 56);
    ctx.fillStyle = '#1f74a8';
    for (const [x, y] of [[612, 430], [640, 430], [668, 430], [612, 452], [640, 452]]) ctx.fillRect(x, y, 16, 14);
    fitText(ctx, 'A', 840, 450, 200, 110, '#ffffff');
    ctx.fillStyle = '#efe4c8';
    ctx.fillRect(512, 256, 512, 128);
    fitText(ctx, 'THE OCTAGON (IT DEPARTMENT)', 768, 322, 480, 40, '#1f3f8f', 2);
  });
}

/** Builds the Octagon (automobile.ts calls this with the rest of its quarter). */
export function buildOctagon(scene: THREE.Scene): void {
  if (RING.length === 0) return;
  const p = new Parts();
  const arms = ARM_CORNERS.map(armOf);
  for (const a of arms) wing(p, a);
  hall(p);
  court(scene, p);
  // The name board over the canopy, as the campus's other buildings have (footprints.ts addNameBoards).
  const K = OCTAGON_COURT.canopy;
  const board = new THREE.PlaneGeometry(4.2, 1.05);
  const buv = board.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < buv.count; i++) buv.setXY(i, 0.5 + buv.getX(i) * 0.5, 0.25 + buv.getY(i) * 0.25);
  board.rotateY(Math.atan2(K.n[0], K.n[1])).translate(K.wall[0] + K.n[0] * 0.03, K.height + 1.15, K.wall[1] + K.n[1] * 0.03);
  p.screens.push(board);
  scene.add(p.walls.mesh('octagon', plasterMaterial(0xffffff, PLASTER_LIFT, true))); // [photo] a light cream, as the auditorium's
  const roofMat = sheetMaterial('span');
  roofMat.side = THREE.DoubleSide;
  scene.add(p.roofs.mesh('octagon roofs', roofMat));
  scene.add(p.openings.mesh('octagon windows and doors', openingsMaterial()));
  const tex = atlas();
  if (tex) {
    const geoms = p.screens.map((g) => (g.index ? g.toNonIndexed() : g));
    for (const g of geoms) g.deleteAttribute('normal');
    const merged = mergeGeometries(geoms);
    merged.computeVertexNormals();
    scene.add(single('octagon screens and signs', merged, lambert({ map: tex })));
  }
  const soffitMat = lambert({ color: 0xe6e1d6 });
  const ceilings = p.soffits.map((g) => (g.index ? g.toNonIndexed() : g));
  // The hall's ceiling came as an upward floor: turn it to face down where it is.
  const soffits = single('octagon soffits', mergeGeometries(ceilings.map(faceDown)), soffitMat);
  shadeFill(soffits, soffitMat, 0.24);
  scene.add(soffits);
  scene.add(blockers('octagon posts', p.posts));
  p.real.addTo(scene, 'octagon furniture', 45);
  const holder = withSeats(new THREE.Object3D(), p.seats);
  holder.name = 'octagon outlines';
  holder.userData.solidRings = p.solid;
  holder.userData.indoors = p.indoors;
  holder.userData.treesOut = p.treesOut;
  holder.userData.fixtures = p.lamps;
  holder.userData.occluders = [{ ring: RING, top: HUB_EAVES + HUB_RISE + 1.5 }];
  scene.add(holder);
}

/** A flat piece turned to face down (a ceiling seen from below), with only position and normal, ready to merge. */
function faceDown(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const out: number[] = [];
  for (let i = 0; i < pos.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    out.push(...a, ...(ny > 0 ? [...c, ...b] : [...b, ...c]));
  }
  const f = new THREE.BufferGeometry();
  f.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  f.computeVertexNormals();
  return f;
}
