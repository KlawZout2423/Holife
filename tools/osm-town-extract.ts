// Turns an OpenStreetMap download of Ho round HTU into src/scene/osmTown.ts: the town past osmData.ts's box, out to
// Mawuli School (north-east, up Poly Street and Sogakofe Road) and Mirage (south-west, behind the campus on SSNIT
// Road). Building outlines, roads, school grounds, parks and pitches, walls, and named places, in scene metres.
//
//   node tools/osm-town-extract.ts --fetch            download from the Overpass API, then write osmTown.ts
//   node tools/osm-town-extract.ts <overpass.json>    use a saved download instead
//
// osmData.ts (tools/osm-extract.ts, 2026-11-17) stays as it is: the campus was fitted to it by hand. Anything it
// already has (by OSM id), and any building inside its box, is left out here. Data © OpenStreetMap contributors,
// ODbL 1.0.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GEO_ANCHOR, toScene } from '../src/scene/geo.ts';

/** The ground the scene is drawn on (grounds.ts GROUND): the town is built out to its edges. */
const EXTENT = { minX: -720, maxX: 580, minZ: -1350, maxZ: 1500 };
/** osmData.ts's box: buildings in here are that file's. */
const OLD = { minX: -320, maxX: 580, minZ: -760, maxZ: 330 };
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src', 'scene', 'osmTown.ts');
const OLD_FILE = path.join(ROOT, 'src', 'scene', 'osmData.ts');

interface Geo {
  lat: number;
  lon: number;
}
interface OsmElement {
  type: 'way' | 'node' | 'relation';
  id: number;
  tags?: Record<string, string>;
  geometry?: (Geo | null)[];
  lat?: number;
  lon?: number;
}

/** Scene (x, z) back to latitude/longitude: the inverse of toScene, for the download box. */
function toGeo(x: number, z: number): [number, number] {
  const o = toScene(GEO_ANCHOR.lat, GEO_ANCHOR.lon);
  const n = toScene(GEO_ANCHOR.lat + 0.001, GEO_ANCHOR.lon);
  const e = toScene(GEO_ANCHOR.lat, GEO_ANCHOR.lon + 0.001);
  const [ax, az, bx, bz] = [n.x - o.x, n.z - o.z, e.x - o.x, e.z - o.z];
  const det = ax * bz - az * bx;
  const dx = x - o.x;
  const dz = z - o.z;
  return [GEO_ANCHOR.lat + ((dx * bz - dz * bx) / det) * 0.001, GEO_ANCHOR.lon + ((ax * dz - az * dx) / det) * 0.001];
}

