// The Automobile Department quarter (src/scene/automobile.ts): the three-storey department with walkways onto its
// yard, the HTU-JMTC Vehicle Service Centre at the road, the walled yard and its gatehouse, the red-earth forecourt,
// the taxi rank's canopy, and the campus wall carried on down the west side. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AUTO, AUTO_WORKSHOP, AUTO_YARD_CARS, buildAutoQuarter, quarterToWorld, WEST_WALL } from '../src/scene/automobile.ts';
import { collidersFromScene, ringsFromScene } from '../src/colliders.ts';
import { overlapsAny } from '../src/collision.ts';
import { GroundHeights } from '../src/ground.ts';
import { osmFootprints } from '../src/scene/footprints.ts';
import { TAXIS } from '../src/scene/layout.ts';
import { OSM_BUILDINGS } from '../src/scene/osmData.ts';
import { CAR_SIZE } from '../src/scene/cars.ts';
import type { Seat } from '../src/scene/kit.ts';
import { pointInRing, Walls } from '../src/walls.ts';

const scene = new THREE.Scene();
buildAutoQuarter(scene);
const rects = collidersFromScene(scene);
const walls = new Walls(ringsFromScene(scene));
/** Does a person (radius r) standing at (x, z) bump into anything solid in the quarter? */
const blocked = (x: number, z: number, r = 0.3) => walls.overlaps(x, z, r) || overlapsAny(x, z, r, rects);
const collected = <T>(key: string): T[] => {
  const out: T[] = [];
  scene.traverse((o) => out.push(...((o.userData[key] as T[] | undefined) ?? [])));
  return out;
};
const osm = (id: number) => OSM_BUILDINGS.find((b) => b.id === id)!;
/** A polygon in the quarter's frame, as a scene ring. */
const polyOf = (pts: readonly (readonly [number, number])[]) =>
  pts.flatMap(([lx, lz]) => {
    const p = quarterToWorld(lx, lz);
    return [p.x, p.z];
  });

test('the hand-built department, service centre, gatehouse, taxi rank and Octagon take the place of their OSM outlines', () => {
  const { skipped } = osmFootprints(rects);
  for (const id of [314562087, 314562884, 1418371251, 1332494117, 314562254]) assert.ok(skipped.includes(id), `OSM ${id} (${osm(id).name ?? 'unnamed'}) gives way`);
  // Its neighbours stay as OSM draws them.
  for (const id of [314562086, 1331660926, 1331660925, 1332494118]) assert.ok(!skipped.includes(id), `OSM ${id} (${osm(id).name ?? 'unnamed'}) stays`);
});

test('the Automobile Department keeps a classroom inside its outline, so its lecture is still taught there', () => {
  const ring = osm(314562087).ring;
  const seats = collected<Seat>('seats').filter((s) => pointInRing(s.x, s.z, ring));
  assert.ok(seats.length >= 6, `${seats.length} seats in the department (a venue needs 6)`);
  const rooms = collected<{ ring: number[]; floor: number; ceiling: number }>('indoors');
  for (const s of seats) {
    assert.ok(rooms.some((r) => pointInRing(s.x, s.z, r.ring)), `seat at ${s.x.toFixed(1)}, ${s.z.toFixed(1)} is indoors`);
  }
});

test('you can walk from the yard, along the walkway and through the door to the back of the classroom', () => {
  const path = AUTO.dept.toClassroom.map(([lx, lz]) => quarterToWorld(lx, lz));
  for (let k = 1; k < path.length; k++) {
    const [a, b] = [path[k - 1], path[k]];
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1);
    for (let i = 0; i <= n; i++) {
      const [x, z] = [a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n];
      assert.ok(!blocked(x, z), `free at ${x.toFixed(2)}, ${z.toFixed(2)} (leg ${k})`);
    }
  }
  // ...and not through the walls round it.
  const inRoom = quarterToWorld(AUTO.dept.rooms.minX + 1.5, AUTO.dept.classroom.minZ + 2);
  const behindWall = quarterToWorld(AUTO.dept.rooms.minX - 1, AUTO.dept.classroom.minZ + 2);
  assert.ok(!blocked(inRoom.x, inRoom.z), 'inside the room is free');
  assert.ok(!blocked(behindWall.x, behindWall.z), 'the walkway outside is free');
  const wall = quarterToWorld(AUTO.dept.rooms.minX + 0.1, AUTO.dept.classroom.minZ + 2);
  assert.ok(blocked(wall.x, wall.z), 'the classroom wall away from the door is solid');
});

test('the yard is concrete and the forecourt red earth', () => {
  const ground = new GroundHeights(scene, { minX: -120, maxX: 40, minZ: -300, maxZ: -150 });
  const yard = quarterToWorld(-2, 0);
  const front = quarterToWorld(-20, 42);
  assert.equal(ground.kind(yard.x, yard.z), 'concrete');
  assert.equal(ground.kind(front.x, front.z), 'earth');
  // Neither is a step: both lie a few centimetres up, like the rest of the ground.
  assert.ok(ground.at(yard.x, yard.z) < 0.1 && ground.at(front.x, front.z) < 0.1);
});

test('the taxis still have room to queue beside the rank, and the yard cars stand clear of the buildings', () => {
  for (const [x, z] of TAXIS) assert.ok(!blocked(x, z, CAR_SIZE.taxi.width / 2), `taxi spot ${x}, ${z} is clear`);
  assert.ok(AUTO_YARD_CARS.length >= 4, 'cars in for service');
  for (const c of AUTO_YARD_CARS) {
    const half = CAR_SIZE[c.kind].length / 2;
    for (const t of [-half, 0, half]) {
      const [x, z] = [c.x - Math.sin(c.yaw) * t, c.z - Math.cos(c.yaw) * t];
      assert.ok(!blocked(x, z, CAR_SIZE[c.kind].width / 2), `${c.kind} at ${c.x.toFixed(1)}, ${c.z.toFixed(1)} is clear`);
    }
  }
});

