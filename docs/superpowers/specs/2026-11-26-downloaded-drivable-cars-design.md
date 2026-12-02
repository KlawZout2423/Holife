# Downloaded drivable cars — design

Date: 2026-11-26  
Status: **approved 2026-11-26**

## What was asked

The user said they had downloaded some cars and wanted them added to HoLife and made to work well. They chose:

- **Approach A:** fully drivable vehicles, not just scenery.
- **All three cars:** Audi R8, bus, and the Mustang GT500 in `upload.fbx`.

The downloaded files are in `C:\Users\Eugene\Downloads`:

| Vehicle | Source file(s) | Measured state |
| --- | --- | --- |
| Audi R8 | `r8.fbx` (ASCII FBX; Blender cannot import it), `r8.obj` + `r8.textures.rar` / `r8.textures\` | `r8.obj`: 72,202 triangles; bounds ≈ 1.97 × 4.42 × 1.20 m before scaling (millimetre units) |
| Bus | `bus_byjoao3DModels.fbx` | 95,428 triangles; bounds ≈ 2.39 × 8.98 × 2.70 m; 3 materials, 5 images |
| Mustang GT500 | `upload.fbx` | 348,009 triangles; node names include `GT500.*`; needs a Blender light-import shim; dimensions need normalising |

Excluded: `piper_pa18_fbx` (a plane, not a car) and the incomplete `.crdownload` files, including `oldcar.FBX`.

## Goals

1. Convert the three downloaded models into runtime GLBs with no new runtime dependency.
2. Spawn them in the world with correct scale, orientation, ground height, collisions, shadows and lamps.
3. Let the player board, sit in, drive, crash, repair and get out of any of them, using the existing seat/boarding contract.
4. Let the bus drive itself in AI traffic with obstacle look-ahead; the R8 and GT500 stay parked until the player drives them (user ruling during implementation). The keke fare loop is unchanged.
5. Stay inside the existing performance gate: compare the same fixed view before and after, and report any miss.
6. Preserve the keke, `CROWD_MODELS` order, daily-role work, peer changes, and all existing tests except the known peer-only failures.

## Non-goals

- No Piper plane, no unfinished downloads, no reskin of `keke.glb`.
- No fares, passengers earning money, or taxi behaviour in the new cars; fares stay keke-only.
- No new npm dependency and no runtime FBX/OBJ loader.
- No new gun/attack behaviour or changes to the guard pose pass.

## Asset pipeline

Add `tools/build_vehicle_glbs.py`, modelled on `tools/build_keke.py` and `tools/blender/build_props.py`.

- Run with the installed Blender 5.1 at `C:\Program Files\Blender Foundation\Blender 5.1\blender.exe`.
- Import `r8.obj`, `bus_byjoao3DModels.fbx`, and `upload.fbx`. For `upload.fbx`, disable the FBX importer's Cycles light hook so binary lights in the source do not abort the import. `r8.fbx` is not used because Blender reports it as an unsupported ASCII FBX.
- Normalise every model to: front **+z**, right-hand side **-x**, ground **y = 0**, metres. Apply scale and rotation on export.
- Decimate aggressively and bake to **one material per vehicle** with an embedded atlas/vertex colours. Targets: R8 ≤ 15k triangles, GT500 ≤ 20k, bus ≤ 20k. Source textures are not shipped loose unless needed by the atlas.
- Export `public/models/r8.glb`, `public/models/gt500.glb`, `public/models/bus.glb`.
- Required node names: `body`, `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, `seat_driver`, `seat_passenger_0…n`; `glass` is optional and stays in the same single material if alpha allows.
- Record source paths, conversion command and licence status in `docs/assets.md`. The licences of the downloaded files are unverified, so the note will say local prototype use only and no redistribution claim.

## Runtime design

### Specs and physics

Add `src/scene/vehicleSpecs.ts` with a typed spec per downloaded vehicle:

- size, wheelbase, track, tyre radius, mass, power, drag, brake, reverse, steering lock/rate, gear speeds, roll/pitch, ground footprint and triangle cap;
- seat and door/feet offsets, solid outlines, driver eye, lamp positions and variant colours.

Generalise `src/driving.ts` with a `VehicleSpec` input:

