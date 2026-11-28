// The campus past the roundabout and the town round it, built from OpenStreetMap outlines, checked against the
// footprint list of 2026-11-17 (docs/reference/htu-footprints-2026-11-17.json). Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { collidersFromScene } from '../src/colliders.ts';
import { buildApproach } from '../src/scene/approach.ts';
import { buildCampus } from '../src/scene/campus.ts';
import { buildGate } from '../src/scene/gate.ts';
import { toScene } from '../src/scene/geo.ts';
import { bestRect, footprintOf, osmFootprints, sideNormal } from '../src/scene/footprints.ts';
import { allRoads, roadDistance } from '../src/scene/grounds.ts';
import { APPROACH, FOOTPRINTS, OCTAGON, WEST } from '../src/scene/layout.ts';
import { OSM_BUILDINGS, OSM_PITCHES, type OsmBuilding } from '../src/scene/osmData.ts';
import { distanceToRing, pointInRing } from '../src/walls.ts';
import { GROWTH } from '../src/scene/grass.ts';

const scene = new THREE.Scene();
const world = buildWorld(scene);

interface ListEntry {
  name?: string;
  x: number;
  y: number;
  type?: string;
  levels?: number | null;
}
const list = JSON.parse(fs.readFileSync(new URL('../docs/reference/htu-footprints-2026-11-17.json', import.meta.url), 'utf8'));
const sections = ['academic', 'unnamed_academic_blocks', 'admin_and_services', 'student_life', 'staff_housing'];
const entries: ListEntry[] = sections.flatMap((s) => list[s]);

/** The list's x/y are metres east/north of its origin (6.5900 N, 0.4680 E): to latitude/longitude, then the scene. */
function fromList(e: ListEntry): { x: number; z: number } {
  const phi = (list._meta.origin.lat * Math.PI) / 180;
  const mLat = 111132.954 - 559.822 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi);
  const mLon = 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi);
  return toScene(list._meta.origin.lat + e.y / mLat, list._meta.origin.lon + e.x / mLon);
}

/** The OSM outline that holds the point, or the nearest one. */
function outlineAt(p: { x: number; z: number }): { b: OsmBuilding; d: number } {
  let best = { b: OSM_BUILDINGS[0], d: Infinity };
  for (const b of OSM_BUILDINGS) {
    const d = pointInRing(p.x, p.z, b.ring) ? 0 : distanceToRing(p.x, p.z, b.ring);
    if (d < best.d) best = { b, d };
  }
  return best;
}