test('people can sit on the benches under the taxi rank canopy', () => {
  const rank = osm(1332494117).ring;
  const seats = collected<Seat>('seats').filter((s) => pointInRing(s.x, s.z, rank));
  assert.ok(seats.length >= 6, `${seats.length} places to wait`);
});

test('the campus wall carries on down the west side, open where the road leaves the campus', () => {
  const [ax, az] = WEST_WALL.from;
  const [bx, bz] = WEST_WALL.to;
  const len = Math.hypot(bx - ax, bz - az);
  const at = (d: number) => [ax + ((bx - ax) * d) / len, az + ((bz - az) * d) / len] as const;
  for (const d of [5, 60, 150, 240, 280, len - 3]) {
    const [x, z] = at(d);
    assert.ok(blocked(x, z, 0.3), `the wall stands ${d.toFixed(0)} m along`);
  }
  const [gx, gz] = WEST_WALL.gate;
  assert.ok(!blocked(gx, gz, 1.5), 'the road through the side gate is open');
  assert.ok(bz < -280, 'it runs on past the Automobile Department');
});

test('after dark there are lamps on the walkways, the veranda, the hut and under the rank', () => {
  const lamps = collected<{ kind: string; x: number; y: number; z: number; px: number; pz: number }>('fixtures');
  assert.ok(lamps.length >= 12, `${lamps.length} lamps`);
  for (const l of lamps) {
    assert.ok(l.y > 2 && l.y < 4, `a lamp at ${l.y.toFixed(1)} m is on a wall or under a roof`);
    assert.ok(Math.hypot(l.px - l.x, l.pz - l.z) < 2, 'its pool falls by it (nightLights.test.ts)');
  }
  const outline = (a: { minX: number; maxX: number; minZ: number; maxZ: number }) =>
    [[a.maxX, a.maxZ], [a.minX, a.maxZ], [a.minX, a.minZ], [a.maxX, a.minZ]].flatMap(([lx, lz]) => {
      const p = quarterToWorld(lx, lz);
      return [p.x, p.z];
    });
  const [dept, lab] = [outline(AUTO.dept.outline), outline(AUTO.lab.outline)];
  assert.ok(lamps.filter((l) => pointInRing(l.px, l.pz, dept)).length >= 4, 'the department walkway is lit');
  assert.ok(lamps.filter((l) => pointInRing(l.px, l.pz, lab)).length >= 4, 'the lab walkway is lit');
  assert.ok(lamps.some((l) => pointInRing(l.px, l.pz, osm(1332494117).ring)), 'a lamp under the rank');
});

test('the workshops: two open sheds with a car up on a lift, stripped cars on stands, and more cars parked outside', () => {
  const { hangars, lifted, stripped } = AUTO_WORKSHOP;
  assert.equal(hangars.length, 2, 'two sheds');
  const under = (x: number, z: number) => hangars.some((h) => pointInRing(x, z, h.ring));
  assert.ok(lifted.length >= 1 && lifted.every((c) => under(c.x, c.z)), 'a car up on a lift, under a roof');
  assert.ok(stripped.length >= 3, `${stripped.length} cars stripped down`);
  assert.ok(stripped.filter((c) => under(c.x, c.z)).length >= 2, 'stripped in the sheds');
  assert.ok(stripped.some((c) => !under(c.x, c.z)), 'and an old one out in the open');
  // A stripped car has no wheels (its tyres and rims are left off) and stands on stands, up off the ground.
  const shells = scene.getObjectByName('automobile workshop: stripped cars');
  assert.ok(shells, 'drawn');
  shells.traverse((o) => assert.ok(!/ (trim|metal)$/.test(o.name), `${o.name}: no tyres or rims`));
  assert.ok(shells.position.y > 0.3, 'up on stands');
  const lift = scene.getObjectByName('automobile workshop: car on the lift');
  assert.ok(lift && lift.position.y > 1.5, 'the lift is up');
  for (const c of [...stripped, ...lifted]) assert.ok(blocked(c.x, c.z, 0.3), `the car or its lift at ${c.x.toFixed(1)}, ${c.z.toFixed(1)} is solid`);
  // Under the sheds there is room to walk between the cars.
  for (const h of hangars) assert.ok(!blocked(h.aisle[0], h.aisle[1]), 'an aisle down the shed');
  // Parked cars: some in the sheds, the rest outside in the yard and on the forecourt.
  const parked = AUTO_YARD_CARS.filter((c) => !under(c.x, c.z));
  assert.ok(AUTO_YARD_CARS.some((c) => under(c.x, c.z)), 'some cars waiting in the sheds');
  assert.ok(parked.length >= 7, `${parked.length} cars outside`);
  const front = polyOf(AUTO.forecourt.ring);
  assert.ok(parked.filter((c) => pointInRing(c.x, c.z, front)).length >= 2, 'customers parked on the forecourt');
  for (const c of [...AUTO_YARD_CARS, ...stripped]) {
    for (const h of hangars) for (const [x, z] of h.columns) assert.ok(Math.hypot(c.x - x, c.z - z) > 1.2, 'no car on a column');
  }
});

test('trees are kept out of the buildings and the yard', () => {
  const out = collected<number[]>('treesOut');
  for (const [lx, lz] of [[15, 0], [-28, 0], [-24, 32], [-2, 0], [-8, 33]] as const) {
    const p = quarterToWorld(lx, lz);
    assert.ok(out.some((r) => pointInRing(p.x, p.z, r)), `no tree at ${lx}, ${lz}`);
  }
});
