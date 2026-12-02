// Townspeople (crowd.ts): where they walk, that they never end up inside anything, and how they use the seats.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { allRoads } from '../src/scene/grounds.ts';
import { allowedModels, buildWalkGraph, Crowd, CROWD, crowdWorld, findPath, lanePoint, laneOffset, slideRound, type Agent, type CrowdWorld } from '../src/crowd.ts';
import { ANIMATE_FAR, CROWD_MODELS, cullTarget, DRAW_FAR } from '../src/crowdView.ts';
import { kekeSeats, type KekeSpot } from '../src/scene/keke.ts';
import { genericSeats, rosterFor } from '../src/routine.ts';
import { taken, yawToward } from '../src/seating.ts';
import { angleTo } from '../src/locomotion.ts';
import { SHOP_INTERIORS, SHOP_TRADE_PATCHES } from '../src/scene/shops.ts';
import { CROWD_REACTIONS } from '../src/bodyEmotes.ts';
import { roadCentreX } from '../src/scene/approach.ts';
import { APPROACH } from '../src/scene/layout.ts';
import { worldFareStops } from '../src/faresGame.ts';

const world = buildWorld(new THREE.Scene());
const cw = crowdWorld(world, allRoads());
const g = cw.graph;
const solid = (x: number, z: number, r: number) =>
  world.walls.overlaps(x, z, r) || world.colliders.some((c) => x + r > c.minX + 0.02 && x - r < c.maxX - 0.02 && z + r > c.minZ + 0.02 && z - r < c.maxZ - 0.02);

/** Runs a crowd round `focus` for `seconds`, calling `check` after every step. */
function run(focus: { x: number; z: number }, seconds: number, check: (crowd: Crowd, k: number) => void, seed = 7, hours?: number): Crowd {
  taken.clear();
  const crowd = new Crowd(cw, { seed, models: 5 });
  for (let k = 0; k < seconds * 30; k++) {
    crowd.update(1 / 30, focus, [], hours);
    check(crowd, k);
  }
  return crowd;
}

test('a rider sitting in a keke is culled by the keke, not by a second hidden sphere', () => {
  const spot: KekeSpot = { x: 5, z: 7, yaw: 0, color: 0, variant: 0 };
  const rider = { x: 90, z: 90, y: 0, seat: kekeSeats(spot)[0] } as Agent;
  assert.deepEqual(cullTarget(rider), { x: 5, y: 0.9, z: 7 });
  assert.deepEqual(cullTarget({ x: 5, z: 7, y: 0.2, seat: null } as Agent), { x: 5, y: 1.1, z: 7 });
});

test('new walkers are born inside the distance at which bodies are drawn', () => {
  assert.ok(CROWD.spawnFar <= DRAW_FAR, `spawn ${CROWD.spawnFar} m is beyond the ${DRAW_FAR} m draw range`);
  assert.ok(CROWD.despawn <= DRAW_FAR + 10, `despawn ${CROWD.despawn} m leaves walkers drawn-but-gone`);
  assert.equal(ANIMATE_FAR, DRAW_FAR, 'every drawn body animates every frame');
});

test('later walkers join near the draw edge, not in the player’s face, and the street stays full', () => {
  assert.ok(CROWD.spawnNear >= DRAW_FAR - 15, `new walkers can still appear ${CROWD.spawnNear} m from the player`);
  assert.ok(CROWD.spawnFar > CROWD.spawnNear, 'the spawn band has no room after raising its inner edge');

  taken.clear();
  const focus = { x: -8, z: 33 };
  const crowd = new Crowd(cw, { seed: 7, models: 5 });
  crowd.update(1 / 30, focus); // the initial circle is allowed to fill from the player outwards
  const seen = new Set(crowd.agents.map((a) => a.id));
  let closest = Infinity;
  let fewest = Infinity;
  for (let k = 0; k < 60 * 30; k++) {
    crowd.update(1 / 30, focus);
    for (const a of crowd.agents) {
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      if (a.seat || a.state === 'seated' || a.state === 'sitting' || a.state === 'rising') continue;
      closest = Math.min(closest, Math.hypot(a.x - focus.x, a.z - focus.z));
    }
    if (k > 30) fewest = Math.min(fewest, crowd.agents.filter((a) => !a.seat && a.state !== 'seated' && a.state !== 'sitting' && a.state !== 'rising').length);
  }
  assert.ok(closest < Infinity, 'no later walker appeared, so the spawn distance was not checked');
  assert.ok(closest >= CROWD.spawnNear - 0.01, `a new walker appeared only ${closest.toFixed(1)} m away`);
  assert.ok(fewest >= CROWD.walkers - 4, `only ${fewest} walkers left on the street after moving the spawn band`);
});

