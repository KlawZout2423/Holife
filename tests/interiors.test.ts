// Inside the buildings (interiors.ts): doors, rooms and furniture, tested through the collision the world builds.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { ringsFromScene } from '../src/colliders.ts';
import { moveWithCollision } from '../src/collision.ts';
import { pointInRing, Walls } from '../src/walls.ts';
import { INSIDE, planInterior, type InteriorPlan } from '../src/scene/interiors.ts';
import type { Footprint } from '../src/scene/footprints.ts';
import { DETAIL_PLACEMENTS } from '../src/scene/downloadedDetails.ts';
import { NOV29_PLACEMENTS } from '../src/scene/nov29Decor.ts';
import { SHOP_INTERIORS } from '../src/scene/shops.ts';
import { CORRIDOR, PLINTH, PORCH } from '../src/scene/entrances.ts';
import { GROWTH } from '../src/scene/grass.ts';

const R = 0.35;
const scene = new THREE.Scene();
const world = buildWorld(scene);
const plans = (scene.getObjectByName('osm buildings')?.userData.interiors ?? []) as InteriorPlan[];

const blocked = (x: number, z: number) =>
  world.colliders.some((c) => x + R > c.minX && x - R < c.maxX && z + R > c.minZ && z - R < c.maxZ) || world.walls.overlaps(x, z, R);

/** Walks a straight line in 0.2 m steps; true if it got there without being stopped. */
function walk(from: [number, number], to: [number, number]): boolean {
  const p = { x: from[0], z: from[1] };
  const steps = Math.ceil(Math.hypot(to[0] - p.x, to[1] - p.z) / 0.2);
  for (let k = 0; k < steps; k++) {
    if (moveWithCollision(p, (to[0] - from[0]) / steps, (to[1] - from[1]) / steps, R, world.colliders, world.bounds, world.walls)) return false;
  }
  return true;
}

const doorPoints = (p: InteriorPlan) => {
  const [mx, mz] = [(p.door.ax + p.door.bx) / 2, (p.door.az + p.door.bz) / 2];
  return { out: [mx + p.door.nx * 1.0, mz + p.door.nz * 1.0] as [number, number], into: [mx - p.door.nx * 1.0, mz - p.door.nz * 1.0] as [number, number] };
};

test('most buildings in the walkable world can be walked into', () => {
  assert.ok(plans.length >= 200, `only ${plans.length} buildings with an inside`);
  assert.ok(plans.filter((p) => p.door.width > 1.5).length >= 30, 'campus blocks have double doors');
});

test('each roadside shop can be walked in through its doorway to the counter and back out', () => {
  assert.equal(SHOP_INTERIORS.length, 3, 'three staffed shop bays');
  for (const shop of SHOP_INTERIORS) {
    const doorZ = shop.door.z - shop.door.width * 0.35;
    const outside: [number, number] = [shop.approach.x, doorZ];
    const inside: [number, number] = [shop.front - 0.6, doorZ];
    const aisle: [number, number] = [shop.stand.x, doorZ];
    const counter: [number, number] = [shop.stand.x, shop.stand.z];
    for (const p of [outside, inside, aisle, counter]) {
      assert.ok(!blocked(...p), `shop ${shop.bay} route point ${p[0].toFixed(2)},${p[1].toFixed(2)} is blocked`);
      assert.ok(world.indoors(p[0], p[1]) !== null || p === outside, `shop ${shop.bay} route leaves the indoors`);
    }
    for (const [from, to] of [[outside, inside], [inside, aisle], [aisle, counter], [counter, aisle], [aisle, inside], [inside, outside]] as const) {
      assert.ok(walk(from, to), `shop ${shop.bay} cannot walk ${from.join(',')} → ${to.join(',')}`);
    }
    assert.ok(Math.hypot(shop.approach.x - shop.stand.x, shop.approach.z - shop.stand.z) < 5,
      `shop ${shop.bay} counter is too far from its trade approach`);
  }
});

test('every door can be walked through, from the street into the building', () => {
  for (const p of plans) {
    const { out, into } = doorPoints(p);
    assert.ok(!blocked(...out), `building ${p.id}: the ground outside its door is blocked`);
    assert.ok(walk(out, into), `building ${p.id}: can't walk in through the door`);
  }
});

