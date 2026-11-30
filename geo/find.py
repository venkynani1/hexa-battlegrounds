import sys, re, math, osmium
from extract import xy, inside
pat = re.compile(sys.argv[1], re.I)
class F(osmium.SimpleHandler):
    def node(self, n):
        nm = n.tags.get('name') or n.tags.get('name:en') or ''
        if pat.search(nm) and n.location.valid() and inside(n.location.lon, n.location.lat):
            x, y = xy(n.location.lon, n.location.lat); print('n', n.id, nm, dict(n.tags), f'{math.hypot(x, y)/1000:.1f}km', round(n.location.lat, 5), round(n.location.lon, 5))
    def way(self, w):
        nm = w.tags.get('name') or w.tags.get('name:en') or ''
        if pat.search(nm):
            try:
                p = [(q.lon, q.lat) for q in w.nodes]
            except osmium.InvalidLocationError:
                return
            lo = sum(a for a, b in p) / len(p); la = sum(b for a, b in p) / len(p)
            if inside(lo, la):
                x, y = xy(lo, la); print('w', w.id, nm, {k: v for k, v in w.tags if k != 'name'}, f'{math.hypot(x, y)/1000:.1f}km', round(la, 5), round(lo, 5))
F().apply_file('raw/tamil_nadu.osm.pbf', locations=True, idx='flex_mem')