test('people standing still turn to a purposeful point instead of freezing mid-turn', () => {
  taken.clear();
  const focus = { x: -5, z: 33 };
  const waitingCrowd = new Crowd(cw, { seed: 17, models: 5 });
  const waiter = waitingCrowd.placeWaiting(-8, 33, focus.x, focus.z);
  assert.ok(waiter, 'no clear waiting point near the test focus');
  const waitBearing = Math.atan2(-(focus.x - waiter.x), -(focus.z - waiter.z));
  for (let k = 0; k < 60; k++) waitingCrowd.update(1 / 30, focus, []);
  assert.equal(waiter.state, 'wait');
  assert.ok(Math.abs(angleTo(waiter.yaw, waitBearing)) < 0.2,
    `waiter left facing ${waiter.yaw.toFixed(2)} instead of the focus at ${waitBearing.toFixed(2)}`);

  taken.clear();
  const pauseCrowd = new Crowd(cw, { seed: 17, models: 5 });
  const paused = pauseCrowd.placeWaiting(-8, 33, -8, -100);
  assert.ok(paused, 'no clear point for the paused test');
  paused.held = false;
  paused.state = 'pause';
  paused.timer = 10;
  paused.face = null;
  const far = cw.graph.nodes
    .map((n, i) => ({ i, d: Math.hypot(n.x - paused.x, n.z - paused.z) }))
    .filter((n) => n.d > 6)
    .sort((a, b) => a.d - b.d)[0];
  assert.ok(far, 'no graph node far enough away for the pause test');
  paused.to = far.i;
  const pauseBearing = Math.atan2(-(cw.graph.nodes[far.i].x - paused.x), -(cw.graph.nodes[far.i].z - paused.z));
  for (let k = 0; k < 60; k++) pauseCrowd.update(1 / 30, { x: -8, z: 33 }, []);
  assert.equal(paused.state, 'pause');
  assert.ok(Math.abs(angleTo(paused.yaw, pauseBearing)) < 0.2,
    `paused body left facing ${paused.yaw.toFixed(2)} instead of its next node at ${pauseBearing.toFixed(2)}`);
});

test('shop counters join the world stalls for trade without replacing street vendors', () => {
  const patches = world.stalls.filter((s) => SHOP_TRADE_PATCHES.some((p) => p === s));
  assert.equal(patches.length, SHOP_TRADE_PATCHES.length, 'shop counter patches missing from world.stalls');
  assert.deepEqual(patches.map((s) => s.kind), ['kiosk', 'produce', 'food']);
  assert.ok(world.stalls.some((s) => s.stretch === 'gate'), 'street vendors were replaced');
});

test('a shopkeeper can only be held on a checked indoor floor, standing and facing the counter', () => {
  const shop = SHOP_INTERIORS[0];
  taken.clear();
  const crowd = new Crowd(cw, { seed: 11, models: 5 });
  assert.equal(crowd.placeIndoor(roadX + 2, 85, roadX, 85), null, 'an outdoor post was accepted');
  assert.ok(solid(shop.counter.x, shop.counter.z, CROWD.radius), 'the counter is not a blocked indoor point');
  assert.equal(crowd.placeIndoor(shop.counter.x, shop.counter.z, shop.approach.x, shop.approach.z), null, 'a blocked counter was accepted');
  const a = crowd.placeIndoor(shop.stand.x, shop.stand.z, shop.approach.x, shop.approach.z, (m) => m === 2);
  assert.ok(a, 'no indoor shopkeeper was placed');
  assert.equal(a.model, 2, 'the model filter was ignored');
  assert.equal(a.held, true);
  assert.equal(a.state, 'wait');
  assert.equal(a.seat, null);
  assert.equal(a.seated, false);
  assert.equal(a.y, shop.floor);
  assert.deepEqual(a.face, shop.approach);
  const bearing = yawToward(shop.approach.x - a.x, shop.approach.z - a.z);
  assert.ok(Math.abs(angleTo(a.yaw, bearing)) < 1e-6, `faces ${a.yaw.toFixed(2)} not ${bearing.toFixed(2)}`);
});

test('lanes: a lane runs 0.9 m in from the edge, on the right of the way you are going (or the left)', () => {
  const graph = buildWalkGraph([{ line: [[0, 0], [10, 0]], width: 6 }], () => true, () => true);
  assert.equal(laneOffset(6), 2.1);
  assert.equal(laneOffset(1.6), 0, 'a footpath: down the middle');
  const [a, b] = [0, 1];
  // Going +x, your right is +z.
  assert.deepEqual(lanePoint(graph, a, b, 1, 0).map((v) => +v.toFixed(6)), [10, 2.1]);
  assert.deepEqual(lanePoint(graph, a, b, -1, 0).map((v) => +v.toFixed(6)), [10, -2.1]);
  assert.deepEqual(lanePoint(graph, b, a, 1, 0).map((v) => +v.toFixed(6)), [0, -2.1]);
});

test('on a road that traffic drives, the lane runs beside it, off the tarmac, wherever that is clear', () => {
  // A 6 m road along +x: its edges are at z = ±3.
  const road = { line: [[0, 0], [10, 0]] as [number, number][], width: 6, carriageway: true };
  const open = buildWalkGraph([road], () => true, () => true);
  assert.deepEqual(lanePoint(open, 0, 1, 1, 0).map((v) => +v.toFixed(6)), [10, 4.2], 'on the verge 1.2 m past the edge, right of the way you go');
  assert.deepEqual(lanePoint(open, 0, 1, -1, 0).map((v) => +v.toFixed(6)), [10, -4.2], 'and on the left');
  assert.deepEqual(lanePoint(open, 1, 0, 1, 0).map((v) => +v.toFixed(6)), [0, -4.2], 'coming back, your right is the other verge');
  // A wall about 4.5 m out on +z (room to stand up to z 4.2): the verge there is narrower, so the lane keeps closer to
  // the road, with room for somebody walking a little wide of it (CROWD.jitter).
  const narrow = buildWalkGraph([road], () => true, (_x, z) => z < 4.2);
  assert.deepEqual(lanePoint(narrow, 0, 1, 1, 0).map((v) => +v.toFixed(6)), [10, 3.8]);
  assert.deepEqual(lanePoint(narrow, 0, 1, -1, 0).map((v) => +v.toFixed(6)), [10, -4.2], 'the other side is open');
  // Built up to the very edge on +z: no verge at all, so they keep to the edge of the road itself.
  const none = buildWalkGraph([road], () => true, (_x, z) => z < 3.2);
  assert.deepEqual(lanePoint(none, 0, 1, 1, 0).map((v) => +v.toFixed(6)), [10, 2.5]);
});

