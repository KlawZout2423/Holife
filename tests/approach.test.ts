// The approach outside the gate: Poly Road to Nogora Junction, Gbalave Street, the Wudake Avenue crossroads.
// Tested through the real colliders the world produces. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { moveWithCollision, overlapsAny, type Rect } from '../src/collision.ts';
import { PLAYER_RADIUS } from '../src/player.ts';
import { collidersFromScene } from '../src/colliders.ts';
import { roadCentreX, sidewalkBand } from '../src/scene/approach.ts';
import { SHOP_INTERIORS, SHOP_POSTS, SHOP_TRADE_PATCHES } from '../src/scene/shops.ts';
import { toScene } from '../src/scene/geo.ts';
import { APPROACH, STREET, type Point2 } from '../src/scene/layout.ts';

const R = 0.35; // player half-size
const scene = new THREE.Scene();
const world = buildWorld(scene);

function inside(p: { x: number; z: number }, b: Rect): boolean {
  const e = 1e-6;
  return p.x + R > b.minX + e && p.x - R < b.maxX - e && p.z + R > b.minZ + e && p.z - R < b.maxZ - e;
}
const insideAny = (p: { x: number; z: number }) => world.colliders.some((c) => inside(p, c)) || world.walls.overlaps(p.x, p.z, R);

