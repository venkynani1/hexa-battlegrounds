#!/usr/bin/env python3
"""Operation Coimbatore · step 1: cut the Coimbatore world out of the Tamil Nadu OpenStreetMap extract.

Input : geo/raw/tamil_nadu.osm.pbf  (© OpenStreetMap contributors, ODbL — see geo/ATTRIBUTION.md)
Output: geo/out/osm.json  — roads, rail, buildings, water, landuse and named places inside the world square,
        in local metres around the destination (x east, y south).

The world is a 56 km square centred on the KGISL India Land / CHIL SEZ campus polygon (OSM way 171990123),
so every point within 28 km of the destination is inside it.
"""
import json, math, os, sys, time
import osmium

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'raw', 'tamil_nadu.osm.pbf')
OUT = os.path.join(HERE, 'out', 'osm.json')

# Verified centre: centroid of OSM way 171990123 "KGISL India Land" (landuse=commercial, crossed by CHIL-SEZ Road)
LAT0, LON0 = 11.10309, 76.98776
HALF = 28000.0                      # metres from the centre to each edge of the world square
M_LAT = 110574.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))
DLAT = HALF / M_LAT; DLON = HALF / M_LON
BBOX = (LON0 - DLON, LAT0 - DLAT, LON0 + DLON, LAT0 + DLAT)

def xy(lon, lat):
    return (round((lon - LON0) * M_LON, 1), round(-(lat - LAT0) * M_LAT, 1))

def inside(lon, lat):
    return BBOX[0] <= lon <= BBOX[2] and BBOX[1] <= lat <= BBOX[3]

ROAD = {'motorway': 1, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'motorway_link': 2, 'trunk_link': 2,
        'primary_link': 3, 'secondary_link': 4, 'tertiary_link': 4, 'unclassified': 5, 'residential': 5, 'living_street': 6, 'service': 6}
LAND = {'forest': 'forest', 'wood': 'forest', 'farmland': 'farm', 'meadow': 'grass', 'grass': 'grass', 'orchard': 'farm', 'plantation': 'farm',
        'residential': 'res', 'industrial': 'ind', 'commercial': 'com', 'retail': 'com', 'park': 'park', 'recreation_ground': 'park',
        'scrub': 'scrub', 'heath': 'scrub', 'quarry': 'quarry', 'cemetery': 'grass', 'military': 'ind', 'railway': 'ind', 'aerodrome': 'air'}

class H(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.roads = []; self.rail = []; self.rivers = []; self.bld = []; self.water = []; self.land = []; self.places = []

    def node(self, n):
        t = n.tags
        if 'name' not in t or not n.location.valid() or not inside(n.location.lon, n.location.lat):
            return
        kind = t.get('place') or t.get('amenity') or t.get('tourism') or t.get('aeroway') or t.get('railway') or t.get('shop') or t.get('historic') or t.get('leisure') or t.get('natural')
        if not kind:
            return
        if t.get('place') in ('suburb', 'neighbourhood', 'town', 'village', 'city', 'quarter', 'hamlet') or kind in (
                'mall', 'station', 'aerodrome', 'terminal', 'place_of_worship', 'university', 'college', 'hospital', 'stadium', 'peak',
                'attraction', 'museum', 'park', 'bus_station', 'temple', 'viewpoint', 'lake'):
            x, y = xy(n.location.lon, n.location.lat)
            self.places.append({'name': t['name'], 'kind': kind, 'x': x, 'y': y, 'osm': f'n{n.id}', 'lat': round(n.location.lat, 6), 'lon': round(n.location.lon, 6)})

    def way(self, w):
        t = w.tags
        hw = t.get('highway'); rw = t.get('railway'); ww = t.get('waterway')
        if not (hw in ROAD or rw in ('rail',) or ww in ('river', 'canal', 'stream')):
            return
        try:
            pts = [(n.lon, n.lat) for n in w.nodes if n.location.valid()]
        except osmium.InvalidLocationError:
            return
        if len(pts) < 2 or not any(inside(*p) for p in pts):
            return
        p = [xy(*q) for q in pts]
        if hw in ROAD:
            r = {'c': ROAD[hw], 'p': p}
            if t.get('bridge') in ('yes', 'viaduct'): r['b'] = 1
            if t.get('name'): r['n'] = t['name']
            if t.get('oneway') == 'yes': r['o'] = 1
            lanes = t.get('lanes')
            if lanes and lanes.isdigit(): r['l'] = int(lanes)
            self.roads.append(r)
        elif rw == 'rail':
            self.rail.append({'p': p, **({'b': 1} if t.get('bridge') == 'yes' else {})})
        else:
            self.rivers.append({'k': ww, 'p': p, **({'n': t['name']} if t.get('name') else {})})

    def area(self, a):
        t = a.tags
        b = t.get('building'); nat = t.get('natural'); lu = t.get('landuse') or t.get('leisure') or t.get('aeroway')
        water = nat == 'water' or t.get('water') in ('lake', 'reservoir', 'pond') or lu == 'reservoir'
        kind = 'b' if b else 'w' if water else 'l' if (lu in LAND or nat in LAND) else None
        if not kind:
            return
        try:
            for outer in a.outer_rings():
                ring = [(n.lon, n.lat) for n in outer]
                if len(ring) < 4 or not any(inside(*q) for q in ring):
                    continue
                p = [xy(*q) for q in ring[:-1]]
                if kind == 'b':
                    rec = {'p': p}
                    lv = t.get('building:levels'); ht = t.get('height')
                    try:
                        if ht: rec['h'] = float(str(ht).replace('m', '').strip())
                    except ValueError:
                        pass
                    try:
                        if lv: rec['lv'] = int(float(lv))
                    except ValueError:
                        pass
                    if b not in ('yes',): rec['t'] = b
                    if t.get('name'): rec['n'] = t['name']
                    self.bld.append(rec)
                elif kind == 'w':
                    self.water.append({'p': p, **({'n': t['name']} if t.get('name') else {})})
                else:
                    self.land.append({'k': LAND.get(lu) or LAND.get(nat), 'p': p, **({'n': t['name']} if t.get('name') else {})})
        except osmium.InvalidLocationError:
            pass

if __name__ == '__main__':
    t0 = time.time()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    h = H()
    h.apply_file(SRC, locations=True, idx='flex_mem')
    out = {'centre': {'lat': LAT0, 'lon': LON0, 'source': 'OSM way 171990123 (KGISL India Land, landuse=commercial)'},
           'half_m': HALF, 'bbox': BBOX, 'roads': h.roads, 'rail': h.rail, 'rivers': h.rivers, 'buildings': h.bld,
           'water': h.water, 'land': h.land, 'places': h.places}
    with open(OUT, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    print({k: len(v) for k, v in out.items() if isinstance(v, list)}, f'{time.time() - t0:.0f}s', file=sys.stderr)
