// Driving a keke (src/driving.ts): it pulls away, tops out, brakes, reverses and turns like the Bajaj RE on its spec
// sheet, leans the right way, and never ends up inside anything. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Walls } from '../src/walls.ts';
import { footprint, footprintClear, newMotion, RE, steerLimit, stepKeke, type DriveControls, type DriveWorld, type Motion, type Person } from '../src/driving.ts';
import type { Carrier } from '../src/seating.ts';
import type { Rect } from '../src/collision.ts';

const DT = 1 / 60;
const BOUNDS: Rect = { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 };
const open = (over: Partial<DriveWorld> = {}): DriveWorld => ({ colliders: [], walls: new Walls([]), bounds: BOUNDS, ground: () => 0, ...over });
const ctl = (pedal: number, steer = 0, handbrake = false): DriveControls => ({ pedal, steer, handbrake });

function keke(): { c: Carrier; m: Motion } {
  const m = newMotion();
  m.engine = true;
  m.started = 5; // warmed up
  return { c: { x: 0, z: 0, yaw: 0 }, m };
}

/** Drives for `seconds`, calling `each` after every frame. */
function drive(c: Carrier, m: Motion, k: DriveControls | null, seconds: number, world = open(), each?: (t: number) => void, people: Person[] = []): void {
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    stepKeke(c, m, k, world, DT, people);
    each?.(t + DT);
  }
}

const kmh = (v: number) => v * 3.6;

test('flat out from a stop: about 2 m/s² away, 40 km/h in 5-9 s, and it tops out at the spec 65 km/h', () => {
  const { c, m } = keke();
  drive(c, m, ctl(1), 1);
  assert.ok(m.speed > 1.6 && m.speed < 2.6, `after 1 s: ${m.speed.toFixed(2)} m/s`);
  let t40 = -1;
  const k = keke();
  drive(k.c, k.m, ctl(1), 60, open(), (t) => {
    if (t40 < 0 && kmh(k.m.speed) >= 40) t40 = t;
  });
  assert.ok(t40 > 5 && t40 < 9, `0-40 km/h in ${t40.toFixed(1)} s`);
  assert.ok(kmh(k.m.speed) > 62 && kmh(k.m.speed) < 68, `top speed ${kmh(k.m.speed).toFixed(1)} km/h`);
  assert.ok(Math.abs(k.c.x) < 1e-6 && k.c.z > 500, 'straight ahead is +z at yaw 0');
});

test('more passengers, slower away', () => {
  const alone = keke();
  const full = keke();
  for (let t = 0; t < 4; t += DT) {
    stepKeke(alone.c, alone.m, ctl(1), open(), DT, [], 0);
    stepKeke(full.c, full.m, ctl(1), open(), DT, [], 3);
  }
  assert.ok(full.m.speed < alone.m.speed * 0.9, `${full.m.speed.toFixed(2)} vs ${alone.m.speed.toFixed(2)} m/s`);
});

test('the brakes stop it from 50 km/h in under 25 m, and it stays stopped', () => {
  const { c, m } = keke();
  m.speed = 50 / 3.6;
  m.gear = 4;
  const z0 = c.z;
  let t = 0;
  for (; m.speed > 0 && t < 10; t += DT) stepKeke(c, m, ctl(-1), open(), DT);
  assert.ok(t < 3.5, `stopped after ${t.toFixed(1)} s`);
  assert.ok(c.z - z0 < 25 && c.z - z0 > 12, `stopped in ${(c.z - z0).toFixed(1)} m`);
  drive(c, m, ctl(-1), 0.3);
  assert.equal(m.speed, 0, 'still held there: braking to a stop does not roll straight on into reverse');
  assert.notEqual(m.gear, -1);
});

