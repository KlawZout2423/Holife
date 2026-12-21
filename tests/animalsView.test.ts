// Drawing the goats, hens and dogs (animalsView.ts): on the ground drawn under them, the clip for what they're doing,
// feet that don't slide, coats that differ, and bodies used again instead of made anew.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ANIMALS, type Animal, type AnimalKind, type AnimalState } from '../src/animals.ts';
import { AnimalsView, COATS, SEEN } from '../src/animalsView.ts';
import { animalGltf } from './animalGltf.ts';

const STEP = 1 / 60;
const camera = new THREE.PerspectiveCamera();
const SUN = new THREE.Vector3(1, 2, 1);

function animal(id: number, kind: AnimalKind, x: number, z: number, state: AnimalState = 'stand', look = 0.5): Animal {
  return { id, kind, x, z, yaw: 0, speed: 0, state, home: { x, z }, look, tx: x, tz: z, wait: 1 };
}
async function ready(): Promise<{ view: AnimalsView; scene: THREE.Scene }> {
  const scene = new THREE.Scene();
  const view = new AnimalsView(scene, animalGltf);
  await view.loaded;
  return { view, scene };
}
/** The bodies in the scene, as their meshes. */
function bodies(scene: THREE.Scene): THREE.SkinnedMesh[] {
  const out: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && out.push(o as THREE.SkinnedMesh));
  return out;
}
/** Every vertex of a body in the world. */
function shape(mesh: THREE.SkinnedMesh): THREE.Vector3[] {
  mesh.updateWorldMatrix(true, true);
  let top: THREE.Object3D = mesh;
  while (top.parent) top = top.parent;
  top.updateMatrixWorld(true);
  return Array.from({ length: mesh.geometry.getAttribute('position').count }, (_, i) => mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));
}
/** As the renderer does for what it draws, so the view knows which are on screen. */
const look = (scene: THREE.Scene) => {
  for (const m of bodies(scene)) m.onBeforeRender(null as never, scene, camera, m.geometry, m.material as THREE.Material, null as never);
};

test('each stands where it is, on the ground drawn there, its own size', async () => {
  const { view, scene } = await ready();
  view.ground = (x) => (x > 5 ? 0.06 : 0);
  const list = [animal(1, 'goat', 0, 4), animal(2, 'hen', 3, 4), animal(3, 'dog', 8, 4)];
  view.update(STEP, list, camera, SUN, 0);
  const found = bodies(scene);
  assert.equal(found.length, 3);
  for (const a of list) {
    const all = found.map(shape).find((s) => Math.hypot(s[0].x - a.x, s[0].z - a.z) < 1.2)!;
    const low = Math.min(...all.map((v) => v.y));
    assert.ok(Math.abs(low - view.ground(a.x, a.z)) < 0.02, `the ${a.kind} stands at ${low.toFixed(3)}`);
  }
});

test('walking over the ground, the feet that are down stay where they were put', async () => {
  for (const kind of Object.keys(ANIMALS) as AnimalKind[]) {
    const { view, scene } = await ready();
    const a = animal(1, kind, 0, 4, 'walk');
    a.speed = ANIMALS[kind].walk;
    const go = () => {
      a.z += a.speed * STEP;
      view.update(STEP, [a], camera, SUN, 0);
      look(scene);
    };
    for (let t = 0; t < 1; t += STEP) go();
    // How fast whatever is on the ground moves over it, from one frame to the next: the middle of all of them.
    const rates: number[] = [];
    for (let k = 0; k < 60; k++) {
      const before = shape(bodies(scene)[0]);
      go();
      const after = shape(bodies(scene)[0]);
      for (let i = 0; i < before.length; i++) if (before[i].y < 0.01 && after[i].y < 0.01) rates.push((after[i].z - before[i].z) / STEP);
    }
    assert.ok(rates.length > 50, `${kind}: nothing touches the ground`);
    rates.sort((x, y) => x - y);
    const rate = rates[rates.length >> 1];
    assert.ok(Math.abs(rate) < a.speed * 0.3, `${kind}: its feet slide ${rate.toFixed(2)} m/s at a walk of ${a.speed}`);
  }
});

