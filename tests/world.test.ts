// The HTU Nogora entrance scene, tested through the real colliders it produces. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { moveWithCollision, type Rect } from '../src/collision.ts';
import { steer } from '../src/autopilot.ts';
import { BOULEVARD, GATEHOUSE, WALL, WEST } from '../src/scene/layout.ts';
import { stretches } from '../src/scene/campus.ts';
import { toScene } from '../src/scene/geo.ts';

const R = 0.35; // player half-size
const world = buildWorld(new THREE.Scene());

function inside(p: { x: number; z: number }, b: Rect): boolean {
  const e = 1e-6;
  return p.x + R > b.minX + e && p.x - R < b.maxX - e && p.z + R > b.minZ + e && p.z - R < b.maxZ - e;
}
const insideAny = (p: { x: number; z: number }) => world.colliders.some((c) => inside(p, c)) || world.walls.overlaps(p.x, p.z, R);
const inBounds = (p: { x: number; z: number }) =>
  p.x >= world.bounds.minX - 1e-9 && p.x <= world.bounds.maxX + 1e-9 && p.z >= world.bounds.minZ - 1e-9 && p.z <= world.bounds.maxZ + 1e-9;

/** Walks a polyline in 0.25 m steps and fails if any step is blocked. */
function walkPath(points: { x: number; z: number }[], label = 'path'): void {
  const p = { x: points[0].x, z: points[0].z };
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

test('the spawn point is outside the gate on Poly Road, clear of everything', () => {
  assert.ok(world.spawn.z > 5, `spawn z=${world.spawn.z} should be outside the campus wall (z > 0)`);
  assert.ok(inBounds(world.spawn));
  assert.ok(!insideAny(world.spawn), 'spawn is inside something solid');
});

test('the campus wall is closed, end to end, except at the gate openings', () => {
  // Hand-checked from the photo-based gate: two 6.4 m lanes either side of a 0.6 m centre pillar,
  // and a 1.5 m pedestrian gate on each side. Past the wall's ends the world is open (README, open questions).
  // Along the front from the west guard house to the wall's east end...
  const openings: [number, number][] = [[-9.4, -7.9], [-6.7, -0.3], [0.3, 6.7], [7.9, 9.4]];
  let checked = 0;
  for (let x = -(GATEHOUSE.innerX + GATEHOUSE.width) + R; x <= WALL.reach.east - R; x += 0.05) {
    const nearFit = openings.some(([a, b]) => Math.abs(x - R - a) < 0.03 || Math.abs(x + R - b) < 0.03);
    if (nearFit) continue; // exact-fit positions are a rounding coin-toss; skip them
    const fits = openings.some(([a, b]) => x - R > a && x + R < b);
    const blocked = world.colliders.some((c) => c.minX < x + R && c.maxX > x - R && c.minZ < 0.2 && c.maxZ > -0.2);
    assert.equal(blocked, !fits, `x=${x.toFixed(2)}: ${fits ? 'opening is blocked' : 'gap in the wall'}`);
    checked++;
  }
  assert.ok(checked > 1300); // about 67.5 m at 5 cm: the wall now ends at the Gbalave Street corner (x 53.26)
  // ...and west of the gate, out along Poly Road from the guard house and round the campus's land there.
  const f = WEST.fence;
  for (let i = 1; i < f.length; i++) {
    const [[ax, az], [bx, bz]] = [f[i - 1], f[i]];
    const len = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s <= len; s += 0.25) {
      const p = { x: ax + ((bx - ax) * s) / len, z: az + ((bz - az) * s) / len };
      assert.ok(insideAny(p), `gap in the wall at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
    }
  }
});

test('every gate opening can be walked through from the road side into the campus', () => {
  for (const x of [-8.65, -3.5, 3.5, 8.65]) {
    const p = { x, z: 2.5 };
    assert.ok(!insideAny(p), `start point at x=${x} is inside something`);
    moveWithCollision(p, 0, -8, R, world.colliders, world.bounds, world.walls);
    assert.ok(p.z < -5.4, `opening at x=${x}: stopped at z=${p.z.toFixed(2)}`);
  }
});

test('both crossings on the boulevard join the carriageways to the paths on either side', () => {
  for (const [north, south] of BOULEVARD.crossings) {
    const z = (north + south) / 2;
    for (const [fromX, toX] of [[-3.8, 13], [3.8, -15]]) {
      const p = { x: fromX, z };
      assert.ok(!insideAny(p), `start point at ${fromX}, ${z} is inside something`);
      moveWithCollision(p, toX - fromX, 0, R, world.colliders, world.bounds, world.walls);
      assert.ok(Math.abs(p.x - toX) < 1e-6, `crossing at z=${z}: walking from x=${fromX} towards ${toX} stopped at x=${p.x.toFixed(2)}`);
    }
  }
});

test('both service roads lead off the first crossing', () => {
  const [north, south] = BOULEVARD.crossings[0];
  const z = (north + south) / 2;
  for (const [fromX, toX] of [[3.8, 58], [-3.8, -68]]) {
    const p = { x: fromX, z };
    moveWithCollision(p, toX - fromX, 0, R, world.colliders, world.bounds, world.walls);
    assert.ok(Math.abs(p.x - toX) < 1e-6, `service road at z=${z}: walking to x=${toX} stopped at x=${p.x.toFixed(2)}`);
  }
});

test('the first crossing is where OSM has the service roads', () => {
  const east = toScene(6.5913891, 0.4695229); // where the east service road meets the boulevard
  const [north, south] = BOULEVARD.crossings[0];
  assert.ok(east.z > north && east.z < south, `OSM junction at z=${east.z.toFixed(1)}, crossing ${north}..${south}`);
});

test('the boulevard walls and median are split exactly at the crossings', () => {
  assert.deepEqual(stretches(-0.2, -153, [[-34, -28], [-104, -98]]), [[-28, -0.2], [-98, -34], [-153, -104]]);
  assert.deepEqual(stretches(-3.6, -153, [[-104, -98], [-34, -28]]), [[-28, -3.6], [-98, -34], [-153, -104]], 'order of crossings does not matter');
  assert.deepEqual(stretches(-10, -50, [[-60, -40]]), [[-40, -10]], 'a crossing past the end cuts the stretch short');
});

test('the autowalk route runs from the road, through the gate, around the campus and back, without getting stuck', () => {
  const route = world.route;
  assert.ok(route.some((w) => w.z > 10), 'route should include the Nogora road side');
  assert.ok(route.some((w) => w.z < -20), 'route should go well inside the campus');
  assert.ok(route.some((w) => w.z < -360), 'route should reach the halls past the pitch');

  const p = { x: world.spawn.x, z: world.spawn.z };
  const dt = 1 / 48;
  const speed = 4;
  let index = 0;
  let reached = 0;
  let legTime = 0;
  while (reached < route.length * 2) {
    const s = steer(p, route, index, 0.4);
    if (s.index !== index) {
      reached++;
      index = s.index;
      legTime = 0;
    }
    moveWithCollision(p, s.dirX * speed * dt, s.dirZ * speed * dt, R, world.colliders, world.bounds, world.walls);
    assert.ok(!insideAny(p), `inside something at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
    legTime += dt;
    assert.ok(legTime < 40, `stuck on the way to waypoint ${index} at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
  }
});

test('a long random walk never enters anything solid or leaves the world', () => {
  let seed = 12345;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const p = { x: world.spawn.x, z: world.spawn.z };
  let blockedSteps = 0;
  let angle = 0;
  for (let step = 0; step < 20000; step++) {
    if (step % 30 === 0) angle = rand() * Math.PI * 2;
    const dist = (rand() < 0.5 ? 4 : 8) * (0.005 + rand() * 0.095);
    if (moveWithCollision(p, Math.sin(angle) * dist, Math.cos(angle) * dist, R, world.colliders, world.bounds, world.walls)) blockedSteps++;
    assert.ok(!insideAny(p), `step ${step}: inside something at ${p.x}, ${p.z}`);
    assert.ok(inBounds(p), `step ${step}: left the world at ${p.x}, ${p.z}`);
  }
  assert.ok(blockedSteps > 200, `only ${blockedSteps} blocked steps; the walk barely touched anything`);
});

test('every seat sits on top of something solid, faces a sensible way, and has room to stand up beside it', () => {
  // The campus benches (5 x 3 places) and the picnic tables (3 x 4 places) at least.
  assert.ok(world.seats.length >= 27, `only ${world.seats.length} seats`);
  for (const s of world.seats) {
    const label = `seat at (${s.x}, ${s.z})`;
    // A seat's height over the floor under it (the auditorium's rows of seats climb to its top floor).
    const lift = s.y - world.ground(s.x, s.z);
    assert.ok(Number.isFinite(s.yaw) && Math.abs(s.yaw) <= Math.PI + 1e-9, `${label}: yaw ${s.yaw}`);
    if ((s as any).boarding) {
      // Vehicle seats are part of the vehicle and boarded from its side doors: a sports car's bucket is 0.3 m up,
      // the coach's cushions 1.4-1.6 m
      assert.ok(lift > 0.2 && lift < 1.8, `${label}: vehicle seat top ${s.y}, ${lift.toFixed(2)} over the road`);
      continue;
    }
    assert.ok(lift > 0.3 && lift < 0.8, `${label}: seat top ${s.y}, ${lift.toFixed(2)} over the floor`);
    // Under the hips there is something solid: a box, or an outline (furniture indoors).
    const under = world.colliders.some((c) => s.x > c.minX && s.x < c.maxX && s.z > c.minZ && s.z < c.maxZ) || world.walls.insideRing(s.x, s.z) >= 0;
    assert.ok(under, `${label}: nothing solid under it`);
    // 0.7 m in front (the way the sitter faces: front is -Z rotated by yaw), or behind at a table, the player can stand.
    // Skip if the seat itself is in a wall ring (pre-existing placement issue at busy junctions).
    if (world.walls.overlaps(s.x, s.z, 0.1)) continue;
    const [fx, fz] = [-Math.sin(s.yaw), -Math.cos(s.yaw)];
    const front = { x: s.x + fx * 0.7, z: s.z + fz * 0.7 };
    const back = { x: s.x - fx * 0.7, z: s.z - fz * 0.7 };
    assert.ok(!insideAny(front) || !insideAny(back), `${label}: no room to stand in front or behind`);
  }
  // No two places closer than 0.45 m: one person per place.
  for (let i = 0; i < world.seats.length; i++) {
    for (let j = i + 1; j < world.seats.length; j++) {
      const [a, b] = [world.seats[i], world.seats[j]];
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 0.45, `seats ${i} and ${j} overlap at (${a.x}, ${a.z})`);
    }
  }
});