test('nobody driving: the parking brake holds it; off the throttle it coasts down', () => {
  const parked = keke();
  parked.m.speed = 3;
  drive(parked.c, parked.m, null, 2);
  assert.equal(parked.m.speed, 0);
  const coast = keke();
  coast.m.speed = 10;
  drive(coast.c, coast.m, ctl(0), 3);
  assert.ok(coast.m.speed < 9 && coast.m.speed > 4, `coasting: ${coast.m.speed.toFixed(2)} m/s after 3 s`);
  drive(coast.c, coast.m, ctl(0), 30);
  assert.equal(coast.m.speed, 0, 'and comes to a stop');
});

test('back at a stop is reverse: slowly backwards, at most about 13 km/h; forward then brakes it', () => {
  const { c, m } = keke();
  drive(c, m, ctl(-1), 8);
  assert.ok(m.speed < -2 && m.speed >= -RE.reverse.top - 1e-9, `reversing at ${m.speed.toFixed(2)} m/s`);
  assert.equal(m.gear, -1, 'in reverse');
  assert.ok(c.z < -5, 'went backwards');
  drive(c, m, ctl(1), 1.2);
  assert.ok(m.speed > -0.5, 'forward brakes a reversing keke');
});

test('full lock at walking pace: the front wheel goes round the spec 2.88 m turning circle', () => {
  const { c, m } = keke();
  const pts: { x: number; z: number }[] = [];
  // creep at about 1.5 m/s, bars hard left
  drive(c, m, ctl(0.3, 1), 2);
  drive(c, m, ctl(0.25, 1), 14, open(), () => {
    pts.push({ x: c.x + Math.sin(c.yaw) * RE.frontAxle, z: c.z + Math.cos(c.yaw) * RE.frontAxle });
    m.speed = Math.min(m.speed, 1.5);
  });
  assert.ok(Math.abs(m.steer - RE.steerMax) < 1e-6, 'full lock');
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cz = pts.reduce((s, p) => s + p.z, 0) / pts.length;
  const r = pts.reduce((s, p) => s + Math.hypot(p.x - cx, p.z - cz), 0) / pts.length;
  assert.ok(Math.abs(r - 2.88) < 0.12, `front wheel turning radius ${r.toFixed(2)} m`);
  assert.ok(cx > 0, 'bars to the left turn it left (+x is its left at yaw 0)');
});

test('at speed the bars only turn as far as keeps it on three wheels (under 0.5 g sideways)', () => {
  for (const v of [6, 10, 14, 17]) {
    const { c, m } = keke();
    m.speed = v;
    m.gear = 4;
    let worst = 0;
    let yaw = c.yaw;
    drive(c, m, ctl(1, -1), 3, open(), () => {
      const rate = Math.atan2(Math.sin(c.yaw - yaw), Math.cos(c.yaw - yaw)) / DT;
      yaw = c.yaw;
      worst = Math.max(worst, Math.abs(m.speed * rate));
    });
    assert.ok(worst < 0.5 * 9.81, `${kmh(v).toFixed(0)} km/h: ${(worst / 9.81).toFixed(2)} g`);
    assert.ok(worst > 0.3 * 9.81, `but it does turn: ${(worst / 9.81).toFixed(2)} g`);
  }
  assert.ok(steerLimit(0.5) === RE.steerMax && steerLimit(15) < 0.05);
});

test('it leans out of a turn, squats pulling away and dips its nose braking', () => {
  const turn = keke();
  turn.m.speed = 8;
  turn.m.gear = 3;
  drive(turn.c, turn.m, ctl(0.6, 1), 1.5); // turning left: it leans right, so its left side rises
  assert.ok((turn.c.roll ?? 0) > 0.01, `roll ${turn.c.roll}`);
  const away = keke();
  drive(away.c, away.m, ctl(1), 0.4);
  assert.ok((away.c.pitch ?? 0) > 0.003, `nose up pulling away: ${away.c.pitch}`);
  const stop = keke();
  stop.m.speed = 12;
  drive(stop.c, stop.m, ctl(-1), 0.5);
  assert.ok((stop.c.pitch ?? 0) < -0.01, `nose down braking: ${stop.c.pitch}`);
  assert.ok(Math.abs(away.c.roll ?? 0) < 1e-3, 'no roll going straight');
});

