// The browser-side owner of the anonymous jobs (routineGame.ts): posts are actually claimed, and the clock moves
// footballers and staff between their kit, offices and homes. Uses the real crowd/world so a seat or post that cannot
// be placed fails here rather than only in the game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Crowd, crowdWorld } from '../src/crowd.ts';
import { CROWD_MODELS } from '../src/crowdView.ts';
import { createRoutineGame } from '../src/routineGame.ts';
import { GUARD_ROOM } from '../src/scene/gate.ts';
import { kekeSeats, type KekeFleet, type KekeSpot } from '../src/scene/keke.ts';
import { StaffCars } from '../src/scene/staffCars.ts';
import { isFemaleModel, worldFareStops } from '../src/faresGame.ts';
import { SHOP_INTERIORS, SHOP_POSTS } from '../src/scene/shops.ts';
import { ERRAND_DWELL, PLACES } from '../src/routineGame.ts';
import { allRoads } from '../src/scene/grounds.ts';
import { buildWorld } from '../src/world.ts';
import { VehicleFleet } from '../src/scene/vehicleFleets.ts';
import { taken } from '../src/seating.ts';

const world = buildWorld(new THREE.Scene());
const cw = crowdWorld(world, allRoads());

function setup(seed = 3) {
  taken.clear();
  const crowd = new Crowd(cw, { seed, models: CROWD_MODELS.length });
  const staffCars = new StaffCars(cw.graph);
  const routine = createRoutineGame({ crowd, world, fares: null, kekes: null, staffCars, seed });
  return { crowd, staffCars, routine };
}

function setupWithKekes(seed = 3) {
  taken.clear();
  const crowd = new Crowd(cw, { seed, models: CROWD_MODELS.length });
  const staffCars = new StaffCars(cw.graph);
  const kekes = world.kekes!;
  const routine = createRoutineGame({ crowd, world, fares: null, kekes, staffCars, seed });
  return { crowd, kekes, routine };
}

test('dawn: the three guards take the gate, patrol and room posts, and footballers run in kit', () => {
  const { crowd, routine } = setup();
  routine.update(1 / 60, 5.75, { x: 0, z: 10 });
  const guards = crowd.agents.filter((a) => a.role === 'guard');
  assert.equal(guards.length, 3, 'the guard room guard must be placed as well as the two walkers');
  assert.ok(guards.every((a) => a.held), 'a post stays put until its shift ends');
  assert.ok(guards.some((a) => a.seat === GUARD_ROOM.seat), 'nobody took the guard-room chair');
  assert.ok(guards.some((a) => a.goal || a.route || a.x < 15), 'the gate and patrol guards have somewhere to go');

  const runners = crowd.agents.filter((a) => a.role === 'footballer');
  assert.equal(runners.length, 4, 'the four dawn runners wear the footballer bodies');
  assert.ok(runners.every((a) => a.kit === true), 'a dawn runner carries the football kit ball');
  assert.ok(runners.every((a) => a.goal || a.route), 'the runners are headed for the pitch');
});

test('a later frame reuses the same posts instead of creating another shift', () => {
  const { crowd, routine } = setup();
  crowd.update(1 / 60, { x: 0, z: 10 }, [], 5.75); // the roster's own walkers are already on the road
  for (let i = 0; i < 3; i++) routine.update(1 / 60, 5.75, { x: 0, z: 10 });
  assert.equal(crowd.agents.filter((a) => a.role === 'guard').length, 3, 'two walkers and one seated guard, not a new shift each frame');
  assert.ok(crowd.agents.filter((a) => a.role === 'guard').every((a) => a.held), 'all three guards stay on their posts');
  assert.equal(crowd.agents.filter((a) => a.role === 'footballer').length, 4, 'four dawn runners, not four more every frame');
  assert.equal(crowd.agents.filter((a) => a.role === 'footballer' && a.held).length, 4, 'the runners are all on their posts');
});

test('a kit window change retires the old held runners before dressing the next shift', () => {
  const { crowd, routine } = setup();
  routine.update(1 / 60, 5.75, { x: 216, z: -475 });
  assert.equal(crowd.agents.filter((a) => a.role === 'footballer' && a.kit === true).length, 4);

  routine.update(1 / 60, 9, { x: 216, z: -475 });
  assert.equal(crowd.agents.filter((a) => a.role === 'footballer' && a.kit === true).length, 0, 'dawn kit is gone by lecture time');
  const lecture = crowd.agents.filter((a) => a.role === 'footballer');
  assert.equal(lecture.length, 3, 'three casual footballers replace the four runners');
  assert.ok(lecture.every((a) => a.kit === false));

  routine.update(1 / 60, 13.75, { x: 104, z: -152 });
  assert.equal(crowd.agents.filter((a) => a.role === 'footballer' && a.kit === true).length, 3, 'training brings three kit runners back');

  routine.update(1 / 60, 18.75, { x: 216, z: -475 });
  assert.equal(crowd.agents.filter((a) => a.role === 'footballer' && a.kit === true).length, 0, 'evening kit is off');
  assert.equal(crowd.agents.filter((a) => a.role === 'footballer').length, 2, 'two casual sitters replace the runners');
});

