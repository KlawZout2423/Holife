// The baked Mixamo gestures in play (character.ts): only the tracks that fit any Rocketbox body are kept, a body whose
// skeleton they don't fit never plays them, a held pose stays till the body moves, and walking off ends a gesture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  CharacterBody, GESTURE_FADE, GESTURE_ORDER, GESTURE_YIELD, STRIDE, VEHICLE_GESTURE_ORDER, gestureRigFits,
  startAtZero, trimGestureTracks, type CharacterAsset, type Gesture,
} from '../src/character.ts';

const track = (name: string, values: number[], times = [0, 1]) =>
  name.endsWith('.quaternion') ? new THREE.QuaternionKeyframeTrack(name, times, values) : new THREE.VectorKeyframeTrack(name, times, values);

test('a gesture keeps its rotations and the pelvis travel, and drops the bundle avatar’s bone lengths', () => {
  const clip = new THREE.AnimationClip('Bboy', 1, [
    track('Bip01.position', [0, 0.895, 0, 0, 0.895, 0]),
    track('Bip01_Pelvis.position', [0, -5, 0, 0, 3, 0]),
    track('Bip01_L_Calf.position', [39.9, 0, 0, 39.9, 0, 0]),
    track('Bip01_L_Calf.quaternion', [0, 0, 0, 1, 0, 0, 0.38, 0.92]),
    track('Bip01_L_Calf.scale', [1, 1, 1, 1, 1, 1]),
  ]);
  trimGestureTracks(clip);
  assert.deepEqual(clip.tracks.map((t) => t.name).sort(), ['Bip01_L_Calf.quaternion', 'Bip01_Pelvis.position']);
  const rig = clip.userData.rig as Record<string, number[]>;
  assert.deepEqual(rig.Bip01_L_Calf.map((v) => +v.toFixed(3)), [39.9, 0, 0], 'the rig it was baked on is remembered');
});

/** A model with the three bones the rig check looks at, offset as `off` says (Rocketbox: along +x; Mixamo: +y). */
function rig(off: Record<string, [number, number, number]>): THREE.Object3D {
  const root = new THREE.Group();
  for (const [name, p] of Object.entries(off)) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(...p);
    root.add(b);
  }
  return root;
}
const BAKED = { Bip01_Spine: [12.03, -0.16, 0], Bip01_L_Calf: [39.9, 0, 0], Bip01_L_UpperArm: [14.11, 0, 0] };

test('the gestures fit every Rocketbox body, men’s and women’s, and no other skeleton', () => {
  const man = rig({ Bip01_Spine: [12.03, -0.16, 0], Bip01_L_Calf: [39.9, 0, 0], Bip01_L_UpperArm: [14.11, 0, 0] });
  const woman = rig({ Bip01_Spine: [12.03, -0.16, 0], Bip01_L_Calf: [42.6, 0, 0], Bip01_L_UpperArm: [9.84, 0, 0] });
  const mixamo = rig({ Bip01_Spine: [0, 0.09, -0.003], Bip01_L_Calf: [0, 0.445, 0], Bip01_L_UpperArm: [0, 0.12, 0] });
  const other = rig({ spine: [0, 0.1, 0] });
  assert.equal(gestureRigFits(BAKED, man), true);
  assert.equal(gestureRigFits(BAKED, woman), true, 'longer legs, shorter shoulders: same skeleton');
  assert.equal(gestureRigFits(BAKED, mixamo), false, 'Bip01 names, Mixamo bone axes');
  assert.equal(gestureRigFits(BAKED, other), false, 'no Bip01 bones at all (the custom player)');
  assert.equal(gestureRigFits(undefined, other), true, 'a clip that names no rig plays anywhere');
});

test('the real bundle, trimmed: one pelvis track and the rotations per clip, and its rig fits the avatars', async () => {
  const load = async (path: string) => {
    const buf = readFileSync(new URL(path, import.meta.url));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    return new Promise<{ animations: THREE.AnimationClip[] }>((ok, fail) => new GLTFLoader().parse(ab, '', ok, fail));
  };
  const bundle = await load('../public/models/anim/mixamo-extra.glb');
  const shifted = new Set<ArrayLike<number>>();
  for (const clip of bundle.animations) {
    trimGestureTracks(startAtZero(clip, shifted));
    const kinds = clip.tracks.map((t) => t.name.split('.').pop());
    assert.equal(kinds.filter((k) => k === 'position').length, 1, clip.name);
    assert.equal(kinds.filter((k) => k === 'scale').length, 0, clip.name);
    assert.ok(kinds.filter((k) => k === 'quaternion').length >= 50, clip.name);
  }
  const ref = bundle.animations[0].userData.rig;
  assert.ok(ref && Object.keys(ref).length === 3, 'the bundle names its rig');
  for (const m of ['male_adult_12', 'male_adult_04', 'female_adult_08', 'business_female_01', 'mixamo_ch26', 'mixamo_ch01']) {
    assert.equal(gestureRigFits(ref, skeletonOf(`../public/models/${m}.glb`)), !m.startsWith('mixamo'), m);
  }
});

