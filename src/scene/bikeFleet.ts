// The downloaded Ducati XDiavel as an object in the world: its one straddled seat, narrow moving outline and four
// drawable parts. Modelled on KekeFleet and VehicleFleet: the seat has a boarding contract, so F, the crowd and the
// ride protocol all treat it like the other vehicles. It has no AI route, doors, passengers or fares; the only solid
// part is a moving outline, so a parked bike never adds a collider to the gate route. The GLB's one material and
// embedded factory livery are drawn as four InstancedMeshes — body, bars and two wheels — four draw calls for any
// number of bikes.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BIKE } from './bikeSpec.ts';
import { withSeats } from './kit.ts';
import { registerStage1Material } from './stage1Materials.ts';
import {
  newMotion,
  restOn,
  settled,
  stepMotorbike,
  type DriveControls,
  type DriveWorld,
  type Motion,
  type Person,
} from '../driving.ts';
import {
  boardingOf,
  facingFront,
  followCarrier,
  onCarrier,
  onCarrier3,
  type Boarding,
  type Carrier,
  type Seat,
  type VehicleSeat,
  type Way,
} from '../seating.ts';
import type { Walls } from '../walls.ts';

/** One parked or ridden bike. The paint is metadata only; the GLB carries the downloaded red/black XDiavel livery. */
export interface BikeSpot extends Carrier {
  color: number;
  variant: number;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** The GLB's `steer` node pivot: bars, fork and front wheel turn about this point in the bike's frame. */
const STEER: Vec3 = { x: 0, y: 0.88, z: 0.55 };
/** Wheel hubs, from the GLB nodes and the spec's axles. */
const FRONT_HUB: Vec3 = { x: 0, y: BIKE.tyre, z: BIKE.frontAxle };
const REAR_HUB: Vec3 = { x: 0, y: BIKE.tyre, z: BIKE.rearAxle };
/**
 * A straddle swing needs room for a shoulder either side: ±0.75 m from the centreline puts the rider clear of the
 * ±0.28 m body outline (player radius 0.35 m), while staying inside the 1.6 m sit reach.
 */
const DOOR_X = 0.75;

/** A point in a bike's own frame (front +z, right -x), in the world. */
export function bikeToWorld(s: Carrier, lx: number, lz: number): { x: number; z: number } {
  return onCarrier(s, lx, lz);
}

/**
 * A bike has one seat: the rider straddles it from either side, no passenger, no roof to duck under, and no low cabin
 * to slide into. The grip objects are shared with the fleet so they turn with the bars as the bike is steered.
 */
export function bikeSeats(s: BikeSpot): VehicleSeat[] {
  const yaw = facingFront(s);
  const at = BIKE.seat;
  const p = onCarrier3(s, at.x, at.y, at.z);
  const grips = { left: { ...BIKE.grips.left }, right: { ...BIKE.grips.right } };
  const ways: Way[] = [1, -1].map((side) => ({
    door: { x: side * DOOR_X, z: at.z },
    feet: { x: side * (BIKE.width / 2 - 0.195), z: at.z },
  }));
  const boarding: Boarding = {
    carrier: s,
    at: { x: at.x, y: at.y, z: at.z },
    floor: BIKE.floor,
    roof: () => null, // no cabin: the rider's head is always in the open
    slide: false,
    driver: true,
    grips,
    ways,
  };
  return [{ x: p.x, y: p.y, z: p.z, yaw, boarding }];
}

/** Where the rider's eyes are in first-person view, over the seat and leant with the bike. */
export function driverEye(s: Carrier): { x: number; y: number; z: number } {
  return onCarrier3(s, BIKE.eye.x, BIKE.eye.y, BIKE.eye.z);
}

/** The bike's narrow solid body, as world rings [x0, z0, ...] for walls.ts (a moving outline, never a static collider). */
export function bikeOutlines(s: Carrier): number[][] {
  return BIKE.solid.map((r) =>
    [
      [r.minX, r.minZ],
      [r.maxX, r.minZ],
      [r.maxX, r.maxZ],
      [r.minX, r.maxZ],
    ].flatMap(([x, z]) => {
      const p = bikeToWorld(s, x, z);
      return [p.x, p.z];
    }),
  );
}

/** A point on the bars in the bike's frame, turned `steer` radians left about the steering head (Rodrigues about +y). */
function steered(p: Vec3, steer: number): Vec3 {
  const dx = p.x - STEER.x;
  const dz = p.z - STEER.z;
  const c = Math.cos(steer);
  const s = Math.sin(steer);
  return { x: STEER.x + dx * c + dz * s, y: p.y, z: STEER.z - dx * s + dz * c };
}

/**
 * Every bike in the world: where each one is, how it's moving, its seat and its outline in the walls. Steps the ridden
 * bike from the controls (and any still rolling or rocking one as it settles), then moves everything that goes with it.
 */
export class BikeFleet {
  readonly spots: readonly BikeSpot[];
  readonly motions: Motion[];
  /** Each bike's seats. world.ts swaps in its own copies (those in WorldInfo.seats). */
  seats: Seat[][];
  /** The bike somebody is riding, or -1. */
  driven = -1;
  /** How dark it's getting, 0 by day to 1 at night (main.ts passes dayclock.ts's). */
  darkness = 0;
  /** Each bike's lamps, 0 off to 1 on: on with the engine once it's getting dark, off when it's parked. */
  readonly lamps: number[];
  readonly group: THREE.Group;
  private walls: Walls | null = null;
  private view: BikeView | null = null;
  private shown = false;
  /** The grip objects the rider's seat holds; they turn with the bars as the bike steers. */
  private readonly grips: { left: Vec3; right: Vec3 }[];

