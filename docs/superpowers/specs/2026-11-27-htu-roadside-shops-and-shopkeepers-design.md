# HTU roadside shops and shopkeepers — design

Status: proposed, awaiting approval.

## Intent and why

The road outside HTU should read as a real Ghanaian town edge, not a row of small umbrellas with people standing in front of blank walls. The permanent commercial strip should start after a believable gap from the gate, have visible shopfronts with usable interiors, and be operated by shopkeepers inside the shops.

This is a focused correction to the existing world and NPC-posting seams. It is not a road rewrite, not a general trading-system rewrite, and not a reason to change the gate or the current road coordinates.

## Decisions already made

- **Gate stays fixed.**
- **First shop stays at `z = 95` for this phase.** This is a provisional project decision based on the recorded `[satellite]` note in `src/scene/layout.ts:292`, **not confirmation** that the real shops begin at that exact coordinate.
- **Approach A — targeted retrofit — is selected.** Keep the existing facade/batching architecture and add small real interiors only where needed. The full `Footprint`/`planInterior()` conversion is rejected for now because it touches `interiors.ts`, `footprints.ts` and more tests than the problem warrants.
- Preserve all current uncommitted road and collision work. Do not reset, stash, overwrite or change `APPROACH.road`, `BOUNDS`, Mirage, bus routes, ground extension or map data.
- Keep the pre-shop vendor area before `z = 95`. Remove the small umbrella/food stalls only where they overlap the permanent shop frontage, plus the standalone fruit stall. Keep kiosks, grill, chop bar and drinking spot as legitimate market structures elsewhere.
- Open and staff three bays: bay `1` as a provisions/cold store, bay `5` as a produce shop, and bay `7` as a prepared-food shop. Keep the remaining bays shut. The produce sign replaces bay `5`'s current generic barbing sign; all names stay generic.
- **Trade:** use existing `kiosk` goods for provisions and existing `food` goods for prepared food. Add exactly one new `StallKind`, `produce`, for tomatoes, onions, peppers, plantains and similar local produce. Do not reuse `umbrella`, whose goods are phone accessories and whose browsing would misrepresent the shop.
- **Shopkeepers:** create one stable, fresh, held agent per staffed shop at a validated interior standing position. Do not use `station()`/`sendTo()` for shop posts, because the outdoor graph excludes interiors. Keep the existing hours, distance activation and cleanup.
- **Seating:** draw stools/chairs where appropriate but keep them decorative. Do not add them to `world.seats` unless seating gameplay is explicitly part of this change.
- Record the remaining real-world placement uncertainty in the doc; do not claim the strip is verified.

## Approaches considered

### A — Targeted retrofit of the existing strip (selected)

Rework the existing `shops.ts` bays into shallow open-front rooms while keeping the current signage, awnings and batched-facade approach. Add only the geometry, trade patches and NPC placement needed for three believable open shops, and remove the two kinds of small stall that compete with that frontage. This fixes the visible problem with a small, testable footprint and preserves the uncommitted road work. Tradeoff: the interiors are bespoke to this strip rather than routed through the general interiors system.

### B — Full interiors-pipeline conversion

Convert each shop bay into a `Footprint`, add a `shop` role to `planInterior()`/`drawInterior()`, and replace all frontage stalls at once. This would reuse more of the general building system and make every bay enterable, but it touches `interiors.ts`, `footprints.ts`, `market.ts` and several test seams, with more regression and performance risk. Rejected as too broad for this phase.

### C — Visual-only facade cleanup

Remove the stalls and move the existing posts behind the counter panels without building interiors. This is the smallest change, but the shops would still be solid boxes with no floor, doorway or `userData.indoors`, so it fails the requirement for usable shops and shopkeepers inside them. Rejected.

## Goals

- Keep `APPROACH.shopStrip.fromZ = 95` and all road/Mirage peer work unchanged.
- Make three shop bays genuinely enterable: floor, walls, doorway, counter, shelves/stock, valid `userData.indoors` and collision.
- Show one shopkeeper inside each staffed shop, standing on valid interior floor, facing the street/customer, with limited purposeful variation.
- Let the player approach and use a small trade patch at each open counter without a new inventory system: provisions, produce and prepared food.
- Remove the redundant `roadside fruit stall` and umbrella/food stall clutter from the shop frontage without breaking produce browsing or trade elsewhere.
- Keep draw calls, geometry and heap within the project's existing low-spec budget by reusing `boxes()` batches, the shared stage-1 material and existing assets.

## Non-goals and anti-goals

