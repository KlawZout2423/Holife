// Student life (life.ts): the timetable, going to lectures, meeting friends, the phone's offers, and what you've
// achieved. Pure logic; lifeGame.ts and ui/phone.ts put it on screen.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACHIEVEMENTS, Director, FRIENDS, Life, LIFE, LectureMission, LIFE_KEY, MeetupMission, timetable, type LifeCtx, type Venue } from '../src/life.ts';
import { Wallet } from '../src/wallet.ts';
import type { StorageLike } from '../src/settings.ts';
import type { FareStop } from '../src/fares.ts';

function memory(): StorageLike & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return { items, getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v), removeItem: (k) => void items.delete(k) };
}

const square = (x: number, z: number, h = 10): number[] => [x - h, z - h, x + h, z - h, x + h, z + h, x - h, z + h];
const VENUES: Venue[] = [
  { name: 'Star C', x: 0, z: 0, ring: square(0, 0) },
  { name: 'Electrical Department', x: 100, z: 0, ring: square(100, 0) },
  { name: 'FAD Block', x: 0, z: 100, ring: square(0, 100) },
];
const inside = (ring: readonly number[], x: number, z: number) => x > ring[0] && x < ring[2] && z > ring[1] && z < ring[5];

/** A context: the clock, where you are, and whether you're sat (in which case, sat wherever you are). */
function ctx(hours: number, x: number, z: number, seated = false): LifeCtx {
  return { hours, me: { x, z }, seated, seatedIn: (ring) => seated && inside(ring, x, z) };
}

test('the timetable: four lectures a day at fixed hours, each in a lecture block, different from day to day', () => {
  const day0 = timetable(0, VENUES);
  const day1 = timetable(1, VENUES);
  assert.equal(day0.length, LIFE.slots.length);
  day0.forEach((l, i) => {
    assert.equal(l.start, LIFE.slots[i]);
    assert.equal(l.end - l.start, LIFE.lectureHours);
    assert.ok(VENUES.includes(l.venue));
    assert.match(l.code, /^[A-Z]{3} \d{3}$/);
  });
  assert.deepEqual(timetable(0, VENUES), day0, 'the same day gives the same timetable');
  assert.notDeepEqual(day1.map((l) => l.code), day0.map((l) => l.code), 'another day, other courses');
  assert.equal(day1[0].start, 24 + LIFE.slots[0], "day 1's hours run on from day 0's");
  const fad = [...Array(20).keys()].flatMap((d) => timetable(d, VENUES)).filter((l) => l.code.startsWith('FAD'));
  assert.ok(fad.length && fad.every((l) => l.venue.name === 'FAD Block'), 'a course is taught in its own department where it can be');
});

test('a lecture: sat in its room for most of it, you attended', () => {
  const lec = timetable(0, VENUES)[1];
  const m = new LectureMission(lec);
  const { x, z } = lec.venue;
  assert.equal(m.update(ctx(lec.start - 0.2, x, z)), null);
  assert.equal(m.update(ctx(lec.start, x, z, true)), 'began');
  let out = null;
  for (let h = lec.start; h <= lec.end + 0.01 && !out; h += 0.01) out = m.update(ctx(h, x, z, true));
  assert.equal(out, 'attended');
  assert.equal(m.state, 'done');
  assert.ok(m.progress > 0.95);
});

test('a lecture: arriving too late, leaving early, or sitting in the wrong building, you missed it', () => {
  const lec = timetable(0, VENUES)[2];
  const other = VENUES.find((v) => v !== lec.venue)!;
  const len = lec.end - lec.start;
  // Too late: by the time you sit down there isn't enough of it left.
  const late = new LectureMission(lec);
  let out: string | null = null;
  const settled = (o: string | null) => (o === 'began' ? null : o);
  for (let h = lec.start - 0.1; h <= lec.end && !out; h += 0.01) out = settled(late.update(ctx(h, lec.venue.x, lec.venue.z, h > lec.start + len * (1 - LIFE.attendShare) + 0.05)));
  assert.equal(out, 'missed', 'told as soon as it can no longer be made');
  assert.ok(late.state === 'failed');
  // In the wrong room the whole time.
  const wrong = new LectureMission(lec);
  out = null;
  for (let h = lec.start - 0.1; h <= lec.end + 0.01 && !out; h += 0.01) out = settled(wrong.update(ctx(h, other.x, other.z, true)));
  assert.equal(out, 'missed');
});

