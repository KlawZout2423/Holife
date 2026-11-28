// The keke (keke.ts, public/models/keke.glb from tools/build_keke.py): the model matches the Bajaj RE it is built
// from and the numbers the game uses, and a person can get into every seat of the kekes parked in the world.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { driverEye, KEKE, KekeFleet, kekeOutlines, kekeRoof, kekeRoofTop, kekeSeats, kekesIn, kekeToWorld, type KekeSpot } from '../src/scene/keke.ts';
import { standSpot, type Seat } from '../src/seating.ts';
import { PLAYER_RADIUS } from '../src/player.ts';
import { Walls } from '../src/walls.ts';
import { overlapsAny } from '../src/collision.ts';
import { buildWorld, type WorldInfo } from '../src/world.ts';
import { newMotion } from '../src/driving.ts';

interface Gltf {
  nodes: { name: string; translation?: number[]; mesh?: number }[];
  meshes: { primitives: { attributes: { POSITION: number }; material?: number }[] }[];
  accessors: { min?: number[]; max?: number[] }[];
  materials: { name: string }[];
}

function readGlb(path: string): Gltf {
  const buf = readFileSync(path);
  assert.equal(buf.toString('ascii', 0, 4), 'glTF');
  const length = buf.readUInt32LE(12);
  assert.equal(buf.toString('ascii', 16, 20), 'JSON');
  return JSON.parse(buf.toString('utf8', 20, 20 + length)) as Gltf;
}

const glb = readGlb('public/models/keke.glb');
const node = (name: string) => {
  const n = glb.nodes.find((x) => x.name === name);
  assert.ok(n, `keke.glb has a node "${name}"`);
  return n;
};

test('keke.glb has the parts keke.ts draws, in materials it knows', () => {
  for (const name of ['body', 'wheel_front', 'wheel_rear_left', 'wheel_rear_right']) node(name);
  for (const name of ['sticker_rear', 'sticker_band', 'sticker_plate']) {
    const prims = glb.meshes[node(name).mesh!].primitives;
    assert.ok(prims.every((p) => (p.attributes as Record<string, number>).TEXCOORD_0 !== undefined), `${name} has UVs`);
  }
  const mats = glb.materials.map((m) => m.name);
  for (const m of ['paint', 'glass', 'band', 'chrome', 'rexine', 'rubber', 'plate', 'sticker']) assert.ok(mats.includes(m), m);
  // keke.ts bakes each material into one of its surface kinds; an unknown one would be left out
  const known = ['paint', 'trim', 'rexine', 'canvas', 'vinyl', 'rubber', 'plate', 'band', 'chrome', 'rim', 'steel', 'lens',
    'headlamp', 'tail_lamp', 'lamp_red', 'lamp_amber', 'glass', 'sticker'];
  for (const m of mats) assert.ok(known.includes(m), `keke.ts knows material "${m}"`);
});

test('a keke is light enough to park a dozen of on the HD 520', () => {
  let tris = 0;
  for (const n of glb.nodes) {
    if (n.mesh === undefined) continue;
    for (const p of glb.meshes[n.mesh].primitives) {
      const idx = (p as { indices?: number }).indices!;
      tris += (glb.accessors[idx] as { count: number }).count / 3;
    }
  }
  assert.ok(tris <= KEKE.triangles, `${tris} triangles`);
});