test('the 27–28 vehicle bundle: six named clips, the right lengths, and the same Rocketbox rig', async () => {
  const load = async (path: string) => {
    const buf = readFileSync(new URL(path, import.meta.url));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    return new Promise<{ animations: THREE.AnimationClip[] }>((ok, fail) => new GLTFLoader().parse(ab, '', ok, fail));
  };
  const bundle = await load('../public/models/anim/mixamo-drive.glb');
  assert.deepEqual(bundle.animations.map((c) => c.name).sort(), [...VEHICLE_GESTURE_ORDER].sort());
  // Frame ranges at 30 FPS from tools/mixamo/bake_vehicle_anims.py's REPORT, including both endpoints.
  const seconds: Record<string, number> = {
    // Entering and leaving are retimed in Blender to the 1.1 s car slide; the other four keep their baked lengths.
    'Entering Car': 1.1, 'Exiting Car': 1.1, Driving: 5.0333, 'Honking Horn': 3.3667,
    'Sleeping Idle': 17.6333, 'Laying Sleeping': 1.7333,
  };
  const shifted = new Set<ArrayLike<number>>();
  for (const clip of bundle.animations) {
    assert.ok(Math.abs(clip.duration - seconds[clip.name]) < 0.02, `${clip.name}: ${clip.duration}`);
    trimGestureTracks(startAtZero(clip, shifted));
    const kinds = clip.tracks.map((t) => t.name.split('.').pop());
    assert.equal(kinds.filter((k) => k === 'position').length, 1, clip.name);
    assert.equal(kinds.filter((k) => k === 'scale').length, 0, clip.name);
    assert.ok(kinds.filter((k) => k === 'quaternion').length >= 50, clip.name);
  }
  const ref = bundle.animations[0].userData.rig;
  assert.ok(ref && Object.keys(ref).length === 3, 'the bundle names its rig');
  for (const m of ['male_adult_12', 'male_adult_04', 'female_adult_08', 'business_female_01', 'mixamo_ch26', 'mixamo_ch01']) {
    assert.equal(gestureRigFits(ref, skeletonOf(`../public/models/${m}.glb`)), !m.startsWith('mixamo'), m);
  }
});

/**
 * Just the bones of an avatar GLB, named and placed as GLTFLoader would (GLTFLoader can't load its textures in Node).
 * Flat: the rig check only reads each bone's offset from its parent.
 */
function skeletonOf(path: string): THREE.Object3D {
  const data = readFileSync(new URL(path, import.meta.url));
  const size = data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, 20 + size).toString('utf8')) as { nodes: { name?: string; translation?: number[] }[] };
  const root = new THREE.Group();
  for (const n of json.nodes) {
    const b = new THREE.Bone();
    b.name = THREE.PropertyBinding.sanitizeNodeName(n.name ?? '');
    b.position.fromArray(n.translation ?? [0, 0, 0]);
    root.add(b);
  }
  return root;
}

/** A body on a real (dummy) node, its root kept so a test can walk it. */
function body(duration = 2): { body: CharacterBody; root: THREE.Group; priv: { active: unknown; gestures: Map<string, THREE.AnimationAction> } } {
  const template = new THREE.Group();
  const dummy = new THREE.Object3D();
  dummy.name = 'Dummy';
  template.add(dummy);
  const clip = (name: string, d: number) => new THREE.AnimationClip(name, d, [new THREE.VectorKeyframeTrack('Dummy.position', [0, d], [0, 0, 0, 1, 1, 1])]);
  const asset: CharacterAsset = {
    template,
    clips: new Map([['Idle', clip('Idle', 1)], ['Walk', clip('Walk', 1)], ['Run', clip('Run', 1)], ['Sprint', clip('Sprint', 1)], ['Sit', clip('Sit', 1)]]),
    footfall: { Walk: 0, Run: 0, Sprint: 0 },
    sitHips: new THREE.Vector3(),
    stride: STRIDE,
  };
  const root = new THREE.Group();
  const b = new CharacterBody(root);
  b.setGestures(new Map<Gesture, THREE.AnimationClip>(GESTURE_ORDER.map((g) => [g, clip(g, duration)])));
  b.attach(asset);
  return { body: b, root, priv: b as unknown as { active: unknown; gestures: Map<string, THREE.AnimationAction> } };
}

