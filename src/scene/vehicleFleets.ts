// The downloaded cars in the world: where each one is, its seats and solid body, how it moves, and how it is drawn.
// One BatchedMesh per kind (r8, gt500, bus): each car's body and four wheels are five instances of five geometries,
// so all the cars cost three draw calls, plus one for all their shadows and one for all their lamps. Each kind draws
// with its GLB's own material (tools/build_vehicle_glbs.py bakes colour, roughness, metalness, normal map and clear
// coat from the full-detail model), lit by the sky photo like the other stage-1 PBR surfaces. The wheels roll
// about their own hubs; the body leans with the road and the driving. The seats use seating.ts's boarding contract,
// so F, the townspeople and the routine AI all use the same doors.
import * as THREE from 'three';
import { createGLTFLoader } from '../assets/gltfLoader.ts';
import type { Point } from '../autopilot.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { registerStage1Material } from './stage1Materials.ts';
import { CAR_KEYS, CAR_SPECS, type CarSpec } from './vehicleSpecs.ts';
import { withSeats } from './kit.ts';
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
import {
  newMotion,
  restOn,
  settled,
  stepVehicle,
  type DriveControls,
  type DriveWorld,
  type Motion,
  type Person,
} from '../driving.ts';
import type { Walls } from '../walls.ts';

export type CarKey = (typeof CAR_KEYS)[number];
/**
 * [guess] How near (m) somebody getting in or out must be to a door's outside for it to open, and how fast it swings
 * (fully open in a third of a second, as a door is pushed).
 */
const DOOR_REACH = 1.6;
const DOOR_SPEED = 3;
/** The keys, in draw order; both names are kept for callers that want the list or the plan. */
export const CAR_KEY_LIST = CAR_KEYS;
/** The drawing plan: one batched mesh per kind, whatever the number of cars. */
export function vehicleBatchKinds(): readonly CarKey[] {
  return CAR_KEYS;
}
export const VEHICLE_BATCH_KINDS = vehicleBatchKinds();

export interface VehicleSpot extends Carrier {
  key: CarKey;
  color: number;
  /** A loop of road points for AI traffic; a car without one stays parked until the player drives it. */
  route?: readonly Point[];
}

/** Somebody at a door: where they stand, and the vehicle they are actually using when it is known. */
export interface DoorPoint {
  x: number;
  z: number;
  carrier?: Carrier;
}

/** A point in a car's own frame, in the world. */
export function vehicleToWorld(s: Carrier, lx: number, lz: number): { x: number; z: number } {
  return onCarrier(s, lx, lz);
}

/**
 * A car's seats, driver first. Each has a door outside the solid body on the seat's own side (and the other side as
 * a way out), a place for the feet inside, a floor to stand on and a roof to duck under. Everyone faces its front.
 * You stand behind a car door's swing (so it opens past you, not through you) and slide in: none of these is tall
 * enough inside to stand up in. The coach is boarded through its one door, by its entrance, whichever seat you take.
 */
