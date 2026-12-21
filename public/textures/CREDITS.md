# Textures

From [Poly Haven](https://polyhaven.com), CC0 (public domain): 1K JPG, colour (`diff.jpg`) and OpenGL
normal map (`nor.jpg`). Fetched and prepared by `tools/fetch_textures.py`, which also writes this file.
Where `diff.jpg` was made neutral grey for tinting, the untouched photo is kept in tools/.cache/textures/.

The photos used by `wallKit.ts` are packed into `walls/` by `tools/build_walls.py`; their folders are in
tools/.cache/textures/, not here.

The `gravelly_sand` and `asphalt_02` folders are the user's own 27–28 November downloads, local prototype use only;
no redistribution claim. `tools/build_27_28_assets.py ground` measured their tile sizes from the source `.blend`
files and baked their 2K/4K colour and OpenGL normal maps down to 1K JPEGs, like every other runtime texture here.

| Folder | Texture | Real size | Authors | What it is in Ho | Used by |
| --- | --- | --- | --- | --- | --- |
| asphalt_01 | [Asphalt 01](https://polyhaven.com/a/asphalt_01) | 2.08 m | Dario Barresi (processing ), Charlotte Baglioni (photography) | Tarmac on Poly Road and the campus roads. | nature.ts PHOTOS.asphalt |
| concrete_floor_02 | [Concrete Floor 02](https://polyhaven.com/a/concrete_floor_02) | 2 m | Rob Tuytel | Concrete walkways, gutters and slabs. | nature.ts PHOTOS.concrete |
| bark_brown_02 | [Bark Brown 02](https://polyhaven.com/a/bark_brown_02) | 0.999999 m | Rob Tuytel | Bark of the shade trees (mango, neem). | nature.ts TREE_KINDS |
| palm_tree_bark | [Palm Tree Bark](https://polyhaven.com/a/palm_tree_bark) | 1.3 m | Dimitrios Savva (photography), Rico Cilliers (processing) | Coconut palm trunks. | nature.ts TREE_KINDS |
| painted_plaster_wall | [Painted Plaster Wall](https://polyhaven.com/a/painted_plaster_wall) | 2 m | Amal Kumar | Walls: Ho houses and HTU blocks are sandcrete block rendered in cement and painted; a near-white painted plaster photo takes each building's paint colour. | nature.ts PHOTOS.plaster |
| corrugated_iron | [Corrugated Iron](https://polyhaven.com/a/corrugated_iron) | 1.12 m | Jenelle van Heerden (processing), Dimitrios Savva (photography) | Older roofs in town: corrugated galvanised "zinc" sheets. | footprints.ts roofs (town) |
| box_profile_metal_sheet | [Box Profile Metal Sheet](https://polyhaven.com/a/box_profile_metal_sheet) | 2 m | Amal Kumar | Newer roofs and the campus blocks: long-span aluminium roofing in its box profile. The photo is red; it is made neutral grey here so each roof takes its own colour. | footprints.ts roofs (campus, newer) |
| red_laterite_soil_stones | [Red Laterite Soil Stones](https://polyhaven.com/a/red_laterite_soil_stones) | 2 m | Amal Kumar | Bare earth: Ho's red laterite, strewn with the gravel and stones the rains wash out of it (the untarred roads, their shoulders, the lots). | nature.ts ground (earth) |
| concrete_block_wall | [Concrete Block Wall](https://polyhaven.com/a/concrete_block_wall) | 2 m | Charlotte Baglioni | Compound walls of bare sandcrete blocks. | compounds.ts walls |
| container_side | [Container Side](https://polyhaven.com/a/container_side) | 1.94 m | Dimitrios Savva | Converted shipping-container kiosks and shops along Poly Road. | market.ts container kiosks |
| patterned_concrete_pavers | [Patterned Concrete Pavers](https://polyhaven.com/a/patterned_concrete_pavers) | 1.8 m | Amal Kumar | HTU's walkways, drives and forecourts: grey zig-zag interlocking concrete pavers between white-painted kerbs, the paving laid all over Ghana (the user's drone photo of the auditorium's forecourt; the user: "not red but kind of greyish"). | nature.ts PHOTOS.pavers (campus.ts, grounds.ts) |
| red_dirt_mud_01 | [Red Dirt Mud 01](https://polyhaven.com/a/red_dirt_mud_01) | 1.5 m | Rob Tuytel | Bare earth: Ho's laterite, packed orange-red with its own fine gravel (the untarred roads, their shoulders, the lots). The user's photos of the Nogora road measure hue 26 degrees, as this does; its colour is used as it is. | nature.ts ground (earth) |
| dry_ground_rocks | [Dry Ground Rocks](https://polyhaven.com/a/dry_ground_rocks) | 4 m | Rob Tuytel | Pale dust and pebbles lying in drifts over the laterite, where the harmattan and the traffic leave them. | nature.ts ground (earth) |
| muddy_tracks | [Muddy Tracks](https://polyhaven.com/a/muddy_tracks) | 2.25 m | Amal Kumar | Darker packed tracks the tyres wear into the dirt roads. | nature.ts ground (earth) |
| weathered_planks | [Weathered Planks](https://polyhaven.com/a/weathered_planks) | 2 m | Dario Barresi (processing), Dimitrios Savva (photography) | Sun-darkened vertical timber boards: drinking spots and kiosks built of boards, like the Nogora Junction Pub. | nature.ts PHOTOS.planks (nogora.ts) |
| rough_wood | [Rough Wood](https://polyhaven.com/a/rough_wood) | 0.5 m | Rob Tuytel | Split, weathered wood: the ECG electricity poles and the posts and rafters of sheds. | nature.ts PHOTOS.wood (nogora.ts) |
| rusty_corrugated_iron | [Rusty Corrugated Iron](https://polyhaven.com/a/rusty_corrugated_iron) | 2 m | Charlotte Baglioni | Zinc roofing gone wholly to rust on the oldest houses. | nature.ts SHEETS.rusty (nogora.ts) |
| gravel_floor_02 | [Gravel Floor 02](https://polyhaven.com/a/gravel_floor_02) | 2 m | Jenelle van Heerden (processing), Dimitrios Savva (photography) | Grey quarry chippings, heaped where a road or a house is being built (the corner of Nogora Junction). | nature.ts PHOTOS.chippings (nogora.ts heaps) |
| red_plaster_weathered | [Red Plaster Weathered](https://polyhaven.com/a/red_plaster_weathered) | 2 m | Amal Kumar | Painted walls a few rainy seasons old, faintly blotched. | wallKit.ts aged |
| white_rough_plaster | [White Rough Plaster](https://polyhaven.com/a/white_rough_plaster) | 1 m | Rob Tuytel | Paint flaking off the cement in a patch or two. | wallKit.ts flaked |
| peeling_painted_wall | [Peeling Painted Wall](https://polyhaven.com/a/peeling_painted_wall) | 1.8 m | Dimitrios Savva | Paint peeling off old rendered walls. | wallKit.ts peeling |
| worn_mossy_plasterwall | [Worn Mossy Plasterwall](https://polyhaven.com/a/worn_mossy_plasterwall) | 1.8 m | Amal Kumar | Walls that stay damp, dark with algae. | wallKit.ts mossy |
| rough_plaster_brick_04 | [Rough Plaster Brick 04](https://polyhaven.com/a/rough_plaster_brick_04) | 2 m | Rob Tuytel | Bare cement render: plinths, steps, copings, slabs. | wallKit.ts cement |
| painted_metal_shutter | [Painted Metal Shutter](https://polyhaven.com/a/painted_metal_shutter) | 2 m | Dario Barresi (baking), Rico Cilliers (processing ), Charlotte Baglioni (photography) | The roll-up steel shutters of the shops. | wallKit.ts shutter |
| rusted_shutter | [Rusted Shutter](https://polyhaven.com/a/rusted_shutter) | 1.8 m | Dimitrios Savva | A shop shutter that has begun to rust. | wallKit.ts rusty |
| long_white_tiles | [Long White Tiles](https://polyhaven.com/a/long_white_tiles) | 1.27 m | Jenelle van Heerden (processing), Sergej Majboroda (photography) | Glazed tiles round the doors of phone shops and salons. | wallKit.ts tiles |
| worn_corrugated_iron | [Worn Corrugated Iron](https://polyhaven.com/a/worn_corrugated_iron) | 1.8 m | Jenelle van Heerden (processing), Dimitrios Savva (photography) | The roofing sheets of the shops' lean-tos. | wallKit.ts sheet |
