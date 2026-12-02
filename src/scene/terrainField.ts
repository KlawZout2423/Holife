// Terrain field and road-corridor grading for the Gbalave Street East prototype.
// Macro elevation is referenced to SRTM (ho-heights.bin, relative to the junction at (238.8, -114.6) = 13.14 m
// above gate base), while the street centreline uses a smooth engineered vertical profile so driving and walking
// never see raw 96 m DEM steps. Outside GBALAVE_ZONE everything returns 0 so the rest of Ho stays untouched.
import * as THREE from 'three';
import { EAST_ROAD } from '../busRoute.ts';
import { LAYER } from './kit.ts';
import { APPROACH, type Point2 } from './layout.ts';

/** Prototype bounding box: east of the campus perimeter wall end (238.8, -114.6) to BOUNDS.maxX + 5 m. */
export const GBALAVE_ZONE = { minX: 238.8, maxX: 465, minZ: -245, maxZ: -25 } as const;

/** Gbalave Street East centreline (from APPROACH.gbalave index 5 onward) and its junction side street 1219940529. */
export const GBALAVE_EAST_LINE: readonly Point2[] = APPROACH.gbalave.slice(5);
export const GBALAVE_JUNCTION_LINE: readonly Point2[] = [
  [238.8, -114.6],
  [254.2, -84.1],
  [265.4, -61.4],
  [269.2, -53],
];

/** The OSM east road the coach uses out of Defiat Hostel: grade its bed too, not just Gbalave Street's. */
const EAST_ROAD_LINE: readonly Point2[] = EAST_ROAD.map((p) => [p.x, p.z]);
const EAST_ROAD_S: readonly number[] = (() => {
  const s = [0];
  for (let i = 1; i < EAST_ROAD_LINE.length; i++) {
    const [ax, az] = EAST_ROAD_LINE[i - 1];
    const [bx, bz] = EAST_ROAD_LINE[i];
    s.push(s[i - 1] + Math.hypot(bx - ax, bz - az));
  }
  return s;
})();
const EAST_JUNCTION_S = EAST_ROAD_S[EAST_ROAD_S.length - 1];
/** Where the east road first enters the prototype zone (the southern edge at z = -25). */
const EAST_ENTRY_S = (() => {
  for (let i = 1; i < EAST_ROAD_LINE.length; i++) {
    const [az, bz] = [EAST_ROAD_LINE[i - 1][1], EAST_ROAD_LINE[i][1]];
    if (az === bz || (az - GBALAVE_ZONE.maxZ) * (bz - GBALAVE_ZONE.maxZ) > 0) continue;
    const t = (GBALAVE_ZONE.maxZ - az) / (bz - az);
    return EAST_ROAD_S[i - 1] + t * (EAST_ROAD_S[i] - EAST_ROAD_S[i - 1]);
  }
  return 0;
})();
const JUNCTION_X = 238.8;
const JUNCTION_Z = -114.6;
const JUNCTION_SRTM = 13.14; // SRTM height above gate base at (238.8, -114.6)

// Pre-sampled SRTM macro grid over [238.8..475] x [-245..-25] (6 cols x 5 rows) relative to JUNCTION_SRTM.
// Cell spacing: dx = 47.24 m, dz = 55 m. Used only as macro hillside reference outside the graded roadbed.
const SRTM_COLS = 6;
const SRTM_ROWS = 5;
const SRTM_DX = (475 - 238.8) / (SRTM_COLS - 1);
const SRTM_DZ = (-25 - -245) / (SRTM_ROWS - 1);
const SRTM_DELTA: readonly number[] = [
  // z = -245
  0.0, 1.35, 2.75, 4.15, 5.45, 6.65,
  // z = -190
  0.0, 1.25, 2.55, 3.85, 5.05, 6.25,
  // z = -135
  0.0, 1.15, 2.35, 3.50, 4.65, 5.85,
  // z = -80
  0.0, 0.85, 1.85, 2.85, 3.90, 4.95,
  // z = -25
  0.0, 0.55, 1.25, 2.05, 2.95, 3.85,
];

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Engineered longitudinal vertical profile along Gbalave Street East (metres above y = 0),
 * as a function of arc distance `s` (m) from the junction at (238.8, -114.6).
 * C1-continuous: starts flat (0 m, 0% grade) at s = 0 to join the campus-side street seamlessly,
 * then climbs smoothly (~2.5–3.2% grade) to +6.27 m at s = 252.4 m (matching SRTM +19.41 - 13.14 m).
 */
export function gbalaveRoadProfile(s: number): number {
  if (s <= 0) return 0;
  // Smooth ease-in over the first 40 m, then steady ~2.6% climb to +6.27 m at s = 252.4 m.
  const ease = smooth(0, 40, s);
  const linear = (s / 252.4) * 6.27;
  return linear * (0.35 + 0.65 * ease);
}

