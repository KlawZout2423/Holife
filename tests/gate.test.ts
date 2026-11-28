// The guard room (scene/gate.ts): one of the two gatehouses is a real room with a courtyard doorway, a chair to sit
// on and an interior outline, without opening a new hole in the campus boundary wall.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { moveWithCollision } from '../src/collision.ts';
import { GATEHOUSE } from '../src/scene/layout.ts';
import { GUARD_ROOM } from '../src/scene/gate.ts';

const world = buildWorld(new THREE.Scene());
const R = 0.35; // the player's radius
const inside = (p: { x: number; z: number }) =>
  world.colliders.some((c) => p.x + R > c.minX && p.x - R < c.maxX && p.z + R > c.minZ && p.z - R < c.maxZ) || world.walls.overlaps(p.x, p.z, R);

test('the guard room is indoors, on the campus side of the east gatehouse', () => {
  const room = world.indoors(GUARD_ROOM.cx, GUARD_ROOM.cz);
  assert.ok(room, `no indoor space at ${GUARD_ROOM.cx}, ${GUARD_ROOM.cz}`);
  assert.ok(room!.ceiling >= 2.5 && room!.floor <= 0.2, `odd floor/ceiling ${room!.floor}/${room!.ceiling}`);
  assert.equal(world.indoors(GATEHOUSE.innerX + GATEHOUSE.width / 2, -GUARD_ROOM.cz), null, 'the other house stays solid');
});

test('a guard can walk in through the courtyard doorway, but not through the wall beside it', () => {
  const start = { x: GUARD_ROOM.doorX, z: GUARD_ROOM.back - 1 };
  const moved = moveWithCollision(start, 0, 3, R, world.colliders, world.bounds, world.walls);
  assert.equal(moved, false, `the doorway blocked the guard at x=${GUARD_ROOM.doorX}`);
  assert.ok(world.indoors(start.x, start.z), 'the guard ended up inside the room');

  const beside = { x: GUARD_ROOM.doorX + 0.85, z: GUARD_ROOM.back + 0.11 };
  assert.ok(inside(beside), 'the wall beside the doorway is not solid');
});

test('the chair is a reachable indoor seat, with something solid under it', () => {
  const chair = world.seats.find((s) => Math.hypot(s.x - GUARD_ROOM.seat.x, s.z - GUARD_ROOM.seat.z) < 0.2);
  assert.ok(chair, 'the guard-room chair is not a world seat');
  assert.ok(world.indoors(chair!.x, chair!.z), 'the chair is outside the room outline');
  assert.ok(world.colliders.some((c) => chair!.x > c.minX && chair!.x < c.maxX && chair!.z > c.minZ && chair!.z < c.maxZ), 'nothing solid under the chair');
  const lift = chair!.y - world.ground(chair!.x, chair!.z);
  assert.ok(lift > 0.3 && lift < 0.8, `chair ${lift.toFixed(2)} m over the floor`);
});

test('the campus wall is still closed outside the guard house', () => {
  // East of the house the wall runs along z = 0; the west house itself is still a solid block on that line.
  for (const x of [-12, 16, 20, 40]) assert.ok(inside({ x, z: 0 }), `a gap in the wall at x=${x}`);
  for (const x of [16, 20]) {
    const p = { x, z: -3 };
    const crossed = moveWithCollision(p, 0, 6, R, world.colliders, world.bounds, world.walls);
    assert.ok(crossed, `the wall at x=${x} let somebody walk straight through`);
    assert.ok(p.z < 0, `the wall at x=${x} is open`);
  }
});
