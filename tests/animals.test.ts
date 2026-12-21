// The goats, hens and dogs (animals.ts): where they live, that they never end up inside anything, and how they get out
// of the way. A plain field stands in for the town here; tests/animalsWorld.test.ts walks them round the real one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANIMALS, Animals, HERDS, type Animal, type AnimalKind, type AnimalWorld } from '../src/animals.ts';

const STEP = 1 / 30;

/** A field with a tarmac road along x = 0 (3 m either side), and a wall along z = 8 with a gap at x 20..24. */
const field: AnimalWorld = {
  open(x, z, r, kind) {
    if (Math.abs(x) > 400 || Math.abs(z) > 400) return false;
    if (Math.abs(z - 8) < 0.15 + r && !(x > 20 + r && x < 24 - r)) return false;
    return kind === 'dog' || Math.abs(x) > 3 + r;
  },
  home: () => true,
};

function run(animals: Animals, seconds: number, focus: { x: number; z: number }, each: (k: number) => void = () => {}, hours = 12): void {
  for (let k = 0; k < seconds / STEP; k++) {
    animals.update(STEP, focus, [], hours);
    each(k);
  }
}
const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const count = (list: readonly Animal[], kind: AnimalKind) => list.filter((a) => a.kind === kind).length;

test('goats, hens and dogs are all about, and the same town has them in the same places every time', () => {
  const [a, b] = [new Animals(field, 7), new Animals(field, 7)];
  const kinds = new Set<AnimalKind>();
  for (const focus of [{ x: 30, z: 40 }, { x: -90, z: 120 }, { x: 150, z: -60 }, { x: -200, z: -200 }]) {
    a.update(STEP, focus);
    b.update(STEP, focus);
    for (const one of a.list) kinds.add(one.kind);
    assert.deepEqual(a.list.map((q) => [q.kind, q.x, q.z]), b.list.map((q) => [q.kind, q.x, q.z]));
    assert.ok(a.list.length > 0 && a.list.length <= HERDS.most, `${a.list.length} animals`);
  }
  assert.deepEqual([...kinds].sort(), ['dog', 'goat', 'hen']);
});

test('they never stand in a wall, goats and hens never on the tarmac, and none strays from home or jumps', () => {
  const focus = { x: 12, z: 14 };
  const animals = new Animals(field, 3);
  const last = new Map<number, { x: number; z: number }>();
  run(animals, 180, focus, () => {
    for (const a of animals.list) {
      const s = ANIMALS[a.kind];
      assert.ok(field.open(a.x, a.z, s.radius, a.kind), `a ${a.kind} at ${a.x.toFixed(2)}, ${a.z.toFixed(2)}`);
      assert.ok(far(a, a.home) <= s.range + 6, `a ${a.kind} is ${far(a, a.home).toFixed(1)} m from home`);
      const was = last.get(a.id);
      if (was) assert.ok(far(a, was) <= s.run * STEP * 1.01, `a ${a.kind} jumped ${far(a, was).toFixed(2)} m`);
      last.set(a.id, { x: a.x, z: a.z });
    }
  });
});

test('they get on with it: goats and hens spend most of the day feeding, and all of them walk about, facing the way they go', () => {
  const animals = new Animals(field, 3);
  const fed = { goat: 0, hen: 0, dog: 0 };
  const walked = { goat: 0, hen: 0, dog: 0 };
  const all = { goat: 0, hen: 0, dog: 0 };
  const last = new Map<number, { x: number; z: number }>();
  for (const focus of [{ x: 60, z: 40 }, { x: -120, z: 60 }]) {
    last.clear();
    run(animals, 120, focus, () => {
      for (const a of animals.list) {
        all[a.kind]++;
        if (a.state === 'feed') fed[a.kind]++;
        if (a.speed > 0.05) walked[a.kind]++;
        const was = last.get(a.id);
        if (was && far(a, was) > 1e-4) {
          const way = Math.atan2(a.x - was.x, a.z - was.z);
          const off = Math.abs(Math.atan2(Math.sin(way - a.yaw), Math.cos(way - a.yaw)));
          assert.ok(off < 0.8, `a ${a.kind} goes ${((off * 180) / Math.PI).toFixed(0)}° sideways`);
        }
        last.set(a.id, { x: a.x, z: a.z });
      }
    });
  }
  for (const kind of ['goat', 'hen', 'dog'] as const) assert.ok(walked[kind] / all[kind] > 0.08, `${kind}s walk ${((100 * walked[kind]) / all[kind]).toFixed(0)}% of the time`);
  for (const kind of ['goat', 'hen'] as const) assert.ok(fed[kind] / all[kind] > 0.4, `${kind}s feed ${((100 * fed[kind]) / all[kind]).toFixed(0)}% of the time`);
  assert.equal(fed.dog, 0, 'the dog model has no Feed clip');
});

