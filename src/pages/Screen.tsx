import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArenaFive, TowerDTransition } from '../components/ArenaFive';
import { opsOf } from '../lib/campus';
import { useParams } from 'react-router-dom';
import { friendly, rpc } from '../lib/api';
import { useLive } from '../lib/live';
import { msUntil, progress, secondsLeft, serverTime, useNow, fmtClock } from '../lib/time';
import { zoneNow } from '../lib/zone';
import { useShots } from '../lib/motion';
import type { WorldScene } from '../three/world';
import { feedText, FINALE_STAGES, KIND_LABEL, MapData, useMapData, ZONE_TEXT } from '../lib/game';
import { sfx, unlockAudio, audioReady } from '../lib/sound';
import CampusMap from '../components/CampusMap';
import { lazy, Suspense, useState as useStateR } from 'react';
const World3D = lazy(() => import('../three/World3D'));
import { FlightScreen, GateScreen } from '../components/Flight';
import { PhaseBanner } from '../components/Phase';
import { Countdown, FeedList, HostOverlays, Loading, QR, ThreatMeter } from '../components/ui';
import { SquadPicture } from '../components/Photoshoot';

export default function Screen() {
  const { token } = useParams();
  const [campus, setCampus] = useState<string | null>(null);
  const map = useMapData(0, campus);
  const fetcher = useCallback(() => rpc('spectator_state', { p_token: token }), [token]);
  const [topics, setTopics] = useState<string[]>([]);
  const live = useLive<any>(fetcher, {
    topics, pollMs: 3000, pollFastMs: 2000,
    deadlines: (s) => [s?.arena?.shuttle_arrive_at, s?.arena?.roles_deadline, s?.arena?.zone_next_at, s?.sync?.deadline],
  });
  useEffect(() => { const c = (live.data as any)?.campus; if (c && c !== campus) setCampus(c); }, [(live.data as any)?.campus]);
  const s = live.data;
  const [armed, setArmed] = useState(audioReady());
  useEffect(() => { if (s?.arena?.id && topics[0] !== `arena-${s.arena.id}`) setTopics([`arena-${s.arena.id}`]); }, [s?.arena?.id]);
  useScreenSounds(s);
  const [alert, setAlert] = useState<{ text: string; tone: string } | null>(null);
  useFeedAlerts(s, map, setAlert);

  if (live.error && !s) return <Loading text={friendly(live.error)} />;
  if (!s || !map) return <Loading text="Linking projector…" />;
  const phase = s.arena.phase;

  return (
    <div style={{ position: 'fixed', inset: 0 }} onClick={() => { unlockAudio(); setArmed(true); }}>
      <HostOverlays overlay={s.arena.overlay} paused={s.arena.paused} />
      {!armed && (
        <button className="btn ghost sm" style={{ position: 'fixed', right: 12, bottom: 12, zIndex: 99 }}
          onClick={() => { unlockAudio(); setArmed(true); document.documentElement.requestFullscreen?.().catch(() => {}); sfx.gate(); }}>
          🔊 Enable sound & fullscreen
        </button>
      )}
      {alert && <div className={`broadcast ${alert.tone === 'good' ? 'info' : ''}`} style={{ fontSize: 26, padding: 18 }}>{alert.text}</div>}
      <StoryFlash lock={s.arena?.overlay?.lock || []} />
      {phase === 'lobby' && <LobbyScreen s={s} />}
      {phase === 'boarding' && <GateScreen s={s} />}
      {(phase === 'shuttle' || (phase === 'roles' && s.arena.overlay?.flight)) && <FlightScreen s={s} />}
      {phase === 'roles' && !s.arena.overlay?.flight && <RolesScreen s={s} />}
      {phase === 'play' && <PlayScreen s={s} map={map} />}
      {phase === 'finale' && <FinaleScreen s={s} map={map} />}
      {(phase === 'results' || phase === 'ended') && <ResultsScreen s={s} />}
    </div>
  );
}

