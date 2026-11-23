"""
The land round Ho beyond the walkable world, from real data: the Ho hills, Mount Adaklu, the Togo range.

  python -P tools/terrain_extract.py

Downloads (cached in tools/.cache/terrain, so a re-run is free):
  - elevation: Mapzen/Tilezen "Terrarium" tiles on AWS (zoom 12, ~38 m a pixel). Over Ghana they are SRTM, public
    domain (USGS/NASA). https://registry.opendata.aws/terrain-tiles/
  - colour: Sentinel-2 cloudless 2016 by EOX (zoom 13, ~19 m a pixel), CC BY 4.0. The 2018-and-later layers are
    non-commercial (CC BY-NC-SA), and the 2017 one (also CC BY) is blank over Ghana, so 2016 is used on purpose.
    https://s2maps.eu

Writes, resampled onto the scene's own axes (x right facing the gate from outside, z out of the campus; geo.ts):
  public/terrain/ho-heights.bin   Uint16 little-endian, SIZE x SIZE, decimetres above sea level, row = z, col = x
  public/terrain/ho-satellite.jpg TEX x TEX, row 0 at the smallest z, column 0 at the smallest x
  src/scene/terrainData.ts        the grid's extent and centre, and the ground height under the gate

Python 3 with numpy and Pillow (run with -P, not -I: they live in the user site).
"""
import io, math, os, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'tools', '.cache', 'terrain')

SIZE = 512  # height samples a side
EXTENT = 49152.0  # metres a side: +-24.6 km, enough for Mount Adaklu (~16 km) and the ridges past it
TEX = 2048  # satellite pixels a side (24 m a pixel)
DEM_ZOOM = 12
SAT_ZOOM = 13
DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
SAT_URL = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'


def geo_constants():
    """GEO_ANCHOR and BEARING_IN from src/scene/geo.ts, so the terrain and the OSM world can't drift apart."""
    src = open(os.path.join(ROOT, 'src', 'scene', 'geo.ts'), encoding='utf-8').read()
    a = re.search(r'GEO_ANCHOR = \{ lat: ([\d.-]+), lon: ([\d.-]+), sceneZ: ([\d.-]+) \}', src)
    b = re.search(r'BEARING_IN = ([\d.]+)', src)
    g = re.search(r'export const GROUND = \{ minX: ([\d.-]+), maxX: ([\d.-]+), minZ: ([\d.-]+), maxZ: ([\d.-]+) \}',
                  open(os.path.join(ROOT, 'src', 'scene', 'grounds.ts'), encoding='utf-8').read())
    return float(a[1]), float(a[2]), float(a[3]), float(b[1]), [float(v) for v in g.groups()]


LAT0, LON0, SCENE_Z0, BEARING, GROUND = geo_constants()
RAD = math.pi / 180
PHI = LAT0 * RAD
M_LAT = 111132.954 - 559.822 * math.cos(2 * PHI) + 1.175 * math.cos(4 * PHI)
M_LON = 111412.84 * math.cos(PHI) - 93.5 * math.cos(3 * PHI)
IN = (math.sin(BEARING * RAD), math.cos(BEARING * RAD))
RIGHT = (math.sin((BEARING + 90) * RAD), math.cos((BEARING + 90) * RAD))


def scene_to_latlon(x, z):
    """The inverse of toScene() in geo.ts (numpy arrays welcome)."""
    zz = SCENE_Z0 - z  # = east*IN[0] + north*IN[1]
    det = RIGHT[0] * IN[1] - RIGHT[1] * IN[0]
    east = (x * IN[1] - RIGHT[1] * zz) / det
    north = (RIGHT[0] * zz - x * IN[0]) / det
    return LAT0 + north / M_LAT, LON0 + east / M_LON


def mercator_px(lat, lon, zoom):
    n = 256 * 2 ** zoom
    s = np.sin(np.radians(lat))
    return (lon + 180) / 360 * n, (0.5 - np.log((1 + s) / (1 - s)) / (4 * math.pi)) * n


def fetch(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return
    req = urllib.request.Request(url, headers={'User-Agent': 'HoLife-terrain-tool/1.0'})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
    im = Image.open(io.BytesIO(data))
    im.verify()  # a truncated download fails here, not later
    if url.endswith('.jpg') and im.format != 'JPEG':
        raise RuntimeError(f'{url} is a blank {im.format} tile: no imagery there')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + '.part', 'wb') as f:
        f.write(data)
    os.replace(path + '.part', path)


