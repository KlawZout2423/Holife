// The town past the campus (town.ts, osmTown.ts): Mirage, down SSNIT Road behind HTU, and Mawuli School, up Sogakofe
// Road past the end of Poly Street. Every road and outline is OpenStreetMap's; these tests walk them in the world
// buildWorld() makes. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { moveWithCollision, overlapsAny } from '../src/collision.ts';
import { PLAYER_RADIUS } from '../src/player.ts';
import { distanceToRing, pointInRing } from '../src/walls.ts';
import { allRoads, roadDistance } from '../src/scene/grounds.ts';
import { APPROACH, BOUNDS, MIRAGE, TOWN, type Point2 } from '../src/scene/layout.ts';
import { OSM_ROADS } from '../src/scene/osmData.ts';
import { OSM_TOWN_AREAS, OSM_TOWN_PLACES, OSM_TOWN_ROADS } from '../src/scene/osmTown.ts';
import type { StreetPlan } from '../src/scene/street.ts';
import { LANE_MIDDLE } from '../src/scene/mawuli.ts';
import { mawuliGatePose } from '../src/scene/town.ts';

const R = PLAYER_RADIUS;
const scene = new THREE.Scene();
const world = buildWorld(scene);
scene.updateMatrixWorld(true);
const roads = allRoads();
const plan = scene.getObjectByName('street life')?.userData.plan as StreetPlan;

const names = new Set<string>();
scene.traverse((o) => { if (o.name) names.add(o.name); });

const namedMeshes = (name: string): THREE.Mesh[] => {
  const found: THREE.Mesh[] = [];
  scene.traverse((o) => { if (o.name === name && o instanceof THREE.Mesh) found.push(o); });
  assert.ok(found.length, `missing mesh: ${name}`);
  return found;
};

const blocked = (x: number, z: number) => overlapsAny(x, z, R, world.colliders) || world.walls.overlaps(x, z, R);
const inBounds = (x: number, z: number, by = 1) => x > BOUNDS.minX + by && x < BOUNDS.maxX - by && z > BOUNDS.minZ + by && z < BOUNDS.maxZ - by;

const osmLine = (id: number): Point2[] => {
  const road = [...OSM_ROADS, ...OSM_TOWN_ROADS].find((r) => r.id === id);
  assert.ok(road, `no OSM road ${id}`);
  const out: Point2[] = [];
  for (let i = 0; i < road.line.length; i += 2) out.push([road.line[i], road.line[i + 1]]);
  return out;
};

/** Points every `step` metres along a line. */
function* along(line: readonly Point2[], step: number): Generator<Point2> {
  for (let k = 1; k < line.length; k++) {
    const [[ax, az], [bx, bz]] = [line[k - 1], line[k]];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let i = 0; i < n; i++) yield [ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n];
  }
  yield line[line.length - 1];
}

/** Walks a line in short steps and fails if any step is blocked. */
function walk(line: readonly Point2[], label: string): void {
  const p = { x: line[0][0], z: line[0][1] };
  assert.ok(!blocked(p.x, p.z), `${label}: starts inside something at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
  for (const [x, z] of along(line, 0.4)) {
    const hit = moveWithCollision(p, x - p.x, z - p.z, R, world.colliders, world.bounds, world.walls);
    assert.ok(!hit, `${label}: blocked at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
  }
}

const SSNIT_END = 519777906; // SSNIT Road from the upper junction to its end
const BEHIND_CAMPUS = [1339060852, 1550585876]; // the laterite road that comes in from behind the campus
const MAWULI_WAY_IN = 270507492;

test('Mirage is the OSM bar at the end of SSNIT Road, with no made-up roundabout', () => {
  const bar = OSM_TOWN_PLACES.find((p) => p.name === 'Mirage');
  assert.ok(bar, 'OSM has the Mirage bar');
  assert.ok(Math.hypot(bar.x - MIRAGE.x, bar.z - MIRAGE.z) < 0.5, `MIRAGE is ${MIRAGE.x}, ${MIRAGE.z}; OSM says ${bar.x}, ${bar.z}`);
  const line = osmLine(SSNIT_END);
  assert.deepEqual(line[0], [...MIRAGE.upper]);
  assert.deepEqual(line[line.length - 1], [...MIRAGE.junction]);
  for (const p of [MIRAGE.upper, MIRAGE.junction]) assert.ok(roadDistance(roads, p[0], p[1]) < 0, `no road drawn at (${p})`);
  for (const gone of ['mirage roundabout tarmac', 'mirage island', 'uhas gate']) assert.ok(!names.has(gone), `${gone} is still built`);
});

