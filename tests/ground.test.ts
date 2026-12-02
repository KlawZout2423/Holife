// Standing on the ground, and ground that doesn't flicker (the user, 23 Nov: "their feet is in the ground, not on
// the ground", and "closer to the gate looks like it's glitching").
// The flat layers are drawn a few centimetres apart (kit.ts LAYER: tarmac 0.06, paving 0.04, lawn 0.02...), so
// people must stand on the top one, not at y = 0; and two surfaces that look different must never share a height
// where they overlap, or they z-fight.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { flatTops } from '../src/ground.ts';
import { planBumps, potholeDip, rampRise, RoadBumps } from '../src/scene/roadBumps.ts';
import { APPROACH } from '../src/scene/layout.ts';
import { GBALAVE_ZONE, roadElevation, terrainHeight } from '../src/scene/terrainField.ts';

const scene = new THREE.Scene();
const world = buildWorld(scene);
scene.updateMatrixWorld(true);
const tops = flatTops(scene);
const planned = planBumps();
const bumps = new RoadBumps(planned.potholes, planned.ramps);

/** The highest flat top drawn at (x, z), found the slow way (every triangle), and what it looks like. */
function drawnTop(x: number, z: number, includeBumps = false, walkableOnly = false): { y: number; looks: Set<string> } {
  let y = 0;
  let looks = new Set<string>();
  for (const t of tops.near(x, z)) {
    if ((walkableOnly && !t.walkable) || !t.contains(x, z)) continue;
    if (t.y > y + 0.003) {
      y = t.y;
      looks = new Set([t.look]);
    } else if (Math.abs(t.y - y) <= 0.003) looks.add(t.look);
  }
  // The east-side terrain and its road ribbons are sloped, so flatTops() cannot see them. Include the
  // same analytic surfaces the renderer uses, or every Gbalave route point appears to stand in mid-air.
  if (x > GBALAVE_ZONE.minX && x < GBALAVE_ZONE.maxX && z > GBALAVE_ZONE.minZ && z < GBALAVE_ZONE.maxZ) {
    for (const [surface, h] of [['graded earth', terrainHeight(x, z)], ['graded road', roadElevation(x, z)]] as const) {
      if (h === null || h <= y + 0.003) continue;
      y = h;
      looks = new Set([surface]);
    }
  }
  if (includeBumps) y += bumps.at(x, z);
  return { y, looks };
}

/** Points every metre along the ?autowalk route: roads, the gate, paths and lawns, where people actually walk. */
function routePoints(): [number, number][] {
  const out: [number, number][] = [];
  const r = world.route;
  for (let i = 0; i < r.length - 1; i++) {
    const n = Math.ceil(Math.hypot(r[i + 1].x - r[i].x, r[i + 1].z - r[i].z));
    for (let k = 0; k < n; k++) out.push([r[i].x + ((r[i + 1].x - r[i].x) * k) / n, r[i].z + ((r[i + 1].z - r[i].z) * k) / n]);
  }
  return out;
}

test('people stand on the surface drawn under them: tarmac, paving, lawn, not y = 0 beneath it', () => {
  let off = 0;
  const pts = routePoints();
  let worst = { d: 0, at: '' };
  for (const [x, z] of pts) {
    const d = Math.abs(world.ground(x, z) - drawnTop(x, z, true, true).y);
    // The grid is half a metre square, so right at an edge between layers it may give the neighbour's height.
    if (d > 0.006) off++;
    if (d > worst.d) worst = { d, at: `${x.toFixed(1)}, ${z.toFixed(1)}` };
  }
  assert.ok(off < pts.length * 0.03, `${off} of ${pts.length} route points stand off the drawn surface (worst ${worst.d.toFixed(3)} m at ${worst.at})`);
  // On Poly Road's tarmac, and on the campus lawn.
  assert.ok(Math.abs(world.ground(3.3, 100) - 0.06) < 0.025, `Poly Road: ${world.ground(3.3, 100)}`);
  assert.ok(world.ground(60, -150) >= 0.019, `lawn: ${world.ground(60, -150)}`);
});

