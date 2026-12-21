// The HTU bus line's job (busLine.ts): the timetable, a run's stops and who gets on and off at each, the safety
// score and the pay, and the roster that offers you runs. Pure: a pretend crowd, a pretend bus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUS, BusRoster, BusRun, departuresBetween, timetable, type Departure, type Dest, type RunCrowd, type RunEvent, type StopId, type StopPoints } from '../src/busLine.ts';

const STOPS: StopPoints = {
  bay:     { x: 400, z: 105 },
  gateIn:  { x: 22,  z: 37  },
  mirage:  { x: 100.1, z: -1192.4 },
  uhas:    { x: 42,  z: 1200 },
  exit:    { x: 42,  z: 1215 },
  gateOut: { x: 2,   z: 72  },
  hostel:  { x: 409, z: 98  },
};

/** Everybody gets on or off at once, unless `slow` says how many calls it takes. */
class FakeCrowd implements RunCrowd {
  waiting: { at: StopId; to: Dest }[] = [];
  riders: Dest[] = [];
  ended = false;
  calls = 0;
  readonly slow: number;
  constructor(slow = 0) {
    this.slow = slow;
  }
  wait(at: StopId, to: Dest, n: number) {
    for (let k = 0; k < n; k++) this.waiting.push({ at, to });
  }
  board(at: StopId) {
    if (this.calls++ < this.slow) return false;
    this.calls = 0;
    this.riders.push(...this.waiting.filter((w) => w.at === at).map((w) => w.to));
    this.waiting = this.waiting.filter((w) => w.at !== at);
    return true;
  }
  alight(to: Dest) {
    if (this.calls++ < this.slow) return false;
    this.calls = 0;
    this.riders = this.riders.filter((r) => r !== to);
    return true;
  }
  abandon(at: StopId) {
    const n = this.waiting.filter((w) => w.at === at).length;
    this.waiting = this.waiting.filter((w) => w.at !== at);
    return n;
  }
  swap(off: readonly Dest[], on: readonly { to: Dest; n: number }[]) {
    this.riders = this.riders.filter((r) => !off.includes(r));
    for (const o of on) for (let k = 0; k < o.n; k++) this.riders.push(o.to);
  }
  aboard(to?: Dest) {
    return this.riders.filter((r) => to === undefined || r === to).length;
  }
  end() {
    this.ended = true;
  }
}

const dep = (kind: Departure['kind']): Departure => ({ id: 'd', bus: 0, at: 7, kind });
const still = (p: { x: number; z: number }, driven = true) => ({ ...p, speed: 0, hit: 0, driven });

/** Runs `run` at each place in turn, stopped there for a few frames, collecting what happened. */
function visit(run: BusRun, places: { x: number; z: number }[], frames = 3): RunEvent[] {
  const out: RunEvent[] = [];
  for (const p of places) for (let k = 0; k < frames; k++) out.push(...run.update(0.1, still(p)));
  return out;
}

function finishAway(run: BusRun): RunEvent[] {
  const out: RunEvent[] = [];
  for (let t = 0; t < 200 && run.stage === 'away'; t++) out.push(...run.update(0.1, still(STOPS.exit)));
  return out;
}

test('the timetable: runs from 06:00 every 1.5 h, round the buses, to school before noon and home after', () => {
  const t = timetable(0, 3);
  assert.equal(t[0].at, 6);
  assert.equal(t[1].at, 7.5);
  assert.ok(t.every((d) => d.at >= BUS.first && d.at <= BUS.last));
  assert.deepEqual(t.slice(0, 4).map((d) => d.bus), [0, 1, 2, 0]);
  assert.ok(t.filter((d) => d.at < 12).every((d) => d.kind === 'toCampus'));
  assert.ok(t.filter((d) => d.at >= 12).every((d) => d.kind === 'toHostels'));
  // tomorrow's ids differ from today's
  const ids = new Set([...timetable(0, 3), ...timetable(1, 3)].map((d) => d.id));
  assert.equal(ids.size, t.length * 2);
  assert.deepEqual(departuresBetween(23, 31, 3).map((d) => d.at), [30, 31.5].filter((h) => h <= 31));
});

