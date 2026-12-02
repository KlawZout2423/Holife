# Ho Life — Mixamo animations and avatars, design

Date: 25 November 2026. Status: **approved**. Build order: Stage A now, Stage B blocked.

## Intent and why

You downloaded Mixamo animations and want them used in Ho Life, in priority order, with the pipeline able to take more later. You also want new Mixamo characters added as avatars, with skin. The game already runs a Rocketbox character/IK system on low-end hardware, so anything added must be baked animation, not runtime bone solving, and must not disturb the existing models.

## Goals

1. Add the downloaded Mixamo animations to the existing Rocketbox characters, in this order: `Sitting`, `Stepping Backward`, `Pick Fruit`, `Jumping Down (1)`, `Female Sitting Pose`, `Bboy Hip Hop Move`, `Boxing`, `Dying`, `Male Standing Pose`, `Receiving An Uppercut`, `Taunt`. The 109.89 MB `Jumping Down.fbx` is a skinned duplicate of `Jumping Down (1).fbx` and is ignored. The three extra animations arrived after the design was written; including them keeps the original "use all downloads" goal.
2. Add a small, general gesture API so a clip can be played and more clips can be appended without rewriting the loader.
3. Convert five Mixamo characters (downloaded with skin) into crowd avatars: `Brian`, `Adam`, `Kate`, `Suzie`, `Elizabeth`.
4. Preserve every existing GLB, control, gameplay system and test path.

## Non-goals / anti-goals

- No runtime retargeting, new runtime dependency, WebAssembly, engine change or global material/shadow change.
- No deletion or overwriting of files in `C:\Users\Eugene\Downloads` or `public/models/`.
- No replacement of the Rocketbox player/remote-player rig. New Mixamo avatars are **crowd only** in this stage.
- No Ghanaian print textures for Mixamo avatars: their clothing is fixed by the downloaded textures. This is a known gap, not silently skipped.
- No new player-facing control. The verification hook is behind `?gestures=1`.

## Constraints and baseline (measured, not guessed)

- The downloads are 65-bone `mixamorig:` animation FBXs, all animation-only (no body mesh) except stray meshes in `Dying.fbx`. Durations at 30 fps: `Sitting` 179 f, `Stepping Backward` 56 f, `Pick Fruit` 187 f, `Jumping Down (1)` 110 f, `Female Sitting Pose` 2 f, `Bboy Hip Hop Move` 67 f, `Boxing` 51 f, `Dying` 133 f.
- `src/character.ts:16-19,115-120` accepts only `Idle | Walk | Run | Sprint | Sit`; `CharacterBody.update` (`src/character.ts:862-869`) blends those by speed with `Sit` special-cased. `CharacterAsset` (`src/character.ts:68-82`) also measures footfall, seated hips, duck fit and stance from the model.
- `HoLife-rocketbox-spike/tools/retarget.py` already does world-space retarget with rest-pose alignment, pelvis drift removal and grounding. `tools/build_glb.py` bakes clips into a GLB as NLA tracks. The five core Rocketbox animation FBXs exist in `build/anims-v2/` (`m_idle_neutral_01`, `m_walk_neutral_01`, `m_run_neutral_01`, `m_run_fast_01`, `m_sit_chair_breathe_01`).
- `docs/superpowers/specs/2026-11-23-visual-realism-upgrade-design.md:34` says preserve the existing GLBs and leave unused blockouts untouched.
- Emotes today (`src/socialHub.ts:159-168`, `src/network/socialProtocol.ts:7-18`) are UI bubbles only; they do not drive body animation.
- Performance target: Intel HD 520 / 48 FPS; inactive clips must cost no skinning work per frame.

## Approaches considered

### Animations

| | Approach | Trade-off | Verdict |
| --- | --- | --- | --- |
| 1 | Bake clips into all eleven avatar GLBs | Smallest game-side change; rebuilds every avatar and makes a later clip a full rebuild | Rejected |
| 2 | Bake animation-only GLBs on the Rocketbox rig + gesture API | Existing avatars untouched; clips added one at a time; one extra small download | **Chosen** |
| 3 | Remap Mixamo bone names at runtime in Three.js | No Blender step; rest-pose/axis differences distort poses and add per-frame work | Rejected |

### New avatars

| | Approach | Trade-off | Verdict |
| --- | --- | --- | --- |
| 1 | Rename Mixamo bones to `Bip01*` at build time, retarget the five core Rocketbox clips onto them, export GLB | Game code and IK work unchanged; build-time retarget needed; fixed textures | **Chosen** |
| 2 | Keep `mixamorig:` bones and add aliases throughout game code | Less Blender work; touches `character.ts`, `duckRig` and `outfits.ts` in many places | Rejected |
| 3 | Skip new characters | Contradicts your request | Rejected |

## Stage A — animations onto existing avatars

