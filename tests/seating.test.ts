// Sitting down on benches and tables, and getting up to a clear spot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { nearestSeat, seatedRoot, standSpot, fromLocal, taken, HIP_ABOVE_SEAT, type Seat } from '../src/seating.ts';
import { buildWorld } from '../src/world.ts';
import { overlapsAny } from '../src/collision.ts';
import { PLAYER_RADIUS } from '../src/player.ts';

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

test("a character's front (local -Z) turned by its yaw lands where player.ts faces", () => {
  // yaw 0 faces -Z; yaw PI/2 faces -X (atan2(-fx, -fz) = PI/2 for fx = -1)
  const ahead0 = fromLocal(0, 0, 0, 0, -1);
  assert.ok(near(ahead0.x, 0) && near(ahead0.z, -1));
  const ahead90 = fromLocal(0, 0, Math.PI / 2, 0, -1);
  assert.ok(near(ahead90.x, -1) && near(ahead90.z, 0));
  const right90 = fromLocal(0, 0, Math.PI / 2, 1, 0); // facing -X, the right hand points to -Z
  assert.ok(near(right90.x, 0) && near(right90.z, -1));
});

test('nearest free seat within reach; seats somebody is on are skipped', () => {
  const a: Seat = { x: 0, z: 0, y: 0.45, yaw: 0 };
  const b: Seat = { x: 1, z: 0, y: 0.45, yaw: 0 };
  assert.equal(nearestSeat([a, b], 0.9, 0), b);
  assert.equal(nearestSeat([a, b], 5, 0), null, 'out of reach');
  taken.add(b);
  try {
    assert.equal(nearestSeat([a, b], 0.9, 0), a);
  } finally {
    taken.delete(b);
  }
});

test('seated, the hips land on the seat whichever way it faces', () => {
  const hips = { x: 0.02, y: 0.55, z: 0.12 }; // the seated pose: hips a little behind the feet
  for (const yaw of [0, 1, Math.PI, -2.5]) {
    const seat: Seat = { x: 10, z: -4, y: 0.45, yaw };
    const root = seatedRoot(seat, hips);
    const h = fromLocal(root.x, root.z, yaw, hips.x, hips.z); // where the hips end up
    assert.ok(near(h.x, seat.x) && near(h.z, seat.z), `yaw ${yaw}`);
    assert.ok(near(root.y + hips.y, seat.y + HIP_ABOVE_SEAT));
  }
});

test('gets up in front of the seat when there is room, else behind it, else to the side, else stays put', () => {
  const seat: Seat = { x: 0, z: 0, y: 0.45, yaw: Math.PI }; // facing +Z
  const front = standSpot(seat, () => true)!;
  assert.ok(near(front.x, 0) && front.z > 0.5 && near(front.yaw, Math.PI));
  const back = standSpot(seat, (_x, z) => z < 0)!;
  assert.ok(back.z < -0.5 && near(back.yaw, 2 * Math.PI), 'behind, facing away from the seat');
  const side = standSpot(seat, (x) => Math.abs(x) > 0.5)!;
  assert.ok(Math.abs(side.x) > 0.5);
  assert.equal(standSpot(seat, () => false), null);
});

test('every seat in the world can be sat on and got up from, never into anything solid', () => {
  const world = buildWorld(new THREE.Scene());
  assert.ok(world.seats.length > 0, 'the world has seats');
  const clear = (x: number, z: number) =>
    !overlapsAny(x, z, PLAYER_RADIUS, world.colliders) && !world.walls.overlaps(x, z, PLAYER_RADIUS);
  for (const seat of world.seats) {
    const spot = standSpot(seat, clear);
    assert.ok(spot, `no room to stand by the seat at ${seat.x}, ${seat.z}`);
    assert.ok(Math.hypot(spot.x - seat.x, spot.z - seat.z) < 1.6, 'and it is right next to the seat');
  }
});
