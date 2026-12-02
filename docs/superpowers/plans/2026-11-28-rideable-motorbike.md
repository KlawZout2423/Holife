# Plan — Rideable generated motorbike

Spec: `docs/superpowers/specs/2026-11-28-rideable-motorbike-design.md`  
Status: spec approved 2026-11-28; this plan awaits review  
Mode: to be chosen — inline execution on the shared tree, or subagent-driven execution; no commits, no worktree.

Note: the `writing-plans` skill was not available in this session. This plan was written directly in the established `docs/superpowers/plans` format after design approval.

## Global constraints

- Preserve every uncommitted peer change. Edit only the files/hunks named below, and treat `src/scene/approach.ts` Mirage work as read-only.
- No commit, push, deploy, reset, stash, install, config/env change or force push.
- Do not change `APPROACH.road`, `BOUNDS`, `MIRAGE`, bus routes, OSM/map data, `CAR_SPECS`, `RE`, `keke.glb`, `CROWD_MODELS`, the real boundary wall or gate openings, ground extents or the `?autowalk` route.
- The bike is its own fleet. Keke fares, car doors/repair, bus AI/doors, daily routines and touch UI stay as they are.
- Generated locally only: `tools/build_motorbike.py` → `public/models/motorbike.glb` with installed Blender 5.1. No download, no new texture/atlas, no runtime loader dependency.
- RED → GREEN for every task where a test is named. Focused tests first, then full gates at the end.
- Existing `THREE.Material: parameter 'map' has value of undefined.` warnings in Node are expected when canvas textures are unavailable; they are not bike regressions.

## Pre-flight shared interfaces

1. Task 1 creates the GLB and asset test; Task 2 consumes `BIKE` metadata; Task 3 consumes the GLB node names.
2. Task 2 adds `stepMotorbike()`; Task 3 calls it. Task 3 adds `BikeFleet`; Task 4 consumes `world.bikes` in `main.ts`.
3. Task 4 exposes `bikes` from `WorldInfo`; Task 5 extends the ride protocol and `followRides()`.
4. No other shared interfaces. Tasks 1–3 are sequential; Tasks 4 and 5 can be reasoned about together but land in this order to keep review simple.

## Task 1 — Generate the local bike model

1. Add `tests/bikeAssets.test.ts` (RED): read `public/models/motorbike.glb`; assert `glTF` magic, one material, `COLOR_0`, no `images` or texture references, ≤ 6,000 triangles, bounds within 0.15 m of 1.90 × 0.75 × 1.15 m, lowest point within −0.02…0.12 m, `wheel_front` +z of `wheel_rear`, and nodes `body`, `steer`, `wheel_front`, `wheel_rear`, `seat_rider`, `grip_left`, `grip_right`, `lamp_head`, `lamp_tail`.
2. Add `models/motorbike.glb` to the file list in `tests/assets.test.ts`.
3. Add `tools/build_motorbike.py`, following `tools/build_keke.py`: Blender 5.1, procedural geometry in real metres, [guess] proportions documented in comments, one vertex-coloured material with constant roughness/metalness, and glTF export with front +z / right −x / ground y = 0. Build a small 100–150 cc commuter: two spoked wheels, fork, bars and mirrors, head/tail lamp lenses, tank/seat, exhaust and rear carrier. Keep `body`, `steer`, both wheels and the named empties as separate nodes; merge everything else into `body`.
4. Run `blender -b --factory-startup -P tools/build_motorbike.py` (installed `C:\Program Files\Blender Foundation\Blender 5.1\blender.exe`) to write the GLB. Do not add a `--render` path or preview images.
5. Add one row to `docs/assets.md` beside the keke row: locally generated prototype, own project asset, build command, no third-party licence claim.
6. Expected: bike asset tests pass; `tests/vehicleAssets.test.ts` and `tests/assets.test.ts` remain green.

## Task 2 — Bike spec and additive physics

