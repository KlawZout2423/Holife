// Collision against building outlines at any angle (src/walls.ts), through moveWithCollision. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveWithCollision, type Rect } from '../src/collision.ts';
import { distanceToRing, pointInRing, shoelace, Walls, type Ring } from '../src/walls.ts';

const R = 0.35;
const WORLD: Rect = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };

/** A w × d rectangle centred on (cx, cz), turned by `deg` degrees, as a ring. */
function rotatedRect(cx: number, cz: number, w: number, d: number, deg: number): number[] {
  const a = (deg * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const out: number[] = [];
  for (const [u, v] of [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]) out.push(cx + u * c - v * s, cz + u * s + v * c);
  return out;
}

const reversed = (r: Ring) => {
  const out: number[] = [];
  for (let i = r.length - 2; i >= 0; i -= 2) out.push(r[i], r[i + 1]);
  return out;
};

test('walking straight at a wall turned 38° stops a radius short of it', () => {
  const ring = rotatedRect(0, 0, 20, 8, 38);
  const walls = new Walls([ring]);
  for (const r of [ring, reversed(ring)]) {
    const w = new Walls([r]);
    const p = { x: -20, z: 0 };
    moveWithCollision(p, 30, 0, R, [], WORLD, w);
    assert.ok(!w.overlaps(p.x, p.z, R), `ended inside at ${p.x}, ${p.z}`);
    assert.ok(Math.abs(distanceToRing(p.x, p.z, r) - R) < 0.01, `stopped ${distanceToRing(p.x, p.z, r).toFixed(3)} m from the wall`);
  }
  assert.equal(walls.segmentCount, 4);
});

test('pushing diagonally into an angled wall slides along it instead of sticking', () => {
  const ring = rotatedRect(0, 0, 40, 6, 38); // long side at 38° to the x axis
  const walls = new Walls([ring]);
  // Start just off the long side, then push into it at 45° to the wall: the player should travel along it.
  const a = (38 * Math.PI) / 180;
  const [tx, tz] = [Math.cos(a), Math.sin(a)]; // along the wall
  const [nx, nz] = [Math.sin(a), -Math.cos(a)]; // out of the long side at v = -3
  const p = { x: nx * (3 + R + 0.01), z: nz * (3 + R + 0.01) };
  const start = { ...p };
  for (let k = 0; k < 100; k++) moveWithCollision(p, (tx - nx) * 0.05, (tz - nz) * 0.05, R, [], WORLD, walls);
  const along = (p.x - start.x) * tx + (p.z - start.z) * tz;
  assert.ok(along > 4, `only moved ${along.toFixed(2)} m along the wall`);
  assert.ok(!walls.overlaps(p.x, p.z, R));
});

test('one huge step cannot pass through a thin angled building', () => {
  const ring = rotatedRect(0, 0, 30, 0.4, 60);
  const walls = new Walls([ring]);
  for (const [fx, fz, dx, dz] of [[-10, 0, 20, 0], [10, 0, -20, 0], [0, -12, 0, 24], [-8, -8, 16, 16]]) {
    const p = { x: fx, z: fz };
    moveWithCollision(p, dx, dz, R, [], WORLD, walls);
    const sideBefore = Math.sign((fx - 0) * Math.sin(Math.PI / 3) - (fz - 0) * Math.cos(Math.PI / 3));
    const sideAfter = Math.sign(p.x * Math.sin(Math.PI / 3) - p.z * Math.cos(Math.PI / 3));
    assert.equal(sideAfter, sideBefore, `crossed from (${fx}, ${fz}) to (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
    assert.ok(!walls.overlaps(p.x, p.z, R));
  }
});

test('the inside corner of an L-shaped building does not trap or swallow the player', () => {
  // An L: the notch's inside corner is at (10, 10), open towards +x +z.
  const l = [0, 0, 20, 0, 20, 10, 10, 10, 10, 20, 0, 20];
  const walls = new Walls([l]);
  const p = { x: 16, z: 16 };
  for (let k = 0; k < 200; k++) moveWithCollision(p, -0.05, -0.05, R, [], WORLD, walls);
  assert.ok(!walls.overlaps(p.x, p.z, R), `inside at ${p.x}, ${p.z}`);
  assert.ok(Math.abs(p.x - (10 + R)) < 0.02 && Math.abs(p.z - (10 + R)) < 0.02, `settled at ${p.x.toFixed(3)}, ${p.z.toFixed(3)}`);
  moveWithCollision(p, 3, 3, R, [], WORLD, walls);
  assert.ok(p.x > 12.9 && p.z > 12.9, 'can walk back out of the corner');
});

test('overlaps: inside a ring, cutting into a wall, resting against it, and clear of it', () => {
  const walls = new Walls([rotatedRect(0, 0, 10, 10, 30)]);
  assert.ok(walls.overlaps(0, 0, R), 'centre of the building');
  const edge = rotatedRect(0, 0, 10, 10, 30);
  const [mx, mz] = [(edge[0] + edge[2]) / 2, (edge[1] + edge[3]) / 2]; // middle of one side
  const [ox, oz] = [mx / Math.hypot(mx, mz), mz / Math.hypot(mx, mz)]; // straight out from the middle
  assert.ok(walls.overlaps(mx + ox * 0.2, mz + oz * 0.2, R), '0.2 m off the wall');
  assert.ok(!walls.overlaps(mx + ox * (R + 1e-4), mz + oz * (R + 1e-4), R), 'resting against the wall');
  assert.ok(!walls.overlaps(20, 20, R), 'far away');
});

test('boxes and walls together: a push off a wall never shoves the player into a box', () => {
  const walls = new Walls([rotatedRect(0, 0, 20, 4, 45)]);
  const boxes: Rect[] = [{ minX: 3, maxX: 4, minZ: -4.6, maxZ: -3.6 }]; // a post right beside the wall
  const p = { x: 3.5, z: -8 };
  for (let k = 0; k < 400; k++) {
    const a = k * 0.7;
    moveWithCollision(p, Math.cos(a) * 0.12, Math.sin(a) * 0.12 + 0.02, R, boxes, WORLD, walls);
    assert.ok(!walls.overlaps(p.x, p.z, R), `inside the wall at ${p.x}, ${p.z}`);
    const b = boxes[0];
    assert.ok(!(p.x + R > b.minX + 1e-3 && p.x - R < b.maxX - 1e-3 && p.z + R > b.minZ + 1e-3 && p.z - R < b.maxZ - 1e-3), `inside the post at ${p.x}, ${p.z}`);
  }
});

test('a random walk among angled buildings never ends up inside one', () => {
  const rings: number[][] = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) rings.push(rotatedRect(-50 + i * 18, -50 + j * 18, 8 + (i % 3) * 3, 5 + (j % 2) * 4, i * 17 + j * 29));
  const walls = new Walls(rings);
  let seed = 7;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const p = { x: -59, z: -59 };
  let blocked = 0;
  let angle = 0;
  for (let step = 0; step < 20000; step++) {
    if (step % 25 === 0) angle = rand() * Math.PI * 2;
    const dist = 0.02 + rand() * 0.6;
    if (moveWithCollision(p, Math.cos(angle) * dist, Math.sin(angle) * dist, R, [], WORLD, walls)) blocked++;
    assert.ok(!walls.overlaps(p.x, p.z, R), `step ${step}: inside at ${p.x}, ${p.z}`);
  }
  assert.ok(blocked > 300, `only ${blocked} blocked steps`);
});

test('ring helpers: winding, inside test, distance', () => {
  const sq = [0, 0, 4, 0, 4, 4, 0, 4];
  assert.ok(shoelace(sq) > 0);
  assert.ok(shoelace(reversed(sq)) < 0);
  assert.ok(pointInRing(2, 2, sq) && !pointInRing(5, 2, sq));
  assert.equal(distanceToRing(2, -3, sq), 3);
  assert.equal(distanceToRing(2, 1, sq), 1);
});
