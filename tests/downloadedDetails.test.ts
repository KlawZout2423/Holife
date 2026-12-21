// The five large 27–28 November downloads are baked into one budgeted GLB and placed as street life only. This checks
// the actual GLB, not the converter's log: names, triangle ceilings, embedded materials, road/gate clearance and that
// the runtime adds no geometry (and so no collider, seat, ground height, route or fleet vehicle).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { allRoads, roadDistance } from '../src/scene/grounds.ts';
import { buildDownloadedDetails, DETAIL_BUDGETS, DETAIL_PLACEMENTS, DETAIL_SEATS, DETAIL_SOLID, DETAILS_URL } from '../src/scene/downloadedDetails.ts';

interface GLBJson {
  buffers?: { uri?: string }[];
  images?: { uri?: string; bufferView?: number }[];
  materials?: { pbrMetallicRoughness?: { baseColorTexture?: { index: number } } }[];
  meshes?: { primitives: { indices?: number; attributes: { POSITION: number }; material?: number }[] }[];
  nodes?: { name: string; mesh?: number }[];
  accessors?: { count: number }[];
}

const file = readFileSync(new URL(`../public/${DETAILS_URL}`, import.meta.url));
assert.equal(file.toString('ascii', 0, 4), 'glTF', 'not a GLB');
const jsonLength = file.readUInt32LE(12);
const glb = JSON.parse(file.toString('utf8', 20, 20 + jsonLength)) as GLBJson;

test('the five downloaded families are in one small GLB, each under its triangle budget', () => {
  assert.ok(file.length > 0 && file.length < 16_000_000, `${file.length} bytes is outside the mobile budget`);
  const nodes = glb.nodes ?? [];
  const meshes = glb.meshes ?? [];
  const accessors = glb.accessors ?? [];
  const byName = new Map(nodes.filter((n) => n.mesh !== undefined).map((n) => [n.name, meshes[n.mesh!]]));
  assert.deepEqual([...byName.keys()].sort(), Object.keys(DETAIL_BUDGETS).sort(), 'the GLB has exactly the placed families');

  const triangles = (primitive: GLBJson['meshes'][0]['primitives'][0]): number =>
    Math.floor((accessors[primitive.indices ?? primitive.attributes.POSITION]?.count ?? 0) / 3);
  for (const [name, budget] of Object.entries(DETAIL_BUDGETS)) {
    const mesh = byName.get(name);
    assert.ok(mesh, `${name} is missing from the GLB`);
    const count = mesh.primitives.reduce((sum, p) => sum + triangles(p), 0);
    assert.ok(count > 0 && count <= budget, `${name}: ${count} triangles, budget ${budget}`);
    assert.equal(mesh.primitives.length, 1, `${name} should have one baked material, not a draw call per part`);
    assert.notEqual(mesh.primitives[0].material, undefined, `${name} has no atlas material`);
  }
});

test('every atlas image and buffer is embedded; none points out of the GLB', () => {
  for (const b of glb.buffers ?? []) assert.equal(b.uri, undefined, 'an external buffer URI would break the offline game');
  const images = glb.images ?? [];
  assert.ok(images.length >= Object.keys(DETAIL_BUDGETS).length, 'each family needs a baked atlas');
  for (const image of images) {
    assert.equal(image.uri, undefined, 'an external image URI would break the offline game');
    assert.notEqual(image.bufferView, undefined, 'the atlas is not packed into the GLB');
  }
  const textures = new Set((glb.materials ?? []).map((m) => m.pbrMetallicRoughness?.baseColorTexture?.index));
  assert.equal(textures.size, Object.keys(DETAIL_BUDGETS).length, 'one diffuse atlas per family');
  assert.ok(!textures.has(undefined), 'a material has no baked diffuse atlas');
});

test('the five copies stand off the mapped roads and clear of the gate lanes', () => {
  assert.deepEqual(DETAIL_PLACEMENTS.map((p) => p.mesh).sort(), Object.keys(DETAIL_BUDGETS).sort());
  const roads = allRoads();
  for (const p of DETAIL_PLACEMENTS) {
    assert.ok([p.x, p.y, p.z, p.rotY].every(Number.isFinite), `${p.mesh} at a bad pose`);
    assert.ok(roadDistance(roads, p.x, p.z) > 1, `${p.mesh} is on a mapped road`);
    assert.ok(!(p.z > -2 && p.z < 56 && Math.abs(p.x) < 10.5), `${p.mesh} is in the gate approach`);
  }
});

test('the runtime holder carries placements only, never geometry or collision metadata', () => {
  const scene = new THREE.Scene();
  buildDownloadedDetails(scene);
  const holder = scene.getObjectByName('27–28 November downloaded details (visual copies)') as THREE.Object3D | undefined;
  assert.ok(holder, 'the placement holder is in the scene');
  assert.equal(holder!.children.length, 0, 'Node build adds no mesh, so it adds no collider or road');
  for (const key of ['solidRings', 'indoors', 'seats', 'props', 'fixtures']) {
    assert.equal(holder!.userData[key], undefined, `${key} must stay with the existing world kit`);
  }
  assert.equal(holder!.userData.details.length, Object.keys(DETAIL_BUDGETS).length);
  const usable = scene.getObjectByName('27–28 November usable colliders & seats') as THREE.Object3D | undefined;
  assert.ok(usable, 'usable colliders & seats registered');
  assert.equal((usable.userData.solidRings as number[][]).length, Object.values(DETAIL_SOLID).flat().length, 'every vehicle and the table are solid');
  assert.equal((usable.userData.seats as unknown[]).length, DETAIL_SEATS.farmhouseSet!.length, 'the table has a seat on every chair');
});