1. Add `tests/bikeDriving.test.ts` (RED): with an open `DriveWorld`, a driven bike accelerates, brakes, reverses only after a stop, turns, leans **into** the corner (left steer → negative `roll`), stays inside its footprint against a wall and stops for a person. Also assert `RE` and a `stepKeke()` drive are numerically unchanged from the existing contract.
2. Add `src/scene/bikeSpec.ts`:
   - `interface BikeSpec extends VehicleSpec` with `key: 'motor'`, `model: '/models/motorbike.glb'`, `length/width/height/triangles`, `seat`, `eye`, `floor`, `solid`, `grips`, `lamps` and `colors`.
   - `export const BIKE: BikeSpec`, all handling numbers marked [guess]: `name: 'Motor'`, 1.90 × 0.75 × 1.15 m, `wheelbase: 1.25`, `frontAxle: 0.63`, `rearAxle: -0.62`, `track: 0.18` (effective contact width, not a second wheel), `tyre: 0.30`, `mass: 190`, `passenger: 75`, `power: 7200`, `pull: 620`, `drag: 0.35`, `rolling: 0.018`, `engineBrake: 0.7`, `brake: 6.5`, `handbrake: 4`, `reverse: { top: 2.5, pull: 300 }`, `steerMax: 0.52`, `steerRate: 2.8`, `steerBack: 3.4`, `grip: 5.5`, `idle: 1500`, `shiftUp: 7500`, `shiftDown: 2800`, `gears: [12, 24, 42, 64, 92]`, `shiftTime: 0.18`, `pitchPer: 0.005`, `cgBack: 0.65`, `cgHeight: 0.62`, `seatBack: 0.6`, `seatHeight: 0.9`, `slideGain: 1.8`, `slideDamp: 4.5`, `slideMax: 0.3`, `liftFrom: 2`, `liftMax: 0`, `footprint: { r: 0.34, z: [-0.62, -0.2, 0.25, 0.62] }`.
   - Visual metadata: `seat: { x: 0, y: 0.78, z: -0.05 }`, `eye: { x: 0, y: 1.36, z: 0.04 }`, `floor: 0.28`, `grips: { left: { x: 0.34, y: 0.98, z: 0.54 }, right: { x: -0.34, y: 0.98, z: 0.54 } }`, `lamps: { head: { x: 0, y: 0.82, z: 0.94 }, tail: { x: 0, y: 0.76, z: -0.90 } }`, `solid: [{ minX: -0.28, maxX: 0.28, minZ: -0.58, maxZ: 0.58 }]`, `colors: [0x2f6fbd, 0xb23b32, 0xd9a52a]`.
3. Extend `VehicleSpec` additively in `src/driving.ts` with:
   ```ts
   lean?: { per: number; max: number; stiffness?: number; damping?: number };
   ```
   In `stepVehicle()`, use `-m.side * spec.lean.per` as the roll target when `lean` is present (negative = into the turn), clamped to `lean.max`, with spring stiffness/damping defaults 9/0.55. Cars, kekes and buses keep their current `m.side * spec.rollPer` path byte-for-byte in behaviour.
4. Guard the lift block with `if (spec.liftMax > 0)`; no inside wheel exists on a bike, so no `tipAccel()` division is evaluated for it.
5. Add `export function stepMotorbike(c, m, controls, world, dt, people = [], player = false)` wrapping `stepVehicle(BIKE, c, m, controls, world, dt, people, 0, player)`. Do not change `stepKeke()` or `RE`.
6. Expected: new bike driving tests pass; all existing `tests/driving.test.ts` and `tests/keke.test.ts` cases pass unchanged.

## Task 3 — Fleet, seat and drawing

