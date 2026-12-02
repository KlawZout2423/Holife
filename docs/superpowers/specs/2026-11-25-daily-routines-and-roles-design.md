# Ho Life — daily routines and NPC roles, design

Date: 25 November 2026. Status: **draft, awaiting approval**. Chosen approach: **A — roles in the existing crowd/cast simulation**.

## Intent and why

Footballers must not wander the streets in kit at any hour. Students should be the people who move about campus; staff should be few and have recognisable working days; security men should stand at the gate, walk a short patrol and sit in the guard room; keke riders should actually drive round, pick people up and get paid. The world has a working day/night clock and named characters with hourly routines, but the generic crowd has neither roles nor a roster. This pass gives the anonymous population the same discipline the named cast already has, so the streets read as a real place at 05:45, noon and 23:00.

This is the foundation for the later jobs, airport, wanted levels and missions. It is not those projects.

## Goals

1. Replace random outfits with roles: **student, footballer, staff, guard, keke rider**. A footballer body is only worn by somebody on a footballer's routine.
2. Tie the roles to the clock: night, dawn run to the pitch, drills and play, office hours, lunch runs, going home, gate duty, keke circuits.
3. Keep the existing crowd size, cast stories, fares, controls, models and tests intact.
4. Stay inside the performance guardrail already used for this world: at most **+6 draw calls, +35% triangles, +25 MB JS heap** in the primary view against a freshly captured baseline.
5. Prove the result with pure tests, typecheck, production build and **normal-play** screenshots at several times of day; fixed `?view=` cameras remain the scenery/performance comparator only.

## Non-goals / anti-goals

- No airport, planes, police/military wanted system, new mission chapters or hidden car mystery in this pass.
- No Nogora shop rebuild, animal agents, dust/fume/breeze particles, new slope work or onboarding lock in this pass.
- No functional mirrors or first-person hands in this pass.
- No new player control, new runtime dependency, engine change, global shadow/post-processing change or new animation pipeline.
- No rewriting `cast.ts` stories, the Mixamo bake, or the existing Rocketbox/IK character system.
- No reverting, committing or overwriting the user's many uncommitted changes outside this scope.

## Constraints and baseline (read from the code, not guessed)

- The clock runs at **30 game-seconds per real second** (`src/scene/dayclock.ts:18-20`) and `main.ts` already passes `clock.hours` to `life`, `trade` and `robbery` (`src/main.ts:648-650`) but **not** to `crowd.update` (`src/main.ts:644`).
- Named cast already choose an activity by hour, go indoors/asleep 22:00–06:00 (`src/cast.ts:919-938`), and Bright has pitch windows at 06:00–08:00, 13:30–15:30 and 15:30–18:30 (`src/cast.ts:371-440`). Bright is one named character, not a team.
- The generic crowd has no roster: 22 walkers and at most 10 sitters, spawned 45–85 m from the player and despawned at 100 m (`src/crowd.ts:35-51`, `src/crowd.ts:380-406`). It already has `sendTo`, `placeWaiting`, `placeSeated`, `dismiss` and held agents (`src/crowd.ts:532-585`), so no new movement system is needed.
- The footballer is just one body among the wandering models (`src/crowdView.ts:42`), with staff/trader/builder bodies beside it (`src/crowdView.ts:43-46`). Four Mixamo bodies were appended at indices 15–18 (`src/crowdView.ts:47-54`; `docs/superpowers/specs/2026-11-25-mixamo-animations-and-avatars-design.md:60-68`). **Model order and indices must not change.**
- Keke physics is already detailed (`src/driving.ts:1-12`), but `KekeFleet.update` only drives one keke from player controls; the others settle with the parking brake on (`src/scene/keke.ts:251-332`). Fares are handled from the passenger side by `FareJob` (`src/fares.ts:212+`).
- Cars are static instanced meshes built from `CarSpot`s (`src/scene/cars.ts:593-626`); there is no moving staff-car system.
- Guard houses are solid static boxes with doors drawn on them (`src/scene/gate.ts:126-146`, `src/scene/layout.ts:51-59`). The robbery system has report posts at the gate but no guard agents (`src/robberyGame.ts:1-15`, `src/robberyGame.ts:108-118`).
- Performance gate and capture method come from `docs/superpowers/specs/2026-11-23-visual-realism-upgrade-design.md:31-33,64-66`. HUD FPS in automation is not a gate.
- `?view=` sets `crowdView`/`crowd` to null and disables fares, cast, robbery and life (`src/main.ts:202-204`, `src/main.ts:236-249`). Fixed views therefore cannot prove any role behaviour; role screenshots must be taken in normal play with `?time=` and `?timerate=0`.

