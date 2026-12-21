// The downloaded cars as objects in the world: their seats come from the GLB nodes, their bodies are solid, and
// seats, outlines and motions follow a car wherever it goes. Run with: npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import {
  buildVehicleFleet,
  CAR_KEY_LIST,
  type CarKey,
  driverEye,
  VEHICLE_BATCH_KINDS,
  VehicleFleet,
  vehicleBatchKinds,
  vehicleOutlines,
  vehicleSeats,
  vehicleToWorld,
  vehiclesIn,
  withBackface,
  type VehicleSpot,
} from '../src/scene/vehicleFleets.ts';
import { CAR_SPECS } from '../src/scene/vehicleSpecs.ts';
import { PLAYER_RADIUS } from '../src/player.ts';
import { facingFront, nearestSeat, onCarrier, onCarrier3, standSpot } from '../src/seating.ts';
import { Walls } from '../src/walls.ts';
import type { DriveWorld } from '../src/driving.ts';

interface Gltf {
  nodes: { name: string; translation?: number[]; mesh?: number }[];
  meshes: { primitives: { attributes: Record<string, number> }[] }[];
  accessors: { min?: number[]; max?: number[] }[];
}

/** A named part's box in its model's own axes. */
function partBox(glb: Gltf, name: string): { min: number[]; max: number[] } {
  const node = glb.nodes.find((n) => n.name === name);
  assert.ok(node?.mesh !== undefined, `the model has a ${name}`);
  const t = node.translation ?? [0, 0, 0];
  const boxes = glb.meshes[node.mesh].primitives.map((p) => glb.accessors[p.attributes.POSITION]);
  return {
    min: t.map((v, k) => v + Math.min(...boxes.map((b) => b.min![k]))),
    max: t.map((v, k) => v + Math.max(...boxes.map((b) => b.max![k]))),
  };
}

function readGlb(key: CarKey | 'motorbike'): Gltf {
  const buf = readFileSync(`public/models/${key}.glb`);
  assert.equal(buf.toString('ascii', 0, 4), 'glTF');
  const length = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + length)) as Gltf;
}

/** Every seat node in every car's GLB is a seat in the matching fleet spec, at the same place. */
test('vehicle seats match the seat empties in their GLBs', () => {
  for (const key of CAR_KEY_LIST) {
    const glb = readGlb(key);
    const spec = CAR_SPECS[key];
    for (const seat of spec.seats) {
      const node = glb.nodes.find((n) => n.name === seat.name);
      assert.ok(node, `${key}.glb has ${seat.name}`);
      const at = node.translation!;
      assert.ok(Math.hypot(at[0] - seat.x, at[1] - seat.y, at[2] - seat.z) < 1e-3, `${seat.name} is where the spec says`);
    }
    assert.equal(spec.seats.length, glb.nodes.filter((n) => n.name.startsWith('seat_')).length, 'no missing seat');
  }
});

test('each car door turns about its own front edge and is as long as the leaf in the model', () => {
  for (const key of CAR_KEY_LIST) {
    const glb = readGlb(key);
    for (const d of CAR_SPECS[key].doors) {
      const leaf = partBox(glb, d.side > 0 ? 'door_l' : 'door_r');
      assert.ok(Math.abs(leaf.max[2] - d.z) < 0.03, `${key}: hinge at ${d.z}, the leaf's front edge at ${leaf.max[2].toFixed(3)}`);
      assert.ok(Math.abs(leaf.min[2] - d.rear) < 0.03, `${key}: rear ${d.rear}, the leaf's rear edge at ${leaf.min[2].toFixed(3)}`);
    }
  }
});

test("the coach's door is only the door: it ends at the model's own shut lines, not in the side of the bus", () => {
  // [measured 2026-12-19] the shut lines are at z 3.21 behind and 4.01 in front, from y 0.32 to 2.39
  const leaf = partBox(readGlb('bus'), 'door_r');
  assert.ok(Math.abs(leaf.min[2] - 3.215) < 0.02 && Math.abs(leaf.max[2] - 4.01) < 0.02, `z ${leaf.min[2].toFixed(3)}..${leaf.max[2].toFixed(3)}`);
  assert.ok(leaf.min[1] > 0.3 && leaf.max[1] < 2.41, `y ${leaf.min[1].toFixed(3)}..${leaf.max[1].toFixed(3)}`);
});

