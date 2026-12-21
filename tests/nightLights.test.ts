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
  assert.ok(count('globe') >= 20, `${count('globe')} globes along the campus walks`);
  assert.ok(scene.getObjectByName('night lights'), 'in the scene');
});

test('every lamp hangs where a lamp would: over the ground, under the sky, its pool near it', () => {
  for (const l of world.lights.lamps) {
    const g = world.ground(l.x, l.z);
    const low = l.kind === 'globe' ? 0.9 : 1.8; // paving.ts: globes on knee-to-waist-high posts by the walks
    // nogora.ts LAMP_TOP: the hostel road's grey lamp posts measure 11.3 m in the photos, against a Jeep 1.87 m wide.
    const high = l.kind === 'street' ? 12 : 9.5;
    assert.ok(l.y - g > low && l.y - g < high, `${l.kind} lamp at ${l.y.toFixed(2)} m`);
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
  assert.ok(lights.level.every((v) => v === 0), 'by day: all off');
  run(0.46);
  const on = (k: string) => lamps.filter((l, i) => l.kind === k && lights.level[i] === 1).length;
  assert.equal(on('street'), lamps.filter((l) => l.kind === 'street').length, 'the street lamps are on by dusk');
  assert.ok(on('porch') < lamps.filter((l) => l.kind === 'porch').length, 'not every porch yet');
  run(1);
  assert.ok(lights.level.every((v) => v === 1), 'night: all on');
  const real = lights.group.children.filter((c) => (c as THREE.PointLight).isPointLight) as THREE.PointLight[];
  assert.equal(real.length, 2, 'two real lights, there from the start');
  assert.ok(real.every((p) => p.intensity > 0), 'on the lamps nearest the player');
  run(0.1);
  assert.ok(lights.level.every((v) => v === 0) && real.every((p) => p.intensity === 0), 'morning: all off');
});

test('the two real lights are in the scene by day as well as at night, so dusk never recompiles the shaders', () => {
  // three.js builds each lit material's shader for the lights in the scene's visible tree (the renderer gathers them
  // with traverseVisible). Lights joining that tree at dusk made every material in town recompile at once: a 12-16 s
  // freeze on the HD 520 the first time it got dark (render audit, 2026-11-25).
  // a lamp on every other pole: two lamps, at z = 0 and z = 20, both near the player at the origin
  const lamps = planLamps({ poles: [{ x: 0, z: 0 }, { x: 0, z: 10 }, { x: 0, z: 20 }], campusPoles: [], shops: [], stalls: [], doors: [] }, () => 0.5);
  const lights = new NightLights(lamps, () => 0);
  const scene = new THREE.Scene();
  scene.add(lights.group);
  const shown = () => {
    const out = { lights: [] as THREE.PointLight[], drawn: 0 };
    scene.traverseVisible((o) => {
      if ((o as THREE.PointLight).isPointLight) out.lights.push(o as THREE.PointLight);
      if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints) out.drawn++;
    });
    return out;
  };
  const run = (darkness: number) => {
    for (let t = 0; t < 2; t += 1 / 30) lights.update(1 / 30, darkness, { x: 0, z: 0 });
  };
  run(0);
  const day = shown();
  assert.equal(day.lights.length, 2, 'by day: both real lights in the visible scene');
  assert.ok(day.lights.every((p) => p.intensity === 0), 'by day: at nothing');
  assert.equal(day.drawn, 0, 'by day: no glow or pool drawn');
  run(1);
  const night = shown();
  assert.deepEqual(night.lights, day.lights, 'at night: the same two lights, no more');
  assert.ok(night.lights.every((p) => p.intensity > 0), 'at night: lit');
  assert.ok(night.drawn > 0, 'at night: the glows and pools are drawn');
});

test('a world built for one real night light has just that one, by day and at night (medium and low quality)', () => {
  const one = buildWorld(new THREE.Scene(), null, { realLights: 1 });
  const real = () => one.lights.group.children.filter((c) => (c as THREE.PointLight).isPointLight && c.visible);
  assert.equal(real().length, 1, 'by day');
  for (let t = 0; t < 2; t += 1 / 30) one.lights.update(1 / 30, 1, { x: 1, z: 142 });
  assert.equal(real().length, 1, 'at night');
  assert.equal(world.lights.group.children.filter((c) => (c as THREE.PointLight).isPointLight).length, 2, 'two by default');
});

test('a lamp of each kind lights as far as it should', () => {
  assert.ok(LAMP_KINDS.street.reach > LAMP_KINDS.shop.reach && LAMP_KINDS.shop.reach > LAMP_KINDS.porch.reach);
});

test('street lamps come on before the shops, with warm amber light', () => {
  assert.ok(LAMP_KINDS.street.on[1] <= 0.36, `street lamps finish by ${LAMP_KINDS.street.on[1]} darkness`);
  assert.ok(LAMP_KINDS.campus.on[1] <= 0.36, `campus lamps finish by ${LAMP_KINDS.campus.on[1]} darkness`);
  assert.ok(LAMP_KINDS.shop.on[0] > LAMP_KINDS.street.on[1], 'shops follow the street lamps');
  const c = new THREE.Color(LAMP_KINDS.street.colors[0]);
  assert.ok(c.r > c.b * 1.3, `street bulbs are amber (r=${c.r.toFixed(3)}, b=${c.b.toFixed(3)})`);
  assert.ok(
    LAMP_KINDS.street.on[1] < LAMP_KINDS.shop.on[0] &&
      LAMP_KINDS.shop.on[0] < LAMP_KINDS.stall.on[0] &&
      LAMP_KINDS.stall.on[0] < LAMP_KINDS.globe.on[0] &&
      LAMP_KINDS.globe.on[0] < LAMP_KINDS.porch.on[0],
    'street, shops, stalls, globes and porches come on one after the other',
  );
});
