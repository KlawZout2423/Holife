"""
The bare ground under the walkable town, from height maps measured from space. First of the two steps that make the
game's hills (docs/hills.md); the second, tools/hills_bake.ts, fits it to the streets and buildings.

  python -P tools/hills_ground.py            writes tools/hills/ground.json
  python -P tools/hills_ground.py --check    and compares it with NASA's laser heights (about 40 small downloads more)

Reads (cached in tools/.cache/hills, so a re-run is free), only the few kilometres round Ho of each:
  - Copernicus GLO-30 (radar, 2011-2015), 30 m a pixel: https://registry.opendata.aws/copernicus-dem/
  - ALOS World 3D 30 m (stereo photos, 2006-2011): https://planetarycomputer.microsoft.com/dataset/alos-dem
  - to check: ICESat-2 ATL08 (laser, since 2018), the ground heights along its tracks: https://openaltimetry.earthdatacloud.nasa.gov
Credits and licences: public/terrain/CREDITS.md.

Both maps see roofs and treetops as ground, and neither sees anything smaller than a building. So: their average (their
mistakes are unrelated, so averaging cancels some), less whatever stands up above its surroundings (the lowest 15% of
the heights within 88 m, riding on a 60 m smoothing), smoothed over 24 m. Checked against 281 laser points round Ho:
half within 0.5 m, nine in ten within 1.5 m. The shuttle's map (SRTM, 2000), which terrain.ts draws the far land from,
is within 1.0 m and 2.7 m.

Python 3 with numpy, scipy and rasterio.
"""
import json, math, os, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

# Read by GDAL when rasterio loads: no directory listings, small cache, retries on a poor line.
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_CACHEMAX='64', GDAL_HTTP_TIMEOUT='60',
                  GDAL_HTTP_MAX_RETRY='4', GDAL_HTTP_RETRY_DELAY='2', GDAL_HTTP_USERAGENT='terrain-tool/1.0')
import numpy as np
import rasterio
from rasterio.windows import from_bounds
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'tools', '.cache', 'hills')
OUT = os.path.join(ROOT, 'tools', 'hills', 'ground.json')

STEP = 16.0  # metres between the points written
MARGIN = 20  # points more on every side, for the filters
BOX = (0.425, 6.550, 0.515, 6.635)  # what is read of the maps: west, south, east, north
COPERNICUS = 'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N06_00_E000_00_DEM/Copernicus_DSM_COG_10_N06_00_E000_00_DEM.tif'
PLANETARY = 'https://planetarycomputer.microsoft.com/api/'


def source(path):
    return open(os.path.join(ROOT, 'src', 'scene', path), encoding='utf-8').read()


def constants():
    """The anchor and bearing in geo.ts and the hills' grid in hills.ts, so nothing can drift apart."""
    a = re.search(r'GEO_ANCHOR = \{ lat: ([\d.-]+), lon: ([\d.-]+), sceneZ: ([\d.-]+) \}', source('geo.ts'))
    b = re.search(r'BEARING_IN = ([\d.]+)', source('geo.ts'))
    grid = {k: float(re.search(rf'\b{k}: ([\d.-]+),', source('hills.ts'))[1]) for k in ('minX', 'minZ', 'cell', 'cols', 'rows')}
    return float(a[1]), float(a[2]), float(a[3]), float(b[1]), grid


LAT0, LON0, SCENE_Z0, BEARING, GRID = constants()
RAD = math.pi / 180
PHI = LAT0 * RAD
M_LAT = 111132.954 - 559.822 * math.cos(2 * PHI) + 1.175 * math.cos(4 * PHI)
M_LON = 111412.84 * math.cos(PHI) - 93.5 * math.cos(3 * PHI)
IN = (math.sin(BEARING * RAD), math.cos(BEARING * RAD))
RIGHT = (math.sin((BEARING + 90) * RAD), math.cos((BEARING + 90) * RAD))


def scene_to_latlon(x, z):
    """The inverse of toScene() in geo.ts."""
    q = SCENE_Z0 - z
    return LAT0 + (x * RIGHT[1] + q * IN[1]) / M_LAT, LON0 + (x * RIGHT[0] + q * IN[0]) / M_LON


def latlon_to_scene(lat, lon):
    north, east = (lat - LAT0) * M_LAT, (lon - LON0) * M_LON
    return east * RIGHT[0] + north * RIGHT[1], SCENE_Z0 - (east * IN[0] + north * IN[1])


def get_json(url, body=None):
    headers = {'Accept': 'application/json', 'User-Agent': 'terrain-tool/1.0', **({} if body is None else {'Content-Type': 'application/json'})}
    req = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(), headers=headers)
    for k in range(4):
        try:
            return json.load(urllib.request.urlopen(req, timeout=60))
        except Exception as e:
            err = e
            time.sleep(2)
    raise err


def alos_url():
    point = {'type': 'Point', 'coordinates': [LON0, LAT0]}
    found = get_json(PLANETARY + 'stac/v1/search', {'collections': ['alos-dem'], 'intersects': point, 'limit': 1})['features'][0]
    return found['assets']['data']['href'] + '?' + get_json(PLANETARY + 'sas/v1/token/alos-dem')['token']


