# 29 November GLBs as decoration of existing gameplay

Date: 29 November 2026  
Status: proposed; approach chosen by the user, awaiting design approval  
Approach: **A — decorate existing gameplay, add no new mechanics**

## Intent

The user added twenty GLB files in `C:\Users\Eugene\Downloads` on 29 November 2026. Nineteen are unique; `glass-bus-shelter-v1-lod1 (1).glb` is byte-identical to `glass-bus-shelter-v1-lod1.glb` and is counted once. Every file embeds `asset.copyright = "CC0 1.0, https://tevy.dev"`, but none ships a separate licence file. Two small UI MP3s arrived with them, and the user asked to add the sounds if possible. The user chose approach A: use the models to decorate the places where the game already has enterable shops, a shelter and a pitch. This batch must not add gameplay systems or change the map contracts.

## Goals

1. Every one of the nineteen unique GLBs appears in the running game.
2. The models are converted locally into a plain, mobile-friendly GLB with one baked material per family and embedded textures. No runtime decoder is added.
3. The shop, office, shelter, pitch and street models decorate the existing enterable shops, existing bus-stop scenery and existing OSM pitch. No new enterable bay, trade kind, NPC, ball, score, fare, seat or interaction is introduced.
4. The uncommitted tree, peer work, bus passenger-camera fix and all existing gameplay contracts remain untouched.
5. Add the two new UI MP3s as optional one-shot samples with the existing procedural Web Audio engine as the fallback.

## Non-goals

- No merge, reset, stash, revert, overwrite, install, download, config or environment change, force push, deploy, commit or push.
- No change to `APPROACH.road`, `BOUNDS`, `MIRAGE`, bus routes, ground extents or peer map/layout work.
- No edit to `src/scene/layout.ts`, `src/scene/approach.ts` or `src/scene/grounds.ts`.
- No new solid collider on a road, gate lane or bus lane; no new seat, `indoors`, `floor`, `ground`, `fixtures`, `lamps` or route metadata.
- No new bus waiting/fare prompt and no physical bus stop at the downloaded shelter. The existing Mirage shelter and its real seats stay exactly as they are.
- No playable football mechanic. The existing OSM goals keep their four solid posts and the existing cosmetic footballer ball prop.
- No `scene.environment`. The real Ho sky stays `scene.background`; no blanket environment map is applied to stage-1 materials.

## Constraints

- Blender 5.1 and the installed Node/Three.js dependencies are the only tools. Nothing is installed or downloaded.
- Raw downloads are decoded only into `tools/.cache/`; only baked output goes into `public/`.
- The shipped GLB has embedded buffers/images, no external URIs, one mesh and one material per family.
- Source models require `EXT_meshopt_compression` and `KHR_texture_basisu`. The app has no `MeshoptDecoder` or `KTX2Loader`, and Blender cannot import Meshopt-compressed GLBs, so offline decoding and baking are mandatory.
- Attribution wording: the files declare CC0 1.0 metadata from tevy.dev, but no separate `LICENSE` was bundled. The ledger must say “user’s download; local prototype use only; no redistribution claim” and must not assert a broader licence than the embedded metadata.

## Approaches considered

1. **A — Decorate existing gameplay (chosen).** Convert and place all nineteen models as visual-only detail in places the player can already reach. No new state machines, prompts, routes or colliders. This satisfies the user's “use them” request with the smallest blast radius.
2. **B — Bounded gameplay additions.** Furnish shops, add a Mirage/UHAS waiting spot and a small kick-and-score loop. The user chose A instead; this would add new mechanics and tests outside the current asset batch.
3. **C — Full new systems.** A fourth enterable shop with NPCs/trade, rerouting buses to the physical shelter, and football with keepers/rewards. Rejected because it conflicts with the earlier no-route/no-new-boundary constraints and is disproportionately risky.

Conversion alternatives were also considered: loading the compressed GLBs directly would need new runtime decoders and extra mobile memory; shipping raw multi-million-triangle sources would break the frame budget. Both were rejected.

## Decisions

### Conversion

