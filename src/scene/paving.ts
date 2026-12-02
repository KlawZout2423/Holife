// HTU's paved walks and drives: grey interlocking concrete pavers, a white-painted kerb wherever the paving meets the lawn,
// and globe lamps on short posts with blue bins beside them along the walks.
// [photo] the user's Public Affairs Office photos (2021): the walk to the auditorium's porch, the walks crossing the
//   lawns, the turning circle in front of the porch (aerial), the paved car park by the F. O. Kwami Block.
// [osm] which drives and walks are paved (surface paving_stones or sett: grounds.ts styleOf).
// [guess] kerb, lamp and bin sizes; a lamp about every 22 m of kerb, a bin by every fourth.
// Pavers are one material on one layer everywhere (nature.ts paversMaterial), so where two paved shapes overlap they
// look the same and can't flicker. Kerbs are low enough to step onto (ground.ts reads their tops as ground).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { distanceToRing, pointInRing } from '../walls.ts';
import { blockers, boxes, flatRing, LAYER, lambert, placed, roadStrip, single, type BoxSpec, type Placement } from './kit.ts';
import type { Area, Point2 } from './layout.ts';
import { paversMaterial } from './nature.ts';
import { OSM_BUILDINGS, OSM_CAMPUS } from './osmData.ts';
import { terrainHeight } from './terrainField.ts';

/**
 * A paved shape: a walk or drive along a centreline, a rectangle, a ring round a centre (a disc when r0 is 0), or any
 * outline [x0, z0, x1, z1, ...] (the rounded corners of the lawns, filletRing).
 */
export type Paved = { line: Point2[]; width: number } | { area: Area } | { cx: number; cz: number; r0: number; r1: number } | { ring: number[] };

/**
 * [photo] A lawn's corner rounded off: where two straight edges of paving meet at (x, z) with the lawn on the side
 * (sx, sz) (each +1 or -1), the paving that fills the corner out to a quarter circle of radius r. Its two straight
 * sides lie along the paving it joins, so only the curve gets a kerb.
 */
export function filletRing(x: number, z: number, sx: number, sz: number, r: number): number[] {
  const [qx, qz] = [x + r * sx, z + r * sz];
  const a0 = Math.atan2(-sz, 0); // from the corner's centre to where the curve leaves the first edge
  const a1 = Math.atan2(0, -sx); // ... and to where it meets the second
  let d = a1 - a0;
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  const ring = [x, z];
  const n = Math.max(4, Math.ceil((r * Math.PI) / 2 / 0.8));
  for (let k = 0; k <= n; k++) {
    const a = a0 + (d * k) / n;
    ring.push(qx + r * Math.cos(a), qz + r * Math.sin(a));
  }
  return ring;
}

export const KERB = {
  width: 0.12, // [guess]
  height: 0.14, // [photo] a hand high; [guess] the number
  piece: 1.0, // longest straight piece round a curve
  color: 0xf1eee6, // [photo] white paint
};
const LAMP = { post: 0.09, height: 1.15, globe: 0.19, every: 22, out: 0.45 }; // [photo] look, [guess] sizes
const BIN = { radius: 0.27, height: 0.78 }; // [photo] blue drum bins by the walks

/** Is (x, z) on the shape, or within `grow` m of it? */
export function onPaved(s: Paved, x: number, z: number, grow = 0): boolean {
  if ('ring' in s) return pointInRing(x, z, s.ring) || (grow > 0 && distanceToRing(x, z, s.ring) <= grow);
  if ('area' in s) {
    const a = s.area;
    return x >= a.minX - grow && x <= a.maxX + grow && z >= a.minZ - grow && z <= a.maxZ + grow;
  }
  if ('line' in s) return lineDistance(s.line, x, z) <= s.width / 2 + grow;
  const r = Math.hypot(x - s.cx, z - s.cz);
  return r <= s.r1 + grow && (s.r0 <= 0 || r >= s.r0 - grow);
}

function lineDistance(line: readonly Point2[], x: number, z: number): number {
  let best = Infinity;
  for (let k = 1; k < line.length; k++) {
    const [ax, az] = line[k - 1];
    const [bx, bz] = line[k];
    const [ex, ez] = [bx - ax, bz - az];
    const len2 = ex * ex + ez * ez;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * ex, z - az - t * ez));
  }
  return best;
}

/** A short straight piece of a shape's edge: its two ends and the outward normal. */
interface Edge {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  nx: number;
  nz: number;
}

/** The straight run from a to b cut into pieces of at most KERB.piece, with outward normal n. */
function cut(out: Edge[], ax: number, az: number, bx: number, bz: number, nx: number, nz: number): void {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / KERB.piece));
  for (let k = 0; k < n; k++) {
    const [t0, t1] = [k / n, (k + 1) / n];
    out.push({ ax: ax + (bx - ax) * t0, az: az + (bz - az) * t0, bx: ax + (bx - ax) * t1, bz: az + (bz - az) * t1, nx, nz });
  }
}

