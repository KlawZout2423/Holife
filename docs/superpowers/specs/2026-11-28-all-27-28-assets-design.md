# All 27–28 November assets, placed like the real Ho they depict

Date: 28 November 2026  
Status: approved; baseline stabilised, asset batches not yet implemented

## Intent

The user added game assets on 27 and 28 November 2026 and wants **every game-relevant one** to appear in Ho Life. The new gravelly sand and asphalt must make the world feel real, fun and relatable, not like colored boxes. The user explicitly chose the approach that fits the existing game budget: **nothing may slow the game down**.

This is a project, not a texture swap. It covers ground surfaces, small props, parked and driven vehicles, interior details, avatar clips and two HDRIs.

## Goals

1. Every readable game-relevant download dated 27 or 28 November 2026 is used in the running game; the two unreadable sources (`G63_obj.max`, the RAR inside `old-rusty-car.zip`) are documented explicitly rather than faked.
2. Ground materials are allocated by real use: tarmac where vehicles drive, gravelly earth on shoulders, lots and dusty campus edges.
3. Props and vehicles are placed by use and locality — market, mechanic, library, campus workshop, bus park — never scattered at random or left as colored boxes.
4. The low-end target stays fast: existing batching, one baked material per model family, no raw multi-million-triangle scans at runtime.
5. All existing uncommitted work, peer work and gameplay contracts are preserved.

## Non-goals

- No reset, stash, revert, overwrite, install, download, config/env change, force push, deploy, commit or push.
- No change to `APPROACH.road`, `BOUNDS`, `MIRAGE`, bus routes, ground extents or peer-owned map/layout work.
- No edits to `src/scene/layout.ts`, `src/scene/approach.ts` or `src/scene/grounds.ts`. Ground allocation happens in `nature.ts` (shared photo) and `roadBumps.ts` (worn patches).
- No new solid collider on the road or gate route. Mirage stays visual-only.
- No walkable full-detail raw interiors. Big interior scans are baked into convincing views, not shipped raw.
- No change to the motorbike fleet, cars, buses or kekes beyond adding static detail where it does not alter their driving.

## Anti-goals

- Random prop confetti.
- A single repeated texture stretched over every surface.
- More draw calls per object than the current batched systems already allow.
- Loading stalls from raw 40–90 MB scans.

## Constraints

- Use Blender 5.1 already installed on this machine. Do not install or download anything.
- Extract source archives only into a temporary/tool cache outside `public/`; ship only converted, baked files.
- Keep every converted model to one material with an embedded JPEG/PNG/vertex-colour atlas; no external image or buffer URIs in shipped GLBs.
- Target budgets: small props 60–900 triangles each and merged into the existing prop atlas; vehicles and vehicle-like scans 11–20k triangles each; avatar/NPC models at the existing avatar budget; static environment sets under 30k triangles.
- Keep the current draw-call shape: ground by surface, props by 48 m square, vehicles by fleet, one material per model kind.
- Keep all tests, `npm run typecheck` and `npm run build` green. Update asset tests so they prove the new files and placements.
- Licences for the new downloads are unverified. Documents must say “user’s download; local prototype use only; no redistribution claim”.

## Approaches considered

1. **Bake into the existing game budget (chosen).** Convert locally, decimate, bake colour/roughness into one material, then place through the existing ground, prop, vehicle, avatar and interior systems. Uses every asset and holds FPS. Interiors are represented by baked detail rather than raw walkable scans.
2. **Ground materials only.** Fastest, but ignores most of the user’s assets and fails the request.
3. **Stream raw scans near the player.** Preserves original detail, but adds memory pressure, loading stalls and many draw calls. Rejected by the user’s “should not slow down the game” answer.

## Decisions

### Ground

- `gravelly_sand_2k.blend.zip` becomes the main earth surface: untarred roads and shoulders, dusty parking areas, bare lots and worn campus edges. Its real tile size is measured from the `.blend` and used in the existing world-space ground shader.
- `asphalt_02_4k.blend.zip` becomes the main tarmac surface on OSM asphalt roads, Poly Road, Gbalave Street, campus drives and the Mirage road.
- `asphalt_01` is retained as the worn/patch surface by adding an `asphaltWorn` surface key and switching only `roadBumps.ts` speed ramps/pothole rims to it. This keeps both asphalt assets visible without touching `grounds.ts`, `approach.ts` or `layout.ts`.
- `red_laterite_soil_stones` is retained for wall-foot splash, red verges and earth accents; it no longer has to carry every bare-earth area.
- Existing macro variation and two-scale mixing stay. The change is the photo source and allocation, not a new shader family.