  constructor(spots: readonly BikeSpot[]) {
    this.spots = spots;
    this.motions = spots.map((s) => newMotion(s.y ?? 0));
    this.lamps = spots.map(() => 0);
    this.seats = spots.map(bikeSeats);
    this.grips = this.seats.map((list) => boardingOf(list[0])!.grips!);
    this.group = new THREE.Group();
    this.group.name = 'bikes';
    this.group.userData.bikes = this;
    // Bike outlines move with their spots: they go through walls.setMoving, never into the static solid rings.
    withSeats(this.group, this.seats.flat());
  }

  /** Joins the built world: its seats, its walls (the bike's outline moves there) and the ground under its wheels. */
  join(seats: readonly Seat[], walls: Walls, ground: (x: number, z: number) => number): void {
    this.seats = this.spots.map((s) => seats.filter((seat) => boardingOf(seat)?.carrier === s));
    this.walls = walls;
    this.spots.forEach((s, i) => {
      restOn(s, this.motions[i], ground, BIKE);
      this.moved(i);
    });
  }

  /** Which bike a carrier is (by identity), or -1. */
  indexOf(c: Carrier | null | undefined): number {
    return c ? this.spots.indexOf(c as BikeSpot) : -1;
  }

  /** Somebody sat on bike i's seat (its engine starts), or got off (i = -1: it stops). */
  drive(i: number): void {
    if (i === this.driven) return;
    if (this.driven >= 0) this.motions[this.driven].engine = false;
    this.driven = i;
    if (i >= 0) {
      this.motions[i].engine = true;
      this.motions[i].started = 0;
    }
  }

  /** One frame: the ridden bike takes the controls; any other still rolling or rocking settles with its brake on. */
  update(dt: number, controls: DriveControls | null, world: DriveWorld, people: readonly Person[] = []): void {
    this.updateAll(dt, {
      controls: this.spots.map((_, i) => (i === this.driven ? controls : null)),
      engine: this.spots.map((_, i) => i === this.driven && controls !== null),
    }, world, people);
  }

  /** One frame with separate controls and engines for every bike (the same plan shape as the cars). */
  updateAll(
    dt: number,
    plan: { controls: readonly (DriveControls | null)[]; engine: readonly boolean[] },
    world: DriveWorld,
    people: readonly Person[] = [],
  ): void {
    this.spots.forEach((_, i) => {
      this.motions[i].engine = plan.engine[i] ?? (i === this.driven ? this.motions[i].engine : false);
    });
    this.spots.forEach((_, i) => {
      const m = this.motions[i];
      const switched = this.switchLamps(i, dt);
      const still = i !== this.driven && !plan.engine[i] && settled(m) && m.rpm === 0;
      if (still && !switched) return;
      stepMotorbike(this.spots[i], m, plan.controls[i] ?? null, world, dt, people, i === this.driven);
      this.moved(i);
    });
  }

  /** Bike i's lamps towards on (engine running after dark) or off, over a fifth of a second. True if they changed. */
  private switchLamps(i: number, dt: number): boolean {
    const was = this.lamps[i];
    const on = this.motions[i].engine && this.darkness >= (was > 0 ? 0.25 : 0.35) ? 1 : 0;
    if (on === was) return false;
    this.lamps[i] = Math.max(0, Math.min(1, was + Math.sign(on - was) * dt * 5));
    return true;
  }

