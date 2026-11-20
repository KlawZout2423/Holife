// Inside the buildings (interiors.ts): doors, rooms and furniture, tested through the collision the world builds.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { moveWithCollision } from '../src/collision.ts';
import { pointInRing } from '../src/walls.ts';
import { INSIDE, type InteriorPlan } from '../src/scene/interiors.ts';
import { GROWTH } from '../src/scene/grass.ts';

const R = 0.35;
const scene = new THREE.Scene();
const world = buildWorld(scene);
const plans = (scene.getObjectByName('osm buildings')?.userData.interiors ?? []) as InteriorPlan[];

const blocked = (x: number, z: number) =>
  world.colliders.some((c) => x + R > c.minX && x - R < c.maxX && z + R > c.minZ && z - R < c.maxZ) || world.walls.overlaps(x, z, R);

/** Walks a straight line in 0.2 m steps; true if it got there without being stopped. */
function walk(from: [number, number], to: [number, number]): boolean {
  const p = { x: from[0], z: from[1] };
  const steps = Math.ceil(Math.hypot(to[0] - p.x, to[1] - p.z) / 0.2);
  for (let k = 0; k < steps; k++) {
    if (moveWithCollision(p, (to[0] - from[0]) / steps, (to[1] - from[1]) / steps, R, world.colliders, world.bounds, world.walls)) return false;
  }
  return true;
}

const doorPoints = (p: InteriorPlan) => {
  const [mx, mz] = [(p.door.ax + p.door.bx) / 2, (p.door.az + p.door.bz) / 2];
  return { out: [mx + p.door.nx * 1.0, mz + p.door.nz * 1.0] as [number, number], into: [mx - p.door.nx * 1.0, mz - p.door.nz * 1.0] as [number, number] };
};

test('most buildings in the walkable world can be walked into', () => {
  assert.ok(plans.length >= 200, `only ${plans.length} buildings with an inside`);
  assert.ok(plans.filter((p) => p.door.width > 1.5).length >= 30, 'campus blocks have double doors');
});

test('every door can be walked through, from the street into the building', () => {
  for (const p of plans) {
    const { out, into } = doorPoints(p);
    assert.ok(!blocked(...out), `building ${p.id}: the ground outside its door is blocked`);
    assert.ok(walk(out, into), `building ${p.id}: can't walk in through the door`);
  }
});

test('every room and every doorway inside can be reached from the door, past the furniture', () => {
  const step = 0.3;
  let rooms = 0;
  for (const p of plans) {
    // Flood fill over a grid round the building, from just outside its door.
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < p.outline.length; i += 2) [x0, x1, z0, z1] = [Math.min(x0, p.outline[i]), Math.max(x1, p.outline[i]), Math.min(z0, p.outline[i + 1]), Math.max(z1, p.outline[i + 1])];
    [x0, x1, z0, z1] = [x0 - 2, x1 + 2, z0 - 2, z1 + 2];
    const nx = Math.ceil((x1 - x0) / step);
    const nz = Math.ceil((z1 - z0) / step);
    const seen = new Uint8Array(nx * nz);
    const { out, into } = doorPoints(p);
    const queue: number[] = [];
    const push = (i: number, k: number) => {
      if (i < 0 || k < 0 || i >= nx || k >= nz || seen[i * nz + k]) return;
      seen[i * nz + k] = 1;
      if (blocked(x0 + i * step, z0 + k * step)) return;
      seen[i * nz + k] = 2;
      queue.push(i * nz + k);
    };
    const flood = ([x, z]: [number, number]) => {
      push(Math.round((x - x0) / step), Math.round((z - z0) / step));
      while (queue.length) {
        const c = queue.pop()!;
        const [i, k] = [Math.floor(c / nz), c % nz];
        push(i + 1, k);
        push(i - 1, k);
        push(i, k + 1);
        push(i, k - 1);
      }
    };
    const reached = ([x, z]: [number, number]) => {
      const [ci, ck] = [Math.round((x - x0) / step), Math.round((z - z0) / step)];
      for (let i = ci - 2; i <= ci + 2; i++) for (let k = ck - 2; k <= ck + 2; k++) if (i >= 0 && k >= 0 && i < nx && k < nz && seen[i * nz + k] === 2) return true;
      return false;
    };
    // A doorway's neck is narrower than the grid can see when it runs at an angle, so each one is crossed by
    // really walking through it both ways (square to the partition, along the building's u axis), and once the
    // fill has got near it the fill carries on from both sides. (Near a doorway the fill may only have leaked
    // into the neck; that's fine, since the walk proves the two sides are joined.) The front door the same way.
    flood(out);
    if (walk(out, into)) flood(into);
    const sides = p.doorways.map(([x, z]) => {
      const [ux, uz] = p.frame ? [p.frame.ux, p.frame.uz] : [1, 0];
      return [[x - ux * 0.7, z - uz * 0.7], [x + ux * 0.7, z + uz * 0.7]] as [number, number][];
    });
    const crossed = new Set<number>();
    for (let again = true; again; ) {
      again = false;
      sides.forEach(([a, b], k) => {
        if (crossed.has(k) || !(reached(a) || reached(b))) return;
        const at = `(${p.doorways[k][0].toFixed(1)}, ${p.doorways[k][1].toFixed(1)})`;
        assert.ok(walk(a, b) && walk(b, a), `building ${p.id}: can't walk through the doorway at ${at}`);
        crossed.add(k);
        flood(a);
        flood(b);
        again = true;
      });
    }
    for (const room of p.rooms) {
      assert.ok(reached(room), `building ${p.id}: room at (${room[0].toFixed(1)}, ${room[1].toFixed(1)}) can't be reached from the door`);
      rooms++;
    }
    p.doorways.forEach((d, k) => assert.ok(crossed.has(k), `building ${p.id}: doorway at (${d[0].toFixed(1)}, ${d[1].toFixed(1)}) can't be reached`));
  }
  assert.ok(rooms >= plans.length * 1.5, `only ${rooms} rooms checked`);
});