export function vehicleSeats(spec: CarSpec, s: VehicleSpot): VehicleSeat[] {
  const yaw = facingFront(s);
  const shell = spec.solid[0];
  const roof = (lx: number, lz: number): number | null =>
    lx > shell.minX && lx < shell.maxX && lz > shell.minZ && lz < shell.maxZ ? spec.height - 0.08 : null;
  return spec.seats.map((at, i) => {
    const sides = at.x < 0 ? [-1, 1] : [1, -1];
    const entrance = spec.doors.find((d) => d.any);
    const ways: Way[] = entrance
      ? [
        {
          door: { x: entrance.side * (spec.width / 2 + 0.45), z: (entrance.z + entrance.rear) / 2 },
          feet: { x: at.x, z: at.z + 0.3 },
          via: { x: entrance.side * 0.4, z: (entrance.z + entrance.rear) / 2 - 0.2 },
        },
      ]
      : sides.map((side) => {
        const x = side * (spec.width / 2 + 0.45);
        const door = spec.doors.find((d) => d.side === side);
        if (!door) return { door: { x, z: at.z }, feet: { x: at.x, z: at.z + 0.3 } };
        // out of the door's swing: further from its hinge than the door is long; a rear seat's spot further back
        // still (a coupé's rear seats are reached through the front doors), so each seat has its own place to stand
        const reach = door.z - door.rear + 0.15;
        const clear = door.z - Math.sqrt(Math.max(0, reach * reach - (x - door.x) ** 2));
        const z = at.z > door.rear ? clear : Math.min(at.z - 0.3, clear - 0.5);
        return { door: { x, z }, feet: { x: at.x, z: at.z + 0.3 } };
      });
    const p = onCarrier3(s, at.x, at.y, at.z);
    const boarding: Boarding = {
      carrier: s,
      at: { x: at.x, y: at.y, z: at.z },
      floor: spec.floor,
      roof,
      ways,
      body: shell,
      solid: spec.solid,
      slide: true,
      driver: i === 0,
      // the driver's hands on the wheel (the same grip as on a keke's handlebars)
      ...(i === 0 ? { grips: { left: { ...spec.grips.left }, right: { ...spec.grips.right } } } : {}),
    };
    return { x: p.x, y: p.y, z: p.z, yaw, boarding };
  });
}

/** Outlines of the solid body, as world rings [x0, z0, ...] for walls.ts. `doors` ([left, right], 0 shut to 1 open)
 *  adds the leaf of any car door that is fully open, so nobody walks through it; the coach's one door is left out
 *  because its leaf swings over the place passengers stand to get on. */
export function vehicleOutlines(spec: CarSpec, s: Carrier, doors: readonly number[] = []): number[][] {
  const rings = spec.solid.map((r) =>
    [
      [r.minX, r.minZ],
      [r.maxX, r.minZ],
      [r.maxX, r.maxZ],
      [r.minX, r.maxZ],
    ].flatMap(([x, z]) => {
      const p = vehicleToWorld(s, x, z);
      return [p.x, p.z];
    }),
  );
  for (const d of spec.doors) {
    if (d.any) continue;
    const open = doors[d.side > 0 ? 0 : 1] ?? 0;
    if (open >= DOOR_SOLID) rings.push(doorLeafRing(d, open, s));
  }
  return rings;
}

/** [guess] A car door's leaf, as a thin rectangle on the ground, when it is this far open or more. Before that it is
 *  still swinging past the stand spot by the door, and colliding it would shove the person waiting to get in. */
const DOOR_SOLID = 0.75;
const DOOR_THICK = 0.07;

/** The leaf of door `d`, swung `open` (0..1) about its hinge, in the world. */
function doorLeafRing(d: CarSpec['doors'][number], open: number, s: Carrier): number[] {
  const th = -d.side * open * d.swing;
  const rearZ = d.rear - d.z;
  const rear = [d.x + Math.sin(th) * rearZ, d.z + Math.cos(th) * rearZ];
  const [dx, dz] = [rear[0] - d.x, rear[1] - d.z];
  const len = Math.hypot(dx, dz) || 1;
  const [nx, nz] = [(dz / len) * (DOOR_THICK / 2), (-dx / len) * (DOOR_THICK / 2)];
  return [
    [d.x + nx, d.z + nz],
    [rear[0] + nx, rear[1] + nz],
    [rear[0] - nx, rear[1] - nz],
    [d.x - nx, d.z - nz],
  ].flatMap(([x, z]) => {
    const p = vehicleToWorld(s, x, z);
    return [p.x, p.z];
  });
}

/** The driver's eyes in the first-person view: over the seat, under the roof, leant with the car. */
export function driverEye(s: VehicleSpot): { x: number; y: number; z: number } {
  const at = CAR_SPECS[s.key].eye;
  return onCarrier3(s, at.x, at.y, at.z);
}

export interface VehiclePlan {
  controls: readonly (DriveControls | null)[];
  engine: readonly boolean[];
}

/**
 * Every downloaded car in the world: where each is, how it is moving, its seats and its body in the walls. Steps
 * the player's car with their controls and the others with the AI plan, then moves everything that goes with them.
 */
