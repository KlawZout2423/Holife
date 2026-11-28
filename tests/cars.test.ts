// Car models (src/scene/cars.ts). Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildCars, CAR_SIZE, carParts, HATCH, MINIBUS, PARTS, PICKUP, SALOON, section, SUV, type CarKind, type CarSpec } from '../src/scene/cars.ts';

const KINDS: [CarKind, CarSpec][] = [['saloon', SALOON], ['hatch', HATCH], ['taxi', SALOON], ['trotro', MINIBUS], ['suv', SUV], ['pickup', PICKUP]];
const triangles = (g: THREE.BufferGeometry) => g.getAttribute('position').count / 3;

test('every car is the size of its real model, stands on its tyres, and has glass, lamps, trim and wheels', () => {
  for (const [kind, s] of KINDS) {
    const parts = carParts(kind);
    const box = new THREE.Box3();
    for (const p of PARTS) {
      assert.ok(triangles(parts[p]) > 0, `${kind} has no ${p}`);
      box.union(parts[p].boundingBox!);
    }
    const top = Math.max(...s.top.map(([, y]) => y));
    assert.ok(Math.abs(box.max.y - top) < 0.08, `${kind} is ${box.max.y.toFixed(2)} m tall, not ${top}`);
    assert.ok(Math.abs(box.min.y) < 0.01, `${kind}'s lowest point is at ${box.min.y.toFixed(3)} m`);
    assert.ok(Math.abs(box.max.z - box.min.z - s.length) < 0.15, `${kind} is ${(box.max.z - box.min.z).toFixed(2)} m long`);
    const width = box.max.x - box.min.x;
    assert.ok(width > 2 * s.halfWidth - 0.05 && width < 2 * s.halfWidth + 0.35, `${kind} is ${width.toFixed(2)} m wide with mirrors`);
    const total = PARTS.reduce((n, p) => n + triangles(parts[p]), 0);
    assert.ok(total < 8000, `${kind} has ${total} triangles`);
  }
});

test('the body faces outwards: right-hand paint lit from +x, the bonnet from above, the nose from the front', () => {
  for (const [kind] of KINDS) {
    const g = carParts(kind).paint;
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    let right = 0;
    let up = 0;
    let front = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getX(i) > 0.7 && Math.abs(pos.getZ(i)) < 1) right += Math.sign(nor.getX(i));
      if (Math.abs(pos.getX(i)) < 0.2 && pos.getY(i) > 0.6) up += Math.sign(nor.getY(i));
      if (pos.getZ(i) > 0 && Math.abs(nor.getZ(i)) > 0.9) front += Math.sign(nor.getZ(i));
    }
    assert.ok(right > 0, `${kind}: the right side faces in`);
    assert.ok(up > 0, `${kind}: the top faces down`);
    assert.ok(front > 0, `${kind}: the front faces backwards`);
  }
});

test('the cabin is narrower than the body, and the sides tuck in at the sill', () => {
  const mid = section(SALOON, -0.4);
  const [, , sill, widest, , , , , roofEdge] = mid.points;
  assert.ok(roofEdge[0] < widest[0] - 0.15, 'no tumblehome');
  assert.ok(sill[0] < widest[0], 'the side does not tuck in');
  assert.ok(mid.top > 1.4 && mid.belt < 1.05, 'the cabin is not above the belt line');
  const arch = section(SALOON, SALOON.axles[0]);
  assert.ok(arch.bottom > SALOON.wheelRadius * 2, 'no wheel arch over the front wheel');
});

test('a taxi has orange-yellow corners; a private saloon has none', () => {
  const orange = (g: THREE.BufferGeometry) => {
    const c = g.getAttribute('color');
    let n = 0;
    for (let i = 0; i < c.count; i++) if (c.getX(i) > 0.9 && c.getY(i) < 0.6 && c.getZ(i) < 0.2) n++;
    return n;
  };
  assert.ok(orange(carParts('taxi').paint) > 100, 'the taxi has no orange corners');
  assert.equal(orange(carParts('saloon').paint), 0);
});

test('buildCars puts each kind in one instanced mesh per material, each car its own paint', () => {
  const group = buildCars('test cars', [
    { x: 0, z: 0, yaw: 0, kind: 'saloon', color: 0xa8312b },
    { x: 3, z: 0, yaw: Math.PI, kind: 'saloon', color: 0x2b5c9e },
    { x: 6, z: 0, yaw: 0, kind: 'trotro', color: 0xf2f2f2 },
  ]);
  const meshes = group.children as THREE.InstancedMesh[];
  assert.equal(meshes.length, 2 * PARTS.length);
  const paint = meshes.find((m) => m.name === 'test cars saloon paint')!;
  assert.equal(paint.count, 2);
  const [a, b] = [new THREE.Color(), new THREE.Color()];
  paint.getColorAt(0, a);
  paint.getColorAt(1, b);
  assert.notDeepEqual(a.toArray(), b.toArray());
  const glass = meshes.find((m) => m.name === 'test cars saloon glass')!;
  assert.equal(glass.instanceColor, null, 'the glass takes the paint colour');
});

test('the SUV and the pickup are their real size; the pickup has a black-covered bed behind its cab', () => {
  assert.deepEqual(CAR_SIZE.suv, { length: 4.6, width: 1.84 });
  assert.ok(Math.abs(CAR_SIZE.pickup.length - 5.33) < 1e-9);
  const bed = carParts('pickup').trim;
  const pos = bed.getAttribute('position');
  const col = bed.getAttribute('color');
  let cover = 0;
  for (let i = 0; i < pos.count; i++) if (pos.getZ(i) < -1.2 && pos.getY(i) > 1.2 && col.getX(i) < 0.1) cover++;
  assert.ok(cover > 30, 'no cover over the bed');
  const top = (kind: CarKind) => { const b = new THREE.Box3(); for (const p of PARTS) b.union(carParts(kind)[p].boundingBox!); return b.max.y; };
  assert.ok(top('suv') > top('saloon') + 0.15, 'the SUV is no taller than the saloon');
});

test('current models have lit LED strips and two-tone alloys; the old trotro keeps its plain lamps', () => {
  const white = (kind: CarKind) => {
    const c = carParts(kind).lamp.getAttribute('color');
    let n = 0;
    for (let i = 0; i < c.count; i++) if (c.getX(i) > 0.99 && c.getY(i) > 0.99) n++;
    return n;
  };
  for (const kind of ['saloon', 'hatch', 'suv', 'pickup'] as CarKind[]) assert.ok(white(kind) > 0, `${kind} has no LED strip`);
  assert.equal(white('trotro'), 0);
  const dark = (kind: CarKind) => {
    const c = carParts(kind).metal.getAttribute('color');
    let n = 0;
    for (let i = 0; i < c.count; i++) if (c.getX(i) < 0.2) n++;
    return n;
  };
  assert.ok(dark('suv') > 0 && dark('trotro') === 0);
});
