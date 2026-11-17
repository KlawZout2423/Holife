# Poly Road Approach and Campus Corrections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the guessed road in front of the HTU gate with the real approach (Poly Road out to Nogorah Junction, Gbalave Street, the Wudake Avenue crossroads), correct the campus where OpenStreetMap and the satellite view disagree with it, and finish Prototype 004.

**Architecture:** A tested `toScene(lat, lon)` turns real-world coordinates into scene metres, so every new position comes straight from OpenStreetMap or a satellite measurement. Roads at an angle are flat, non-solid ribbons; everything solid stays an axis-aligned box, so the collision code does not change. The old `nogora.ts` is replaced by `approach.ts` (roads, land, trees), `shops.ts` and an optional `houses.ts`.

**Tech Stack:** TypeScript, three.js 0.187, Vite 8, Node's built-in test runner (`npm test`), `npm run typecheck`.

**Spec:** the user's instructions of 2026-11-17, copied under Requirements below.

## Requirements (from the user)

1. Correct the outside: Poly Road straight from the gate to Nogorah Junction (about 150 m); the branch to SSNIT at about 55 m (Gbalave Street); trees and an open lot near the gate; generic shopfronts along the right-hand side (walking out) nearer the junction; the Wudake Avenue crossroads at the junction.
2. Correct the campus alignment where necessary, using the satellite measurements; keep details that already match the evidence.
3. Validate before committing: walk gate to junction; check the branch road, shops, intersections, collisions, world edges; recheck performance; run the tests; tag what is still uncertain `[guess]`; commit only after the scene passes review.
4. Real-world distances are the reference; confirm the coordinate-to-metre conversion before moving anything.
5. Character creation is Prototype 005, not part of this.

## Coordinate system (inspected 2026-11-17, before any change)

- **1 scene unit = 1 metre.** `layout.ts` says so, walking is 4 m/s (`player.ts`), the gate was measured in metres.
- **Axes:** -z runs into the campus along the boulevard, which OpenStreetMap puts at compass bearing **218°** (south-west). +x is your right as you face the gate from outside: bearing **308°** (north-west). Real north is (x 0.616, z 0.788) in scene axes. The compass words in `layout.ts` ("+x = east", "-z = north") are wrong and only names; `EAST`/`WEST` in the code mean +x/-x.
- **Anchor:** the middle of the two covered gate segments in OSM, 6.59192 N 0.46995 E, is the middle of the gate canopy, scene (0, 1.5).
- **Checks, all OSM through the conversion:** the two gate barrier nodes land at (3.8, 0.9) and (-3.9, 1.3); the scene's lanes are centred at x = ±3.5 between z 0 and 3.35. The boulevard's carriageways end at z = -167.4; the scene's roundabout (placed from the campus map at 0.8 m per pixel) is at -165. So the existing scene is correctly scaled and oriented; map-based positions are good to about 5–10 m.
- **What the conversion gives for the outside:** carriageways outside the gate merge at (-0.1, 53.9); Gbalave Street starts at (0.1, 56.8) and runs to (73.1, -4.2), crossing the line of the campus wall at x ≈ 68; Poly Road reaches Nogora Junction at (7.3, 156.9), a 4° bend after the merge; Wudake Avenue leaves the junction towards (66.8, 177.4) and, south (unnamed in OSM, "Wudake Ave" in Google), towards (-31.5, 143.5) and (-59.9, 121.6). Service roads join the boulevard from both sides at z ≈ -72: east (1.1, -73.8) to (69.5, -69.6), west (-22.7, -71.3) to (-74.8, -72.1).

## Global Constraints

- Real-world positions enter only through `toScene()` (Task 1) or as numbers checked against it in a test, tagged `[osm]` or `[satellite]`.
- Every new or changed layout number carries a tag: `[photo]`, `[map]`, `[osm]`, `[satellite]` or `[guess]`.
- Solids stay axis-aligned boxes; angled roads are flat and not solid. No change to `src/collision.ts` or `src/colliders.ts`.
- Signs use the generic `SHOP_NAMES` list only. No real business names from OSM or Google (no "Nogorah Junction Pub", no "Nogora Hostel"), no HTU crest or logo.
- No new dependencies.
- Nothing is committed until the user has reviewed the scene; then one commit for Prototype 004.
- Performance: under 100 draw calls in every `?view=` and on the autowalk route; FPS at the display refresh (48 on the Intel HD 520) with the browser in the foreground.

