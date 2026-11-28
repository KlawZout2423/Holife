# Purposeful town life, open shops, and crowd pose fixes

Date: 2026-11-26  
Status: proposed — awaiting approval  
Approach: **A, targeted hooks** (user picked this on 2026-11-26)  
Football prop: **remove the rigid sling bar, keep the ball** (user picked this on 2026-11-26)

## Intent and why

The player reported that townspeople look like they glitch, walk with no purpose, the shops are empty, and footballers look like they have a stick stabbed through them. Investigation found four separate causes: generic walkers pick random road links at every junction and ignore the roster's destinations; shopfronts are only geometry and signs; a rigid navy box is drawn across footballers' chests from the root group while the body animates underneath; and bodies returning from being hidden are forcibly reset to an idle pose. The fix should make local town life read as purposeful until real multiplayer players join, without a visual rebuild or new assets.

## Goals

1. Ordinary students visibly head to real places and resume a new errand after a short dwell, instead of choosing a random next road at every junction.
2. A few shopfronts read as open and are staffed mostly by women, using existing bodies and existing post/seat APIs.
3. Footballers no longer have the rigid bar; they keep only the ball at the foot.
4. A body reappearing after frustum/distance hiding resumes its locomotion pose instead of snapping to idle, and replacement gestures fade instead of hard-cutting.

## Non-goals

- No new models, animations, dependencies, opacity/fade materials, or runtime loaders.
- No change to `CROWD_MODELS` order or indices, keke seats/colliders, fares, wallet, clocks, guard alert pose, or the downloaded-car work.
- No network protocol change. Real players remain authoritative when they join; this design only makes the local NPC filler purposeful now.
- No full daily scheduler for every role; named cast, guards, staff and footballers keep their existing routines.

## Constraints

- TypeScript + three.js only; no `package.json` change.
- Shared tree on `main` with large uncommitted peer diffs in `src/crowd.ts`, `src/crowdView.ts`, `src/character.ts`, `src/outfits.ts` and `src/scene/shops.ts`: edit only the specific hunks needed; never revert, overwrite, or commit peer work.
- Performance gate: no new draw calls from the shop change (boxes join existing batches) and no net extra bodies where a free female student can be claimed. New held posts are distance-pruned by the existing `POST_FAR`/`POST_NEAR` logic.
- Keep the fixed `?view=` comparator behaviour unchanged wherever possible.

## Approaches considered

1. **A — targeted hooks (chosen).** Consume the roster's existing `places` from `routineGame.ts`, expose a few stand points from `shops.ts`, use the existing `sendTo()` / `claim()` / `post()` APIs, and make small view/pose fixes. Smallest change, testable, no new assets.
2. **B — scenery-first shops.** Rebuild shopfronts with open doors, counters and interiors before staffing them. Better visual payoff, but more geometry and test churn in peer-edited files.
3. **C — full daily scheduler.** Add a new scheduler assigning every generic NPC a timed place and shop shift. Most complete, but the biggest change and the highest risk of colliding with peer work.

## Chosen design

### 1. Purposeful generic walkers

- In `src/routine.ts`, give `places.student` a value for the windows that currently leave it unset: day (`lunch` during the lunch window, otherwise `gate`) and evening (`jcr` after 18:30, otherwise `home`). Night, dawn and hand-over keep `home`.
- In `src/routineGame.ts`, add a `townspeopleAt(roster)` step to `update()` after the role-specific posts. For each `free('student')` body with no `goal` and no `route`, map `roster.places.student` to an existing point (`PLACES`, a staff-car `lunch` spot, or a fare stop) and call `crowd.sendTo()`. A small `Map<agent id, next-allowed-time>` gives a short dwell after arrival; when `goal` and `route` are both clear again, assign the next errand.
- Agents stay unheld, so fares, emotes and the existing random-walk fallback still work. Only the destination choice changes: no more random onward link as the default behaviour.

### 2. Open shops staffed mostly by women

