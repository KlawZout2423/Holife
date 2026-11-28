# Plan — Downloaded drivable cars

Spec: `docs/superpowers/specs/2026-11-26-downloaded-drivable-cars-design.md`  
Base: `684ac7a7b61e830cb62d3da707c6f92f28175680`  
Mode: inline execution on the shared tree; no commits, no worktree.

Note: the `writing-plans` skill was not available in this session, so this plan was written directly in the established `docs/superpowers/plans` format after design approval.

## Global constraints

- Preserve every uncommitted peer change; edit only the named files/hunks.
- No runtime dependency, no runtime FBX/OBJ loader, no `CROWD_MODELS` index change.
- Do not alter `public/models/keke.glb`, the keke seat contract, fares, daily roles, or the guard-pose pass.
- RED → GREEN for every task; focused suite, typecheck, build, diff-check and fresh-context review at the end.
- The host has no bash/WSL for task-done scripts; write equivalent SDD logs and ledger lines directly.
- Full `npm test` still has three known peer-only failures (`OCTAGON is not defined`, two seat-clearance checks near `(-86, -174)`); do not fix them here.
- Perf baseline is the current tree after the crowd/keke pass, same `?view=` mode and seed.
- User ruling during Task 4: the sports cars (R8, GT500) stay **parked**, with no AI driver; only the bus runs simple AI traffic. All three remain fully drivable by the player.

## Pre-flight shared interfaces

- Task 1 creates GLBs and the asset test; Task 2 adds specs/physics; Task 3 consumes both. Sequential.
- Task 3 edits `src/world.ts`; Task 4 consumes `WorldInfo.vehicles` in `src/main.ts` and `src/routineGame.ts`. Task 3 lands first.
- Task 5 edits `src/scene/vehicles.ts`; Tasks 3 and 4 must already accept a fleet with a variable number of spots.
- No other shared interfaces.

## Task 1 — Convert the downloaded models to GLB

1. Add `tests/vehicleAssets.test.ts` with RED assertions: `public/models/r8.glb`, `gt500.glb`, `bus.glb` exist; each has `body`, four wheels, driver/passenger seat nodes, one material, front +z, ground y = 0, and triangle caps of 15k/20k/20k.
2. Add `tests/assets.test.ts` entries for the three new model paths.
3. Add `tools/build_vehicle_glbs.py` using installed Blender 5.1 (`C:\Program Files\Blender Foundation\Blender 5.1\blender.exe`). Import `r8.obj`, `bus_byjoao3DModels.fbx`, and `upload.fbx`; shim the FBX light hook for `upload.fbx`; do not use the unsupported ASCII `r8.fbx`.
4. Normalise scale/axis, decimate, bake to one material per GLB, add the required node names, and export the three GLBs.
5. Document source paths, command and unverified licence status in `docs/assets.md`.
6. Expected: the asset tests pass; `tests/keke.test.ts` unchanged.

## Task 2 — Vehicle specs and generic physics

1. Add RED tests to `tests/driving.test.ts`: a car preset accelerates/handles differently from `RE`, its footprint controls collisions, and a keke driven through the old `stepKeke` wrapper behaves exactly as before.
2. Add `src/scene/vehicleSpecs.ts` with `r8`, `gt500`, `bus` specs: dimensions, wheelbase, track, tyre, mass, power, drag, brakes, steering, gears, footprint, seats/doors, outlines, eye/lamps and triangle cap.
3. Generalise `src/driving.ts` with a `VehicleSpec` input and `stepVehicle(spec, ...)`. Keep `stepKeke(...)` as a wrapper using `RE`/`FOOTPRINT` so current keke tests and behaviour are unchanged.
4. Expected: new tests pass; `tests/driving.test.ts` keke cases and `tests/keke.test.ts` unchanged.

## Task 3 — Fleet, seats, collisions and world joining

1. Add `tests/vehicleFleets.test.ts` with RED assertions: fleet seats match spec nodes, every new vehicle seat can be reached/left at several headings, bodies are solid in `Walls`, seats/outlines/motions follow a moved carrier, and the drawing plan is one batch per kind.
2. Add `src/scene/vehicleFleets.ts`: `VehicleFleet`, `buildVehicleFleet`, `vehiclesIn`, `vehicleBatchKinds`, `driverEye`, moving outlines and seats, lights/shadows, and a `BatchedMesh` view loading the three GLBs.
3. Add `vehicles: VehicleFleet | null` to `WorldInfo`, build/discover the fleet in `src/world.ts`, and `join()` it into seats, walls and ground alongside the kekes.
4. Expected: new fleet tests pass; `tests/keke.test.ts` still passes; no change to `CROWD_MODELS`.

## Task 4 — Player driving and AI traffic wiring

1. Add RED tests in `tests/routineGame.test.ts` and/or a new `tests/vehicleTraffic.test.ts`: AI controls exist for new vehicle spots, a wall ahead steers aside and eases off, and clear-road controls stay unchanged.
2. Add a pure `src/vehicleTraffic.ts` helper that reuses `avoidObstacles()` from `src/kekeAI.ts` to produce `DriveControls` for the new vehicles.
3. Pass the new fleet into `RoutineGame` and merge its controls into `RoutinePlan` without changing keke controls or fares.
4. In `src/main.ts`, generalise `carrierSpeed`, `firstPersonView`, engine audio, damage/repair toast and the drive step across keke and downloaded fleets. Keep `driveKekes()` as the keke-specific entry if that is the smallest safe change.
5. Add all fleet movers to the crowd's `movers` list so people get out of the way.
6. Expected: new AI tests pass; normal-play browser proof shows a player can enter and drive each vehicle and AI traffic moves without sticking.

## Task 5 — Placements, final gates and report

1. Add places in `src/scene/vehicles.ts` for the R8, GT500 (parked on the outbound verge) and the bus (AI loop further up Poly Road), keeping lanes clear and the existing six kekes untouched.
2. Add tests that the placed vehicles are on walkable ground, their seats are reachable, and no new vehicle blocks the `?autowalk` route.
3. Run the focused suite (new vehicle tests plus driving/world/routine/keke/crowd/assets), `npm run typecheck`, `npm run build`, `git diff --check`, then full `npm test`.
4. Browser proof in normal play with `?time=&timerate=0`, fixed seed: board/drive each vehicle, check AI traffic, check console errors.
5. Measure fixed views before/after; report draw calls, triangles and heap, including any gate miss and the older baseline separately.
6. Run a fresh-context whole-diff review and write the final report with rulings, known peer failures and perf result.

## Final gate

All five tasks complete with logs in `.superpowers/sdd/2026-11-26-downloaded-drivable-cars/`, then a concise user-facing report: what changed, proof, perf, peer-only failures, and no commits.
