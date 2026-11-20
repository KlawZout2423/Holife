// How the character moves on foot: speeding up, stopping, turning, and gaits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepLocomotion, angleTo, GAIT_SPEED, type Locomotion, type MoveIntent } from '../src/locomotion.ts';

const DT = 1 / 60;
const north: MoveIntent = { x: 0, z: -1, gait: 'jog' }; // the group's front at heading 0

/** Runs the step for `seconds`, returns the distance covered. */
function run(s: Locomotion, intent: MoveIntent | null, seconds: number, dt = DT): { x: number; z: number } {
  const p = { x: 0, z: 0 };
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    const m = stepLocomotion(s, intent, dt);
    p.x += m.dx;
    p.z += m.dz;
  }
  return p;
}

test('from standing, a jog builds up to jogging speed in about half a second and never overshoots', () => {
  const s: Locomotion = { speed: 0, heading: 0 };
  let max = 0;
  for (let t = 0; t < 2; t += DT) {
    stepLocomotion(s, north, DT);
    max = Math.max(max, s.speed);
    if (t < 0.2) assert.ok(s.speed < GAIT_SPEED.jog, 'not instant');
  }
  assert.equal(s.speed, GAIT_SPEED.jog);
  assert.ok(max <= GAIT_SPEED.jog + 1e-9);
  const t0: Locomotion = { speed: 0, heading: 0 };
  run(t0, north, 0.55);
  assert.equal(t0.speed, GAIT_SPEED.jog, 'at full jog within 0.55 s');
});

test('each gait settles at its own speed', () => {
  for (const gait of ['walk', 'jog', 'sprint'] as const) {
    const s: Locomotion = { speed: 0, heading: 0 };
    run(s, { ...north, gait }, 3);
    assert.equal(s.speed, GAIT_SPEED[gait], gait);
  }
  assert.ok(GAIT_SPEED.walk < 1.5 && GAIT_SPEED.walk > 1, 'a walk is a walking pace');
});

test('letting go stops a sprinter in under 2 m, and a jogger in under half a metre', () => {
  for (const [gait, most] of [['sprint', 2], ['jog', 0.5]] as const) {
    const s: Locomotion = { speed: GAIT_SPEED[gait], heading: 0 };
    const p = run(s, null, 2);
    assert.equal(s.speed, 0);
    assert.ok(Math.hypot(p.x, p.z) < most, `${gait} stopped in ${Math.hypot(p.x, p.z).toFixed(2)} m`);
  }
});

test('moves the way it faces: north at heading 0, east at heading -PI/2', () => {
  const s: Locomotion = { speed: 0, heading: 0 };
  const p = run(s, north, 1);
  assert.ok(p.z < -2 && Math.abs(p.x) < 1e-9);
  const e: Locomotion = { speed: 0, heading: -Math.PI / 2 };
  const q = run(e, { x: 1, z: 0, gait: 'jog' }, 1);
  assert.ok(q.x > 2 && Math.abs(q.z) < 1e-6);
});

test('a change of direction is an arc, and turning right round slows down first', () => {
  const s: Locomotion = { speed: GAIT_SPEED.jog, heading: 0 };
  stepLocomotion(s, { x: 0, z: 1, gait: 'jog' }, DT); // straight back
  assert.ok(Math.abs(s.heading) > 0 && Math.abs(s.heading) < 0.3, 'turns a little each step, not all at once');
  let slowest = s.speed;
  for (let i = 0; i < 60; i++) {
    stepLocomotion(s, { x: 0, z: 1, gait: 'jog' }, DT);
    slowest = Math.min(slowest, s.speed);
  }
  assert.ok(slowest < GAIT_SPEED.jog * 0.6, `slowed to ${slowest.toFixed(2)} m/s in the turn`);
  assert.ok(Math.abs(angleTo(s.heading, Math.PI)) < 1e-6, 'ends up facing the new way');
  assert.equal(s.speed, GAIT_SPEED.jog, 'and back up to speed within a second');
});

test('a sprinter turns in a wider circle than a walker', () => {
  const turnAfter = (gait: 'walk' | 'sprint') => {
    const s: Locomotion = { speed: GAIT_SPEED[gait], heading: 0 };
    stepLocomotion(s, { x: -1, z: 0, gait }, 0.05); // hard left
    return Math.abs(s.heading);
  };
  assert.ok(turnAfter('walk') > turnAfter('sprint') * 1.8);
});

test('the frame rate barely changes where you end up', () => {
  const a = run({ speed: 0, heading: 0 }, { x: 0.6, z: -0.8, gait: 'sprint' }, 1.5, 1 / 30);
  const b = run({ speed: 0, heading: 0 }, { x: 0.6, z: -0.8, gait: 'sprint' }, 1.5, 1 / 120);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.25, `30 vs 120 FPS differ by ${Math.hypot(a.x - b.x, a.z - b.z).toFixed(2)} m`);
});
