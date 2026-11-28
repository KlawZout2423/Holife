# What the world is made of, and why

Every thing in Ho Life that stands for something real in Ho, with the asset it uses, where that came from, and
why that one. The rule (23 November 2026): use the best real asset there is for each real thing; where no
library has it (Ghanaian windows, a keke, a polytank), model it in Blender at real size; people are Microsoft
Rocketbox. Nothing ships that the game doesn't show.

Sources and licences: Poly Haven is CC0 (public domain). SRTM elevation is public domain (USGS/NASA). Sentinel-2
cloudless 2016 by EOX IT Services GmbH is CC BY 4.0 (credit below). Microsoft Rocketbox is MIT. OpenStreetMap
data is ODbL. Everything made in Blender here is the project's own.

## Sky, sun and land

| Real thing | Asset | Source | Why this one |
| --- | --- | --- | --- |
| The sky over Ho | *Kloofendal 48d Partly Cloudy (Pure Sky)*, 2K HDR | Poly Haven, Greg Zaal | Fair-weather cumulus in a pale sky: Ho between the rains and the harmattan. A photographed sky, not a gradient. |
| The sun | The real sun over the HTU gate at 09:33 GMT, 23 November: 47.9° up, bearing 130.6° (south-east) | Computed (`sky.ts` `solarPosition`, NOAA formula) | Chosen so it stands exactly where the sky photo's own sun is (47.9°, measured by `tools/hdr_sun.py`); the photo is turned to put its sun on that bearing. Light, shading and the bright patch of sky all agree, and agree with Ho. The old light came from the east-north-east, where the November sun never is at this latitude. |
| Haze and fog | The sky photo's own horizon colour | Measured from the photo | The town's fog, the distant land's haze and the sky's horizon are one colour, so they meet without a line. |
| The Ho hills, Mount Adaklu, the plains to the Volta | Real elevation, 24 km round, with the Earth's curve | SRTM (Mapzen/Tilezen Terrarium tiles) | Their real heights and places: the hills rise 2-3° over the north and north-west skyline 3-5 km off, Adaklu 434 m above the town 11 km south-south-east. These replace a ring of green cones. |
| The colour of that land | Satellite picture, 24 m a pixel | Sentinel-2 cloudless 2016, EOX (CC BY 4.0) | Real forest, farmland and town. The 2017 layer is blank over Ghana and later years are non-commercial. |

`tools/terrain_extract.py` fetches and resamples both onto the scene's axes; `src/scene/terrain.ts` draws it.
`src/scene/sky.ts` has the sun, the light and the sky.

## Buildings

