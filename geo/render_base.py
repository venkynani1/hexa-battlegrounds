"""Base map for the Coimbatore campus edition's 2D maps (big map + minimap): land, parks, lakes, the
neighbourhood streets and every scenery building footprint, rendered once to public/maps/cbe/base.webp.
The SVG overlays (main roads, walk-in buildings, places, zones) are drawn on top by the client."""
import json, os, sys
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
N = 3072; SS = 2  # draw at 2x, downsample for smooth edges
sc = json.load(open(os.path.join(ROOT, 'public/maps/cbe/scenery.json')))
lay = open(os.path.join(ROOT, 'content/cbe-layout.mjs')).read()
L = json.loads(lay[lay.index('export default ') + 15: lay.rindex(';')])
W = N * SS
img = Image.new('RGB', (W, W), (111, 164, 82)); d = ImageDraw.Draw(img)
P = lambda pts: [(x * W, y * W) for x, y in pts]
for f in L['FEATURES']:
    if f.get('kind') == 'park' and f.get('pts'): d.polygon(P(f['pts']), fill=(86, 150, 70))
for f in L['FEATURES']:
    if f.get('kind') == 'water' and f.get('pts'): d.polygon(P(f['pts']), fill=(79, 179, 232), outline=(214, 208, 196))
for r in sc['r']:
    w = max(2, int(r['w'] * W)); d.line(P(r['p']), fill=(216, 210, 196), width=w + 4 * SS, joint='curve')
for r in sc['r']:
    w = max(2, int(r['w'] * W)); d.line(P(r['p']), fill=(132, 136, 142), width=w, joint='curve')
for b in sc['b']:
    if len(b['p']) >= 3:
        pts = P(b['p']); sh = [(x + 3 * SS, y + 4 * SS) for x, y in pts]
        d.polygon(sh, fill=(80, 112, 62))
for b in sc['b']:
    if len(b['p']) >= 3:
        t = min(1, b['h'] / 30); c = (int(236 - 30 * t), int(226 - 34 * t), int(208 - 30 * t))
        d.polygon(P(b['p']), fill=c, outline=(150, 140, 124))
img = img.resize((N, N), Image.LANCZOS)
out = os.path.join(ROOT, 'public/maps/cbe/base.webp'); img.save(out, 'WEBP', quality=78, method=6)
print('base map', out, os.path.getsize(out) // 1024, 'KB')
