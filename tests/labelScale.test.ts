// Floating name tags (ui/fares.ts labelSprite) keep their size far away but shrink up close, so a tag over the head
// of somebody you are talking to never covers the screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LABEL_NEAR, labelNearScale } from '../src/ui/labelScale.ts';

test('a tag keeps its size from LABEL_NEAR out', () => {
  assert.equal(labelNearScale(LABEL_NEAR), 1);
  assert.equal(labelNearScale(40), 1);
});

test('closer than LABEL_NEAR a tag shrinks with the distance, so it stays the same size on screen', () => {
  assert.equal(labelNearScale(LABEL_NEAR / 2), 0.5);
  assert.ok(labelNearScale(1) < 0.25);
  assert.ok(labelNearScale(0) > 0, 'never vanishes or flips');
});
