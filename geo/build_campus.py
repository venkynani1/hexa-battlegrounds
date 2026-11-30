#!/usr/bin/env python3
"""Operation Coimbatore (campus edition): a Siruseri-style campus map of the 6 km square around India Land Tech Park.

Input : geo/raw/cbe-campus.json — OpenStreetMap (ODbL) for the bbox, via the Overpass API.
Output: content/cbe-campus.json  — walk-in buildings, major roads, parking, features, area labels (normalised 0..1)
        public/maps/cbe/scenery.json — every other building footprint (+height) and the local streets, for the 3D world

Normalised coordinates: u = 0.5 + east_km / 6, v = 0.5 + south_km / 6 (like Siruseri, x east, y south).
Walk-in buildings use their OSM footprint's bounding box, enlarged so rooms fit (an artistic choice, like Siruseri).
"""
import json, math, os

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
LAT0, LON0 = 11.0935, 76.9935         # between India Land Tech Park and Saravanampatti junction
SIZE_KM = 6.0
KX = 111.32 * math.cos(math.radians(LAT0)); KY = 110.574
els = json.load(open(os.path.join(HERE, 'raw', 'cbe-campus.json')))['elements']

def uv(lat, lon):
    return [round(0.5 + (lon - LON0) * KX / SIZE_KM, 5), round(0.5 - (lat - LAT0) * KY / SIZE_KM, 5)]
def pts(e):
    return [uv(p['lat'], p['lon']) for p in (e.get('geometry') or []) if p]
def bbox(p):
    xs = [q[0] for q in p]; ys = [q[1] for q in p]; return [min(xs), min(ys), max(xs), max(ys)]
def area(p):
    a = 0.0
    for i in range(len(p)):
        x0, y0 = p[i]; x1, y1 = p[(i + 1) % len(p)]; a += x0 * y1 - x1 * y0
    return abs(a) / 2
def ring(p, tol):
    if len(p) < 4: return p
    m = len(p) // 2
    return dp(p[:m + 1], tol)[:-1] + dp(p[m:] + [p[0]], tol)[:-1]
def inside(q): return 0 <= q[0] <= 1 and 0 <= q[1] <= 1
def dp(p, tol):
    if len(p) < 3: return p
    a, b = p[0], p[-1]; dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1e-9
    i, dm = 0, 0
    for k in range(1, len(p) - 1):
        d = abs(dx * (p[k][1] - a[1]) - dy * (p[k][0] - a[0])) / L
        if d > dm: i, dm = k, d
    return dp(p[:i + 1], tol)[:-1] + dp(p[i:], tol) if dm > tol else [a, b]

# ── walk-in buildings (OSM way id → id, name, floors, style) ─────────────────
WALKIN = {
    236700279: ('tower_d', 'Tower D', 7, 'tower'),               # placement approximate: Tower D is not tagged in OSM
    155614562: ('sdb1', 'SDB 1', 5, 'office'),
    335570067: ('sdb3', 'SDB 2 & 3', 5, 'office'),
    193099000: ('cafeteria', 'Cafeteria Block', 2, 'pavilion'),
}
by_name = {'KGISL Institute of Technology': ('kgisl_it', 'KGISL Institute of Technology', 4, 'learning'),
           'KCT Tech Park': ('kct_tp', 'KCT Tech Park', 4, 'brick'),
           'Central Canteen': ('bosch_canteen', 'Bosch Central Canteen', 2, 'pavilion')}
walk = []
for e in els:
    t = e.get('tags', {})
    if e['type'] != 'way' or 'building' not in t: continue
    spec = WALKIN.get(e['id']) or by_name.get(t.get('name', ''))
    if not spec or any(w['id'] == spec[0] for w in walk): continue
    p = pts(e)
    if len(p) < 3: continue
    x0, y0, x1, y1 = bbox(p); cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    w, h = max(x1 - x0, 0.012), max(y1 - y0, 0.009)
    k = min(2.4, 0.034 / max(w, h)); w, h = max(w * k, 0.022), max(h * k, 0.016)   # rooms need space: enlarge (artistic)
    walk.append({'id': spec[0], 'name': spec[1], 'floors': spec[2], 'style': spec[3], 'osm': e['id'], 'cx': cx, 'cy': cy, 'w': w, 'h': h})
# shrink pairs that overlap
for _ in range(30):
    moved = False
    for a in walk:
        for b in walk:
            if a is b: continue
            ox = (a['w'] + b['w']) / 2 + 0.006 - abs(a['cx'] - b['cx']); oy = (a['h'] + b['h']) / 2 + 0.006 - abs(a['cy'] - b['cy'])
            if ox > 0 and oy > 0:
                for z in (a, b): z['w'] = max(0.014, z['w'] * 0.92); z['h'] = max(0.011, z['h'] * 0.92)
                if ox < oy: a['cx'] += 0.002 if a['cx'] >= b['cx'] else -0.002
                else: a['cy'] += 0.002 if a['cy'] >= b['cy'] else -0.002
                moved = True
    if not moved: break