  /** After bike i has moved: its outline, seat, grips and drawn parts follow it. */
  moved(i: number): void {
    const s = this.spots[i];
    const m = this.motions[i];
    this.walls?.setMoving(s, bikeOutlines(s));
    const g = this.grips[i];
    Object.assign(g.left, steered(BIKE.grips.left, m.steer));
    Object.assign(g.right, steered(BIKE.grips.right, m.steer));
    for (const seat of this.seats[i] ?? []) followCarrier(seat);
    this.view?.place(i, s, m);
    if (this.view) this.view.lamps(Math.max(...this.lamps));
  }

  /** Draws the bikes: the four model parts when the GLB has loaded. Browser only; Node tests leave the group empty. */
  show(): void {
    if (typeof document === 'undefined' || this.shown || !this.spots.length) return;
    this.shown = true;
    void loadView(this.spots.length).then((view) => {
      if (!view) return;
      this.view = view;
      for (const mesh of view.meshes) this.group.add(mesh);
      this.spots.forEach((_, i) => this.moved(i));
    });
  }
}

/** Parks the bikes. Seats exist at once (world.ts reads them); the model streams in afterwards. */
export function buildBikeFleet(scene: THREE.Scene, spots: readonly BikeSpot[]): BikeFleet {
  const fleet = new BikeFleet(spots.map((s) => ({ ...s })));
  scene.add(fleet.group);
  if (typeof document !== 'undefined') fleet.show();
  return fleet;
}

/** The bikes in a built scene (buildBikeFleet), or null if it has none. */
export function bikesIn(scene: THREE.Object3D): BikeFleet | null {
  return (scene.getObjectByName('bikes')?.userData.bikes as BikeFleet | undefined) ?? null;
}

// --- the drawing --------------------------------------------------------------------------------------------------
// One instanced mesh per moving part. The GLB has one texture-backed material with the factory livery embedded, so
// there are only four draw calls. Each part's geometry stays in its own node's frame, and its instance matrix carries
// the spot, the steering turn and the wheel roll. Lamp glow lifts the lamp-corner colours in the shared body geometry:
// no extra draw call and no three.js light over the whole town.

type Piece = 'body' | 'steer' | 'wheel_front' | 'wheel_rear';
const PIECES: readonly Piece[] = ['body', 'steer', 'wheel_front', 'wheel_rear'];

class BikeView {
  readonly meshes: THREE.InstancedMesh[];
  private readonly body: THREE.BufferGeometry;
  private readonly base: Float32Array;
  private readonly positions: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  private readonly colors: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  private readonly matrix = new THREE.Matrix4();
  private readonly k = new THREE.Matrix4();
  private readonly pivot = new THREE.Matrix4();
  private readonly turn = new THREE.Matrix4();
  private readonly spin = new THREE.Matrix4();
  private readonly euler = new THREE.Euler();
  private level = -1;

  constructor(meshes: THREE.InstancedMesh[], body: THREE.BufferGeometry) {
    this.meshes = meshes;
    this.body = body;
    this.positions = body.getAttribute('position');
    this.colors = body.getAttribute('color');
    this.base = Float32Array.from((this.colors as THREE.BufferAttribute).array as Float32Array);
  }