test('a long road is cut into pieces for its lanes, and people walk straight on past the cuts without stopping', () => {
  const graph = buildWalkGraph([{ line: [[-70, 0], [70, 0]], width: 6, carriageway: true }], () => true, () => true);
  const pieces = graph.nodes.filter((n) => n.piece);
  assert.equal(pieces.length, 13, '140 m in 14 pieces of 10 m');
  const open: CrowdWorld = { graph, seats: [], isClear: () => true, move: (p, dx, dz) => ((p.x += dx), (p.z += dz), false) };
  taken.clear();
  const crowd = new Crowd(open, { seed: 5, models: 3 });
  const was = new Map<number, string>();
  let [arrivals, stops] = [0, 0];
  const last = new Map<number, number>();
  for (let k = 0; k < 120 * 30; k++) {
    crowd.update(1 / 30, { x: 0, z: 0 });
    for (const a of crowd.agents) {
      if (last.has(a.id) && last.get(a.id) !== a.from && graph.nodes[a.from].piece) arrivals++;
      if (a.state === 'pause' && was.get(a.id) !== 'pause' && graph.nodes[a.from].piece) stops++;
      last.set(a.id, a.from);
      was.set(a.id, a.state);
    }
  }
  assert.ok(arrivals > 100, `only ${arrivals} walks past a cut`);
  assert.equal(stops, 0, `${stops} stops at a cut in the road`);
});

test('a dead end near another road is joined to it, splitting that road where they meet', () => {
  const graph = buildWalkGraph(
    [
      { line: [[0, 0], [20, 0]], width: 6 },
      { line: [[10, 4], [10, 30]], width: 4 }, // stops 4 m short of the first road
    ],
    () => true,
    () => true,
  );
  const end = graph.nodes.findIndex((n) => n.x === 10 && n.z === 4);
  const joined = graph.nodes[end].links.map((l) => graph.nodes[l.to]);
  assert.ok(joined.some((n) => n.x === 10 && n.z === 0), 'joined to a new node on the first road');
  const mid = graph.nodes.findIndex((n) => n.x === 10 && n.z === 0);
  assert.equal(graph.nodes[mid].links.length, 3, 'the first road now runs through the junction');
});

test('the walking network covers the roads of the walkable world and mostly joins up', () => {
  const linked = g.nodes.filter((n) => n.links.length);
  assert.ok(linked.length > 200, `only ${linked.length} junctions and bends`);
  const seen = new Set<number>();
  const start = g.nodes.indexOf(linked[0]);
  let biggest = 0;
  for (let s = 0; s < g.nodes.length; s++) {
    if (seen.has(s) || !g.nodes[s].links.length) continue;
    let n = 0;
    const stack = [s];
    seen.add(s);
    while (stack.length) {
      const v = stack.pop()!;
      n++;
      for (const l of g.nodes[v].links) if (!seen.has(l.to)) (seen.add(l.to), stack.push(l.to));
    }
    biggest = Math.max(biggest, n);
  }
  void start;
  assert.ok(biggest >= 0.75 * linked.length, `the biggest joined-up part has only ${biggest} of ${linked.length}`);
});

test('the lanes are clear to walk: at least 98% of points along them have room for a person', () => {
  let [n, clear] = [0, 0];
  g.nodes.forEach((node, a) => {
    for (const l of node.links) {
      for (const side of [-1, 1]) {
        const [ex, ez] = lanePoint(g, a, l.to, side, 0);
        const B = g.nodes[l.to];
        const [sx, sz] = [ex - (B.x - node.x), ez - (B.z - node.z)];
        const len = Math.hypot(ex - sx, ez - sz);
        for (let t = 0; t <= len; t += 2) {
          n++;
          if (cw.isClear(sx + ((ex - sx) * t) / len, sz + ((ez - sz) * t) / len)) clear++;
        }
      }
    }
  });
  assert.ok(clear / n >= 0.98, `only ${((100 * clear) / n).toFixed(1)}% clear`);
});

