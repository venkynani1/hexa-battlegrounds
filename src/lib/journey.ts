// The squad's journey (my_memories → journey): types, the words for it, and the downloadable images
// drawn on a canvas — entry pass, mission log (one or more pages) and the places card.
// Every place name comes from the server answer; nothing here names a campus.
import { opsOf } from './campus';
import { squadHex, MapData } from './game';
import { loadImage } from './photo';

export type Solved = { title: string; category: string; kind: string; difficulty: number; place: string | null; building: string | null; floor: string | null; points: number; at: string | null; hint: boolean };
export type Zone = { stage: number | null; label: string; from: string | null; to: string | null; ring: number | null; solved: Solved[]; failed: number; points: number };
export type Place = { id: string; name: string; kind: string; building: string | null; floor: string | null; x: number; y: number; at: string | null };
export type Journey = {
  pass: { passenger: string; squad: number; squad_name: string; role: string | null; flight: string; map: number; gate: string; seat: string; boarding_at: string | null; landed_at: string | null; event: string };
  zones: Zone[]; places: Place[];
  duels: { opponent: number; opponent_name: string | null; result: 'won' | 'lost' | 'draw'; at: string | null }[];
  airdrops: { tier: string; place: string | null; at: string | null }[];
  finale: { stage: string; kind: string; title: string; won: boolean; points: number; at: string | null }[];
  summary: { zones: number; solved: number; failed: number; places: number; duels_won: number; finale_won: number };
};
export type Mem = {
  event: { name: string; code: string; date: string }; campus: string; me: { name: string; role: string | null };
  team: { id: string; number: number; name: string; points: number; missions: number; battles: number; kills: number; rank: number | null; map: number };
  squad: { name: string; role: string | null; me: boolean }[]; photo: { v: number; has: boolean }; achievements: string[]; finished: boolean;
  journey?: Journey | null;
};

