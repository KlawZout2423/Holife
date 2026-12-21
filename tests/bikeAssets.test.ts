// The downloaded Ducati XDiavel S (tools/build_ducati_glb.py): one embedded-livery material, a body, steer and two
// wheels the game can move, and empties where the rider sits, holds the bars and sees head/tail lamps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

interface Glb {
  nodes: { name: string; translation?: number[]; mesh?: number }[];
  meshes: { primitives: { attributes: { POSITION: number; COLOR_0?: number; TEXCOORD_0?: number }; indices?: number }[] }[];
  accessors: { count: number; min?: number[]; max?: number[] }[];
  materials: { name: string; emissiveTexture?: object; pbrMetallicRoughness?: { baseColorTexture?: object; metallicRoughnessTexture?: object } }[];
  images?: { bufferView?: number; uri?: string }[];
  buffers?: { uri?: string }[];
}

const file = 'public/models/motorbike.glb';
const NEEDED = ['body', 'steer', 'wheel_front', 'wheel_rear', 'seat_rider', 'grip_left', 'grip_right', 'lamp_head', 'lamp_tail'];

function bike(): Glb {
  const buf = readFileSync(file);
  assert.equal(buf.toString('ascii', 0, 4), 'glTF', `${file} is a GLB`);
  assert.equal(buf.toString('ascii', 16, 20), 'JSON');
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + len)) as Glb;
}

function nodeAt(model: Glb, name: string) {
  const n = model.nodes.find((x) => x.name === name);
  assert.ok(n, `node "${name}"`);
  return n;
}

test('motorbike.glb is the downloaded XDiavel, packed into one real-size GLB', () => {
  const model = bike();
  assert.equal(model.materials.length, 1, 'one material so four instanced meshes draw every bike');
  assert.ok(model.materials[0].pbrMetallicRoughness?.baseColorTexture, 'the factory livery is embedded');
  assert.ok(model.materials[0].pbrMetallicRoughness?.metallicRoughnessTexture, 'paint shines and tyres do not');
  assert.ok(model.materials[0].emissiveTexture, 'the lamp lenses can light up');
  assert.ok(model.images?.length && model.images[0].bufferView !== undefined, 'the image is inside the GLB');
  assert.ok(model.images!.every((i) => i.uri === undefined), 'no loose or remote image reference');
  assert.ok(model.buffers?.every((b) => b.uri === undefined), 'no loose buffer');
  for (const m of model.meshes) {
    for (const p of m.primitives) {
      assert.ok(p.attributes.TEXCOORD_0 !== undefined, 'faces point into the livery');
      assert.ok(p.attributes.POSITION !== undefined);
    }
  }
  for (const name of NEEDED) nodeAt(model, name);

  let tris = 0;
  for (const n of model.nodes) {
    if (n.mesh === undefined) continue;
    for (const p of model.meshes[n.mesh].primitives) tris += (model.accessors[p.indices!]?.count ?? 0) / 3;
  }
  // there is one bike in the world, so the download keeps all its faces (cut down, its tank and tyres went lumpy)
  assert.ok(tris > 28000 && tris <= 32000, `${tris} triangles, expected >28000 and <=32000`);

  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const n of model.nodes) {
    if (n.mesh === undefined) continue;
    const at = n.translation ?? [0, 0, 0];
    for (const p of model.meshes[n.mesh].primitives) {
      const a = model.accessors[p.attributes.POSITION];
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], a.min![k] + at[k]);
        hi[k] = Math.max(hi[k], a.max![k] + at[k]);
      }
    }
  }
  const size = hi.map((v, k) => v - lo[k]);
  assert.ok(Math.abs(size[2] - 2.27) < 0.05, `length ${size[2].toFixed(2)}: nothing sticks out ahead of the tyre`);
  assert.ok(Math.abs(size[0] - 1.0) < 0.25, `width ${size[0].toFixed(2)}`);
  assert.ok(Math.abs(size[1] - 1.25) < 0.25, `height ${size[1].toFixed(2)}`);
  assert.ok(lo[1] > -0.02 && lo[1] < 0.12, `lowest point ${lo[1].toFixed(3)}`);
  assert.ok(nodeAt(model, 'wheel_front').translation![2] > nodeAt(model, 'wheel_rear').translation![2], 'front is +z');
});
