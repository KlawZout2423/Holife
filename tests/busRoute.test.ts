// The bus line's roads (busRoute.ts): paths a nine-metre coach can follow from the bus park by Defiat Hostel, along
// Gbalave Street past the main gate, up Poly Road and left onto Sogakofe Road out of the map, and back; and the AI driver that follows them,
// stopping at the stops, keeping behind what moves and going round what has stopped. In the built world, no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { CAR_SPECS } from '../src/scene/vehicleSpecs.ts';
import { footprintClear, newMotion, restOn, type DriveWorld } from '../src/driving.ts';
import { BAYS, followPath, linePaths, makePath, newFollower, offsetRight, pointAt, polyCentreX, roundCorners, ROUTE, SOGAKOFE_OUT, STOPS, type Mover, type Path, type Pose } from '../src/busRoute.ts';
import { BOUNDS, TOWN } from '../src/scene/layout.ts';

test('a line is moved to its right (as traffic keeps right) and its corners rounded no tighter than asked', () => {
  // heading +z, the right-hand side is -x (vehicles.ts)
  const right = offsetRight([{ x: 0, z: 0 }, { x: 0, z: 10 }], 2);
  assert.ok(Math.abs(right[0].x + 2) < 1e-9 && Math.abs(right[1].x + 2) < 1e-9);
  const corner = roundCorners([{ x: 0, z: 0 }, { x: 0, z: 50 }, { x: 50, z: 50 }], 12);
  // every point of the arc is 12 m from its centre (12, 38)
  const arc = corner.filter((p) => p.z > 38 + 1e-6 && p.x < 12 - 1e-6);
  assert.ok(arc.length > 5);
  for (const p of arc) assert.ok(Math.abs(Math.hypot(p.x - 12, p.z - 38) - 12) < 1e-6);
  // the speed through it keeps the sideways pull to ROUTE.sideways, and slows in time for it
  const path = makePath(corner);
  const slowest = Math.min(...path.v);
  assert.ok(Math.abs(slowest - Math.sqrt(ROUTE.sideways * 12)) < 0.6, `slowest ${slowest.toFixed(2)}`);
  assert.equal(path.v[0], ROUTE.cruise);
});

test('the line from each bay: out past the gate stop, up Poly Road and Sogakofe Road off the map, back from there to the hostel stop', () => {
  for (let b = 0; b < BAYS.length; b++) {
    const L = linePaths(b);
    const start = pointAt(L.out, 0);
    assert.ok(Math.hypot(start.x - BAYS[b].x, start.z - BAYS[b].z) < 0.5, 'out of its own bay');
    const end = pointAt(L.out, L.out.length);
    const edge = SOGAKOFE_OUT[SOGAKOFE_OUT.length - 1];
    assert.ok(Math.hypot(end.x - edge.x, end.z - edge.z) < 2 && end.x > BOUNDS.maxX - 10, "out of the map up Sogakofe Road, at the world's edge");
    const gate = pointAt(L.out, L.gateIn);
    assert.ok(gate.z > 20 && gate.z < 50 && gate.x > 5, 'the gate stop is on Gbalave Street, just short of the junction');
    const back0 = pointAt(L.back, 0);
    assert.ok(Math.hypot(back0.x - edge.x, back0.z - edge.z) < 2, 'back into the map where it left, down Sogakofe Road');
    const apart = Math.hypot(end.x - back0.x, end.z - back0.z);
    assert.ok(apart > 1.2 && apart < 3, `out and back keep to their own lanes (${apart.toFixed(2)} m apart)`);
    // the T-junction: the line passes through it, not straight on up the old guessed road
    const [jx, jz] = TOWN.sogakofeJunction;
    const nearJ = Math.min(...L.out.pts.map((p) => Math.hypot(p.x - jx, p.z - jz)));
    assert.ok(nearJ < 12, `the bus turns at Poly Street's end on Sogakofe Road (${nearJ.toFixed(1)} m)`);
    for (const id of ['mirage', 'uhas'] as const) {
      const s = STOPS[id];
      for (const at of [pointAt(L.out, id === 'mirage' ? L.mirageOut : L.uhasOut), pointAt(L.back, id === 'mirage' ? L.mirageBack : L.uhasBack)]) {
        assert.ok(Math.hypot(at.x - s.x, at.z - s.z) < 4, `${s.name}: stopped beside it`);
      }
    }
    const home = pointAt(L.back, L.back.length);
    assert.ok(Math.abs(home.z - STOPS.hostel.z) < 1 && home.x > 400, 'home to the east road by the bus park');
    assert.ok(L.out.length > 1000 && L.back.length > 1000, 'over a kilometre each way');
    assert.ok(polyCentreX(100) < 10, 'Poly Road is where it was');
  }
});

// --- in the built world --------------------------------------------------------------------------------------------

