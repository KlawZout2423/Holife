// Townspeople as keke passengers (crowd.ts, crowdRiders.ts), in the real world: they wait by the road, walk to a
// keke's door, climb in and sit on the bench, ride along wherever it goes, and get out by a door onto clear ground.
// Left to themselves they never sit in a keke (only the fares put people in one).
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { allRoads } from '../src/scene/grounds.ts';
import { Crowd, CROWD, crowdWorld, type Agent } from '../src/crowd.ts';
import { crowdRiders } from '../src/crowdRiders.ts';
import { boardingOf, seatedRoot, taken } from '../src/seating.ts';

const world = buildWorld(new THREE.Scene());
const cw = crowdWorld(world, allRoads());
const fleet = world.kekes!;
const HIPS = { x: 0, y: 0.55, z: 0.1 };
const solid = (x: number, z: number, r: number) =>
  world.walls.overlaps(x, z, r) || world.colliders.some((c) => x + r > c.minX + 0.02 && x - r < c.maxX - 0.02 && z + r > c.minZ + 0.02 && z - r < c.maxZ - 0.02);

function setup(seed = 5) {
  taken.clear();
  const crowd = new Crowd(cw, { seed, models: 5 });
  const riders = crowdRiders(crowd, (m) => m === 1);
  return { crowd, riders };
}

const agentOf = (crowd: Crowd, id: number): Agent => crowd.agents.find((a) => a.id === id)!;

/** The first keke at the rank by the gate, its bench, and a place to wait beside it on the kerb side. */
function rank() {
  const i = 0;
  const s = fleet.spots[i];
  const bench = fleet.seats[i].filter((x) => !boardingOf(x)?.driver);
  return { i, s, bench };
}

test('the world has kekes to ride, each with a bench of three behind the driver', () => {
  assert.ok(fleet.spots.length >= 3);
  for (const seats of fleet.seats) {
    assert.equal(seats.filter((x) => boardingOf(x)?.driver).length, 1);
    assert.equal(seats.filter((x) => !boardingOf(x)?.driver).length, 3);
  }
});

test('left to themselves, townspeople never sit in a keke', () => {
  const { crowd } = setup(9);
  const kekeSeats = new Set(fleet.seats.flat());
  const focus = { x: fleet.spots[0].x + 4, z: fleet.spots[0].z };
  for (let k = 0; k < 120 * 30; k++) {
    crowd.update(1 / 30, focus);
    for (const a of crowd.agents) assert.ok(!a.seat || !kekeSeats.has(a.seat), `agent ${a.id} took a keke seat`);
  }
});

test('somebody waiting for a keke stands where they were put, facing the road, however far away you go', () => {
  const { crowd, riders } = setup();
  const who = riders.wait(-12, 30, -6, 30)!;
  assert.ok(who);
  for (let k = 0; k < 10 * 30; k++) crowd.update(1 / 30, { x: 200, z: -300 });
  const a = agentOf(crowd, who.id);
  assert.ok(a, 'still there, though the player is far away');
  assert.ok(Math.hypot(a.x + 12, a.z - 30) < 0.6, `stayed put: ${a.x}, ${a.z}`);
  // Facing (-6, 30) from (-12, 30) is +x: a character's front is (-sin yaw, -cos yaw).
  assert.ok(-Math.sin(a.yaw) > 0.9, `facing the road: yaw ${a.yaw}`);
});

test('they walk to the keke, climb onto the bench and sit, then ride along wherever it goes', () => {
  const { crowd, riders } = setup();
  const { i, s, bench } = rank();
  const who = riders.wait(s.x - 2.5, s.z + 1, s.x, s.z)!;
  const focus = { x: s.x, z: s.z };
  const seat = bench[0];
  assert.ok(riders.board(who.id, seat));
  assert.ok(taken.has(seat), 'the seat is theirs at once');
  let seatedAt = -1;
  for (let k = 0; k < 20 * 30 && seatedAt < 0; k++) {
    crowd.update(1 / 30, focus);
    const a = agentOf(crowd, who.id);
    if (!a.scripted) assert.ok(!solid(a.x, a.z, CROWD.radius - 0.05), `walking into something at ${a.x.toFixed(2)}, ${a.z.toFixed(2)}`);
    if (riders.seated(who.id)) seatedAt = k / 30;
  }
  assert.ok(seatedAt > 0, 'sat down within 20 s');
  const a = agentOf(crowd, who.id);
  const root = seatedRoot(seat, HIPS);
  assert.ok(Math.hypot(a.x - root.x, a.z - root.z) < 0.05 && Math.abs(a.y - root.y) < 0.05, 'on the seat');
  assert.equal(a.seated, true);

  // The keke drives 30 m up the road and turns a little: they go with it.
  const from = { x: s.x, z: s.z, yaw: s.yaw };
  s.z += 30;
  s.yaw += 0.3;
  fleet.moved(i);
  for (let k = 0; k < 30; k++) crowd.update(1 / 30, { x: s.x, z: s.z });
  const now = seatedRoot(seat, HIPS);
  assert.ok(Math.hypot(a.x - now.x, a.z - now.z) < 0.05, `rode along: ${a.x.toFixed(2)}, ${a.z.toFixed(2)} vs ${now.x.toFixed(2)}, ${now.z.toFixed(2)}`);
  assert.ok(Math.abs(a.yaw - seat.yaw) < 1e-6, 'facing the front');
  assert.ok(riders.seated(who.id), 'and stay sat, however long the ride');
  Object.assign(s, from);
  fleet.moved(i);
  riders.release(who.id);
});

