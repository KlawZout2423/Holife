// Inside the G. M. Afeti Auditorium (scene/auditorium.ts): the main way in through the porch, a foyer and a corridor
// on the ground floor under the seats out to the floor of the hall by the stage, the rows of seats climbing from that
// floor to the top floor, and the glass door in the face that looks at the gate. Walked through with the player's
// own collision. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { moveWithCollision, overlapsAny } from '../src/collision.ts';
import { PLAYER_RADIUS } from '../src/player.ts';
import { standSpot } from '../src/seating.ts';
import { WEST } from '../src/scene/layout.ts';
import { HALL, hallSeats, rakeRow } from '../src/scene/auditorium.ts';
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

test('the door is in the slanted face by the gate, between the round tower and the curved bay, and you can walk in from the forecourt', () => {
  const t = WEST.tower;
  assert.ok(HALL.door.z0 > t.z + t.radius && HALL.door.z1 < WEST.corner.turn[1], 'between the tower and the bay');
  assert.ok(HALL.door.z0 > WEST.corner.end[1], 'in the slanted face, not the boulevard face');
  const mid = (HALL.door.z0 + HALL.door.z1) / 2;
  const outside = { x: a.maxX + 4, z: mid };
  const inside = { x: a.maxX - 3, z: mid };
  assert.ok(clear(outside.x, outside.z) && clear(inside.x, inside.z));
  assert.ok(near(walk(outside, inside), inside), 'walked in through the door');
  assert.equal(world.indoors(outside.x, outside.z), null);
  const room = world.indoors(inside.x, inside.z);
  assert.ok(room && room.ceiling >= 10, `a hall, ceiling ${room?.ceiling}`);
});

test('the main way in is the porch: its middle door, the foyer under the seats, and the corridor to the floor by the stage, all on the ground floor', () => {
  const e = HALL.entrance;
  const x = (e.x0 + e.x1) / 2;
  const cx = (HALL.corridor.minX + HALL.corridor.maxX) / 2;
  // [photo] The porch's middle column stands on its front, in line with the door: round it, then in.
  const route = [
    { x: x + 1.5, z: WEST.porch.minZ - 3 }, // in front of the porch, to one side of its middle column
    { x: x + 1.5, z: WEST.porch.minZ + 1.5 }, // up past the column, under the balcony
    { x, z: WEST.porch.minZ + 3 }, // behind it, in line with the door
    { x, z: (HALL.foyer.minZ + HALL.foyer.maxZ) / 2 }, // through the door, into the foyer
    { x: cx, z: (HALL.foyer.minZ + HALL.foyer.maxZ) / 2 }, // along it
    { x: cx, z: HALL.rake.front + 2 }, // up the corridor, out by the stage
  ];
  assert.ok(clear(route[0].x, route[0].z));
  const got = walk(route[0], ...route.slice(1));
  assert.ok(near(got, route[route.length - 1]), `got to ${got.x.toFixed(2)}, ${got.z.toFixed(2)}`);
  assert.ok(!clear(x, WEST.porch.minZ + 0.45), 'the middle column is solid');
  for (let k = 1; k < route.length; k++) {
    const [p, q] = [route[k - 1], route[k]];
    for (let t = 0; t <= 1; t += 0.02) {
      const g = world.ground(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t);
      assert.ok(g < 0.4, `ground ${g.toFixed(2)} on the way, leg ${k}`);
    }
  }
  const foyer = world.indoors(x, (HALL.foyer.minZ + HALL.foyer.maxZ) / 2);
  assert.ok(foyer && foyer.ceiling < 4, `the foyer is low, under the seats: ceiling ${foyer?.ceiling}`);
  const corridor = world.indoors(cx, (HALL.foyer.maxZ + HALL.rake.front) / 2);
  assert.ok(corridor && corridor.ceiling < 4, `so is the corridor: ceiling ${corridor?.ceiling}`);
  // From the corridor you can't get onto the seats sideways: its wall stands between.
  const side = walk({ x: cx, z: -36 }, { x: HALL.rake.minX + 1, z: -36 });
  assert.ok(side.x < HALL.rake.minX, 'the corridor wall');
});

test('everywhere else the walls are solid: walking at them from outside gets you nowhere', () => {
  const mid = (HALL.door.z0 + HALL.door.z1) / 2;
  const tries: [{ x: number; z: number }, { x: number; z: number }][] = [
    [{ x: a.maxX + 3, z: mid - 8 }, { x: a.maxX - 3, z: mid - 8 }], // east wall, away from the door
    [{ x: (a.minX + a.maxX) / 2, z: a.maxZ + 3 }, { x: (a.minX + a.maxX) / 2, z: a.maxZ - 3 }], // the road end, behind the stage
    [{ x: a.minX + 3, z: a.minZ - 3 }, { x: a.minX + 3, z: a.minZ + 3 }], // the face into the campus, beside the porch
  ];
  for (const [from, to] of tries) {
    if (!clear(from.x, from.z)) continue; // something else stands outside there
    const got = walk(from, to);
    assert.ok(!inHall(got.x, got.z), `got in at ${got.x.toFixed(1)}, ${got.z.toFixed(1)}`);
  }
});

