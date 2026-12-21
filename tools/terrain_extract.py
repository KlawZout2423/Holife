"""
The land round Ho beyond the walkable world, from real data: the Ho hills, Mount Adaklu, the Togo range.

  python -P tools/terrain_extract.py

Downloads (cached in tools/.cache/terrain, so a re-run is free):
  - elevation: Mapzen/Tilezen "Terrarium" tiles on AWS (zoom 12, ~38 m a pixel). Over Ghana they are SRTM, public
    domain (USGS/NASA). https://registry.opendata.aws/terrain-tiles/
  - colour: one Sentinel-2 pass over Ho, the newest clear one (SCENE_DATE), 10 m a pixel, read straight from the
    open archive on AWS (only the part round Ho). Copernicus Sentinel data is free to use and change, commercially
    too, with the credit in public/terrain/CREDITS.md. https://registry.opendata.aws/sentinel-2-l2a-cogs/
    To move to a newer pass: python -P tools/terrain_extract.py --list, then change SCENE_DATE and SCENES.

Writes, resampled onto the scene's own axes (x right facing the gate from outside, z out of the campus; geo.ts):
  public/terrain/ho-heights.bin   Uint16 little-endian, SIZE x SIZE, decimetres above sea level, row = z, col = x
  public/terrain/ho-satellite.jpg TEX x TEX, row 0 at the smallest z, column 0 at the smallest x
  public/terrain/ho-town.jpg      the walkable town and 200 m past it, TOWN_STEP m a pixel, the same way up: the minimap's ground
  src/scene/terrainData.ts        the grid's extent and centre, the ground height under the gate, the town picture's box

Python 3 with numpy, Pillow and rasterio (run with -P, not -I: they live in the user site).
"""
import io, json, math, os, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

# Read by GDAL when rasterio loads: no directory listings, small cache, retries on a poor line.
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_CACHEMAX='64',
                  GDAL_HTTP_TIMEOUT='60', GDAL_HTTP_MAX_RETRY='4', GDAL_HTTP_RETRY_DELAY='2',
                  GDAL_HTTP_USERAGENT='terrain-tool/1.0')
import numpy as np
import rasterio
from PIL import Image
from rasterio.warp import transform
from rasterio.windows import Window

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'tools', '.cache', 'terrain')

SIZE = 512  # height samples a side
EXTENT = 49152.0  # metres a side: +-24.6 km, enough for Mount Adaklu (~16 km) and the ridges past it
TEX = 2048  # satellite pixels a side (24 m a pixel)
DEM_ZOOM = 12
DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
# The middle of the land grid, in scene metres. Fixed: terrain.ts LAND.flatTo is measured from here, and the hills
# would shift if it followed GROUND each time the walkable ground grows.
CENTRE = (130.0, -215.0)
SCENE_DATE = '2026-12-08'  # 0.3% cloud, none of it over Ho
# One pass, cut into two map sheets that meet just west of Ho (the first wins where they overlap).
SCENES = ['31/N/BH/2026/12/S2B_31NBH_20261208_0_L2A', '30/N/ZN/2026/12/S2B_30NZN_20261208_0_L2A']
SCENE_URL = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/{}/TCI.tif'
STAC_URL = 'https://earth-search.aws.element84.com/v1/search'
TOWN_MARGIN = 240  # metres of picture past GROUND, so the enlarged radar never runs off it
TOWN_STEP = 5  # metres a pixel (the pass is 10 m; turning it onto the scene's axes needs the room)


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
    req = urllib.request.Request(url, headers={'User-Agent': 'terrain-tool/1.0'})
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


