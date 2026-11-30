// SQUAD PHOTOSHOOT: once the squad is formed the captain takes a group selfie (or uploads one), frames it,
// confirms everyone pictured agrees, and the squad is "registered" with that photo. It syncs to every squad
// phone, the boarding passes, the projector and the results. Declining keeps the illustrated emblem.
// Nothing here can hold up the match: it is optional and every failure falls back to the emblem.
import { useEffect, useRef, useState, PointerEvent as RPE } from 'react';
import { createPortal } from 'react-dom';
import { friendly, rpc } from '../lib/api';
import { ASPECT, cropAndCompress, drawCrop, emblem, loadImage, readFile, squadPhoto } from '../lib/photo';
import { squadHex } from '../lib/game';
import { sfx } from '../lib/sound';
import { toast } from './ui';

/** the squad's picture: its photo when there is one, otherwise the emblem */
export function useSquadPicture(team: { id?: string; number?: number; name?: string } | null | undefined, v?: number | null) {
  const fallback = emblem(team?.number || 0, team?.name || '');
  const [url, setUrl] = useState<string>(fallback);
  useEffect(() => {
    let alive = true;
    setUrl(fallback);
    squadPhoto(team?.id, v).then((d) => { if (alive && d) setUrl(d); });
    return () => { alive = false; };
  }, [team?.id, v, team?.number]);
  return url;
}

export function SquadPicture({ team, v, className = '', alt }: { team: any; v?: number | null; className?: string; alt?: string }) {
  const url = useSquadPicture(team, v);
  return <img className={`squad-pic ${className}`} src={url} alt={alt || `Squad ${team?.number ?? ''}`} />;
}

/** the card at the gate: shows the squad picture and opens the photoshoot */
export function PhotoCard({ s, token, refresh }: { s: any; token: string; refresh: () => void }) {
  const setOpen = (v: boolean) => { if (v) window.dispatchEvent(new CustomEvent('hb:photoshoot')); };
  const ph = s.photo || { v: 0, has: false, declined: false, can: false };
  const members: string[] = (s.online?.squad || s.roster || []).map((m: any) => m.name);
  const formed = members.length >= 2;
  return (
    <div className="panel photo-card">
      <div className="row between">
        <div className="panel-title" style={{ margin: 0 }}>📸 Squad photoshoot</div>
        <span className={`chip ${ph.has ? 'good' : ph.declined ? '' : 'warn'}`}>{ph.has ? 'Registered' : ph.declined ? 'Emblem' : 'Optional'}</span>
      </div>
      <SquadPicture team={s.team} v={ph.has ? ph.v : 0} className="photo-card-pic" />
      {ph.can
        ? <button className="btn primary block" disabled={!formed} onClick={() => { sfx.tap(); setOpen(true); }}>{ph.has ? 'Retake squad photo' : formed ? 'Open squad photoshoot' : 'Unlocks when your squad is formed'}</button>
        : <p className="muted" style={{ margin: 0, fontSize: 13 }}>{ph.has ? `Photo by ${ph.by || 'your captain'} · on every squad phone, boarding pass and the big screen.` : 'Your captain takes the squad photo. It appears here as soon as it is confirmed.'}</p>}
    </div>
  );
}

/** the photoshoot screen, mounted once at the top of the phone page so it survives phase changes
 * (the plane can take off while the captain is still framing the photo) */
export function PhotoshootLayer({ s, token, refresh }: { s: any; token: string; refresh: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { const f = () => setOpen(true); window.addEventListener('hb:photoshoot', f); return () => window.removeEventListener('hb:photoshoot', f); }, []);
  if (!open || !s?.team) return null;
  const members: string[] = (s.online?.squad || s.roster || []).map((m: any) => m.name);
  return createPortal(<Photoshoot s={s} token={token} members={members} onClose={() => { setOpen(false); refresh(); }} />, document.body);
}

type Step = 'frame' | 'adjust' | 'sending' | 'done';