test('every room and every doorway inside can be reached from the door, past the furniture', () => {
  const step = 0.3;
  let rooms = 0;
  for (const p of plans) {
    // Flood fill over a grid round the building, from just outside its door.
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < p.outline.length; i += 2) [x0, x1, z0, z1] = [Math.min(x0, p.outline[i]), Math.max(x1, p.outline[i]), Math.min(z0, p.outline[i + 1]), Math.max(z1, p.outline[i + 1])];
    [x0, x1, z0, z1] = [x0 - 2, x1 + 2, z0 - 2, z1 + 2];
    const nx = Math.ceil((x1 - x0) / step);
    const nz = Math.ceil((z1 - z0) / step);
    const seen = new Uint8Array(nx * nz);
    const { out, into } = doorPoints(p);
    const queue: number[] = [];
    const push = (i: number, k: number) => {
      if (i < 0 || k < 0 || i >= nx || k >= nz || seen[i * nz + k]) return;
      seen[i * nz + k] = 1;
      if (blocked(x0 + i * step, z0 + k * step)) return;
      seen[i * nz + k] = 2;
      queue.push(i * nz + k);
    };
    const flood = ([x, z]: [number, number]) => {
      push(Math.round((x - x0) / step), Math.round((z - z0) / step));
      while (queue.length) {
        const c = queue.pop()!;
        const [i, k] = [Math.floor(c / nz), c % nz];
        push(i + 1, k);
        push(i - 1, k);
        push(i, k + 1);
        push(i, k - 1);
      }
    };
    const reached = ([x, z]: [number, number]) => {
      const [ci, ck] = [Math.round((x - x0) / step), Math.round((z - z0) / step)];
      for (let i = ci - 2; i <= ci + 2; i++) for (let k = ck - 2; k <= ck + 2; k++) if (i >= 0 && k >= 0 && i < nx && k < nz && seen[i * nz + k] === 2) return true;
      return false;
    };
    // A doorway's neck is narrower than the grid can see when it runs at an angle, so each one is crossed by
    // really walking through it both ways (square to the partition, along the building's u axis), and once the
    // fill has got near it the fill carries on from both sides. (Near a doorway the fill may only have leaked
    // into the neck; that's fine, since the walk proves the two sides are joined.) The front door the same way.
    flood(out);
    if (walk(out, into)) flood(into);
    const sides = p.doorways.map(([x, z]) => {
      const [ux, uz] = p.frame ? [p.frame.ux, p.frame.uz] : [1, 0];
      return [[x - ux * 0.7, z - uz * 0.7], [x + ux * 0.7, z + uz * 0.7]] as [number, number][];
    });
    const crossed = new Set<number>();
    for (let again = true; again; ) {
      again = false;
      sides.forEach(([a, b], k) => {
        if (crossed.has(k) || !(reached(a) || reached(b))) return;
        const at = `(${p.doorways[k][0].toFixed(1)}, ${p.doorways[k][1].toFixed(1)})`;
        assert.ok(walk(a, b) && walk(b, a), `building ${p.id}: can't walk through the doorway at ${at}`);
        crossed.add(k);
        flood(a);
        flood(b);
        again = true;
      });
    }
    for (const room of p.rooms) {
      assert.ok(reached(room), `building ${p.id}: room at (${room[0].toFixed(1)}, ${room[1].toFixed(1)}) can't be reached from the door`);
      rooms++;
    }
    p.doorways.forEach((d, k) => assert.ok(crossed.has(k), `building ${p.id}: doorway at (${d[0].toFixed(1)}, ${d[1].toFixed(1)}) can't be reached`));
  }
  assert.ok(rooms >= plans.length * 1.5, `only ${rooms} rooms checked`);
});