| Real thing | Asset | Source | Why this one |
| --- | --- | --- | --- |
| Walls of houses and HTU blocks | *Painted Plaster Wall* photo, 2 m tile, tinted to each building's paint | Poly Haven, Amal Kumar | Ho builds in sandcrete block rendered in cement and painted. A near-white paint photo keeps every colour already chosen. |
| Red earth up the foot of walls | Shader: laterite colour over the bottom 0.2-0.75 m, varying along the wall | Own | Rain throws red laterite up every wall in Ho. |
| Older town roofs | *Corrugated Iron* photo, corrugations running down each slope | Poly Haven, Dimitrios Savva, Jenelle van Heerden | Galvanised "zinc" sheets, rusted brown or still grey. |
| Newer house roofs, HTU blocks, the octagon | *Box Profile Metal Sheet* photo, made neutral grey and tinted | Poly Haven, Amal Kumar | Long-span aluminium roofing in its box profile: red, blue, green, grey. |
| Flat roofs | *Concrete Floor 02* photo | Poly Haven, Rob Tuytel | Concrete slab roofs. |
| Windows | Blender-made, rendered into an atlas (`public/textures/openings/atlas.jpg`) | Own (`tools/blender/build_openings.py`) | No library has Ghanaian windows. Four kinds: frosted naco louvres behind black burglar-proof bars with the usual diamond pattern and a print curtain inside (older houses), bronze sliding windows behind bars (newer houses), green wooden louvre shutters (older houses), clear louvres behind white bars (HTU blocks). |
| Doors | Same atlas | Own | Painted steel security doors with a grille (most houses, in green, blue, maroon, grey, black or cream), mahogany panel doors, and the campus blocks' aluminium double doors. |
| Which building gets which | A long-span roof means a newer house: sliding windows. Rusted zinc means older: louvres or shutters. | `openings.ts` | Roofs, windows and doors tell the same story about a house's age. |
| GCB Bank | Built in code (`modern.ts`) from the user's photo of GCB's branch design (24 Nov 2026): white fascia with a yellow line, a white canopy with downlights over glass doors, two "cash" ATMs in charcoal panels between yellow strips, the yellow panels, a welcome board, perforated screens, the lit sign box (yellow eagle, blue letters) on the corner, lit bollards, a paved forecourt | Own, [photo] look, [guess] sizes | Ghana's new bank branches are aluminium composite panels and glass, not painted block. The sign art is drawn in code, not copied from GCB's files. |
| Zenith Bank, the Student Loan Office, the E-Library | The same kit (`modern.ts` FACADES): silver panels and a red line (Zenith), white and blue-grey (the loan office), dark grey frames (the E-Library) | Own, [guess] all | No photos yet. One line in `FOOTPRINTS.fromList` (`facade`) makes any building modern. |
| Shopfront glass | Clear, faintly green glass that turns to a mirror at a glancing angle and in the distance | Own shader on a physical material | Real glass is clear face-on and reflective edge-on; far off, the insides behind it are no longer drawn. |
| Mirror glass, aluminium panels | Physical materials reflecting the sky photo (Kloofendal, above), with drawn frame and joint lines | Own | They show the real clouds over Ho, turned and dimmed with the time of day (stage1Materials.ts). |
| Banking halls | A counter with a screen at each window, the bank's colour on the wall behind, tellers' chairs, two rows of waiting chairs (places to sit) | Own, [guess] layout (`interiors.ts` bankHall) | What you see through the glass. |
| Inside the G. M. Afeti Auditorium | Shaped in code for now (`auditorium.ts`): plaster walls (the photo above), boxes for the seats, stage and furniture, a canvas curtain and flag | Own, [guess] layout | It had to be walked into first. There are no photos of the inside, so it's laid out as Ghanaian university halls usually are. Still to make real: a Blender theatre seat, Poly Haven wood, tile and fabric for the stage, floor and curtain. |
| The auditorium's windows, glass fronts and doors | Drawn in code into one picture sheet (`afeti.ts` Glazing): mill-finish aluminium frames, tinted glass with the sky in it, brown curtains drawn in some; a second sheet for what glows after dark (the panes of about half the windows, the porch's glass fronts) | Own, [photo] the user's photos of 2026-11-25, by day and close at night | The user asked for the auditorium in detail, "so that people see it and feel at home": its aluminium windows and lit rooms at night are much of how it looks. Drawn in code so the glow can follow the panes exactly; a Blender render of the same frames (like the openings atlas) would be the next step up. |
| Glass block (the stair towers) | Drawn in code (`afeti.ts`): blocks about 0.29 m, pale blue with a ripple, white joints, a cream pier every 2.3 m; glowing when the stairs are lit | Own, [photo] the user's close shots of the towers | No CC0 glass-block texture matched these big pale blocks with white joints. |
| The porch's balcony front | Plaster with two rows of rounded slots cut through it (a cut-out picture, `afeti.ts`), on a curved strip | Own, [photo] | The slots are see-through in the photos, so they are holes, not paint. |
| The university's board by the auditorium's gate-side door | Drawn in code (`afeti.ts` htuBoard): crest and name on a silver strip, the vision, mission and core values in white on navy | Own, [photo] the user's close shot at night (2026-11-25); the words as far as it reads them | A sign of the university's own, with words on it: drawn so the words stay sharp, nothing like it exists to download. |
| The Norfolk Island pine by the gate-side walkways | Built in code (`afeti.ts` norfolkPine): a trunk and whorls of flat, drooping branch sprays | Own, [photo] the user's close shot at night and the 2021 photo from the boulevard | The tree kit (`trees.ts`) has shade trees and palms only; a Norfolk pine's tiers are its whole look and are simple to build. A CC0 araucaria model would be the step up. |
| The Asogli Complex's outside windows, its tower's name, its arches, its railings | The auditorium's glazing sheet (`afeti.ts` Glazing) for its windows and glass doors, lit after dark; "V / ASOGLI COMPLEX" drawn in code on the tower; the loggias' arches real openings in the wall with round heads cut by a drawn alpha map, the ground floor's arched windows drawn with fanlights and grilles; the ground floor corridors' white railings a drawn texture of bars (`asogli.ts`) | Own, [photo] the user's photos at night (2026-11-25) and 2021, the drone shot | The same aluminium windows as the auditorium, so the two read as one campus; the photos show both full of lit rooms in the evening. Open arches and corridors with depth, not painted ones: the block is seen from every side across the boulevard. |
| Drapes and the cloth round the columns | Tapering cloths in the university's blue and in white, hung from the walkways' railings (`afeti.ts` drape), blue cloth round the columns | Own, [photo] the user's close shots at night (2026-11-25) | They were up when the user took the photos (for a ceremony): part of how the building looks to them now. |

