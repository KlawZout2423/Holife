# Plan — Crowd/keke visibility, obstacle sense, guard-only pose

Spec: `docs/superpowers/specs/2026-11-26-crowd-keke-visibility-avoidance-and-guard-pose-design.md`  
Base: `684ac7a7b61e830cb62d3da707c6f92f28175680`  
Mode: inline execution on the shared tree, no commits, no worktree.

## Global constraints

- Preserve every uncommitted peer change; edit only the named hunks.
- No dependency, no new asset, no `CROWD_MODELS` index changes.
- RED → GREEN for every task; focused suite, typecheck, build, diff-check at the end.
- The in-app browser/task-done scripts need bash/WSL, which this host lacks; use manual logs and ledger lines.

## Pre-flight shared interfaces

- Task 1 and Task 2 both edit `CrowdView.update`. Ruling: Task 1 lands first; Task 2 then changes only the visibility expression, keeping one `show` decision with a boarded-carrier fallback.
- Task 3 adds obstacle input consumed in `routineGame.plan`; Task 4 also edits `routineGame.ts`. Ruling: sequential; Task 3 lands before the guard-pose hook.
- No other shared interfaces.

## Task 1 — Align population with the draw range

1. Add tests in `tests/crowd.test.ts` and `tests/crowdView.test.ts` (or existing view test) that fail on the current 85/100 ranges and on `ANIMATE_FAR < DRAW_FAR`.
2. Change `CROWD.spawnFar` 85 → 70, `CROWD.despawn` 100 → 80 in `src/crowd.ts`.
3. Export `DRAW_FAR`, set `ANIMATE_FAR = DRAW_FAR` in `src/crowdView.ts`.
4. Expected: new tests pass; existing crowd/view tests unchanged.

## Task 2 — Keep and draw keke riders

1. Add failing tests: failed driver boarding keeps one held rider and retries without duplication; a boarded rider's cull target is its carrier.
2. In `src/routineGame.ts`, do not forget a driver post when `boardSeat` fails; leave the held waiter for the next frame's `owned()` retry.
3. In `src/crowdView.ts`, add an exported pure `cullTarget(a)` helper and use it in `update()` so a boarded rider is culled by its keke.
4. Expected: new tests pass; existing keke/crowd tests unchanged.

## Task 3 — AI keke obstacle look-ahead

1. Add `obstacles: readonly Rect[]` to `KekeAIInput`, default `[]` in tests, and add failing tests: clear road unchanged, wall ahead steers aside and eases off.
2. Implement a pure corridor check in `src/kekeAI.ts` that biases steering toward the side with more clearance and reduces throttle when a solid box is close ahead.
3. Pass `world.colliders` from `src/routineGame.ts` into `kekeStep`.
4. Expected: new tests pass; seeded determinism and fare tests unchanged.

## Task 4 — Pose ownership

1. Add failing tests: ordinary `taunt`/`box` reactions absent; a close guard gets a cooldowned `Taunt` pose and an ordinary nearby walker does not.
2. Remove `taunt`/`box` from `CROWD_REACTIONS` in `src/bodyEmotes.ts`.
3. Add a guard-only close-approach alert in `src/routineGame.ts`, using `crowd.perform` with `GESTURE_SECONDS.Taunt`, only for standing guards, with a per-guard cooldown.
4. Expected: new tests pass; emote/player behaviour unchanged.

## Final gate

Focused suite (all daily-role tests + `bodyEmotes.test.ts`), `npm run typecheck`, `npm run build`, `git diff --check`, fresh-context whole-diff review, then final report with rulings and any peer-only failures.