test('the walls are solid everywhere but the door', () => {
  for (const p of plans) {
    const r = p.outline;
    for (let i = 0; i < r.length; i += 2) {
      if (i === p.side) continue;
      const j = (i + 2) % r.length;
      const len = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
      if (len < 2) continue;
      const [nx, nz] = [(r[j + 1] - r[i + 1]) / len, -(r[j] - r[i]) / len];
      const [mx, mz] = [(r[i] + r[j]) / 2, (r[i + 1] + r[j + 1]) / 2];
      const from: [number, number] = [mx + nx * 0.8, mz + nz * 0.8];
      if (blocked(...from)) continue; // something else stands against this wall outside
      assert.ok(!walk(from, [mx - nx * 1.2, mz - nz * 1.2]), `building ${p.id}: walked in through side ${i / 2}`);
    }
  }
});

test('indoors() knows inside from out, with the ceiling height', () => {
  for (const p of plans) {
    const { out, into } = doorPoints(p);
    const inside = world.indoors(...into);
    assert.ok(inside && inside.ceiling === INSIDE.ceiling, `building ${p.id}: not indoors just inside the door`);
    // Through the whole doorway depth too.
    const [mx, mz] = [(p.door.ax + p.door.bx) / 2, (p.door.az + p.door.bz) / 2];
    assert.ok(world.indoors(mx - p.door.nx * 0.02, mz - p.door.nz * 0.02), `building ${p.id}: not indoors in the doorway`);
    if (!pointInRing(out[0], out[1], p.outline)) assert.equal(world.indoors(...out), null, `building ${p.id}: indoors outside its door`);
  }
  assert.equal(world.indoors(world.spawn.x, world.spawn.z), null, 'the spawn is outdoors');
});

test('there are places to sit indoors: sofas, dining chairs, beds, desks and classroom benches', () => {
  const indoor = world.seats.filter((s) => world.indoors(s.x, s.z));
  assert.ok(indoor.length >= 300, `only ${indoor.length} seats indoors`);
  // Under its own room's ceiling with room to sit up (the auditorium's rows climb to its top floor).
  for (const s of indoor) assert.ok(s.y < (world.indoors(s.x, s.z)?.ceiling ?? INSIDE.ceiling) - 1.5, `seat at (${s.x}, ${s.z}) is up at ${s.y}`);
});

test('every building stands on a plinth: its floor, and the landing outside its door, a step or two up', () => {
  const near = (y: number, want: number) => Math.abs(y - want) < 0.02;
  let landings = 0;
  let onLanding = 0;
  let onStep = 0;
  for (const p of plans) {
    const { into } = doorPoints(p);
    assert.ok(near(world.ground(...into), INSIDE.floor), `building ${p.id}: the floor inside the door is at ${world.ground(...into)}`);
    if (!p.porch?.landing) continue;
    landings++;
    // The middles of the landing and of the step (the ground grid is in half-metre squares, so a sample near an
    // edge can read the next height: most must read their own).
    const deep = Math.hypot(p.porch.landing[6] - p.porch.landing[0], p.porch.landing[7] - p.porch.landing[1]);
    const [mx, mz] = [(p.door.ax + p.door.bx) / 2, (p.door.az + p.door.bz) / 2];
    if (near(world.ground(mx + p.door.nx * deep * 0.5, mz + p.door.nz * deep * 0.5), PLINTH)) onLanding++;
    if (near(world.ground(mx + p.door.nx * (deep + PORCH.tread / 2), mz + p.door.nz * (deep + PORCH.tread / 2)), PORCH.riser)) onStep++;
  }
  assert.ok(landings >= 150, `only ${landings} doors have a landing`);
  assert.ok(onLanding >= landings * 0.9, `${onLanding} of ${landings} landings stand at the plinth`);
  assert.ok(onStep >= landings * 0.6, `${onStep} of ${landings} steps read under a foot`);
});