- In `src/scene/shops.ts`, derive a deterministic `SHOP_POSTS` list from the same `seeded(314)` walk that builds the strip. Mark a small, spread-out subset of shops as open. For those, replace the full-height shutter in the existing `doorways` batch with a rolled-up band plus a dark reveal and a simple counter, all appended to the existing boxes/material so draw calls do not rise. Each open shop and the roadside fruit stall exposes one standing point just behind the awning line.
- In `src/routineGame.ts`, add `shopkeepersAt(h)`. During shop hours it fills those points with held posts. It first claims a free female student where one exists; only if none is free does it create a post with a female-biased pool built from `models('student')` plus `models('staff')` filtered by `isFemaleModel`. The fruit stall may use a male body, so the resulting cast is mostly women rather than uniformly women.
- Post keys are stable and `fixed: true`, so the existing `prune()` releases them when the player goes away and re-creates them on return. No `CROWD_MODELS` change.

### 3. Footballer stick

- In `src/crowdView.ts`, delete `SLING_GEO` and `SLING_MAT` and stop adding the sling to `props`. Keep `BALL_GEO`, the ball mesh, and the existing `a.role === 'footballer' && a.kit !== false` visibility condition, so roster footballers still carry only a ball at the foot.
- Update the comment above the prop group and the comment in `tests/routineGame.test.ts` that still says "ball and a sling". The assertion itself stays.

### 4. Pose/glitch fixes

- Add `CharacterBody.resync()` beside `settleNow()`: it refreshes `last`, `lastHeading` and the waist-fresh flag from the current root, but does **not** stop the gesture/move, zero speed, snap `sit`, or clear foot plants. This is a bookkeeping resync, not a pose reset.
- In `crowdView.update()`, keep `settleNow()` for a body being put on a newly created slot. On re-entry from being hidden, call `resync()` instead, then let the normal capped `CharacterBody.update()` continue the locomotion pose.
- For replacement gestures, replace the immediate `stopGesture(); playGesture()` pair with a pending gesture on the slot: fade the old clip with `stopGesture(GESTURE_FADE)` and retry `playGesture()` after the fade. If no clip is loaded or it still refuses, leave the current pose alone rather than consuming the signal with a hard cut.
- Leave the already-aligned spawn/draw ranges, carrier culling and async loading behaviour as they are; their re-entry/arrival pops are covered by `resync()` and the fresh-slot `settleNow()`.

## Files expected to change

- `src/routine.ts` — student destinations for day/evening; tests in `tests/routine.test.ts`.
- `src/routineGame.ts` — `townspeopleAt()` and `shopkeepersAt()` in `update()`; tests in `tests/routineGame.test.ts`.
- `src/scene/shops.ts` — `SHOP_POSTS` and open-shutter/counter boxes in existing batches; tests where shop geometry is asserted.
- `src/crowdView.ts` — remove the sling, use `resync()` on re-entry, pending faded gestures.
- `src/character.ts` — add `resync()`; a focused unit test for "resync keeps pose, updates bookkeeping".

## Verification

- RED → GREEN focused tests for: student place values, a free student receiving a non-random goal and a second goal after dwell, an open-shop post preferring a female body and being pruned/restored by distance, no sling geometry on a footballer body, `resync()` preserving gesture/speed while refreshing `last`, and a replacement gesture using the fade path.
- Focused suite: `node --disable-warning=ExperimentalWarning --test tests/routine.test.ts tests/routineGame.test.ts tests/crowd.test.ts tests/crowdView.test.ts tests/character.test.ts tests/assets.test.ts tests/street.test.ts` where those files exist.
- `npm run typecheck`, `npm run build`, `git diff --check`.
- Browser sanity with fixed `?time=&timerate=0&seed=42`: walkers have goals, open shops have attendants, footballers show ball only, and no pose snap is visible on crossing the draw edge.
- Full `npm test` may still show the known peer-only failures; report them separately. No commits.

## What is left to the builder

Implement the four changes above, keep the focused suite green, and report the final diff plus any remaining visual pop or peer-only failure. Do not commit and do not revert peer work.
