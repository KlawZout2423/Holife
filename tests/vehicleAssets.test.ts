// The downloaded cars (tools/build_vehicle_glbs.py): each GLB is a one-material model with separate wheels and seat
// empties, facing +z, standing on the ground at the real car's size, finished from a palette texture (colour,
// roughness/metalness, clear coat) with baked occlusion in its vertex colours, so vehicleFleets.ts can batch it in one
// draw call and still look like a car.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAR_SPECS } from '../src/scene/vehicleSpecs.ts';

interface Glb {
  nodes: { name: string; translation?: number[]; mesh?: number }[];
  meshes: { primitives: { attributes: { POSITION: number; COLOR_0?: number; TEXCOORD_0?: number }; indices?: number }[] }[];
  accessors: { count: number; min?: number[]; max?: number[] }[];
  materials: {
    name: string;
    doubleSided?: boolean;
    pbrMetallicRoughness?: { baseColorTexture?: object; metallicRoughnessTexture?: object };
    normalTexture?: object;
    occlusionTexture?: object;
    extensions?: { KHR_materials_clearcoat?: { clearcoatTexture?: object } };
  }[];
  images?: { mimeType?: string }[];
}

const CARS = {
  // [guess] triangle caps: the bodies stay whole (a 1-2% reduction tore their panels), but one car stays cheap
  'r8.glb': { length: 4.42, width: 1.97, height: 1.2, triangles: 75000, minTriangles: 65000, passengers: 1 },
  // the real Shelby GT500 (2020): 4.82 m long, 2.08 m wide over the mirrors, 1.36 m tall, 2.72 m wheelbase
  'gt500.glb': { length: 4.8, width: 2.0, height: 1.3, triangles: 105000, minTriangles: 90000, passengers: 3 },
  'bus.glb': { length: 8.98, width: 2.39, height: 2.7, triangles: 80000, minTriangles: 0, passengers: 8 },
} as const;

function glb(name: keyof typeof CARS): Glb {
  const buf = readFileSync(`public/models/${name}`);
  assert.equal(buf.toString('ascii', 0, 4), 'glTF', `${name} is a GLB`);
  const len = buf.readUInt32LE(12);
  assert.equal(buf.toString('ascii', 16, 20), 'JSON');
  return JSON.parse(buf.toString('utf8', 20, 20 + len)) as Glb;
}

function nodeAt(model: Glb, name: string) {
  const n = model.nodes.find((x) => x.name === name);
  assert.ok(n, `node "${name}"`);
  return n;
}

for (const [file, want] of Object.entries(CARS) as [keyof typeof CARS, (typeof CARS)[keyof typeof CARS]][]) {
  test(`${file} has one small material, a body, four wheels and the seats`, () => {
    const model = glb(file);
    assert.equal(model.materials.length, 1, 'one material so one BatchedMesh draws it');
    const mat = model.materials[0];
    assert.ok(mat.pbrMetallicRoughness?.baseColorTexture, 'a palette of colours');
    assert.ok(mat.pbrMetallicRoughness?.metallicRoughnessTexture, 'a palette of roughness and metalness');
    assert.ok(mat.extensions?.KHR_materials_clearcoat?.clearcoatTexture, 'a clear coat on the paint and glass');
    assert.ok(!mat.doubleSided, 'one-sided, so the windows are clear from the driver seat');
    for (const m of model.meshes) {
      for (const p of m.primitives) {
        assert.ok(p.attributes.TEXCOORD_0 !== undefined, 'every face points into the palette');
        assert.ok(p.attributes.COLOR_0 !== undefined, 'baked occlusion in the vertex colours');
      }
    }
    for (const n of ['body', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'seat_driver']) nodeAt(model, n);
    // the doors swing on their hinges (vehicleSpecs.ts doors): a node per door, at its hinge
    const key = file.replace('.glb', '') as keyof typeof CAR_SPECS;
    for (const d of CAR_SPECS[key].doors) {
      const at = nodeAt(model, d.side > 0 ? 'door_l' : 'door_r').translation!;
      assert.ok(Math.abs(at[0] - d.x) < 0.02 && Math.abs(at[2] - d.z) < 0.02, `${file} ${d.side > 0 ? 'left' : 'right'} door hinged where the spec says`);
    }
    for (let i = 0; i < want.passengers; i++) nodeAt(model, `seat_passenger_${i}`);

    let tris = 0;
    for (const n of model.nodes) {
      if (n.mesh === undefined) continue;
      for (const p of model.meshes[n.mesh].primitives) tris += (model.accessors[p.indices!]?.count ?? 0) / 3;
    }
    assert.ok(tris > want.minTriangles && tris <= want.triangles, `${file}: ${tris} triangles, expected >${want.minTriangles} and <=${want.triangles}`);

    const bounds = (nodes: Glb['nodes']) => {
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (const n of nodes) {
        const at = n.translation ?? [0, 0, 0];
        for (const p of model.meshes[n.mesh!].primitives) {
          const a = model.accessors[p.attributes.POSITION];
          for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k], a.min![k] + at[k]);
            hi[k] = Math.max(hi[k], a.max![k] + at[k]);
          }
        }
      }
      return { lo, hi };
    };
    const bodyBounds = bounds([nodeAt(model, 'body')]);
    const size = bodyBounds.hi.map((v, k) => v - bodyBounds.lo[k]);
    assert.ok(Math.abs(size[2] - want.length) < 0.8, `${file}: length ${size[2].toFixed(2)}`);
    assert.ok(Math.abs(size[0] - want.width) < 0.6, `${file}: width ${size[0].toFixed(2)}`);
    assert.ok(Math.abs(size[1] - want.height) < 0.6, `${file}: height ${size[1].toFixed(2)}`);
    const all = bounds(model.nodes.filter((n) => n.mesh !== undefined)).lo;
    assert.ok(all[1] > -0.02 && all[1] < 0.12, `${file}: lowest point ${all[1].toFixed(3)}`);
    assert.ok(nodeAt(model, 'wheel_fl').translation![2] > nodeAt(model, 'wheel_rl').translation![2], 'front is +z');
  });
}