test('campus blocks have an open corridor along the front, on columns, with a door off it into every room', () => {
  const blocks = plans.filter((p) => p.corridor);
  assert.ok(blocks.length >= 10, `only ${blocks.length} blocks with a corridor`);
  for (const p of blocks) {
    const c = p.corridor!;
    const len = Math.hypot(c.bx - c.ax, c.bz - c.az);
    const [tx, tz] = [(c.bx - c.ax) / len, (c.bz - c.az) / len];
    const at = (t: number, o: number): [number, number] => [c.ax + tx * t + c.nx * o, c.az + tz * t + c.nz * o];
    // Along it from end to end, on its floor, past the columns.
    const [a, b] = [at(0.6, -c.depth / 2), at(len - 0.6, -c.depth / 2)];
    assert.ok(walk(a, b), `building ${p.id}: can't walk along the corridor`);
    assert.ok(Math.abs(world.ground(...at(len / 2, -c.depth / 2)) - PLINTH) < 0.02, `building ${p.id}: the corridor floor isn't at the plinth`);
    // In from either end, up its end steps.
    assert.ok(walk(at(-1.0, -c.depth / 2), a), `building ${p.id}: can't walk into the corridor from its end`);
    for (const k of [0, c.columns.length - 1]) assert.ok(blocked(...at(c.columns[k], -CORRIDOR.column / 2)), `building ${p.id}: column ${k} isn't solid`);
    assert.ok(p.openings.length >= p.rooms.length - 1, `building ${p.id}: ${p.rooms.length - 1} rooms but ${p.openings.length} doors`);
  }
});

test('no grass grows on the floors indoors, right up to the walls', () => {
  for (const p of plans) {
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < p.inner.length; i += 2) [x0, x1, z0, z1] = [Math.min(x0, p.inner[i]), Math.max(x1, p.inner[i]), Math.min(z0, p.inner[i + 1]), Math.max(z1, p.inner[i + 1])];
    for (let x = x0; x <= x1; x += 0.25) {
      for (let z = z0; z <= z1; z += 0.25) {
        if (pointInRing(x, z, p.inner)) assert.equal(world.grass.at(x, z), GROWTH.bare, `building ${p.id}: grass indoors at (${x.toFixed(2)}, ${z.toFixed(2)})`);
      }
    }
  }
});

test('where a later house covers only part of a wall, the rest of that side stays solid and in front of the camera', () => {
  const house = (id: number, ring: number[]): Footprint => ({ id, kind: 'house', campus: false, levels: 1, height: 3, top: 3.5, ring, roofRect: null });
  const a = house(1, [0, 0, 10, 0, 10, 10, 0, 10]);
  const b = house(2, [8, 2, 12, 2, 12, 5, 8, 5]); // later, and covers only the right side's z 2..5
  const plan = planInterior(a, [b.ring], () => 0);
  assert.ok(plan, 'the house still gets an inside');
  assert.notEqual(plan.side, 2, 'its door is not on the overlapped side');
  const walls = new Walls(plan.rings);
  assert.ok(walls.overlaps(9.65, 7, R), 'the stretch the neighbour does not cover is still a wall');
  assert.ok(!walls.overlaps(9.9, 3.5, 0.05), 'only the shared stretch is dropped');
  const onRight = (o: { ring: number[] }) => {
    for (let i = 0; i < o.ring.length; i += 2) if (Math.abs(o.ring[i] - 10) < 1e-6 && o.ring[i + 1] > 5 && o.ring[i + 1] < 10) return true;
    return false;
  };
  assert.ok(plan.occluders.some(onRight), 'and the camera stays in front of it');
});

test('no wall of any house is missing where the camera could look straight through it', () => {
  // Every side but the door side must be a wall (so collision and the camera's occluder both hold), unless a later
  // building covers that whole stretch: then the two houses share the wall at that point. A side dropped because a
  // neighbour covered only part of it left the rest open to the sky and the next house.
  const covers = (x: number, z: number) => plans.some((o) => pointInRing(x, z, o.shell));
  for (const p of plans) {
    for (let i = 0; i < p.shell.length; i += 2) {
      if (i === p.side) continue;
      const j = (i + 2) % p.shell.length;
      const [mx, mz] = [(p.shell[i] + p.shell[j]) / 2, (p.shell[i + 1] + p.shell[j + 1]) / 2];
      assert.ok(world.walls.overlaps(mx, mz, 0.05) || covers(mx, mz), `building ${p.id}: nothing at the middle of side ${i / 2}, (${mx.toFixed(1)}, ${mz.toFixed(1)})`);
    }
  }
});