## Ground

| Real thing | Asset | Source | Why this one |
| --- | --- | --- | --- |
| Bare earth | *Cracked Red Ground* photo laid over the painted earth's patches | Poly Haven, Amal Kumar | Ho's laterite, dry and cracked in November. |
| Roads | *Asphalt 01* | Poly Haven | Tarmac on Poly Road and the campus roads. |
| Walkways, gutters, slabs in town | *Concrete Floor 02* | Poly Haven | Poured concrete. |
| HTU's walks, drives, car parks and the auditorium's forecourt | *Patterned Concrete Pavers*, 1.8 m tile, matched to a grey with a little rose in it; white-painted kerbs in code (`paving.ts`) | Poly Haven | The user's drone photo of the forecourt, and the user (2026-11-25): the paving is "not red but kind of greyish", grey zig-zag interlocking concrete pavers as laid all over Ghana, between white kerbs. The user's own photos the same evening, measured against the white kerbs beside them, have a touch of red in the grey. |
| Globe lamps and bins by the walks | Shaped in code (`paving.ts`): a white globe on a dark post, a blue drum with a black lid | Own | From the 2021 photo of the walks across the lawn. Lit after dark (`nightLights.ts`, kind `globe`). |
| Lawns | Painted in code, with grass tufts round the player | Own | No CC0 grass photo matches the campus's mixed lawn yet (open question). |

## The street

