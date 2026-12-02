// Where the downloaded XDiavel stands in the built town (scene/bikes.ts): one red/black motor in the outbound kerb
// lay-by beyond the R8/GT500 and before the gate merge, walkable and boardable, with its moving outline clear of the
// ?autowalk route and the gate lanes. No static collider is added. Run with: npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { PLAYER_RADIUS } from '../src/player.ts';
import { standSpot } from '../src/seating.ts';
import { Walls } from '../src/walls.ts';
import { bikeOutlines } from '../src/scene/bikeFleet.ts';
import { BIKE } from '../src/scene/bikeSpec.ts';
import { ACCESS_HALF_WIDTH } from '../src/scene/layout.ts';
import { roadCentreX } from '../src/scene/approach.ts';

const world = buildWorld(new THREE.Scene());

/** A point is walkable if it is neither in a ground box nor in a wall/vehicle outline. */
const clear = (x: number, z: number): boolean =>
  !world.walls.overlaps(x, z, PLAYER_RADIUS) &&
  !world.colliders.some((c) => x + PLAYER_RADIUS > c.minX && x - PLAYER_RADIUS < c.maxX && z + PLAYER_RADIUS > c.minZ && z - PLAYER_RADIUS < c.maxZ);

test('one motor is parked in the outbound lay-by at z = 48', () => {
  const fleet = world.bikes;
  assert.ok(fleet, 'the built world has the bike fleet');
  assert.equal(fleet.spots.length, 1);
  const s = fleet.spots[0];
  assert.equal(s.x, -(ACCESS_HALF_WIDTH - 1.0));
  assert.equal(s.x, -6.3);
  assert.equal(s.z, 48);
  assert.equal(s.yaw, 0);
  assert.equal(s.color, 0x2f6fbd);
  assert.ok(s.x > world.bounds.minX && s.x < world.bounds.maxX && s.z > world.bounds.minZ && s.z < world.bounds.maxZ, 'inside the world');
  assert.ok(Math.abs(world.ground(s.x, s.z)) < 0.3, 'on walkable ground, not a roof');
  assert.equal(fleet.seats.length, 1, 'its seat was joined into the world');
  assert.equal(fleet.seats[0].length, 1, 'the rider has one seat');
});

test('the rider can stand beside the parked bike and get on from either side', () => {
  const fleet = world.bikes!;
  const seat = fleet.seats[0][0];
  const at = standSpot(seat, clear);
  assert.ok(at, 'there is a clear place to stand beside the bike');
  assert.ok(Math.hypot(at.x - seat.x, at.z - seat.z) < 1.6, 'beside it, not across the road');
  for (const side of [-1, 1]) {
    const door = { x: fleet.spots[0].x + side * 0.75, z: fleet.spots[0].z - 0.05 };
    assert.ok(clear(door.x, door.z), `a rider can stand on side ${side}`);
  }
});

test('the moving outline stays off the autowalk route and the west gate line', () => {
  const s = world.bikes!.spots[0];
  const outline = new Walls(bikeOutlines(s));
  const clearOfBike = (x: number, z: number) => !outline.overlaps(x, z, PLAYER_RADIUS);
  for (let i = 0; i < world.route.length; i++) {
    const a = world.route[i];
    const b = world.route[(i + 1) % world.route.length];
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5));
    for (let n = 0; n <= steps; n++) {
      const x = a.x + ((b.x - a.x) * n) / steps;
      const z = a.z + ((b.z - a.z) * n) / steps;
      assert.ok(clearOfBike(x, z), `autowalk would hit the bike at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
  }
  for (let z = -153; z <= 52; z += 0.5) assert.ok(clearOfBike(-3.8, z), `west gate lane blocked at z ${z}`);
});

test('it is clear of the keke rank, both parked cars and the road centreline', () => {
  const s = world.bikes!.spots[0];
  const kekes = world.kekes!.spots.filter((k) => k.z < 25);
  const cars = world.vehicles!.spots.filter((v) => v.key !== 'bus');
  for (const other of [...kekes, ...cars]) {
    assert.ok(Math.hypot(s.x - other.x, s.z - other.z) > BIKE.length / 2 + 2.5, `clear of the vehicle at z ${other.z}`);
  }
  assert.ok(Math.abs(s.x - roadCentreX(s.z)) > 5, 'well off the road centreline');
  // A moving outline goes into walls.setMoving, never into the static colliders or solid rings.
  assert.ok(!world.colliders.some((c) => s.x > c.minX - 1 && s.x < c.maxX + 1 && s.z > c.minZ - 1 && s.z < c.maxZ + 1),
    'the parked spot added no static collider');
});