test('all round the world, townspeople walk without ever ending up inside anything or indoors', () => {
  for (const focus of [{ x: 1, z: 142 }, { x: -8, z: 33 }, { x: 125, z: -186 }, { x: 0, z: -100 }, { x: 250, z: -330 }]) {
    let fewest = Infinity;
    run(focus, 60, (crowd, k) => {
      let walking = 0;
      for (const a of crowd.agents) {
        if (a.state === 'seated' || a.state === 'sitting' || a.state === 'rising') continue;
        walking++;
        assert.ok(!solid(a.x, a.z, CROWD.radius - 0.05), `someone inside something at ${a.x.toFixed(2)}, ${a.z.toFixed(2)} (${a.state})`);
        assert.equal(world.indoors(a.x, a.z), null, `someone indoors at ${a.x.toFixed(2)}, ${a.z.toFixed(2)}`);
        assert.ok(Math.hypot(a.x - focus.x, a.z - focus.z) <= CROWD.despawn + 1, 'someone far away was not sent off');
      }
      if (k > 30) fewest = Math.min(fewest, walking);
    });
    assert.ok(fewest >= CROWD.walkers - 4, `round ${focus.x}, ${focus.z} only ${fewest} people walking at times`);
  }
});

test('they keep moving: most walkers cover ground rather than standing stuck', () => {
  const last = new Map<number, { x: number; z: number }>();
  let [checked, moving] = [0, 0];
  run({ x: 125, z: -186 }, 60, (crowd, k) => {
    if (k % 300 !== 299) return; // every 10 s
    for (const a of crowd.agents) {
      const p = last.get(a.id);
      if (p && a.state === 'walk') {
        checked++;
        if (Math.hypot(a.x - p.x, a.z - p.z) > 4) moving++;
      }
      last.set(a.id, { x: a.x, z: a.z });
    }
  });
  assert.ok(checked > 50 && moving / checked > 0.8, `${moving} of ${checked} walkers covered ground over 10 s`);
});

test('people sit down on seats outside and get up again, and never two on one seat', () => {
  const sat = new Set<number>();
  const rose = new Set<number>();
  const walkedToSeat = new Set<number>();
  const crowd = run({ x: -8, z: 33 }, 240, (c) => {
    const bySeat = new Map<object, Agent>();
    for (const a of c.agents) {
      if (a.state === 'toSeat') walkedToSeat.add(a.id);
      if (a.state === 'seated') sat.add(a.id);
      if (a.state === 'rising') rose.add(a.id);
      if (!a.seat) continue;
      assert.ok(!bySeat.has(a.seat), 'two people on one seat');
      bySeat.set(a.seat, a);
      assert.ok(taken.has(a.seat), 'a seat in use is not marked taken');
    }
    for (const s of taken) assert.ok(bySeat.has(s), 'a seat is marked taken with nobody on it');
  });
  assert.ok(sat.size >= 5, `only ${sat.size} people sat down`);
  assert.ok(rose.size >= 3, `only ${rose.size} got up again`);
  assert.ok([...walkedToSeat].some((id) => sat.has(id)), 'nobody walked over to a seat and sat on it');
  for (const a of crowd.agents) if (a.state === 'seated') assert.ok(Math.abs(a.y - (a.seat!.y - 0.45)) < 0.5, 'seated at the seat height');
});

test('when the player goes far away everyone there leaves, and their seats are free again', () => {
  taken.clear();
  const crowd = new Crowd(cw, { seed: 3, models: 5 });
  for (let k = 0; k < 300; k++) crowd.update(1 / 30, { x: -8, z: 33 });
  assert.ok(taken.size > 0, 'somebody was sitting');
  const before = new Set(crowd.agents.map((a) => a.id));
  for (let k = 0; k < 30; k++) crowd.update(1 / 30, { x: 250, z: -330 });
  assert.ok(crowd.agents.every((a) => !before.has(a.id)), 'everyone from the gate has gone');
  for (const s of taken) assert.ok(crowd.agents.some((a) => a.seat === s), 'a seat at the gate is still taken');
});

test('the player slides round a person instead of walking through them', () => {
  const person = [{ x: 0, z: -1 }];
  // Walking straight at them, 0.5 m away (closer than the two radii, 0.65): the move towards them is taken off.
  const [dx, dz] = slideRound({ x: 0, z: -0.5 }, 0, -0.1, 0.35, person);
  assert.ok(Math.abs(dz) < 1e-9 && Math.abs(dx) < 1e-9, `still moving into them: ${dx}, ${dz}`);
  // Walking past them sideways is fine, and so is walking away.
  assert.deepEqual(slideRound({ x: 0, z: -0.5 }, 0.1, 0, 0.35, person).map((v) => +v.toFixed(6)), [0.1, 0]);
  assert.deepEqual(slideRound({ x: 0, z: -0.5 }, 0, 0.1, 0.35, person), [0, 0.1]);
  // Far from anyone, nothing changes.
  assert.deepEqual(slideRound({ x: 5, z: 5 }, 0.1, 0.1, 0.35, person), [0.1, 0.1]);
});

test('the shortest way along the network: A* finds it, both ends included, or null when there is none', () => {
  const graph = buildWalkGraph(
    [
      { line: [[0, 0], [10, 0], [20, 0]], width: 4 },
      { line: [[0, 0], [0, 30], [20, 30], [20, 0]], width: 4 },
      { line: [[100, 100], [110, 100]], width: 4 },
    ],
    () => true,
    () => true,
  );
  const at = (x: number, z: number) => graph.nodes.findIndex((n) => n.x === x && n.z === z);
  assert.deepEqual(findPath(graph, at(0, 0), at(20, 0))?.map((i) => [graph.nodes[i].x, graph.nodes[i].z]), [[0, 0], [10, 0], [20, 0]], 'the short way, not round the loop');
  assert.deepEqual(findPath(graph, at(10, 0), at(10, 0)), [at(10, 0)]);
  assert.equal(findPath(graph, at(0, 0), at(100, 100)), null, 'not joined');
});

