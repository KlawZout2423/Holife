// Turns an OpenStreetMap download of the HTU area into src/scene/osmData.ts: building outlines, roads, the
// campus outline and the sports pitch, already in scene metres.
//
//   node tools/osm-extract.ts --fetch            download from the Overpass API, then write osmData.ts
//   node tools/osm-extract.ts <overpass.json>    use a saved download instead
//
// The area is a box in scene coordinates (EXTENT below), well past the walkable world so the town around the
// campus shows up to the fog. Data © OpenStreetMap contributors, ODbL 1.0.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GEO_ANCHOR, toScene } from '../src/scene/geo.ts';

const EXTENT = { minX: -320, maxX: 580, minZ: -760, maxZ: 330 };
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'scene', 'osmData.ts');

interface OsmWay {
  type: 'way';
  id: number;
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
}

/** Scene (x, z) back to latitude/longitude: the inverse of toScene, for the download box. */
function toGeo(x: number, z: number): [number, number] {
  // toScene is a rotation plus an offset, so two probes give its inverse exactly.
  const o = toScene(GEO_ANCHOR.lat, GEO_ANCHOR.lon);
  const n = toScene(GEO_ANCHOR.lat + 0.001, GEO_ANCHOR.lon);
  const e = toScene(GEO_ANCHOR.lat, GEO_ANCHOR.lon + 0.001);
  const [ax, az, bx, bz] = [n.x - o.x, n.z - o.z, e.x - o.x, e.z - o.z]; // scene metres per 0.001° north / east
  const det = ax * bz - az * bx;
  const dx = x - o.x;
  const dz = z - o.z;
  const north = (dx * bz - dz * bx) / det;
  const east = (ax * dz - az * dx) / det;
  return [GEO_ANCHOR.lat + north * 0.001, GEO_ANCHOR.lon + east * 0.001];
}

