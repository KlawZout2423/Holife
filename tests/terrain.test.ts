import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { LAYER } from '../src/scene/kit.ts';
import { APPROACH } from '../src/scene/layout.ts';
import {
  buildGbalaveTerrainMesh,
  GBALAVE_EAST_LINE,
  GBALAVE_JUNCTION_LINE,
  GBALAVE_ZONE,
  gbalaveRoadProfile,
  roadElevation,
  slopedRoadStrip,
  terrainHeight,
} from '../src/scene/terrainField.ts';

describe('Gbalave Street East terrain prototype', () => {
  it('stays strictly flat outside GBALAVE_ZONE and at the junction start', () => {
    assert.equal(terrainHeight(0, 0), 0);
    assert.equal(terrainHeight(7.3, 156.9), 0);
    assert.equal(terrainHeight(200, -98), 0);
    assert.equal(terrainHeight(238.8, -114.6), 0);
    assert.equal(roadElevation(0, 0), null);
    assert.equal(roadElevation(200, -98), null);
    assert.equal(gbalaveRoadProfile(0), 0);
  });

  it('climbs smoothly along Gbalave Street East with level cross-slope', () => {
    let prev = -1;
    for (let i = 0; i < GBALAVE_EAST_LINE.length; i++) {
      const [x, z] = GBALAVE_EAST_LINE[i];
      if (x >= GBALAVE_ZONE.maxX) continue;
      const y = terrainHeight(x, z);
      assert.ok(y >= prev - 1e-6, `Expected non-decreasing climb at point ${i}: ${y} vs ${prev}`);
      prev = y;
    }
    const topY = terrainHeight(455, -201);
    assert.ok(topY > 4.5 && topY < 7.0, `Expected ~5-6 m climb near x=455, got ${topY}`);

    // Check cross-slope across the 6.5 m carriageway at mid-slope (315.1, -145.1)
    const [cx, cz] = [315.1, -145.1];
    const [dx, dz] = [473.2 - 315.1, -208.4 - -145.1];
    const len = Math.hypot(dx, dz);
    const [nx, nz] = [-dz / len, dx / len];
    const leftY = terrainHeight(cx + nx * 3.0, cz + nz * 3.0);
    const rightY = terrainHeight(cx - nx * 3.0, cz - nz * 3.0);
    assert.ok(Math.abs(leftY - rightY) < 0.03, `Cross-slope too steep: |${leftY} - ${rightY}|`);
  });

  it('matches rendered slopedRoadStrip geometry to roadElevation within 0.03 m', () => {
    const geo = slopedRoadStrip(GBALAVE_EAST_LINE, APPROACH.sideRoadWidth, LAYER.tarmac, terrainHeight);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (x >= GBALAVE_ZONE.maxX) continue;
      const expected = roadElevation(x, z);
      assert.ok(expected !== null, `Vertex (${x.toFixed(1)}, ${z.toFixed(1)}) should be on road`);
      assert.ok(Math.abs(y - expected) <= 0.03, `Vertex y=${y.toFixed(3)} differs from roadElevation=${expected.toFixed(3)}`);
    }
  });

  it('keeps prototype terrain mesh memory under 0.5 MB', () => {
    const mesh = buildGbalaveTerrainMesh(new THREE.MeshBasicMaterial());
    const posBytes = mesh.geometry.getAttribute('position').array.byteLength;
    const norBytes = mesh.geometry.getAttribute('normal').array.byteLength;
    const idxBytes = mesh.geometry.getIndex()!.array.byteLength;
    const totalMB = (posBytes + norBytes + idxBytes) / (1024 * 1024);
    assert.ok(totalMB < 0.5, `Prototype terrain mesh too large: ${totalMB.toFixed(3)} MB`);
  });

  it('integrates cleanly with buildWorld(): road, junction, buildings, and indoors agree without double-counting', () => {
    const scene = new THREE.Scene();
    const t0 = performance.now();
    const world = buildWorld(scene);
    const buildMs = performance.now() - t0;

    // 1. Junction at (238.8, -114.6) is continuous (no step/gap against flat town)
    const jY = world.ground(238.8, -114.6);
    assert.ok(jY >= 0 && jY <= LAYER.tarmac + 0.02, `Junction height=${jY}`);

    // 2. Main Gbalave Street East road samples agree with roadElevation (no double-counting)
    for (const [x, z] of [[280, -131.3], [350, -159], [420, -187.1]] as const) {
      const gY = world.ground(x, z);
      const rY = roadElevation(x, z)!;
      assert.ok(Math.abs(gY - rY) < 0.015, `world.ground(${x},${z})=${gY.toFixed(3)} vs roadElevation=${rY.toFixed(3)}`);
    }

    // 3. Side junction road 1219940529 agrees with roadElevation
    const [sx, sz] = GBALAVE_JUNCTION_LINE[2];
    const sideGY = world.ground(sx, sz);
    const sideRY = roadElevation(sx, sz)!;
    assert.ok(Math.abs(sideGY - sideRY) < 0.02, `Side road ground=${sideGY.toFixed(3)} vs roadElevation=${sideRY.toFixed(3)}`);

    // 4. Prototype sloped building interiors agree with world.ground(x, z)
    const wallMesh = scene.getObjectByName('osm buildings') as THREE.Mesh;
    const indoorsList = (wallMesh.userData.indoors as { ring: number[]; floor: number; ceiling: number }[]).filter(
      (s) => s.floor > 1.0,
    );
    assert.ok(indoorsList.length > 0, 'Expected at least one walkable building in the Gbalave East prototype zone');
    for (const s of indoorsList) {
      const cx = s.ring.filter((_, i) => i % 2 === 0).reduce((a, c) => a + c, 0) / (s.ring.length / 2);
      const cz = s.ring.filter((_, i) => i % 2 === 1).reduce((a, c) => a + c, 0) / (s.ring.length / 2);
      const ind = world.indoors(cx, cz);
      assert.ok(ind !== null, `Expected indoors at (${cx.toFixed(1)}, ${cz.toFixed(1)})`);
      assert.ok(Math.abs(ind.floor - s.floor) < 0.01);
      assert.ok(Math.abs(world.ground(cx, cz) - s.floor) < 0.03, `Building floor=${s.floor.toFixed(3)} vs world.ground=${world.ground(cx, cz).toFixed(3)}`);
    }

    console.log(`[terrain.test] buildWorld=${buildMs.toFixed(0)}ms, slopedIndoors=${indoorsList.length}`);
  });
});