export class VehicleFleet {
  readonly spots: readonly VehicleSpot[];
  readonly motions: Motion[];
  /** Each car's seats, driver first. world.ts swaps in its own copies (those in WorldInfo.seats). */
  seats: Seat[][];
  /** The car somebody is in the driver's seat of, or -1. */
  driven = -1;
  /** How dark it's getting, 0 by day to 1 at night (main.ts passes dayclock.ts's). */
  darkness = 0;
  /** Each car's lamps, 0 off to 1 on: on with the engine once it's getting dark, off when it's parked. */
  readonly lamps: number[];
  /** Each car's doors, [left, right], 0 shut to 1 open: open while somebody gets in or out beside them. */
  readonly doorOpen: number[][];
  readonly group: THREE.Group;
  private readonly specs: CarSpec[];
  private walls: Walls | null = null;
  private view: VehicleView | null = null;
  private shadows: THREE.InstancedMesh | null = null;
  private lights: VehicleLights | null = null;
  private readonly matrix = new THREE.Matrix4();

  constructor(spots: readonly VehicleSpot[]) {
    this.spots = spots;
    this.specs = spots.map((s) => CAR_SPECS[s.key]);
    this.motions = spots.map((s) => newMotion(s.y ?? 0));
    this.lamps = spots.map(() => 0);
    this.doorOpen = spots.map(() => [0, 0]);
    this.seats = spots.map((s) => vehicleSeats(CAR_SPECS[s.key], s));
    this.group = new THREE.Group();
    this.group.name = 'vehicles';
    this.group.userData.vehicles = this;
    // No userData.solidRings: a car parked inside a copy of its own outline couldn't pull away. Its outline joins
    // the walls as one that moves with it (walls.setMoving).
    withSeats(this.group, this.seats.flat());
  }

  /** Joins the built world: its seats, moving outlines and the ground each car stands on. */
  join(seats: readonly Seat[], walls: Walls, ground: (x: number, z: number) => number): void {
    this.seats = this.spots.map((s) => seats.filter((seat) => boardingOf(seat)?.carrier === s));
    this.walls = walls;
    this.spots.forEach((s, i) => {
      restOn(s, this.motions[i], ground, this.specs[i]);
      this.moved(i);
    });
  }

  /** Which car a carrier is, or -1. */
  indexOf(c: Carrier | null | undefined): number {
    return c ? this.spots.indexOf(c as VehicleSpot) : -1;
  }

  /** Somebody sat in car i's driver's seat (engine on), or got out. */
  drive(i: number): void {
    if (i === this.driven) return;
    if (this.driven >= 0) this.motions[this.driven].engine = false;
    this.driven = i;
    if (i >= 0) {
      this.motions[i].engine = true;
      this.motions[i].started = 0;
    }
  }

  /** How many passengers car i carries (they slow it; the driver doesn't count). */
  passengers(i: number): number {
    return this.seats[i].filter((s) => !boardingOf(s)?.driver && taken.has(s)).length;
  }

  /** One frame: the player's car takes `controls`; the rest run the AI plan (or coast to a stop). */
  update(dt: number, controls: DriveControls | null, world: DriveWorld, people: readonly Person[] = []): void {
    this.updateAll(dt, {
      controls: this.spots.map((_, i) => (i === this.driven ? controls : null)),
      engine: this.spots.map((_, i) => i === this.driven && controls !== null),
    }, world, people);
  }

  /** One frame with separate controls and engines for every car (routineGame.ts's plan). */
  updateAll(dt: number, plan: VehiclePlan, world: DriveWorld, people: readonly Person[] = []): void {
    this.spots.forEach((_, i) => {
      this.motions[i].engine = plan.engine[i] ?? (i === this.driven ? this.motions[i].engine : false);
    });
    this.spots.forEach((s, i) => {
      const m = this.motions[i];
      const switched = this.switchLamps(i, dt);
      const still = i !== this.driven && !plan.engine[i] && settled(m) && m.rpm === 0;
      if (still && !switched) return;
      const controls = plan.controls[i] ?? null;
      if (!still) stepVehicle(this.specs[i], s, m, controls, world, dt, people, this.passengers(i), i === this.driven);
      this.moved(i);
    });
  }

