# The land round Ho

Made by `tools/terrain_extract.py`, resampled onto the scene's axes.

- `ho-heights.bin`: elevation from SRTM (courtesy of the U.S. Geological Survey), via the Mapzen/Tilezen
  Terrarium terrain tiles on AWS (https://registry.opendata.aws/terrain-tiles/). Public domain.
- `ho-satellite.jpg`, `ho-town.jpg`: one Sentinel-2 pass over Ho, 8 December 2026 (scenes S2B_31NBH_20261208 and
  S2B_30NZN_20261208), via the open archive on AWS (https://registry.opendata.aws/sentinel-2-l2a-cogs/). Contains
  modified Copernicus Sentinel data 2026. Changes: turned onto the scene's axes; over-bright steep slopes turned down.
- `hills.bin`: the town's own hills, made by `tools/hills_ground.py` and `tools/hills_bake.ts` (docs/hills.md) from two
  height maps, averaged, with buildings and trees taken off and the streets and building plots levelled:
  - Copernicus DEM GLO-30 (https://registry.opendata.aws/copernicus-dem/). Produced using Copernicus WorldDEM-30
    © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union
    and ESA; all rights reserved.
  - ALOS World 3D - 30m (AW3D30), © JAXA (https://www.eorc.jaxa.jp/ALOS/en/dataset/aw3d30/aw3d30_e.htm).
  - Checked against ICESat-2 ATL08 laser heights, NASA (https://nsidc.org/data/atl08). None of them are in the file.
