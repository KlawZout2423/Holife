// The downloaded models' solid outlines and seats against the shapes in the real files. They once went with models whose
// parts were all in a heap (tools/blender/atlas_bake.py place_parts): the traffic light's pole was air, the middle of its
// arm was solid, and the shelter's seats hung in front of the bench.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { unpackGlb } from './unpackGlb.ts';
import { NOV29_PLACEMENTS, NOV29_SEATS, NOV29_SOLID, NOV29_URL } from '../src/scene/nov29Decor.ts';
import { DETAIL_PLACEMENTS, DETAIL_SEATS, DETAIL_SOLID, DETAILS_URL } from '../src/scene/downloadedDetails.ts';
import { solidRingsOf, type SolidBox } from '../src/scene/decorMaterials.ts';

/** Every mesh of a packed file as three.js sees it, without its pictures (Node has nothing to decode them with). */
async function shapes(url: string): Promise<Map<string, THREE.Mesh>> {
  const plain = await unpackGlb(fileURLToPath(new URL(`../public/${url}`, import.meta.url)));
  const length = plain.readUInt32LE(12);
  const json = JSON.parse(plain.toString('utf8', 20, 20 + length));
  delete json.images;
  delete json.textures;
  delete json.extensionsRequired;
  json.materials = json.materials.map((m: { name: string }) => ({ name: m.name }));
  const text = JSON.stringify(json);
  const head = Buffer.from(text + ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4));
  const start = Buffer.alloc(20);
  start.write('glTF', 0, 'ascii');
  start.writeUInt32LE(2, 4);
  start.writeUInt32LE(head.length, 12);
  start.write('JSON', 16, 'ascii');
  const glb = Buffer.concat([start, head, plain.subarray(20 + length)]);
  glb.writeUInt32LE(glb.length, 8);
  const bytes = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length) as ArrayBuffer;
  const gltf = await new Promise<{ scene: THREE.Group }>((ok, fail) => new GLTFLoader().parse(bytes, '', ok as never, fail));
  const out = new Map<string, THREE.Mesh>();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) out.set(o.name, o as THREE.Mesh);
  });
  return out;
}
const decor = await shapes(NOV29_URL);
const details = await shapes(DETAILS_URL);
const box = (m: THREE.Mesh) => new THREE.Box3().setFromObject(m);

test('a solid part is inside its model and has the model standing in it', () => {
  const all: [string, THREE.Mesh, readonly SolidBox[]][] = [
    ...Object.entries(NOV29_SOLID).map(([n, b]) => [n, decor.get(n)!, b!] as [string, THREE.Mesh, readonly SolidBox[]]),
    ...Object.entries(DETAIL_SOLID).map(([n, b]) => [n, details.get(n)!, b] as [string, THREE.Mesh, readonly SolidBox[]]),
  ];
  for (const [name, mesh, boxes] of all) {
    const b = box(mesh);
    const pos = mesh.geometry.getAttribute('position');
    for (const [x0, z0, x1, z1] of boxes) {
      assert.ok(x0 < x1 && z0 < z1, `${name}: an inside-out box`);
      assert.ok(x0 > b.min.x - 0.1 && x1 < b.max.x + 0.1 && z0 > b.min.z - 0.1 && z1 < b.max.z + 0.1, `${name}: solid air beside it`);
      let inside = 0;
      for (let i = 0; i < pos.count; i++) if (pos.getX(i) > x0 - 0.02 && pos.getX(i) < x1 + 0.02 && pos.getZ(i) > z0 - 0.02 && pos.getZ(i) < z1 + 0.02 && pos.getY(i) < 2) inside++;
      assert.ok(inside >= 4, `${name}: nothing stands in its solid box at ${x0}, ${z0}`);
    }
  }
});

test('the parked vehicles are solid from bumper to bumper and none stands in another', () => {
  const rings = DETAIL_PLACEMENTS.filter((p) => p.mesh !== 'farmhouseSet').map((p) => {
    const b = box(details.get(p.mesh)!).getSize(new THREE.Vector3());
    const [x0, z0, x1, z1] = DETAIL_SOLID[p.mesh][0];
    assert.ok(z1 - z0 > b.z * 0.95, `${p.mesh} is ${b.z.toFixed(1)} m long and solid for ${(z1 - z0).toFixed(1)}`);
    assert.ok(x1 - x0 > b.x * 0.75, `${p.mesh} is ${b.x.toFixed(1)} m wide with its mirrors and solid for ${(x1 - x0).toFixed(1)}`);
    return { name: p.mesh, ring: solidRingsOf(p, DETAIL_SOLID[p.mesh])[0] };
  });
  for (const [i, a] of rings.entries()) {
    for (const b of rings.slice(i + 1)) {
      // Two rectangles are apart if some side of either separates them.
      const apart = [a.ring, b.ring].some((r) => [0, 2].some((k) => {
        const [nx, nz] = [r[k + 3] - r[k + 1], r[k] - r[k + 2]];
        const span = (q: number[]) => [0, 2, 4, 6].map((j) => q[j] * nx + q[j + 1] * nz);
        return Math.max(...span(a.ring)) < Math.min(...span(b.ring)) || Math.max(...span(b.ring)) < Math.min(...span(a.ring));
      }));
      assert.ok(apart, `${a.name} and ${b.name} stand in each other`);
    }
  }
});

test('every seat is on something to sit on, at its height, with air above it', () => {
  const ray = new THREE.Raycaster();
  for (const [name, seats] of [...Object.entries(NOV29_SEATS), ...Object.entries(DETAIL_SEATS)]) {
    const mesh = (decor.get(name) ?? details.get(name))!;
    (mesh.material as THREE.Material).side = THREE.DoubleSide;
    for (const [x, z, y] of seats!) {
      ray.set(new THREE.Vector3(x, y + 0.25, z), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(mesh)[0];
      assert.ok(hit && Math.abs(hit.point.y - y) < 0.1, `${name}: the seat at ${x}, ${z} is ${hit ? `${(y - hit.point.y).toFixed(2)} m off its surface` : 'over nothing'}`);
    }
  }
  for (const p of NOV29_PLACEMENTS) assert.ok(decor.has(p.mesh), `${p.mesh} is placed but not in the file`);
});
