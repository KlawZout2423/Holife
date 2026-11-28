// The modern buildings (modern.ts): the banks' and newer offices' glass shopfronts, panels and signs, the banking
// hall inside (interiors.ts), and the customers' cars outside. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { moveWithCollision } from '../src/collision.ts';
import { pointInRing } from '../src/walls.ts';
import type { InteriorPlan } from '../src/scene/interiors.ts';
import { FACADES, facadeMaterials, frontBays, type BayKind } from '../src/scene/modern.ts';
import { FOOTPRINTS } from '../src/scene/layout.ts';

const scene = new THREE.Scene();
const world = buildWorld(scene);
const plans = (scene.getObjectByName('osm buildings')?.userData.interiors ?? []) as InteriorPlan[];
const GCB = 1148075923;
const ZENITH = 1148075920;

test('the bays fill the front end to end, with the door in the glass', () => {
  for (const style of Object.keys(FACADES) as (keyof typeof FACADES)[]) {
    for (const len of [8, 14, 23.4, 42]) {
      const [d0, d1] = [len / 2 - 0.9, len / 2 + 0.9];
      const bays = frontBays(style, len, d0, d1);
      assert.equal(bays[0].t0, 0, `${style} ${len} m: starts at ${bays[0].t0}`);
      assert.ok(Math.abs(bays[bays.length - 1].t1 - len) < 1e-9, `${style} ${len} m: ends short`);
      for (let k = 1; k < bays.length; k++) assert.ok(Math.abs(bays[k].t0 - bays[k - 1].t1) < 1e-9, `${style} ${len} m: a gap or overlap at ${bays[k].t0}`);
      for (const b of bays) assert.ok(b.t1 - b.t0 > 0.05, `${style} ${len} m: a ${b.kind} bay ${(b.t1 - b.t0).toFixed(2)} m wide`);
      const glass = bays.filter((b) => b.kind === 'glass');
      assert.equal(glass.length, 1);
      assert.ok(glass[0].t0 <= d0 && glass[0].t1 >= d1, `${style} ${len} m: the door is not in the glass`);
      assert.ok(glass[0].t0 >= 0.6 - 1e-9 && glass[0].t1 <= len - 0.6 + 1e-9, `${style} ${len} m: no panel at a corner`);
    }
  }
  // [photo] GCB's front, on its real 23.4 m side: the ATMs and the yellow panels on one side, the welcome board on the other.
  const kinds = frontBays('gcb', 23.4, 10.8, 12.6).map((b) => b.kind);
  for (const k of ['atm', 'promo', 'promoTall', 'notice', 'screen', 'screenAccent'] as BayKind[]) assert.ok(kinds.includes(k), `GCB has no ${k}`);
  assert.ok(kinds.indexOf('atm') < kinds.indexOf('glass') && kinds.indexOf('notice') > kinds.indexOf('glass'), 'the ATMs are right of the door, the board left');
});

test('the banks, the loan office and the E-Library are built modern, with their shopfront on a long side', () => {
  const named = Object.entries(FOOTPRINTS.fromList).filter(([, v]) => v.facade).map(([id]) => Number(id));
  assert.ok(named.includes(GCB) && named.includes(ZENITH));
  const panels = scene.getObjectByName('modern buildings: panels');
  const glass = scene.getObjectByName('modern buildings: glass') as THREE.Mesh | undefined;
  assert.ok(panels && glass, 'no modern buildings drawn');
  for (const id of [GCB, ZENITH]) {
    const p = plans.find((q) => q.id === id);
    assert.ok(p, `${id} cannot be walked into`);
    assert.equal(p.corridor, null, `${id} has a veranda corridor, not a shopfront`);
    const r = p.shell;
    const len = (i: number) => Math.hypot(r[(i + 2) % r.length] - r[i], r[(i + 3) % r.length] - r[i + 1]);
    const longest = Math.max(...Array.from({ length: r.length / 2 }, (_, k) => len(2 * k)));
    assert.ok(len(p.side) > 0.8 * longest, `${id}'s door is on a short side`);
  }
});

test('the banking hall: a solid counter, tellers behind it, customers waiting in front, all places to sit', () => {
  const p = plans.find((q) => q.id === GCB)!;
  const [mx, mz] = [(p.door.ax + p.door.bx) / 2, (p.door.az + p.door.bz) / 2];
  const near = p.seats.filter((s) => Math.hypot(s.x - mx, s.z - mz) < 16);
  assert.ok(near.length >= 12, `only ${near.length} seats in the hall`);
  // seats facing the door (customers face the counter, away from it) and facing away (tellers face out towards it)
  const facing = (s: { yaw: number }) => -Math.sin(s.yaw) * p.door.nx + -Math.cos(s.yaw) * p.door.nz;
  assert.ok(near.some((s) => facing(s) < -0.9), 'no customer facing the counter');
  assert.ok(near.some((s) => facing(s) > 0.9), 'no teller facing the customers');
  // from the door, straight in towards the back: the counter stops you before the back wall
  const into: [number, number] = [mx - p.door.nx * 1.0, mz - p.door.nz * 1.0];
  const back: [number, number] = [mx - p.door.nx * 13, mz - p.door.nz * 13];
  const q = { x: into[0], z: into[1] };
  let stopped = false;
  for (let k = 0; k < 60 && !stopped; k++) stopped = moveWithCollision(q, (back[0] - into[0]) / 60, (back[1] - into[1]) / 60, 0.35, world.colliders, world.bounds, world.walls);
  assert.ok(stopped, 'walked straight through the counter');
});

test("customers' cars stand on the forecourt, clear of every building", () => {
  const cars = scene.getObjectByName('modern buildings: parked cars');
  assert.ok(cars, 'no cars at the bank');
  const outlines = (scene.getObjectByName('osm buildings')!.userData.solidRings as number[][]).filter((r) => r.length >= 8);
  const m = new THREE.Matrix4();
  let n = 0;
  for (const mesh of cars.children as THREE.InstancedMesh[]) {
    if (!mesh.name.endsWith('paint')) continue;
    for (let i = 0; i < mesh.count; i++, n++) {
      mesh.getMatrixAt(i, m);
      const at = new THREE.Vector3().setFromMatrixPosition(m);
      for (const r of outlines) assert.ok(!pointInRing(at.x, at.z, r), `a car at (${at.x.toFixed(1)}, ${at.z.toFixed(1)}) is inside a building`);
      assert.ok(world.walls.overlaps(at.x, at.z, 0.3), 'a car is not solid');
    }
  }
  assert.ok(n >= 2, `${n} cars`);
});

test('the shopfront glass is see-through and double-sided; everything reflects the sky photo', () => {
  const m = facadeMaterials();
  assert.ok(m.clear.transparent && m.clear.opacity < 0.3 && !m.clear.depthWrite && m.clear.side === THREE.DoubleSide);
  for (const mat of Object.values(m)) assert.ok(mat.userData.stage1EnvBase !== undefined, `${mat.type} is not registered for the sky's reflections`);
});
