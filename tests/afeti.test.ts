// The G. M. Afeti Auditorium in detail (src/scene/afeti.ts, buildings.ts): its windows' picture sheet and which of
// them light up after dark, the stair towers' bands of glass, the porch's balcony and columns, the hedges along the
// walls, and the floodlight over the forecourt. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { balconyPath, cellOf, Glazing, towerBands, type GlazeKind } from '../src/scene/afeti.ts';
import { NightLights, planLamps, type LampSources } from '../src/scene/nightLights.ts';
import { buildWorld } from '../src/world.ts';
import { overlapsAny, type Rect } from '../src/collision.ts';
import { WEST } from '../src/scene/layout.ts';

const SHEET = 1024;
const allCells = (): { kind: GlazeKind; curtains: boolean; lit: boolean; cell: [number, number, number, number] }[] => {
  const out: { kind: GlazeKind; curtains: boolean; lit: boolean; cell: [number, number, number, number] }[] = [];
  for (const kind of ['wide', 'tall', 'small'] as GlazeKind[]) {
    for (const curtains of [false, true]) for (const lit of [false, true]) out.push({ kind, curtains, lit, cell: cellOf(kind, curtains, lit) });
  }
  for (const kind of ['panel', 'door'] as GlazeKind[]) for (const lit of [false, true]) out.push({ kind, curtains: false, lit, cell: cellOf(kind, false, lit) });
  return out;
};

/** Which cell each quad of a Glazing shows, read back from its uvs. */
function quadsOf(g: Glazing): ReturnType<typeof allCells> {
  const cells = allCells();
  const out: ReturnType<typeof allCells> = [];
  for (let q = 0; q < g.uv.length / 12; q++) {
    const us = [0, 1, 2, 3, 4, 5].map((i) => g.uv[q * 12 + i * 2]);
    const vs = [0, 1, 2, 3, 4, 5].map((i) => g.uv[q * 12 + i * 2 + 1]);
    const x = Math.min(...us) * SHEET;
    const y = (1 - Math.max(...vs)) * SHEET;
    const hit = cells.find((c) => Math.abs(c.cell[0] + 0.5 - x) < 0.01 && Math.abs(c.cell[1] + 0.5 - y) < 0.01);
    assert.ok(hit, `quad ${q} shows a cell (${x}, ${y})`);
    out.push(hit);
  }
  return out;
}

test('every window kind has its cells on the sheet, none overlapping another', () => {
  const cells = allCells().map((c) => c.cell);
  assert.equal(new Set(cells.map((c) => c.join())).size, cells.length, 'dark and lit, bare and curtained, each its own cell');
  for (const [x, y, w, h] of cells) assert.ok(x >= 0 && y >= 0 && x + w <= SHEET && y + h <= SHEET, `cell at ${x}, ${y} is on the sheet`);
  for (let i = 0; i < cells.length; i++) {
    for (let j = i + 1; j < cells.length; j++) {
      const [a, b] = [cells[i], cells[j]];
      assert.ok(a[0] + a[2] <= b[0] || b[0] + b[2] <= a[0] || a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1], `cells ${i} and ${j} overlap`);
    }
  }
});

test('a double door is two glass doors, a window is wide, tall or small by its shape, and about half are lit', () => {
  const g = new Glazing();
  g.add(0, 0, 0, 0, -1, 1.9, 2.6, 'double');
  g.add(5, 1, 0, 0, -1, 2.4, 1.5, 'sliding', { lit: false, curtains: false });
  g.add(9, 1, 0, 0, -1, 1.8, 2.2, 'sliding', { lit: true, curtains: true });
  g.add(12, 1, 0, 0, -1, 0.9, 1.0, 'campus', { lit: false, curtains: true });
  const q = quadsOf(g);
  assert.deepEqual(q.map((c) => c.kind), ['door', 'door', 'wide', 'tall', 'small']);
  assert.deepEqual([q[3].lit, q[3].curtains, q[4].lit, q[4].curtains], [true, true, false, true]);
  // Left to itself it picks by place, the same every time.
  const many = new Glazing();
  for (let i = 0; i < 400; i++) many.add(i * 1.7, (i % 4) * 3.6 + 1.1, -50, 0, -1, 2.4, 1.5, 'sliding');
  const lit = quadsOf(many).filter((c) => c.lit).length;
  assert.ok(lit > 140 && lit < 260, `${lit} of 400 lit`);
  const again = new Glazing();
  for (let i = 0; i < 400; i++) again.add(i * 1.7, (i % 4) * 3.6 + 1.1, -50, 0, -1, 2.4, 1.5, 'sliding');
  assert.deepEqual(again.uv, many.uv);
});

