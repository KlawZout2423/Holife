# HTU Roadside Shops and Shopkeepers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Make the HTU roadside strip a believable row of permanent shops: three open shops with real interiors, one shopkeeper inside each, shop-appropriate trade at their counters, and no small umbrella/fruit-stall clutter competing with the frontage.

**Architecture:** Keep the existing batched shop facade and low-spec material. Convert three bays from solid boxes into shallow open-front shells with `userData.indoors`, walkable floors and solid wall boxes. Add one new `produce` trade kind; reuse `kiosk` for provisions and `food` for prepared food. Place held indoor shopkeepers directly; do not reuse the outdoor `station()` path.

**Tech Stack:** TypeScript, three.js, Vite, Node test runner, npm scripts.

**Spec:** `docs/superpowers/specs/2026-11-27-htu-roadside-shops-and-shopkeepers-design.md` (approved).

## Global Constraints

- Do not commit. Do not reset, stash, revert or overwrite peer work.
- Do not modify peer-owned road/collision files: `src/busRoute.ts`, `src/character.ts`, `src/scene/grounds.ts`, `src/scene/layout.ts`, `src/scene/roadBumps.ts`, `src/scene/street.ts`, `src/ui/mapData.ts`, or their modified tests.
- Keep the HTU gate fixed and `APPROACH.shopStrip.fromZ = 95`. This is provisional in the real-world sense, not a verified shop start.
- Solids stay axis-aligned boxes. No change to `src/collision.ts` or `src/colliders.ts`.
- No new dependencies, assets, textures, renderer or general indoor pathfinding.
- Add no tagged seats. Counter stools, if drawn, are decorative.
- Use existing goods for `kiosk` and `food`; add exactly one `StallKind`, `produce`.
- Run focused tests after each code task; run the full suite, typecheck and build at the end.

## File Structure

- Modify: `src/scene/shops.ts`, `src/scene/market.ts`, `src/trade.ts`, `src/tradeGame.ts`, `src/world.ts`, `src/crowd.ts`, `src/routineGame.ts`
- Modify tests: `tests/approach.test.ts`, `tests/street.test.ts`, `tests/trade.test.ts`, `tests/crowd.test.ts`, `tests/routineGame.test.ts`, `tests/interiors.test.ts` or a new focused test
- No new source files unless a tiny helper clearly reduces duplication.

---

### Task 0: Protect peer work and capture a fresh baseline

**Files:** none.

- [x] **Step 1:** Run `git status --short` and save the list of modified/untracked files. Compare with the spec’s peer-work list; if new peer changes appeared, stop and report before editing.
- [x] **Step 2:** Run `npm test` once and record which failures are already present. Do not treat peer-owned failures as caused by this work.
- [x] **Step 3:** Start the dev server and capture `?view=street` and `?view=junction` at seed 42 before any code change. Record draw calls, triangles and heap in the plan notes or a local scratch note. Do not commit the scratch note.

### Task 1: Shop descriptors, interiors and stall removal

**Files:**
- Modify: `src/scene/shops.ts`
- Test: `tests/approach.test.ts`

**Interfaces produced:**
- `shopBays()` or an exported equivalent that exposes bay `i`, `front`, `cz`, `w` and `h`.
- `staffedBays = [1, 5, 7]`; bay 5 gets the `FRESH FRUITS & VEGETABLES` sign.
- `SHOP_POSTS` contains exactly three interior standing points, all `kind: 'shop'`, and no `kind: 'stall'`.
- `SHOP_TRADE_PATCHES` contains three `Stall`-shaped patches with kinds `kiosk`, `produce`, `food`, each with a customer approach point within 2 m of the counter and outside the wall.

- [x] **Step 1:** Extend `tests/approach.test.ts` with failing assertions:
  - three open/staffed bays exist;
  - each has a walkable floor, `userData.indoors` and no solid volume filling the doorway;
  - each `SHOP_POSTS` point lies inside its bay and on valid floor;
  - `SHOP_TRADE_PATCHES` have the expected kinds and outside approach points;
  - no `roadside fruit stall` mesh exists and no `kind: 'stall'` post remains;
  - the gutter/sidewalk in front of the strip stays clear.

- [x] **Step 2:** Run the focused approach test and confirm the new assertions fail.

- [x] **Step 3:** Implement in `src/scene/shops.ts`:
  - change the open-shop rule to bays `1`, `5`, `7`;
  - keep closed bays as solid shutters;
  - for each staffed bay, replace the single solid body with a shallow shell: back wall, side walls, front jambs/lintel, floor slab marked `userData.floor`, `userData.indoors` outline, solid wall boxes and a clear doorway;
  - draw counter, shelves and generic stock with existing `boxes()` batches and shared material;
  - make the open reveal an actual opening instead of a dark panel;
  - put each post behind its counter, facing the doorway;
  - export `SHOP_TRADE_PATCHES`;
  - remove the six-box `roadside fruit stall` and its post.

- [x] **Step 4:** Run `npx node --test tests/approach.test.ts` using the repository’s normal Node flags (or `npm test -- --test-name-pattern=approach` if that is how the suite is invoked) and fix failures without touching peer files.

### Task 2: Produce trade kind and frontage-stall cleanup

**Files:**
- Modify: `src/scene/market.ts`, `src/trade.ts`, `src/tradeGame.ts`
- Test: `tests/trade.test.ts`, `tests/street.test.ts`

