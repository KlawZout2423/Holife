# What the world is made of, and why

Every thing in Ho Life that stands for something real in Ho, with the asset it uses, where that came from, and
why that one. The rule (23 November 2026): use the best real asset there is for each real thing; where no
library has it (Ghanaian windows, a keke, a polytank), model it in Blender at real size; people are Microsoft
Rocketbox. Nothing ships that the game doesn't show.

Sources and licences: Poly Haven is CC0 (public domain). SRTM elevation is public domain (USGS/NASA). Copernicus
Sentinel-2 data is free to use with credit (below). Microsoft Rocketbox is MIT. OpenStreetMap
data is ODbL. Everything made in Blender here is the project's own.

## Sky, sun and land

| Real thing | Asset | Source | Why this one |
| --- | --- | --- | --- |
| The sky over Ho | *Kloofendal 48d Partly Cloudy (Pure Sky)*, 2K HDR | Poly Haven, Greg Zaal | Fair-weather cumulus in a pale sky: Ho between the rains and the harmattan. A photographed sky, not a gradient. |
| The sun | The real sun over the HTU gate at 09:33 GMT, 23 November: 47.9° up, bearing 130.6° (south-east) | Computed (`sky.ts` `solarPosition`, NOAA formula) | Chosen so it stands exactly where the sky photo's own sun is (47.9°, measured by `tools/hdr_sun.py`); the photo is turned to put its sun on that bearing. Light, shading and the bright patch of sky all agree, and agree with Ho. The old light came from the east-north-east, where the November sun never is at this latitude. |
| Haze and fog | The sky photo's own horizon colour | Measured from the photo | The town's fog, the distant land's haze and the sky's horizon are one colour, so they meet without a line. |
| The Ho hills, Mount Adaklu, the plains to the Volta | Real elevation, 24 km round, with the Earth's curve | SRTM (Mapzen/Tilezen Terrarium tiles) | Their real heights and places: the hills rise 2-3° over the north and north-west skyline 3-5 km off, Adaklu 434 m above the town 11 km south-south-east. These replace a ring of green cones. |
| The colour of that land | Satellite picture of 8 December 2026, 24 m a pixel | Sentinel-2, Copernicus (open archive on AWS) | Ho as it is now, not a 2016 blend: one cloud-free pass, so it shows this year's roads and the dry season's browns. `python -P tools/terrain_extract.py --list` finds newer passes. |
| The ground on the minimap | The same pass, 10 m a pixel | Sentinel-2, Copernicus | The newest picture of the town that may ship with the game. Sharper ones (Google, Esri) may not be copied, and Esri's is from March 2019. |

`tools/terrain_extract.py` fetches and resamples both onto the scene's axes; `src/scene/terrain.ts` draws it.
`src/scene/sky.ts` has the sun, the light and the sky.

## Buildings

