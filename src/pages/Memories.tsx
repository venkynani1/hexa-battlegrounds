// /memories — after the match every player downloads their own memories on their own phone (no QR code,
// no kiosk): the squad photo, their entry pass, a memory card, the mission log of every zone with the
// challenges the squad solved, the places they explored, the moments the game captured for them, and a
// ready-made LinkedIn post (with the people and pages to tag) to post together with the pictures.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { friendly, rpc, store } from '../lib/api';
import { emblem, loadImage, squadPhoto } from '../lib/photo';
import { listCaptures, Capture } from '../lib/memories';
import { opsOf } from '../lib/campus';
import { MapData, squadHex } from '../lib/game';
import { toast } from '../components/ui';
import { clock, drawCover, entryPass, fit, highlights, journeyCards, journeyText, kindWord, Mem, placeLine, placesCard, rr, zoneTitle, zoneWindow } from '../lib/journey';
import { dataUrlBytes, zipBlob } from '../lib/zip';

export type { Mem } from '../lib/journey';

/** the people and pages to tag in the LinkedIn post */
export const LINKEDIN_TAGS = ['Vinod Chandran', 'Satyendu Mohanty', 'Krishna Balagurunathan', 'ShyamalaLakshmi I',
  'Babu Duraiswamy', 'Chellameena A', 'Kirit Balasubramaniam', 'Venkatesan Ramadass', 'Nishanth S', 'Hexaware Technologies', 'Mavericks 360', 'Venkatesh Ragipati'];

type Pic = { name: string; label: string; url: string; tall?: boolean };
const mime = (u: string) => (u.startsWith('data:image/png') ? 'image/png' : u.startsWith('data:image/svg') ? 'image/svg+xml' : 'image/jpeg');

