// The Octagon, IT Department (src/scene/octagon.ts): four single-storey wings round an eight-sided lecture hall, as
// OSM draws its outline; verandas on white columns into the east and west courts; breeze-block screens across the
// verandas' ends; labs and lecture rooms you can walk into; the paved east court and the canopy at the hall's door.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildOctagon, OCTAGON_COURT, OCTAGON_PLAN } from '../src/scene/octagon.ts';
import { collidersFromScene, ringsFromScene } from '../src/colliders.ts';
import { overlapsAny } from '../src/collision.ts';
import { GroundHeights } from '../src/ground.ts';
import { osmFootprints, sideNormal } from '../src/scene/footprints.ts';
import { OCTAGON } from '../src/scene/layout.ts';
import { OSM_BUILDINGS } from '../src/scene/osmData.ts';
import type { Seat } from '../src/scene/kit.ts';
import { pointInRing, Walls } from '../src/walls.ts';

const scene = new THREE.Scene();
buildOctagon(scene);
const rects = collidersFromScene(scene);
const walls = new Walls(ringsFromScene(scene));
const blocked = (x: number, z: number, r = 0.3) => walls.overlaps(x, z, r) || overlapsAny(x, z, r, rects);
const collected = <T>(key: string): T[] => {
  const out: T[] = [];
  scene.traverse((o) => out.push(...((o.userData[key] as T[] | undefined) ?? [])));
  return out;
};
const RING = OSM_BUILDINGS.find((b) => b.id === OCTAGON.id)!.ring;
const rooms = collected<{ ring: number[]; floor: number; ceiling: number }>('indoors');

/** Free all the way along a path of points, a person's width either side. */
function walkable(path: readonly (readonly [number, number])[], label: string): void {
  for (let k = 1; k < path.length; k++) {
    const [[ax, az], [bx, bz]] = [path[k - 1], path[k]];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1);
    for (let i = 0; i <= n; i++) {
      const [x, z] = [ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n];
      assert.ok(!blocked(x, z), `${label}: free at ${x.toFixed(2)}, ${z.toFixed(2)} (leg ${k})`);
    }
  }
}

test('the hand-built Octagon takes the place of its OSM outline', () => {
  assert.ok(osmFootprints(rects).skipped.includes(OCTAGON.id));
});

test('four wings round an eight-sided hall, on the corners OSM gives', () => {
  const { arms, hub } = OCTAGON_PLAN;
  assert.equal(arms.length, 4);
  for (const a of arms) {
    assert.ok(a.length > 14.5 && a.length < 16.8, `a wing ${a.length.toFixed(1)} m long`);
    assert.ok(a.width > 7 && a.width < 8.8, `and ${a.width.toFixed(1)} m wide`);
  }
  assert.equal(hub.corners.length, 8);
  for (const [x, z] of hub.corners) {
    const d = Math.min(...Array.from({ length: RING.length / 2 }, (_, i) => Math.hypot(RING[2 * i] - x, RING[2 * i + 1] - z)));
    assert.ok(d < 0.01, `hall corner ${x.toFixed(1)}, ${z.toFixed(1)} is one of OSM's`);
  }
});

test('its walls are solid where OSM draws them, but for the verandas and the hall door', () => {
  let solid = 0;
  for (let i = 0; i < RING.length; i += 2) {
    const [nx, nz] = sideNormal(RING, i);
    const j = (i + 2) % RING.length;
    const [mx, mz] = [(RING[i] + RING[j]) / 2 - nx * 0.1, (RING[i + 1] + RING[j + 1]) / 2 - nz * 0.1];
    if (walls.insideRing(mx, mz) >= 0) solid++;
  }
  assert.ok(solid >= 10, `${solid} of 16 sides solid`);
});

