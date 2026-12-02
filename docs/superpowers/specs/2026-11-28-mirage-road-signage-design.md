# Mirage road signage and place design

Date: 2026-11-28

## Intent

Make Mirage a recognisable place on the **real road**, not a fake destination pin. The player drives or walks the existing Poly Road/Ho bypass line themselves; the road, signs and arrows do the guiding.

This is the user's chosen mix: a road roundabout near the HTU/UHAS corridor plus a pub/stop landmark, with the painted arrows and road signs from approach 2.

## Goals

- At the fixed centreline point `MIRAGE` (`x=18.1, z=500`), draw a compact roundabout/island and give-way markings over the existing tarmac.
- On the east/`+x` side beyond the earth shoulder, add a readable `MIRAGE` stop board, small shelter, and a shop/pub-like landmark.
- Along the existing road from the HTU gate through Nogora Junction to Mirage, add painted arrow/chevron guides and small direction boards pointing to Mirage, UHAS and HTU/gate.
- Keep the centreline and both bus lanes clear so driving, walking, buses and kekes still work normally.
- Work in Node tests (no `document`): signs must have non-text backboards/posts even when canvas text is unavailable.

## Non-goals

- No automatic walk/drive route, HUD route line, new selectable destination or minimap route.
- No change to `APPROACH.road`, `BOUNDS`, `MIRAGE`, bus paths/stops, `ui/mapData.ts`, ground extents or `world.ts`.
- No enterable pub, no interiors/doors, no trade/NPCs, no new shops in `SHOP_TRADE_PATCHES`/`SHOP_POSTS`.
- No new downloaded assets, no new texture atlases, no changes to multiplayer/vehicle/touch/camera fixes.

## Anti-goals

- A named place floating away from the actual road.
- A route that ignores the existing map road.
- Blocking the centreline or bus lanes, or adding a solid island.
- Hiding errors or trapping the loading screen if a sign texture cannot be made.

## Constraints

- `roadCentreX(500) === 18.1`; tarmac edge east is `18.1 + 7.5/2 = 21.85`; shoulder edge east is `24.35`. All solid new furniture must have `minX > 24.35` (small tolerance allowed).
- Bus lanes near `z=500` are about `x=17.2` (northbound) and `x=19.0` (southbound); both must remain clear.
- A street pole is planned near `z≈504, x≈24.2`, and `APPROACH_TREES` includes `[26,560]`; avoid placing solid furniture there. Put the stop cluster slightly before or after `z=500` and further east.
- Flat-layer heights: `LAYER.tarmac=0.06`, `LAYER.roundabout=0.07`, `LAYER.lines=0.08`. New paint must use distinct heights (e.g. `LAYER.lines + 0.01/0.02/0.03`) so it covers the existing dashed centreline without z-fighting. Keep overlapping surfaces at the same height on the same material.
- `canvasTextureSign()` already returns `null` outside a browser; treat text as an optional enhancement only.

## Approaches considered

1. **Road signage + place only.** Add the roundabout, east-side stop/shelter/pub landmark and a few direction boards. Smallest change; no painted arrow guides.
2. **Same, plus painted arrow lane guides.** Adds chevrons along the existing centreline and at Nogora Junction. More meshes and a little z-fighting risk, but matches the user's "signs on it, arrows and stuffs". **Chosen.**
3. **Selectable destination / guided route.** Adds HUD/minimap route or automatic movement to Mirage. Rejected: it touches world/UI/controls and goes beyond the user's "drive or walk there yourself" answer.

## Decided implementation

- Change only `src/scene/approach.ts` for product code.
- Add `buildMirage(scene)` and call it from `buildApproach()` immediately after `buildRoads()`. Import `MIRAGE` from `layout.ts`. Do not edit `layout.ts`.
- Roundabout: flat tarmac ring/disc and green island centred at `(18.1,500)`, white border/give-way marks, all non-solid and without `userData.floor`. It is a visual overlay only; no colliders, rings or walkable-height changes.
- Arrows: white painted chevrons sampled along `APPROACH.road` at roughly `z=90, 210, 330, 450`, plus one branch arrow at Nogora Junction pointing onto the Poly Road north arm. Use the existing `roadStrip`/`dashedRoadStrips` pattern and a height above `LAYER.lines` so it covers the yellow dashes.
- Direction boards: backboard and posts on the east shoulder near `z≈90, 270, 460`, with text from `canvasTextureSign()` where available: `MIRAGE / UHAS ↑`, `MIRAGE ↑`, `HTU / GATE ↓`. The middle board sits at `z≈270` so its posts do not overlap OSM way 1156810465. At the roundabout, add small `UHAS ↑` and `HTU / GATE ↓` plates. Text planes are optional; posts/backboards are always present.
- Stop cluster: east of the shoulder, around `z≈480–490` or `z≈515–525` to miss the planned pole, put a `MIRAGE` stop board, a canopy shelter on thin posts, a bench, and a small pub/shop-like landmark with a fascia. Only real ground-standing bodies/posts may be solid; canopy, benches, signs and the island are decorative. No interiors, doors, trade data or `world.stalls` entries.
- Names for testable meshes: `mirage roundabout tarmac`, `mirage island`, `mirage island border`, `mirage markings`, `mirage arrows`, `mirage direction boards`, `mirage direction posts`, `mirage stop board`, `mirage stop board posts`, `mirage shelter`, `mirage shelter posts`, `mirage landmark`.

## Testing

- Add focused tests (new `tests/mirage.test.ts` or a small block in `tests/approach.test.ts`):
  - `buildWorld(new THREE.Scene())` succeeds with no `document`.
  - The named Mirage meshes exist, including non-text fallbacks for sign boards.
  - `(18.1,500)` and bus lane points near `x=17.2` and `x=19.0` are free of colliders/walls at player/bus clearance.
  - Every new solid rectangle has `minX > roadCentreX(its own z) + APPROACH.roadWidth/2 + APPROACH.shoulder` minus a small tolerance.
  - Walking the centreline from `z≈420` to `z=500` remains clear.
  - Flat surfaces around Mirage do not overlap at the same height with different materials.
- Run focused tests, then `npm run typecheck`, full `npm test`, and `npm run build`.

## What is left to the builder

Exact chevron count, board text wording, and small mesh colours are implementation details. All product choices are settled; no further approval is needed for those details once this design is approved.