test('the player can walk from behind the campus down to the end of SSNIT Road', () => {
  walk([...BEHIND_CAMPUS.flatMap(osmLine), ...osmLine(SSNIT_END)], 'the road to Mirage');
});

test('the road behind the campus to Mirage is as wide as it was graded in 2026, and nothing stands on it', () => {
  // [satellite] about 30 m of bare earth from (-616.8, -286.6) to Mirage, opening to about 45 m at the junction.
  const aside = (id: number, k: number, by: number): number[] => {
    const line = osmLine(id);
    const [[ax, az], [bx, bz]] = [line[k], line[k + 1]];
    const len = Math.hypot(bx - ax, bz - az);
    return [-1, 1].map((s) => roadDistance(roads, (ax + bx) / 2 - (s * by * (bz - az)) / len, (az + bz) / 2 + (s * by * (bx - ax)) / len));
  };
  for (const [id, k] of [[1339060852, 0], [1339060852, 1], [632083575, 0], [366523176, 14]] as const) {
    for (const d of aside(id, k, 12)) assert.ok(d < 0, `way ${id}: not graded 12 m from its middle (${d.toFixed(1)} m off the road)`);
  }
  // [satellite] the road on south-east from Mirage, about 24 m.
  for (const d of aside(632083558, 0, 10)) assert.ok(d < 0 && d > -4, `way 632083558: ${d.toFixed(1)} m off its edge, 10 m from its middle`);
  for (const d of aside(366523176, 4, 12)) assert.ok(d > 5, 'the road is still its old width before the graded stretch');
  const graded = [1339060852, 632083575].flatMap((id) => [...along(osmLine(id), 5)]);
  for (const c of plan.compounds) {
    for (let i = 0; i < c.outline.length; i += 2) {
      for (const [x, z] of graded) assert.ok(Math.hypot(c.outline[i] - x, c.outline[i + 1] - z) > 13.5, `the compound wall of house ${c.houseId} is on the road`);
    }
  }
});

test('the drinking spot at Mirage has its name, faces the road and has somewhere to sit', () => {
  const spot = plan.stalls.find((s) => s.stretch === 'mirage');
  assert.ok(spot, 'no stall at Mirage');
  assert.equal(spot.kind, 'drinking spot');
  assert.equal(spot.name, 'MIRAGE');
  const [x, z] = [(spot.minX + spot.maxX) / 2, (spot.minZ + spot.maxZ) / 2];
  assert.ok(Math.hypot(x - MIRAGE.x, z - MIRAGE.z) < 20, `${Math.hypot(x - MIRAGE.x, z - MIRAGE.z).toFixed(1)} m from the bar`);
  const front = spot.side > 0 ? spot.minX : spot.maxX;
  assert.ok(roadDistance(roads, front - spot.side * 1.2, z) < 3.5, 'its front is not on the road');
  const seats = world.seats.filter((s) => s.x > spot.minX && s.x < spot.maxX && s.z > spot.minZ && s.z < spot.maxZ);
  assert.ok(seats.length >= 4, `${seats.length} seats`);
});

test('the gate route is painted over existing paving and adds no collider', () => {
  for (const name of ['gate route arrows', 'gate route boards', 'gate route posts']) {
    for (const mesh of namedMeshes(name)) assert.equal(mesh.userData.solid, false, `${name} must not block the player`);
  }
  const arrows = new THREE.Box3().setFromObject(namedMeshes('gate route arrows')[0]);
  assert.ok(arrows.min.y > 0.13, `gate arrows are buried under the paving at y=${arrows.min.y.toFixed(3)}`);
});

test('world bounds cover Maryland Junction, Mirage and Mawuli School', () => {
  const [ex, ez] = TOWN.mawuli.entrance;
  for (const [name, x, z] of [['Maryland Junction', -527.5, -341.4], ['Mirage', MIRAGE.x, MIRAGE.z], ['Mawuli School', ex, ez]] as const) {
    assert.ok(inBounds(x, z, 0), `${name} (${x}, ${z}) is outside the walkable world`);
  }
});

test('Poly Street ends on Sogakofe Road, which runs on to Mawuli School', () => {
  const end = APPROACH.road[APPROACH.road.length - 1];
  assert.deepEqual([...end], [...TOWN.sogakofeJunction]);
  const sogakofe = osmLine(519541155);
  const near = ([x, z]: readonly [number, number]) => sogakofe.findIndex((p) => Math.hypot(p[0] - x, p[1] - z) < 0.5);
  const [from, to] = [near(TOWN.mawuli.entrance), near(TOWN.sogakofeJunction)];
  assert.ok(from >= 0 && to > from, 'the junction and the way in to Mawuli are both on Sogakofe Road');
  walk(sogakofe.slice(from, to + 1), 'Sogakofe Road from Mawuli to Poly Street');
});

