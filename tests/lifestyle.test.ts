import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseRoom,
  cleanLifestyle,
  DUES,
  lifestyleLabel,
  readLifestyle,
  ROOM_GRADES,
  setCurrentLifestyle,
  workNudge,
  writeLifestyle,
} from '../src/lifestyle.ts';
import type { StorageLike } from '../src/settings.ts';

function memStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
  };
}

test('lifestyle is saved as a plain label and survives a reload', () => {
  const store = memStorage();
  assert.equal(cleanLifestyle('luxury'), 'luxury');
  assert.equal(cleanLifestyle('royal'), null);
  assert.equal(readLifestyle(store), 'plain');

  writeLifestyle(store, 'comfortable');
  assert.equal(readLifestyle(store), 'comfortable');
  assert.equal(store.getItem('holife.lifestyle.v1')?.includes('comfortable'), true);
  store.setItem('holife.lifestyle.v1', 'garbage');
  assert.equal(readLifestyle(store), 'plain');
  setCurrentLifestyle('luxury');
  assert.equal(lifestyleLabel('luxury'), 'Luxury life');
  assert.match(workNudge('luxury'), /rent is due/i);
});

test('room grades check the budget and carry the resulting lifestyle', () => {
  assert.equal(DUES, 2_000);
  assert.deepEqual(ROOM_GRADES.map((r) => r.id), ['shared', 'studio', 'premium']);
  assert.equal(chooseRoom('nope', 1_000_000).ok, false);
  assert.equal(chooseRoom('shared', 11_999).ok, false);
  const shared = chooseRoom('shared', 12_000);
  assert.equal(shared.ok, true);
  assert.equal(shared.room?.lifestyle, 'plain');
  assert.equal(chooseRoom('premium', 55_000).room?.lifestyle, 'luxury');
});
