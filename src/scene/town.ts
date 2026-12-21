// The town past the campus, out to Mawuli School and Mirage, beyond its buildings and roads (footprints.ts and
// grounds.ts draw those from osmTown.ts): the sports grounds and parks, the names over the shops, bars, hotels and
// churches OSM knows, Mawuli School's way in (mawuli.ts) and Poly Junction (routeSpots.ts), both from the 2026 photos,
// and the drinking spot at Mirage.
// [osm] every outline, name and position; [guess] how a sign or a court looks where no photo shows it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { distanceToRing, pointInRing, type Ring } from '../walls.ts';
import { bestRect, sideNormal, type Footprint } from './footprints.ts';
import { drawFootballPitch, roadDistance, type RoadLine } from './grounds.ts';
import { flatRing, lambert, LAYER, single } from './kit.ts';
import { MIRAGE, type Point2 } from './layout.ts';
import type { Stall } from './market.ts';
import { buildMawuliEntrance } from './mawuli.ts';
import { buildPolyJunction } from './routeSpots.ts';
import { groundMaterial, pavementMaterial, type TreeSpot } from './nature.ts';
import { OSM_TOWN_AREAS, OSM_TOWN_PLACES } from './osmTown.ts';
import { signboards, type Signboard } from './props.ts';

const COURT = 0x9a948a; // [guess] bare concrete
const LINE = 0xeeeee6;

/** What the rest of the world needs from the town: ground to keep trees off, and trees planted by hand. */
export interface TownInfo {
  keepClear: Ring[];
  trees: TreeSpot[];
}

export { mawuliGatePose } from './mawuli.ts';

/** Draws the town's grounds, signs and gate. Call after the buildings (their signs hang on them). */
export function buildTown(scene: THREE.Scene, buildings: readonly Footprint[], roads: readonly RoadLine[]): TownInfo {
  const keepClear = buildSportsGrounds(scene);
  const mawuli = buildMawuliEntrance(scene, roads);
  keepClear.push(...mawuli.keepClear);
  const junction = buildPolyJunction(scene, roads, buildings);
  keepClear.push(...junction.keepClear);
  buildPlaceSigns(scene, buildings, roads);
  return { keepClear, trees: [...mawuli.trees, ...junction.trees] };
}

/**
 * [osm] Pitches and parks: Mawuli's football field (inside its running-track oval), Mawuko Girls' field, the basketball
 * and volleyball courts, Baeta Park's lawn. Football gets grass, markings and goals (grounds.ts); courts are concrete
 * with their lines and posts. Returns their outlines, kept free of trees.
 */