test('somebody sent somewhere walks there along the roads, and (held) waits there', () => {
  taken.clear();
  const crowd = new Crowd(cw, { seed: 3, models: 5 });
  // From Mummy's Kitchen to the Discussion Area: where the cast stand at each (the fare stops' waiting points).
  const stops = worldFareStops(world);
  const from = stops.find((s) => s.name === 'Mummy’s Kitchen')!.wait;
  const goal = stops.find((s) => s.name === 'Discussion Area')!.wait;
  const a = crowd.placeWaiting(from.x, from.z, goal.x, goal.z)!;
  assert.ok(a);
  assert.ok(crowd.sendTo(a, goal.x, goal.z));
  let inside = 0;
  for (let k = 0; k < 30 * 300 && a.state !== 'wait'; k++) {
    crowd.update(1 / 30, { x: a.x, z: a.z });
    if (solid(a.x, a.z, CROWD.radius - 0.05)) inside++;
  }
  assert.equal(a.state, 'wait', 'got there and stands');
  assert.ok(Math.hypot(a.x - goal.x, a.z - goal.z) < 1.5, `within a metre or so (${Math.hypot(a.x - goal.x, a.z - goal.z).toFixed(2)} m)`);
  assert.equal(inside, 0, 'never inside anything on the way');
  assert.ok(crowd.agents.includes(a), 'held: not sent away');
  crowd.dismiss(a);
  assert.ok(!crowd.agents.includes(a));
});

test('somebody can be put straight onto a seat (a classmate already sat in the lecture), held there till dismissed', () => {
  taken.clear();
  const crowd = new Crowd(cw, { seed: 3, models: 5 });
  const seat = world.seats.find((s) => world.indoors(s.x, s.z) !== null)!;
  const a = crowd.placeSeated(seat, 2)!;
  assert.ok(a && a.model === 2 && a.state === 'seated' && taken.has(seat));
  assert.equal(crowd.placeSeated(seat), null, 'not two on one seat');
  for (let k = 0; k < 30 * 60; k++) crowd.update(1 / 30, { x: seat.x, z: seat.z });
  assert.equal(a.state, 'seated', 'still sat a minute later');
  crowd.dismiss(a);
  assert.ok(!taken.has(seat), 'the seat is free again');
});

// --- people and moving kekes (Phase 2): nobody stands in a keke's way or steps out in front of one ---------------
const roadX = roadCentreX(85);

test('people walking along Poly Road keep to the sidewalk and the verge, not the tarmac', () => {
  const half = APPROACH.roadWidth / 2;
  let [along, onTarmac] = [0, 0];
  run({ x: roadX, z: 85 }, 60, (crowd, k) => {
    if (k % 15) return;
    for (const a of crowd.agents) {
      if (a.state !== 'walk' || a.z < 60 || a.z > 150) continue;
      const off = Math.abs(a.x - roadCentreX(a.z));
      if (off > half + 4) continue; // walking somewhere else, not along Poly Road
      along++;
      if (off < half) onTarmac++;
    }
  });
  assert.ok(along > 200, `only ${along} sightings of people walking along Poly Road`);
  assert.ok(onTarmac / along < 0.15, `${((100 * onTarmac) / along).toFixed(0)}% of them were on the tarmac`);
});

test('somebody standing in the road steps out of the way of a keke coming at them', () => {
  taken.clear();
  const crowd = new Crowd(cw, { seed: 3, models: 3 });
  const a = crowd.placeWaiting(roadX + 0.5, 85, roadX + 0.5, 70)!;
  const keke = { x: a.x, z: 70, yaw: 0, speed: 8 }; // heading +z, straight at them
  for (let k = 0; k < 2 * 30; k++) crowd.update(1 / 30, { x: a.x, z: a.z }, [keke]);
  const side = a.x - keke.x; // yaw 0: the keke's left is +x
  assert.ok(Math.abs(side) >= 1.5, `out of its path: ${side.toFixed(2)} m to the side`);
});

test('somebody about to cross waits for a coming keke to pass, then crosses', () => {
  taken.clear();
  const crowd = new Crowd(cw, { seed: 4, models: 3 });
  const a = crowd.placeWaiting(roadX + 1.5, 85, roadX, 85)!;
  const keke = { x: a.x - 2.2, z: 72, yaw: 0, speed: 8 };
  assert.ok(crowd.sendTo(a, keke.x - 1.5, 85));
  let closest = Infinity;
  for (let k = 0; k < 2 * 30; k++) {
    crowd.update(1 / 30, { x: a.x, z: a.z }, [keke]);
    closest = Math.min(closest, Math.abs(a.x - keke.x));
  }
  assert.ok(closest >= 1.5, `kept out of its path while it came: ${closest.toFixed(2)} m`);
  for (let k = 0; k < 6 * 30; k++) crowd.update(1 / 30, { x: a.x, z: a.z }, []);
  assert.ok(a.x < keke.x, `crossed once it had gone: ${(a.x - keke.x).toFixed(2)} m`);
});

