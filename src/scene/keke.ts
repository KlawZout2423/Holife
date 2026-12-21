// Kekes: the motor tricycle taxis (Bajaj RE type; also "pragya") that carry most people round Ho.
// The model, public/models/keke.glb, is built in Blender by tools/build_keke.py from the RE's spec sheet. Its nodes:
// `body`; `steer` (handlebar, fork, mudguard) and three wheels, each with its pivot where it turns; `sticker_rear`,
// `sticker_band` and `sticker_plate`, blank quads this file letters from a canvas (KEKE_STICKERS); and `seat_*`
// empties matching KEKE.
// This file parks kekes, makes the nose and the back solid (the cab between is open, so you can step in), gives each
// one a bench for three and a driver's seat that the player (F) and the townspeople can sit on, and moves them when
// they're driven (driving.ts): the wheels roll, the handlebar and the front wheel steer, the body leans.
// All the kekes are drawn as one batch per kind of surface (three.js BatchedMesh), each part of each keke placed by
// its own matrix: seven draw calls for all of them, and any of them can drive off.
import * as THREE from 'three';
import { createGLTFLoader } from '../assets/gltfLoader.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { skyReflection } from './cars.ts';
import {
  boardingOf,
  facingFront,
  followCarrier,
  onCarrier,
  onCarrier3,
  taken,
  type Boarding,
  type Carrier,
  type Seat,
  type VehicleSeat,
  type Way,
} from '../seating.ts';
import { LAYER, withSeats } from './kit.ts';
import { newMotion, restOn, settled, stepKeke, type DriveControls, type DriveWorld, type Motion, type Person } from '../driving.ts';
import type { Walls } from '../walls.ts';

export const KEKE_URL = 'models/keke.glb';

/** The keke in its own frame: front +z, its right-hand side -x (as for the cars), ground y = 0. */
export const KEKE = {
  length: 2.658, // [spec] Bajaj RE 4S
  width: 1.3, // [spec]
  height: 1.7, // [spec]
  wheelbase: 2.0, // [spec]
  /**
   * Most triangles one keke may have (the first build was 24k; the HD 520 draws the whole town in about 400k). The
   * humped roof took it from 5,400 to 5,600.
   */
  triangles: 6000,
  /** [guess] Top of the cab floor: a low step up (build_keke.py FLOOR). */
  floor: 0.28,
  /**
   * The roof (build_keke.py roof_top): humped, not flat. Across, an oval: 1.70 m along its crest [spec height],
   * curving down steeply to 1.50 m at its side edges, 0.675 m out; along, the crest arcs down 12 cm to its front over
   * the windscreen and 16 cm to its back. Rexine 4.5 cm thick, the side curtains rolled up under it 0.58 m out (3.4 cm
   * round), from z -0.78 to 0.86. Inside, about 1.37 m over the floor in the middle: a grown man ducks right down to
   * get in, and further under the curtains.
   */
  roof: {
    top: 1.7,
    edge: 1.5,
    halfWidth: 0.675,
    front: 1.02,
    back: -1.349,
    drop: { front: 0.12, back: 0.16 },
    thick: 0.045,
    curtain: { x: 0.58, r: 0.034, from: -0.78, to: 0.86 },
  },
  /**
   * The bench for three: x, z under the sitter's hips, y the top of the cushion; the same numbers as the
   * seat_passenger_* nodes in keke.glb. 36 cm over the floor, so a seated 1.8 m man's head clears the roof.
   */
  seats: [
    { name: 'seat_passenger_0', x: 0.46, z: -0.6, y: 0.64 },
    { name: 'seat_passenger_1', x: 0, z: -0.6, y: 0.64 },
    { name: 'seat_passenger_2', x: -0.46, z: -0.6, y: 0.64 },
  ],
  /** The driver's seat (seat_driver in keke.glb), on its box behind the handlebar. */
  driver: { name: 'seat_driver', x: 0, z: 0.24, y: 0.645 },
  /** Where the driver's hands close on the handlebar (grip_left / grip_right in keke.glb), steering straight. */
  grips: { left: { x: 0.4033, y: 0.9876, z: 0.6783 }, right: { x: -0.4033, y: 0.9876, z: 0.6783 } },
  /**
   * The lamps that light up, in front of their lenses (keke.glb's headlamp and tail_lamp materials): the round
   * headlamp in the middle of the front panel, a tail lamp each side at the back.
   */
  lamps: { head: { x: 0, y: 0.8, z: 1.275 }, tail: { x: 0.46, y: 0.7, z: -1.362 } },
  /** The steering turns about the line from `pivot` (the steer node, on the front hub) to `top` (steer_axis_top). */
  steer: { pivot: { x: 0, y: 0.204, z: 0.93 }, top: { x: 0, y: 1.04, z: 0.8 } },
  /**
   * The doors: beside the open sides of the cab, on the ground, one each side for the bench and one each side for
   * the driver (there are no real doors; this is where a person stands to step in).
   */
  doors: { bench: { x: 1.02, z: -0.06 }, driver: { x: 1.02, z: 0.32 } },
  /** Where you stand inside before sitting: in front of your place on the bench; beside the driver's seat. */
  feet: { bench: -0.14, driver: { x: 0.4, z: 0.3 } },
  /**
   * Where nobody can walk: the nose (front panel, fork and wheel, the driver's legroom), the back (bench, engine,
   * hood) and the driver's seat on its box. Round the seat, from z -0.30 to 0.62, the floor is open on both sides:
   * that's where you step in.
   */
  solid: [
    { minX: -0.56, maxX: 0.56, minZ: 0.62, maxZ: 1.36 },
    { minX: -0.67, maxX: 0.67, minZ: -1.4, maxZ: -0.3 },
    { minX: -0.22, maxX: 0.22, minZ: 0.13, maxZ: 0.5 },
  ],
} as const;