## Approaches considered

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| **A. Roles in the existing crowd/cast simulation** | Reuses the clock, road graph, seating, bodies and held-agent rules; bounded cost; needs careful role counts | **Chosen** |
| B. Make guards, staff and a squad named cast | Rich dialogue and stories, but does not stop generic walkers wearing footballer kits, and costs more bodies and writing | Rejected for this pass |
| C. New central routine scheduler owning every NPC | Cleanest long-term base for jobs/missions, but duplicates crowd/cast behaviour and is a much larger change | Deferred |

Approach A was chosen by the person who owns the world.

## How it will be built

### 1. Pure routine rules — new `src/routine.ts`

Define `Role = 'student' | 'footballer' | 'staff' | 'guard' | 'keke-rider'` and a pure `rosterFor(hour, near)` that returns target counts and destination keys. No three.js, no DOM. Deterministic, testable, and shared by the crowd and the world adapter.

Fixed windows:

- **Night 22:00–06:00.** Footballers, staff and keke riders are indoors/off duty, not standing about. Only a small student presence remains near halls/hostels. All three guards are on duty: one at the gate, one on patrol, one in the guard room. No AI keke runs at night.
- **Dawn 05:30–07:30.** Footballers leave Vodzi Hall/the dormitories in ones and twos with a ball and gear, jog to Ho Poly Park, then do shuttle runs and short exercises. By 07:30 they are in lectures or at the pitch, never strolling through town in kit.
- **Day 07:00–17:00.** Students are the majority on roads and paths. Staff are a minority in offices until 12:30, at lunch 12:30–14:00, back in offices 14:00–17:00.
- **Evening 17:00–22:00.** Staff leave for home; footballers train until 18:30 then go to the SRC JCR; students remain the main walkers; keke riders keep working.
- **Guards.** **Three guards**, so all three stations are staffed at every hour: stand at the gate, short patrol between the gate and pedestrian openings, and sit in the guard room. They rotate stations every 2 game-hours (4 real minutes).
- **Keke riders.** Two AI kekes from 06:00 to 22:00, none from 22:00 to 06:00, looping through the existing `fares.stops`, stopping, taking waiting people and crediting an NPC earnings ledger. The player's keke and money are untouched.

`rosterFor` caps the total number of on-foot roles inside the existing 22-walker/10-sitter ceiling. Held cast, fare and robbery agents keep priority and are outside these role targets; generic seat filling only uses what is left.

Exact targets (walkers are on foot or standing; seated include the guard-room chair and keke driver seats):

| Window | Walkers | Seated |
| --- | --- | --- |
| Night 22:00–06:00 | 5 students + 2 guards = 7 | 1 guard + up to 9 generic = 10 |
| Dawn 05:30–07:30 | 8 students + 4 footballers + 2 guards = 14 | 1 guard + up to 9 generic; from 06:00 two rider seats are reserved, so up to 7 generic |
| Day 07:00–17:00 | 14 students + 3 footballers + 2 staff + 2 guards = 21 | 1 guard + 2 riders + up to 7 generic = 10 |
| Evening 17:00–22:00 | 12 students + 2 footballers + 1 leaving staff + 2 guards = 17 | 1 guard + 2 riders + up to 7 generic = 10 |

Footballers at the SRC JCR become held indoor seats and stop counting as walkers.

### 2. Roles inside `crowd.ts` and `crowdView.ts`

