import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Hills, packHills, unpackHills, type Corner, type HillGrid } from '../src/scene/hills.ts';

// A small piece of made-up country: long swells, a knoll, and a level yard with a bank round it.
const GRID: HillGrid = { minX: -100, minZ: 40, cell: 2, cols: 65, rows: 97, tile: 32, unit: 0.005 };
const raw = new Float32Array(GRID.cols * GRID.rows);
for (let j = 0; j < GRID.rows; j++) {
  for (let i = 0; i < GRID.cols; i++) {
    const [x, z] = [i * 2, j * 2];
    let h = 4 * Math.sin(x / 40) + 3 * Math.cos(z / 55) + 6 * Math.exp(-((x - 90) ** 2 + (z - 60) ** 2) / 300) - 5;
    if (Math.abs(x - 40) < 16 && Math.abs(z - 130) < 12) h = -2;
    raw[j * GRID.cols + i] = h;
  }
}
const SLACK = 0.04;
const hills = Hills.from(raw, SLACK, GRID);
const [NX, NZ] = [(GRID.cols - 1) / GRID.tile, (GRID.rows - 1) / GRID.tile];

const place = (v: number) => [GRID.minX + (v % GRID.cols) * GRID.cell, GRID.minZ + Math.floor(v / GRID.cols) * GRID.cell];
const eachTriangle = (fn: (a: number, b: number, c: number) => void) => {
  for (let tj = 0; tj < NZ; tj++) {
    for (let ti = 0; ti < NX; ti++) {
      const t = hills.triangles(ti, tj);
      for (let k = 0; k < t.length; k += 3) fn(t[k], t[k + 1], t[k + 2]);
    }
  }
};

test('the simplified ground is close to the real one, with far fewer triangles', () => {
  let worst = 0;
  for (let v = 0; v < raw.length; v++) worst = Math.max(worst, Math.abs(hills.h[v] - raw[v]));
  assert.ok(worst < 0.2, `${worst.toFixed(3)} m out somewhere`);
  let n = 0;
  eachTriangle(() => n++);
  assert.ok(n < 0.5 * 2 * (GRID.cols - 1) * (GRID.rows - 1), `${n} triangles`);
});

test('the triangles cover the ground once, face up, and the ground is flat across every one of them', () => {
  let area = 0;
  const sides = new Map<string, number>();
  eachTriangle((a, b, c) => {
    const [[ax, az], [bx, bz], [cx, cz]] = [place(a), place(b), place(c)];
    const up = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    assert.ok(up > 0, 'a triangle faces down');
    area += up / 2;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) sides.set(`${Math.min(p, q)},${Math.max(p, q)}`, (sides.get(`${Math.min(p, q)},${Math.max(p, q)}`) ?? 0) + 1);
    for (const [u, v] of [[0.2, 0.3], [0.6, 0.1], [0.11, 0.77], [0.5, 0.5], [0, 0.4]]) {
      const w = 1 - u - v;
      const [x, z] = [u * ax + v * bx + w * cx, u * az + v * bz + w * cz];
      assert.ok(Math.abs(hills.at(x, z) - (u * hills.h[a] + v * hills.h[b] + w * hills.h[c])) < 1e-4, `not flat at ${x}, ${z}`);
    }
  });
  assert.ok(Math.abs(area - (GRID.cols - 1) * (GRID.rows - 1) * 4) < 1e-6);
  // every side inside is shared by exactly two triangles: no cracks
  for (const [key, n] of sides) {
    const [[px, pz], [qx, qz]] = key.split(',').map((v) => place(Number(v)));
    const outside = (px === qx && (px === GRID.minX || px === GRID.minX + (GRID.cols - 1) * 2)) || (pz === qz && (pz === GRID.minZ || pz === GRID.minZ + (GRID.rows - 1) * 2));
    assert.equal(n, outside ? 1 : 2, `side ${px},${pz} to ${qx},${qz}`);
  }
});

test('the file gives back the same ground', () => {
  const file = packHills(hills);
  const back = unpackHills(file.buffer, GRID);
  for (let v = 0; v < raw.length; v++) {
    if (Math.abs(back.h[v] - hills.h[v]) > 1e-6) assert.fail(`point ${v}: ${hills.h[v]} came back as ${back.h[v]}`);
    if (back.kept[v] !== hills.kept[v]) assert.fail(`point ${v} kept ${hills.kept[v]}, came back ${back.kept[v]}`);
  }
  assert.ok(file.length < raw.length, `${file.length} bytes for ${raw.length} points`);
  assert.throws(() => unpackHills(file.buffer.slice(0, file.length - 3), GRID));
});

