// The AI keke drivers (src/kekeAI.ts): their own small fare state machine, separate from the player's FareJob and
// wallet. Pure — a fake rider interface stands in for the townspeople and the ledger is a plain Map.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Rect } from '../src/collision.ts';
import { FARES, type FareStop, type Riders } from '../src/fares.ts';
import { kekeStep, newAIKeke, type KekeAIInput } from '../src/kekeAI.ts';
import type { Carrier, Seat, VehicleSeat } from '../src/seating.ts';

const SEATS: Seat[] = [{ x: 0.2, z: -0.3, y: 0.62, yaw: 0 }];
const stop = (name: string, x: number, z: number): FareStop => ({ name, x, z, wait: { x: x + 2, z } });

/** The same contract as crowdRiders.ts, without the crowd. */
class FakeRiders implements Riders {
  private nextId = 1;
  readonly places = new Map<number, { x: number; z: number }>();
  readonly sat = new Set<number>();
  readonly freed = new Set<number>();
  readonly refused = new Set<number>();
  waiting: { id: number; female: boolean; x: number; z: number } | null = null;
  boarded: Seat | null = null;

  wait(x: number, z: number, _faceX: number, _faceZ: number, female = false) {
    if (this.waiting) return null;
    const id = this.nextId++;
    this.waiting = { id, female, x, z };
    this.places.set(id, { x, z });
    return { id, female };
  }
  where(id: number) { return this.places.get(id) ?? null; }
  board(id: number, seat: Seat) {
    if (this.refused.has(id) || !this.places.has(id)) return false;
    this.sat.add(id);
    this.boarded = seat;
    return true;
  }
  seated(id: number) { return this.sat.has(id); }
  alight(id: number) {
    this.sat.delete(id);
    const w = this.waiting;
    if (w?.id === id) this.places.set(id, { x: w.x, z: w.z });
  }
  standing(id: number) { return !this.sat.has(id) && this.places.has(id); }
  release(id: number) {
    this.places.delete(id);
    this.sat.delete(id);
    this.freed.add(id);
  }
}

function input(over: Partial<KekeAIInput> = {}): KekeAIInput {
  return { dt: 0.1, x: 0, z: 0, yaw: 0, speed: 0, hit: 0, bench: SEATS, obstacles: [], active: true, ...over };
}

/** A solid rectangle ahead of a keke facing +z, used to check the AI's look-ahead. */
const wall = (minX: number, maxX: number, minZ = 8, maxZ = 10): Rect => ({ minX, maxX, minZ, maxZ });

test('off duty the keke parks: no engine, no controls, nobody picked up', () => {
  const riders = new FakeRiders();
  const state = newAIKeke();
  const result = kekeStep(state, input({ active: false }), [stop('gate', 0, 100)], riders, new Map(), () => 0);
  assert.deepEqual(result.controls, { pedal: 0, steer: 0, handbrake: true });
  assert.equal(result.engine, false);
  assert.equal(riders.waiting, null);
  assert.equal(state.state, 'idle');
});

test('the next stop is a fare stop in reach, not one right beside the keke', () => {
  const riders = new FakeRiders();
  const state = newAIKeke();
  const stops = [stop('gate', 0, 10), stop('market', 0, 100), stop('junction', 0, 200)];
  const result = kekeStep(state, input(), stops, riders, new Map(), () => 0);
  assert.equal(result.events.length, 0, 'choosing a stop is silent; hail comes when somebody boards');
  assert.equal(result.engine, true, 'on duty the engine is on');
  assert.equal(state.from?.name, 'market', 'the near stop is too close to be worth the trip');
  assert.equal(state.state, 'toStop');
});

test('a seeded pick chooses the same next stop every time', () => {
  const pick = (r: number) => {
    const riders = new FakeRiders();
    const state = newAIKeke();
    kekeStep(state, input(), [stop('a', 0, 100), stop('b', 0, 200)], riders, new Map(), () => r);
    return state.from?.name;
  };
  assert.equal(pick(0), 'a');
  assert.equal(pick(0.99), 'b');
  assert.equal(pick(0), pick(0), 'the same seed gives the same stop');
});

