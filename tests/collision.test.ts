// Pure collision tests. Run with: npm test
// Expected numbers are worked out by hand from the fixture box below, not computed by the code under test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveWithCollision, overlapsAny, type CollisionContact, type Rect } from '../src/collision.ts';
import { Walls } from '../src/walls.ts';

const R = 0.5; // player half-size used in these tests
const WALL: Rect = { minX: 10, maxX: 20, minZ: -5, maxZ: 5 };
const WORLD: Rect = { minX: -60, maxX: 60, minZ: -60, maxZ: 60 };
const NEAR = 1e-3; // allowed distance from a face after stopping

// Independent "is the player inside this box" check (does not use production code).
function inside(p: { x: number; z: number }, r: number, b: Rect): boolean {
  const e = 1e-6;
  return p.x + r > b.minX + e && p.x - r < b.maxX - e && p.z + r > b.minZ + e && p.z - r < b.maxZ - e;
}

function close(actual: number, expected: number, label: string): void {
  assert.ok(Math.abs(actual - expected) <= NEAR, `${label}: expected ${expected}, got ${actual}`);
}

test('moves freely when nothing is in the way', () => {
  const p = { x: 0, z: 0 };
  const blocked = moveWithCollision(p, 3, -2, R, [WALL], WORLD);
  assert.equal(blocked, false);
  close(p.x, 3, 'x');
  close(p.z, -2, 'z');
});

test('stops at the near face when walking straight into a wall from each side', () => {
  const cases = [
    { name: 'from -X', start: { x: 5, z: 0 }, dx: 10, dz: 0, want: { x: 9.5, z: 0 } },
    { name: 'from +X', start: { x: 25, z: 0 }, dx: -10, dz: 0, want: { x: 20.5, z: 0 } },
    { name: 'from -Z', start: { x: 15, z: -10 }, dx: 0, dz: 10, want: { x: 15, z: -5.5 } },
    { name: 'from +Z', start: { x: 15, z: 10 }, dx: 0, dz: -10, want: { x: 15, z: 5.5 } },
  ];
  for (const c of cases) {
    const p = { ...c.start };
    const blocked = moveWithCollision(p, c.dx, c.dz, R, [WALL], WORLD);
    assert.equal(blocked, true, `${c.name}: should report blocked`);
    close(p.x, c.want.x, `${c.name} x`);
    close(p.z, c.want.z, `${c.name} z`);
    assert.ok(!inside(p, R, WALL), `${c.name}: ended inside the wall`);
  }
});

test('slides along the wall when moving diagonally into it', () => {
  const p = { x: 9, z: 0 };
  moveWithCollision(p, 2, 3, R, [WALL], WORLD);
  close(p.x, 9.5, 'x stops at the face');
  close(p.z, 3, 'z keeps its full movement');
});

test('sliding along a wall it is already touching keeps full speed (no sticky walls)', () => {
  const p = { x: 5, z: 0 };
  moveWithCollision(p, 10, 0, R, [WALL], WORLD); // now resting against the -X face
  const blocked = moveWithCollision(p, 0, 4, R, [WALL], WORLD);
  assert.equal(blocked, false);
  close(p.z, 4, 'z');
  close(p.x, 9.5, 'x unchanged');
});

test('can walk away from a wall it is touching', () => {
  const p = { x: 5, z: 0 };
  moveWithCollision(p, 10, 0, R, [WALL], WORLD);
  moveWithCollision(p, -3, 0, R, [WALL], WORLD);
  close(p.x, 6.5, 'x');
});

test('does not tunnel through a thin wall on a huge step', () => {
  const thin: Rect = { minX: 10, maxX: 10.2, minZ: -5, maxZ: 5 };
  const p = { x: 5, z: 0 };
  moveWithCollision(p, 100, 0, R, [thin], WORLD);
  close(p.x, 9.5, 'x');
});

test('repeated running steps into a wall settle at the face without creeping in', () => {
  const p = { x: 5, z: 0 };
  for (let i = 0; i < 40; i++) moveWithCollision(p, 0.8, 0, R, [WALL], WORLD); // 8 m/s at the 0.1 s frame cap
  close(p.x, 9.5, 'x');
  assert.ok(!inside(p, R, WALL));
});