const areaOf = (p: readonly Corner[]) => {
  let s = 0;
  for (let k = 0; k < p.length; k++) {
    const q = p[(k + 1) % p.length];
    s += p[k][2] * q[0] - p[k][0] * q[2];
  }
  return s / 2;
};

test('a road laid on the ground is cut along its triangles, and nothing is lost', () => {
  const road: Corner[] = [[-97, 0.02, 60, 0], [-30.5, 0.02, 201, 1], [-22, 0.02, 197, 2], [-88.5, 0.02, 56, 3]];
  const pieces: Corner[][] = [];
  hills.cut(road, (p) => pieces.push(p.map((c) => [...c])));
  assert.ok(pieces.length > 20, `${pieces.length} pieces`);
  assert.ok(Math.abs(pieces.reduce((s, p) => s + areaOf(p), 0) - areaOf(road)) < 1e-3);
  for (const p of pieces) {
    assert.ok(areaOf(p) * Math.sign(areaOf(road)) > 0, 'a piece is turned over');
    // raised at its corners, it stays the same 2 cm above the ground all over
    const raised = p.map((c) => hills.at(c[0], c[2]));
    for (let k = 1; k + 1 < p.length; k++) {
      const x = (p[0][0] + p[k][0] + p[k + 1][0]) / 3;
      const z = (p[0][2] + p[k][2] + p[k + 1][2]) / 3;
      const there = (raised[0] + raised[k] + raised[k + 1]) / 3;
      assert.ok(Math.abs(there - hills.at(x, z)) < 2e-4, `${there} against ${hills.at(x, z)} at ${x}, ${z}`);
    }
  }
});

test('a wall is cut where the ground bends under it', () => {
  const wall: Corner[] = [[-90, 0, 70], [-10, 0, 130], [-10, 3, 130], [-90, 3, 70]];
  const pieces: (readonly Corner[])[] = [];
  hills.cut(wall, (p) => pieces.push(p));
  assert.ok(pieces.length > 8);
  let [length, seen] = [0, 0];
  for (const p of pieces) {
    const xs = p.map((c) => c[0]);
    length += Math.max(...xs) - Math.min(...xs);
    const ends = p.filter((c) => c[1] === 0).sort((a, b) => a[0] - b[0]);
    const [a, b] = [ends[0], ends[ends.length - 1]];
    const [mx, mz] = [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2];
    assert.ok(Math.abs((hills.at(a[0], a[2]) + hills.at(b[0], b[2])) / 2 - hills.at(mx, mz)) < 2e-4);
    seen++;
  }
  assert.ok(Math.abs(length - 80) < 1e-3 && seen === pieces.length);
});

test('two pieces of ground side by side still meet after cutting', () => {
  const left: Corner[] = [[-97.3, 0, 60.1], [-60.7, 0, 88.9], [-61.9, 0, 120.4], [-95, 0, 118]];
  const right: Corner[] = [[-60.7, 0, 88.9], [-20.2, 0, 92.6], [-25, 0, 131], [-61.9, 0, 120.4]];
  const onSide = (poly: Corner[]) => {
    const found = new Set<string>();
    hills.cut(poly, (p) => {
      for (const c of p) {
        const off = (c[0] + 60.7) * (120.4 - 88.9) - (c[2] - 88.9) * (-61.9 + 60.7);
        if (Math.abs(off) < 1e-6 && c[2] >= 88.9 && c[2] <= 120.4) found.add(`${c[0]},${c[2]}`);
      }
    });
    return [...found].sort();
  };
  const [a, b] = [onSide(left), onSide(right)];
  assert.ok(a.length > 4, `${a.length} points on the shared side`);
  assert.deepEqual(a, b);
});

test('the range of heights near a place holds every height there', () => {
  for (const [x, z, r] of [[-50, 100, 5], [-20, 90, 20], [-70, 180, 60], [400, 400, 10]]) {
    const { low, high } = hills.range(x, z, r);
    for (let a = 0; a < 40; a++) {
      const d = (r * (a % 7)) / 6;
      const h = hills.at(x + d * Math.cos(a), z + d * Math.sin(a));
      assert.ok(h >= low - 1e-6 && h <= high + 1e-6, `${h} outside ${low} to ${high}`);
    }
  }
});

test('the slope is the rise of the ground', () => {
  const s = hills.slope(-60, 100, 2);
  assert.ok(Math.abs(s.x - (hills.at(-58, 100) - hills.at(-62, 100)) / 4) < 1e-9);
  assert.ok(Math.abs(s.z - (hills.at(-60, 102) - hills.at(-60, 98)) / 4) < 1e-9);
});