function buildSportsGrounds(scene: THREE.Scene): Ring[] {
  const clear: Ring[] = [];
  const courts: THREE.BufferGeometry[] = [];
  const lines: THREE.BufferGeometry[] = [];
  const posts: THREE.BufferGeometry[] = [];
  const postRings: number[][] = [];
  const courtRings: number[][] = [];
  for (const a of OSM_TOWN_AREAS) {
    if (a.kind === 'pitch' && a.sport === 'soccer') {
      // The oval one at Mawuli is a running track round the field: [guess] 6 m of track inside OSM's outline.
      const oval = a.ring.length > 16;
      drawFootballPitch(scene, a.ring, `town ${a.id}`, oval ? 6 : 0);
      clear.push(a.ring);
    } else if (a.kind === 'pitch') {
      courts.push(flatRing(a.ring, LAYER.concrete));
      courtRings.push(a.ring);
      const r = bestRect(a.ring);
      const [ux, uz, vx, vz] = [r.ux, r.uz, -r.uz, r.ux];
      const at = (u: number, v: number): Point2 => [r.cx + ux * u + vx * v, r.cz + uz * u + vz * v];
      const [L, W] = [Math.max(1, r.halfL - 1.2), Math.max(1, r.halfW - 1.2)];
      const seg = (p: Point2, q: Point2) => lines.push(strip(p, q, 0.08, LAYER.lines));
      seg(at(-L, -W), at(L, -W));
      seg(at(L, -W), at(L, W));
      seg(at(L, W), at(-L, W));
      seg(at(-L, W), at(-L, -W));
      seg(at(0, -W), at(0, W));
      const angle = Math.atan2(uz, ux);
      if (a.sport === 'basketball') {
        // [guess] a pole at each end, a board and hoop at 3.05 m
        for (const s of [-1, 1]) {
          const [x, z] = at(s * (L + 0.6), 0);
          posts.push(new THREE.BoxGeometry(0.12, 3.4, 0.12).translate(x, 1.7, z));
          const [bx, bz] = at(s * (L - 0.1), 0);
          posts.push(new THREE.BoxGeometry(0.05, 1.05, 1.8).rotateY(-angle).translate(bx, 3.45, bz));
          const [ax, az] = at(s * (L + 0.25), 0);
          posts.push(new THREE.BoxGeometry(0.7, 0.08, 0.08).rotateY(-angle).translate(ax, 3.34, az)); // the arm holding it
          const [hx, hz] = at(s * (L - 0.38), 0);
          posts.push(new THREE.TorusGeometry(0.23, 0.014, 5, 16).rotateX(Math.PI / 2).translate(hx, 3.05, hz));
          postRings.push(square(x, z, 0.1));
        }
      } else {
        // [guess] volleyball: two posts and the net across the middle
        for (const s of [-1, 1]) {
          const [x, z] = at(0, s * (W + 0.5));
          posts.push(new THREE.BoxGeometry(0.1, 2.5, 0.1).translate(x, 1.25, z));
          postRings.push(square(x, z, 0.08));
        }
        const [p, q] = [at(0, -W - 0.5), at(0, W + 0.5)];
        posts.push(new THREE.BoxGeometry(0.02, 0.9, Math.hypot(q[0] - p[0], q[1] - p[1])).rotateY(-angle).translate((p[0] + q[0]) / 2, 1.95, (p[1] + q[1]) / 2));
      }
      clear.push(a.ring);
    } else if (a.kind === 'park' || a.kind === 'grass') {
      scene.add(single(`town lawn ${a.id}`, flatRing(a.ring, LAYER.lawn), groundMaterial('grass')));
    }
  }
  if (courts.length) {
    const mesh = single('town courts', mergeGeometries(courts), pavementMaterial('concrete', COURT));
    mesh.userData.paved = courtRings; // no grass blades through the concrete (world.ts grassMask)
    scene.add(mesh);
  }
  if (lines.length) scene.add(single('town court lines', mergeGeometries(lines), lambert({ color: LINE })));
  if (posts.length) {
    const mesh = single('town court posts', mergeGeometries(posts.map((g) => g.toNonIndexed())), lambert({ color: 0xd8d8d2 }));
    mesh.userData.solidRings = postRings;
    scene.add(mesh);
  }
  return clear;
}

/**
 * [osm] Names over the doors of the town's named places (bars, shops, pharmacies, hotels, hostels, churches): on the
 * building the point stands in, or the nearest within 8 m, on its side nearest a road, 2.6 m up. Mirage's own name is
 * on its drinking spot (planMirageSpot) as well as here. [guess] the board colours (props.ts signboards).
 */
function buildPlaceSigns(scene: THREE.Scene, buildings: readonly Footprint[], roads: readonly RoadLine[]): void {
  const signs: Signboard[] = [];
  const used = new Set<number>();
  for (const p of OSM_TOWN_PLACES) {
    if (p.kind.startsWith('place:')) continue;
    let best: Footprint | null = null;
    let bestD = 8;
    for (const f of buildings) {
      if (Math.abs(f.ring[0] - p.x) > 80 || Math.abs(f.ring[1] - p.z) > 80) continue;
      const d = pointInRing(p.x, p.z, f.ring) ? 0 : distanceToRing(p.x, p.z, f.ring);
      if (d < bestD) [best, bestD] = [f, d];
    }
    if (!best || used.has(best.id)) continue;
    used.add(best.id);
    const r = best.ring;
    let side = 0;
    let near = Infinity;
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      const len = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
      if (len < 3) continue;
      const [nx, nz] = sideNormal(r, i);
      const d = roadDistance(roads, (r[i] + r[j]) / 2 + nx * 2, (r[i + 1] + r[j + 1]) / 2 + nz * 2);
      if (d < near) [near, side] = [d, i];
    }
    const j = (side + 2) % r.length;
    const len = Math.hypot(r[j] - r[side], r[j + 1] - r[side + 1]);
    const [nx, nz] = sideNormal(r, side);
    const text = p.name.toUpperCase();
    const w = Math.min(len - 0.6, Math.max(2.2, 0.36 * text.length + 0.8));
    if (w < 1.5) continue;
    signs.push({ x: (r[side] + r[j]) / 2 + nx * 0.08, y: Math.min(2.75, best.height - 0.5), z: (r[side + 1] + r[j + 1]) / 2 + nz * 0.08, w, h: 0.55, fx: nx, fz: nz, text });
  }
  const mesh = signboards('town place signs', signs);
  if (mesh) scene.add(mesh);
}

