// Tree shapes (src/scene/trees.ts) and planting them (buildTrees in src/scene/nature.ts). Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { broadleaf, palm, palmTop, shrub, type BroadleafSpec, type PalmSpec } from '../src/scene/trees.ts';
import { buildTrees, leafyShrubs } from '../src/scene/nature.ts';

const SHADE: BroadleafSpec = { seed: 41, forkHeight: 2.0, trunkRadius: 0.24, crownRadius: 3.1, crownHeight: 3.7, limbs: 4, cards: 100, cardSize: 1.8, barkTile: 1 };
const PALM: PalmSpec = { seed: 44, height: 7.5, trunkRadius: 0.16, fronds: 13, frondLength: 3.6, curve: 0.9, barkTile: 1.3 };

const triangles = (g: THREE.BufferGeometry) => g.getIndex()!.count / 3;

test('a shade tree is a forked trunk under a crown of leaf cards, cheap enough to plant a thousand', () => {
  const t = broadleaf(SHADE);
  assert.equal(triangles(t.leaves), SHADE.cards * 2, 'two triangles per leaf card');
  assert.ok(triangles(t.wood) + triangles(t.leaves) < 420, `${triangles(t.wood) + triangles(t.leaves)} triangles`);
  for (const g of [t.wood, t.leaves]) for (const a of ['position', 'normal', 'uv', 'color']) assert.ok(g.getAttribute(a), `no ${a}`);
  const wood = t.wood.boundingBox!;
  assert.ok(wood.min.y > -0.05 && wood.min.y <= 0, `the trunk's foot is at ${wood.min.y.toFixed(3)} m, not on the ground`);
  const leaves = t.leaves.boundingBox!;
  assert.ok(leaves.min.y > SHADE.forkHeight - 1.5, `leaves hang down to ${leaves.min.y.toFixed(2)} m, under the crown`);
  const reach = SHADE.crownRadius + SHADE.cardSize;
  assert.ok(leaves.max.x < reach && leaves.min.x > -reach && leaves.max.z < reach && leaves.min.z > -reach, 'leaves stray outside the crown');
  assert.ok(leaves.max.x - leaves.min.x > SHADE.crownRadius * 1.5, 'the crown is not as wide as asked');
});

