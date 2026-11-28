// The Asogli Complex, V-Block (src/scene/asogli.ts), from the user's photos at night (2026-11-25: 6, 13, 16-18, taken
// from across the boulevard), the 2021 photos and the drone shot: the stair tower, the arched loggias and the open
// corridors on the boulevard face, corridors on the campus face, four storeys, the main way in through the tower,
// and round it the boulevard's railing wall (the fence in the photos), not a fence along the service road.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { overlapsAny, type Rect } from '../src/collision.ts';
import { BOULEVARD, EAST } from '../src/scene/layout.ts';
import { ASOGLI, ASOGLI_CABINET } from '../src/scene/asogli.ts';

const scene = new THREE.Scene();
const world = buildWorld(scene);
const A = EAST.asogli;
const F = ASOGLI.face;
const tw = ASOGLI.tower;
const tm = (tw.minZ + tw.maxZ) / 2;
const FLOOR = 3.6;
const near = (a: number, b: number, by = 0.02) => Math.abs(a - b) < by;

const boundsOf = (name: string): THREE.Box3 => {
  const m = scene.getObjectByName(name) as THREE.Mesh;
  assert.ok(m, `${name} is drawn`);
  if ((m as THREE.InstancedMesh).isInstancedMesh) {
    (m as THREE.InstancedMesh).computeBoundingBox();
    return (m as THREE.InstancedMesh).boundingBox!;
  }
  m.geometry.computeBoundingBox();
  return m.geometry.boundingBox!;
};

/** Each box of an instanced mesh of boxes, in the world. */
const instanceBoxes = (name: string): THREE.Box3[] => {
  const m = scene.getObjectByName(name) as THREE.InstancedMesh;
  assert.ok(m, `${name} is drawn`);
  m.geometry.computeBoundingBox();
  const mat = new THREE.Matrix4();
  return Array.from({ length: m.count }, (_, i) => {
    m.getMatrixAt(i, mat);
    return m.geometry.boundingBox!.clone().applyMatrix4(mat);
  });
};

/** What blocks a walker of radius 0.3 at (x, z), and whether any of it is too tall to climb. */
const blockedAt = (x: number, z: number) => overlapsAny(x, z, 0.3, world.colliders);
const tallAt = (x: number, z: number) => world.colliders.some((r: Rect) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ && (r.top ?? Infinity) > 1.6);

test('its outside windows are aluminium glazing round the block, on four storeys', () => {
  const b = boundsOf('asogli glazing');
  assert.ok(b.min.x < A.minX + 0.5 && b.max.x > A.maxX - 0.5, 'round the block, end to end');
  assert.ok(b.min.z < A.minZ + 0.5 && b.max.z > A.maxZ - 0.5, 'and from the campus face to the road end');
  assert.ok(b.max.y > 3 * FLOOR + 1 && b.max.y < EAST.asogliHeight, `the top floor's windows, under the parapet (to ${b.max.y.toFixed(1)})`);
  assert.ok(EAST.asogliHeight > 4 * FLOOR && EAST.asogliHeight < 5 * FLOOR, 'four storeys, not five');
});

test('the boulevard face, from the campus corner: blank block, arched loggias, the tower, six bays of corridor, the end block', () => {
  const parts = [F.block, F.arched, F.tower, F.corridor, F.end];
  assert.equal(F.block[0], A.minZ, 'from the corner with the campus face');
  assert.equal(F.end[1], A.maxZ, 'to the road end');
  for (let i = 1; i < parts.length; i++) assert.equal(parts[i][0], parts[i - 1][1], 'each part where the last ends');
  assert.equal(Math.round((F.corridor[1] - F.corridor[0]) / ASOGLI.bay), 6, 'six bays of corridor');
  assert.deepEqual([tw.minZ, tw.maxZ], F.tower);
  assert.equal(tw.maxX, A.minX);
  assert.ok(A.minX - tw.minX >= 1, 'the tower stands out of the face');
});

