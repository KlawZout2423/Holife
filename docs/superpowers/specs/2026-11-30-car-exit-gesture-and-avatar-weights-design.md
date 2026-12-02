# Car-exit gesture timing and 27/28 Nov avatar weights — design

Date: 2026-11-30  
Status: awaiting approval

## Intent

Fix the car exit so the `Exiting Car` pose is visible while the character is still getting out, and fix the visible deformation on the two 27/28 Nov crowd avatars (shop attendant and office worker). The user explicitly wants the animation adjusted in Blender against the existing character rig, and does not want character quality reduced.

## Goals

- The exit gesture starts before the character is standing outside; the entering gesture does not linger after he is seated.
- The two named avatars stand, walk and sit without visible skin deformation.
- Rebuilt assets stay on the existing Rocketbox `Bip01` rig and within the current crowd budget: <=8000 triangles and <=512px embedded textures.
- Existing uncommitted work, the bus-passenger camera fix, and all protected scene/layout files remain untouched.

## Non-goals / anti-goals

- No gameplay mechanics, vehicle routes, camera-room behavior, new rig, new avatar roles, or texture/mesh downgrade.
- No change to `APPROACH.road`, `BOUNDS`, `MIRAGE`, bus routes, ground extents, gate/boundary walls, `src/scene/layout.ts`, `src/scene/approach.ts`, or `src/scene/grounds.ts`.
- No commit or push.

## Constraints

- Blender 5.1.2 is available. Original downloads in `C:\Users\Eugene\Downloads` are read-only sources.
- The animation bundle is animation-only, self-contained, and plays through the existing Web Audio/Three.js app; no runtime decoder, external URI, or `scene.environment` change.
- Current avatar tests cap triangles at 8000; that cap stays.

## Approaches

1. **Blender-first fix (chosen).** Retime/trim the existing baked car actions in Blender on the same rig, fix the short code handoff so a fading clip cannot block the next gesture, and rebuild the two avatar GLBs with better weight transfer/smoothing at the same or better visual quality. This addresses the actual causes and matches the user's expectation.
2. **Runtime-only timing.** Speed up the clip through `AnimationAction.timeScale` and delay root movement. This cannot fix the deformed avatars and would look stiff, so it was rejected.
3. **Swap avatar roles.** Replace the two avatars with existing Rocketbox bodies. This hides rather than fixes the deformation, so it was rejected.

## How it will be built

### Car gestures

- Extend `tools/mixamo/bake_vehicle_anims.py` with an explicit retime/trim step for `Entering Car` and `Exiting Car`: keep the first and last poses, trim dead tail frames, and scale the meaningful motion to the 1.1 s car slide. Leave `Driving`, `Honking Horn`, and the sleep clips untouched.
- Update `src/player.ts` so `getUp()` hands off cleanly from the held/fading seated clip to the exit gesture instead of asking `playGesture` to start while a fade-out is still marked active.
- Add RED tests first: bundle durations in `tests/gestures.test.ts`, and a real `CharacterBody` handoff test showing that `Exiting Car` becomes active before the root has finished leaving the seat. Keep the existing spy test in `tests/vehicleAnims.test.ts` honest by distinguishing "called" from "actually playing".

### Avatars

- Rebuild `public/models/mixamo_samanta.glb` and `public/models/mixamo_indian_suit.glb` from the original Downloads with `tools/build_27_28_avatars.py`.
- For the shop attendant scan, replace the simple nearest-surface male-donor transfer with a matched female Rocketbox donor and interpolated/smoothed weights; do not decimate further.
- For the office worker, preserve the source skin where it is sound and repair only the weight groups that distort under the Rocketbox clips; do not decimate further.
- Add structural checks in `tests/downloadedAvatars.test.ts` for normalized weights, no unweighted vertices, and sane influence counts, so a bad rebind cannot pass silently.

### Docs and verification

- Update `docs/assets.md` and `tools/mixamo/README.md` with the new car-clip durations and avatar rebuild notes.
- Run RED tests before each fix; then focused animation/vehicle/avatar/asset suites, full `npm test`, `npm run typecheck`, `npm run build`, and `git diff --check`.
- Use the browser preview for visual confirmation: car passenger and driver exits, bus exit unchanged, and both rebuilt avatars standing/walking/sitting. Geometry and console checks do not replace the user's visual confirmation.

## Left to the builder

- Exact trim boundaries and final retimed durations within the 1.1 s slide.
- Exact donor and smoothing settings, chosen by comparing rendered standing/walking/sitting poses.
- Which of the office worker's original weight groups need repair, determined from the source GLB and bake report.
