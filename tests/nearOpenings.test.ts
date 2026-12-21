// The houses' built windows and doors, which follow the eye (nearOpenings.ts). Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { NEAR_OPENINGS, NearOpenings, nearUnit, type NearKind } from '../src/scene/nearOpenings.ts';

const KINDS: readonly NearKind[] = ['louvre', 'campus', 'sliding', 'shutter', 'steel', 'wood', 'inside', 'curtains'];

/** A street of houses: a window every 3 m along both sides for 600 m, and a door every 12 m. */
function street(): { scene: THREE.Scene; near: NearOpenings } {
  const scene = new THREE.Scene();
  const near = new NearOpenings();
  for (let z = 0; z < 600; z += 3) {
    near.add('louvre', -8, 0.95, z, 1, 0);
    near.add('sliding', 8, 0.95, z, -1, 0);
    if (z % 12 === 0) near.add('steel', -8, 0, z + 1.5, 1, 0, 0x2f6b45);
  }
  near.addTo(scene);
  return { scene, near };
}
const shown = (scene: THREE.Scene, name: string): THREE.Vector3[] => {
  const m = scene.getObjectByName(name) as THREE.InstancedMesh;
  const at = new THREE.Matrix4();
  return Array.from({ length: m.count }, (_, i) => {
    m.getMatrixAt(i, at);
    return new THREE.Vector3().setFromMatrixPosition(at);
  });
};

test('a built window stands over its picture and within its surround, and is light enough to have hundreds of', () => {
  for (const kind of KINDS) {
    const { solid, glass } = nearUnit(kind);
    let triangles = 0;
    for (const g of [solid, glass]) {
      if (!g) continue;
      const p = g.getAttribute('position');
      const n = g.getAttribute('normal');
      triangles += p.count / 3;
      const [a, b, c, f] = [0, 0, 0, 0].map(() => new THREE.Vector3());
      for (let i = 0; i < p.count; i += 3) {
        a.fromBufferAttribute(p, i);
        b.fromBufferAttribute(p, i + 1);
        c.fromBufferAttribute(p, i + 2);
        const face = b.sub(a).cross(c.sub(a));
        assert.ok(face.length() > 1e-9 && face.dot(f.fromBufferAttribute(n, i)) > 0, `${kind}: a face with no area or inside out`);
      }
      g.computeBoundingBox();
      assert.ok(g.boundingBox!.min.z >= 0 && g.boundingBox!.max.z <= NEAR_OPENINGS.out + 0.05, `${kind} reaches from ${g.boundingBox!.min.z} to ${g.boundingBox!.max.z}`);
    }
    glass?.computeBoundingBox();
    if (glass) assert.ok(glass.boundingBox!.min.z > 0.045, `${kind}: its glass is behind the picture on the wall`);
    assert.ok(triangles < 240, `${kind}: ${triangles} triangles`);
  }
});

test('only the openings near the eye are shown, they follow it, and each faces out of its wall', () => {
  const { scene, near } = street();
  near.update(0, 1.7, 100);
  const first = shown(scene, 'near louvre');
  const expected = Array.from({ length: 200 }, (_, k) => k * 3).filter((z) => Math.hypot(8, 1.7 - 0.95, z - 100) <= NEAR_OPENINGS.reach).length;
  assert.equal(first.length, expected);
  assert.equal(shown(scene, 'near louvre: glass').length, expected, 'the glass goes with its frame');
  near.update(0, 1.7, 101);
  assert.deepEqual(shown(scene, 'near louvre'), first, 'looked up again after one metre');
  near.update(0, 1.7, 400);
  assert.ok(shown(scene, 'near louvre').every((p) => Math.abs(p.z - 400) <= NEAR_OPENINGS.reach), 'left behind');
  const at = new THREE.Matrix4();
  for (const [name, x] of [['near louvre', 1], ['near sliding', -1]] as const) {
    (scene.getObjectByName(name) as THREE.InstancedMesh).getMatrixAt(0, at);
    const out = new THREE.Vector3(0, 0, 1).transformDirection(at);
    assert.ok(out.distanceTo(new THREE.Vector3(x, 0, 0)) < 1e-6, `${name} faces ${out.toArray()}`);
  }
});

test('a crowd of windows is cut to the nearest, and a steel door takes its own paint', () => {
  const scene = new THREE.Scene();
  const near = new NearOpenings();
  for (let k = 0; k < 900; k++) near.add('louvre', (k % 30) - 15, 1, Math.floor(k / 30) - 15, 0, 1);
  near.add('steel', 2, 0, 2, 0, 1, 0x2f6b45);
  near.addTo(scene);
  near.update(0, 1, 0);
  const at = shown(scene, 'near louvre');
  assert.equal(at.length, NEAR_OPENINGS.most);
  assert.ok(Math.max(...at.map((p) => Math.hypot(p.x, p.z))) < 8, 'not the nearest ones');
  const paint = new THREE.Color();
  (scene.getObjectByName('near steel') as THREE.InstancedMesh).getColorAt(0, paint);
  assert.equal(paint.getHex(), 0x2f6b45);
});
