// /tour — the 5-minute guided demo. One click sets up a real demo match (dummy squads on the real map, the
// real autopilot) and walks through the whole event in ten chapters: the host creates the event, squads
// join from the projector QR, the squad photoshoot, boarding passes, take-off, the 3D battleground,
// solving challenges, the copilot and the host chat, the finale and results, and the memories download.
// Each chapter fast-forwards the demo match to the moment it talks about, so everything shown is live.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { friendly, rpc } from '../lib/api';
import { opsOf } from '../lib/campus';
import { squadHex } from '../lib/game';
import { QR, toast } from '../components/ui';
import { BoardingPass } from '../components/Flight';
import { emblem } from '../lib/photo';
import Memories, { Mem } from './Memories';

type Demo = { token: string; code: string; event_id: string };
type Ch = { id: string; title: string; sec: number; phase?: string; say: string };
const PHASES = ['lobby', 'boarding', 'shuttle', 'roles', 'play', 'finale', 'results', 'ended'];

const CHAPTERS: Ch[] = [
  { id: 'create', title: 'The host creates the event', sec: 28,
    say: 'The host signs in, names the event, picks the map — Siruseri or Coimbatore — and the game length, anywhere from 45 minutes to 2 hours. One tap creates it.' },
  { id: 'join', title: 'Squads join from the projector', sec: 30,
    say: 'The projector shows a QR code. Everyone scans it, enters their name, and is placed in a squad of four. Squads fill up live on the big screen.' },
  { id: 'photo', title: 'Squad photoshoot', sec: 30,
    say: 'Once a squad is formed, the captain takes a group selfie or uploads a photo, crops it, and confirms everyone agrees. The squad is registered, and the photo appears on every teammate’s phone.' },
  { id: 'pass', title: 'Start, and every player gets a boarding pass', sec: 24, phase: 'boarding',
    say: 'The host presses Start. That is the last thing the host has to do. Every player gets a boarding pass with their squad photo, flight and seat.' },
  { id: 'flight', title: 'Take-off', sec: 34, phase: 'shuttle',
    say: 'All squads board the same plane. The projector flies it from Chennai airport to the campus while roles are dealt: captain, scout, decoder and intel.' },
  { id: 'play', title: 'Drop into the 3D battleground', sec: 40, phase: 'play',
    say: 'Squads jump, glide in and land on the real campus. The projector follows the action in 3D while the captain drives, loots crates and fights for territory.' },
  { id: 'solve', title: 'Solving challenges together', sec: 30,
    say: 'Every place hides a challenge. Each role sees a different clue, so the squad must talk to crack the code. Correct answers earn points, weapons and airdrops.' },
  { id: 'copilot', title: 'The copilot runs the match; the host answers questions', sec: 32,
    say: 'The copilot runs everything: the safe zone, airdrops, lockdowns and the finale. Captains can message the host from their phone, and the host replies from the console.' },
  { id: 'results', title: 'Finale and results on the projector', sec: 34, phase: 'results',
    say: 'At the end the squads meet in the finale, and the results reveal themselves on the projector with the champions’ photo and names, followed by every squad that played.' },
  { id: 'memories', title: 'Download memories', sec: 30,
    say: 'Every player gets a Download memories button: the boarding pass, squad photo, memory card, moments the game captured for them, and a ready-made LinkedIn post to share.' },
];
const TOTAL = CHAPTERS.reduce((a, c) => a + c.sec, 0);

