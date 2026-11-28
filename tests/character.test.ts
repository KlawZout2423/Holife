// Which clips show at which speed, and how fast the legs cycle so the feet keep up with the ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { locomotionWeights, cycleRate, startAtZero, STRIDE, footstrike, CharacterBody, GESTURE_ORDER, GESTURE_FADE, MIN_GESTURE_TIME, gestureBlend, oneShotDone, type CharacterAsset } from '../src/character.ts';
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

test('every downloaded animation has a gesture name, in priority order', () => {
  assert.deepEqual([...GESTURE_ORDER], ['Sit2', 'BackStep', 'PickFruit', 'JumpDown', 'SitPose', 'Bboy', 'Boxing', 'Dying',
    'StandPose', 'Uppercut', 'Taunt']);
  assert.equal(GESTURE_FADE, 0.15);
});

test('a gesture fades in, holds, then fades out; a two-frame pose still reaches full weight', () => {
  assert.ok(gestureBlend(0, 1) < 1e-9);
  assert.ok(Math.abs(gestureBlend(GESTURE_FADE, 1) - 1) < 1e-9);
  assert.ok(Math.abs(gestureBlend(0.5, 1) - 1) < 1e-9);
  assert.ok(Math.abs(gestureBlend(1 - GESTURE_FADE, 1) - 1) < 1e-9);
  assert.ok(gestureBlend(1, 1) < 1e-9);
  const pose = 1 / 30;
  assert.ok(Math.abs(gestureBlend(pose / 2, pose) - 1) < 1e-9, `short pose ${pose.toFixed(3)} s`);
});

test('a one-shot gesture is finished only when its own duration has passed', () => {
  assert.equal(oneShotDone(0, 0.15), false);
  assert.equal(oneShotDone(0.149, 0.15), false);
  assert.equal(oneShotDone(0.15, 0.15), true);
  assert.equal(oneShotDone(2, 5.97), false);
  assert.equal(oneShotDone(5.97, 5.97), true);
});

/** A body with five ordinary clips and one baked gesture, all driving a real (dummy) node in the mixer. */
function gesturingBody(duration = 0.5): { body: CharacterBody; actions: Map<string, THREE.AnimationAction>; gesture: THREE.AnimationAction } {
  const template = new THREE.Group();
  const dummy = new THREE.Object3D();
  dummy.name = 'Dummy';
  template.add(dummy);
  const clip = (name: string, d: number) => new THREE.AnimationClip(name, d, [
    new THREE.VectorKeyframeTrack('Dummy.position', [0, d], [0, 0, 0, 1, 1, 1]),
  ]);
  const asset: CharacterAsset = {
    template,
    clips: new Map([['Idle', clip('Idle', 1)], ['Walk', clip('Walk', 1)], ['Run', clip('Run', 1)],
      ['Sprint', clip('Sprint', 1)], ['Sit', clip('Sit', 1)]]),
    footfall: { Walk: 0, Run: 0, Sprint: 0 },
    sitHips: new THREE.Vector3(),
    stride: STRIDE,
  };
  const body = new CharacterBody(new THREE.Group());
  const gesture = clip('Sit2', duration);
  body.setGestures(new Map([['Sit2', gesture]]));
  body.attach(asset);
  const actions = (body as unknown as { actions: Map<string, THREE.AnimationAction> }).actions;
  return { body, actions, gesture };
}

test('a gesture takes the whole pose, clears stale foot plants, and cannot be replayed until it finishes', () => {
  const { body, actions } = gesturingBody();
  const priv = body as unknown as {
    speed: number; leftPlant: { planted: boolean; weight: number }; rightPlant: { planted: boolean; weight: number };
    active: unknown;
  };
  priv.speed = GAIT_SPEED.walk;
  priv.leftPlant.planted = priv.rightPlant.planted = true;
  priv.leftPlant.weight = priv.rightPlant.weight = 1;
  assert.equal(body.playGesture('Sit2'), true);
  assert.equal(body.playGesture('Sit2'), false, 'no restart mid-clip');
  assert.equal(priv.leftPlant.planted, false);
  assert.equal(priv.leftPlant.weight, 0);
  for (let i = 0; i < 10; i++) body.update(1 / 60); // past the 0.15 s fade-in
  for (const [name, a] of actions) assert.ok(a.weight < 1e-6, `${name} still has weight ${a.weight}`);
  for (let i = 0; i < 40; i++) body.update(1 / 60);
  assert.equal(priv.active, null, 'the gesture handed the body back');
});