## Review Focus

1. Walking along an angled road (Gbalave Street, the Wudake arms) and snagging on the corner of an axis-aligned shop, house or tree: Task 5 and Task 7 tests walk every road inside the world edge.
2. A way round the end of the campus wall where the world edge (x = 60) meets it: Task 5 test walks from (59, 3) towards the wall.
3. A shop or house on a road, a shoulder or the spawn: Task 6 and Task 7 tests; the spawn test in Task 5.
4. Road surfaces flickering where ribbons overlap (Gbalave joining Poly Road, the crossroads): all tarmac on one height and one colour (`LAYER.tarmac`), shoulders on `LAYER.paving`; checked from `?view=junction` in Task 8.
5. The longer island outside the gate blocking a carriageway or the `?view=photo` camera: a Task 5 test walks both carriageways from z 4 to 52; Task 5 moves the photo camera to x = -2.5.

---

## File Structure

- Create `src/scene/geo.ts`: latitude/longitude to scene metres.
- Create `src/scene/approach.ts`: Poly Road, Gbalave Street, the Wudake arms, shoulders, campus land outside the wall, outside trees; `roadCentreX()`.
- Create `src/scene/shops.ts`: shopfronts and the sign atlas (moved out of `nogora.ts`).
- Create `src/scene/houses.ts` (Task 7, optional): generic houses in the blocks between roads.
- Delete `src/scene/nogora.ts`.
- Modify `src/scene/layout.ts`, `src/scene/kit.ts`, `src/scene/campus.ts`, `src/scene/gate.ts`, `src/world.ts`, `src/main.ts`, `README.md`.
- Create `tests/geo.test.ts`, `tests/kit.test.ts`; modify `tests/world.test.ts`.

---

### Task 1: Real-world coordinates

**Files:**
- Create: `src/scene/geo.ts`
- Create: `tests/geo.test.ts`
- Modify: `src/scene/layout.ts:1-11` (header comment)

**Interfaces:**
- Produces: `GEO_ANCHOR = { lat: 6.59192, lon: 0.46995, sceneZ: 1.5 }`, `BEARING_IN = 218`, `toScene(lat: number, lon: number): { x: number; z: number }`.

- [ ] **Step 1: Write the failing tests** in `tests/geo.test.ts`

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toScene } from '../src/scene/geo.ts';
import { ROUNDABOUT } from '../src/scene/layout.ts';

