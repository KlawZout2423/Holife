// Jumping, falling off edges and climbing up onto things (jump.ts, player.ts): heights from the colliders' tops,
// a jump that lasts as long as the Fall clip, and the climb's path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  GRAVITY, FLIGHT, JUMP_SPEED, STEP_UP, AIR_CLEAR, CLIMB, CLIMB_IN, CLIMB_RATE,
  floorUnder, blocking, ledgeAhead, climbPath,
} from '../src/jump.ts';
import { collidersFromScene } from '../src/colliders.ts';
import { PlayerController } from '../src/player.ts';
import { CharacterBody, STRIDE, MOVES, type CharacterAsset } from '../src/character.ts';
import { Walls } from '../src/walls.ts';
import type { WorldInfo } from '../src/world.ts';
import type { Rect } from '../src/collision.ts';

const box = (minX: number, maxX: number, minZ: number, maxZ: number, top?: number): Rect => ({ minX, maxX, minZ, maxZ, top });

test('a jump is in the air as long as the Fall clip lasts, and rises about half a metre', () => {
  assert.ok(Math.abs((2 * JUMP_SPEED) / GRAVITY - FLIGHT) < 1e-9);
  const apex = JUMP_SPEED ** 2 / (2 * GRAVITY);
  assert.ok(apex > 0.45 && apex < 0.55, `apex ${apex.toFixed(3)} m`);
});

test('colliders keep the height of the top of what they were made from', () => {
  const scene = new THREE.Scene();
  const table = new THREE.Mesh(new THREE.BoxGeometry(2, 0.75, 1), new THREE.MeshBasicMaterial());
  table.position.set(3, 0.375, -4);
  table.userData.solid = true;
  scene.add(table);
  const [r] = collidersFromScene(scene);
  assert.ok(Math.abs(r.top! - 0.75) < 1e-9, `top ${r.top}`);
  assert.ok(Math.abs(r.minX - 2) < 1e-9 && Math.abs(r.maxZ + 3.5) < 1e-9);
});

test('the floor under the feet is the highest top he can stand on, never one more than a step above', () => {
  const rects = [box(0, 2, 0, 1, 0.3), box(0, 2, 0, 1, 0.75), box(5, 6, 5, 6, 3), box(8, 9, 8, 9)];
  assert.equal(floorUnder(1, 0.5, 0, rects, 0), 0.3, 'up onto the kerb, not the table');
  assert.equal(floorUnder(1, 0.5, 0.75, rects, 0), 0.75, 'on the table');
  assert.equal(floorUnder(1, 0.5, 0.74, rects, 0, AIR_CLEAR), 0.75, 'coming down onto the table');
  assert.equal(floorUnder(20, 20, 0, rects, 0.04), 0.04, 'nothing there: the ground');
  assert.equal(floorUnder(5.5, 5.5, 0, rects, 0), 0, 'a building is no floor from below');
  assert.equal(floorUnder(8.5, 8.5, 0, rects, 0), 0, 'nor is a box of unknown height');
});

test('what blocks him depends on how high his feet are', () => {
  const kerb = box(0, 1, 0, 1, 0.3);
  const table = box(0, 1, 2, 3, 0.75);
  const wall = box(4, 5, 0, 1, 2.5);
  const unknown = box(6, 7, 0, 1);
  const all = [kerb, table, wall, unknown];
  assert.deepEqual(blocking(all, 0, STEP_UP, []), [table, wall, unknown], 'on the ground: the kerb is stepped onto');
  assert.deepEqual(blocking(all, 0.8, AIR_CLEAR, []), [wall, unknown], 'over the table in a jump');
  const out: Rect[] = [kerb];
  blocking(all, 0, STEP_UP, out);
  assert.equal(out.length, 3, 'the list given is reused, not added to');
});

// He stands at the origin facing -Z (yaw 0); the table's near edge is 0.5 m ahead.
const TABLE = box(-0.6, 0.6, -1.5, -0.5, 0.75);

