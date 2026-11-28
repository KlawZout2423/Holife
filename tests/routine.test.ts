// The day/night roster for the anonymous people in the world (src/routine.ts): who is out at each hour, in which
// role, and where they are headed. Pure rules, so the crowd and the browser adapter read the same timetable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { genericSeats, inWindow, ROUTINE, rosterFor, type Role } from '../src/routine.ts';

const NEAR = { x: 0, z: 120 };

function counts(record: Record<Role, number>): Record<Role, number> {
  return { student: record.student, footballer: record.footballer, staff: record.staff, guard: record.guard, 'keke-rider': record['keke-rider'] };
}

test('a window includes its start and excludes its end, and a night window wraps midnight', () => {
  assert.equal(inWindow(5.5, 5.5, 7.5), true, 'start included');
  assert.equal(inWindow(7.5, 5.5, 7.5), false, 'end excluded');
  assert.equal(inWindow(7.499, 5.5, 7.5), true);
  assert.equal(inWindow(22, 22, 6), true, 'night begins');
  assert.equal(inWindow(5.999, 22, 6), true, 'night runs through midnight');
  assert.equal(inWindow(6, 22, 6), false, 'night ends');
  assert.equal(inWindow(21.999, 22, 6), false);
  assert.equal(inWindow(29, 22, 6), true, 'hours past midnight are read on a 24-hour clock');
});

test('late at night only a few students and the three guards are about', () => {
  const r = rosterFor(23, NEAR);
  assert.deepEqual(counts(r.walkers), { student: 5, footballer: 0, staff: 0, guard: 2, 'keke-rider': 0 });
  assert.deepEqual(counts(r.seated), { student: 0, footballer: 0, staff: 0, guard: 1, 'keke-rider': 0 });
  assert.equal(r.places.student, 'home');
  assert.equal(r.places.guard, 'guard-room');
  assert.equal(genericSeats(r), 9);
});

test('at early dawn footballers leave the halls for the pitch with no keke yet on the road', () => {
  const r = rosterFor(5.75, NEAR);
  assert.deepEqual(counts(r.walkers), { student: 8, footballer: 4, staff: 0, guard: 2, 'keke-rider': 0 });
  assert.deepEqual(counts(r.seated), { student: 0, footballer: 0, staff: 0, guard: 1, 'keke-rider': 0 });
  assert.equal(r.places.footballer, 'pitch');
  assert.equal(r.places.student, 'home');
  assert.equal(genericSeats(r), 9);
});

test('from 06:00 the two keke drivers keep their seats reserved', () => {
  const r = rosterFor(6, NEAR);
  assert.deepEqual(counts(r.walkers), { student: 8, footballer: 4, staff: 0, guard: 2, 'keke-rider': 0 });
  assert.equal(r.seated['keke-rider'], 2);
  assert.equal(r.places['keke-rider'], 'stop');
  assert.equal(genericSeats(r), 7);
});

test('by day students are the majority and staff are in their offices, out at 12:30 for lunch', () => {
  const morning = rosterFor(9, NEAR);
  assert.deepEqual(counts(morning.walkers), { student: 14, footballer: 3, staff: 2, guard: 2, 'keke-rider': 0 });
  assert.equal(morning.places.staff, 'office');
  assert.equal(morning.seated['keke-rider'], 2);
  assert.equal(genericSeats(morning), 7);

  const lunch = rosterFor(12.5, NEAR);
  assert.deepEqual(counts(lunch.walkers), counts(morning.walkers));
  assert.equal(lunch.places.staff, 'lunch');

  const back = rosterFor(14, NEAR);
  assert.equal(back.places.staff, 'office');
});

test('students get a real errand by day and evening, not a random next road', () => {
  assert.equal(rosterFor(23, NEAR).places.student, 'home', 'night');
  assert.equal(rosterFor(5.75, NEAR).places.student, 'home', 'dawn');
  assert.equal(rosterFor(9, NEAR).places.student, 'gate', 'morning lectures');
  assert.equal(rosterFor(12.5, NEAR).places.student, 'lunch', 'lunch window');
  assert.equal(rosterFor(18, NEAR).places.student, 'home', 'early evening');
  assert.equal(rosterFor(19, NEAR).places.student, 'jcr', 'after the JCR opens');
});

test('in the evening staff go home and footballers stop wearing kit after 18:30', () => {
  const training = rosterFor(18, NEAR);
  assert.deepEqual(counts(training.walkers), { student: 12, footballer: 2, staff: 1, guard: 2, 'keke-rider': 0 });
  assert.equal(training.places.footballer, 'pitch');
  assert.equal(training.places.staff, 'home');

  const jcr = rosterFor(19, NEAR);
  assert.deepEqual(counts(jcr.walkers), { student: 12, footballer: 0, staff: 1, guard: 2, 'keke-rider': 0 });
  assert.equal(jcr.seated.footballer, 2, 'the two ex-footballers sit in the JCR as students now');
  assert.equal(jcr.places.footballer, 'jcr');
  assert.equal(genericSeats(jcr), 5);
});

test('no footballers, staff or keke riders are rostered at night', () => {
  for (const hour of [22, 23, 0, 3, 5.49]) {
    const r = rosterFor(hour, NEAR);
    assert.equal(r.walkers.footballer, 0, `hour ${hour}`);
    assert.equal(r.walkers.staff, 0, `hour ${hour}`);
    assert.equal(r.walkers['keke-rider'], 0, `hour ${hour}`);
    assert.equal(r.seated['keke-rider'], 0, `hour ${hour}`);
  }
});

test('every hour fits inside the crowd ceiling and the same hour gives the same roster', () => {
  for (let hour = 0; hour < 24; hour += 0.25) {
    const r = rosterFor(hour, NEAR, 42);
    const walking = Object.values(r.walkers).reduce((a, b) => a + b, 0);
    const sitting = Object.values(r.seated).reduce((a, b) => a + b, 0);
    assert.ok(walking <= 22, `${hour}: ${walking} walkers`);
    assert.ok(sitting <= 10, `${hour}: ${sitting} seated`);
    assert.ok(genericSeats(r) >= 0, `${hour}: seats for generic sitters`);
    assert.deepEqual(r, rosterFor(hour, NEAR, 42), `${hour}: deterministic`);
  }
  assert.equal(ROUTINE.walkerLimit, 22);
  assert.equal(ROUTINE.seatLimit, 10);
});