/** Walks a polyline in 0.25 m steps and fails if any step is blocked or the walker ends anywhere else. */
function walkPath(points: { x: number; z: number }[], label = 'path'): void {
  const p = { ...points[0] };
  assert.ok(!insideAny(p), `${label}: starts inside something at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
  for (let i = 1; i < points.length; i++) {
    const to = points[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - p.x, to.z - p.z) / 0.25));
    const dx = (to.x - p.x) / steps;
    const dz = (to.z - p.z) / steps;
    for (let s = 0; s < steps; s++) {
      const blocked = moveWithCollision(p, dx, dz, R, world.colliders, world.bounds, world.walls);
      assert.ok(!blocked, `${label}: blocked at ${p.x.toFixed(2)}, ${p.z.toFixed(2)} on the way to ${to.x.toFixed(1)}, ${to.z.toFixed(1)}`);
    }
  }
}

const along = (from: { x: number; z: number }, to: Point2, metres: number) => {
  const d = Math.hypot(to[0] - from.x, to[1] - from.z);
  return { x: from.x + (metres * (to[0] - from.x)) / d, z: from.z + (metres * (to[1] - from.z)) / d };
};

test('the approach is laid out from OpenStreetMap', () => {
  const j = toScene(6.5930681, 0.4707629); // Nogora Junction
  const g = toScene(6.5923148, 0.470257); // start of Gbalave Street
  assert.ok(Math.hypot(APPROACH.junction.x - j.x, APPROACH.junction.z - j.z) < 0.5, 'junction');
  assert.ok(Math.hypot(APPROACH.gbalave[0][0] - g.x, APPROACH.gbalave[0][1] - g.z) < 0.5, 'Gbalave Street');
});

test('the island outside the gate leaves both carriageways open to where they merge', () => {
  for (const x of [-3.8, 3.8]) walkPath([{ x, z: 4 }, { x, z: 52 }], `carriageway x=${x}`);
});

test('Poly Road can be walked from the gate to Nogora Junction', () => {
  walkPath([{ x: -3.8, z: 5 }, { x: -3.8, z: 52 }, { x: 0, z: 54 }, { x: APPROACH.junction.x, z: APPROACH.junction.z }]);
});

test('Gbalave Street can be walked from Poly Road to the edge of the world', () => {
  const b = world.bounds;
  const within = ([x, z]: Point2) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ;
  const pts = APPROACH.gbalave.filter(within);
  const [ax, az] = pts[pts.length - 1];
  const [bx, bz] = APPROACH.gbalave[pts.length]; // the first point past the edge
  const t = (b.maxX - 1 - ax) / (bx - ax);
  walkPath([...pts.map(([x, z]) => ({ x, z })), { x: ax + t * (bx - ax), z: az + t * (bz - az) }]);
});

test('every arm of Nogora Junction is open for 15 m', () => {
  const j = APPROACH.junction;
  const arms: [string, Point2][] = [
    ['Poly Road on', APPROACH.road[2]],
    ['Wudake Avenue NW', APPROACH.wudakeNW[1]],
    ['Wudake Avenue S', APPROACH.wudakeS[1]],
    ['Poly Road back towards the gate', APPROACH.road[0]],
  ];
  for (const [label, next] of arms) walkPath([{ x: j.x, z: j.z }, along(j, next, 15)], label);
});

test('the shops stand behind the -x walkway of Poly Road, inside the shop strip', () => {
  const mesh = scene.getObjectByName('shops');
  assert.ok(mesh, 'no mesh named "shops"');
  const shops = collidersFromScene(mesh);
  assert.ok(shops.length >= 8, `only ${shops.length} shops`);
  const strip = APPROACH.shopStrip;
  for (const s of shops) {
    const front = roadCentreX((s.minZ + s.maxZ) / 2) - APPROACH.roadWidth / 2 - APPROACH.shoulder;
    assert.ok(s.maxX <= front + 0.01, `shop at z ${s.minZ.toFixed(1)}..${s.maxZ.toFixed(1)} reaches x=${s.maxX.toFixed(2)}, walkway starts at ${front.toFixed(2)}`);
    assert.ok(s.minZ >= strip.fromZ - 1e-6 && s.maxZ <= strip.toZ + 1e-6, `shop at z ${s.minZ.toFixed(1)}..${s.maxZ.toFixed(1)} is outside the strip`);
  }
});

test('the walkway in front of the shops is clear', () => {
  const x = (z: number) => roadCentreX(z) - APPROACH.roadWidth / 2 - APPROACH.shoulder / 2;
  const { fromZ, toZ } = APPROACH.shopStrip;
  walkPath([{ x: x(fromZ), z: fromZ }, { x: x(toZ), z: toZ }], 'walkway in front of the shops');
});

test('three open shops have usable interiors and one indoor stand point each', () => {
  assert.deepEqual(SHOP_INTERIORS.map((s) => s.bay), [1, 5, 7], 'unexpected staffed bays');
  assert.equal(SHOP_POSTS.length, 3, 'one post per staffed shop');
  assert.ok(SHOP_POSTS.every((p) => p.kind === 'shop'), 'no fruit-stall post');
  const strip = APPROACH.shopStrip;
  for (const shop of SHOP_INTERIORS) {
    const inside = world.indoors(shop.stand.x, shop.stand.z);
    assert.ok(inside, `shop ${shop.bay} stand point is not indoors`);
    assert.ok(Math.abs(inside!.floor - shop.floor) < 1e-6, `shop ${shop.bay} floor height`);
    assert.ok(Math.abs(world.ground(shop.stand.x, shop.stand.z) - shop.floor) < 1e-6, `shop ${shop.bay} has no walkable floor`);
    assert.ok(!insideAny(shop.stand), `shop ${shop.bay} stand point is blocked`);
    assert.ok(shop.z >= strip.fromZ && shop.z <= strip.toZ, `shop ${shop.bay} is outside the strip`);
    assert.ok(SHOP_POSTS.some((p) => Math.hypot(p.x - shop.stand.x, p.z - shop.stand.z) < 1e-6), `shop ${shop.bay} has no post`);
  }
});

test('the open counters offer kiosk, produce and food trade from outside the doorway', () => {
  assert.deepEqual(SHOP_TRADE_PATCHES.map((p) => p.kind), ['kiosk', 'produce', 'food']);
  for (const patch of SHOP_TRADE_PATCHES) {
    const toPatch = Math.hypot(
      Math.max(patch.minX - patch.approach.x, 0, patch.approach.x - patch.maxX),
      Math.max(patch.minZ - patch.approach.z, 0, patch.approach.z - patch.maxZ),
    );
    assert.ok(toPatch <= 2, `${patch.kind} counter is ${toPatch.toFixed(2)} m from its customer spot`);
    assert.ok(!insideAny(patch.approach), `${patch.kind} customer spot is blocked`);
  }
  assert.ok(!scene.getObjectByName('roadside fruit stall'), 'the old fruit stall is still built');
});

test('the spawn point is on Poly Road outside the gate, clear of everything', () => {
  assert.ok(world.spawn.z > 54 && world.spawn.z < APPROACH.junction.z, `spawn z=${world.spawn.z}`);
  assert.ok(!insideAny(world.spawn), 'spawn is inside something');
});

test('the Poly Road sidewalk starts behind the open gutter instead of lying on it (they z-fought)', () => {
  const [inner, outer] = sidewalkBand();
  const d = STREET.drain;
  const gutterOuterEdge = APPROACH.roadWidth / 2 + d.offset + d.width / 2 + d.lip;
  assert.ok(inner >= gutterOuterEdge - 1e-9, `sidewalk from ${inner} m, gutter to ${gutterOuterEdge} m`);
  assert.ok(outer - inner > 1.5, `sidewalk ${(outer - inner).toFixed(2)} m wide`);
});

test('Poly Road has no standing cars in its lanes: the kekes are its traffic, and can be driven down it', () => {
  // Where vehicles.ts used to stand two taxis and a trotro: in the lane 1.85 m right of the centreline, at z 118, 70, 92.
  for (const [z, side] of [[118, -1], [70, -1], [92, 1]] as const) {
    const x = roadCentreX(z) + side * 1.85;
    assert.ok(!overlapsAny(x, z, PLAYER_RADIUS, world.colliders) && !world.walls.overlaps(x, z, PLAYER_RADIUS), `something stands in the lane at ${x.toFixed(1)}, ${z}`);
  }
});
