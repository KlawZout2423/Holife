# Ho Life — Prototype 004: HTU front campus and Poly Road approach

A walkable first approximation of the front of Ho Technical University and the road approach outside
it, running in the browser: the main gate, the boulevard inside it up to the taxi-rank roundabout, the
buildings along it, and Poly Road out to Nogora Junction with Gbalave Street and Wudake Avenue. Simple
shapes only, no downloaded assets. It is meant to be recognisable, not an exact reconstruction.

What is there, from the gate inwards:

- **The gate**: a roofed portal on a front and a back row of pillars, with two white barrel vaults
  on the roof whose ends read as brown arches from the road, guard houses, pedestrian gates.
- **The boulevard**: two carriageways, a median of round shrubs, low white walls with brown
  railings along both sides, two crossings, street lights along the west side.
- **West**: the G. M. Afeti Auditorium (green roof, round blue-glass stair towers, its name on the
  top floor) behind a paved forecourt, the F. O. Kwami Block joined on behind it, a big lawn, the
  flag, then the taxi rank and the octagon (Computer Science / ICT) by the roundabout.
- **East**: a footpath from the pedestrian gate, a hedge, a driveway, a car park, and the Asogli
  Complex (four storeys round a courtyard, balconies facing the boulevard); benches and blue
  tables under the trees further in.
- **The roundabout**: a kerbed island with a hedge and a street light, roads west, east and north.
- **Past it** (scenery, not walkable): the older academic blocks with grey roofs.

## Run

```
npm run dev
```

Then open http://localhost:5173 in Chrome or Edge.

## Controls

- **W A S D** or **arrow keys** — walk
- **Shift** — run
- **Q / E** — turn the camera

## Views

- `/` — start on the walkway of Poly Road outside the gate, near the shops.
- `/?view=photo` — a fixed camera on the carriageway, beside the island in front of the gate.
- `/?view=approach` — high over Poly Road looking south towards the gate.
- `/?view=junction` — high over Nogora Junction looking along Poly Road towards the gate.
- `/?view=aerial` — high over the approach, looking down the boulevard, like the aerial photo.
- `/?view=inside` — high up inside the campus, looking back down the boulevard at the gate, like the
  drone shot from the official HTU account.
- `/?autowalk` — benchmark: the character walks from Poly Road in through the gate, round the roundabout,
  back down the east side, along the driveway into the car park, out through the east pedestrian gate,
  up Gbalave Street, along Poly Road to Nogora Junction, an arm of Wudake Avenue, and back on a loop.

## What is measured and what is guessed

Every layout number lives in `src/scene/layout.ts` and is tagged:

- **[photo]** read from photos. The gate sizes were measured from a photo of the gate, using the open
  gate leaf (about 1.8 m) as the ruler: two 6.4 m lanes, 0.6 m pillars, 5.3 m to the underside of the
  beam, an 18.4 m beam. Later photos (the aerial photo, drone shots from inside and outside, and a
  straight-on photo of the gate) showed it is a roofed portal with barrel vaults, and gave the arch
  proportions, the boulevard, the walls with railings, the hedges, the car park, the look of the
  auditorium and the Asogli Complex, the benches and the roundabout.
- **[map]** read from the HTU campus map (Alumni Association), at about 0.8 m per map pixel: which
  building stands where, their outline shapes, and the boulevard running straight in to the taxi
  rank. The map is a drawing, not a survey, so these positions are rough.
- **[osm]** OpenStreetMap data, converted to scene coordinates via `src/scene/geo.ts`: Poly Road,
  Nogora Junction, Gbalave Street, Wudake Avenue, the gate barrier anchor, and the service roads.
- **[satellite]** measured on Google Maps satellite imagery, calibrated against the gate anchor:
  building corners (auditorium, Asogli), trees along the approach, and the shopfront strip.
- **[guess]** everything else: road widths where OSM gives none, pack earth shoulders, shop depths.

To correct the layout after a site visit, change the numbers in `layout.ts` and run `npm test`:
the tests say if a change blocks a gate opening, leaves a gap in the wall, closes a crossing, or
blocks the walk route. Shop names are generic (no real businesses). Building names are the real
ones from the campus map; only the auditorium's is shown, as it is on the building. No HTU crest or
logo is used.