const world = buildWorld(new THREE.Scene());
const fleet = world.vehicles!;
const kekes = world.kekes!;
const spec = CAR_SPECS.bus;
const drive: DriveWorld = { colliders: world.colliders, walls: world.walls, bounds: world.bounds, ground: world.ground, surface: world.surface };
const bi = fleet.spots.findIndex((s) => s.key === 'bus');

/** The kekes parked on Poly Road at the start drive off during the day; here they're simply put out of the way. */
function kekesAway(): void {
  kekes.spots.forEach((s, i) => {
    Object.assign(s, { x: -150, z: -560 + 6 * i, yaw: 0 });
    kekes.moved(i);
  });
}

function place(p: Pose): void {
  const s = fleet.spots[bi];
  Object.assign(s, { x: p.x, z: p.z, yaw: p.yaw });
  const m = fleet.motions[bi];
  Object.assign(m, newMotion(0));
  restOn(s, m, world.ground, spec);
  fleet.moved(bi);
}

/** Drives the bus along `path` (stopping at `stops` on the way), as the AI does: frames, hits, where it stopped. */
function run(path: Path, stops: number[], movers: () => Mover[] = () => []): { seconds: number; hits: number; stoppedAt: number[]; arrived: boolean } {
  const f = newFollower();
  const todo = [...stops, path.length];
  const stoppedAt: number[] = [];
  let hits = 0;
  let t = 0;
  while (t < 500 && todo.length) {
    const s = fleet.spots[bi];
    const m = fleet.motions[bi];
    const r = followPath(spec, s, m.speed, path, f, todo[0], movers(), 1 / 60, (p) => footprintClear({ ...p }, drive, world.colliders, spec));
    fleet.updateAll(1 / 60, { controls: fleet.spots.map((_, k) => (k === bi ? r.controls : null)), engine: fleet.spots.map((_, k) => k === bi) }, drive, []);
    t += 1 / 60;
    if (m.hit > 0.3) hits++;
    if (r.arrived) {
      stoppedAt.push(f.at);
      todo.shift();
    }
  }
  return { seconds: t, hits, stoppedAt, arrived: !todo.length };
}

test('the line is clear of buildings, walls and trees for a coach, every 2 m, from every bay', () => {
  kekesAway();
  for (let b = 0; b < BAYS.length; b++) {
    const L = linePaths(b);
    for (const [name, path] of [['out', L.out], ['back', L.back]] as const) {
      // the other buses are in their bays: the way out of a bay passes beside them, not through them
      const bad: string[] = [];
      for (let d = 0; d <= path.length; d += 2) {
        const p = pointAt(path, d);
        const own = fleet.spots[bi + b];
        if (!footprintClear({ ...p }, drive, world.colliders, spec) && !(world.walls.overlaps(p.x, p.z, 0.1, own) === false && Math.hypot(p.x - own.x, p.z - own.z) < 9)) {
          bad.push(`${d} m (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
        }
      }
      assert.deepEqual(bad.filter((x) => !x.includes('NaN')).slice(0, 5), [], `bay ${b} ${name}: blocked at ${bad.slice(0, 5).join(', ')}`);
    }
  }
});

test('an AI bus drives out of its bay to the gate stop and off the map, then back to the hostel, without a bump', () => {
  kekesAway();
  // bay 0's bus drives; the others are parked beside it
  const L = linePaths(0);
  place(BAYS[0]);
  const out = run(L.out, [L.gateIn]);
  assert.ok(out.arrived, `reached the top of Poly Road (${out.seconds.toFixed(0)} s)`);
  assert.equal(out.hits, 0, 'no bumps on the way out');
  assert.ok(Math.abs(out.stoppedAt[0] - L.gateIn) < ROUTE.stopReach, 'stopped at the gate');
  assert.ok(out.seconds < 450, `out in ${out.seconds.toFixed(0)} s`);
  place(pointAt(L.back, 0));
  const back = run(L.back, [L.gateOut]);
  assert.ok(back.arrived, `home to the hostel stop (${back.seconds.toFixed(0)} s)`);
  assert.equal(back.hits, 0, 'no bumps on the way back');
  assert.ok(Math.abs(back.stoppedAt[0] - L.gateOut) < ROUTE.stopReach, 'stopped at the gate on Poly Road');
  place(BAYS[0]);
});

test('an AI bus waits behind a keke stopped in its lane, then goes round it when nothing is coming', () => {
  kekesAway();
  const L = linePaths(0);
  // a keke stopped in the bus's lane on the east road, 90 m along
  const k = pointAt(L.out, 90);
  Object.assign(kekes.spots[0], { x: k.x, z: k.z, yaw: k.yaw });
  kekes.moved(0);
  const stopped: Mover[] = [{ x: k.x, z: k.z, yaw: k.yaw, speed: 0 }];
  place(BAYS[0]);
  const r = run(L.out, [L.gateIn], () => stopped);
  assert.equal(r.hits, 0, 'never touched it');
  assert.ok(r.arrived, 'got past it, to the gate and out');
  place(BAYS[0]);
  kekesAway();
});
