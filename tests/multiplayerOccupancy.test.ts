// Two players in one car (src/network/remotePlayer.ts, src/driving.ts): a seated remote player is an occupant, not a
// pedestrian in the road. Their root sits inside the car's own footprint, so treating it as an on-foot obstacle holds
// the driver's brake down until they get out. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Walls } from '../src/walls.ts';
import { newMotion, stepVehicle, type DriveWorld, type Motion, type Person } from '../src/driving.ts';
import { remoteFeet } from '../src/network/remotePlayer.ts';
import { CAR_SPECS } from '../src/scene/vehicleSpecs.ts';
import { seatedRoot, type Carrier, type Seat } from '../src/seating.ts';

const DT = 1 / 60;
const BOUNDS = { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 };
const world = (): DriveWorld => ({ colliders: [], walls: new Walls([]), bounds: BOUNDS, ground: () => 0 });
const remote = (seated: boolean, x: number, z: number) => ({ seated, group: { position: { x, z } } });

function car(): { c: Carrier; m: Motion } {
  const m = newMotion();
  m.engine = true;
  m.started = 5;
  return { c: { x: 0, z: 0, yaw: 0 }, m };
}

function drive(people: readonly Person[], seconds: number, c: Carrier, m: Motion): void {
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    stepVehicle(CAR_SPECS.r8, c, m, { pedal: 1, steer: 0.2, handbrake: false }, world(), DT, people, 0, true);
  }
}

test('seated remote players are occupants, not people in the road; an exited passenger is on foot again', () => {
  const driver = remote(true, 0, 0);
  const passenger = remote(true, -0.35, -0.12);
  assert.deepEqual(remoteFeet([driver, passenger]), [], 'driver and passenger occupy the car without becoming obstacles');

  passenger.seated = false;
  passenger.group.position.x = 4;
  passenger.group.position.z = -1;
  assert.deepEqual(remoteFeet([driver, passenger]), [{ x: 4, z: -1 }], 'once out, the passenger is walked round again');

  const walker = remote(false, 2, 3);
  assert.deepEqual(remoteFeet([walker]), [{ x: 2, z: 3 }], 'an ordinary remote pedestrian is still seen');
});

test('the driver pulls away and steers with a passenger seated in the car, and keeps going after they exit', () => {
  const spec = CAR_SPECS.r8;
  const seat = { x: spec.seats[1].x, y: spec.seats[1].y, z: spec.seats[1].z, yaw: 0 } as Seat;
  const seatedAt = seatedRoot(seat, { x: 0, y: 0.55, z: 0.1 });

  // The repro: the same avatar, still fed to physics as a person, holds the car at a standstill.
  const blockedCar = car();
  drive([seatedAt], 2, blockedCar.c, blockedCar.m);
  assert.equal(blockedCar.m.speed, 0, 'an on-foot obstacle at the passenger seat stops the car');
  assert.ok(blockedCar.m.blocked && blockedCar.c.z === 0, 'the current bug: blocked before it can move');

  // The fix on the driver's client: the passenger's snapshot says seated, so it never reaches vehicle collision.
  const passenger = remote(true, seatedAt.x, seatedAt.z);
  const driven = car();
  drive(remoteFeet([passenger]), 2, driven.c, driven.m);
  assert.ok(driven.c.z > 3, `pulled away with the passenger aboard (z ${driven.c.z.toFixed(2)})`);
  assert.ok(driven.m.speed > 3 && !driven.m.blocked, `the driver's controls still work (${driven.m.speed.toFixed(2)} m/s)`);
  assert.ok(driven.c.yaw > 0.05, `and the driver can still steer (${driven.c.yaw.toFixed(2)} rad)`);

  // Passenger exits to clear ground: the car carries on instead of stopping because they left the car.
  passenger.seated = false;
  passenger.group.position.x = 5;
  passenger.group.position.z = -2;
  const speed = driven.m.speed;
  drive(remoteFeet([passenger]), 1, driven.c, driven.m);
  assert.ok(driven.m.speed >= speed, `still accelerating after the exit (${driven.m.speed.toFixed(2)} m/s)`);
  assert.ok(!driven.m.blocked, 'the exit does not block the car');
});
