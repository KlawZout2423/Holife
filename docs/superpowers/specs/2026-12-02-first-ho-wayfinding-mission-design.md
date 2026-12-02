# First Ho Wayfinding Mission — design

## Intent and why

The opening currently sends the player from a bus park by Defiat Hostel on a paid bus run. The player wants the **first mission to test whether they know their way around Ho**, and it must be completed before the story moves on. A failed attempt should not just say “start over”: it should name what went wrong and give a usable direction.

The bus park should be where buses actually gather in Ho: beside the **campus taxi rank**, not out at Defiat. From there the first route to Mirage should reflect real local choices — through campus, by the southern/west gate, out by the small gate near Nunya Library, or onto the main road. The player chose **any route counts**, with the **campus/southern back road** used as the short-route hint.

## Goals

- Make the first story mission a wayfinding run to Mirage that stays open until completed.
- Move the three HTU buses from the Defiat park to marked bays beside the campus taxi rank, on a coach-drivable road. The normal paid line also starts and ends at this rank; Defiat is no longer a bus park.
- Add a new short route from the rank through the campus west/southern back gate to the Mirage road; keep the existing Poly Road leg for later paid runs.
- Accept completion at either the Mirage road end behind campus or the Mirage stop on Poly Road, so any plausible local route works.
- Replace vague failure copy with a reason plus the next direction, and retry only this run from the rank.
- Correct the gate boards that currently point `GATE / MIRAGE ↑`: Mirage is behind campus, not out through the main gate.
- Make road arrows, centre/edge lines and junction markings look like paint a road crew would actually lay, not repeated decorative chevrons.

## Non-goals and anti-goals

- No full-game reset on failure, no new save wipe, no forced route when the player chose another real way.
- No changes to the paid bus pay formula, passenger counts, stars or timetable beyond the new opening run.
- No new lights, textures, shaders, post-processing, GLBs or audio.
- No `src/main.ts` or `src/scene/sky.ts` changes.
- Do not commit, push, reset, stash or overwrite the user’s uncommitted work, including the completed amber-dusk atmosphere changes.

## Constraints

- Performance gate remains **≤ +6 draw calls, ≤ +35% triangles, ≤ +25 MB heap** versus the fixed-view baseline. This work should add at most one merged sign/line draw call.
- The renderer targets an Intel HD 520. Reuse existing `lambert`/canvas-sign/flat-strip helpers and merged geometries.
- Pure mission state stays in `src/firstDay.ts`; no DOM or Three.js there.
- The in-app browser previously crashed while opening previews. If it still fails, report the missing visual proof instead of claiming a visual pass.

## Approaches considered

1. **Checkpointed first drive (chosen).** The opening bus run starts at the campus taxi rank and is a wayfinding test to Mirage. Failure names the mistake, shows the short-route direction, and restarts only the run from the rank. This reuses the bus machinery and matches how famous games teach a route while keeping failure informative.
2. **On-foot gate/Mirage check first.** A short walking objective from the rank to Mirage, with the bus run unlocked afterwards. Cleaner as a pure navigation test, but adds a second mission state and delays the bus work the player already approved.
3. **Move the park and improve copy only.** New bays, corrected signs, better road paint and a clearer failure toast, but no mandatory wayfinding stage. Smallest change, but it does not answer the player’s “must be completed” requirement.

The player selected approach 1, then chose “any one, the best short route” and confirmed the campus/southern back road as the route to point at.

## Decided how

### Bus park and roads

- `src/busRoute.ts`: move `BAYS` from x≈397–405, z=105 to three coach bays beside the taxi rank in `src/scene/layout.ts` (`TAXIS` around x=3.8, z≈-191… -203, shelter x=7.2…12.1). Keep the bays clear of taxis, shelter posts, walls and the roundabout; each bay must fit a 9 m coach and let it pull out onto the campus road.
- Recompute `BUS_PARK_CLEAR` around the new bays so tree/prop placement leaves the apron open.
- Build a new coach path from each bay out through the boulevard/roundabout and the **west back gate** (`[-158.17, -241.43]`, 9 m opening) to the back-campus road (`MIRAGE.road`). The main gate turn off Gbalave Street is impossible for a 9 m coach and the Nunya small gate is only 2.4 m, so neither is a coach route; do not change their geometry.
- Rebuild the normal paid line so it starts at the new rank and exits through the main gate to the existing Gbalave → Poly Road → UHAS leg. Do not ask a coach to enter the main gate on the return: after the town leg ends at `gateOut`, use the existing off-screen/park pattern to put the bus back at the rank, and let rank-bound passengers alight at the rank stop. Remove the old Defiat park from the route and from `BUS_PARK_CLEAR`.
- Move `STOPS.hostel` to the campus rank and change its display name to **Campus taxi rank**; keep the id to avoid needless churn in `tests/busLine.test.ts`. Replace all “Defiat Hostel bus park”/“back to Defiat” copy in `src/busLine.ts`, `src/busLineGame.ts`, `src/firstDay.ts` and `src/firstDayGame.ts`.
- Add a painted coach-pad and bay lines beside the taxi rank using existing concrete/paint helpers; do not move or delete the taxi queue.