| Real thing | Asset | Source | Why this one |
| --- | --- | --- | --- |
| Compound walls left bare | *Concrete Block Wall* photo | Poly Haven, Charlotte Baglioni | Most compound walls in Ho are unplastered sandcrete blocks. |
| Compound walls finished | Painted plaster, as the houses | Poly Haven | |
| Kiosks | *Container Side* photo, made neutral grey, in the kiosk's paint | Poly Haven, Dimitrios Savva | Kiosks on Poly Road are converted shipping containers and corrugated steel boxes. |
| Plastic chairs (drinking spots, sitting rooms) | *Plastic Monobloc Chair 01* | Poly Haven | The white (red, blue, green) chair at every drinking spot, chop bar and funeral. |
| Water gallons | *Plastic Jerrycan*, recoloured yellow | Poly Haven | The yellow "Kufuor gallon"; Poly Haven's is red. Under polytank stands, by food sellers, behind chop bar counters. |
| Pots | *Enamel Pot 01*, scaled to a seller's pot | Poly Haven | Food sellers keep waakye, rice and stew in enamel pots. |
| Gas | *Small LPG Tank* | Poly Haven | Chop bars cook on gas. |
| Drinks | *Plastic Crate 01*, stacked | Poly Haven | Crates of minerals and beer at a drinking spot. |
| Sellers' stools | *Wooden Stool 01* | Poly Haven | |
| Produce | *Yellow Onion*, *Sweet Potato*, *Lemon* (for citrus), *Avocado*, heaped in basins and *Wicker Basket 01* | Poly Haven | What table-top sellers heap up, with the Blender-made tomatoes, peppers and garden eggs below. |
| Coal pot | Blender-made (`tools/blender/ghana_models.py`): a bowl on a waisted stand with an air door and three lugs, charcoal glowing round the pot on it | Own | The charcoal stove every food seller cooks on; no library has one. |
| Polytank | Blender-made: a black 1,000-litre tank, ribbed, domed, with a screw lid and an outlet | Own | On a stand in the back corner of most compounds. |
| Tomatoes, scotch bonnets, garden eggs, yam | Blender-made, plain colours from the props atlas's palette | Own | The commonest things on a Ho seller's table, which no CC0 library has. Peppers come yellow and red; yam lies in front of the table. |
| Khebab grill, umbrellas, benches, poles | Built in code | Own | Candidates for Blender next. |
| Kekes | Blender-made (`tools/build_keke.py`, `public/models/keke.glb`) | Own (another session, 23 Nov) | Ho's three-wheel taxis. |
| Saloons, hatchbacks, taxis | Built in code (`cars.ts`): lofted bodies sized as a Toyota Corolla and a Vitz, with current-model details (slim LED headlamps with a light strip, a wide black grille with a chrome bar, ten-spoke two-tone alloys, body-coloured mirrors, a fin aerial); taxis in Ghana's orange-yellow corners | Own | |
| SUVs | Same, sized as a Toyota RAV4 (2019 on): 4.6 m, high bonnet, upright tailgate, roof rails, a light bar across the back | Own, [guess] | The commonest new private car on Ho's roads. |
| Pickups | Same, sized as a Toyota Hilux double cab: 5.33 m, its bed under a black cover, side steps, a chrome rear bumper | Own, [guess] | The workhorse of every Ghanaian town. |
| Car paint | Metallic paint under a clear coat, reflecting the sky photo | Own (physical material) | A new car's two reflections: the sharp lacquer over the softer coloured metal. |
| Trotros | Same, sized as a Toyota HiAce, the older look | Own | Ho's trotros are older vans. |
| Audi R8, Mustang GT500, bus | Downloaded models, converted to `public/models/r8.glb`, `gt500.glb`, `bus.glb` by `tools/build_vehicle_glbs.py` (Blender 5.1) | User's downloads in `C:\Users\Eugene\Downloads` (`r8.obj` + `r8.textures\`, `upload.fbx`, `bus_byjoao3DModels.fbx`); licence unverified | Local prototype use only; no redistribution claim. The R8's ASCII FBX does not import in Blender 5.1, so its OBJ is authoritative; its `.mtl` is missing, so the converter gives each named material a real finish (Tango red metallic, carbon, alloy rims, tan cabin). `upload.fbx` embeds lights that trip a Cycles import bug, so the converter stubs the FBX light reader; it was modelled ~1.4x too big and is scaled to the real GT500's 2.72 m wheelbase (painted Ford Performance Blue with white stripes). The bus's texture files are not in the download; its livery comes from the mesh's own colour layer. The R8 faced backwards in the old build (its nose is at Blender -y like the others), and had no steering wheel (the build adds one). Each car keeps most of its real geometry (weld, flat areas dissolved, a gentle mirrored collapse; inside-out parts turned round): CurioMesh was tried and tore these thin-panelled CAD models (42% view change on the R8). One material per car: a palette texture gives every part its finish (colour, roughness/metalness, clear coat), Cycles ambient occlusion is in the vertex colours, so it stays one draw call per kind. Doors are separate hinged pieces (the GT500's own door parts; the R8's and the coach's cut along straight shut lines); cabins are solid from inside, windows clear from inside. The bus's ID-mask colour layer is mapped to a designed pearl-white coach livery. |

The three cars are decimated to 11k-20k triangles each, bake their source materials into one vertex-coloured material,
and carry separate wheel nodes plus seat empties. They are driven in code (`vehicleSpecs.ts`, `vehicleFleets.ts`,
`driving.ts`) with front +z, ground y = 0 and real-metre dimensions. No licence is asserted for these three files.

