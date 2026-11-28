# Ho Life — daily routines and NPC roles, implementation plan

Plan for `docs/superpowers/specs/2026-11-25-daily-routines-and-roles-design.md`. Executed inline unless the owner says otherwise.

The `superpowers:writing-plans` skill is not installed in this session, so this plan follows the repo's existing plan format manually. The `test-driven-development` sub-skill is also absent; RED→GREEN is followed by hand and recorded in the ledger.

## Global constraints

- The working tree has many pre-existing modifications. Touch only files named in this plan; never revert or commit the owner's other work.
- Do not change `CROWD_MODELS` order, the four Mixamo indices 15–18, `public/models/*.glb`, `keke.glb`, `buildCars`, `CarSpot`, `cast.ts` stories or the player's controls.
- Baseline captured before any edit: `npm run typecheck` clean, `npm run build` clean, `npm test` **404 pass / 5 fail**. The five failures are all in `tests/jump.test.ts` (`triggerJump is not a function` and one fall-height assertion) and are pre-existing. Success means **no new failures**, not 409/409.
- Follow the old plan pattern: write a failing test first where a pure test is possible, then implement, then run `npm test`, `npm run typecheck`, `npm run build`.
- Performance guardrail from the design: at most **+6 draw calls, +25% triangles, +25 MB JS heap** in the primary view. Fixed `?view=` cameras disable the crowd, so capture both the fixed comparator and normal-play role screenshots.
- Keep role logic pure and browser wiring separate: `routine.ts` and `kekeAI.ts` must stay importable in Node tests with no three.js or DOM.

## Task 1 — ledger and baseline record

1. Create `.superpowers/sdd/2026-11-25-daily-roles/progress.md` with the design path, baseline results, the five known jump failures, and a task checklist.
2. Record draw calls, triangles and JS heap from `?view=street` and `?view=junction`, plus normal-play screenshots at `?time=09:33&timerate=0` for the same street positions. These are the before images.
3. No product file is edited until this is written.

Interfaces: the ledger is the record for every later task; no code depends on it.

## Task 2 — pure routine rules

**Files:** `src/routine.ts` (new), `tests/routine.test.ts` (new)

1. RED: tests for the `Role` union, `inWindow` behaviour at boundary hours, night 22:00–06:00, dawn 05:30–07:30, day 07:00–17:00, evening 17:00–22:00, exact walker/seated counts from the design table, no footballers/staff/riders at night, deterministic output for same hour and seed, and counts never exceeding 22 walkers or 10 seated.
2. GREEN:
   - `export type Role = 'student' | 'footballer' | 'staff' | 'guard' | 'keke-rider'`.
   - `export const ROUTINE` with the windows and destination keys (`home`, `pitch`, `office`, `lunch`, `gate`, `patrol`, `guard-room`, `jcr`, `stop`).
   - `rosterFor(hour: number, near: { x: number; z: number }): Roster` returning `{ walkers: Record<Role, number>, seated: Record<Role, number>, places: Partial<Record<Role, string>> }`. Cap totals at 22/10. Guard targets are 2 walkers + 1 seated; keke-rider targets are 2 seated from 06:00–22:00 and 0 at night.
   - A tiny deterministic jitter helper is allowed inside `rosterFor`, but the fixed windows are not jittered.
3. Run `npm test`, `npm run typecheck`, `npm run build`.

Interfaces: `Role`, `ROUTINE` and `rosterFor` are consumed by Tasks 4 and 7. No three.js import.

## Task 3 — pure AI keke controller

**Files:** `src/kekeAI.ts` (new), `tests/kekeAI.test.ts` (new)