  /**
   * Opens the doors that people are getting in or out by (at: where they are: the player while boarding, the
   * townspeople being walked into a seat), and lets the others swing shut. A car's door opens for somebody within
   * DOOR_REACH of the spot outside it; the coach's one door opens for anybody getting on or off anywhere on it.
   */
  doors(at: readonly DoorPoint[], dt: number, onDoor?: (event: 'open' | 'close', bus: boolean, spot: Carrier) => void): void {
    this.spots.forEach((s, i) => {
      const spec = this.specs[i];
      if (!spec.doors.length) return;
      let changed = false;
      for (const d of spec.doors) {
        const slot = d.side > 0 ? 0 : 1;
        const stopped = Math.abs(this.motions[i].speed) <= 0.35;
        const spot = vehicleToWorld(s, d.side * (spec.width / 2 + 0.4), (d.z + d.rear) / 2);
        const reach = d.any ? Math.max(spec.length, spec.width) / 2 + DOOR_REACH : DOOR_REACH;
        const near = d.any ? s : spot;
        const want = stopped && at.some((p) => (p.carrier === undefined || p.carrier === s) && Math.hypot(p.x - near.x, p.z - near.z) < reach) ? 1 : 0;
        const was = this.doorOpen[i][slot];
        const next = was + Math.max(-dt * DOOR_SPEED, Math.min(dt * DOOR_SPEED, want - was));
        if (next !== was) {
          this.doorOpen[i][slot] = next;
          changed = true;
          if (was === 0 && next > 0) onDoor?.('open', s.key === 'bus', s);
          else if (was > 0 && next === 0) onDoor?.('close', s.key === 'bus', s);
        }
      }
      if (changed) {
        // The leaf is part of the car's solid outline once it is open, so follow it into the walls too.
        this.walls?.setMoving(s, vehicleOutlines(spec, s, this.doorOpen[i]));
        this.view?.place(i, s, this.motions[i], this.doorOpen[i]);
      }
    });
  }

  /** Car i's lamps fade on with its engine at dusk, and off at dawn, as the kekes' do. True if they changed. */
  private switchLamps(i: number, dt: number): boolean {
    const was = this.lamps[i];
    const on = this.motions[i].engine && this.darkness >= (was > 0 ? 0.25 : 0.35) ? 1 : 0;
    if (on === was) return false;
    this.lamps[i] = Math.max(0, Math.min(1, was + Math.sign(on - was) * dt * 5));
    return true;
  }

  /** After car i has moved: its outline, seats, wheels, lamps and shadow follow. */
  moved(i: number): void {
    const s = this.spots[i];
    const m = this.motions[i];
    this.walls?.setMoving(s, vehicleOutlines(this.specs[i], s, this.doorOpen[i]));
    for (const seat of this.seats[i]) followCarrier(seat);
    this.view?.place(i, s, m, this.doorOpen[i]);
    this.lights?.place(i, s, this.lamps[i] * (0.55 + 0.45 * this.darkness), m.braking ? 1 : 0);
    if (this.shadows) {
      this.shadows.setMatrixAt(i, shadowMatrix(this.matrix, s, this.specs[i]));
      this.shadows.instanceMatrix.needsUpdate = true;
      this.shadows.computeBoundingSphere();
    }
  }

  /** Draws the cars: shadows and lamps now, the models when they load. Browser only. */
  show(): void {
    if (!this.spots.length) return;
    this.shadows = contactShadows(this.spots);
    this.group.add(this.shadows);
    this.lights = new VehicleLights(this.spots);
    this.group.add(this.lights.mesh);
    void loadView(this.spots).then((view) => {
      if (!view) return;
      this.view = view;
      for (const mesh of view.meshes) if (mesh) this.group.add(mesh);
      this.spots.forEach((s, i) => view.place(i, s, this.motions[i], this.doorOpen[i]));
    });
  }
}

