# Plan — car-exit gesture timing and 27/28 Nov avatar weights

Spec: `docs/superpowers/specs/2026-11-30-car-exit-gesture-and-avatar-weights-design.md`  
Execution: inline in the current uncommitted tree. No commit or push.

## Global constraints

- Preserve every peer-owned/unrelated uncommitted change and the bus camera fix.
- Do not reduce avatar triangle or texture quality; keep the current 8000-triangle and 512px caps.
- Original Downloads are read-only. Only shipped GLBs, tools, tests and docs change.
- No change to protected layout/approach/ground files or gameplay routes.
- Every task is RED before GREEN. Record deviations in the ledger.

## Interfaces

- Task 1 writes tests that consume `public/models/anim/mixamo-drive.glb` clip durations and `CharacterBody.playGesture` handoff; Task 2 produces that GLB and Task 3 changes that handoff.
- Task 1 writes weight-smoothness tests that consume the two avatar GLBs; Tasks 4 and 5 produce those GLBs.
- Ruling: Tasks 1–3 and 4–5 are independent except for the shared test suite; no other conflicts.

## Tasks

### Task 1 — RED tests for gesture handoff, timing and avatar weight smoothness
- Add duration assertions for `Entering Car` / `Exiting Car` that require them to fit the 1.1 s slide.
- Add a real `CharacterBody` test proving `Exiting Car` starts while a previous gesture is fading out.
- Add avatar smoothness checks: normalized weights, no unweighted vertices, and bounded neighbour weight jumps.
- Run the new tests and record the failures before any implementation.

### Task 2 — Blender retime of the car clips
- Extend `tools/mixamo/bake_vehicle_anims.py` with a retime/trim helper for `Entering Car` and `Exiting Car`; leave the other clips unchanged.
- Rebuild `public/models/anim/mixamo-drive.glb` from the existing cached FBXs and the existing player avatar; keep the same rig and no mesh export.
- Confirm the bundle is self-contained and the two durations are inside the slide budget.

### Task 3 — Code handoff so the exit gesture actually starts
- Change `src/player.ts` `getUp()` so a held or fading car clip cannot block `Exiting Car`.
- Keep the keke/bike no-car-clip behavior and the driver chase camera unchanged.
- Make the Task 1 gesture tests GREEN.

### Task 4 — Rebuild the shop attendant avatar with smooth weights
- Rebuild `mixamo_samanta.glb` from the original scan with a matched female Rocketbox donor and smoothed transferred weights.
- Keep <=8000 triangles, <=512px textures, Bip01 rig, five clips, feet at y=0.
- Make its Task 1 smoothness test GREEN.

### Task 5 — Rebuild the office worker avatar with repaired weights
- Rebuild `mixamo_indian_suit.glb` from the original skinned source, repairing only the distorted weight groups and preserving the original skin where sound.
- Keep <=8000 triangles, <=512px textures, Bip01 rig, five clips, feet at y=0.
- Make its Task 1 smoothness test GREEN.

### Task 6 — Docs, full verification and visual proof
- Update `docs/assets.md` and `tools/mixamo/README.md` for the new durations and avatar rebuilds.
- Run focused suites, full `npm test`, `npm run typecheck`, `npm run build`, `git diff --check`.
- Rebuild `dist`, open the preview, verify car driver/passenger exits and both avatars standing/walking/sitting; leave a view for the user.
- No commit or push.

## Review focus

- Does `Exiting Car` actually become the active action before the root is outside, including while `Driving` or `Entering Car` is fading?
- Do the retimed clips preserve first/last poses without adding translations or mesh data?
- Do the avatar rebuilds keep quality: same or better triangles/textures, no external URIs, normalized and smooth weights?
- Did any protected file or peer-owned change get touched?
