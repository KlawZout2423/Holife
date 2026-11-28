# Ho Life — collision-slide animation resync

## Problem

`CharacterBody.update()` reads every root displacement as locomotion. Collision push-out and sudden corrections move the root faster than any walk/jog/sprint could, so one frame is mistaken for a dash: speed, foot phase and foot planting jump and the animation visibly slips.

Re-entry from culling is already handled in `crowdView.ts` with `CharacterBody.resync()`; that path stays unchanged.

## Chosen approach

Add a guard inside `CharacterBody.update()`: before smoothing travel, if the root moved farther in one frame than the fastest gait could plausibly cover, call `resync()` for that frame and treat the movement as zero for locomotion purposes.

- Uses the existing `resync()` semantics: refresh `last`, `lastHeading` and waist bookkeeping; keep pose, gesture, move, speed, `sit` and foot plants.
- No change to `moveWithCollision()`, `player.ts`, `crowd.ts`, `crowdView.ts` or the public API.
- Threshold is a small multiple of `GAIT_SPEED.sprint`, so ordinary walking, jogging, sprinting, carrier movement and wall sliding are left alone.
- Covers both the player and crowd bodies because both animate through `CharacterBody`.

## Tests

RED first in `tests/character.test.ts`:

1. A normal fast-but-possible step still feeds locomotion.
2. An impossible one-frame root jump refreshes root bookkeeping, preserves the active gesture/speed/plants, and does not spike locomotion speed.

Then GREEN in `src/character.ts`.

## Verification

- Focused: `node --disable-warning=ExperimentalWarning --test tests/character.test.ts tests/crowdView.test.ts`
- Full: `npm test`
- `npm run typecheck`
- `npm run build`
- `git diff --check` on changed files
- Browser gameplay check by the owner after the patch; no new debug hooks.
