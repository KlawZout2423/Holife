# Plan — Ducati XDiavel S asset swap

Spec: `docs/superpowers/specs/2026-11-28-ducati-xdiavel-asset-design.md`  
Prior plan: `docs/superpowers/plans/2026-11-28-rideable-motorbike.md`

## Constraints

- Use the already downloaded `C:\Users\Eugene\Downloads\ducati-xdiavel-s.zip`; no new download and no repo copy of the FBX/PNGs.
- Keep every existing ride/fleet/camera/HUD/network change; change only the model source and the numbers derived from it.
- One embedded livery atlas, one glTF material, four moving nodes, at most +4 draw calls.
- No reset/stash/revert/overwrite of user work, no commit/push/deploy/install/config change.
- Preserve `APPROACH.road`, `BOUNDS`, `MIRAGE`, bus routes, gate walls, ground extents, kekes/cars/buses and Mirage work.

## Tasks

1. **RED tests for the real asset.** Rewrite `tests/bikeAssets.test.ts` to expect one material with an embedded base-colour atlas, no external image URI, the four moving nodes and five empties, ≤20k triangles, XDiavel size/ground/front axis. Update `tests/bikeDriving.test.ts` and `tests/bikePlacement.test.ts` only where they assert the old commuter dimensions. Run the focused tests to confirm RED.
2. **Converter.** Add `tools/build_ducati_glb.py`: read the zip from `HOLIFE_DOWNLOADS`, extract/cache it, import `xdiavel.fbx`, relink its PNGs, bake transforms and ground, turn front to glTF +z, split `body`/`steer`/`wheel_front`/`wheel_rear`, add the named empties, pack the real diffuse/tyre/glow maps into one embedded atlas with one material, reduce gently, export `public/models/motorbike.glb`. Run the Blender command and make the asset tests GREEN.
3. **Runtime spec/material.** Update `src/scene/bikeSpec.ts` to the measured XDiavel dimensions, axles, seat, grips, lamps and heavier six-gear handling while keeping `liftMax: 0` and the `lean` hook. Update `src/scene/bikeFleet.ts` to take the material from the GLB (as `vehicleFleets.ts` does) while keeping four instanced draws and lamp glow with no extra draw call.
4. **Finish wiring and provenance.** Complete the remaining `src/main.ts` bike integration (fleet loops, camera, HUD, engine/horn/dust, darkness, ride state) if not already done. Update `docs/assets.md` to the downloaded XDiavel row with no licence claim.
5. **Verification.** Focused bike tests, driving/keke/vehicle/rides/multiplayer regressions, `npm run typecheck`, full `npm test`, `npm run build`, `git diff --check`. Browser proof with fixed time/seed for mount/dismount, ride from gate toward Mirage, rider/chase view, dusk lamps, horn/touch controls, and unchanged keke/car/bus behaviour plus console.

## Review focus

- The livery in the browser is visibly the downloaded red/black XDiavel, not the old blue commuter.
- The atlas is embedded in the single GLB; no loose image, no new texture file, no external URI.
- Only four bike draw calls; triangles ≤20k; four moving nodes and five empties survive.
- Seat/outline/placement still clear the autowalk route, gate lanes and centreline.
- Steering/wheel pivots and lean sign still look right in rider and chase views.
- Keke contract numbers, car/bus specs and Mirage data are byte-for-byte untouched.
- No commit, push or reset; all changes remain uncommitted.