BUILDINGS = [[w['id'], w['name'], round(w['cx'] - w['w'] / 2, 4), round(w['cy'] - w['h'] / 2, 4), round(w['cx'] + w['w'] / 2, 4), round(w['cy'] + w['h'] / 2, 4), w['floors'], w['style']] for w in walk]
rects = [b[2:6] for b in BUILDINGS]
def in_walk(p, m=0.002):
    cx = sum(q[0] for q in p) / len(p); cy = sum(q[1] for q in p) / len(p)
    return any(r[0] - m < cx < r[2] + m and r[1] - m < cy < r[3] + m for r in rects)

# ── roads ────────────────────────────────────────────────────────────────────
MAJOR = {'trunk': 0.0062, 'trunk_link': 0.004, 'secondary': 0.0052, 'tertiary': 0.0045, 'tertiary_link': 0.0035, 'unclassified': 0.0034}
MINOR = {'residential': 0.0022, 'living_street': 0.0018, 'service': 0.0014}
ROADS, minor = [], []
for e in els:
    t = e.get('tags', {}); hw = t.get('highway')
    if e['type'] != 'way' or not hw: continue
    p = [q for q in pts(e)]
    if len(p) < 2 or not any(inside(q) for q in p): continue
    if hw in MAJOR:
        ROADS.append({'w': MAJOR[hw], 'pts': [[round(a, 4), round(b, 4)] for a, b in dp(p, 0.0004)], **({'n': t['name']} if t.get('name') else {})})
    elif hw in MINOR:
        minor.append({'w': MINOR[hw], 'p': [[round(a, 4), round(b, 4)] for a, b in dp(p, 0.0003)]})

# ── parking, sports grounds, parks, water ───────────────────────────────────
LOTS, FEATURES = [], []
parks = sorted([e for e in els if e['type'] == 'way' and e.get('tags', {}).get('amenity') == 'parking'], key=lambda e: -area(pts(e) or [[0, 0]]))
for e in parks[:8]:
    p = pts(e)
    if len(p) < 3 or in_walk(p): continue
    x0, y0, x1, y1 = bbox(p)
    if (x1 - x0) * (y1 - y0) < 0.00003: continue
    LOTS.append({'id': f'lot_{e["id"]}', 'x0': round(x0, 4), 'y0': round(y0, 4), 'x1': round(x1, 4), 'y1': round(y1, 4), 'rows': max(2, min(5, round((y1 - y0) / 0.004))), 'roof': False, 'name': e['tags'].get('name')})
for e in els:
    t = e.get('tags', {}); p = pts(e)
    if e['type'] != 'way' or len(p) < 3: continue
    if t.get('natural') == 'water' or t.get('water'):
        FEATURES.append({'kind': 'water', 'pts': [[round(a, 4), round(b, 4)] for a, b in ring(p, 0.0003)], **({'name': t['name']} if t.get('name') else {})})
    elif t.get('leisure') in ('pitch', 'stadium', 'track'):
        x0, y0, x1, y1 = bbox(p)
        if (x1 - x0) * (y1 - y0) < 0.000004: continue
        FEATURES.append({'kind': 'court', 'x': round((x0 + x1) / 2, 4), 'y': round((y0 + y1) / 2, 4), 'w': round(x1 - x0, 4), 'd': round(y1 - y0, 4)})
    elif t.get('leisure') in ('park', 'garden') or t.get('landuse') in ('grass', 'recreation_ground', 'village_green'):
        FEATURES.append({'kind': 'park', 'pts': [[round(a, 4), round(b, 4)] for a, b in ring(p, 0.0003)]})
# the India Land plaza and fountain (artistic): between the walk-in towers
ilt = [w for w in walk if w['id'] in ('tower_d', 'sdb1', 'cafeteria')]
if ilt:
    px = sum(w['cx'] for w in ilt) / len(ilt); py = sum(w['cy'] for w in ilt) / len(ilt) + 0.012
    FEATURES += [{'kind': 'plaza', 'x': round(px, 4), 'y': round(py, 4), 'r': 0.011}, {'kind': 'fountain', 'x': round(px, 4), 'y': round(py, 4), 'r': 0.0035}]

# ── area labels ──────────────────────────────────────────────────────────────
PLACES = []
FIX = {'Sarvanampatti': 'Saravanampatti'}
for e in els:
    t = e.get('tags', {})
    if e['type'] == 'node' and t.get('place') and t.get('name'):
        q = uv(e['lat'], e['lon'])
        if inside(q): PLACES.append({'name': FIX.get(t['name'], t['name']), 'x': q[0], 'y': q[1], 'kind': 'area'})