- No exact real-business sequence is claimed. Shop names remain generic.
- No change to the HTU gate, `APPROACH.road`, `BOUNDS`, Mirage, bus routes, ground extension or map data.
- No general indoor pathfinding system. Crowd routing stays outdoor; only a narrow direct indoor placement path is added for shop duty.
- No new animation, full inventory rewrite or new trade UI. `PickFruit` is reused for produce browsing; `GOODS`/`HOURS`/`NAMES` get one new `produce` entry each.
- No tagged player seats in the shop interiors. “Usable” means the player can reach, enter and leave the shop safely.
- No blocking of the gutter, sidewalk, doorway approach or vehicle lane.

## Evidence from inspection

- Shops are built from seeded bays in `src/scene/shops.ts:68-158`; the strip is `z = 95..147` from `src/scene/layout.ts:292`. There are nine bays; `isOpenShop(i) = i % 4 === 1` currently opens bays `1` and `5`, around `z ≈ 104.25` and `z ≈ 125.25`. Bay `7` is around `z ≈ 137.75`, behind the standalone fruit stall.
- The present bodies are one solid 6 m box per bay (`src/scene/shops.ts:115`, `:161`) with no `indoors`, floor or seats. Open shutters are only a dark reveal plus an outside counter (`:127-137`).
- Shopkeeper points are outdoor apron points (`src/scene/shops.ts:86-96`), consumed by `src/routineGame.ts:482-507`.
- The explicit `roadside fruit stall` is six decorative boxes at `z = 136` (`src/scene/shops.ts:173-188`), with a matching `kind: 'stall'` post at `:95`.
- Market umbrella/food stalls are built by `src/scene/market.ts:264-289`; generated rectangles overlapping the shop strip are the poly-east umbrella at `z ≈ 112.6`, the poly-east food stall at `z ≈ 137.5`, and the redundant fruit stall at `z = 136`.
- `kiosk` goods already cover provisions, drinks, snacks, soap, books and pens (`src/trade.ts:17-25`), and `food` covers prepared meals/snacks (`:32`). `umbrella` sells phone accessories (`:26-31`) but is the only produce-browsing trigger (`src/crowd.ts:1375`), so it must not represent the produce shop.
- Crowd indoor placement is supported only by direct held placement/seating (`src/crowd.ts:714-724`); `placeWaiting()` and `station()` use outdoor `isClear()`/routing and cannot be used for these shops (`src/crowd.ts:739-751`, `:1339-1377`, `src/routineGame.ts:452-480`).
- Public evidence: the project plan records shops on `-x`, `z = 95..147`, facing `+x`. OSM shows generic `building=yes` outlines as early as `z ≈ 59`, but does not identify them as shops. The supplied Wikimedia gate-photo geotag is about 2.5 km from the project gate and cannot locate the strip.

## Implementation outline

### 1. `src/scene/shops.ts`

- Export the shop bays or a derived interior descriptor so tests and routine code can find them without re-deriving the seeded walk.
- Change the open-shop rule to bays `1`, `5` and `7`; retarget bay `5`'s sign to `FRESH FRUITS & VEGETABLES`.
- For each open bay, replace the single solid body with a shallow shell:
  - back wall, two side walls and front jamb/lintel around a clear opening;
  - floor slab marked as a walkable floor;
  - `userData.indoors` rectangle with floor and ceiling heights;
  - solid wall boxes matching the existing collision style;
  - counter, shelves and stock batches, using the same shared material and `boxes()` batching as the facade.
- Keep closed bays as they are visually: solid shutters, no interior, no staff.
- Change the open-shop reveal so the doorway is actually open rather than filled by a dark panel.
- Replace `SHOP_POSTS`' two outdoor `shop` points with three validated interior counter points. Remove the `kind: 'stall'` post.
- Export shop counter trade patches with kinds `kiosk`, `produce` and `food`, plus a customer approach point within the existing 2 m trade reach but outside the doorway. Do not build umbrella geometry for them.
- Any stools drawn with the counters are decorative only and carry no `userData.seats`.
- Remove the `roadside fruit stall` mesh entirely.

### 2. `src/scene/market.ts`

- Add a `SIZE` entry for `produce` so the new `StallKind` is exhaustive; do not generate market stalls of that kind in `ORDER`.
- Remove `umbrella` and `food` from the `poly east` and `poly west` sequences only where their planned rectangles fall at or beyond `z = 95`, so no small canopy competes with the permanent shopfronts.
- Keep the gate and early-poly vendor mix and all kiosk/grill/chop-bar/drinking-spot structures.
- No asset deletion: `umbrellaGeometry()` and the `umbrella`/`food` branches remain for legitimate stalls elsewhere.

### 3. `src/trade.ts` and `src/tradeGame.ts`