/** an illustrated "group selfie" for the demo squad (the demo never uses a real person's photo) */
function demoSelfie(n: number): string {
  const W = 960; const H = 720; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#2f7fd6'); sky.addColorStop(0.55, '#9fd0f5'); sky.addColorStop(0.56, '#6aa84f'); sky.addColorStop(1, '#3f7a35');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  g.fillStyle = '#e8eef4'; g.fillRect(560, 120, 300, 280); g.fillStyle = '#2c5d8f';
  for (let r = 0; r < 6; r++) for (let k = 0; k < 6; k++) g.fillRect(580 + k * 46, 140 + r * 42, 34, 26);
  g.fillStyle = '#ffffff'; g.font = '900 30px system-ui'; g.fillText('HEXAWARE', 610, 112);
  const col = squadHex(n); const skins = ['#8d5a3b', '#c68a5c', '#a86d45', '#e0a67a'];
  [[170, 1.05], [370, 1.12], [570, 1.08], [770, 1.0]].forEach(([x, k], i) => {
    const y = 470;
    g.fillStyle = i % 2 ? col : '#1d2a44'; g.beginPath(); g.ellipse(x, y + 210 * k, 140 * k, 190 * k, 0, Math.PI, 0); g.fill();
    g.fillStyle = skins[(i + n) % 4]; g.beginPath(); g.ellipse(x, y - 30 * k, 74 * k, 88 * k, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1b1410'; g.beginPath(); g.ellipse(x, y - 92 * k, 78 * k, 44 * k, 0, Math.PI, 0); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, y + 8 * k, 30 * k, 12 * k, 0, 0, Math.PI); g.fill();
    g.fillStyle = '#111'; [-26, 26].forEach((d) => { g.beginPath(); g.arc(x + d * k, y - 40 * k, 7 * k, 0, Math.PI * 2); g.fill(); });
  });
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, H - 60, W, 60); g.fillStyle = '#fff'; g.font = '700 26px system-ui'; g.fillText('Demo squad · illustrated photo', 24, H - 22);
  return c.toDataURL('image/jpeg', 0.82);
}

