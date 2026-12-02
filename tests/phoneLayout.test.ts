import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computePromptBase, computeTopCol } from '../src/ui/phoneLayout.ts';

test('computeTopCol places top column between minimap and right cards on wide landscape', () => {
  const left = { left: 12, top: 12, right: 120, bottom: 120 };
  const right = { left: 600, top: 8, right: 830, bottom: 150 };
  const res = computeTopCol(844, left, right, right);
  assert.equal(res.colTop, 8);
  assert.equal(res.colWidth, 420);
  assert.ok(res.colLeft >= left.right + 8);
  assert.ok(res.colLeft + res.colWidth <= right.left - 8);
});

test('computeTopCol drops below corners on narrow portrait screens', () => {
  const left = { left: 12, top: 12, right: 130, bottom: 130 };
  const right = { left: 200, top: 8, right: 352, bottom: 160 };
  const res = computeTopCol(360, left, right, right);
  assert.equal(res.colTop, 168);
  assert.equal(res.colWidth, 336);
  assert.equal(res.colLeft, 12);
});

test('computePromptBase keeps prompts above #drive even when ceiling is tall', () => {
  const vh = 375;
  const driveBox = { left: 80, top: 315, right: 295, bottom: 365 };
  // Floor above #drive is 375 - 315 + 8 = 68px; tall ceiling must not push prompt onto #drive.
  const base = computePromptBase(vh, false, driveBox, 260, 100);
  assert.equal(base, 68);
});

test('computePromptBase uses default percentage when not constrained by ceiling or #drive', () => {
  const base = computePromptBase(800, true, null, 180, 40);
  assert.equal(base, 800 * 0.28);
});
