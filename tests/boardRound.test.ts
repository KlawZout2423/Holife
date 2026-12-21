// Getting into a vehicle from the side its door isn't on: you walk round it to the door, never in through its body.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CharacterBody } from '../src/character.ts';
import { PLAYER_RADIUS, PlayerController } from '../src/player.ts';
import { vehicleOutlines, vehicleSeats, vehicleToWorld, type VehicleSpot } from '../src/scene/vehicleFleets.ts';
import { CAR_SPECS } from '../src/scene/vehicleSpecs.ts';
import { boardingOf, nearestSeat, taken } from '../src/seating.ts';
import { Walls } from '../src/walls.ts';
import type { WorldInfo } from '../src/world.ts';

const SPEC = CAR_SPECS.bus;
const BODY = SPEC.solid[0];

/** A coach standing at an angle on open ground, and a player beside it at (lx, lz) of its own frame. */
function besideCoach(lx: number, lz: number, extra: number[][] = []) {
  const spot = { x: 12, z: -7, yaw: 0.7, key: 'bus' } as unknown as VehicleSpot;
  const walls = new Walls([]);
  walls.setMoving(spot, vehicleOutlines(SPEC, spot));
  if (extra.length) walls.setMoving('extra', extra.map((r) => {
    const out: number[] = [];
    for (let i = 0; i < r.length; i += 2) { const p = vehicleToWorld(spot, r[i], r[i + 1]); out.push(p.x, p.z); }
    return out;
  }));
  const seats = vehicleSeats(SPEC, spot);
  const world = { colliders: [], walls, bounds: { minX: -90, maxX: 90, minZ: -90, maxZ: 90 }, seats, ground: () => 0 } as unknown as WorldInfo;
  const group = new THREE.Group();
  const at = vehicleToWorld(spot, lx, lz);
  group.position.set(at.x, 0, at.z);
  const controller = new PlayerController(group, new CharacterBody(group), world);
  controller.vehicleKind = () => 'car';
  const local = () => {
    const [dx, dz] = [group.position.x - spot.x, group.position.z - spot.z];
    return { x: dx * Math.cos(spot.yaw) - dz * Math.sin(spot.yaw), z: dx * Math.sin(spot.yaw) + dz * Math.cos(spot.yaw) };
  };
  const state = () => (controller as unknown as { state: string }).state;
  return { controller, local, state };
}

/** Presses F and runs until he's seated, back on foot, or `limit` s are up: where he was at every step on foot. */
function board(c: ReturnType<typeof besideCoach>, limit = 20) {
  c.controller.triggerInteract();
  const walked: { x: number; z: number }[] = [];
  let from: { x: number; z: number } | null = null;
  let t = 0;
  for (; t < limit; t += 1 / 60) {
    c.controller.update(1 / 60, 0);
    const s = c.state();
    if (s === 'approach') walked.push(c.local());
    if (s === 'sitting' && !from) from = c.local();
    if (s === 'seated' || (s === 'free' && t > 0.1)) break;
  }
  return { walked, from, t };
}

const clearOfBody = (p: { x: number; z: number }) => {
  const dx = Math.max(BODY.minX - p.x, p.x - BODY.maxX, 0);
  const dz = Math.max(BODY.minZ - p.z, p.z - BODY.maxZ, 0);
  return Math.hypot(dx, dz);
};

for (const [name, lx, lz] of [["beside the driver's window", 1.75, 3.4], ["a step back from the driver's window", 2.4, 3.4], ['beside the second row', 1.75, 1.4]] as const) {
  test(`the coach is boarded from the driver's side (${name}) by walking round to its door`, () => {
    const c = besideCoach(lx, lz);
    const { walked, from, t } = board(c);
    assert.equal(c.state(), 'seated', `still ${c.state()} after ${t.toFixed(1)} s`);
    assert.ok(from && from.x < BODY.minX, `he got in from x ${from?.x.toFixed(2)}: through the side of the bus, not its door`);
    assert.ok(Math.abs(from.z - (SPEC.doors[0].z + SPEC.doors[0].rear) / 2) < 0.5, `at the door, z ${from.z.toFixed(2)}`);
    const nearest = Math.min(...walked.map(clearOfBody));
    assert.ok(nearest > PLAYER_RADIUS - 0.05, `he passed ${nearest.toFixed(2)} m from the bodywork`);
    assert.ok(t < 12, `it took ${t.toFixed(1)} s`);
    assert.equal(boardingOf(c.controller.currentSeat!)?.carrier.x, 12);
  });
}

test('from the door side he walks straight to the door, as before', () => {
  const c = besideCoach(-2.4, 3.4);
  const { from, t } = board(c);
  assert.equal(c.state(), 'seated');
  assert.ok(from && from.x < BODY.minX);
  assert.ok(t < 4.5, `${t.toFixed(1)} s`);
});

test('with both ends of the bus blocked he gives up and stays outside', () => {
  const wall = (z: number) => [-6, z - 0.1, 6, z - 0.1, 6, z + 0.1, -6, z + 0.1];
  const c = besideCoach(1.75, 3.4, [wall(4.35), wall(-4.8)]);
  const { from } = board(c, 30);
  assert.equal(from, null, 'he slid in through the bodywork');
  assert.equal(c.state(), 'free');
  assert.ok(clearOfBody(c.local()) > PLAYER_RADIUS - 0.05);
});

test("you can get in from a step or two off the driver's side, and not from across the road", () => {
  const spot = { x: 12, z: -7, yaw: 0.7, key: 'bus' } as unknown as VehicleSpot;
  const seats = vehicleSeats(SPEC, spot);
  const offered = (lx: number, lz: number) => { const p = vehicleToWorld(spot, lx, lz); return nearestSeat(seats, p.x, p.z); };
  assert.equal(offered(2.4, 3.4), seats[0], "the driver's seat, by the driver's window");
  assert.equal(offered(BODY.maxX + 1.5, 3.4), seats[0]);
  assert.equal(offered(BODY.maxX + 1.8, 3.4), null, 'too far off');
  assert.equal(offered(0, BODY.minZ - 1.2), null, 'nobody gets in by the back window');
  taken.add(seats[0]);
  try {
    assert.notEqual(offered(2.4, 3.4), seats[0], 'somebody is driving');
  } finally {
    taken.delete(seats[0]);
  }
});