test('the stage at the road end stands up off the floor; its steps climb to it a riser at a time, and its front edge stops you walking off', () => {
  const s = HALL.stage;
  const cx = (HALL.hall.minX + s.east) / 2;
  assert.ok(Math.abs(world.ground(cx, (s.front + a.maxZ) / 2) - s.top) < 0.02, `stage top ${world.ground(cx, (s.front + a.maxZ) / 2)}`);
  assert.ok(world.ground(cx, s.front - 3) < 0.1, 'the floor in front of it is low');
  for (const x of HALL.steps.xs) {
    // Up the steps, from the floor in front of them to the stage behind: no riser over 0.35 m.
    let last = world.ground(x, s.front - 1.5);
    for (let z = s.front - 1.5; z < s.front + 1; z += 0.05) {
      const g = world.ground(x, z);
      assert.ok(g - last <= 0.35, `a ${(g - last).toFixed(2)} m riser at ${x}, ${z.toFixed(2)}`);
      last = g;
    }
    assert.ok(Math.abs(last - s.top) < 0.02, 'on the stage at the top');
  }
  // From the floor you walk up a flight onto the stage...
  const x = HALL.steps.xs[1];
  const up = walk({ x, z: s.front - 2 }, { x, z: s.front + 2 });
  assert.ok(near(up, { x, z: s.front + 2 }), `up the steps: ${up.x.toFixed(2)}, ${up.z.toFixed(2)}`);
  // ...but not straight up (or off) the front of it.
  const blocked = walk({ x: cx, z: s.front - 2 }, { x: cx, z: s.front + 2 });
  assert.ok(blocked.z < s.front, 'the stage front is a wall from the floor');
  const off = walk({ x: cx, z: s.front + 1.5 }, { x: cx, z: s.front - 2 });
  assert.ok(off.z > s.front, 'and an edge from the stage');
});

test('the seats climb in rows from the floor by the stage to the top floor, facing the stage, and the aisles go up a step at a time', () => {
  const seats = hallSeats();
  assert.ok(seats.length >= 200, `${seats.length} seats`);
  const fromWorld = world.seats.filter((s) => inHall(s.x, s.z));
  assert.equal(fromWorld.length, seats.length, 'every hall seat is in the world');
  const top = rakeRow(HALL.rake.rows - 1).top;
  assert.ok(top > 3 * 3.6 - 0.2, `the last row is at the top floor: ${top.toFixed(2)} m`);
  for (const s of seats) {
    assert.ok(Math.abs(s.yaw - Math.PI) < 1e-9, 'facing the stage (+z)');
    assert.ok(s.z < HALL.stage.front - 2, 'not on the stage');
    const spot = standSpot(s, clear);
    assert.ok(spot, `nowhere to stand by the seat at ${s.x.toFixed(2)}, ${s.z.toFixed(2)}`);
    assert.ok(spot!.z > s.z, 'you stand in front of it, in the row, not behind it');
    const floor = world.ground(spot!.x, spot!.z);
    assert.ok(Math.abs(floor + 0.47 - s.y) < 0.05, `standing on its own row: floor ${floor.toFixed(2)}, seat ${s.y.toFixed(2)}`);
  }
  // Up the aisle by the lobby wall, from the floor to the back: no riser over 0.35 m, and you end at the top.
  const aisleX = HALL.hall.maxX - 0.6;
  const back = HALL.rake.front - HALL.rake.rows * HALL.rake.pitch;
  let last = world.ground(aisleX, HALL.rake.front + 1);
  for (let z = HALL.rake.front + 1; z > back + 0.2; z -= 0.05) {
    const g = world.ground(aisleX, z);
    assert.ok(g - last <= 0.35, `a ${(g - last).toFixed(2)} m riser in the aisle at ${z.toFixed(2)}`);
    last = g;
  }
  assert.ok(Math.abs(last - top) < 0.02, `at the top of the aisle: ${last.toFixed(2)}`);
  // From the door by the gate you can walk onto the floor, up the aisle, and along the front row to its middle.
  const mid = (HALL.door.z0 + HALL.door.z1) / 2;
  const door = { x: a.maxX - 1, z: mid };
  const front = seats.reduce((m, s) => (s.z > m.z ? s : m));
  const rowSpot = standSpot(front, clear)!;
  const got = walk(door, { x: aisleX, z: mid }, { x: aisleX, z: rowSpot.z }, rowSpot);
  assert.ok(near(got, rowSpot), `reached the front row: ${got.x.toFixed(2)}, ${got.z.toFixed(2)}`);
  // But not over the rows: their backs stand in the way.
  const across = walk(rowSpot, { x: rowSpot.x, z: rowSpot.z - 3 * HALL.rake.pitch });
  assert.ok(across.z > rowSpot.z - HALL.rake.pitch, 'the row behind is in the way');
});

test('nothing outside grows or stands inside the hall: no trees, no grass, no townspeople seats', () => {
  const trunks = scene.getObjectByName('tree trunk outlines')?.userData.solidRings as number[][] | undefined;
  for (const r of trunks ?? []) assert.ok(!inHall(r[0], r[1]), `a tree in the hall at ${r[0]}, ${r[1]}`);
  for (let x = a.minX + 1; x < a.maxX; x += 2) {
    for (let z = a.minZ + 1; z < a.maxZ; z += 2) assert.equal(world.grass.at(x, z), GROWTH.bare, `grass at ${x}, ${z}`);
  }
});
