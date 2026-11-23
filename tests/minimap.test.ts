// The minimap's data (ui/mapData.ts): north where north is, and places where the world has them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { campusMapData } from '../src/ui/mapData.ts';
import { GEO_ANCHOR, toScene } from '../src/scene/geo.ts';
import { OCTAGON, ROUNDABOUT, BOUNDS } from '../src/scene/layout.ts';
import { OSM_BUILDINGS } from '../src/scene/osmData.ts';

const data = campusMapData();

test('north on the map is the way a point due north of the gate lies in the scene', () => {
  const a = toScene(GEO_ANCHOR.lat, GEO_ANCHOR.lon);
  const b = toScene(GEO_ANCHOR.lat + 0.01, GEO_ANCHOR.lon);
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  assert.ok(Math.abs(data.north.x - (b.x - a.x) / len) < 1e-9 && Math.abs(data.north.z - (b.z - a.z) / len) < 1e-9);
  // The boulevard runs in at compass 218° (south-west), so going in (-z) is away from north: north is +z-ish.
  assert.ok(data.north.z > 0.7, `north ${JSON.stringify(data.north)}`);
});

test('named places sit where the world builds them', () => {
  const place = (name: string) => {
    const p = data.places.find((q) => q.name === name);
    assert.ok(p, `${name} on the map`);
    return p!;
  };
  assert.equal(place('Roundabout').z, ROUNDABOUT.z);
  const oct = place('Octagon (IT)');
  const ring = OSM_BUILDINGS.find((f) => f.id === OCTAGON.id)!.ring;
  const xs = ring.filter((_, i) => i % 2 === 0);
  const zs = ring.filter((_, i) => i % 2 === 1);
  assert.ok(oct.x > Math.min(...xs) && oct.x < Math.max(...xs) && oct.z > Math.min(...zs) && oct.z < Math.max(...zs));
  // One label per name, even where OSM has a building in several parts.
  const names = data.places.map((p) => p.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
});

test('the map has the roads and buildings round the walkable area', () => {
  assert.ok(data.roads.length > 20 && data.buildings.length > 100, `${data.roads.length} roads, ${data.buildings.length} buildings`);
  const inWorld = data.places.filter((p) => p.x >= BOUNDS.minX && p.x <= BOUNDS.maxX && p.z >= BOUNDS.minZ && p.z <= BOUNDS.maxZ);
  assert.ok(inWorld.length >= 15, `${inWorld.length} named places inside the world`);
});

test('a marker off the radar sits on its rim, in the direction it lies', async () => {
  const { radarPoint } = await import('../src/ui/minimap.ts');
  // Radar of radius 60 px centred on (100, 100), 0.5 px per metre; the player at (0, 0).
  const near = radarPoint(10, -20, 0, 0, 100, 100, 60, 0.5, 6);
  assert.deepEqual(near, { x: 105, y: 90, inside: true });
  const far = radarPoint(1000, 0, 0, 0, 100, 100, 60, 0.5, 6);
  assert.equal(far.inside, false);
  assert.ok(Math.abs(far.x - 154) < 1e-9 && Math.abs(far.y - 100) < 1e-9, `on the rim, inset 6 px: ${far.x}, ${far.y}`);
  const diag = radarPoint(-500, -500, 0, 0, 100, 100, 60, 0.5, 0);
  assert.ok(Math.abs(Math.hypot(diag.x - 100, diag.y - 100) - 60) < 1e-9 && diag.x < 100 && diag.y < 100);
});