// --- acting a clip out (bodyEmotes.ts: the baked Mixamo clips on townspeople) -----------------------------------
const facing = (a: Agent, x: number, z: number) => Math.abs(angleTo(a.yaw, Math.atan2(-(x - a.x), -(z - a.z))));
const free = (a: Agent) => !a.held && !a.seated && !a.scripted && (a.state === 'walk' || a.state === 'pause');

/** A crowd round `focus`, run for a second so people are walking. */
function walking(focus: { x: number; z: number }, seed = 7): Crowd {
  taken.clear();
  const crowd = new Crowd(cw, { seed, models: 5 });
  for (let k = 0; k < 30; k++) crowd.update(1 / 30, focus);
  return crowd;
}

test('somebody acting a clip out stops where they are, turns to face, and it counts once', () => {
  const focus = { x: roadX, z: 85 };
  const crowd = walking(focus);
  const a = crowd.agents.find((p) => p.state === 'walk' && !p.held && p.gait === 'walk' && p.loco.speed > 0.5)!;
  assert.ok(a, 'somebody walking');
  const face = { x: a.x + 3, z: a.z + 1 };
  assert.equal(crowd.perform(a, 'Taunt', 2.8, face), true);
  assert.equal(a.act, 'Taunt');
  assert.equal(a.acts, 1);
  const at = { x: a.x, z: a.z };
  for (let k = 0; k < 2.5 * 30; k++) crowd.update(1 / 30, focus);
  assert.ok(Math.hypot(a.x - at.x, a.z - at.z) < 0.4, `stood still: moved ${Math.hypot(a.x - at.x, a.z - at.z).toFixed(2)} m`);
  assert.ok(a.loco.speed < 0.05, `speed ${a.loco.speed}`);
  assert.ok(facing(a, face.x, face.z) < 0.15, `faces them: ${facing(a, face.x, face.z).toFixed(2)} rad off`);
  assert.equal(a.acts, 1, 'counted once, not every frame');
  for (let k = 0; k < 4 * 30; k++) crowd.update(1 / 30, focus);
  assert.ok(Math.hypot(a.x - at.x, a.z - at.z) > 1 || a.state !== 'walk', 'then gets on with their day');
});

test('somebody acting stays put even when sent off, then goes (a robber reeling from a shove, then running)', () => {
  taken.clear();
  const crowd = new Crowd(cw, { seed: 3, models: 3 });
  const a = crowd.placeWaiting(roadX + 1.5, 85, roadX, 85)!;
  assert.ok(crowd.perform(a, 'Uppercut', 1.7));
  assert.ok(crowd.sendTo(a, roadX + 1.5, 120));
  const at = { x: a.x, z: a.z };
  for (let k = 0; k < 1.5 * 30; k++) crowd.update(1 / 30, at);
  assert.ok(Math.hypot(a.x - at.x, a.z - at.z) < 0.2, 'not off before the clip is done');
  for (let k = 0; k < 3 * 30; k++) crowd.update(1 / 30, at);
  assert.ok(Math.hypot(a.x - at.x, a.z - at.z) > 1.5, 'then away');
});

test('nobody acts a clip out sitting down', () => {
  taken.clear();
  const crowd = new Crowd(cw, { seed: 3, models: 3 });
  const seat = world.seats.find((s) => world.indoors(s.x, s.z) !== null)!;
  const a = crowd.placeSeated(seat)!;
  assert.equal(crowd.perform(a, 'Bboy', 2.2), false);
  assert.equal(a.act, null);
  assert.equal(a.acts, 0);
});

test('the seated clerk can talk or nod at the player without getting up', () => {
  taken.clear();
  const crowd = new Crowd(cw, { seed: 3, models: 3 });
  const seat = world.seats.find((s) => world.indoors(s.x, s.z) !== null)!;
  const a = crowd.placeSeated(seat, 2)!;
  const face = { x: a.x - 3, z: a.z + 1 };
  assert.equal(crowd.performSeated(a, 'Talk', 2.2, face), true);
  assert.equal(a.act, 'Talk');
  assert.equal(a.acts, 1, 'counted once for the view to play the clip');
  for (let k = 0; k < 1.5 * 30; k++) crowd.update(1 / 30, { x: seat.x, z: seat.z });
  assert.equal(a.state, 'seated', 'still on the seat');
  assert.ok(facing(a, face.x, face.z) < 0.2, `turned to the player: ${facing(a, face.x, face.z).toFixed(2)} rad off`);
  assert.equal(a.acts, 1, 'one cue, not one per frame');
});

test('dance near the townspeople and the nearest joins in; three at most, and never somebody busy (held)', () => {
  const focus = { x: roadX, z: 85 };
  const crowd = walking(focus);
  // Where the most free people are within a dance's reach.
  const range = CROWD_REACTIONS.dance!.range;
  const near = (p: { x: number; z: number }) => crowd.agents.filter((o) => free(o) && Math.hypot(o.x - p.x, o.z - p.z) <= range);
  const centre = crowd.agents.filter(free).sort((p, q) => near(q).length - near(p).length)[0];
  assert.ok(centre && near(centre).length >= 1);
  const me = { x: centre.x + 0.6, z: centre.z };
  const busy = crowd.placeWaiting(me.x + 0.8, me.z, me.x, me.z);
  const nearest = near(me).sort((p, q) => Math.hypot(p.x - me.x, p.z - me.z) - Math.hypot(q.x - me.x, q.z - me.z))[0];
  const who = crowd.react(me.x, me.z, 'dance');
  assert.ok(who.length >= 1 && who.length <= 3, `${who.length} joined`);
  assert.ok(who.includes(nearest), 'the nearest answers');
  if (busy) assert.ok(!who.includes(busy), 'somebody held for a story or a fare does not');
  for (const p of who) {
    assert.equal(p.act, 'Bboy');
    assert.ok(Math.hypot(p.x - me.x, p.z - me.z) <= range);
  }
});