test('a stair tower has glass at every landing over a plain base, a tall band by the top floor, solid above', () => {
  const bands = towerBands(WEST.cornerTower.height, 14);
  assert.equal(bands.length, 6, 'five landings and the top floor');
  assert.ok(bands[0][0] > 1, 'a plain base under the first');
  for (let i = 0; i + 1 < bands.length; i++) {
    assert.ok(Math.abs(bands[i][1] - bands[i][0] - 1.2) < 1e-9, `band ${i} is 1.2 m of glass`);
    assert.ok(Math.abs(bands[i + 1][0] - bands[i][0] - 1.8) < 1e-9, 'two to a floor');
  }
  const [t0, t1] = bands[bands.length - 1];
  assert.ok(t1 - t0 > 3 && t1 <= 14, `the top band ${t0}..${t1}`);
  assert.ok(t1 < WEST.cornerTower.height - 3, 'a solid drum over the roof');
});

test('the balcony runs out from the wall, round its rounded corners, along the front and back', () => {
  const q = WEST.porch;
  const [x0, x1, front, wall, r] = [q.minX - 0.35, q.maxX + 0.35, q.minZ - 0.15, q.maxZ, 0.9];
  const path = balconyPath(x0, x1, front, wall, r);
  assert.deepEqual(path[0], [x0, wall]);
  assert.deepEqual(path[path.length - 1], [x1, wall]);
  assert.ok(Math.abs(Math.min(...path.map((p) => p[1])) - front) < 1e-9, 'its front');
  for (const [x, z] of path) {
    assert.ok(x >= x0 - 1e-9 && x <= x1 + 1e-9 && z <= wall + 1e-9, 'inside its outline');
    // the corners are rounded: nothing in the corner squares outside the arcs
    for (const [cx, cz] of [[x0 + r, front + r], [x1 - r, front + r]]) {
      if (Math.abs(x - cx) <= r && z < cz) assert.ok(Math.hypot(x - cx, z - cz) <= r + 1e-9, 'on its curve');
    }
  }
});

test('lit windows and the towers glow after dark and not by day, fading over a second or two', () => {
  const m = new THREE.MeshLambertMaterial({ emissive: 0xffffff });
  const lights = new NightLights([], () => 0);
  lights.glow([{ material: m, on: 0.4, strength: 0.9 }]);
  const run = (darkness: number, s: number) => {
    for (let t = 0; t < s; t += 1 / 30) lights.update(1 / 30, darkness, { x: 0, z: 0 });
  };
  run(0, 2);
  assert.equal(m.emissiveIntensity, 0, 'by day');
  run(0.3, 2);
  assert.equal(m.emissiveIntensity, 0, 'at dusk, before it comes on');
  run(1, 0.5);
  assert.ok(m.emissiveIntensity > 0 && m.emissiveIntensity < 0.9, 'coming up');
  run(1, 3);
  assert.ok(Math.abs(m.emissiveIntensity - 0.9) < 1e-6, 'at night');
  run(0, 3);
  assert.equal(m.emissiveIntensity, 0, 'off again by morning');
});

test('a fixed lamp comes after every other lamp, so it leaves their draws alone', () => {
  const src: LampSources = { poles: [{ x: 0, z: 0 }, { x: 0, z: 30 }], campusPoles: [{ x: 5, z: 5 }], shops: [], stalls: [], doors: [], globes: [{ x: 1, y: 1, z: 1 }] };
  const seq = () => {
    let s = 7;
    return () => ((s = (s * 16807) % 2147483647) / 2147483647);
  };
  const before = planLamps(src, seq());
  const after = planLamps({ ...src, fixtures: [{ kind: 'campus', x: -42, y: 5, z: -56.4, px: -42, pz: -58.2 }] }, seq());
  assert.equal(after.length, before.length + 1);
  assert.deepEqual(after.slice(0, before.length), before);
  assert.equal(after[after.length - 1].kind, 'campus');
});

const scene = new THREE.Scene();
const world = buildWorld(scene);
const q = WEST.porch;
const a = WEST.auditorium;

test('the porch stands on three round columns across its front, each solid and too tall to climb', () => {
  const colZ = q.minZ + 0.45;
  for (const x of [q.minX + 0.55, (q.minX + q.maxX) / 2, q.maxX - 0.55]) {
    assert.ok(overlapsAny(x, colZ, 0.05, world.colliders), `a column at ${x.toFixed(2)}`);
    const tall = world.colliders.filter((r: Rect) => x > r.minX && x < r.maxX && colZ > r.minZ && colZ < r.maxZ);
    assert.ok(tall.every((r) => (r.top ?? Infinity) > 2.5), 'as tall as the column');
  }
  // between them, the way in is open
  assert.ok(!overlapsAny((q.minX + q.maxX) / 2 + 2.2, colZ, 0.3, world.colliders), 'room to walk between the columns');
});

