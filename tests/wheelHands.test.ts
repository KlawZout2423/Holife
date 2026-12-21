// A driver's hands are on the wheel (or the bars) of the vehicle they sit in, on the game's own characters. The cars'
// drivers hold one baked Mixamo pose, and each vehicle has its wheel at its own height over the seat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CharacterBody, GESTURE_FADE, loadCharacter, loadGestures } from '../src/character.ts';
import { bikeSeats } from '../src/scene/bikeFleet.ts';
import { kekeSeats } from '../src/scene/keke.ts';
import { vehicleSeats } from '../src/scene/vehicleFleets.ts';
import { CAR_KEYS, CAR_SPECS } from '../src/scene/vehicleSpecs.ts';
import { boardingOf, seatedRoot, type Seat } from '../src/seating.ts';
import { withoutPictures } from './characterGltf.ts';

// Two Rocketbox bodies, which play the baked pose, and two other skeletons it doesn't fit, which only reach.
const PEOPLE = ['male_adult_12', 'female_adult_08', 'fly_male_01', 'mixamo_ch26'];
// Standing at the origin, its front along +z: the vehicle's frame is the world's.
const PARKED = { x: 0, z: 0, yaw: 0, y: 0, pitch: 0, roll: 0, color: 0, variant: 0 };
const VEHICLES: { name: string; car: boolean; seats: () => Seat[] }[] = [
  ...CAR_KEYS.map((key) => ({ name: key, car: true, seats: () => vehicleSeats(CAR_SPECS[key], { ...PARKED, key }) })),
  { name: 'keke', car: false, seats: () => kekeSeats({ ...PARKED }) },
  { name: 'motorbike', car: false, seats: () => bikeSeats({ ...PARKED }) },
];

/** Somebody who has just got into the driver's seat, as player.ts does it, and has driven for two seconds. */
async function driver(name: string, seat: Seat, car: boolean) {
  const b = boardingOf(seat)!;
  const group = new THREE.Group();
  const body = new CharacterBody(group);
  body.attach(await loadCharacter(withoutPictures(name)));
  body.setGestures(await loadGestures(withoutPictures('anim/mixamo-drive')));
  const at = seatedRoot(seat, body.sitHips!);
  group.position.set(at.x, at.y, at.z);
  group.rotation.y = seat.yaw;
  const pair = (p: { left: object; right: object }) => ({
    left: new THREE.Vector3().copy(p.left as THREE.Vector3),
    right: new THREE.Vector3().copy(p.right as THREE.Vector3),
  });
  body.seated = body.scripted = true;
  body.floorY = b.floor;
  body.grips = pair(b.grips!);
  body.pegs = b.pegs ? pair(b.pegs) : null;
  body.leanOn = b.lean ?? 0;
  const joint = (...names: string[]): THREE.Vector3 => {
    for (const n of names) {
      const o = group.getObjectByName(n) ?? group.getObjectByName(n.replace(/ /g, '_'));
      if (o) return o.getWorldPosition(new THREE.Vector3());
    }
    throw new Error(`${name} has none of ${names}`);
  };
  const knuckles = () => [joint('Bip01 L Finger2', 'middle_01_l'), joint('Bip01 R Finger2', 'middle_01_r')];
  let fastest = 0; // m in one frame
  const step = (seconds: number, watch = false) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      const was = watch ? knuckles() : null;
      body.update(1 / 60);
      group.updateMatrixWorld(true);
      if (was) knuckles().forEach((k, i) => (fastest = Math.max(fastest, k.distanceTo(was[i]))));
    }
  };
  step(1 / 60); // out of the pose the model was made in
  if (car) {
    body.playGesture('Entering Car');
    step(1.1); // player.ts SLIDE: in from the door and onto the seat
    body.stopGesture(GESTURE_FADE);
    body.playGesture('Driving', { hold: true });
  }
  step(2, true);
  const off = knuckles().map((k, i) => k.distanceTo(i === 0 ? body.grips!.left : body.grips!.right));
  return { off, fastest };
}

for (const v of VEHICLES) {
  test(`the driver's hands are on the controls of the ${v.name}, and nobody else holds them`, async (t) => {
    const seats = v.seats();
    assert.ok(seats.slice(1).every((s) => !boardingOf(s)!.grips), 'only the driver has grips');
    const wrong: string[] = [];
    for (const name of PEOPLE) {
      const { off, fastest } = await driver(name, seats[0], v.car);
      t.diagnostic(`${v.name} ${name}: knuckles ${off.map((d) => d.toFixed(3)).join(' and ')} m off the grips, fastest ${fastest.toFixed(3)} m in a frame`);
      if (Math.max(...off) > 0.06) wrong.push(`${name} is ${Math.max(...off).toFixed(2)} m off`);
      if (fastest > 0.15) wrong.push(`${name}'s hand snaps ${fastest.toFixed(2)} m in one frame`);
    }
    assert.deepEqual(wrong, []);
  });
}
