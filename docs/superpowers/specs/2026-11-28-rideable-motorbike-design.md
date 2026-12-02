# Rideable generated motorbike — design

Date: 2026-11-28  
Status: **approved (2026-11-28)**

## What was asked

The user confirmed they want an actual two-wheeled motorbike the player can get on and ride, not a parked decoration. They then chose to **generate** the model locally instead of downloading one, and chose the **own bike fleet** integration approach over treating it as a keke variant or writing a standalone controller.

## Chosen approach

Add a small generated commuter “motor” as its own vehicle kind:

- a locally generated GLB, built by a Blender script in this repo;
- a bike-specific spec, fleet, seat and view;
- bike handling that leans and uses the existing driving controls;
- no reuse of keke fares, car doors, bus routes or car specs.

## Goals

1. Generate `public/models/motorbike.glb` locally with `tools/build_motorbike.py`, based on the repo’s `tools/build_keke.py` pipeline. No downloaded model, no runtime loader dependency and no `generated_assets*` blockout.
2. Make the bike genuinely drivable: one straddled rider seat with handlebar grips, mounted and left with the existing F interaction; W/S/A/D, Space and the existing touch gas/brake/steer controls move it.
3. Give it believable small-bike handling: light, narrow, quick steering, lean into corners, forward gears and a slow reverse for getting unstuck, footprint collision with walls and people, road-height following and head/tail lamps at night.
4. Show it in the existing systems: HUD name/speed/gear, chase and rider-view cameras, engine and horn, dust, night lights, and multiplayer ride state so other players see the bike move with its rider.
5. Preserve the keke contract, downloaded cars, buses, daily routines, Mirage work, protected road data and all current passing tests.

## Non-goals

- No motorbike taxi fares, passengers, okada business, deliveries or NPC riders.
- No AI route for the bike: it stays parked until the player rides it.
- No changes to `APPROACH.road`, `BOUNDS`, `MIRAGE`, bus routes, OSM/map data, wall/gate openings or ground extents.
- No new downloaded asset, no new external texture/atlas, no new collider on the gate route or road centreline.
- No commit, push, deploy, reset, stash, install or config/env change.

## Generated asset

Add `tools/build_motorbike.py`, run with the installed Blender 5.1 as the other build scripts are:

```text
blender -b --factory-startup -P tools/build_motorbike.py
```

Model: a small 100–150 cc commuter motorcycle, recognisable by two spoked wheels, front fork and handlebar, headlamp, tail lamp, mirrors, a simple tank/seat unit, exhaust and rear carrier. All geometry is procedural/local; [guess] dimensions and visual proportions are documented in the script like the existing keke build.

Export requirements:

- `public/models/motorbike.glb`, front **+z**, right-hand side **-x**, ground at **y = 0**, metres.
- One embedded material using vertex colours plus baked roughness/metalness; no loose image dependency.
- Target **≤ 6k triangles** so it sits comfortably under the keke’s budget.
- Node names read by runtime: `body`, `steer`, `wheel_front`, `wheel_rear`, `seat_rider`, `grip_left`, `grip_right`, `lamp_head`, `lamp_tail`.
- `docs/assets.md` records that this is a locally generated prototype asset, with the build command and no third-party licence claim.

## Runtime design

### Spec and physics

Add `src/scene/bikeSpec.ts` with a `BIKE` spec extending `VehicleSpec`, in the style of `vehicleSpecs.ts`. Values are marked [guess] and chosen for a light commuter bike: roughly 1.9 m long, 0.75 m wide, 1.15 m high, 1.25 m wheelbase, ~0.30 m tyres, ~190 kg with rider, ~8 kW, five gears, limited reverse, narrow footprint circles along the centreline.

Extend `src/driving.ts` additively:

- optional `spec.lean` controls a bike-like roll target, derived from the sideways tyre pull, rather than the small car/keke spring roll;
- wheel lift stays disabled (`liftFrom: 2`, `liftMax: 0`), since a motorbike has no inside wheel to lift;
- `stepMotorbike(carrier, motion, controls, world, dt, people)` wraps `stepVehicle(BIKE, ...)`;
- `stepKeke`, `RE`, car specs and all existing driving tests remain unchanged.

The bike follows the same `DriveWorld`, collision, people-braking, ground-kind grip and damage bookkeeping as the other vehicles. No new force model outside `driving.ts`.

