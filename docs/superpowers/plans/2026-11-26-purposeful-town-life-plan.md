# Ho Life — purposeful town life and crowd pose fixes, implementation plan

Plan for `docs/superpowers/specs/2026-11-26-purposeful-town-life-and-crowd-pose-design.md`. Executed inline unless the owner says otherwise.

The `superpowers:writing-plans` skill is not installed in this session, so this plan follows the repo's existing plan format manually. RED→GREEN is followed by hand and recorded in the ledger.

## Global constraints

- The working tree has many pre-existing modifications. Touch only files named in this plan; never revert or commit the owner's other work.
- Do not change `CROWD_MODELS` order/indices, `public/models/*.glb`, keke seats/colliders, fares, wallet, clocks, guard alert pose, daily role windows, or the downloaded-car work.
- Baseline from the last verification: `npm test` **537 pass / 3 fail** (all peer-only: `OCTAGON is not defined`, two seat stand-spot assertions), `npm run typecheck` clean, `npm run build` clean, `git diff --check` clean. Success means **no new failures**, not 540/540.
- Performance gate: capture fresh `?view=street` and `?view=junction` draw calls / triangles / JS heap in Task 1, and compare after implementation. Limit: **+6 draw calls, +25% triangles, +25 MB heap** in the same fixed view. Report any miss honestly; the tree already contains peer and car deltas.
- Keep pure rules in `routine.ts`; no three.js or DOM there.

## Task 1 — ledger and fresh baseline

1. Create `.superpowers/sdd/2026-11-26-purposeful-town-life/progress.md` with the design path, baseline results, known peer failures, task checklist, and the chosen approach (A, remove sling bar / keep ball).
2. Launch the fixed views and record draw calls, triangles and heap for `?view=street` and `?view=junction` with `seed=42`, plus normal-play snapshots at `?time=12:30&timerate=0` for walkers/shops/footballers.
3. No product file is edited until this is written.

Interfaces: the ledger is the record for every later task; no code depends on it.

## Task 2 — pure student destinations

**Files:** `src/routine.ts`, `tests/routine.test.ts`

1. RED: tests that `rosterFor(9, ...).places.student` is `gate`, `rosterFor(13, ...).places.student` is `lunch`, `rosterFor(18, ...).places.student` is `home`, and `rosterFor(19.5, ...).places.student` is `jcr`, while night/dawn/hand-over remain `home`. Existing count assertions stay unchanged.
2. GREEN: set `places.student` in the day and evening branches of `rosterFor()`. Day uses the existing lunch window; evening uses the existing `ROUTINE.windows.jcr` window. No count, window or seed change.
3. Run `node --disable-warning=ExperimentalWarning --test tests/routine.test.ts`, then typecheck.

Interfaces: `Roster.places.student` is consumed by Task 5.

## Task 3 — shop posts and open-shutter geometry

**Files:** `src/scene/shops.ts`, `tests/approach.test.ts`, `tests/street.test.ts`

1. RED: tests that `SHOP_POSTS` is exported, has a small spread-out list of points inside the shop strip and on the walkway side, and that the fruit stall point is present. Existing "shops behind the walkway" and "walkway is clear" tests must stay green.
2. GREEN in `shops.ts`:
   - Derive `SHOP_POSTS` from the same `seeded(314)` loop with the same `front`/`cz` maths as `buildShops()`; pick a deterministic subset (every few shops) as open.
   - For open shops, replace the full-height shutter in the existing `doorways` batch with a rolled-up band and dark reveal; add a small counter box to the existing `facadeDetail` batch. Do not create a new mesh/material/draw call.
   - Export each post as `{ x, z, kind: 'shop' | 'stall' }`. Keep `shops.userData.fronts` unchanged.
3. Run the focused tests, then typecheck.

Interfaces: `SHOP_POSTS` is consumed by Task 5. Geometry changes are visual only; no new seats.

## Task 4 — pose and gesture fixes

**Files:** `src/character.ts`, `src/crowdView.ts`, `tests/character.test.ts`, new `tests/crowdView.test.ts` if importable in Node