1. RED: tests for choosing the next stop from a list, following a simple road path, slowing to a stop, boarding/dropping through a fake rider interface, fare and tip credited to an NPC ledger, no negative earnings, engine on/off, no ride at night, and the same seed giving the same sequence.
2. GREEN:
   - `KekeAIState` per keke: `idle | toStop | boarding | carrying | dropping`.
   - `kekeStep(state, input, stops, riders, walletLedger, rand): { controls: DriveControls; engine: boolean; events: KekeEvent[] }`.
   - Do **not** import or instantiate `FareJob`. Reuse `farePrice`, `tipFor`, `FARES.pickupReach`, `FARES.dropReach` and the seating/rider interface, but keep a separate `npcWallets` map.
   - Night rule: the caller supplies `active: hour >= 6 && hour < 22`; when false, return parked controls with engine off.
3. Run all three checks.

Interfaces: `kekeStep` is called by `routineGame` in Task 7; its `controls` feed `KekeFleet.update` in Task 8.

## Task 4 — role plumbing in the crowd

**Files:** `src/crowd.ts`, `src/crowdView.ts`, `tests/crowd.test.ts`

1. RED: extend `tests/crowd.test.ts` for a new hour argument, role-filtered spawning, footballer model never assigned to a student role, role targets respected, held cast/fare agents never re-roled, and walking/seating still working.
2. GREEN in `crowd.ts`:
   - Add optional `role?: Role` to `Agent`; import `Role` and `rosterFor` from `routine.ts`.
   - Change `update(dt, focus, traffic, hours)`; pass hours to the new roster plan. Keep the old behaviour when `hours` is omitted so existing tests and callers stay alive.
   - `spawnWalker` takes a role filter and picks models allowed for that role. General walker spawns use the student pool unless the roster asks for another role.
   - `fillSeats` reserves seats for role targets (guard room, keke driver seats) before generic sitters; held agents continue to win.
   - Add `allowedModels(role)` helper, exported for tests, using `CrowdModel.role` annotations.
3. GREEN in `crowdView.ts`:
   - Add `role?: Role` to `CrowdModel` and annotate existing entries in place. Guard pool: index 15. Rider pool: index 1. Footballer pool: index 11. Students: the casual/student entries. Staff: 13–15. No reorder, no append.
   - When an agent has `role === 'footballer'`, attach one cheap ball prop and gear sling to its body; hide them otherwise. No new animation rig.
4. Run all three checks.

Interfaces: `Crowd.update` gains an optional fourth argument; `allowedModels` is used by Task 7.

## Task 5 — guard room in the gate

**Files:** `src/scene/gate.ts`, `tests/world.test.ts` (or a new `tests/gate.test.ts`)

1. RED: a test that the chosen guard house has a walkable doorway, a chair seat inside, `world.indoors()` reports the room, and the campus wall is still closed except at the four gates.
2. GREEN:
   - Cut a 1 m doorway on the courtyard side of one guard house in `buildGates`; keep the body colliders split so the doorway is passable and the rest solid.
   - Add a desk and one chair with `withSeats`, and `userData.indoors` with floor/ceiling for the room outline.
   - Mark the chair's role as `guard-room` through its position; no new seat type is needed.
3. Run all three checks. The existing gate-opening and wall tests must stay green.

Interfaces: the chair is discovered from `world.seats` by Task 7.

## Task 6 — staff cars

**Files:** `src/scene/staffCars.ts` (new), `src/scene/cars.ts` only if a read-only export is needed, `tests/staffCars.test.ts` (new if a pure helper is exposed)

1. RED: tests for two cars with distinct office/lunch stops, a path that stays on roads, no movement before office hours, and a stable `Mover` shape for the crowd traffic list.
2. GREEN:
   - Build two saloon cars from `carParts('saloon')` as individual groups, not through `buildCars`, so their transforms can change without touching parked-car instancing.
   - Add a `StaffCars` class with `spots`, `motions`, `update(dt, hours)`, and a `movers()` view matching `crowd` traffic.
   - Use `nearestNode`/`findPath` from `crowd.ts` over the same walk graph; cars follow road nodes, not straight lines. When a car reaches lunch it waits until the return window, then goes back.
   - No player control, no drivable interior, no new solid rings.