test('a gesture still plays when seated/scripted and the body returns to the same flags', () => {
  const { body } = gesturingBody(0.2);
  body.seated = true;
  body.scripted = true;
  assert.equal(body.playGesture('Sit2'), true);
  for (let i = 0; i < 20; i++) body.update(1 / 60);
  assert.equal(body.seated, true);
  assert.equal(body.scripted, true);
  assert.equal(body.playGesture('Sit2'), true, 'a finished gesture can be replayed');
});

test('resync refreshes bookkeeping without resetting pose, gesture or speed', () => {
  const { body } = gesturingBody(0.5);
  const priv = body as unknown as {
    root: THREE.Group; last: THREE.Vector3; lastHeading: number; speed: number; rootSpeed: number;
    turnRate: number; sit: number; active: unknown; waist: { fresh: boolean };
    leftPlant: { planted: boolean; weight: number };
  };
  priv.speed = priv.rootSpeed = GAIT_SPEED.walk;
  priv.turnRate = 0.2;
  priv.sit = 0.5;
  assert.equal(body.playGesture('Sit2'), true);
  priv.leftPlant.planted = true; // playGesture clears plants; this is the pose we want to keep
  priv.leftPlant.weight = 1;
  priv.root.position.set(12, 0, -7);
  priv.root.rotation.y = 1.1;
  (body as unknown as { resync: () => void }).resync();
  assert.deepEqual(priv.last.toArray(), [12, 0, -7], 'last now matches the moved root');
  assert.equal(priv.lastHeading, 1.1, 'heading bookkeeping now matches the root');
  assert.equal(priv.speed, GAIT_SPEED.walk, 'speed survives');
  assert.equal(priv.rootSpeed, GAIT_SPEED.walk, 'root speed survives');
  assert.equal(priv.turnRate, 0.2, 'turn survives');
  assert.equal(priv.sit, 0.5, 'sit does not snap');
  assert.ok(priv.active, 'gesture survives');
  assert.equal(priv.leftPlant.planted, true, 'foot plant survives');
  assert.equal(priv.leftPlant.weight, 1, 'foot plant weight survives');
  assert.equal(priv.waist.fresh, true, 'waist is recalculated from the new root');
});

test('a possible sprint step still feeds locomotion', () => {
  const { body } = gesturingBody();
  const priv = body as unknown as { rootSpeed: number };
  priv.rootSpeed = 0;
  body.root.position.x += GAIT_SPEED.sprint / 60;
  body.update(1 / 60);
  assert.ok(priv.rootSpeed > 0.5, `a 6 m/s step should still animate: rootSpeed ${priv.rootSpeed.toFixed(3)}`);
});

test('an impossible one-frame root jump resyncs instead of becoming a dash', () => {
  const { body } = gesturingBody(0.5);
  const priv = body as unknown as {
    root: THREE.Group; last: THREE.Vector3; lastHeading: number; speed: number; rootSpeed: number;
    leftPlant: { planted: boolean; weight: number }; active: unknown;
  };
  assert.equal(body.playGesture('Sit2'), true);
  priv.leftPlant.planted = true; // playGesture clears plants; this is the pose we want to keep
  priv.leftPlant.weight = 1;
  priv.root.position.x += 0.5; // 30 m/s at 60 FPS: a collision push-out, not a step
  priv.root.rotation.y = 1.1;
  body.update(1 / 60);
  assert.deepEqual(priv.last.toArray(), [0.5, 0, 0], 'bookkeeping follows the corrected root');
  assert.equal(priv.lastHeading, 1.1, 'heading bookkeeping follows the corrected root');
  assert.ok(priv.speed < 0.1, `speed did not spike: ${priv.speed.toFixed(3)}`);
  assert.ok(priv.rootSpeed < 0.1, `root speed did not spike: ${priv.rootSpeed.toFixed(3)}`);
  assert.ok(priv.active, 'the gesture survives');
  assert.equal(priv.leftPlant.planted, true, 'the foot plant survives');
  assert.equal(priv.leftPlant.weight, 1, 'the plant weight survives');
});

test('a two-frame pose is still visible on the first frame at 30 FPS', () => {
  const { body } = gesturingBody(1 / 30);
  assert.equal(body.playGesture('Sit2'), true);
  body.update(1 / 30);
  const priv = body as unknown as {
    active: unknown;
    gestures: Map<string, THREE.AnimationAction>;
  };
  assert.ok(priv.active, 'not finished on the first frame');
  const weight = priv.gestures.get('Sit2')!.weight;
  assert.ok(weight > 0.5, `first-frame weight ${weight.toFixed(3)}`);
  for (let i = 0; i < 4; i++) body.update(1 / 30);
  assert.equal(priv.active, null, 'but does not hold forever');
  assert.ok(MIN_GESTURE_TIME > 1 / 30, 'the held envelope is longer than one frame');
});