- Add optional `role?: Role` to `Agent` and an optional role annotation to `CrowdModel`. Annotate existing entries **in place**; do not reorder or append.
- Change `Crowd.update(dt, focus, traffic, hours)`; `main.ts` passes `clock.hours`. Spawning and seat filling ask `rosterFor` for the current targets.
- `spawnWalker` picks a model only from that role's allowed models. The footballer body is never given to a student, staff body or passer-by.
- Role agents use the existing `sendTo`, `placeWaiting`, `placeSeated`, `dismiss` and `held` rules; cast, fare passengers and the robbery suspect keep priority.
- In `crowdView.ts`, give footballer-role agents a small ball at the foot or under the arm and a simple gear sling. This is a cheap instanced prop, not a new animation rig. Drills use existing `walk`/`jog`/`sprint` locomotion; no new clip is required for this pass.
- A footballer wears kit only while actually on a footballer routine. At 07:30 the kit body is dismissed and replaced by a casual student-role body for lectures; at 13:30 it becomes a footballer again for training; at 18:30 it returns to casual for the JCR and home. This is how "never strolling through town in kit" is enforced.
- Model assignments are fixed, with no new GLB and no reordering: guards use `CROWD_MODELS[15]` (`man in cap and denim shirt`), restyled to a dark navy shirt and trousers through the existing `outfits.ts` tint; keke riders use `CROWD_MODELS[1]` (`student in a black bomber jacket and trainers`) untinted. A body index may serve more than one role; the agent's `role` decides where it may be spawned.
- Night removal is a dismissal indoors, not a body standing still in the street.

### 3. World adapter — new `src/routineGame.ts`

Follow the `castGame.ts` pattern: a browser-side owner for anonymous role agents. It reads `world`, `crowd`, `kekes`, `fares.stops` and the clock; it does **not** own cast stories or the player's wallet. It:

- places guards at the gate, starts their patrols and seats one in the guard room;
- sends footballers home → pitch → JCR → home at the windows above;
- places staff in office seats during office windows, sends them out on the lunch car run, then home;
- asks `kekeAI` for each AI driver's controls and places the driver body in that keke's driver seat.

Fixed-post role agents (guards at the gate/in the room, staff in an office seat, keke drivers in their seats) are `held` while on station so they do not despawn at 100 m. `routineGame` dismisses them when their post is more than **110 m** from the player or when their window ends, before `crowd.update` counts the next frame. It never dismisses or re-roles agents held by cast, fares or robbery; those systems keep ownership of their own bodies.

### 4. Guard room — `src/scene/gate.ts`

Open a real doorway on the courtyard side of one guard house, add a desk and chair with `withSeats`, and mark the room's outline in `userData.indoors` so `world.indoors()` and the seated-body path work. Keep the gate walls and openings closed except at the existing four gates; the world and wall tests must still pass. The other guard house stays as it is except for the standing/patrol post outside it.

### 5. Staff lunch cars — new `src/scene/staffCars.ts`

Two saloon cars, built from the existing `carParts` geometry, move between an office stop and a lunch stop on the road graph. They are scenery with an owner, not player-drivable: while a car moves, its staff body is dismissed (inside the car) and is placed at the destination on arrival. Each moving car is added to the traffic list passed to `crowd.update`, so people step aside as they already do for kekes. No change to `buildCars`, `CarSpot`, parked cars, or the hidden-car mystery later.

### 6. AI keke drivers — new `src/kekeAI.ts`, small change in `src/scene/keke.ts`

`kekeAI` is a pure per-keke controller with its **own small board/drop/pay state machine**. It does not reuse `FareJob`, which is built around one player keke, the player's `Wallet`, hailing by distance to the player and HUD/minimap markers. It reuses the existing seating/rider interface, `farePrice`/`tipFor` and patience rules, credits an `npcWallets` map, and never touches the player's fare UI or money. It returns `DriveControls` plus a desired engine state.

Extend `KekeFleet.update` so each keke can take its own controls and engine state; `kekes.driven` and the player's controls stay authoritative for the keke the player is in. AI kekes use the same lamps, grips, contact shadows and moving outline as the player's.

### 7. Wiring — `src/main.ts`

Each frame, in order:

1. `routineGame.plan(clock.hours, player.position)` produces role targets, staff-car moves and AI keke controls.
2. `crowd.update(dt, player.position, [...kekeMovers, ...staffCarMovers], clock.hours)`.
3. `driveKekes(dt, ...)` uses player controls for the driven keke and AI controls for the rest.
4. `routineGame.update(dt, clock.hours, ...)` places, sends, seats and dismisses role agents.
5. `crowdView.update(...)` draws them as it does now.

