// Autowalk steering. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { steer } from '../src/autopilot.ts';

function near(actual: number, expected: number, label: string): void {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: expected ${expected}, got ${actual}`);
}

test('heads straight for the current waypoint', () => {
  const r = steer({ x: 0, z: 0 }, [{ x: 3, z: -4 }, { x: 0, z: 0 }], 0, 0.5);
  assert.equal(r.index, 0);
  near(r.dirX, 0.6, 'dirX');
  near(r.dirZ, -0.8, 'dirZ');
});

test('switches to the next waypoint once within reach, and loops after the last one', () => {
  const route = [{ x: 0, z: 0 }, { x: 10, z: 0 }];
  const r = steer({ x: 9.8, z: 0 }, route, 1, 0.5);
  assert.equal(r.index, 0, 'wrapped back to the first waypoint');
  near(r.dirX, -1, 'dirX');
  near(r.dirZ, 0, 'dirZ');
});