test("nothing sticks out of the motorbike: its bars, lamp and fairing stay behind the front tyre's front edge", () => {
  const glb = readGlb('motorbike');
  const tyre = partBox(glb, 'wheel_front');
  for (const part of ['body', 'steer']) {
    const box = partBox(glb, part);
    assert.ok(box.max[2] < tyre.max[2] + 0.05, `${part} reaches z ${box.max[2].toFixed(2)}, the tyre ${tyre.max[2].toFixed(2)}`);
  }
});

test('every seat of each downloaded car can be reached with the body solid, at any heading', () => {
  for (const key of CAR_KEY_LIST) {
    const spec = CAR_SPECS[key];
    for (const yaw of [0, 0.7, Math.PI / 2, 2.6, Math.PI, -1.1]) {
      const spot: VehicleSpot = { key, x: 4, z: -6, yaw, color: 0 };
      const walls = new Walls(vehicleOutlines(spec, spot));
      for (const seat of vehicleSeats(spec, spot)) {
        const stand = standSpot(seat, (x, z) => !walls.overlaps(x, z, PLAYER_RADIUS));
        assert.ok(stand, `${key} ${seat.boarding!.at.x}/${seat.boarding!.at.z} has a way in at yaw ${yaw}`);
        assert.ok(Math.hypot(stand.x - seat.x, stand.z - seat.z) < 1.7, 'the way in is beside the car, not across town');
        const mid = vehicleToWorld(spot, seat.boarding!.at.x, seat.boarding!.at.z);
        assert.ok(walls.overlaps(mid.x, mid.z, PLAYER_RADIUS), 'the car body stops you walking through the seat');
      }
    }
  }
});

test('a vehicle body is solid at its middle and its seats face the front', () => {
  for (const key of CAR_KEY_LIST) {
    const spec = CAR_SPECS[key];
    const spot: VehicleSpot = { key, x: 12, z: 30, yaw: 1.2, color: 0 };
    const rings = vehicleOutlines(spec, spot);
    assert.equal(rings.length, spec.solid.length);
    const walls = new Walls(rings);
    for (const r of rings) {
      const cx = (r[0] + r[2] + r[4] + r[6]) / 4;
      const cz = (r[1] + r[3] + r[5] + r[7]) / 4;
      assert.ok(walls.overlaps(cx, cz, PLAYER_RADIUS), `${key} is solid`);
    }
    const seats = vehicleSeats(spec, spot);
    assert.equal(seats[0].boarding?.driver, true, 'first seat is the driver');
    for (const seat of seats) assert.ok(Math.abs(seat.yaw - facingFront(spot)) < 1e-9);
  }
});

test('a shared door picks the seat you are beside, so the driver can be boarded', () => {
  for (const key of CAR_KEY_LIST) {
    const spec = CAR_SPECS[key];
    const spot: VehicleSpot = { key, x: 4, z: -6, yaw: 0.7, color: 0 };
    const seats = vehicleSeats(spec, spot);
    if (spec.doors.some((d) => d.any)) {
      // the coach: everybody uses its one door; by the driver's window you get the driver's seat, at the door a seat
      // in the front row on the door's side
      const driver = seats[0].boarding!.at;
      const beside = onCarrier(spot, Math.sign(driver.x) * (spec.width / 2 + 0.6), driver.z);
      assert.equal(nearestSeat(seats, beside.x, beside.z), seats[0], `${key}: by the driver's window, the driver's seat`);
      const door = seats[0].boarding!.ways[0].door;
      const at = onCarrier(spot, door.x, door.z);
      const got = nearestSeat(seats, at.x, at.z)!;
      assert.ok(Math.sign(got.boarding!.at.x) === Math.sign(door.x) || got === seats[0], `${key}: at the door, a seat on its side`);
      continue;
    }
    for (const [i, seat] of seats.slice(0, 2).entries()) {
      const door = seat.boarding!.ways[0].door;
      const p = onCarrier(spot, door.x, door.z);
      assert.equal(nearestSeat(seats, p.x, p.z), seat, `${key} door ${i} picks its own seat`);
    }
  }
});