test('keke.glb is the size of a Bajaj RE, front to +z, standing on the ground', () => {
  const body = glb.meshes[node('body').mesh!];
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of body.primitives) {
    const a = glb.accessors[p.attributes.POSITION];
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], a.min![k]);
      hi[k] = Math.max(hi[k], a.max![k]);
    }
  }
  // overall length: the spec's 2658 mm plus the chrome guards front and back
  assert.ok(hi[2] - lo[2] > KEKE.length - 0.02 && hi[2] - lo[2] < KEKE.length + 0.12, `length ${hi[2] - lo[2]}`);
  assert.ok(Math.abs(hi[1] - KEKE.height) < 0.02, `height ${hi[1]}`);
  assert.ok(lo[1] > 0.03, `nothing scrapes the road (lowest point ${lo[1]})`);
  // the body is 1.30 m; only the mirrors stick out further
  assert.ok(hi[0] - lo[0] < KEKE.width + 0.25, `width with mirrors ${hi[0] - lo[0]}`);

  const front = node('wheel_front').translation!;
  const rear = node('wheel_rear_left').translation!;
  assert.ok(front[2] > 0.5, 'the front wheel is towards +z');
  assert.ok(Math.abs(front[2] - rear[2] - KEKE.wheelbase) < 1e-3, 'wheelbase');
  assert.ok(Math.abs(front[1] - 0.204) < 1e-3, 'a 4.00-8 tyre is 408 mm across');
  assert.ok(rear[0] > 0, "the rear-left wheel is on the keke's left, +x when facing +z");
});

test('the seats in keke.ts are where the model puts them', () => {
  for (const s of [...KEKE.seats, KEKE.driver]) {
    const t = node(s.name).translation!;
    assert.ok(Math.hypot(t[0] - s.x, t[1] - s.y, t[2] - s.z) < 1e-3, `${s.name} at ${t}`);
  }
});

test("a keke's frame turns with it like a car's: yaw 0 faces +z, yaw PI/2 faces +x", () => {
  const at = (yaw: number) => kekeToWorld({ x: 10, z: 20, yaw, color: 0, variant: 0 }, 0, 1);
  const a = at(0);
  const b = at(Math.PI / 2);
  assert.ok(Math.abs(a.x - 10) < 1e-9 && Math.abs(a.z - 21) < 1e-9);
  assert.ok(Math.abs(b.x - 11) < 1e-9 && Math.abs(b.z - 20) < 1e-9);
  // everyone sits facing the front: a seated player's front is local -Z, so facing +z is yaw PI
  for (const s of kekeSeats({ x: 0, z: 0, yaw: 0, color: 0, variant: 0 })) assert.ok(Math.abs(Math.abs(s.yaw) - Math.PI) < 1e-9);
});

test('every seat of a lone keke can be reached at any heading: you step into the open cab', () => {
  for (const yaw of [0, 0.4, Math.PI / 2, 2.5, Math.PI, -1.2]) {
    const spot: KekeSpot = { x: 3, z: -7, yaw, color: 0, variant: 0 };
    const walls = new Walls(kekeOutlines(spot));
    for (const seat of kekeSeats(spot)) {
      const stand = standSpot(seat, (x, z) => !walls.overlaps(x, z, PLAYER_RADIUS));
      assert.ok(stand, `a place to stand by the seat at yaw ${yaw}`);
      assert.ok(Math.hypot(stand.x - seat.x, stand.z - seat.z) < 1.0);
    }
  }
});

test('the kekes in the world are solid at nose and back, and every seat can be sat on', () => {
  const scene = new THREE.Scene();
  const world = buildWorld(scene);
  const group = scene.getObjectByName('kekes');
  assert.ok(group, 'the street has kekes');
  // the fleet's seats are world.seats' own (the ones people sit on), a driver's and a bench for three in each
  const fleet = world.kekes!;
  assert.ok(fleet.spots.length >= 4, `${fleet.spots.length} kekes`);
  for (const list of fleet.seats) assert.equal(list.length, KEKE.seats.length + 1);
  const seats: Seat[] = fleet.seats.flat();
  for (const seat of seats) {
    assert.ok(world.seats.includes(seat), 'world.seats has it');
    const clear = (x: number, z: number) =>
      !overlapsAny(x, z, PLAYER_RADIUS, world.colliders) && !world.walls.overlaps(x, z, PLAYER_RADIUS);
    assert.ok(standSpot(seat, clear), `somewhere to stand by the keke seat at (${seat.x.toFixed(1)}, ${seat.z.toFixed(1)})`);
  }
  // you can't walk through a keke: the middle of its back and of its nose are inside walls
  assert.equal(world.kekes, kekesIn(scene), 'world.kekes is the fleet');
  const rings = world.kekes!.spots.flatMap((s) => kekeOutlines(s));
  assert.equal(rings.length, world.kekes!.spots.length * KEKE.solid.length);
  for (const r of rings) {
    const cx = (r[0] + r[2] + r[4] + r[6]) / 4;
    const cz = (r[1] + r[3] + r[5] + r[7]) / 4;
    assert.ok(world.walls.overlaps(cx, cz, PLAYER_RADIUS), 'solid');
  }
});