test('meeting a friend: go to them, stay near and the vibe builds (faster sat down); then it is done', () => {
  const friend = FRIENDS[0];
  const place = { name: "Mummy's Kitchen", x: 50, z: 50 };
  const at = { x: 51, z: 50 };
  const m = new MeetupMission(friend, place);
  assert.equal(m.update(1, ctx(12, 0, 0), at), null, 'on the way');
  assert.equal(m.update(1, ctx(12, at.x - 2, at.z), at), 'arrived');
  let t = 0;
  let out = null;
  while (!out && t < 200) {
    out = m.update(0.5, ctx(12, at.x - 2, at.z), at);
    t += 0.5;
  }
  assert.equal(out, 'done');
  assert.ok(Math.abs(t - LIFE.vibeTime) < 1.5, `took ${t} s`);
  const sat = new MeetupMission(friend, place);
  sat.update(1, ctx(12, at.x - 1, at.z), at);
  let t2 = 0;
  out = null;
  while (!out && t2 < 200) {
    out = sat.update(0.5, ctx(12, at.x - 1, at.z, true), at);
    t2 += 0.5;
  }
  assert.ok(t2 < t * 0.6, `sat down: ${t2} s`);
});

test('meeting a friend: walk off for too long, or never turn up, and they leave', () => {
  const place = { name: 'SRC JCR', x: 0, z: 0 };
  const at = { x: 0, z: 0 };
  const m = new MeetupMission(FRIENDS[1], place);
  m.update(1, ctx(12, 1, 0), at);
  assert.equal(m.update(1, ctx(12, 40, 0), at), 'away');
  let out = null;
  for (let t = 0; t < LIFE.leaveAfter + 2 && !out; t += 1) out = m.update(1, ctx(12, 40, 0), at);
  assert.equal(out, 'failed');
  const never = new MeetupMission(FRIENDS[2], place);
  out = null;
  for (let t = 0; t < LIFE.waitFor + 2 && !out; t += 1) out = never.update(1, ctx(12, 300, 300), at);
  assert.equal(out, 'failed');
});

test('treating a friend to food: costs cedis you have, once per meet-up, and is worth an extra heart', () => {
  const w = new Wallet(null);
  const m = new MeetupMission(FRIENDS[0], { name: 'X', x: 0, z: 0 });
  m.update(1, ctx(12, 1, 0), { x: 0, z: 0 });
  assert.equal(m.treat(w), false, 'no money');
  w.takeFare(5000, 0);
  const before = w.pesewas;
  assert.equal(m.treat(w), true);
  assert.equal(w.pesewas, before - LIFE.treat);
  assert.equal(m.treat(w), false, 'once');
  assert.equal(m.hearts, 2);
  assert.equal(new MeetupMission(FRIENDS[0], { name: 'X', x: 0, z: 0 }).hearts, 1);
});

test('the phone: a lecture is announced ahead of time, once; rides and meet-ups come now and then', () => {
  const stops: FareStop[] = Array.from({ length: 8 }, (_, i) => ({ name: `S${i}`, x: i * 120, z: 0, wait: { x: i * 120, z: 3 } }));
  const d = new Director({ venues: VENUES, hangouts: [{ name: 'Mummy\'s Kitchen', x: 10, z: 10 }], stops, seed: 2 });
  const lec = timetable(0, VENUES)[1];
  const free = { lecture: false, meetup: false, ride: false };
  const offers = [];
  for (let s = 0; s < 1200; s++) {
    const hours = lec.start - 1.5 + s / 120; // 0.5 game minutes a step
    const o = d.update(1, hours, { x: 0, z: 0 }, free);
    if (o) offers.push({ o, hours });
  }
  const lectures = offers.filter((x) => x.o.kind === 'lecture' && x.o.lecture.id === lec.id);
  assert.equal(lectures.length, 1, 'announced once');
  assert.ok(lectures[0].hours >= lec.start - LIFE.alertLead - 0.01 && lectures[0].hours < lec.start, 'ahead of time');
  const rides = offers.filter((x) => x.o.kind === 'ride');
  const meets = offers.filter((x) => x.o.kind === 'meetup');
  assert.ok(rides.length >= 2 && meets.length >= 1, `${rides.length} rides, ${meets.length} meet-ups`);
  for (const { o } of rides) if (o.kind === 'ride') assert.ok(o.price > 0 && o.from !== o.to);
  // Busy with a meet-up: no second one.
  const d2 = new Director({ venues: VENUES, hangouts: [{ name: 'A', x: 0, z: 0 }], stops, seed: 2 });
  for (let s = 0; s < 1200; s++) assert.notEqual(d2.update(1, 12, { x: 0, z: 0 }, { lecture: false, meetup: true, ride: true })?.kind, 'meetup');
});