/**
 * [osm] Mirage's drinking spot: tables and plastic chairs under a canopy, crates and a freezer (market.ts), with
 * MIRAGE over it, beside the end of SSNIT Road on the bar's side, where it clears the houses, the roads and anything
 * solid. [guess] the spot itself: OSM has only the bar's point (MIRAGE). Null if nowhere near is clear.
 */
export function planMirageSpot(buildings: readonly Footprint[], roads: readonly RoadLine[]): Stall | null {
  const [len, depth] = [6.8, 5.0]; // market.ts SIZE['drinking spot']
  // The houses near, and the ground in front of their doors.
  const houses = buildings
    .filter((f) => Math.hypot(f.ring[0] - MIRAGE.x, f.ring[1] - MIRAGE.z) < 120)
    .flatMap((f) => (f.interior ? [f.ring, f.interior.apron] : [f.ring]));
  const clear = (x0: number, x1: number, z0: number, z1: number) => {
    for (let x = x0; x <= x1 + 1e-6; x += (x1 - x0) / 4) {
      for (let z = z0; z <= z1 + 1e-6; z += (z1 - z0) / 4) {
        if (roadDistance(roads, x, z) < 0.8) return false;
        if (houses.some((h) => pointInRing(x, z, h) || distanceToRing(x, z, h) < 1.2)) return false;
      }
    }
    return true;
  };
  let best: Stall | null = null;
  let bestD = Infinity;
  // Fronts facing -x (side +1: the bar's side of the road, which runs along z here) from the road's edge outwards.
  for (let dz = -14; dz <= 14; dz += 1) {
    const zc = MIRAGE.z + dz;
    for (let front = MIRAGE.x - 16; front <= MIRAGE.x + 2; front += 0.5) {
      const r = { minX: front, maxX: front + depth, minZ: zc - len / 2, maxZ: zc + len / 2 };
      if (roadDistance(roads, front - 1.2, zc) > 3.5) continue; // its front on the road's verge
      if (!clear(r.minX, r.maxX, r.minZ, r.maxZ)) continue;
      const d = Math.hypot(front + depth / 2 - MIRAGE.x, zc - MIRAGE.z);
      if (d < bestD) [best, bestD] = [{ ...r, kind: 'drinking spot', stretch: 'mirage', side: 1, name: 'MIRAGE' }, d];
    }
  }
  return best;
}

/** A thin flat strip from p to q, `w` wide, at height y. */
function strip(p: Point2, q: Point2, w: number, y: number): THREE.BufferGeometry {
  const [dx, dz] = [q[0] - p[0], q[1] - p[1]];
  const len = Math.hypot(dx, dz) || 1;
  const [nx, nz] = [(-dz / len) * (w / 2), (dx / len) * (w / 2)];
  return flatRing([p[0] + nx, p[1] + nz, q[0] + nx, q[1] + nz, q[0] - nx, q[1] - nz, p[0] - nx, p[1] - nz], y);
}

/** A small square ring round (x, z), axis-aligned. */
function square(x: number, z: number, h: number): number[] {
  return [x - h, z - h, x + h, z - h, x + h, z + h, x - h, z + h];
}