/** A wall `len` long and 0.3 thick across the way at distance `d`, turned `deg` from square on. */
function wallAhead(d: number, deg: number, len = 30): number[] {
  const a = (deg * Math.PI) / 180;
  const ux = Math.cos(a);
  const uz = -Math.sin(a); // along the wall
  const nx = Math.sin(a);
  const nz = Math.cos(a); // through it
  const out: number[] = [];
  for (const [s, t] of [[-len / 2, 0], [len / 2, 0], [len / 2, 0.3], [-len / 2, 0.3]]) out.push(ux * s + nx * (d + t), uz * s + nz * (d + t));
  return out;
}

test('straight at a wall flat out: it stops against it, never in it, with a bump', () => {
  const { c, m } = keke();
  const world = open({ walls: new Walls([wallAhead(40, 0)]) });
  let bump = 0;
  drive(c, m, ctl(1), 12, world, () => {
    assert.ok(footprintClear(c, world), `inside the wall at z ${c.z.toFixed(2)}`);
    bump = Math.max(bump, m.hit);
  });
  assert.ok(m.speed < 0.5, `pinned against it: ${m.speed.toFixed(2)} m/s`);
  assert.ok(c.z + 1.33 > 39.5 && c.z + 1.33 < 40.01, `nose at ${(c.z + 1.33).toFixed(2)} (wall at 40)`);
  assert.ok(bump > 8, `hit at ${bump.toFixed(1)} m/s`);
});

test('glancing off a wall at 25 degrees it slides along, keeping most of its speed', () => {
  const { c, m } = keke();
  const world = open({ walls: new Walls([wallAhead(12, 65, 200)]) }); // the wall runs 25° off the way it's going
  m.speed = 8;
  m.gear = 3;
  let touched = false;
  drive(c, m, ctl(0.5), 4, world, () => {
    assert.ok(footprintClear(c, world));
    if (m.hit > 0) touched = true;
  });
  assert.ok(touched, 'it reached the wall');
  assert.ok(m.speed > 3, `still moving along it at ${m.speed.toFixed(2)} m/s`);
});

test('driven anyhow round a yard of boxes and posts, it never ends up in one or out of the world', () => {
  const boxes: Rect[] = [];
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 40; i++) {
    const x = (rand() - 0.5) * 60;
    const z = (rand() - 0.5) * 60;
    if (Math.hypot(x, z) < 4) continue;
    const w = 0.2 + rand() * 4;
    const d = 0.2 + rand() * 4;
    boxes.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  }
  // posts at any angle (rings), none on the start
  const posts: number[][] = [];
  for (let i = 0; i < 30; i++) {
    const [ox, oz] = [(rand() - 0.5) * 60, (rand() - 0.5) * 60];
    const post = wallAhead(0, rand() * 90, 0.4).map((v, j) => v + (j % 2 ? oz : ox));
    if (footprintClear({ x: 0, z: 0, yaw: 0 }, open({ walls: new Walls([post]) }))) posts.push(post);
  }
  const world = open({ colliders: boxes, walls: new Walls(posts), bounds: { minX: -35, maxX: 35, minZ: -35, maxZ: 35 } });
  const { c, m } = keke();
  assert.ok(footprintClear(c, world), 'starts clear');
  let k = ctl(1);
  for (let t = 0; t < 120; t += DT) {
    if (rand() < 0.02) k = ctl(rand() * 2 - 0.6, rand() * 2 - 1, rand() < 0.05);
    stepKeke(c, m, k, world, rand() < 0.01 ? 0.1 : DT); // now and then a long frame
    assert.ok(footprintClear(c, world), `inside something at ${c.x.toFixed(2)}, ${c.z.toFixed(2)} (t ${t.toFixed(2)})`);
  }
});