- [x] **Step 1:** Add failing trade tests for `produce`:
  - `GOODS.produce` contains local produce such as tomatoes, onions, peppers and plantains;
  - prices are positive integers and hours are sane;
  - `tradeGame` displays a shop-appropriate name;
  - `kiosk`, `food` and `umbrella` goods/prices remain unchanged.

- [x] **Step 2:** Add failing street assertions:
  - no market `umbrella` or `food` stall rectangle overlaps `z >= 95`;
  - gate/early-poly vendor counts and other stall kinds remain;
  - all remaining stalls still clear roads, walkways and houses.

- [x] **Step 3:** Run the focused trade and street tests and confirm they fail.

- [x] **Step 4:** Implement:
  - add `produce` goods, hours and display name;
  - add a footprint `SIZE` entry for `produce` but do not generate it in `ORDER`;
  - remove `umbrella`/`food` from `poly east` and `poly west` ordering only where the planned rectangle starts at or beyond `z = 95`;
  - keep gate umbrellas and all kiosks/grills/chop bars/drinking spots, and keep `umbrellaGeometry()` for them.

- [x] **Step 5:** Run focused trade and street tests.

### Task 3: World trade merge and indoor crowd placement

**Files:**
- Modify: `src/world.ts`, `src/crowd.ts`
- Test: `tests/crowd.test.ts`, `tests/world.test.ts` only for new contracts

**Interfaces produced:**
- `WorldInfo.stalls` includes street stalls plus `SHOP_TRADE_PATCHES`.
- `crowd.placeIndoor(x, z, faceX, faceZ, model?)` creates a held standing agent only at a valid indoor floor point and returns `null` otherwise.
- Crowd browsing accepts `produce` as well as `umbrella`.

- [x] **Step 1:** Add failing crowd tests:
  - `placeIndoor()` rejects an outdoor point and a blocked indoor point;
  - it places a held, standing agent at a valid indoor point facing the requested point;
  - a produce patch can trigger `PickFruit` browsing using the existing animation.

- [x] **Step 2:** Run focused crowd tests and confirm they fail.

- [x] **Step 3:** Implement in `src/world.ts`: merge `SHOP_TRADE_PATCHES` into `WorldInfo.stalls` without changing existing stall objects or order-sensitive behaviour beyond the addition.

- [x] **Step 4:** Implement in `src/crowd.ts`:
  - `placeIndoor()` checks `world.indoors()`, floor height, colliders and walls, then creates a held agent without using the graph;
  - extend the browse filter to `kind === 'umbrella' || kind === 'produce'`;
  - do not change outdoor routing, seat handling or despawn rules.

- [x] **Step 5:** Run focused crowd/world tests.

### Task 4: Fresh held shopkeepers with work-hour lifecycle

**Files:**
- Modify: `src/routineGame.ts`
- Test: `tests/routineGame.test.ts`

- [x] **Step 1:** Update failing routine tests:
  - exactly one held indoor shopkeeper per staffed shop;
  - shopkeepers are not apron posts and are not seated;
  - female model filter remains;
  - posts appear only during `08:00–18:00` and near the player;
  - they are cleaned up when the player leaves and restored on return;
  - no `kind: 'stall'` post remains.

- [x] **Step 2:** Run focused routine tests and confirm they fail.

- [x] **Step 3:** Implement in `shopkeepersAt()`:
  - for `kind: 'shop'`, use `owned()` and `crowd.placeIndoor()` directly;
  - do not call `station()` or `sendTo()` for shop posts;
  - keep `posts`/`deferred` bookkeeping, hours, `POST_NEAR` pruning and body filters;
  - keep exactly one agent per post;
  - add a small deterministic local variation: face the doorway most of the time, occasionally turn toward stock and shift between two prevalidated interior points, then return; never leave the shop.

- [x] **Step 4:** Run focused routine tests.

### Task 5: Walkability and integration verification

**Files:**
- Test only: `tests/interiors.test.ts` or a new focused test.

- [x] **Step 1:** Add a failing test that walks from the sidewalk into each open doorway, up to its counter stand point and back out, using the project’s collision helper, without entering a wall or getting stuck.
- [x] **Step 2:** Implement any final geometry/collider tuning in `src/scene/shops.ts` only.
- [x] **Step 3:** Run focused walkability tests.

### Task 6: Final verification, performance and browser viewpoints

**Files:** none.

- [x] **Step 1:** Run focused tests for approach, street, trade, crowd, routine and interiors.
- [x] **Step 2:** Run `npm test`, `npm run typecheck`, and `npm run build`.
- [x] **Step 3:** Run scoped `git diff --check` on only the files changed by this plan. If global CRLF warnings appear, ignore them only if they are pre-existing and peer-owned.
- [x] **Step 4:** Compare post-change `?view=street` and `?view=junction` at seed 42 with the Task 0 baseline. Report actual draw calls, triangles and heap; no new textures or downloaded assets.
- [x] **Step 5:** Check the exact browser viewpoints from the spec at `?time=12:30&timerate=0&seed=42`:
  1. gate looking outward — no shops at the entrance;
  2. `z≈95` — first shopfront and clear gutter/sidewalk;
  3. `z≈104`, `z≈125`, `z≈138` — provisions, produce and food counters with shopkeepers inside;
  4. `z≈136` — fruit stall gone and no competing umbrella;
  5. junction looking back — continuous frontage, no blockage;
  6. approach each counter — buy/browse and enter/leave without blockage.
- [x] **Step 6:** Report results, remaining uncertainty about the real-world first-shop coordinate, and confirm no commit was made.
