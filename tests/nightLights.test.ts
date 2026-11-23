// The town's lamps after dark (src/scene/nightLights.ts): where they are, and that they come on at dusk, one by one,
// and go off at dawn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { LAMP_KINDS, NightLights, planLamps, type LampSources } from '../src/scene/nightLights.ts';
import { buildWorld } from '../src/world.ts';

const scene = new THREE.Scene();
const world = buildWorld(scene);

test('the town has its lamps: Poly Road and the boulevard, every shop, the stalls, and porches', () => {
  const count = (k: string) => world.lights.lamps.filter((l) => l.kind === k).length;
  assert.ok(count('street') >= 3, `${count('street')} street lamps on Poly Road`);
  assert.ok(count('campus') >= 8, `${count('campus')} on the boulevard`);
  assert.ok(count('shop') >= 8, `${count('shop')} shops`);
  assert.ok(count('stall') >= 10, `${count('stall')} stalls`);
  assert.ok(count('porch') >= 60, `${count('porch')} porches`);
  assert.ok(scene.getObjectByName('night lights'), 'in the scene');
});

test('every lamp hangs where a lamp would: over the ground, under the sky, its pool near it', () => {
  for (const l of world.lights.lamps) {
    const g = world.ground(l.x, l.z);
    assert.ok(l.y - g > 1.8 && l.y - g < 9.5, `${l.kind} lamp at ${l.y.toFixed(2)} m`);
    assert.ok(Math.hypot(l.px - l.x, l.pz - l.z) < 2, `${l.kind}: its pool falls by it`);
    assert.ok(l.on > 0.2 && l.on < 1, `${l.kind} comes on at darkness ${l.on}`);
  }
});

test('a shop\'s strip light is under its awning, in front of its wall, its pool out on the walkway', () => {
  const src: LampSources = { poles: [], campusPoles: [], shops: [{ front: -10, z: 120, w: 6 }], stalls: [], doors: [] };
  const [l] = planLamps(src, () => 0.5);
  assert.equal(l.kind, 'shop');
  assert.ok(l.x > -10 && l.x < -9.3 && l.y < 2.65, 'under the awning (shops.ts: 1.4 m deep, 2.65 m up)');
  assert.ok(l.px > l.x, 'thrown out towards the road');
});

test('the lamps come on as it gets dark, the street lamps first, one by one; off again at dawn', () => {
  const src: LampSources = {
    poles: [{ x: 0, z: 0 }, { x: 0, z: 30 }, { x: 0, z: 60 }],
    campusPoles: [],
    shops: [{ front: -10, z: 10, w: 5 }],
    stalls: [{ minX: 4, maxX: 6, minZ: 20, maxZ: 22, side: 1 }],
    doors: Array.from({ length: 20 }, (_, i) => ({ ax: 20, az: i * 5, bx: 20, bz: i * 5 + 1, nx: -1, nz: 0, campus: false })),
  };
  let seed = 1;
  const lamps = planLamps(src, () => ((seed = (seed * 16807) % 2147483647) / 2147483647));
  const lights = new NightLights(lamps, () => 0);
  const run = (darkness: number, s = 2) => {
    for (let t = 0; t < s; t += 1 / 30) lights.update(1 / 30, darkness, { x: 0, z: 0 });
  };
  run(0);
  assert.ok(lights.level.every((v) => v === 0) && !lights.group.visible, 'by day: all off');
  run(0.46);
  const on = (k: string) => lamps.filter((l, i) => l.kind === k && lights.level[i] === 1).length;
  assert.equal(on('street'), lamps.filter((l) => l.kind === 'street').length, 'the street lamps are on by dusk');
  assert.ok(on('porch') < lamps.filter((l) => l.kind === 'porch').length, 'not every porch yet');
  run(1);
  assert.ok(lights.level.every((v) => v === 1) && lights.group.visible, 'night: all on');
  const real = lights.group.children.filter((c) => (c as THREE.PointLight).isPointLight) as THREE.PointLight[];
  assert.equal(real.length, 2, 'two real lights, there from the start');
  assert.ok(real.every((p) => p.intensity > 0), 'on the lamps nearest the player');
  run(0.1);
  assert.ok(lights.level.every((v) => v === 0) && real.every((p) => p.intensity === 0), 'morning: all off');
});

test('a lamp of each kind lights as far as it should', () => {
  assert.ok(LAMP_KINDS.street.reach > LAMP_KINDS.shop.reach && LAMP_KINDS.shop.reach > LAMP_KINDS.porch.reach);
});