// ── words ───────────────────────────────────────────────────────────────
export const clock = (t?: string | null) => { if (!t) return ''; const d = new Date(t); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
export const day = (t?: string | null) => { const d = t ? new Date(t) : new Date(); return (Number.isNaN(d.getTime()) ? new Date() : d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };
/** the same words as the game's own HUD ("Phase 0 · Deployment"), not a separate numbering */
export const zoneTitle = (z: Zone, _i: number) => (z.stage === null ? z.label : `Phase ${z.stage} · ${z.label}`);
export const zoneWindow = (z: Zone) => { const a = clock(z.from); const b = clock(z.to); return a && b && a !== b ? `${a} – ${b}` : a; };
const floorWord = (f?: string | null) => (!f ? '' : /^g$/i.test(f) ? 'ground floor' : /^\d+$/.test(f) ? `floor ${f}` : f);
/** "Help Center · Hexavarsity, ground floor" (the building is left out when the name already says it) */
export function placeLine(c: { place?: string | null; name?: string | null; building: string | null; floor: string | null }) {
  const n = c.place || c.name || '';
  if (!n) return '';
  const b = c.building && !n.toLowerCase().includes(c.building.toLowerCase()) ? c.building : '';
  const f = b ? floorWord(c.floor) : '';
  return b ? `${n} · ${b}${f ? `, ${f}` : ''}` : n;
}
const KIND: Record<string, string> = { mission: 'Mission', relay: 'Relay', airdrop: 'Airdrop', battle: 'Duel', recovery: 'Recovery', finale_entry: 'Finale', finale_exchange: 'Finale', finale_battle: 'Finale', final_code: 'Final code' };
export const kindWord = (k: string) => KIND[k] || 'Challenge';
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** two or three things worth telling: zones, a couple of challenge titles, a couple of places */
export function highlights(j?: Journey | null): string[] {
  if (!j) return [];
  const out: string[] = [];
  const solved = j.zones.flatMap((z) => z.solved);
  const zones = j.zones.filter((z) => z.stage !== null).length;
  if (zones > 1) out.push(`🧭 ${zones} phases played from the drop to the finale`);
  const titles = [...new Set([...solved].sort((a, b) => b.points - a.points).map((c) => c.title))].slice(0, 3);
  if (titles.length) out.push(`🧩 ${solved.length} challenge${solved.length === 1 ? '' : 's'} cracked${titles.length ? ` — ${titles.map((t) => `“${t}”`).join(', ')}` : ''}`);
  const places = j.places.map((p) => p.name);
  if (places.length > 1) out.push(`📍 ${places.length} places explored — ${places.slice(0, 2).join(', ')}${places.length > 2 ? ` … ${places[places.length - 1]}` : ''}`);
  return out.map((l) => (l.length > 170 ? l.slice(0, 167) + '…' : l));
}

/** journey.txt in the download: the whole match in plain words */
export function journeyText(m: Mem): string {
  const j = m.journey; const O = opsOf(m.campus);
  const L: string[] = [`HEXAWARE BATTLEGROUNDS × ${O.op.toUpperCase()}`, m.event.name, day(m.event.date), '',
    `Squad ${m.team.number} · ${m.team.name}`, ...m.squad.map((q) => `  ${q.name}${q.role ? ` (${q.role})` : ''}${q.me ? '  ← me' : ''}`), '',
    `Points ${m.team.points} · Missions ${m.team.missions} · Eliminations ${m.team.kills} · Finale wins ${m.team.battles}`];
  if (m.achievements.length) L.push(`Achievements: ${m.achievements.join(' · ')}`);
  if (!j) return L.join('\n') + '\n';
  const p = j.pass;
  L.push('', 'ENTRY PASS', `  Passenger ${p.passenger} · ${p.role ? cap(p.role) : 'Squad member'}`, `  Flight ${p.flight} · Gate ${p.gate} · Seat ${p.seat}${p.boarding_at ? ` · Boarding ${clock(p.boarding_at)}` : ''}`);
  L.push('', 'THE JOURNEY');
  if (!j.zones.length) L.push('  The match had not started yet.');
  j.zones.forEach((z, i) => {
    L.push('', `${zoneTitle(z, i)}${zoneWindow(z) ? `  (${zoneWindow(z)})` : ''}`);
    if (!z.solved.length) L.push('  No challenge solved in this zone.');
    for (const c of z.solved) L.push(`  ✔ ${c.title} — ${cap(c.category)}${placeLine(c) ? ` @ ${placeLine(c)}` : ''}${c.points ? `  +${c.points}` : ''}${c.hint ? '  (hint used)' : ''}${clock(c.at) ? `  ${clock(c.at)}` : ''}`);
    if (z.failed) L.push(`  ✖ ${z.failed} not solved`);
  });
  if (j.places.length) { L.push('', 'PLACES VISITED'); j.places.forEach((x, i) => L.push(`  ${String(i + 1).padStart(2, ' ')}. ${placeLine(x)}${clock(x.at) ? `  ${clock(x.at)}` : ''}`)); }
  if (j.duels.length) { L.push('', 'GUNFIGHTS'); for (const d of j.duels) L.push(`  ${d.result === 'won' ? 'Knocked out' : d.result === 'lost' ? 'Knocked out by' : 'Draw with'} Squad ${d.opponent}${d.opponent_name ? ` · ${d.opponent_name}` : ''}`); }
  if (j.airdrops.length) { L.push('', 'AIRDROPS CLAIMED'); for (const a of j.airdrops) L.push(`  ${cap(a.tier)} crate${a.place ? ` @ ${a.place}` : ''}`); }
  if (j.finale.length) { L.push('', 'FINALE'); for (const f of j.finale) L.push(`  ${f.won ? '✔' : '✖'} Stage ${f.stage} · ${f.title}${f.points ? `  +${f.points}` : ''}`); }
  L.push('', 'Drop. Decode. Dominate.');
  return L.join('\n') + '\n';
}

// ── canvas helpers ──────────────────────────────────────────────────────
type G = CanvasRenderingContext2D;
const F = (w: number, px: number) => `${w} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
export function rr(g: G, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  if ((g as any).roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
}
/** the text cut with an ellipsis so it never runs past `max` pixels (font must be set) */
export function fit(g: G, s: string, max: number): string {
  if (g.measureText(s).width <= max) return s;
  let lo = 0; let hi = s.length;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (g.measureText(s.slice(0, mid).trimEnd() + '…').width <= max) lo = mid; else hi = mid - 1; }
  return s.slice(0, lo).trimEnd() + '…';
}
/** shrink the font until the text fits (down to `min` px), then cut */
function fitFont(g: G, s: string, max: number, weight: number, px: number, min: number): string {
  for (let p = px; p >= min; p -= 2) { g.font = F(weight, p); if (g.measureText(s).width <= max) return s; }
  g.font = F(weight, min); return fit(g, s, max);
}
export async function drawCover(g: G, src: string, x: number, y: number, w: number, h: number) {
  try {
    const img = await loadImage(src);
    let pic: CanvasImageSource = img; let iw = img.naturalWidth; let ih = img.naturalHeight;
    // an SVG (the squad emblem) has no pixel size of its own: rasterise it first, then crop
    if (src.startsWith('data:image/svg') || !iw || !ih) {
      const c = document.createElement('canvas'); c.width = 1200; c.height = 900; c.getContext('2d')!.drawImage(img, 0, 0, 1200, 900);
      pic = c; iw = 1200; ih = 900;
    }
    const k = Math.max(w / iw, h / ih); const sw = w / k; const sh = h / k;
    g.drawImage(pic, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
  } catch { g.fillStyle = '#0b1424'; g.fillRect(x, y, w, h); }
}
const W = 1200; const PAD = 60;
function sheet(h: number): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas'); c.width = W; c.height = h; return [c, c.getContext('2d')!];
}
/** the dark card every journey image shares: brand, operation, squad on the right, footer */
function frame(g: G, m: Mem, h: number, title: string, sub: string): number {
  const col = squadHex(m.team.number); const O = opsOf(m.campus);
  const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#0d1a2e'); bg.addColorStop(1, '#05080f'); g.fillStyle = bg; g.fillRect(0, 0, W, h);
  g.fillStyle = col; g.fillRect(0, 0, W, 10);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillStyle = '#ff8a3d'; g.font = F(800, 26); g.fillText(`HEXAWARE BATTLEGROUNDS × ${O.op.toUpperCase()}`, PAD, 66);
  fitFont(g, title, W - PAD * 2, 900, 62, 40); g.fillStyle = '#fff'; g.fillText(title, PAD, 136);
  g.fillStyle = col; g.font = F(800, 30); g.fillText(fit(g, `SQUAD ${String(m.team.number).padStart(2, '0')} · ${m.team.name}`, 560), PAD, 186);
  g.fillStyle = '#8fa6c2'; g.font = F(600, 26); g.textAlign = 'right'; g.fillText(fit(g, sub, 500), W - PAD, 186); g.textAlign = 'left';
  g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(PAD, 210, W - PAD * 2, 2);
  g.fillStyle = '#6f86a3'; g.font = F(600, 22);
  g.fillText(fit(g, `${m.me.name} · ${m.event.name} · ${day(m.event.date)}`, W - PAD * 2 - 330), PAD, h - 40);
  g.textAlign = 'right'; g.fillText('Drop. Decode. Dominate.', W - PAD, h - 40); g.textAlign = 'left';
  return 240;
}

// ── entry pass ──────────────────────────────────────────────────────────
/** the boarding pass the player held at the gate, now with gate, seat and boarding time */
export async function entryPass(m: Mem, photo: string): Promise<string> {
  const H = 660; const [c, g] = sheet(H); const O = opsOf(m.campus); const p = m.journey?.pass; const col = squadHex(m.team.number);
  g.fillStyle = '#fdfdfb'; rr(g, 0, 0, W, H, 28); g.fill();
  g.save(); rr(g, 0, 0, W, H, 28); g.clip(); g.fillStyle = '#1e8fd6'; g.fillRect(0, 0, W, 86); g.fillStyle = col; g.fillRect(0, 86, W, 8); g.restore();
  g.fillStyle = '#fff'; g.font = F(800, 38); g.fillText('✈ Hexaware Air', 36, 56);
  g.font = F(700, 22); g.textAlign = 'right'; g.fillText('ENTRY PASS · BOARDING PASS', W - 36, 54); g.textAlign = 'left';
  // squad picture with its caption
  g.save(); rr(g, W - 316, 122, 280, 210, 16); g.clip(); await drawCover(g, photo, W - 316, 122, 280, 210); g.restore();
  g.strokeStyle = col; g.lineWidth = 4; rr(g, W - 316, 122, 280, 210, 16); g.stroke();
  g.fillStyle = '#142033'; g.font = F(800, 22); g.textAlign = 'center'; g.fillText(fit(g, `SQUAD ${String(m.team.number).padStart(2, '0')} · ${m.team.name}`, 280), W - 176, 364); g.textAlign = 'left';
  // route
  g.fillStyle = '#142033'; g.font = F(900, 84); g.fillText(O.airportCode, 36, 196); g.fillText(O.code, 470, 196);
  g.font = F(600, 22); g.fillStyle = '#5b6b80'; g.fillText(O.airportCity, 40, 228); g.fillText(fit(g, O.place, 380), 474, 228);
  g.font = F(700, 48); g.fillStyle = '#1e8fd6'; g.fillText('✈', 330, 184);
  g.strokeStyle = '#c3ccd8'; g.lineWidth = 3; g.setLineDash([4, 10]); g.beginPath(); g.moveTo(236, 168); g.lineTo(318, 168); g.moveTo(392, 168); g.lineTo(458, 168); g.stroke(); g.setLineDash([]);
  // the cells: 4 columns of 205 px
  const X = (i: number) => 36 + i * 205;
  const cell = (k: string, v: string, col0: number, row: number, span = 1, accent = false) => {
    const x = X(col0); const y = 290 + row * 92;
    g.fillStyle = '#5b6b80'; g.font = F(700, 19); g.fillText(k, x, y);
    g.fillStyle = accent ? '#1e8fd6' : '#142033'; fitFont(g, v, span * 205 - 18, 800, 36, 24); g.fillText(fit(g, v, span * 205 - 18), x, y + 42);
  };
  const flight = p?.flight || `HX 26${m.team.map || 1}`;
  cell('PASSENGER', p?.passenger || m.me.name, 0, 0, 2);
  cell('FLIGHT', flight, 2, 0); cell('GATE', p?.gate || String(m.team.map || 1), 3, 0);
  cell('SQUAD', `${m.team.number} · ${m.team.name}`, 0, 1, 2);
  cell('SEAT', p?.seat || `${String(m.team.number).padStart(2, '0')}A`, 2, 1, 1, true); cell('BOARDING', clock(p?.boarding_at) || '—', 3, 1, 1, true);
  cell('ROLE', (p?.role || m.me.role || '—').toUpperCase(), 0, 2, 2); cell('DATE', day(p?.boarding_at || m.event.date), 2, 2, 2);
  // stub under the picture: where the flight went
  g.fillStyle = '#5b6b80'; g.font = F(700, 19); g.fillText('DESTINATION', W - 316, 420);
  g.fillStyle = '#142033'; fitFont(g, O.op, 280, 800, 30, 20); g.fillText(fit(g, O.op, 280), W - 316, 456);
  g.fillStyle = '#5b6b80'; g.font = F(700, 19); g.fillText('MAP', W - 316, 498);
  g.fillStyle = '#142033'; g.font = F(800, 30); g.fillText(String(p?.map || m.team.map || 1), W - 316, 532);
  // tear line + barcode
  g.setLineDash([10, 10]); g.strokeStyle = '#c3ccd8'; g.lineWidth = 3; g.beginPath(); g.moveTo(36, 566); g.lineTo(W - 36, 566); g.stroke(); g.setLineDash([]);
  let h = 7; for (const ch of `${m.team.id}${m.me.name}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  for (let i = 0; i < 90; i++) { h = (h * 1103515245 + 12345) >>> 0; g.fillStyle = '#111'; g.fillRect(36 + i * 7, 584, 1 + (h % 4), 48); }
  g.fillStyle = '#5b6b80'; g.font = F(600, 20); g.textAlign = 'right'; g.fillText(fit(g, m.event.name, 460), W - 36, 616); g.textAlign = 'left';
  return c.toDataURL('image/png');
}

// ── mission log ─────────────────────────────────────────────────────────
type Block = { h: number; zone?: [Zone, number, boolean]; item?: Solved; note?: string };
const PAGE_MAX = 1320; // content height per page: the card stays a 4:5-ish portrait that LinkedIn shows whole
/** the solved challenges zone by zone, with places and points; long journeys run over several pages */
export function journeyCards(m: Mem): string[] {
  const j = m.journey; if (!j) return [];
  const blocks: Block[] = [];
  j.zones.forEach((z, i) => {
    blocks.push({ h: 96, zone: [z, i, false] });
    for (const c of z.solved) blocks.push({ h: 92, item: c });
    if (!z.solved.length) blocks.push({ h: 64, note: z.failed ? `No challenge solved here · ${z.failed} attempted` : 'No challenge solved in this zone' });
    else if (z.failed) blocks.push({ h: 54, note: `+ ${z.failed} more attempted, not solved` });
  });
  if (!j.zones.length) blocks.push({ h: 64, note: 'The match had not started when this card was made.' });
  // paginate: never leave a zone header alone at the foot of a page; repeat it when a zone continues
  const pages: Block[][] = [[]]; let used = 0; let cur: [Zone, number, boolean] | null = null;
  blocks.forEach((b, i) => {
    const next = blocks[i + 1];
    const need = b.zone && next && !next.zone ? b.h + next.h : b.h;
    if (used + need > PAGE_MAX && pages[pages.length - 1].length) {
      pages.push([]); used = 0;
      if (!b.zone && cur) { pages[pages.length - 1].push({ h: 96, zone: [cur[0], cur[1], true] }); used += 96; }
    }
    if (b.zone) cur = b.zone;
    pages[pages.length - 1].push(b); used += b.h;
  });
  const col = squadHex(m.team.number);
  return pages.map((page, pi) => {
    const body = page.reduce((s, b) => s + b.h, 0);
    const H = Math.max(900, 240 + body + 190);
    const [c, g] = sheet(H);
    let y = frame(g, m, H, 'MISSION LOG', pages.length > 1 ? `Page ${pi + 1} of ${pages.length}` : `${j.summary.solved} solved · ${j.summary.zones} zone${j.summary.zones === 1 ? '' : 's'}`);
    for (const b of page) {
      if (b.zone) {
        const [z, i, cont] = b.zone;
        g.fillStyle = 'rgba(255,255,255,0.07)'; rr(g, PAD, y + 14, W - PAD * 2, 66, 14); g.fill();
        g.fillStyle = col; rr(g, PAD, y + 14, 10, 66, 5); g.fill();
        const right = [zoneWindow(z), z.points ? `+${z.points}` : ''].filter(Boolean).join('   ');
        g.font = F(700, 26); g.fillStyle = '#b9c8dc'; g.textAlign = 'right'; g.fillText(right, W - PAD - 22, y + 57); const rw = g.measureText(right).width; g.textAlign = 'left';
        g.fillStyle = '#fff'; g.font = F(900, 32); g.fillText(fit(g, `${zoneTitle(z, i).toUpperCase()}${cont ? ' (continued)' : ''}`, W - PAD * 2 - 60 - rw), PAD + 30, y + 58);
      } else if (b.item) {
        const it = b.item;
        g.strokeStyle = col; g.lineWidth = 4; g.beginPath(); g.arc(PAD + 30, y + 40, 15, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = col; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(PAD + 22, y + 40); g.lineTo(PAD + 28, y + 47); g.lineTo(PAD + 39, y + 33); g.stroke();
        const pts = it.points ? `+${it.points}` : '';
        g.font = F(900, 34); g.fillStyle = '#ffd56b'; g.textAlign = 'right'; g.fillText(pts, W - PAD, y + 44); const pw = g.measureText(pts).width; g.textAlign = 'left';
        g.fillStyle = '#fff'; g.font = F(800, 34); g.fillText(fit(g, it.title, W - PAD * 2 - 90 - pw), PAD + 66, y + 42);
        const sub = [kindWord(it.kind) === 'Mission' ? cap(it.category) : `${kindWord(it.kind)} · ${cap(it.category)}`, placeLine(it), clock(it.at), it.hint ? 'hint used' : ''].filter(Boolean).join('   ·   ');
        g.fillStyle = '#8fa6c2'; g.font = F(600, 25); g.fillText(fit(g, sub, W - PAD * 2 - 70), PAD + 66, y + 78);
      } else if (b.note) {
        g.fillStyle = '#6f86a3'; g.font = `italic ${F(600, 26)}`; g.fillText(fit(g, b.note, W - PAD * 2 - 70), PAD + 66, y + 38);
      }
      y += b.h;
    }
    // totals strip at the foot of every page
    const yb = H - 170;
    const stats: [string, string][] = [['SOLVED', String(j.summary.solved)], ['ZONES', String(j.summary.zones)], ['PLACES', String(j.summary.places)], ['POINTS', String(m.team.points)]];
    stats.forEach(([k, v], i) => {
      const x = PAD + i * 275; g.fillStyle = 'rgba(255,255,255,0.06)'; rr(g, x, yb, 255, 86, 14); g.fill();
      g.fillStyle = '#fff'; g.font = F(900, 40); g.fillText(v, x + 20, yb + 56); const vw = g.measureText(v).width;
      g.fillStyle = '#8fa6c2'; g.font = F(700, 20); g.fillText(k, x + 32 + vw, yb + 54);
    });
    return c.toDataURL('image/png');
  });
}

// ── places card ─────────────────────────────────────────────────────────
/** the route across the campus: buildings from the event's own map (when it loaded), the places numbered in visit order */
export function placesCard(m: Mem, map?: MapData | null): string | null {
  const j = m.journey; if (!j) return null;
  const col = squadHex(m.team.number); const pl = j.places;
  const cols = pl.length > 8 ? 2 : 1; const rows = Math.ceil(Math.min(pl.length, 24) / cols);
  const MAPH = pl.length ? 640 : 0; const listH = pl.length ? rows * 62 + 30 : 120;
  const H = Math.max(900, 240 + MAPH + listH + 110);
  const [c, g] = sheet(H);
  let y = frame(g, m, H, 'PLACES WE EXPLORED', `${pl.length} place${pl.length === 1 ? '' : 's'}`);
  if (!pl.length) {
    g.fillStyle = '#6f86a3'; g.font = `italic ${F(600, 28)}`; g.fillText('No place visited yet — the journey starts at the drop.', PAD, y + 60);
    return c.toDataURL('image/png');
  }
  // the window of the map that holds every visited place (at least a quarter of the campus, kept 16:9.6)
  const mw = W - PAD * 2; const mh = MAPH - 30; const ar = mw / mh;
  let x0 = Math.min(...pl.map((p) => p.x)); let x1 = Math.max(...pl.map((p) => p.x)); let y0 = Math.min(...pl.map((p) => p.y)); let y1 = Math.max(...pl.map((p) => p.y));
  let sw = Math.max(0.22, (x1 - x0) * 1.35); let sh = Math.max(0.22 / ar, (y1 - y0) * 1.35);
  if (sw / sh > ar) sh = sw / ar; else sw = sh * ar;
  const cx = (x0 + x1) / 2; const cy = (y0 + y1) / 2; x0 = cx - sw / 2; y0 = cy - sh / 2; x1 = x0 + sw; y1 = y0 + sh;
  const px = (x: number) => PAD + ((x - x0) / sw) * mw; const py = (v: number) => y + ((v - y0) / sh) * mh;
  g.save(); rr(g, PAD, y, mw, mh, 22); g.clip();
  g.fillStyle = '#0a1626'; g.fillRect(PAD, y, mw, mh);
  g.strokeStyle = 'rgba(120,170,230,0.07)'; g.lineWidth = 1;
  for (let i = 1; i < 12; i++) { g.beginPath(); g.moveTo(PAD + (mw * i) / 12, y); g.lineTo(PAD + (mw * i) / 12, y + mh); g.stroke(); }
  for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(PAD, y + (mh * i) / 6); g.lineTo(PAD + mw, y + (mh * i) / 6); g.stroke(); }
  // the campus outline: its paths and its buildings
  if (map) {
    const at = new Map(map.locations.map((l) => [l.id, l]));
    g.strokeStyle = 'rgba(143,166,194,0.16)'; g.lineWidth = 5; g.lineCap = 'round';
    for (const [a, b] of map.edges || []) { const A = at.get(a); const B = at.get(b); if (!A || !B || (A.building && A.building === B.building)) continue; g.beginPath(); g.moveTo(px(A.x), py(A.y)); g.lineTo(px(B.x), py(B.y)); g.stroke(); }
    for (const b of map.buildings || []) {
      const bx = px(b.x0); const by = py(b.y0); const bw = px(b.x1) - bx; const bh = py(b.y1) - by;
      g.fillStyle = 'rgba(120,160,215,0.14)'; g.strokeStyle = 'rgba(160,195,240,0.42)'; g.lineWidth = 2; rr(g, bx, by, bw, bh, 6); g.fill(); g.stroke();
      if (bw > 90 && bh > 30) { g.fillStyle = 'rgba(200,220,245,0.5)'; g.font = F(700, 18); g.textAlign = 'center'; g.fillText(fit(g, b.name.toUpperCase(), bw - 12), bx + bw / 2, by + 24); g.textAlign = 'left'; }
    }
  }
  // the route in visit order
  g.strokeStyle = col; g.lineWidth = 5; g.lineJoin = 'round'; g.setLineDash([2, 12]); g.lineCap = 'round'; g.globalAlpha = 0.85;
  g.beginPath(); pl.forEach((p, i) => (i ? g.lineTo(px(p.x), py(p.y)) : g.moveTo(px(p.x), py(p.y)))); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
  // numbered pins; places at the same spot (floors of one building) fan out so every number shows
  const seen = new Map<string, number>();
  const pins = pl.map((p, i) => {
    const k = `${Math.round(px(p.x) / 34)}:${Math.round(py(p.y) / 34)}`; const n = seen.get(k) || 0; seen.set(k, n + 1);
    const a = n * 2.4; const r = n ? 30 + n * 5 : 0;
    return { i, x: px(p.x) + Math.cos(a) * r, y: py(p.y) + Math.sin(a) * r };
  });
  for (const p of pins.slice(0, 24).reverse()) {
    g.fillStyle = '#05080f'; g.beginPath(); g.arc(p.x, p.y, 21, 0, Math.PI * 2); g.fill();
    g.fillStyle = p.i === 0 || p.i === pl.length - 1 ? '#ffd56b' : col; g.beginPath(); g.arc(p.x, p.y, 17, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#05080f'; g.font = F(900, 20); g.textAlign = 'center'; g.fillText(String(p.i + 1), p.x, p.y + 7); g.textAlign = 'left';
  }
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 2; rr(g, PAD, y, mw, mh, 22); g.stroke();
  y += MAPH + 10;
  // the list
  const cw = (W - PAD * 2) / cols;
  pl.slice(0, 24).forEach((p, i) => {
    const x = PAD + Math.floor(i / rows) * cw; const yy = y + (i % rows) * 62;
    g.fillStyle = i === 0 || i === pl.length - 1 ? '#ffd56b' : col; g.beginPath(); g.arc(x + 20, yy + 20, 18, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#05080f'; g.font = F(900, 20); g.textAlign = 'center'; g.fillText(String(i + 1), x + 20, yy + 27); g.textAlign = 'left';
    const t = clock(p.at); g.font = F(600, 22); g.fillStyle = '#6f86a3'; g.textAlign = 'right'; g.fillText(t, x + cw - 24, yy + 28); const tw = g.measureText(t).width; g.textAlign = 'left';
    g.fillStyle = '#fff'; g.font = F(700, 28); g.fillText(fit(g, placeLine(p), cw - 90 - tw), x + 52, yy + 30);
  });
  if (pl.length > 24) { g.fillStyle = '#6f86a3'; g.font = F(600, 22); g.fillText(`+ ${pl.length - 24} more`, PAD, y + rows * 62 + 14); }
  return c.toDataURL('image/png');
}