export default function Tour() {
  const [campus, setCampus] = useState<'siruseri' | 'coimbatore'>('siruseri');
  const [demo, setDemo] = useState<Demo | null>(null);
  const [busy, setBusy] = useState(false);
  const [i, setI] = useState(0);
  const [t, setT] = useState(0);              // seconds into the current chapter
  const [paused, setPaused] = useState(false);
  const [voice, setVoice] = useState(true);
  const [phase, setPhase] = useState('lobby');
  const [spec, setSpec] = useState<string | null>(null);
  const [cap, setCap] = useState<string | null>(null);      // squad 1 captain's phone (dummy player)
  const [dec, setDec] = useState<string | null>(null);      // squad 1 decoder's phone
  const [capState, setCapState] = useState<any>(null);
  const [mem, setMem] = useState<Mem | null>(null);
  const [chat, setChat] = useState<any[]>([]);
  const ch = CHAPTERS[i];
  const O = opsOf(campus);
  const advancing = useRef<string | null>(null);

  async function start() {
    setBusy(true);
    try {
      const r = await rpc<any>('demo_create', { p_maps: 1, p_squads: 8, p_length: 'quick', ...(campus === 'coimbatore' ? { p_campus: 'coimbatore' } : {}) });
      setDemo({ token: r.token, code: r.code, event_id: r.event_id });
      setI(0); setT(0); setPaused(false);
    } catch (e) { toast(friendly(e), 'bad'); } finally { setBusy(false); }
  }
  async function exit() {
    window.speechSynthesis?.cancel();
    if (demo) rpc('demo_end', { p_token: demo.token }).catch(() => {});
    setDemo(null); setMem(null); setSpec(null); setCap(null); setDec(null); setChat([]);
  }

  // keep the demo clock ticking, learn the projector link and the phase
  useEffect(() => {
    if (!demo) return;
    let stop = false;
    const pull = async () => {
      try {
        const x = await rpc<any>('host_extras', { p_token: demo.token });
        const m = x?.maps?.[0];
        if (!stop && m) { setSpec(m.spectator_token); setPhase(m.phase); }
      } catch { /* next time */ }
    };
    pull();
    const a = setInterval(() => { rpc('demo_pulse', { p_token: demo.token }).catch(() => {}); }, 2000);
    const b = setInterval(pull, 3000);
    return () => { stop = true; clearInterval(a); clearInterval(b); };
  }, [demo?.token]);

  // squad 1: the captain registers the (illustrated) squad photo; phones for the captain and the decoder
  useEffect(() => {
    if (!demo) return;
    (async () => {
      try {
        const c = await rpc<any>('demo_view', { p_token: demo.token, p_team: 1, p_role: 'captain' });
        setCap(c.token);
        await rpc('squad_photo_set', { p_token: c.token, p_data: demoSelfie(1), p_consent: true }).catch(() => {});
        setCapState(await rpc('player_state', { p_token: c.token }));
        // the other demo squads register photos too, so the projector's results show a full wall of squads
        for (let n = 2; n <= 8; n++) {
          const o = await rpc<any>('demo_view', { p_token: demo.token, p_team: n, p_role: 'captain' }).catch(() => null);
          if (o?.token) await rpc('squad_photo_set', { p_token: o.token, p_data: demoSelfie(n), p_consent: true }).catch(() => {});
        }
      } catch { /* the tour still runs on the projector */ }
    })();
  }, [demo?.token]);
  useEffect(() => {
    if (!demo || !['play', 'finale', 'results', 'ended'].includes(phase)) return;
    rpc<any>('demo_view', { p_token: demo.token, p_team: 1, p_role: 'captain' }).then((c) => setCap(c.token)).catch(() => {});
    rpc<any>('demo_view', { p_token: demo.token, p_team: 1, p_role: 'decoder' }).then((c) => setDec(c.token)).catch(() => {});
  }, [demo?.token, phase === 'play']);

  // the chapter clock
  useEffect(() => {
    if (!demo || paused) return;
    const h = setInterval(() => setT((x) => x + 0.25), 250);
    return () => clearInterval(h);
  }, [demo, paused, i]);
  useEffect(() => { if (demo && t >= ch.sec) { if (i < CHAPTERS.length - 1) { setI(i + 1); setT(0); } else setPaused(true); } }, [t]);

  // entering a chapter: narrate it, move the demo match to its moment, fetch what it shows
  useEffect(() => {
    if (!demo) return;
    if (voice && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(ch.say); u.rate = 1.02; u.lang = 'en-IN';
      window.speechSynthesis.speak(u);
    }
    if (ch.phase) advanceTo(ch.phase);
    if (ch.id === 'pass' && cap) rpc('player_state', { p_token: cap }).then(setCapState).catch(() => {});
    if (ch.id === 'copilot') hostChat();
    if (ch.id === 'memories' && cap) rpc<Mem>('my_memories', { p_token: cap }).then(setMem).catch(() => {});
  }, [i, demo?.token]);
  useEffect(() => { if (!voice) window.speechSynthesis?.cancel(); }, [voice]);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  async function advanceTo(target: string) {
    if (!demo) return;
    advancing.current = target;
    for (let k = 0; k < 14 && advancing.current === target; k++) {
      try {
        const r = await rpc<any>('demo_advance', { p_token: demo.token, p_phase: target, p_max: 8 });
        setPhase(r.phase);
        if (PHASES.indexOf(r.phase) >= PHASES.indexOf(target)) break;
      } catch { break; }
    }
  }
  async function hostChat() {
    if (!demo || !cap) return;
    try {
      await rpc('help_send', { p_token: cap, p_body: 'Our code was rejected — is the answer case-sensitive?' });
      const inbox = await rpc<any>('host_help_inbox', { p_token: demo.token });
      const th = inbox.threads?.find((x: any) => x.number === 1) || inbox.threads?.[0];
      setTimeout(async () => {
        try {
          await rpc('host_help_reply', { p_token: demo.token, p_team: th?.team_id, p_body: 'Not case-sensitive. Check the decoder’s card for the letter order 😉' });
          const r = await rpc<any>('help_thread', { p_token: cap, p_after: 0 }); setChat(r.messages || []);
        } catch { /* */ }
      }, 6000);
      const r = await rpc<any>('help_thread', { p_token: cap, p_after: 0 }); setChat(r.messages || []);
    } catch { setChat([{ host: false, body: 'Our code was rejected — is the answer case-sensitive?' }, { host: true, body: 'Not case-sensitive. Check the decoder’s card for the letter order 😉' }]); }
  }

  const elapsed = useMemo(() => CHAPTERS.slice(0, i).reduce((a, c) => a + c.sec, 0) + Math.min(t, ch.sec), [i, t]);
  const go = (k: number) => { if (k >= 0 && k < CHAPTERS.length) { setI(k); setT(0); setPaused(false); } };

  if (!demo) {
    return (
      <div className="tour-start">
        <div className="tour-start-card">
          <small className="up" style={{ color: 'var(--orange)', letterSpacing: '0.3em' }}>Hexaware Battlegrounds</small>
          <h1>See the whole game in 5 minutes</h1>
          <p>A guided demo on a live match played by dummy squads: event creation, squads joining, the squad photoshoot, take-off, the 3D battleground, solving challenges, the copilot, the host chat, results and memories.</p>
          <div className="mode-pick" role="radiogroup" aria-label="Map">
            <button role="radio" aria-checked={campus === 'siruseri'} className={campus === 'siruseri' ? 'on' : ''} onClick={() => setCampus('siruseri')}><b>Operation Siruseri</b><small>Chennai campus</small></button>
            <button role="radio" aria-checked={campus === 'coimbatore'} className={campus === 'coimbatore' ? 'on' : ''} onClick={() => setCampus('coimbatore')}><b>Operation Coimbatore</b><small>India Land Tech Park</small></button>
          </div>
          <label className="row" style={{ gap: 8, fontSize: 14 }}><input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} /> Voice-over narration</label>
          <button className="btn primary big block" disabled={busy} onClick={start}>{busy ? 'Setting up the demo match…' : '▶ Start the 5-minute demo'}</button>
          <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
            <Link to="/demo" className="btn ghost sm">Open the free-play demo room</Link>
            <Link to="/" className="btn ghost sm">Back</Link>
          </div>
        </div>
      </div>
    );
  }

  const showProjector = ['flight', 'play', 'solve', 'copilot', 'results'].includes(ch.id) && spec;
  const projSmall = ['solve', 'copilot'].includes(ch.id);
  const joinUrl = `${window.location.origin}/join?e=${demo.code}`;
  return (
    <div className="tour" style={{ ['--sq' as any]: squadHex(1) }}>
      <header className="tour-head">
        <span className="tour-n">{String(i + 1).padStart(2, '0')} / {CHAPTERS.length}</span>
        <h1>{ch.title}</h1>
        <span className="sp" />
        <span className="muted mono" style={{ fontSize: 13 }}>{fmt(elapsed)} / {fmt(TOTAL)}</span>
        <button className="btn sm ghost" onClick={() => setVoice(!voice)} aria-pressed={voice}>{voice ? '🔊' : '🔇'}</button>
        <button className="btn sm ghost" onClick={() => go(i - 1)} disabled={i === 0}>◀</button>
        <button className="btn sm" onClick={() => setPaused(!paused)}>{paused ? '▶ Play' : '❚❚ Pause'}</button>
        <button className="btn sm ghost" onClick={() => go(i + 1)} disabled={i === CHAPTERS.length - 1}>▶▶</button>
        <button className="btn sm danger" onClick={exit}>Exit</button>
      </header>
      <div className="tour-bar" aria-hidden>
        {CHAPTERS.map((c, k) => <button key={c.id} title={c.title} onClick={() => go(k)} style={{ flex: c.sec }}><i style={{ width: `${k < i ? 100 : k === i ? Math.min(100, (t / c.sec) * 100) : 0}%` }} /></button>)}
      </div>

      <main className={`tour-stage ch-${ch.id}`}>
        {/* the live projector stays mounted from take-off on, so the 3D view never reloads */}
        {spec && PHASES.indexOf(phase) >= 2 && (
          <div className={`tour-proj ${showProjector ? (projSmall ? 'small' : 'big') : 'hidden'}`}>
            <iframe src={`/screen/${spec}`} title="Projector" allow="autoplay; fullscreen" />
            <span className="tour-label">PROJECTOR · live</span>
          </div>
        )}

        {ch.id === 'create' && <CreateMock campus={campus} t={t} />}
        {ch.id === 'join' && (
          <div className="tour-split">
            <div className="tour-screen">
              <span className="tour-label">PROJECTOR</span>
              <div className="tj-proj">
                <div><small className="up">Scan to join</small><QR value={joinUrl} size={200} /><b className="mono">{demo.code}</b></div>
                <div className="tj-tiles">{Array.from({ length: 8 }, (_, k) => <span key={k} className={k < Math.floor(t / 3) + 1 ? 'on' : ''} style={{ ['--c' as any]: squadHex(k + 1) }}>#{k + 1}<small>{k < Math.floor(t / 3) + 1 ? '4/4' : '…'}</small></span>)}</div>
              </div>
            </div>
            <PhoneMock title="Join">
              <div className="tj-phone">
                <b>Hexaware Battlegrounds</b>
                <label>Your name<span className="tj-input">{'Ananya Rao'.slice(0, Math.max(0, Math.floor(t * 1.5)))}<i /></span></label>
                <label>Event code<span className="tj-input mono">{demo.code}</span></label>
                <span className={`btn primary block ${t > 9 ? 'pressed' : ''}`}>Join a squad</span>
                {t > 11 && <div className="tj-done">✔ Squad 1 · seat 2 of 4</div>}
              </div>
            </PhoneMock>
          </div>
        )}
        {ch.id === 'photo' && <PhotoMock t={t} name={capState?.team?.name || 'Alpha-01'} />}
        {ch.id === 'pass' && (
          <div className="tour-split">
            <div className="tour-host">
              <span className="tour-label">HOST CONSOLE</span>
              <div className="tour-start-btn"><span className={`btn primary big ${t > 2 ? 'pressed' : ''}`}>▶ Start — all 8 squads on one map</span><small>{t > 3 ? '✔ Started. The copilot takes it from here.' : 'Everyone is in the lobby'}</small></div>
            </div>
            <PhoneMock title="Boarding pass">{capState?.team ? <div style={{ padding: 10 }}><BoardingPass s={capState} /></div> : <div className="muted center" style={{ padding: 30 }}>Printing boarding passes…</div>}</PhoneMock>
          </div>
        )}
        {(ch.id === 'flight' || ch.id === 'play' || ch.id === 'results') && !spec && <div className="tour-wait">Linking the projector…</div>}
        {ch.id === 'play' && cap && <div className="tour-phone-float"><PhoneMock title="Captain’s phone"><iframe src={`/play#demo=${cap}`} title="Captain phone" /></PhoneMock></div>}
        {ch.id === 'solve' && (
          <div className="tour-split right">
            <div className="tour-notes">
              <h2>Four roles, one answer</h2>
              <ul>
                <li><b>Scout</b> sees the photo or the map</li>
                <li><b>Decoder</b> holds the cipher key</li>
                <li><b>Intel</b> knows the rule that ties it together</li>
                <li><b>Captain</b> types the code and drives</li>
              </ul>
            </div>
            <PhoneMock title="Decoder’s phone">{dec ? <iframe src={`/play#demo=${dec}`} title="Decoder phone" /> : <div className="muted center" style={{ padding: 30 }}>Opening…</div>}</PhoneMock>
          </div>
        )}
        {ch.id === 'copilot' && (
          <div className="tour-split right">
            <div className="tour-notes">
              <h2>The copilot is running the match</h2>
              <div className="tour-auto">{['Safe zone shrinks on schedule', 'Airdrops drop on the busiest places', 'Lockdowns seal buildings with a warning', 'Finale battles start by themselves', 'Results reveal on the projector'].map((x, k) => <span key={x} style={{ animationDelay: `${k * 0.5}s` }}>✔ {x}</span>)}</div>
            </div>
            <div className="tour-host chat">
              <span className="tour-label">HOST HELP DESK · Squad 1</span>
              <div className="tour-chat">
                {chat.map((m, k) => <div key={k} className={`tc-msg ${m.host ? "is-host" : ""}`}><small>{m.host ? 'Host' : 'Captain · Squad 1'}</small>{m.body}</div>)}
                {chat.length < 2 && <div className="tc-msg is-host typing"><small>Host</small>typing…</div>}
              </div>
            </div>
          </div>
        )}
        {ch.id === 'memories' && (
          <div className="tour-mem">
            <PhoneMock title="Download memories">{mem ? <div className="tour-mem-scroll"><Memories preview={mem} /></div> : <div className="muted center" style={{ padding: 30 }}>Collecting memories…</div>}</PhoneMock>
            <div className="tour-notes">
              <h2>Thank you for watching</h2>
              <p>Real events work exactly like this: the host creates the event, opens the projector, presses Start — and the copilot does the rest.</p>
              <div className="row wrap" style={{ gap: 8 }}>
                <Link className="btn primary" to="/host" onClick={exit}>Create a real event</Link>
                <button className="btn" onClick={() => go(0)}>Watch again</button>
                <button className="btn ghost" onClick={exit}>Close the demo</button>
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="tour-cap" aria-live="polite"><p>{ch.say}</p><small>{O.op} · demo {demo.code}</small></footer>
    </div>
  );
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function PhoneMock({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="tour-phone" aria-label={title}><span className="tour-label">{title.toUpperCase()}</span><div className="tp-screen">{children}</div></div>;
}

function CreateMock({ campus, t }: { campus: string; t: number }) {
  const lens = [45, 60, 75, 90, 105, 120];
  const pick = t < 8 ? lens[Math.floor(t) % 6] : 60;
  return (
    <div className="tour-host create">
      <span className="tour-label">HOST CONSOLE · New event</span>
      <label>Event name<span className="tj-input">{`Hexaware Battlegrounds × ${opsOf(campus).op}`.slice(0, Math.max(6, Math.floor(t * 9)))}</span></label>
      <div className="tc-maps">
        <span className={campus === 'siruseri' ? 'on' : ''}>🏙 <b>Operation Siruseri</b><small>Chennai campus · Training Room 14 finale</small></span>
        <span className={campus === 'coimbatore' ? 'on' : ''}>⛰ <b>Operation Coimbatore</b><small>India Land Tech Park · Tower D finale</small></span>
      </div>
      <div className="tc-len"><small>How long is the game?</small><div>{lens.map((m) => <span key={m} className={m === pick ? 'on' : ''}>{m} min</span>)}</div></div>
      <span className={`btn primary big block ${t > 14 ? 'pressed' : ''}`}>{t > 15 ? '✔ Event created — projector link ready' : 'Create event'}</span>
    </div>
  );
}

function PhotoMock({ t, name }: { t: number; name: string }) {
  const [img] = useState(() => demoSelfie(1));
  const members = ['Aarav', 'Diya', 'Kabir', 'Meera'];
  const shot = t > 8; const done = t > 17;
  return (
    <div className="tour-split">
      <PhoneMock title="Captain · squad photoshoot">
        <div className="pshoot tour-pshoot" style={{ position: 'relative', ['--sq' as any]: squadHex(1) }}>
          <header className="pshoot-head"><div><small>Squad photoshoot</small><b>Squad 1 · {name}</b></div></header>
          {!done ? (
            <>
              <div className="pshoot-frame">
                {shot ? <img src={img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${1 + Math.min(0.15, (t - 8) * 0.03)})` }} />
                  : <div className="pshoot-empty"><span aria-hidden>👥</span><b>Get all four in the frame</b></div>}
                <i className="pc tl" /><i className="pc tr" /><i className="pc bl" /><i className="pc br" />
                <span className="pshoot-rec">● REC</span>
                <div className="pshoot-tag"><b>SQUAD 01</b><span>{name}</span></div>
                {t > 7.6 && t < 8.6 && <div className="pr-flash" />}
              </div>
              <div className="pshoot-body">
                {!shot ? <><span className="btn primary big block pressed">📷 TAKE SQUAD SELFIE</span><span className="btn big block">🖼 UPLOAD PHOTO</span></>
                  : <><label className="pshoot-consent"><input type="checkbox" readOnly checked={t > 12} /> <span>Everyone in this photo agrees to it being shown on the projector and in event materials.</span></label>
                    <div className="row" style={{ gap: 8 }}><span className="btn grow">↺ Retake</span><span className={`btn primary grow ${t > 14 ? 'pressed' : ''}`}>✔ Confirm</span></div></>}
              </div>
            </>
          ) : (
            <div className="pshoot-reveal">
              <div className="pr-card"><img src={img} alt="Squad 1" /><div className="pr-stamp">SQUAD REGISTERED</div></div>
              <div className="pr-name"><b>SQUAD 01</b><span>{name}</span></div>
              <div className="pshoot-members">{members.map((m, k) => <span key={m}><i>{k + 1}</i>{m}</span>)}</div>
            </div>
          )}
        </div>
      </PhoneMock>
      <div className="tour-notes">
        <h2>Optional, never blocking</h2>
        <ul>
          <li>Selfie or gallery upload, crop and retake</li>
          <li>Consent from everyone pictured before it is shown</li>
          <li>Compressed on the phone to about 300 KB</li>
          <li>No photo? The squad gets an illustrated emblem <img src={emblem(3, 'Night Owls')} alt="" style={{ width: 64, verticalAlign: 'middle', borderRadius: 6 }} /></li>
          <li>Used on boarding passes, the projector, results and memories</li>
        </ul>
      </div>
    </div>
  );
}