### 8. Tests

- New `tests/routine.test.ts`: hour windows, night absence, role counts never exceed the crowd ceiling, footballer kit only on footballers, deterministic output for the same hour and seed.
- Extend `tests/crowd.test.ts`: spawn respects role model filters; held cast/fare agents are never re-roled; walking/seating still works with the new hour argument.
- New `tests/kekeAI.test.ts`: stop choice, board/drop/pay, engine/controls output, no negative earnings, deterministic seed.
- Extend `tests/world.test.ts` or add a gate test: guard-room doorway is walkable, chair is a reachable indoor seat, wall line still closed except at gates.
- Gate/build tests for unchanged car parts and keke seats must remain green.

## Builder calls made during review

These were settled by the builder, not by the world's owner; they are recorded so the plan does not have to guess.

1. Fixed `?view=` cameras disable the crowd and all life systems, so role proof is in normal play; fixed views remain the scenery/performance comparator.
2. Exact role counts are the table above, all inside the existing 22-walker/10-sitter ceiling, with held cast/fare/robbery agents outside those targets.
3. There are **three guards**, staffing gate, patrol and room at every hour, rotating every 2 game-hours.
4. Fixed-post role agents are `held`; `routineGame` dismisses them past 110 m or at window end, and never touches agents held by other systems.
5. No AI keke runs at night; two run from 06:00 to 22:00.
6. `kekeAI` has its own board/drop/pay state machine and NPC ledger; it does not reuse `FareJob` or touch the player's fares.
7. Guards use `CROWD_MODELS[15]` tinted navy; keke riders use `CROWD_MODELS[1]`; no new GLB, no reordering.
8. Footballers change from kit to a casual student body for lectures and back for training; kit never wanders town.

## Verification

1. Baseline captured on the current working tree: `npm run typecheck` clean, `npm run build` clean, and `npm test` **404 pass / 5 fail**. The five failures are all in `tests/jump.test.ts` (`triggerJump is not a function`, plus a fall-height assertion) and predate this design; they come from the user's uncommitted work and are **not** part of this pass. Do not fix them here, and require no new failures.
2. Capture draw calls/triangles/heap in two modes: fixed `?view=street` and `?view=junction` for the scenery/performance comparator (crowd disabled by `?view=`), and normal play at `?time=...&timerate=0` from the same street positions for role behaviour.
3. After implementation, rerun all three commands. The five known jump failures must still be the only failures; all existing tests plus the new ones otherwise pass.
4. In **normal play**, use `?time=` and `?timerate=0` at **05:45**, **12:30**, **18:00** and **23:00**. A person must look: footballers jog to the pitch at dawn with balls and are gone at night; students dominate by day; a guard stands, patrols and sits; a staff car goes to lunch; AI kekes stop and carry people. Fixed `?view=` cameras cannot prove any of this and are used only for the comparator.
5. Re-measure both modes. Stay within the guardrail in Goals. Report any miss rather than hiding it.
6. Walk the existing `?autowalk` route once and confirm no new collision, stuck point or crowd pop-in.

## Deferred

- Airport, planes, flying, police/military wanted states and the new mission lines.
- Hidden car park, verification-gated keys and the night search game.
- Nogora shopfronts with shelves/goods/shopkeepers, houses behind them, and current photo sourcing.
- Extra jobs, the high-paying job and any keke fare change.
- Breeze, dust, fumes, sand, stones, dogs, birds, cats and fowl.
- Onboarding character lock and structured creator.
- Functional mirrors, reverse view and first-person hands.

## Left to the builder's judgement

- Which of the two guard houses gets the chair, and the exact two-point patrol spacing beside the pedestrian gates.
- The colour of the two staff cars and which named office each one starts from, chosen from places already on the minimap.
- Whether the footballer's gear is a sling bag or a hand-carried bundle, and whether the ball is at foot or under the arm, chosen from what the existing body can carry without clipping.
- Small timing jitter so the roles do not all change on the exact hour; the windows themselves are fixed above.