test('a ledge straight ahead, knee to chest high, with room on top, is climbed', () => {
  const l = ledgeAhead(0, 0, 0, 0, [TABLE]);
  assert.ok(l, 'a ledge');
  assert.equal(l.top, 0.75);
  assert.deepEqual([l.nx, l.nz], [0, -1], 'into the table');
  assert.ok(Math.abs(l.edge - 0.5) < 1e-9);
  const turned = ledgeAhead(0, 0, 0, 0.6, [TABLE]); // about 34° off square: still that edge
  assert.ok(turned && turned.nz === -1);
});

test('no ledge: too low (that is a jump), too high, behind, off to the side, too far, or no room on top', () => {
  assert.equal(ledgeAhead(0, 0, 0, 0, [box(-0.6, 0.6, -1.5, -0.5, 0.3)]), null, 'a kerb');
  assert.equal(ledgeAhead(0, 0, 0, 0, [box(-0.6, 0.6, -1.5, -0.5, 2.4)]), null, 'a wall');
  assert.equal(ledgeAhead(0, 0, 0, Math.PI, [TABLE]), null, 'behind him');
  assert.equal(ledgeAhead(0, 0, 0, 1.2, [TABLE]), null, 'facing well away from square on');
  assert.equal(ledgeAhead(2, 0, 0, 0, [TABLE]), null, 'beside the table, not in front of it');
  assert.equal(ledgeAhead(0, 1, 0, 0, [TABLE]), null, 'too far away');
  assert.equal(ledgeAhead(0, 0, 0, 0, [box(-0.6, 0.6, -0.7, -0.5, 0.9)]), null, 'a wall too thin to stand on');
  const cupboard = box(-0.6, 0.6, -1.2, -0.7, 1.9);
  assert.equal(ledgeAhead(0, 0, 0, 0, [TABLE, cupboard]), null, 'something on top where he would stand');
  assert.equal(ledgeAhead(0, 0, 0, 0, [TABLE], () => false), null, 'a wall in the way up there');
});

test('the climb path starts at 0, ends at 1 and never goes back', () => {
  assert.deepEqual(climbPath(0), { forward: 0, up: 0 });
  assert.deepEqual(climbPath(CLIMB.duration), { forward: 1, up: 1 });
  let prev = climbPath(0);
  for (let t = 0; t <= CLIMB.duration; t += 0.01) {
    const k = climbPath(t);
    assert.ok(k.forward >= prev.forward - 1e-12 && k.up >= prev.up - 1e-12, `back at ${t}`);
    prev = k;
  }
  assert.ok(climbPath(CLIMB.duration / 2).up > 0.3, 'well up by halfway');
});

// ---- the player on foot ----

function flatWorld(rects: Rect[]): WorldInfo {
  return {
    colliders: rects,
    walls: new Walls([]),
    bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 },
    seats: [],
    ground: () => 0,
  } as unknown as WorldInfo;
}

/** A body wearing a model with every move (Climb as long as the real one), on a dummy node. */
function flyBody(): CharacterBody {
  const template = new THREE.Group();
  const dummy = new THREE.Object3D();
  dummy.name = 'Dummy';
  template.add(dummy);
  const clip = (name: string, d: number) => new THREE.AnimationClip(name, d, [
    new THREE.VectorKeyframeTrack('Dummy.position', [0, d], [0, 0, 0, 1, 1, 1]),
  ]);
  const lengths: Record<string, number> = { JumpUp: 0.4, Fall: FLIGHT, Land: 0.767, Climb: CLIMB.duration };
  const asset: CharacterAsset = {
    template,
    clips: new Map([['Idle', clip('Idle', 1)], ['Walk', clip('Walk', 1)], ['Run', clip('Run', 1)],
      ['Sprint', clip('Sprint', 1)], ['Sit', clip('Sit', 1)]]),
    moves: new Map(MOVES.map((n) => [n, clip(n, lengths[n] ?? 1)])),
    footfall: { Walk: 0, Run: 0, Sprint: 0 },
    sitHips: new THREE.Vector3(),
    stride: STRIDE,
  };
  const body = new CharacterBody(new THREE.Group());
  body.attach(asset);
  return body;
}