test('it stops for somebody in the road, and drives on once they have stepped aside', () => {
  const { c, m } = keke();
  const person = { x: 0.2, z: 15 };
  const people = [person];
  let blocked = false;
  drive(c, m, ctl(1), 6, open(), () => {
    for (const p of footprint(c)) assert.ok(Math.hypot(p.x - person.x, p.z - person.z) > 0.6, 'ran into them');
    if (m.blocked) blocked = true;
  }, people);
  assert.ok(blocked && m.speed < 0.1, 'stopped for them');
  person.x = 5; // gone
  drive(c, m, ctl(1), 2, open(), undefined, people);
  assert.ok(m.speed > 2, 'on again');
});

test("a keke's own outline doesn't stop it; another keke's does", () => {
  const { c, m } = keke();
  const walls = new Walls([]);
  const ring = (s: Carrier) => [s.x - 0.65, s.z - 1.33, s.x + 0.65, s.z - 1.33, s.x + 0.65, s.z + 1.33, s.x - 0.65, s.z + 1.33];
  walls.setMoving(c, [ring(c)]);
  const other: Carrier = { x: 0, z: 10, yaw: 0 };
  walls.setMoving(other, [ring(other)]);
  const world = open({ walls });
  drive(c, m, ctl(1), 5, world, () => walls.setMoving(c, [ring(c)]));
  assert.ok(c.z > 7 && c.z < 7.4, `stopped nose to tail behind the other one: z ${c.z.toFixed(2)}`);
  walls.setMoving(other, null); // it drives off
  drive(c, m, ctl(1), 2, world);
  assert.ok(c.z > 9, 'and the way is clear');
});

test('it rides up a kerb with a jolt and sits level on top', () => {
  const { c, m } = keke();
  const kerb = (x: number, z: number) => (z > 6 ? 0.15 : 0.06);
  const world = open({ ground: kerb });
  m.y = 0.06;
  let peak = 0;
  let pitched = 0;
  drive(c, m, ctl(0.5), 6, world, () => {
    peak = Math.max(peak, c.y ?? 0);
    pitched = Math.max(pitched, c.pitch ?? 0);
  });
  assert.ok(c.z > 10, 'over it');
  assert.ok(Math.abs((c.y ?? 0) - 0.15) < 0.01, `on top: ${c.y}`);
  assert.ok(pitched > 0.02, 'front wheel up first: nose up');
  assert.ok(peak < 0.25, `no launch: peak ${peak.toFixed(3)}`);
});

test('the engine idles, revs up through four gears flat out, and stops when nobody drives', () => {
  const { c, m } = keke();
  drive(c, m, ctl(0), 1);
  assert.ok(Math.abs(m.rpm - RE.idle) < 50, `idle ${m.rpm.toFixed(0)}`);
  const gears = new Set<number>();
  let maxRpm = 0;
  drive(c, m, ctl(1), 40, open(), () => {
    gears.add(m.gear);
    maxRpm = Math.max(maxRpm, m.rpm);
  });
  assert.deepEqual([...gears].sort(), [1, 2, 3, 4]);
  assert.ok(maxRpm < 5900, `revs ${maxRpm.toFixed(0)}`);
  m.engine = false;
  drive(c, m, null, 3);
  assert.equal(m.rpm, 0);
});

test('a cold start whirrs up to idle in under a second', () => {
  const m = newMotion();
  m.engine = true;
  const c: Carrier = { x: 0, z: 0, yaw: 0 };
  stepKeke(c, m, ctl(0), open(), 0.1);
  assert.ok(m.rpm < RE.idle * 0.5, `turning over at ${m.rpm.toFixed(0)}`);
  drive(c, m, ctl(0), 1);
  assert.ok(Math.abs(m.rpm - RE.idle) < 80, `idling at ${m.rpm.toFixed(0)}`);
});