test('walk up to one and it moves off', () => {
  for (const kind of ['hen', 'goat', 'dog'] as const) {
    const animals = new Animals(field, 3);
    let one: Animal | undefined;
    const me = { x: 60, z: 40 };
    for (const spot of [[60, 40], [-120, 60], [150, -60], [-200, -200], [220, 120], [-60, -140]]) {
      [me.x, me.z] = spot;
      animals.update(STEP, me);
      one = animals.list.find((a) => a.kind === kind);
      if (one) break;
    }
    assert.ok(one, `no ${kind} anywhere`);
    // Half a metre off, then standing still there.
    [me.x, me.z] = [one.x + 0.5, one.z];
    run(animals, 4, me);
    assert.ok(far(one, me) > ANIMALS[kind].shy, `the ${kind} lets you stand ${far(one, me).toFixed(2)} m away`);
  }
});

test('they clear the way for a keke, but not for a parked one', () => {
  const animals = new Animals(field, 3);
  const me = { x: 60, z: 40 };
  animals.update(STEP, me);
  const one = animals.list.find((a) => far(a, me) > 15)!;
  assert.ok(one);
  // Coming along +x straight at it, 6 m/s from 12 m off.
  const keke = { x: one.x - 12, z: one.z, yaw: Math.PI / 2, speed: 6 };
  let nearest = Infinity;
  for (let k = 0; k < 4 / STEP; k++) {
    keke.x += keke.speed * STEP;
    animals.update(STEP, me, [keke]);
    nearest = Math.min(nearest, far(one, keke));
  }
  assert.ok(nearest > 0.9, `the keke passes ${nearest.toFixed(2)} m from its middle`);

  const calm = new Animals(field, 3);
  calm.update(STEP, me);
  const two = calm.list.find((a) => a.id === one.id)!;
  const parked = { x: two.x - 1.6, z: two.z, yaw: Math.PI / 2, speed: 0 };
  for (let k = 0; k < 2 / STEP; k++) {
    calm.update(STEP, me, [parked]);
    assert.notEqual(two.state, 'flee', 'runs from a parked keke');
  }
});

test('newcomers join out of sight, not in front of you, and those left behind go', () => {
  const animals = new Animals(field, 3);
  const me = { x: 60, z: 40 };
  animals.update(STEP, me);
  const seen = new Set(animals.list.map((a) => a.id));
  let joined = 0;
  for (let k = 0; k < 60 / STEP; k++) {
    me.x += 4 * STEP;
    animals.update(STEP, me);
    for (const a of animals.list) {
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      joined++;
      assert.ok(far(a, me) > HERDS.near - 8, `a ${a.kind} appears ${far(a, me).toFixed(0)} m away`);
    }
    for (const a of animals.list) assert.ok(far(a.home, me) <= HERDS.gone, `a ${a.kind} is still here ${far(a.home, me).toFixed(0)} m behind`);
  }
  assert.ok(joined > 5, `only ${joined} joined over 240 m`);
  // Dropped somewhere else altogether: the place is already lived in.
  [me.x, me.z] = [-200, -200];
  animals.update(STEP, me);
  assert.ok(animals.list.some((a) => far(a, me) < HERDS.near), 'nothing near you after a jump');
});

test('hens and goats are shut in at night; the dogs are not', () => {
  const day = new Animals(field, 3);
  const night = new Animals(field, 3);
  let [dayHens, nightDogs] = [0, 0];
  for (const focus of [{ x: 60, z: 40 }, { x: -120, z: 60 }, { x: 150, z: -60 }, { x: -200, z: -200 }]) {
    day.update(STEP, focus, [], 10);
    night.update(STEP, focus, [], 23);
    dayHens += count(day.list, 'hen');
    nightDogs += count(night.list, 'dog');
    assert.equal(count(night.list, 'hen') + count(night.list, 'goat'), 0);
  }
  assert.ok(dayHens > 0 && nightDogs > 0);
});

test('nobody lives where the town says they cannot', () => {
  const campus: AnimalWorld = { ...field, home: (x) => x > 100 };
  const animals = new Animals(campus, 3);
  for (const x of [60, 100, 140]) {
    animals.update(STEP, { x, z: 40 });
    for (const a of animals.list) assert.ok(a.home.x > 100, `one lives at x ${a.home.x.toFixed(0)}`);
  }
});
