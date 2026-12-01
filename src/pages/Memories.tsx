// /memories — after the match every player downloads their memories: the squad photo, their boarding
// pass, a memory card with the squad's achievements, the moments the game captured for them, and a
// ready-made LinkedIn post (with the people and pages to tag) to post together with the photos.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { friendly, rpc, store } from '../lib/api';
import { emblem, loadImage, squadPhoto } from '../lib/photo';
import { listCaptures, Capture } from '../lib/memories';
import { opsOf } from '../lib/campus';
import { squadHex } from '../lib/game';
import { toast } from '../components/ui';

/** the people and pages to tag in the LinkedIn post */
export const LINKEDIN_TAGS = ['Vinod Chandran', 'Satyendu Mohanty', 'Krishna Balagurunathan', 'Shyamala Lakshmi', 'Ilanovagana',
  'Babu Duraisamy', 'Chellameena A', 'Venkatesh Ragipati', 'Hexaware Technologies', 'Mavericks 360'];

export type Mem = {
  event: { name: string; code: string; date: string }; campus: string; me: { name: string; role: string | null };
  team: { id: string; number: number; name: string; points: number; missions: number; battles: number; kills: number; rank: number | null; map: number };
  squad: { name: string; role: string | null; me: boolean }[]; photo: { v: number; has: boolean }; achievements: string[]; finished: boolean;
};
type Pic = { name: string; label: string; url: string };

