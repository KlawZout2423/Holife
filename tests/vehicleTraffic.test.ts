// The downloaded cars that drive themselves (vehicleTraffic.ts): pure controls along a waypoint route, borrowing
// kekeAI.ts's obstacle avoidance. No DOM, no three.js. Run with: npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Point } from '../src/autopilot.ts';
import type { DriveControls, DriveWorld } from '../src/driving.ts';
import { CAR_SPECS } from '../src/scene/vehicleSpecs.ts';
import { VehicleFleet } from '../src/scene/vehicleFleets.ts';
import { Walls } from '../src/walls.ts';
import { newTrafficState, trafficControls, type TrafficState } from '../src/vehicleTraffic.ts';

const spec = CAR_SPECS.bus; // the sports cars are parked by request; only the bus runs AI traffic
const route: readonly Point[] = [{ x: 0, z: 60 }, { x: 3, z: 80 }, { x: 0, z: 0 }];

test('a car with a clear road follows its route and keeps the controls it was given', () => {
  const state = newTrafficState();
  const at = { x: 0, z: 0, yaw: 0 };
  const c = trafficControls(spec, state, at, { speed: 0 }, route, []);
  assert.ok(c.pedal > 0, 'it pulls away');
  assert.ok(Math.abs(c.steer) < 1e-9, 'straight down the road, no steering');
  assert.equal(c.handbrake, false);
  assert.equal(state.waypoint, 0, 'it has not reached the first corner');

  at.z = 59; // within reach of the corner: brake first so a fast car cannot overshoot it
  const braking = trafficControls(spec, state, at, { speed: 8 }, route, []);
  assert.ok(braking.pedal < 0, 'it brakes for the corner');
  assert.equal(state.waypoint, 0, 'it keeps this leg until it has actually stopped');
  const held = trafficControls(spec, state, at, { speed: 0 }, route, []);
  assert.equal(state.waypoint, 1, 'the corner is passed, not argued with forever');
  assert.ok(held.handbrake, 'it parks for the instant it hands over');
});

test('a wall ahead steers the car aside and eases the throttle, but a clear road does not', () => {
  const clearState = newTrafficState();
  const blockedState = newTrafficState();
  const at = { x: 0, z: 0, yaw: 0 };
  const wall = [{ minX: -3, maxX: 3, minZ: 8, maxZ: 10 }];
  const clear = trafficControls(spec, clearState, at, { speed: 5 }, [{ x: 0, z: 60 }], []);
  const blocked = trafficControls(spec, blockedState, at, { speed: 5 }, [{ x: 0, z: 60 }], wall);
  assert.ok(blocked.steer > 0.5, `it steers round: ${blocked.steer}`);
  assert.ok(blocked.pedal <= 0.25, `it slows for the wall: ${blocked.pedal}`);
  assert.ok(clear.pedal > blocked.pedal, 'the clear road keeps its throttle');
  assert.ok(clear.pedal <= spec.traffic.throttle + 1e-9, 'and never exceeds its own preset');
});

test('a car going too fast for its traffic preset lifts off', () => {
  const c = trafficControls(spec, newTrafficState(), { x: 0, z: 0, yaw: 0 }, { speed: spec.traffic.maxSpeed + 4 }, route, []);
  assert.ok(c.pedal <= 0, 'it does not keep flooring it');
});

test('a route with a wall beside it keeps moving without entering the wall', () => {
  const spots = [{ key: 'bus' as const, x: 0, z: 0, yaw: 0, color: 0, route: [{ x: 0, z: 40 }, { x: 0, z: 0 }] }];
  const fleet = new VehicleFleet(spots);
  const walls = new Walls([]);
  const world: DriveWorld = {
    colliders: [{ minX: 3, maxX: 6, minZ: 14, maxZ: 17 }],
    walls,
    bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
    ground: () => 0,
    surface: () => 'asphalt',
  };
  fleet.join([], walls, () => 0);
  const state: TrafficState[] = spots.map(() => newTrafficState());
  let far = 0;
  let metres = 0;
  for (let i = 0; i < 1800; i++) {
    const controls: (DriveControls | null)[] = [];
    const engine: boolean[] = [];
    spots.forEach((s, k) => {
      const c = trafficControls(CAR_SPECS[s.key], state[k], s, fleet.motions[k], s.route!, world.colliders);
      controls.push(c);
      engine.push(true);
    });
    fleet.updateAll(1 / 60, { controls, engine }, world, []);
    far = Math.max(far, spots[0].z);
    metres += Math.abs(fleet.motions[0].speed) / 60;
    assert.ok(!world.colliders.some((b) => spots[0].x > b.minX && spots[0].x < b.maxX && spots[0].z > b.minZ && spots[0].z < b.maxZ), 'it never parks in the wall');
  }
  assert.ok(far > 15, `it got somewhere: ${far.toFixed(1)} m`);
  assert.ok(metres > 30, `it actually drove: ${metres.toFixed(1)} m`);
});