### First wayfinding run

- Add a separate story run kind/path for the opening Mirage test. It uses an **empty coach** — no waiting passengers, no fare, no UHAS leg — so a wayfinding failure is not confused with a failed paid run. It starts at a bay in the new rank and ends at the Mirage road; it does not use the town “away” card.
- `src/firstDay.ts`: keep the stage name `bus_run` but change the objective to **First test · Find Mirage**, with a sub like “From the campus taxi rank, reach Mirage by any real road.” A failed result keeps the stage open; a successful result advances to `senior_gate` as today.
- `src/firstDayGame.ts`: change the opening banner to the wayfinding test. The failed notice must include the reason and the short route, e.g. “The test is not passed. From the taxi rank, take the campus west back gate toward Voradep — any real route to Mirage counts.”
- `src/busLineGame.ts`: on `failed`, pass the existing `ev.why` through to the story adapter and keep the big toast concise but directional. Do not reset the world or clear the mission row.
- Completion requires the **story bus** at the target, at `BUS.stopSpeed` or slower; walking there or riding as a passenger must not complete it. The two accepted finishes are the Mirage road/roundabout near `(100.1, -1192.4)` and the Poly Road Mirage stop near z=500. The pub and shelter are visual landmarks east of the road; the coach does not need to reach the building itself. The short-route marker and hint point to the road end via the campus west/southern back gate.
- On success the test closes immediately. The bus is parked back at the rank off-screen and the player is placed at the next beat by Senior Kwame at the HTU entrance, with a one-line card/notice that the coach is back at the rank. This keeps the next objective reachable without forcing a second drive across the map; it reuses the game’s existing off-screen/teleport pattern.
- A wrong-way nudge may appear when the bus has moved well away from both targets, but it must not close the mission or force the player back onto the short path.

### Failure and directions

- Reuse the safety failure already produced by `src/busLine.ts` (`sack`, bumps, crashes, speeding, abandoned run). Include `ev.why` in the message; never reduce it to “failed the mission, start over”. Because the opening test uses an empty coach, the copy says **test not passed**, not “run not paid”.
- Every failure/wrong-way line names the next concrete action: return to the rank, take the campus west back gate road toward Voradep, and follow the blue marker. Keep the line short enough for the existing toast/side-notice area.
- Do not add a new modal component. The player’s “modal” is the existing big toast plus side notice; fixing its copy is the requirement.

### Signage and road paint

- `src/scene/approach.ts` `buildGateRoute()`: split the misleading `GATE / MIRAGE ↑` boards. Boards inside campus point `MAIN GATE ↑` toward +z; a separate `MIRAGE · WEST BACK GATE ↓` board points toward -z and the west gate. Remove the outside `MIRAGE ↑` board or reword it to `MIRAGE STOP ↑` if it genuinely points to the Poly Road stop.
- Keep the existing 3D gate opening/wall as the authority; signs and arrows remain non-solid and must not imply a route through a wall.
- Replace the repeated chevrons with a small, realistic paint set: one directional arrow per approach lane before the gate/junction, short dashed centre lines where two-way road paint would exist, solid edge lines only where the road is actually surfaced, and give-way bars at the small junction. Merge all strips into the existing line geometry; no new material per strip.
- On the back-campus road, use a single arrow near the turn plus the corrected board, not arrows every 150 m.
- `src/scene/approach.ts` `buildMirage()` already has a roundabout and boards; keep them, but make sure the board at the Mirage stop says `MIRAGE STOP`, not the pub destination.

## Left to the builder

- Exact bay coordinates/yaw beside the taxi rank, chosen from the rank/shelter geometry and verified against world colliders and `tests/vehiclePlacements.test.ts`.
- Exact route points and corner radii for the new coach path, checked with `tests/busRoute.test.ts`; keep the bus inside its lane and clear of the wall/taxi shelter. The coach route uses the west gate, not the 2.4 m Nunya gate or the impossible main-gate turn.
- Exact test-run kind name; the normal paid line keeps `toCampus`/`toHostels`, and the opening test is a separate empty-coach kind.
- Exact wording of objective, failure, wrong-way and completion lines, within the copy rules above.
- Exact paint geometry counts and sign positions, staying inside the draw-call budget.
- Update all affected tests, then run focused tests, `npm test` (split into batches if the known slow bus/camera/cast tests exceed the harness timeout), `npm run typecheck`, `npm run build` and `git diff --check`.
- Try fixed-view screenshots of the rank, gate and Mirage if the browser works; otherwise report the missing visual proof.