1. RED: add a focused `CharacterBody` test that `resync()` updates `last`/`lastHeading` from a moved root while preserving active gesture, speed and foot plants; and a `crowdView` test that re-entry calls `resync()` rather than `settleNow()` and that a replacement gesture uses the fade path. If `crowdView` cannot be imported in Node, record that and prove the path in the Task 7 browser check instead.
2. GREEN in `character.ts`: add `resync()` beside `settleNow()` that copies `last`/`lastHeading`, sets `waist.fresh`, and leaves gesture, move, speed, `sit` and plants untouched.
3. GREEN in `crowdView.ts`: keep `settleNow()` only when a body is first put on a fresh slot; on re-entry after `!show`, call `resync()`. Add a small pending-gesture field to the slot so a replacement fades the old clip (`stopGesture(GESTURE_FADE)`) and retries `playGesture()` after the fade; if no clip exists, leave the current pose alone.
4. Run focused tests, then typecheck.

Interfaces: `resync()` is used only here; no crowd state shape changes.

## Task 5 — purposeful walkers and shopkeepers in the adapter

**Files:** `src/routineGame.ts`, `tests/routineGame.test.ts`

1. RED: tests that a free student with no goal receives a mapped destination from `roster.places.student`, gets a second errand after the dwell, held/fare/routed agents are never redirected, open-shop posts prefer a female body and are pruned/restored by distance, and the fruit stall may use a male body. Keep all existing routineGame assertions green.
2. GREEN in `routineGame.ts`:
   - Add `townPlace(place, roster)` mapping `Place` to existing `PLACES`, a staff-car `lunch` spot, or a fare stop. Add `townspeopleAt(roster)` to `update()` after role posts: for `free('student')` bodies with no `goal`/`route`, `sendTo()` the mapped point; a `Map<id, nextTime>` adds the short dwell before a second errand.
   - Import `SHOP_POSTS` and add `shopkeepersAt(h)` to `update()`. During shop hours, first claim a free female student for each post; otherwise create a held post with a female-biased pool from `models('student')` + `models('staff')` filtered by `isFemaleModel`. The fruit stall may use the male pool. Use stable `fixed: true` keys so existing `prune()` handles distance.
3. Run `node --disable-warning=ExperimentalWarning --test tests/routineGame.test.ts tests/routine.test.ts tests/crowd.test.ts`, then typecheck.

Interfaces: no new crowd APIs; only existing `free()`, `claim()`, `post()`, `crowd.sendTo()` and `crowd.perform()`.

## Task 6 — remove footballer stick

**Files:** `src/crowdView.ts`, `tests/routineGame.test.ts`

1. RED: a test or source-level assertion that no footballer-only sling geometry/material remains and that the ball prop does. Update the stale "ball and a sling" test comment; keep its `kit === true` assertion.
2. GREEN: delete `SLING_GEO` and `SLING_MAT`, stop adding the sling to `props`, keep `BALL_GEO` and the ball mesh, and update the prop-group comment. The existing visibility condition stays.
3. Run the focused tests, then typecheck.

Interfaces: no role/kit behaviour change besides the removed bar.

## Task 7 — full verification and report

1. Focused suite: `node --disable-warning=ExperimentalWarning --test tests/routine.test.ts tests/routineGame.test.ts tests/crowd.test.ts tests/character.test.ts tests/approach.test.ts tests/street.test.ts tests/vehiclePlacements.test.ts`.
2. `npm test`; `npm run typecheck`; `npm run build`; `git diff --check`.
3. Browser proof with `?debug&seed=42&time=12:30&timerate=0`: inspect `window.holife.crowd.agents` for goals on free students, female bodies at shop posts, no sling in the footballer prop group, and no pose snap when stepping across the draw range. Capture screenshots.
4. Recapture fixed-view perf numbers and compare with Task 1 against +6 calls / +25% tris / +25 MB.
5. Update the ledger with final results, any remaining pop, peer-only failures, and perf misses. No commits.

## What is left to the builder

Execute Tasks 1–7 in order, stop if a new failure appears, and report the final diff, browser proof, and perf table. Do not commit and do not revert peer work.