- Add `tools/decode_tevy_compressed_glbs.mjs`: reads each source GLB, decompresses `EXT_meshopt_compression` buffer views with the already installed `meshoptimizer` decoder, rewrites them as ordinary buffer views, removes Meshopt from `extensionsUsed`/`extensionsRequired`, and writes a plain GLB to `tools/.cache/nov29_decor/`. KTX2 images remain embedded at this stage.
- Add `tools/blender/build_29_nov_decor.py`: imports one decoded source at a time, applies node transforms, decimates to the budget below, joins parts in source proportion, normalises to the real size, bakes colour/roughness/metalness into one atlas with Cycles, replaces all slots with one `${family}_baked` material, and exports one combined GLB with `export_yup=True`, no animations, cameras, lights, skins or external URIs.
- `tools/build_27_28_assets.py` keeps ownership of local conversions and gains a `nov29` phase that calls the decoder and Blender helper. The converter reports exact output bytes, triangles, atlas dimensions and real-world bounds.
- If Blender 5.1 cannot import the decoded KTX2 textures, stop before shipping anything and ask the user. Do not install a transcoder or invent textures.

### Family budgets and allocation

Sizes below are source bytes/source triangles from the GLB headers; final triangles are ceilings. Atlas sizes are embedded JPEG or PNG textures, one per family.

| Family | Source | Source tris | Final ceiling | Atlas | Allocation |
| --- | --- | ---: | ---: | ---: | --- |
| `apartmentBlock` | `apartment-block-v2-lod0.glb` 1,231,140 | 53,690 | 16,000 | 1024 | Empty-lot building backdrop; recentre from its authored y=129–180 to ground. |
| `billboardTower` | `billboard-tower-v2-lod0.glb` 807,576 | 8,334 | 7,000 | 512 | Existing commercial street edge. |
| `movingBoxes` | `cardboard-moving-boxes-v1-lod0.glb` 680,044 | 5,232 | 4,500 | 512 | Already-enterable shop stockroom corners. |
| `cornerSofa` | `corner-sofa-v1-lod0.glb` 12,492,884 | 120,042 | 20,000 | 1024 | Lounge/room decoration in an already-enterable building. |
| `drainChannel` | `covered-drain-channel-2-m-v1-lod0.glb` 256,700 | 270 | 300 | 512 | Existing pavement edge; decorative only. |
| `cubiclePod` | `cubicle-pod-v2-lod0.glb` 1,225,160 | 61,476 | 18,000 | 1024 | Office interior detail in an already-enterable building. |
| `doubleBed` | `double-bed-v1-lod0.glb` 1,056,856 | 18,768 | 8,000 | 512 | Residence interior detail in an already-enterable building. |
| `footballGoal` | `football-goal-v1-lod0.glb` 292,380 | 9,060 | 6,000 | 512 | Visual copy beside the existing OSM goal; the original four solid posts remain. |
| `footballPitch` | `football-pitch-v1-lod0.glb` 2,328,476 | 882 | 900 | 1024 | Flat 111 × 74 m decoration over the existing OSM pitch; never walkable ground. |
| `glassShelter` | `glass-bus-shelter-v1-lod1.glb` 1,089,776 | 12,688 | 8,000 | 1024 | Visual shelter copy at the existing HTU Poly Road Mirage stop; no route, seat or collider change. The `(1)` copy is an identical duplicate and is not shipped. |
| `groceryShelves` | `grocery-shelf-run-v2-lod0.glb` 1,239,408 | 50,174 | 14,000 | 1024 | Produce shop interior detail. |
| `trafficSignal` | `horizontal-traffic-signal-v1-lod1.glb` 266,160 | 1,664 | 2,000 | 512 | Roadside scenery clear of gate and bus lanes. |
| `newsstand` | `newsstand-kiosk-v1-lod0.glb` 835,772 | 2,876 | 3,000 | 512 | Market/shop-strip scenery clear of walkways. |
| `laserPrinter` | `office-laser-printer-v1-lod0.glb` 163,932 | 4,754 | 4,000 | 512 | Office interior detail. |
| `produceDisplay` | `produce-display-v2-lod0.glb` 1,136,592 | 38,634 | 12,000 | 1024 | Produce shop interior detail. |
| `rooftopCondensers` | `rooftop-condenser-pair-v1-lod0.glb` 83,180 | 316 | 350 | 512 | Existing roof edge scenery. |
| `rooftopDish` | `rooftop-satellite-dish-large-v1-lod0.glb` 73,020 | 748 | 800 | 512 | Existing roof edge scenery. |
| `storefront` | `storefront-module-v2-lod0.glb` 287,016 | 1,348 | 1,400 | 512 | Shopfront decoration beside already-enterable bays. |
| `wallClock` | `wall-clock-v1-lod0.glb` 166,220 | 3,106 | 3,200 | 512 | Office/shop interior detail. |

Total final-triangle ceiling: 129,450. Target shipped GLB size: below 20 MB. Exact output bytes, atlas sizes and real dimensions are recorded by the converter and copied into `docs/assets.md`.

### 29 November UI sounds

