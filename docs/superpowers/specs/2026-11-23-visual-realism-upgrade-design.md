# Ho Life — visual realism upgrade, design

Date: 23 November 2026. Status: **awaiting approval**. Chosen approach: **1 — preserve and refine**.

## Intent and why

The world already has the right layout, landmarks, movement, gameplay and several genuinely good assets, but it reads as dated, flat 3D advertising rather than a believable Ho. The cause is not low polygon count: it is that shadows are disabled, almost the whole world uses unlit-style Lambert materials, the photographed sky is never used as an environment light, and objects are mostly uniformly coloured boxes. The work is a visual-quality upgrade only — no rebuild of the world, its systems or its stack.

## Goals

- Make one representative section believable: a stretch of Poly Road at Nogora Junction, one adjacent building facade, one roadside kiosk, one keke.
- Preserve every existing layout coordinate, landmark, collider, control, animation and gameplay path.
- Keep the good assets and replace only what is actually limiting appearance.
- Stay within the Intel Core i5 / 8 GB / HD 520 target: no transparency-heavy passes, no post-processing stack, no unbounded real-time shadow maps.
- Prove the result with same-camera screenshots plus tests, typecheck and production build.

## Non-goals / anti-goals

- No world regeneration, engine switch, engine-version change or deletion of working systems.
- No substitution of the unused `generated_assets/` or `generated_assets_htu/` blockouts for the real assets in `public/models/`.
- No replacement of the Rocketbox character/IK/movement system in this stage.
- No global "make everything Standard + shadows" switch that cannot be isolated or afforded on the HD 520.
- No dark scene, exaggerated saturation, over-sharpened edges or bloom.

## Constraints and baseline (measured, not guessed)

- `main.ts:70-76`: antialias off by default, ACES tone mapping, exposure 1.05, `shadowMap.enabled = false`.
- `sky.ts:109-112`: HDR sky is `scene.background` only; no PMREM, no `scene.environment`.
- `kit.ts:69`, `nature.ts:243+`, `street.ts:62`: `MeshLambertMaterial` dominates; roughness exists only on vehicles/characters.
- `world.ts:244`: linear fog 85–280 m against a 14 km terrain haze.
- Baseline capture: `docs/visual-review/baseline-{photo,street,junction,aerial}.jpeg` via the existing `?view=` cameras (`main.ts:45-60`).
- Baseline checks: 290/290 tests pass, `tsc --noEmit` clean, `vite build` clean.
- Baseline draw cost: 125 draw calls, 271,277 triangles, 239 MB JS heap. HUD FPS is unreliable in automation (covered-window throttle, documented `main.ts:426`); draw calls, triangles and heap are the performance comparators.
- All real textures, `keke.glb`, `props.glb`, the leaf/window atlases and the HDR sky are already in use and are kept. All 15 GLBs under `generated_assets*` are unused blockouts and are left untouched.

## Approaches considered

| | Approach | Trade-off | Verdict |
| --- | --- | --- | --- |
| 1 | Preserve and refine in place | Isolated, reversible, no new asset pipeline; ceiling limited by existing geometry | **Chosen** |
| 2 | Blender GLB swaps for facade/kiosk/keke | Higher detail ceiling; risks scale/UV/collider drift, more draw calls, and would replace the good keke |Later, selectively |
| 3 | World-wide Standard materials, real-time shadows, post-processing | Biggest single jump; cannot isolate a section, highest HD 520 risk | Rejected for stage 1 |

## Stage 1 — concrete scope

### 1a. One section, geometry and surface detail (no global lighting changes)

**Representative section:** Poly Road from **z = 95 to z = 165**, i.e. the existing shop strip (`APPROACH.shopStrip`, `layout.ts:155`), the stall/kiosk placements beside it, and Nogora Junction (`layout.ts:145,156.9`). Primary comparison camera: `?view=junction` (`[3,7,172] → [0,3,40]`), which looks straight down this stretch. `?view=aerial` gives context; `?view=photo` is the **control** that must still show the unchanged HTU entrance; `?view=street` is secondary.

