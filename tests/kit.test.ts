// Scene-building helpers from kit.ts. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { roadStrip, roof } from '../src/scene/kit.ts';
import type { Point2 } from '../src/scene/layout.ts';

const CENTRE: Point2[] = [[0, 0], [0, 10], [10, 20]]; // 10 m straight, a 45° bend, then 10√2 m

/** Distance on the ground from (x, z) to CENTRE: the distance to the nearer of its two segments. */
function distanceToPolyline(x: number, z: number): number {
  let best = Infinity;
  for (let k = 1; k < CENTRE.length; k++) {
    const [ax, az] = CENTRE[k - 1];
    const [bx, bz] = CENTRE[k];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); // nearest point, 0..1 along
    best = Math.min(best, Math.hypot(ax + t * dx - x, az + t * dz - z));
  }
  return best;
}

test('a road strip follows its centreline at the given width and height', () => {
  const g = roadStrip(CENTRE, 4, 0.06);
  const pos = g.getAttribute('position');
  let area = 0;
  for (let i = 0; i < pos.count; i += 3) {
    // Area seen from above, from the cross product of two edges: positive when the triangle faces up.
    const ux = pos.getX(i + 1) - pos.getX(i);
    const uz = pos.getZ(i + 1) - pos.getZ(i);
    const vx = pos.getX(i + 2) - pos.getX(i);
    const vz = pos.getZ(i + 2) - pos.getZ(i);
    const a = (uz * vx - ux * vz) / 2;
    assert.ok(a > 0, `triangle ${i / 3} faces down`);
    area += a;
  }
  let farthest = 0;
  for (let i = 0; i < pos.count; i++) {
    assert.equal(pos.getY(i), Math.fround(0.06)); // positions are stored as 32-bit floats
    const d = distanceToPolyline(pos.getX(i), pos.getZ(i));
    assert.ok(d <= 2 / Math.cos(Math.PI / 8) + 1e-6); // mitre at the 45° bend
    farthest = Math.max(farthest, d);
  }
  assert.ok(Math.abs(farthest - 2 / Math.cos(Math.PI / 8)) < 1e-6, `the outside of the bend is not mitred: ${farthest}`);
  assert.ok(Math.abs(area - 4 * (10 + 10 * Math.SQRT2)) < 0.05 * 4 * (10 + 10 * Math.SQRT2), `area ${area}`);
});

test('a road strip has upward normals and merges with roof()', () => {
  const g = roadStrip(CENTRE, 4, 0.06);
  const n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i++) assert.ok(n.getX(i) === 0 && n.getY(i) === 1 && n.getZ(i) === 0, `normal ${i}`);
  assert.ok(mergeGeometries([g, roof({ minX: 0, maxX: 6, minZ: 0, maxZ: 4 }, 3, 2, true)]), 'mergeGeometries refused it');
});
