// The rideable bike as an object in the world: one straddled driver's seat reachable from either side, a moving body
// outline, grips that turn with the bars, lamps that come on at dusk, and its four drawable parts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BIKE } from '../src/scene/bikeSpec.ts';
import { BikeFleet, bikeOutlines, bikeSeats, bikeToWorld, bikesIn, buildBikeFleet, driverEye, type BikeSpot } from '../src/scene/bikeFleet.ts';
import { boardingOf, chooseWay, facingFront, onCarrier3, standSpot } from '../src/seating.ts';
import { PLAYER_RADIUS } from '../src/player.ts';
import { Walls } from '../src/walls.ts';
import type { DriveControls, DriveWorld } from '../src/driving.ts';

const BOUNDS = { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 };
const idle: DriveControls = { pedal: 0, steer: 0, handbrake: true };
const world = (): DriveWorld => ({ colliders: [], walls: new Walls([]), bounds: BOUNDS, ground: () => 0 });
const spot = (yaw = 0): BikeSpot => ({ x: 4, z: -6, yaw, y: 0, pitch: 0, roll: 0, color: 0x2f6fbd, variant: 0 });

function fleetAt(s: BikeSpot): BikeFleet {
  const fleet = new BikeFleet([s]);
  const walls = new Walls([]);
  fleet.join([...fleet.seats.flat()], walls, () => 0);
  return fleet;
}

test('one bike has exactly one driver seat, no roof and no slide-in', () => {
  const s = spot();
  const seats = bikeSeats(s);
  assert.equal(seats.length, 1);
  const b = boardingOf(seats[0])!;
  assert.equal(b.carrier, s);
  assert.equal(b.driver, true);
  assert.equal(b.roof?.(0, 0), null, 'nothing overhead');
  assert.equal(b.slide, false);
  assert.deepEqual(b.at, BIKE.seat);
  assert.equal(b.floor, BIKE.floor);
  assert.equal(b.grips!.left.x, BIKE.grips.left.x);
  assert.equal(b.grips!.right.x, BIKE.grips.right.x);
  assert.equal(seats[0].yaw, facingFront(s));
  assert.equal(fleetAt(s).seats[0].length, 1);
});

test('the rider can stand on either side at every heading', () => {
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const s = spot(yaw);
    const seat = bikeSeats(s)[0];
    const b = boardingOf(seat)!;
    const walls = new Walls(bikeOutlines(s));
    const clear = (x: number, z: number) => !walls.overlaps(x, z, PLAYER_RADIUS);
    assert.ok(standSpot(seat, clear), `standSpot at yaw ${yaw.toFixed(2)}`);
    const sides = new Set<number>();
    for (const way of b.ways) {
      const p = bikeToWorld(s, way.door.x, way.door.z);
      assert.ok(clear(p.x, p.z), `door at yaw ${yaw.toFixed(2)} is outside the body`);
      assert.ok(chooseWay(b, p.x, p.z, clear), `chooseWay at yaw ${yaw.toFixed(2)}`);
      sides.add(Math.sign(way.door.x));
    }
    assert.deepEqual([...sides].sort(), [-1, 1], 'both sides');
  }
});

test('the body is a narrow moving outline, and the rider eye sits over the seat', () => {
  const s = spot();
  const rings = bikeOutlines(s);
  assert.equal(rings.length, BIKE.solid.length);
  const walls = new Walls(rings);
  const mid = bikeToWorld(s, 0, 0);
  assert.ok(walls.overlaps(mid.x, mid.z, PLAYER_RADIUS), 'the body stops you walking through it');
  const eye = driverEye(s);
  const seat = bikeSeats(s)[0];
  assert.ok(Math.abs(eye.x - seat.x) < 0.01 && eye.z > seat.z && eye.z < seat.z + 0.45, 'leaning forward from the seat');
  assert.ok(eye.y > seat.y + 0.5, 'at a rider\'s eye height');
});

test('moved() carries the seat, outline and grips with the bike', () => {
  const s = spot();
  const fleet = fleetAt(s);
  const seat = fleet.seats[0][0];
  const b = boardingOf(seat)!;
  const left = { ...b.grips!.left };
  s.x = 12;
  s.z = 30;
  s.y = 0.5;
  s.yaw = Math.PI / 2;
  s.pitch = 0.02;
  s.roll = -0.1;
  fleet.motions[0].steer = 0.4;
  const w = world();
  fleet.join(fleet.seats.flat(), w.walls, () => 0);
  s.x = 12;
  s.z = 30;
  s.y = 0.5;
  s.yaw = Math.PI / 2;
  s.pitch = 0.02;
  s.roll = -0.1;
  fleet.moved(0);
  const expect = onCarrier3(s, BIKE.seat.x, BIKE.seat.y, BIKE.seat.z);
  assert.ok(Math.hypot(seat.x - expect.x, seat.z - expect.z) < 1e-6, 'seat follows');
  assert.ok(Math.abs(seat.y - expect.y) < 1e-6, 'seat height follows');
  assert.ok(Math.hypot(b.grips!.left.x - left.x, b.grips!.left.z - left.z) > 0.01, 'grips turn with the bars');
  const ring = bikeOutlines(s)[0];
  assert.ok(w.walls.overlaps((ring[0] + ring[4]) / 2, (ring[1] + ring[5]) / 2, PLAYER_RADIUS), 'outline follows');
});

test('lamps fade on with the engine after dark and off by day', () => {
  const fleet = fleetAt(spot());
  const w = world();
  fleet.darkness = 1;
  fleet.drive(0);
  assert.equal(fleet.motions[0].engine, true);
  for (let i = 0; i < 5; i++) fleet.update(0.1, idle, w);
  assert.ok(fleet.lamps[0] > 0.9, `lamp ${fleet.lamps[0]}`);
  fleet.darkness = 0;
  for (let i = 0; i < 5; i++) fleet.update(0.1, idle, w);
  assert.equal(fleet.lamps[0], 0, 'off in daylight');
  fleet.drive(-1);
  assert.equal(fleet.motions[0].engine, false);
});

test('buildBikeFleet registers the fleet, and show() is safe without a browser', () => {
  const scene = new THREE.Scene();
  const fleet = buildBikeFleet(scene, [spot()]);
  assert.equal(bikesIn(scene), fleet);
  assert.equal(scene.getObjectByName('bikes'), fleet.group);
  assert.equal(fleet.indexOf(fleet.spots[0]), 0);
  assert.equal(fleet.indexOf(null), -1);
  fleet.show(); // no document in Node: nothing to draw, and no crash
  assert.equal(fleet.group.children.length, 0);
});