test('riders are on their seats in every frame of a drive, though the crowd steps before the keke moves', () => {
  // The bug: in the game's order (main.ts: the crowd, then the kekes) the seated were drawn where the bench had been a
  // frame before, a few centimetres to 30 cm behind it, so they flickered in and out of the back of the keke.
  const { crowd } = setup();
  const i = 3; // on Poly Road, with the road clear ahead
  const s = fleet.spots[i];
  const home = { ...s };
  const motion = { ...fleet.motions[i] };
  const bench = fleet.seats[i].filter((x) => !boardingOf(x)?.driver);
  const riders = bench.map((seat) => crowd.placeSeated(seat)!);
  fleet.drive(i);
  try {
    for (let k = 0; k < 4 * 30; k++) {
      crowd.update(1 / 30, s);
      fleet.update(1 / 30, { pedal: 1, steer: k > 60 ? 0.5 : 0, handbrake: false }, world, []);
      riders.forEach((a, j) => {
        const r = seatedRoot(bench[j], HIPS);
        const off = Math.hypot(a.x - r.x, a.z - r.z, a.y - r.y);
        assert.ok(off < 0.005, `rider ${j} is ${(off * 100).toFixed(1)} cm off their seat in frame ${k}`);
        assert.ok(Math.abs(a.yaw - bench[j].yaw) < 1e-6, `rider ${j} faces the front in frame ${k}`);
      });
    }
    assert.ok(Math.hypot(s.x - home.x, s.z - home.z) > 5, 'the keke went somewhere');
  } finally {
    fleet.drive(-1);
    Object.assign(s, home);
    Object.assign(fleet.motions[i], motion);
    fleet.moved(i);
    taken.clear();
  }
});

test('somebody still walking up to a keke is not whisked onto their seat when it moves', () => {
  const { crowd, riders } = setup();
  const i = 3;
  const s = fleet.spots[i];
  const home = { ...s };
  const seat = fleet.seats[i].filter((x) => !boardingOf(x)?.driver)[0];
  const who = riders.wait(s.x - 2.5, s.z + 1, s.x, s.z)!;
  assert.ok(riders.board(who.id, seat));
  const a = agentOf(crowd, who.id);
  crowd.update(1 / 30, s);
  assert.equal(a.state, 'toKeke');
  const before = { x: a.x, z: a.z };
  try {
    s.z += 0.5; // it rolls forward a little while they're on their way to it
    fleet.moved(i);
    assert.ok(Math.hypot(a.x - before.x, a.z - before.z) < 1e-9, 'still where they were walking');
  } finally {
    Object.assign(s, home);
    fleet.moved(i);
    riders.release(who.id);
    taken.clear();
  }
});

test('asked to get out, they step down by a door onto clear ground; released, they walk on', () => {
  const { crowd, riders } = setup();
  const { s, bench } = rank();
  const who = riders.wait(s.x - 2.5, s.z + 1, s.x, s.z)!;
  const focus = { x: s.x, z: s.z };
  const seat = bench[2];
  riders.board(who.id, seat);
  for (let k = 0; k < 20 * 30 && !riders.seated(who.id); k++) crowd.update(1 / 30, focus);
  assert.ok(riders.seated(who.id));
  riders.alight(who.id);
  let out = false;
  for (let k = 0; k < 6 * 30 && !out; k++) {
    crowd.update(1 / 30, focus);
    out = riders.standing(who.id);
  }
  assert.ok(out, 'out within 6 s');
  const a = agentOf(crowd, who.id);
  assert.ok(!solid(a.x, a.z, CROWD.radius - 0.05), 'on clear ground');
  assert.ok(Math.hypot(a.x - s.x, a.z - s.z) < 2, 'beside the keke');
  assert.ok(!taken.has(seat), 'the seat is free');
  assert.equal(a.seated, false);
  riders.release(who.id);
  for (let k = 0; k < 10 * 30; k++) crowd.update(1 / 30, focus);
  const moved = Math.hypot(a.x - s.x, a.z - s.z);
  assert.ok(moved > 3, `walked on (${moved.toFixed(1)} m away)`);
});

test('released while still waiting or climbing in, they give up the seat and walk on', () => {
  const { crowd, riders } = setup();
  const { s, bench } = rank();
  const who = riders.wait(s.x - 2.5, s.z + 1, s.x, s.z)!;
  riders.board(who.id, bench[1]);
  crowd.update(1 / 30, { x: s.x, z: s.z });
  riders.release(who.id);
  for (let k = 0; k < 5 * 30; k++) crowd.update(1 / 30, { x: s.x, z: s.z });
  assert.ok(!taken.has(bench[1]), 'the seat is free');
  assert.equal(riders.where(who.id) === null || !agentOf(crowd, who.id).seat, true);
});