- `stepVehicle(spec, spot, motion, controls, world, dt, people, passengers)` contains the existing bicycle-model physics, footprint collision, people braking, lean and damage.
- `stepKeke(...)` remains as a thin wrapper using `RE` and the existing `FOOTPRINT`, so current keke behaviour and tests do not change.
- New presets are [guess] values chosen to make the R8 and GT500 feel like quick saloons and the bus feel heavy and slow; they are documented as guesses in the spec table.

### Fleet and drawing

Add `src/scene/vehicleFleets.ts` with a `VehicleFleet`, modeled on `KekeFleet`:

- owns spots, motions, seats, outlines, lights, shadows and driven index;
- `join(seats, walls, ground)` puts its seats into `WorldInfo.seats`, its moving outlines into `Walls`, and rests each vehicle on the road;
- `update()` / `updateAll()` step the physics and move seats, outlines, wheels, lamps and shadows with each carrier;
- `driverEye(carrier)` supplies the first-person view;
- `show()` loads all three GLBs with `GLTFLoader` and draws each kind as **one `BatchedMesh`**, one draw call per kind, with wheels and body placed by their own matrices.

Add `vehiclesIn(scene)` discovery, mirroring `kekesIn(scene)`.

### World and main wiring

- `src/world.ts`: add `vehicles: VehicleFleet | null`; build/discover and join the fleet alongside the kekes. Keep `kekes` unchanged.
- `src/main.ts`: make `controller.carrierSpeed`, `driveControls` handoff, `firstPersonView`, `driveKekes`/engine audio, damage/repair toast and the frame's mover list work across any fleet. The player's existing `boardingOf` / `Carrier` path does the seating; no separate interaction system.
- `src/scene/vehicles.ts`: place one R8, one GT500 and one bus in lanes/parking spots that remain clear of walking routes and the existing six kekes. The sports cars are parked; the bus runs a short loop on an otherwise clear stretch of inbound lane. Exact spots are settled in the plan and verified by tests.

### AI and roles

- `src/routineGame.ts`: add simple AI traffic controls for vehicles with a `route` (only the bus) using the already-approved `avoidObstacles()` look-ahead from `src/kekeAI.ts`. Cars without a route (the R8 and GT500) get null controls and stay parked. This supplies pedal/steer/handbrake only; it does not create fares or NPC drivers with destinations.
- Fares, keke AI, daily roles, guard alert and crowd reactions remain untouched.
- Bus doors use outside-body door points and inside feet points so `standSpot` / `chooseWay` can find a clear place to stand even though the body outline is solid.

## Performance plan

- Baseline for comparison is the current tree after the crowd/keke pass, not the older pre-peer baseline.
- Target: ≤ **+6 draw calls**, ≤ **+35% triangles**, ≤ **+25 MB heap** in the same fixed view (`?view=street` and `?view=junction`, same time/seed).
- One batched mesh per kind targets **+3 draw calls**. If the measured gate misses, reduce placed instances and/or decimate further before calling the pass done.
- Report both same-mode before/after and the older baseline, as with the previous pass.

## Tests and proof

- New `tests/vehicleAssets.test.ts`: GLB magic, node names, material count, triangle caps, size/orientation, front +z and ground y = 0.
- New `tests/vehicleFleets.test.ts`: seats from specs match model nodes, every seat can be boarded/left at several headings, bodies are solid, motions/seats/outlines follow, and one mesh per kind is requested.
- Extend `tests/driving.test.ts` for the new specs; leave `tests/keke.test.ts` unchanged for the keke contract.
- Extend `tests/assets.test.ts` to include the new GLB paths.
- Run the focused vehicle/crowd/routine suites, `npm run typecheck`, `npm run build`, `git diff --check`, and full `npm test`. The three known peer-only failures remain out of scope.
- Browser proof in normal play with `?time=&timerate=0` and a fixed seed: enter and drive each vehicle, confirm the bus moves without getting stuck while the two sports cars stay parked, confirm no console errors, then measure fixed-view performance.

## Risks and guards

- Source licences are unknown: local prototype only; no public redistribution claim.
- `upload.fbx` has embedded lights that break Blender 5.1's importer unless shimmed; the conversion script must handle this reproducibly.
- The R8's ASCII FBX is unusable; the OBJ route is authoritative.
- No changes to `public/models/keke.glb`, `CROWD_MODELS`, `package.json`, or peer work.
- No commits, no worktree, no forced reverts of other uncommitted changes.

## Approval

- [x] Design approved by the user. Implementation plan written before runtime edits.