test('a car door never swings through somebody standing at its door spot', () => {
  for (const key of CAR_KEY_LIST) {
    const spec = CAR_SPECS[key];
    const spot: VehicleSpot = { key, x: 0, z: 0, yaw: 0, color: 0 };
    for (const seat of vehicleSeats(spec, spot)) {
      for (const way of seat.boarding!.ways) {
        const door = spec.doors.find((d) => d.side === Math.sign(way.door.x) && !d.any);
        if (!door) continue;
        const fromHinge = Math.hypot(way.door.x - door.x, way.door.z - door.z);
        assert.ok(fromHinge > door.z - door.rear + 0.1, `${key}: stand spot ${fromHinge.toFixed(2)} m from the hinge, door ${(door.z - door.rear).toFixed(2)} m long`);
      }
    }
  }
});

test("an open car door's leaf is solid, so you cannot walk through it", () => {
  for (const key of ['r8', 'gt500'] as const) {
    const spec = CAR_SPECS[key];
    const spot: VehicleSpot = { key, x: 0, z: 0, yaw: 0, color: 0 };
    assert.equal(vehicleOutlines(spec, spot, [0, 0]).length, spec.solid.length, `${key}: shut doors add nothing`);
    assert.equal(vehicleOutlines(spec, spot, [0.5, 0]).length, spec.solid.length, `${key}: a half-swung leaf stays passable`);
    const rings = vehicleOutlines(spec, spot, [1, 0]);
    assert.equal(rings.length, spec.solid.length + 1, `${key}: the open leaf is solid`);
    const d = spec.doors.find((x) => x.side > 0)!;
    const th = -d.side * d.swing;
    const rear = { x: d.x + Math.sin(th) * (d.rear - d.z), z: d.z + Math.cos(th) * (d.rear - d.z) };
    const mid = onCarrier(spot, (d.x + rear.x) / 2, (d.z + rear.z) / 2);
    const walls = new Walls(rings);
    assert.ok(walls.overlaps(mid.x, mid.z, PLAYER_RADIUS), `${key}: the leaf blocks at (${mid.x.toFixed(2)}, ${mid.z.toFixed(2)})`);
    const door = vehicleSeats(spec, spot)[0].boarding!.ways[0].door;
    const at = onCarrier(spot, door.x, door.z);
    assert.ok(!walls.overlaps(at.x, at.z, PLAYER_RADIUS), `${key}: but not the place you stand to get in`);
    // Both doors open at once, as they can be: every place you stand to get in stays clear.
    const both = new Walls(vehicleOutlines(spec, spot, [1, 1]));
    for (const seat of vehicleSeats(spec, spot)) {
      for (const way of seat.boarding!.ways) {
        const p = onCarrier(spot, way.door.x, way.door.z);
        assert.ok(!both.overlaps(p.x, p.z, PLAYER_RADIUS), `${key}: the door spot at (${way.door.x.toFixed(2)}, ${way.door.z.toFixed(2)}) is clear with both doors open`);
      }
    }
  }
});

test('seats, outlines and shadows follow a car that is driven', () => {
  const spot: VehicleSpot = { key: 'gt500', x: 0, z: 0, yaw: 0, color: 0 };
  const fleet = new VehicleFleet([spot]);
  const seats = fleet.seats.flat();
  const walls = new Walls([]);
  fleet.join(seats, walls, () => 0);
  const driver = CAR_SPECS.gt500.seats[0];
  const home = vehicleToWorld(spot, driver.x, driver.z);
  assert.ok(walls.overlaps(home.x, home.z, PLAYER_RADIUS), 'its body was put into the walls');
  const world: DriveWorld = { colliders: [], walls, bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 }, ground: () => 0, surface: () => 'asphalt' };
  fleet.drive(0);
  for (let i = 0; i < 120; i++) fleet.update(1 / 60, { pedal: 1, steer: 0.3, handbrake: false }, world, []);
  assert.ok(Math.hypot(spot.x, spot.z) > 1, `it moved: ${spot.x.toFixed(1)}, ${spot.z.toFixed(1)}`);
  assert.ok(Math.abs(spot.yaw) > 0.01, 'and turned');
  const seat = fleet.seats[0][0];
  const expected = onCarrier3(spot, driver.x, driver.y, driver.z);
  assert.ok(Math.hypot(seat.x - expected.x, seat.z - expected.z) < 1e-6, 'its seat went with it');
  assert.ok(walls.overlaps(expected.x, expected.z, PLAYER_RADIUS), 'its moving outline went with it');
  assert.ok(!walls.overlaps(home.x, home.z, PLAYER_RADIUS), 'and the place it left is clear');
  const eye = driverEye(spot);
  assert.ok(eye.y > seat.y && eye.y < CAR_SPECS.gt500.height, 'the first-person eyes are in the cabin');
});