test('the walls are solid everywhere but the door', () => {
  for (const p of plans) {
    const r = p.outline;
    for (let i = 0; i < r.length; i += 2) {
      if (i === p.side) continue;
      const j = (i + 2) % r.length;
      const len = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
      if (len < 2) continue;
      const [nx, nz] = [(r[j + 1] - r[i + 1]) / len, -(r[j] - r[i]) / len];
      const [mx, mz] = [(r[i] + r[j]) / 2, (r[i + 1] + r[j + 1]) / 2];
      const from: [number, number] = [mx + nx * 0.8, mz + nz * 0.8];
      if (blocked(...from)) continue; // something else stands against this wall outside
      assert.ok(!walk(from, [mx - nx * 1.2, mz - nz * 1.2]), `building ${p.id}: walked in through side ${i / 2}`);
    }
  }
});

test('indoors() knows inside from out, with the ceiling height', () => {
  for (const p of plans) {
    const { out, into } = doorPoints(p);
    const inside = world.indoors(...into);
    assert.ok(inside && inside.ceiling === INSIDE.ceiling, `building ${p.id}: not indoors just inside the door`);
    // Through the whole doorway depth too.
    const [mx, mz] = [(p.door.ax + p.door.bx) / 2, (p.door.az + p.door.bz) / 2];
    assert.ok(world.indoors(mx - p.door.nx * 0.02, mz - p.door.nz * 0.02), `building ${p.id}: not indoors in the doorway`);
    if (!pointInRing(out[0], out[1], p.outline)) assert.equal(world.indoors(...out), null, `building ${p.id}: indoors outside its door`);
  }
  assert.equal(world.indoors(world.spawn.x, world.spawn.z), null, 'the spawn is outdoors');
});

test('there are places to sit indoors: sofas, dining chairs, beds, desks and classroom benches', () => {
  const indoor = world.seats.filter((s) => world.indoors(s.x, s.z));
  assert.ok(indoor.length >= 300, `only ${indoor.length} seats indoors`);
  for (const s of indoor) assert.ok(s.y < INSIDE.ceiling - 1.5, `seat at (${s.x}, ${s.z}) is up at ${s.y}`);
});

test('no grass grows on the floors indoors, right up to the walls', () => {
  for (const p of plans) {
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < p.inner.length; i += 2) [x0, x1, z0, z1] = [Math.min(x0, p.inner[i]), Math.max(x1, p.inner[i]), Math.min(z0, p.inner[i + 1]), Math.max(z1, p.inner[i + 1])];
    for (let x = x0; x <= x1; x += 0.25) {
      for (let z = z0; z <= z1; z += 0.25) {
        if (pointInRing(x, z, p.inner)) assert.equal(world.grass.at(x, z), GROWTH.bare, `building ${p.id}: grass indoors at (${x.toFixed(2)}, ${z.toFixed(2)})`);
      }
    }
  }
});
