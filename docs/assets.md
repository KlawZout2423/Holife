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
| Inside the G. M. Afeti Auditorium | Shaped in code for now (`auditorium.ts`): plaster walls (the photo above), boxes for the seats, stage and furniture, a canvas curtain and flag | Own, [guess] layout | It had to be walked into first. There are no photos of the inside, so it's laid out as Ghanaian university halls usually are. Still to make real: a Blender theatre seat, Poly Haven wood, tile and fabric for the stage, floor and curtain. |

## Ground

| Real thing | Asset | Source | Why this one |
| --- | --- | --- | --- |
| Bare earth | *Cracked Red Ground* photo laid over the painted earth's patches | Poly Haven, Amal Kumar | Ho's laterite, dry and cracked in November. |
| Roads | *Asphalt 01* | Poly Haven | Tarmac on Poly Road and the campus roads. |
| Walkways, gutters, slabs | *Concrete Floor 02* | Poly Haven | Poured concrete. |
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
| Taxis, trotros, cars | Built in code (`cars.ts`), lofted bodies in Ghana's taxi paint | Own | |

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
