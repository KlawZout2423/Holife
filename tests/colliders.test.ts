// Colliders are read from meshes marked `userData.solid = true`. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { collidersFromScene } from '../src/colliders.ts';
import type { Rect } from '../src/collision.ts';

function assertRects(actual: Rect[], expected: Rect[]): void {
  assert.equal(actual.length, expected.length, `expected ${expected.length} rectangles, got ${actual.length}`);
  expected.forEach((e, i) => {
    for (const k of ['minX', 'maxX', 'minZ', 'maxZ'] as const) {
      assert.ok(Math.abs(actual[i][k] - e[k]) < 1e-6, `rect ${i} ${k}: expected ${e[k]}, got ${actual[i][k]}`);
    }
  });
}

test('a solid mesh becomes one rectangle at its world position, including parent moves and rotation', () => {
  const parent = new THREE.Group();
  parent.position.set(10, 0, -5);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 2, 1)); // 6 m along x before rotating
  wall.position.set(1, 1, 0);
  wall.rotation.y = Math.PI / 2; // now 6 m along z
  wall.userData.solid = true;
  parent.add(wall);
  // centre ends up at (11, -5): x 11 ± 0.5, z -5 ± 3
  assertRects(collidersFromScene(parent), [{ minX: 10.5, maxX: 11.5, minZ: -8, maxZ: -2 }]);
});

test('each instance of a solid instanced mesh becomes its own rectangle', () => {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), 2);
  const q = new THREE.Quaternion();
  mesh.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(0, 0, 0), q, new THREE.Vector3(4, 3, 2)));
  mesh.setMatrixAt(1, new THREE.Matrix4().compose(new THREE.Vector3(10, 0, 5), q, new THREE.Vector3(1, 3, 6)));
  mesh.userData.solid = true;
  const root = new THREE.Scene();
  root.add(mesh);
  assertRects(collidersFromScene(root), [
    { minX: -2, maxX: 2, minZ: -1, maxZ: 1 },
    { minX: 9.5, maxX: 10.5, minZ: 2, maxZ: 8 },
  ]);
});

test('meshes that are not marked solid never block', () => {
  const root = new THREE.Scene();
  root.add(new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5)));
  root.add(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 3));
  assertRects(collidersFromScene(root), []);
});

test('an instanced mesh only counts the instances it actually draws', () => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 5);
  mesh.count = 1; // capacity 5, but only one is drawn
  mesh.userData.solid = true;
  const root = new THREE.Scene();
  root.add(mesh);
  assertRects(collidersFromScene(root), [{ minX: -0.5, maxX: 0.5, minZ: -0.5, maxZ: 0.5 }]);
});