function useScreenSounds(s: any) {
  const prev = useRef<any>(null);
  useEffect(() => {
    const p = prev.current; prev.current = s;
    if (!s || !p) return;
    if (p.arena.phase !== s.arena.phase) {
      if (s.arena.phase === 'shuttle') sfx.shuttle();
      if (s.arena.phase === 'roles') sfx.gate();
      if (s.arena.phase === 'play') sfx.reveal();
      if (s.arena.phase === 'finale') sfx.reveal();
    }
    if (s.arena.zone_next_at && s.arena.zone_next_at !== p.arena.zone_next_at) sfx.zone();
    if (s.arena.zone_stage > p.arena.zone_stage) sfx.damage();
    if ((s.airdrops?.length || 0) > (p.airdrops?.length || 0)) sfx.airdrop();
    if ((s.battles?.length || 0) > (p.battles?.length || 0)) sfx.weapon();
    if (s.sync && s.sync.deadline !== p.sync?.deadline) sfx.go();
    if (s.sync && p.sync && s.sync.solved > p.sync.solved) sfx.success();
  }, [s]);
}

function useFeedAlerts(s: any, map: MapData | null, set: (a: any) => void) {
  const seen = useRef<number>(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!s?.feed?.length) return;
    const newest = s.feed[0].id;
    if (seen.current === 0) { seen.current = newest; return; }
    const fresh = s.feed.filter((f: any) => f.id > seen.current).reverse();
    seen.current = Math.max(seen.current, newest);
    const big = fresh.map((f: any) => ({ f, t: feedText(f.type, f.payload, map) }))
      .filter((x: any) => x.t && ['battle.started', 'airdrop.spawned', 'zone.warning', 'zone.collapsed', 'alliance.betrayed', 'airdrop.claimed', 'final.started'].includes(x.f.type));
    if (big.length) {
      set(big.at(-1).t);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => set(null), 4500);
    }
  }, [s?.feed?.[0]?.id]);
}

function Head({ s, right }: { s: any; right?: React.ReactNode }) {
  return (
    <div className="screen-head">
      <div className="row" style={{ gap: 18 }}>
        <div className="brand" style={{ fontSize: 0 }}><span className="l2" style={{ fontSize: 34 }}>Battlegrounds</span></div>
        <div className="col" style={{ gap: 2 }}>
          <span className="up" style={{ color: 'var(--orange)', fontSize: 16 }}>{opsOf(s.campus).op} · {s.arena.name}</span>
          <span className="tagline" style={{ fontSize: 12 }}>Drop. Decode. Dominate.</span>
        </div>
      </div>
      {right}
    </div>
  );
}

const photoOf = (s: any, n: number) => (s.photos || []).find((p: any) => p.number === n);