## Open questions

- **The F. O. Kwami Block and Admin** may sit further south-west than shown: on the map the campus wall bends
  towards the road west of the gate, and the block is drawn there. Moving admin to satellite coordinates
  crosses the currently modelled wall boundary, so satellite coordinates are recorded as an open question.

## Performance counter

The HUD shows FPS, the lowest FPS in the last 10 s, average and worst frame time, draw calls,
triangles, JS heap and the GPU name. It is measured from the real time between frames, so a pause
shows up as a big worst frame and a "stall" (any frame over 100 ms) instead of hiding.

The console gets a `[HoLife perf]` line every 5 s (worst frame and stalls over those 5 s; it adds
`TAB WAS HIDDEN` if the tab was in the background), and `[HoLife device]` once at start. In autowalk
mode it also logs `[HoLife collide]` every 5 s (violations — player inside something solid or
outside the world — must always be 0) and `[HoLife route] lap N complete`.

FPS is capped by the display's refresh rate (vsync). A steady FPS equal to the refresh rate means
the machine has headroom; the frame time only tells you something once FPS drops below it.

## Tests

```
npm test          # Node's built-in test runner, no extra packages
npm run typecheck # TypeScript check of src/
```

- collision maths (walls from every side, sliding, corners, no tunnelling, world edge)
- colliders read from the scene (parents, rotation, instancing, non-solid parts ignored)
- FPS counter maths (a 2 s freeze must show up)
- autowalk steering
- the HTU scene: spawn is clear; the wall line is closed except at the four gate openings; every
  opening can be walked through; both crossings on the boulevard lead through to the paths on
  either side; the median and walls are split exactly at the crossings; the whole autowalk route
  can be walked twice without getting stuck; a 20,000-step random walk never ends up inside
  anything or outside the world

## Collision

Everything solid is an axis-aligned box marked `userData.solid` where it is built, and
`src/colliders.ts` reads each one's ground rectangle from the mesh itself. Overhead parts (the gate
roof and vaults, balconies, roofs, awnings, tree crowns) are not solid. Round things (the stair
towers, the roundabout island, the octagon) block with two crossed invisible boxes instead of their
whole bounding square. The player is a 0.7 m square; movement is resolved one axis at a time, which
gives wall sliding, and each axis is swept so a big step cannot pass through a wall.

Everything is laid out square to the boulevard, which suits the gate area and the core near the
roundabout. Parts of the campus further in (the sports field, the staff bungalows) sit at an angle to
it on the map; those will need angled colliders before they can be walked.

## Files

- `src/main.ts` — renderer, lights, game loop, `?autowalk` and `?view=...`
- `src/world.ts` — puts the scene together; sky, haze, ground, hills; spawn point and autowalk route
- `src/scene/layout.ts` — every layout number, tagged [photo], [map], [osm], [satellite] or [guess]
- `src/scene/geo.ts` — latitude/longitude to scene metres (toScene)
- `src/scene/gate.ts` — gate, guard houses, boundary wall, planted island on the approach
- `src/scene/approach.ts` — Poly Road, Gbalave Street, Wudake Avenue crossroads, outside land and trees
- `src/scene/shops.ts` — shops along Poly Road and the procedural sign atlas
- `src/scene/campus.ts` — lawns, paving, roads, the boulevard and its walls, roundabout, street
  lights, trees, cars, benches, flag
- `src/scene/buildings.ts` — auditorium and F. O. Kwami Block, Asogli Complex, the octagon, taxi rank
  shelter, the academic core as scenery
- `src/scene/kit.ts` — helpers for instanced boxes, flat patches, roofs, railing walls, canvas textures
- `src/colliders.ts` — reads collision rectangles from solid meshes
- `src/collision.ts` — player-vs-box and world-edge collision (pure functions)
- `src/autopilot.ts` — autowalk steering
- `src/frameStats.ts` — FPS counter maths
- `src/player.ts`, `src/camera.ts`, `src/hud.ts`, `src/input.ts` — character, follow camera, HUD, keyboard
- `tests/` — the tests above