/**
 * [ho] What's written on them: a slogan across the back of the hood, a word on the green band at the top of the
 * windscreen, and a yellow commercial plate ("VR": Volta Region). Slogans as seen on Ghanaian tricycles; "Mawu nyo"
 * is Ewe for "God is good". The numbers are made up.
 */
export const KEKE_STICKERS = [
  { rear: 'MAWU NYO', band: 'GOD IS KING', plate: 'VR 4127-23' },
  { rear: 'NO CONDITION IS PERMANENT', band: 'BLESSED', plate: 'VR 2286-24' },
  { rear: "GOD'S TIME IS THE BEST", band: 'ALL IS GRACE', plate: 'VR 1905-22' },
  { rear: 'SANKOFA', band: 'MAWULI', plate: 'VR 3318-23' },
] as const;

/**
 * [ho] Kekes in Ho are mostly yellow (Daily Graphic, GBC: "yellow three-wheeled vehicles"), each one a little
 * different after a few years in the sun.
 */
export const KEKE_YELLOWS = [0xf2c21b, 0xeab41c, 0xf3cc3a, 0xe8bd2a, 0xf6c628] as const;

/**
 * One keke: where it is (its Carrier: x, z, yaw, and once it has stood on the road, its height and lean), its paint
 * and its sticker set. Moved in place as it's driven.
 */
export interface KekeSpot extends Carrier {
  color: number;
  variant: number;
}

/** A point in a keke's own frame, in the world. */
export function kekeToWorld(s: Carrier, lx: number, lz: number): { x: number; z: number } {
  return onCarrier(s, lx, lz);
}

/** The top of a keke's roof over a point in its frame (build_keke.py roof_top: the same shape). */
export function kekeRoofTop(lx: number, lz: number): number {
  const r = KEKE.roof;
  const t = Math.min(1, Math.abs(lx) / r.halfWidth);
  const mid = (r.front + r.back) / 2;
  const half = (r.front - r.back) / 2;
  const u = Math.max(-1, Math.min(1, (lz - mid) / half));
  const crest = r.top - (u > 0 ? r.drop.front : r.drop.back) * (1 - Math.sqrt(Math.max(0, 1 - u ** 2)));
  return r.edge + (crest - r.edge) * Math.sqrt(Math.max(0, 1 - t ** 3));
}

/**
 * The underside of a keke's roof over a point in its frame, or null outside the roof (and a little round it, so a
 * head ducks before it gets there): lower out under the rolled-up curtains, to the bottom of the roll.
 */
export function kekeRoof(lx: number, lz: number): number | null {
  const r = KEKE.roof;
  const ax = Math.abs(lx);
  if (ax > r.halfWidth + 0.015 || lz < r.back || lz > r.front) return null;
  const under = kekeRoofTop(lx, lz) - r.thick;
  const c = r.curtain;
  if (ax > c.x - c.r && lz > c.from && lz < c.to) return Math.min(under, kekeRoofTop(c.x, lz) - r.thick - 2 * c.r);
  return under;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** The steering axis, from the front hub up the column, as a unit vector. */
const AXIS = (() => {
  const { pivot: p, top: t } = KEKE.steer;
  const l = Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z);
  return { x: (t.x - p.x) / l, y: (t.y - p.y) / l, z: (t.z - p.z) / l };
})();

/**
 * A point on the steering (a grip, the fork) in the keke's frame, with the bars turned `steer` radians (left
 * positive): turned about the steering axis (Rodrigues' rotation formula).
 */
export function steered(p: Vec3, steer: number): Vec3 {
  const o = KEKE.steer.pivot;
  const v = { x: p.x - o.x, y: p.y - o.y, z: p.z - o.z };
  const a = AXIS;
  const c = Math.cos(steer);
  const s = Math.sin(steer);
  const dot = a.x * v.x + a.y * v.y + a.z * v.z;
  const cross = { x: a.y * v.z - a.z * v.y, y: a.z * v.x - a.x * v.z, z: a.x * v.y - a.y * v.x };
  return {
    x: o.x + v.x * c + cross.x * s + a.x * dot * (1 - c),
    y: o.y + v.y * c + cross.y * s + a.y * dot * (1 - c),
    z: o.z + v.z * c + cross.z * s + a.z * dot * (1 - c),
  };
}