def mosaic(lat, lon, zoom, url, kind, ext):
    """Every tile under the points, stitched: (image array, pixel x of its left edge, pixel y of its top)."""
    px, py = mercator_px(lat, lon, zoom)
    tx0, tx1 = int(px.min() // 256), int(px.max() // 256)
    ty0, ty1 = int(py.min() // 256), int(py.max() // 256)
    jobs = [(tx, ty) for ty in range(ty0, ty1 + 1) for tx in range(tx0, tx1 + 1)]
    path = lambda tx, ty: os.path.join(CACHE, kind, f'{zoom}_{tx}_{ty}.{ext}')
    print(f'{kind}: {len(jobs)} tiles at zoom {zoom}')
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda j: fetch(url.format(z=zoom, x=j[0], y=j[1]), path(*j)), jobs))
    w, h = (tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256
    out = np.zeros((h, w, 3), np.float64)
    for tx, ty in jobs:
        im = np.asarray(Image.open(path(tx, ty)).convert('RGB'), np.float64)
        out[(ty - ty0) * 256:(ty - ty0 + 1) * 256, (tx - tx0) * 256:(tx - tx0 + 1) * 256] = im
    return out, tx0 * 256, ty0 * 256


def bilinear(img, x, y):
    """img sampled at pixel coordinates (x, y) measured from its top-left corner (pixel centres at +0.5)."""
    x = np.clip(x - 0.5, 0, img.shape[1] - 1.001)
    y = np.clip(y - 0.5, 0, img.shape[0] - 1.001)
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    a, b = img[y0, x0], img[y0, x0 + 1]
    c, d = img[y0 + 1, x0], img[y0 + 1, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def main():
    cx, cz = (GROUND[0] + GROUND[1]) / 2, (GROUND[2] + GROUND[3]) / 2
    x0, z0 = cx - EXTENT / 2, cz - EXTENT / 2

    # Heights on the corners of a SIZE x SIZE grid.
    t = np.arange(SIZE) * (EXTENT / (SIZE - 1))
    X, Z = np.meshgrid(x0 + t, z0 + t)
    lat, lon = scene_to_latlon(X, Z)
    dem, ox, oy = mosaic(lat, lon, DEM_ZOOM, DEM_URL, 'dem', 'png')
    elev = dem[..., 0] * 256 + dem[..., 1] + dem[..., 2] / 256 - 32768
    px, py = mercator_px(lat, lon, DEM_ZOOM)
    heights = bilinear(elev[..., None], px - ox, py - oy)[..., 0]
    glat, glon = scene_to_latlon(np.array([0.0]), np.array([0.0]))
    gx, gy = mercator_px(glat, glon, DEM_ZOOM)
    base = float(bilinear(elev[..., None], gx - ox, gy - oy)[0, 0])
    print(f'heights {heights.min():.0f}..{heights.max():.0f} m; ground at the gate {base:.1f} m')

    # Satellite colour on cell centres of a TEX x TEX grid.
    s = (np.arange(TEX) + 0.5) * (EXTENT / TEX)
    X, Z = np.meshgrid(x0 + s, z0 + s)
    lat, lon = scene_to_latlon(X, Z)
    sat, ox, oy = mosaic(lat, lon, SAT_ZOOM, SAT_URL, 'sat', 'jpg')
    px, py = mercator_px(lat, lon, SAT_ZOOM)
    colour = bilinear(sat, px - ox, py - oy)

    out = os.path.join(ROOT, 'public', 'terrain')
    os.makedirs(out, exist_ok=True)
    dm = np.clip(np.round(heights * 10), 0, 65535).astype('<u2')
    dm.tofile(os.path.join(out, 'ho-heights.bin'))
    Image.fromarray(np.clip(colour, 0, 255).astype(np.uint8)).save(os.path.join(out, 'ho-satellite.jpg'), quality=86, optimize=True)

    ts = f"""// Generated by tools/terrain_extract.py. Do not edit by hand: re-run the tool.
// The land round Ho beyond the walkable world (terrain.ts): a grid in scene metres, centred on the middle of GROUND.
// Elevation: SRTM via the Mapzen/Tilezen Terrarium tiles (public domain). Colour: Sentinel-2 cloudless 2016 by EOX
// IT Services GmbH (contains modified Copernicus Sentinel data 2016), CC BY 4.0. See public/terrain/CREDITS.md.
export const TERRAIN = {{
  /** Height samples a side in heights (Uint16, decimetres above sea level, row = z, column = x, corners of the grid). */
  size: {SIZE},
  /** Metres a side. */
  extent: {EXTENT},
  centerX: {cx},
  centerZ: {cz},
  /** Height above sea level of the ground under the gate, where the scene's y = 0 is. [srtm] */
  base: {base:.1f},
  heights: 'terrain/ho-heights.bin',
  /** TEX x TEX, row 0 at the smallest z (load it with flipY off), column 0 at the smallest x. */
  satellite: 'terrain/ho-satellite.jpg',
}} as const;
"""
    open(os.path.join(ROOT, 'src', 'scene', 'terrainData.ts'), 'w', encoding='utf-8', newline='\n').write(ts)
    print('wrote', os.path.join(out, 'ho-heights.bin'), os.path.join(out, 'ho-satellite.jpg'), 'src/scene/terrainData.ts')


if __name__ == '__main__':
    main()