async function download(): Promise<{ elements: OsmWay[] }> {
  const corners = [toGeo(EXTENT.minX, EXTENT.minZ), toGeo(EXTENT.maxX, EXTENT.minZ), toGeo(EXTENT.minX, EXTENT.maxZ), toGeo(EXTENT.maxX, EXTENT.maxZ)];
  const lats = corners.map((c) => c[0]);
  const lons = corners.map((c) => c[1]);
  const box = [Math.min(...lats), Math.min(...lons), Math.max(...lats), Math.max(...lons)].map((v) => v.toFixed(5)).join(',');
  const query = `[out:json][timeout:180];(way["building"](${box});way["highway"](${box});way["leisure"="pitch"](${box});way["amenity"="university"](${box}););out geom tags;`;
  const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: query }) });
  if (!res.ok) throw new Error(`Overpass answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as { elements: OsmWay[] };
}

const r1 = (v: number) => Math.round(v * 10) / 10;

function line(w: OsmWay): number[] {
  const out: number[] = [];
  for (const { lat, lon } of w.geometry ?? []) {
    const p = toScene(lat, lon);
    out.push(r1(p.x), r1(p.z));
  }
  return out;
}

/** Twice the signed area in (x, z); positive when the ring runs clockwise seen from above. */
function shoelace(ring: readonly number[]): number {
  let s = 0;
  for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length;
    s += ring[i] * ring[j + 1] - ring[j] * ring[i + 1];
  }
  return s;
}

/** A closed way as a ring: last point dropped, repeated points removed, wound with a positive shoelace sum. */
function ring(w: OsmWay): number[] | null {
  const pts = line(w);
  if (pts.length >= 4 && pts[0] === pts[pts.length - 2] && pts[1] === pts[pts.length - 1]) pts.length -= 2;
  const out: number[] = [];
  for (let i = 0; i < pts.length; i += 2) {
    const n = out.length;
    if (n >= 2 && out[n - 2] === pts[i] && out[n - 1] === pts[i + 1]) continue;
    out.push(pts[i], pts[i + 1]);
  }
  if (out.length < 6 || Math.abs(shoelace(out)) / 2 < 4) return null; // fewer than three corners, or under 4 m²
  if (shoelace(out) < 0) {
    const rev: number[] = [];
    for (let i = out.length - 2; i >= 0; i -= 2) rev.push(out[i], out[i + 1]);
    return rev;
  }
  return out;
}

function centroid(r: readonly number[]): [number, number] {
  let x = 0;
  let z = 0;
  for (let i = 0; i < r.length; i += 2) {
    x += r[i];
    z += r[i + 1];
  }
  return [x / (r.length / 2), z / (r.length / 2)];
}

function insideRing(x: number, z: number, r: readonly number[]): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside;
  }
  return inside;
}

const inExtent = ([x, z]: [number, number]) => x >= EXTENT.minX && x <= EXTENT.maxX && z >= EXTENT.minZ && z <= EXTENT.maxZ;
const touchesExtent = (pts: readonly number[]) => {
  for (let i = 0; i < pts.length; i += 2) if (inExtent([pts[i], pts[i + 1]])) return true;
  return false;
};
const str = (s: string) => JSON.stringify(s);
const nums = (a: readonly number[]) => `[${a.join(', ')}]`;

async function main(): Promise<void> {
  const arg = process.argv[2];
  if (!arg) throw new Error('usage: node tools/osm-extract.ts --fetch | <overpass.json>');
  const data = arg === '--fetch' ? await download() : (JSON.parse(fs.readFileSync(arg, 'utf8')) as { elements: OsmWay[] });
  const ways = data.elements.filter((e) => e.type === 'way' && e.geometry && e.tags);

  const campusWay = ways.find((w) => w.tags!.amenity === 'university' && /Ho Technical University/i.test(w.tags!.name ?? ''));
  if (!campusWay) throw new Error('no Ho Technical University outline in the download');
  const campus = ring(campusWay)!;

  const buildings: string[] = [];
  for (const w of ways.filter((w) => w.tags!.building).sort((a, b) => a.id - b.id)) {
    const r = ring(w);
    if (!r || !inExtent(centroid(r))) continue;
    const t = w.tags!;
    const levels = Number.parseFloat(t['building:levels'] ?? '');
    const [cx, cz] = centroid(r);
    const fields = [`id: ${w.id}`, `kind: ${str(t.building)}`];
    if (t.name) fields.push(`name: ${str(t.name.trim())}`);
    if (Number.isFinite(levels) && levels > 0) fields.push(`levels: ${levels}`);
    fields.push(`campus: ${insideRing(cx, cz, campus)}`, `ring: ${nums(r)}`);
    buildings.push(`  { ${fields.join(', ')} },`);
  }

  const roads: string[] = [];
  for (const w of ways.filter((w) => w.tags!.highway).sort((a, b) => a.id - b.id)) {
    const pts = line(w);
    if (pts.length < 4 || !touchesExtent(pts)) continue;
    const t = w.tags!;
    const fields = [`id: ${w.id}`, `highway: ${str(t.highway)}`];
    if (t.name) fields.push(`name: ${str(t.name.trim())}`);
    if (t.surface) fields.push(`surface: ${str(t.surface)}`);
    const width = Number.parseFloat(t.width ?? '');
    if (Number.isFinite(width) && width > 0) fields.push(`width: ${width}`);
    fields.push(`line: ${nums(pts)}`);
    roads.push(`  { ${fields.join(', ')} },`);
  }

  const pitches: string[] = [];
  for (const w of ways.filter((w) => w.tags!.leisure === 'pitch').sort((a, b) => a.id - b.id)) {
    const r = ring(w);
    if (r && inExtent(centroid(r))) pitches.push(`  { id: ${w.id}, sport: ${str(w.tags!.sport ?? '')}, ring: ${nums(r)} },`);
  }

  const today = new Date().toISOString().slice(0, 10);
  const src = `// Generated by tools/osm-extract.ts on ${today}. Do not edit by hand: re-run the tool.
// Data © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).
// Scene metres from toScene() in geo.ts, rounded to 0.1 m: x to the right facing the gate from outside, z out
// of the campus. Rings are flat [x0, z0, x1, z1, ...], closed implicitly, wound so the shoelace sum in (x, z) is
// positive (clockwise seen from above). Covers x ${EXTENT.minX}..${EXTENT.maxX}, z ${EXTENT.minZ}..${EXTENT.maxZ}.

export interface OsmBuilding {
  id: number;
  /** The OSM building tag: yes, university, dormitory, bungalow, semidetached_house, ... */
  kind: string;
  name?: string;
  levels?: number;
  /** The middle of the outline is inside the university's OSM outline. */
  campus: boolean;
  ring: number[];
}

export interface OsmRoad {
  id: number;
  /** The OSM highway tag: residential, service, footway, path, ... */
  highway: string;
  name?: string;
  surface?: string;
  width?: number;
  line: number[];
}

export interface OsmPitch {
  id: number;
  sport: string;
  ring: number[];
}

/** The outline of Ho Technical University's land (OSM way ${campusWay.id}). */
export const OSM_CAMPUS: number[] = ${nums(campus)};

export const OSM_BUILDINGS: OsmBuilding[] = [
${buildings.join('\n')}
];

export const OSM_ROADS: OsmRoad[] = [
${roads.join('\n')}
];

export const OSM_PITCHES: OsmPitch[] = [
${pitches.join('\n')}
];
`;
  fs.writeFileSync(OUT, src);
  console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${buildings.length} buildings, ${roads.length} roads, ${pitches.length} pitches`);
}

await main();
