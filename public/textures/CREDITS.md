# Textures

From [Poly Haven](https://polyhaven.com), CC0 (public domain): 1K JPG, colour (`diff.jpg`) and OpenGL
normal map (`nor.jpg`). Fetched and prepared by `tools/fetch_textures.py`, which also writes this file.
Where `diff.jpg` was made neutral grey for tinting, the untouched photo is kept in tools/.cache/textures/.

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