test('a morning run: all on at the hostel, HTU students off at the gate, Mirage and UHAS off at their stops, paid back at the hostel', () => {
  const crowd = new FakeCrowd();
  const run = new BusRun(dep('toCampus'), crowd, STOPS, { scored: true, seed: 3 });
  const waiting = crowd.waiting.length;
  assert.ok(waiting >= BUS.htu[0] + BUS.mirage[0] + BUS.uhas[0], 'students wait at the bus park');
  // nothing happens until somebody sits at the wheel
  for (let k = 0; k < 20; k++) run.update(1, still(STOPS.bay, false));
  assert.equal(run.stage, 'board');
  assert.equal(crowd.waiting.length, waiting);

  let ev = visit(run, [STOPS.bay]);
  assert.ok(ev.some((e) => e.kind === 'boarded' && e.n === waiting));
  assert.equal(run.stage, 'out');
  assert.equal(run.next()?.id, 'gateIn');

  const htu = crowd.aboard('gate');
  ev = visit(run, [STOPS.gateIn]);
  assert.ok(ev.some((e) => e.kind === 'dropped' && e.at === 'gateIn' && e.n === htu));
  assert.equal(run.next()?.id, 'mirage', 'next stop: Mirage');

  const mirageCount = crowd.aboard('mirage');
  ev = visit(run, [STOPS.mirage]);
  assert.ok(ev.some((e) => e.kind === 'dropped' && e.at === 'mirage' && e.n === mirageCount));
  assert.equal(run.next()?.id, 'uhas', 'next stop: UHAS');

  const uhasCount = crowd.aboard('uhas');
  ev = visit(run, [STOPS.uhas]);
  assert.ok(ev.some((e) => e.kind === 'dropped' && e.at === 'uhas' && e.n === uhasCount));
  assert.equal(crowd.aboard(), 0, 'everyone dropped off');
  assert.equal(run.stage, 'back');
  assert.equal(run.next()?.id, 'hostel');

  ev = visit(run, [STOPS.hostel]);
  const done = ev.find((e) => e.kind === 'done');
  assert.ok(done && done.kind === 'done');
  assert.equal(done.pay.stars, 3);
  assert.equal(done.pay.total, BUS.wage + waiting * BUS.perStudent + BUS.smoothBonus);
  assert.ok(crowd.ended);
});

test('passengers getting off one at a time still count as one load at the stop', () => {
  /** Off one per call, as the real townspeople do out of a bus door. */
  class Metered extends FakeCrowd {
    override alight(to: Dest): boolean {
      const i = this.riders.indexOf(to);
      if (i < 0) return true;
      this.riders.splice(i, 1);
      return !this.riders.includes(to);
    }
  }
  const crowd = new Metered();
  const run = new BusRun(dep('toCampus'), crowd, STOPS, { scored: true, seed: 3 });
  visit(run, [STOPS.bay]);
  const htu = crowd.aboard('gate');
  assert.ok(htu > 1, 'several students for the gate');
  const ev = visit(run, [STOPS.gateIn], htu + 2);
  const dropped = ev.find((e) => e.kind === 'dropped' && e.at === 'gateIn');
  assert.ok(dropped && dropped.kind === 'dropped');
  assert.equal(dropped.n, htu, 'the whole load is reported, not just the last one');
  assert.equal(crowd.aboard('gate'), 0);
});

test('an evening run: out to UHAS and Mirage first, HTU students on at the gate, everybody off at the hostel', () => {
  const crowd = new FakeCrowd();
  const run = new BusRun(dep('toHostels'), crowd, STOPS, { scored: true, seed: 5 });
  const atGate = crowd.waiting.filter((w) => w.at === 'gateOut').length;
  const atUHAS   = crowd.waiting.filter((w) => w.at === 'uhas').length;
  const atMirage = crowd.waiting.filter((w) => w.at === 'mirage').length;
  assert.ok(atGate  >= BUS.htu[0],    'HTU students wait at the gate');
  assert.ok(atUHAS  >= BUS.uhas[0],   'UHAS students wait at their stop');
  assert.ok(atMirage >= BUS.mirage[0], 'Mirage students wait at their stop');
  assert.equal(run.stage, 'out');
  assert.equal(run.next()?.id, 'uhas', 'first stop northbound: UHAS');

  let ev = visit(run, [STOPS.uhas]);
  assert.ok(ev.some((e) => e.kind === 'boarded' && e.n === atUHAS));
  assert.equal(run.next()?.id, 'mirage', 'next: Mirage');

  ev = visit(run, [STOPS.mirage]);
  assert.ok(ev.some((e) => e.kind === 'boarded' && e.n === atMirage));
  assert.equal(run.next()?.id, 'gateOut', 'then the HTU gate on Poly Road');

  ev = visit(run, [STOPS.gateOut]);
  assert.ok(ev.some((e) => e.kind === 'boarded' && e.n === atGate));
  assert.equal(run.next()?.id, 'hostel');
  ev = visit(run, [STOPS.hostel]);
  const totalAboard = atUHAS + atMirage + atGate;
  assert.ok(ev.some((e) => e.kind === 'dropped' && e.at === 'hostel' && e.n === totalAboard));
  const done = ev.find((e) => e.kind === 'done');
  assert.ok(done && done.kind === 'done' && done.pay.students === totalAboard * BUS.perStudent);
});