export function Photoshoot({ s, token, members, onClose }: { s: any; token: string; members: string[]; onClose: () => void }) {
  const [step, setStep] = useState<Step>('frame');
  const [src, setSrc] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<[number, number]>([0, 0]);
  const [consent, setConsent] = useState(false);
  const [final, setFinal] = useState<string | null>(null);
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const drag = useRef<{ x: number; y: number; p: [number, number] } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const color = squadHex(s.team.number);
  const view = useRef<HTMLCanvasElement>(null);
  const imgEl = useRef<HTMLImageElement | null>(null);
  useEffect(() => { let ok = true; imgEl.current = null; if (src) loadImage(src).then((i) => { if (ok) { imgEl.current = i; paint(); } }); return () => { ok = false; }; }, [src]);
  const paint = () => { if (view.current && imgEl.current) drawCrop(view.current, imgEl.current, zoom, pan[0], pan[1]); };
  useEffect(paint, [zoom, pan, step]);

  async function pick(f?: File | null) {
    if (!f) return;
    try { setSrc(await readFile(f)); setZoom(1); setPan([0, 0]); setConsent(false); setStep('adjust'); }
    catch { toast('Could not open that photo — try another one', 'bad'); }
  }
  async function confirm() {
    if (!src || !consent) return;
    setStep('sending');
    try {
      const data = await cropAndCompress(src, zoom, pan[0], pan[1]);
      await rpc('squad_photo_set', { p_token: token, p_data: data, p_consent: true });
      setFinal(data); setStep('done'); sfx.reveal();
    } catch (e) {
      toast(`${friendly(e)} Your squad keeps its emblem for now — the game is not affected.`, 'warn');
      setStep('adjust');
    }
  }
  async function decline() {
    try { await rpc('squad_photo_set', { p_token: token, p_data: null, p_consent: false }); } catch { /* emblem either way */ }
    setFinal(emblem(s.team.number, s.team.name)); setStep('done'); sfx.success();
  }
  // drag to move the photo inside the frame
  const down = (e: RPE) => { drag.current = { x: e.clientX, y: e.clientY, p: pan }; (e.target as Element).setPointerCapture?.(e.pointerId); };
  const move = (e: RPE) => {
    if (!drag.current || !box.current) return;
    const w = box.current.clientWidth; const k = 2.2;
    const nx = Math.max(-1, Math.min(1, drag.current.p[0] - ((e.clientX - drag.current.x) / w) * k));
    const ny = Math.max(-1, Math.min(1, drag.current.p[1] - ((e.clientY - drag.current.y) / (w / ASPECT)) * k));
    setPan([nx, ny]);
  };
  const up = () => { drag.current = null; };

  return (
    <div className="pshoot" role="dialog" aria-modal="true" aria-label="Squad photoshoot" style={{ ['--sq' as any]: color }}>
      <div className="pshoot-bars" aria-hidden />
      <header className="pshoot-head">
        <div>
          <small>Squad photoshoot</small>
          <b>Squad {s.team.number} · {s.team.name}</b>
        </div>
        {step !== 'sending' && <button className="btn sm ghost" onClick={onClose}>{step === 'done' ? 'Close' : 'Later'}</button>}
      </header>

      {step !== 'done' && (
        <div className="pshoot-frame" ref={box} onPointerDown={step === 'adjust' ? down : undefined} onPointerMove={step === 'adjust' ? move : undefined} onPointerUp={up} onPointerCancel={up}>
          {src
            ? <canvas ref={view} width={960} height={720} aria-label="Squad photo preview" />
            : <div className="pshoot-empty"><span aria-hidden>👥</span><b>Get all four in the frame</b><small>Rear or front camera · good light · faces visible</small></div>}
          <i className="pc tl" /><i className="pc tr" /><i className="pc bl" /><i className="pc br" />
          <span className="pshoot-rec" aria-hidden>● REC</span>
          <div className="pshoot-tag"><b>SQUAD {String(s.team.number).padStart(2, '0')}</b><span>{s.team.name}</span></div>
        </div>
      )}

      {step === 'frame' && (
        <div className="pshoot-body">
          <Members members={members} />
          <button className="btn primary big block" onClick={() => cam.current?.click()}>📷 TAKE SQUAD SELFIE</button>
          <button className="btn big block" onClick={() => gal.current?.click()}>🖼 UPLOAD PHOTO</button>
          <button className="btn ghost block" onClick={decline}>No photo — use our squad emblem</button>
          <p className="muted pshoot-note">Optional. The game starts with or without it.</p>
        </div>
      )}

      {step === 'adjust' && (
        <div className="pshoot-body">
          <label className="pshoot-zoom">Crop · zoom
            <input type="range" min={1} max={3} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom" />
          </label>
          <small className="muted">Drag the photo to move it inside the frame.</small>
          <label className="pshoot-consent">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>Everyone in this photo agrees to it being shown on the event projector and used in shared event materials (results, memories, event posts).</span>
          </label>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn grow" onClick={() => { setSrc(null); setStep('frame'); }}>↺ Retake</button>
            <button className="btn primary grow" disabled={!consent} onClick={confirm}>✔ Confirm</button>
          </div>
        </div>
      )}

      {step === 'sending' && <div className="pshoot-body center"><div className="spinner" aria-hidden /><b>Registering your squad…</b><small className="muted">Compressing and syncing the photo</small></div>}

      {step === 'done' && final && (
        <div className="pshoot-reveal">
          <div className="pr-flash" aria-hidden />
          <div className="pr-card">
            <img src={final} alt={`Squad ${s.team.number}`} />
            <div className="pr-stamp">SQUAD REGISTERED</div>
          </div>
          <div className="pr-name"><b>SQUAD {String(s.team.number).padStart(2, '0')}</b><span>{s.team.name}</span></div>
          <Members members={members} />
          <button className="btn primary big block" onClick={onClose}>Let's go</button>
        </div>
      )}

      <input ref={cam} type="file" accept="image/*" capture="user" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={gal} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

function Members({ members }: { members: string[] }) {
  const four = [...members.slice(0, 4), ...Array(Math.max(0, 4 - members.length)).fill('')];
  return (
    <div className="pshoot-members">
      {four.map((m, i) => <span key={i} className={m ? '' : 'empty'}><i>{i + 1}</i>{m || 'Open seat'}</span>)}
    </div>
  );
}