### 28 November model and texture packs

| Asset | In-game allocation |
| --- | --- |
| `modular_chainlink_fence_2k` | Service yards and behind shop rows; decorative alignment with existing walls, never across the gate or bus route. |
| `plastic_crate_02_2k` | Stacked beside chop bars and drinking spots, using or extending existing crate placements. |
| `rollershutter_window_01_2k` | Closed shopfronts and the campus workshop; one shutter per shop that reads as shut, not every window. |
| `binder_notebook_1k`, `decorative_book_set_01_1k` | Library tables, classroom desks and office shelves, baked into the prop atlas. |
| `throw_pillows_01_2k` | Halls of residence, lounge seating and waiting areas, on existing seats only. |
| `street_rat_2k` | Rare decorative visitor near bins and market gutters; no collider, no new gameplay. |
| `rusted_wheel_rim_02_1k` | Mechanic/roadside stall and compound yard, stacked or leaning. |
| `modular_airduct_circular_01_2k` | Campus workshop and service ceilings, static detail. |
| `covered_car_2k` | Parked under trees or in a compound yard as static street life. |

Small props are added to the existing `props.glb` atlas and placement lists so they keep the same one-batch-per-square behaviour. No prop is placed on the road centreline, gate route or bus lane.

### 27 November models

| Asset | In-game allocation |
| --- | --- |
| `a_long_city_bus_full_interior.glb` | Detailed parked coach/trotro at the bus park; baked interior visible through windows. Existing bus route untouched. |
| `van_with_interior_free_raw_scan.glb` | Parked market/compound van with baked interior glimpse. |
| `volkswagen_crafter.glb` | Static trotro/private van in town or at the park. |
| `wip_-_interior_environment_farm_house.glb` | One housed interior or campus store detail, baked; no new walkable room. |
| `gmc-yukon.zip` (`source/GMC_Yukon_evc23yukb.glb`) | Parked private SUV in a compound or campus car park, decimated and baked. Its 53 external PNGs must be relinked and repacked into the baked material. |
| `old-rusty-car.zip` | Mechanic-yard wreck. The ZIP contains `source/rusty.rar.rar` (5.7 MB) and six textures; no RAR tool is installed and none may be installed, so the mesh cannot be opened locally. Use the supplied textures only if a faithful baked stand-in can be made; otherwise record this as an unreadable source rather than fake it. |
| `G63_obj.max` | 3ds Max scene (43 MB). Blender 5.1 cannot read `.max` and 3ds Max is not installed, so no geometry can be recovered. Treat as an unreadable source; do not install a tool or invent a substitute. |
| `steering-wheel-l505.zip` | Interior detail merged into the relevant vehicle material; never a separate draw call. |
| `samanta_03.glb`, `indian_man_in_suit.glb` | Decimated to avatar budget and used as named townspeople in the existing crowd system (shop attendant/office worker), with existing clips. |
| `driving.glb` | Driving-pose/clip source for the vehicle-seat animation path, not a loose prop. |
| `Ch41_nonPBR.fbx` | Source refresh for the already-shipped `mixamo_ch41.glb`; verify, do not convert a duplicate. |

### HDRIs and clips

- `university_workshop_2k.exr` lights/reflections for the campus workshop and service interiors.
- `pretoria_gardens_2k.exr` lights/reflections for garden courtyards and shaded campus edges.
- Both are prepared as small shared environment maps, never as a replacement for the real Ho sky. The current sky is `.hdr` and hands a PMREM to `setStage1Environment`; `scene.environment` must stay unset because that caused a known visual regression. EXRLoader is available in the installed Three.js, so a scoped interior environment hook is possible without changing `sky.ts`'s background.
- `Driving.fbx`, `Honking Horn.fbx`, `Entering Car.fbx`, `Exiting Car.fbx`, `Sleeping Idle.fbx` and `Laying Sleeping.fbx` are retargeted onto the existing avatar rig and exposed through the current character clip system. The existing pipeline is `tools/mixamo/bake_anims.py` → `public/models/anim/mixamo-extra.glb`, with clip names in `character.ts` `GESTURE_ORDER` and durations in `bodyEmotes.ts`. The safe default is to add them to the gesture bundle; wiring them to boarding, horn and sleep states is the open approval question below. No new mission or prompt system is invented just to show them.

### Converter

