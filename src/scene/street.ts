// Street life round Poly Road (Prototype 006, "More of Ho"): the vendors (market.ts), the walls round people's
// houses (compounds.ts), and the street itself: open concrete gutters along the road with slab crossings in
// front of every stall and shop, and concrete electricity poles with sagging wires and drops to the houses.
// [osm] the roads and houses; [guess] everything else (see STREET in layout.ts).
import * as THREE from 'three';
import { collidersFromScene } from '../colliders.ts';
import type { Rect } from '../collision.ts';
import { distanceToRing, pointInRing, type Ring } from '../walls.ts';
import { roadCentreX } from './approach.ts';
import { buildCompounds, planCompounds, type Compound } from './compounds.ts';
import type { Footprint } from './footprints.ts';
import { osmRoadLines, roadDistance, type RoadLine } from './grounds.ts';
import { blockers, lambert, LAYER, roadStrip, withSeats, type BoxSpec } from './kit.ts';
import { ACCESS_HALF_WIDTH, APPROACH, STREET, type Point2 } from './layout.ts';
import { buildMarket, planMarket, ringNear, type Stall, type StreetBatches } from './market.ts';
import type { TreeSpot } from './nature.ts';
import { smoke, StaticBatch, type SmokeSpot } from './props.ts';
import { RealProps } from './realProps.ts';

/** What was decided, kept on the scene object 'street life' for the tests. */
export interface StreetPlan {
  stalls: Stall[];
  compounds: Compound[];
  poles: { x: number; z: number }[];
  smoke: SmokeSpot[];
}

export interface StreetLife {
  plan: StreetPlan;
  /** Outlines trees must keep off: compound walls, and the ground in front of their gates. */
  keepClear: Ring[];
  /** [guess] shade trees the vendors sit under, for world.ts to plant with the rest. */
  trees: TreeSpot[];
}

const CONCRETE = 0x9e998e;
const GUTTER = 0x2b2824;

const rectOf = (s: BoxSpec): Rect => ({ minX: s.x - s.w / 2, maxX: s.x + s.w / 2, minZ: s.z - s.d / 2, maxZ: s.z + s.d / 2 });

/**
 * Builds the street life round the OSM buildings already in the scene (`buildings`): vendors first (they keep
 * off the houses), then gutters and poles, then compound walls round whatever else they leave room for.
 */
export function buildStreetLife(scene: THREE.Scene, buildings: readonly Footprint[], roads: readonly RoadLine[]): StreetLife {
  // Houses, and the ground in front of every door, are kept clear of stalls and poles.
  const houses = [...buildings.map((f) => f.ring), ...buildings.flatMap((f) => (f.interior ? [f.interior.apron] : []))];
  // Everything static goes into two baked meshes (one draw call each), collision into invisible boxes.
  const b: StreetBatches = { opaque: new StaticBatch(), twoSided: new StaticBatch(), blocks: [], seats: [], props: new RealProps() };
  const wires: number[] = []; // power lines and washing lines: one draw call
  const solids = () => [...collidersFromScene(scene), ...b.blocks.map(rectOf)];
  const stalls = planMarket(houses, roads, collidersFromScene(scene));
  const fires = buildMarket(scene, stalls, b);
  const shopFronts = (scene.getObjectByName('shops')?.userData.fronts ?? []) as number[];
  buildGutters(stalls, shopFronts, b);
  const poles = planPoles(houses, solids());
  buildPoles(poles, buildings, b, wires);
  const compounds = planCompounds(buildings, roads, solids());
  const { keepClear, lines } = buildCompounds(scene, compounds, b);
  wires.push(...lines);

  scene.add(b.opaque.mesh('street', lambert({ vertexColors: true })));
  b.props.addTo(scene, 'street props'); // real models (realProps.ts), once they load
  if (!b.twoSided.empty) scene.add(b.twoSided.mesh('street awnings and roofs', lambert({ vertexColors: true, side: THREE.DoubleSide })));
  scene.add(withSeats(blockers('street blockers', b.blocks), b.seats));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  const wireMesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x262626 }));
  wireMesh.name = 'wires';
  scene.add(wireMesh);
  if (fires.length) scene.add(smoke(fires));

  const plan: StreetPlan = { stalls, compounds, poles, smoke: fires };
  const holder = new THREE.Object3D();
  holder.name = 'street life';
  holder.userData.plan = plan;
  scene.add(holder);
  // [guess] mango and neem trees shading the vendors behind the walkway outside the gate.
  const trees: TreeSpot[] = [{ x: -19, z: 12, kind: 'shade' }, { x: -20.5, z: 31, kind: 'shade' }, { x: -18, z: 47, kind: 'shade' }];
  return { plan, keepClear, trees };
}