test('fixed posts beyond the distance limit stay deferred instead of being recreated next frame', () => {
  const { crowd, routine } = setup();
  const near = { x: 0, z: 10 };
  const far = { x: 5000, z: 5000 };
  routine.plan(5.75, near, 1 / 60); // the real frame prunes in plan(), before update() re-posts
  routine.update(1 / 60, 5.75, near);
  assert.equal(crowd.agents.filter((a) => a.role === 'guard').length, 3);
  routine.plan(5.75, far, 1 / 60);
  routine.update(1 / 60, 5.75, far);
  const farGuards = crowd.agents.filter((a) => a.role === 'guard');
  assert.equal(farGuards.length, 1, 'only the moving patroller is kept; the two fixed posts are dropped');
  assert.ok(farGuards.every((a) => !a.seat), 'the guard-room chair is not held by a far-away player');
  routine.plan(5.75, near, 1 / 60);
  routine.update(1 / 60, 5.75, near);
  assert.equal(crowd.agents.filter((a) => a.role === 'guard').length, 3, 'they come back when the player returns');
});

test('lunch: staff arrive in their cars and are posted at the two lunch stops', () => {
  const { crowd, staffCars, routine } = setup();
  staffCars.update(60, 12.75); // drive the office → lunch leg before the adapter looks at the car's state
  routine.update(1 / 60, 12.75, { x: 60, z: -100 });
  const staff = crowd.agents.filter((a) => a.role === 'staff');
  assert.equal(staff.length, 2, 'the two office workers are out at lunch');
  assert.ok(staff.every((a) => a.held), 'they stay at their lunch posts');
  assert.ok(staff.some((a) => Math.abs(a.x - 114.2) < 12), 'one is at Mummy’s Kitchen');
  assert.ok(staff.some((a) => Math.abs(a.x - 105.4) < 12), 'one is at the Discussion Area');
});

test('evening: ex-footballers sit in the JCR as casual students, with no kit', () => {
  const { crowd, routine } = setup();
  routine.update(1 / 60, 18.75, { x: 140, z: -469 });
  const casuals = crowd.agents.filter((a) => a.role === 'footballer');
  assert.equal(casuals.length, 2, 'the two evening footballers are in the common room');
  assert.ok(casuals.every((a) => a.kit === false), 'kit comes off at 18:30');
  assert.ok(casuals.every((a) => a.state === 'seated'), 'they sit in the JCR');
});

test('the alert pose belongs to a standing guard near the player, with a cooldown', () => {
  const { crowd, routine } = setup();
  const me = { x: 0, z: 4 }; // the gate post; the patrol post is farther off
  routine.update(1 / 60, 5.75, me);
  const standing = crowd.agents.filter((a) => a.role === 'guard' && !a.seat);
  const posed = standing.filter((a) => a.act === 'Taunt');
  assert.equal(posed.length, 1, 'one nearby guard, not a crowd of imitators');
  const guard = posed[0];
  assert.ok(guard.held, 'it is a duty guard, not a passer-by');

  const before = guard.acts;
  routine.update(1 / 60, 5.75, me);
  assert.equal(crowd.agents.find((a) => a.id === guard.id)!.acts, before, 'the same guard does not repeat every frame');
  assert.ok(standing.every((a) => a === guard || a.act !== 'Taunt'), 'and the other guard does not join in');
});

test('a keke driver with a blocked door waits for it instead of vanishing', () => {
  const { crowd, kekes, routine } = setupWithKekes();
  const seat0 = kekes.seats[0][0];
  const me = { x: kekes.spots[0].x + 1.5, z: kekes.spots[0].z + 1.5 };
  taken.add(seat0); // somebody else has the driver's door: the first boarding try must fail

  const nearFirstKeke = (a: { x: number; z: number }) => Math.hypot(a.x - kekes.spots[0].x, a.z - kekes.spots[0].z) < 3;
  routine.update(1 / 60, 12, me);
  const waiting = crowd.agents.filter((a) => a.role === 'keke-rider' && nearFirstKeke(a));
  assert.equal(waiting.length, 1, 'the failed driver is still on duty, not deleted');
  assert.ok(waiting[0].held, 'he waits by the keke for the next frame');
  assert.equal(waiting[0].seat, null, 'he has not claimed a taken seat');

  taken.delete(seat0);
  routine.update(1 / 60, 12, me);
  const after = crowd.agents.filter((a) => a.role === 'keke-rider' && nearFirstKeke(a));
  assert.equal(after.length, 1, 'retry reuses the same body, never duplicates it');
  assert.equal(after[0].id, waiting[0].id);
  assert.equal(after[0].seat, seat0, 'and boards as soon as the seat is free');
});

