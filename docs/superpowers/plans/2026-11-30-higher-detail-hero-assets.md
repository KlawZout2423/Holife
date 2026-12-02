# Plan — Higher-detail hero assets

Spec: `docs/superpowers/specs/2026-11-30-higher-detail-hero-assets-design.md`

## Constraints

- Chosen approach: hero assets only. Do not touch trees, props, 27–28 static decor, 29-Nov decor, procedural buildings, road or ground.
- Overall fixed-view gate becomes **+35% triangles** (from +25%) while draw calls stay **≤ +6** and heap **≤ +25 MB**, measured against a fresh same-session baseline at `?view=street` and `?view=junction`, seed 42.
- New caps: avatars **12k**, bike **28k**, R8 **75k**, GT500 **105k**. Bus cap stays **80k**; bus GLB and converter stay unchanged.
- Caps are ceilings, not targets: tests require each rebuilt asset to rise above its old cap, but not to fill the new one.
- No new draw calls, textures, external URIs, colliders, seats or gameplay changes. Keep rigs, clips, node names, embedded atlases, front `+z`, ground `y = 0`, sizes and placements.
- No reset/stash/revert/overwrite of user work, no commit/push/deploy/install/config change. All changes stay uncommitted.

## Tasks

1. **Fresh baseline, before any edit.** Start the dev server if needed and capture `?view=street` and `?view=junction` at seed 42 with the existing fixed-view browser mechanism. Record draw calls, triangles, JS heap and screenshots. If the browser/apparatus is unavailable, say so plainly rather than reusing the stale 271,277-triangle baseline.
2. **RED tests.** Change `tests/downloadedAvatars.test.ts` to `<= 12000` and `> 8000`, `tests/bikeAssets.test.ts` to `<= 28000` and `> 20000`, and `tests/vehicleAssets.test.ts` to the new caps with minimums above the old 65k/90k caps for R8/GT500. Run these focused tests and confirm they fail against the current GLBs.
3. **Converters.** Raise `TARGET_TRIS` 8000 → 12000 and the scan body’s explicit 7000 target to ~11000 in `tools/build_27_28_avatars.py`; raise the four `BUDGET` entries in `tools/build_ducati_glb.py` to sum ~28000; raise the R8 and GT500 per-part `budget` entries in `tools/build_vehicle_glbs.py` by ~25%. Use each script’s documented Blender invocation; keep all other converter logic untouched.
4. **Rebuild the four GLBs.** Regenerate `public/models/mixamo_samanta.glb`, `public/models/mixamo_indian_suit.glb`, `public/models/motorbike.glb`, `public/models/r8.glb` and `public/models/gt500.glb`. Check converter logs for exact triangle counts and confirm the focused tests go GREEN. If a rebuild cannot visibly gain detail without breaking node/rig/placement constraints, stop spending there and report it.
5. **Runtime numbers and docs.** Update `src/scene/bikeSpec.ts` and `src/scene/vehicleSpecs.ts` triangle fields to the measured counts. Update `docs/assets.md` with the new counts. Update every active spec/plan that still states the `+25% triangles` gate so it reads `+35%`; keep the +6 calls / +25 MB parts unchanged.
6. **Verification.** Run the focused asset tests, then `npm test`, `npm run typecheck` and `npm run build`. Recapture `?view=street` and `?view=junction` at seed 42 and compare draw calls, triangles, heap and screenshots with the Task 1 baseline. Run `git diff --check`. Report actual numbers and whether the new envelope held. Leave everything uncommitted and unpushed.

## Review focus

- The four rebuilt assets visibly look better in browser screenshots, not just in triangle logs.
- Every rebuilt GLB still has its rig/clips/nodes/embedded atlas, correct axis and ground, and passes its focused test.
- No added draw calls or textures; no external URIs; bus and decor counts unchanged.
- Fresh fixed-view deltas fit +35% triangles, +6 draw calls and +25 MB heap; report actual values, not just pass/fail.
- No user work reset or overwritten, and no commit/push.

## Execution notes

- The higher-detail GLBs and runtime specs were already present in the working tree when this plan was executed; no converter was re-run, to avoid overwriting that work. Measured rendered triangles: Samanta 10,999, Indian suit 11,988, bike 26,256, R8 67,420, GT500 99,791, bus 46,214 (unchanged).
- Caps/tests and the converter docstring were aligned to those counts; all active specs/plans now quote the +35% gate.
- `npm test` (705 pass), `npm run typecheck`, `npm run build` and `git diff --check` all passed. The in-app browser could not open any page in this session, so the fresh fixed-view draw-call/triangle/heap baseline, screenshots and visual before/after check remain outstanding; report that limitation rather than claiming the gate was measured.