function player(rects: Rect[], at = { x: 0, y: 0, z: 0 }) {
  const group = new THREE.Group();
  group.position.set(at.x, at.y, at.z);
  const body = flyBody();
  const controller = new PlayerController(group, body, flatWorld(rects));
  const moves: string[] = [];
  const step = (seconds: number, walk: { x: number; z: number } | null = null) => {
    const dt = 1 / 60;
    for (let t = 0; t < seconds - 1e-9; t += dt) {
      controller.update(dt, 0, null, walk ? { ...walk, gait: 'jog' } : null);
      body.update(dt);
      const m = body.moveName ?? '-';
      if (moves[moves.length - 1] !== m) moves.push(m);
    }
  };
  return { group, body, controller, moves, step };
}

test('Space from a standstill: he crouches, takes off, rises half a metre and lands where he stood', () => {
  const p = player([]);
  p.controller.triggerJump();
  let top = 0;
  for (let i = 0; i < 120; i++) {
    p.step(1 / 60);
    top = Math.max(top, p.group.position.y);
  }
  assert.ok(top > 0.44 && top < 0.54, `apex ${top.toFixed(3)} m`);
  assert.equal(p.group.position.y, 0, 'back on the ground');
  assert.ok(Math.hypot(p.group.position.x, p.group.position.z) < 1e-9, 'where he took off');
  assert.deepEqual(p.moves.filter((m) => m !== '-'), ['JumpUp', 'Fall', 'Land']);
  assert.equal(p.body.moveName, null, 'and stands again');
});

test('he walks into a box too high to step onto, but jumps up onto it', () => {
  const crate = box(-1, 1, -6, -1, 0.4);
  const walker = player([crate]);
  walker.step(1.5, { x: 0, z: -1 });
  assert.equal(walker.group.position.y, 0, 'stopped at it');
  assert.ok(walker.group.position.z > -1, `outside it (z ${walker.group.position.z.toFixed(2)})`);
  const jumper = player([crate], { x: 0, y: 0, z: 1 });
  jumper.step(0.4, { x: 0, z: -1 });
  jumper.controller.triggerJump();
  jumper.step(1.2, { x: 0, z: -1 });
  assert.ok(Math.abs(jumper.group.position.y - 0.4) < 1e-9, `on top at ${jumper.group.position.y.toFixed(3)}`);
  assert.ok(jumper.group.position.z < -1, 'over it');
});

test('walking off the edge of a table he falls, and lands on the ground', () => {
  const table = box(-1, 1, -1, 1, 0.75);
  const p = player([table], { x: 0, y: 0.75, z: 0 });
  p.step(0.2);
  assert.equal(p.group.position.y, 0.75, 'standing on it');
  p.step(1.5, { x: 0, z: -1 });
  assert.equal(p.group.position.y, 0, 'down on the ground');
  assert.ok(p.moves.includes('Fall') && p.moves.includes('Land'), p.moves.join(' '));
});

test('Space at a table: he climbs up onto it and stands there, past its edge', () => {
  const p = player([TABLE]);
  p.controller.triggerJump();
  p.step(0.5);
  assert.equal(p.body.moveName, 'Climb');
  assert.ok(p.group.position.y < 0.75, 'still on his way up');
  p.step(CLIMB.duration / CLIMB_RATE);
  assert.ok(Math.abs(p.group.position.y - 0.75) < 1e-9, `on top at ${p.group.position.y.toFixed(3)}`);
  assert.ok(Math.abs(p.group.position.z - (-0.5 - CLIMB_IN)) < 1e-6, `stands at z ${p.group.position.z.toFixed(3)}`);
  assert.notEqual(p.body.moveName, 'Climb', 'and the climb hands back to standing');
  p.step(0.5);
  assert.ok(Math.abs(p.group.position.y - 0.75) < 1e-9, 'and stays up there');
});

test('a wall too high to climb: Space just jumps', () => {
  const p = player([box(-0.6, 0.6, -1.5, -0.5, 2.4)]);
  p.controller.triggerJump();
  p.step(1.5);
  assert.ok(!p.moves.includes('Climb'));
  assert.ok(p.moves.includes('Fall'));
  assert.equal(p.group.position.y, 0);
});