for nm in ['KGISL India Land', 'Kumaraguru College of Technology', 'Sri Ramakrishna Engineering college', 'SNS Institutions', 'KGISL Institute of Technology', 'Chinna Vedampatti Lake', 'Robert Bosch SEZ', 'Sahara City Homes,Coimbatore']:
    for e in els:
        if e.get('tags', {}).get('name') == nm and e.get('geometry'):
            p = pts(e); c = [sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p)]
            if inside(c): PLACES.append({'name': nm.replace(',Coimbatore', '').replace('Sri Ramakrishna Engineering college', 'Sri Ramakrishna Engineering College'), 'x': round(c[0], 4), 'y': round(c[1], 4), 'kind': 'campus'}); break

# ── scenery buildings ────────────────────────────────────────────────────────
EST = {'house': 7, 'residential': 8, 'apartments': 18, 'commercial': 12, 'retail': 8, 'office': 22, 'industrial': 9, 'school': 11, 'college': 14, 'university': 14, 'hospital': 15, 'temple': 10, 'roof': 4, 'shed': 4, 'hotel': 15}
TYPE = {'house': 1, 'residential': 1, 'apartments': 2, 'commercial': 3, 'retail': 3, 'office': 4, 'industrial': 5, 'warehouse': 5, 'school': 6, 'college': 6, 'university': 6, 'hospital': 7, 'temple': 8}
sc = []
for e in els:
    t = e.get('tags', {})
    if e['type'] != 'way' or 'building' not in t: continue
    p = pts(e)
    if len(p) < 3 or not inside(p[0]) or in_walk(p): continue
    p = ring(p, 0.00012)
    if len(p) < 3: continue
    a = area(p) * (SIZE_KM * 1000) ** 2
    if a < 15: continue
    b = t.get('building')
    if t.get('height'):
        try: h = float(str(t['height']).replace('m', ''))
        except ValueError: h = None
    else: h = None
    if h is None and t.get('building:levels'):
        try: h = int(float(t['building:levels'])) * 3.3 + 1
        except ValueError: h = None
    if h is None: h = EST.get(b, 0) or (4 if a < 40 else 7 if a < 250 else 10 if a < 1500 else 14)
    sc.append({'p': [[round(x, 5), round(y, 5)] for x, y in p], 'h': round(h, 1), 't': TYPE.get(b, 0), **({'n': t['name']} if t.get('name') else {})})

# occupancy grid (256 x 256, 23 m cells): 1 where a scenery building or street lies — trees and props avoid it
import base64
N = 256; occ = bytearray(N * N)
def mark(x, y):
    i, j = int(x * N), int(y * N)
    if 0 <= i < N and 0 <= j < N: occ[j * N + i] = 1
for b in sc:
    xs = [q[0] for q in b['p']]; ys = [q[1] for q in b['p']]
    for x in [min(xs), (min(xs) + max(xs)) / 2, max(xs)]:
        for y in [min(ys), (min(ys) + max(ys)) / 2, max(ys)]: mark(x, y)
for r in minor + [{'p': r['pts']} for r in ROADS]:
    for (x0, y0), (x1, y1) in zip(r['p'], r['p'][1:]):
        n = max(1, int(math.hypot(x1 - x0, y1 - y0) * N * 2))
        for k in range(n + 1): mark(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n)
out_occ = base64.b64encode(bytes(occ)).decode()

out = {'size_km': SIZE_KM, 'occ': out_occ, 'centre': {'lat': LAT0, 'lon': LON0}, 'BUILDINGS': BUILDINGS, 'ROADS': ROADS, 'LOTS': LOTS, 'FEATURES': FEATURES, 'PLACES': PLACES,
       'walkin_osm': {w['id']: w['osm'] for w in walk},
       'attribution': 'Map data © OpenStreetMap contributors (ODbL). Walk-in buildings are enlarged; Tower D placement is approximate.'}
open(os.path.join(ROOT, 'content', 'cbe-layout.mjs'), 'w').write('// GENERATED by geo/build_campus.py from OpenStreetMap (ODbL) — do not edit.\nexport default ' + json.dumps(out, separators=(',', ':')) + ';\n')
os.makedirs(os.path.join(ROOT, 'public', 'maps', 'cbe'), exist_ok=True)
json.dump({'b': sc, 'r': minor}, open(os.path.join(ROOT, 'public', 'maps', 'cbe', 'scenery.json'), 'w'), separators=(',', ':'))
print(f'walk-in {len(BUILDINGS)} · major roads {len(ROADS)} · minor {len(minor)} · lots {len(LOTS)} · features {len(FEATURES)} · places {len(PLACES)} · scenery {len(sc)} · '
      f'{os.path.getsize(os.path.join(ROOT, "public", "maps", "cbe", "scenery.json")) / 1e6:.1f} MB')
for b in BUILDINGS: print('  ', b)