test('the downloaded furniture and vehicles stand clear of every wall, car and piece of furniture', () => {
  const nodes = ['29 November usable colliders & seats', '27–28 November usable colliders & seats'].map((n) => scene.getObjectByName(n)!);
  const mine = new Set(nodes.flatMap((n) => n.userData.solidRings as number[][]));
  const others = new Walls(ringsFromScene(scene).filter((r) => !mine.has(r)));
  assert.ok(mine.size >= 20, `only ${mine.size} solid outlines`);
  for (const ring of mine) {
    const at = `the solid piece round ${((ring[0] + ring[4]) / 2).toFixed(1)}, ${((ring[1] + ring[5]) / 2).toFixed(1)}`;
    const [ux, uz, vx, vz] = [ring[2] - ring[0], ring[3] - ring[1], ring[6] - ring[0], ring[7] - ring[1]];
    const [iu, iv] = [0.04 / Math.hypot(ux, uz), 0.04 / Math.hypot(vx, vz)]; // 4 cm in, so pieces may touch the wall behind them
    for (let k = 0; k <= 10; k++) {
      const [u, v] = [iu + (1 - 2 * iu) * (k / 10), iv + (1 - 2 * iv) * (k / 10)];
      for (const [a, b] of [[u, iv], [u, 1 - iv], [iu, v], [1 - iu, v]]) {
        const [px, pz] = [ring[0] + ux * a + vx * b, ring[1] + uz * a + vz * b];
        assert.ok(!others.overlaps(px, pz, 0.005), `${at} stands in a wall or furniture`);
        assert.ok(!world.colliders.some((c) => px > c.minX && px < c.maxX && pz > c.minZ && pz < c.maxZ), `${at} stands in a solid box`);
      }
    }
  }
  const furniture = ['movingBoxes', 'cornerSofa', 'cubiclePod', 'doubleBed', 'groceryShelves', 'laserPrinter', 'produceDisplay', 'wallClock', 'farmhouseSet'];
  for (const p of [...NOV29_PLACEMENTS, ...DETAIL_PLACEMENTS].filter((q) => furniture.includes(q.mesh))) {
    const room = world.indoors(p.x, p.z);
    assert.ok(room, `${p.mesh} is not in a room`);
    assert.ok(p.y >= room.floor - 0.01 && p.y < room.ceiling - 0.3, `${p.mesh} at ${p.y} m is not between the floor and the ceiling`);
  }
});

/** True if somebody can walk from `from` to within `near` metres of `to`, in 0.2 m steps and never 30 m away from it. */
function canReach(from: [number, number], to: [number, number], near: number): boolean {
  const step = 0.2;
  const seen = new Set<string>(['0,0']);
  const queue: [number, number][] = [[0, 0]];
  for (let q = 0; q < queue.length; q++) {
    const [i, j] = queue[q];
    const [x, z] = [from[0] + i * step, from[1] + j * step];
    const left = Math.hypot(x - to[0], z - to[1]);
    if (left < near) return true;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const key = `${i + di},${j + dj}`;
      const [nx, nz] = [x + di * step, z + dj * step];
      if (seen.has(key) || Math.hypot(nx - to[0], nz - to[1]) > 30 || blocked(nx, nz)) continue;
      seen.add(key);
      queue.push([i + di, j + dj]);
    }
  }
  return false;
}

test('every piece of downloaded furniture can be walked up to from its door', () => {
  // metres from the middle of the piece to somebody standing by it
  const near: Record<string, number> = { cornerSofa: 1.5, cubiclePod: 1.6, doubleBed: 1.5, farmhouseSet: 1.8, groceryShelves: 1.1, produceDisplay: 1.1, movingBoxes: 0.9 };
  for (const p of [...NOV29_PLACEMENTS, ...DETAIL_PLACEMENTS].filter((q) => near[q.mesh])) {
    const plan = plans.find((q) => pointInRing(p.x, p.z, q.outline));
    const shop = SHOP_INTERIORS.find((s) => pointInRing(p.x, p.z, s.ring));
    assert.ok(plan || shop, `${p.mesh} is in no building`);
    const from: [number, number] = plan ? doorPoints(plan).into : [shop!.front - 0.6, shop!.door.z - shop!.door.width * 0.35];
    assert.ok(!blocked(...from), `${p.mesh}: the way in is blocked`);
    assert.ok(canReach(from, [p.x, p.z], near[p.mesh]), `${p.mesh} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} cannot be reached from its door`);
  }
});
