import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solveEarthworks, type Earthworks } from '../tools/hills_solver.ts';

// 80 m x 80 m of hillside, 6% up towards +x, on a 2 m grid.
const N = 41;
const at = (i: number, j: number) => j * N + i;
const SLOPE = 0.12; // m a square
function hillside(): Earthworks {
  const base = new Float64Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) base[at(i, j)] = SLOPE * i;
  const zeros = () => new Float32Array(N * N);
  return {
    cols: N, rows: N, base, keep: zeros().fill(1), bend: 16, tilt: { a: zeros(), b: zeros(), c: zeros() },
    run: { points: new Int32Array(0), weight: new Float32Array(0), tx: new Float32Array(0), tz: new Float32Array(0) }, plots: [],
  };
}
const block = (i0: number, i1: number, j0: number, j1: number) => {
  const out: number[] = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) out.push(at(i, j));
  return Int32Array.from(out);
};

test('with nothing built on it, the ground stays as it is', () => {
  const e = hillside();
  const { h } = solveEarthworks(e);
  for (let v = 0; v < h.length; v++) assert.ok(Math.abs(h[v] - e.base[v]) < 1e-6);
});

test('a house gets a level plot at about its middle height, with banks and not cliffs round it', () => {
  const e = hillside();
  const house = { points: block(15, 22, 15, 20) };
  const { h } = solveEarthworks({ ...e, plots: [house] });
  for (const v of house.points) assert.equal(h[v], h[house.points[0]]);
  assert.ok(Math.abs(h[house.points[0]] - SLOPE * 18.5) < 0.05, `${h[house.points[0]]}`);
  let steepest = 0;
  for (let j = 0; j < N; j++) for (let i = 1; i < N; i++) steepest = Math.max(steepest, Math.abs(h[at(i, j)] - h[at(i - 1, j)]) / 2);
  assert.ok(steepest > 0.06 && steepest < 0.25, `steepest bank ${(steepest * 100).toFixed(0)}%`);
  for (const [i, j] of [[2, 2], [38, 38], [3, 20]]) assert.ok(Math.abs(h[at(i, j)] - e.base[at(i, j)]) < 0.01, 'the ground far off moved');
});

test('a road along the hillside is level from side to side and keeps its own climb', () => {
  const e = hillside();
  // a road running in z at x 18..21, the hillside falling across it
  for (let j = 0; j < N - 1; j++) for (let i = 18; i < 22; i++) e.tilt.a[at(i, j)] = 2000;
  for (const i of [18, 19, 20, 21, 22]) for (let j = 0; j < N; j++) e.keep[at(i, j)] = 0.15;
  const { h } = solveEarthworks(e);
  for (const j of [5, 20, 33]) assert.ok(Math.abs(h[at(22, j)] - h[at(18, j)]) < 0.02, `${(h[at(22, j)] - h[at(18, j)]).toFixed(3)} m from side to side`);
  // and one running up it keeps the hillside's slope
  const up = hillside();
  for (let j = 18; j < 22; j++) for (let i = 0; i < N - 1; i++) up.tilt.c[at(i, j)] = 2000;
  const s = solveEarthworks(up);
  for (const i of [5, 20, 33]) assert.ok(Math.abs(s.h[at(i + 1, 20)] - s.h[at(i, 20)] - SLOPE) < 0.002);
});

test('a pitch leans with the ground as one flat sheet', () => {
  const e = hillside();
  for (let v = 0; v < e.base.length; v++) e.base[v] += 0.3 * Math.sin(v * 1.7); // rough ground
  const pitch = { points: block(8, 30, 10, 26), leans: true };
  const { h } = solveEarthworks({ ...e, plots: [pitch] });
  const [a, b] = [h[at(9, 12)] - h[at(8, 12)], h[at(8, 13)] - h[at(8, 12)]];
  for (const v of pitch.points) assert.ok(Math.abs(h[v] - (h[at(8, 10)] + a * ((v % N) - 8) + b * (Math.floor(v / N) - 10))) < 1e-6);
  assert.ok(Math.abs(a - SLOPE) < 0.02 && Math.abs(b) < 0.02, `leans ${a}, ${b}`);
});