test('labs and lecture rooms indoors, with seats enough to teach CSC 121 there', () => {
  const seats = collected<Seat>('seats').filter((s) => pointInRing(s.x, s.z, RING));
  assert.ok(seats.length >= 60, `${seats.length} seats`);
  for (const s of seats) assert.ok(rooms.some((r) => pointInRing(s.x, s.z, r.ring)), `seat at ${s.x.toFixed(1)}, ${s.z.toFixed(1)} is indoors`);
  assert.equal(rooms.length, 9, 'two rooms in each wing and the hall');
  const hall = rooms.find((r) => pointInRing(OCTAGON_PLAN.hub.centre[0], OCTAGON_PLAN.hub.centre[1], r.ring));
  assert.ok(hall && hall.ceiling > 4, 'the hall is the tall one');
});

test('you walk in under the canopy and through the hall door; along a veranda and into each room', () => {
  walkable(OCTAGON_PLAN.ways.hall, 'into the hall');
  for (const [k, way] of OCTAGON_PLAN.ways.rooms.entries()) walkable(way, `into room ${k}`);
  // The door is the only way in from the court: the wall either side of it is solid.
  const [dx, dz] = OCTAGON_PLAN.hub.door;
  const [tx, tz] = OCTAGON_PLAN.hub.doorAlong;
  assert.ok(blocked(dx + tx * 2.2, dz + tz * 2.2, 0.1) && blocked(dx - tx * 2.2, dz - tz * 2.2, 0.1), 'wall beside the door');
});

test('breeze-block screens close the verandas at the wings\' ends', () => {
  assert.equal(OCTAGON_PLAN.screens.length, 4);
  for (const [x, z] of OCTAGON_PLAN.screens) assert.ok(blocked(x, z, 0.1), `screen at ${x.toFixed(1)}, ${z.toFixed(1)} is solid`);
});

test('the east court is paved and open, the canopy on two solid columns, no trees in it', () => {
  const ground = new GroundHeights(scene, { minX: -130, maxX: -40, minZ: -200, maxZ: -120 });
  const [cx, cz] = OCTAGON_COURT.centre;
  assert.equal(ground.kind(cx, cz), 'concrete', 'pavers underfoot');
  assert.ok(!blocked(cx, cz), 'open to walk across');
  for (const [x, z] of OCTAGON_COURT.columns) assert.ok(blocked(x, z, 0.1), `canopy column at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  assert.ok(collected<number[]>('treesOut').some((r) => pointInRing(cx, cz, r)), 'no tree in the court');
  assert.ok(collected<number[]>('treesOut').some((r) => pointInRing(OCTAGON_PLAN.hub.centre[0], OCTAGON_PLAN.hub.centre[1], r)), 'nor in the hall');
});

test('lamps on the verandas and under the canopy after dark', () => {
  const lamps = collected<{ y: number; x: number; z: number; px: number; pz: number }>('fixtures');
  assert.ok(lamps.length >= 8, `${lamps.length} lamps`);
  for (const l of lamps) assert.ok(Math.hypot(l.px - l.x, l.pz - l.z) < 2 && l.y > 2 && l.y < 4, 'a lamp under a roof, its pool by it');
});

test('its tables and lab screens are real models, each table under a sitter\'s hands and on solid ground', () => {
  const props = collected<{ name: string; p: { x: number; z: number; rotY?: number } }>('props');
  const tables = props.filter((i) => i.name === 'table');
  assert.ok(tables.length >= 30, `${tables.length} tables`);
  assert.ok(props.filter((i) => i.name === 'monitor').length >= 10, 'screens in the labs');
  const seats = collected<Seat>('seats').filter((s) => pointInRing(s.x, s.z, RING));
  for (const { p } of tables) {
    assert.ok(rooms.some((r) => pointInRing(p.x, p.z, r.ring)), `table at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} is indoors`);
    const near = seats.filter((s) => Math.hypot(s.x - p.x, s.z - p.z) < 1.3 && Math.cos(s.yaw - (p.rotY ?? 0)) > 0.99);
    assert.ok(near.length >= 1, `nobody sits at the table at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}, or they sit turned from it`);
  }
});
