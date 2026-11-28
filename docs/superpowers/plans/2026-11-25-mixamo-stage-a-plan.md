# Ho Life — Mixamo Stage A, implementation plan

Plan for `docs/superpowers/specs/2026-11-25-mixamo-animations-and-avatars-design.md`. Executed inline. Stage B (Mixamo avatars) stays blocked.

## Scope change discovered at setup

Downloads now include 11 usable animation FBXs (the original 8 plus `Male Standing Pose`, `Receiving An Uppercut`, `Taunt`) and 4 skinned character FBXs (`Ch01`, `Ch08`, `Ch26`, `character`/Ch41). The original goal was "use all downloaded Mixamo files", so all 11 animations are baked. `Jumping Down.fbx` (109.89 MB) stays ignored: it is a skinned duplicate of `Jumping Down (1).fbx`. Debug key is `KeyZ`, not `G`: `G` greets and `X` skips a life offer.

## Global constraints

- Never modify or delete anything in `C:\Users\Eugene\Downloads` or `public/models/*.glb` that already exists.
- The working tree has many pre-existing modifications; touch only files named in this plan.
- No product file is edited until the baseline is green. Baseline already captured: 363/363 tests, clean typecheck, clean build.
- All retarget math happens in Blender at build time; the browser plays baked keyframes only.
- Inactive gesture actions must have weight 0; no per-frame bone solving in the browser.

## Task 1 — bake the animation bundle

1. Copy the 11 usable animation FBXs into `tools/mixamo/in/` (new). Leave the Downloads originals alone.
2. Add `tools/mixamo/retarget_mixamo.py`: adapt the spike's numeric world-space retargeter, generalise `AIM_CHILD` and `root_bone` as arguments, and add a `mixamorig:*` → `Bip01*` map with Rocketbox aim children.
3. Add `tools/mixamo/bake_anims.py`: import `public/models/male_adult_12.glb`, delete its meshes, retarget each source clip onto the `Bip01` armature, name the clips in priority order, put each in one NLA track, export `public/models/anim/mixamo-extra.glb`, and print a report (frames, bones mapped, grounding shift, clip names, file size).
4. Verify the GLB loads in Node/Three.js with 11 named clips and bone tracks whose targets exist on the existing avatar. Fix the bake, not the game, if that fails.

Interfaces: bakes the file that Task 2's loader consumes. Clip names must equal `GESTURE_ORDER` exactly.

## Task 2 — gesture API in `src/character.ts`

1. RED: add tests for `GESTURE_ORDER`, `gestureBlend`, and `oneShotDone` to `tests/character.test.ts`; run them and watch them fail.
2. GREEN: add `Gesture`, `GESTURE_ORDER`, `GESTURE_FADE`, `gestureBlend`, `oneShotDone`, `loadGestures()`, `setGestures()`, `playGesture()`, `stopGesture()`.
3. `update()` while a gesture is active: core `Sit` and locomotion weights go to 0; gesture weight ramps up then down; `shapeLegs`, `seatedReach` and `groundLeg` are skipped; seated/scripted flags unchanged; prior state resumes when the clip finishes.
4. `attach()` and `settleNow()` stop any active gesture.
5. Run `npm test`, `npm run typecheck`, `npm run build`.

Interfaces: consumes Task 1's clip names; provides `setGestures()`/`playGesture()` for Task 3.

## Task 3 — debug hook in `src/main.ts`

1. RED: no pure test exists for the DOM hook; verify by reading the diff and the build.
2. When `?gestures=1` and not a fixed `?view=`, load the animation bundle once, call `body.setGestures()`, and cycle `GESTURE_ORDER` on `KeyZ` before `body.update(dt)`.
3. Run `npm test`, `npm run typecheck`, `npm run build`.

## Task 4 — verification and review

1. Re-run all three commands; confirm the untouched avatar GLBs are byte-identical to their pre-bake hashes.
2. Confirm no added draw calls while no gesture plays (the bundle scene is never added to the game scene).
3. Fresh-context review of the whole change; fix Critical/Important findings with a failing test first; ledger any ruling.

## Ledger

Progress is recorded at `.superpowers/sdd/2026-11-25-mixamo-stage-a/progress.md`. The `test-driven-development` sub-skill referenced by `executing-plans` is not installed here; RED→GREEN is followed manually and recorded in the ledger.
