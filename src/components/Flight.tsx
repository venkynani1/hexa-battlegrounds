// The start of the match: boarding pass at the gate, the flight from Chennai airport to Hexaware
// Siruseri (3D), and the approach where the game hands out roles. Phones and the big screen.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ROLES, Role, squadHex } from '../lib/game';
import { secondsLeft, serverTime, useNow } from '../lib/time';
import { Countdown } from './ui';
import { opsOf } from '../lib/campus';
import { SquadPicture } from './Photoshoot';

/** Boarding group label for a squad's bus/group number (host roster). */
export const busCode = (n?: number | null) => (n ? `Group ${String.fromCharCode(64 + Math.min(26, n))}` : '—');

export function flightTimes(s: any) {
  const f = s.arena.overlay?.flight;
  const t1 = f?.t1 ? new Date(f.t1).getTime() : s.arena.shuttle_arrive_at ? new Date(s.arena.shuttle_arrive_at).getTime() : 0;
  const t0 = f?.t0 ? new Date(f.t0).getTime() : t1 - 40000;
  return { t0, t1 };
}

/** The boarding beat's window on the server clock (set when boarding opens; older servers: the countdown's end). */
export function boardingTimes(s: any) {
  const b = s.arena.overlay?.boarding; const at = s.arena.overlay?.auto?.at;
  const t1 = b?.t1 ? new Date(b.t1).getTime() : at ? new Date(at).getTime() : 0;
  const t0 = b?.t0 ? new Date(b.t0).getTime() : t1 ? t1 - 4000 : 0;
  return { t0, t1 };
}
const BOARD_STEP: Record<string, string> = {
  walk: 'The pilot is walking out to the aircraft', stairs: 'Pilot boarding', enter: 'Pilot on board',
  door: 'Doors closing', closed: 'Doors closed · cleared for take-off',
};
const boardStep = (k: number) => (k < 0.3 ? 'walk' : k < 0.74 ? 'stairs' : k < 0.84 ? 'enter' : k < 1 ? 'door' : 'closed');

/**
 * The few seconds between Start and take-off: the squads at the gate, the captain climbing the air stairs,
 * stepping in, the door closing. Driven by the server's boarding window, so it never holds the match up.
 */
