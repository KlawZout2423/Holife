import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSoundEngine, type VehicleKind } from '../src/audio.ts';

test('SoundEngine supports all four vehicle kinds without throwing in Node', () => {
  const audio = createSoundEngine();
  const kinds: VehicleKind[] = ['keke', 'car', 'bus', 'bike'];
  for (const k of kinds) {
    audio.engine(2200, 0.6, k, 0.8);
    audio.engine(0, 0, k, 0);
  }
  audio.honk('keke', 0.5, 0.1);
  audio.destroy();
  assert.ok(true);
});