export default function Memories({ preview, previewMap }: { preview?: Mem; previewMap?: MapData | null }) {
  const token = store.get('hb_token');
  const [m, setM] = useState<Mem | null>(preview || null);
  const [err, setErr] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [caps, setCaps] = useState<Capture[]>([]);
  const [pics, setPics] = useState<Pic[]>([]);
  const [post, setPost] = useState('');
  const [map, setMap] = useState<MapData | null | undefined>(previewMap);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (preview) return;
    if (!token) { setErr('NO_SESSION'); return; }
    rpc<Mem>('my_memories', { p_token: token }).then(setM).catch((e) => setErr(friendly(e)));
  }, [token]);
  useEffect(() => {
    if (!m) return;
    squadPhoto(m.team.id, m.photo.has ? m.photo.v : 0).then((d) => setPhoto(d || emblem(m.team.number, m.team.name)));
    listCaptures(`${m.event.code}|${m.team.id}|${m.me.name}`).then(setCaps);
    setPost(linkedinPost(m));
    // the campus outline for the places card (the event's own map); the card falls back to a list without it
    // never wait long for the map: the places card falls back to a list (60 phones may open this at once)
    if (map === undefined) Promise.race([rpc<MapData>('map_data', { p_campus: m.campus }), new Promise<null>((r) => setTimeout(() => r(null), 5000))]).then((v) => setMap(v as MapData | null)).catch(() => setMap(null));
  }, [m?.team.id]);
  // the downloadable images: memory card, entry pass, mission log, places, squad photo, then the captured moments
  useEffect(() => {
    if (!m || !photo || map === undefined) return;
    let alive = true;
    (async () => {
      const slug = `hexa-battlegrounds-squad${m.team.number}`;
      const out: Pic[] = [];
      const add = async (name: string, label: string, make: () => Promise<string | null> | string | null, tall = false) => {
        try { const url = await make(); if (url) out.push({ name: `${slug}-${name}`, label, url, tall }); } catch { /* one card failing never blocks the rest */ }
      };
      await add('memory-card.png', 'Memory card', () => memoryCard(m, photo), true);
      await add('entry-pass.png', 'Entry pass', () => entryPass(m, photo));
      const log = m.journey ? journeyCards(m) : [];
      log.forEach((url, i) => out.push({ name: `${slug}-mission-log${log.length > 1 ? `-${i + 1}` : ''}.png`, label: log.length > 1 ? `Mission log ${i + 1}/${log.length}` : 'Mission log', url, tall: false }));
      await add('places.png', 'Places explored', () => placesCard(m, map), true);
      await add(`squad-${m.photo.has ? 'photo.jpg' : 'emblem.png'}`, m.photo.has ? 'Squad photo' : 'Squad emblem', async () => (photo.startsWith('data:image/svg') ? toPng(photo) : photo));
      caps.forEach((c, i) => out.push({ name: `${slug}-moment-${String(i + 1).padStart(2, '0')}.jpg`, label: c.label, url: c.data }));
      if (alive) setPics(out);
    })();
    return () => { alive = false; };
  }, [m, photo, caps.length, map]);

  if (err) {
    return (
      <div className="app"><div className="panel center">
        {err === 'NO_SESSION'
          ? <><b>Open this page on the phone you played on.</b><p className="muted">Your memories belong to your player session: check in to your squad again the same way you did before and they are here.</p></>
          : <p>{err}</p>}
        <Link className="btn primary block" to="/play">Back to the game</Link>
      </div></div>
    );
  }
  if (!m) return <div className="world-loading">Loading your memories…</div>;
  const O = opsOf(m.campus);
  const j = m.journey || null;
  const slug = `hexa-battlegrounds-squad${m.team.number}-${m.me.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'me'}`;
  const save = (href: string, name: string) => { const a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
  const download = (p: Pic) => save(p.url, p.name);
  const each = async () => { for (const p of pics) { download(p); await new Promise((r) => setTimeout(r, 450)); } toast(`${pics.length} images downloaded`, 'good'); };
  /** everything in one file: every image, the LinkedIn post and the journey in words */
  const zip = async () => {
    if (!pics.length || busy) return;
    setBusy(true);
    try {
      const enc = new TextEncoder(); const at = new Date();
      const blob = zipBlob([
        ...pics.map((p) => ({ name: p.name, data: dataUrlBytes(p.url), at })),
        { name: 'linkedin-post.txt', data: enc.encode(post.replace(/\n/g, '\r\n')), at },
        { name: 'journey.txt', data: enc.encode(journeyText(m).replace(/\n/g, '\r\n')), at },
      ]);
      const url = URL.createObjectURL(blob);
      save(url, `${slug}-memories.zip`);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast(`Your memories are downloading (${pics.length} images)`, 'good');
    } catch { toast('The ZIP could not be made — save the images one by one below', 'warn'); }
    setBusy(false);
  };
  const files = async (n: number) => Promise.all(pics.slice(0, n).map(async (p) => new File([await (await fetch(p.url)).blob()], p.name, { type: mime(p.url) })));
  /** phones: hand the pictures to the share sheet (Photos, LinkedIn, WhatsApp …) */
  const toPhone = async () => {
    try {
      const f = await files(10);
      if ((navigator as any).canShare?.({ files: f })) { await (navigator as any).share({ files: f, title: 'Hexaware Battlegrounds' }); return; }
    } catch (e: any) { if (e?.name === 'AbortError') return; }
    each();
  };
  const share = async () => {
    try {
      const f = await files(6);
      if ((navigator as any).canShare?.({ files: f })) { await navigator.clipboard?.writeText(post).catch(() => {}); await (navigator as any).share({ files: f, text: post, title: 'Hexaware Battlegrounds' }); return; }
    } catch { /* fall through */ }
    copy(); window.open(`https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(post)}`, '_blank', 'noopener');
  };
  const copy = () => { navigator.clipboard?.writeText(post).then(() => toast('Post copied — paste it on LinkedIn', 'good')).catch(() => toast('Select the text and copy it', 'warn')); };
  const canShareFiles = typeof navigator !== 'undefined' && !!(navigator as any).canShare && !!(navigator as any).share;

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

      <section className="mm-dl">
        <button className="btn gold big block" disabled={!pics.length || busy} onClick={zip} data-testid="mm-zip">⬇ Download my memories</button>
        <small>{pics.length ? `${pics.length} images, your LinkedIn post and your journey — one ZIP file, saved on this phone.` : 'Preparing your images…'}</small>
        {canShareFiles && pics.length > 0 && <button className="btn block" onClick={toPhone}>Save the pictures to my phone / share</button>}
      </section>

      <section className="mm-stats">
        <div><b>{m.team.points}</b><small>points</small></div>
        <div><b>{m.team.missions}</b><small>missions</small></div>
        <div><b>{m.team.kills}</b><small>eliminations</small></div>
        <div><b>{m.team.battles}</b><small>finale wins</small></div>
      </section>
      {m.achievements.length > 0 && <section className="mm-ach">{m.achievements.map((a) => <span key={a}>{a}</span>)}</section>}

      {j && (
        <section className="mm-journey" aria-label="Your journey">
          <div className="panel-title">Your journey</div>
          <div className="mm-pass">
            <div><small>Flight</small><b>{j.pass.flight}</b></div>
            <div><small>Gate</small><b>{j.pass.gate}</b></div>
            <div><small>Seat</small><b>{j.pass.seat}</b></div>
            <div><small>Boarding</small><b>{clock(j.pass.boarding_at) || '—'}</b></div>
          </div>
          {j.zones.length === 0 && <p className="muted mm-empty">The match has not started yet — your zones and challenges will appear here.</p>}
          <ol className="mm-zones">
            {j.zones.map((z, i) => (
              <li key={`${z.stage}-${i}`} className="mm-zone">
                <div className="mm-zone-head">
                  <b>{zoneTitle(z, i)}</b>
                  <span>{zoneWindow(z)}</span>
                  {z.points > 0 && <em>+{z.points}</em>}
                </div>
                {z.solved.length === 0
                  ? <p className="mm-empty">No challenge solved in this zone{z.failed ? ` · ${z.failed} attempted` : ''}.</p>
                  : (
                    <ul>
                      {z.solved.map((c, k) => (
                        <li key={k} className="mm-ch">
                          <span className="mm-tick" aria-hidden>✔</span>
                          <div>
                            <b>{c.title}</b>
                            <small>{[kindWord(c.kind) === 'Mission' ? c.category : `${kindWord(c.kind)} · ${c.category}`, placeLine(c), clock(c.at), c.hint ? 'hint used' : ''].filter(Boolean).join(' · ')}</small>
                          </div>
                          {c.points > 0 && <em>+{c.points}</em>}
                        </li>
                      ))}
                    </ul>
                  )}
                {z.solved.length > 0 && z.failed > 0 && <p className="mm-empty">+ {z.failed} more attempted, not solved.</p>}
              </li>
            ))}
          </ol>

          <div className="panel-title">Places you explored{j.places.length ? ` (${j.places.length})` : ''}</div>
          {j.places.length === 0
            ? <p className="muted mm-empty">No place visited yet.</p>
            : <ol className="mm-places">{j.places.map((p, i) => <li key={p.id}><i>{i + 1}</i><span>{placeLine(p)}</span>{clock(p.at) && <small>{clock(p.at)}</small>}</li>)}</ol>}

          {(j.duels.length > 0 || j.airdrops.length > 0 || j.finale.length > 0) && (
            <div className="mm-extra">
              {j.duels.map((d, i) => <span key={`d${i}`} className={d.result}>{d.result === 'won' ? '🎯 Knocked out' : d.result === 'lost' ? '💥 Knocked out by' : '⚔ Draw with'} Squad {d.opponent}</span>)}
              {j.airdrops.map((a, i) => <span key={`a${i}`} className="won">📦 {a.tier} crate{a.place ? ` · ${a.place}` : ''}</span>)}
              {j.finale.map((f, i) => <span key={`f${i}`} className={f.won ? 'won' : 'lost'}>{f.won ? '🏁' : '⏱'} Finale {f.stage} · {f.title}{f.won && f.points ? ` +${f.points}` : ''}</span>)}
            </div>
          )}
        </section>
      )}

      <section className="panel mm-post">
        <div className="panel-title">LinkedIn post</div>
        <textarea className="input" rows={11} value={post} onChange={(e) => setPost(e.target.value)} aria-label="LinkedIn post text" />
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>On LinkedIn, type @ before each name and pick the person or page so they get tagged. Add the images below to the post. {post.length} characters.</p>
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn primary" onClick={share}>in&nbsp; Post on LinkedIn</button>
          <button className="btn" onClick={copy}>Copy post text</button>
          <button className="btn" disabled={!pics.length} onClick={each}>⬇ Images one by one ({pics.length})</button>
        </div>
      </section>

      <section className="mm-grid">
        {pics.map((p) => (
          <figure key={p.name} className={p.tall ? 'tall' : p.name.endsWith('entry-pass.png') ? 'wide' : ''}>
            <img src={p.url} alt={p.label} loading="lazy" />
            <figcaption><span>{p.label}</span><button className="btn xs" onClick={() => download(p)} aria-label={`Download ${p.label}`}>⬇</button></figcaption>
          </figure>
        ))}
      </section>
      {caps.length === 0 && <p className="muted center" style={{ fontSize: 13 }}>Game moments are captured on the phone you played on. Open this page on that phone to get them.</p>}
      {!preview && <Link className="btn ghost block" to="/play">Back to the game</Link>}
    </div>
  );
}