/** Parks the cars. Seats exist at once (world.ts reads them); models stream in afterwards. */
export function buildVehicleFleet(scene: THREE.Scene, spots: readonly VehicleSpot[]): VehicleFleet {
  const fleet = new VehicleFleet(spots.map((s) => ({ ...s })));
  scene.add(fleet.group);
  if (typeof document !== 'undefined') fleet.show();
  return fleet;
}

/** The cars in a built scene (buildVehicleFleet), or null if it has none. */
export function vehiclesIn(scene: THREE.Object3D): VehicleFleet | null {
  return (scene.getObjectByName('vehicles')?.userData.vehicles as VehicleFleet | undefined) ?? null;
}

// --- drawing ------------------------------------------------------------------------------------------------------

/** The parts of a car that move apart: the shell, each wheel rolling about its own centre, each door on its hinge. */
const PIECES = ['body', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'door_l', 'door_r'] as const;
type Piece = (typeof PIECES)[number];

/** The glTF node at the top of a mesh's chain, under the loaded scene root. */
function topNode(mesh: THREE.Object3D, root: THREE.Object3D): THREE.Object3D {
  let node = mesh;
  while (node.parent && node.parent !== root) node = node.parent;
  return node;
}

/** The batched meshes (one per kind, null where there are no cars of that kind) and which instance is which part. */
class VehicleView {
  readonly meshes: (THREE.BatchedMesh | null)[];
  /** For each kind, car (in that kind) and piece: the instance in that kind's batch. */
  private readonly ids: number[][][];
  private readonly kindOf: number[];
  private readonly indexOf: number[];
  private readonly pivots: Record<CarKey, THREE.Matrix4[]>;
  private readonly m = new THREE.Matrix4();
  private readonly spin = new THREE.Matrix4();
  private readonly swing = new THREE.Matrix4();
  private readonly out = new THREE.Matrix4();

  constructor(
    meshes: (THREE.BatchedMesh | null)[],
    ids: number[][][],
    kindOf: number[],
    indexOf: number[],
    pivots: Record<CarKey, THREE.Matrix4[]>,
  ) {
    this.meshes = meshes;
    this.ids = ids;
    this.kindOf = kindOf;
    this.indexOf = indexOf;
    this.pivots = pivots;
  }

  /** Puts car i's shell, wheels and doors where they are now (doors: [left, right], 0 shut to 1 open). */
  place(i: number, s: VehicleSpot, motion: Motion, doors: readonly number[] = [0, 0]): void {
    const ki = this.kindOf[i];
    const mesh = this.meshes[ki];
    if (!mesh) return;
    const ci = this.indexOf[i];
    const k = carrierMatrix(this.m, s);
    this.spin.makeRotationX(motion.spin);
    const spec = CAR_SPECS[s.key];
    PIECES.forEach((piece, pi) => {
      const id = this.ids[ki]?.[ci]?.[pi];
      if (id === undefined || id < 0) return;
      this.out.copy(k);
      if (pi > 0) this.out.multiply(this.pivots[s.key][pi - 1]);
      if (piece.startsWith('wheel')) this.out.multiply(this.spin);
      else if (piece !== 'body') {
        // a left door's back edge swings out to +x: about the vertical by minus its angle (the right door, plus)
        const side = piece === 'door_l' ? 1 : -1;
        const door = spec.doors.find((d) => d.side === side);
        this.out.multiply(this.swing.makeRotationY(-side * (doors[side > 0 ? 0 : 1] ?? 0) * (door?.swing ?? 1)));
      }
      mesh.setMatrixAt(id, this.out);
    });
    // A moving car needs a fresh bound or three.js would cull it at yesterday's position.
    mesh.computeBoundingSphere();
  }
}

/**
 * Adds every triangle of `g` again wound the other way, so a one-sided material draws it from either side too. Used
 * only for the coach's door leaf, which is a single skin the player sees from the inside while getting on.
 */
