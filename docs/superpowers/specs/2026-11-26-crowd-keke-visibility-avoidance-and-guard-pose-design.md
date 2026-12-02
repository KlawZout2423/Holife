# Crowd/keke visibility, obstacle sense, and guard-only alert pose

Date: 2026-11-26  
Status: proposed — awaiting approval  
Approach: **A, narrow fix** (user picked this on 2026-11-26)

## Intent and why

The player reported four things while walking and driving: townspeople appear to glitch before showing up, keke riders are not seen, AI kekes run into obstacles, and ordinary people near the player strike an alert/shoot-looking pose that should belong only to the service/security men. The fix should make the world read as believable without a visual rebuild or new assets.

## Goals

1. No ordinary walker exists in the simulation while being visually absent, then pops into view.
2. AI keke drivers and passengers are visible when their keke is visible, and a failed boarding does not erase the rider.
3. AI kekes steer around solid obstacles early; collision physics remains the last resort, not the first contact.
4. The alert-looking pose is never played by ordinary students, staff or footballers; it belongs to guards on close approach.

## Non-goals

- No opacity/fade materials, new animations, weapons, or new models.
- No new dependency, no change to `CROWD_MODELS` order or indices, no new draw-call-heavy props.
- No change to the existing fare/wallet, clocks, or routine windows.
- No police/military, airport, shops, or other deferred requests from the earlier list.

## Anti-goals

- Do not make guards shoot, threaten, or attack the player. This is a posture/alert pose only.
- Do not remove player emotes: taunt and shadowbox still play on the player and remote players; only the NPC body reaction changes.
- Do not hide fixed duty posts at the gate, guard room, offices, or football stations just to avoid a pop.

## Constraints

- TypeScript + three.js only; no dependency changes.
- Shared tree on `main` with many uncommitted peer changes: edit only the specific hunks needed, never revert, overwrite peer work, or commit.
- Perf gate: no new geometries/materials; draw calls must not rise, triangles and heap must stay within the current +6 calls / +35% tris / +25 MB gate.
- Keep the existing no-`roster` path (`?view=`) unchanged in behaviour whenever possible; it is the perf comparator.

## Approaches considered

1. **A — narrow fix (chosen).** Align spawn/despawn with draw range, keep/retry keke boardings, add a pure obstacle look-ahead to the AI, and reassign the alert pose to guards. Small, testable, no new assets.
2. **B — visual polish.** Add per-body fade-in/out and build a dedicated guard animation. Smoother, but needs material clones, a new asset, more draw calls, and many more touched files.
3. **C — pose only.** Fix the wrong pose but leave the visibility and collision complaints. Rejected: it leaves most of the report unanswered.

## Chosen design

### 1. Population inside what is drawn

- In `src/crowd.ts`, reduce `CROWD.spawnFar` from 85 m to 70 m and `CROWD.despawn` from 100 m to 80 m. `DRAW_FAR` stays 75 m, `spawnNear` stays 45 m, `seatRange` stays 60 m.
- In `src/crowdView.ts`, set `ANIMATE_FAR` to `DRAW_FAR` so every drawn body animates every frame. This removes the every-other-frame pose stepping beyond 35 m without adding bodies.
- Keep the existing `settleNow()` on entry from being hidden. With the ranges aligned, it should be rare; it remains the recovery path for pooled/async-loaded bodies.
- Fixed role posts still appear at their stations; their number is small and they are part of the routine, not the generic spawn band.

### 2. Keke riders stay with their keke

- In `src/routineGame.ts`, when `crowd.boardSeat()` fails for an AI driver, keep the held waiting post and retry the next frame instead of calling `forget(a)`. `owned('keke-driver-i')` already returns the same body, so no duplicate is created.
- In `src/crowdView.ts`, cull a boarded rider by its carrier (the keke), not by a separate agent sphere. If the keke is in view, its driver and bench passengers are drawn too. No extra mesh is created; only the visibility decision changes.
- Existing passenger release/board-failure handling in `src/kekeAI.ts` stays as already fixed.

### 3. AI keke obstacle look-ahead

- Add `obstacles: readonly Rect[]` to `KekeAIInput` in `src/kekeAI.ts`; `src/routineGame.ts` passes `world.colliders` with each plan.
- Add a pure corridor check in `kekeAI.ts`: sample a short look-ahead ahead of the keke along its yaw, using existing nearby-box helpers where available. If a solid rectangle blocks the corridor, bias `steer` toward the side with more clearance and reduce throttle when the blockage is close. If nothing blocks, `controlsTo()` is unchanged.
- Keep `driving.ts` collision, scraping, and stop-for-people behaviour as the fallback. No raycaster, no three.js, no pathfinding graph in the AI.

### 4. Pose ownership

- In `src/bodyEmotes.ts`, remove `taunt` and `box` from `CROWD_REACTIONS`. Those emotes still play on the player/remote players and still show their bubbles; nearby ordinary townspeople simply do not copy them.
- In `src/routineGame.ts`, add a close-approach guard alert: when the player is within a short radius of a standing guard who is not already acting, call the existing `crowd.perform(guard, 'Taunt', ...)` facing the player, with a per-guard cooldown. Only `role === 'guard'` bodies qualify; seated room guards and boarded riders do not.
- Use the existing `Taunt` clip as the guard-only alert posture. No gun, no attack, no new asset.

## Files expected to change

- `src/crowd.ts` — spawn/despawn range values.
- `src/crowdView.ts` — animate range and boarded-rider culling.
- `src/kekeAI.ts` — obstacle input and look-ahead steering; tests in `tests/kekeAI.test.ts`.
- `src/routineGame.ts` — retry failed driver boarding, pass colliders, guard alert; tests in `tests/routineGame.test.ts`.
- `src/bodyEmotes.ts` — remove ordinary Taunt/Boxing reactions; tests in `tests/bodyEmotes.test.ts`.
- Possibly `src/main.ts` only if wiring absolutely requires it; prefer no change.

## Verification

- RED → GREEN focused tests for: spawn range, no invisible walker, failed boarding keeps/retries rider, boarded rider culling, straight road unchanged, wall ahead steers aside, ordinary taunt/box reactions absent, guard-only alert present with cooldown.
- Focused suite: `node --disable-warning=ExperimentalWarning --test tests/routine.test.ts tests/kekeAI.test.ts tests/crowd.test.ts tests/gate.test.ts tests/staffCars.test.ts tests/routineGame.test.ts tests/keke.test.ts tests/bodyEmotes.test.ts`.
- `npm run typecheck`, `npm run build`, `git diff --check`.
- Browser sanity at fixed time with `?time=&timerate=0&seed=42`, including the four earlier proof times; report any remaining fixed-post pop honestly.
- Full `npm test` may still show the known peer-only failures; report separately.

## What is left to the builder

Implement the four changes above, keep the focused suite green, and report the final diff plus any remaining visual pop or peer-only failure. No commits.
