// The six 27–28 November clips belong to real game states, not the debug emote list (character.ts, player.ts):
// entering and leaving a car, its seated driver's wheel pose, and a car horn. A keke's or bike's own pose is left alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PlayerController } from '../src/player.ts';
import { CharacterBody, MOVES, STRIDE, type CharacterAsset, type Gesture } from '../src/character.ts';
import { Walls } from '../src/walls.ts';
import type { Carrier, Seat } from '../src/seating.ts';
import type { WorldInfo } from '../src/world.ts';

/** A body with every core clip: enough for the controller's foot placement, with playGesture spied on. */
function spyBody(): { body: CharacterBody; played: Gesture[]; stopped: number[] } {
  const template = new THREE.Group();
  const dummy = new THREE.Object3D();
  dummy.name = 'Dummy';
  template.add(dummy);
  const clip = (name: string) => new THREE.AnimationClip(name, 1, [
    new THREE.VectorKeyframeTrack('Dummy.position', [0, 1], [0, 0, 0, 0, 0, 0]),
  ]);
  const asset: CharacterAsset = {
    template,
    clips: new Map([['Idle', clip('Idle')], ['Walk', clip('Walk')], ['Run', clip('Run')],
      ['Sprint', clip('Sprint')], ['Sit', clip('Sit')]]),
    moves: new Map(MOVES.map((n) => [n, clip(n)])),
    footfall: { Walk: 0, Run: 0, Sprint: 0 },
    sitHips: new THREE.Vector3(0, 0.55, 0.1),
    stride: STRIDE,
  };
  const body = new CharacterBody(new THREE.Group());
  body.attach(asset);
  const played: Gesture[] = [];
  const stopped: number[] = [];
  const play = body.playGesture.bind(body);
  const stop = body.stopGesture.bind(body);
  body.playGesture = (name, opts) => {
    played.push(name);
    return play(name, opts); // no bundle loaded in Node: it returns false, but the call is what we check
  };
  body.stopGesture = (fade = 0) => {
    stopped.push(fade);
    stop(fade);
  };
  return { body, played, stopped };
}

function carSeat(kind: 'car' | 'keke' | 'bike' = 'car') {
  const carrier: Carrier = { x: 10, z: 0, yaw: 0 };
  const seat: Seat = {
    x: 10.4, y: 0.45, z: 0, yaw: Math.PI,
    boarding: {
      carrier,
      at: { x: 0.4, y: 0.45, z: 0 },
      floor: 0,
      ways: [{ door: { x: 0.8, z: 0 }, feet: { x: 0.4, z: 0 } }],
      slide: true,
      driver: true,
      grips: { left: { x: -0.3, y: 0.7, z: 0.3 }, right: { x: 0.3, y: 0.7, z: 0.3 } },
    },
  };
  const world = {
    colliders: [],
    walls: new Walls([]),
    bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 },
    seats: [seat],
    ground: () => 0,
  } as unknown as WorldInfo;
  const group = new THREE.Group();
  group.position.set(10.8, 0, 0); // beside the driver's door
  const { body, played, stopped } = spyBody();
  const controller = new PlayerController(group, body, world);
  controller.vehicleKind = () => kind;
  const step = (seconds: number) => {
    const dt = 1 / 60;
    for (let t = 0; t < seconds - 1e-9; t += dt) {
      controller.update(dt, 0);
      body.update(dt);
    }
  };
  return { group, controller, played, stopped, step };
}

test('a car plays Entering Car, holds Driving once seated, then plays Exiting Car on the way out', () => {
  const { controller, played, stopped, step } = carSeat();
  controller.triggerInteract();
  step(0.05);
  assert.deepEqual(played, ['Entering Car'], 'the slide into the car starts with the entering clip');
  step(1.3); // SLIDE is 1.1 s
  assert.equal(controller.isDriving, true);
  assert.deepEqual(played, ['Entering Car', 'Driving'], 'the held wheel pose takes over once sat down');
  assert.ok(stopped.length > 0, 'the entering pose is let go before the wheel pose');
  controller.triggerInteract();
  step(0.05);
  assert.deepEqual(played, ['Entering Car', 'Driving', 'Exiting Car'], 'the exit clip starts as he gets out');
  step(1.4);
  assert.equal(controller.isSeated, false, 'and he ends up on foot');
});

test('the controller tells the camera when it is easing out of a vehicle, and when it is done', () => {
  const { controller, step } = carSeat();
  assert.equal(controller.exitingVehicle, null, 'nobody is exiting before boarding');
  controller.triggerInteract();
  step(1.3);
  assert.equal(controller.exitingVehicle, null, 'sitting quietly is not an exit');

  controller.triggerInteract();
  step(0.15);
  const leaving = controller.exitingVehicle;
  assert.ok(leaving, 'the exit is reported while getting up');
  assert.equal(leaving.seat, controller.currentSeat);
  assert.ok(leaving.progress > 0 && leaving.progress < 1, `progress ${leaving.progress}`);

  step(1.4);
  assert.equal(controller.exitingVehicle, null, 'and the temporary room ends on foot');
});

test('a keke or bike keeps its own pose: no car clips on boarding, sitting or getting out', () => {
  for (const kind of ['keke', 'bike'] as const) {
    const { controller, played, step } = carSeat(kind);
    controller.triggerInteract();
    step(0.05);
    step(1.3);
    controller.triggerInteract();
    step(1.4);
    assert.deepEqual(played, [], `${kind} must not play a car clip`);
  }
});