def sentinel(lat, lon, step):
    """The pass's true colour at the points, from its full 10 m picture (step 10) or its 20 m overview (step 20)."""
    out = np.zeros(lat.shape + (3,), np.uint8)
    done = np.zeros(lat.shape, bool)
    for name in SCENES:
        with rasterio.open(SCENE_URL.format(name)) as r:
            X, Y = transform('EPSG:4326', r.crs, lon.ravel().tolist(), lat.ravel().tolist())
            px = (np.asarray(X, np.float64).reshape(lat.shape) - r.transform.c) / step
            py = (r.transform.f - np.asarray(Y, np.float64).reshape(lat.shape)) / step
            del X, Y
            k, n = step // 10, r.width * 10 // step
            x0, x1 = max(0, int(px.min()) - 2), min(n, int(px.max()) + 3)
            y0, y1 = max(0, int(py.min()) - 2), min(n, int(py.max()) + 3)
            if x0 >= x1 or y0 >= y1:
                continue
            path = os.path.join(CACHE, 's2', f'{name.split("/")[-1]}_{step}m_{x0}_{y0}_{x1}_{y1}.png')
            if os.path.exists(path):
                img = np.asarray(Image.open(path))
            else:
                print(f'{name}: {x1 - x0} x {y1 - y0} px at {step} m', flush=True)
                img = np.moveaxis(r.read(window=Window(x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k),
                                         out_shape=(3, y1 - y0, x1 - x0)), 0, -1)
                os.makedirs(os.path.dirname(path), exist_ok=True)
                Image.fromarray(img).save(path + '.part', 'PNG')
                os.replace(path + '.part', path)
        inside = (px > x0 + 1) & (px < x1 - 1) & (py > y0 + 1) & (py < y1 - 1) & ~done
        for i in range(0, lat.shape[0], 128):  # in strips: a whole float picture is a lot of memory
            m = inside[i:i + 128]
            if not m.any():
                continue
            u, v = px[i:i + 128][m] - x0, py[i:i + 128][m] - y0
            seen = img[v.astype(int), u.astype(int)].any(axis=-1)  # 0, 0, 0 is past the edge of the pass
            c = np.clip(np.round(bilinear(img, u, v)), 0, 255).astype(np.uint8)
            rows, cols = np.nonzero(m)
            out[i + rows[seen], cols[seen]] = c[seen]
            done[i + rows[seen], cols[seen]] = True
    if not done.all():
        raise RuntimeError(f'{(~done).mean():.1%} of the picture has no satellite data')
    return out


def box_sum(a, r):
    """Sums over (2r + 1)-pixel squares, the edges padded with zeros."""
    for axis in (0, 1):
        c = np.cumsum(np.pad(a, [(r + 1, r) if k == axis else (0, 0) for k in (0, 1)]), axis=axis, dtype=np.float64)
        n = a.shape[axis]
        a = np.take(c, np.arange(2 * r + 1, n + 2 * r + 1), axis) - np.take(c, np.arange(n), axis)
    return a


def mend_slopes(colour, heights):
    """
    The archive's terrain correction over-brightens steep slopes that were in shade: pale streaks along the ridges and
    up Mount Adaklu that aren't on the ground. Turns them down to about the brightness of the forest round them, with
    the detail left in. Villages and bare earth are warm (red above green), so they are left alone.
    """
    usual, keep = 60.0, 0.15  # the hills' forest averages about 60 of 255; how much of the excess over that stays
    slope = np.hypot(*np.gradient(heights, EXTENT / (SIZE - 1)))
    slope = np.asarray(Image.fromarray(slope.astype(np.float32)).resize((TEX, TEX), Image.BILINEAR))
    steep = np.clip(box_sum(np.clip((slope - 0.06) / 0.08, 0, 1), 4) / 81 * 1.5, 0, 1)  # fades in up the foot of a slope
    c = colour.astype(np.float32)
    light = c.mean(axis=-1)
    pale = (light > usual) & (c[..., 1] >= c[..., 0])
    share = box_sum(pale.astype(np.float32), 3) / 49  # a streak's white middle is neither green nor warm: go by what's round it
    weight = steep * np.clip((share - 0.25) / 0.35, 0, 1)
    over = np.maximum(light - usual, 0) * weight
    forest = c[(slope > 0.12) & ~pale & (c[..., 1] >= c[..., 0])].mean(axis=0)
    tint = np.clip(over / 50, 0, 1)[..., None]  # the brighter the streak, the less of its own (grey) colour is true
    target = (light - over * (1 - keep))[..., None]
    out = target * ((1 - tint) * c / np.maximum(light, 1)[..., None] + tint * forest / forest.mean())
    print(f'turned down {(over > 5).mean():.2%} of the land: over-bright steep slopes')
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