/**
 * The keke's seats in the world, everyone facing its front: the driver's first, then the bench. Each carries its
 * boarding (seating.ts): the keke itself as the carrier, so the seats go where it goes, the floor, and a door each
 * side, the nearer one used.
 */
export function kekeSeats(s: KekeSpot): VehicleSeat[] {
  const yaw = facingFront(s);
  const { bench, driver } = KEKE.doors;
  const seat = (at: Vec3, ways: Way[], extra: Partial<Boarding> = {}): VehicleSeat => ({
    ...kekeToWorld(s, at.x, at.z),
    y: (s.y ?? 0) + at.y,
    yaw,
    boarding: { carrier: s, at: { x: at.x, y: at.y, z: at.z }, floor: KEKE.floor, roof: kekeRoof, solid: KEKE.solid, ways, ...extra },
  });
  const sides = [1, -1];
  const grips = { left: { ...KEKE.grips.left }, right: { ...KEKE.grips.right } }; // steering moves them
  return [
    seat(
      KEKE.driver,
      sides.map((sx) => ({ door: { x: sx * driver.x, z: driver.z }, feet: { x: sx * KEKE.feet.driver.x, z: KEKE.feet.driver.z } })),
      { driver: true, grips },
    ),
    ...KEKE.seats.map((p) =>
      seat(
        p,
        // the door on your own side first: the left-hand passenger gets out on the left
        (p.x < 0 ? [-1, 1] : sides).map((sx) => ({ door: { x: sx * bench.x, z: bench.z }, feet: { x: p.x, z: KEKE.feet.bench } })),
      ),
    ),
  ];
}

/**
 * Where the driver's eyes are, for the first-person view: over the driver's seat at a seated person's eye height
 * (about 0.68 m over the cushion [guess]), leant and lifted with the keke.
 */
export function driverEye(s: Carrier): { x: number; y: number; z: number } {
  return onCarrier3(s, KEKE.driver.x, KEKE.driver.y + 0.68, KEKE.driver.z - 0.02);
}

/** Outlines of the solid parts, as world rings [x0, z0, x1, z1, ...] (walls.ts makes walls of them at any angle). */
export function kekeOutlines(s: Carrier): number[][] {
  return KEKE.solid.map((r) =>
    [
      [r.minX, r.minZ],
      [r.maxX, r.minZ],
      [r.maxX, r.maxZ],
      [r.minX, r.maxZ],
    ].flatMap(([x, z]) => {
      const p = kekeToWorld(s, x, z);
      return [p.x, p.z];
    }),
  );
}

/**
 * Every keke in the world: where each one is and how it's moving, its seats, and its outline in the walls. Steps the
 * one being driven (and any still rolling or rocking) and moves everything that goes with them.
 */
export class KekeFleet {
  readonly spots: readonly KekeSpot[];
  readonly motions: Motion[];
  /** Each keke's seats, the driver's first. world.ts swaps in its own copies (those in WorldInfo.seats). */
  seats: Seat[][];
  /** The keke somebody is in the driver's seat of, or -1. */
  driven = -1;
  /** How dark it's getting, 0 by day to 1 at night (main.ts passes dayclock.ts's). */
  darkness = 0;
  /** Each keke's lamps, 0 off to 1 on: on with the engine once it's getting dark, off when it's parked. */
  readonly lamps: number[];
  private lights: KekeLights | null = null;
  readonly group: THREE.Group;
  private walls: Walls | null = null;
  /** Each keke's handlebar grips in its frame (the very objects its driver's seat holds): they turn as it steers. */
  private readonly grips: { left: Vec3; right: Vec3 }[];
  private view: KekeView | null = null;
  private shadows: THREE.InstancedMesh | null = null;
  private readonly matrix = new THREE.Matrix4();

  constructor(spots: KekeSpot[]) {
    this.spots = spots;
    this.motions = spots.map((s) => newMotion(s.y ?? 0));
    this.lamps = spots.map(() => 0);
    this.seats = spots.map(kekeSeats);
    this.grips = this.seats.map((list) => boardingOf(list[0])!.grips!);
    this.group = new THREE.Group();
    this.group.name = 'kekes';
    this.group.userData.kekes = this;
    // No userData.solidRings: those go into the walls that never move, and a keke parked inside a copy of its own
    // outline couldn't pull away. Its outline joins the walls as one that moves with it (join, moved).
    withSeats(this.group, this.seats.flat());
  }

  /**
   * Joins the built world: its copies of the seats (the ones people sit on), its walls (each keke's outline goes in,
   * and goes where the keke goes), and the ground, which each keke is stood on.
   */
  join(seats: readonly Seat[], walls: Walls, ground: (x: number, z: number) => number): void {
    this.seats = this.spots.map((s) => seats.filter((seat) => boardingOf(seat)?.carrier === s));
    this.walls = walls;
    this.spots.forEach((s, i) => {
      restOn(s, this.motions[i], ground);
      this.moved(i);
    });
  }

