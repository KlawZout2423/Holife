// Mirage is a place on the real Poly Road, not a floating pin. These tests walk the actual world produced by
// buildWorld() and check that the visual place, arrows and signs exist without blocking the road or bus lanes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { moveWithCollision, overlapsAny } from '../src/collision.ts';
import { PLAYER_RADIUS } from '../src/player.ts';
import { roadCentreX } from '../src/scene/approach.ts';
import { APPROACH, MIRAGE } from '../src/scene/layout.ts';

const R = PLAYER_RADIUS;
const scene = new THREE.Scene();
const world = buildWorld(scene);
scene.updateMatrixWorld(true);

const names = new Set<string>();
scene.traverse((o) => { if (o.name) names.add(o.name); });

const namedMeshes = (name: string): THREE.Mesh[] => {
  const found: THREE.Mesh[] = [];
  scene.traverse((o) => { if (o.name === name && o instanceof THREE.Mesh) found.push(o); });
  assert.ok(found.length, `missing mesh: ${name}`);
  return found;
};

const mirageRoadX = (z: number) => {
  const [r0, r1] = MIRAGE.road;
  return r0[0] + ((z - r0[1]) / (r1[1] - r0[1])) * (r1[0] - r0[0]);
};

test('Mirage sits on its real Voradep coordinates behind HTU with route furniture', () => {
  assert.equal(MIRAGE.x, 100.1);
  assert.equal(MIRAGE.z, -1192.4);
  assert.ok(Math.abs(mirageRoadX(MIRAGE.z) - MIRAGE.x) < 0.01);
  for (const name of [
    'gate route arrows',
    'gate route boards',
    'gate route posts',
    'mirage roundabout tarmac',
    'mirage island',
    'mirage island border',
    'mirage markings',
    'mirage arrows',
    'mirage direction boards',
    'mirage direction posts',
    'mirage stop board',
    'mirage shelter paving',
    'mirage shelter',
    'mirage shelter posts',
    'mirage landmark',
    'mirage landmark roof',
    'mirage landmark awning',
    'mirage prop seats',
    'mirage props (placements)',
  ]) assert.ok(names.has(name), `missing mesh: ${name}`);
});

test('the gate route is painted over existing paving and adds no collider', () => {
  for (const name of ['gate route arrows', 'gate route boards', 'gate route posts']) {
    for (const mesh of namedMeshes(name)) assert.equal(mesh.userData.solid, false, `${name} must not block the player`);
  }
  const arrows = new THREE.Box3().setFromObject(namedMeshes('gate route arrows')[0]);
  assert.ok(arrows.min.y > 0.13, `gate arrows are buried under the paving at y=${arrows.min.y.toFixed(3)}`);
});

test('the Mirage stop uses the existing photo surfaces and real props', () => {
  const materialOf = (name: string): THREE.Material => (namedMeshes(name)[0].material as THREE.Material);
  assert.equal(materialOf('mirage roundabout tarmac').userData.ground, 'asphalt');
  assert.equal(materialOf('mirage shelter paving').userData.surface, 'pavers');
  assert.equal(materialOf('mirage shelter paving').userData.ground, 'concrete');

  const holder = scene.getObjectByName('mirage props (placements)');
  const placed = holder?.userData.props as { name: string; p: { x: number; z: number } }[] | undefined;
  assert.ok(placed && placed.length >= 5, 'Mirage props were not collected');
  assert.deepEqual(new Set(placed.map(({ name }) => name)), new Set(['chair', 'stool', 'crate', 'gallon', 'basket']));
  const shoulder = MIRAGE.roadWidth / 2 + APPROACH.shoulder;
  for (const { name, p } of placed) {
    assert.ok(p.x > mirageRoadX(p.z) + shoulder, `${name} sits inside the shoulder at x=${p.x.toFixed(2)}`);
  }
});

test('the centreline and both bus lanes stay clear at Mirage', () => {
  const cx = mirageRoadX(MIRAGE.z);
  for (const x of [cx - 0.9, cx, cx + 0.9]) {
    assert.equal(overlapsAny(x, MIRAGE.z, R, world.colliders), false, `blocked at x=${x}`);
    assert.equal(world.walls.overlaps(x, MIRAGE.z, R), false, `wall at x=${x}`);
  }
});

test('solid Mirage furniture stands beyond the local earth shoulder', () => {
  const shoulder = MIRAGE.roadWidth / 2 + APPROACH.shoulder;
  for (const name of ['mirage direction posts', 'mirage stop board posts', 'mirage shelter posts', 'mirage prop seats', 'mirage landmark']) {
    for (const mesh of namedMeshes(name)) {
      const box = new THREE.Box3().setFromObject(mesh);
      const centreZ = (box.min.z + box.max.z) / 2;
      const limit = (centreZ > 0 ? roadCentreX(centreZ) + APPROACH.roadWidth / 2 + APPROACH.shoulder : mirageRoadX(centreZ) + shoulder);
      assert.ok(box.min.x > limit - 0.15, `${name} starts at ${box.min.x.toFixed(2)}, shoulder edge is ${limit.toFixed(2)}`);
    }
  }
});

test('Mirage paint layers use separate heights so they cannot flicker', () => {
  const heights: number[] = [];
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.name.startsWith('mirage')) return;
    const box = new THREE.Box3().setFromObject(o);
    if (box.min.y > 0.05 && box.max.y < 0.5) heights.push(Number(box.min.y.toFixed(4)));
  });
  assert.ok(heights.length >= 4, `expected several flat Mirage paint layers, got ${heights.length}`);
  assert.equal(new Set(heights).size, heights.length, `Mirage paint heights collide: ${heights.join(', ')}`);
});

test('world bounds cover Maryland Junction and Mirage behind HTU', () => {
  for (const pt of [
    { name: 'Maryland Junction', x: -527.5, z: -341.4 },
    { name: 'Mirage (Voradep)', x: MIRAGE.x, z: MIRAGE.z },
  ]) {
    assert.ok(
      pt.x >= world.bounds.minX && pt.x <= world.bounds.maxX && pt.z >= world.bounds.minZ && pt.z <= world.bounds.maxZ,
      `${pt.name} (${pt.x}, ${pt.z}) is outside world.bounds`,
    );
  }
});

test('the player can walk the back-campus road down to Mirage', () => {
  const [start] = MIRAGE.road;
  const pos = { x: start[0], z: start[1] };
  assert.equal(overlapsAny(pos.x, pos.z, R, world.colliders), false);
  for (let z = start[1]; z > MIRAGE.z; z -= 0.5) {
    const targetZ = Math.max(z - 0.5, MIRAGE.z);
    moveWithCollision(
      pos,
      mirageRoadX(targetZ) - pos.x,
      targetZ - pos.z,
      R,
      world.colliders,
      world.bounds,
      world.walls,
    );
    assert.equal(overlapsAny(pos.x, pos.z, R, world.colliders), false, `blocked at z=${pos.z.toFixed(2)}`);
  }
  assert.ok(Math.abs(pos.z - MIRAGE.z) < 0.5, `stopped at z=${pos.z.toFixed(2)}`);
  assert.ok(Math.abs(pos.x - MIRAGE.x) < 0.5, `stopped at x=${pos.x.toFixed(2)}`);
});
