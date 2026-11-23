// Inside the G. M. Afeti Auditorium (scene/auditorium.ts): a door between the stair towers, a hall of seats facing a
// stage, steps up onto the stage and a balcony at the back. Walked through with the player's own collision.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { moveWithCollision, overlapsAny } from '../src/collision.ts';
import { PLAYER_RADIUS } from '../src/player.ts';
import { standSpot } from '../src/seating.ts';
import { WEST } from '../src/scene/layout.ts';
import { HALL, hallSeats } from '../src/scene/auditorium.ts';
import { GROWTH } from '../src/scene/grass.ts';

const scene = new THREE.Scene();
const world = buildWorld(scene);
const R = PLAYER_RADIUS;
const a = WEST.auditorium;
const clear = (x: number, z: number) => !overlapsAny(x, z, R, world.colliders) && !world.walls.overlaps(x, z, R);
const inHall = (x: number, z: number) => x > a.minX && x < a.maxX && z > a.minZ && z < a.maxZ;

/** Walks the player from `from` through each point in turn, in small steps; returns where they got to. */
function walk(from: { x: number; z: number }, ...points: { x: number; z: number }[]): { x: number; z: number } {
  const p = { ...from };
  for (const t of points) {
    for (let k = 0; k < 4000; k++) {
      const [dx, dz] = [t.x - p.x, t.z - p.z];
      const d = Math.hypot(dx, dz);
      if (d < 0.02) break;
      const s = Math.min(d, 0.05);
      moveWithCollision(p, (dx / d) * s, (dz / d) * s, R, world.colliders, world.bounds, world.walls);
    }
  }
  return p;
}

const near = (p: { x: number; z: number }, t: { x: number; z: number }, within = 0.1) => Math.hypot(p.x - t.x, p.z - t.z) < within;

test('the door is in the boulevard face, between the two stair towers, and you can walk in from the forecourt', () => {
  const [t0, t1] = [...WEST.towers.z].sort((p, q) => p - q);
  assert.ok(HALL.door.z0 > t0 + WEST.towers.radius && HALL.door.z1 < t1 - WEST.towers.radius, 'between the towers');
  const mid = (HALL.door.z0 + HALL.door.z1) / 2;
  const outside = { x: a.maxX + 4, z: mid };
  const inside = { x: a.maxX - 3, z: mid };
  assert.ok(clear(outside.x, outside.z) && clear(inside.x, inside.z));
  assert.ok(near(walk(outside, inside), inside), 'walked in through the door');
  assert.equal(world.indoors(outside.x, outside.z), null);
  const room = world.indoors(inside.x, inside.z);
  assert.ok(room && room.ceiling >= 10, `a hall, ceiling ${room?.ceiling}`);
});

test('everywhere else the walls are solid: walking at them from outside gets you nowhere', () => {
  const mid = (HALL.door.z0 + HALL.door.z1) / 2;
  const tries: [{ x: number; z: number }, { x: number; z: number }][] = [
    [{ x: a.maxX + 3, z: mid - 8 }, { x: a.maxX - 3, z: mid - 8 }], // east wall, away from the door
    [{ x: (a.minX + a.maxX) / 2, z: a.maxZ + 3 }, { x: (a.minX + a.maxX) / 2, z: a.maxZ - 3 }], // south end
    [{ x: (a.minX + a.maxX) / 2, z: a.minZ - 3 }, { x: (a.minX + a.maxX) / 2, z: a.minZ + 3 }], // north end, behind the stage
  ];
  for (const [from, to] of tries) {
    if (!clear(from.x, from.z)) continue; // something else stands outside there
    const got = walk(from, to);
    assert.ok(!inHall(got.x, got.z), `got in at ${got.x.toFixed(1)}, ${got.z.toFixed(1)}`);
  }
});