test("the coach's door leaf draws from both sides", () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  withBackface(g);
  assert.deepEqual([...g.getIndex()!.array], [0, 1, 2, 0, 2, 1], 'the triangle is added again, wound the other way');
});

test('the drawing plan is one batch per kind, discovered from the scene', () => {  assert.deepEqual([...vehicleBatchKinds()], ['r8', 'gt500', 'bus']);
  assert.deepEqual([...VEHICLE_BATCH_KINDS], ['r8', 'gt500', 'bus']);
  const scene = new THREE.Scene();
  const fleet = buildVehicleFleet(scene, CAR_KEY_LIST.map((key, i) => ({ key, x: i * 4, z: 0, yaw: 0, color: 0 })));
  assert.equal(vehiclesIn(scene), fleet);
  // show() is browser-only; the seats exist immediately, for world.ts to collect.
  assert.equal(scene.getObjectByName('vehicles')?.children.length, 0);
  assert.equal(fleet.seats.flat().length, CAR_KEY_LIST.reduce((n, k) => n + CAR_SPECS[k].seats.length, 0));
});

test('a car door swings open for somebody getting in beside it, and shuts once they are in', () => {
  const spot: VehicleSpot = { key: 'r8', x: 0, z: 0, yaw: 0, color: 0 };
  const fleet = new VehicleFleet([spot]);
  const door = CAR_SPECS.r8.doors[0]; // the left: the driver's
  const beside = { x: CAR_SPECS.r8.width / 2 + 0.4, z: (door.z + door.rear) / 2 };
  for (let t = 0; t < 0.5; t += 1 / 60) fleet.doors([beside], 1 / 60);
  assert.equal(fleet.doorOpen[0][0], 1, 'the driver\'s door is open');
  assert.equal(fleet.doorOpen[0][1], 0, 'the far door stays shut');
  for (let t = 0; t < 0.5; t += 1 / 60) fleet.doors([], 1 / 60);
  assert.equal(fleet.doorOpen[0][0], 0, 'and swings shut again');
  fleet.doors([{ x: 30, z: 30 }], 0.5);
  assert.equal(fleet.doorOpen[0][0], 0, 'somebody across the road opens nothing');
});

test('a door only opens for somebody using that car, not a rider passing on a keke', () => {
  const spot: VehicleSpot = { key: 'r8', x: 0, z: 0, yaw: 0, color: 0 };
  const fleet = new VehicleFleet([spot]);
  const door = CAR_SPECS.r8.doors[0];
  const beside = { x: CAR_SPECS.r8.width / 2 + 0.4, z: (door.z + door.rear) / 2 };
  const keke = { x: spot.x, z: spot.z, yaw: spot.yaw };
  for (let t = 0; t < 0.5; t += 1 / 60) fleet.doors([{ ...beside, carrier: keke }], 1 / 60);
  assert.equal(fleet.doorOpen[0][0], 0, 'a keke rider beside the car leaves its door shut');
  for (let t = 0; t < 0.5; t += 1 / 60) fleet.doors([{ ...beside, carrier: spot }], 1 / 60);
  assert.equal(fleet.doorOpen[0][0], 1, 'the car opens for its own rider');
});

test('the coach opens its one door for anybody getting on, wherever they sit', () => {
  const spot: VehicleSpot = { key: 'bus', x: 0, z: 0, yaw: 0, color: 0 };
  const fleet = new VehicleFleet([spot]);
  const back = CAR_SPECS.bus.seats.at(-1)!;
  for (let t = 0; t < 0.6; t += 1 / 60) fleet.doors([{ x: back.x, z: back.z }], 1 / 60);
  assert.equal(fleet.doorOpen[0][1], 1, 'its door (on the right) is open');
});