### Fleet, seat and drawing

Add `src/scene/bikeFleet.ts`, modelled on `KekeFleet` and `VehicleFleet`:

- `BikeSpot` owns position, yaw, road height, paint variant, motion and loaded seat;
- `bikeSeats()` returns exactly one seat, `driver: true`, `roof: null`, `slide: false`, with left/right ways to stand beside the bike and with moving `grips` from the spec;
- `bikeOutlines()` gives a narrow solid body outline that moves with the bike, for crowd avoidance and collision, but never sits on the centreline at the parked spot;
- `BikeFleet` implements the same `DriveFleet` shape as the cars: `indexOf`, `drive`, `update`, `updateAll`, `moved`, `driverEye`, `darkness` and lamps;
- `show()` loads `motorbike.glb` once and draws all bikes as one batched/instanced mesh per moving part (`body`, `steer`, `wheel_front`, `wheel_rear`), targeting at most **+4 draw calls**;
- head/tail lamps come on with the engine after dark, like a keke’s.

### Placement

Add `bikesIn(scene)` in `src/scene/bikes.ts` (or alongside the existing vehicle placement if smaller) and place **one** bike in a clear existing parking lay-by near the main gate/taxi rank, outside the gate lanes, footpaths and autowalk route. The exact spot is settled in the implementation plan and proved by route probes and tests. It does not touch Mirage furniture or the real boundary wall.

### World and main wiring

- `src/world.ts`: add `WorldInfo.bikes: BikeFleet | null`; discover `bikesIn(scene)`, call `join(seats, walls, groundAt)` alongside the kekes/cars, and expose it to the game.
- `src/main.ts`: include the bike fleet wherever the existing code loops over driving fleets: `carrierSpeed`, `driveControls` handoff, `driveFleet`, first-person/chase camera, engine, horn, dust, speedometer, night darkness and remote rides. `fleetName` returns a friendly “Motor”/“Motorbike”; no new key is needed.
- The existing `boardingOf`/`Carrier` path remains the mount system. If the current sit animation cannot clear the tank, add a narrow bike-specific mount style in `seating.ts`/`player.ts`; do not add a separate interaction key.

### Multiplayer

Add `'bike'` to `RideState['fleet']` and `FLEETS` in `src/network/protocol.ts`, keeping `cleanRide()` validation identical otherwise. Extend `followRides()`’s fleet map and `myRide()` call sites so a remote rider’s bike follows their reported position, yaw, pitch, roll, speed and steer. Older clients will ignore the new ride kind; the server still passes valid states through unchanged. Horns reuse the existing keke-style horn until there is a dedicated bike sound.

## Verification

- New `tests/bikeAssets.test.ts`: GLB magic, node names, two wheels, one rider seat, triangle cap, front +z, ground y = 0, no external texture reference.
- New `tests/bikeFleet.test.ts`: seat boarded/left from both sides at several headings, solid body, seat/outlines/lamps follow the carrier, rider eye position.
- New `tests/bikeDriving.test.ts`: accelerates, brakes, steers, leans the right way, reverses only from rest, collision/people braking, ground-kind grip; `stepKeke()` contract unchanged.
- Extend protocol/ride tests for `'bike'` acceptance, malformed ride rejection and remote bike following.
- Regression: `npm run typecheck`, full `npm test`, `npm run build`, `git diff --check`.
- Browser proof in normal play with a fixed time/seed: mount and dismount, ride from the gate toward Mirage, watch lamps at dusk, confirm no console errors and unchanged keke/car/bus behaviour.
- Report exact changed files; leave everything uncommitted.

## Risks and guards

- Lean sign and rider-view height are easy to get backwards; verify visually before calling the pass done.
- A straddled mount may not fit the existing sit animation perfectly; keep any fix local to the boarding style and verify every seat test still passes.
- Adding `'bike'` to the ride protocol is additive but must be tested for old-client tolerance.
- The parked bike’s solid outline must stay out of the gate lanes, footpaths, centreline and autowalk route; prove with the existing route/spawn tests.
- No changes to `keke.glb`, `props.glb`, `CROWD_MODELS`, `CAR_SPECS`, bus routes, Mirage coordinates or peer-owned files beyond the additive wiring listed above.

## Approval

- [x] Design approved by the user; implementation plan to follow.
