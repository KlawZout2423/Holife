// Street life round Poly Road (market.ts, compounds.ts, street.ts): vendors, gutters, poles and compound walls,
// tested through the world they are built into. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { moveWithCollision, type Rect } from '../src/collision.ts';
import { allRoads, roadDistance } from '../src/scene/grounds.ts';
import { roadCentreX } from '../src/scene/approach.ts';
import { APPROACH } from '../src/scene/layout.ts';
import { distanceToRing, pointInRing } from '../src/walls.ts';
import type { StreetPlan } from '../src/scene/street.ts';

const R = 0.35;
const scene = new THREE.Scene();
const world = buildWorld(scene);
const plan = scene.getObjectByName('street life')?.userData.plan as StreetPlan;
const roads = allRoads();
const houses = (scene.getObjectByName('osm buildings')?.userData.solidRings ?? []) as number[][];

const insideAny = (p: { x: number; z: number }) =>
  world.colliders.some((c) => p.x + R > c.minX && p.x - R < c.maxX && p.z + R > c.minZ && p.z - R < c.maxZ) || world.walls.overlaps(p.x, p.z, R);

/** Walks a polyline in 0.25 m steps and fails if any step is blocked. */
function walkPath(points: { x: number; z: number }[], label: string): void {
  const p = { x: points[0].x, z: points[0].z };
  assert.ok(!insideAny(p), `${label}: starts inside something at (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
  for (const to of points.slice(1)) {
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - p.x, to.z - p.z) / 0.25));
    const dx = (to.x - p.x) / steps;
    const dz = (to.z - p.z) / steps;
    for (let k = 0; k < steps; k++) {
      const blocked = moveWithCollision(p, dx, dz, R, world.colliders, world.bounds, world.walls);
      assert.ok(!blocked, `${label}: blocked at (${p.x.toFixed(2)}, ${p.z.toFixed(2)}) on the way to (${to.x.toFixed(1)}, ${to.z.toFixed(1)})`);
    }
  }
}

/** Points round a rectangle's edge, every `step` metres. */
function edgePoints(r: Rect, step = 0.5): [number, number][] {
  const out: [number, number][] = [];
  for (let x = r.minX; x <= r.maxX + 1e-9; x += step) out.push([x, r.minZ], [x, r.maxZ]);
  for (let z = r.minZ; z <= r.maxZ + 1e-9; z += step) out.push([r.minX, z], [r.maxX, z]);
  return out;
}

/** The rings whose box comes within `by` metres of `r`'s: the only ones near enough to matter, out of thousands. */
function ringsNear<T>(all: readonly T[], ringOf: (t: T) => readonly number[], r: readonly number[], by = 1): T[] {
  const box = (q: readonly number[]) => {
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < q.length; i += 2) [x0, x1, z0, z1] = [Math.min(x0, q[i]), Math.max(x1, q[i]), Math.min(z0, q[i + 1]), Math.max(z1, q[i + 1])];
    return [x0, x1, z0, z1];
  };
  const [a0, a1, b0, b1] = box(r);
  return all.filter((t) => {
    const [x0, x1, z0, z1] = box(ringOf(t));
    return x0 < a1 + by && x1 > a0 - by && z0 < b1 + by && z1 > b0 - by;
  });
}

const count = (pred: (s: StreetPlan['stalls'][number]) => boolean) => plan.stalls.filter(pred).length;

test('vendors line the walkway out of the gate and both sides of Poly Road', () => {
  assert.ok(plan, 'no street plan in the scene');
  assert.ok(count((s) => s.stretch === 'gate') >= 8, `gate: ${count((s) => s.stretch === 'gate')} stalls`);
  assert.ok(count((s) => s.stretch === 'poly east') >= 5, `poly east: ${count((s) => s.stretch === 'poly east')} stalls`);
  // The -x side short of the shops is mostly houses right by the road: room for a vendor or two.
  assert.ok(count((s) => s.stretch === 'poly west') >= 1, `poly west: ${count((s) => s.stretch === 'poly west')} stalls`);
  for (const kind of ['kiosk', 'umbrella', 'chop bar', 'drinking spot', 'grill'] as const) {
    assert.ok(count((s) => s.kind === kind) >= 1, `no ${kind}`);
  }
  assert.ok(count((s) => s.kind === 'kiosk') >= 3 && count((s) => s.kind === 'umbrella') >= 4);
});

test('small market stalls do not compete with the permanent shops from z=95', () => {
  const competing = plan.stalls.filter((s) => s.minZ >= APPROACH.shopStrip.fromZ && (s.kind === 'umbrella' || s.kind === 'food'));
  assert.deepEqual(competing.map((s) => `${s.kind}@${s.minZ.toFixed(1)}`), [], 'umbrella/food stalls overlap the shop strip');
  assert.ok(count((s) => s.kind === 'umbrella') >= 4, 'gate/early umbrellas must remain for produce browsing');
  assert.ok(count((s) => s.kind === 'chop bar') >= 1 && count((s) => s.kind === 'grill') >= 1);
});

test('no stall stands on a road, on the walkway in front of it, or in a house', () => {
  for (const s of plan.stalls) {
    const label = `${s.kind} at z ${s.minZ.toFixed(1)}..${s.maxZ.toFixed(1)}`;
    const near = ringsNear(houses, (h) => h, [s.minX, s.minZ, s.maxX, s.maxZ]);
    for (const [x, z] of edgePoints(s)) {
      assert.ok(roadDistance(roads, x, z) >= 0.5, `${label}: (${x.toFixed(1)}, ${z.toFixed(1)}) is on a road`);
      for (const h of near) assert.ok(!pointInRing(x, z, h) && distanceToRing(x, z, h) >= 0.5, `${label}: in or against a house at (${x.toFixed(1)}, ${z.toFixed(1)})`);
    }
    if (s.stretch.startsWith('poly')) {
      // The whole front stays behind Poly Road's earth walkway.
      const edge = APPROACH.roadWidth / 2 + APPROACH.shoulder - 0.01;
      for (const z of [s.minZ, s.maxZ]) {
        const gap = s.side > 0 ? s.minX - roadCentreX(z) : roadCentreX(z) - s.maxX;
        assert.ok(gap >= edge, `${label}: front only ${gap.toFixed(2)} m from the road's centre`);
      }
    }
  }
});