  /** Which keke a vehicle is (by its carrier), or -1. */
  indexOf(c: Carrier | null | undefined): number {
    return c ? this.spots.indexOf(c as KekeSpot) : -1;
  }

  /** Somebody sat in keke i's driver's seat (its engine starts), or got out of it (i = -1: it stops). */
  drive(i: number): void {
    if (i === this.driven) return;
    if (this.driven >= 0) this.motions[this.driven].engine = false;
    this.driven = i;
    if (i >= 0) {
      this.motions[i].engine = true;
      this.motions[i].started = 0;
    }
  }

  /** How many are sitting on keke i's bench (they slow it). */
  passengers(i: number): number {
    return this.seats[i].filter((s) => !boardingOf(s)?.driver && taken.has(s)).length;
  }

  /**
   * One frame: the driven keke goes as `controls` say; any other still rolling, rocking or ticking over settles
   * (the parking brake on). `people` are those on foot the AI kekes stop for; the one the player drives does not
   * brake by itself for them.
   */
  update(dt: number, controls: DriveControls | null, world: DriveWorld, people: readonly Person[] = []): void {
    this.updateAll(dt, {
      controls: this.spots.map((_, i) => (i === this.driven ? controls : null)),
      engine: this.spots.map((_, i) => i === this.driven && controls !== null),
    }, world, people);
  }

  /**
   * One frame with separate controls and engines for every keke (routineGame.ts's plan). The keke the player is in
   * still takes `controls` from the caller, not from the plan; the others run the AI's controls and lamps of their own.
   */
  updateAll(
    dt: number,
    plan: { controls: readonly (DriveControls | null)[]; engine: readonly boolean[] },
    world: DriveWorld,
    people: readonly Person[] = [],
  ): void {
    this.spots.forEach((_, i) => {
      this.motions[i].engine = plan.engine[i] ?? (i === this.driven ? this.motions[i].engine : false);
    });
    this.spots.forEach((s, i) => {
      const m = this.motions[i];
      const switched = this.switchLamps(i, dt);
      const still = i !== this.driven && !plan.engine[i] && settled(m) && m.rpm === 0;
      if (still && !switched) return;
      const controls = plan.controls[i] ?? null;
      if (!still) stepKeke(s, m, controls, world, dt, people, this.passengers(i), i === this.driven);
      this.moved(i);
    });
  }

  /**
   * Keke i's lamps towards on (its engine running and it getting dark: from a darkness of 0.35, the sun 2 degrees up,
   * until it's back under 0.25 in the morning) or off, over a fifth of a second. True if they changed.
   */
  private switchLamps(i: number, dt: number): boolean {
    const was = this.lamps[i];
    const on = this.motions[i].engine && this.darkness >= (was > 0 ? 0.25 : 0.35) ? 1 : 0;
    if (on === was) return false;
    this.lamps[i] = Math.max(0, Math.min(1, was + Math.sign(on - was) * dt * 5));
    return true;
  }

  /** After keke i has moved: its outline, its seats, its handlebar grips, its model and its shadow follow. */
  moved(i: number): void {
    const s = this.spots[i];
    const m = this.motions[i];
    this.walls?.setMoving(s, kekeOutlines(s));
    const g = this.grips[i];
    Object.assign(g.left, steered(KEKE.grips.left, m.steer));
    Object.assign(g.right, steered(KEKE.grips.right, m.steer));
    for (const seat of this.seats[i]) followCarrier(seat);
    this.view?.place(i, s, m);
    this.lights?.place(i, s, this.lamps[i] * (0.55 + 0.45 * this.darkness), m.braking ? 1 : 0);
    if (this.shadows) {
      this.shadows.setMatrixAt(i, shadowMatrix(this.matrix, s));
      this.shadows.instanceMatrix.needsUpdate = true;
    }
  }

  /** Draws the kekes: their shadows at once, the model when it has loaded. Browser only. */
  show(): void {
    if (!this.spots.length) return;
    this.shadows = contactShadows(this.spots);
    this.group.add(this.shadows);
    this.lights = new KekeLights(this.spots.length);
    this.group.add(this.lights.pools, this.lights.glows);
    void loadView(this.spots).then((view) => {
      if (!view) return;
      this.view = view;
      for (const mesh of view.meshes) this.group.add(mesh);
      this.spots.forEach((s, i) => view.place(i, s, this.motions[i]));
    });
  }
}

/**
 * Parks kekes. The seats are there at once (world.ts reads them while it builds, and hands the fleet its walls);
 * the model streams in afterwards.
 */
export function buildKekes(scene: THREE.Scene, spots: readonly KekeSpot[]): KekeFleet {
  const fleet = new KekeFleet(spots.map((s) => ({ ...s })));
  scene.add(fleet.group);
  if (typeof document !== 'undefined') fleet.show();
  return fleet;
}