  /** Puts bike i's four parts where it is now: body leant, bars and front wheel turned, both wheels rolled. */
  place(i: number, s: Carrier, m: Motion): void {
    carrierMatrix(this.k, s, this.euler);
    this.turn.makeRotationY(m.steer);
    this.spin.makeRotationX(m.spin);
    const [body, steer, front, rear] = this.meshes;
    body.setMatrixAt(i, this.k);
    steer.setMatrixAt(i, this.pivot.makeTranslation(STEER.x, STEER.y, STEER.z).premultiply(this.k).multiply(this.turn));
    front.setMatrixAt(i, this.pivot.makeTranslation(FRONT_HUB.x, FRONT_HUB.y, FRONT_HUB.z).premultiply(this.k).multiply(this.turn).multiply(this.spin));
    rear.setMatrixAt(i, this.pivot.makeTranslation(REAR_HUB.x, REAR_HUB.y, REAR_HUB.z).premultiply(this.k).multiply(this.spin));
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  /** Lifts the headlamp and tail-lamp corners with the lamps' fade, from the same shared geometry. */
  lamps(level: number): void {
    if (Math.abs(level - this.level) < 0.01) return;
    this.level = level;
    const p = this.positions;
    const a = this.colors as THREE.BufferAttribute;
    const radius = 0.17;
    for (let i = 0; i < a.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const head = Math.max(0, 1 - Math.hypot(x - BIKE.lamps.head.x, y - BIKE.lamps.head.y, z - BIKE.lamps.head.z) / radius);
      const tail = Math.max(0, 1 - Math.hypot(x - BIKE.lamps.tail.x, y - BIKE.lamps.tail.y, z - BIKE.lamps.tail.z) / radius);
      const glow = level * Math.max(head, tail);
      if (glow <= 0) {
        a.setXYZ(i, this.base[i * 3], this.base[i * 3 + 1], this.base[i * 3 + 2]);
        continue;
      }
      const r = 1;
      const g = head >= tail ? 0.9 : 0.06;
      const b = head >= tail ? 0.65 : 0.03;
      a.setXYZ(i,
        this.base[i * 3] * (1 - glow) + r * glow,
        this.base[i * 3 + 1] * (1 - glow) + g * glow,
        this.base[i * 3 + 2] * (1 - glow) + b * glow,
      );
    }
    a.needsUpdate = true;
    this.body.computeBoundingSphere();
  }
}

/** Loads motorbike.glb once and batches each moving node into one instanced draw. Null if the model won't load. */
async function loadView(count: number): Promise<BikeView | null> {
  let root: THREE.Object3D;
  try {
    root = (await new GLTFLoader().loadAsync(BIKE.model)).scene;
  } catch (err) {
    console.warn('bike model failed to load', err);
    return null;
  }
  root.updateMatrixWorld(true);
  const parts = new Map<Piece, THREE.BufferGeometry>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const node = topNode(mesh, root);
    const piece = PIECES.find((p) => p === node.name);
    if (!piece) {
      console.warn(`bike: no part for node "${node.name}"`);
      return;
    }
    const g = mesh.geometry.clone();
    if (!g.getAttribute('color')) g.setAttribute('color', solidColor(g.getAttribute('position').count, 0xffffff));
    parts.set(piece, g);
  });
  if (PIECES.some((p) => !parts.has(p))) {
    console.warn('bike model is missing a part', [...parts.keys()]);
    return null;
  }
  const material = bikeMaterial(root);
  const meshes = PIECES.map((piece) => {
    const mesh = new THREE.InstancedMesh(parts.get(piece)!, material, count);
    mesh.name = `bikes ${piece}`;
    mesh.frustumCulled = false; // the bikes move, so a batch bound would go stale
    return mesh;
  });
  return new BikeView(meshes, parts.get('body')!);
}

/** The glTF node a mesh belongs to (GLTFLoader makes a group per named node). */
function topNode(o: THREE.Object3D, root: THREE.Object3D): THREE.Object3D {
  while (o.parent && o.parent !== root) o = o.parent;
  return o;
}

function solidColor(count: number, c: number): THREE.BufferAttribute {
  const color = new THREE.Color(c);
  const a = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.toArray(a, i * 3);
  return new THREE.BufferAttribute(a, 3);
}

/**
 * The GLB's own finish: the factory XDiavel livery in one embedded texture, with the corner colours kept for lamp
 * glow. Like the downloaded cars, it takes the same painted sky as the Keke and cars.
 */
function bikeMaterial(root: THREE.Object3D): THREE.MeshStandardMaterial {
  let found: THREE.MeshStandardMaterial | null = null;
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!found && m?.isMeshStandardMaterial) found = m;
  });
  const m: THREE.MeshStandardMaterial = found ?? new THREE.MeshStandardMaterial({ color: 0xc81018, roughness: 0.38 });
  for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap]) if (t) t.anisotropy = 4;
  m.vertexColors = true;
  m.envMapIntensity = 1;
  m.needsUpdate = true;
  return registerStage1Material(m);
}

/** A bike's own frame in the world: leant by roll and pitch, turned by yaw, on the road (seating.ts onCarrier3). */
function carrierMatrix(out: THREE.Matrix4, s: Carrier, euler = new THREE.Euler()): THREE.Matrix4 {
  out.makeRotationFromEuler(euler.set(-(s.pitch ?? 0), s.yaw, s.roll ?? 0, 'YXZ'));
  return out.setPosition(s.x, s.y ?? 0, s.z);
}