test('the stage stands up off the floor; its steps climb to it a riser at a time, and its front edge stops you walking off', () => {
  const s = HALL.stage;
  const cx = (a.minX + a.maxX) / 2;
  assert.ok(Math.abs(world.ground(cx, (s.front + a.minZ) / 2) - s.top) < 0.02, `stage top ${world.ground(cx, (s.front + a.minZ) / 2)}`);
  assert.ok(world.ground(cx, s.front + 3) < 0.1, 'the hall floor is low');
  for (const x of HALL.steps.xs) {
    // Up the steps, from the floor in front of them to the stage behind: no riser over 0.35 m.
    let last = world.ground(x, s.front + 1.5);
    for (let z = s.front + 1.5; z > s.front - 1; z -= 0.05) {
      const g = world.ground(x, z);
      assert.ok(g - last <= 0.35, `a ${(g - last).toFixed(2)} m riser at ${x}, ${z.toFixed(2)}`);
      last = g;
    }
    assert.ok(Math.abs(last - s.top) < 0.02, 'on the stage at the top');
  }
  // From the hall floor you walk up a flight onto the stage...
  const x = HALL.steps.xs[1];
  const up = walk({ x, z: s.front + 2 }, { x, z: s.front - 2 });
  assert.ok(near(up, { x, z: s.front - 2 }), `up the steps: ${up.x.toFixed(2)}, ${up.z.toFixed(2)}`);
  // ...but not straight up (or off) the front of it.
  const blocked = walk({ x: cx, z: s.front + 2 }, { x: cx, z: s.front - 2 });
  assert.ok(blocked.z > s.front, 'the stage front is a wall from the floor');
  const off = walk({ x: cx, z: s.front - 1.5 }, { x: cx, z: s.front + 2 });
  assert.ok(off.z < s.front, 'and an edge from the stage');
});

test('rows of seats face the stage, with aisles between the blocks and a cross aisle at the door', () => {
  const seats = hallSeats();
  assert.ok(seats.length >= 300, `${seats.length} seats`);
  const fromWorld = world.seats.filter((s) => inHall(s.x, s.z));
  assert.equal(fromWorld.length, seats.length, 'every hall seat is in the world');
  for (const s of seats) {
    assert.ok(Math.abs(s.yaw) < 1e-9, 'facing the stage (-z)');
    assert.ok(s.z > HALL.stage.front + 2, 'not on the stage');
    assert.ok(s.z < HALL.door.z0 - 0.4 || s.z > HALL.door.z1 + 0.4, 'not in the cross aisle at the door');
    const spot = standSpot(s, clear);
    assert.ok(spot, `nowhere to stand by the seat at ${s.x.toFixed(2)}, ${s.z.toFixed(2)}`);
    assert.ok(spot!.z < s.z, 'you stand in front of it, in the row, not behind it');
  }
  // From the door you can walk to the end of any row, down the side aisle, and along the row to its middle.
  const mid = (HALL.door.z0 + HALL.door.z1) / 2;
  const door = { x: a.maxX - 1, z: mid };
  const front = seats.reduce((m, s) => (s.z < m.z ? s : m));
  const rowSpot = standSpot(front, clear)!;
  const aisleX = HALL.hall.maxX - HALL.aisle.side / 2;
  const got = walk(door, { x: aisleX, z: mid }, { x: aisleX, z: rowSpot.z }, rowSpot);
  assert.ok(near(got, rowSpot), `reached the front row: ${got.x.toFixed(2)}, ${got.z.toFixed(2)}`);
});

test('nothing outside grows or stands inside the hall: no trees, no grass, no townspeople seats', () => {
  const trunks = scene.getObjectByName('tree trunk outlines')?.userData.solidRings as number[][] | undefined;
  for (const r of trunks ?? []) assert.ok(!inHall(r[0], r[1]), `a tree in the hall at ${r[0]}, ${r[1]}`);
  for (let x = a.minX + 1; x < a.maxX; x += 2) {
    for (let z = a.minZ + 1; z < a.maxZ; z += 2) assert.equal(world.grass.at(x, z), GROWTH.bare, `grass at ${x}, ${z}`);
  }
});