test('the tower carries "V / ASOGLI COMPLEX" over its way in, facing the boulevard, under the first floor\'s window', () => {
  const b = boundsOf('asogli tower name');
  assert.ok(near((b.min.z + b.max.z) / 2, tm, 0.1), 'centred on the tower');
  assert.ok(b.max.x < tw.minX && b.max.x > tw.minX - 0.1, 'on its face');
  assert.ok(b.min.y > 2.9, `over the arch (from ${b.min.y.toFixed(2)})`);
  assert.ok(b.max.y < FLOOR + 0.5, `under the window (to ${b.max.y.toFixed(2)})`);
});

test('the tower stands up through the roof to a stepped crown', () => {
  const b = boundsOf('asogli tower crown');
  assert.ok(b.max.y > EAST.asogliHeight + 2.5, `its top at ${b.max.y.toFixed(1)}`);
  assert.ok(b.min.x > tw.minX && b.min.z > tw.minZ && b.max.z < tw.maxZ, 'over the tower');
});

test('a lamp over the tower\'s way in lights the walk after dark', () => {
  const lamp = world.lights.lamps.find((l) => l.kind === 'porch' && Math.abs(l.z - tm) < 0.3 && Math.abs(l.x - tw.minX) < 0.6);
  assert.ok(lamp, 'the lamp');
  assert.ok(lamp.px < tw.minX, 'its light out on the apron');
});

test('the tower\'s arch is the way in: open, into the stair hall, and on to the corridor and the courtyard walk', () => {
  assert.ok(!blockedAt(tw.minX - 0.6, tm), 'the apron before it');
  assert.ok(!blockedAt(tw.minX + 0.12, tm), 'through the arch');
  assert.ok(!blockedAt(A.minX + 0.6, tm), 'the stair hall');
  const [c0, c1] = ASOGLI.hallDoors.corridor;
  assert.ok(!blockedAt((c0 + c1) / 2, tw.maxZ - 0.12), 'the door into the corridor');
  assert.ok(!blockedAt((c0 + c1) / 2, tw.maxZ + 1), 'the corridor');
  const walkWall = EAST.asogliCourt.minX - ASOGLI.walk - 0.12;
  assert.ok(!blockedAt(walkWall, ASOGLI.hallDoors.walk), 'the door onto the courtyard walk');
  const s = boundsOf('asogli stairs');
  const h = ASOGLI.stairHall;
  assert.ok(s.min.x > h.minX - 0.01 && s.max.x < h.maxX + 0.01 && s.min.z > h.minZ - 0.01 && s.max.z < h.maxZ + 0.01, 'the stairs in the hall');
});

test('the corridors have depth: floors 2.3 m deep on three floors and a roof slab, along the boulevard and the campus faces', () => {
  const slabs = instanceBoxes('asogli corridor floors');
  for (const f of [1, 2, 3, 4]) {
    assert.ok(slabs.some((b) => near(b.min.x, A.minX) && near(b.max.x, A.minX + ASOGLI.depth) && near(b.max.y, f * FLOOR) && b.min.z < F.corridor[0] + 0.01 && b.max.z > F.corridor[1] - 0.01), `the boulevard corridor's floor ${f}`);
    assert.ok(slabs.some((b) => near(b.min.z, A.minZ) && near(b.max.z, A.minZ + ASOGLI.depth) && near(b.max.y, f * FLOOR) && b.max.x - b.min.x > 30), `the campus corridor's floor ${f}`);
  }
  // Slotted fronts on the face, three floors of six bays, not on the rooms' wall behind.
  const fronts = instanceBoxes('asogli corridor fronts').filter((b) => b.min.x > A.minX - 0.01 && b.max.x < A.minX + 0.3 && b.min.z > F.corridor[0] && b.max.z < F.corridor[1]);
  assert.equal(fronts.length, 18);
  const piers = instanceBoxes('asogli piers').filter((b) => b.max.x < A.minX + 0.5 && b.min.z > F.corridor[0] - 0.3 && b.max.z < F.corridor[1] + 0.3);
  assert.equal(piers.length, 7, 'a pier between each bay and at each end');
});

