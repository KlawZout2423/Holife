// The goats, hens and dogs in the real town (animals.ts animalWorld): there are some along the streets people walk, the
// campus is left alone, and over a few minutes none of them ends up in a wall, indoors, or (goats and hens) on the road.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ANIMALS, Animals, animalWorld, HERDS, type AnimalKind } from '../src/animals.ts';
import { overlapsAny } from '../src/collision.ts';
import { OSM_CAMPUS } from '../src/scene/osmData.ts';
import { pointInRing } from '../src/walls.ts';
import { buildWorld } from '../src/world.ts';

const world = buildWorld(new THREE.Scene());
const town = animalWorld(world);
const STEP = 1 / 30;
/** Along Poly Road from the start (world.ts SPAWN) up into the town, as the first walk goes. */
const WALK = [{ x: 1, z: 142 }, { x: 1, z: 200 }, { x: 0, z: 260 }];

test('you meet goats, hens and dogs on the walk up Poly Road, and the campus keeps them out', () => {
  const met: Record<AnimalKind, Set<number>> = { goat: new Set(), hen: new Set(), dog: new Set() };
  const animals = new Animals(town);
  for (let k = 0; k < WALK.length - 1; k++) {
    const [a, b] = [WALK[k], WALK[k + 1]];
    for (let t = 0; t < 40; t += STEP) {
      animals.update(STEP, { x: a.x + ((b.x - a.x) * t) / 40, z: a.z + ((b.z - a.z) * t) / 40 });
      for (const one of animals.list) met[one.kind].add(one.id);
    }
  }
  for (const kind of ['goat', 'hen', 'dog'] as const) assert.ok(met[kind].size > 0, `no ${kind} between the start and ${WALK[2].z}`);
  const campus = new Animals(town);
  for (const at of [{ x: 107.9, z: -188.5 }, { x: 170, z: -311 }, { x: 19, z: -178 }]) {
    campus.update(STEP, at);
    for (const one of campus.list) assert.ok(!pointInRing(one.home.x, one.home.z, OSM_CAMPUS), `a ${one.kind} lives on the campus at ${one.home.x.toFixed(0)}, ${one.home.z.toFixed(0)}`);
  }
});

test('in three minutes none is ever in anything solid, indoors, or (goats and hens) on the road', () => {
  for (const focus of WALK) {
    const animals = new Animals(town);
    let moved = 0;
    for (let k = 0; k < 60 / STEP; k++) {
      animals.update(STEP, focus);
      for (const a of animals.list) {
        if (a.speed > 0) moved++;
        if (k % 5) continue;
        const r = ANIMALS[a.kind].radius;
        const where = `a ${a.kind} at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`;
        assert.ok(!world.walls.overlaps(a.x, a.z, r) && !overlapsAny(a.x, a.z, r, world.colliders), `${where} is in something solid`);
        assert.equal(world.indoors(a.x, a.z), null, `${where} is indoors`);
        if (a.kind !== 'dog') assert.ok(['earth', 'grass'].includes(world.surface(a.x, a.z)), `${where} is on ${world.surface(a.x, a.z)}`);
      }
    }
    assert.ok(moved > 0 || animals.list.length === 0, 'none of them walks about');
    assert.ok(animals.list.length <= HERDS.most);
  }
});

test('thinking for all of them takes under half a millisecond a frame', () => {
  const animals = new Animals(town);
  animals.update(STEP, WALK[1]);
  // The best of six goes: the others may have been held up by something else on the laptop.
  let each = Infinity;
  for (let go = 0; go < 6; go++) {
    const t0 = performance.now();
    for (let k = 0; k < 150; k++) animals.update(STEP, WALK[1]);
    each = Math.min(each, (performance.now() - t0) / 150);
  }
  assert.ok(each < 0.5, `${each.toFixed(2)} ms`);
});