def list_passes():
    """The newest clear passes over the gate, to choose SCENE_DATE from."""
    body = {'collections': ['sentinel-2-l2a'], 'intersects': {'type': 'Point', 'coordinates': [LON0, LAT0]}, 'limit': 60,
            'sortby': [{'field': 'properties.datetime', 'direction': 'desc'}], 'query': {'eo:cloud_cover': {'lt': 10}}}
    req = urllib.request.Request(STAC_URL, data=json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json', 'User-Agent': 'terrain-tool/1.0'})
    with urllib.request.urlopen(req, timeout=60) as r:
        for f in json.load(r)['features']:
            print(f['properties']['datetime'][:10], f"{f['properties']['eo:cloud_cover']:5.1f}% cloud ", f['id'])


def main():
    cx, cz = CENTRE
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
    colour = mend_slopes(sentinel(lat, lon, 20), heights)
    del X, Z, lat, lon

    # The town, closer: the same pass at its full 10 m.
    tx0, tx1, tz0, tz1 = GROUND[0] - TOWN_MARGIN, GROUND[1] + TOWN_MARGIN, GROUND[2] - TOWN_MARGIN, GROUND[3] + TOWN_MARGIN
    X, Z = np.meshgrid(np.arange(tx0 + TOWN_STEP / 2, tx1, TOWN_STEP), np.arange(tz0 + TOWN_STEP / 2, tz1, TOWN_STEP))
    town = sentinel(*scene_to_latlon(X, Z), 10)

    out = os.path.join(ROOT, 'public', 'terrain')
    os.makedirs(out, exist_ok=True)
    dm = np.clip(np.round(heights * 10), 0, 65535).astype('<u2')
    dm.tofile(os.path.join(out, 'ho-heights.bin'))
    Image.fromarray(colour).save(os.path.join(out, 'ho-satellite.jpg'), quality=86, optimize=True)
    Image.fromarray(town).save(os.path.join(out, 'ho-town.jpg'), quality=90, optimize=True)

    ts = f"""// Generated by tools/terrain_extract.py. Do not edit by hand: re-run the tool.
// The land round Ho beyond the walkable world (terrain.ts): a grid in scene metres, centred on the middle of GROUND.
// Elevation: SRTM via the Mapzen/Tilezen Terrarium tiles (public domain). Colour: Sentinel-2,
// {SCENE_DATE} (contains modified Copernicus Sentinel data {SCENE_DATE[:4]}). See public/terrain/CREDITS.md.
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

/** The walkable town from above on the day `taken`, {TOWN_STEP} m a pixel, row 0 at minZ and column 0 at minX: the minimap's ground. */
export const TOWN_PHOTO = {{
  url: 'terrain/ho-town.jpg',
  taken: '{SCENE_DATE}',
  minX: {tx0:g},
  minZ: {tz0:g},
  width: {tx1 - tx0:g},
  depth: {tz1 - tz0:g},
}} as const;
"""
    open(os.path.join(ROOT, 'src', 'scene', 'terrainData.ts'), 'w', encoding='utf-8', newline='\n').write(ts)
    print('wrote', os.path.join(out, 'ho-heights.bin'), os.path.join(out, 'ho-satellite.jpg'), os.path.join(out, 'ho-town.jpg'), 'src/scene/terrainData.ts')


if __name__ == '__main__':
    list_passes() if '--list' in sys.argv else main()
