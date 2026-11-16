// FPS counter maths. Fed real (unclamped) frame times, so pauses cannot hide. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FrameStats, type FrameReading } from '../src/frameStats.ts';

function near(actual: number, expected: number, tol: number, label: string): void {
  assert.ok(Math.abs(actual - expected) <= tol, `${label}: expected ${expected}, got ${actual}`);
}

/** Pushes one second of frames at the given rate and returns the reading it produced. */
function oneSecond(s: FrameStats, fps: number): FrameReading {
  let r: FrameReading | null = null;
  for (let i = 0; i < fps; i++) r = s.push(1 / fps) ?? r;
  assert.ok(r, `no reading after one second at ${fps} FPS`);
  return r;
}

test('reports FPS and frame time from real frame times', () => {
  const s = new FrameStats();
  for (let i = 0; i < 47; i++) assert.equal(s.push(1 / 48), null, 'no reading before a full second');
  const r = s.push(1 / 48);
  assert.ok(r);
  near(r.fps, 48, 0.01, 'fps');
  near(r.avgMs, 20.833, 0.01, 'average frame');
  near(r.worstMs, 20.833, 0.01, 'worst frame');
  assert.equal(r.stalls, 0);
});

test('a two-second freeze shows up instead of being hidden', () => {
  const s = new FrameStats();
  for (let i = 0; i < 47; i++) s.push(1 / 48);
  const r = s.push(2);
  assert.ok(r);
  near(r.fps, 48 / (47 / 48 + 2), 0.001, 'fps over the window'); // 48 frames in 2.979 s
  near(r.worstMs, 2000, 0.001, 'worst frame');
  assert.equal(r.stalls, 1);
});

test('the 10-second low is the lowest of the last ten readings', () => {
  const s = new FrameStats();
  for (let i = 0; i < 9; i++) oneSecond(s, 48);
  assert.equal(Math.round(oneSecond(s, 24).low10), 24);
  for (let i = 0; i < 9; i++) oneSecond(s, 48);
  assert.equal(Math.round(oneSecond(s, 48).low10), 48, 'the slow second is now more than ten readings old');
});

test('marks a reading taken while the tab was hidden, then clears the mark', () => {
  const s = new FrameStats();
  s.markHidden();
  assert.equal(oneSecond(s, 48).hidden, true);
  assert.equal(oneSecond(s, 48).hidden, false);
});
