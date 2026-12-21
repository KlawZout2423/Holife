// StaticBatch (scene/props.ts): the baked meshes of placed parts, and the indexed kind the real props use so the
// town's furniture doesn't fill the laptop's memory. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ChunkedBatch, StaticBatch } from '../src/scene/props.ts';

const EPS = 1e-5;
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < EPS, `${what}: ${a} vs ${b}`);

/** The mesh's triangles as world-space corner triples (with normals, colours and uvs), however it is stored. */
function triangles(mesh: THREE.Mesh): number[][] {
  const g = mesh.geometry;
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const c = g.getAttribute('color');
  const uv = g.getAttribute('uv');
  const index = g.getIndex();
  const count = index ? index.count : p.count;
  const out: number[][] = [];
  for (let k = 0; k < count; k += 3) {
    const tri: number[] = [];
    for (let j = 0; j < 3; j++) {
      const i = index ? index.getX(k + j) : k + j;
      tri.push(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), c.getX(i), c.getY(i), c.getZ(i));
      if (uv) tri.push(uv.getX(i), uv.getY(i));
    }
    out.push(tri);
  }
  return out;
}

function sameTriangles(a: number[][], b: number[][], what: string): void {
  assert.equal(a.length, b.length, `${what}: triangle count`);
  for (let t = 0; t < a.length; t++) {
    assert.equal(a[t].length, b[t].length, `${what}: triangle ${t} size`);
    for (let k = 0; k < a[t].length; k++) near(a[t][k], b[t][k], `${what}: triangle ${t} value ${k}`);
  }
}

const material = new THREE.MeshBasicMaterial();
const at = (x: number, y: number, z: number, yaw: number, s: number) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(s, s * 2, s));

test('the plain batch bakes loose triangles, each part moved, turned, scaled and coloured, as it always has', () => {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const m = at(3, 1, -2, 0.7, 1.5);
  const b = new StaticBatch();
  b.add(box, m, 0x336699);
  const mesh = b.mesh('test', material);
  const g = mesh.geometry;
  assert.equal(g.getIndex(), null);
  assert.equal(g.getAttribute('position').count, 36);
  // What the old number-array version made: the box's loose triangles through the matrix, normals turned with it.
  const loose = box.toNonIndexed();
  const nm = new THREE.Matrix3().getNormalMatrix(m);
  const colour = new THREE.Color(0x336699);
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const c = g.getAttribute('color');
  const v = new THREE.Vector3();
  for (let i = 0; i < 36; i++) {
    v.fromBufferAttribute(loose.getAttribute('position'), i).applyMatrix4(m);
    near(p.getX(i), Math.fround(v.x), 'x');
    near(p.getY(i), Math.fround(v.y), 'y');
    near(p.getZ(i), Math.fround(v.z), 'z');
    v.fromBufferAttribute(loose.getAttribute('normal'), i).applyMatrix3(nm).normalize();
    near(n.getX(i), v.x, 'nx');
    near(n.getY(i), v.y, 'ny');
    near(n.getZ(i), v.z, 'nz');
    near(c.getX(i), colour.r, 'r');
    near(c.getZ(i), colour.b, 'b');
  }
  assert.ok(g.getAttribute('position').array instanceof Float32Array);
  assert.equal(g.getAttribute('uv').count, 36, 'the box\'s own uvs ride along');
});

test('the indexed batch draws the very same triangles from the parts\' shared corners', () => {
  const parts: [THREE.BufferGeometry, THREE.Matrix4, number][] = [
    [new THREE.BoxGeometry(1, 2, 3), at(0, 0, 0, 0, 1), 0xff0000],
    [new THREE.CylinderGeometry(0.5, 0.7, 2, 12), at(10, 0, 4, 1.1, 0.8), 0x00ff00],
    [new THREE.BoxGeometry(1, 1, 1), at(-5, 2, 7, 2.5, 2), 0x0000ff],
  ];
  const loose = new StaticBatch();
  const indexed = new StaticBatch({ indexed: true });
  for (const [g, m, c] of parts) {
    loose.add(g, m, c);
    indexed.add(g, m, c);
  }
  const a = loose.mesh('loose', material);
  const b = indexed.mesh('indexed', material);
  assert.ok(b.geometry.getIndex(), 'indexed');
  sameTriangles(triangles(a), triangles(b), 'indexed vs loose');
  const corners = parts.reduce((s, [g]) => s + g.getAttribute('position').count, 0);
  assert.equal(b.geometry.getAttribute('position').count, corners, 'one corner per corner of the parts, not three a triangle');
  // Boxes share little (24 corners for 12 triangles); the props' models about 1.1 corners a triangle, not 3.
  assert.ok(b.geometry.getAttribute('position').count < a.geometry.getAttribute('position').count * 0.8);
});