test('clipped hedges run along the foot of the front either side of the porch, too tall to climb onto', () => {
  const z = a.minZ - 0.5;
  for (const x of [q.minX - 3, q.maxX + 3]) {
    const here = world.colliders.filter((r: Rect) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ);
    assert.ok(here.length > 0, `a hedge at ${x}`);
    assert.ok(here.every((r) => (r.top ?? Infinity) >= 1.4), 'not something to step or climb onto');
  }
  assert.ok(scene.getObjectByName('auditorium hedges'), 'drawn');
});

test('a floodlight on the porch balcony lights the forecourt after dark', () => {
  const cx = (q.minX + q.maxX) / 2;
  const lamp = world.lights.lamps.find((l) => l.kind === 'campus' && Math.abs(l.x - cx) < 0.5 && Math.abs(l.z - q.minZ) < 1);
  assert.ok(lamp, 'the floodlight');
  assert.ok(lamp.y > 4.5 && lamp.y < 6, `up on the balcony's front, at ${lamp.y}`);
  assert.ok(lamp.pz < q.minZ, 'its light out on the forecourt');
});

// The sides (the user, 2026-11-26: "the part facing the automobile department is almost the same, but the right and
// left sides"): sides() in buildings.ts.
const ext = WEST.auditoriumEast;
const front = ext.maxZ + 2.2; // the gate-side walkways' front

test('by the gate, the walkways on the boulevard block stand on solid columns, the ground floor a step up', () => {
  const x = ext.minX + 3;
  const top = world.ground(x, ext.maxZ + 1.1);
  assert.ok(Math.abs(top - 0.3) < 0.03, `the walkway floor at ${top.toFixed(2)}`);
  const cols = world.colliders.filter((r: Rect) => r.minX < ext.minX + 1 && r.maxX > ext.minX && r.minZ < front && r.maxZ > front - 0.6);
  assert.ok(cols.some((r) => (r.top ?? Infinity) > 10), 'a column up to the roof at the tower end');
  assert.ok(scene.getObjectByName('walkway floors'), 'drawn');
});

test('beside the walkways the block comes forward: the university board on its wall, a door, shrubs and a Norfolk pine before them', () => {
  const board = scene.getObjectByName('university board') as THREE.Mesh;
  assert.ok(board, 'the board');
  board.geometry.computeBoundingBox();
  const b = board.geometry.boundingBox!;
  assert.ok(b.min.z > front && b.min.z < front + 0.1, `on the wall's face, at z ${b.min.z.toFixed(2)}`);
  assert.ok(b.min.y > 1 && b.max.y < 2.5, 'at eye height');
  assert.ok(overlapsAny(-25, front - 0.5, 0.05, world.colliders), 'the end is solid');
  assert.ok(!overlapsAny(ext.maxX - 1.2, front + 0.5, 0.3, world.colliders), 'the way to its door is open');
  assert.ok(scene.getObjectByName('norfolk pine'), 'the pine');
  const shrubs = world.colliders.filter((r: Rect) => r.minZ < front + 0.9 && r.maxZ > front + 0.8 && r.minX > ext.minX && r.minX < ext.minX + 1);
  assert.ok(shrubs.length > 0 && shrubs.every((r) => (r.top ?? Infinity) >= 1.4), 'shrubs along the walkway, too tall to climb onto');
});

test('drapes in the university\'s blue and white hang from the walkways', () => {
  const m = scene.getObjectByName('ceremony drapes') as THREE.Mesh;
  assert.ok(m, 'drawn');
  m.geometry.computeBoundingBox();
  const b = m.geometry.boundingBox!;
  assert.ok(b.max.y > 2 * 3.6 && b.min.y > 1, `from the second floor's railing down, not to the ground (${b.min.y.toFixed(1)}..${b.max.y.toFixed(1)})`);
});

test('at the road end a floodlight on the wall lights the car park, over a hedge along its foot', () => {
  const lamp = world.lights.lamps.find((l) => l.kind === 'campus' && l.x < a.minX + 5 && l.x > a.minX && Math.abs(l.z - a.maxZ) < 1);
  assert.ok(lamp, 'the floodlight');
  assert.ok(lamp.pz > a.maxZ, 'its light out over the car park');
  const hedge = world.colliders.filter((r: Rect) => r.minX < a.minX + 3 && r.maxX > a.minX + 3 && r.minZ < a.maxZ + 0.5 && r.maxZ > a.maxZ + 0.4);
  assert.ok(hedge.length > 0 && hedge.every((r) => (r.top ?? Infinity) >= 1.4), 'a hedge along the foot of the wall');
});
