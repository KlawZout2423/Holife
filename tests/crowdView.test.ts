// View-side pose handling: a body returning from being hidden resumes its walk, and a replacement gesture fades.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CrowdView, liftOf } from '../src/crowdView.ts';
import { GESTURE_FADE } from '../src/character.ts';

type Agent = Parameters<CrowdView['update']>[1][number];

/** A CrowdView with no asset loads: only the update loop and slot bookkeeping are under test. */
function viewWithOneBody() {
  const view = Object.create(CrowdView.prototype) as CrowdView;
  const priv = view as unknown as Record<string, any>;
  priv.scene = new THREE.Scene();
  priv.assets = [];
  priv.slots = new Map<number, any>();
  priv.pool = new Map<number, any>();
  priv.frustum = new THREE.Frustum();
  priv.m = new THREE.Matrix4();
  priv.sphere = new THREE.Sphere(new THREE.Vector3(), 1.2);
  priv.rand = () => 0.5;
  priv.frame = 0;
  priv.gestures = null;
  priv.drawn = 0;
  priv.ground = null;

  const calls = { settle: 0, resync: 0, play: [] as string[], stop: [] as number[], move: [] as string[], moveStop: [] as number[] };
  let playOnce = false;
  const body = {
    seated: false,
    scripted: false,
    floorY: null as number | null,
    groundAt: null as ((x: number, z: number) => number) | null,
    ceilingAt: null as ((x: number, z: number) => number | null) | null,
    settleNow() { calls.settle++; },
    resync() { calls.resync++; },
    playGesture(name: string) {
      calls.play.push(name);
      if (!playOnce) { playOnce = true; return false; } // another clip still owns the pose
      return true;
    },
    stopGesture(fade: number) { calls.stop.push(fade); },
    playMove(name: string) { calls.move.push(name); return true; },
    stopMove(fade: number) { calls.moveStop.push(fade); },
    update() {},
  };
  const group = new THREE.Group();
  const slot = {
    group, body, pending: 1, lift: 0, aboard: null, groundAt: (_x: number, _z: number) => 0,
    acts: 1, pendingGesture: null as string | null, gestureWait: 0, actingMove: null as string | null,
    props: new THREE.Group(),
  };
  priv.slots.set(1, slot);

  const agent = {
    id: 1, model: 0, look: null, x: 0, y: 0, z: -2, yaw: 0,
    seated: false, scripted: false, seat: null, role: 'student', kit: undefined,
    acts: 1, act: null, still: 0,
    seatYaw: 0, seatOffset: 0, state: 'walk', held: false,
  } as unknown as Agent;
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
  camera.position.set(0, 0, 0);
  camera.lookAt(0, 0, -1);
  camera.updateMatrixWorld();
  return { view, priv, slot, calls, agent, camera };
}

test('a footballer carries only a ball: the rigid sling bar is gone', () => {
  const src = readFileSync(new URL('../src/crowdView.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /SLING_GEO|SLING_MAT/, 'no footballer-only sling geometry or material remains');
  assert.match(src, /BALL_GEO/, 'the ball geometry stays');
  assert.match(src, /props\.add\(ball\)/, 'only the ball is added to the prop group');
});

test('a body back in view resyncs bookkeeping instead of snapping to an idle pose', () => {
  const { view, slot, calls, agent, camera } = viewWithOneBody();
  view.update(1 / 60, [agent], camera);
  assert.equal(calls.resync, 1, 'resync on re-entry');
  assert.equal(calls.settle, 0, 'no destructive settleNow');
  assert.equal(slot.group.visible, true, 'the body is in frame');
});

test('a replacement gesture fades the old one out and retries after the fade', () => {
  const { view, slot, calls, agent, camera } = viewWithOneBody();
  slot.pending = 0;
  const acting = { ...agent, acts: 2, act: 'Taunt', still: 1 } as unknown as Agent;
  view.update(1 / 60, [acting], camera);
  assert.deepEqual(calls.stop, [GESTURE_FADE], 'old clip fades instead of stopping at weight 1');
  assert.equal(slot.pendingGesture, 'Taunt', 'new clip is pending');
  assert.ok(slot.gestureWait > 0, 'wait for the fade');
  view.update(GESTURE_FADE + 0.01, [acting], camera);
  assert.deepEqual(calls.play, ['Taunt', 'Taunt'], 'retried after the fade');
  assert.equal(slot.pendingGesture, null, 'pending cleared');
});

test('talking plays the model’s own Talk move and hands the pose back when the line is done', () => {
  const { view, slot, calls, agent, camera } = viewWithOneBody();
  slot.pending = 0;
  const talking = { ...agent, acts: 2, act: 'Talk', still: 1 } as unknown as Agent;
  view.update(1 / 60, [talking], camera);
  assert.deepEqual(calls.move, ['Talk'], 'Talk is a model move, not a baked crowd gesture');
  assert.equal(slot.actingMove, 'Talk');
  view.update(1.1, [{ ...talking, still: 0 }] as unknown as Agent[], camera);
  assert.deepEqual(calls.moveStop, [GESTURE_FADE], 'the move fades back when the cue ends');
  assert.equal(slot.actingMove, null);
});

test('whoever stands has their feet on the ground drawn under them: a walker on the road, a keeper on the shop floor', () => {
  const ground = (x: number) => (x < 0 ? 0.3 : 0.06); // a shop's floor, and tarmac
  const who = (x: number, y: number, seated = false, scripted = false) => ({ x, y, z: 0, seated, scripted });
  const feet = (a: ReturnType<typeof who>) => a.y + liftOf(a, ground);
  assert.ok(Math.abs(feet(who(5, 0)) - 0.06) < 1e-9, 'a walker, kept at y = 0');
  assert.ok(Math.abs(feet(who(-5, 0.3)) - 0.3) < 1e-9, `a keeper, kept at the floor's height, is drawn at ${feet(who(-5, 0.3))}`);
  assert.ok(Math.abs(feet(who(5, 0.3)) - 0.06) < 1e-9, 'the keeper on the way home');
  assert.equal(feet(who(-5, 0.45, true, true)), 0.45, 'on a seat: the height of the seat');
  assert.equal(feet(who(-5, 0.2, false, true)), 0.2, 'stepping into a keke');
  assert.equal(liftOf(who(-5, 0), null), 0);
});
