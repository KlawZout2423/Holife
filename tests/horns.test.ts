// AI drivers toot at somebody standing in the road (src/horns.ts): only after being held up a moment, then not again
// for a while, and louder the nearer the listener.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HONK, honkNow, type Patience } from '../src/horns.ts';

test('an AI driver toots only after being held up a moment, then waits before tooting again', () => {
  const p: Patience = { held: 0, wait: 0 };
  const dt = 0.1;
  let toots = 0;
  let first = -1;
  for (let t = 0; t < 10; t += dt) {
    if (honkNow(p, true, dt, 5, 0.5) > 0) {
      toots++;
      if (first < 0) first = t;
    }
  }
  assert.ok(first >= HONK.after - dt && first < HONK.after + 2 * dt, `the first toot after ${first.toFixed(1)} s held up`);
  assert.ok(toots >= 2 && toots <= 3, `${toots} toots in 10 s: patient, not a car alarm`);
});

test('nobody in the way, nobody honks; a toot fades with distance and goes unheard far off', () => {
  const free: Patience = { held: 0, wait: 0 };
  for (let t = 0; t < 5; t += 0.1) assert.equal(honkNow(free, false, 0.1, 5, 0.5), 0);
  const loud = (distance: number): number => {
    const p: Patience = { held: HONK.after, wait: 0 };
    return honkNow(p, true, 0.1, distance, 0.5);
  };
  assert.ok(loud(5) > loud(30) && loud(30) > 0, `near ${loud(5).toFixed(2)}, 30 m ${loud(30).toFixed(2)}`);
  assert.equal(loud(HONK.hear + 1), 0);
});