test('taunt and shadowbox only play on the player, never on a nearby ordinary walker', () => {
  const focus = { x: roadX, z: 85 };
  const crowd = walking(focus);
  const range = CROWD_REACTIONS.dance!.range;
  const near = (p: { x: number; z: number }) => crowd.agents.filter((o) => free(o) && Math.hypot(o.x - p.x, o.z - p.z) <= range);
  const centre = crowd.agents.filter(free).sort((p, q) => near(q).length - near(p).length)[0];
  assert.ok(centre && near(centre).length >= 1, 'there is somebody close enough to have copied it');
  // Counted, not just looked at: somebody may already be acting something of their own out (picking over a stall's fruit).
  const acts = new Map(crowd.agents.map((a) => [a.id, a.acts]));
  assert.deepEqual(crowd.react(centre.x, centre.z, 'taunt'), []);
  assert.deepEqual(crowd.react(centre.x, centre.z, 'box'), []);
  assert.ok(crowd.agents.every((a) => a.acts === acts.get(a.id)), 'nobody was posed by either emote');
});

test('a body emote with nobody about gets no answer, and a face emote never does', () => {
  const crowd = walking({ x: roadX, z: 85 });
  assert.deepEqual(crowd.react(roadX + 5000, 85, 'dance'), []);
  const a = crowd.agents.find(free)!;
  assert.deepEqual(crowd.react(a.x, a.z, 'thumbs'), []);
});

/** Metres from (x, z) to the nearest point of a rectangle (0 inside it). */
const toRect = (r: { minX: number; maxX: number; minZ: number; maxZ: number }, x: number, z: number) =>
  Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ));

test('people passing an umbrella stall now and then stop to pick over the fruit', () => {
  const umbrellas = world.stalls.filter((s) => s.kind === 'umbrella');
  const produce = world.stalls.filter((s) => s.kind === 'produce');
  assert.ok(umbrellas.length > 0 && produce.length === 1, 'the crowd knows both produce sources');
  assert.equal(cw.stalls?.length, umbrellas.length + produce.length, 'the crowd knows the produce stalls and shop counters');
  const s = umbrellas[0];
  const seen = new Set<number>();
  run({ x: (s.minX + s.maxX) / 2, z: (s.minZ + s.maxZ) / 2 }, 180, (crowd) => {
    for (const a of crowd.agents) {
      if (a.act !== 'PickFruit' || seen.has(a.id)) continue;
      seen.add(a.id);
      const d = Math.min(...umbrellas.map((u) => toRect(u, a.x, a.z)));
      assert.ok(d < 2.5, `picking fruit ${d.toFixed(2)} m from a stall`);
    }
  });
  assert.ok(seen.size >= 1, 'somebody stopped at a stall in three minutes');
});

test('the produce-shop counter is browsed with the same PickFruit animation', () => {
  const s = SHOP_TRADE_PATCHES.find((p) => p.kind === 'produce')!;
  assert.ok(s && cw.stalls?.some((p) => p === s), 'the produce counter is not offered to passers-by');
  // A straight footpath past the counter, so the only thing under test is the browse filter and animation.
  const graph = buildWalkGraph(
    [{ line: [[s.approach.x - 12, s.approach.z], [s.approach.x + 12, s.approach.z]], width: 2 }],
    () => true,
    () => true,
  );
  const open: CrowdWorld = {
    graph,
    seats: [],
    isClear: () => true,
    move: (p, dx, dz) => ((p.x += dx), (p.z += dz), false),
    stalls: [s],
  };
  taken.clear();
  const crowd = new Crowd(open, { seed: 7, models: 5 });
  const focus = { x: s.approach.x, z: s.approach.z };
  const seen = new Set<number>();
  for (let k = 0; k < 180 * 30; k++) {
    crowd.update(1 / 30, focus);
    for (const a of crowd.agents) {
      if (a.act !== 'PickFruit' || seen.has(a.id)) continue;
      seen.add(a.id);
      assert.ok(toRect(s, a.x, a.z) < 2.5, `picking produce ${toRect(s, a.x, a.z).toFixed(2)} m from the counter`);
    }
  }
  assert.ok(seen.size >= 1, 'nobody browsed the produce counter in three minutes');
});

test('a keke whizzing past makes somebody standing at the kerb flinch back, once', () => {
  taken.clear();
  const crowd = new Crowd(cw, { seed: 4, models: 3 });
  const a = crowd.placeWaiting(roadX + 1.5, 85, roadX, 85)!;
  const keke = { x: a.x - 2.2, z: 70, yaw: 0, speed: 8 }; // beside them, not at them
  for (let k = 0; k < 4 * 30; k++) {
    keke.z += 8 / 30;
    crowd.update(1 / 30, { x: a.x, z: a.z }, [keke]);
  }
  assert.equal(a.act, 'BackStep');
  assert.equal(a.acts, 1);
});

