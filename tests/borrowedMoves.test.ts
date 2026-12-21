// Moves a body borrows (character.ts BORROWED_MOVES): only the custom 'fly' student has its own Talk, Wave, jump and
// climb clips; every Rocketbox body borrows them from the 29 November Mixamo bundle (mixamo-life.glb), so the townsperson
// told to talk talks and the student who jumps leaves the ground looking like it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createGLTFLoader } from '../src/assets/gltfLoader.ts';
import {
  BORROWED_MOVES, CharacterBody, LIFE_GESTURE_ORDER, STRIDE, gestureRigFits, startAtZero, trimGestureTracks,
  cutClip, type CharacterAsset, type Gesture,
} from '../src/character.ts';
import { CLIMB_UP, climbUpPath } from '../src/jump.ts';

const clip = (name: string, d: number) =>
  new THREE.AnimationClip(name, d, [new THREE.VectorKeyframeTrack('Dummy.position', [0, d], [0, 0, 0, 1, 1, 1])]);

/** A body on a dummy node with the five core clips and `own` moves of its own; the bundle `gestures`, if any. */
function body(own: Record<string, number> = {}, gestures?: Map<Gesture, THREE.AnimationClip>, before = true): CharacterBody {
  const template = new THREE.Group();
  const dummy = new THREE.Object3D();
  dummy.name = 'Dummy';
  template.add(dummy);
  const core = ['Idle', 'Walk', 'Run', 'Sprint', 'Sit'].map((n): [string, THREE.AnimationClip] => [n, clip(n, 1)]);
  const asset = {
    template,
    clips: new Map(core),
    moves: new Map(Object.entries(own).map(([n, d]): [string, THREE.AnimationClip] => [n, clip(n, d)])),
    footfall: { Walk: 0, Run: 0, Sprint: 0 },
    sitHips: new THREE.Vector3(),
    stride: STRIDE,
  } as unknown as CharacterAsset;
  const b = new CharacterBody(new THREE.Group());
  if (gestures && before) b.setGestures(gestures);
  b.attach(asset);
  if (gestures && !before) b.setGestures(gestures);
  return b;
}

/** The life bundle's clips this test needs, with their real lengths (frames / 30). */
const life = () =>
  new Map<Gesture, THREE.AnimationClip>([
    ['Talking', clip('Talking', 155 / 30)],
    ['Waving', clip('Waving', 142 / 30)],
    ['Jumping', clip('Jumping', 35 / 30)],
    ['JumpDown2', clip('JumpDown2', 75 / 30)],
    ['ClimbUp', clip('ClimbUp', 120 / 30)],
  ]);

test('a body with no talk, wave, jump or climb of its own borrows them from the life bundle', () => {
  const b = body({}, life());
  for (const m of ['Talk', 'Wave', 'JumpUp', 'Fall', 'Land', 'Climb'] as const) {
    assert.equal(b.hasMove(m), true, m);
    assert.equal(b.borrowed(m), true, m);
  }
  // The jump is one clip cut in three: the push off, the flight and the landing.
  assert.ok(Math.abs((b.moveDuration('Fall') ?? 0) - (BORROWED_MOVES.Fall!.to! - BORROWED_MOVES.Fall!.from!)) < 1e-6);
  assert.ok(b.playMove('Talk', { loop: true }));
  assert.equal(b.moveName, 'Talk');
});

test('the bundle arriving after the model (the crowd loads it later) still lends the moves', () => {
  const b = body({}, life(), false);
  assert.equal(b.hasMove('Talk'), true);
  assert.equal(b.hasMove('Climb'), true);
});

test('a body keeps its own moves: only the missing ones are borrowed', () => {
  const b = body({ Talk: 3, Climb: 2.9 }, life());
  assert.equal(b.borrowed('Talk'), false);
  assert.equal(b.moveDuration('Talk'), 3);
  assert.equal(b.borrowed('Climb'), false);
  assert.equal(b.borrowed('Wave'), true);
});

test('no bundle, or a skeleton it does not fit, and nothing is borrowed', () => {
  assert.equal(body({}).hasMove('Talk'), false);
  const misfit = life();
  for (const c of misfit.values()) c.userData.rig = { Bip01_Spine: [12.03, -0.16, 0] }; // the dummy has no Bip01 bones
  assert.equal(body({}, misfit).hasMove('Talk'), false);
});

