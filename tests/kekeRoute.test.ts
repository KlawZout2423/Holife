// The AI drivers' way round town (src/kekeRoute.ts): the route grid, and the rules of the road it keeps (Ghana drives
// on the right; round a roundabout with the island on the left). Pure: a made-up road stands in for the town.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DriveGrid, LANE, laneFactor, lanesOf, type Pt, type RouteWorld } from '../src/kekeRoute.ts';

/** An 8 m two-way road running north (+z) from z -50 to 250, walls either side. */
const ROAD = { line: [[0, -50], [0, 250]] as [number, number][], width: 8 };
const lane = lanesOf([ROAD]);
const world: RouteWorld = {
  bounds: { minX: -6, maxX: 6, minZ: -60, maxZ: 260 },
  solid: (x, _z, r) => Math.abs(x) + r > 4,
  cost: () => 1,
  lane,
};

function route(from: Pt, to: Pt): Pt[] {
  const job = new DriveGrid(world).search(from, to);
  for (let n = 0; n < 1000 && job.step(5000) === 'searching'; n++);
  assert.equal(job.status, 'found');
  return job.path;
}

/** Points every metre along a path. */
function along(path: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let k = 0; k + 1 < path.length; k++) {
    const a = path[k];
    const b = path[k + 1];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    for (let s = 0; s < d; s += 1) out.push({ x: a.x + ((b.x - a.x) * s) / d, z: a.z + ((b.z - a.z) * s) / d });
  }
  return out;
}

test('on a two-way road the right-hand side is free and the left costs ten times over', () => {
  // the road runs +z; its left is +x
  const west = lane(-2, 100);
  const east = lane(2, 100);
  assert.equal(west?.kind, 'road');
  assert.ok(laneFactor(west, 0, 1) < 1.3, 'northbound on the west (right-hand) side');
  assert.ok(laneFactor(east, 0, 1) >= LANE.wrong, 'northbound on the east side is the wrong side');
  assert.ok(laneFactor(east, 0, -1) < 1.3, 'southbound on the east side');
  assert.equal(laneFactor(east, 1, 0), 1, 'crossing the road is free');
  assert.equal(laneFactor(null, 0, 1), 1, 'off the road there is no rule');
});

test('a narrow track has no sides, and where two roads cross it is a junction', () => {
  const lanes = lanesOf([ROAD, { line: [[-100, 100], [100, 100]], width: 8 }, { line: [[50, 0], [50, 50]], width: 3 }]);
  assert.equal(lanes(0, 100)?.kind, 'junction');
  assert.equal(lanes(0, 30)?.kind, 'road');
  assert.equal(lanes(50, 25), null, 'a 3 m track is one lane');
});

test('round a roundabout the island stays on the driver\'s left', () => {
  const ring = lanesOf([], [{ x: 0, z: 0, r: 15 }])(10, 0);
  assert.equal(ring?.kind, 'ring');
  // at (10, 0) the island is to -x; facing -z the driver's left is (mz, -mx) = (-1, 0): towards it
  assert.equal(laneFactor(ring, 0, -1, 10, 0), 1);
  assert.equal(laneFactor(ring, 0, 1, 10, 0), LANE.wrong, 'the other way round has it on the right');
});

test('a route north keeps to the west side, and one south to the east, from wherever it starts', () => {
  const north = along(route({ x: 2.25, z: 0 }, { x: 2.25, z: 200 })).filter((p) => p.z > 20 && p.z < 180);
  assert.ok(north.every((p) => p.x < -0.4), `northbound in the west lane (x ${Math.max(...north.map((p) => p.x)).toFixed(2)} at most)`);
  const south = along(route({ x: -2.25, z: 200 }, { x: -2.25, z: 0 })).filter((p) => p.z > 20 && p.z < 180);
  assert.ok(south.every((p) => p.x > 0.4), 'southbound in the east lane');
});

test('a short cut never cuts up the wrong side', () => {
  const grid = new DriveGrid(world);
  assert.equal(grid.lineFree({ x: -2.25, z: 10 }, { x: -2.25, z: 100 }), true);
  assert.equal(grid.lineFree({ x: 2.25, z: 10 }, { x: 2.25, z: 100 }), false, 'north up the east side');
});

test('the local grid round a keke sees what moves, and finds a way round it', () => {
  const grid = new DriveGrid(world);
  // a keke parked across most of the west lane at z 30
  const parked = (x: number, z: number, r: number) => Math.abs(x + 2) < 0.65 + r && Math.abs(z - 30) < 1.33 + r;
  const local = grid.around(-2.25, 20, 25, parked);
  assert.equal(local.costAt(-2.25, 30), Infinity, 'the parked keke is in the local grid');
  assert.ok(Number.isFinite(grid.costAt(-2.25, 30)), 'but never in the town\'s');
  const job = local.search({ x: -2.25, z: 20 }, { x: -2.25, z: 42 });
  for (let n = 0; n < 100 && job.step(5000) === 'searching'; n++);
  assert.equal(job.status, 'found', 'round it, through the other lane');
  assert.ok(along(job.path).some((p) => p.x > -0.5 && Math.abs(p.z - 30) < 2));
});