/** The kekes in a built scene (buildKekes), or null if it has none. */
export function kekesIn(scene: THREE.Object3D): KekeFleet | null {
  return (scene.getObjectByName('kekes')?.userData.kekes as KekeFleet | undefined) ?? null;
}

/** The kinds of surface everything is batched into, by the Blender material it had. */
type Kind = 'paint' | 'matte' | 'metal' | 'lamp' | 'glass' | 'sticker';
const KIND: Record<string, Kind> = {
  paint: 'paint',
  trim: 'matte',
  rexine: 'matte',
  canvas: 'matte',
  vinyl: 'matte',
  rubber: 'matte',
  plate: 'matte',
  band: 'matte',
  chrome: 'metal',
  rim: 'metal',
  steel: 'metal',
  lens: 'lamp',
  headlamp: 'lamp',
  tail_lamp: 'lamp',
  lamp_red: 'lamp',
  lamp_amber: 'lamp',
  glass: 'glass',
  sticker: 'sticker',
};

/** The parts of a keke that move apart: the frame (body and stickers), the steering, and each wheel. */
const PIECES = ['frame', 'steer', 'wheel_front', 'wheel_rear_left', 'wheel_rear_right'] as const;
type Piece = (typeof PIECES)[number];
const pieceOf = (node: string): Piece => ((PIECES as readonly string[]).includes(node) ? (node as Piece) : 'frame');

/** The batched meshes and which instance in each is which part of which keke. */
class KekeView {
  readonly meshes: THREE.BatchedMesh[];
  /** For each mesh, keke and piece: its instance, or -1 (that kind has nothing on that piece). */
  private readonly ids: number[][][];
  /** Where each moving piece's pivot is in the keke's frame (the glTF node's matrix). */
  private readonly pivots: Record<Piece, THREE.Matrix4>;
  private readonly k = new THREE.Matrix4();
  private readonly turn = new THREE.Matrix4();
  private readonly spin = new THREE.Matrix4();
  private readonly out: Record<Piece, THREE.Matrix4> = Object.fromEntries(PIECES.map((p) => [p, new THREE.Matrix4()])) as Record<Piece, THREE.Matrix4>;
  private readonly euler = new THREE.Euler();
  private readonly axis = new THREE.Vector3(AXIS.x, AXIS.y, AXIS.z);
  private readonly t1 = new THREE.Matrix4();
  private readonly t2 = new THREE.Matrix4();

  constructor(meshes: THREE.BatchedMesh[], ids: number[][][], pivots: Record<Piece, THREE.Matrix4>) {
    this.meshes = meshes;
    this.ids = ids;
    this.pivots = pivots;
  }

  /** Puts keke i's parts where it is now: the body leant, the bars and front wheel turned, every wheel rolled. */
  place(i: number, s: Carrier, m: Motion): void {
    const k = carrierMatrix(this.k, s, this.euler);
    const p = KEKE.steer.pivot;
    // about the steering axis: to the pivot, turn, back
    this.turn.makeTranslation(p.x, p.y, p.z).multiply(this.t1.makeRotationAxis(this.axis, m.steer)).multiply(this.t2.makeTranslation(-p.x, -p.y, -p.z));
    this.spin.makeRotationX(m.spin);
    const o = this.out;
    o.frame.copy(k);
    o.steer.multiplyMatrices(k, this.turn).multiply(this.pivots.steer);
    o.wheel_front.multiplyMatrices(k, this.turn).multiply(this.pivots.wheel_front).multiply(this.spin);
    o.wheel_rear_left.multiplyMatrices(k, this.pivots.wheel_rear_left).multiply(this.spin);
    o.wheel_rear_right.multiplyMatrices(k, this.pivots.wheel_rear_right).multiply(this.spin);
    this.meshes.forEach((mesh, mi) => {
      const ids = this.ids[mi][i];
      PIECES.forEach((piece, pi) => {
        if (ids[pi] >= 0) mesh.setMatrixAt(ids[pi], o[piece]);
      });
    });
  }
}

/**
 * Loads keke.glb and batches it: one BatchedMesh per kind of surface, holding each piece's geometry once (the
 * stickers once per sticker set) and an instance of it for every keke. Null if the model won't load.
 */