/** Every edge of a shape, in pieces. */
function edgesOf(s: Paved): Edge[] {
  const out: Edge[] = [];
  if ('ring' in s) {
    const r = s.ring;
    let area = 0;
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      area += r[i] * r[j + 1] - r[j] * r[i + 1];
    }
    const out1 = area > 0 ? 1 : -1; // outward is to the right of each edge when the outline runs anticlockwise
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      const [ax, az, bx, bz] = [r[i], r[i + 1], r[j], r[j + 1]];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-6) continue;
      cut(out, ax, az, bx, bz, ((bz - az) / len) * out1, (-(bx - ax) / len) * out1);
    }
  } else if ('area' in s) {
    const a = s.area;
    cut(out, a.minX, a.minZ, a.maxX, a.minZ, 0, -1);
    cut(out, a.minX, a.maxZ, a.maxX, a.maxZ, 0, 1);
    cut(out, a.minX, a.minZ, a.minX, a.maxZ, -1, 0);
    cut(out, a.maxX, a.minZ, a.maxX, a.maxZ, 1, 0);
  } else if ('line' in s) {
    const h = s.width / 2;
    for (let k = 1; k < s.line.length; k++) {
      const [ax, az] = s.line[k - 1];
      const [bx, bz] = s.line[k];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-6) continue;
      const [nx, nz] = [-(bz - az) / len, (bx - ax) / len];
      for (const side of [-1, 1]) cut(out, ax + nx * h * side, az + nz * h * side, bx + nx * h * side, bz + nz * h * side, nx * side, nz * side);
    }
  } else {
    for (const [r, outward] of [[s.r1, 1], [s.r0, -1]] as const) {
      if (r <= 0) continue;
      const n = Math.max(12, Math.ceil((2 * Math.PI * r) / KERB.piece));
      for (let k = 0; k < n; k++) {
        const [a0, a1] = [(k / n) * Math.PI * 2, ((k + 1) / n) * Math.PI * 2];
        const am = (a0 + a1) / 2;
        out.push({
          ax: s.cx + r * Math.cos(a0), az: s.cz + r * Math.sin(a0), bx: s.cx + r * Math.cos(a1), bz: s.cz + r * Math.sin(a1),
          nx: Math.cos(am) * outward, nz: Math.sin(am) * outward,
        });
      }
    }
  }
  return out;
}

/** The surface of a shape, flat at the paving layer. */
function surfaceOf(s: Paved): THREE.BufferGeometry {
  const y = LAYER.paving;
  if ('ring' in s) return flatRing(s.ring, y);
  if ('area' in s) {
    const a = s.area;
    return flatRing([a.minX, a.minZ, a.maxX, a.minZ, a.maxX, a.maxZ, a.minX, a.maxZ], y);
  }
  if ('line' in s) {
    // Round ends, so walks meeting at an angle join without a notch.
    const parts = [roadStrip(s.line, s.width, y)];
    for (const [x, z] of [s.line[0], s.line[s.line.length - 1]]) {
      parts.push(new THREE.CircleGeometry(s.width / 2, 12).toNonIndexed().rotateX(-Math.PI / 2).translate(x, y, z).deleteAttribute('uv'));
    }
    return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  }
  const ring = new THREE.RingGeometry(Math.max(s.r0, 0), s.r1, 48, 1).rotateX(-Math.PI / 2).translate(s.cx, y, s.cz);
  return ring.toNonIndexed().deleteAttribute('uv');
}

/** Where a kerb goes: the edge pieces of `pavers` whose outside is neither more paving nor one of `others`. */
export function kerbEdges(pavers: readonly Paved[], others: readonly Paved[]): Edge[] {
  const probe = 0.35;
  const out: Edge[] = [];
  for (const s of pavers) {
    for (const e of edgesOf(s)) {
      const x = (e.ax + e.bx) / 2 + e.nx * probe;
      const z = (e.az + e.bz) / 2 + e.nz * probe;
      if (pavers.some((p) => onPaved(p, x, z)) || others.some((p) => onPaved(p, x, z))) continue;
      out.push(e);
    }
  }
  return out;
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);

/**
 * Is (x, z) at least `gap` m clear of every OpenStreetMap building? A lamp or bin is solid, and footprints.ts leaves
 * out any outline that close to something solid built by hand, so one too near would delete a building.
 */
