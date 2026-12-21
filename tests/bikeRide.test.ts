// How a rider sits on the XDiavel, on the game's own characters: hips on the saddle and not in the tank, hands on the
// rubber of the grips, soles on the footpegs, knees outside the tank, and the first-person camera at the eyes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CharacterBody, loadCharacter } from '../src/character.ts';
import { bikeSeats, type BikeSpot } from '../src/scene/bikeFleet.ts';
import { BIKE } from '../src/scene/bikeSpec.ts';
import { boardingOf, seatedRoot } from '../src/seating.ts';
import { withoutPictures } from './characterGltf.ts';

/** A character astride a bike standing at the origin, and where its joints are in the bike's frame. */
async function rider(name: string) {
  const spot: BikeSpot = { x: 0, z: 0, yaw: 0, y: 0, pitch: 0, roll: 0, color: 0, variant: 0 };
  const seat = bikeSeats(spot)[0];
  const b = boardingOf(seat)!;
  const group = new THREE.Group();
  const body = new CharacterBody(group);
  body.attach(await loadCharacter(withoutPictures(name)));
  const at = seatedRoot(seat, body.sitHips!);
  group.position.set(at.x, at.y, at.z);
  group.rotation.y = seat.yaw;
  body.seated = body.scripted = true;
  body.floorY = b.floor;
  const pair = (p: { left: object; right: object }) => ({ left: new THREE.Vector3().copy(p.left as THREE.Vector3), right: new THREE.Vector3().copy(p.right as THREE.Vector3) });
  body.grips = pair(b.grips!);
  body.pegs = pair(b.pegs!);
  body.leanOn = b.lean!;
  const joint = (...names: string[]): THREE.Vector3 => {
    for (const n of names) {
      const o = group.getObjectByName(n) ?? group.getObjectByName(n.replace(/ /g, '_'));
      if (o) return o.getWorldPosition(new THREE.Vector3());
    }
    throw new Error(`${name} has none of ${names}`);
  };
  const step = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) body.update(1 / 60);
    group.updateMatrixWorld(true);
  };
  step(2);
  return { joint, step };
}

for (const name of ['male_adult_12', 'fly_male_01', 'female_adult_08', 'mixamo_ch26']) {
  test(`${name} sits on the saddle with hands on the grips and feet on the pegs`, async () => {
    const { joint, step } = await rider(name);
    const hips = joint('Bip01 Pelvis', 'pelvis');
    assert.ok(hips.z < -0.3 && hips.z > -0.5, `hips at z ${hips.z.toFixed(2)}: the saddle dips at -0.45, the tank starts at -0.3`);
    for (const [side, s, l] of [[1, 'L', 'l'], [-1, 'R', 'r']] as const) {
      const where = side > 0 ? 'left' : 'right';
      const knuckle = joint(`Bip01 ${s} Finger2`, `middle_01_${l}`);
      const grip = new THREE.Vector3().copy(BIKE.grips[where] as THREE.Vector3);
      assert.ok(knuckle.distanceTo(grip) < 0.05, `${where} hand is ${knuckle.distanceTo(grip).toFixed(2)} m off its grip`);
      const ankle = joint(`Bip01 ${s} Foot`, `foot_${l}`);
      const peg = BIKE.pegs[where];
      assert.ok(Math.abs(ankle.x - peg.x) < 0.04 && Math.abs(ankle.y - peg.y - 0.1) < 0.04, `${where} ankle (${ankle.x.toFixed(2)}, ${ankle.y.toFixed(2)}) over the peg (${peg.x}, ${peg.y})`);
      const ball = joint(`Bip01 ${s} Toe0`, `ball_${l}`);
      assert.ok(ankle.z < peg.z + 0.02 && ball.z > peg.z - 0.05, `${where} foot lies over its peg: ankle z ${ankle.z.toFixed(2)}, ball ${ball.z.toFixed(2)}`);
      const knee = joint(`Bip01 ${s} Calf`, `calf_${l}`);
      // the tank is 0.25 m to a side where a knee goes, and a knee is about 0.06 m thick to a side
      assert.ok(side * knee.x > 0.27, `${where} knee at x ${knee.x.toFixed(2)} is in the tank`);
      assert.ok(knee.y < 0.95, `${where} knee up at ${knee.y.toFixed(2)}`);
    }
    const before = joint('Bip01 Head', 'head');
    step(3);
    const after = joint('Bip01 Head', 'head');
    assert.ok(before.distanceTo(after) < 0.05, 'the lean holds: it does not add up frame after frame');
  });
}

test("the rider's view is from the eyes, not from inside the chest", async () => {
  const { joint } = await rider('male_adult_12');
  const eye = joint('Bip01 LEye', 'Bip01 L Eye');
  assert.ok(Math.abs(eye.y - BIKE.eye.y) < 0.06 && Math.abs(eye.z - BIKE.eye.z) < 0.1, `eyes at (${eye.y.toFixed(2)}, ${eye.z.toFixed(2)}), the camera at (${BIKE.eye.y}, ${BIKE.eye.z})`);
});

test('the named points in motorbike.glb are the ones the game uses', () => {
  const buf = readFileSync(new URL('../public/models/motorbike.glb', import.meta.url));
  const json = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12))) as { nodes: { name: string; translation?: number[] }[] };
  const points = { seat_rider: BIKE.seat, grip_left: BIKE.grips.left, grip_right: BIKE.grips.right, peg_left: BIKE.pegs.left, peg_right: BIKE.pegs.right, lamp_head: BIKE.lamps.head, lamp_tail: BIKE.lamps.tail };
  for (const [name, p] of Object.entries(points)) {
    const at = json.nodes.find((n) => n.name === name)?.translation;
    assert.ok(at && Math.hypot(at[0] - p.x, at[1] - p.y, at[2] - p.z) < 0.002, `${name} at ${at} in the model, (${p.x}, ${p.y}, ${p.z}) in the game`);
  }
});
