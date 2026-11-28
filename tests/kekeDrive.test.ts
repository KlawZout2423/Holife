// The AI keke driver on the road (src/kekeAI.ts drive): getting out of a tight rank, keeping its place behind a
// slower keke instead of passing it, and going round one parked in its lane. A small stand-in for driving.ts moves
// the keke (pedal to speed, bars to the arc it drives); the road and the other kekes are boxes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Rect } from '../src/collision.ts';
import { steerLimit, RE, type DriveControls } from '../src/driving.ts';
import { arcPose, drive, newAIKeke, type KekeAIInput, type Traffic } from '../src/kekeAI.ts';
import { boxIndex, DriveGrid, lanesOf } from '../src/kekeRoute.ts';

const SEATS = [{ x: 0.2, z: -0.3, y: 0.62, yaw: 0 }];
const HALF = { w: 0.65, l: 1.33 };

/** A two-way road `width` m wide running north from z -60 to 300, walls either side. */
function town(width: number) {
  const edge = width / 2;
  const walls = (x: number, _z: number, r: number) => Math.abs(x) + r > edge;
  const routes = new DriveGrid({
    bounds: { minX: -edge - 2, maxX: edge + 2, minZ: -60, maxZ: 300 },
    solid: walls,
    cost: () => 1,
    lane: lanesOf([{ line: [[0, -60], [0, 300]], width }]),
  });
  return { walls, routes };
}

/** A keke's outline, facing +z. */
const kekeBox = (x: number, z: number): Rect => ({ minX: x - HALF.w, maxX: x + HALF.w, minZ: z - HALF.l, maxZ: z + HALF.l });

/** Whether the keke's footprint (a little shrunk: the stand-in's tolerance) touches anything at this pose. */
function touching(solid: (x: number, z: number, r: number) => boolean, p: { x: number; z: number; yaw: number }): boolean {
  return RE.footprint.z.some((f) => solid(p.x + Math.sin(p.yaw) * f, p.z + Math.cos(p.yaw) * f, RE.footprint.r - 0.05));
}

/** One step of the stand-in keke: the pedal speeds it up (or brakes it), the bars turn it as far as its speed lets. */
function move(p: { x: number; z: number; yaw: number; v: number }, c: DriveControls, dt: number): void {
  let a: number;
  if (c.handbrake && Math.abs(p.v) < 0.5) p.v = 0;
  if (c.pedal > 0) a = p.v < -0.05 ? 5.4 * c.pedal : 2.3 * c.pedal;
  else if (c.pedal < 0) a = p.v > 0.05 ? 5.4 * c.pedal : 1.6 * c.pedal;
  else a = -Math.sign(p.v) * Math.min(0.45, Math.abs(p.v) / dt);
  const before = p.v;
  p.v = Math.max(-1.6, Math.min(7, p.v + a * dt));
  if ((c.pedal > 0 && before < 0 && p.v > 0) || (c.pedal < 0 && before > 0 && p.v < 0)) p.v = 0; // brakes stop it
  const next = arcPose(p, c.steer * steerLimit(Math.abs(p.v)), Math.sign(p.v) || 1, Math.abs(p.v) * dt);
  Object.assign(p, next);
}

interface Run {
  touched: number;
  minGap: number;
  maxX: number;
  minX: number;
  end: { x: number; z: number };
}

/**
 * Drives one keke for `seconds` towards `target`, with the others (`others`, moved by `step` if given) as solid boxes
 * and as traffic, and reports what happened.
 */
function run(
  width: number,
  start: { x: number; z: number; yaw: number },
  target: { x: number; z: number },
  others: { x: number; z: number; speed: number; parked?: boolean }[],
  seconds: number,
  stopAt?: (p: { x: number; z: number }) => boolean,
): Run {
  const { walls, routes } = town(width);
  const road = newAIKeke().road;
  const p = { ...start, v: 0 };
  const dt = 1 / 30;
  const out: Run = { touched: 0, minGap: Infinity, maxX: -Infinity, minX: Infinity, end: p };
  for (let t = 0; t < seconds; t += dt) {
    for (const o of others) o.z += o.speed * dt;
    const boxes = boxIndex(others.map((o) => kekeBox(o.x, o.z)));
    const solid = (x: number, z: number, r: number) => walls(x, z, r) || boxes(x, z, r);
    const traffic: Traffic[] = others.map((o) => ({ x: o.x, z: o.z, yaw: 0, speed: o.speed, half: HALF.l, parked: o.parked }));
    const input: KekeAIInput = { dt, x: p.x, z: p.z, yaw: p.yaw, speed: p.v, bench: SEATS, obstacles: [], solid, routes, traffic, active: true };
    move(p, drive(road, input, target, 2), dt);
    if (touching(solid, p)) out.touched++;
    for (const o of others) if (Math.abs(o.x - p.x) < 1.5 && o.z > p.z) out.minGap = Math.min(out.minGap, o.z - p.z - 2 * HALF.l);
    out.maxX = Math.max(out.maxX, p.x);
    out.minX = Math.min(out.minX, p.x);
    if (stopAt?.(p)) break;
  }
  return out;
}

test('parked tight in a rank, with somewhere to go behind it, the driver works its way out without a touch', () => {
  // kekes 0.74 m ahead and behind; the fare is back the other way (south), in the southbound (east) lane
  const others = [
    { x: -2.5, z: 3.4, speed: 0, parked: true },
    { x: -2.5, z: -3.4, speed: 0, parked: true },
  ];
  const r = run(10, { x: -2.5, z: 0, yaw: 0 }, { x: 2.5, z: -45 }, others, 90, (p) => p.z < -30);
  assert.equal(r.touched, 0, 'never touches the kekes either side or the walls');
  assert.ok(r.end.z < -30, `got out and away south (z ${r.end.z.toFixed(1)})`);
});

test('behind a slower keke in its lane it keeps its distance and does not pass', () => {
  const slow = { x: -2, z: 15, speed: 3 };
  const r = run(8, { x: -2, z: 0, yaw: 0 }, { x: -2, z: 280 }, [slow], 40);
  assert.equal(r.touched, 0);
  assert.ok(r.minGap > 1.5, `keeps a gap (at least ${r.minGap.toFixed(1)} m)`);
  assert.ok(r.maxX < -0.8, `stays in its own lane (x ${r.maxX.toFixed(2)} at most)`);
});

test('a keke parked in its lane is gone round, and the driver comes back to its own side', () => {
  const parked = { x: -2, z: 30, speed: 0, parked: true };
  const r = run(8, { x: -2, z: 0, yaw: 0 }, { x: -2, z: 280 }, [parked], 40, (p) => p.z > 70);
  assert.equal(r.touched, 0);
  assert.ok(r.end.z > 70, `past it (z ${r.end.z.toFixed(1)})`);
  assert.ok(r.maxX > -1, 'out into the other lane to get round');
  assert.ok(r.end.x < -0.8, `and back in its own (x ${r.end.x.toFixed(2)})`);
});