test('the same seed grows the same tree, and another seed a different one', () => {
  const a = broadleaf(SHADE).leaves.getAttribute('position').array;
  const b = broadleaf(SHADE).leaves.getAttribute('position').array;
  const c = broadleaf({ ...SHADE, seed: 42 }).leaves.getAttribute('position').array;
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('leaf cards are shaded darker deep inside the crown than at its edge', () => {
  const t = broadleaf(SHADE);
  const pos = t.leaves.getAttribute('position');
  const col = t.leaves.getAttribute('color');
  const centreY = SHADE.forkHeight - 0.15 * SHADE.crownHeight + SHADE.crownHeight / 2;
  let inner = 0;
  let innerN = 0;
  let outer = 0;
  let outerN = 0;
  for (let i = 0; i < pos.count; i++) {
    const d = Math.hypot(pos.getX(i) / SHADE.crownRadius, (pos.getY(i) - centreY) / (SHADE.crownHeight / 2), pos.getZ(i) / SHADE.crownRadius);
    if (d < 0.55) [inner, innerN] = [inner + col.getX(i), innerN + 1];
    if (d > 0.9) [outer, outerN] = [outer + col.getX(i), outerN + 1];
  }
  assert.ok(innerN > 0 && outerN > 0);
  assert.ok(inner / innerN < outer / outerN - 0.1, `inside ${(inner / innerN).toFixed(2)}, edge ${(outer / outerN).toFixed(2)}`);
});

test('a palm\'s fronds spring from the top of its curved trunk and droop below it', () => {
  const t = palm(PALM);
  const top = palmTop(PALM);
  const pos = t.leaves.getAttribute('position');
  let fromTop = 0;
  let lowest = Infinity;
  for (let i = 0; i < pos.count; i++) {
    if (Math.hypot(pos.getX(i) - top.x, pos.getY(i) - top.y, pos.getZ(i) - top.z) < 0.05) fromTop++;
    lowest = Math.min(lowest, pos.getY(i));
  }
  assert.ok(fromTop >= PALM.fronds, 'every frond starts at the crown');
  assert.ok(lowest < top.y - 1.5, 'no frond hangs down');
  assert.ok(triangles(t.wood) + triangles(t.leaves) < 700, `${triangles(t.wood) + triangles(t.leaves)} triangles`);
  assert.ok(t.wood.boundingBox!.max.y >= PALM.height, 'the trunk falls short of the crown');
});

test('a distant tree is the same tree for well under half the triangles', () => {
  for (const [near, far] of [[broadleaf(SHADE), broadleaf(SHADE, 'far')], [palm(PALM), palm(PALM, 'far')]]) {
    const [n, f] = [triangles(near.wood) + triangles(near.leaves), triangles(far.wood) + triangles(far.leaves)];
    assert.ok(f < n * 0.5, `far ${f} vs near ${n} triangles`);
    assert.equal(far.trunkRadius, near.trunkRadius);
    const [a, b] = [near.leaves.boundingBox!, far.leaves.boundingBox!];
    assert.ok(Math.abs(a.max.y - b.max.y) < 1.2 && Math.abs(a.min.y - b.min.y) < 1.2, 'the distant crown is another shape');
  }
});

test('leafy shrubs are placed like kit.ts placed, one leaf-card ball each, every one its own colour', () => {
  const specs = [
    { x: 1, y: 0.9, z: 2, scale: [0.75, 0.8, 0.75] as [number, number, number], rotY: 1, color: 0x4a8a2c },
    { x: 4, y: 0.6, z: 2, scale: 0.5, color: 0x7f9a2a },
  ];
  const mesh = leafyShrubs('test shrubs', specs, 0x3c7a2a);
  assert.equal(mesh.name, 'test shrubs');
  assert.equal(mesh.count, specs.length);
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(0, m);
  const at = new THREE.Vector3().setFromMatrixPosition(m);
  assert.deepEqual([at.x, at.y, at.z].map((v) => +v.toFixed(6)), [1, 0.9, 2]);
  const [a, b] = [new THREE.Color(), new THREE.Color()];
  mesh.getColorAt(0, a);
  mesh.getColorAt(1, b);
  assert.notDeepEqual(a.toArray(), b.toArray(), 'both shrubs got one colour');
  const box = shrub(91).boundingBox!;
  assert.ok(box.max.y > 0.9 && box.max.y < 1.6 && box.min.y < -0.9, 'the shrub is not a ball of radius about 1');
});

test('buildTrees plants each kind as two batched meshes and returns a solid outline per trunk', () => {
  const scene = new THREE.Scene();
  const spots = [
    { x: 0, z: 0, kind: 'shade' as const },
    { x: 10, z: 0, kind: 'shade' as const, size: 1.3 },
    { x: 20, z: 0, kind: 'tall' as const },
    { x: 30, z: 0, kind: 'palm' as const },
  ];
  const rings = buildTrees(scene, spots);
  assert.equal(rings.length, spots.length);
  for (const [i, r] of rings.entries()) {
    const half = (r[2] - r[0]) / 2;
    assert.ok(half > 0.08 && half < 0.6, `trunk ${i} is ${(2 * half).toFixed(2)} m thick`);
    assert.ok(Math.abs((r[0] + r[2]) / 2 - spots[i].x) < 1e-9, 'outline off its tree');
  }
  const crowns = scene.children.filter((o) => o.name.endsWith('tree crowns')) as THREE.BatchedMesh[];
  const trunks = scene.children.filter((o) => o.name.endsWith('tree trunks')) as THREE.BatchedMesh[];
  assert.equal(crowns.length, trunks.length);
  assert.equal(crowns.reduce((n, m) => n + m.instanceCount, 0), spots.length);
  for (const m of [...crowns, ...trunks]) assert.ok(m.isBatchedMesh, `${m.name} is not batched`);
});