async function loadView(spots: readonly KekeSpot[]): Promise<KekeView | null> {
  let root: THREE.Object3D;
  try {
    root = (await createGLTFLoader().loadAsync(KEKE_URL)).scene;
  } catch (err) {
    console.warn('keke model failed to load', err);
    return null;
  }
  root.updateMatrixWorld(true);
  const pivots = Object.fromEntries(PIECES.map((p) => [p, new THREE.Matrix4()])) as Record<Piece, THREE.Matrix4>;
  // geometry by kind, then by piece (the stickers by piece and sticker set: "frame#2")
  const parts = new Map<Kind, Map<string, THREE.BufferGeometry[]>>();
  const local = new THREE.Matrix4();
  const variants = new Set(spots.map((s) => s.variant % KEKE_STICKERS.length));
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const kind = KIND[mat.name];
    if (!kind) {
      console.warn(`keke: no surface kind for material "${mat.name}"`);
      return;
    }
    const node = topNode(mesh, root);
    const piece = pieceOf(node.name);
    // the frame's parts in the keke's frame; a moving piece's about its own pivot
    if (piece === 'frame') local.copy(mesh.matrixWorld);
    else {
      pivots[piece].copy(node.matrixWorld);
      local.copy(node.matrixWorld).invert().multiply(mesh.matrixWorld);
    }
    const src = mesh.geometry;
    const make = (extra: (g: THREE.BufferGeometry) => void) => {
      const g = new THREE.BufferGeometry();
      g.setIndex(src.index!.clone());
      g.setAttribute('position', src.getAttribute('position').clone());
      g.setAttribute('normal', src.getAttribute('normal').clone());
      extra(g);
      return g.applyMatrix4(local);
    };
    const byPiece = parts.get(kind) ?? parts.set(kind, new Map()).get(kind)!;
    const add = (key: string, g: THREE.BufferGeometry) => (byPiece.get(key) ?? byPiece.set(key, []).get(key)!).push(g);
    if (kind === 'sticker') {
      for (const v of variants) add(`${piece}#${v}`, make((g) => g.setAttribute('uv', stickerUVs(src.getAttribute('uv'), node.name, v))));
    } else if (kind === 'paint') {
      add(piece, make(() => {})); // each keke's own paint, per instance
    } else {
      add(piece, make((g) => g.setAttribute('color', solidColor(src.getAttribute('position').count, mat.color))));
    }
  });

  const mats = kekeMaterials();
  const meshes: THREE.BatchedMesh[] = [];
  const ids: number[][][] = [];
  const paint = new THREE.Color();
  for (const [kind, byPiece] of parts) {
    const merged = new Map<string, THREE.BufferGeometry>();
    for (const [key, list] of byPiece) {
      const g = mergeGeometries(list);
      for (const x of list) x.dispose();
      if (g) merged.set(key, g);
    }
    let verts = 0;
    let index = 0;
    for (const g of merged.values()) {
      verts += g.getAttribute('position').count;
      index += g.index!.count;
    }
    const perKeke = PIECES.filter((p) => merged.has(p) || [...variants].some((v) => merged.has(`${p}#${v}`))).length;
    const mesh = new THREE.BatchedMesh(spots.length * perKeke, verts, index, mats[kind]);
    mesh.name = `kekes ${kind}`;
    mesh.sortObjects = false; // a few dozen parts: sorting them costs more than it saves
    mesh.frustumCulled = false; // the kekes move, so the batch's bounds would go stale; each part is culled itself
    if (kind === 'glass' || kind === 'sticker') mesh.renderOrder = 2;
    const geometryOf = new Map<string, number>();
    for (const [key, g] of merged) geometryOf.set(key, mesh.addGeometry(g));
    const kindIds = spots.map((s) =>
      PIECES.map((p) => {
        const g = geometryOf.get(p) ?? geometryOf.get(`${p}#${s.variant % KEKE_STICKERS.length}`);
        if (g === undefined) return -1;
        const id = mesh.addInstance(g);
        if (kind === 'paint') mesh.setColorAt(id, paint.setHex(s.color));
        return id;
      }),
    );
    meshes.push(mesh);
    ids.push(kindIds);
  }
  return new KekeView(meshes, ids, pivots);
}

/** The glTF node a mesh belongs to (GLTFLoader makes a group of meshes for a node with several materials). */
function topNode(o: THREE.Object3D, root: THREE.Object3D): THREE.Object3D {
  while (o.parent && o.parent !== root) o = o.parent;
  return o;
}

function solidColor(count: number, c: THREE.Color): THREE.BufferAttribute {
  const a = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) c.toArray(a, i * 3);
  return new THREE.BufferAttribute(a, 3);
}

// --- the stickers' canvas ------------------------------------------------------------------------------------------
// One row of cells per sticker set: the slogan, the windscreen word and the plate, each cell the shape of its quad
// in keke.glb (build_keke.py STICKERS), so the letters aren't stretched.
const ATLAS = 1024;
const CELL = {
  sticker_rear: { x: 0, y: 0, w: 1024, h: 95, field: 'rear', ink: '#f4f1e8' }, // 1.08 x 0.10 m
  sticker_plate: { x: 0, y: 104, w: 316, h: 102, field: 'plate', ink: '#141414' }, // 0.34 x 0.11 m
  sticker_band: { x: 332, y: 104, w: 692, h: 56, field: 'band', ink: '#f4f1e8' }, // 0.80 x 0.065 m
} as const;
/** Each set's row; the cells fill 206 px of it, and the gaps keep the mipmaps from bleeding into the next set. */
const ROW = 256;