A new local Blender converter, `tools/build_27_28_assets.py`, owns all conversions. It extracts archives to a temp cache, measures source sizes, decimates, bakes colour/AO into a single atlas, exports GLBs with named moving nodes/seat empties where a vehicle needs them, and writes/updates credit notes. It never writes raw source files into `public/`.

## Scope boundaries clarified by review

- `ducati-xdiavel-s.zip` is already covered by its own approved spec/plan and `public/models/motorbike.glb`; this project does not convert it again.
- `G63_obj.max` and the RAR inside `old-rusty-car.zip` stay documented as unreadable; no tool is installed and none may be installed.
- `Ch41_nonPBR.fbx` is a source refresh for the already-shipped `mixamo_ch41.glb`; verify and document, do not build a duplicate avatar.
- The six 28 November FBX clips are skeleton-only. The current code has a generic gesture bundle and procedural boarding/sleeping poses, but no dedicated enter/exit/drive/honk/sleep clip hooks. Whether to wire those states is an open approval question below.

## Runtime touchpoints

- Ground photos and surface keys: `src/scene/nature.ts` (`EARTH_PHOTO`, `PHOTOS`, `surface()`, `pavementMaterial()`); worn tarmac call site: `src/scene/roadBumps.ts`.
- Props: `src/scene/realProps.ts` (`PropName`, `PROP_MODELS`, `MODELS`) plus `tools/blender/build_props.py`; placement sites in `street.ts`, `approach.ts`, `compounds.ts`, `footprints.ts`, `interiors.ts` and `market.ts` only where existing clearance logic allows.
- Vehicles: `src/scene/vehicleSpecs.ts`, `vehicleFleets.ts`, `vehicles.ts` and `tools/build_vehicle_glbs.py`; do not alter the exact car/bus fleet order or bay tests.
- Animations: `tools/mixamo/bake_anims.py`, `src/character.ts`, `src/bodyEmotes.ts`, `src/network/socialProtocol.ts` and the clip tests.
- HDRI: `src/scene/sky.ts` and `src/scene/stage1Materials.ts` via the existing scoped PMREM hook; no `scene.environment`.
- Tests: `tests/assets.test.ts`, `tests/nature.test.ts`, `tests/ground.test.ts`, `tests/mirage.test.ts`, `tests/vehicleAssets.test.ts`, `tests/vehiclePlacements.test.ts`, `tests/bikeAssets.test.ts`, `tests/bikePlacement.test.ts`, `tests/character.test.ts`, `tests/bodyEmotes.test.ts`, `tests/gestures.test.ts` and `tests/moves.test.ts`.

## Left to the builder

- Exact tile scales measured from each `.blend`.
- Exact placement coordinates chosen from the existing placement helpers and clearance tests.
- Whether a given big scan is best added to `props.glb`, a new vehicle GLB, or a static environment GLB, provided the budgets above hold.
- Retarget method and clip names, provided existing avatar code can call them.
- If a source file is unreadable, produce a visually faithful baked stand-in from its supplied textures and document that in `docs/assets.md`; do not stall the whole project.

## Verification

- `npm run typecheck`, `npm test`, `npm run build`, `git diff --check`.
- Asset tests: every new shipped file exists; GLB JSON has no external URIs; prop atlas has exactly the placed props; vehicle budgets hold.
- Placement tests: no new solid collider on road/gate/bus route; props and vehicles are at sensible heights; ground photo files exist.
- Browser proof: check sand/asphalt allocation, visible props, no console errors, and FPS not worse than the current baseline.

## Approved animation scope

The six clips may be wired to real states, in this order and with these limits:

1. `Entering Car` on boarding begin, then hold the seated pose once sat down.
2. `Exiting Car` on exit begin, then return to on-foot.
3. `Driving` only for a seated driver after its alignment has been checked on the live rig.
4. `Honking Horn` only if it can be triggered without disturbing driving.
5. `Sleeping Idle` only where the character is already in a suitable sleeping position.
6. `Laying Sleeping` only where a supported lying-down state exists.

No car-driving animation is attached to the motorcycle or a keke. Procedural poses remain as fallbacks. Clips are validated on the existing avatar rig before any state wiring.

## Approval

Approved by the user in conversation on 28 November 2026. Implementation starts only after the shared working tree has a clean baseline; that baseline is now green (660/660 tests). The bus passenger camera passed the geometry, ray and browser-console checks, but its final visual pass still needs the user's own look at the screenshot: this agent cannot read images, so no visual success is claimed from calculations alone. Work lands in the small, independently verified batches listed above, with no merge until the whole set is green.