export function withBackface(g: THREE.BufferGeometry): void {
  if (!g.getIndex()) g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
  const src = Array.from(g.getIndex()!.array);
  const out = src.slice();
  for (let i = 0; i + 2 < src.length; i += 3) out.push(src[i], src[i + 2], src[i + 1]);
  g.setIndex(out);
}

/** Loads the three GLBs and batches each kind: one mesh per kind, body and four wheels per car. */
async function loadView(spots: readonly VehicleSpot[]): Promise<VehicleView | null> {
  const models = await Promise.all(
    CAR_KEY_LIST.map((key) => createGLTFLoader().loadAsync(CAR_SPECS[key].model).then((g) => g.scene).catch(() => null)),
  );
  if (models.every((m) => !m)) {
    console.warn('vehicle models failed to load');
    return null;
  }
  const meshes: (THREE.BatchedMesh | null)[] = [];
  const ids: number[][][] = [];
  const kindOf = spots.map((s) => CAR_KEY_LIST.indexOf(s.key));
  const indexOf = new Array<number>(spots.length).fill(0);
  const seen = new Map<CarKey, number>();
  spots.forEach((s, i) => {
    const n = seen.get(s.key) ?? 0;
    indexOf[i] = n;
    seen.set(s.key, n + 1);
  });
  const pivots = Object.fromEntries(
    CAR_KEY_LIST.map((key) => [key, PIECES.slice(1).map(() => new THREE.Matrix4())]),
  ) as Record<CarKey, THREE.Matrix4[]>;
  CAR_KEY_LIST.forEach((key, kind) => {
    const root = models[kind];
    const cars = spots.map((s, i) => ({ s, i })).filter(({ s }) => s.key === key);
    if (!root || !cars.length) {
      ids.push([]);
      meshes.push(null);
      return;
    }
    root.updateMatrixWorld(true);
    const geoms = new Map<Piece, THREE.BufferGeometry>();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const node = topNode(mesh, root);
      const piece = PIECES.find((p) => p === node.name);
      if (!piece) return;
      const src = mesh.geometry;
      const g = new THREE.BufferGeometry();
      if (src.index) g.setIndex(src.index.clone());
      for (const name of ['position', 'normal', 'color', 'uv']) {
        const attr = src.getAttribute(name);
        if (attr) g.setAttribute(name, attr.clone());
      }
      if (piece === 'body') g.applyMatrix4(mesh.matrixWorld);
      else {
        const p = PIECES.indexOf(piece) - 1;
        pivots[key][p].copy(node.matrixWorld);
        g.applyMatrix4(node.matrixWorld.clone().invert().multiply(mesh.matrixWorld));
      }
      // The coach's door is one skin seen from both sides as it swings open; with a one-sided material its far face
      // is culled and the door looks transparent from inside. Add the same triangles wound the other way.
      if (key === 'bus' && piece === 'door_r') withBackface(g);
      const had = geoms.get(piece);
      geoms.set(piece, had ? mergeGeometries([had, g])! : g);
    });
    const pieces = PIECES.filter((p) => geoms.has(p));
    let verts = 0;
    let index = 0;
    for (const g of geoms.values()) {
      verts += g.getAttribute('position').count;
      index += g.index?.count ?? g.getAttribute('position').count;
    }
    const mesh = new THREE.BatchedMesh(cars.length * pieces.length, verts, index, carMaterial(root));
    mesh.name = `vehicles ${key}`;
    mesh.sortObjects = false;
    const geometryOf = new Map(pieces.map((p) => [p, mesh.addGeometry(geoms.get(p)!)]));
    // one id per piece in PIECES order (-1 where this kind has no such piece: the coach has one door)
    ids.push(cars.map(() => PIECES.map((p) => (geometryOf.has(p) ? mesh.addInstance(geometryOf.get(p)!) : -1))));
    mesh.computeBoundingSphere(); // one bound per kind; the renderer skips a whole car that is off-screen
    meshes.push(mesh);
  });
  return new VehicleView(meshes, ids, kindOf, indexOf, pivots);
}