function stickerUVs(src: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, node: string, variant: number): THREE.BufferAttribute {
  const cell = CELL[node as keyof typeof CELL];
  const top = (variant % KEKE_STICKERS.length) * ROW + (cell?.y ?? 0);
  const out = new Float32Array(src.count * 2);
  for (let i = 0; i < src.count; i++) {
    // glTF's v runs down from the top of the quad (Blender's v, flipped by the exporter), like the canvas rows; the
    // canvas texture's v runs up (flipY)
    out[i * 2] = ((cell?.x ?? 0) + src.getX(i) * (cell?.w ?? 0)) / ATLAS;
    out[i * 2 + 1] = 1 - (top + src.getY(i) * (cell?.h ?? 0)) / ATLAS;
  }
  return new THREE.BufferAttribute(out, 2);
}

function stickerAtlas(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  const ctx = canvas.getContext('2d')!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  KEKE_STICKERS.forEach((words, k) => {
    for (const cell of Object.values(CELL)) {
      const text = words[cell.field];
      const size = cell.h * 0.74;
      ctx.font = `900 ${size}px "Arial Black", Arial, Helvetica, sans-serif`;
      const fit = Math.min(1, (cell.w * 0.94) / ctx.measureText(text).width);
      ctx.save();
      ctx.translate(cell.x + cell.w / 2, k * ROW + cell.y + cell.h / 2 + size * 0.04);
      ctx.scale(fit, 1); // long slogans get narrower letters, as a sign-writer would paint them
      ctx.fillStyle = cell.ink;
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
  });
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Like the cars' (cars.ts): the same painted-sky reflection, so chrome and gloss read as shiny with no environment
 * map on the scene. Colours come per vertex (each part's Blender colour), the paint per keke (BatchedMesh colours).
 */
let materials: Record<Kind, THREE.Material> | null = null;

function kekeMaterials(): Record<Kind, THREE.Material> {
  if (materials) return materials;
  const envMap = skyReflection();
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ envMap, ...p });
  // Stage 1: the GLB already carries the mirrors, lamps and rexine seats (keke.test.ts guards them). Refine how
  // those surfaces answer the light rather than add duplicate geometry: painted steel is not a mirror, rubber and
  // plastic are matte, and the windows are tinted glass you can see the seats through, not black panels.
  materials = {
    paint: std({ roughness: 0.4, metalness: 0.12, envMapIntensity: 0.8 }),
    matte: std({ vertexColors: true, roughness: 0.86, metalness: 0, envMapIntensity: 0.16 }),
    metal: std({ vertexColors: true, roughness: 0.3, metalness: 0.85, envMapIntensity: 0.95 }),
    lamp: std({ vertexColors: true, roughness: 0.12, metalness: 0, envMapIntensity: 1.1 }),
    glass: std({ color: 0x44565b, roughness: 0.13, metalness: 0, envMapIntensity: 1.3, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide }),
    sticker: std({
      map: stickerAtlas(),
      roughness: 0.5,
      envMapIntensity: 0.3,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  };
  return materials;
}

/** A keke's own frame in the world: leant by its roll and pitch, turned by its yaw, on the road (seating.ts onCarrier3). */
function carrierMatrix(out: THREE.Matrix4, s: Carrier, euler = new THREE.Euler()): THREE.Matrix4 {
  out.makeRotationFromEuler(euler.set(-(s.pitch ?? 0), s.yaw, s.roll ?? 0, 'YXZ'));
  return out.setPosition(s.x, s.y ?? 0, s.z);
}

// --- the lamps ---------------------------------------------------------------------------------------------------
// A keke's 35 W headlamp lights the road a dozen metres ahead, a pool widening as it goes; it and the tail lamps glow.
// None of it is a three.js light (each one would cost every pixel of the town, every frame, on the HD 520): the pool
// is a soft patch added onto the road, the glows soft discs added over the lenses. Instanced, so all the kekes' are
// two draw calls, and those only while some keke has its lamps on.

/** The pool of headlight on the road [guess]: how wide, where it starts ahead of the middle, how long, how bright. */
const POOL = { width: 4.6, from: 1.2, length: 13, color: new THREE.Color(1.0, 0.85, 0.6).multiplyScalar(0.5) };
const GLOW = {
  head: { size: 0.55, color: new THREE.Color(1.0, 0.93, 0.78) },
  tail: { size: 0.34, color: new THREE.Color(1.0, 0.07, 0.03) },
};

class KekeLights {
  readonly pools: THREE.InstancedMesh;
  /** Three per keke: the headlamp's, then the left and right tail lamps'. */
  readonly glows: THREE.InstancedMesh;
  private readonly level: number[];
  private readonly k = new THREE.Matrix4();
  private readonly m = new THREE.Matrix4();
  private readonly t = new THREE.Matrix4();
  private readonly c = new THREE.Color();
  private readonly size = new THREE.Vector3();
  private readonly off = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(n: number) {
    this.level = new Array(n).fill(0);
    const additive = (map: THREE.Texture, offset: number) =>
      new THREE.MeshBasicMaterial({
        map,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false, // fog would add its own colour to added light
        side: THREE.DoubleSide,
        polygonOffset: offset !== 0,
        polygonOffsetFactor: offset,
        polygonOffsetUnits: offset,
      });
    const pool = new THREE.PlaneGeometry(POOL.width, POOL.length).rotateX(-Math.PI / 2).translate(0, 0, POOL.from + POOL.length / 2);
    this.pools = new THREE.InstancedMesh(pool, additive(poolTexture(), -3), n);
    this.pools.name = 'keke headlight pools';
    this.glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), additive(glowTexture(), 0), n * 3);
    this.glows.name = 'keke lamp glows';
    for (const mesh of [this.pools, this.glows]) {
      mesh.frustumCulled = false; // they move with the kekes
      mesh.renderOrder = 3;
      mesh.visible = false;
      for (let j = 0; j < mesh.count; j++) {
        mesh.setMatrixAt(j, this.off);
        mesh.setColorAt(j, this.c.setRGB(0, 0, 0));
      }
    }
  }

  /** Keke i's lamps at `level` (0 off) and `brake` (1 when braking, day or night). */
  place(i: number, s: Carrier, level: number, brake = 0): void {
    const tailLevel = Math.max(level, brake);
    const was = this.level[i];
    this.level[i] = Math.max(level, tailLevel);
    if (this.level[i] <= 0 && was <= 0) return;
    const headOn = level > 0;
    const tailOn = tailLevel > 0;
    // the pool lies on the road ahead, turned only with the keke (it doesn't lean)
    this.m.makeRotationY(s.yaw).setPosition(s.x, Math.max(s.y ?? 0, LAYER.lines) + 0.012, s.z);
    this.pools.setMatrixAt(i, headOn ? this.m : this.off);
    this.pools.setColorAt(i, this.c.copy(POOL.color).multiplyScalar(level));
    // the glows over the lenses: the headlamp's facing forward, the tail lamps' back
    const k = carrierMatrix(this.k, s);
    const { head, tail } = KEKE.lamps;
    const disc = (j: number, x: number, y: number, z: number, back: boolean, on: boolean, amt: number, g: { size: number; color: THREE.Color }) => {
      this.t.makeRotationY(back ? Math.PI : 0).scale(this.size.setScalar(g.size)).setPosition(x, y, z);
      this.glows.setMatrixAt(j, on ? this.m.multiplyMatrices(k, this.t) : this.off);
      this.glows.setColorAt(j, this.c.copy(g.color).multiplyScalar(amt));
    };
    disc(i * 3, head.x, head.y, head.z + 0.01, false, headOn, level, GLOW.head);
    disc(i * 3 + 1, tail.x, tail.y, tail.z - 0.01, true, tailOn, tailLevel, GLOW.tail);
    disc(i * 3 + 2, -tail.x, tail.y, tail.z - 0.01, true, tailOn, tailLevel, GLOW.tail);
    for (const mesh of [this.pools, this.glows]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
      mesh.visible = this.level.some((l) => l > 0);
    }
  }
}

/**
 * The headlight's pool on the road, as seen from above: brightest just ahead of the keke and dimming with distance,
 * spreading wider as it goes, soft at its sides. The canvas's top row is the near end.
 */
function poolTexture(): THREE.Texture {
  const W = 64;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const a = y / (H - 1); // 0 at the keke, 1 at the far end
    const along = Math.min(1, a / 0.06) * (1 - a) ** 1.7;
    const spread = 0.22 + 0.78 * Math.sqrt(a); // the beam's half-width, as a share of the patch's
    for (let x = 0; x < W; x++) {
      const across = (x / (W - 1)) * 2 - 1;
      const v = along * Math.exp(-2.6 * (across / spread) ** 2);
      const o = (y * W + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.round(255 * v);
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A soft round glow: bright in the middle, gone at the edge. */
function glowTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A keke's ground shadow: under it, on the road (a little over the road lines, so it isn't lost under them). */
function shadowMatrix(m: THREE.Matrix4, s: Carrier): THREE.Matrix4 {
  return m.makeRotationY(s.yaw).setPosition(s.x, Math.max(s.y ?? 0, LAYER.lines) + 0.004, s.z);
}

/**
 * Soft dark patches on the ground under each keke. The renderer draws no shadows on the integrated GPU, and without
 * them a vehicle seems to hover over the road.
 */
function contactShadows(spots: readonly KekeSpot[]): THREE.InstancedMesh {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(1, 2);
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.62)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.42)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const plane = new THREE.PlaneGeometry(KEKE.width + 0.35, KEKE.length + 0.5).rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(plane, material, spots.length);
  const m = new THREE.Matrix4();
  spots.forEach((s, i) => mesh.setMatrixAt(i, shadowMatrix(m, s)));
  mesh.name = 'keke shadows';
  mesh.renderOrder = 1;
  mesh.frustumCulled = false; // they move with the kekes
  return mesh;
}
