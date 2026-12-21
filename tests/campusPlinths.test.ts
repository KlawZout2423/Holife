import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildCampusPlinths } from '../src/scene/campusPlinths.ts';
import { osmFootprints } from '../src/scene/footprints.ts';
import { allRoads, roadDistance } from '../src/scene/grounds.ts';
import { fitToHills } from '../src/scene/hillFit.ts';
import { Hills, unpackHills, type HillGrid } from '../src/scene/hills.ts';
import { ASOGLI_PAVING } from '../src/scene/asogli.ts';
import { EAST, WEST } from '../src/scene/layout.ts';
import { pointInRing } from '../src/walls.ts';

const hillsBuf = readFileSync(new URL('../public/terrain/hills.bin', import.meta.url));
const realHills = unpackHills(hillsBuf.buffer.slice(hillsBuf.byteOffset, hillsBuf.byteOffset + hillsBuf.byteLength));

test('campus plinths produce zero geometry on flat terrain', () => {
  const grid: HillGrid = { minX: -120, minZ: -120, cell: 4, cols: 65, rows: 65, tile: 32, unit: 0.005 };
  const flat = Hills.from(new Float32Array(grid.cols * grid.rows), 0.01, grid);
  const scene = new THREE.Scene();
  const report = buildCampusPlinths(scene, flat, [], []);
  assert.equal(report.mesh, null);
  assert.equal(report.triangles, 0);
  assert.equal(report.rings.length, 0);
});

test('real campus plinths build a single hillFitted concrete mesh with buried footings and level tops', () => {
  const scene = new THREE.Scene();
  const roads = allRoads();
  const { kept } = osmFootprints([]);
  const report = buildCampusPlinths(scene, realHills, kept, roads);

  assert.ok(report.mesh, 'expected campus foundation plinths mesh on hills.bin');
  assert.ok(report.triangles > 200, `expected substantial concrete plinth geometry, got ${report.triangles} tris`);
  assert.ok(report.rings.length >= 10, `expected solid collision rings for raised runs, got ${report.rings.length}`);
  assert.equal(report.mesh.userData.hillFitted, true);
  assert.equal(report.mesh.userData.paint, true);

  // Check Kwami Head top vertices: every top-facing apron vertex around Kwami Head sits level at floor + 0.06 m
  // (or parapet/coping cap above it) in world space once + hills.at(x, z) is added.
  const pos = report.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const nor = report.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
  const kh = WEST.kwami.head;
  const khFloor = realHills.at((kh.minX + kh.maxX) / 2, (kh.minZ + kh.maxZ) / 2);
  let khTopCount = 0;
  let khBuriedCount = 0;
  for (let v = 0; v < pos.count; v++) {
    const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
    if (x >= kh.minX - 2.5 && x <= kh.maxX + 2.5 && z >= kh.minZ - 0.5 && z <= kh.maxZ + 2.5) {
      if (nor.getY(v) > 0.7) {
        khTopCount++;
        const worldY = y + realHills.at(x, z);
        // Either apron top (+0.06), coping top (+0.18), or safety parapet cap (+0.91)
        const dApron = Math.abs(worldY - (khFloor + 0.06));
        const dCoping = Math.abs(worldY - (khFloor + 0.18));
        const dParapet = Math.abs(worldY - (khFloor + 0.91));
        const dPilaster = Math.abs(worldY - khFloor);
        assert.ok(
          Math.min(dApron, dCoping, dParapet, dPilaster) < 0.06,
          `Kwami Head top vertex at (${x.toFixed(1)}, ${z.toFixed(1)}) landed at ${worldY.toFixed(3)} m vs floor ${khFloor.toFixed(3)} m`,
        );
      }
      if (y < -0.3) khBuriedCount++;
    }
  }
  assert.ok(khTopCount > 40, `expected Kwami Head level top vertices, found ${khTopCount}`);
  assert.ok(khBuriedCount > 20, `expected buried footing vertices under Kwami Head, found ${khBuriedCount}`);

  // fitToHills must leave the pre-fitted mesh geometry intact
  const beforePos = report.mesh.geometry.getAttribute('position').count;
  fitToHills(scene, realHills);
  assert.equal(report.mesh.geometry.getAttribute('position').count, beforePos);
});

test('Asogli Complex retaining walls keep every entrance walkway and boulevard drive clear', () => {
  const scene = new THREE.Scene();
  const report = buildCampusPlinths(scene, realHills, [], []);
  // Centres of the four paved walkways into Asogli Complex must not fall inside any plinth collision ring.
  for (const walk of ASOGLI_PAVING) {
    const mx = (walk.minX + walk.maxX) / 2;
    const mz = (walk.minZ + walk.maxZ) / 2;
    for (const ring of report.rings) {
      assert.equal(pointInRing(mx, mz, ring), false, `plinth ring overlaps Asogli walkway at (${mx.toFixed(1)}, ${mz.toFixed(1)})`);
    }
  }
  // Boulevard drive east edge (x = 15.4) must stay completely clear of Asogli's retaining terrace.
  for (let z = EAST.asogli.minZ; z <= EAST.asogli.maxZ; z += 2) {
    for (const ring of report.rings) {
      assert.equal(pointInRing(EAST.drive.maxX + 0.5, z, ring), false, `plinth encroaches near Asogli boulevard drive at z=${z}`);
    }
  }
});

test('OSM campus building plinths stay clear of campus roads', () => {
  const scene = new THREE.Scene();
  const roads = allRoads();
  const { kept } = osmFootprints([]);
  const report = buildCampusPlinths(scene, realHills, kept, roads);
  for (const ring of report.rings) {
    // Check outer edge midpoint (points 2 and 3 of each 4-point run ring)
    const ox = (ring[4] + ring[6]) / 2;
    const oz = (ring[5] + ring[7]) / 2;
    if (ox > EAST.asogli.maxX + 2 || oz < EAST.asogli.minZ - 10) {
      assert.ok(roadDistance(roads, ox, oz) > 0.3, `OSM campus plinth outer edge at (${ox.toFixed(1)}, ${oz.toFixed(1)}) touches a road`);
    }
  }
});