/**
 * A car kind's own material from its GLB: baked colour, occlusion/roughness/metalness, normal map and, for the
 * paint and glass, a clear coat (GLTFLoader makes that a MeshPhysicalMaterial). It reflects the sky photo.
 */
function carMaterial(root: THREE.Object3D): THREE.MeshStandardMaterial {
  let found: THREE.MeshStandardMaterial | null = null;
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!found && m?.isMeshStandardMaterial) found = m;
  });
  const m: THREE.MeshStandardMaterial = found ?? new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 0.5 });
  for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap]) if (t) t.anisotropy = 4;
  m.vertexColors = false;
  m.envMapIntensity = 1;
  return registerStage1Material(m);
}

/** A car's frame in the world: rolled, pitched, turned, on the road (the same Euler as three.js YXZ). */
function carrierMatrix(out: THREE.Matrix4, s: Carrier): THREE.Matrix4 {
  out.makeRotationFromEuler(new THREE.Euler(-(s.pitch ?? 0), s.yaw, s.roll ?? 0, 'YXZ'));
  return out.setPosition(s.x, s.y ?? 0, s.z);
}

// --- lamps and shadows ---------------------------------------------------------------------------------------------

/** Small glowing lenses at each lamp, all in one instanced draw call: warm in front, red behind, brighter at night. */
class VehicleLights {
  readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly spots: readonly VehicleSpot[];

  constructor(spots: readonly VehicleSpot[]) {
    const n = spots.reduce((total, s) => total + CAR_SPECS[s.key].lamps.front.length + CAR_SPECS[s.key].lamps.rear.length, 0);
    this.mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.16, 0.1, 0.05),
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }),
      n,
    );
    this.mesh.name = 'vehicle lamps';
    this.spots = spots;
    spots.forEach((_, i) => this.place(i, spots[i], 0));
  }

  /** Puts car i's front and rear lenses where the car is now. */
  place(i: number, s: VehicleSpot, brightness: number, brake = 0): void {
    const spec = CAR_SPECS[s.key];
    const before = this.spots.slice(0, i).reduce((total, spot) => {
      const p = CAR_SPECS[spot.key].lamps;
      return total + p.front.length + p.rear.length;
    }, 0);
    let at = before;
    for (const [points, rgb, amt] of [
      [spec.lamps.front, 0xfff0c0, brightness],
      [spec.lamps.rear, brake > 0 ? 0xff1a1a : 0xff3030, Math.max(brightness, brake)],
    ] as const) {
      for (const lamp of points) {
        const p = onCarrier3(s, lamp.x, lamp.y, lamp.z);
        this.dummy.position.set(p.x, p.y, p.z);
        this.dummy.rotation.set(0, s.yaw, 0);
        this.dummy.scale.setScalar(amt > 0.02 ? 1 : 0); // by day the lamp lenses in the model are enough unless braking
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(at, this.dummy.matrix);
        this.color.setHex(rgb).multiplyScalar(0.35 + 0.65 * amt);
        this.mesh.setColorAt(at, this.color);
        at++;
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.computeBoundingSphere();
  }
}

/** Soft patches under the cars; the renderer draws no shadows on the integrated GPU. */
function contactShadows(spots: readonly VehicleSpot[]): THREE.InstancedMesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 3, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.3)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    spots.length,
  );
  const m = new THREE.Matrix4();
  spots.forEach((s, i) => mesh.setMatrixAt(i, shadowMatrix(m, s, CAR_SPECS[s.key])));
  mesh.name = 'vehicle shadows';
  mesh.renderOrder = 1;
  mesh.computeBoundingSphere();
  return mesh;
}

function shadowMatrix(out: THREE.Matrix4, s: Carrier, spec: CarSpec): THREE.Matrix4 {
  out.makeRotationY(s.yaw);
  out.scale(new THREE.Vector3(spec.width + 0.4, 1, spec.length + 0.5));
  return out.setPosition(s.x, (s.y ?? 0) + 0.03, s.z);
}