3. Run all three checks.

Interfaces: `movers()` is merged into the traffic list in Task 8; `routineGame` reads `position` and `state` to place staff bodies.

## Task 7 — world adapter for roles

**Files:** `src/routineGame.ts` (new)

1. No new pure test at first; this is browser wiring. Verify by screenshot and by reading the diff. Add a pure helper test only if a rule grows beyond one line.
2. `createRoutineGame(opts: { crowd, world, fares, kekes, staffCars, seed? })` returns `plan(hours, me)` and `update(dt, hours, me)`.
3. `plan(hours, me)`:
   - asks `rosterFor` for targets;
   - computes which held role agents must be dismissed (post >110 m from `me` or window ended);
   - asks `kekeStep` for each AI keke's controls and engine state;
   - asks `StaffCars` for this frame's moves.
4. `update(dt, hours, me)`:
   - guards: one standing at gate, one patrolling gate↔pedestrian openings, one seated in the guard-room chair; rotate every 2 game-hours;
   - footballers: dawn home→pitch with ball, drills/shuttle runs, 07:30 dismiss kit and spawn casual student body for lectures, 13:30 footballer again, 18:30 casual for JCR/home;
   - staff: office seats by day, dismiss into staff car at 12:30 and 17:00, place at lunch/home on arrival;
   - riders: hold driver seats in the two AI kekes and let `kekeAI` own their trips;
   - never dismiss or re-role agents held by cast, fares or robbery.
5. Run all three checks.

Interfaces: consumes Tasks 2, 3, 4, 5 and 6. Provides controls and role agents to Task 8.

## Task 8 — main wiring

**Files:** `src/main.ts`

1. Instantiate `StaffCars` and `routineGame` after `crowd`, `fares`, `cast` and `kekes` exist. Keep `?view=` and `?nocrowd` behaviour unchanged: no routine adapter when there is no crowd.
2. In the frame, in this order:
   1. `const plan = routineGame.plan(clock.hours, player.position)`;
   2. `crowd.update(dt, player.position, [...kekeMovers, ...staffCarMovers], clock.hours)`;
   3. `driveKekes(dt, ...)` uses player controls for `kekes.driven` and plan controls for AI kekes; extend `KekeFleet.update`/`drive` only as needed for multiple engines, without changing the driven keke's authority;
   4. `staffCars.update(dt, clock.hours)`;
   5. `routineGame.update(dt, clock.hours, player.position)`;
   6. `crowdView.update(...)` as now.
3. Keep `clock.hours` passed to life/trade/robbery as before. Do not add a new key or UI.
4. Run all three checks.

Interfaces: this is the only frame-order change; Tasks 2–7 stay independent of `main.ts`.

## Task 9 — verification, screenshots and review

1. Re-run `npm test`, `npm run typecheck`, `npm run build`. Only the five known jump failures may remain.
2. In normal play with `?time=&timerate=0`, capture **05:45**, **12:30**, **18:00**, **23:00** at the street positions. A person must look for: footballers jogging to the pitch with balls at dawn and absent at night; students dominating by day; three guards at gate/patrol/room; a staff car going to lunch; AI kekes stopping and carrying people.
3. Capture fixed `?view=street` and `?view=junction` again and compare draw calls, triangles and heap with the Task 1 baseline. Stay inside +6 / +25% / +25 MB, or report the miss.
4. Run `?autowalk` once: no new collision, stuck point or crowd pop-in.
5. Fresh-context review of the whole diff. Fix Critical/Important findings with a failing test first where possible; ledger any ruling.
6. Record the final result and any deferred polish in `.superpowers/sdd/2026-11-25-daily-roles/progress.md`.

## Ledger

Progress is recorded at `.superpowers/sdd/2026-11-25-daily-roles/progress.md`. Each task is marked with the command results and screenshot paths before the next task starts.
