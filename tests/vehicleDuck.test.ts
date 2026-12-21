// On foot, a vehicle's roof is only ducked under where you could walk under it. Walking up to a car, or to a keke's
// solid nose or back, doesn't bend you over (the body looks ahead for roofs, and used to find one inside the car);
// stepping into a keke's open cab, or sliding into a car's seat, does. Getting into or out of a car fades the view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CharacterBody } from '../src/character.ts';
import { PlayerController } from '../src/player.ts';
import { vehicleOutlines, vehicleSeats, vehicleToWorld, type VehicleSpot } from '../src/scene/vehicleFleets.ts';
import { CAR_SPECS } from '../src/scene/vehicleSpecs.ts';
import { KEKE, kekeOutlines, kekeRoof, kekeSeats, kekeToWorld, type KekeSpot } from '../src/scene/keke.ts';
import { taken } from '../src/seating.ts';
import { screenFade } from '../src/ui/fade.ts';
import { Walls } from '../src/walls.ts';
import type { WorldInfo } from '../src/world.ts';

const R8 = CAR_SPECS.r8;
const SHELL = R8.solid[0];

function world(seats: WorldInfo['seats'], walls: Walls): WorldInfo {
  return { colliders: [], walls, bounds: { minX: -90, maxX: 90, minZ: -90, maxZ: 90 }, seats, ground: () => 0 } as unknown as WorldInfo;
}

/** A player standing at (x, z), and what his body takes for the roof over a point. */
function standing(w: WorldInfo, x: number, z: number) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const body = new CharacterBody(group);
  const controller = new PlayerController(group, body, w);
  controller.vehicleKind = () => 'car';
  const state = () => (controller as unknown as { state: string }).state;
  return { controller, body, group, state };
}

function besideCar() {
  taken.clear();
  const spot = { x: 12, z: -7, yaw: 0.7, key: 'r8' } as unknown as VehicleSpot;
  const walls = new Walls([]);
  walls.setMoving(spot, vehicleOutlines(R8, spot));
  const seats = vehicleSeats(R8, spot);
  // a metre clear of its left side, level with the front seats
  const at = vehicleToWorld(spot, SHELL.maxX + 1, seats[0] ? R8.seats[0].z : 0);
  return { spot, seats, ...standing(world(seats, walls), at.x, at.z) };
}

function besideKeke() {
  taken.clear();
  const spot: KekeSpot = { x: -20, z: 30, yaw: -1.2, color: 0xf2c21b, variant: 0 };
  const walls = new Walls([]);
  walls.setMoving(spot, kekeOutlines(spot));
  const seats = kekeSeats(spot);
  const at = kekeToWorld(spot, KEKE.doors.bench.x + 0.6, KEKE.doors.bench.z);
  return { spot, seats, ...standing(world(seats, walls), at.x, at.z) };
}

test('walking up to a car, its roof is no roof to duck under: you never walk inside it', () => {
  const c = besideCar();
  assert.equal(c.state(), 'free');
  assert.ok(c.body.ceilingAt, 'the body looks for roofs (there are vehicles about)');
  // where the body's look-ahead lands as he walks at its side: inside the bodywork, under the roof
  for (const [lx, lz] of [[SHELL.maxX - 0.3, 0.3], [0, 0], [SHELL.maxX - 0.1, R8.seats[0].z]]) {
    const p = vehicleToWorld(c.spot, lx, lz);
    assert.equal(c.body.ceilingAt!(p.x, p.z), null, `a roof over (${lx}, ${lz}) of the car: he'd bend over beside it`);
  }
});

test("walking up to a keke's nose or back, he doesn't duck; walking into its open cab, he does", () => {
  const c = besideKeke();
  for (const [lx, lz, part] of [[0, 0.9, 'nose'], [0.3, 1.2, 'nose'], [0, -0.9, 'back'], [0.5, -1.1, 'back']] as const) {
    const p = kekeToWorld(c.spot, lx, lz);
    assert.equal(c.body.ceilingAt!(p.x, p.z), null, `a roof over its ${part} (${lx}, ${lz}): nobody walks in there`);
  }
  for (const [lx, lz] of [[0.45, 0], [-0.45, 0.3], [0.66, -0.1]] as const) {
    const p = kekeToWorld(c.spot, lx, lz);
    const roof = c.body.ceilingAt!(p.x, p.z);
    assert.ok(roof !== null && Math.abs(roof - kekeRoof(lx, lz)!) < 1e-9, `no roof over the open cab at (${lx}, ${lz}): ${roof}`);
  }
});

/** Presses F (or gets up) and runs until `done`, or `limit` s: the darkest the view got, and when each state began. */
function run(c: ReturnType<typeof besideCar>, done: (s: string) => boolean, limit = 20) {
  const began = new Map<string, number>();
  let darkest = 0;
  let t = 0;
  for (; t < limit; t += 1 / 60) {
    c.controller.update(1 / 60, 0);
    const s = c.state();
    if (!began.has(s)) began.set(s, t);
    darkest = Math.max(darkest, screenFade());
    if (done(s)) break;
  }
  return { began, darkest, t };
}

test("sliding into a car's seat, its roof is over his head (and stays so, sat in it)", () => {
  const c = besideCar();
  c.controller.triggerInteract();
  run(c, (s) => s === 'seated');
  assert.equal(c.state(), 'seated');
  const seat = c.controller.currentSeat!;
  assert.equal(c.body.ceilingAt!(seat.x, seat.z), R8.height - 0.08);
});

test('getting into a car the view goes dark and clears with him in the seat; getting out, the same', () => {
  const c = besideCar();
  c.controller.triggerInteract();
  const into = run(c, (s) => s === 'seated');
  assert.equal(c.state(), 'seated');
  assert.ok(into.darkest > 0.99, `the view only got ${into.darkest.toFixed(2)} dark getting in`);
  // the slide is skipped once it's dark: he's in his seat well before a whole slide (1.1 s) is played out
  const slid = into.t - into.began.get('sitting')!;
  assert.ok(slid < 0.5, `the slide took ${slid.toFixed(2)} s: it was seen, not hidden`);
  for (let i = 0; i < 60; i++) c.controller.update(1 / 60, 0);
  assert.equal(screenFade(), 0, 'the view cleared again');

  c.controller.triggerInteract();
  const out = run(c, (s) => s === 'free');
  assert.equal(c.state(), 'free');
  assert.ok(out.darkest > 0.99, `the view only got ${out.darkest.toFixed(2)} dark getting out`);
  for (let i = 0; i < 60; i++) c.controller.update(1 / 60, 0);
  assert.equal(screenFade(), 0, 'the view cleared again');
});
