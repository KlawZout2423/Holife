// Collision against the real town built by world.ts. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { moveWithCollision, type Rect } from '../src/collision.ts';

const PLAYER_R = 0.35;

function inside(p: { x: number; z: number }, r: number, b: Rect): boolean {
  const e = 1e-6;
  return p.x + r > b.minX + e && p.x - r < b.maxX - e && p.z + r > b.minZ + e && p.z - r < b.maxZ - e;
}

function build() {
  const scene = new THREE.Scene();
  const world = buildWorld(scene);
  const buildings = scene.children.find(
    (o): o is THREE.InstancedMesh => (o as THREE.InstancedMesh).isInstancedMesh === true && (o as THREE.InstancedMesh).count === 24,
  );
  assert.ok(buildings, 'building mesh not found');
  return { world, buildings };
}

test('there is one collider per rendered building, taken from the building geometry', () => {
  const { world, buildings } = build();
  assert.equal(world.colliders.length, 24);

  // Each collider sits where its building instance is.
  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  for (let i = 0; i < buildings.count; i++) {
    buildings.getMatrixAt(i, m);
    pos.setFromMatrixPosition(m);
    const c = world.colliders[i];
    assert.ok(Math.abs((c.minX + c.maxX) / 2 - pos.x) < 1e-6, `building ${i} x centre`);
    assert.ok(Math.abs((c.minZ + c.maxZ) / 2 - pos.z) < 1e-6, `building ${i} z centre`);
    assert.ok(c.maxX - c.minX > 1 && c.maxZ - c.minZ > 1, `building ${i} has a real footprint`);
  }

  // Together they cover exactly what three.js says the buildings cover.
  buildings.computeBoundingBox();
  const bb = buildings.boundingBox!;
  assert.ok(Math.abs(Math.min(...world.colliders.map((c) => c.minX)) - bb.min.x) < 1e-6, 'min x');
  assert.ok(Math.abs(Math.max(...world.colliders.map((c) => c.maxX)) - bb.max.x) < 1e-6, 'max x');
  assert.ok(Math.abs(Math.min(...world.colliders.map((c) => c.minZ)) - bb.min.z) < 1e-6, 'min z');
  assert.ok(Math.abs(Math.max(...world.colliders.map((c) => c.maxZ)) - bb.max.z) < 1e-6, 'max z');
});

test('the spawn point on the road is clear of every building', () => {
  const { world } = build();
  for (const c of world.colliders) assert.ok(!inside({ x: 0, z: 0 }, PLAYER_R, c));
});

test('a long random walk through the real town never enters a building or leaves the world', () => {
  const { world } = build();
  let seed = 12345;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

  const p = { x: 0, z: 0 };
  let blockedSteps = 0;
  let angle = 0;
  for (let step = 0; step < 20000; step++) {
    if (step % 30 === 0) angle = rand() * Math.PI * 2; // change direction every 30 frames
    const dist = (rand() < 0.5 ? 4 : 8) * (0.005 + rand() * 0.095); // walk or run, frame time 5–100 ms
    if (moveWithCollision(p, Math.sin(angle) * dist, Math.cos(angle) * dist, PLAYER_R, world.colliders, world.bounds)) blockedSteps++;

    for (const c of world.colliders) assert.ok(!inside(p, PLAYER_R, c), `step ${step}: inside a building at ${p.x}, ${p.z}`);
    assert.ok(Math.abs(p.x) <= 60 + 1e-9 && Math.abs(p.z) <= 60 + 1e-9, `step ${step}: left the world at ${p.x}, ${p.z}`);
  }
  // Proves the walk actually hit things, so the checks above were exercised.
  assert.ok(blockedSteps > 200, `only ${blockedSteps} blocked steps; the walk barely touched anything`);
});