const POST_MAX = 1200;
export function linkedinPost(m: Mem): string {
  const O = opsOf(m.campus);
  const mates = m.squad.filter((q) => !q.me).map((q) => q.name);
  const champ = m.team.rank === 1;
  // one count everywhere (post, cards, journey): the challenges the journey lists as solved
  const solvedN = m.journey?.summary?.solved ?? m.team.missions;
  const build = (hl: string[], ach: boolean) => [
    `🎮 ${champ ? 'We won' : 'Just played'} Hexaware Battlegrounds × ${O.op}! ${champ ? '🏆' : '🪂'}`,
    '',
    `Squad ${m.team.number} · ${m.team.name}${mates.length ? ` with ${mates.join(', ')}` : ''}: we dropped in from the plane${[
      solvedN ? `cracked ${solvedN} challenge${solvedN === 1 ? '' : 's'}` : '',
      m.team.points ? `scored ${m.team.points} points` : '',
      m.team.kills ? `took out ${m.team.kills} rival squad${m.team.kills === 1 ? '' : 's'}` : '',
    ].filter(Boolean).reduce((acc, x, i, arr) => acc + (i === 0 ? ', ' : i === arr.length - 1 ? ' and ' : ', ') + x, '')} and played as one team.`,
    ...(hl.length ? ['', ...hl] : []),
    ach && m.achievements.length ? `Achievements: ${m.achievements.join(' · ')}` : '',
    '',
    'Drop. Decode. Dominate. Thank you for an unforgettable team experience:',
    LINKEDIN_TAGS.map((t) => `@${t}`).join(' '),
    '',
    '#Hexaware #Mavericks360 #HexawareBattlegrounds #Teamwork #LifeAtHexaware',
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
  // two or three highlights from the journey; drop them one by one (then the achievements) to stay a short post
  const hl = highlights(m.journey);
  for (let n = hl.length; n >= 0; n--) { const t = build(hl.slice(0, n), true); if (t.length <= POST_MAX) return t; }
  return build([], false);
}

// images (canvas): the memory card; the entry pass, mission log and places card live in lib/journey.ts
async function toPng(svg: string): Promise<string> {
  try {
    const img = await loadImage(svg); const c = document.createElement('canvas'); c.width = 1200; c.height = 900;
    c.getContext('2d')!.drawImage(img, 0, 0, 1200, 900); return c.toDataURL('image/png');
  } catch { return svg; }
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
  g.fillStyle = col; g.font = '900 56px system-ui'; g.fillText(fit(g, `SQUAD ${String(m.team.number).padStart(2, '0')} · ${m.team.name}`, W - 120), 60, y);
  y += 54; g.fillStyle = '#cfe0f5'; g.font = '600 32px system-ui'; g.fillText(fit(g, m.squad.map((q) => q.name).join('  ·  '), W - 120), 60, y);
  y += 70;
  const stats: [string, number][] = [['POINTS', m.team.points], ['MISSIONS', m.team.missions], ['ELIMS', m.team.kills], ['FINALE WINS', m.team.battles]];
  stats.forEach(([k, v], i) => {
    const x = 60 + i * 275; g.fillStyle = 'rgba(255,255,255,0.06)'; rr(g, x, y, 255, 120, 16); g.fill();
    g.fillStyle = '#fff'; g.font = '900 52px system-ui'; g.fillText(String(v), x + 22, y + 62); g.fillStyle = '#8fa6c2'; g.font = '700 22px system-ui'; g.fillText(k, x + 22, y + 98);
  });
  y += 175; g.font = '700 30px system-ui'; g.fillStyle = '#ffd56b';
  m.achievements.slice(0, 4).forEach((a, i) => g.fillText(fit(g, a, 520), 60 + (i % 2) * 540, y + Math.floor(i / 2) * 48));
  g.fillStyle = '#6f86a3'; g.font = '600 24px system-ui'; g.fillText(fit(g, `${m.me.name} · ${new Date(m.event.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })} · Drop. Decode. Dominate.`, W - 120), 60, H - 50);
  return c.toDataURL('image/png');
}

export function useMemoriesReady(s: any) {
  return useMemo(() => !!s && (s.arena?.phase === 'results' || s.arena?.phase === 'ended'), [s?.arena?.phase]);
}