test('the ground floor\'s corridor: railings too tall to climb in some bays, open in the rest, the passage\'s bay open', () => {
  const ps = Array.from({ length: 7 }, (_, k) => F.corridor[0] + k * ASOGLI.bay);
  for (let k = 0; k < 6; k++) {
    const mid = (ps[k] + ps[k + 1]) / 2;
    if (ASOGLI.railed.west.includes(k)) assert.ok(tallAt(A.minX + 0.12, mid), `a railing in bay ${k}`);
    else assert.ok(!blockedAt(A.minX + 0.25, mid), `bay ${k} open`);
  }
  const P = ASOGLI.passages.west;
  assert.ok(!blockedAt(A.minX + 1.15, (P[0] + P[1]) / 2), 'along the corridor at the passage');
  assert.ok(!blockedAt(ASOGLI.west.wall + 1, (P[0] + P[1]) / 2), 'into the passage');
  assert.ok(scene.getObjectByName('asogli railings'), 'the railings drawn');
});

test('the arched loggias: arches open to their crowns upstairs, a white front across each foot, arched windows below', () => {
  const walls = instanceBoxes('asogli walls overhead');
  const fronts = instanceBoxes('asogli corridor fronts');
  for (const c of ASOGLI.arches) {
    for (const f of [1, 2, 3]) {
      assert.ok(!walls.some((b) => b.containsPoint(new THREE.Vector3(A.minX + 0.12, f * FLOOR + 1.6, c))), `the arch at ${c} on floor ${f} is open`);
      assert.ok(walls.some((b) => b.containsPoint(new THREE.Vector3(A.minX + 0.12, f * FLOOR + 3.3, c))), `wall over its crown on floor ${f}`);
      assert.ok(fronts.some((b) => b.containsPoint(new THREE.Vector3(A.minX + 0.14, f * FLOOR + 0.5, c))), `its balcony front on floor ${f}`);
    }
  }
  const b = boundsOf('asogli arched windows');
  assert.ok(b.max.x < A.minX && b.max.y < FLOOR, 'arched windows on the ground floor, on the boulevard face');
});

test('the fence in the photos is the boulevard\'s railing wall, about head high; none along the service road', () => {
  assert.equal(scene.getObjectByName('asogli fence railings'), undefined);
  const fence = world.colliders.filter((r: Rect) => r.minZ < -68.7 && r.maxZ > -68.9 && r.maxX - r.minX > 2 && r.minX > 15 && r.maxX < 30);
  assert.equal(fence.length, 0, 'nothing walls off the service road');
  const w = BOULEVARD.wall;
  assert.ok(w.base + w.rail > 1.6 && w.base + w.rail < 2, `${(w.base + w.rail).toFixed(2)} m to the railings' top`);
  assert.ok(tallAt(BOULEVARD.wallX, -40) || blockedAt(BOULEVARD.wallX, -40), 'the wall stands across from the block');
});

test('the electricity cabinet (photo 6) stands outside the boulevard\'s west wall', () => {
  const b = boundsOf('asogli cabinet');
  assert.ok(b.max.x < -BOULEVARD.wallX && b.max.x > -BOULEVARD.wallX - 0.6, 'against the wall, on the footpath side');
  assert.ok(near((b.min.z + b.max.z) / 2, ASOGLI_CABINET.z, 0.05));
});

test('the ground floor\'s lecture rooms still seat classes', () => {
  const seats = world.seats.filter((s) => s.x > A.minX && s.x < A.maxX && s.z > A.minZ && s.z < A.maxZ);
  assert.ok(seats.length >= 60, `${seats.length} seats`);
});