/** Every road except Poly Road itself: where its gutters pass under a crossing road. */
function crossingRoads(): RoadLine[] {
  const a = APPROACH;
  const side = (line: Point2[]): RoadLine => ({ line, width: a.sideRoadWidth, color: 0, layer: LAYER.tarmac });
  return [side(a.gbalave), side(a.wudakeNW), side(a.wudakeS), ...osmRoadLines()];
}

/** Poly Road out to z = 200, past the walkable world, as far as anyone can see down it. */
function polyRoad(): Point2[] {
  const [p, q, r] = APPROACH.road;
  const t = (200 - q[1]) / (r[1] - q[1]);
  return [p, q, [q[0] + (r[0] - q[0]) * t, 200]];
}

/** The line `d` to the side of `points` (positive: to the side roadStrip calls its normal, -x for a road going +z), mitred. */
export function offsetLine(points: readonly Point2[], d: number): Point2[] {
  const normals = points.slice(1).map(([x1, z1], k): Point2 => {
    const [x0, z0] = points[k];
    const len = Math.hypot(x1 - x0, z1 - z0);
    return [(z0 - z1) / len, (x1 - x0) / len];
  });
  return points.map(([x, z], k): Point2 => {
    const [ax, az] = normals[Math.max(k - 1, 0)];
    const [bx, bz] = normals[Math.min(k, normals.length - 1)];
    const s = d / (1 + ax * bx + az * bz);
    return [x + (ax + bx) * s, z + (az + bz) * s];
  });
}

/** The point on a line going +z where it reaches z. */
function atZ(line: readonly Point2[], z: number): Point2 {
  for (let k = 1; k < line.length; k++) {
    const [[x0, z0], [x1, z1]] = [line[k - 1], line[k]];
    if (z <= z1 || k === line.length - 1) return [x0 + ((z - z0) / (z1 - z0)) * (x1 - x0), z];
  }
  return line[line.length - 1];
}

/** Both gutters: along the outside of the walkway from each pedestrian gate, then along Poly Road's edge. */
export function gutterLines(): Point2[][] {
  const off = APPROACH.roadWidth / 2 + STREET.drain.offset;
  const path = ACCESS_HALF_WIDTH + 2.6 + STREET.drain.offset - 0.05; // just outside the walkway beside the split carriageways
  const road = polyRoad();
  return [-1, 1].map((side) => {
    const edge = offsetLine(road, -side * off);
    return [[side * path, 3.8], [side * path, 53.4], atZ(edge, 60.5), ...edge.slice(1)] as Point2[];
  });
}

/** Splits a line into runs every 0.5 m, leaving out the stretches under crossing roads (the gutter goes into a culvert). */
function openRuns(line: readonly Point2[], roads: readonly RoadLine[]): Point2[][] {
  const runs: Point2[][] = [];
  let run: Point2[] = [];
  for (let k = 1; k < line.length; k++) {
    const [[x0, z0], [x1, z1]] = [line[k - 1], line[k]];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.5));
    for (let i = k === 1 ? 0 : 1; i <= n; i++) {
      const p: Point2 = [x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n];
      if (roadDistance(roads, p[0], p[1]) < 0.45) {
        if (run.length >= 2) runs.push(run);
        run = [];
      } else run.push(p);
    }
  }
  if (run.length >= 2) runs.push(run);
  return runs;
}

/** The gutters (channel and both kerbs) and a slab across in front of every stall and shop, into the street's batch. */
function buildGutters(stalls: readonly Stall[], shopFronts: readonly number[], b: StreetBatches): void {
  const D = STREET.drain;
  const crossing = crossingRoads();
  const lines = gutterLines();
  const flat = new THREE.Matrix4();
  for (const line of lines) {
    for (const run of openRuns(line, crossing)) {
      // The channel sits on the concrete layer, over any walkway paving it crosses (at the paving's own height the
      // two flickered, by the gate); its lips abut it on the same layer.
      b.opaque.add(roadStrip(run, D.width, LAYER.concrete), flat, GUTTER);
      const k = D.width / 2 + D.lip / 2;
      b.opaque.add(roadStrip(offsetLine(run, k), D.lip, LAYER.concrete), flat, CONCRETE);
      b.opaque.add(roadStrip(offsetLine(run, -k), D.lip, LAYER.concrete), flat, CONCRETE);
    }
  }

  // Slabs across the gutter in front of every stall and shop. [guess]
  const across = D.width + 2 * D.lip + 0.3;
  const slab = (line: readonly Point2[], z: number) => {
    const [x] = atZ(line, z);
    if (roadDistance(crossing, x, z) > 1) b.opaque.box({ x, z, w: across, d: D.slab, h: 0.07, y: 0.02 }, CONCRETE);
  };
  for (const s of stalls) slab(s.side < 0 ? lines[0] : lines[1], (s.minZ + s.maxZ) / 2);
  for (const z of shopFronts) slab(lines[0], z);
}