1. Add `tests/bikeFleet.test.ts` (RED): a fleet with one spot has one driver seat; `standSpot()`/`chooseWay()` find a clear place on both sides at yaws 0, π/2, π and −π/2; the seat has `driver: true`, `roof: null`, `slide: false` and moving grips; outline follows the carrier; lamps fade with engine + darkness; `driverEye()` is over the seat; `moved()` updates seats/outline/motion.
2. Add `src/scene/bikeFleet.ts`, modelled on `KekeFleet` and `VehicleFleet`:
   - `BikeSpot extends Carrier` with `color`, `variant`; `bikeToWorld()`, `bikeSeats(s)` and `bikeOutlines(s)`.
   - Exactly one `VehicleSeat`: `boarding = { carrier: s, at: BIKE.seat, floor: BIKE.floor, roof: null, slide: false, driver: true, grips, ways: [{ door: { x: ±0.55, z: -0.05 }, feet: { x: ±0.18, z: -0.05 } }] }`. No passengers.
   - `driverEye(s)` returns `onCarrier3(s, BIKE.eye.x, BIKE.eye.y, BIKE.eye.z)`.
   - `class BikeFleet` with `spots`, `motions`, `seats`, `driven`, `darkness`, `lamps`, `group`, `join(seats, walls, groundAt)`, `indexOf`, `drive`, `update`, `updateAll(dt, plan: { controls; engine }, world, people)`, `moved(i)` and `show()`. `updateAll()` calls `stepMotorbike(..., i === this.driven)` and skips settled parked bikes. No AI route, no `route` field, no doors, no car repair.
   - `show()` creates four `THREE.InstancedMesh` draws — `body`, `steer`, `wheel_front`, `wheel_rear` — from the loaded GLB, one geometry each, and rolls the two wheels / rotates `steer` with `Motion.steer`. Lamp glow is applied by lifting the colour of the lamp-corner vertices in the shared `body` geometry when `lamps[i] > 0`; no extra draw call and no contact-shadow mesh. Total budget: +4 draw calls.
   - `buildBikeFleet(scene, spots)` and `bikesIn(scene)` use group name `bikes` / `userData.bikes`; `show()` only when `document` exists.
3. Expected: bike fleet tests pass; `tests/keke.test.ts`, `tests/vehicleFleets.test.ts` unchanged.

## Task 4 — Placement, world and main wiring

1. Add `tests/bikePlacement.test.ts` (RED): `world.bikes` has exactly one spot at `x = -(7.3 - 1.0) = -6.3`, `z = 48`, `yaw = 0`; it is on walkable ground, inside bounds, its rider way is reachable with `standSpot()`, its solid outline overlaps neither the `?autowalk` polyline nor its west line at `x = -3.8`, and it is clear of the keke rank, the two parked cars and the road centreline.
2. Add `src/scene/bikes.ts`: `buildBikes(scene)` places one blue bike at `{ x: -(ACCESS_HALF_WIDTH - 1.0), z: 48, yaw: 0, color: 0x2f6fbd, variant: 0 }` in the existing outbound kerb lay-by beyond the R8/GT500 and before the merge. This is outside the gate lanes, footpaths, bus lanes and Mirage furniture; it does not add a static collider. No Mirage or gate-route file is touched.
3. Extend `src/world.ts` additively: import `bikesIn`/`BikeFleet`, add `bikes: BikeFleet | null` to `WorldInfo`, call `bikesIn(scene)` and `bikes?.join(seats, walls, groundAt)` after the cars, and return `bikes`. No `userData.solidRings`: moving outlines go only through `walls.setMoving`.
4. Extend `src/main.ts` additively:
   - `const bikes = world.bikes;` and include it in `carrierSpeed`, `chaseCamera`, `firstPersonView`, `heardEngine`, `showDriving`, `raiseDust`, `soundHorns`, `driveFleet(...)` calls, `isDriving`, the `ho-driving` body class and the `?debug holife` object.
   - `fleetName()` returns `'Motor'` for the bike fleet; car/keke names unchanged.
   - Mounting/dismounting uses the existing `Carrier`/`boardingOf` F path and moving grips; no new key. W/S/A/D, Space and the existing touch gas/brake/steer feed `driveControls()` unchanged.
   - Add `bikeMovers` to the crowd mover list; no routine plan, no bus-line entry and no fares.
   - `darkness` is copied to `world.bikes` beside kekes/cars.
   - Horn kind for a bike is `'keke'`, both for the local player and remote riders; no `audio.ts` change.
   - Dust uses `BIKE` as the `VehicleSpec`.
   - `busLine` and car door/repair branches stay car-only; the bike shows condition in the HUD but uses no door or repair key.