export default function Memories({ preview }: { preview?: Mem }) {
  const token = store.get('hb_token');
  const [m, setM] = useState<Mem | null>(preview || null);
  const [err, setErr] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [caps, setCaps] = useState<Capture[]>([]);
  const [pics, setPics] = useState<Pic[]>([]);
  const [post, setPost] = useState('');

  useEffect(() => {
    if (preview || !token) return;
    rpc<Mem>('my_memories', { p_token: token }).then(setM).catch((e) => setErr(friendly(e)));
  }, [token]);
  useEffect(() => {
    if (!m) return;
    squadPhoto(m.team.id, m.photo.has ? m.photo.v : 0).then((d) => setPhoto(d || emblem(m.team.number, m.team.name)));
    listCaptures(`${m.event.code}|${m.team.id}|${m.me.name}`).then(setCaps);
    setPost(linkedinPost(m));
  }, [m?.team.id]);
  // the downloadable images: memory card, boarding pass, squad photo, then the captured moments
  useEffect(() => {
    if (!m || !photo) return;
    let alive = true;
    (async () => {
      const card = await memoryCard(m, photo); const pass = await passImage(m, photo);
      const slug = `hexa-battlegrounds-squad${m.team.number}`;
      const out: Pic[] = [
        { name: `${slug}-memory-card.png`, label: 'Memory card', url: card },
        { name: `${slug}-boarding-pass.png`, label: 'Boarding pass', url: pass },
        { name: `${slug}-squad-${m.photo.has ? 'photo.jpg' : 'emblem.png'}`, label: m.photo.has ? 'Squad photo' : 'Squad emblem', url: photo.startsWith('data:image/svg') ? await toPng(photo) : photo },
        ...caps.map((c, i) => ({ name: `${slug}-moment-${i + 1}.jpg`, label: c.label, url: c.data })),
      ];
      if (alive) setPics(out);
    })();
    return () => { alive = false; };
  }, [m, photo, caps.length]);

  if (err) return <div className="app"><div className="panel">{err} <Link to="/play">Back to the game</Link></div></div>;
  if (!m) return <div className="world-loading">Loading your memories…</div>;
  const O = opsOf(m.campus);
  const download = (p: Pic) => { const a = document.createElement('a'); a.href = p.url; a.download = p.name; document.body.appendChild(a); a.click(); a.remove(); };
  const all = async () => { for (const p of pics) { download(p); await new Promise((r) => setTimeout(r, 450)); } toast(`${pics.length} images downloaded`, 'good'); };
  const share = async () => {
    try {
      const files = await Promise.all(pics.slice(0, 6).map(async (p) => new File([await (await fetch(p.url)).blob()], p.name, { type: p.url.startsWith('data:image/png') ? 'image/png' : p.url.startsWith('data:image/svg') ? 'image/svg+xml' : 'image/jpeg' })));
      if ((navigator as any).canShare?.({ files })) { await navigator.clipboard?.writeText(post).catch(() => {}); await (navigator as any).share({ files, text: post, title: 'Hexaware Battlegrounds' }); return; }
    } catch { /* fall through */ }
    copy(); window.open(`https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(post)}`, '_blank', 'noopener');
  };
  const copy = () => { navigator.clipboard?.writeText(post).then(() => toast('Post copied — paste it on LinkedIn', 'good')).catch(() => toast('Select the text and copy it', 'warn')); };

  return (
    <div className="mm" style={{ ['--sq' as any]: squadHex(m.team.number) }}>
      <header className="mm-head">
        <small>{O.op} · {new Date(m.event.date).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</small>
        <h1>Your Battlegrounds memories</h1>
        <p>{m.me.name} · Squad {m.team.number} · {m.team.name}</p>
      </header>

      <section className="mm-hero">
        {photo && <img src={photo} alt={`Squad ${m.team.number}`} />}
        <div className="mm-hero-tag"><b>SQUAD {String(m.team.number).padStart(2, '0')}</b><span>{m.team.name}</span></div>
      </section>
      <div className="mm-squad">{m.squad.map((q) => <span key={q.name} className={q.me ? 'me' : ''}>{q.name}{q.role ? <small>{q.role}</small> : null}</span>)}</div>

      <section className="mm-stats">
        <div><b>{m.team.points}</b><small>points</small></div>
        <div><b>{m.team.missions}</b><small>missions</small></div>
        <div><b>{m.team.kills}</b><small>eliminations</small></div>
        <div><b>{m.team.battles}</b><small>finale wins</small></div>
      </section>
      {m.achievements.length > 0 && <section className="mm-ach">{m.achievements.map((a) => <span key={a}>{a}</span>)}</section>}

      <section className="panel mm-post">
        <div className="panel-title">LinkedIn post</div>
        <textarea className="input" rows={9} value={post} onChange={(e) => setPost(e.target.value)} aria-label="LinkedIn post text" />
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>On LinkedIn, type @ before each name and pick the person or page so they get tagged. Add the images below to the post.</p>
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn primary" onClick={share}>in&nbsp; Post on LinkedIn</button>
          <button className="btn" onClick={copy}>Copy post text</button>
          <button className="btn gold" disabled={!pics.length} onClick={all}>⬇ Download all images ({pics.length})</button>
        </div>
      </section>

      <section className="mm-grid">
        {pics.map((p) => (
          <figure key={p.name}>
            <img src={p.url} alt={p.label} loading="lazy" />
            <figcaption><span>{p.label}</span><button className="btn xs" onClick={() => download(p)}>⬇</button></figcaption>
          </figure>
        ))}
      </section>
      {caps.length === 0 && <p className="muted center" style={{ fontSize: 13 }}>Game moments are captured on the phone you played on. Open this page on that phone to get them.</p>}
      {!preview && <Link className="btn ghost block" to="/play">Back to the game</Link>}
    </div>
  );
}

export function linkedinPost(m: Mem): string {
  const O = opsOf(m.campus);
  const mates = m.squad.filter((q) => !q.me).map((q) => q.name);
  const champ = m.team.rank === 1;
  return [
    `🎮 ${champ ? 'We won' : 'Just played'} Hexaware Battlegrounds × ${O.op}! ${champ ? '🏆' : '🪂'}`,
    '',
    `Squad ${m.team.number} · ${m.team.name}${mates.length ? ` with ${mates.join(', ')}` : ''}: we dropped in from the plane${[
      m.team.missions ? `decoded ${m.team.missions} mission${m.team.missions === 1 ? '' : 's'}` : '',
      m.team.points ? `scored ${m.team.points} points` : '',
      m.team.kills ? `took out ${m.team.kills} rival squad${m.team.kills === 1 ? '' : 's'}` : '',
    ].filter(Boolean).reduce((acc, x, i, arr) => acc + (i === 0 ? ', ' : i === arr.length - 1 ? ' and ' : ', ') + x, '')} and played as one team.`,
    m.achievements.length ? `Achievements: ${m.achievements.join(' · ')}` : '',
    '',
    'Drop. Decode. Dominate. Thank you for an unforgettable team experience:',
    LINKEDIN_TAGS.map((t) => `@${t}`).join(' '),
    '',
    '#Hexaware #Mavericks360 #HexawareBattlegrounds #Teamwork #LifeAtHexaware',
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}

// ── images (canvas) ─────────────────────────────────────────────────────
async function toPng(svg: string): Promise<string> {
  try {
    const img = await loadImage(svg); const c = document.createElement('canvas'); c.width = 1200; c.height = 900;
    c.getContext('2d')!.drawImage(img, 0, 0, 1200, 900); return c.toDataURL('image/png');
  } catch { return svg; }
}
function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) { g.beginPath(); g.roundRect(x, y, w, h, r); }
async function drawCover(g: CanvasRenderingContext2D, src: string, x: number, y: number, w: number, h: number) {
  try {
    const img = await loadImage(src); const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const sw = w / k; const sh = h / k;
    g.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
  } catch { g.fillStyle = '#0b1424'; g.fillRect(x, y, w, h); }
}

async function memoryCard(m: Mem, photo: string): Promise<string> {
  const W = 1200; const H = 1500; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  const col = squadHex(m.team.number);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0d1a2e'); bg.addColorStop(1, '#05080f'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = col; g.fillRect(0, 0, W, 10);
  g.fillStyle = '#ff8a3d'; g.font = '800 30px system-ui'; g.fillText('HEXAWARE BATTLEGROUNDS', 60, 80);
  g.fillStyle = '#ffffff'; g.font = '900 64px system-ui'; g.fillText(opsOf(m.campus).op.toUpperCase(), 60, 150);
  g.save(); rr(g, 60, 190, W - 120, (W - 120) * 0.75, 26); g.clip(); await drawCover(g, photo, 60, 190, W - 120, (W - 120) * 0.75); g.restore();
  g.strokeStyle = col; g.lineWidth = 6; rr(g, 60, 190, W - 120, (W - 120) * 0.75, 26); g.stroke();
  let y = 190 + (W - 120) * 0.75 + 70;
  g.fillStyle = col; g.font = '900 56px system-ui'; g.fillText(`SQUAD ${String(m.team.number).padStart(2, '0')} · ${m.team.name}`.slice(0, 34), 60, y);
  y += 54; g.fillStyle = '#cfe0f5'; g.font = '600 32px system-ui'; g.fillText(m.squad.map((q) => q.name).join('  ·  ').slice(0, 60), 60, y);
  y += 70;
  const stats: [string, number][] = [['POINTS', m.team.points], ['MISSIONS', m.team.missions], ['ELIMS', m.team.kills], ['FINALE WINS', m.team.battles]];
  stats.forEach(([k, v], i) => {
    const x = 60 + i * 275; g.fillStyle = 'rgba(255,255,255,0.06)'; rr(g, x, y, 255, 120, 16); g.fill();
    g.fillStyle = '#fff'; g.font = '900 52px system-ui'; g.fillText(String(v), x + 22, y + 62); g.fillStyle = '#8fa6c2'; g.font = '700 22px system-ui'; g.fillText(k, x + 22, y + 98);
  });
  y += 175; g.font = '700 30px system-ui'; g.fillStyle = '#ffd56b';
  m.achievements.slice(0, 4).forEach((a, i) => g.fillText(a, 60 + (i % 2) * 540, y + Math.floor(i / 2) * 48));
  g.fillStyle = '#6f86a3'; g.font = '600 24px system-ui'; g.fillText(`${m.me.name} · ${new Date(m.event.date).toLocaleDateString()} · Drop. Decode. Dominate.`, 60, H - 50);
  return c.toDataURL('image/png');
}

async function passImage(m: Mem, photo: string): Promise<string> {
  const W = 1200; const H = 560; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  const O = opsOf(m.campus);
  g.fillStyle = '#fdfdfb'; rr(g, 0, 0, W, H, 28); g.fill();
  g.fillStyle = '#1e8fd6'; g.fillRect(0, 0, W, 86); g.fillStyle = '#fff'; g.font = '800 38px system-ui'; g.fillText('✈ Hexaware Air', 36, 56);
  g.font = '700 22px system-ui'; g.textAlign = 'right'; g.fillText('BOARDING PASS', W - 330, 54); g.textAlign = 'left';
  g.save(); rr(g, W - 310, 110, 280, 210, 16); g.clip(); await drawCover(g, photo, W - 310, 110, 280, 210); g.restore();
  g.fillStyle = '#142033'; g.font = '900 84px system-ui'; g.fillText(O.airportCode, 36, 190); g.fillText(O.code, 470, 190);
  g.font = '600 22px system-ui'; g.fillStyle = '#5b6b80'; g.fillText(O.airportCity, 40, 222); g.fillText(O.short, 474, 222);
  g.font = '700 48px system-ui'; g.fillStyle = '#1e8fd6'; g.fillText('✈', 330, 178);
  const cells: [string, string][] = [['PASSENGER', m.me.name], ['FLIGHT', `HX 26${m.team.map || 1}`], ['SQUAD', `${m.team.number} · ${m.team.name}`], ['ROLE', m.me.role ? m.me.role.toUpperCase() : '—']];
  cells.forEach(([k, v], i) => {
    const x = 36 + (i % 2) * 420; const y = 290 + Math.floor(i / 2) * 100;
    g.fillStyle = '#5b6b80'; g.font = '700 20px system-ui'; g.fillText(k, x, y); g.fillStyle = '#142033'; g.font = '800 36px system-ui'; g.fillText(v.slice(0, 22), x, y + 42);
  });
  g.setLineDash([10, 10]); g.strokeStyle = '#c3ccd8'; g.lineWidth = 3; g.beginPath(); g.moveTo(36, 490); g.lineTo(W - 36, 490); g.stroke(); g.setLineDash([]);
  let h = 7; for (let i = 0; i < 90; i++) { h = (h * 1103515245 + 12345) >>> 0; g.fillStyle = '#111'; g.fillRect(36 + i * 7, 505, 1 + (h % 4), 40); }
  g.fillStyle = '#5b6b80'; g.font = '600 20px system-ui'; g.fillText(`${m.event.name}`.slice(0, 48), 700, 532);
  return c.toDataURL('image/png');
}

export function useMemoriesReady(s: any) {
  return useMemo(() => !!s && (s.arena?.phase === 'results' || s.arena?.phase === 'ended'), [s?.arena?.phase]);
}