// The drives below share a world of their own, and put each keke back where it was parked afterwards.
let built: WorldInfo | null = null;
const drivingWorld = () => (built ??= buildWorld(new THREE.Scene()));
const flatOut = { pedal: 1, steer: 0, handbrake: false };

/** Drives keke i flat out for `seconds`; returns the most it moved in one 1/60 s frame and where it got to. */
function driveOff(world: WorldInfo, i: number, seconds: number): { jump: number; went: number; home: KekeSpot } {
  const fleet = world.kekes!;
  const s = fleet.spots[i];
  const home = { ...s };
  fleet.drive(i);
  let jump = 0;
  for (let k = 0; k < seconds * 60; k++) {
    const [x, z] = [s.x, s.z];
    fleet.update(1 / 60, flatOut, world, []);
    jump = Math.max(jump, Math.hypot(s.x - x, s.z - z));
  }
  fleet.drive(-1);
  return { jump, went: Math.hypot(s.x - home.x, s.z - home.z), home };
}

function parkAgain(world: WorldInfo, i: number, home: KekeSpot): void {
  const fleet = world.kekes!;
  Object.assign(fleet.spots[i], home);
  Object.assign(fleet.motions[i], newMotion(home.y));
  fleet.moved(i);
}

test('every parked keke pulls away smoothly from where it stands: no jump, and it gets going', () => {
  // The bug: each keke's parked outline was also built into the walls that never move, so it sat inside a copy of
  // itself. Some couldn't move at all; the rest jumped 2.7 m clear of it in their first frame.
  const world = drivingWorld();
  world.kekes!.spots.forEach((_, i) => {
    const { jump, went, home } = driveOff(world, i, 2);
    parkAgain(world, i, home);
    assert.ok(jump < 0.25, `keke ${i} jumped ${jump.toFixed(2)} m in one frame`);
    assert.ok(went > 0.5, `keke ${i} only pulled away ${went.toFixed(2)} m in 2 s`);
  });
});