test('a body only makes the action for a gesture when it first plays one', () => {
  const { body: b, priv } = body();
  assert.equal(priv.gestures.size, 0, 'eleven clips, none made yet');
  assert.ok(b.playGesture('Taunt'));
  assert.deepEqual([...priv.gestures.keys()], ['Taunt']);
});

test('a body whose skeleton a gesture does not fit never plays it', () => {
  const { body: b } = body();
  const clips = new Map<Gesture, THREE.AnimationClip>([['Bboy', new THREE.AnimationClip('Bboy', 1, [])]]);
  clips.get('Bboy')!.userData.rig = BAKED; // the dummy body has none of these bones
  b.setGestures(clips);
  assert.equal(b.playGesture('Bboy'), false);
});

test('a held pose (playing dead) stays after the clip ends, till the body moves, then hands back', () => {
  const { body: b, root, priv } = body(1);
  assert.ok(b.playGesture('Dying', { hold: true }));
  for (let i = 0; i < 90; i++) b.update(1 / 60); // 1.5 s: past its 1 s end
  assert.ok(priv.active, 'still down');
  assert.ok(priv.gestures.get('Dying')!.weight > 0.99);
  for (let i = 0; i < 60; i++) {
    root.position.x += 1.25 / 60; // walking off
    b.update(1 / 60);
  }
  assert.equal(priv.active, null, 'up and walking');
});

test('getting out takes over from a gesture that is still fading out', () => {
  const { body: b, priv } = body(3);
  b.setGestures(new Map<Gesture, THREE.AnimationClip>([
    ['Driving', new THREE.AnimationClip('Driving', 3, [new THREE.VectorKeyframeTrack('Dummy.position', [0, 3], [0, 0, 0, 1, 1, 1])])],
    ['Exiting Car', new THREE.AnimationClip('Exiting Car', 1, [new THREE.VectorKeyframeTrack('Dummy.position', [0, 1], [0, 0, 0, 1, 1, 1])])],
  ]));
  assert.ok(b.playGesture('Driving', { hold: true }), 'the wheel pose starts held');
  b.update(1 / 60);
  b.stopGesture(GESTURE_FADE);
  assert.ok((priv.active as { out: unknown } | null)?.out, 'the wheel pose is still fading');
  const carried = priv.gestures.get('Driving')!.weight;
  assert.ok(b.playGesture('Exiting Car'), 'the exit clip must not be refused during that fade');
  assert.equal((priv.active as { name: string } | null)?.name, 'Exiting Car', 'and it becomes the active pose');
  assert.ok(
    priv.gestures.get('Exiting Car')!.weight >= carried - 1e-6,
    `the exit pose starts at the fading wheel pose's weight (${carried.toFixed(3)}), not zero`,
  );
});

test('walking off part-way through a gesture ends it with a fade, not a snap', () => {
  const { body: b, root, priv } = body(3);
  assert.ok(b.playGesture('Bboy'));
  for (let i = 0; i < 30; i++) b.update(1 / 60);
  const weights: number[] = [];
  for (let i = 0; i < 40; i++) {
    root.position.x += 3.2 / 60;
    b.update(1 / 60);
    if (priv.active) weights.push(priv.gestures.get('Bboy')!.weight);
  }
  assert.equal(priv.active, null, 'over long before its 3 s');
  assert.ok(weights.some((w) => w > 0.2 && w < 0.95), `faded: ${weights.map((w) => w.toFixed(2)).join(' ')}`);
  assert.ok(GESTURE_YIELD.speed > 0.3 && GESTURE_YIELD.after >= GESTURE_FADE);
});

test('a held pose can give way to another gesture; one still playing cannot', () => {
  const { body: b } = body(1);
  assert.ok(b.playGesture('Dying', { hold: true }));
  assert.equal(b.playGesture('Bboy'), false, 'not while it is still playing');
  for (let i = 0; i < 90; i++) b.update(1 / 60);
  assert.equal(b.playGesture('Bboy'), true, 'held after its end: a new one takes over');
});

test('stopping with a fade takes the gesture down over the fade', () => {
  const { body: b, priv } = body();
  assert.ok(b.playGesture('Taunt'));
  for (let i = 0; i < 30; i++) b.update(1 / 60);
  b.stopGesture(GESTURE_FADE);
  b.update(GESTURE_FADE / 3);
  const w = priv.gestures.get('Taunt')!.weight;
  assert.ok(priv.active && w > 0.3 && w < 0.9, `part-way down: ${w.toFixed(2)}`);
  b.update(GESTURE_FADE);
  assert.equal(priv.active, null);
});
