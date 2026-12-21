// What the minimap draws, taken from the same data the world is built from, so the map can't disagree with it:
// the roads (grounds.ts), the OpenStreetMap building outlines and pitches, and named places. No DOM, so it can be
// checked in the Node tests.
import { allRoads } from '../scene/grounds.ts';
import { OSM_BUILDINGS, OSM_PITCHES } from '../scene/osmData.ts';
import { OSM_TOWN_AREAS, OSM_TOWN_BUILDINGS, OSM_TOWN_PLACES } from '../scene/osmTown.ts';
import { APPROACH, FOOTPRINTS, MIRAGE, ROUNDABOUT } from '../scene/layout.ts';
import { GEO_ANCHOR, toScene } from '../scene/geo.ts';

export interface MapPlace {
  name: string;
  x: number;
  z: number;
}

export interface MapData {
  roads: { line: readonly (readonly [number, number])[]; width: number }[];
  /** Building outlines, each a flat ring [x0, z0, x1, z1, ...]. */
  buildings: readonly (readonly number[])[];
  pitches: readonly (readonly number[])[];
  places: MapPlace[];
  /** Which way north is in the scene, as a unit (x, z). */
  north: { x: number; z: number };
}

function centre(ring: readonly number[]): { x: number; z: number } {
  let x = 0;
  let z = 0;
  for (let i = 0; i < ring.length; i += 2) {
    x += ring[i];
    z += ring[i + 1];
  }
  const n = ring.length / 2;
  return { x: x / n, z: z / n };
}

/** Shorter names for the map, where the OSM or list name is long. */
const SHORT: Record<string, string> = {
  Octagon: 'Octagon (IT)',
  'The Octagon (IT Department)': 'Octagon (IT)',
  'G. M. Afeti Auditorium': 'Afeti Auditorium',
  'Assemblies of God Campus Ministry': 'AG Campus Ministry',
  "E.P.C. Mawuko Girls' Senior High School": "Mawuko Girls' SHS",
  'Evangelical Presbyterian University College': 'EP University College',
  'Walter Blege Assembly Hall': 'Mawuli Assembly Hall',
};

/** The minimap's view of the world. */
export function campusMapData(): MapData {
  // North: where a point a little north of the gate lands, relative to the gate.
  const a = toScene(GEO_ANCHOR.lat, GEO_ANCHOR.lon);
  const b = toScene(GEO_ANCHOR.lat + 0.001, GEO_ANCHOR.lon);
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const north = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };

  // Named buildings: OSM's names, else the list's (FOOTPRINTS.fromList), merged by name (a hall in two wings).
  // Use APPROACH.junction (the definitive scene coords) rather than the last road point, which will move as
  // APPROACH.road is extended north.
  const places: MapPlace[] = [
    { name: 'HTU Gate', x: 0, z: 0 },
    { name: 'Roundabout', x: 0, z: ROUNDABOUT.z },
    { name: 'Nogora Junction', x: APPROACH.junction.x, z: APPROACH.junction.z },
    { name: MIRAGE.name, x: MIRAGE.x, z: MIRAGE.z },
  ];
  const sums = new Map<string, { name: string; x: number; z: number; n: number }>();
  for (const f of [...OSM_BUILDINGS, ...OSM_TOWN_BUILDINGS]) {
    const raw = f.name ?? FOOTPRINTS.fromList[f.id]?.name;
    if (!raw || /^(dormitory block|pantry|bathroom|washroom|shed|classroom block|kitchen)$/i.test(raw)) continue;
    const name = SHORT[raw] ?? raw;
    const c = centre(f.ring);
    const s = sums.get(name.toLowerCase()) ?? { name, x: 0, z: 0, n: 0 };
    s.x += c.x;
    s.z += c.z;
    s.n++;
    sums.set(name.toLowerCase(), s);
  }
  for (const s of sums.values()) places.push({ name: s.name, x: s.x / s.n, z: s.z / s.n });
  for (const p of OSM_PITCHES) places.push({ name: p.sport === 'soccer' ? 'Football pitch' : 'Pitch', ...centre(p.ring) });
  // The town's schools and parks by their grounds, and its named points (bars, shops, hostels) where nothing of the
  // same name is listed yet. Mirage is listed above, at the bar.
  for (const a of OSM_TOWN_AREAS) if (a.name && ['school', 'university', 'college', 'park', 'hospital'].includes(a.kind)) places.push({ name: SHORT[a.name] ?? a.name, ...centre(a.ring) });
  const listed = new Set(places.map((p) => p.name.toLowerCase()));
  for (const p of OSM_TOWN_PLACES) {
    if (listed.has(p.name.toLowerCase()) || p.kind.startsWith('place:')) continue;
    listed.add(p.name.toLowerCase());
    places.push({ name: p.name, x: p.x, z: p.z });
  }

  return {
    roads: allRoads().map((r) => ({ line: r.line as readonly (readonly [number, number])[], width: r.width })),
    buildings: [...OSM_BUILDINGS, ...OSM_TOWN_BUILDINGS].map((f) => f.ring),
    pitches: [...OSM_PITCHES.map((p) => p.ring), ...OSM_TOWN_AREAS.filter((a) => a.kind === 'pitch').map((a) => a.ring)],
    places,
    north,
  };
}