export function BoardingBeat({ s, colors }: { s: any; colors?: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const { t0, t1 } = boardingTimes(s);
  const win = useRef({ t0, t1 }); win.current = { t0, t1 };
  useNow(200);
  useEffect(() => {
    let stage: any = null; let raf = 0; let alive = true;
    import('../three/boarding').then(({ BoardingStage }) => {
      if (!alive || !ref.current) return;
      try { stage = new BoardingStage(ref.current, { gate: s.arena.number || 1, colors }); } catch { setFailed(true); return; }
      const f = () => {
        raf = requestAnimationFrame(f);
        const w = win.current; const len = Math.max(1, (w.t1 - w.t0) / 1000);
        stage.length = len; stage.elapsed = w.t0 ? Math.max(0, (serverTime() - w.t0) / 1000) : 0;
      };
      f();
    }).catch(() => setFailed(true));
    return () => { alive = false; cancelAnimationFrame(raf); stage?.dispose(); };
  }, []);
  const k = t0 ? Math.max(0, (serverTime() - t0) / Math.max(1000, t1 - t0)) : 0;
  const step = boardStep(k);
  return (
    <div className="board-beat">
      {failed
        ? <div className="flight-fallback" aria-hidden>🧑‍✈️ ✈</div>
        : <canvas ref={ref} className="flight-canvas" aria-label="The pilot walks up the stairs and boards the aircraft; the door closes" />}
      <div className="bb-cap" data-step={step} aria-live="polite"><i aria-hidden>🧑‍✈️</i><b>{BOARD_STEP[step]}</b></div>
      <div className="bb-bar" aria-hidden><i style={{ width: `${Math.min(100, k * 100)}%` }} /></div>
    </div>
  );
}

// ── the take-off clip ──────────────────────────────────────────────────────────────────────────
// Real footage of an airliner taking off (public/video/takeoff.mp4 — see public/video/README.md for the
// spec and the licence rules). It is optional: when the file is not there, cannot be decoded or autoplay is
// refused, the 3D take-off underneath is simply left showing.
/** fetch the boarding scene and the take-off clip while people wait in the lobby (Start then plays them at once) */
let preloaded = false;
export function preloadBoarding() {
  if (preloaded) return; preloaded = true;
  import('../three/boarding').catch(() => { preloaded = false; });
  takeoffAvailable().then((ok) => { if (ok) { const l = document.createElement('link'); l.rel = 'preload'; l.as = 'video'; l.href = TAKEOFF.mp4; document.head.appendChild(l); } });
}
const TAKEOFF = { mp4: '/video/takeoff.mp4', portrait: '/video/takeoff-portrait.mp4', webm: '/video/takeoff.webm', poster: '/video/takeoff.jpg', max: 9 };
let takeoffProbe: Promise<boolean> | null = null;
/** one HEAD request per page load; a missing file on a single-page host answers 200 text/html, so the type is checked */
export function takeoffAvailable(): Promise<boolean> {
  if (!takeoffProbe) {
    takeoffProbe = fetch(TAKEOFF.mp4, { method: 'HEAD' })
      .then((r) => r.ok && /^video\//i.test(r.headers.get('content-type') || ''))
      .catch(() => false);
  }
  return takeoffProbe;
}
let portraitProbe: Promise<boolean> | null = null;
/** phones held upright play the portrait cut of the clip when there is one */
function portraitClip(): Promise<boolean> {
  if (typeof window === 'undefined' || window.innerHeight < window.innerWidth * 1.15) return Promise.resolve(false);
  if (!portraitProbe) portraitProbe = fetch(TAKEOFF.portrait, { method: 'HEAD' }).then((r) => r.ok && /^video\//i.test(r.headers.get('content-type') || '')).catch(() => false);
  return portraitProbe;
}

/**
 * Full-screen take-off footage at the start of the flight, in step with the server clock: the clip's
 * position is always (server time − departure), so every screen shows the same frame and a late joiner
 * lands mid-clip (or, once it is over, straight in the 3D flight). Muted — the engine sound is the game's own.
 */
export function TakeoffVideo({ t0, label, skippable }: { t0: number; label?: string; skippable?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [mode, setMode] = useState<'wait' | 'play' | 'out' | 'off'>(() => (t0 && serverTime() - t0 < TAKEOFF.max * 1000 ? 'wait' : 'off'));
  const [seen, setSeen] = useState(false);   // a frame is on screen
  const [tall, setTall] = useState(false);   // play the portrait cut (phone held upright)
  useEffect(() => {
    if (mode !== 'wait') return;
    let alive = true;
    Promise.all([takeoffAvailable(), portraitClip()]).then(([ok, tall]) => { if (!alive) return; setTall(tall); setMode(ok && serverTime() - t0 < TAKEOFF.max * 1000 ? 'play' : 'off'); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (mode !== 'play') return;
    const v = ref.current; if (!v) return;
    const off = () => setMode((m) => (m === 'play' ? 'out' : m));
    const at = () => (serverTime() - t0) / 1000;
    const sync = () => {
      const d = v.duration; const want = at();
      if (!isFinite(d) || d <= 0) return;
      if (want >= Math.min(d, TAKEOFF.max) - 0.25) { off(); return; }
      if (Math.abs(v.currentTime - want) > 0.45) { try { v.currentTime = Math.max(0, want); } catch { /* not seekable yet */ } }
      if (v.paused) v.play().catch(off);   // autoplay refused → the 3D take-off
    };
    v.addEventListener('loadedmetadata', sync);
    const onFrame = () => setSeen(true);
    v.addEventListener('playing', onFrame);
    v.addEventListener('ended', off); v.addEventListener('error', off);
    const last = v.querySelector('source:last-of-type'); last?.addEventListener('error', off);
    if (v.readyState >= 1) sync();
    const tick = setInterval(sync, 700);
    // nothing on screen after 3 s (slow link, stalled decode): do not keep the room waiting
    const guard = setTimeout(() => { if (v.readyState < 2 || v.paused) off(); }, 3000);
    return () => { clearInterval(tick); clearTimeout(guard); v.removeEventListener('loadedmetadata', sync); v.removeEventListener('playing', onFrame); v.removeEventListener('ended', off); v.removeEventListener('error', off); last?.removeEventListener('error', off); };
  }, [mode]);
  useEffect(() => { if (mode === 'out') { const t = setTimeout(() => setMode('off'), 450); return () => clearTimeout(t); } }, [mode]);
  if (mode === 'off' || mode === 'wait') return null;
  return (
    <div className={`takeoff-video ${mode === 'out' ? 'out' : ''} ${seen ? 'on' : ''} ${tall ? 'tall' : ''}`} data-testid="takeoff-video">
      <video ref={ref} muted playsInline autoPlay preload="auto" poster={TAKEOFF.poster} disablePictureInPicture aria-label="An airliner taking off">
        <source src={tall ? TAKEOFF.portrait : TAKEOFF.mp4} type="video/mp4" />
        <source src={TAKEOFF.webm} type="video/webm" />
      </video>
      {label && <div className="tv-label"><span>✈ Take-off</span><b>{label}</b></div>}
      {skippable && <button className="tv-skip" onClick={() => setMode('out')}>Skip ▸</button>}
    </div>
  );
}

function FlightCanvas({ progress, campus }: { progress: () => number; campus?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stage: any = null; let raf = 0; let alive = true;
    import('../three/flight').then(({ FlightStage }) => {
      if (!alive || !ref.current) return;
      try { stage = new FlightStage(ref.current, campus); } catch { setFailed(true); return; }
      const f = () => { raf = requestAnimationFrame(f); stage.progress = progress(); };
      f();
    });
    return () => { alive = false; cancelAnimationFrame(raf); stage?.dispose(); };
  }, []);
  return failed ? <div className="flight-fallback" aria-hidden>✈</div> : <canvas ref={ref} className="flight-canvas" aria-label={`The plane taking off from ${opsOf(campus).airportCity} and flying to ${opsOf(campus).place}`} />;
}

/** A small route map: MAA → OMR → Siruseri, or CJB (Peelamedu) → Avinashi Road → India Land Tech Park, with the plane on it. */
function Route({ p, campus }: { p: number; campus?: string }) {
  const cbe = campus === 'coimbatore';
  const pts = cbe ? [[262, 60], [190, 84], [110, 118], [40, 150]] : [[30, 40], [120, 70], [210, 120], [262, 176]];
  const seg = (k: number) => {
    const n = pts.length - 1; const t = Math.max(0, Math.min(1, k)) * n; const i = Math.min(n - 1, Math.floor(t)); const f = t - i;
    return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
  };
  const [x, y] = seg(p);
  return (
    <svg className="route" viewBox="0 0 300 200" aria-hidden>
      <path d="M0 0 H300 V200 H0Z" fill="#14324a" />
      {cbe ? <path d="M0 200 L0 60 C 30 70, 22 110, 48 120 C 20 150, 60 170, 30 200Z" fill="#1f4d2a" opacity="0.9" /> : <path d="M190 0 C 230 60, 250 120, 300 160 V0Z" fill="#1d5f8c" opacity="0.8" />}
      {cbe && <path d="M280 0 C 290 60, 300 90, 300 120 V0Z" fill="#1d5f8c" opacity="0.8" />}
      <polyline points={pts.map((q) => q.join(',')).join(' ')} fill="none" stroke="#8fb3d1" strokeWidth="2" strokeDasharray="5 5" />
      <circle cx={pts[0][0]} cy={pts[0][1]} r="6" fill="#ffc23d" /><text x={cbe ? 198 : 40} y={cbe ? 48 : 34} fill="#fff" fontSize="12" fontWeight="700">{cbe ? 'CJB Coimbatore' : 'MAA Chennai'}</text>
      <circle cx={pts[3][0]} cy={pts[3][1]} r="7" fill="#2ee6ff" /><text x={cbe ? 22 : 178} y={cbe ? 172 : 194} fill="#fff" fontSize="12" fontWeight="700">{cbe ? 'India Land · Tower D' : 'Hexaware Siruseri'}</text>
      <text x={cbe ? 118 : 128} y={cbe ? 98 : 100} fill="#8fb3d1" fontSize="10">{opsOf(campus).route}</text>
      {cbe && <text x="8" y="80" fill="#9fd29a" fontSize="9">Western Ghats</text>}
      <text x={x} y={y + 5} fontSize="16" textAnchor="middle" transform={`rotate(${cbe ? 200 : 35} ${x} ${y})`}>✈</text>
    </svg>
  );
}

function Barcode({ seed }: { seed: string }) {
  const bars = useMemo(() => {
    let h = 0; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return Array.from({ length: 46 }, (_, i) => { h = (h * 1103515245 + 12345) >>> 0; return { x: i * 4.2, w: 1 + (h % 3) }; });
  }, [seed]);
  return <svg className="bp-bar" viewBox="0 0 196 40" aria-hidden>{bars.map((b, i) => <rect key={i} x={b.x} y="0" width={b.w} height="40" fill="#111" />)}</svg>;
}

export function BoardingPass({ s }: { s: any }) {
  const pre = !!s.online && !s.online.started && !s.online.auto;   // online (one-wave start): the map is assigned at the start
  const map = s.arena.number || 1;
  const role = s.me.role as Role | null;
  const boarding = s.arena.phase === 'boarding';
  return (
    <div className="bpass" aria-label="Boarding pass">
      <div className="bp-head">
        <span className="bp-air">✈ Hexaware Air</span>
        <span className="bp-class">BOARDING PASS</span>
      </div>
      <div className="bp-photo"><SquadPicture team={s.team} v={s.photo?.has ? s.photo.v : 0} /><span>SQUAD {String(s.team.number).padStart(2, '0')} · {s.team.name}</span></div>
      <div className="bp-route">
        <div><b>{opsOf(s.campus).airportCode}</b><small>{opsOf(s.campus).airportCity}</small></div>
        <span className="bp-plane" aria-hidden>✈</span>
        <div><b>{opsOf(s.campus).code}</b><small>{opsOf(s.campus).short}</small></div>
      </div>
      <div className="bp-grid">
        <div><small>Passenger</small><b>{s.me.name}</b></div>
        <div><small>Flight</small><b className="mono">{pre ? 'TBA' : `HX 26${map}`}</b></div>
        <div><small>Squad</small><b>{s.team.number}</b></div>
        <div><small>Seat</small><b className="mono">{s.me.seat || `${String(s.team.number).padStart(2, '0')}A`}</b></div>
        <div><small>Gate</small><b>{pre ? 'At start' : map}</b></div>
        <div><small>Boarding</small><b className={boarding ? 'now' : ''}>{boarding ? 'NOW' : 'Soon'}</b></div>
      </div>
      <div className="bp-role">
        <small>Role</small>
        {role ? <b style={{ color: ROLES[role].color }}>{ROLES[role].icon} {ROLES[role].name}</b> : <b className="muted">Pick it on board</b>}
      </div>
      <div className="bp-tear" aria-hidden />
      <div className="bp-foot"><Barcode seed={`${s.team.id}${s.me.name}`} /><span className="mono">{String(s.team.number).padStart(2, '0')}·{(s.me.seat || 'A').slice(-1)}·HX26{map}</span></div>
    </div>
  );
}

/** Phones: the boarding beat at the top of the gate screen (this squad's colour first among the squads waiting). */
export function GateBeat({ s }: { s: any }) {
  const colors = useMemo(() => {
    const mine = s.team?.number || 1;
    const rest = (s.squads || []).map((q: any) => q.number).filter((n: number) => n && n !== mine);
    return [mine, ...(rest.length ? rest : [mine + 1, mine + 2, mine + 3])].slice(0, 8).map(squadHex);
  }, [s.team?.number, (s.squads || []).length]);
  return <BoardingBeat s={s} colors={colors} />;
}

export function Lounge({ s }: { s: any }) {
  const boarding = s.arena.phase === 'boarding';
  return (
    <div className="lounge">
      <div className={`gate-sign ${boarding ? 'go' : ''}`}>
        <span>{s.online && !s.online.started && !s.online.auto ? 'Lobby' : `Gate ${s.arena.number || 1}`}</span>
        <b>{boarding ? 'Now boarding — take-off in seconds'
          : s.online?.fill ? (s.online.fill.deadline && secondsLeft(s.online.fill.deadline) > 0
            ? <>Map {s.online.fill.map} takes off in <Countdown to={s.online.fill.deadline} /> · {s.online.fill.squads}/{s.online.fill.size} squads</>
            : `Map ${s.online.fill.map} is filling · ${s.online.fill.squads}/${s.online.fill.size} squads — takes off when full, or a few minutes after 4 players are here`)
          : s.online && !s.online.started ? 'Waiting for the host to start' : 'Waiting for boarding'}</b>
      </div>
      <BoardingPass s={s} />
      <div className="panel">
        <div className="panel-title">Your squad on this flight</div>
        <div className="col" style={{ gap: 6 }}>
          {(s.roster || []).map((p: any, i: number) => (
            <div key={i} className="row between" style={{ fontSize: 15 }}>
              <span>{p.me ? <b>{p.name} (you)</b> : p.name}</span>
              <span className={`chip ${p.online ? 'good' : ''}`}>{p.online ? 'checked in' : 'away'}</span>
            </div>
          ))}
          {(s.roster || []).length < 4 && <span className="muted" style={{ fontSize: 13 }}>{4 - (s.roster || []).length} seat{4 - (s.roster || []).length > 1 ? 's' : ''} still empty — {s.online ? 'share your squad code' : 'teammates check in with the same map number and PIN'}.</span>}
        </div>
      </div>
    </div>
  );
}

export function Cabin({ s }: { s: any }) {
  useNow(500);
  const { t0, t1 } = flightTimes(s);
  const prog = () => Math.max(0, Math.min(1, (serverTime() - t0) / Math.max(1, t1 - t0)));
  const p = prog();
  const left = Math.max(0, Math.ceil((t1 - serverTime()) / 1000));
  const O = opsOf(s.campus);
  const phase = p < 0.1 ? 'Take-off roll' : p < 0.13 ? 'Rotate' : p < 0.19 ? 'Airborne · gear up' : p < 0.32 ? O.climb : p < 0.8 ? O.cruise : O.approach;
  const role = s.me.role as Role | null;
  return (
    <div className="cabin">
      {s.arena.phase === 'shuttle' && <TakeoffVideo t0={t0} label={`HX 26${s.arena.number || 1} · ${O.airportCode} → ${O.code}`} skippable />}
      <FlightCanvas progress={prog} campus={s.campus} />
      <div className="cabin-hud">
        <div className="ch-top"><span className="mono">HX 26{s.arena.number || 1}</span><b>{phase}</b><span className="mono">ETA {left}s</span></div>
        <Route p={p} campus={s.campus} />
        {role ? (
          <div className="role-card" style={{ borderColor: ROLES[role].color }}>
            <small>Your role</small>
            <b style={{ color: ROLES[role].color }}>{ROLES[role].icon} {ROLES[role].name}</b>
            <p>{ROLES[role].blurb}</p>
            <span className="muted">Captain: <b>{s.roles?.captain || '—'}</b></span>
          </div>
        ) : <div className="role-card"><small>Pick your role below ↓ before the jump</small></div>}
      </div>
    </div>
  );
}

export function Approach({ s }: { s: any }) {
  useNow(250);
  const left = Math.max(0, Math.ceil((new Date(s.arena.roles_deadline).getTime() - serverTime()) / 1000));
  const role = s.me.role as Role | null;
  return (
    <div className="cabin approach">
      <FlightCanvas progress={() => 0.96} campus={s.campus} />
      <div className="cabin-hud">
        <div className="ch-top"><span className="mono">HX 26{s.arena.number || 1}</span><b>Over Hexaware · rear door opening</b><span className="mono">{left}s</span></div>
        {role && (
          <div className="role-card" style={{ borderColor: ROLES[role].color }}>
            <small>You are the</small>
            <b style={{ color: ROLES[role].color }}>{ROLES[role].icon} {ROLES[role].name}</b>
            <p>{role === 'captain' ? 'When the plane is over campus, press JUMP. Steer the fall with the joystick — the parachute opens by itself. If you do not jump, the squad is pushed out at the end of the run.' : 'Your captain jumps and steers the squad down. Shout where to land!'}</p>
          </div>
        )}
        <div className="jump-light" aria-hidden><i /><span>Get ready to jump</span></div>
      </div>
    </div>
  );
}

/** Projector: the whole map's flight */
export function FlightScreen({ s }: { s: any }) {
  useNow(500);
  const { t0, t1 } = flightTimes(s);
  const prog = () => Math.max(0, Math.min(1, (serverTime() - t0) / Math.max(1, t1 - t0)));
  const p = prog();
  const O = opsOf(s.campus);
  const phase = s.arena.phase === 'roles' ? `Over ${O.short} — doors opening` : p < 0.1 ? 'Take-off roll' : p < 0.13 ? 'Rotate' : p < 0.19 ? 'Airborne · gear up' : p < 0.32 ? O.climb : p < 0.8 ? O.cruise : O.approach;
  const seated = (s.squads || []).filter((q: any) => q.ready);
  return (
    <div className="flight-screen">
      {s.arena.phase === 'shuttle' && <TakeoffVideo t0={t0} label={`HX 26${s.arena.number || 1} · ${O.airportCode} → ${O.code}`} />}
      <FlightCanvas progress={s.arena.phase === 'roles' ? () => 0.96 : prog} campus={s.campus} />
      <div className="fs-hud">
        <div className="fs-title"><span className="mono">HX 26{s.arena.number || 1} · {O.airportCode} → {O.code}</span><b>{phase}</b></div>
        <div className="fs-squads">{seated.map((q: any) => <span key={q.number}>#{q.number} {q.name}</span>)}</div>
      </div>
    </div>
  );
}

/** Projector: the gate — the squads on the apron and the captain boarding, for the few seconds before take-off */
export function GateScreen({ s }: { s: any }) {
  const squads = (s.squads || []).filter((q: any) => q.ready !== false);
  const colors = useMemo(() => squads.map((q: any) => squadHex(q.number)), [squads.length]);
  return (
    <div className="gate-screen board">
      <BoardingBeat s={s} colors={colors} />
      <div className="gs-hud">
        <div className="gs-top">
          <span className="mono">{opsOf(s.campus).airport} · Gate {s.arena.number || 1} · {s.arena.name}</span>
          <b>Now boarding</b>
          <span className="mono">Flight HX 26{s.arena.number || 1} to {opsOf(s.campus).place}</span>
        </div>
        <div className="fs-squads">
          <span className="gs-count">{squads.length} squad{squads.length === 1 ? '' : 's'} at the gate</span>
          {squads.map((q: any) => <span key={q.number} style={{ borderColor: squadHex(q.number) }}>#{q.number} {q.name}</span>)}
        </div>
      </div>
    </div>
  );
}