test('the walkways stay open past the stalls, the poles and the gutters', () => {
  const half = APPROACH.roadWidth / 2;
  walkPath([{ x: -8.6, z: 1.5 }, { x: -8.6, z: 53 }], 'walkway out of the -x pedestrian gate');
  walkPath([{ x: 8.6, z: 1.5 }, { x: 8.6, z: 45 }], 'walkway out of the +x pedestrian gate');
  // On the -x side some houses stand right by the road (1 m off the tarmac, footprints.ts), so walk the gutter side there.
  for (const [side, off] of [[1, 1.1], [1, 1.6], [-1, 0.5]] as const) {
    const pts = [];
    for (let z = 60; z <= 150; z += 10) pts.push({ x: roadCentreX(z) + side * (half + off), z });
    walkPath(pts, `Poly Road's ${side > 0 ? '+x' : '-x'} walkway, ${off} m off the tarmac`);
  }
});

test('every stall can be walked up to from the road', () => {
  for (const s of plan.stalls) {
    const z = (s.minZ + s.maxZ) / 2;
    const front = s.side > 0 ? s.minX : s.maxX;
    const out = { x: front - s.side * 0.9, z: z };
    assert.ok(!insideAny(out), `${s.kind} at z ${z.toFixed(1)}: its front (${out.x.toFixed(2)}, ${z.toFixed(1)}) is blocked`);
  }
});

test('vendors bring places to sit, and smoke from their fires', () => {
  assert.ok(world.seats.length >= 27 + 12, `only ${world.seats.length} seats`);
  assert.ok(plan.smoke.length >= 3, `${plan.smoke.length} fires`);
});

test('houses in town have compound walls, and every compound can be walked into through its gate', () => {
  assert.ok(plan.compounds.length >= 40, `only ${plan.compounds.length} compounds`);
  let walked = 0;
  for (const c of plan.compounds) {
    if (!c.walkable) continue;
    const [ax, az, bx, bz] = c.gate;
    const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
    // Unit normal of the gate line, pointing out of the compound (away from its centre).
    let [nx, nz] = [-(bz - az), bx - ax];
    const len = Math.hypot(nx, nz);
    [nx, nz] = [nx / len, nz / len];
    if ((mx - c.cx) * nx + (mz - c.cz) * nz < 0) [nx, nz] = [-nx, -nz];
    walkPath([{ x: mx + nx * 1.2, z: mz + nz * 1.2 }, { x: mx - nx * 0.6, z: mz - nz * 0.6 }], `gate of the compound round house ${c.houseId}`);
    walked++;
  }
  assert.ok(walked >= 20, `only ${walked} compounds inside the walkable world`);
});

test('compound walls never cross a road, a house or another compound', () => {
  for (const c of plan.compounds) {
    const r = c.outline;
    const nearHouses = ringsNear(houses, (h) => h, r);
    const nearCompounds = ringsNear(plan.compounds, (o) => o.outline, r);
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      for (let t = 0; t <= 1; t += 0.05) {
        const [x, z] = [r[i] + t * (r[j] - r[i]), r[i + 1] + t * (r[j + 1] - r[i + 1])];
        const label = `compound round house ${c.houseId} at (${x.toFixed(1)}, ${z.toFixed(1)})`;
        assert.ok(roadDistance(roads, x, z) >= 0.25, `${label}: on a road`);
        for (const h of nearHouses) assert.ok(!pointInRing(x, z, h) && distanceToRing(x, z, h) >= 0.5, `${label}: through a house`);
        for (const o of nearCompounds) if (o !== c) assert.ok(!pointInRing(x, z, o.outline), `${label}: inside the compound round house ${o.houseId}`);
      }
    }
  }
});

test('electricity poles stand along Poly Road', () => {
  assert.ok(plan.poles.length >= 4, `${plan.poles.length} poles`);
  for (const p of plan.poles) {
    assert.ok(world.colliders.some((c) => p.x > c.minX && p.x < c.maxX && p.z > c.minZ && p.z < c.maxZ), `pole at (${p.x}, ${p.z}) is not solid`);
  }
});
