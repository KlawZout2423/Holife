# Ducati XDiavel S asset — design addendum

Date: 2026-11-28  
Status: **approved (2026-11-28)**  
Supersedes only the generated-commuter appearance in `2026-11-28-rideable-motorbike-design.md`; every other runtime and preservation rule there still stands.

## What was asked

After seeing the locally generated commuter bike, the user asked for the “actual looking Ducati” and then pointed to the asset they had already downloaded. That asset is `C:\Users\Eugene\Downloads\ducati-xdiavel-s.zip`; it contains `source/xdiavel.fbx` and the real factory texture maps. The user chose to **keep the exact downloaded livery, badges included**. No new asset is downloaded.

## Chosen approach

Keep the already implemented rideable-bike fleet, seat, physics, camera, HUD, horn, dust and multiplayer work. Replace only the model source: convert the downloaded Ducati XDiavel S FBX into the same `public/models/motorbike.glb` slot with a local Blender 5.1 script, then update the spec/tests to the XDiavel’s dimensions.

This is the same treatment already used for the downloaded R8, GT500 and bus: the source stays in the user’s Downloads folder, the repo keeps only the converted GLB and the converter script, and no third-party licence is claimed.

## Asset pipeline

Add `tools/build_ducati_glb.py`, runnable as:

```text
"C:\Program Files\Blender Foundation\Blender 5.1\blender.exe" -b --factory-startup -P tools/build_ducati_glb.py
```

The script:

1. Reads `HOLIFE_DOWNLOADS\ducati-xdiavel-s.zip` (default `C:\Users\Eugene\Downloads`) and extracts it into a local cache; it never downloads anything.
2. Imports `xdiavel.fbx`, relinks the included `bike_ducati_xdiavel_s_df.png`, `..._occ.png`, `..._glows.png` and `bike_tyre_df.png`, bakes transforms, lifts the bike to ground `z = 0`, and turns its nose from Blender `-y` to glTF `+z` with the rider’s right at `-x`.
3. Keeps the real factory paint and badges: the imported nose is already Blender `-y`, which the glTF Y-up export puts at `+z`, so no extra turn is needed. The downloaded diffuse map is packed into **one embedded image** referenced by **one glTF material**; tyre/glass faces are darkened in the vertex colours and roughness/metalness/clear coat stay as material constants. No loose texture file is added to the repo.
4. Groups geometry into the four moving nodes the fleet already draws: `body`, `steer`, `wheel_front`, `wheel_rear`. The front fork, bars and mirrors are split from the body into `steer`; the two existing wheel assemblies are pivoted about their own hubs. Named empties `seat_rider`, `grip_left`, `grip_right`, `lamp_head`, `lamp_tail` are placed from the model’s real seat, bars and lamps.
5. Reduces the source gently (weld, flat-area dissolve, triangulate, mirrored collapse only where needed) to stay near the existing bike budget; target **≤ 20,000 triangles** for the whole GLB. The four instanced draws remain **+4 draw calls** for any number of bikes.
6. Exports one GLB to `public/models/motorbike.glb`, overwriting the earlier generated prototype GLB. `tools/build_motorbike.py` remains only as the provenance of the prototype and is not used by the game.

## Runtime changes

- `src/scene/bikeSpec.ts`: update the visual/physical numbers from the measured XDiavel model — approximately 2.70 m long, 1.00 m wide over the mirrors, 1.27 m high, 1.61 m wheelbase, 0.33 m tyres; keep the narrow `solid` outline to the real frame/tank/engine, not the mirrors. Handling becomes a lighter, faster sportbike (~315 kg with rider, ~118 kW, six gears), but `liftMax` stays `0` and the additive `lean` hook stays.
- `src/scene/bikeFleet.ts`: use the GLB’s own one material (as `vehicleFleets.ts` does) instead of the generated vertex-colour material. Keep the four `InstancedMesh` draws, steering/wheel pivots and moving outline. Lamp glow stays in the body’s `COLOR_0` multiplier so it adds no draw call.
- `tests/bikeAssets.test.ts`: assert one material, an embedded atlas image, no loose/external image URI, front `+z`, ground `y = 0`, the four moving nodes, the five empties, and the XDiavel triangle/size caps.
- `tests/bikeFleet.test.ts`, `tests/bikePlacement.test.ts`, `tests/bikeDriving.test.ts`: update only the numbers tied to the new size/axles/seat; keep the boarding-from-both-sides, moving-outline and keke-contract assertions.
- `docs/assets.md`: change the Motorbike row to the downloaded XDiavel source, already-downloaded zip path, local converter, embedded atlas and unverified licence; do not claim redistribution rights.

## Non-goals / guards

- No new download, no repo copy of the FBX or source PNGs, no commit/push/deploy/reset/stash/install/config change.
- No change to `APPROACH.road`, `BOUNDS`, `MIRAGE`, bus routes, gate wall, ground extents or Mirage furniture.
- No change to kekes, cars, buses, their specs, routines, fares or seats.
- Still one bike fleet, one seat, F-to-mount, existing W/S/A/D/touch controls, and multiplayer `'bike'` ride support.
- The parked bike stays in the same z = 48 lay-by; if the longer body needs a small x/z adjustment, it must still clear the autowalk route, gate lanes and centreline, and the placement tests must prove it.
- Browser proof must show the real Ducati livery, not the old blue commuter.

## Verification

- `node --disable-warning=ExperimentalWarning --test tests/bikeAssets.test.ts tests/bikeFleet.test.ts tests/bikeDriving.test.ts tests/bikePlacement.test.ts tests/assets.test.ts`
- Focused regression: `tests/rides.test.ts`, `tests/multiplayer.test.ts`, `tests/driving.test.ts`, `tests/keke.test.ts`, `tests/vehicleFleets.test.ts`, `tests/vehiclePlacements.test.ts`.
- `npm run typecheck`, full `npm test`, `npm run build`, `git diff --check`.
- Browser proof with fixed time/seed: mount from both sides, ride from the gate toward Mirage, dismount, check rider/chase view, dusk lamps, horn and touch controls; confirm keke/car/bus behaviour and console are unchanged.
