// The downloaded XDiavel uses the same driving model as the cars and keke, with a lean into corners and no inside
// wheel to lift. These checks keep the new spec narrow and prove the keke path did not move.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Walls } from '../src/walls.ts';
import { footprintClear, newMotion, RE, stepKeke, stepMotorbike, type DriveControls, type DriveWorld, type Motion, type Person } from '../src/driving.ts';
import { BIKE } from '../src/scene/bikeSpec.ts';
import type { Carrier } from '../src/seating.ts';
import type { Rect } from '../src/collision.ts';

const DT = 1 / 60;
const BOUNDS: Rect = { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 };
const open = (over: Partial<DriveWorld> = {}): DriveWorld => ({ colliders: [], walls: new Walls([]), bounds: BOUNDS, ground: () => 0, ...over });
const ctl = (pedal: number, steer = 0, handbrake = false): DriveControls => ({ pedal, steer, handbrake });

function bike(): { c: Carrier; m: Motion } {
  const m = newMotion();
  m.engine = true;
  m.started = 5; // warmed up
  return { c: { x: 0, z: 0, yaw: 0 }, m };
}

function drive(c: Carrier, m: Motion, k: DriveControls | null, seconds: number, world = open(), people: Person[] = [], each?: () => void): void {
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    stepMotorbike(c, m, k, world, DT, people, true);
    each?.();
  }
}

test('BIKE is the downloaded XDiavel with a lean and no wheel lift', () => {
  assert.equal(BIKE.name, 'Motor');
  assert.equal(BIKE.length, 2.70);
  assert.equal(BIKE.wheelbase, 1.61);
  assert.equal(BIKE.liftMax, 0);
  assert.ok(BIKE.lean && BIKE.lean.per > 0 && BIKE.lean.max > 0, 'bike leans into the turn');
  assert.ok(BIKE.grip > RE.grip && BIKE.mass < RE.mass && BIKE.power > RE.power, 'a lighter, faster sportbike');
});

test('it pulls away, brakes short and backs up only from a stop', () => {
  const go = bike();
  drive(go.c, go.m, ctl(1), 1);
  assert.ok(go.m.speed > 1.2 && go.m.speed < 4, `after 1 s: ${go.m.speed.toFixed(2)} m/s`);
  assert.ok(go.c.z > 0.5 && Math.abs(go.c.x) < 1e-6, 'straight ahead is +z');

  const stop = bike();
  stop.m.speed = 10;
  stop.m.gear = 4;
  const z0 = stop.c.z;
  let t = 0;
  for (; stop.m.speed > 0 && t < 8; t += DT) stepMotorbike(stop.c, stop.m, ctl(-1), open(), DT, [], true);
  assert.ok(t < 3, `stopped in ${t.toFixed(1)} s`);
  assert.ok(stop.c.z - z0 > 2 && stop.c.z - z0 < 16, `stopped in ${(stop.c.z - z0).toFixed(1)} m`);
  drive(stop.c, stop.m, ctl(-1), 0.3);
  assert.equal(stop.m.speed, 0, 'braking to a stop does not roll straight into reverse');
  assert.notEqual(stop.m.gear, -1);

  const back = bike();
  drive(back.c, back.m, ctl(-1), 6);
  assert.ok(back.m.speed < -0.4 && back.m.speed >= -BIKE.reverse.top - 1e-9, `reverse ${back.m.speed.toFixed(2)} m/s`);
  assert.equal(back.m.gear, -1);
  assert.ok(back.c.z < -1, 'went backwards');
});

test('it steers into a corner and leans into it', () => {
  const { c, m } = bike();
  m.speed = 8;
  m.gear = 3;
  drive(c, m, ctl(0.6, 1), 1.5);
  assert.ok(c.x > 0.2 && c.yaw > 0.05, `left turn: x ${c.x.toFixed(2)}, yaw ${c.yaw.toFixed(2)}`);
  assert.ok((c.roll ?? 0) < -0.02, `leans left into the turn: roll ${c.roll}`);
  assert.equal(m.lift, 0, 'no inside wheel to lift');
});

test('the footprint stays out of walls and it stops for people', () => {
  const wall = [-15, 15, 15, 15, 15, 15.3, -15, 15.3];
  const world = open({ walls: new Walls([wall]) });
  const { c, m } = bike();
  m.speed = 10;
  m.gear = 4;
  let hit = 0;
  drive(c, m, ctl(1), 6, world, [], () => {
    assert.ok(footprintClear(c, world, world.colliders, BIKE), `inside the wall at z ${c.z.toFixed(2)}`);
    hit = Math.max(hit, m.hit);
  });
  assert.ok(hit > 0, 'felt the wall');
  assert.ok(m.speed < 1, `pinned against it: ${m.speed.toFixed(2)} m/s`);

  const person: Person[] = [{ x: 0, z: 9 }];
  const p = bike();
  let blocked = false;
  drive(p.c, p.m, ctl(1), 6, open(), person, () => { if (p.m.blocked) blocked = true; });
  assert.ok(blocked && p.m.speed < 0.1, 'stopped short of somebody in the road');
});

test('the keke contract is numerically unchanged', () => {
  const m = newMotion();
  m.engine = true;
  m.started = 5;
  const c: Carrier = { x: 0, z: 0, yaw: 0 };
  const world = open();
  for (let t = 0; t < 1; t += DT) stepKeke(c, m, ctl(1), world, DT, []);
  assert.equal(m.speed, 2.175315699063731, 'same first-gear pull after 1 s');
  assert.equal(RE.liftMax, 0.12, 'still lifts a rear wheel near its tipping limit');
  assert.equal(RE.rollPer, 0.012, 'still leans out of turns');
});
