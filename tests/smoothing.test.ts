// The camera and remote-player followers are the PID idea without a physics engine: P pulls, D damps, no I to wind up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DampedFollow } from '../src/smoothing.ts';

test('a follower reaches its target without overshooting, one frame at a time', () => {
  const f = new DampedFollow(0, 8);
  for (let i = 0; i < 240; i++) {
    const v = f.step(1, 1 / 60);
    assert.ok(v <= 1 + 1e-9, `step ${i} overshot to ${v}`);
  }
  assert.ok(Math.abs(f.current - 1) < 1e-6, `settled at ${f.current}`);
  assert.ok(Math.abs(f.speed) < 1e-3, `and stopped (${f.speed})`);
});

test('the same spring behaves the same at 30 and 120 fps', () => {
  const a = new DampedFollow(0, 6);
  const b = new DampedFollow(0, 6);
  for (let i = 0; i < 30; i++) a.step(2, 1 / 30);
  for (let i = 0; i < 120; i++) b.step(2, 1 / 120);
  assert.ok(Math.abs(a.current - b.current) < 1e-6, `${a.current} vs ${b.current}`);
});

test('a long frame cannot blow up the follower; a reset drops the carried velocity', () => {
  const f = new DampedFollow(0, 30);
  const stalled = f.step(5, 2);
  assert.ok(stalled > 4.9 && stalled < 5.1, `long frame at ${stalled}`);
  assert.equal(f.step(5, 0), stalled, 'zero dt is a no-op');
  f.reset(0);
  assert.equal(f.current, 0);
  assert.equal(f.speed, 0);
});
