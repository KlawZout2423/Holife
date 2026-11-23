// Keke fares (fares.ts): people wave you down at named places, get in when you stop for them, ride to where they're
// going and pay when you stop there. Played here against stand-in passengers (FakeRiders, below); crowdRiders.test.ts
// plays it with real townspeople in the real world.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FARES, FareJob, farePrice, fareStops, tipFor, type DrivenKeke, type FareEvent, type FareStop, type Riders } from '../src/fares.ts';
import { Wallet, WORK_AND_PAY } from '../src/wallet.ts';
import { taken, type Seat } from '../src/seating.ts';

/** Stand-in passengers: they take 1.5 s to get in and 1 s to get out, and stand wherever they're put. */
class FakeRiders implements Riders {
  next = 1;
  people = new Map<number, { x: number; z: number; state: 'wait' | 'in' | 'seated' | 'out' | 'standing'; t: number; seat: Seat | null }>();
  released: number[] = [];
  wait(x: number, z: number) {
    const id = this.next++;
    this.people.set(id, { x, z, state: 'wait', t: 0, seat: null });
    return { id, female: id % 2 === 0 };
  }
  where(id: number) {
    const p = this.people.get(id);
    if (!p) return null;
    return p.seat && (p.state === 'seated' || p.state === 'in') ? { x: p.seat.x, z: p.seat.z } : { x: p.x, z: p.z };
  }
  board(id: number, seat: Seat) {
    const p = this.people.get(id)!;
    taken.add(seat);
    Object.assign(p, { state: 'in', t: 1.5, seat });
    return true;
  }
  seated(id: number) {
    return this.people.get(id)?.state === 'seated';
  }
  alight(id: number) {
    const p = this.people.get(id)!;
    Object.assign(p, { state: 'out', t: 1, x: p.seat!.x + 1, z: p.seat!.z });
  }
  standing(id: number) {
    return this.people.get(id)?.state === 'standing';
  }
  release(id: number) {
    const p = this.people.get(id);
    if (p?.seat) taken.delete(p.seat);
    this.people.delete(id);
    this.released.push(id);
  }
  step(dt: number) {
    for (const p of this.people.values()) {
      p.t -= dt;
      if (p.state === 'in' && p.t <= 0) p.state = 'seated';
      if (p.state === 'out' && p.t <= 0) {
        p.state = 'standing';
        if (p.seat) taken.delete(p.seat);
        p.seat = null;
      }
    }
  }
}

/** A keke on a straight road along z, with a bench of three that goes where it goes. */
function keke(z: number): DrivenKeke & { bench: Seat[]; at(z: number): void } {
  const bench: Seat[] = [0, 1, 2].map(() => ({ x: 0, y: 0.64, z, yaw: 0 }));
  const k = {
    x: 0,
    z,
    speed: 0,
    hit: 0,
    bench,
    at(nz: number) {
      k.z = nz;
      for (const s of bench) s.z = nz - 0.6;
    },
  };
  k.at(z);
  return k;
}

/** Named places along the road: every 100 m from z = 0 to z = 800, passengers waiting 4 m to the side. */
const STOPS: FareStop[] = Array.from({ length: 9 }, (_, i) => ({ name: `Stop ${i}`, x: 2, z: i * 100, wait: { x: 4, z: i * 100 } }));

function setup(seed = 3) {
  taken.clear();
  const riders = new FakeRiders();
  const wallet = new Wallet(null);
  const job = new FareJob({ stops: STOPS, riders, wallet, seed });
  const events: FareEvent[] = [];
  const run = (seconds: number, k: DrivenKeke | null, each?: () => void) => {
    for (let t = 0; t < seconds; t += 0.1) {
      each?.();
      riders.step(0.1);
      events.push(...job.update(0.1, k));
    }
  };
  return { riders, wallet, job, events, run };
}

/** Drives keke `k` to z at `speed`, then stops there. */
function driveTo(s: ReturnType<typeof setup>, k: ReturnType<typeof keke>, z: number, speed = 8) {
  while (Math.abs(k.z - z) > 0.01) {
    k.speed = speed;
    k.at(k.z + Math.sign(z - k.z) * Math.min(Math.abs(z - k.z), speed * 0.1));
    s.run(0.1, k);
  }
  k.speed = 0;
}

test('a fare: GH₵ 3 to get in, more the further you go, in whole 50 pesewas; a tip is a quarter of it', () => {
  assert.equal(farePrice(0), FARES.base);
  assert.ok(farePrice(800) > farePrice(200));
  for (const d of [0, 120, 333, 640, 999]) assert.equal(farePrice(d) % 50, 0, `${d} m`);
  assert.equal(tipFor(400), 100);
  assert.ok(tipFor(300) >= 50);
});

