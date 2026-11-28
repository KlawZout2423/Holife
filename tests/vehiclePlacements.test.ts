// Where the downloaded cars stand in the built town (scene/vehicles.ts): the two sports cars are parked for the
// player, the three HTU buses wait in their bays at the bus park (the bus line drives them: busRoute.test.ts), every
// door can be reached, and the ?autowalk route still gets through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { PLAYER_RADIUS } from '../src/player.ts';
import { standSpot } from '../src/seating.ts';
import { CAR_SPECS } from '../src/scene/vehicleSpecs.ts';
import { roadCentreX } from '../src/scene/approach.ts';
import { APPROACH } from '../src/scene/layout.ts';
import { BAYS } from '../src/busRoute.ts';

const world = buildWorld(new THREE.Scene());

/** A point is walkable if it is neither in a ground box nor in a wall/vehicle outline. */
const clear = (x: number, z: number): boolean =>
  !world.walls.overlaps(x, z, PLAYER_RADIUS) &&
  !world.colliders.some((c) => x + PLAYER_RADIUS > c.minX && x - PLAYER_RADIUS < c.maxX && z + PLAYER_RADIUS > c.minZ && z - PLAYER_RADIUS < c.maxZ);

test('the downloaded cars are placed: the sports cars parked, the three buses in their bays', () => {
  const fleet = world.vehicles;
  assert.ok(fleet, 'the built world has the downloaded cars');
  assert.deepEqual(fleet.spots.map((s) => s.key), ['r8', 'gt500', 'bus', 'bus', 'bus']);
  for (const s of fleet.spots) {
    assert.ok(s.x > world.bounds.minX && s.x < world.bounds.maxX && s.z > world.bounds.minZ && s.z < world.bounds.maxZ, `${s.key} is inside the world`);
    assert.ok(Math.abs(world.ground(s.x, s.z)) < 0.3, `${s.key} stands on walkable ground, not a roof`);
    assert.equal(fleet.seats.length, fleet.spots.length, 'seats were joined into the world');
  }
  fleet.spots.forEach((s, i) =>
    assert.equal(fleet.seats[i].length, CAR_SPECS[s.key].seats.length, `the ${s.key}'s seats are the ones from world.ts`),
  );
  assert.ok(fleet.spots.every((s) => !s.route), 'nothing has a road loop of its own: the cars stay parked, the bus line drives the buses');
  fleet.spots.slice(2).forEach((s, b) => {
    assert.ok(Math.hypot(s.x - BAYS[b].x, s.z - BAYS[b].z) < 0.01 && Math.abs(s.yaw - BAYS[b].yaw) < 1e-6, `bus ${b + 1} is in its bay`);
  });
});

test('every seat of every placed car has a way in from outside its solid body', () => {
  const fleet = world.vehicles!;
  for (const list of fleet.seats) {
    for (const seat of list) {
      const at = standSpot(seat, clear);
      assert.ok(at, `${seat.x.toFixed(1)}, ${seat.z.toFixed(1)} has a place to stand outside`);
      assert.ok(Math.hypot(at.x - seat.x, at.z - seat.z) < 1.6, 'the way in is beside the car, not across the road');
    }
  }
});

test('the autowalk route is still clear of the parked cars', () => {
  const route = world.route;
  for (let i = 0; i < route.length; i++) {
    const a = route[i];
    const b = route[(i + 1) % route.length];
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5));
    for (let n = 0; n <= steps; n++) {
      const x = a.x + ((b.x - a.x) * n) / steps;
      const z = a.z + ((b.z - a.z) * n) / steps;
      assert.ok(clear(x, z), `autowalk is blocked at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
  }
});

test('the cars leave the Poly Road walkways open', () => {
  const half = APPROACH.roadWidth / 2;
  for (const off of [1.1, 1.6]) {
    const pts = [];
    for (let z = 60; z <= 150; z += 10) pts.push({ x: roadCentreX(z) + half + off, z });
    const p = { ...pts[0] };
    assert.ok(clear(p.x, p.z), `+x walkway ${off} m out starts clear`);
    for (const to of pts.slice(1)) {
      const steps = Math.max(1, Math.ceil(Math.hypot(to.x - p.x, to.z - p.z) / 0.25));
      for (let n = 1; n <= steps; n++) {
        const x = p.x + ((to.x - p.x) * n) / steps;
        const z = p.z + ((to.z - p.z) * n) / steps;
        assert.ok(clear(x, z), `+x walkway ${off} m out blocked at ${x.toFixed(2)}, ${z.toFixed(2)}`);
      }
      p.x = to.x;
      p.z = to.z;
    }
  }
});