test('rough driving: bumps and speeding cost safety and fines; a crash or two more and the run fails unpaid', () => {
  const crowd = new FakeCrowd();
  const run = new BusRun(dep('toCampus'), crowd, STOPS, { scored: true, seed: 1 });
  visit(run, [STOPS.bay]);
  const move = (hit: number, speed: number) => run.update(0.1, { x: 200, z: -100, speed, hit, driven: true });
  let ev = move(3, 5);
  assert.ok(ev.some((e) => e.kind === 'bump'));
  assert.equal(run.safety, 100 - BUS.bump.points);
  assert.equal(move(3, 5).length, 0, 'one knock is one complaint, not one a frame');
  for (let k = 0; k < 30; k++) move(0, 5);
  ev = move(0, BUS.speeding.limit + 2);
  assert.ok(ev.some((e) => e.kind === 'speeding'));
  assert.equal(run.fines, BUS.bump.fine + BUS.speeding.fine);
  assert.equal(run.pay().stars, 2);
  let failed = false;
  for (let k = 0; k < 400 && !failed; k++) failed = move(k % 30 === 0 ? 7 : 0, 5).some((e) => e.kind === 'failed');
  assert.ok(failed, 'crashes get the driver reported');
  assert.equal(run.stage, 'failed');
  assert.ok(crowd.ended, 'the students got off and went');
});

test('driving off without the students leaves them behind; skipping the gate makes the HTU students late', () => {
  const crowd = new FakeCrowd(1000); // they never finish getting on
  const run = new BusRun(dep('toCampus'), crowd, STOPS, { scored: true, seed: 2 });
  visit(run, [STOPS.bay]);
  const ev = run.update(0.1, still({ x: STOPS.bay.x, z: STOPS.bay.z - BUS.leaveReach - 5 }));
  assert.ok(ev.some((e) => e.kind === 'left' && e.at === 'bay'));
  assert.equal(run.stage, 'out');

  const c2 = new FakeCrowd();
  const r2 = new BusRun(dep('toCampus'), c2, STOPS, { scored: true, seed: 2 });
  visit(r2, [STOPS.bay]);
  const ev2 = visit(r2, [STOPS.exit], 1);
  assert.ok(ev2.some((e) => e.kind === 'missed' && e.n > 0));
  assert.ok(ev2.some((e) => e.kind === 'away'));
});

test('leaving the bus standing mid-run gives the run up', () => {
  const run = new BusRun(dep('toCampus'), new FakeCrowd(), STOPS, { scored: true });
  visit(run, [STOPS.bay]);
  let ev: RunEvent[] = [];
  for (let t = 0; t <= BUS.abandon + 1; t++) ev = ev.concat(run.update(1, still({ x: 300, z: -140 }, false)));
  assert.ok(ev.some((e) => e.kind === 'failed'));
});

test('an AI run is not scored: bumps cost nothing', () => {
  const run = new BusRun(dep('toCampus'), new FakeCrowd(), STOPS, { scored: false });
  visit(run, [STOPS.bay]);
  assert.equal(run.update(0.1, { x: 200, z: -100, speed: 30, hit: 9, driven: true }).length, 0);
  assert.equal(run.safety, 100);
});

test('the roster offers a run ahead of time, once; a run you took and missed goes back to its driver', () => {
  const r = new BusRoster(3);
  // not before the first wait, and not while you're busy
  assert.equal(r.offer(1, 5.5, false, () => true), null);
  assert.equal(r.offer(100, 5.5, true, () => true), null);
  const d = r.offer(100, 5.5, false, () => true);
  assert.ok(d && d.at >= 5.5 + 0.25 && d.at <= 5.5 + 1.5, `offered ${d?.at}`);
  r.take(d);
  assert.equal(r.driver(d), 'You');
  const again = r.offer(1000, 5.5, false, () => true);
  assert.ok(!again || again.id !== d.id, 'not offered twice');
  assert.deepEqual(r.expired(d.at + 0.1), []);
  assert.deepEqual(r.expired(d.at + 1).map((x) => x.id), [d.id]);
  assert.notEqual(r.driver(d), 'You');
});

test('the first job waits for you: a run taken to wait never expires, and is let go once started', () => {
  const r = new BusRoster(3);
  const [story, other] = departuresBetween(9, 13, 3);
  r.take(story, { waits: true });
  r.take(other);
  // Two game hours late (a new player walking to the bus park): the ordinary run goes back to its driver, this one doesn't.
  assert.deepEqual(r.expired(other.at + 2).map((d) => d.id), [other.id]);
  assert.equal(r.driver(story), 'You');
  r.started(story);
  assert.equal(r.mine.has(story.id), false);
  r.take(story);
  assert.deepEqual(r.expired(story.at + 2).map((d) => d.id), [story.id], 'taken again the ordinary way, it expires as usual');
});