test('the driver steers toward the stop and eases off as it comes alongside', () => {
  const riders = new FakeRiders();
  const state = newAIKeke();
  const stops = [stop('market', 0, 100)];
  kekeStep(state, input(), stops, riders, new Map(), () => 0);
  const ahead = kekeStep(state, input(), stops, riders, new Map(), () => 0);
  assert.ok(ahead.controls.pedal > 0, 'pulls away');
  assert.ok(Math.abs(ahead.controls.steer) < 0.1, 'runs straight at a stop ahead');

  const sideways = newAIKeke();
  kekeStep(sideways, input(), stops, new FakeRiders(), new Map(), () => 0);
  const turn = kekeStep(sideways, input({ yaw: Math.PI / 2, x: 0, z: 0 }), stops, new FakeRiders(), new Map(), () => 0);
  assert.ok(turn.controls.steer < 0, 'turns back towards +z from facing +x');

  const slow = kekeStep(state, input({ z: 96, speed: 0.5 }), stops, riders, new Map(), () => 0);
  assert.ok(slow.controls.pedal <= 0, 'brakes at the stop');
  assert.equal(slow.controls.handbrake, true, 'stands for boarding');
});

test('a solid wall ahead steers the keke aside and eases off before it hits', () => {
  const riders = new FakeRiders();
  const ledger = new Map();
  const stops = [stop('market', 0, 100)];
  const state = newAIKeke();
  kekeStep(state, input(), stops, riders, ledger, () => 0); // choose the stop
  const blocked = kekeStep(state, input({ speed: 4, obstacles: [wall(-1, 1)] }), stops, riders, ledger, () => 0);
  assert.ok(blocked.controls.steer > 0.4, 'a wall dead ahead is passed on the left');
  assert.ok(blocked.controls.pedal <= 0.3, 'and the throttle comes off early');
  assert.equal(blocked.controls.handbrake, false);
});

test('the keke passes on the side with more room, and ignores walls off its corridor', () => {
  const riders = new FakeRiders();
  const ledger = new Map();
  const stops = [stop('market', 0, 100)];
  const leftWall = newAIKeke();
  kekeStep(leftWall, input(), stops, riders, ledger, () => 0);
  const around = kekeStep(leftWall, input({ speed: 4, obstacles: [wall(-0.2, 3)] }), stops, riders, ledger, () => 0);
  assert.ok(around.controls.steer < -0.4, 'the open right side is chosen, not the crowded left');

  const clear = newAIKeke();
  kekeStep(clear, input(), stops, riders, ledger, () => 0);
  const open = kekeStep(clear, input({ speed: 4, obstacles: [wall(5, 6)] }), stops, riders, ledger, () => 0);
  assert.ok(Math.abs(open.controls.steer) < 0.1, 'a wall well off the road leaves the line alone');
  assert.equal(open.controls.pedal, 0.7, 'and does not slow it down');
});

test('at the stop somebody boards, rides, gets out and pays the driver an NPC fare', () => {
  const riders = new FakeRiders();
  const ledger = new Map<number, number>();
  const from = stop('market', 0, 100);
  const to = stop('junction', 0, 400);
  const state = newAIKeke();
  // Drive to the stop: the fake rider is placed by the controller.
  kekeStep(state, input(), [from, to], riders, ledger, () => 0);
  kekeStep(state, input({ z: 97, speed: 0.4 }), [from, to], riders, ledger, () => 0);
  assert.equal(state.state, 'boarding');
  assert.equal(riders.waiting?.id, 1);

  // The townsperson finishes climbing in.
  riders.sat.add(1);
  kekeStep(state, input({ z: 97, speed: 0 }), [from, to], riders, ledger, () => 0);
  assert.equal(state.state, 'carrying');
  assert.equal(riders.boarded, SEATS[0]);

  // 300 m as the crow flies: GH₵4.50 by road, and GH₵1 tip for a quick, smooth ride.
  kekeStep(state, input({ z: 397, speed: 0.4 }), [from, to], riders, ledger, () => 0);
  assert.equal(state.state, 'dropping');
  const paid = kekeStep(state, input({ z: 397, speed: 0 }), [from, to], riders, ledger, () => 0);
  assert.deepEqual(paid.events.map((e) => e.kind), ['paid']);
  assert.equal(ledger.get(0), 550);
  assert.equal(riders.freed.has(1), true);
  assert.equal(state.state, 'idle');
});