test('a goat that stops to feed puts its head down, and lifts it again', async () => {
  const { view, scene } = await ready();
  const a = animal(1, 'goat', 0, 4);
  const front = () => Math.max(...shape(bodies(scene)[0]).filter((v) => v.z > 4.05).map((v) => v.y));
  const run = (s: number) => {
    for (let t = 0; t < s; t += STEP) {
      view.update(STEP, [a], camera, SUN, 0);
      look(scene);
    }
  };
  run(1);
  const up = front();
  a.state = 'feed';
  run(2);
  assert.ok(front() < up - 0.08, `head at ${front().toFixed(2)}, standing ${up.toFixed(2)}`);
  a.state = 'stand';
  run(2);
  assert.ok(Math.abs(front() - up) < 0.05, `head back up at ${front().toFixed(2)}`);
});

test('those too far off to make out are not drawn, and those not on screen are not animated', async () => {
  const { view, scene } = await ready();
  const list = [animal(1, 'hen', 0, SEEN.hen - 2), animal(2, 'hen', 0, SEEN.hen + 2), animal(3, 'goat', 0, SEEN.hen + 2)];
  view.update(STEP, list, camera, SUN, 0);
  assert.equal(view.drawn, 2);
  assert.equal(bodies(scene).length, 2, 'the far hen is out of the scene');
  // Nobody has looked: they hold still. Looked at: they move.
  const a = animal(4, 'goat', 0, 4, 'feed');
  view.update(STEP, [a], camera, SUN, 0);
  const still = shape(bodies(scene)[0]);
  for (let k = 0; k < 60; k++) view.update(STEP, [a], camera, SUN, 0);
  assert.ok(shape(bodies(scene)[0]).every((v, i) => v.distanceTo(still[i]) < 1e-6), 'animated off screen');
  for (let k = 0; k < 60; k++) {
    look(scene);
    view.update(STEP, [a], camera, SUN, 0);
  }
  assert.ok(shape(bodies(scene)[0]).some((v, i) => v.distanceTo(still[i]) > 0.05), 'still frozen when looked at');
});

test('bodies are used again, and coats differ but share their materials', async () => {
  const { view, scene } = await ready();
  const made = new Set<THREE.SkinnedMesh>();
  for (let k = 0; k < 12; k++) {
    view.update(STEP, [0, 1, 2].map((n) => animal(k * 3 + n, 'goat', n * 2, 4, 'stand', ((k * 3 + n) * 0.37) % 1)), camera, SUN, 0);
    assert.equal(bodies(scene).length, 3);
    for (const m of bodies(scene)) made.add(m);
  }
  assert.equal(made.size, 3, `${made.size} bodies made for 3 at a time`);
  const coats = new Set<THREE.Material>();
  for (let k = 0; k < 40; k++) {
    view.update(STEP, [animal(100 + k, 'goat', 0, 4, 'stand', k / 40)], camera, SUN, 0);
    coats.add(bodies(scene)[0].material as THREE.Material);
  }
  assert.equal(coats.size, COATS.goat.length);
});

test('three.js is told how big each is, posed, so none vanishes at the edge of the screen', async () => {
  const { view, scene } = await ready();
  for (const kind of ['goat', 'hen'] as const) {
    const a = animal(1, kind, 0, 4, 'feed');
    view.update(STEP, [], camera, SUN, 0);
    for (let k = 0; k < 90; k++) {
      view.update(STEP, [a], camera, SUN, 0);
      look(scene);
      if (k % 15) continue;
      const mesh = bodies(scene)[0];
      const all = shape(mesh);
      const ball = mesh.boundingSphere!.clone().applyMatrix4(mesh.matrixWorld);
      assert.ok(mesh.frustumCulled && all.every((v) => ball.containsPoint(v)), `the ${kind} reaches outside its ball`);
      assert.ok(ball.radius < 1.4, `${ball.radius.toFixed(1)} m ball`);
    }
  }
});

test('each has a soft shadow on the ground', async () => {
  const { view } = await ready();
  view.ground = () => 0.02;
  view.update(STEP, [animal(1, 'goat', 2, 4), animal(2, 'hen', -2, 5)], camera, SUN, 0);
  assert.equal(view.shadows.count, 2);
  const m = new THREE.Matrix4();
  view.shadows.getMatrixAt(0, m);
  const at = new THREE.Vector3().setFromMatrixPosition(m);
  assert.ok(Math.hypot(at.x - 2, at.z - 4) < 0.4 && at.y > 0.02 && at.y < 0.06, `${at.toArray()}`);
});