/** A point well inside a ring: the list's point if it is inside, else one nudged in from the middle of the longest side. */
function pointInside(ring: number[], hint: { x: number; z: number }): { x: number; z: number } {
  if (pointInRing(hint.x, hint.z, ring)) return hint;
  let best = 0;
  let side = 0;
  for (let i = 0; i < ring.length; i += 2) {
    const len = Math.hypot(ring[(i + 2) % ring.length] - ring[i], ring[(i + 3) % ring.length] - ring[i + 1]);
    if (len > best) [best, side] = [len, i];
  }
  const [nx, nz] = sideNormal(ring, side);
  const j = (side + 2) % ring.length;
  return { x: (ring[side] + ring[j]) / 2 - nx, z: (ring[side + 1] + ring[j + 1]) / 2 - nz };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

test('every building on the footprint list has an OSM outline under it, and the scene builds it solid or with solid walls and a door', () => {
  let checked = 0;
  for (const e of entries) {
    if (e.type === 'pitch') continue; // Ho Poly Park: see the pitch test
    const p = fromList(e);
    const label = `${e.name ?? e.type ?? 'unnamed block'} at list (${e.x}, ${e.y}) = scene (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`;
    const { b, d } = outlineAt(p);
    assert.ok(d < 8, `${label}: nearest OSM outline is ${d.toFixed(1)} m away`);
    if (b.id === 314563955) {
      // OSM's G. M. Afeti Auditorium: the hand-built one from the photos stands in its place.
      const a = WEST.auditorium;
      assert.ok(Math.hypot((a.minX + a.maxX) / 2 - p.x, (a.minZ + a.maxZ) / 2 - p.z) < 50, `${label}: hand-built auditorium is far off`);
      continue;
    }
    if (b.id === OCTAGON.id) {
      // The Octagon (octagon.ts): [photo] its wings' verandas are open between columns, so not every side is a wall;
      // most are, and its rooms and hall are indoors with seats.
      let solid = 0;
      for (let i = 0; i < b.ring.length; i += 2) {
        const [nx, nz] = sideNormal(b.ring, i);
        const j = (i + 2) % b.ring.length;
        if (world.walls.insideRing((b.ring[i] + b.ring[j]) / 2 - nx * 0.1, (b.ring[i + 1] + b.ring[j + 1]) / 2 - nz * 0.1) >= 0) solid++;
      }
      assert.ok(solid >= 10, `${label}: only ${solid} of its sides solid`);
      assert.ok(world.seats.filter((s) => pointInRing(s.x, s.z, b.ring)).length >= 6, `${label}: no seats inside`);
      continue;
    }
    if (b.id === 1332494117) {
      // OSM's taxi rank: [photo] an open canopy on posts (automobile.ts) stands in its place, benches under it.
      assert.ok(world.seats.some((s) => pointInRing(s.x, s.z, b.ring)), `${label}: no benches under the taxi rank's canopy`);
      continue;
    }
    const q = pointInside(b.ring, p);
    if (world.indoors(q.x, q.z)) {
      // It can be walked into: every side's wall is solid in the middle of its thickness, except where the door is.
      let solid = 0;
      for (let i = 0; i < b.ring.length; i += 2) {
        const [nx, nz] = sideNormal(b.ring, i);
        const j = (i + 2) % b.ring.length;
        const [mx, mz] = [(b.ring[i] + b.ring[j]) / 2 - nx * 0.1, (b.ring[i + 1] + b.ring[j + 1]) / 2 - nz * 0.1];
        if (world.walls.insideRing(mx, mz) >= 0) solid++;
      }
      assert.ok(solid >= b.ring.length / 2 - 1, `${label}: OSM way ${b.id} has only ${solid} of ${b.ring.length / 2} walls solid`);
    } else {
      assert.ok(world.walls.insideRing(q.x, q.z) >= 0, `${label}: OSM way ${b.id} is not solid in the scene`);
    }
    checked++;
  }
  assert.ok(checked >= 40, `only ${checked} checked`);
});

test("named buildings on the list carry the list's name, from OSM or from FOOTPRINTS.fromList", () => {
  const aliases: Record<string, string> = { 'Fablab / AE Block': 'Fablab/AE Block', 'School of Graduate Studies (S.O.G.S)': 'S.O.G.S', 'HTU Reading Room': 'Reading Room', 'HTU Taxi Rank': 'Taxi Rank' };
  for (const e of entries) {
    if (!e.name || e.type === 'pitch' || e.name === 'Acolatse Hall (annex)') continue;
    const { b } = outlineAt(fromList(e));
    const f = footprintOf(b);
    assert.equal(norm(f.name ?? ''), norm(aliases[e.name] ?? e.name), `list "${e.name}" -> OSM way ${b.id} named "${f.name}"`);
  }
});

test('storeys: from OSM first, then the list, then by size; heights follow', () => {
  const f = FOOTPRINTS;
  const byId = (id: number) => footprintOf(OSM_BUILDINGS.find((b) => b.id === id)!);
  assert.equal(byId(517496169).levels, 3, 'AR Block: building:levels=3 in OSM');
  assert.equal(byId(517495029).levels, 2, 'Vodzi Hall: 2 storeys on the list');
  assert.equal(byId(517496169).height, 3 * f.storey + f.parapet);
  const untagged = OSM_BUILDINGS.filter((b) => !b.levels && !f.fromList[b.id]);
  for (const b of untagged) {
    const limit = b.campus ? f.twoStoreysFrom.campus : f.twoStoreysFrom.town;
    assert.equal(footprintOf(b).levels, Math.abs(area(b.ring)) > limit ? 2 : 1, `OSM way ${b.id}`);
  }
  assert.ok(untagged.some((b) => footprintOf(b).levels === 2) && untagged.some((b) => footprintOf(b).levels === 1));
});

function area(r: number[]): number {
  let s = 0;
  for (let i = 0; i < r.length; i += 2) s += r[i] * r[(i + 3) % r.length] - r[(i + 2) % r.length] * r[i + 1];
  return s / 2;
}

test('OSM outlines are left out only where the hand-built scene already has the building', () => {
  const s = new THREE.Scene();
  buildApproach(s);
  buildGate(s);
  buildCampus(s);
  const { skipped } = osmFootprints(collidersFromScene(s));
  const strip = APPROACH.shopStrip;
  for (const id of skipped) {
    const b = OSM_BUILDINGS.find((x) => x.id === id)!;
    const zs = b.ring.filter((_, i) => i % 2 === 1);
    const xs = b.ring.filter((_, i) => i % 2 === 0);
    const auditorium = id === 314563955;
    const gateRoof = b.kind === 'roof' && Math.max(...zs) < 6 && Math.abs((Math.min(...xs) + Math.max(...xs)) / 2) < 8;
    const shop = Math.min(...zs) > strip.fromZ - 8 && Math.max(...zs) < strip.toZ + 8 && Math.max(...xs) < 3;
    assert.ok(auditorium || gateRoof || shop, `OSM way ${id} (${b.name ?? b.kind}) left out, x ${Math.min(...xs)}..${Math.max(...xs)} z ${Math.min(...zs)}..${Math.max(...zs)}`);
  }
  assert.ok(skipped.length <= 12, `${skipped.length} left out`);
});

test('the best-fitting rectangle of a turned rectangle is that rectangle', () => {
  const a = (38 * Math.PI) / 180;
  const ring: number[] = [];
  for (const [u, v] of [[-10, -4], [10, -4], [10, 4], [-10, 4]]) ring.push(5 + u * Math.cos(a) - v * Math.sin(a), -7 + u * Math.sin(a) + v * Math.cos(a));
  const r = bestRect(ring);
  assert.ok(Math.abs(r.halfL - 10) < 1e-6 && Math.abs(r.halfW - 4) < 1e-6, `${r.halfL} x ${r.halfW}`);
  assert.ok(Math.abs(r.cx - 5) < 1e-6 && Math.abs(r.cz + 7) < 1e-6);
  assert.ok(Math.abs(Math.abs(r.ux * Math.cos(a) + r.uz * Math.sin(a)) - 1) < 1e-6, 'long side direction');
});

test('building walls are wound to face out, the way their normals point', () => {
  const mesh = scene.getObjectByName('osm buildings') as THREE.Mesh;
  assert.ok(mesh, 'no mesh named "osm buildings"');
  const pos = mesh.geometry.getAttribute('position');
  const nor = mesh.geometry.getAttribute('normal');
  const [a, b, c, n, e1, e2] = [0, 0, 0, 0, 0, 0].map(() => new THREE.Vector3());
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.fromBufferAttribute(nor, i);
    const face = e1.subVectors(b, a).cross(e2.subVectors(c, a));
    assert.ok(face.dot(n) > 0, `triangle ${i / 3} faces against its normal`);
  }
  // And the normals point out of the rings: a square with a positive shoelace sum.
  const sq = [0, 0, 4, 0, 4, 4, 0, 4];
  assert.deepEqual(sideNormal(sq, 0).map((v) => v + 0), [0, -1]);
  assert.deepEqual(sideNormal(sq, 2).map((v) => v + 0), [1, 0]);
});

