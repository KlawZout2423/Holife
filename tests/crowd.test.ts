// Townspeople (crowd.ts): where they walk, that they never end up inside anything, and how they use the seats.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { allRoads } from '../src/scene/grounds.ts';
import { buildWalkGraph, Crowd, CROWD, crowdWorld, lanePoint, laneOffset, slideRound, type Agent } from '../src/crowd.ts';
import { taken } from '../src/seating.ts';

const world = buildWorld(new THREE.Scene());
const cw = crowdWorld(world, allRoads());
const g = cw.graph;
const solid = (x: number, z: number, r: number) =>
  world.walls.overlaps(x, z, r) || world.colliders.some((c) => x + r > c.minX + 0.02 && x - r < c.maxX - 0.02 && z + r > c.minZ + 0.02 && z - r < c.maxZ - 0.02);

/** Runs a crowd round `focus` for `seconds`, calling `check` after every step. */
function run(focus: { x: number; z: number }, seconds: number, check: (crowd: Crowd, k: number) => void, seed = 7): Crowd {
  taken.clear();
  const crowd = new Crowd(cw, { seed, models: 5 });
  for (let k = 0; k < seconds * 30; k++) {
    crowd.update(1 / 30, focus);
    check(crowd, k);
  }
  return crowd;
}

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