5. Expected: bike placement test passes; `tests/world.test.ts`, `tests/vehiclePlacements.test.ts`, `tests/mirage.test.ts`, `tests/onboarding.test.ts` and all autowalk/spawn route tests remain green.

## Task 5 — Additive multiplayer `'bike'` rides

1. Extend `tests/multiplayer.test.ts` (RED): `cleanRide()` accepts `fleet: 'bike'` and keeps clamping/normalising it exactly like car/keke; `fleet: 'tank'` is still rejected.
2. Extend `tests/rides.test.ts` (RED): `myRide('bike', ...)` returns a bike ride; `followRides()` moves a remote bike, turns its wheel using the bike tyre radius, sets engine/steer/speed and calls `bikes.moved(index)`; the locally driven bike is not touched.
3. Extend `src/network/protocol.ts`: `RideState['fleet']` and `FLEETS` become `'keke' | 'car' | 'bike'`. `cleanRide()` validation is otherwise unchanged.
4. Extend `src/network/rides.ts`: `followRides()` fleet map becomes `{ keke, car, bike }`; no other logic changes.
5. Extend `src/main.ts`:
   - Replace the nested `myRide(...)` send with one small helper that picks bike/keke/car in that order.
   - Pass `{ keke: kekes, car: vehicles, bike: bikes }` and a `tyre` callback returning `BIKE.tyre` for `'bike'`.
   - Map remote `ride.fleet === 'bike'` to the `'keke'` horn kind.
6. Expected: protocol and ride tests pass; `tests/multiplayerOccupancy.test.ts` and older-client state tests still pass. No server change: an unknown ride kind is already ignored on older clients and the new string passes through `cleanRide()` unchanged.

## Task 6 — Final gates and report

1. Focused suite: `tests/bikeAssets.test.ts`, `tests/bikeDriving.test.ts`, `tests/bikeFleet.test.ts`, `tests/bikePlacement.test.ts`, `tests/rides.test.ts`, `tests/multiplayer.test.ts`, `tests/driving.test.ts`, `tests/keke.test.ts`, `tests/vehicleFleets.test.ts`, `tests/vehiclePlacements.test.ts`, `tests/mirage.test.ts`, `tests/onboarding.test.ts`.
2. Then `npm run typecheck`, full `npm test`, `npm run build`, `git diff --check`.
3. Browser proof in normal play with fixed time/seed (`?time=&timerate=0` as used previously): walk to the parked bike, mount with F from both sides, ride from the gate toward Mirage, dismount, toggle C for rider/chase view, check dusk lamps, horn and touch controls, and confirm keke/car/bus behaviour plus console are unchanged. Check lean sign visually: left steer drops the left side.
4. Self-review the whole diff for the Review Focus below; report exact changed files and draw-call/triangle budget. Leave everything uncommitted and unpushed.

## Review Focus

- `stepVehicle()` lean branch must not alter any existing spec: `spec.lean === undefined` must produce the old roll target exactly.
- Lean sign: `m.side > 0` (left) → negative `roll`; `onCarrier3()` must therefore put the rider's left hip down.
- `liftMax === 0` guard prevents NaN from `tipAccel()` when `track` is small.
- Bike solid outline is a moving wall only; it must not enter `world.colliders`, block spawn/autowalk, sit in a gate lane, bus lane or Mirage furniture, or overlap the parked cars.
- `src/scene/approach.ts`, `layout.ts` road/BOUNDS, bus routes, Mirage coordinates, keke/car specs and peer-owned First Day/phone files are untouched.
- Four draw calls only for the bike; no new texture/atlas or downloaded asset; one GLB generated by the checked-in script.
- Protocol change is additive and validated by the same `cleanRide()` rules; remote bikes call `moved()` so seats and outline follow.

## Final gate

All six tasks complete, focused and full suites green, typecheck/build/diff-check clean, browser proof passed, and a concise user-facing report with exact changed files. No commit, push, deploy, reset or stash.