def height_map(name, url):
    """The part of a height map inside BOX: heights, the west and north edges, the size of a pixel (degrees)."""
    path = os.path.join(CACHE, f'{name}.npz')
    if not os.path.exists(path):
        with rasterio.open(url()) as r:
            w = from_bounds(*BOX, r.transform).round_offsets().round_lengths()
            t = r.window_transform(w)
            os.makedirs(CACHE, exist_ok=True)
            np.savez(path, a=r.read(1, window=w).astype('f4'), x0=t.c, y0=t.f, dx=t.a, dy=-t.e)
    d = np.load(path)
    return d['a'], float(d['x0']), float(d['y0']), float(d['dx']), float(d['dy'])


def sample(m, x, z):
    a, x0, y0, dx, dy = m
    lat, lon = scene_to_latlon(x, z)
    return ndimage.map_coordinates(a, [(y0 - lat) / dy - 0.5, (lon - x0) / dx - 0.5], order=1, mode='nearest')


def ground():
    """Bare-ground heights (m above sea level) on the 16 m grid with its margin, and the grid's x and z."""
    cols, rows = [int((GRID[k] - 1) * GRID['cell'] / STEP) + 1 for k in ('cols', 'rows')]
    gx = GRID['minX'] + STEP * np.arange(-MARGIN, cols + MARGIN)
    gz = GRID['minZ'] + STEP * np.arange(-MARGIN, rows + MARGIN)
    X, Z = np.meshgrid(gx, gz)
    cop = sample(height_map('cop', lambda: COPERNICUS), X, Z)
    alos = sample(height_map('alos-dem', alos_url), X, Z)
    f = (cop + alos - np.median(alos - cop)) / 2
    smooth = ndimage.gaussian_filter(f, 60 / STEP)
    low = smooth + ndimage.percentile_filter(f - smooth, 15, size=11)
    return ndimage.gaussian_filter(low, 24 / STEP), gx, gz


def laser_points():
    """ICESat-2's ground heights near Ho: x, z, height."""
    box = (0.440, 6.565, 0.500, 6.620)
    found = get_json('https://cmr.earthdata.nasa.gov/search/granules.json?short_name=ATL08&page_size=200&bounding_box=' + ','.join(map(str, box)))
    runs = set()
    for e in found['feed']['entry']:
        m = re.search(r'ATL08_(\d{4})(\d\d)(\d\d)\d{6}_(\d{4})', e.get('producer_granule_id') or e['title'])
        if m:
            runs.add((f'{m[1]}-{m[2]}-{m[3]}', int(m[4])))

    def track(run):
        path = os.path.join(CACHE, 'laser', f'{run[0]}_{run[1]}.json')
        if not os.path.exists(path):
            q = dict(client='portal', date=run[0], minx=box[0], miny=box[1], maxx=box[2], maxy=box[3], trackId=run[1], outputFormat='json')
            d = get_json('https://openaltimetry.earthdatacloud.nasa.gov/data/api/icesat2/atl08?' + urllib.parse.urlencode(q))
            os.makedirs(os.path.dirname(path), exist_ok=True)
            json.dump(d, open(path, 'w'))
        return json.load(open(path))

    out = []
    with ThreadPoolExecutor(4) as pool:
        for d in pool.map(track, sorted(runs)):
            for s in d.get('series', []):
                for p in s.get('lat_lon_elev_canopy', []):
                    if p[2] is not None:
                        out.append((*latlon_to_scene(p[0], p[1]), p[2]))
    return np.array(out, float)


def check(g, gx, gz):
    p = laser_points()
    p = p[(p[:, 0] > gx[0] + 80) & (p[:, 0] < gx[-1] - 80) & (p[:, 1] > gz[0] + 80) & (p[:, 1] < gz[-1] - 80) & (np.abs(p[:, 2]) < 2000)]
    # each laser height is for 100 m of track, which runs within a few degrees of north
    n = math.hypot(RIGHT[1], IN[1])
    ux, uz = RIGHT[1] / n, -IN[1] / n
    along = np.mean([ndimage.map_coordinates(g, [(p[:, 1] + t * uz - gz[0]) / STEP, (p[:, 0] + t * ux - gx[0]) / STEP], order=1) for t in (-40, -20, 0, 20, 40)], 0)
    e = along - p[:, 2]
    e = np.abs(e - np.median(e))  # the two count sea level differently
    print(f'against {len(e)} laser points: half within {np.median(e):.2f} m, nine in ten within {np.percentile(e, 90):.2f} m')


def main():
    g, gx, gz = ground()
    at = lambda x, z: float(ndimage.map_coordinates(g, [[(z - gz[0]) / STEP], [(x - gx[0]) / STEP]], order=1)[0])
    gate = at(0, 0)
    core = np.round((g[MARGIN:-MARGIN, MARGIN:-MARGIN] - gate) * 100).astype(int)
    print(f'the gate is {gate:.1f} m above the sea; the ground runs from {core.min() / 100:.1f} to {core.max() / 100:.1f} m of it')
    if '--check' in sys.argv:
        check(g, gx, gz)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    head = json.dumps({'about': 'Made by tools/hills_ground.py: the bare ground, centimetres above the gate, a row for each z.',
                       'minX': GRID['minX'], 'minZ': GRID['minZ'], 'step': STEP, 'cols': core.shape[1], 'rows': core.shape[0], 'gate': round(gate, 1)})
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(head[:-1] + ', "cm": [\n' + ',\n'.join(','.join(map(str, r)) for r in core) + '\n]}\n')
    print('wrote', OUT)


if __name__ == '__main__':
    main()
