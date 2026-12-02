# Higher-detail hero assets — short design (2026-11-30)

## Intent and why

The user wants a few important objects to look better by giving them more triangles. They approved raising **both** the fixed-view performance gate and the relevant per-model caps by a modest amount, and chose the hero-assets option: spend the extra geometry only on things seen up close or driven, not on background clutter.

## Goals

- Raise the fixed-view triangle guardrail from **+25% to +35%** of a freshly captured baseline in `?view=street` and `?view=junction` (seed 42). Keep the **+6 draw calls** and **+25 MB JS heap** gates unchanged.
- Raise per-model caps: downloaded avatars **8k → 12k**, XDiavel **20k → 28k**, R8 **65k → 75k**, GT500 **90k → 105k**. Leave the bus cap at **80k** (its GLB is 46,214, so it already has headroom). Measured GLB counts after the rebuilds: Samanta **10,999**, Indian suit **11,988**, bike **26,256**, R8 **67,420**, GT500 **99,791**.
- Rebuild those GLBs with gentler decimation so actual counts move into the new headroom, while keeping rigs, clips, node names, embedded atlases, one material per family, front `+z`, ground `y = 0`, sizes and placements intact.
- Report measured before/after draw calls, triangles and heap; compare screenshots so the change is judged by eye as well as by numbers.

## Non-goals

- No changes to trees, props, 27–28 static decor, 29-Nov decor, procedural buildings, road or ground.
- No new draw calls, textures, external URIs, colliders, seats or gameplay behaviour.
- No separate lighting/material overhaul. The older visual-realism spec found those, not polygon count, were the main cause of the flat look; that remains true and is out of scope here.

## Anti-goals

- Filling the new caps blindly. They are ceilings, not targets.
- Spending triangles on objects nobody looks at, or breaking the low-end Intel HD 520 target.
- Letting docs keep quoting the old +25% gate after it changes.

## Constraints

- Tests enforce every cap and the asset structure, so a cap change is only safe when paired with a rebuilt GLB that still passes its tests.
- The working tree has uncommitted asset work, so the old 271,277-triangle baseline is stale. A fresh same-session baseline must be captured before editing.
- Converters need Blender 5.1 and the existing local source downloads; outputs must stay small, plain GLBs with embedded buffers/images.
- Several specs and plans restate `+25% triangles`; those that still describe the active gate must be updated so they do not contradict the new number.

## Approaches considered

1. **Hero assets only (chosen).** Raise the overall gate to +35% and only the four caps above. Rebuild avatars, bike, R8 and GT500; leave the bus at its current cap and leave decor alone. Bounded cost, targets what the player sees and drives, fits the new envelope.
2. **Scene-wide bump.** Raise every per-family cap ~25% and rebuild whatever looks coarse. Broader, more converter work and memory, risks spending triangles on background clutter. Rejected.
3. **Shape without more triangles.** Keep gate and caps; improve normals/materials/leaf shading instead. Cheapest and matches the older diagnosis, but ignores the explicit "more triangles" request. Rejected.

## How, as decided

- `tools/build_27_28_avatars.py`: raise `TARGET_TRIS` from 8000 to 12000 and the unrigged/scan body's explicit 7000 target to roughly 11000, then rebuild both downloaded avatars.
- `tools/build_ducati_glb.py`: raise the four `BUDGET` entries so their sum is about 28000, then rebuild the bike.
- `tools/build_vehicle_glbs.py`: raise the per-part budgets in the R8 and GT500 `PLAN` entries by about 25%, then rebuild those two cars. Keep the bus converter unchanged.
- Update `tests/downloadedAvatars.test.ts`, `tests/bikeAssets.test.ts`, `tests/vehicleAssets.test.ts`, `src/scene/bikeSpec.ts`, `src/scene/vehicleSpecs.ts` and `docs/assets.md` to the new caps/measured counts.
- Update the active specs/plans that state the +25% triangle gate.
- Before edits: capture fresh `?view=street` and `?view=junction` draw calls, triangles and heap. After edits: rerun the focused tests and recapture the same views; report actual deltas and whether the +35% / +6 calls / +25 MB envelope held.

## Left to the builder

- Exact per-part decimation ratios, chosen from converter logs rather than guessed in advance.
- Whether each rebuilt asset visibly improves; if an asset gains triangles without a visible gain, stop spending there.
- Final measured counts and the exact list of docs whose gate wording changed. Leave everything uncommitted and unpushed.