function near(p: { x: number; z: number }, x: number, z: number, tol: number, label: string): void {
  assert.ok(Math.abs(p.x - x) <= tol && Math.abs(p.z - z) <= tol, `${label}: expected (${x}, ${z}) ± ${tol}, got (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
}

test('the two OSM gate barriers land on the two gate lanes', () => {
  near(toScene(6.5919367, 0.4699198), 3.8, 0.9, 0.3, 'barrier on the +x lane');
  near(toScene(6.5918972, 0.4699764), -3.9, 1.3, 0.3, 'barrier on the -x lane');
});

test('Nogora Junction is 157 m out along Poly Road, 7 m to the +x side', () => {
  near(toScene(6.5930681, 0.4707629), 7.3, 156.9, 0.3, 'Nogora Junction');
});

test("the boulevard's carriageways in OSM end at the scene's roundabout", () => {
  const end = toScene(6.5907409, 0.468978);
  near(end, 4.4, -167.4, 0.3, 'inner end of the +x carriageway');
  assert.ok(Math.abs(end.z - ROUNDABOUT.z) < 5, `roundabout at ${ROUNDABOUT.z}, OSM end at ${end.z.toFixed(1)}`);
});

test('real north points out of the campus and to the +x side, 110.6 m per 0.001°', () => {
  const a = toScene(6.59192, 0.46995);
  const b = toScene(6.59292, 0.46995);
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  assert.ok(Math.abs(len - 110.6) < 0.5, `length ${len}`);
  assert.ok(Math.abs((b.x - a.x) / len - 0.616) < 0.01 && Math.abs((b.z - a.z) / len - 0.788) < 0.01);
});
```

- [ ] **Step 2: Run** `npm test` and confirm the four new tests fail ("Cannot find module ... geo.ts").

- [ ] **Step 3: Implement `toScene(lat, lon)` in `src/scene/geo.ts`.** Metres per degree at the anchor latitude φ: latitude `111132.954 - 559.822·cos 2φ + 1.175·cos 4φ`, longitude `111412.84·cos φ - 93.5·cos 3φ`. With e, n the metres east and north of the anchor and θ = `BEARING_IN`: `x = e·sin(θ+90°) + n·cos(θ+90°)`, `z = GEO_ANCHOR.sceneZ - (e·sin θ + n·cos θ)`. No three.js import.

- [ ] **Step 4: Replace the `layout.ts` header's axis lines** with the facts under "Coordinate system" above (bearings 218° and 308°, the anchor, "east/west in names mean +x/-x"), and add `[osm]` and `[satellite]` to the tag list.

- [ ] **Step 5: Run** `npm test` (all pass) and `npm run typecheck` (clean).

### Task 2: Campus corrections from OpenStreetMap

**Files:**
- Modify: `src/scene/layout.ts` (`BOULEVARD.crossings`, `EAST.hedges`, `EAST.drive`; add `EAST.serviceRoad`, `WEST.serviceRoad`)
- Modify: `src/scene/campus.ts` (crossing link, service roads, three trees)
- Modify: `src/world.ts` (`ROUTE` crossing waypoints)
- Test: `tests/world.test.ts`

**Interfaces:**
- Consumes: `toScene` (Task 1) in the test.
- Produces: `EAST.serviceRoad: Area`, `WEST.serviceRoad: Area`; `BOULEVARD.crossings[0]` is the service-road crossing.

Values:
- `BOULEVARD.crossings = [[-75, -69], [-104, -98]]`: the first `[osm]` (both service roads meet the boulevard at z ≈ -72), the second unchanged `[guess]`.
- `EAST.serviceRoad = { minX: 10.4, maxX: 60, minZ: -75, maxZ: -69 }` `[osm]` centreline (1.1, -73.8) to (69.5, -69.6); width 6 `[guess]`.
- `WEST.serviceRoad = { minX: -70, maxX: -7.65, minZ: -75, maxZ: -69 }` `[osm]` (-22.7, -71.3) to (-74.8, -72.1).
- `EAST.drive.minZ = -75`; `EAST.hedges = [{ minX: 9.6, maxX: 10.4, minZ: -67, maxZ: -6 }]`.
- In `campus.ts`: the crossing link tarmac (now hard-coded `z: -31`) takes its z range from `BOULEVARD.crossings[0]`; add both service roads to the `tarmac` flats; move trees (24, -70) to (24, -66), (46, -70) to (46, -66), (-64, -70) to (-64, -64).
- In `world.ts`: waypoints at z = -31 become z = -72.

- [ ] **Step 1: Write the failing tests** in `tests/world.test.ts`

```ts
test('both service roads lead off the first crossing', () => {
  const [north, south] = BOULEVARD.crossings[0];
  const z = (north + south) / 2;
  for (const [fromX, toX] of [[3.8, 58], [-3.8, -68]]) {
    const p = { x: fromX, z };
    moveWithCollision(p, toX - fromX, 0, R, world.colliders, world.bounds);
    assert.ok(Math.abs(p.x - toX) < 1e-6, `service road at z=${z}: walking to x=${toX} stopped at x=${p.x.toFixed(2)}`);
  }
});

test('the first crossing is where OSM has the service roads', () => {
  const east = toScene(6.5913891, 0.4695229); // where the east service road meets the boulevard
  const [north, south] = BOULEVARD.crossings[0];
  assert.ok(east.z > north && east.z < south, `OSM junction at z=${east.z.toFixed(1)}, crossing ${north}..${south}`);
});
```

Add the shared helper once, near the top of the file:

```ts
/** Walks a polyline in 0.25 m steps and fails if any step is blocked. */
function walkPath(points: { x: number; z: number }[], label = 'path'): void
```

- [ ] **Step 2: Run** `npm test`; both new tests fail: along today's crossing (z = -31) the walk runs into the Asogli Complex and the auditorium, and OSM's junction is at z = -73.8.
- [ ] **Step 3: Apply the values above.**
- [ ] **Step 4: Run** `npm test` (all pass, including the existing crossing and route tests) and `npm run typecheck`.

### Task 3: Satellite check of the auditorium and the Asogli Complex

**Files:**
- Modify: `src/scene/layout.ts` (`WEST.auditorium`, `WEST.towers.z`, possibly `WEST.admin`, `EAST.asogli`, `EAST.asogliCourt`)
- Test: `tests/world.test.ts`

**Interfaces:**
- Consumes: `toScene` (Task 1); `EAST.serviceRoad`, `WEST.serviceRoad` (Task 2).

Method: Google Maps satellite at the highest zoom. Right-click each outer corner of a building; the first line of the menu shows its latitude and longitude. Convert with `node -e "import('./src/scene/geo.ts').then(m => console.log(m.toScene(LAT, LON)))"`. Calibrate first: right-click the middle of each gate lane; the results must come out within 2 m of (±3.8, 1), otherwise subtract the measured offset from every reading. Move or resize a building only where an edge is more than 3 m from its `layout.ts` value; record the four measured corners in a comment above the entry, tagged `[satellite]`. Move the stair towers (`WEST.towers.z`) with the auditorium. Measure the F. O. Kwami Block too if its outline is clear; otherwise leave it `[map]`. First readings from a screenshot (±5 m): Asogli centre (41, -35) against the scene's (38, -40); auditorium centre (-40, -22) against (-33, -29).

- [ ] **Step 1: Write the failing test** that keeps the buildings clear of the OSM roads

```ts
test('the auditorium and the Asogli Complex stay clear of the OSM service roads', () => {
  assert.ok(WEST.auditorium.maxX <= -22, 'east face must stay west of the service road at x ≈ -19');
  assert.ok(WEST.auditorium.minZ >= WEST.serviceRoad.maxZ + 3, 'auditorium must stay south of the west service road');
  assert.ok(EAST.asogli.minZ >= EAST.serviceRoad.maxZ + 3, 'Asogli must stay south of the east service road');
});
```

- [ ] **Step 2: Run** `npm test`. This test may pass already; it guards the moves in Step 4.
- [ ] **Step 3: Measure** as above; write the readings and converted corners into the step's notes.
- [ ] **Step 4: Update `layout.ts`** where the rule says to.
- [ ] **Step 5: Run** `npm test` and `npm run typecheck`; open `?view=aerial` and `?view=inside` and compare with the satellite view.

### Task 4: Road ribbons

**Files:**
- Modify: `src/scene/layout.ts` (add `Point2` next to `Area`)
- Modify: `src/scene/kit.ts` (add `roadStrip`, move the layer heights here as `LAYER`)
- Modify: `src/scene/campus.ts` (use `LAYER` instead of its local `Y`)
- Create: `tests/kit.test.ts`

**Interfaces:**
- Produces: `export type Point2 = [number, number]` (x, z) in `layout.ts`; `roadStrip(points: readonly Point2[], width: number, y: number): THREE.BufferGeometry` in `kit.ts`, a flat ribbon along the polyline, mitred at the bends, non-indexed with position and normal only (merges with `roof()` output); `LAYER = { lawn: 0.02, paving: 0.04, tarmac: 0.06, roundabout: 0.07, lines: 0.08 }` in `kit.ts`.

- [ ] **Step 1: Write the failing test** in `tests/kit.test.ts`

```ts
test('a road strip follows its centreline at the given width and height', () => {
  const g = roadStrip([[0, 0], [0, 10], [10, 20]], 4, 0.06);
  const pos = g.getAttribute('position');
  let area = 0;
  for (let i = 0; i < pos.count; i += 3) {
    // ... sum each triangle's area from its three vertices
  }
  for (let i = 0; i < pos.count; i++) {
    assert.equal(pos.getY(i), 0.06);
    assert.ok(distanceToPolyline(pos.getX(i), pos.getZ(i)) <= 2 / Math.cos(Math.PI / 8) + 1e-6); // mitre at the 45° bend
  }
  assert.ok(Math.abs(area - 4 * (10 + 10 * Math.SQRT2)) < 0.05 * 4 * (10 + 10 * Math.SQRT2), `area ${area}`);
});
```

with `distanceToPolyline` written in the test (point-to-segment distance, minimum over the two segments).

- [ ] **Step 2: Run** `npm test`; the test fails (no `roadStrip`).
- [ ] **Step 3: Implement `roadStrip`**; swap `campus.ts`'s `Y` for `LAYER`.
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`.

### Task 5: The approach: Poly Road, Gbalave Street, Nogorah Junction

**Files:**
- Create: `src/scene/approach.ts`
- Delete: `src/scene/nogora.ts`
- Modify: `src/scene/layout.ts` (add `APPROACH`; remove `NOGORA`, keep `ACCESS_HALF_WIDTH`; `MEDIAN.endZ = 48` `[osm]`, as the carriageways outside the gate merge at z ≈ 54; `WALL.reach` becomes `{ east: 60, west: 90 }`; `BOUNDS`)
- Modify: `src/scene/gate.ts` (`buildWall` uses the per-side reach)
- Modify: `src/scene/campus.ts` (remove the outside lawns, outside paths and outside trees; they move to `approach.ts`)
- Modify: `src/world.ts` (`buildApproach`, `SPAWN`, `ROUTE`)
- Modify: `src/main.ts` (views)
- Modify: `README.md` (the outside, sources, tags)
- Test: `tests/world.test.ts`

**Interfaces:**
- Consumes: `toScene` (Task 1), `roadStrip`, `Point2`, `LAYER` (Task 4).
- Produces: `buildApproach(scene: THREE.Scene): void`; `roadCentreX(z: number): number` (x of Poly Road's centreline at z: 0 up to `APPROACH.splitEnd`, then linear through `APPROACH.road`); `APPROACH` below.

```ts
export const APPROACH = {
  splitEnd: 54, // [osm] the two carriageways outside the gate merge here; tarmac x ±ACCESS_HALF_WIDTH up to it
  road: [[0, 54], [7.3, 156.9], [10.2, 262.4]] as Point2[], // [osm] Poly Road: merge -> Nogora Junction -> on
  roadWidth: 7.5, // [osm] width tag on Poly Street
  junction: { x: 7.3, z: 156.9 }, // [osm] Nogora Junction (Google: Nogorah), crossroads with Wudake Avenue
  gbalave: [[0.1, 56.8], [73.1, -4.2], [153.8, -77.5]] as Point2[], // [osm] Gbalave Street, towards SSNIT
  wudakeNW: [[7.3, 156.9], [66.8, 177.4], [108.4, 191.7]] as Point2[], // [osm]
  wudakeS: [[7.3, 156.9], [-31.5, 143.5], [-59.9, 121.6], [-107.8, 78.7]] as Point2[], // [osm] unnamed in OSM; Google: Wudake Ave
  sideRoadWidth: 6.5, // [guess]
  shoulder: 2.5, // [guess] packed earth either side of every road
};
```

What `buildApproach` builds:
- Split section tarmac (x ±7.3, z 0 to 54) as a flat; Poly Road, Gbalave Street and both Wudake arms as `roadStrip` tarmac; earth shoulders as wider strips on `LAYER.paving`, colour `0xb07448`.
- Campus land outside the wall `[osm]`: lawn shape from (7.3, 0.2) along the wall to (60, 0.2), up to Gbalave Street's near edge, back to (7.3, the same edge). Trees `[satellite]` in a row at x 12.5, z 8 to 40 every 8 m, plus the existing outside trees on the +x side (22, 5), (36, 8), (52, 6). The -x side stays open laterite (the open lot) with two trees, (-21, 6) and (-50, 6).
- Pedestrian paths from each pedestrian gate, x ±(7.3 to 9.9), z 0.2 to 54, on `LAYER.paving`.
- `BOUNDS = { minX: -70, maxX: 60, minZ: -185, maxZ: 175 }`: at x = 60 Gbalave Street is still 2 m short of the wall line, which it crosses at x ≈ 68.
- `SPAWN = { x: 1.0, z: 142 }` `[guess]`: on the -x walkway of Poly Road, by the shops, 15 m short of the junction.
- `ROUTE`: SPAWN; (2.5, 100); (-3.8, 52); (-3.8, 4); the boulevard, roundabout and car park waypoints as now (crossing at z = -72); (8.65, -3.5); (8.65, 4.5); (8.65, 50); (20, 40.2); (45, 19.3); (20, 40.2); (2.5, 60); (6.5, 150); (7.3, 156.9); (21.5, 161.8); (7.3, 156.9). No leg over 150 m.
- Views in `main.ts`: `photo` moves to `pos: [-2.5, 1.6, 21.5]`; add `junction: { pos: [3, 7, 172], look: [0, 3, 40], fov: 55 }` and `approach: { pos: [0, 50, 100], look: [0, 0, -20], fov: 55 }`.

- [ ] **Step 1: Write the failing tests** in `tests/world.test.ts` (keep `const scene = new THREE.Scene(); const world = buildWorld(scene);` so later tasks can find meshes by name)

```ts
test('the approach is laid out from OpenStreetMap', () => {
  const j = toScene(6.5930681, 0.4707629);
  const g = toScene(6.5923148, 0.470257);
  assert.ok(Math.hypot(APPROACH.junction.x - j.x, APPROACH.junction.z - j.z) < 0.5);
  assert.ok(Math.hypot(APPROACH.gbalave[0][0] - g.x, APPROACH.gbalave[0][1] - g.z) < 0.5);
});

test('the island outside the gate leaves both carriageways open to where they merge', () => {
  for (const x of [-3.8, 3.8]) walkPath([{ x, z: 4 }, { x, z: 52 }], `carriageway x=${x}`);
});

test('Poly Road can be walked from the gate to Nogora Junction', () => {
  walkPath([{ x: -3.8, z: 5 }, { x: -3.8, z: 52 }, { x: 0, z: 54 }, { x: APPROACH.junction.x, z: APPROACH.junction.z }]);
});

test('Gbalave Street can be walked from Poly Road to the edge of the world', () => {
  const [[ax, az], [bx, bz]] = APPROACH.gbalave;
  const t = (world.bounds.maxX - 1 - ax) / (bx - ax);
  walkPath([{ x: ax, z: az }, { x: ax + t * (bx - ax), z: az + t * (bz - az) }]);
});

test('every arm of Nogora Junction is open for 15 m', () => {
  const j = APPROACH.junction;
  const arms: [string, Point2][] = [['Poly Road on', APPROACH.road[2]], ['Wudake NW', APPROACH.wudakeNW[1]], ['Wudake S', APPROACH.wudakeS[1]], ['Poly Road back', APPROACH.road[0]]];
  for (const [label, [nx, nz]] of arms) {
    const d = Math.hypot(nx - j.x, nz - j.z);
    walkPath([{ x: j.x, z: j.z }, { x: j.x + (15 * (nx - j.x)) / d, z: j.z + (15 * (nz - j.z)) / d }], label);
  }
});

test('there is no way round the end of the campus wall at the +x world edge', () => {
  const p = { x: world.bounds.maxX - 1, z: 3 };
  assert.ok(!insideAny(p));
  moveWithCollision(p, 0, -6, R, world.colliders, world.bounds);
  assert.ok(p.z > 0, `walked through the wall line at x=${p.x}: z=${p.z.toFixed(2)}`);
});
```

Update the spawn test's message to "outside the gate on Poly Road"; its assertions stand.

- [ ] **Step 2: Run** `npm test`; the new tests fail (no `APPROACH`; the bounds end at z = 33).
- [ ] **Step 3: Implement** `approach.ts` and the other changes above; delete `nogora.ts`; rewrite the README's outside paragraph and add `[osm]` and `[satellite]` to its tag list.
- [ ] **Step 4: Run** `npm test`, `npm run typecheck`; open `?view=approach` and `?view=junction` and compare with the satellite view.

### Task 6: Shopfronts nearer the junction

**Files:**
- Create: `src/scene/shops.ts` (shop generator and sign atlas moved from the old `nogora.ts`)
- Modify: `src/scene/approach.ts` (calls `buildShops`)
- Test: `tests/world.test.ts`

**Interfaces:**
- Consumes: `roadCentreX`, `APPROACH` (Task 5).
- Produces: `buildShops(scene: THREE.Scene): void`, which adds the solid mesh named `'shops'`.

Shops `[satellite]` (the built-up strip between Poly Road and Wudake Avenue) stand on the -x side of Poly Road, z 95 to 147, facing +x. Each front's x = `roadCentreX(zMid) - APPROACH.roadWidth / 2 - APPROACH.shoulder`, so the row steps with the 4° bend. 4–8 m wide along z, 6 m deep, one or two storeys, awnings, doorways, signs from `SHOP_NAMES`, seeded with `seeded(314)` as before `[guess]`.

- [ ] **Step 1: Write the failing tests**

```ts
test('the shops stand behind the -x walkway of Poly Road, between z 95 and 147', () => {
  const shops = collidersFromScene(scene.getObjectByName('shops')!);
  assert.ok(shops.length >= 8, `only ${shops.length} shops`);
  for (const s of shops) {
    const front = roadCentreX((s.minZ + s.maxZ) / 2) - APPROACH.roadWidth / 2 - APPROACH.shoulder;
    assert.ok(s.maxX <= front + 0.01 && s.minZ >= 95 && s.maxZ <= 147, `shop at z ${s.minZ.toFixed(1)}..${s.maxZ.toFixed(1)}`);
  }
});

test('the walkway in front of the shops is clear', () => {
  const x = (z: number) => roadCentreX(z) - APPROACH.roadWidth / 2 - APPROACH.shoulder / 2;
  walkPath([{ x: x(95), z: 95 }, { x: x(147), z: 147 }]);
});
```

- [ ] **Step 2: Run** `npm test`; both fail (no mesh named `'shops'`).
- [ ] **Step 3: Implement** `shops.ts`.
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`.

### Task 7 (optional): Houses in the blocks between roads

**Files:**
- Create: `src/scene/houses.ts`
- Modify: `src/scene/approach.ts` (calls `buildHouses`)
- Test: `tests/world.test.ts`

**Interfaces:**
- Consumes: `APPROACH` (Task 5), `roadStrip` widths.
- Produces: `buildHouses(scene: THREE.Scene): void`, which adds the solid mesh named `'houses'`.

`[satellite]` the blocks are built up; `[guess]` every house. Single-storey compound houses (8–14 m boxes, grey or rust sheet roofs), axis-aligned, seeded, placed in: x 10 to 60 between Gbalave Street and the Wudake NW arm; and the -x side beyond Wudake S. A house is kept only if none of its corners, edge midpoints or centre is within `width / 2 + APPROACH.shoulder + 1` of any road centreline, and it does not overlap another house or the shops.

- [ ] **Step 1: Write the failing test**

```ts
test('no house stands on a road or its shoulder', () => {
  const houses = collidersFromScene(scene.getObjectByName('houses')!);
  const roads: [Point2[], number][] = [[APPROACH.road, APPROACH.roadWidth], [APPROACH.gbalave, APPROACH.sideRoadWidth], [APPROACH.wudakeNW, APPROACH.sideRoadWidth], [APPROACH.wudakeS, APPROACH.sideRoadWidth]];
  for (const h of houses) for (const [line, width] of roads) for (const [x, z] of samples(h)) {
    assert.ok(distanceToPolyline(line, x, z) >= width / 2 + APPROACH.shoulder, `house at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
});
```

(`samples(r: Rect): Point2[]` gives the nine points; `distanceToPolyline` as in Task 4.)

- [ ] **Step 2: Run** `npm test`; it fails (no mesh named `'houses'`).
- [ ] **Step 3: Implement** `houses.ts`.
- [ ] **Step 4: Run** `npm test` (the Task 5 walking tests must still pass) and `npm run typecheck`.

### Task 8: Verification, documentation and the commit

**Files:**
- Modify: `README.md` (Views, Open questions, Tests, Files)

- [ ] **Step 1: README.** List `?view=approach` and `?view=junction`; describe the new autowalk route; replace the "road outside" open question with what is left: OSM's west service road leaves the campus through the -x wall near x ≈ -25 (not modelled); a second campus gate at about (-153, -240) on the side road; OSM marks about 5 m of covered road at the gate against the scene's 3.7 m canopy.
- [ ] **Step 2: Run** `npm run typecheck`, `npm test`, `npx vite build`. Expected: clean, all pass, build succeeds.
- [ ] **Step 3: Browser, autowalk.** `http://localhost:5173/?autowalk`, one full lap. Expected console: `[HoLife collide] ... violations 0` throughout and `[HoLife route] lap 1 complete`.
- [ ] **Step 4: Performance, by the user, with the browser in the foreground.** Same URL, one lap; filter the console for `HoLife perf`. Expected: FPS 48, `stalls 0` after start-up, draw calls under 100.
- [ ] **Step 5: Visual review.** Screenshots of `?view=photo`, `aerial`, `inside`, `approach`, `junction`, compared with the satellite view and the photos; look for flicker where roads overlap.
- [ ] **Step 6: The user reviews the scene.** Fix what they find, then repeat Steps 2–3.
- [ ] **Step 7: Commit, only after the user approves.**

```bash
git add -A src tests README.md index.html docs/superpowers/plans/2026-11-17-poly-road-approach.md
git commit -m "Prototype 004: HTU front campus and the Poly Road approach" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(Use whichever attribution line is current when the commit is made.)