- **Road:** the carriageway edge, markings, kerb/gutter and building-to-ground transition over that z-range (`src/scene/street.ts`, `src/scene/approach.ts`, `src/scene/grounds.ts`). Add profile depth, drainage and subtle wear without moving the drivable surface or changing `src/ground.ts` heights / collision.
- **Facade:** one roadside shopfront in the existing strip (`src/scene/shops.ts:54-113`), chosen as the one nearest the representative road section. Add wall plinth/reveal depth, roof edge/fascia, sill/drainage and awning detail. The HTU gate, auditorium and campus blocks (`buildings.ts`, `gate.ts`) are deliberately **not** touched in stage 1. (The initial draft named a `buildings.ts` "academic wing"; that file holds only the auditorium/Asogli blocks ~150 m from the junction and cannot appear in the same screenshot. Corrected by the builder.)
- **Kiosk:** one vendor kiosk in `src/scene/market.ts` within that z-range — panel joints, hatch/counter thickness, roof overhang, bracing, attaching to the existing container texture; no new GLB. Which instance is the builder's call.
- **Keke:** the shared model/materials in `src/scene/keke.ts` — material roughness/glass/metal/tyre response, mirrors/lights/interior details attached to existing nodes, better contact shadow. The fleet uses `BatchedMesh`es, so "one vehicle" here means one model everywhere, **not** one instance: this avoids extra draw calls, at the cost of being visible in all keke views. Do not modify `public/models/keke.glb`, its node names, size, seats or colliders (`tests/keke.test.ts` guards these).

### 1b. Shared lighting foundation (captured separately so its effect is measurable)

- Generate PMREM from the existing HDR in `src/scene/sky.ts` and set `scene.environment` at a restrained intensity; keep `scene.background` as the photograph. The cars and keke already have explicit `skyReflection()` env maps, which `scene.environment` does **not** override; leave those in place to avoid double reflections, and scale `scene.environmentIntensity` with `DayClock.darkness` (`src/scene/dayclock.ts`) so PBR surfaces do not glow at night. `cars.ts` and `dayclock.ts` are in scope only for that one intensity line.
- Add cheap, soft occlusion **to the representative section only** — instanced/decal-style contact darkening under the chosen shopfront, kiosk and roadside objects, extending the approach already used for kekes (`keke.ts:783-820`). No world-wide decals and no real-time shadow maps in stage 1: global transparent overdraw would break the HD 520 budget and destroy the isolation of the comparison.
- **PBR boundary:** convert only the stage-1 surfaces to `MeshStandardMaterial`, using scoped material instances and, where a surface is baked into a shared Lambert batch (street, kiosks), splitting that **one batch** into a small PBR batch plus the unchanged remainder (budget: at most 3 extra draw calls). Do **not** change the whole-world helpers `plasterMaterial`, `containerMaterial`, `groundMaterial`, `surfaceMaterial` etc. in `nature.ts` — that would silently become the rejected global overhaul. Physically plausible roughness, the already-loaded normal maps (`asphalt`, `concrete`, `plaster`, `container_side`), colour, tiling and colour-space discipline are preserved from `nature.ts`.
- Leave tone mapping, exposure, AA, DPR governor and fog range unchanged until the screenshots are compared. Any change there is a separate, later, measured step.

## Verification

1. Capture with the **same in-app Chromium / ANGLE Intel HD 520** used for the baseline, at the same 1000×764 viewport and fixed cameras: `?view=junction` (primary), `?view=photo` (unchanged-gate control), `?view=aerial`, `?view=street`. Save as `docs/visual-review/stage1a-*.jpeg` and `stage1b-*.jpeg` via the existing `?view=` + in-app browser screenshot mechanism; no new capture tooling is added. Compare with `baseline-*.jpeg`. The person must look at the JPEGs — automated metrics support but do not replace looking. Baseline image stats (mean RGB / mean edge response): street 97.8/95.9/101.9 / 11.46, junction 118.4/117.9/125.5 / 12.88, photo 99.5/104.8/107.6 / 12.83, aerial 105.5/111.9/98.3 / 16.92.
2. Run `npm test`, `npm run typecheck`, `npm run build`; require 290/290, no type errors, successful build.
3. Performance gate versus baseline 125 draw calls / 271,277 triangles / 239 MB heap: **≤ +6 draw calls, ≤ +35% triangles, ≤ +25 MB heap** in the primary view. HUD FPS from automation is not a gate (covered-window throttle, `main.ts:426`).
4. Report exactly what changed and what remains unfinished.

## Deferred (not in stage 1)

- World-wide PBR conversion, road/building detail beyond the one section, Blender model work, car/taxi/trotro modelling, tree trunk remodelling.
- Character presentation: Ghanaian prints, dressing player/remote players, NPC per-foot ground contact, idle variation — all via the existing rig/pipeline, never a system replacement (`outfits.ts`, `character.ts`, `crowdView.ts`).
- Wiring the dead quality settings into the renderer (`settings.ts:51-66` vs `main.ts:70-76`), real shadow maps, post-processing, and the day/night sky mismatch.

## Left to the builder's judgement

- Exact colour/roughness values and how much contact darkening is "subtle but visible", settled by the screenshot comparison.
- Which single vendor kiosk instance is closest to the representative road section, chosen from the existing placements without moving any of them.