test("Mawuli's gate stands across its way in, and the road runs through it", () => {
  const gate = mawuliGatePose();
  assert.ok(gate, 'the way in never crosses the outline of the grounds');
  // [photo][satellite] The portico stands about 22 m in from Sogakofe Road, its booth between the lanes in and out; the
  // drive's own line runs through the lane going in (on the right, as Ghana drives).
  const school = OSM_TOWN_AREAS.find((a) => a.id === TOWN.mawuli.id)!;
  assert.ok(pointInRing(gate.x, gate.z, school.ring), 'the gate is outside the grounds');
  const fromRoad = Math.hypot(gate.x - TOWN.mawuli.entrance[0], gate.z - TOWN.mawuli.entrance[1]);
  assert.ok(fromRoad > 15 && fromRoad < 30, `the gate is ${fromRoad.toFixed(1)} m from Sogakofe Road`);
  const [inX, inZ] = [gate.x - gate.uz * LANE_MIDDLE, gate.z + gate.ux * LANE_MIDDLE];
  assert.ok(roadDistance(roads, inX, inZ) < -1, 'the lane going in is off the drive');
  const rings = namedMeshes('mawuli gate')[0].userData.solidRings as number[][];
  assert.ok(rings.length >= 2, 'the piers are not solid');
  walk(osmLine(MAWULI_WAY_IN), 'the way in to Mawuli');
  // The board across hangs on something: the piers' posts reach up to it.
  const piers = new THREE.Box3().setFromObject(namedMeshes('mawuli gate')[0]);
  assert.ok(piers.max.y >= 4.4, `the board floats: the piers stop at ${piers.max.y.toFixed(2)} m`);
});

test('nothing solid stands on the pitches and courts but their own posts', () => {
  const pitches = OSM_TOWN_AREAS.filter((a) => a.kind === 'pitch');
  assert.ok(pitches.length >= 5, `${pitches.length} pitches`);
  const trunks = (scene.getObjectByName('tree trunk outlines')?.userData.solidRings ?? []) as number[][];
  for (const a of pitches) {
    const label = `${a.sport} ${a.id}`;
    assert.equal(trunks.filter((t) => pointInRing(t[0], t[1], a.ring)).length, 0, `${label}: trees on it`);
    for (const c of plan.compounds) {
      for (let i = 0; i < c.outline.length; i += 2) assert.ok(!pointInRing(c.outline[i], c.outline[i + 1], a.ring), `${label}: the compound wall of house ${c.houseId} is on it`);
    }
  }
});

test('a volleyball net hangs across the middle of its court, not along it', () => {
  const court = OSM_TOWN_AREAS.find((a) => a.kind === 'pitch' && a.sport === 'volleyball')!;
  const pos = namedMeshes('town court posts')[0].geometry.getAttribute('position');
  // The net's top edge is the only thing at 2.4 m: how far it reaches from the middle of the court.
  let [n, cx, cz] = [0, 0, 0];
  for (let i = 0; i < court.ring.length; i += 2) [n, cx, cz] = [n + 1, cx + court.ring[i], cz + court.ring[i + 1]];
  [cx, cz] = [cx / n, cz / n];
  let reach = 0;
  for (let i = 0; i < pos.count; i++) {
    const d = Math.hypot(pos.getX(i) - cx, pos.getZ(i) - cz);
    if (d < 20 && Math.abs(pos.getY(i) - 2.4) < 0.01) reach = Math.max(reach, d);
  }
  let [short, long] = [Infinity, 0];
  for (let i = 0; i < court.ring.length; i += 2) {
    const j = (i + 2) % court.ring.length;
    const len = Math.hypot(court.ring[j] - court.ring[i], court.ring[j + 1] - court.ring[i + 1]);
    if (len > 2) [short, long] = [Math.min(short, len), Math.max(long, len)];
  }
  assert.ok(reach > 0, 'no net');
  assert.ok(reach < short / 2 + 1.5, `the net reaches ${reach.toFixed(1)} m from the middle of a ${long.toFixed(1)} x ${short.toFixed(1)} m court`);
});

test("the town's driven roads are open from end to end", () => {
  const shut: string[] = [];
  for (const r of OSM_TOWN_ROADS) {
    if (!['primary', 'secondary', 'tertiary', 'unclassified', 'residential'].includes(r.highway)) continue;
    for (const [x, z] of along(osmLine(r.id), 2)) {
      if (inBounds(x, z) && blocked(x, z)) {
        shut.push(`${r.id} ${r.name ?? r.highway} (${x.toFixed(1)}, ${z.toFixed(1)})`);
        break;
      }
    }
  }
  assert.deepEqual(shut, [], `${shut.length} roads are blocked`);
});
