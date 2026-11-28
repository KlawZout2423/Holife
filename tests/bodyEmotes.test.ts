// Emotes acted out by a body (bodyEmotes.ts): which clip plays on which avatar, when it doesn't, how the townspeople
// answer, and that the clip lengths the crowd waits for are the baked bundle's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type * as THREE from 'three';
import { CROWD_REACTIONS, GESTURE_SECONDS, performEmote, type Performer } from '../src/bodyEmotes.ts';
import { GESTURE_ORDER, startAtZero, type Gesture } from '../src/character.ts';
import { EMOTE_IDS, EMOTES } from '../src/network/socialProtocol.ts';

/** A body that records what it was asked to play; `moves` are the clips its own model carries. */
function fakeBody(moves: string[] = []): Performer & { played: string[]; opts: unknown[] } {
  const played: string[] = [];
  const opts: unknown[] = [];
  return {
    seated: false,
    scripted: false,
    played,
    opts,
    playGesture(name: Gesture, o?: { hold?: boolean }) {
      played.push(`gesture:${name}`);
      opts.push(o);
      return true;
    },
    playMove(name: string, o?: { hold?: boolean }) {
      if (!moves.includes(name)) return false;
      played.push(`move:${name}`);
      opts.push(o);
      return true;
    },
  };
}

test('a body emote plays its baked Mixamo clip on a Rocketbox body', () => {
  const body = fakeBody();
  assert.equal(performEmote(body, 'dance'), 'gesture');
  assert.deepEqual(body.played, ['gesture:Bboy']);
});

test("an avatar's own clip wins over the Mixamo one (the custom wave and dance)", () => {
  const body = fakeBody(['Wave', 'Dance']);
  assert.equal(performEmote(body, 'wave'), 'move');
  assert.equal(performEmote(body, 'dance'), 'move');
  assert.deepEqual(body.played, ['move:Wave', 'move:Dance']);
});

test('without its own clip, a wave stays a bubble: there is no Mixamo wave', () => {
  const body = fakeBody();
  assert.equal(performEmote(body, 'wave'), null);
  assert.deepEqual(body.played, []);
});

test('a body without playMove (no clips of its own) still takes the Mixamo clip', () => {
  const body = fakeBody();
  delete (body as Partial<Performer>).playMove;
  assert.equal(performEmote(body, 'box'), 'gesture');
  assert.deepEqual(body.played, ['gesture:Boxing']);
});

test('play dead holds the last pose', () => {
  const body = fakeBody();
  performEmote(body, 'dead');
  assert.deepEqual(body.played, ['gesture:Dying']);
  assert.deepEqual(body.opts, [{ hold: true }]);
});

test('nobody dances sitting down or riding: seated or scripted, the emote is only a bubble', () => {
  for (const flag of ['seated', 'scripted'] as const) {
    const body = fakeBody(['Dance']);
    body[flag] = true;
    assert.equal(performEmote(body, 'dance'), null, flag);
    assert.deepEqual(body.played, [], flag);
  }
});

test('a gesture the body turns down (one already playing, or a rig it does not fit) reports nothing played', () => {
  const body = fakeBody();
  body.playGesture = () => false;
  assert.equal(performEmote(body, 'taunt'), null);
});

test('the townspeople answer only body emotes, with clips the bundle has, and the nearest always answers', () => {
  for (const [id, r] of Object.entries(CROWD_REACTIONS)) {
    assert.ok((EMOTE_IDS as readonly string[]).includes(id), id);
    assert.ok(EMOTES[id as keyof typeof EMOTES].gesture, `${id} is a body emote`);
    assert.ok((GESTURE_ORDER as readonly string[]).includes(r!.gesture), `${id}: ${r!.gesture}`);
    assert.ok(r!.most >= 1 && r!.range > 0 && r!.chance > 0 && r!.chance <= 1, id);
  }
  assert.equal(CROWD_REACTIONS.dance?.gesture, 'Bboy', 'dance with you');
  assert.equal(CROWD_REACTIONS.dead?.gesture, 'BackStep', 'step back from somebody dropping dead');
  assert.equal(CROWD_REACTIONS.taunt, undefined, 'ordinary people do not copy the alert/taunt pose');
  assert.equal(CROWD_REACTIONS.box, undefined, 'nor shadowbox back');
});

test('the clip lengths the crowd waits for are the baked bundle’s own', async () => {
  const buf = readFileSync(new URL('../public/models/anim/mixamo-extra.glb', import.meta.url));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  const gltf = await new Promise<{ animations: THREE.AnimationClip[] }>((ok, fail) => new GLTFLoader().parse(ab, '', ok, fail));
  // As loadGestures has them: moved to start at 0.
  const shifted = new Set<ArrayLike<number>>();
  const lengths = new Map(gltf.animations.map((c) => [c.name, startAtZero(c, shifted).duration]));
  for (const g of GESTURE_ORDER) {
    const d = lengths.get(g)!;
    assert.ok(Math.abs(GESTURE_SECONDS[g] - d) < 0.02, `${g}: ${GESTURE_SECONDS[g]} vs ${d.toFixed(3)}`);
  }
});