test('once a keke has driven off, the place where it was parked is clear to walk through', () => {
  const world = drivingWorld();
  const i = 3; // on Poly Road, with the road clear ahead
  const middles = kekeOutlines(world.kekes!.spots[i]).map((r) => ({ x: (r[0] + r[2] + r[4] + r[6]) / 4, z: (r[1] + r[3] + r[5] + r[7]) / 4 }));
  for (const p of middles) assert.ok(world.walls.overlaps(p.x, p.z, PLAYER_RADIUS), 'solid while it stands there');
  const { went, home } = driveOff(world, i, 5);
  try {
    assert.ok(went > 8, `it drove off (${went.toFixed(1)} m)`);
    for (const p of middles) assert.ok(!world.walls.overlaps(p.x, p.z, PLAYER_RADIUS), `clear where it stood, at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
  } finally {
    parkAgain(world, i, home);
  }
});

test("in first person the driver's eye sits over the driver's seat, under the roof, and goes where the keke goes", () => {
  for (const yaw of [0, 1.1, -2.4]) {
    const spot: KekeSpot = { x: 5, z: -3, yaw, y: 0.2, color: 0, variant: 0 };
    const eye = driverEye(spot);
    const seat = kekeSeats(spot)[0];
    assert.ok(Math.hypot(eye.x - seat.x, eye.z - seat.z) < 0.25, `over the seat at yaw ${yaw}`);
    assert.ok(eye.y > seat.y + 0.6 && eye.y < 0.2 + kekeRoof(KEKE.driver.x, KEKE.driver.z)! - 0.08, `head height, under the roof: ${eye.y.toFixed(2)}`);
  }
});

test('the roof is humped: an oval across, highest along its crest, coming down at the front and the back', () => {
  const r = KEKE.roof;
  assert.ok(Math.abs(kekeRoofTop(0, -0.2) - KEKE.height) < 0.01, 'the crest is the spec height');
  assert.ok(Math.abs(kekeRoofTop(r.halfWidth, 0) - r.edge) < 1e-9, 'its side edges');
  assert.ok(KEKE.height - r.edge >= 0.15, 'a hump you can see, not a flat lid');
  // across: the curve steepens to the edges (an oval), it doesn't come down in a straight line
  const at = (x: number) => kekeRoofTop(x, 0);
  assert.ok(at(0) - at(0.3) < at(0.5) - at(0.65), 'nearly level in the middle, steep at the edges');
  // along: lower over the windscreen and over the back than in the middle
  assert.ok(kekeRoofTop(0, r.front) < at(0) - 0.05 && kekeRoofTop(0, r.back) < at(0) - 0.05);
  // the underside clears a seated man's head (seat top + 0.86 m) at every place, and is lower under the curtains
  for (const p of [...KEKE.seats, KEKE.driver]) {
    const roof = kekeRoof(p.x, p.z)!;
    assert.ok(roof - (p.y + 0.86) > 0.03, `${p.name}: roof ${roof.toFixed(3)} over a head at ${(p.y + 0.86).toFixed(3)}`);
  }
  assert.ok(kekeRoof(0.62, 0.3)! < kekeRoof(0.4, 0.3)!, 'the rolled curtains hang lower at the sides');
  assert.equal(kekeRoof(0.8, 0), null);
});

test('the lamps that light up are where keke.glb has its headlamp and tail lamps', () => {
  const mats = glb.materials.map((m) => m.name);
  const body = glb.meshes[node('body').mesh!];
  const bounds = (name: string) => {
    const p = body.primitives.find((x) => x.material !== undefined && mats[x.material] === name);
    assert.ok(p, `keke.glb has a ${name}`);
    const a = glb.accessors[p.attributes.POSITION];
    return { min: a.min!, max: a.max! };
  };
  const head = bounds('headlamp');
  const { head: h, tail: t } = KEKE.lamps;
  assert.ok(Math.abs(h.y - (head.min[1] + head.max[1]) / 2) < 0.02 && Math.abs(h.z - head.max[2]) < 0.01, 'in front of the headlamp');
  const tail = bounds('tail_lamp');
  assert.ok(Math.abs(t.x - (tail.max[0] - 0.075)) < 0.02 && Math.abs(t.y - (tail.min[1] + tail.max[1]) / 2) < 0.02, 'on the tail lamps');
  assert.ok(Math.abs(t.z - tail.min[2]) < 0.01, 'behind them');
});

test('a keke has its lamps on while its engine runs after dark, and off when parked or by day', () => {
  const spots: KekeSpot[] = [0, 1].map((i) => ({ x: i * 4, z: 0, yaw: 0, color: 0, variant: i }));
  const fleet = new KekeFleet(spots);
  const world = { colliders: [], walls: new Walls([]), bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 }, ground: () => 0 };
  fleet.join(fleet.seats.flat(), world.walls, world.ground);
  const run = (s: number) => {
    for (let t = 0; t < s; t += 1 / 60) fleet.update(1 / 60, { pedal: 0, steer: 0, handbrake: true }, world);
  };
  fleet.drive(0);
  run(1);
  assert.deepEqual(fleet.lamps, [0, 0], 'by day: off');
  fleet.darkness = 0.4;
  run(0.3);
  assert.deepEqual(fleet.lamps, [1, 0], 'getting dark: on for the one running, not the parked one');
  fleet.darkness = 0.3;
  run(0.3);
  assert.equal(fleet.lamps[0], 1, 'they stay on until it is properly light again');
  fleet.drive(-1);
  run(0.3);
  assert.deepEqual(fleet.lamps, [0, 0], 'engine off: off');
});