1. Copy only the eight usable source FBXs into `tools/mixamo/in/` (new folder). Never move or modify the originals in Downloads.
2. Add `tools/mixamo/retarget_mixamo.py`: reuse the spike `retarget.py` algorithm with a `mixamorig:*` → `Bip01*` bone map and target-side aim-child definitions. Source is the downloaded FBX; target is the Rocketbox armature imported from `public/models/male_adult_12.glb`, from which the mesh is deleted before export.
3. Add `tools/mixamo/bake_anims.py`: retarget each source clip, name it `Sit2`, `BackStep`, `PickFruit`, `JumpDown`, `SitPose`, `Bboy`, `Boxing`, `Dying` in the priority order above, put one NLA track per clip, and export one animation-only GLB to `public/models/anim/mixamo-extra.glb`. Print a bake report with frames, bones mapped and grounding shift.
4. In `src/character.ts`, add a `Gesture` union and `GESTURE_ORDER`, a `loadGestures(url)` loader (cached, like `loadCharacter`), and to `CharacterBody`: `setGestures(clips)`, `playGesture(name)`, `stopGesture()`. A gesture crossfades in over ~0.15 s, plays once, then crossfades back. While it plays it owns the pose: all locomotion weights and the `Sit` weight go to 0, and `shapeLegs`, `seatedReach` and `groundLeg` are skipped for its duration (the duck fit is remembered but not applied). The seated/scripted flags are **not** changed, so the body returns to exactly the state it had before the gesture. This is needed because two clips are seated and several are leg-heavy; leaving `Sit` alone would oversubscribe the blend, and keeping IK on would pin the feet and distort them.
5. Add a `?gestures=1` hook in `src/main.ts`: `KeyZ` cycles through `GESTURE_ORDER` on the player. (`G` greets and `X` skips a life offer, so neither is free.) This is the only new control and exists for visual verification. It works in **normal play only**: `?view=` disables input (`main.ts:314`) and skips `body.update(dt)` (`main.ts:600-641`), so fixed views stay screenshot-only and are not used to exercise gestures.
6. Extend `tests/character.test.ts` with pure tests for `GESTURE_ORDER`, one-shot sequencing, the weight/IK suspension while active, and that a gesture cannot be replayed before it finishes — including when the body is seated or in a vehicle.

## Stage B — Mixamo avatars (built)

Four skinned character FBXs (`Ch01_nonPBR`, `Ch08_nonPBR`, `Ch26_nonPBR`, `character`/Ch41) arrived during Stage A; the originally named five did not. You said to continue with the characters already downloaded, so Stage B proceeded with those four after Stage A was reviewed. No Rocketbox body was replaced.

1. Copies of the four FBXs live in `tools/mixamo/characters/in/`; Downloads originals stay untouched.
2. `tools/mixamo/build_avatar.py` imports each character, applies the importer's 0.01 scale and +90° X rotation into the armature data (the exported glTF root must be identity or the skinned mesh lies down and shrinks), renames `mixamorig:*` bones to Rocketbox `Bip01*` names, retargets the five `build/anims-v2/*.max.fbx` core clips onto that rig, bakes NLA tracks named `Idle`, `Walk`, `Run`, `Sprint`, `Sit`, and exports `public/models/mixamo_ch01.glb`, `mixamo_ch08.glb`, `mixamo_ch26.glb`, `mixamo_ch41.glb`. There is no runtime retargeting.
3. Meshes are decimated to ~8k triangles and textures to 512px; parts sharing a material are joined. Material names ending `_body`, `_head`, `_opacity` become `_cloth`, `_face`, `_alpha` so `outfits.dress()` preserves Mixamo's own skin and clothes.
4. Those four URLs are **appended** to `CROWD_MODELS` in `src/crowdView.ts` (indices 15–18), with `who:` descriptions and the bake-report `STRIDE` passed explicitly. No crowd indices, cast data or other crowd fields change; existing Rocketbox entries remain.
5. The avatars are crowd-only in this stage: no player or remote-player bodies change.

## Verification

1. Baseline captured before any edit: `npm test` **363/363 pass**, `npm run typecheck` clean, `npm run build` clean, plus the existing in-app-browser screenshots at the fixed `?view=` cameras. No game code is written before this passes.
2. After Stage A: rerun all three commands; open normal play at `?gestures=1` (no `?view=`), press `Z` through all eleven clips, and confirm the player returns to walking or sitting afterwards. Fixed `?view=` cameras remain the before/after screenshot control and are not used to exercise input.
3. After Stage B: rerun all three commands and confirm the four appended bodies appear in the crowd, stand upright at human height, wear their own textures, and animate (`Idle`/`Walk`/`Sit` actions and moving bones checked in `?debug&noaudio&seed=42`; no console errors).
4. Performance gate, reused from the visual-realism spec: **≤ +6 draw calls, ≤ +35% triangles, ≤ +25 MB heap** against the baseline in the primary view. No added draw calls while no gesture is playing. HUD FPS in automation is not trusted (covered-window throttle); use draw calls, triangles and heap. With the same seed and the same six visible bodies swapped only by model, the primary view measured **+1 draw call, +4,400 triangles (+0.66%), +1.7 MB JS heap** and +10 textures.

## Deferred

- Ghanaian print/wax textures for Mixamo avatars via the Rocketbox texture pipeline.
- Wiring gestures into story beats, emotes or NPC states.
- Any clip downloaded after this design: append to `GESTURE_ORDER` and rebuild `mixamo-extra.glb`.

## Left to the builder's judgement

- Exact crossfade time and whether `SitPose` is kept as a static pose or dropped if it looks like a freeze.
- Whether all eight clips share one animation GLB or are split into two bundles if load time proves noticeable.
- The precise bone-name alias table, settled against the actual imported Mixamo and Rocketbox armatures in Blender.