async function download(): Promise<{ elements: OsmElement[] }> {
  const c = [toGeo(EXTENT.minX, EXTENT.minZ), toGeo(EXTENT.maxX, EXTENT.minZ), toGeo(EXTENT.minX, EXTENT.maxZ), toGeo(EXTENT.maxX, EXTENT.maxZ)];
  const lats = c.map((v) => v[0]);
  const lons = c.map((v) => v[1]);
  const box = [Math.min(...lats), Math.min(...lons), Math.max(...lats), Math.max(...lons)].map((v) => v.toFixed(5)).join(',');
  const kinds = ['building', 'highway', 'leisure', 'amenity', 'landuse', 'natural', 'barrier'];
  const query = `[out:json][timeout:240];(${kinds.map((k) => `way["${k}"](${box});`).join('')}node["name"](${box}););out geom tags;`;
  const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: query }) });
  if (!res.ok) throw new Error(`Overpass answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as { elements: OsmElement[] };
}

const r1 = (v: number) => Math.round(v * 10) / 10;

function line(w: OsmElement): number[] {
  const out: number[] = [];
  for (const g of w.geometry ?? []) {
    if (!g) continue;
    const p = toScene(g.lat, g.lon);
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
function ring(w: OsmElement, minArea = 4): number[] | null {
  const pts = line(w);
  if (pts.length >= 4 && pts[0] === pts[pts.length - 2] && pts[1] === pts[pts.length - 1]) pts.length -= 2;
  const out: number[] = [];
  for (let i = 0; i < pts.length; i += 2) {
    const n = out.length;
    if (n >= 2 && out[n - 2] === pts[i] && out[n - 1] === pts[i + 1]) continue;
    out.push(pts[i], pts[i + 1]);
  }
  if (out.length < 6 || Math.abs(shoelace(out)) / 2 < minArea) return null;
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

type Box = typeof EXTENT;
const inBox = (b: Box, [x, z]: [number, number]) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
const touches = (b: Box, pts: readonly number[]) => {
  for (let i = 0; i < pts.length; i += 2) if (inBox(b, [pts[i], pts[i + 1]])) return true;
  return false;
};
const str = (s: string) => JSON.stringify(s);
const nums = (a: readonly number[]) => `[${a.join(', ')}]`;

/** Areas worth drawing or naming: school grounds, parks, pitches, playgrounds, grass, woods, hospitals. */
function areaKind(t: Record<string, string>): string | null {
  if (t.amenity && ['school', 'university', 'college', 'hospital', 'clinic', 'kindergarten', 'parking', 'marketplace'].includes(t.amenity)) return t.amenity;
  if (t.leisure && ['park', 'pitch', 'playground', 'stadium', 'sports_centre', 'garden'].includes(t.leisure)) return t.leisure;
  if (t.landuse && ['grass', 'forest', 'meadow', 'recreation_ground', 'cemetery', 'religious', 'retail', 'commercial'].includes(t.landuse)) return t.landuse;
  if (t.natural && ['wood', 'scrub', 'grassland'].includes(t.natural)) return t.natural;
  return null;
}

/** What a named point is, in a word: its amenity, shop, tourism, office or place tag. */
function placeKind(t: Record<string, string>): string | null {
  for (const k of ['amenity', 'shop', 'tourism', 'office', 'craft', 'leisure', 'healthcare', 'place']) if (t[k]) return `${k}:${t[k]}`;
  return null;
}

async function main(): Promise<void> {
  const arg = process.argv[2];
  if (!arg) throw new Error('usage: node tools/osm-town-extract.ts --fetch | <overpass.json>');
  const data = arg === '--fetch' ? await download() : (JSON.parse(fs.readFileSync(arg, 'utf8')) as { elements: OsmElement[] });
  // Every id osmData.ts has, the campus outline (named only in its comment) included.
  const oldIds = new Set([...fs.readFileSync(OLD_FILE, 'utf8').matchAll(/\bid: (\d+),|OSM way (\d+)/g)].map((m) => Number(m[1] ?? m[2])));
  const ways = data.elements.filter((e) => e.type === 'way' && e.geometry && e.tags && !oldIds.has(e.id)).sort((a, b) => a.id - b.id);

  // School grounds and the like first: a building inside one is on its site (Mawuli's houses, say).
  const areas: { id: number; kind: string; name?: string; sport?: string; ring: number[] }[] = [];
  for (const w of ways) {
    const kind = areaKind(w.tags!);
    if (!kind || w.tags!.building) continue;
    const r = ring(w, 20);
    if (!r || !inBox(EXTENT, centroid(r))) continue;
    const t = w.tags!;
    areas.push({ id: w.id, kind, ...(t.name ? { name: t.name.trim() } : {}), ...(t.sport ? { sport: t.sport } : {}), ring: r });
  }
  const sites = areas.filter((a) => a.name && ['school', 'university', 'college', 'hospital'].includes(a.kind));
  const siteOf = (x: number, z: number) => sites.find((s) => insideRing(x, z, s.ring))?.name;

  const buildings: string[] = [];
  for (const w of ways.filter((w) => w.tags!.building)) {
    const r = ring(w);
    if (!r) continue;
    const c = centroid(r);
    if (!inBox(EXTENT, c) || inBox(OLD, c)) continue;
    const t = w.tags!;
    const levels = Number.parseFloat(t['building:levels'] ?? '');
    const fields = [`id: ${w.id}`, `kind: ${str(t.building)}`];
    if (t.name) fields.push(`name: ${str(t.name.trim())}`);
    if (Number.isFinite(levels) && levels > 0) fields.push(`levels: ${levels}`);
    const site = siteOf(c[0], c[1]);
    if (site) fields.push(`site: ${str(site)}`);
    fields.push(`campus: false`, `ring: ${nums(r)}`);
    buildings.push(`  { ${fields.join(', ')} },`);
  }

  const roads: string[] = [];
  for (const w of ways.filter((w) => w.tags!.highway)) {
    const pts = line(w);
    if (pts.length < 4 || !touches(EXTENT, pts)) continue;
    const t = w.tags!;
    const fields = [`id: ${w.id}`, `highway: ${str(t.highway)}`];
    if (t.name) fields.push(`name: ${str(t.name.trim())}`);
    if (t.surface) fields.push(`surface: ${str(t.surface)}`);
    const width = Number.parseFloat(t.width ?? '');
    if (Number.isFinite(width) && width > 0) fields.push(`width: ${width}`);
    const lanes = Number.parseInt(t.lanes ?? '', 10);
    if (Number.isFinite(lanes) && lanes > 0) fields.push(`lanes: ${lanes}`);
    if (t.oneway === 'yes') fields.push('oneway: true');
    fields.push(`line: ${nums(pts)}`);
    roads.push(`  { ${fields.join(', ')} },`);
  }

  const barriers: string[] = [];
  for (const w of ways.filter((w) => w.tags!.barrier && ['wall', 'fence', 'hedge', 'retaining_wall'].includes(w.tags!.barrier))) {
    const pts = line(w);
    if (pts.length < 4 || !touches(EXTENT, pts) || !pts.some((_, i) => i % 2 === 0 && !inBox(OLD, [pts[i], pts[i + 1]]))) continue;
    barriers.push(`  { id: ${w.id}, kind: ${str(w.tags!.barrier)}, line: ${nums(pts)} },`);
  }

  const places: string[] = [];
  for (const n of data.elements.filter((e) => e.type === 'node' && e.tags?.name && e.lat !== undefined).sort((a, b) => a.id - b.id)) {
    const p = toScene(n.lat!, n.lon!);
    if (!inBox(EXTENT, [p.x, p.z]) || inBox(OLD, [p.x, p.z])) continue;
    const kind = placeKind(n.tags!);
    if (!kind) continue;
    places.push(`  { id: ${n.id}, kind: ${str(kind)}, name: ${str(n.tags!.name.trim())}, x: ${r1(p.x)}, z: ${r1(p.z)} },`);
  }

  const today = new Date().toISOString().slice(0, 10);
  const src = `// Generated by tools/osm-town-extract.ts on ${today}. Do not edit by hand: re-run the tool.
// Data © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).
// The town past osmData.ts's box: x ${EXTENT.minX}..${EXTENT.maxX}, z ${EXTENT.minZ}..${EXTENT.maxZ}, minus buildings inside x ${OLD.minX}..${OLD.maxX},
// z ${OLD.minZ}..${OLD.maxZ} and anything osmData.ts already has. Scene metres from toScene() in geo.ts, rounded to
// 0.1 m; rings are flat [x0, z0, x1, z1, ...], closed implicitly, positive shoelace sum (as osmData.ts).
import type { OsmBuilding, OsmRoad } from './osmData.ts';

/** A building of the town; \`site\` names the school or hospital grounds it stands in (OSM's outline of them). */
export interface OsmTownBuilding extends OsmBuilding {
  site?: string;
}

/** A road: as osmData.ts's, with OSM's lane count and one-way tag where given. */
export interface OsmTownRoad extends OsmRoad {
  lanes?: number;
  oneway?: boolean;
}

/** Ground with a use: school grounds, a park, a pitch, grass, a wood (OSM amenity, leisure, landuse, natural). */
export interface OsmArea {
  id: number;
  kind: string;
  name?: string;
  /** OSM's sport tag on a pitch: soccer, basketball, ... */
  sport?: string;
  ring: number[];
}

/** A wall, fence or hedge, as a line (closed when its ends meet). */
export interface OsmBarrier {
  id: number;
  kind: string;
  line: number[];
}

/** A named point: a bar, a shop, a church, a hostel (\`kind\` is its OSM key:value). */
export interface OsmPlace {
  id: number;
  kind: string;
  name: string;
  x: number;
  z: number;
}

export const OSM_TOWN_BUILDINGS: OsmTownBuilding[] = [
${buildings.join('\n')}
];

export const OSM_TOWN_ROADS: OsmTownRoad[] = [
${roads.join('\n')}
];

export const OSM_TOWN_AREAS: OsmArea[] = [
${areas.map((a) => `  { id: ${a.id}, kind: ${str(a.kind)}, ${a.name ? `name: ${str(a.name)}, ` : ''}${a.sport ? `sport: ${str(a.sport)}, ` : ''}ring: ${nums(a.ring)} },`).join('\n')}
];

export const OSM_TOWN_BARRIERS: OsmBarrier[] = [
${barriers.join('\n')}
];

export const OSM_TOWN_PLACES: OsmPlace[] = [
${places.join('\n')}
];
`;
  fs.writeFileSync(OUT, src);
  console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${buildings.length} buildings, ${roads.length} roads, ${areas.length} areas, ${barriers.length} barriers, ${places.length} places`);
}

await main();
