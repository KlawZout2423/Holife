// Driving a keke (src/driving.ts): it pulls away, tops out, brakes, reverses and turns like the Bajaj RE on its spec
// sheet, leans the right way, and never ends up inside anything. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Walls } from '../src/walls.ts';
import { angleDiff, footprint, footprintClear, newMotion, RE, REPAIR, repairCost, steerLimit, stepKeke, stepVehicle, tipAccel, type DriveControls, type DriveWorld, type Motion, type Person } from '../src/driving.ts';
import { CAR_SPECS } from '../src/scene/vehicleSpecs.ts';
import type { GroundKind } from '../src/ground.ts';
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

test('at 30 km/h it brakes for somebody standing in the road ahead, not a dead stop, and never touches them', () => {
  const { c, m } = keke();
  m.speed = 30 / 3.6;
  m.gear = 2;
  const person = { x: 0.3, z: 25 };
  let worst = 0;
  let v = m.speed;
  drive(c, m, ctl(1), 6, open(), () => {
    worst = Math.max(worst, (v - m.speed) / DT);
    v = m.speed;
    for (const p of footprint(c)) assert.ok(Math.hypot(p.x - person.x, p.z - person.z) > 0.95, 'ran into them');
  }, [person]);
  assert.ok(m.speed < 0.1, `stopped for them (${kmh(m.speed).toFixed(1)} km/h)`);
  assert.ok(worst < 7, `slowed at most ${worst.toFixed(1)} m/s² in a frame: the brakes, not a wall`);
});

// A wall across the road at z = 20 (Phase 4: damage).
const wall = (): DriveWorld => open({ colliders: [{ minX: -10, maxX: 10, minZ: 20, maxZ: 21 }] });

test('a crash into a wall at 30 km/h dents it once; nudging a wall at walking pace does no harm', () => {
  const hard = keke();
  hard.m.speed = 30 / 3.6;
  drive(hard.c, hard.m, ctl(1), 4, wall());
  assert.ok(hard.m.condition < 0.85 && hard.m.condition > 0.5, `crashed: condition ${hard.m.condition.toFixed(2)}`);
  const after = hard.m.condition;
  drive(hard.c, hard.m, ctl(1), 3, wall()); // still pushing against it: no fresh impact
  assert.equal(hard.m.condition, after, 'pressing on the wall is not another crash');
  const soft = keke();
  soft.m.speed = 1;
  soft.c.z = 17;
  drive(soft.c, soft.m, ctl(0.2), 4, wall());
  assert.equal(soft.m.condition, 1, 'a nudge');
});