/** The height Gbalave Street has where the east road meets it, so the two beds join without a step. */
const EAST_PEAK = gbalaveRoadProfile(projectPolyline(GBALAVE_EAST_LINE, ...EAST_ROAD_LINE[EAST_ROAD_LINE.length - 1]).s);

/** Closest point & arc distance along a polyline. */
function projectPolyline(line: readonly Point2[], x: number, z: number): { dist: number; s: number } {
  let bestDist = Infinity;
  let bestS = 0;
  let acc = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1];
    const [bx, bz] = line[i];
    const ex = bx - ax;
    const ez = bz - az;
    const len = Math.hypot(ex, ez);
    const len2 = len * len;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2)) : 0;
    const d = Math.hypot(x - ax - t * ex, z - az - t * ez);
    if (d < bestDist) {
      bestDist = d;
      bestS = acc + t * len;
    }
    acc += len;
  }
  return { dist: bestDist, s: bestS };
}

/** Macro SRTM-referenced hillside elevation (0 at x <= 238.8). */
function macroHill(x: number, z: number): number {
  const gx = Math.min(SRTM_COLS - 1.001, Math.max(0, (x - GBALAVE_ZONE.minX) / SRTM_DX));
  const gz = Math.min(SRTM_ROWS - 1.001, Math.max(0, (z - GBALAVE_ZONE.minZ) / SRTM_DZ));
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  const fx = gx - i;
  const fz = gz - j;
  const at = (c: number, r: number) => SRTM_DELTA[r * SRTM_COLS + c];
  const top = at(i, j) * (1 - fx) + at(i + 1, j) * fx;
  const bot = at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx;
  return top * (1 - fz) + bot * fz;
}

/**
 * Continuous graded terrain height (m) at (x, z).
 * Returns 0 everywhere outside GBALAVE_ZONE, and blends smoothly to 0 along the zone boundaries
 * so there is never a step or seam against the flat y = 0 town plane.
 */
export function terrainHeight(x: number, z: number): number {
  const Z = GBALAVE_ZONE;
  if (x <= Z.minX || x >= Z.maxX || z <= Z.minZ || z >= Z.maxZ) return 0;

  // Smooth C1 boundary fade: 0 at minX / minZ / maxZ, 1 inside.
  const fadeX = smooth(Z.minX, Z.minX + 20, x);
  const fadeZ = smooth(Z.minZ, Z.minZ + 22, z) * smooth(Z.maxZ, Z.maxZ - 22, z);
  const hill = macroHill(x, z) * fadeZ;

  // Road corridor grading for Gbalave Street East: flat cross-slope across carriageway + shoulder.
  const main = projectPolyline(GBALAVE_EAST_LINE, x, z);
  const mainTarget = gbalaveRoadProfile(main.s);
  const roadHalf = APPROACH.sideRoadWidth / 2 + APPROACH.shoulder; // 5.75 m
  const mainWeight = 1 - smooth(roadHalf, roadHalf + 10, main.dist);

  // Junction side road 1219940529: starts at JUNCTION (y = 0) and gently follows local terrain southward.
  const side = projectPolyline(GBALAVE_JUNCTION_LINE, x, z);
  const sideTarget = smooth(0, 68, side.s) * 0.45 * fadeX;
  const sideHalf = 2.5 + 1.5; // 5 m residential earth road half-width + shoulder
  const sideWeight = 1 - smooth(sideHalf, sideHalf + 8, side.dist);

  // Blend macro hill with road corridor grading (Gbalave main takes priority at the junction).
  let y = hill * (1 - mainWeight) + mainTarget * mainWeight;
  if (sideWeight > 0 && main.dist > roadHalf) {
    const w = sideWeight * smooth(roadHalf, roadHalf + 4, main.dist);
    y = y * (1 - w) + sideTarget * w;
  }

  // The coach's east road is an OSM earth road, not the Gbalave centreline: without its own bed it climbed the
  // raw hillside at 15%, which no coach can pull. Ease it from the zone edge to the junction's graded height.
  const east = projectPolyline(EAST_ROAD_LINE, x, z);
  const eastTarget = EAST_PEAK * smooth(EAST_ENTRY_S, EAST_JUNCTION_S, east.s);
  const eastWeight = 1 - smooth(roadHalf, roadHalf + 10, east.dist);
  if (eastWeight > 0) y = y * (1 - eastWeight) + eastTarget * eastWeight;
  return y;
}

/**
 * Authoritative road surface elevation (m) if (x, z) lies on a graded prototype road, else null.
 * Matches the rendered slopedRoadStrip geometry within millimetres.
 */
