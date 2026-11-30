// Squad photos: compress on the phone (~300 KB JPEG), cache by squad id + version, and an illustrated
// emblem for squads without a photo. Photos never block anything: every caller falls back to the emblem.
import { rpc } from './api';
import { squadHex } from './game';

const cache = new Map<string, Promise<string | null>>();

/** the squad's photo as a data URL, or null (no photo, declined, or the fetch failed) */
export function squadPhoto(id?: string | null, v?: number | null): Promise<string | null> {
  if (!id || !v) return Promise.resolve(null);
  const k = `${id}:${v}`;
  let p = cache.get(k);
  if (!p) {
    p = rpc<{ v: number; data: string | null }>('squad_photo', { p_team: id }).then((r) => r.data || null).catch(() => { cache.delete(k); return null; });
    cache.set(k, p);
  }
  return p;
}

/** an illustrated hexagon badge with the squad number and initials, as an SVG data URL */
export function emblem(number: number, name = ''): string {
  const c = squadHex(number || 1);
  const ini = (name.replace(/[^A-Za-z ]/g, ' ').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2) || 'HX').toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b1424"/><stop offset="1" stop-color="#1b2a44"/></linearGradient>
<linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="#0b1424"/></linearGradient></defs>
<rect width="400" height="300" fill="url(#g)"/>
<g opacity=".12" stroke="${c}" fill="none">${Array.from({ length: 9 }, (_, i) => `<path d="M${i * 50 - 20} 0 l60 300"/>`).join('')}</g>
<polygon points="200,40 290,92 290,196 200,248 110,196 110,92" fill="url(#h)" stroke="${c}" stroke-width="6"/>
<polygon points="200,64 268,104 268,184 200,224 132,184 132,104" fill="#0b1424" opacity=".55"/>
<text x="200" y="142" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="900" font-size="58" fill="#fff">${number || ''}</text>
<text x="200" y="190" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="30" fill="${c}" letter-spacing="6">${ini}</text>
<text x="200" y="284" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="700" font-size="16" fill="#9fb3cc" letter-spacing="4">HEXAWARE BATTLEGROUNDS</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export const ASPECT = 4 / 3;

/** crop (zoom 1..3, pan -1..1 each way, as a share of the slack) and encode to a JPEG of about `target` bytes */
/** the source window for a crop: the largest 4:3 window that fits, shrunk by zoom, moved by pan */
export function cropWindow(iw: number, ih: number, zoom: number, px: number, py: number) {
  let cw = Math.min(iw, ih * ASPECT); let ch = cw / ASPECT;
  cw /= zoom; ch /= zoom;
  return { cx: (iw - cw) / 2 + (px * (iw - cw)) / 2, cy: (ih - ch) / 2 + (py * (ih - ch)) / 2, cw, ch };
}

/** draw the crop into a canvas (the live preview uses exactly what gets uploaded) */
export function drawCrop(can: HTMLCanvasElement, img: HTMLImageElement, zoom: number, px: number, py: number) {
  const { cx, cy, cw, ch } = cropWindow(img.naturalWidth, img.naturalHeight, zoom, px, py);
  const g = can.getContext('2d')!; g.imageSmoothingQuality = 'high';
  g.drawImage(img, cx, cy, cw, ch, 0, 0, can.width, can.height);
}

export async function cropAndCompress(src: string, zoom: number, px: number, py: number, target = 300_000): Promise<string> {
  const img = await loadImage(src);
  const { cx, cy, cw, ch } = cropWindow(img.naturalWidth, img.naturalHeight, zoom, px, py);
  let W = Math.min(1600, Math.round(cw)); let H = Math.round(W / ASPECT);
  const can = document.createElement('canvas');
  for (let pass = 0; pass < 4; pass++) {
    can.width = W; can.height = H;
    const g = can.getContext('2d')!; g.imageSmoothingQuality = 'high';
    g.drawImage(img, cx, cy, cw, ch, 0, 0, W, H);
    let lo = 0.45; let hi = 0.92; let best = '';
    for (let i = 0; i < 6; i++) {
      const q = (lo + hi) / 2; const d = can.toDataURL('image/jpeg', q);
      if (d.length * 0.75 <= target) { best = d; lo = q; } else hi = q;
    }
    if (best) return best;
    W = Math.round(W * 0.8); H = Math.round(W / ASPECT);
  }
  return can.toDataURL('image/jpeg', 0.5);
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

/** read a picked/captured file, honouring the phone's EXIF rotation, scaled to at most 2400 px */
export async function readFile(f: File): Promise<string> {
  try {
    const bmp = await (window as any).createImageBitmap(f, { imageOrientation: 'from-image' });
    const s = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.92);
  } catch {
    return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });
  }
}