test('a slow or bumpy ride earns the fare but never a tip or a negative balance', () => {
  const riders = new FakeRiders();
  const ledger = new Map<number, number>([[0, 1000]]);
  const from = stop('market', 0, 100);
  const to = stop('junction', 0, 400);
  const state = newAIKeke();
  state.state = 'carrying';
  state.from = from;
  state.to = to;
  state.rider = 1;
  state.seat = SEATS[0];
  state.rideTime = FARES.patience * 2; // far slower than a fair ride
  riders.places.set(1, { x: to.wait.x, z: to.z });
  riders.sat.add(1);
  kekeStep(state, input({ z: 397, speed: 0.4 }), [from, to], riders, ledger, () => 0);
  const paid = kekeStep(state, input({ z: 397, speed: 0 }), [from, to], riders, ledger, () => 0);
  assert.equal(paid.events[0]?.kind, 'paid');
  assert.equal(ledger.get(0), 1450, 'only the 450-pesewa fare is added');
  assert.ok((ledger.get(0) ?? 0) >= 0);
});

test('going off duty at night lets the passenger out and leaves the wallet alone', () => {
  const riders = new FakeRiders();
  const ledger = new Map<number, number>([[0, 700]]);
  const state = newAIKeke();
  state.state = 'carrying';
  state.from = stop('market', 0, 100);
  state.to = stop('junction', 0, 400);
  state.rider = 1;
  state.seat = SEATS[0];
  riders.places.set(1, { x: 10, z: 10 });
  riders.sat.add(1);
  const result = kekeStep(state, input({ active: false }), [], riders, ledger, () => 0);
  assert.equal(result.engine, false);
  assert.equal(riders.freed.has(1), true);
  assert.equal(ledger.get(0), 700);
});

test('a fresh driver starts idle with no fare and no money, and repeats the same sequence', () => {
  const fresh = newAIKeke();
  assert.equal(fresh.state, 'idle');
  assert.equal(fresh.from, null);
  assert.equal(fresh.to, null);
  assert.equal(fresh.rider, null);

  const run = () => {
    const riders = new FakeRiders();
    const state = newAIKeke();
    const ledger = new Map<number, number>();
    let seed = 7;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) >>> 0;
      return seed / 4294967296;
    };
    const steps = [input(), input({ z: 97, speed: 0.4 }), input({ z: 397, speed: 0.4 }), input({ z: 397, speed: 0 })];
    const out = steps.map((s) => kekeStep(state, s, [stop('a', 0, 100), stop('b', 0, 400)], riders, ledger, rand));
    return { out, state, ledger: [...ledger], riders: [...riders.freed] };
  };
  assert.deepEqual(run(), run());
});

test('a failed boarding releases the waiting townsperson instead of leaving a held ghost', () => {
  const riders = new FakeRiders();
  const state = newAIKeke();
  const from = stop('market', 0, 100);
  kekeStep(state, input(), [from], riders, new Map(), () => 0);
  riders.refused.add(1);
  kekeStep(state, input({ z: 97, speed: 0.4 }), [from], riders, new Map(), () => 0);
  assert.ok(riders.freed.has(1), 'the waiter was let go');
  assert.equal(riders.where(1), null);
  assert.equal(state.state, 'idle');
});

test('no free passenger seat means no waiting townsperson is created', () => {
  const riders = new FakeRiders();
  const state = newAIKeke();
  const from = stop('market', 0, 100);
  kekeStep(state, input(), [from], riders, new Map(), () => 0);
  kekeStep(state, input({ z: 97, speed: 0.4, bench: [] }), [from], riders, new Map(), () => 0);
  assert.equal(riders.waiting, null, 'nobody was left standing by the road');
  assert.equal(state.state, 'idle');
});

test('a passenger takes a bench seat, never the keke driver’s seat', () => {
  const riders = new FakeRiders();
  const state = newAIKeke();
  const from = stop('market', 0, 100);
  const to = stop('junction', 0, 400);
  const carrier: Carrier = { x: 0, z: 0, yaw: 0 };
  const way = { door: { x: 0.5, z: 0 }, feet: { x: 0.2, z: 0 } };
  const driver: VehicleSeat = {
    x: 0.2, z: -0.3, y: 0.62, yaw: 0,
    boarding: { carrier, at: { x: 0.2, y: 0.62, z: -0.3 }, floor: 0, ways: [way], driver: true },
  };
  const bench: VehicleSeat = {
    x: -0.3, z: 0.1, y: 0.62, yaw: 0,
    boarding: { carrier, at: { x: -0.3, y: 0.62, z: 0.1 }, floor: 0, ways: [way] },
  };
  const seats = [driver, bench];
  kekeStep(state, input({ bench: seats }), [from, to], riders, new Map(), () => 0);
  kekeStep(state, input({ z: 97, speed: 0.4, bench: seats }), [from, to], riders, new Map(), () => 0);
  assert.equal(state.state, 'boarding');
  assert.equal(riders.boarded, bench, 'the driver’s seat stays for the driver');
});