// --- day/night roles (routine.ts): the anonymous crowd gets a roster without losing its old behaviour -------------

test('bodies are annotated by role in place, with no reordering of the model list', () => {
  assert.equal(CROWD_MODELS[11].who, 'student footballer in kit');
  assert.equal(CROWD_MODELS[14].who, 'man in a cap and denim shirt');
  assert.deepEqual(allowedModels('footballer'), [11]);
  assert.deepEqual(allowedModels('guard'), [14]);
  assert.deepEqual(allowedModels('keke-rider'), [1]);
  const students = allowedModels('student');
  assert.ok(students.includes(0) && students.includes(15) && students.includes(18));
  assert.ok(!students.includes(11), 'a student never wears the football kit');
  assert.ok(!students.includes(14), 'a student never wears the guard/staff body');
  assert.ok(allowedModels('staff').includes(12) && allowedModels('staff').includes(14));
});

test('an hour can be passed to update and people still walk, sit and stay out of walls', () => {
  const focus = { x: -8, z: 33 };
  let walked = 0;
  let sat = 0;
  const crowd = run(focus, 30, (c, k) => {
    for (const a of c.agents) {
      if (a.state === 'seated' || a.state === 'sitting' || a.state === 'rising') {
        sat++;
        continue;
      }
      walked++;
      assert.ok(!solid(a.x, a.z, CROWD.radius - 0.05), `someone inside something at ${a.x.toFixed(2)}, ${a.z.toFixed(2)}`);
      assert.equal(world.indoors(a.x, a.z), null, `someone indoors at ${a.x.toFixed(2)}, ${a.z.toFixed(2)}`);
    }
    void k;
  }, 7, 12);
  assert.ok(walked > 0 && sat > 0, `walked ${walked}, sat ${sat} observations`);
  assert.ok(crowd.agents.length > 0);
});

test('with a roster the street gets the listed roles, each in its own bodies', () => {
  taken.clear();
  const crowd = new Crowd(cw, { seed: 7, models: CROWD_MODELS.length });
  const focus = { x: 125, z: -186 };
  for (let k = 0; k < 150; k++) crowd.update(1 / 30, focus, [], 12);
  const roster = rosterFor(12, focus);
  const onFoot = crowd.agents.filter((a) => a.state !== 'seated' && a.state !== 'sitting');
  assert.ok(onFoot.length >= 15, `only ${onFoot.length} walkers with a roster`);
  for (const role of ['student', 'footballer', 'staff', 'guard', 'keke-rider'] as const) {
    const wearing = onFoot.filter((a) => a.role === role);
    assert.ok(wearing.length <= roster.walkers[role], `too many ${role}: ${wearing.length} > ${roster.walkers[role]}`);
    for (const a of wearing) assert.ok(allowedModels(role).includes(a.model), `${role} wearing body ${a.model}`);
  }
  assert.ok(onFoot.filter((a) => a.role === 'footballer').length >= 2, 'footballers are out at noon');
  assert.ok(!onFoot.some((a) => a.role === 'student' && a.model === 11), 'no student in kit');
});

test('a held body keeps its role and model when the clock moves on', () => {
  taken.clear();
  const crowd = new Crowd(cw, { seed: 7, models: CROWD_MODELS.length });
  const focus = { x: -8, z: 33 };
  const seat = cw.seats.find((s) => Math.hypot(s.x - focus.x, s.z - focus.z) < CROWD.seatRange);
  assert.ok(seat, 'a seat near the focus');
  const held = crowd.placeSeated(seat!, 11)!;
  held.role = 'footballer';
  held.held = true;
  crowd.update(1 / 30, focus, [], 23);
  const still = crowd.agents.find((a) => a.id === held.id);
  assert.ok(still, 'the held body is still here at night');
  assert.equal(still!.role, 'footballer');
  assert.equal(still!.model, 11);
});

test('generic sitters stop short of the seats reserved for guards and keke drivers', () => {
  taken.clear();
  const crowd = new Crowd(cw, { seed: 7, models: CROWD_MODELS.length });
  const focus = { x: -8, z: 33 };
  const cap = genericSeats(rosterFor(12, focus));
  assert.equal(cap, 7);
  for (let k = 0; k < 600; k++) crowd.update(1 / 30, focus, [], 12);
  const generic = crowd.agents.filter((a) => (a.state === 'seated' || a.state === 'sitting') && (a.role === undefined || a.role === 'student'));
  assert.ok(generic.length <= cap, `${generic.length} generic sitters over the ${cap}-seat cap`);
});

test('generic sitters wear student bodies even when a roster is active', () => {
  taken.clear();
  const crowd = new Crowd(cw, { seed: 1, models: CROWD_MODELS.length });
  const focus = { x: -8, z: 33 };
  for (let k = 0; k < 600; k++) crowd.update(1 / 30, focus, [], 23);
  const generic = crowd.agents.filter((a) => (a.state === 'seated' || a.state === 'sitting') && (a.role === undefined || a.role === 'student'));
  assert.ok(generic.length > 0, 'generic sitters were made');
  const students = allowedModels('student');
  for (const a of generic) assert.ok(students.includes(a.model), `a student sitter is wearing body ${a.model}`);
});
