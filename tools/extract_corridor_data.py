"""
Extract HTU Gate -> Poly/Nogora Junction -> Mawuli Schools corridor data from Overpass JSON.
Produces GeoJSON files and a summary; does not fabricate missing data.
"""
from __future__ import annotations
import json, math, os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'docs/reference/corridor-data'
OUT = DATA
BBOX = (6.588, 0.465, 6.605, 0.480)  # S,W,N,E

# geo anchor from src/scene/geo.ts
LAT0, LON0, SCENE_Z0, BEARING_IN = 6.59192, 0.46995, 1.5, 218
RAD = math.pi / 180
PHI = LAT0 * RAD
M_PER_DEG_LAT = 111132.954 - 559.822 * math.cos(2 * PHI) + 1.175 * math.cos(4 * PHI)
M_PER_DEG_LON = 111412.84 * math.cos(PHI) - 93.5 * math.cos(3 * PHI)
IN_ = (math.sin(BEARING_IN * RAD), math.cos(BEARING_IN * RAD))
RIGHT = (math.sin((BEARING_IN + 90) * RAD), math.cos((BEARING_IN + 90) * RAD))

def to_scene(lat, lon):
    east = (lon - LON0) * M_PER_DEG_LON
    north = (lat - LAT0) * M_PER_DEG_LAT
    x = east * RIGHT[0] + north * RIGHT[1]
    z = SCENE_Z0 - (east * IN_[0] + north * IN_[1])
    return x, z

def load():
    p = DATA / 'overpass-highways.json'
    if not p.exists():
        raise SystemExit(f'missing {p}')
    return json.loads(p.read_text(encoding='utf-8'))

def way_coords(el):
    # out geom gives geometry: [{lat,lon},...]
    geom = el.get('geometry')
    if geom:
        return [(p['lon'], p['lat']) for p in geom]
    return []

def main():
    obj = load()
    elements = obj.get('elements', [])
    highways = [e for e in elements if e.get('type') == 'way' and 'highway' in e.get('tags', {})]
    buildings = [e for e in elements if e.get('type') in ('way','relation') and 'building' in e.get('tags', {})]

    features = []
    for e in highways:
        coords = way_coords(e)
        if len(coords) < 2: continue
        tags = e.get('tags', {})
        props = {
            'osm_type': e['type'], 'osm_id': e['id'],
            **{k:v for k,v in tags.items() if k in ('highway','name','surface','lanes','width','oneway','bridge','layer','ref','service','access')},
        }
        # scene coords as property for convenience
        sc = [list(to_scene(lat,lon)) for lon,lat in coords]
        props['scene_coords_xz'] = [[round(x,3), round(z,3)] for x,z in sc]
        features.append({'type':'Feature','properties':props,'geometry':{'type':'LineString','coordinates':coords}})
    (OUT/'corridor-highways.geojson').write_text(json.dumps({'type':'FeatureCollection','features':features}, indent=2), encoding='utf-8')

    # building footprints
    bfeat=[]
    for e in buildings:
        coords = way_coords(e)
        if len(coords) < 3: continue
        tags=e.get('tags',{})
        props={'osm_type':e['type'],'osm_id':e['id'], **{k:v for k,v in tags.items() if k in ('building','name','amenity','shop','addr:housename')}}
        ring = coords + ([coords[0]] if coords[0]!=coords[-1] else [])
        bfeat.append({'type':'Feature','properties':props,'geometry':{'type':'Polygon','coordinates':[ring]}})
    (OUT/'corridor-buildings.geojson').write_text(json.dumps({'type':'FeatureCollection','features':bfeat}, indent=2), encoding='utf-8')

    # corridor-relevant named roads
    focus_names = {'Poly Street','Ho - Aflao Road','Gbalave Street','Mawuli Hostel Street'}
    focus=[]
    for f in features:
        n=f['properties'].get('name')
        if n in focus_names or 'Poly' in (n or '') or 'Mawuli' in (n or '') or 'Nogora' in (n or ''):
            focus.append(f)
    (OUT/'corridor-focus-roads.geojson').write_text(json.dumps({'type':'FeatureCollection','features':focus}, indent=2), encoding='utf-8')

    # summary
    names={}
    for f in features:
        n=f['properties'].get('name','(unnamed)')
        names[n]=names.get(n,0)+1
    summary={
        'bbox':{'south':BBOX[0],'west':BBOX[1],'north':BBOX[2],'east':BBOX[3]},
        'counts':{'highway_features':len(features),'building_features':len(bfeat),'focus_features':len(focus)},
        'highway_names':dict(sorted(names.items(), key=lambda kv:-kv[1])),
    }
    (OUT/'corridor-summary.json').write_text(json.dumps(summary, indent=2), encoding='utf-8')
    print(json.dumps(summary['counts']))
    print('focus',len(focus))
    for f in focus:
        p=f['properties']
        print(p.get('osm_id'),p.get('highway'),p.get('name'),len(f['geometry']['coordinates']))

if __name__=='__main__':
    main()