test('night: footballers, staff and keke riders are gone, but the three guards remain', () => {
  const { crowd, routine } = setup();
  routine.update(1 / 60, 23, { x: 0, z: 10 });
  assert.equal(crowd.agents.filter((a) => a.role === 'guard').length, 3);
  for (const role of ['footballer', 'staff', 'keke-rider'] as const) {
    assert.equal(crowd.agents.filter((a) => a.role === role).length, 0, `${role} should be home`);
  }
});

test('downloaded cars get AI controls of their own, without changing the keke plan', () => {
  taken.clear();
  const crowd = new Crowd(cw, { seed: 3, models: CROWD_MODELS.length });
  const staffCars = new StaffCars(cw.graph);
  const vehicles = new VehicleFleet([
    { key: 'bus', x: 6, z: 100, yaw: 0, color: 0, route: [{ x: 6, z: 140 }, { x: 6, z: 100 }] },
  ]);
  const routine = createRoutineGame({ crowd, world, fares: null, kekes: null, vehicles, staffCars, seed: 3 });
  const plan = routine.plan(12, { x: 0, z: 100 }, 1 / 60);
  assert.equal(plan.controls.length, 0, 'no keke was invented');
  assert.equal(plan.vehicles.controls.length, 1, 'the downloaded car has a plan');
  assert.equal(plan.vehicles.engine[0], true);
  assert.ok(plan.vehicles.controls[0] && plan.vehicles.controls[0].pedal > 0, 'it drives its route');

  vehicles.drive(0);
  const mine = routine.plan(12, { x: 0, z: 100 }, 1 / 60);
  assert.equal(mine.vehicles.controls[0], null, 'the player keeps authority over the car they are driving');
});

test('free students get the roster destination, dwell on arrival, then take a second errand', () => {
  const { crowd, routine } = setup();
  const me = { x: 0, z: 10 };
  crowd.update(1 / 60, me, [], 9); // the roster's own students are on the road, with no goal
  routine.update(1 / 60, 9, me);

  const walkers = crowd.agents.filter((a) => a.role === 'student' && !a.held);
  const sent = walkers.filter((a) => a.goal);
  assert.ok(sent.length > 0, 'not one free student was given a destination');
  assert.ok(sent.every((a) => a.goal!.x === PLACES.gate.x && a.goal!.z === PLACES.gate.z),
    'they head for the roster gate, not a random next road');

  // What the crowd does at the goal: clears it and rejoins the road.
  for (const a of sent) { a.goal = null; a.route = null; }
  routine.update(1 / 60, 9, me);
  assert.equal(walkers.filter((a) => a.goal).length, 0, 'they stand for a moment on arrival');

  routine.update(ERRAND_DWELL + 0.1, 9, me);
  assert.ok(walkers.filter((a) => a.goal).length > 0, 'a second errand starts after the dwell');
});

test('later student errands vary deterministically between clear, reachable points', () => {
  const secondGoals = () => {
    const { crowd, routine } = setup();
    const me = { x: 0, z: 10 };
    crowd.update(1 / 60, me, [], 9);
    routine.update(1 / 60, 9, me);
    const walkers = crowd.agents.filter((a) => a.role === 'student' && !a.held);
    for (const a of walkers) { a.goal = null; a.route = null; }
    routine.update(1 / 60, 9, me);
    routine.update(ERRAND_DWELL + 0.1, 9, me);
    return walkers
      .filter((a) => a.goal)
      .map((a) => ({ id: a.id, x: a.goal!.x, z: a.goal!.z }))
      .sort((a, b) => a.id - b.id);
  };

  const goals = secondGoals();
  assert.ok(goals.length > 1, 'not enough free students took a second errand');
  assert.ok(new Set(goals.map((g) => `${g.x},${g.z}`)).size > 1, 'every student was sent back to the same point');
  for (const g of goals) assert.ok(cw.isClear(g.x, g.z), `second errand ${g.id} goes to ${g.x}, ${g.z}, which is not clear ground`);
  assert.deepEqual(secondGoals(), goals, 'the same seed must give the same errands');
});

