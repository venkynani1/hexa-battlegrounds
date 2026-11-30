#!/usr/bin/env python3
"""Operation Coimbatore · step 2: turn geo/out/osm.json + SRTM tiles into compact game assets.

Writes public/maps/coimbatore/:
  meta.json      world size, centre, places for labels, landmark list, attribution
  base.json      the whole world at low detail: major roads, rail, rivers, lakes, land use (normalised 0..1)
  terrain.bin    256 x 256 elevation grid (Int16 metres), 'HXT1' header
  tiles/X_Y.bin  2 km x 2 km detail tiles: building footprints + heights, local roads ('HXB1')

Coordinates in the game are normalised: u = 0.5 + x / 56000 (east), v = 0.5 + y / 56000 (south).
Building heights: OSM `height`, else `building:levels` x 3.2 m + 1, else an estimate by building type —
see ESTIMATES below and geo/ACCURACY.md. Every estimated height is flagged in the tile data.
"""
import gzip, json, math, os, struct, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'public', 'maps', 'coimbatore')
SIZE = 56000.0; HALF = SIZE / 2
TILE = 2000.0; NT = int(SIZE // TILE)       # 28 x 28 tiles

d = json.load(open(os.path.join(HERE, 'out', 'osm.json')))
LAT0 = d['centre']['lat']; LON0 = d['centre']['lon']

def norm(p):
    return [round(0.5 + p[0] / SIZE, 5), round(0.5 + p[1] / SIZE, 5)]

def dp(pts, tol):
    """Douglas-Peucker simplification (metres)."""
    if len(pts) < 3:
        return pts
    a = np.array(pts, dtype=float)
    keep = np.zeros(len(a), bool); keep[0] = keep[-1] = True
    stack = [(0, len(a) - 1)]
    while stack:
        i, j = stack.pop()
        if j <= i + 1:
            continue
        p, q = a[i], a[j]; seg = q - p; L = np.hypot(*seg)
        mid = a[i + 1:j]
        q2 = mid - p
        dist = np.abs(seg[0] * q2[:, 1] - seg[1] * q2[:, 0]) / L if L > 0 else np.hypot(q2[:, 0], q2[:, 1])
        k = int(np.argmax(dist))
        if dist[k] > tol:
            m = i + 1 + k; keep[m] = True; stack += [(i, m), (m, j)]
    return a[keep].round(1).tolist()

def clip_inside(pts):
    return [p for p in pts if abs(p[0]) <= HALF and abs(p[1]) <= HALF]

# ── base layer ───────────────────────────────────────────────────────────────
base = {'roads': [], 'rail': [], 'rivers': [], 'water': [], 'land': []}
for r in d['roads']:
    if r['c'] > 4:
        continue
    p = dp(r['p'], 12 if r['c'] <= 2 else 18)
    p = clip_inside(p)
    if len(p) >= 2:
        o = {'c': r['c'], 'p': [norm(q) for q in p]}
        if r.get('b'): o['b'] = 1
        if r.get('n'): o['n'] = r['n']
        base['roads'].append(o)
for r in d['rail']:
    p = clip_inside(dp(r['p'], 15))
    if len(p) >= 2: base['rail'].append({'p': [norm(q) for q in p], **({'b': 1} if r.get('b') else {})})
for r in d['rivers']:
    p = clip_inside(dp(r['p'], 25))
    if len(p) >= 2 and r['k'] in ('river', 'canal'): base['rivers'].append({'k': r['k'], 'p': [norm(q) for q in p], **({'n': r['n']} if r.get('n') else {})})
def area(p):
    a = 0.0
    for i in range(len(p)):
        x0, y0 = p[i]; x1, y1 = p[(i + 1) % len(p)]; a += x0 * y1 - x1 * y0
    return abs(a) / 2
for w in d['water']:
    if area(w['p']) < 2500: continue
    p = dp(w['p'] + [w['p'][0]], 8)[:-1]
    if len(p) >= 3: base['water'].append({'p': [norm(q) for q in p], **({'n': w['n']} if w.get('n') else {})})
for l in d['land']:
    if area(l['p']) < 20000: continue
    p = dp(l['p'] + [l['p'][0]], 20)[:-1]
    if len(p) >= 3: base['land'].append({'k': l['k'], 'p': [norm(q) for q in p], **({'n': l['n']} if l.get('n') else {})})

# building density for the far view (64 x 64 grid over the world, 0..255)
dens = np.zeros((128, 128))
for b in d['buildings']:
    x = sum(q[0] for q in b['p']) / len(b['p']); y = sum(q[1] for q in b['p']) / len(b['p'])
    i = int((x + HALF) / SIZE * 128); j = int((y + HALF) / SIZE * 128)
    if 0 <= i < 128 and 0 <= j < 128: dens[j, i] += area(b['p'])
dens = np.clip(dens / (SIZE / 128) ** 2 * 255 * 2.5, 0, 255).astype(int)
base['density'] = {'n': 128, 'v': dens.flatten().tolist()}

# ── terrain from SRTM 1" (skadi tiles, public domain via the AWS terrain tiles registry) ─────────────
def load_hgt(name):
    raw = gzip.open(os.path.join(HERE, 'raw', name + '.hgt.gz')).read()
    n = int(math.sqrt(len(raw) // 2)); return np.frombuffer(raw, dtype='>i2').reshape(n, n), n
tiles = {}
def elev(lat, lon):
    la = math.floor(lat); lo = math.floor(lon)
    key = f'N{la:02d}E{lo:03d}'
    if key not in tiles: tiles[key] = load_hgt(key)
    g, n = tiles[key]
    r = (la + 1 - lat) * (n - 1); c = (lon - lo) * (n - 1)
    v = g[int(round(r)), int(round(c))]
    return 0 if v < -1000 else int(v)
M_LAT = 110574.0; M_LON = 111320.0 * math.cos(math.radians(LAT0))
NTER = 256
ter = np.zeros((NTER, NTER), dtype=np.int16)
for j in range(NTER):
    for i in range(NTER):
        x = (i + 0.5) / NTER * SIZE - HALF; y = (j + 0.5) / NTER * SIZE - HALF
        ter[j, i] = elev(LAT0 - y / M_LAT, LON0 + x / M_LON)

# ── detail tiles ─────────────────────────────────────────────────────────────
ESTIMATES = {'house': 7, 'residential': 7, 'apartments': 18, 'detached': 7, 'terrace': 7, 'commercial': 12, 'retail': 9, 'office': 24,
             'industrial': 9, 'warehouse': 10, 'school': 10, 'college': 12, 'university': 14, 'hospital': 16, 'hotel': 18, 'temple': 12,
             'church': 12, 'mosque': 12, 'train_station': 10, 'roof': 4, 'shed': 4, 'garage': 3, 'hut': 3, 'construction': 6}
TYPE = {k: i + 1 for i, k in enumerate(['house', 'apartments', 'commercial', 'retail', 'office', 'industrial', 'warehouse', 'school',
                                        'college', 'university', 'hospital', 'temple', 'train_station', 'roof', 'shed', 'hotel'])}
buckets = {}
measured = estimated = 0
for b in d['buildings']:
    p = b['p']
    cx = sum(q[0] for q in p) / len(p); cy = sum(q[1] for q in p) / len(p)
    if abs(cx) >= HALF or abs(cy) >= HALF: continue
    ti = int((cx + HALF) // TILE); tj = int((cy + HALF) // TILE)
    ox = ti * TILE - HALF; oy = tj * TILE - HALF
    s = dp(p + [p[0]], 1.2)[:-1]
    if len(s) < 3: continue
    if len(s) > 24: s = s[::math.ceil(len(s) / 24)]
    if area(s) < 12: continue
    if 'h' in b: h = b['h']; est = 0; measured += 1
    elif 'lv' in b: h = b['lv'] * 3.2 + 1; est = 0; measured += 1
    else:
        h = ESTIMATES.get(b.get('t', ''), 0)
        if not h:
            a = area(s); h = 4 if a < 40 else 7 if a < 300 else 9 if a < 1500 else 12
        est = 1; estimated += 1
    buckets.setdefault((ti, tj), {'b': [], 'r': []})['b'].append((s, min(250, round(h)), TYPE.get(b.get('t', ''), 0) | (est << 7), ox, oy))
for r in d['roads']:
    if r['c'] <= 4: continue
    p = dp(r['p'], 3)
    for k in range(len(p) - 1):
        pass
    cx = sum(q[0] for q in p) / len(p); cy = sum(q[1] for q in p) / len(p)
    if abs(cx) >= HALF or abs(cy) >= HALF: continue
    ti = int((cx + HALF) // TILE); tj = int((cy + HALF) // TILE)
    buckets.setdefault((ti, tj), {'b': [], 'r': []})['r'].append((r['c'], p, ti * TILE - HALF, tj * TILE - HALF))

os.makedirs(os.path.join(OUT, 'tiles'), exist_ok=True)
for f in os.listdir(os.path.join(OUT, 'tiles')): os.remove(os.path.join(OUT, 'tiles', f))
def dm(v):  # metres → int16 decimetres relative to the tile origin (roads may run up to ~1.2 km past the tile)
    return max(-32767, min(32767, int(round(v * 10))))
index = {}
total = 0
for (ti, tj), t in buckets.items():
    buf = bytearray(b'HXB1')
    buf += struct.pack('<I', len(t['b']))
    for s, h, ty, ox, oy in t['b']:
        buf += struct.pack('<BBB', len(s), h, ty)
        for x, y in s: buf += struct.pack('<hh', dm(x - ox), dm(y - oy))
    roads = [(c, p, ox, oy) for c, p, ox, oy in t['r'] if all(abs(x - ox - TILE / 2) < 4200 and abs(y - oy - TILE / 2) < 4200 for x, y in p)]
    buf += struct.pack('<I', len(roads))
    for c, p, ox, oy in roads:
        buf += struct.pack('<BH', c, len(p))
        for x, y in p: buf += struct.pack('<hh', dm(x - ox), dm(y - oy))
    name = f'{ti}_{tj}.bin'
    open(os.path.join(OUT, 'tiles', name), 'wb').write(gzip.compress(bytes(buf), 9) if False else bytes(buf))
    index[f'{ti}_{tj}'] = [len(t['b']), len(buf)]
    total += len(buf)

with open(os.path.join(OUT, 'terrain.bin'), 'wb') as f:
    f.write(b'HXT1' + struct.pack('<Hhh', NTER, int(ter.min()), int(ter.max())) + ter.astype('<i2').tobytes())
with open(os.path.join(OUT, 'base.json'), 'w') as f:
    json.dump(base, f, separators=(',', ':'))
places = [{'name': p['name'], 'kind': p['kind'], 'u': norm([p['x'], p['y']])[0], 'v': norm([p['x'], p['y']])[1], 'lat': p['lat'], 'lon': p['lon']}
          for p in d['places'] if p['kind'] in ('suburb', 'town', 'village', 'neighbourhood', 'city', 'quarter') and abs(p['x']) < HALF and abs(p['y']) < HALF]
meta = {'id': 'coimbatore', 'size_m': SIZE, 'tile_m': TILE, 'tiles': NT, 'centre': d['centre'], 'index': index,
        'terrain': {'n': NTER, 'min': int(ter.min()), 'max': int(ter.max())}, 'places': places,
        'heights': {'measured': measured, 'estimated': estimated},
        'attribution': 'Map data © OpenStreetMap contributors (ODbL 1.0). Elevation: SRTM 1-arc-second (NASA/USGS, public domain) via the AWS Terrain Tiles open dataset.'}
json.dump(meta, open(os.path.join(OUT, 'meta.json'), 'w'), separators=(',', ':'))
print(f'base {os.path.getsize(os.path.join(OUT, "base.json")) / 1e6:.1f} MB · tiles {len(index)} / {total / 1e6:.1f} MB · terrain {ter.min()}..{ter.max()} m · heights measured {measured} estimated {estimated}', file=sys.stderr)