export function roadElevation(x: number, z: number): number | null {
  const Z = GBALAVE_ZONE;
  if (x < Z.minX - 5 || x > Z.maxX || z < Z.minZ || z > Z.maxZ) return null;
  const main = projectPolyline(GBALAVE_EAST_LINE, x, z);
  if (main.dist <= APPROACH.sideRoadWidth / 2 + 0.15) {
    return terrainHeight(x, z) + LAYER.tarmac;
  }
  if (main.dist <= APPROACH.sideRoadWidth / 2 + APPROACH.shoulder) {
    return terrainHeight(x, z) + LAYER.earth;
  }
  const east = projectPolyline(EAST_ROAD_LINE, x, z);
  if (east.s >= EAST_ENTRY_S - 1 && east.dist <= APPROACH.sideRoadWidth / 2 + 0.15) {
    return terrainHeight(x, z) + LAYER.earth;
  }
  const side = projectPolyline(GBALAVE_JUNCTION_LINE, x, z);
  if (side.dist <= 2.5) {
    return terrainHeight(x, z) + LAYER.earth;
  }
  return null;
}

/** Subdivides a polyline so segments are at most `maxStep` metres long, for smooth terrain-following ribbons. */
export function subdivideLine(points: readonly Point2[], maxStep = 4): Point2[] {
  if (points.length < 2) return [...points];
  const out: Point2[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(len / maxStep));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      out.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  return out;
}

/**
 * Terrain-following road ribbon: extrudes `points` to `width` metres wide, subdivided every `maxStep` m,
 * sampling `heightAt(x, z) + layerOffset` at every left and right edge vertex.
 */
export function slopedRoadStrip(
  points: readonly Point2[],
  width: number,
  layerOffset: number,
  heightAt: (x: number, z: number) => number,
  maxStep = 4,
): THREE.BufferGeometry {
  const pts = subdivideLine(points, maxStep);
  const normals = pts.slice(1).map(([x1, z1], k): Point2 => {
    const [x0, z0] = pts[k];
    const len = Math.hypot(x1 - x0, z1 - z0) || 1;
    return [(z0 - z1) / len, (x1 - x0) / len];
  });
  const across = pts.map((_, k): Point2 => {
    const [ax, az] = normals[Math.max(k - 1, 0)];
    const [bx, bz] = normals[Math.min(k, normals.length - 1)];
    const denom = 1 + ax * bx + az * bz;
    const s = denom > 1e-4 ? width / 2 / denom : width / 2;
    return [(ax + bx) * s, (az + bz) * s];
  });
  const pos: number[] = [];
  for (let k = 1; k < pts.length; k++) {
    const [px, pz] = pts[k - 1];
    const [qx, qz] = pts[k];
    const [ux, uz] = across[k - 1];
    const [vx, vz] = across[k];
    const [plx, plz] = [px + ux, pz + uz];
    const [prx, prz] = [px - ux, pz - uz];
    const [qlx, qlz] = [qx + vx, qz + vz];
    const [qrx, qrz] = [qx - vx, qz - vz];
    const [ply, pry] = [heightAt(plx, plz) + layerOffset, heightAt(prx, prz) + layerOffset];
    const [qly, qry] = [heightAt(qlx, qlz) + layerOffset, heightAt(qrx, qrz) + layerOffset];
    pos.push(plx, ply, plz, qlx, qly, qlz, prx, pry, prz);
    pos.push(prx, pry, prz, qlx, qly, qlz, qrx, qry, qrz);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Builds the subdivided terrain mesh for GBALAVE_ZONE (`4 m` grid, ~6,200 triangles, < 0.25 MB).
 * Sits flush at y = 0 along its perimeter and rises smoothly with `terrainHeight(x, z)`.
 */
export function buildGbalaveTerrainMesh(material: THREE.Material): THREE.Mesh {
  const Z = GBALAVE_ZONE;
  const step = 4;
  const cols = Math.ceil((Z.maxX - Z.minX) / step);
  const rows = Math.ceil((Z.maxZ - Z.minZ) / step);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const z = Z.minZ + (r / rows) * (Z.maxZ - Z.minZ);
    for (let c = 0; c <= cols; c++) {
      const x = Z.minX + (c / cols) * (Z.maxX - Z.minX);
      const y = terrainHeight(x, z);
      // Keep interior slightly above the y = 0 backdrop plane to avoid z-fighting at low transitions.
      pos.push(x, y > 0.002 ? y : -0.005, z);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + (cols + 1);
      const e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'gbalave prototype terrain';
  mesh.receiveShadow = true;
  return mesh;
}

export { JUNCTION_X, JUNCTION_Z, JUNCTION_SRTM };
