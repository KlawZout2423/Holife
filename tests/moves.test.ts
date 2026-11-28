// The moves a model carries in its own GLB (the 'fly' student: Wave, Talk, Handshake, Dance, JumpUp, Fall, Land,
// Climb): how they take the pose over from walking and standing, hand it back, and crossfade into each other; and the
// spring that swings his tee's hem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CharacterBody, MOVES, MOVE_FADE, STRIDE, springStep, type CharacterAsset } from '../src/character.ts';

/** A body with the five core clips and the given moves, all driving a real (dummy) node in the mixer. */
function movingBody(moves: [string, number][]): { body: CharacterBody; core: Map<string, THREE.AnimationAction>; moved: Map<string, THREE.AnimationAction> } {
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
    moves: new Map(moves.map(([n, d]) => [n as (typeof MOVES)[number], clip(n, d)])),
    footfall: { Walk: 0, Run: 0, Sprint: 0 },
    sitHips: new THREE.Vector3(),
    stride: STRIDE,
  };
  const body = new CharacterBody(new THREE.Group());
  body.attach(asset);
  const priv = body as unknown as { actions: Map<string, THREE.AnimationAction>; moveActions: Map<string, THREE.AnimationAction> };
  return { body, core: priv.actions, moved: priv.moveActions };
}

const run = (body: CharacterBody, seconds: number, dt = 1 / 60) => {
  for (let t = 0; t < seconds - 1e-9; t += dt) body.update(dt);
};
const coreWeight = (core: Map<string, THREE.AnimationAction>) => [...core.values()].reduce((s, a) => s + a.weight, 0);

test('the fly student\'s moves, by the names his GLB has them', () => {
  assert.deepEqual([...MOVES], ['Wave', 'Talk', 'Handshake', 'Dance', 'JumpUp', 'Fall', 'Land', 'Climb']);
});

test('a body whose model has no moves plays none of them, and goes on standing', () => {
  const { body, core } = movingBody([]);
  assert.equal(body.hasMove('Wave'), false);
  assert.equal(body.playMove('Wave'), false);
  assert.equal(body.moveName, null);
  run(body, 0.5);
  assert.ok(Math.abs(core.get('Idle')!.weight - 1) < 1e-9);
});

test('a one-shot move takes the whole pose over, then hands it back to standing', () => {
  const { body, core, moved } = movingBody([['Wave', 1]]);
  assert.equal(body.hasMove('Wave'), true);
  assert.equal(body.playMove('Wave'), true);
  assert.equal(body.moveName, 'Wave');
  run(body, MOVE_FADE + 0.05);
  assert.ok(Math.abs(moved.get('Wave')!.weight - 1) < 1e-9, `wave at ${moved.get('Wave')!.weight}`);
  assert.ok(coreWeight(core) < 1e-9, 'walking and standing are out of it');
  run(body, 1);
  assert.equal(body.moveName, null, 'played out: the body is given back');
  run(body, MOVE_FADE + 0.05);
  assert.ok(moved.get('Wave')!.weight < 1e-9);
  assert.ok(Math.abs(core.get('Idle')!.weight - 1) < 1e-9);
});

test('a looped move goes on until stopped, then fades back', () => {
  const { body, core, moved } = movingBody([['Talk', 0.5]]);
  body.playMove('Talk', { loop: true });
  run(body, 3);
  assert.equal(body.moveName, 'Talk', 'still talking after six times round');
  assert.ok(Math.abs(moved.get('Talk')!.weight - 1) < 1e-9);
  body.stopMove();
  assert.equal(body.moveName, null);
  run(body, MOVE_FADE / 2);
  const half = moved.get('Talk')!.weight;
  assert.ok(half > 0.2 && half < 0.8, `fading: ${half}`);
  run(body, MOVE_FADE);
  assert.ok(moved.get('Talk')!.weight < 1e-9);
  assert.ok(Math.abs(coreWeight(core) - 1) < 1e-9);
});

test('a held move stays on its last frame until the next move', () => {
  const { body, moved } = movingBody([['Fall', 0.6], ['Land', 0.7]]);
  body.playMove('Fall', { hold: true });
  run(body, 2);
  assert.equal(body.moveName, 'Fall');
  assert.equal(body.moveProgress, 1, 'at its end, and held there');
  assert.ok(Math.abs(moved.get('Fall')!.weight - 1) < 1e-9);
  body.playMove('Land');
  assert.equal(body.moveName, 'Land');
});

test('one move crossfades into the next: together they always hold the whole pose', () => {
  const { body, core, moved } = movingBody([['JumpUp', 0.4], ['Fall', 0.6]]);
  body.playMove('JumpUp', { hold: true, speed: 1.6 });
  run(body, 0.3);
  body.playMove('Fall', { hold: true, fade: 0.1 });
  for (let i = 0; i < 12; i++) {
    body.update(1 / 60);
    const sum = moved.get('JumpUp')!.weight + moved.get('Fall')!.weight;
    assert.ok(Math.abs(sum - 1) < 1e-9, `frame ${i}: moves sum to ${sum}`);
    assert.ok(coreWeight(core) < 1e-9, `frame ${i}: core clips back at ${coreWeight(core)}`);
  }
  assert.ok(moved.get('JumpUp')!.weight < 1e-9, 'the crouch is gone');
});

test('a move plays faster when asked, and from part way in', () => {
  const { body, moved } = movingBody([['JumpUp', 0.4]]);
  body.playMove('JumpUp', { hold: true, speed: 2, from: 0.5 });
  run(body, 0.05);
  const t = moved.get('JumpUp')!.time;
  assert.ok(Math.abs(t - (0.2 + 0.1)) < 0.02, `clip time ${t}`);
});

test('the fly student is a body to choose, in the character creator too, with his own strides', async () => {
  const { AVATAR_OPTIONS } = await import('../src/network/identity.ts');
  const { CREATOR_AVATARS } = await import('../src/onboarding.ts');
  const i = AVATAR_OPTIONS.findIndex((a) => a.id === 'fly');
  assert.equal(i, 12, 'added at the end: the index is what is saved and sent to the other players');
  assert.equal(AVATAR_OPTIONS[i].url, 'models/fly_male_01.glb');
  assert.deepEqual(AVATAR_OPTIONS[i].stride, { Walk: 1.563, Run: 2.487, Sprint: 4.126 });
  assert.ok(CREATOR_AVATARS.includes(i));
});

test('the hem spring settles where it is pushed, and swings past and back when let go', () => {
  const s = { x: 0, v: 0 };
  for (let i = 0; i < 240; i++) springStep(s, 0.3, 1 / 60);
  assert.ok(Math.abs(s.x - 0.3) < 1e-3, `settled at ${s.x}`);
  let crossed = false;
  let peak = 0;
  for (let i = 0; i < 240; i++) {
    springStep(s, 0, 1 / 60);
    if (s.x < 0) crossed = true;
    if (crossed) peak = Math.max(peak, Math.abs(s.x));
  }
  assert.ok(crossed, 'cloth swings past where it hangs');
  assert.ok(peak < 0.3 * 0.5, `and less far each time (${peak})`);
  assert.ok(Math.abs(s.x) < 1e-3, 'then hangs still');
  const big = { x: 0, v: 0 };
  springStep(big, 0.3, 0.5); // a long frame (a hitch) must not blow it up
  assert.ok(Number.isFinite(big.x) && Math.abs(big.x) <= 0.6, `long frame: ${big.x}`);
});
