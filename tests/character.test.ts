// Which clips show at which speed, and how fast the legs cycle so the feet keep up with the ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { locomotionWeights, cycleRate, startAtZero, STRIDE, footstrike, CharacterBody, type CharacterAsset } from '../src/character.ts';
import { GAIT_SPEED } from '../src/locomotion.ts';

test('clips are moved to start at 0 once, even when tracks share their key times (as GLTFLoader makes them)', () => {
  const times = new Float32Array([1 / 30, 0.5, 1.2 + 1 / 30]); // frames 1..37 at 30 fps, like the exported walk
  const tracks = [0, 1, 2, 3].map((i) => new THREE.NumberKeyframeTrack(`bone${i}.x`, times, [0, 1, 0]));
  const clip = startAtZero(new THREE.AnimationClip('Walk', -1, tracks));
  assert.ok(Math.abs(times[0]) < 1e-6, `first key at ${times[0]}`);
  assert.ok(Math.abs(clip.duration - 1.2) < 1e-6, `duration ${clip.duration}`);
});

const sum = (w: Record<string, number>) => Object.values(w).reduce((a, b) => a + b, 0);

test('standing still plays Idle only', () => {
  assert.deepEqual(locomotionWeights(0), { Idle: 1, Walk: 0, Run: 0, Sprint: 0 });
});

test('each gait shows its own clip alone at its own speed', () => {
  assert.equal(locomotionWeights(GAIT_SPEED.walk).Walk, 1);
  assert.equal(locomotionWeights(GAIT_SPEED.jog).Run, 1);
  assert.equal(locomotionWeights(GAIT_SPEED.sprint).Sprint, 1);
  assert.equal(locomotionWeights(50).Sprint, 1);
});

test('between gaits the neighbouring clips cross over smoothly, and the weights always add up to 1', () => {
  let prev = locomotionWeights(0);
  for (let v = 0; v <= 8; v += 0.01) {
    const w = locomotionWeights(v);
    assert.ok(Math.abs(sum(w) - 1) < 1e-9, `sum at ${v}`);
    for (const k of Object.keys(w) as (keyof typeof w)[]) {
      assert.ok(w[k] >= 0 && Math.abs(w[k] - prev[k]) < 0.02, `${k} jumps at ${v.toFixed(2)} m/s`);
    }
    prev = w;
  }
  const mid = locomotionWeights((GAIT_SPEED.walk + GAIT_SPEED.jog) / 2);
  assert.ok(Math.abs(mid.Walk - 0.5) < 1e-9 && Math.abs(mid.Run - 0.5) < 1e-9);
});

test('the legs cycle exactly fast enough for the feet not to slide on each clip', () => {
  for (const [clip, speed] of [['Walk', GAIT_SPEED.walk], ['Run', GAIT_SPEED.jog], ['Sprint', GAIT_SPEED.sprint]] as const) {
    const rate = cycleRate(speed, locomotionWeights(speed));
    assert.ok(Math.abs(rate * STRIDE[clip] - speed) < 1e-9, `${clip}: ${rate} cycles/s × ${STRIDE[clip]} m`);
  }
  assert.equal(cycleRate(0, locomotionWeights(0)), 0, 'standing still, the legs stop');
});

test('cadence rises steadily with speed and stays human: about 100-125 steps a minute walking, under 220 sprinting', () => {
  let prev = 0;
  for (let v = 0.05; v <= GAIT_SPEED.sprint; v += 0.05) {
    const rate = cycleRate(v, locomotionWeights(v));
    assert.ok(rate > prev, `cadence drops at ${v.toFixed(2)} m/s`);
    prev = rate;
  }
  const steps = (v: number) => cycleRate(v, locomotionWeights(v)) * 2 * 60;
  assert.ok(steps(GAIT_SPEED.walk) > 100 && steps(GAIT_SPEED.walk) < 130, `walk ${steps(GAIT_SPEED.walk).toFixed(0)} steps/min`);
  assert.ok(steps(GAIT_SPEED.sprint) < 220, `sprint ${steps(GAIT_SPEED.sprint).toFixed(0)} steps/min`);
});

test('two footsteps a cycle, as each foot lands (phase 0 and 0.5), at any frame rate', () => {
  for (const dPhase of [0.013, 0.05, 0.11, 0.3]) {
    let phase = 0.02;
    let steps = 0;
    const cycles = 20;
    for (let t = 0; t < cycles / dPhase; t++) {
      const next = (phase + dPhase) % 1;
      if (footstrike(phase, next)) steps++;
      phase = next;
    }
    assert.ok(Math.abs(steps - 2 * cycles) <= 1, `${steps} steps in ${cycles} cycles at ${dPhase} per frame`);
  }
});

test('putting a model on hides the placeholder but not a name tag, and a second model replaces the first', () => {
  const root = new THREE.Group();
  const capsule = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  const tag = new THREE.Sprite();
  root.add(capsule, tag);
  const body = new CharacterBody(root);
  const asset = (): CharacterAsset => ({
    template: new THREE.Group(),
    clips: new Map(),
    footfall: { Walk: 0, Run: 0, Sprint: 0 },
    sitHips: new THREE.Vector3(),
    stride: STRIDE,
  });
  body.attach(asset());
  body.attach(asset());
  assert.equal(capsule.visible, false);
  assert.equal(tag.visible, true);
  const tilt = root.children.find((c) => c !== capsule && c !== tag)!;
  assert.equal(tilt.children.length, 1, 'only the newest model is worn');
});
