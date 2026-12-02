// The vehicle another player drives moves in everybody's world (src/network/rides.ts): the local copy eases to where
// they say it is, its wheels turn, its seats follow; the one the local player is driving is left alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newMotion } from '../src/driving.ts';
import { followRides, myRide, type RideFleet } from '../src/network/rides.ts';
import type { RideState } from '../src/network/protocol.ts';

function fleet(n: number, driven = -1): RideFleet & { movedList: number[] } {
  const movedList: number[] = [];
  return {
    spots: Array.from({ length: n }, (_, i) => ({ x: i * 10, z: 0, yaw: 0 })),
    motions: Array.from({ length: n }, () => newMotion()),
    driven,
    moved: (i: number) => movedList.push(i),
    movedList,
  };
}

const ride = (over: Partial<RideState>): RideState => ({ fleet: 'car', index: 1, x: 10, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 0, steer: 0, horn: false, ...over });

test('a remote driver car eases to where they are, its wheels turning, its seats following', () => {
  const cars = fleet(3);
  for (let t = 0; t < 1; t += 1 / 60) followRides([ride({ x: 14, z: 3, yaw: 0.5, speed: 8 })], { keke: null, car: cars, bike: null }, () => 0.33, 1 / 60);
  const s = cars.spots[1];
  assert.ok(Math.hypot(s.x - 14, s.z - 3) < 0.01 && Math.abs(s.yaw - 0.5) < 0.01, `at ${s.x.toFixed(2)}, ${s.z.toFixed(2)}`);
  assert.equal(cars.motions[1].speed, 8);
  assert.ok(cars.motions[1].spin !== 0, 'the wheels turned');
  assert.ok(cars.movedList.every((i) => i === 1) && cars.movedList.length > 0, 'only that car was moved, and told so');
  assert.equal(cars.spots[0].x, 0, 'the others stay put');
});

test('a far jump is taken at once; the car the local player drives is theirs on this screen', () => {
  const cars = fleet(3, 1);
  followRides([ride({ x: 500, z: 500 })], { keke: null, car: cars, bike: null }, () => 0.33, 1 / 60);
  assert.equal(cars.spots[1].x, 10, 'the local driver keeps their car');
  const other = fleet(3);
  followRides([ride({ x: 500, z: 500 })], { keke: null, car: other, bike: null }, () => 0.33, 1 / 60);
  assert.equal(other.spots[1].x, 500, 'a respawn is not slid across town');
  followRides([ride({ index: 9 })], { keke: null, car: other, bike: null }, () => 0.33, 1 / 60); // no such car here: ignored
});

test('my ride is what I drive, or nothing on foot', () => {
  const cars = fleet(2);
  assert.equal(myRide('car', cars, -1, false), null);
  const r = myRide('car', cars, 1, true)!;
  assert.deepEqual([r.fleet, r.index, r.x, r.horn], ['car', 1, 10, true]);
  const bike = myRide('bike', fleet(1), 0, false)!;
  assert.deepEqual([bike.fleet, bike.index, bike.x], ['bike', 0, 0]);
});

test('a remote rider moves the motor with its wheel, engine and seat following', () => {
  const bikes = fleet(1, -1);
  for (let t = 0; t < 1; t += 1 / 60) {
    followRides([ride({ fleet: 'bike', index: 0, x: 6, z: -2, yaw: 0.3, roll: -0.2, speed: 7, steer: 0.4 })],
      { keke: null, car: null, bike: bikes }, (f) => (f === 'bike' ? 0.3 : 0.33), 1 / 60);
  }
  const s = bikes.spots[0];
  const m = bikes.motions[0];
  assert.ok(Math.hypot(s.x - 6, s.z + 2) < 0.01 && Math.abs(s.roll + 0.2) < 0.01, 'the bike follows the rider');
  assert.equal(m.engine, true, 'its engine and lamps come on');
  assert.equal(m.speed, 7);
  assert.equal(m.steer, 0.4);
  assert.ok(m.spin > 0 && bikes.movedList.length > 0, 'the wheel turned and the seat followed');
  const turns = (7 / 0.3) % (Math.PI * 2);
  assert.ok(Math.abs(m.spin - turns) < 0.01, 'the bike tyre radius was used, not a car tyre');
});
