// The sun, the sky photo's turn and the land round Ho (sky.ts, terrain.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import sharp from 'sharp';
import { decodeSky, MOMENT, SKY_PHOTO, SUN, solarPosition, sunDirection, skyTurn } from '../src/scene/sky.ts';
import { bearingToScene, BEARING_IN } from '../src/scene/geo.ts';
import { LAND, landGeometry, landHeight, ringRadii } from '../src/scene/terrain.ts';
import { TERRAIN } from '../src/scene/terrainData.ts';

test('the sun at noon on an equinox stands over the equator', () => {
  const s = solarPosition(new Date(Date.UTC(2026, 2, 20, 12, 7)), 0, 0);
  assert.ok(s.elevation > 88, `elevation ${s.elevation}`);
});

test('over Ho on 23 November the noon sun is in the south, about 63° up', () => {
  const s = solarPosition(new Date(Date.UTC(2026, 10, 23, 11, 45)), 6.59, 0.47);
  assert.ok(Math.abs(s.elevation - 63.3) < 0.7, `elevation ${s.elevation}`);
  assert.ok(Math.abs(s.azimuth - 180) < 6, `azimuth ${s.azimuth}`);
});

test('the chosen moment puts the real sun where the sky photo has it', () => {
  assert.equal(MOMENT.toISOString(), '2026-11-23T09:33:00.000Z');
  assert.ok(Math.abs(SUN.elevation - SKY_PHOTO.sunElevation) < 0.3, `elevation ${SUN.elevation}`);
  assert.ok(SUN.azimuth > 125 && SUN.azimuth < 136, `azimuth ${SUN.azimuth} (south-east, mid-morning)`);
  const d = sunDirection();
  assert.ok(Math.abs(d.length() - 1) < 1e-9);
  assert.ok(Math.abs((Math.asin(d.y) * 180) / Math.PI - SUN.elevation) < 1e-9);
});

test('bearings turn into scene directions: into the campus is -z, its right is +x', () => {
  const into = bearingToScene(BEARING_IN);
  assert.ok(Math.abs(into.x) < 1e-9 && Math.abs(into.z + 1) < 1e-9);
  const right = bearingToScene(BEARING_IN + 90);
  assert.ok(Math.abs(right.x - 1) < 1e-9 && Math.abs(right.z) < 1e-9);
});

test("the turned sky photo's sun lies along the sunlight", () => {
  // three.js samples the background at R(-turn) · direction, R a turn about y; reading u back at the sun must give sunU.
  const d = sunDirection();
  const r = new THREE.Matrix4().makeRotationY(-skyTurn());
  const v = d.clone().applyMatrix4(r);
  let u = Math.atan2(v.z, v.x) / (2 * Math.PI) + 0.5;
  u = ((u % 1) + 1) % 1;
  assert.ok(Math.abs(u - SKY_PHOTO.sunU) < 1e-6, `u ${u}`);
});

test('the sky photo the game ships still holds the light measured in the original, so it is not drawn dim', async () => {
  // Compressing it to an ordinary JPG once cost 12% of its brightness on screen: three.js tone-maps only linear skies.
  const photo = await sharp(readFileSync(new URL(`../public/${SKY_PHOTO.url}`, import.meta.url))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = photo.info;
  assert.ok(width >= 2048 && height === width / 2, `${width}x${height}: a smaller photo is a blurred sky`);
  const light = decodeSky(photo.data);
  const mean = (from: number, to: number): number[] => {
    const sum = [0, 0, 0];
    let n = 0;
    for (let y = Math.floor(((90 - to) / 180) * height); y < ((90 - from) / 180) * height; y++) {
      for (let x = 0; x < width; x++, n++) for (let k = 0; k < 3; k++) sum[k] += THREE.DataUtils.fromHalfFloat(light[(y * width + x) * 4 + k]);
    }
    return sum.map((v) => v / n);
  };
  const horizon = mean(0, 3);
  SKY_PHOTO.horizon.forEach((want, k) => assert.ok(Math.abs(horizon[k] / want - 1) < 0.03, `horizon ${horizon} should be ${SKY_PHOTO.horizon}`));
  let brightest = 0;
  for (let i = 0; i < light.length; i += 4) brightest = Math.max(brightest, THREE.DataUtils.fromHalfFloat(light[i]));
  assert.ok(brightest > 20, `the sun is only ${brightest}: bright clouds would be clipped grey`);
});

const heights = new Uint16Array(readFileSync(new URL('../public/terrain/ho-heights.bin', import.meta.url)).buffer.slice(0));

test('the land data is whole and the gate stands at the flat world level', () => {
  assert.equal(heights.length, TERRAIN.size * TERRAIN.size);
  assert.ok(Math.abs(landHeight(heights, 0, 0)) < 1, `gate ${landHeight(heights, 0, 0)}`);
});

test('the Ho hills rise north-west of the gate and Mount Adaklu south-south-east, as on any map', () => {
  const at = (bearing: number, km: number) => {
    const d = bearingToScene(bearing);
    return landHeight(heights, d.x * km * 1000, d.z * km * 1000);
  };
  const hills = Math.max(...[3, 3.5, 4].map((km) => at(315, km)));
  assert.ok(hills > 120, `Ho hills ${hills} m above the gate`);
  const adaklu = Math.max(...[10, 10.5, 11, 11.5].map((km) => at(165, km)));
  assert.ok(adaklu > 350, `Adaklu ${adaklu} m above the gate`);
});

test('the land mesh: rings widen outward, it faces up, and it lies under the ground plane in the middle', () => {
  const r = ringRadii();
  for (let i = 1; i < r.length; i++) assert.ok(r[i] > r[i - 1]);
  assert.ok(Math.abs(r.at(-1)! - LAND.outer) < 1e-6);
  const g = landGeometry(heights);
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  let down = 0;
  for (let i = 0; i < nor.count - LAND.segments; i++) if (nor.getY(i) < 0.2) down++;
  assert.ok(down < nor.count * 0.01, `${down} vertices face down`);
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - TERRAIN.centerX;
    const dz = pos.getZ(i) - TERRAIN.centerZ;
    if (Math.hypot(dx, dz) <= LAND.flatTo + 1e-6) assert.ok(pos.getY(i) < 0, 'under the ground plane');
  }
  assert.ok(g.index!.count / 3 < 50000, `${g.index!.count / 3} triangles`);
});