function LobbyScreen({ s }: { s: any }) {
  const url = `${window.location.origin}/join?e=${s.event.code}`;
  const ready = s.squads.filter((x: any) => x.ready).length;
  return (
    <div className="screen" style={{ gridTemplateColumns: '1fr 1fr' }}>
      <Head s={s} />
      <div className="col" style={{ justifyContent: 'center', gap: 24 }}>
        <div className="brand"><span className="l1" style={{ fontSize: 26 }}>Hexaware</span><span className="l2" style={{ fontSize: 'clamp(50px,7vw,120px)' }}>Battlegrounds</span><span className="l3" style={{ fontSize: 'clamp(26px,3vw,48px)' }}>{opsOf(s.campus).op}</span></div>
        <div className="tagline" style={{ fontSize: 22 }}>Drop. Decode. Dominate.</div>
        <div className="row" style={{ gap: 24, alignItems: 'center' }}>
          <QR value={url} size={240} />
          <div className="col" style={{ gap: 8 }}>
            <span className="up muted">Scan to join</span>
            <span className="mono" style={{ fontSize: 22 }}>{url.replace(/^https?:\/\//, '')}</span>
            <span className="up muted">Event code</span>
            <span className="mega" style={{ fontSize: 56, color: 'var(--cyan)' }}>{s.event.code}</span>
          </div>
        </div>
      </div>
      <div className="col" style={{ minHeight: 0 }}>
        <div className="row between"><span className="up" style={{ fontSize: 20 }}>Squads</span><span className="chip good" style={{ fontSize: 16 }}>{ready}/{s.squads.length} ready</span></div>
        <div className="squad-grid" style={{ overflow: 'auto' }}>
          {s.squads.map((q: any) => (
            <div key={q.number} className={`squad-tile ${q.ready ? 'ready' : ''}`}>
              <SquadPicture team={{ id: photoOf(s, q.number)?.id, number: q.number, name: q.name }} v={photoOf(s, q.number)?.v || 0} className="tile-pic" />
              <div className="row between"><b className="up" style={{ fontSize: 22 }}>#{q.number}</b><span className={`chip ${q.ready ? 'good' : ''}`}>{q.players}/4</span></div>
              <div className="muted" style={{ fontSize: 13 }}>{q.name}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function RolesScreen({ s }: { s: any }) {
  useNow(200);
  return (
    <div className="screen-full">
      <div className="up" style={{ fontSize: 28, color: 'var(--orange)' }}>Gate 1 · Identity check</div>
      <div className="mega">Claim your roles</div>
      <div className={`huge-timer ${secondsLeft(s.arena.roles_deadline) <= 5 ? 'glitch' : ''}`}>{secondsLeft(s.arena.roles_deadline)}</div>
      <div className="row" style={{ gap: 30, fontSize: 26 }}>
        <span style={{ color: 'var(--gold)' }}>★ Captain</span><span style={{ color: 'var(--cyan)' }}>◉ Scout</span>
        <span style={{ color: 'var(--violet)' }}>⌬ Decoder</span><span style={{ color: 'var(--green)' }}>◈ Intel Officer</span>
      </div>
    </div>
  );
}

// Projector battlefield: 3D campus (orbiting camera) with a 2D tactical fallback/toggle.
function ProjectorWorld({ s, map, zoneWarn }: { s: any; map: MapData; zoneWarn: boolean }) {
  const [view, setView] = useStateR<'3d' | '2d'>(() => (typeof document !== 'undefined' && !!document.createElement('canvas').getContext('webgl') ? '3d' : '2d'));
  const zoneRaw = s.arena.overlay?.zone; const red = s.arena.overlay?.red || null;
  useNow(500);
  const zn = zoneNow(zoneRaw, serverTime());
  const zone = zoneRaw ? { ...zoneRaw, cur: zn.cur, next: zn.next } : zoneRaw;
  const squads = s.squads.filter((q: any) => q.ready);
  // gunfire on the big screen: the same broadcast the phones send
  const scene = useRef<WorldScene | null>(null);
  useShots(s.arena.id, (sh) => scene.current?.shot(sh.a, sh.b, sh.hit));
  const [caption, setCaption] = useStateR('');
  useEffect(() => { const t = setInterval(() => setCaption(scene.current?.shotLabel || ''), 400); return () => clearInterval(t); }, []);
  const state = {
    squads: squads.filter((q: any) => q.pos).map((q: any) => ({ key: String(q.number), number: q.number, x: q.pos[0], y: q.pos[1], ally: false, inBattle: q.in_battle, down: q.state === 'recovery', label: `SQ ${q.number}`,
      vx: q.vel?.[0] || 0, vy: q.vel?.[1] || 0, at: new Date(s.server_now).getTime(), level: q.level || 0, bldg: q.bldg,
      foot: (q.vehicle && q.vehicle !== 'in') || q.parachute, buggy: q.buggy || null, chute: !!q.parachute, hidden: !!q.in_plane,
      landAt: q.parachute && q.land_at ? new Date(q.land_at).getTime() : undefined, jumpAt: q.jump_at ? new Date(q.jump_at).getTime() : undefined })),
    plane: s.arena.phase === 'play' ? s.arena.overlay?.plane || null : null,
    pickups: s.pickups || [], lock: s.arena.overlay?.lock || [],
    zone, red, airdrops: (s.airdrops || []).map((a: any, i: number) => ({ key: `${a.location}-${i}`, location: a.location, tier: a.tier })),
    battles: (s.battles || []).filter((b: any) => b.x != null).map((b: any) => ({ key: `${b.attacker}-${b.defender}`, x: b.x, y: b.y })),
    locRadius: s.arena.overlay?.world?.loc_radius,
  };
  return (
    <div style={{ position: 'relative', height: '100%', minHeight: 0, borderRadius: 12, overflow: 'hidden' }}>
      {view === '3d'
        ? <Suspense fallback={<div className="world-loading">Loading 3D campus…</div>}><World3D map={map} state={state} mode="orbit" sceneRef={scene} /></Suspense>
        : <CampusMap map={map} zoneStage={s.arena.zone_stage} zoneWarning={zoneWarn} interactive={false} height="100%" bigLabels zone={zone} red={red}
            squads={squads} airdrops={s.airdrops} battles={s.battles} />}
      {view === '3d' && caption && <div className="cine-caption" key={caption}><i />{caption}</div>}
      <button className="btn xs ghost" style={{ position: 'absolute', right: 10, bottom: 10 }} onClick={() => setView((v) => (v === '3d' ? '2d' : '3d'))}>{view === '3d' ? '2D tactical' : '3D view'}</button>
    </div>
  );
}

function PlayScreen({ s, map }: { s: any; map: MapData }) {
  const zoneWarn = !!s.arena.zone_next_at && msUntil(s.arena.zone_next_at) > 0;
  const board = [...s.squads].filter((q: any) => q.ready).sort((a: any, b: any) => a.number - b.number);
  // cinematic: the 3D campus fills the projector; the director camera cuts between live shots
  const [cine, setCine] = useState(() => localStorage.getItem('hb_cine') !== '0');
  const toggle = () => setCine((c) => { localStorage.setItem('hb_cine', c ? '0' : '1'); return !c; });
  const latest = s.feed?.[0] ? feedText(s.feed[0].type, s.feed[0].payload, map) : null;
  if (cine) return (
    <div className="cine-screen">
      <ProjectorWorld s={s} map={map} zoneWarn={zoneWarn} />
      <div className="cine-top">
        <div className="cine-brand"><b>{opsOf(s.campus).op}</b><span>{s.arena.name} · {board.length} squads in the fight</span></div>
        <span className={`chip ${zoneWarn ? 'bad' : 'warn'}`} style={{ fontSize: 20, padding: '8px 16px' }}>☢ Zone {s.arena.zone_stage}{zoneWarn && <> · collapse in <Countdown to={s.arena.zone_next_at} /></>}</span>
      </div>
      <div className="cine-side"><PhaseBanner overlay={s.arena.overlay} /></div>
      {latest && <div className="cine-ticker" key={s.feed[0].id}>{typeof latest === 'string' ? latest : latest.text}</div>}
      <button className="btn xs ghost cine-toggle" onClick={toggle}>Panels</button>
    </div>
  );
  return (
    <div className="screen">
      <Head s={s} right={<div className="row" style={{ gap: 10 }}>
        <span className={`chip ${zoneWarn ? 'bad' : 'warn'}`} style={{ fontSize: 18, padding: '8px 14px' }}>☢ Zone {s.arena.zone_stage}{zoneWarn && <> · collapse in <Countdown to={s.arena.zone_next_at} /></>}</span>
      </div>} />
      <div className="screen-main">
        <ProjectorWorld s={s} map={map} zoneWarn={zoneWarn} />
        <button className="btn xs ghost" style={{ position: 'absolute', left: 10, bottom: 10 }} onClick={toggle}>🎬 Cinematic</button>

      </div>
      <div className="screen-side">
        <PhaseBanner overlay={s.arena.overlay} />
        <div className="panel" style={{ padding: '10px 14px' }}>
          <span className="up" style={{ fontSize: 13 }}>☢ {ZONE_TEXT[s.arena.zone_stage]}</span>
          <div style={{ marginTop: 8 }}><ThreatMeter lock={s.arena.overlay?.lock || []} /></div>
        </div>
        <div className="panel" style={{ minHeight: 0, flex: '1 1 50%', overflow: 'hidden' }}>
          <div className="panel-title">Squads in the fight</div>
          <div className="squad-chips">
            {board.map((q: any) => (
              <span key={q.number} className={`sq-chip ${q.state === 'recovery' ? 'down' : ''} ${q.in_battle ? 'fight' : ''}`}>
                <b>{q.number}</b>{q.state === 'recovery' ? ' ✚' : q.in_battle ? ' ⚔' : ''}
              </span>
            ))}
          </div>
          <div className="muted" style={{ fontSize: 13, marginTop: 10 }}>Scores stay secret until the end — only the winner is revealed.</div>
        </div>
        <div className="panel" style={{ flex: '1 1 40%', minHeight: 0, overflow: 'hidden' }}>
          <div className="panel-title">Live feed</div>
          <FeedList feed={s.feed} map={map} limit={8} big />
        </div>
      </div>
    </div>
  );
}

function FinaleScreen({ s, map }: { s: any; map: MapData }) {
  useNow(250);
  const stage = s.arena.finale_stage || 'A';
  // Coimbatore: the squads ride the lift to Floor 5 of Tower D and the finale plays in the Hexaware Arena backdrop
  const cbe = s.campus === 'coimbatore';
  const [lift, setLift] = useState(cbe);
  if (stage === 'D' && s.recap) return <FinalLockdown s={s} />;
  const st = FINALE_STAGES[stage];
  const body = (
    <div className="screen-full" style={{ justifyContent: 'flex-start', paddingTop: '4vh', background: cbe ? 'transparent' : undefined }}>
      <div className="up" style={{ color: 'var(--orange)', fontSize: 24 }}>Final battleground · {opsOf(s.campus).final}</div>
      <div className="mega">Stage {stage}: {st?.name}</div>
      <div className="muted" style={{ fontSize: 22 }}>{st?.text}</div>
      {s.sync ? (
        <>
          <div className="up" style={{ fontSize: 22, marginTop: 10 }}>{KIND_LABEL[s.sync.kind]} · “{s.sync.title}”</div>
          <div className={`huge-timer ${secondsLeft(s.sync.deadline) <= 10 ? 'glitch' : ''}`} style={{ color: secondsLeft(s.sync.deadline) <= 10 ? 'var(--red)' : undefined }}>{fmtClock(secondsLeft(s.sync.deadline))}</div>
          <div className="up" style={{ fontSize: 20 }}>{s.sync.solved} / {s.sync.total} squads cracked it</div>
          <div className="row wrap" style={{ width: '90vw', justifyContent: 'center', gap: 12 }}>
            {s.squads.filter((q: any) => q.ready).map((q: any) => (
              <div key={q.number} className={`squad-tile ${q.sync_solved ? 'solved' : ''}`} style={{ width: 170 }}>
                <b className="up" style={{ fontSize: 26 }}>#{q.number}</b>
                <div style={{ fontSize: 15 }}>{q.sync_solved ? '✔ CRACKED' : '… decoding'}</div>
              </div>
            ))}
          </div>
        </>
      ) : cbe ? (
        <div className="a5-grid">
          {s.squads.filter((q: any) => q.ready).map((q: any) => <div key={q.number} className="squad-tile"><b className="up" style={{ fontSize: 24 }}>#{q.number}</b><div style={{ fontSize: 14 }}>{q.name}</div></div>)}
        </div>
      ) : (
        <div style={{ width: '70vw', height: '55vh', marginTop: 10 }}>
          <CampusMap map={map} zoneStage={5} interactive={false} height="100%" squads={s.squads.filter((q: any) => q.ready)} bigLabels />
        </div>
      )}
      {!cbe && <div style={{ position: 'fixed', right: 16, bottom: 16, width: 380 }} className="panel"><ThreatMeter lock={s.arena.overlay?.lock || []} /></div>}
    </div>
  );
  if (!cbe) return body;
  const board = [...(s.leaderboard || s.squads || [])].sort((a: any, b: any) => (b.points ?? 0) - (a.points ?? 0));
  return <><ArenaFive squads={board.map((q: any) => ({ number: q.number, name: q.name, points: q.points }))}>{lift ? null : body}</ArenaFive>{lift && <TowerDTransition onDone={() => setLift(false)} />}</>;
}

function FinalLockdown({ s }: { s: any }) {
  const r = s.recap;
  const [step, setStep] = useState(0);
  useEffect(() => {
    sfx.siren();
    const ids = [1, 2, 3].map((n) => setTimeout(() => { setStep(n); sfx.slam(); }, n * 2400));
    return () => ids.forEach(clearTimeout);
  }, []);
  return (
    <div className="screen-full" style={{ background: 'radial-gradient(circle, rgba(70,0,12,0.65), #000)' }}>
      <div className="up glitch" style={{ fontSize: 26, color: 'var(--red)' }}>🚨 Campus lockdown 🚨</div>
      {step >= 1 && <div className="mega" style={{ color: 'var(--red)' }}>Every door on campus just shut</div>}
      {step >= 2 && <div style={{ fontSize: 'clamp(18px,2.2vw,32px)', maxWidth: '70vw' }}>Only {opsOf(s.campus).finalBuilding} is still open. {s.campus === 'coimbatore' ? 'The Hexaware Arena on Floor 5' : 'Training Room 14, on its top floor,'} is the last room standing.</div>}
      {step >= 3 && (
        <div className="row wrap" style={{ gap: 14, justifyContent: 'center', fontSize: 22 }}>
          <span className="chip bad" style={{ fontSize: 20, padding: '10px 16px' }}>{r.sealed} areas sealed</span>
          <span className="chip bad" style={{ fontSize: 20, padding: '10px 16px' }}>{r.caught} times caught inside</span>
          <span className="chip gold" style={{ fontSize: 20, padding: '10px 16px' }}>{r.vaults} vaults cracked</span>
          <span className="chip good" style={{ fontSize: 20, padding: '10px 16px' }}>{r.loot} supplies picked up</span>
          <span className="chip" style={{ fontSize: 20, padding: '10px 16px' }}>{r.battles} duels</span>
        </div>
      )}
    </div>
  );
}

function ResultsScreen({ s }: { s: any }) {
  const grand = s.event.grand_revealed && s.grand;
  const list = grand ? s.grand : s.results;
  const [step, setStep] = useState(0);
  const key = grand ? 'grand' : s.results ? 'arena' : 'none';
  useEffect(() => {
    if (!list) return;
    setStep(0);
    const seq = [[1, 1000], [2, 2000], [3, 3000], [4, 5500], [5, 8500], [6, 11500]];
    const ids = seq.map(([n, t]) => setTimeout(() => {
      setStep(n);
      if (n <= 3) sfx.tick();
      if (n === 4 || n === 5) sfx.success();
      if (n === 6) sfx.reveal();
    }, t));
    return () => ids.forEach(clearTimeout);
  }, [key]);

  if (!list) {
    return (
      <div className="screen-full">
        <div className="up muted" style={{ fontSize: 26 }}>{s.arena.name}</div>
        <div className="mega">Results sealed</div>
        <div className="tagline" style={{ fontSize: 20 }}>The champion will be revealed by the host</div>
      </div>
    );
  }
  const first = list[0];
  const tie = first?.tie;
  return (
    <div className="screen-full">
      {step >= 4 && first && <div className="celebrate" aria-hidden><div className="celebrate-rays" /></div>}
      {step >= 6 && <Confetti />}
      <div className="up" style={{ fontSize: 26, color: 'var(--orange)' }}>{grand ? 'Grand champion · all maps' : `${s.arena.name} champion`}</div>
      {step >= 1 && step <= 3 && <div className="huge-timer">{4 - step}</div>}
      {step >= 4 && first && (
        <div className="win-reveal">
          {step >= 5 && <SquadPicture team={{ id: photoOf(s, first.number)?.id, number: first.number, name: first.name }} v={photoOf(s, first.number)?.v || 0} className="win-photo" />}
          <div className="win-trophy big" aria-hidden>🏆</div>
          {step >= 5 && <b className="mega gold" style={{ fontSize: 'clamp(44px,7vw,120px)' }}>Squad {first.number}</b>}
          {step >= 6 && <span style={{ fontSize: 'clamp(20px,2.4vw,36px)' }}>{first.name}{grand ? ` · Map ${first.arena}` : ''}</span>}
        </div>
      )}
      {step >= 6 && (tie
        ? <div className="mega" style={{ color: 'var(--orange)', fontSize: 'clamp(30px,5vw,80px)' }}>Tie at the top — tiebreaker challenge!</div>
        : <div className="mega gold glitch" style={{ fontSize: 'clamp(36px,6.5vw,120px)' }}>{opsOf(s.campus).champions}</div>)}
      {step >= 6 && (s.members?.[String(first?.number)] || []).length > 0 && <div className="win-members">{s.members[String(first.number)].map((m: string) => <span key={m}>{m}</span>)}</div>}
      {step >= 6 && <div className="tagline" style={{ fontSize: 'clamp(18px,2vw,30px)', marginTop: 12 }}>Welcome to Hexaware!!! You can expect many more like this!!</div>}
      {step >= 6 && !grand && <SquadWall s={s} />}
    </div>
  );
}

/** after the champion: every squad that played, with its photo (or emblem) and its players — no ranking */
function SquadWall({ s }: { s: any }) {
  const squads = (s.squads || []).filter((q: any) => q.ready !== false).sort((a: any, b: any) => a.number - b.number);
  if (!squads.length) return null;
  return (
    <div className="squad-wall" aria-label="Every squad that played">
      <div className="up" style={{ fontSize: 18, color: 'var(--cyan)', letterSpacing: '0.2em' }}>Every squad of {s.arena.name}</div>
      <div className="sw-track">
        {[...squads, ...squads].map((q: any, i: number) => (
          <figure key={i} className="sw-card">
            <SquadPicture team={{ id: photoOf(s, q.number)?.id, number: q.number, name: q.name }} v={photoOf(s, q.number)?.v || 0} />
            <figcaption><b>Squad {q.number} · {q.name}</b><span>{(s.members?.[String(q.number)] || []).join(' · ')}</span></figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

function Confetti() {
  const pieces = useMemo(() => Array.from({ length: 90 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 3, dur: 3 + Math.random() * 3,
    color: ['#ffc23d', '#3ef0ff', '#ff8a3d', '#5dff9e', '#b07cff', '#ff4d5e'][i % 6],
  })), []);
  return <div className="confetti" aria-hidden>{pieces.map((p, i) => <i key={i} style={{ left: `${p.left}%`, background: p.color, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s` }} />)}</div>;
}

// Big alarm on the projector whenever a building or floor starts its lockdown countdown.
function StoryFlash({ lock }: { lock: any[] }) {
  const [show, setShow] = useState<any>(null);
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (seen.current === null) { seen.current = new Set((lock || []).map((l) => l.id)); return; }
    const fresh = (lock || []).find((l) => !l.sealed && !seen.current!.has(l.id));
    for (const l of lock || []) seen.current.add(l.id);
    if (fresh) {
      setShow(fresh); sfx.siren();
      const t = setTimeout(() => setShow(null), 7000);
      return () => clearTimeout(t);
    }
  }, [(lock || []).map((l) => l.id).join()]);
  useNow(250);
  if (!show) return null;
  return (
    <div className="modal-bg" style={{ zIndex: 88, background: 'rgba(40,0,6,0.86)' }} onClick={() => setShow(null)}>
      <div className="col center" style={{ maxWidth: '75vw', gap: 18 }}>
        <div className="up glitch" style={{ fontSize: 28, color: 'var(--red)' }}>🚨 Lockdown alarm 🚨</div>
        <div className="mega" style={{ fontSize: 'clamp(34px,4.6vw,80px)' }}>{show.n}{show.l !== null ? ` · Floor ${show.l === 0 ? 'G' : show.l}` : ''}</div>
        <div className="huge-timer" style={{ color: 'var(--red)' }}>{fmtClock(secondsLeft(show.at))}</div>
        <div style={{ fontSize: 'clamp(18px,2.2vw,32px)' }}>Get out before the doors shut — a vault just unlocked inside.</div>
      </div>
    </div>
  );
}