/** Electricity poles every STREET.poles.every metres on Poly Road's +x side, nudged off side roads, houses and stalls. */
function planPoles(houses: readonly (readonly number[])[], solids: readonly Rect[]): { x: number; z: number }[] {
  const P = STREET.poles;
  const crossing = crossingRoads();
  const out: { x: number; z: number }[] = [];
  for (let z = 62; z <= 200; z += P.every) {
    for (const dz of [0, 2, -2, 4, -4, 6, -6]) {
      const zz = z + dz;
      const x = roadCentreX(zz) + APPROACH.roadWidth / 2 + P.offset;
      const box = { minX: x - 1, maxX: x + 1, minZ: zz - 1, maxZ: zz + 1 };
      if (roadDistance(crossing, x, zz) < 0.8) continue;
      if (solids.some((s) => x > s.minX - 0.6 && x < s.maxX + 0.6 && zz > s.minZ - 0.6 && zz < s.maxZ + 0.6)) continue;
      if (houses.some((h) => ringNear(h, box, 1) && (pointInRing(x, zz, h) || distanceToRing(x, zz, h) < 0.8))) continue;
      out.push({ x, z: zz });
      break;
    }
  }
  return out;
}

/** The poles, their cross-arms, street lamps on every other one, the three wires between them, and drops to houses. */
function buildPoles(poles: readonly { x: number; z: number }[], buildings: readonly Footprint[], b: StreetBatches, wire: number[]): void {
  const P = STREET.poles;
  const shafts: BoxSpec[] = [];
  const fittings: BoxSpec[] = [];
  const top = P.height - 0.45;
  const span = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, sag: number) => {
    const at = (t: number) => [ax + (bx - ax) * t, ay + (by - ay) * t - sag * 4 * t * (1 - t), az + (bz - az) * t];
    for (let k = 0; k < 10; k++) wire.push(...at(k / 10), ...at((k + 1) / 10));
  };
  poles.forEach((p, i) => {
    shafts.push({ x: p.x, z: p.z, w: 0.26, d: 0.26, h: P.height, color: 0xb5b1a8 });
    fittings.push({ x: p.x, z: p.z, w: 1.8, d: 0.1, h: 0.1, y: top - 0.05, color: 0x6b6b6b }); // cross-arm, across the road
    for (const dx of [-0.7, 0, 0.7]) fittings.push({ x: p.x + dx, z: p.z, w: 0.08, d: 0.08, h: 0.14, y: top + 0.05, color: 0xe8e8e8 });
    if (i % 2 === 0) {
      fittings.push({ x: p.x - 1.1, z: p.z, w: 2.2, d: 0.07, h: 0.07, y: 7.2, color: 0x8a8a8a }); // lamp arm out over the road
      fittings.push({ x: p.x - 2.2, z: p.z, w: 0.55, d: 0.24, h: 0.12, y: 7.1, color: 0x5a5a5a });
    }
    const q = poles[i + 1];
    if (q) for (const dx of [-0.7, 0, 0.7]) span(p.x + dx, top + 0.15, p.z, q.x + dx, top + 0.15, q.z, P.sag);
    // Service drops to the two nearest houses in town within 22 m.
    const near = buildings
      .filter((f) => !f.campus)
      .map((f) => ({ f, ...nearestOnRing(f.ring, p.x, p.z) }))
      .filter((n) => n.d < 22)
      .sort((m, n) => m.d - n.d)
      .slice(0, 2);
    for (const n of near) span(p.x, 7.6, p.z, n.x, n.f.height - 0.25, n.z, 0.45);
  });
  for (const s of [...shafts, ...fittings]) b.opaque.box(s);
  b.blocks.push(...shafts);
}

/** The point of a ring's outline nearest (x, z), and how far it is. */
function nearestOnRing(r: readonly number[], x: number, z: number): { x: number; z: number; d: number } {
  let best = { x: r[0], z: r[1], d: Infinity };
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    const [ex, ez] = [r[j] - r[i], r[j + 1] - r[i + 1]];
    const len2 = ex * ex + ez * ez;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - r[i]) * ex + (z - r[i + 1]) * ez) / len2)) : 0;
    const [px, pz] = [r[i] + t * ex, r[i + 1] + t * ez];
    const d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { x: px, z: pz, d };
  }
  return best;
}