test('a battered keke pulls away slower, and a repaired one is as good as new', () => {
  const time = (condition: number) => {
    const { c, m } = keke();
    m.condition = condition;
    let t = 0;
    drive(c, m, ctl(1), 20, open(), (s) => { if (!t && m.speed >= 30 / 3.6) t = s; });
    return t;
  };
  assert.ok(time(0.4) > time(1) * 1.2, `0-30 km/h: ${time(0.4).toFixed(1)} s battered vs ${time(1).toFixed(1)} s new`);
  assert.equal(repairCost(1), 0);
  assert.equal(repairCost(0.5), 50 * REPAIR.perPoint, 'priced by the point');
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

// --- grip, slides and the wheel that lifts -----------------------------------------------------------------------

/** The same world, every square of it one kind of ground. */
const on = (kind: GroundKind): DriveWorld => open({ surface: () => kind });

/** Drives a circle at `v` m/s with the bars hard over to the left; the turn's radius (m) and the worst slide. */
function circle(world: DriveWorld, v: number, pedal = 0.25, seconds = 6, steer = 1, steady = false): { radius: number; slide: number; lift: number } {
  const { c, m } = keke();
  m.speed = v;
  m.gear = 3;
  let slide = 0;
  let lift = 0;
  const pts: { x: number; z: number }[] = [];
  drive(c, m, ctl(pedal, steer), seconds, world, (t) => {
    if (steady) m.speed = v; // held at v: rougher ground rolls harder, and a slower keke turns tighter anyway
    slide = Math.max(slide, Math.abs(m.slip));
    lift = Math.max(lift, m.lift);
    if (t > seconds - 2) pts.push({ x: c.x, z: c.z });
  });
  // the radius of the last two seconds' arc: the circle through its ends and middle
  const [a, b, d] = [pts[0], pts[Math.floor(pts.length / 2)], pts[pts.length - 1]];
  const ab = Math.hypot(a.x - b.x, a.z - b.z);
  const bd = Math.hypot(b.x - d.x, b.z - d.z);
  const ad = Math.hypot(a.x - d.x, a.z - d.z);
  const area2 = Math.abs((b.x - a.x) * (d.z - a.z) - (d.x - a.x) * (b.z - a.z));
  return { radius: (ab * bd * ad) / (2 * area2), slide, lift };
}

test('on dry tarmac it holds its line at the steering limit: no slide', () => {
  const r = circle(on('asphalt'), 10);
  assert.ok(r.slide < 0.1, `slide ${r.slide.toFixed(2)} m/s`);
});

test('on grass the tyres give up first: it slides wide and the turn opens up', () => {
  const tarmac = circle(on('asphalt'), 10, 0.25, 6, 1, true);
  const grass = circle(on('grass'), 10, 0.25, 6, 1, true);
  assert.ok(grass.slide > 0.4, `slide ${grass.slide.toFixed(2)} m/s`);
  assert.ok(grass.radius > tarmac.radius * 1.08, `grass ${grass.radius.toFixed(1)} m against tarmac ${tarmac.radius.toFixed(1)} m`);
});

test('on laterite it holds a gentle turn but steps out under power at the limit', () => {
  assert.ok(circle(on('earth'), 8, 0, 4, 0.7).slide < 0.1, 'coasting round: grips');
  assert.ok(circle(on('earth'), 6, 1, 3).slide > 0.15, 'flat out at full lock: slides');
});

test('let go of the bars and a slide dies away; it never spins', () => {
  const { c, m } = keke();
  const world = on('grass');
  m.speed = 11;
  m.gear = 3;
  drive(c, m, ctl(1, 1), 3, world, () => {
    // the slide never turns it more than slideMax from the way it's going
    assert.ok(Math.abs(m.slip) <= Math.tan(RE.slideMax) * Math.abs(m.speed) + 1e-9, `slip ${m.slip.toFixed(2)} at ${m.speed.toFixed(1)} m/s`);
  });
  assert.ok(Math.abs(m.slip) > 0.4, `sliding: ${m.slip.toFixed(2)}`);
  drive(c, m, ctl(0.3, 0), 2.5, world);
  assert.ok(Math.abs(m.slip) < 0.05, `straightened up: ${m.slip.toFixed(3)} m/s`);
});

test('braking on laterite or grass takes longer than on tarmac', () => {
  const stop = (world: DriveWorld) => {
    const { c, m } = keke();
    m.speed = 50 / 3.6;
    drive(c, m, ctl(-1), 6, world);
    return c.z;
  };
  const tarmac = stop(on('asphalt'));
  const earth = stop(on('earth'));
  const grass = stop(on('grass'));
  assert.ok(earth > tarmac * 1.05 && grass > earth, `tarmac ${tarmac.toFixed(1)} m, laterite ${earth.toFixed(1)} m, grass ${grass.toFixed(1)} m`);
});

test('the delta keke tips at about half a g, and passengers barely change it', () => {
  const alone = tipAccel(0) / 9.81;
  assert.ok(alone > 0.5 && alone < 0.56, `driver only: ${alone.toFixed(3)} g`);
  assert.ok(tipAccel(3) < tipAccel(0) && tipAccel(3) / 9.81 > 0.48, `full: ${(tipAccel(3) / 9.81).toFixed(3)} g`);
});

test('cornering hard lifts the inside back wheel a little; it never rolls; straight, nothing lifts', () => {
  const hard = circle(on('asphalt'), 14, 0.4, 3);
  assert.ok(hard.lift > 0.03, `left turn lifts the left side: ${hard.lift.toFixed(3)} rad`);
  assert.ok(hard.lift <= RE.liftMax + 1e-9, `at most liftMax: ${hard.lift.toFixed(3)}`);
  const gentle = circle(on('asphalt'), 2.5, 0, 2);
  assert.ok(gentle.lift < 0.005, `walking pace: ${gentle.lift.toFixed(4)}`);
  const { c, m } = keke();
  drive(c, m, ctl(1), 4, on('asphalt'));
  assert.equal(m.lift, 0);
  // on grass the tyres slide before the keke can lean that far
  assert.ok(circle(on('grass'), 14, 0.4, 3).lift < hard.lift, 'grass: it slides instead');
});

// --- the downloaded cars share the keke's physics with their own numbers -----------------------------------------

/** Drives any spec the same way `drive()` drives a keke. */
function driveSpec(spec: typeof RE, k: DriveControls, seconds: number, world = open()): { c: Carrier; m: Motion } {
  const c: Carrier = { x: 0, z: 0, yaw: 0 };
  const m = newMotion();
  m.engine = true;
  m.started = 5;
  for (let t = 0; t < seconds - 1e-9; t += DT) stepVehicle(spec, c, m, k, world, DT);
  return { c, m };
}

test('the downloaded cars have their own pull, mass and handling, not the keke\'s', () => {
  const r8 = driveSpec(CAR_SPECS.r8, ctl(1), 5);
  const gt = driveSpec(CAR_SPECS.gt500, ctl(1), 5);
  const bus = driveSpec(CAR_SPECS.bus, ctl(1), 5);
  const kekeRun = driveSpec(RE, ctl(1), 5);
  assert.ok(r8.m.speed > kekeRun.m.speed * 1.4, `R8 ${r8.m.speed.toFixed(1)} vs keke ${kekeRun.m.speed.toFixed(1)} m/s`);
  assert.ok(gt.m.speed > bus.m.speed * 1.3, `GT500 ${gt.m.speed.toFixed(1)} vs bus ${bus.m.speed.toFixed(1)} m/s`);
  assert.ok(bus.m.speed > 1, `the bus still moves: ${bus.m.speed.toFixed(1)} m/s`);
  assert.ok(footprint({ x: 0, z: 0, yaw: 0 }, CAR_SPECS.bus).length > footprint({ x: 0, z: 0, yaw: 0 }).length);
});

test('a bus stays out of a wall by its own footprint', () => {
  const spec = CAR_SPECS.bus;
  const world = open({ walls: new Walls([wallAhead(30, 0)]) });
  const c: Carrier = { x: 0, z: 0, yaw: 0 };
  const m = newMotion();
  m.engine = true;
  m.started = 5;
  for (let t = 0; t < 12; t += DT) {
    stepVehicle(spec, c, m, ctl(1), world, DT);
    assert.ok(footprintClear(c, world, world.colliders, spec), `bus inside the wall at ${c.z.toFixed(2)}`);
  }
  assert.ok(c.z > 23 && c.z < 26, `stopped with its nose at the wall: z ${c.z.toFixed(2)}`);
});

test('stepKeke is exactly stepVehicle with the RE spec', () => {
  const a: { c: Carrier; m: Motion } = { c: { x: 0, z: 0, yaw: 0 }, m: newMotion() };
  const b: { c: Carrier; m: Motion } = { c: { x: 0, z: 0, yaw: 0 }, m: newMotion() };
  a.m.engine = b.m.engine = true;
  a.m.started = b.m.started = 5;
  const world = open({ surface: () => 'asphalt', ground: (x, z) => (z > 20 ? 0.15 : 0.06) });
  for (let i = 0; i < 600; i++) {
    const k = ctl(Math.sin(i / 17) * 0.8, Math.sin(i / 41), i % 130 === 0);
    stepKeke(a.c, a.m, k, world, DT);
    stepVehicle(RE, b.c, b.m, k, world, DT);
  }
  assert.deepEqual(b, a, 'the keke entry point is unchanged by the generalisation');
});

// --- a car drives like a car: its own steering, ABS, and no auto-brake for the player ---------------------------

/** A car already rolling at `v` m/s straight up +z. */
function rolling(spec: typeof RE, v: number): { c: Carrier; m: Motion } {
  const c: Carrier = { x: 0, z: 0, yaw: 0 };
  const m = newMotion();
  m.engine = true;
  m.started = 5;
  m.speed = v;
  return { c, m };
}

test('a car steers with its own lock and grip, not the keke\'s', () => {
  const r8 = CAR_SPECS.r8;
  assert.notEqual(steerLimit(15, r8), steerLimit(15, RE), 'the R8 and the keke have different limits at 15 m/s');
  const { c, m } = rolling(r8, 15);
  for (let t = 0; t < 1; t += DT) stepVehicle(r8, c, m, ctl(0.3, 1), open(), DT);
  assert.ok(Math.abs(m.steer - steerLimit(Math.abs(m.speed), r8)) < 0.02, `wheels at ${m.steer.toFixed(3)}, the R8's limit ${steerLimit(Math.abs(m.speed), r8).toFixed(3)}`);
  assert.ok(Math.abs(m.slip) < 0.05, `a car turning within its grip doesn't slide (slip ${m.slip.toFixed(3)} m/s)`);
});

test('with ABS a car braking hard into a bend still turns; without it, it slides on', () => {
  const turned = (abs: boolean): number => {
    const spec = { ...CAR_SPECS.gt500, abs };
    const { c, m } = rolling(spec, 18);
    for (let t = 0; t < 0.8; t += DT) stepVehicle(spec, c, m, ctl(-1, 1), open(), DT);
    return c.yaw;
  };
  const withAbs = turned(true);
  const without = turned(false);
  assert.ok(withAbs > without * 1.5 && withAbs > 0.15, `ABS turned it ${withAbs.toFixed(2)} rad, locked wheels ${without.toFixed(2)} rad`);
});

test('the player\'s car is never auto-braked for people; an AI driver slows for them', () => {
  const spec = CAR_SPECS.r8;
  const ahead: Person[] = [{ x: 0, z: 22 }];
  const run = (player: boolean): Motion => {
    const { c, m } = rolling(spec, 10);
    for (let t = 0; t < 0.5; t += DT) stepVehicle(spec, c, m, ctl(1), open(), DT, ahead, 0, player);
    return m;
  };
  const mine = run(true);
  const ai = run(false);
  assert.ok(mine.speed > 10, `the player's car keeps pulling: ${mine.speed.toFixed(1)} m/s`);
  assert.ok(ai.speed < 10, `the AI car eases off: ${ai.speed.toFixed(1)} m/s`);

  // Right in front of the player's car too: no automatic brake grabs the pedals...
  const close: Person[] = [{ x: 0, z: 9 }];
  const { c, m } = rolling(spec, 10);
  for (let t = 0; t < 0.2; t += DT) stepVehicle(spec, c, m, ctl(1), open(), DT, close, 0, true);
  assert.ok(m.speed > 10 && !m.blocked, `the player keeps driving at them: ${m.speed.toFixed(1)} m/s`);
  // ...but the car still refuses to drive through somebody: contact stops it short.
  for (let t = 0; t < 3; t += DT) stepVehicle(spec, c, m, ctl(1), open(), DT, close, 0, true);
  assert.ok(m.speed < 0.5 && c.z < 9 - spec.footprint.z[3] - spec.footprint.r, `stopped short of them at z ${c.z.toFixed(2)}`);
});

test('the player\'s keke is not auto-braked for people either; an AI keke slows for them', () => {
  const ahead: Person[] = [{ x: 0, z: 22 }];
  const run = (player: boolean): Motion => {
    const { c, m } = keke();
    m.speed = 10;
    m.gear = 4;
    for (let t = 0; t < 0.5; t += DT) stepKeke(c, m, ctl(1), open(), DT, ahead, 0, player);
    return m;
  };
  const mine = run(true);
  const ai = run(false);
  assert.ok(mine.speed > 10, `the player's keke keeps pulling: ${mine.speed.toFixed(1)} m/s`);
  assert.ok(ai.speed < 10, `the AI keke eases off: ${ai.speed.toFixed(1)} m/s`);
});

// --- handling: smooth at speed, quick when parking, handbrake turns, rough ground, hills, a brisk reverse --------

test('a car\'s wheel comes on smoothly at speed (no twitch) and quickly at parking pace', () => {
  const r8 = CAR_SPECS.r8;
  /** Seconds for the wheels to reach 95% of the limit at a steady `v`, the wheel hard over from straight. */
  const reach = (v: number): number => {
    const { c, m } = rolling(r8, v);
    const lim = steerLimit(v, r8);
    let t = 0;
    while (m.steer < 0.95 * lim && t < 3) {
      stepVehicle(r8, c, m, ctl(0.2, 1), open(), DT);
      m.speed = v;
      t += DT;
    }
    return t;
  };
  const parking = reach(2);
  const fast = reach(25);
  assert.ok(parking < 0.3, `full lock at parking pace in ${parking.toFixed(2)} s`);
  assert.ok(fast > 0.25 && fast < 0.8, `at 90 km/h the wheel takes ${fast.toFixed(2)} s to come on`);
});

test('a car pulled round on the handbrake swings its tail out and turns far tighter, then gathers itself', () => {
  const spec = CAR_SPECS.gt500;
  const turn = (handbrake: boolean) => {
    const { c, m } = rolling(spec, 14);
    let slip = 0;
    for (let t = 0; t < 1.2; t += DT) {
      stepVehicle(spec, c, m, ctl(0, 1, handbrake), on('asphalt'), DT);
      slip = Math.max(slip, Math.abs(m.slip));
    }
    return { c, m, slip };
  };
  const plain = turn(false);
  const hand = turn(true);
  assert.ok(hand.c.yaw > 1.2 && hand.c.yaw > plain.c.yaw * 1.6, `handbrake turned it ${hand.c.yaw.toFixed(2)} rad, the wheel alone ${plain.c.yaw.toFixed(2)} rad`);
  assert.ok(hand.slip > 2, `the tail stepped out: ${hand.slip.toFixed(2)} m/s`);
  // handbrake off, wheel straight, a little throttle: it straightens up without spinning
  const yaw = hand.c.yaw;
  for (let t = 0; t < 2.5; t += DT) stepVehicle(spec, hand.c, hand.m, ctl(0.3, 0), on('asphalt'), DT);
  assert.ok(Math.abs(hand.m.slip) < 0.3, `gathered: slip ${hand.m.slip.toFixed(2)} m/s`);
  assert.ok(Math.abs(angleDiff(hand.c.yaw, yaw)) < 1.2, `no spin: it turned ${angleDiff(hand.c.yaw, yaw).toFixed(2)} rad more`);
});

test('on laterite and grass a car rides rough and loses speed; on tarmac it rides smooth', () => {
  const r8 = CAR_SPECS.r8;
  const ride = (kind: GroundKind) => {
    const { c, m } = rolling(r8, 12);
    let [lo, hi] = [Infinity, -Infinity];
    for (let t = 0; t < 3; t += DT) {
      stepVehicle(r8, c, m, ctl(0), on(kind), DT);
      if (t > 0.5) [lo, hi] = [Math.min(lo, c.pitch ?? 0), Math.max(hi, c.pitch ?? 0)];
    }
    return { shake: hi - lo, speed: m.speed };
  };
  const tarmac = ride('asphalt');
  const earth = ride('earth');
  const grass = ride('grass');
  assert.ok(tarmac.shake < 0.002, `tarmac pitches ${tarmac.shake.toFixed(4)} rad`);
  assert.ok(earth.shake > 0.01 && grass.shake > 0.01, `laterite ${earth.shake.toFixed(4)}, grass ${grass.shake.toFixed(4)} rad`);
  assert.ok(earth.speed < tarmac.speed - 0.5 && grass.speed < earth.speed, `coasting 3 s: tarmac ${tarmac.speed.toFixed(1)}, laterite ${earth.speed.toFixed(1)}, grass ${grass.speed.toFixed(1)} m/s`);
});

test('uphill a car slows, downhill it runs on, and the parking brake holds it on the slope', () => {
  const r8 = CAR_SPECS.r8;
  const hill = open({ ground: (_x, z) => 0.1 * z, surface: () => 'asphalt' }); // a 10% grade, up towards +z
  const coast = (yaw: number, world: DriveWorld) => {
    const { c, m } = rolling(r8, 12);
    c.yaw = yaw;
    for (let t = 0; t < 3; t += DT) stepVehicle(r8, c, m, ctl(0), world, DT);
    return m.speed;
  };
  const flat = coast(0, on('asphalt'));
  const up = coast(0, hill);
  const down = coast(Math.PI, hill);
  assert.ok(up < flat - 1.5 && down > flat + 1.5, `after 3 s: up ${up.toFixed(1)}, flat ${flat.toFixed(1)}, down ${down.toFixed(1)} m/s`);
  const c: Carrier = { x: 0, z: 0, yaw: 0 };
  const m = newMotion();
  for (let t = 0; t < 5; t += DT) stepVehicle(r8, c, m, null, hill, DT);
  assert.ok(Math.abs(c.z) < 0.05, `parked on the slope it stays put: moved ${c.z.toFixed(3)} m`);
});

test('a car backs up briskly: past 15 km/h within 2.5 s, topping out under 35 km/h', () => {
  for (const spec of [CAR_SPECS.r8, CAR_SPECS.gt500]) {
    const soon = driveSpec(spec, ctl(-1), 2.5);
    assert.ok(soon.m.speed < -15 / 3.6, `${spec.name}: ${kmh(soon.m.speed).toFixed(1)} km/h after 2.5 s`);
    const late = driveSpec(spec, ctl(-1), 10);
    assert.ok(late.m.speed > -35 / 3.6, `${spec.name}: tops out at ${kmh(late.m.speed).toFixed(1)} km/h`);
  }
});

test('the bus pulls away cleanly on tarmac, laterite and grass, and reverses everywhere without stalling', () => {
  const bus = CAR_SPECS.bus;
  for (const kind of ['asphalt', 'earth', 'grass'] as const) {
    const fwd = driveSpec(bus, ctl(1), 6, on(kind));
    assert.ok(fwd.m.speed > 7, `bus forward on ${kind}: ${kmh(fwd.m.speed).toFixed(1)} km/h`);
    const rev = driveSpec(bus, ctl(-1), 4, on(kind));
    const minRev = kind === 'grass' ? -1.8 : -2.5;
    assert.ok(rev.m.speed < minRev && rev.c.z < -3, `bus reverse on ${kind}: ${rev.m.speed.toFixed(2)} m/s, z ${rev.c.z.toFixed(2)}`);
  }
  // Downhill (6% grade facing +z): holding reverse backs up instead of creeping forward.
  const downhill = open({ ground: (_x, z) => -0.06 * z, surface: () => 'earth' });
  const revHill = driveSpec(bus, ctl(-1), 4, downhill);
  assert.ok(revHill.m.speed < -1 && revHill.c.z < -1.5, `bus reverses on downhill laterite: ${revHill.m.speed.toFixed(2)} m/s, z ${revHill.c.z.toFixed(2)}`);
});

test('pinned against a wall (forward or reverse), wheels do not keep spinning in place', () => {
  const w = open({ walls: new Walls([wallAhead(5, 0)]) });
  const { c, m } = keke();
  drive(c, m, ctl(1), 3, w);
  const spinAtWall = m.spin;
  drive(c, m, ctl(1), 1, w);
  assert.ok(Math.abs(m.spin - spinAtWall) < 0.05, `wheels stayed still against wall: delta ${(m.spin - spinAtWall).toFixed(3)}`);
  // Backing away from the wall still reverses cleanly.
  drive(c, m, ctl(-1), 2.5, w);
  assert.ok(m.speed < -1.5 && c.z < 2.5, `backed away cleanly: speed ${m.speed.toFixed(2)}, z ${c.z.toFixed(2)}`);
});
