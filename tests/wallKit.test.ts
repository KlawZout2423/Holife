// The town's wall surfaces (wallKit.ts) and the shop fronts built with them (shops.ts). Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { APPROACH } from '../src/scene/layout.ts';
import { QuadBatch } from '../src/scene/quadBatch.ts';
import { buildShops, SHOP_INTERIORS } from '../src/scene/shops.ts';
import { DADO, townWall, wallNumbers, WALL_KINDS, type WallKind } from '../src/scene/wallKit.ts';

const scene = new THREE.Scene();
buildShops(scene);
const mesh = (name: string) => scene.getObjectByName(name) as THREE.Mesh;

/** Every triangle of a mesh: its three corners. */
function triangles(m: THREE.Mesh): THREE.Vector3[][] {
  const p = m.geometry.getAttribute('position');
  return Array.from({ length: p.count / 3 }, (_, t) => [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, t * 3 + k)));
}

/** Width and height of a JPEG, from its frame header. */
function jpegSize(path: string): [number, number] {
  const b = readFileSync(path);
  for (let i = 2; i < b.length; ) {
    const marker = b[i + 1];
    if (marker >= 0xc0 && marker <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw new Error(`${path}: no size`);
}

test('the kinds of wall are in the order the photos are packed in, a square layer each', () => {
  const py = readFileSync('tools/build_walls.py', 'utf8');
  const packed = [...py.slice(py.indexOf('LAYERS = [')).matchAll(/^ {4}\('(\w+)', '/gm)].map((m) => m[1]);
  assert.deepEqual(Object.keys(WALL_KINDS), packed);
  Object.values(WALL_KINDS).forEach((k, i) => assert.equal(k.layer, i));
  for (const file of ['photos', 'paint']) {
    const [w, h] = jpegSize(`public/textures/walls/${file}.jpg`);
    assert.equal(h, w * packed.length, `${file}.jpg is ${w} x ${h}`);
  }
});

test('the four numbers at a corner keep the painted band and the seed apart', () => {
  const [layer, base, top, mixed] = wallNumbers({ kind: 'block', base: 0.5, top: 4, seed: 1, dado: 3 });
  assert.deepEqual([layer, base, top, Math.floor(mixed)], [WALL_KINDS.block.layer, 0.5, 4, 3]);
  assert.ok(mixed % 1 > 0.99);
});

test('a house keeps its wall from load to load; bare walls have no painted band; campus blocks are not coming apart', () => {
  const seen = new Set<WallKind>();
  for (let id = 1; id < 4000; id += 7) {
    const w = townWall(id, false, id % 2 === 0);
    assert.deepEqual(w, townWall(id, false, id % 2 === 0));
    assert.ok(w.dado >= 0 && w.dado < DADO.length && w.seed >= 0 && w.seed < 1);
    if (w.kind === 'cement' || w.kind === 'block') assert.equal(w.dado, 0);
    seen.add(w.kind);
    assert.ok(['paint', 'aged', 'mossy'].includes(townWall(id, true, true).kind));
  }
  for (const k of ['paint', 'aged', 'flaked', 'peeling', 'mossy', 'cement', 'block'] as const) assert.ok(seen.has(k), `no ${k} wall in town`);
});

test('a batch asks for its material before its first face, and gives every corner one', () => {
  const b = new QuadBatch();
  b.wear({ kind: 'paint', base: 0, top: 3 }).box(0, 1, 0, 1, 0, 1, 0xffffff);
  const g = b.geometry();
  assert.equal(g.getAttribute('wallLook').count, g.getAttribute('position').count);
  assert.equal(g.getAttribute('position').count, 36);
  const late = new QuadBatch();
  late.box(0, 1, 0, 1, 0, 1, 0xffffff);
  assert.throws(() => late.wear({ kind: 'paint', base: 0, top: 3 }));
});

test('every face of the fronts looks out of its box: none is inside out', () => {
  for (const name of ['shop fronts', 'shop glass']) {
    const m = mesh(name);
    const n = m.geometry.getAttribute('normal');
    triangles(m).forEach(([a, b, c], t) => {
      const face = b.clone().sub(a).cross(c.clone().sub(a));
      assert.ok(face.length() > 1e-9, `${name}: triangle ${t} has no area`);
      assert.ok(face.dot(new THREE.Vector3().fromBufferAttribute(n, t * 3)) > 0, `${name}: triangle ${t} faces the wrong way`);
    });
  }
});

test('no post hangs in the air: each one stands on the apron', () => {
  // The old posts and door frames were drawn from their middles up, and floated a metre over the pavement.
  const bays = scene.getObjectByName('shops')!.userData.lamps as { front: number; z: number; w: number }[];
  const tris = triangles(mesh('shop fronts'));
  let posts = 0;
  for (const b of bays) {
    const tall = tris.filter((t) => {
      const y = t.map((v) => v.y);
      return t.every((v) => v.x > b.front + 1.2 && Math.abs(v.z - b.z) < b.w / 2) && Math.max(...y) - Math.min(...y) > 1.5;
    });
    for (const t of tall) assert.ok(Math.min(...t.map((v) => v.y)) <= 0.121, `bay at z ${b.z}: a post starts ${Math.min(...t.map((v) => v.y)).toFixed(2)} m up`);
    posts += tall.length / 8; // four sides of two triangles
  }
  assert.equal(posts, 10, 'two posts under each of the five lean-tos');
});

test('an open shop can be walked into: nothing is drawn across its doorway below its head', () => {
  for (const s of SHOP_INTERIORS) {
    for (const name of ['shop fronts', 'shop glass']) {
      const across = triangles(mesh(name)).filter((t) => {
        const z = t.map((v) => v.z);
        const x = t.map((v) => v.x);
        const y = t.map((v) => v.y);
        const middle = Math.max(...z) > s.door.z - s.door.width / 2 + 0.06 && Math.min(...z) < s.door.z + s.door.width / 2 - 0.06;
        return middle && Math.max(...x) <= s.front + 0.5 && Math.max(...x) >= s.front - 0.2 && Math.max(...y) > 0.35 && Math.min(...y) < 2.25;
      });
      assert.equal(across.length, 0, `bay ${s.bay}: ${across.length} triangles of ${name} across the doorway`);
    }
    assert.ok(s.ceiling > 2.6 && s.ceiling < 3.06, 'the ground floor has a ceiling of its own');
  }
});

test('the windows are real: the glass stands back in a hole in the wall, with nothing but its bars in front', () => {
  const bays = scene.getObjectByName('shops')!.userData.lamps as { front: number; z: number; w: number }[];
  const front = triangles(mesh('shop fronts'));
  const glass = triangles(mesh('shop glass'));
  let panes = 0;
  for (const b of bays) {
    const mine = glass.filter((t) => Math.abs((t[0].z + t[1].z + t[2].z) / 3 - b.z) < b.w / 2);
    for (const t of mine) {
      assert.ok(t.every((v) => v.x > b.front && v.x < b.front + 0.07), `bay at z ${b.z}: glass at x ${t.map((v) => v.x.toFixed(3))}, wall from ${b.front.toFixed(3)} to ${(b.front + 0.12).toFixed(3)}`);
    }
    panes += mine.length;
    // Over the middle of each pane, the only thing further out than the glass is thin: bars, not wall.
    const wall = front.filter((t) => t.every((v) => Math.abs(v.x - (b.front + 0.12)) < 1e-4) && Math.abs((t[0].z + t[1].z + t[2].z) / 3 - b.z) < b.w / 2);
    assert.ok(wall.length >= 6, `bay at z ${b.z}: no wall face at the front`);
    const at = new THREE.Vector3();
    for (const t of mine) {
      const c = t[0].clone().add(t[1]).add(t[2]).divideScalar(3);
      for (const w of wall) {
        const flat = new THREE.Triangle(...(w.map((v) => new THREE.Vector3(v.z, v.y, 0)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]));
        assert.ok(!flat.containsPoint(at.set(c.z, c.y, 0)), `bay at z ${b.z}: the wall is drawn across a window`);
      }
    }
  }
  assert.ok(panes > 60, `only ${panes} pieces of glass`);
});

test('every shut shop has a real shutter in its doorway, every open one has none', () => {
  const bays = scene.getObjectByName('shops')!.userData.lamps as { front: number; z: number; w: number }[];
  const props = scene.getObjectByName('shop props (placements)')!.userData.props as { name: string; p: { x: number; z: number; y?: number } }[];
  const open = new Set(SHOP_INTERIORS.map((s) => s.bay));
  bays.forEach((b, i) => {
    const n = props.filter((o) => o.name === 'shutter' && Math.abs(o.p.z - b.z) < b.w / 2).length;
    assert.equal(n, open.has(i) ? 0 : 1, `bay ${i}`);
  });
});

test('what stands out on the aprons stays against the wall, off the walkway and out of the doorways', () => {
  const bays = scene.getObjectByName('shops')!.userData.lamps as { front: number; z: number; w: number }[];
  const props = scene.getObjectByName('shop props (placements)')!.userData.props as { name: string; p: { x: number; z: number; y?: number } }[];
  let out = 0;
  for (const { name, p } of props) {
    const b = bays.find((q) => Math.abs(p.z - q.z) < q.w / 2)!;
    assert.ok(b, `${name} belongs to no shop`);
    if (['shutter', 'meterBox', 'aircon'].includes(name) || p.x < b.front) continue;
    out++;
    assert.ok(p.x < b.front + 1, `${name} at z ${p.z.toFixed(2)} stands ${(p.x - b.front).toFixed(2)} m out`);
    assert.ok(Math.abs(p.z - b.z) > Math.min(2.5, b.w * 0.55) / 2 + 0.1, `${name} at z ${p.z.toFixed(2)} is in front of the door`);
  }
  assert.ok(out >= 15, `only ${out} things outside the shops`);
});

test('the row gives the night lamps a place under every canopy', () => {
  const lamps = scene.getObjectByName('shops')!.userData.lamps as { front: number; z: number; w: number }[];
  assert.equal(lamps.length, (scene.getObjectByName('shops')!.userData.fronts as number[]).length);
  for (const l of lamps) assert.ok(l.z > APPROACH.shopStrip.fromZ && l.z < APPROACH.shopStrip.toZ && l.w >= 4);
});
