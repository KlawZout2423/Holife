// Two staff saloons that drive a lunch run on the same road graph the crowd walks (routine.ts' "staff" role).
// They are scenery with an owner, not drivable: routineGame.ts puts the staff body in the car while it moves and
// seats him at the destination on arrival. One merged mesh per car keeps the extra draw calls at two.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { findPath, nearestNode, type Mover, type WalkGraph } from '../crowd.ts';
import { carParts, PARTS, type Part } from './cars.ts';
import { registerStage1Material } from './stage1Materials.ts';

export type StaffCarState = 'at-office' | 'to-lunch' | 'at-lunch' | 'to-office';

/** A stop on the road, named after the place on the minimap it stands outside. */
export interface StaffCarStop {
  name: string;
  x: number;
  z: number;
}

export interface StaffCarPlan {
  name: string;
  color: number;
  office: StaffCarStop;
  lunch: StaffCarStop;
}

export interface StaffCarMotion {
  plan: StaffCarPlan;
  state: StaffCarState;
  /** Road nodes from the office to the lunch stop, both ends included. */
  route: readonly { x: number; z: number }[];
  /** Which point of `route` is next (increasing to lunch, decreasing back to the office). */
  leg: number;
  x: number;
  z: number;
  yaw: number;
  /** m/s while driving, 0 when parked. */
  speed: number;
}

/** Game hours: leave after the morning office stretch, wait through lunch, then return before closing. */
export const STAFF_CAR_TIMES = {
  depart: 12.5,
  return: 14,
  home: 17,
  speed: 12, // m/s, with the same unhurried pace as the other traffic
} as const;

/**
 * Both runs start at a named office and end at a food stop already on the map. The coordinates are points on the
 * road graph, so nearestNode() lands exactly on them; neither run crosses the Automobile Department or taxi rank.
 */
export const STAFF_CARS: readonly StaffCarPlan[] = [
  {
    name: 'Student Loan Office car',
    color: 0x2f567d,
    office: { name: 'Student Loan Office', x: 59.1, z: -123.3 },
    lunch: { name: "Mummy's Kitchen", x: 114.2, z: -380.0 },
  },
  {
    name: 'Zenith Bank car',
    color: 0x7a4040,
    office: { name: 'Zenith Bank', x: 69.5, z: -69.6 },
    lunch: { name: 'Discussion Area', x: 105.4, z: -153.1 },
  },
];

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
/** The car's front is local +z, so a heading towards (dx, dz) is atan2(dx, dz). */
const heading = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.atan2(b.x - a.x, b.z - a.z);
const hour = (h: number) => ((h % 24) + 24) % 24;

function roadRoute(g: WalkGraph, plan: StaffCarPlan): { x: number; z: number }[] {
  const from = nearestNode(g, plan.office.x, plan.office.z);
  const to = nearestNode(g, plan.lunch.x, plan.lunch.z);
  const path = findPath(g, from, to) ?? [from, to];
  const points = [plan.office, ...path.map((i) => g.nodes[i]), plan.lunch];
  return points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 0.01);
}

function initial(plan: StaffCarPlan, g: WalkGraph): StaffCarMotion {
  const route = roadRoute(g, plan);
  const yaw = route.length > 1 ? heading(route[0], route[1]) : 0;
  return { plan, state: 'at-office', route, leg: 1, x: plan.office.x, z: plan.office.z, yaw, speed: 0 };
}

/** Drive towards `m.leg`, turning at each road node; true once that end of the route is reached. */
function advance(m: StaffCarMotion, dt: number): boolean {
  const target = m.route[m.leg];
  if (!target) return true;
  const d = dist(m, target);
  m.yaw = heading(m, target);
  const step = STAFF_CAR_TIMES.speed * Math.max(0, dt);
  if (d <= step || d < 1e-6) {
    m.x = target.x;
    m.z = target.z;
    return true;
  }
  m.x += ((target.x - m.x) / d) * step;
  m.z += ((target.z - m.z) / d) * step;
  return false;
}

/** All the car's parts, tinted and merged into one geometry so two cars cost only two draw calls. */
function saloonMesh(color: number): THREE.Mesh {
  const parts = carParts('saloon');
  const paint = new THREE.Color(color);
  const paintColor = parts.paint.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < paintColor.count; i++) {
    paintColor.setXYZ(i, paintColor.getX(i) * paint.r, paintColor.getY(i) * paint.g, paintColor.getZ(i) * paint.b);
  }
  const geometries: THREE.BufferGeometry[] = PARTS.map((p: Part) => parts[p]);
  const geometry = mergeGeometries(geometries, false);
  if (!geometry) throw new Error('the staff saloon parts do not share the same attributes');
  geometry.computeBoundingSphere();
  const material = registerStage1Material(new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.38,
    metalness: 0.28,
    clearcoat: 0.8,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1,
  }));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'staff saloon';
  return mesh;
}

/**
 * The two cars and their motion. `group` is added to the scene by the caller; `movers()` is merged into the traffic
 * list passed to crowd.update so people step aside as they already do for a keke. No collision rings or seats.
 */
export class StaffCars {
  readonly group = new THREE.Group();
  readonly spots: readonly StaffCarPlan[] = STAFF_CARS;
  readonly motions: StaffCarMotion[];

  constructor(graph: WalkGraph, plans: readonly StaffCarPlan[] = STAFF_CARS) {
    this.graph = graph;
    this.group.name = 'staff cars';
    this.motions = plans.map((plan) => initial(plan, graph));
    for (const plan of plans) {
      const car = new THREE.Group();
      car.name = plan.name;
      car.add(saloonMesh(plan.color));
      this.group.add(car);
    }
    this.draw();
  }

  /** Clock-driven state, then actual driving; the hour decides when they leave and when they come back. */
  update(dt: number, hours: number): void {
    const h = hour(hours);
    for (const m of this.motions) {
      if (h < STAFF_CAR_TIMES.depart || h >= STAFF_CAR_TIMES.home) {
        Object.assign(m, initial(m.plan, this.graph), { speed: 0 });
        continue;
      }
      if (m.state === 'at-office' && h >= STAFF_CAR_TIMES.depart) {
        m.state = 'to-lunch';
        m.leg = 1;
      } else if (m.state === 'at-lunch' && h >= STAFF_CAR_TIMES.return) {
        m.state = 'to-office';
        m.leg = m.route.length - 2;
      }
      m.speed = m.state === 'to-lunch' || m.state === 'to-office' ? STAFF_CAR_TIMES.speed : 0;
      if (m.state === 'to-lunch') {
        if (advance(m, dt)) {
          m.state = 'at-lunch';
          m.leg = m.route.length - 1;
          m.speed = 0;
          if (m.route.length > 1) m.yaw = heading(m.route[m.route.length - 1], m.route[m.route.length - 2]);
        }
      } else if (m.state === 'to-office') {
        if (advance(m, dt)) {
          m.state = 'at-office';
          m.leg = 1;
          m.speed = 0;
          if (m.route.length > 1) m.yaw = heading(m.route[0], m.route[1]);
        }
      }
    }
    this.draw();
  }

  /** Only cars actually under way are traffic; a parked car isn't something to step aside for. */
  movers(): Mover[] {
    return this.motions.filter((m) => m.speed > 0.1).map((m) => ({ x: m.x, z: m.z, yaw: m.yaw, speed: m.speed }));
  }

  private draw(): void {
    this.group.children.forEach((car, i) => {
      const m = this.motions[i];
      car.position.set(m.x, 0, m.z);
      car.rotation.y = m.yaw;
    });
  }

  private readonly graph: WalkGraph;
}
