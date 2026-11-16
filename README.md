# Ho Life — Prototype 003: HTU entrance, Nogora stretch

A small, walkable first approximation of the Ho Technical University main gate and the
Nogora road outside it, running in the browser. Simple shapes only, no downloaded assets.
It is meant to be recognisable, not an exact reconstruction of the current entrance.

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

- `/` — start on the roadside walkway of Nogora road, a little west of the gate.
- `/?view=photo` — a fixed camera at roughly the spot the reference photo of the gate was taken from.
- `/?autowalk` — benchmark: the character walks from Nogora road in through the west lane, round the
  car park, out through the east lane and along the road, on a loop, with the camera behind it.
  Same route every time, so FPS can be compared between laptops.

## What is measured and what is guessed

Every layout number lives in `src/scene/layout.ts` and is tagged:

- **[photo]** measured from the reference photo of the gate, using the open gate leaf (about 1.8 m)
  as the ruler: two 6.4 m lanes, 0.6 m pillars, 5.3 m to the underside of the beam, an 18.4 m beam
  with two shallow arches and lamps, blue barred gates folded open, a pedestrian gate each side,
  flat-roofed guard houses, a white wall with brown railings, and the planted island in front.
- **[guess]** everything else: how far the gate is from Nogora road, the road itself, drains, kiosks
  and shops, and the whole campus inside.

To correct the layout after a site visit, change the numbers in `layout.ts` and run `npm test`:
the tests say if a change blocks a gate opening, leaves a gap in the wall, or blocks the walk route.
Shop names are generic (no real businesses). No HTU crest or logo is used.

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
  opening can be walked through; the whole autowalk route can be walked twice without getting
  stuck; a 20,000-step random walk never ends up inside anything or outside the world

## Collision

Everything solid is an axis-aligned box marked `userData.solid` where it is built, and
`src/colliders.ts` reads each one's ground rectangle from the mesh itself. Overhead parts (the gate
beam and arches, roofs, awnings, tree crowns) are not solid. The player is a 0.7 m square; movement is
resolved one axis at a time, which gives wall sliding, and each axis is swept so a big step cannot
pass through a wall.

## Files

- `src/main.ts` — renderer, lights, game loop, `?autowalk` and `?view=photo`
- `src/world.ts` — puts the scene together; sky, haze, ground, hills; spawn point and autowalk route
- `src/scene/layout.ts` — every layout number, tagged [photo] or [guess]
- `src/scene/gate.ts` — gate, guard houses, wall, planted island
- `src/scene/nogora.ts` — Nogora road, drains, walkways, kiosks, shops and their signs
- `src/scene/campus.ts` — drive, car park, campus buildings, stalls, flag, lamps, trees, cars
- `src/scene/kit.ts` — helpers for instanced boxes, flat patches, canvas textures
- `src/colliders.ts` — reads collision rectangles from solid meshes
- `src/collision.ts` — player-vs-box and world-edge collision (pure functions)
- `src/autopilot.ts` — autowalk steering
- `src/frameStats.ts` — FPS counter maths
- `src/player.ts`, `src/camera.ts`, `src/hud.ts`, `src/input.ts` — character, follow camera, HUD, keyboard
- `tests/` — the tests above