test('running diagonally into a corner never ends up inside', () => {
  const p = { x: 7, z: -8 };
  for (let i = 0; i < 30; i++) {
    moveWithCollision(p, 0.8 * Math.SQRT1_2, 0.8 * Math.SQRT1_2, R, [WALL], WORLD);
    assert.ok(!inside(p, R, WALL), `step ${i}: inside at ${p.x.toFixed(3)}, ${p.z.toFixed(3)}`);
  }
});

test('world edge stops the player and allows sliding along it', () => {
  const p = { x: 59, z: 0 };
  assert.equal(moveWithCollision(p, 5, 0, R, [], WORLD), true);
  close(p.x, 60, 'x at +X edge');
  moveWithCollision(p, 1, 2, R, [], WORLD);
  close(p.x, 60, 'x still at edge');
  close(p.z, 2, 'z slid along edge');

  const q = { x: 0, z: -59 };
  moveWithCollision(q, 0, -5, R, [], WORLD);
  close(q.z, -60, 'z at -Z edge');
});

test('never changes the player height', () => {
  const p = { x: 5, y: 1.25, z: 0 };
  moveWithCollision(p, 10, 3, R, [WALL], WORLD);
  assert.equal(p.y, 1.25);
});

test('overlapsAny: inside counts, touching and outside do not', () => {
  assert.equal(overlapsAny(15, 0, R, [WALL]), true, 'centre of wall');
  assert.equal(overlapsAny(9.6, 0, R, [WALL]), true, '0.1 m into the face (edge at 10.1)');
  assert.equal(overlapsAny(9.4, 0, R, [WALL]), false, '0.1 m short of the face (edge at 9.9)');
  assert.equal(overlapsAny(9.5, 0, R, [WALL]), false, 'exactly touching');
  assert.equal(overlapsAny(0, 0, R, [WALL]), false, 'far away');
});

test('contacts name the face that stopped the move', () => {
  const p = { x: 5, z: 0 };
  const contacts: CollisionContact[] = [];
  moveWithCollision(p, 10, 0, R, [WALL], WORLD, undefined, contacts);
  assert.ok(contacts.length > 0, 'a contact was reported');
  const hit = contacts.find((c) => c.nx === -1 && c.nz === 0);
  assert.ok(hit, `the -X face: ${JSON.stringify(contacts)}`);
  close(hit.x, 10, 'contact point on the face');
  assert.ok(hit.depth <= 0, 'the sweep stopped before overlapping');
});

test('a character already inside a box is settled out to the offset gap', () => {
  const p = { x: 9.8, z: 0 };
  const contacts: CollisionContact[] = [];
  moveWithCollision(p, 0, 0, R, [WALL], WORLD, undefined, contacts);
  assert.ok(!inside(p, R, WALL), `ended at ${p.x.toFixed(3)}`);
  close(p.x, 9.5, 'pushed back to the near face');
  assert.ok(contacts.some((c) => c.nx === -1 && c.depth > 0), 'the depenetration was reported');
});

test('an angled wall is slid along instead of sticking; its normal is reported', () => {
  // A thin strip along z = x .. x + 0.5, so a +X move meets it at 45°.
  const walls = new Walls([[-10, -10, 10, 10, 10, 10.5, -10, -9.5]]);
  const p = { x: 0, z: 3 };
  const contacts: CollisionContact[] = [];
  const blocked = moveWithCollision(p, 8, 0, R, [], WORLD, walls, contacts);
  assert.equal(blocked, true, 'the wall took part of the move');
  assert.ok(p.x > 1.5, `still travelled forward to x ${p.x.toFixed(2)}`);
  assert.ok(p.z > 3.5, `and slid up the wall to z ${p.z.toFixed(2)}`);
  assert.ok(contacts.some((c) => c.nx < -0.4 && c.nz > 0.4), `outward normal: ${JSON.stringify(contacts)}`);
});