| Real thing | Asset | Source | Why this one |
| --- | --- | --- | --- |
| Walls of houses, shops and HTU blocks | Eleven photos packed into one sheet (`public/textures/walls/`, `tools/build_walls.py`) and laid on by one material (`wallKit.ts`): fresh and older paint, flaking, peeling, damp, cement, bare block, roll-up shutters new and rusty, tiles, roofing sheets. Only their light, dark and relief are kept; each building keeps its own paint. Most also have a darker band painted round the foot | Poly Haven, CC0, authors in `public/textures/CREDITS.md` | Ho builds in sandcrete block rendered in cement and painted. The user said the shops looked like coloured cards, then that the first version had too much staining: so walls are mostly clean paint, with faint rain streaks and flaking on a few only. |
| Red earth up the foot of walls | Shader (`wallKit.ts`): a faint laterite colour over the bottom 0.1-0.5 m, varying along the wall | Own | Rain throws red laterite up every wall in Ho. |
| Shop fronts on Poly Road | Built in code (`shops.ts`) with the wall kit: a front 12 cm thick with real holes in it, piers, parapets and copings, lean-tos on posts or a cast slab, sills and hoods, downpipes, name boards printed and stretched in steel frames. The shutters, air conditioners, meter boxes, water tanks, counters and the goods on the aprons are models (`realProps.ts`) | Own, [guess] which businesses | What a row of shops in Ho is made of. The user asked for real things instead of flat pictures. |
| Windows and doors up close | Built in code (`realOpenings.ts`): frames, louvre blades, sliding sashes, timber slats, burglar bars, steel doors with a grille, glass that reflects the sky photo. On the shops always; on houses only within 34 m of the eye (`nearOpenings.ts`), over the picture on the wall. In the rooms you can walk into, the insides of their windows with daylight on the blades, and curtains at home | Own | The town has about 43,000 windows: as pictures they cost nothing, and only the nearest few hundred are ever seen well enough to need more. |
| Older town roofs | *Corrugated Iron* photo, corrugations running down each slope | Poly Haven, Dimitrios Savva, Jenelle van Heerden | Galvanised "zinc" sheets, rusted brown or still grey. |
| Newer house roofs, HTU blocks, the octagon | *Box Profile Metal Sheet* photo, made neutral grey and tinted | Poly Haven, Amal Kumar | Long-span aluminium roofing in its box profile: red, blue, green, grey. |
| Flat roofs | *Concrete Floor 02* photo | Poly Haven, Rob Tuytel | Concrete slab roofs. |
| Windows | Blender-made, rendered into an atlas (`public/textures/openings/atlas.jpg`) | Own (`tools/blender/build_openings.py`) | No library has Ghanaian windows. Four kinds: frosted naco louvres behind black burglar-proof bars with the usual diamond pattern and a print curtain inside (older houses), bronze sliding windows behind bars (newer houses), green wooden louvre shutters (older houses), clear louvres behind white bars (HTU blocks). Blender had nothing to reflect in the glass, so it came out black; `tools/openings_glass.py` paints the sky in. |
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
| Board walls and decks | *Weathered Planks*, 2 m tile, contrast 1.35 | Poly Haven | The Nogora Junction Pub is built of dark, sun-worn upright boards (user's photos 1, 15, 16); flat black boxes read as "drawing". Its deck and a gate up the road use it too. |
| Poles, posts, rafters, fascias | *Rough Wood*, 0.5 m, laid at 0.75 m | Poly Haven | The ECG electricity poles are split, grey-brown treated wood (photos 2, 10, 16). Any colour in `nogora.ts` `WOODEN` takes it. |
| Rusted roofs | *Rusty Corrugated Iron*, 2 m (`SHEETS.rusty`) | Poly Haven | Old zinc gone wholly to rust: the old house on the junction's left corner and the hostel's lean-tos (`nogora.ts` `RUSTY`). |
| Overhead lines | Thin dark rods, 2.2 cm, along each sagging span, plus the old 1-pixel line so they stay seen from afar | Own | The user asked for real cables, not drawn lines. |

## Ground

| Real thing | Asset | Source | Why this one |
| --- | --- | --- | --- |
| Bare earth | Three scans laid on together (`nature.ts` `GROUND_SHADER`, `EARTH_PHOTO`, `DUST_PHOTO`): *Red Dirt Mud 01* 1.5 m (the laterite and its fine gravel), *Dry Ground Rocks* 4 m (pale dust and pebbles in drifts), *Muddy Tracks* 2.4 m (packed darker tracks), with their normal and occlusion maps; the colour is `EARTH_TONE`, measured from the user's photos | Poly Haven | The user (2026-12-20, beside photos of the Nogora road): the ground's tone "should not look too like soup". The 16:42 build drew a painted canvas colour that the game's look pushed to saturation 0.87; the photos measure hue 26 degrees, saturation about 0.6. Now the scans carry the grain, stones and dust, and one measured colour carries the hue. |
| Laterite roads | The bare-earth scans above, packed: 1.15 times brighter (`groundMaterial('earth', 0xffffff, 1.15)`) | Poly Haven | Most side roads in Ho, and both arms of Wudake Avenue at Nogora Junction (`approach.ts` `LATERITE`, 21 December 2026): OSM, the satellite and the user's photos show red earth there, not the tarmac the game had. |
| Building sand, heaped | *Gravelly Sand 2K*, 2.48 m tile | User's download (see below) | No longer the main ground; the sand heap at Nogora Junction. |
| Quarry chippings, heaped | *Gravel Floor 02*, 2 m tile | Poly Haven | The grey chippings heap at the junction's works. |
| Small stones and grass on bare earth near you | *Namaqualand Stones 01* (five single stones, 7-15 cm) and *Grass Bermuda 01* (three clumps of its sprigs, cut out with its own Alpha map), built by `tools/build_ground_clutter.mjs`; scattered in patches within 26 m (grass within 18 m) by `groundClutter.ts` | Poly Haven, CC0; `public/models/ground/CREDITS.md` | The user (2026-12-20): "the way those stuffs are on the [ground] I don't like them, get a better one". The first scatter drew each scan sheet whole, so stones and grass stood in rows; the grass had no cut-out and drew as black cards, and twigs read as black worms. Now single stones and round clumps, lit like the town, no twigs and no big stones (the user had those removed). The stones take the road's own red-brown, a quarter brighter, as the loose stones in the user's photo 10 do (darker, they read as holes). |
| Red earth on wall feet | *Red Laterite Soil Stones*, 2 m tile | Poly Haven, Amal Kumar | Kept as the red photo splashed up wall feet and used for red earth accents; it no longer has to stand in for every bare patch. |
| Roads | *Asphalt 02 4K*, 3 m tile (measured from `asphalt_02_4k.blend`), baked to 1K `diff.jpg`/`nor.jpg` by `tools/build_27_28_assets.py ground` | User's download, `C:\Users\Eugene\Downloads\asphalt_02_4k.blend.zip`; licence unverified | The new tarmac on Poly Road, campus drives, Gbalave Street and the Mirage road. Local prototype use only; no redistribution claim. |
| Worn tarmac | *Asphalt 01*, 2.08 m tile | Poly Haven | Retained for speed ramps and pothole rims only, so both road photos are visible without a second road kit. |
| Walkways, gutters, slabs in town | *Concrete Floor 02* | Poly Haven | Poured concrete. |
| HTU's walks, drives, car parks and the auditorium's forecourt | *Patterned Concrete Pavers*, 1.8 m tile, matched to a grey with a little rose in it; white-painted kerbs in code (`paving.ts`) | Poly Haven | The user's drone photo of the forecourt, and the user (2026-11-25): the paving is "not red but kind of greyish", grey zig-zag interlocking concrete pavers as laid all over Ghana, between white kerbs. The user's own photos the same evening, measured against the white kerbs beside them, have a touch of red in the grey. |
| Globe lamps and bins by the walks | Shaped in code (`paving.ts`): a white globe on a dark post, a blue drum with a black lid | Own | From the 2021 photo of the walks across the lawn. Lit after dark (`nightLights.ts`, kind `globe`). |
| Lawns | Painted in code, with grass tufts round the player | Own | No CC0 grass photo matches the campus's mixed lawn yet (open question). |

Moved out of `public/` on 20-21 December 2026, unused, kept in `tools/.cache/` (which git ignores): `gravel_road`,
`mud_cracked_dry_03` and `dirt_aerial_02` (Antigravity's downloads of 20 December; the earth shader no longer reads the
first, and never read the other two), the unused arm, disp and nor maps beside `muddy_tracks`, `gravelly_sand` and
`red_laterite_soil_stones`, and the twigs model `branches.glb` (`tools/.cache/ground/`).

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
| Produce | *Yellow Onion*, *Sweet Potato*, *Lemon* (for citrus), *Avocado*, heaped in basins and *Wicker Basket 01* (a plain shell with its weave baked on, `tools/blender/weave_shell.py`: cutting the strands down left loose shards) | Poly Haven | What table-top sellers heap up, with the Blender-made tomatoes, peppers and garden eggs below. |
| Coal pot | Blender-made (`tools/blender/ghana_models.py`): a bowl on a waisted stand with an air door and three lugs, charcoal glowing round the pot on it | Own | The charcoal stove every food seller cooks on; no library has one. |
| Polytank | Blender-made: a black 1,000-litre tank, ribbed, domed, with a screw lid and an outlet | Own | On a stand in the back corner of most compounds. |
| Tomatoes, scotch bonnets, garden eggs, yam | Blender-made, plain colours from the props atlas's palette | Own | The commonest things on a Ho seller's table, which no CC0 library has. Peppers come yellow and red; yam lies in front of the table. |
| Tables and benches of sellers and chop bars | *Wooden Table 02*; *Wooden Table 01* at sitting height for the backless benches | Poly Haven | Plain timber, as made by any roadside carpenter. They took the place of plain coloured boxes on 19 December 2026, after the user asked for real assets there. |
| Chop bar counter | *Wooden Table 03*, a worn sideboard | Poly Haven | Food is served off whatever solid cupboard there is. |
| Khebab grill | *Barrel Stove*, two side by side with glowing coals | Poly Haven | Khebab is grilled over cut oil drums. |
| Kiosk provisions, cartons | *Long Life Food*, *All Purpose Cleaner*, *Cardboard Box 01* | Poly Haven | Tinned tomatoes, sardines, milk and washing liquid on the counter, and the carton they came in. |
| Bread on kiosk counters, sacks by table-top sellers | *Banana bread*, at the size of a tea loaf; *textile sack* | alban; swjeta (Sketchfab, CC BY 4.0) | Bread is sold at every kiosk; maize and gari come in woven sacks. |
| Security lights, television dishes | *Security Light*; *P05c Eng C Satellite Dish* | Poly Haven; Arcine (Sketchfab, CC BY 4.0) | For shop fronts and houses (`shops.ts`). |
| Chest freezer, loudspeaker (drinking spots) | Blender-made (`tools/blender/ghana_models.py`) | Own | At the back of every spot; no CC0 library has a plain one. |
| Air conditioner units, meter boxes on shop walls | *Exterior Aircon Unit* (the clean one), *Power Box 01* (its door shut) | Poly Haven | On nearly every shop front in Ho. |
| Furniture indoors | *Sofa 02* recoloured brown, *Television 02*, *Painted Wooden Cabinet*, the tables above; Blender-made bed, wardrobe and monitor | Poly Haven and own | Homes, offices and classrooms (`interiors.ts`). |
| The Ho Living showroom's furniture | The tables, sofa, bed, wardrobe, stool, counter and monitors above; *Led Tv*; *Potted Plant 04*, an aloe, scaled up to stand on the floor | Poly Haven, own, and Daniyal Malik (Sketchfab, CC BY 4.0) | The first job sends you there, and it was coloured boxes. The steel cabinet and the fridge are still built in code: no library has plain ones. |
| Lecture-room tables (Asogli Complex, the Octagon, Automobile Department), the Octagon labs' benches and screens, the guard room's desk and chair | *Wooden Table 02* stretched to each table, *Plastic Monobloc Chair 01* | Poly Haven | One model a table, as there are about a hundred. |
| Workshop tools (Automobile Department) | *Metal Tool Chest* with its lid shut, a small one on a big one; *Old Tyre* laid flat in piles; *Barrel 03*; the timber table as a workbench | Poly Haven | The red chest, dead tyres and oil drums of any fitting shop. The engines on stands are built in code. |
| Umbrellas, poles | Built in code | Own | Candidates for Blender next. |
| Kekes | Blender-made (`tools/build_keke.py`, `public/models/keke.glb`) | Own (another session, 23 Nov) | Ho's three-wheel taxis. |
| Motorbike | Downloaded Ducati XDiavel S, converted by `tools/build_ducati_glb.py` to `source-assets/models/motorbike.glb`, then packed into `public/models` (Blender 5.1, one material with an embedded atlas, 31,303 triangles: the download's own, not cut down) | User's download, `C:\Users\Eugene\Downloads\ducati-xdiavel-s.zip` (`source/xdiavel.fbx` + factory PNGs); licence unverified | The player rides an XDiavel S. Redone 19 December 2026: the bodywork, engine and tyres now each wear their own picture from the download (all had worn the engine's, which left the tank mottled), painted red where the download's paint mask says [guess: the colour]; the metre-long light-beam cards are gone, and the lamp lenses light up after dark. The rider's points (saddle, grips, footpegs) are measured on the model's faces; before, the rider sat in the tank and held the air ahead of the bars. |
| Saloons, hatchbacks, taxis | Built in code (`cars.ts`): lofted bodies sized as a Toyota Corolla and a Vitz, with current-model details (slim LED headlamps with a light strip, a wide black grille with a chrome bar, ten-spoke two-tone alloys, body-coloured mirrors, a fin aerial); taxis in Ghana's orange-yellow corners | Own | |
| SUVs | Same, sized as a Toyota RAV4 (2019 on): 4.6 m, high bonnet, upright tailgate, roof rails, a light bar across the back | Own, [guess] | The commonest new private car on Ho's roads. |
| Pickups | Same, sized as a Toyota Hilux double cab: 5.33 m, its bed under a black cover, side steps, a chrome rear bumper | Own, [guess] | The workhorse of every Ghanaian town. |
| Car paint | Metallic paint under a clear coat, reflecting the sky photo | Own (physical material) | A new car's two reflections: the sharp lacquer over the softer coloured metal. |
| Trotros | Same, sized as a Toyota HiAce, the older look | Own | Ho's trotros are older vans. |
| Audi R8, Mustang GT500, bus | Downloaded models, converted to `public/models/r8.glb`, `gt500.glb`, `bus.glb` by `tools/build_vehicle_glbs.py` (Blender 5.1) | User's downloads in `C:\Users\Eugene\Downloads` (`r8.obj` + `r8.textures\`, `upload.fbx`, `bus_byjoao3DModels.fbx`); licence unverified | Local prototype use only; no redistribution claim. The R8's ASCII FBX does not import in Blender 5.1, so its OBJ is authoritative; its `.mtl` is missing, so the converter gives each named material a real finish (Tango red metallic, carbon, alloy rims, tan cabin). `upload.fbx` embeds lights that trip a Cycles import bug, so the converter stubs the FBX light reader; it was modelled ~1.4x too big and is scaled to the real GT500's 2.72 m wheelbase (painted Ford Performance Blue with white stripes). The bus's texture files are not in the download; its livery comes from the mesh's own colour layer. The R8 faced backwards in the old build (its nose is at Blender -y like the others), and had no steering wheel (the build adds one). Each car keeps most of its real geometry (weld, flat areas dissolved, a gentle mirrored collapse; inside-out parts turned round): CurioMesh was tried and tore these thin-panelled CAD models (42% view change on the R8). One material per car: a palette texture gives every part its finish (colour, roughness/metalness, clear coat), Cycles ambient occlusion is in the vertex colours, so it stays one draw call per kind. Doors are separate hinged pieces (the GT500's own door parts; the R8's and the coach's cut along straight shut lines); cabins are solid from inside, windows clear from inside. The bus's ID-mask colour layer is mapped to a designed pearl-white coach livery. Higher-detail rebuilds (raised per-part budgets, no new draws or textures) measure 67,420 triangles for the R8 and 99,791 for the GT500; the bus stays at 46,214 and unchanged. |

The three cars are decimated to 11k-20k triangles each, bake their source materials into one vertex-coloured material,
and carry separate wheel nodes plus seat empties. They are driven in code (`vehicleSpecs.ts`, `vehicleFleets.ts`,
`driving.ts`) with front +z, ground y = 0 and real-metre dimensions. The coach's door is cut along the
model's own shut lines (19 December 2026): a plain box had taken 23 cm of the bus's side along with it. No licence is asserted for these three files.

The props are cut down to 60-1,260 triangles and share one colour atlas (`tools/blender/build_props.py`,
`public/models/props.glb`, `props-atlas.webp`), so all of them bake into one mesh per 48 m square near the camera.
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

## Animals

| Real thing | Asset | Source | Why this one |
| --- | --- | --- | --- |
| Goats about the compounds and verges | *Goat*, scaled to a West African dwarf goat (about 0.6 m tall with its horns), 2,200 triangles | Sketchfab, hendrikReyneke (CC BY 4.0) | Goats wander and graze all over Ho. The model came without bones: `tools/build_animals.mjs` adds them and makes its standing, walking and grazing. Brown, black, white and tan. |
| Hens | *chicken*, scaled to a real hen, 1,734 triangles | Sketchfab, polyplant3d (CC BY 4.0) | A brown village hen. Bones, walking and pecking made as for the goat. |
| Town dogs | *Lowpoly Dog Walk*, 1,812 triangles | Sketchfab, timesen (CC BY 4.0) | Short-haired, lean, ears up and tail up, like the town's dogs. It came nearly black with its own walk; the coat is made tan and a standing clip added. |

How many there are, where they live, their hours and their mix of coats are guesses (`src/animals.ts`,
`src/animalsView.ts`). Their credits are in `public/models/ANIMALS-CREDITS.md`.

## The 27–28 November downloads

Licence for every download in this section: **user’s download; local prototype use only; no redistribution claim**. No
archive bundled a `LICENSE`, `README`, `COPYING` or attribution note, so no broader licence is asserted. Everything
below is converted locally by `tools/build_27_28_assets.py` (and the Blender helpers it calls); raw sources stay in
`tools/.cache/`, never in `public/`.

### Ground photos

| File | Bytes | Real tile | Where it is used |
| --- | ---: | ---: | --- |
| `public/textures/gravelly_sand/diff.jpg` | 429,811 | 2.48 m | The sand heap at Nogora Junction (`nature.ts` `PHOTOS.sand`, `nogora.ts` heaps). Until 20 December 2026 it was the main bare earth. |
| `public/textures/gravelly_sand/nor.jpg` | 673,392 | 2.48 m | OpenGL normal map for the same heap. |
| `public/textures/asphalt_02/diff.jpg` | 501,870 | 3 m | Main tarmac (`nature.ts` `PHOTOS.asphalt`): Poly Road, Gbalave Street, Sogakofe Road, SSNIT Road, campus drives. |
| `public/textures/asphalt_02/nor.jpg` | 506,972 | 3 m | OpenGL normal map for the same surface. |

The tile sizes were read from the source `.blend` files; `asphalt_01` remains only on speed ramps and pothole rims
(`src/scene/roadBumps.ts`), and red laterite remains only as wall-foot splash. Ground extents, `BOUNDS`, the
approach road and the Mirage layout were not changed.

### Small street and workshop props

`public/models/props.glb` is 532,620 B and `public/models/props-atlas.png` is 2048×2048 and 6,225,187 B. The twelve new
families join the existing prop batch: one baked atlas, `alphaTest: 0.5`, visual only, no new collider, seat, ground
height or road. Sizes are `(x, y, z)` in metres after conversion.

| Mesh | Size (m) | Placement (scene x, y, z) |
| --- | --- | --- |
| `crate2` | 0.505 × 0.253 × 0.405 | street (-12.75, 0.03, 7.18) |
| `shutter` | 2.100 × 1.851 × 0.300 | street (-2.08, 0.32, 110.25) |
| `binder` | 0.366 × 0.018 × 0.199 | street (-11.18, 0.98, 5.72) |
| `rim` | 0.335 × 0.336 × 0.118 | automobile quarter (-47.49, 0, -245.68) |
| `coveredCar` | 1.774 × 1.430 × 4.356 | automobile quarter (-27.41, 0, -270.15) |
| `airduct` | 1.851 × 0.756 × 0.851 | automobile quarter (-25.90, 0, -250.70) |
| `rat` | 0.031 × 0.034 × 0.149 | automobile quarter (-50.40, 0.02, -273.48) |
| `bookHardcover` | 0.042 × 0.228 × 0.154 | street (-11.24, 0.98, 6.10) |
| `bookSoftcover` | 0.037 × 0.223 × 0.149 | street (-11.12, 0.98, 6.36) |
| `magazine` | 0.008 × 0.270 × 0.210 | street (-11.18, 0.98, 6.66) |
| `pillows` | 0.937 × 0.454 × 0.451 | street (-12.15, 0.46, 25.97) |
| `fence` | 4.038 × 2.521 × 1.101 | automobile quarter (-24.99, 0, -261.26) |

Blender still warns that `binder`, `coveredCar` and `fence` have imperfect topology; they exported, render in the atlas
and are checked by `tests/assets.test.ts`. The chainlink fence is decorative behind the service yards, never across
the main gate or a bus lane.

### Scoped environment maps

| File | Bytes | Source | Used by |
| --- | ---: | --- | --- |
| `public/textures/env/gardens-512.exr` | 1,538,551 | `pretoria_gardens_2k.exr`, shrunk to 512×256 half-float OpenEXR | Street props in shaded court- and yard-side edges (`street.ts` → `realProps.ts`). |
| `public/textures/env/workshop-512.exr` | 1,685,970 | `university_workshop_2k.exr`, shrunk to 512×256 half-float OpenEXR | Automobile Department props (`automobile.ts` → `realProps.ts`). |

`src/scene/scopedEnvironments.ts` hands these only to opt-in materials and fades them with `DayClock`. The real Ho
sky remains `scene.background` and **`scene.environment` stays unset**; no stage-1 material gets a blanket env map.

### Moves people borrow

`public/models/anim/mixamo-life.glb` (3.7 MB, 26 clips) is baked from the user's Mixamo downloads of 29 November by
`tools/mixamo/bake_anims.py`, onto the same Rocketbox rig. The Rocketbox models have no moves of their own beyond
walking and sitting, so they borrow these (`BORROWED_MOVES` in `src/character.ts`). It arrives some time after the game
starts; until then a body just goes without.

| Move | Clip | Why this one |
| --- | --- | --- |
| Talk, wave | `Talking`, `Waving` | |
| Climb | `ClimbUp`, first 3.4 s | It stands still after that. |
| Jump: rise, flight, landing | `JumpDown2`, 0.63-0.8 s, 0.8-1.3 s, 1.3-1.48 s | Upright in the air, down on bent knees. Not `Jumping`: that one is a vault over one hand, with the body 67 degrees over on its side. |

### Vehicle and seating animations

`public/models/anim/mixamo-drive.glb` is 992,848 B. It is skeleton-only, 80 bones, authored at 30 fps, and retargeted
onto the existing Rocketbox rig by `tools/mixamo/retarget_mixamo.py` and `bake_vehicle_anims.py`: **52 bones mapped per
clip**, pelvis scale `0.926`, no new skeleton or character model. `bake_vehicle_anims.py` retimes only the two doorway
clips onto the existing `1.1 s` car slide in `src/player.ts`, keeping their first and last poses; the other four baked
clips keep their original lengths.

| Clip | Source frames | Duration | When it plays |
| --- | --- | ---: | --- |
| `Entering Car` | 1–165 | 1.100 s | Boarding begin, then the seated pose, inside the 1.1 s slide. |
| `Exiting Car` | 1–175 | 1.100 s | Exit begin, then on-foot, inside the 1.1 s slide. |
| `Driving` | 1–151 | 5.033 s | Only a seated **driver**, after the live-rig check; never on a bike or keke. |
| `Honking Horn` | 1–101 | 3.367 s | Only if it can run without disturbing driving. |
| `Sleeping Idle` | 1–529 | 17.633 s | Only where a real lying-down state exists; not auto-played yet. |
| `Laying Sleeping` | 1–52 | 1.733 s | Same; not auto-played yet. |

`src/character.ts` exposes the bundle as `VEHICLE_GESTURE_URL`, `src/bodyEmotes.ts` types the states as
`EmoteGesture`, and `tests/gestures.test.ts` checks the clip names, lengths and rig fit. `playGesture` also lets a
gesture already fading out hand straight over to the next one, carrying its weight across: the held `Driving` pose no
longer swallows `Exiting Car` or drops the body to zero weight for a frame.
Procedural poses remain the fallback.

### Static vehicle and interior detail

`public/models/27-28-static.glb` is 3.8 MB: five baked families, one atlas material and one mesh each, all buffers
and images embedded, no external URIs. It is built by `tools/blender/build_27_28_static.py` (colours by
`tools/blender/atlas_bake.py`) and placed by `src/scene/downloadedDetails.ts`. `tests/downloadedDetails.test.ts` and
`tests/decorShapes.test.ts` check the real GLB: triangle ceilings, embedded atlases, and that what's solid and what's
sat on match the models' real shapes.

| Mesh | Source (bytes, source triangles) | Final triangles / atlas | Final size, w × l × h (m) | Placement (scene x, y, z), yaw |
| --- | --- | --- | --- | --- |
| `cityCoach` | `a_long_city_bus_full_interior.glb` 40,163,300 / 872,374 | 19,259 / 2048 | 3.03 × 18.23 × 3.43 | (-47.72, 0.06, -191.11), 1.618 |
| `vwCrafter` | `volkswagen_crafter.glb` 44,791,808 / 996,074 | 17,453 / 1024 | 1.83 × 5.63 × 2.02 | (-13.26, 0.06, -192.73), 1.618 |
| `workVan` | `van_with_interior_free_raw_scan.glb` 88,243,348 / 2,490,365 | 14,463 / 1024 | 2.11 × 5.60 × 2.05 | (-44.80, 0.02, -273.74), 0.047 |
| `gmcYukon` | `gmc-yukon.zip` 33,848,935 → inner GLB 26,500,844 / 386,139 | 15,516 / 1024 | 2.52 × 5.51 × 2.01 | (-7.07, 0.06, -193.03), 1.618 |
| `farmhouseSet` | `wip_-_interior_environment_farm_house.glb` 40,892,684 / 106,297 (its low table and three chairs) | 4,548 / 1024 | 2.38 × 1.70 × 1.01 | (20.37, 0.30, 131.76), 1.281 |

Redone on 19 December 2026: the first bake lost the places of the parts inside the Crafter and the farmhouse (they came
out as heaps), squashed the van scan (it had been scanned standing 33° askew) and left black shreds where the sheet
metal folded. The baker now puts every part where the download has it, drops faces that can't be seen from outside,
and carries each model's own colours into its atlas. The van is a real wreck, without a roof or wheels, so it stands in
the workshop yard by the rusting car. The farmhouse is a whole furnished house with a European fireplace and a rifle on
the wall: only its low table and three chairs are used, at their real size, in a house by Nogora Junction. The loose
steering wheel (`steering-wheel-l505.zip`) is no longer used: the Crafter has its own, behind dark glass.

### Downloaded sounds

All 13 readable game-relevant MP3s of 28 November were copied byte-for-byte into `public/audio/` under clean names;
`tests/downloadedSounds.test.ts` checks their lengths and SHA-256 hashes against the Downloads originals. They are a
lazy optional layer over the existing procedural Web Audio engine: loading starts only after the first user gesture,
uses `window.fetch`, caches decoded buffers, caps one-shots at four, and never throws when a file is missing. The four
ambience beds are chosen by the same clock and area as the HUD (`src/main.ts`); procedural sound remains the fallback.

| New file | Bytes | Mapping |
| --- | ---: | --- |
| `bike-exhaust.mp3` | 315,360 | Bike engine. |
| `bus-engine-idle.mp3` | 320,256 | Bus engine. |
| `auto-engine.mp3` | 203,520 | Keke engine. |
| `car-driving.mp3` | 569,280 | Car engine. |
| `car-acceleration.mp3` | 571,200 | Car acceleration one-shot. |
| `car-driving-away.mp3` | 140,434 | Car engine stop one-shot. |
| `car-door.mp3` | 1,277,184 | Non-bus car door. |
| `car-crash.mp3` | 1,147,392 | Collision thud. |
| `car-brake.mp3` | 736,800 | Brake / tyre scrub loop. |
| `jungle-birds.mp3` | 18,848,287 | `ambience('birds', level)` in leafy areas by day. |
| `wind-trees.mp3` | 2,887,680 | `ambience('wind', level)` in open areas. |
| `night-crickets.mp3` | 1,204,800 | `ambience('crickets', level)` after dark. |
| `cinema-chatter.mp3` | 1,330,560 | `ambience('chatter', level)` in town by day and a little at night. |

### Two downloaded crowd avatars

`tools/build_27_28_avatars.py` converts the two readable avatar downloads into the same `Bip01` rig and the five core
crowd clips (`Idle`, `Walk`, `Run`, `Sprint`, `Sit`) used by the existing Rocketbox bodies. They are appended to
`CROWD_MODELS` after `mixamo_ch41.glb` as staff; indices 11 (footballer) and 14 (guard) are untouched. Both GLBs are
self-contained and `tests/downloadedAvatars.test.ts` checks their budget, embedded maps, rig, clips, upright
1.78 m bounds and smooth, normalized skin weights. Neither is a player-avatar selector entry.

| New file | Source | Output | Where it is used |
| --- | --- | ---: | --- |
| `public/models/mixamo_samanta.glb` | `samanta_03.glb`, 36,135,168 B, unrigged ~1.07M-triangle scan, one embedded JPEG, standing along Blender Z | 2,742,308 B; 10,999 triangles; 80 bones; 1 embedded 512×512 map; glTF Y 0.00084→1.7785 m | Shop attendant (female) in the existing crowd system. |
| `public/models/mixamo_indian_suit.glb` | `indian_man_in_suit.glb`, 9,549,256 B, skinned ~78.5k-triangle rig, ~3.3 m tall in a 1.83× wrapper | 3,771,360 B; 11,988 triangles; 74 bones; 12 embedded 512×512 maps + 1×256×256; glTF Y 0.00030→1.7800 m | Office worker in a suit in the existing crowd system. |

The Samanta scan needed more than a scale change: duplicated boundaries from its 11 source parts were welded at
1 cm before decimation, the face was turned to the crowd's forward direction, and weights were transferred from the
closest clean `Bip01` female donor (`business_female_01.glb`, chosen by surface distance among four candidates) using
an inverse-distance vote instead of the earlier single-nearest copy. The transferred weights were then Laplacian
smoothed over the scan's edges, keeping all 10,999 triangles and the 512×512 map. The donor armature's object transform
was preserved when the mesh was parented; baking that transform into the bones had made an earlier export stand along
glTF X. The suited man's Sketchfab wrapper scale was baked into the meshes and bones instead, and his original skin
weights were smoothed over the existing edges without moving any vertex. In both cases the smoothing welds vertices
at identical positions for the weight solve only: UV/material splits get the same averaged weight, so a seam cannot
reopen even though the triangles and texture coordinates stay untouched. `tests/downloadedAvatars.test.ts` checks those
split-position pairs as well as triangle edges. Both rigs keep their real `Bip01` names
after retargeting. Blender reports that a few vertices had more than four influences (the glTF export kept the four
strongest) and that one texture had multiple image nodes (the exporter used the first). Those are export warnings,
not missing animations or external files.

### Verified source, not a duplicate

`Ch41_nonPBR.fbx` (46,758,168 B) is the 27 November source refresh for the already shipped
`public/models/mixamo_ch41.glb` (2,258,112 B), not a new townsman. The source has 50,763 triangles, two materials,
eight embedded images, `1.6791 × 0.2697 × 1.7677 m` bounds and 65 `mixamorig4:*` bones; the shipped GLB has 7,995 mesh
triangles, two materials, four PNGs, 65 `Bip01*` bones, a 1.7693 m height and five clips. Switching to the source
would need bone renaming, skin rebind and re-attaching all five clips, so it was verified and left alone rather than
shipping a second, untested avatar.

### Sources that could not be opened

| Download | Bytes | Why it is not shipped |
| --- | ---: | --- |
| `G63_obj.max` | 43,155,456 | 3ds Max scene; Blender 5.1 cannot read `.max` and no 3ds Max is installed. No geometry could be recovered; no substitute was invented. |
| `old-rusty-car.zip` | 14,779,678 | Contains `source/rusty.rar.rar` and six readable PNGs but no readable mesh; no RAR extractor is installed. The six textures alone would be a fake, so the wreck is documented, not faked. |

## The 29 November downloads

Licence for every item in this section: **user’s download; local prototype use only; no redistribution claim**. The
GLB sources embed `asset.copyright = "CC0 1.0, https://tevy.dev"` but bundled no separate licence or attribution file.
`public/models/NOV29-CREDITS.md` records the exact source filenames and the two sound checksums. Raw sources and the
intermediate decoded GLBs stay in `tools/.cache/nov29_decor/`; only the baked output is shipped.

### Eighteen GLBs as visual decoration

`public/models/29-nov-decor.glb` is 7.0 MB: eighteen families (the nineteenth, `trafficSignal` from
`horizontal-traffic-signal-v1-lod1.glb`, was taken out on 21 December 2026: the user's photos show no traffic light at
Nogora Junction, where it stood as a guess), one baked material and one mesh per family, all
buffers/images embedded, no external URIs, no animations/cameras/lights/skins. The sources' Meshopt/KTX2 decoding and
the atlas bake happen offline through `tools/decode_tevy_compressed_glbs.mjs`, `tools/blender/build_29_nov_decor.py` and
`tools/blender/atlas_bake.py`. `src/scene/nov29Decor.ts` places them, with solid outlines and seats measured on the
models (`tests/decorShapes.test.ts`) and kept clear of walls, doors and each other (`tests/interiors.test.ts`).
Rebaked on 19 December 2026 in their own colours and shapes, then set up again at their real size: the first bake had
left several in heaps, and the game brightened their black faces to hide it.

| Family | Source GLB | Final triangles | Atlas | Final size, w × d × h (m) | Placement (x, y, z), yaw |
| --- | --- | ---: | ---: | --- | --- |
| `apartmentBlock` | `apartment-block-v2-lod0.glb` | 15,520 | 2048 | 30.24 × 17.30 × 22.32 | plot on the side street behind Mirage: (27.20, 0.00, -1093.20), 0.741 |
| `billboardTower` | `billboard-tower-v2-lod0.glb` | 6,789 | 1024 | 13.45 × 3.88 × 14.27 | Poly Road, east side: (13.40, 0.00, 81.00), -1.971 |
| `movingBoxes` | `cardboard-moving-boxes-v1-lod0.glb` | 3,903 | 512 | 0.71 × 0.50 × 1.14 | third open shop, back corner: (-6.03, 0.30, 139.30), 1.571 |
| `cornerSofa` | `corner-sofa-v1-lod0.glb` | 19,400 | 1024 | 2.82 × 1.92 × 0.92 | hall of building 492862956, by its door: (174.65, 0.30, -454.23), -0.892, mirrored |
| `drainChannel` | `covered-drain-channel-2-m-v1-lod0.glb` | 270 | 512 | 2.00 × 0.42 × 0.36 | lid over the Poly Road east gutter, sunk to the kerb: (9.69, -0.24, 132.00), 1.642 |
| `cubiclePod` | `cubicle-pod-v2-lod0.glb` | 17,460 | 1024 | 3.14 × 2.94 × 1.23 | office 1157509486: (183.40, 0.30, -265.86), -0.900 |
| `doubleBed` | `double-bed-v1-lod0.glb` | 7,760 | 512 | 1.80 × 2.10 × 1.12 | last room of hostel 517495029: (53.53, 0.30, -404.62), -0.767 |
| `footballGoal` | `football-goal-v1-lod0.glb` | 5,448 | 1024 | 7.56 × 2.21 × 2.58 | OSM pitch end: (269.93, 0.04, -469.39), 2.801, scale 0.9 |
| `footballPitch` | `football-pitch-v1-lod0.glb` | 882 | 1024 | 111.00 × 74.01 × 0.00 | OSM pitch centre: (254.90, 0.04, -426.98), 2.801 |
| `glassShelter` | `glass-bus-shelter-v1-lod1.glb` | 7,758 | 1024 | 4.64 × 1.66 × 2.50 | Mawuli School stop's shoulder, facing Sogakofe Road: (195.29, 0.00, 765.99), 1.904 |
| `groceryShelves` | `grocery-shelf-run-v2-lod0.glb` | 13,580 | 1024 | 2.54 × 1.03 × 2.27 | first open shop, back wall: (-8.24, 0.30, 104.25), 1.571 |
| `newsstand` | `newsstand-kiosk-v1-lod0.glb` | 2,874 | 512 | 3.28 × 1.78 × 2.52 | Poly Road east walkway, south of Nogora Junction's kiosks: (13.30, 0.00, 127.50), -1.500 |
| `laserPrinter` | `office-laser-printer-v1-lod0.glb` | 3,880 | 512 | 0.40 × 0.36 × 0.24 | on the office pod's desk: (183.08, 1.04, -266.03), -0.900 |
| `produceDisplay` | `produce-display-v2-lod0.glb` | 11,625 | 1024 | 2.45 × 1.29 × 2.15 | second open shop, back wall: (-6.55, 0.30, 125.25), 1.571 |
| `rooftopCondensers` | `rooftop-condenser-pair-v1-lod0.glb` | 316 | 512 | 2.80 × 1.80 × 1.20 | bank's 4.3 m roof: (81.00, 4.30, -93.00), 0.000 |
| `rooftopDish` | `rooftop-satellite-dish-large-v1-lod0.glb` | 700 | 512 | 1.88 × 2.00 × 2.37 | bank's 4.3 m roof: (79.00, 4.30, -92.00), 0.500 |
| `storefront` | `storefront-module-v2-lod0.glb` | 1,174 | 1024 | 12.00 × 2.71 × 6.00 | roadside wall of house 902664946: (1.88, 0.00, 214.47), 1.503, scale 0.75 |
| `wallClock` | `wall-clock-v1-lod0.glb` | 2,994 | 512 | 0.30 × 0.04 × 0.30 | partition over the office pod: (180.92, 2.40, -264.77), 2.243 |

Final triangle total is 123,970, below the 129,450 ceiling. The flat football pitch and one goal copy sit over the
existing OSM pitch; the four solid goalposts and cosmetic ball are unchanged. The glass shelter stands at the existing
`STOPS.mirage` shoulder and has a bench to sit on; no bus stop, fare prompt or route is new. `glass-bus-shelter-v1-lod1 (1).glb`
was byte-identical to the primary shelter and was not shipped, so the shelter appears once.

### 29 November UI sounds

| Clean public name | Source download | Bytes | Use |
| --- | --- | ---: | --- |
| `public/audio/camera-accept.mp3` | `alexis_gaming_cam-accepter-1-394922.mp3` | 23,808 | `SoundEngine.ui('accept')` on the F-key-linked interact path and the tappable prompt. |
| `public/audio/notification-chime.mp3` | `universfield-new-notification-09-352705.mp3` | 36,864 | `SoundEngine.ui('notify')` for priority toasts (critical, interaction, mission, achievement); routine and money notices stay silent. |

Both files are byte-for-byte copies of the Downloads originals; SHA-256 values are in `public/models/NOV29-CREDITS.md`.
They join the lazy sample layer in `src/audio.ts` as `UiSoundKind` one-shots, fetched only when first used, cached,
and capped by the existing four-one-shot limit. `src/ui/toast.ts` receives the one existing engine through
`setUiSound(audio)` from `src/main.ts`; it never creates an `AudioContext`. Procedural click/chime synthesis remains
the fallback with missing files or `?noaudio`. Licence: **user’s download; local prototype use only; no redistribution
claim**.

## The loading screen

| Real thing | Asset | Source | Why this one |
| --- | --- | --- | --- |
| The HTU gate and boulevard at dusk, behind the loading screen | `public/ui/loading-gate.jpg`, 1902×984 | The game's own render, so the project's own | Players see the place they're about to walk into, with the lamps on along the boulevard, the auditorium on the left and the Asogli on the right. The empty minimap ring and a floating label were painted out of the corner. A small blurred copy is written into `index.html`, so a picture shows before the file arrives. |

The screen's markup and styles are in `index.html`, so it shows before any of the game's code arrives;
`src/ui/loading.ts` drives its bar from the start-up stages in `src/main.ts` and the files the loaders finish.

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
- Land colour and the minimap's ground: contains modified Copernicus Sentinel data 2026.
- Land elevation: SRTM, courtesy of the U.S. Geological Survey, via Mapzen/Tilezen terrain tiles on AWS.
- The town's hills: Copernicus DEM GLO-30 (© DLR e.V., © Airbus Defence and Space GmbH, provided under COPERNICUS by the
  European Union and ESA) and ALOS World 3D 30 m (© JAXA). Full wording in `public/terrain/CREDITS.md`.
- Textures and props: Poly Haven, CC0. Authors are listed in `public/textures/CREDITS.md` and
  `public/models/PROPS-CREDITS.md`.
- Animals: Sketchfab, CC BY 4.0. Authors are listed in `public/models/ANIMALS-CREDITS.md`.
- Motion capture (the fly student's jump, climb and handshake): the data used in this project was obtained from
  mocap.cs.cmu.edu; the database was created with funding from NSF EIA-0196217.
- Every new 27–28 November download used above: user’s download; local prototype use only; no redistribution claim.
  See `public/textures/CREDITS.md`, `public/textures/env/CREDITS.md` and the tables in this file for the exact sources,
  sizes and allocations. Unreadable or unverified sources are not credited as licences.