| Download | Bytes | Clean public name | Use |
| --- | ---: | --- | --- |
| `alexis_gaming_cam-accepter-1-394922.mp3` | 23,808 | `public/audio/camera-accept.mp3` | Short accept/click one-shot on F and touch prompt interactions. |
| `universfield-new-notification-09-352705.mp3` | 36,864 | `public/audio/notification-chime.mp3` | Notification one-shot for priority toasts (critical, interaction, mission and achievement). |

Both files are copied byte-for-byte. They join the existing lazy sample layer in `src/audio.ts` under a new `ui(kind)` method. The sample is fetched only after a user gesture, cached, and capped by the existing four-one-shot limit; procedural click/chime synthesis remains audible when a file is missing or undecodable. `src/ui/toast.ts` receives the active engine through `setUiSound()` rather than creating its own `AudioContext`. No ambience bed, engine voice or file other than the two clips is added. Licence wording is the same “user’s download; local prototype use only; no redistribution claim”; no broader claim is made.

### Runtime

- Add `src/scene/nov29Decor.ts` with a `DETAIL_BUDGETS`-style name→ceiling table and an empty holder named `29 November downloaded decoration (visual copies)`. It writes only `userData.decor`; it never writes globally consumed keys.
- Call the builder once from `src/world.ts` immediately after the existing `buildDownloadedDetails()` call. The browser loads `models/29-nov-decor.glb` once, copies meshes by family name, shares geometry/material, and uses `frustumCulled = true`. Node/tests see only the empty holder and placement data.
- Placement helpers reuse existing exports from `layout.ts`, `approach.ts`, `grounds.ts` and `terrainField.ts`. Those files are imported, not edited.
- Every placement uses existing safe-area checks: `roadDistance(...) > 1`, gate approach clear where required, no overlapping walkable ground, and no more than one visual copy of the duplicate shelter.
- The holder's meshes are visual copies only: they are excluded from `collidersFromScene`, `ringsFromScene`, `seatsFromScene`, `GroundHeights`, `Indoors`, `Occluders`, fleet maps and fare stops.

## Files to touch

- New: `tools/decode_tevy_compressed_glbs.mjs`, `tools/blender/build_29_nov_decor.py`, `public/models/29-nov-decor.glb`, `public/models/NOV29-CREDITS.md`, `src/scene/nov29Decor.ts`, `tests/nov29Decor.test.ts`, `public/audio/camera-accept.mp3`, `public/audio/notification-chime.mp3`, `tests/uiSounds.test.ts`.
- Modify: `tools/build_27_28_assets.py` (new phase), `src/world.ts` (one builder call), `src/audio.ts` (two URLs plus `ui(kind)`), `src/ui/toast.ts` (`setUiSound()`), `src/main.ts` (install UI sound and play accept on F/touch), `tests/assets.test.ts` (shipped-file list), `tests/downloadedSounds.test.ts` (15-sample list), `docs/assets.md` (new ledger sections).
- Leave alone: `src/scene/layout.ts`, `src/scene/approach.ts`, `src/scene/grounds.ts`, bus route/seating/fleet files, and all peer-owned untracked files not listed above.

## Verification

- `tests/nov29Decor.test.ts`: parses the real GLB; checks file size, exact family names, one primitive and one material per family, triangle ceilings, embedded buffers/images, no external URIs, distinct atlas textures, placement count, finite transforms, road/gate clearance, recentred apartment bounds, no globally consumed `userData` keys, and zero runtime holder children in Node.
- `tests/assets.test.ts`: every new shipped file exists and has the `glTF` header.
- Focused suites: assets, ground, nature, mirage, interiors, street, seating, busLine, downloadedDetails, camera, vehicle, character, animation, audio, downloadedSounds, uiSounds, crowd and the new decor suite.
- Full gate: `npm test`, `npm run typecheck`, `npm run build`, `git diff --check`. No test may be weakened.
- Browser check: all nineteen families visible in their intended places, no console errors, and no FPS regression. The user must visually confirm the earlier bus passenger view separately; geometry and console checks do not count as visual success.

## Left to the builder

- Exact final triangle counts, embedded atlas dimensions, output GLB bytes and real-world bounds, provided every family stays under its ceiling.
- Exact placement coordinates within the named areas, provided all clearance assertions pass and no protected file is edited.
- The precise KTX2-to-Blender handling, provided no tool is installed and no texture is invented.

## Approval

Approved approach: A, chosen by the user on 29 November 2026. The user also asked on 29 November 2026 to add the two new UI sounds if possible; they are included in this approved scope.