test('a part without normals is shaded flat either way, and loose triangles stay loose', () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 1, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 3, 4, 5]);
  const loose = new StaticBatch();
  const indexed = new StaticBatch({ indexed: true });
  loose.add(g, new THREE.Matrix4(), 0xffffff);
  indexed.add(g, new THREE.Matrix4(), 0xffffff);
  sameTriangles(triangles(loose.mesh('a', material)), triangles(indexed.mesh('b', material)), 'flat normals');
});

test('triangles() and white-marked corners still come out as before', () => {
  const b = new StaticBatch();
  b.triangles([0, 0, 0, 0, 0, 1, 1, 0, 0], 0x804020, [0, 1, 0]);
  const g = new THREE.BoxGeometry(1, 1, 1);
  const white = new Float32Array(g.getAttribute('position').count);
  white.fill(1, 0, 4);
  g.setAttribute('aWhite', new THREE.BufferAttribute(white, 1));
  b.add(g, new THREE.Matrix4(), 0x102030);
  const mesh = b.mesh('t', material);
  const n = mesh.geometry.getAttribute('normal');
  for (let i = 0; i < 3; i++) near(n.getY(i), 1, 'lit as up');
  const c = mesh.geometry.getAttribute('color');
  const shade = new THREE.Color(0x102030);
  let whites = 0;
  for (let i = 3; i < c.count; i++) if (Math.abs(c.getX(i) - 1) < EPS) whites++;
  assert.ok(whites > 0 && whites < c.count - 3, `${whites} white corners`);
  assert.ok([...Array(c.count - 3).keys()].some((i) => Math.abs(c.getX(i + 3) - shade.r) < EPS));
  assert.equal(b.empty, false);
  assert.equal(new StaticBatch().empty, true);
});

test('storage sized by expect() is used as it is, with no copy; without it the batch still grows to fit', () => {
  const g = new THREE.CylinderGeometry(0.3, 0.3, 1, 16);
  const planned = new StaticBatch({ indexed: true });
  for (let k = 0; k < 50; k++) planned.expect(g);
  for (let k = 0; k < 50; k++) planned.add(g, at(k, 0, 0, k, 1), 0xffffff);
  const mesh = planned.mesh('planned', material);
  const pos = mesh.geometry.getAttribute('position');
  assert.equal(pos.count, 50 * g.getAttribute('position').count);
  assert.equal(pos.array.length, pos.count * 3, 'exactly full');
  assert.equal(mesh.geometry.getIndex()!.count, 50 * g.getIndex()!.count);
  assert.ok(mesh.geometry.getIndex()!.array instanceof Uint16Array, 'small enough for 16-bit indices');

  // Over 65 535 corners the indices are 32-bit, and growing from nothing keeps every part.
  const grown = new StaticBatch({ indexed: true });
  const parts = Math.ceil(70000 / g.getAttribute('position').count);
  for (let k = 0; k < parts; k++) grown.add(g, at(k % 100, 0, Math.floor(k / 100), 0, 1), 0xffffff);
  const big = grown.mesh('big', material);
  assert.equal(big.geometry.getAttribute('position').count, parts * g.getAttribute('position').count);
  assert.ok(big.geometry.getIndex()!.array instanceof Uint32Array);
  const last = big.geometry.getIndex()!.getX(big.geometry.getIndex()!.count - 1);
  assert.ok(last < big.geometry.getAttribute('position').count, 'every index points at a corner');
  const p = big.geometry.getAttribute('position');
  const z = Math.floor((parts - 1) / 100);
  assert.ok(Math.abs(p.getZ(p.count - 1) - z) < 0.31, 'the last part is where it was put');
});

test('ChunkedBatch hands its squares the options it was given', () => {
  const chunks = new ChunkedBatch(48, { indexed: true });
  chunks.at(5, 5).add(new THREE.BoxGeometry(1, 1, 1), new THREE.Matrix4(), 0xffffff);
  const scene = new THREE.Scene();
  assert.equal(chunks.addTo(scene, 'squares', material, 60), 1);
  const lod = scene.children[0] as THREE.LOD;
  const mesh = lod.levels[0].object as THREE.Mesh;
  assert.ok(mesh.geometry.getIndex(), 'indexed square');
  assert.equal(mesh.geometry.getAttribute('position').count, 24);
});
