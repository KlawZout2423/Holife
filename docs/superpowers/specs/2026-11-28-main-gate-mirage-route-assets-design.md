# Main-gate → Mirage route, with existing textures and real props

Date: 2026-11-28
Status: **approved (2026-11-28)**
Extends: `2026-11-28-mirage-road-signage-design.md` (approved)

## Intent

The player confirmed the wall at the main gate is the real campus boundary, not a bug: the route out is through a gate lane or pedestrian gate, then north on Poly Road to Mirage. Add clear in-campus guidance to that exit, and fit the textures/props already in the repo into the Mirage stop so it reads as a real place rather than flat coloured boxes.

## Chosen approach

**Textures + real props** (user-selected): use the already-tracked Poly Haven photos through `nature.ts` and the real props in `public/models/props.glb` through `RealProps`. Do **not** wire in the unused `generated_assets*` blockouts.

## Scope

1. **In-campus route guidance** — a new non-solid `buildGateRoute(scene)` in `src/scene/approach.ts`, called from `buildApproach()`:
   - flat painted arrows on the existing boulevard carriageways and both footpaths, pointing toward the gate (`+z`), with more arrows outside on Poly Road;
   - two small `GATE / MIRAGE ↑` boards inside the campus and a `MIRAGE ↑` board outside, with canvas text when available and plain backboards/posts always;
   - paint overlays at `LAYER.lines + 0.06`, above the existing paving/tarmac and never solid.
2. **Textured Mirage furniture** — still only visual:
   - `mirage roundabout tarmac` uses `pavementMaterial('asphalt')`;
   - shelter floor pads use `paversMaterial()`;
   - the pub-like landmark body uses `plasterMaterial()` and its awning uses `containerMaterial()`;
   - backboards/posts and the island keep their painted colours so the route stays readable.
3. **Real props at the stop** — a local `RealProps` collector in `buildMirage()` adds a chair, stool, crate, gallon and basket around the shelter/stop, then calls `addTo(scene, 'mirage props')`. Prop meshes stay visual; the chair and stool get invisible solid support boxes with seat markers east of the shoulder, exactly like the other seated props in the world.

## Constraints / non-goals

- No change to `APPROACH.road`, `BOUNDS`, `MIRAGE`, bus routes, ground extents, minimap/OSM data or any wall/gate opening.
- No new solid collider on the road/gate route; the only new solids are the two invisible seat supports east of the shoulder. No `userData.floor`, autowalk/HUD route, interiors, trade, NPCs or new downloaded assets/atlas.
- No generated GLB swaps; no reset, stash, commit, push or deploy.
- In Node tests, missing canvas text is fine; the non-text backboards, posts and prop placement holder must still exist.

## Verification

- Focused tests: `tests/mirage.test.ts` plus new assertions for campus route overlays, material surfaces and prop placements.
- Regression: `npm run typecheck`, full `npm test`, `npm run build`.
- Report changed files exactly; leave everything uncommitted.
