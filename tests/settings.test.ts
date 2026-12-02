// What each graphics quality means for drawing (src/settings.ts qualityProfile): main.ts sets the renderer, the grass
// and the town's real night lights from it at start-up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qualityProfile } from '../src/settings.ts';

test('the real night lights: two on high, one on medium and low (each light costs every lit pixel, by day too)', () => {
  assert.equal(qualityProfile('high', 1.25).realLights, 2);
  assert.equal(qualityProfile('medium', 2.625).realLights, 1);
  assert.equal(qualityProfile('low', 2).realLights, 1);
});

test('pixels per CSS pixel: high draws at the screen (up to 2x), medium at most 1.75x, low at 0.8x of 1x at most', () => {
  assert.equal(qualityProfile('high', 1.25).pixelRatio, 1.25); // the HD 520 laptop at 125%: unchanged
  assert.equal(qualityProfile('high', 3).pixelRatio, 2);
  assert.equal(qualityProfile('medium', 2.625).pixelRatio, 1.75); // a phone: crisp 1.75x, not 2x
  assert.equal(qualityProfile('medium', 1).pixelRatio, 1);
  assert.equal(qualityProfile('low', 2).pixelRatio, 0.8);
  assert.equal(qualityProfile('low', 0).pixelRatio, 0.8); // an unreadable ratio counts as 1
});

test('grass tufts on high and medium, none on low', () => {
  assert.equal(qualityProfile('high', 1).grass, true);
  assert.equal(qualityProfile('medium', 1).grass, true);
  assert.equal(qualityProfile('low', 1).grass, false);
});

test('antialias is enabled on high and medium, off on low', () => {
  assert.equal(qualityProfile('high', 2).antialias, true);
  assert.equal(qualityProfile('medium', 2).antialias, true);
  assert.equal(qualityProfile('low', 2).antialias, false);
});