test('held people and routes already under way are never redirected', () => {
  const { crowd, routine } = setup();
  const me = { x: 0, z: -300 }; // well away from the shops, whose posts would legitimately claim a walker
  crowd.update(1 / 60, me, [], 9);
  const routed = crowd.agents.find((a) => a.role === 'student' && !a.held)!;
  const own = { x: me.x + 4, z: me.z + 4 };
  crowd.sendTo(routed, own.x, own.z);
  const first = { ...routed.goal! };
  routine.update(1 / 60, 9, me);
  assert.deepEqual(routed.goal, first, 'a route already under way is left alone');

  const held = crowd.agents.find((a) => a.role === 'student' && !a.held && a !== routed)!;
  held.held = true; // as the fares would hold a passenger
  held.goal = null;
  held.route = null;
  const stood = { x: held.x, z: held.z };
  routine.update(1 / 60, 9, me);
  assert.equal(held.goal, null, 'a held fare is never redirected');
  assert.deepEqual({ x: held.x, z: held.z }, stood, 'and stays where it stands');
});

test('each staffed shop has exactly one held shopkeeper standing inside it, not on the apron', () => {
  const { crowd, routine } = setup();
  const near = { x: 1, z: 120 };
  assert.equal(SHOP_POSTS.length, SHOP_INTERIORS.length, 'one post per staffed shop');
  assert.ok(SHOP_POSTS.every((p) => p.kind === 'shop'), 'no old fruit-stall post remains');

  for (const hour of [12, 12.2, 12.4, 13]) {
    routine.update(1 / 60, hour, near);
    SHOP_INTERIORS.forEach((shop, i) => {
      const staff = crowd.agents.filter((a) => a.held && a.role === 'student' && world.indoors(a.x, a.z) !== null &&
        (Math.hypot(a.x - shop.stand.x, a.z - shop.stand.z) < 2 || Math.hypot(a.x - shop.stock.x, a.z - shop.stock.z) < 2));
      assert.equal(staff.length, 1, `shop ${shop.bay} has ${staff.length} keepers at ${hour}:00`);
      const a = staff[0];
      const floor = world.indoors(a.x, a.z)!;
      assert.ok(Math.abs(floor.floor - shop.floor) < 1e-6, `keeper for shop ${shop.bay} is on the wrong floor`);
      assert.equal(a.y, shop.floor, 'keeper floats or sinks through the shop floor');
      assert.equal(a.state, 'wait');
      assert.equal(a.seat, null);
      assert.equal(a.seated, false);
      assert.ok(Math.hypot(a.x - SHOP_POSTS[i].x, a.z - SHOP_POSTS[i].z) < 1e-6 ||
        Math.hypot(a.x - shop.stock.x, a.z - shop.stock.z) < 1e-6, `keeper left shop ${shop.bay}'s two inside posts`);
    });
  }
});

test('shopkeepers are women, open only during shop hours, and follow the player', () => {
  const { crowd, routine } = setup();
  const near = { x: 0, z: 120 };
  const atShop = (a: { x: number; z: number }, shop: typeof SHOP_INTERIORS[number]) =>
    Math.hypot(a.x - shop.stand.x, a.z - shop.stand.z) < 2 || Math.hypot(a.x - shop.stock.x, a.z - shop.stock.z) < 2;
  const staffed = () =>
    SHOP_INTERIORS.map((shop) => crowd.agents.find((a) => a.held && a.role === 'student' && world.indoors(a.x, a.z) !== null && atShop(a, shop)))
      .filter((a): a is NonNullable<typeof a> => !!a);

  routine.update(1 / 60, 12, near);
  assert.equal(staffed().length, SHOP_INTERIORS.length);
  assert.ok(staffed().every((a) => isFemaleModel(a.model)), 'every shopkeeper uses a female body');

  routine.update(1 / 60, 7.9, near);
  assert.equal(staffed().length, 0, 'nobody is staffed before 08:00');
  routine.update(1 / 60, 8, near);
  assert.equal(staffed().length, SHOP_INTERIORS.length, 'the shops open at 08:00');
  routine.update(1 / 60, 18.1, near);
  assert.equal(staffed().length, 0, 'nobody is staffed after 18:00');
  routine.update(1 / 60, 12, near);
  assert.equal(staffed().length, SHOP_INTERIORS.length, 'and they come back the next visit');

  routine.plan(12, { x: 5000, z: 5000 }, 1 / 60);
  routine.update(1 / 60, 12, { x: 5000, z: 5000 });
  assert.equal(staffed().length, 0, 'posts are let go when the player goes away');

  routine.plan(12, near, 1 / 60);
  routine.update(1 / 60, 12, near);
  assert.equal(staffed().length, SHOP_INTERIORS.length, 'and come back when the player returns');
});