The props are cut down to 60-900 triangles and share one colour atlas (`tools/blender/build_props.py`,
`public/models/props.glb`, `props-atlas.jpg`), so all of them bake into one mesh per 48 m square near the camera.
`public/models/PROPS-CREDITS.md` lists each one.

## Trees

| Real thing | Asset | Source | Why this one |
| --- | --- | --- | --- |
| Mango (the broad shade trees) | Leaves modelled in Blender at real size and rendered from above (`tools/blender/build_leaves.py`, `public/textures/leaves/broad.png`) | Own | Leathery 18-32 cm leaves crowded in rosettes at the twig ends, with the copper-red young leaves mango trees flush. |
| Neem (the taller trees) | Same, `fine.png` | Own | Compound leaves of toothed, sickle-shaped leaflets. |
| Coconut palms | Same, `frond.png` | Own | A frond's narrow pinnae angled to the tip and drooping, some torn, some dry. |
| Bark | *Bark Brown 02*, *Palm Tree Bark* | Poly Haven | |

## Standing on the ground

People stand on whatever is drawn under them (`src/ground.ts`, `WorldInfo.ground`): tarmac 6 cm up, road lines 8,
paving 4, lawn 2, gutter slabs 9, indoor floors. `tests/ground.test.ts` checks that, and that no two different-looking
flat surfaces share a height where they overlap (they would flicker).

## People

| Real thing | Asset | Source | Why this one |
| --- | --- | --- | --- |
| The player and townspeople | Microsoft Rocketbox avatars, 5 clips each | Microsoft (MIT) | Real proportions and motion that 50 of hold 48 FPS on the HD 520. Ghanaian dress is still missing (open question). |
| The Rector | MPFB (MakeHuman) build | Own | |
| A young student who dresses fly (`fly_male_01.glb`, avatar "Student (Fly)") | MPFB body (MakeHuman young African male skin, brown eyes, brows, lashes) with clothes, twists and jewellery made in Blender: oversized cream tee with a kente band and trims, black cargo joggers, white/black/gold high-tops, gold chain, watch, studs. Clips: Rocketbox (idle, cool walk, run, sprint, sit, wave, cool talk, cool dance) and CMU mocap (13_42 jump, 01_02 climb, 79_06 handshake) retargeted onto the MPFB game rig | Own build; MakeHuman assets CC0; Rocketbox MIT; CMU Graphics Lab Motion Capture Database (free for any use) | The user asked for a custom fly young man who sits, jumps, climbs, shakes hands, talks, waves and walks. Built by `HoLife-rocketbox-spike/tools/fly_a_body.py`, `fly_b_outfit.py` (cloth-draped garments, baked normals, one 2048 atlas), `fly_c_anims.py` (retarget, jump cut at take-off and touch-down, climb root path out, GLB). 34.8k triangles, 4.8 MB: one player, not a crowd. The tee below the waist takes the joggers' weights (smoothed), so the legs don't come through it; four hem bones swing on springs in the game (character.ts). |

## Open questions

- Lawns and plantain have no CC0 photo or model yet.
- The auditorium's inside is a guess: photos of the hall, stage and seats would settle its layout and look.
- The tree trunks and branches are still shaped in code (trees.ts); only their leaves are rendered.
- Townspeople wear Rocketbox's suits and sportswear; Ghanaian prints (kente, wax print) on their clothes would
  be a texture swap in the Rocketbox pipeline.
- The sky is one moment (09:33 on 23 November). The sun's position is computed, so a day/night cycle needs
  only more sky photos (or a sky model) for other hours.

## Credits

- Sky: "Kloofendal 48d Partly Cloudy (Pure Sky)" by Greg Zaal, Poly Haven, CC0.
- Land colour: Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus
  Sentinel data 2016), CC BY 4.0.
- Land elevation: SRTM, courtesy of the U.S. Geological Survey, via Mapzen/Tilezen terrain tiles on AWS.
- Textures and props: Poly Haven, CC0. Authors are listed in `public/textures/CREDITS.md` and
  `public/models/PROPS-CREDITS.md`.
- Motion capture (the fly student's jump, climb and handshake): the data used in this project was obtained from
  mocap.cs.cmu.edu; the database was created with funding from NSF EIA-0196217.