test('the borrowed climb follows the bake’s own path: on the ground at first, up on the ledge by the end', () => {
  assert.deepEqual(climbUpPath(0), { forward: 0, up: 0 });
  assert.deepEqual(climbUpPath(CLIMB_UP.duration), { forward: 1, up: 1 });
  let prev = { forward: 0, up: 0 };
  for (let t = 0; t <= CLIMB_UP.duration; t += 0.05) {
    const k = climbUpPath(t);
    assert.ok(k.up >= prev.up - 1e-9 && k.forward >= prev.forward - 1e-9, `never back down or back (t ${t.toFixed(2)})`);
    prev = k;
  }
  const half = climbUpPath(1.0).up;
  assert.ok(half > 0.2 && half < 0.8, 'hanging on the wall half way up at 1 s');
  assert.ok(climbUpPath(1.6).forward < 0.2, 'up before over: little forward till the pull-up is done');
});

test('the real life bundle: every clip the game names, and the Rocketbox rig', async () => {
  const buf = readFileSync(new URL('../public/models/anim/mixamo-life.glb', import.meta.url));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  const gltf = await new Promise<{ animations: THREE.AnimationClip[] }>((ok, fail) => createGLTFLoader().parse(ab, '', ok, fail));
  assert.deepEqual(gltf.animations.map((c) => c.name), [...LIFE_GESTURE_ORDER]);
  const shifted = new Set<ArrayLike<number>>();
  const clips = new Map(gltf.animations.map((c) => [c.name, trimGestureTracks(startAtZero(c, shifted))]));
  for (const [move, b] of Object.entries(BORROWED_MOVES)) {
    const c = clips.get(b!.clip);
    assert.ok(c, `${move} borrows ${b!.clip}`);
    assert.ok((b!.to ?? c.duration) <= c.duration + 1e-3, `${move}: its cut is inside the clip`);
  }
  const ref = gltf.animations[0].userData.rig;
  const avatar = readFileSync(new URL('../public/models/male_adult_12.glb', import.meta.url));
  const json = JSON.parse(avatar.subarray(20, 20 + avatar.readUInt32LE(12)).toString('utf8'));
  const root = new THREE.Group();
  for (const n of json.nodes as { name?: string; translation?: number[] }[]) {
    const bone = new THREE.Bone();
    bone.name = THREE.PropertyBinding.sanitizeNodeName(n.name ?? '');
    bone.position.fromArray(n.translation ?? [0, 0, 0]);
    root.add(bone);
  }
  assert.equal(gestureRigFits(ref, root), true);
});

test('a jump stays a jump: the body keeps upright from the push off to the landing', async () => {
  // Mixamo's "Jumping" is a vault, a hand down and the body swung over it on its side: 67° over, in mid-air.
  const buf = readFileSync(new URL('../public/models/anim/mixamo-life.glb', import.meta.url));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  const gltf = await new Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] }>((ok, fail) => createGLTFLoader().parse(ab, '', ok, fail));
  const shifted = new Set<ArrayLike<number>>();
  const bone = (name: string) => gltf.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name))!;
  const [head, pelvis] = [new THREE.Vector3(), new THREE.Vector3()];
  for (const move of ['JumpUp', 'Fall', 'Land'] as const) {
    const b = BORROWED_MOVES[move]!;
    const src = startAtZero(gltf.animations.find((c) => c.name === b.clip)!, shifted);
    const cut = cutClip(src, b.from ?? 0, b.to ?? src.duration, move);
    const mixer = new THREE.AnimationMixer(gltf.scene);
    mixer.clipAction(cut).play();
    for (let t = 0; t < cut.duration; t += 0.05) {
      mixer.setTime(t);
      gltf.scene.updateMatrixWorld(true);
      bone('Bip01 Head').getWorldPosition(head).sub(bone('Bip01 Pelvis').getWorldPosition(pelvis)).normalize();
      const side = THREE.MathUtils.radToDeg(Math.asin(Math.abs(head.x)));
      assert.ok(side < 25, `${move} at ${t.toFixed(2)} s: ${side.toFixed(0)}° over to the side`);
      assert.ok(head.y > 0.65, `${move} at ${t.toFixed(2)} s: bent nearly flat (${head.y.toFixed(2)})`);
    }
    mixer.stopAllAction();
  }
});