- Add one `produce` kind with local-produce goods, shop hours and the display name `produce shop`.
- Leave `kiosk`, `food`, `umbrella` and all other goods/prices unchanged.
- Reuse the existing stock, reach and buying UI for shop counters; no new inventory or trading system.

### 4. `src/world.ts`

- Merge the exported shop counter trade patches into `WorldInfo.stalls` alongside `street.plan.stalls`. This is a small collector change, analogous to `indoorSpaces()` and `seatsFromScene()`.

### 5. `src/crowd.ts`

- Add one narrow method, for example `placeIndoor(x, z, faceX, faceZ, model?)`, that creates a held, standing agent at a prevalidated interior floor point.
- It must reject points that are not indoors, are outside floor height, or overlap colliders/walls. It must not use the outdoor graph.
- Extend the produce-browsing filter from `umbrella` to `umbrella` or `produce`, reusing `PickFruit`. Do not add a new animation.
- No other crowd behaviour changes.

### 6. `src/routineGame.ts`

- `shopkeepersAt()` handles `kind: 'shop'` posts itself: if no owned body exists, place a fresh held indoor agent directly on the post with the existing female body filter, hours (`08:00–18:00`) and `POST_NEAR` gating.
- Do not call `station()` or `sendTo()` for shop posts. All other fixed posts keep their existing reuse path.
- Keep exactly one held shopkeeper per staffed post; `owned()` must not create duplicates.
- Each shopkeeper starts behind a counter, facing the doorway/customer. A deterministic timer turns them toward stock and takes a short checked step between two interior points, then returns. This is local movement only, never a teleport or outdoor errand.
- Distance pruning and deferred posts keep working through the same `posts`/`deferred` bookkeeping.

## Tests to add or update

- `tests/approach.test.ts`: three open shops have walkable floor/indoors; shop posts are inside the footprint; walkway and gutter remain clear; fruit-stall post is gone. Do not assert new tagged seats.
- `tests/street.test.ts`: no market umbrella/food stall rectangle overlaps `z >= 95`; gate/early vendor counts and other stall kinds remain; stalls still clear roads/walkways/houses.
- `tests/trade.test.ts`: `produce` has priced goods and valid hours; `kiosk`/`food`/`umbrella` goods remain unchanged.
- `tests/crowd.test.ts`: `placeIndoor()` rejects outdoor/blocked points and places a standing held body indoors; produce counters, like umbrellas, can trigger `PickFruit`.
- `tests/routineGame.test.ts`: one indoor held shopkeeper per staffed shop, on valid floor, not on apron posts; hours, near-player activation and cleanup still work. Update old two-shop/stall expectations.
- `tests/interiors.test.ts` or a focused new test: new shop floors and wall collision let the player enter, approach the counter and leave without getting stuck.

Existing assertions are updated only where the intended layout changes; none are weakened just to pass.

## Performance constraint

Capture a fresh same-session fixed-view baseline before editing because peer road work changed the old numbers. Compare `?view=street` and `?view=junction` at seed 42 after the change. Target: no new downloaded assets, no extra texture atlases, and draw-call/triangle/heap growth within the existing project gate (previously +6 calls / +25% triangles / +25 MB heap). Report actual numbers, not just pass/fail.

## Reference uncertainty to record

- `z = 95` is provisional. OSM's earlier `building=yes` outlines may be houses, shops or mixed use; they do not prove a retail start at `z ≈ 59` or `z ≈ 88`.
- The supplied Commons gate photograph has inconsistent GPS metadata and cannot establish shop locations.
- Shop names, bay widths and interior stock are generic `[guess]` content, not verified businesses.
- If better street-level photographs become available, the strip start and bay sequence should be revisited; this design deliberately keeps that change isolated.

## Browser viewpoints for final confirmation

Use normal play at `?time=12:30&timerate=0&seed=42` (and debug stepping if needed):

1. From the HTU gate looking outward: shops do not begin at the entrance; the early market still reads as a vendor area.
2. Street view at `z ≈ 95`: first shopfront, open doorway, gutter/sidewalk still clear.
3. Street view at `z ≈ 104`, `z ≈ 125` and `z ≈ 138`: visible counter, stock, shopkeeper inside facing out; provisions, produce and prepared-food counters are distinguishable.
4. Street view at `z ≈ 136`: former fruit stall gone; no small umbrella competing with the shop row.
5. Nogora Junction looking back along `z = 147..95`: continuous shopfront sequence with no road/pavement blockage.
6. Walk up to each open counter: the customer can stand outside, buy/browse, and enter/leave without the shopkeeper blocking the doorway.

## What is left to the implementer

Exact counter/shelf coordinates, material colours, goods quantities, the local movement timing and the final test names are builder choices within the constraints above. These choices do not change the approved layout or NPC model.