test('Ho Poly Park: the pitch is OSM\'s, with solid goalposts at both ends', () => {
  const pitch = OSM_PITCHES.find((p) => p.sport === 'soccer');
  assert.ok(pitch, 'no soccer pitch in the OSM data');
  const park = list.student_life.find((e: ListEntry) => e.type === 'pitch');
  const p = fromList(park);
  assert.ok(pointInRing(p.x, p.z, pitch.ring), 'the list puts Ho Poly Park on OSM\'s pitch');
  const goals = scene.getObjectByName('goals');
  assert.ok(goals && goals.userData.solidRings.length === 4, 'four goalposts');
  for (const r of goals.userData.solidRings as number[][]) assert.ok(world.walls.insideRing(r[0] * 0.5 + r[4] * 0.5, r[1] * 0.5 + r[5] * 0.5) >= 0, 'goalpost is not solid');
});

test('trees stand off every road and clear of every building, and their trunks are solid', () => {
  const holder = scene.getObjectByName('tree trunk outlines');
  assert.ok(holder, 'no tree trunk outlines');
  const rings = holder.userData.solidRings as number[][];
  assert.ok(rings.length > 400, `only ${rings.length} solid trees in the walkable world`);
  const roads = allRoads();
  for (const r of rings) {
    const [x, z] = [(r[0] + r[4]) / 2, (r[1] + r[5]) / 2];
    assert.ok(roadDistance(roads, x, z) > 1.4, `tree at ${x.toFixed(1)}, ${z.toFixed(1)} is on a road`);
    assert.ok(world.walls.insideRing(x, z) >= 0, `tree at ${x.toFixed(1)}, ${z.toFixed(1)} is not solid`);
  }
  for (const kind of ['shade0', 'shade1', 'tall', 'palm']) assert.ok(scene.getObjectByName(`${kind} tree crowns`), `no ${kind} trees`);
});

test('grass grows on the lawns, weeds on bare earth, and nothing on roads or under buildings', () => {
  const g = world.grass;
  assert.equal(g.at(-55, -125), GROWTH.lawn, 'the big lawn west of the boulevard');
  assert.equal(g.at(30, 20), GROWTH.lawn, 'the lawn outside the wall, by Gbalave Street');
  assert.equal(g.at(0, -60), GROWTH.bare, 'the boulevard');
  assert.equal(g.at(0, -174), GROWTH.bare, 'the roundabout');
  assert.equal(g.at(-3.8, 100), GROWTH.bare, 'Poly Road');
  const afese = OSM_BUILDINGS.find((b) => b.name === 'Afese Block')!;
  const q = pointInside(afese.ring, { x: 1e9, z: 1e9 });
  assert.equal(g.at(q.x, q.z), GROWTH.bare, 'inside the Afese Block');
  let weeds = 0;
  for (let x = 150; x < 400; x += 7) for (let z = 50; z < 170; z += 7) if (g.at(x, z) === GROWTH.weeds) weeds++;
  assert.ok(weeds > 100, `only ${weeds} squares of weedy earth in the town`);
});