test('outside the walkable world and on bare ground, the ground is at y = 0', () => {
  assert.equal(world.ground(world.bounds.maxX + 50, 0), 0);
  assert.ok(Number.isFinite(world.ground(0, 0)));
});

test('no two flat surfaces that look different overlap at the same height in the walkable world (no z-fighting)', () => {
  const b = world.bounds;
  const fights = new Map<string, { n: number; at: string }>();
  // Only scan the built-up section: the new road to Mirage is open tarmac + earth, no overlap possible.
  // The interesting area is from the campus south to Nogora Junction north (z -600..200).
  const scanMaxZ = Math.min(b.maxZ, 200);
  for (let x = b.minX + 0.125; x < b.maxX; x += 0.25) {
    for (let z = b.minZ + 0.125; z < scanMaxZ; z += 0.25) {
      const { y, looks } = drawnTop(x, z);
      if (looks.size < 2) continue;
      const k = `${[...looks].sort().join(' / ')} @${y.toFixed(3)}`;
      const f = fights.get(k) ?? { n: 0, at: `${x.toFixed(1)}, ${z.toFixed(1)}` };
      f.n++;
      fights.set(k, f);
    }
  }
  const list = [...fights].map(([k, f]) => `${f.n} points: ${k}, e.g. at ${f.at}`);
  assert.equal(list.length, 0, `surfaces fighting:\n${list.join('\n')}`);
});

test('the ground knows what it is made of: tarmac on Poly Road, paving on its walkway, laterite beside it, lawn on campus', () => {
  assert.equal(world.surface(0, 100), 'asphalt');
  assert.equal(world.surface(-2, 100), 'concrete');
  assert.equal(world.surface(9, 100), 'earth');
  assert.equal(world.surface(60, -150), 'grass');
  assert.equal(world.surface(world.bounds.maxX + 50, 0), 'earth', 'nothing drawn: the earth plane');
});

test('Poly Road has speed ramps right across it and potholes in the wheel tracks, which people and wheels follow', () => {
  const { potholes, ramps } = planBumps();
  assert.equal(ramps.length, 2);
  for (const r of ramps) {
    // across the road (-uz, ux): both lanes rise; along it, off the ramp, the road is flat again
    for (const c of [-2, 2]) assert.ok(world.ground(r.x - r.uz * c, r.z + r.ux * c) > 0.12, `ramp at ${r.x.toFixed(1)}, ${r.z.toFixed(1)}`);
    assert.ok(Math.abs(world.ground(r.x + r.ux * 3, r.z + r.uz * 3) - 0.06) < 0.025, 'flat road past it');
  }
  assert.ok(potholes.length >= 3, `${potholes.length} potholes`);
  for (const p of potholes) {
    assert.ok(world.ground(p.x, p.z) < 0.07 - p.depth + 0.005, `pothole at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} dips: ${world.ground(p.x, p.z).toFixed(3)}`);
    assert.equal(world.surface(p.x, p.z), 'earth', 'laterite in the hole');
    assert.ok(p.x > world.bounds.minX && p.x < world.bounds.maxX && p.z > world.bounds.minZ && p.z < world.bounds.maxZ);
  }
  // the centreline (its paint) and Nogora Junction are clear of them
  assert.ok(potholes.every((p) => Math.hypot(p.x - APPROACH.junction.x, p.z - APPROACH.junction.z) > 8));
  assert.ok(Math.abs(potholeDip(0, 0.5, 0.05) + 0.05) < 1e-9 && potholeDip(0.5, 0.5, 0.05) === 0);
  assert.ok(Math.abs(rampRise(0, 3, 0.08) - 0.08) < 1e-9 && rampRise(1.5, 3, 0.08) === 0);
});