test('stops: each place gets one on the edge of the nearest road a keke can drive, on its own side', () => {
  const roads = [
    { line: [[0, 0], [0, 200]] as [number, number][], width: 6 },
    { line: [[50, 0], [50, 200]] as [number, number][], width: 2 }, // a footpath: no keke
  ];
  const stops = fareStops(
    [
      { name: 'East', x: 30, z: 100 }, // nearer the footpath, but only the road takes a keke
      { name: 'West', x: -20, z: 50 },
      { name: 'Far', x: 300, z: 50 }, // nowhere near a road
    ],
    roads,
    () => true,
  );
  assert.deepEqual(stops.map((s) => s.name), ['East', 'West']);
  const [east, west] = stops;
  assert.ok(east.x > 0 && east.x < 3, `the keke stops on the east half, just in from the edge: ${east.x}`);
  assert.ok(east.wait.x > 3, 'and they wait off the road');
  assert.equal(east.z, 100);
  assert.ok(west.x < 0 && west.wait.x < -3);
});

test('stops: a stop that is not clear moves in towards the middle of the road, or is dropped', () => {
  const roads = [{ line: [[0, 0], [0, 200]] as [number, number][], width: 12 }];
  const stops = fareStops([{ name: 'A', x: 30, z: 100 }], roads, (x) => x < 3);
  assert.equal(stops.length, 1);
  assert.ok(stops[0].x < 3 && stops[0].x > 0);
  assert.deepEqual(fareStops([{ name: 'A', x: 30, z: 100 }], roads, () => false), []);
});

test('nobody waves at a keke that nobody is driving', () => {
  const s = setup();
  s.run(60, null);
  assert.equal(s.job.fares.length, 0);
  assert.equal(s.events.length, 0);
});

test('driving, somebody waves you down at a stop in reach, going somewhere a trip away', () => {
  const s = setup();
  const k = keke(150);
  s.run(30, k);
  const hails = s.events.filter((e) => e.kind === 'hail');
  assert.ok(hails.length >= 1, 'somebody waved');
  for (const { fare } of hails) {
    const d = Math.hypot(fare.from.x - k.x, fare.from.z - k.z);
    assert.ok(d >= FARES.hailNear && d <= FARES.hailFar, `waiting ${d} m away`);
    const trip = Math.hypot(fare.to.x - fare.from.x, fare.to.z - fare.from.z);
    assert.ok(trip >= FARES.minTrip && trip <= FARES.maxTrip, `going ${trip} m`);
    assert.equal(fare.price, farePrice(trip));
    assert.ok(fare.name.length > 0);
    assert.deepEqual(s.riders.where(fare.rider), fare.from.wait, 'they wait beside the road at the stop');
  }
  assert.ok(s.job.fares.filter((f) => f.state === 'waiting').length <= FARES.maxWaiting);
});

test('pull up beside them and stop: they get in and say where they are going; rolling past does not pick them up', () => {
  const s = setup();
  const k = keke(150);
  s.run(30, k);
  const fare = s.job.fares[0];
  // Rolling past at 3 m/s: no.
  k.at(fare.from.z);
  k.speed = 3;
  s.run(3, k);
  assert.equal(fare.state, 'waiting');
  // Stopped beside them: yes.
  k.speed = 0;
  s.run(3, k);
  assert.equal(fare.state, 'riding');
  assert.ok(fare.seat && k.bench.includes(fare.seat) && taken.has(fare.seat));
  assert.ok(s.events.some((e) => e.kind === 'aboard' && e.fare === fare));
});

test('stop where they are going: they get out and pay, with a tip for a quick ride with no bumps', () => {
  const s = setup();
  const k = keke(150);
  s.run(30, k);
  const fare = s.job.fares[0];
  driveTo(s, k, fare.from.z);
  s.run(3, k);
  assert.equal(fare.state, 'riding');
  driveTo(s, k, fare.to.z);
  s.run(3, k);
  const paid = s.events.find((e) => e.kind === 'paid' && e.fare === fare);
  assert.ok(paid && paid.kind === 'paid');
  assert.equal(paid.tip, tipFor(fare.price));
  const owner = Math.round(fare.price * WORK_AND_PAY.share);
  assert.equal(s.wallet.pesewas, fare.price - owner + paid.tip);
  assert.equal(s.wallet.trips, 1);
  assert.ok(!s.job.fares.includes(fare), 'done with');
  assert.ok(s.riders.released.includes(fare.rider), 'they walk off');
  assert.ok(!taken.has(fare.seat!), 'their seat is free again');
});

test('a bump on the way: they complain, and there is no tip', () => {
  const s = setup();
  const k = keke(150);
  s.run(30, k);
  const fare = s.job.fares[0];
  driveTo(s, k, fare.from.z);
  s.run(3, k);
  k.hit = 4;
  s.run(0.1, k);
  k.hit = 0;
  assert.ok(s.events.some((e) => e.kind === 'bump' && e.fare === fare));
  driveTo(s, k, fare.to.z);
  s.run(3, k);
  const paid = s.events.find((e) => e.kind === 'paid' && e.fare === fare);
  assert.ok(paid && paid.kind === 'paid' && paid.tip === 0);
});