test('what you have done is kept: lectures, friends (five hearts at most), achievements unlocked once', () => {
  const store = memory();
  const life = new Life(store);
  assert.deepEqual(life.attend(), ['first_class']);
  for (let i = 0; i < 4; i++) life.attend();
  assert.ok(life.has('good_student'));
  assert.deepEqual(life.befriend('Dzifa', 2), ['first_hangout']);
  assert.deepEqual(life.befriend('Dzifa', 1), ['close_friend']);
  life.befriend('Dzifa', 9);
  assert.equal(life.hearts('Dzifa'), LIFE.maxHearts);
  assert.ok(life.has('best_friend'));
  assert.equal(life.unlock('first_class'), false, 'once');
  const back = new Life(store);
  assert.equal(back.attended, 5);
  assert.equal(back.hearts('Dzifa'), LIFE.maxHearts);
  assert.ok(back.has('best_friend') && back.has('good_student'));
  for (const id of back.achievements) assert.ok(ACHIEVEMENTS[id], id);
  store.setItem(LIFE_KEY, '{"v":1,"attended":-3,"hearts":{"X":99}}');
  const odd = new Life(store);
  assert.equal(odd.attended, 0);
  assert.equal(odd.hearts('X'), LIFE.maxHearts);
});

test('ten lectures attended and the semester is passed', () => {
  const life = new Life(null);
  let got: string[] = [];
  for (let i = 0; i < LIFE.semester; i++) got = life.attend();
  assert.ok(got.includes('semester'));
});

test('the first mission: the next lecture that can still be made, offered at once and not again', () => {
  const stops: FareStop[] = [];
  const d = new Director({ venues: VENUES, hangouts: [], stops, seed: 1 });
  const [first, second] = timetable(0, VENUES);
  const o = d.nextLecture(first.start + 0.1);
  assert.ok(o && o.kind === 'lecture' && o.lecture.id === first.id, 'still time to sit most of it');
  const o2 = d.nextLecture(first.start + 0.5);
  assert.ok(o2 && o2.kind === 'lecture' && o2.lecture.id === second.id, 'the first is too far gone (or offered): the next');
  for (let s = 0; s < 200; s++) {
    const x = d.update(1, second.start - 0.5 + s / 400, { x: 0, z: 0 }, { lecture: false, meetup: true, ride: true });
    assert.ok(!(x && x.kind === 'lecture' && x.lecture.id === second.id), 'not offered twice');
  }
});

test('who asks you out can change: the friends the Director is given (castGame adds the cast who trust you)', () => {
  const stops: FareStop[] = Array.from({ length: 8 }, (_, i) => ({ name: `S${i}`, x: i * 120, z: 0, wait: { x: i * 120, z: 3 } }));
  let pool = [{ name: 'Kofi', female: false }];
  const d = new Director({ venues: [], hangouts: [{ name: 'A', x: 0, z: 0 }], stops, seed: 4, friends: () => pool });
  const asked = new Set<string>();
  for (let s = 0; s < 3000; s++) {
    const o = d.update(1, 12, { x: 0, z: 0 }, { lecture: true, meetup: false, ride: true });
    if (o?.kind === 'meetup') asked.add(o.friend.name);
    if (s === 1500) pool = [{ name: 'Esi', female: true }];
  }
  assert.deepEqual([...asked].sort(), ['Esi', 'Kofi']);
  pool = [];
  for (let s = 0; s < 1500; s++) assert.notEqual(d.update(1, 12, { x: 0, z: 0 }, { lecture: true, meetup: false, ride: true })?.kind, 'meetup', 'nobody to ask: no invitation');
});