test('the real world has a keke stop at most of its named places, a keke fits at each, and somebody can wait by each', async () => {
  const { worldFareStops } = await import('../src/faresGame.ts');
  const stops = worldFareStops(world);
  assert.ok(stops.length >= 20, `${stops.length} stops`);
  assert.ok(stops.some((s) => s.name === 'Nogora Junction'), 'Nogora Junction, on Poly Road');
  assert.ok(stops.some((s) => s.name === 'Vodzi Hall') && stops.some((s) => s.name === 'HTU Gate'));
  const { crowd } = setup();
  let waitable = 0;
  for (const s of stops) {
    assert.ok(!solid(s.x, s.z, 1.0), `${s.name}: a keke fits at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`);
    const a = crowd.placeWaiting(s.wait.x, s.wait.z, s.x, s.z);
    if (a) {
      waitable++;
      crowd.release(a);
    }
  }
  assert.ok(waitable >= stops.length - 2, `somebody can wait at ${waitable} of ${stops.length}`);
});

test('a whole fare in the real world: waved down, picked up, carried, dropped and paid', async () => {
  const { worldFareStops } = await import('../src/faresGame.ts');
  const { FareJob, FARES } = await import('../src/fares.ts');
  const { Wallet } = await import('../src/wallet.ts');
  const { crowd, riders } = setup(21);
  const wallet = new Wallet(null);
  const job = new FareJob({ stops: worldFareStops(world), riders, wallet, seed: 4 });
  const i = 0;
  const s = fleet.spots[i];
  const home = { x: s.x, z: s.z, yaw: s.yaw };
  const bench = fleet.seats[i].filter((x) => !boardingOf(x)?.driver);
  let speed = 0;
  const events: string[] = [];
  const frame = () => {
    crowd.update(1 / 30, { x: s.x, z: s.z });
    for (const e of job.update(1 / 30, { x: s.x, z: s.z, speed, hit: 0, bench })) events.push(`${e.kind} ${e.fare.name}`);
  };
  /** Glides the keke to (x, z) at 8 m/s (through anything: this is about the passengers), then stops it there. */
  const goTo = (x: number, z: number) => {
    for (;;) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < 0.05) break;
      const step = Math.min(d, 8 / 30);
      s.yaw = Math.atan2(x - s.x, z - s.z);
      s.x += ((x - s.x) / d) * step;
      s.z += ((z - s.z) / d) * step;
      speed = 8;
      fleet.moved(i);
      frame();
    }
    speed = 0;
  };
  fleet.drive(i);
  try {
    // Sit at the rank until somebody waves.
    for (let k = 0; k < 30 * 30 && !job.fares.length; k++) frame();
    const fare = job.fares[0];
    assert.ok(fare, 'somebody waved');
    goTo(fare.from.x, fare.from.z);
    for (let k = 0; k < 25 * 30 && fare.state !== 'riding'; k++) frame();
    assert.equal(fare.state, 'riding', `got in (events: ${events.join(', ')})`);
    goTo(fare.to.x, fare.to.z);
    for (let k = 0; k < 10 * 30 && job.fares.includes(fare); k++) frame();
    assert.ok(events.includes(`paid ${fare.name}`), `paid (events: ${events.join(', ')})`);
    assert.ok(wallet.pesewas > 0 && wallet.trips === 1);
    const a = crowd.agents.find((x) => x.id === fare.rider);
    if (a) assert.ok(!solid(a.x, a.z, CROWD.radius - 0.05), 'got down onto clear ground');
    assert.ok(FARES.base > 0);
  } finally {
    fleet.drive(-1);
    Object.assign(s, home);
    fleet.moved(i);
    taken.clear();
  }
});

test('student life in the real world: lecture blocks with classrooms (and the auditorium), places to hang out', async () => {
  const { lifeVenues, lifeHangouts } = await import('../src/lifeGame.ts');
  const { worldFareStops } = await import('../src/faresGame.ts');
  const venues = lifeVenues(world);
  assert.ok(venues.length >= 4, `${venues.length} venues: ${venues.map((v) => v.name).join(', ')}`);
  assert.ok(venues.some((v) => v.name === 'Afeti Auditorium'), 'big classes in the auditorium');
  for (const v of venues) assert.ok(!/hall|kitchen|mosque|clinic|bank/i.test(v.name), `${v.name} is not a teaching block`);
  const hangouts = lifeHangouts(worldFareStops(world));
  assert.ok(hangouts.length >= 4, `${hangouts.length} hangouts`);
  // A friend can wait at each.
  const { crowd } = setup();
  let ok = 0;
  for (const h of hangouts) {
    const a = crowd.placeWaiting(h.x, h.z, h.x + 1, h.z);
    if (a) {
      ok++;
      crowd.release(a);
    }
  }
  assert.ok(ok >= hangouts.length - 1, `${ok} of ${hangouts.length}`);
});