function clearOfBuildings(x: number, z: number, gap: number): boolean {
  for (const b of OSM_BUILDINGS) {
    const r = b.ring;
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < r.length; i += 2) [x0, x1, z0, z1] = [Math.min(x0, r[i]), Math.max(x1, r[i]), Math.min(z0, r[i + 1]), Math.max(z1, r[i + 1])];
    if (x < x0 - gap || x > x1 + gap || z < z0 - gap || z > z1 + gap) continue;
    if (pointInRing(x, z, r) || distanceToRing(x, z, r) < gap) return false;
  }
  return true;
}

/**
 * Lays the pavers, their kerbs, and the lamps and bins along them. `others` are the hard surfaces and buildings
 * the paving runs up to without a kerb (roads, the boulevard and its walls, the buildings' walls).
 */
export function buildPaving(scene: THREE.Scene, pavers: readonly Paved[], others: readonly Paved[]): void {
  const surfaces = pavers.map(surfaceOf);
  scene.add(single('pavers', mergeGeometries(surfaces), paversMaterial()));

  const edges = kerbEdges(pavers, others);
  const kerbs: Placement[] = edges.map((e) => {
    const len = Math.hypot(e.bx - e.ax, e.bz - e.az) + 0.04;
    const x = (e.ax + e.bx) / 2 + e.nx * (KERB.width / 2 - 0.03);
    const z = (e.az + e.bz) / 2 + e.nz * (KERB.width / 2 - 0.03);
    return {
      x,
      z,
      y: terrainHeight(x, z), // the east campus walks climb with the Gbalave prototype terrain
      rotY: Math.atan2(-(e.bz - e.az), e.bx - e.ax),
      scale: [len, KERB.height, KERB.width],
    };
  });
  scene.add(placed('kerbs', UNIT_BOX, kerbs, KERB.color, { material: lambert() }));

  // Lamps and bins on the lawn side of the kerbs, on campus only.
  const posts: BoxSpec[] = [];
  const globes: Placement[] = [];
  const bins: BoxSpec[] = [];
  const binTops: Placement[] = [];
  let run = LAMP.every / 2;
  let count = 0;
  let last: Edge | null = null;
  for (const e of edges) {
    const len = Math.hypot(e.bx - e.ax, e.bz - e.az);
    // A new run starts where this piece doesn't carry on from the last one.
    if (!last || Math.hypot(last.bx - e.ax, last.bz - e.az) > 0.05) run = LAMP.every / 2;
    last = e;
    run += len;
    if (run < LAMP.every) continue;
    run = 0;
    const x = e.bx + e.nx * LAMP.out;
    const z = e.bz + e.nz * LAMP.out;
    if (!pointInRing(x, z, OSM_CAMPUS) || pavers.some((p) => onPaved(p, x, z, 0.2)) || others.some((p) => onPaved(p, x, z, 0.2))) continue;
    if (!clearOfBuildings(x, z, 3)) continue;
    const ground = terrainHeight(x, z);
    posts.push({ x, z, y: ground, w: LAMP.post, d: LAMP.post, h: LAMP.height, color: 0x26292b });
    globes.push({ x, y: ground + LAMP.height + LAMP.globe * 0.8, z });
    if (count++ % 4 === 2) {
      // Along the kerb from the lamp, towards where the piece began.
      const [tx, tz] = [(e.ax - e.bx) / len, (e.az - e.bz) / len];
      const [bx, bz] = [x + tx * 1.1, z + tz * 1.1];
      if (!clearOfBuildings(bx, bz, 3)) continue;
      bins.push({ x: bx, z: bz, y: ground, w: 2 * BIN.radius, d: 2 * BIN.radius, h: BIN.height });
      binTops.push({ x: bx, z: bz, y: ground, rotY: Math.atan2(tx, tz) });
    }
  }
  scene.add(boxes('path lamp posts', posts, 0x26292b, { solid: true }));
  const globe = new THREE.SphereGeometry(LAMP.globe, 12, 8);
  const lampMesh = placed('path lamp globes', globe, globes, 0xffffff, { material: lambert({ color: 0xf6f3ea, emissive: 0x3a382f }) });
  lampMesh.userData.lamps = globes.map((g) => ({ x: g.x, y: g.y ?? 0, z: g.z }));
  scene.add(lampMesh);
  // [photo] blue drum bins with a black lid; one draw call for the drums, one for the lids.
  const drum = new THREE.CylinderGeometry(BIN.radius, BIN.radius * 0.92, BIN.height, 14).translate(0, BIN.height / 2, 0);
  const lid = new THREE.CylinderGeometry(BIN.radius * 1.04, BIN.radius * 1.04, 0.06, 14).translate(0, BIN.height + 0.03, 0);
  scene.add(placed('bins', drum, binTops, 0x1f62b5, { material: lambert() }));
  scene.add(placed('bin lids', lid, binTops, 0x1a1c1e, { material: lambert() }));
  scene.add(blockers('bin footprints', bins));
}