test('a slow ride: paid, but no tip', () => {
  const s = setup();
  const k = keke(150);
  s.run(30, k);
  const fare = s.job.fares[0];
  driveTo(s, k, fare.from.z);
  s.run(3, k);
  driveTo(s, k, fare.to.z, 1.5);
  s.run(3, k);
  const paid = s.events.find((e) => e.kind === 'paid' && e.fare === fare);
  assert.ok(paid && paid.kind === 'paid' && paid.tip === 0);
});

test('left waiting too long, or driven away from, they give up and walk off', () => {
  const s = setup();
  const k = keke(150);
  s.run(15, k);
  const fare = s.job.fares[0];
  k.at(150 + 2000); // gone far away
  s.run(1, k);
  assert.ok(s.events.some((e) => e.kind === 'left' && e.fare === fare && e.why === 'waited'));
  assert.ok(!s.job.fares.includes(fare));
  assert.ok(s.riders.released.includes(fare.rider));

  const t = setup();
  const k2 = keke(150);
  t.run(10, k2);
  const f2 = t.job.fares[0];
  t.run(FARES.patience + 1, k2);
  assert.ok(t.events.some((e) => e.kind === 'left' && e.fare === f2));
});

test('never more passengers than the bench holds, and never more than two waiting at once', () => {
  const s = setup(11);
  const k = keke(400);
  // Stop at every stop in turn for a long while, picking up whoever is there.
  for (let lap = 0; lap < 6; lap++) {
    for (const st of STOPS) {
      driveTo(s, k, st.z);
      s.run(4, k, () => {
        assert.ok(s.job.fares.length <= 3);
        assert.ok(s.job.fares.filter((f) => f.state === 'waiting').length <= FARES.maxWaiting);
        assert.ok(k.bench.filter((b) => taken.has(b)).length <= 3);
      });
    }
  }
  assert.ok(s.wallet.trips >= 3, `some got where they were going: ${s.wallet.trips}`);
});

test('passengers left in a keke nobody is driving get out after a while, and do not pay', () => {
  const s = setup();
  const k = keke(150);
  s.run(30, k);
  const fare = s.job.fares[0];
  driveTo(s, k, fare.from.z);
  s.run(3, k);
  assert.equal(fare.state, 'riding');
  s.run(FARES.abandon + 3, null);
  assert.ok(s.events.some((e) => e.kind === 'left' && e.fare === fare && e.why === 'abandoned'));
  assert.equal(s.wallet.trips, 0);
  assert.ok(!taken.has(fare.seat!));
});

test('what passengers say: by name, with the fare, the tip and the owner share when they pay', async () => {
  const { fareLine } = await import('../src/ui/fares.ts');
  const s = setup();
  const k = keke(150);
  s.run(30, k);
  const fare = s.job.fares[0];
  assert.match(fareLine({ kind: 'hail', fare }).text, new RegExp(`${fare.name}.*${fare.from.name}`));
  assert.match(fareLine({ kind: 'aboard', fare }).text, new RegExp(`${fare.name}.*${fare.to.name}`));
  const paid = fareLine({ kind: 'paid', fare, tip: 100, taken: { kept: 280, owner: 120, nowOwned: false } });
  assert.equal(paid.kind, 'money');
  assert.match(paid.text, /GH₵ 1\.00 tip/);
  assert.match(paid.text, /GH₵ 1\.20 to /);
  const owned = fareLine({ kind: 'paid', fare, tip: 0, taken: { kept: 280, owner: 120, nowOwned: true } });
  assert.equal(owned.kind, 'big');
  for (const why of ['waited', 'gaveUp', 'abandoned'] as const) assert.match(fareLine({ kind: 'left', fare, why }).text, new RegExp(fare.name));
});

test('a ride booked on the phone: they wait at their stop however far off you are, then ride and pay what was agreed', () => {
  const s = setup();
  const fare = s.job.book(STOPS[1], STOPS[5], { name: 'Kekeli', female: true, price: 900 })!;
  assert.ok(fare && fare.booked && fare.state === 'waiting' && fare.price === 900 && fare.name === 'Kekeli' && fare.female);
  const k = keke(2000); // nowhere near
  s.run(30, k);
  assert.ok(s.job.fares.includes(fare) && fare.state === 'waiting', 'still waiting for you');
  driveTo(s, k, fare.from.z);
  s.run(3, k);
  assert.equal(fare.state, 'riding');
  driveTo(s, k, fare.to.z);
  s.run(3, k);
  const paid = s.events.find((e) => e.kind === 'paid' && e.fare === fare);
  assert.ok(paid && paid.kind === 'paid' && paid.fare.booked);
});

test('a booked ride waits a long while even with nobody driving, but not for ever', () => {
  const s = setup();
  const fare = s.job.book(STOPS[2], STOPS[6], { name: 'Edem', female: false, price: 700 })!;
  s.run(FARES.patience + 10, null);
  assert.ok(s.job.fares.includes(fare), 'longer than a passer-by would');
  s.run(FARES.bookedPatience, null);
  assert.ok(s.events.some((e) => e.kind === 'left' && e.fare === fare));
});
