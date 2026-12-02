// Operation Coimbatore finale: a fictional Hexaware arena on Floor 5 of Tower D (not the real office).
// Panoramic windows onto the Coimbatore skyline and the Western Ghats, light strips, digital squad panels.
// Used as the projector's finale backdrop and as a banner on phones; plus the lift-door transition into it.
import { ReactNode, useEffect, useMemo, useState } from 'react';

function Skyline() {
  // deterministic silhouette: Western Ghats ridge, then the city blocks of Coimbatore
  const blocks = useMemo(() => {
    let s = 41; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const out: { x: number; w: number; h: number; lit: number }[] = [];
    for (let x = 0; x < 1600;) { const w = 18 + r() * 46; out.push({ x, w, h: 30 + r() * (x > 600 && x < 1000 ? 150 : 90), lit: r() }); x += w + 2 + r() * 8; }
    return out;
  }, []);
  return (
    <svg className="a5-sky" viewBox="0 0 1600 420" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <linearGradient id="a5dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1b2a52" /><stop offset="0.55" stopColor="#d86b3c" /><stop offset="1" stopColor="#f3b25e" /></linearGradient>
        <linearGradient id="a5ghat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3d4a5f" /><stop offset="1" stopColor="#25303f" /></linearGradient>
      </defs>
      <rect width="1600" height="420" fill="url(#a5dusk)" />
      <path d="M0 250 L90 170 L170 210 L260 120 L360 200 L430 150 L520 230 L610 190 L700 250 L1600 260 L1600 420 L0 420Z" fill="url(#a5ghat)" opacity="0.9" />
      {blocks.map((b, i) => (
        <g key={i}>
          <rect x={b.x} y={420 - b.h} width={b.w} height={b.h} fill="#141b2b" />
          {b.lit > 0.35 && Array.from({ length: Math.floor(b.h / 22) }, (_, k) => <rect key={k} x={b.x + 5} y={420 - b.h + 8 + k * 22} width={b.w - 10} height={4} fill="#ffcf7a" opacity={0.25 + ((i * 7 + k) % 5) / 10} />)}
        </g>
      ))}
    </svg>
  );
}

/** Full-screen backdrop for the projector finale; children render on top. */
export function ArenaFive({ children, squads = [] }: { children: ReactNode; squads?: { number: number; name: string; points?: number }[] }) {
  return (
    <div className="arena5">
      <div className="a5-window"><Skyline /><div className="a5-mullions" /></div>
      <div className="a5-ceiling" aria-hidden />
      <div className="a5-brand"><b>HEXAWARE</b><span>Tower D · Floor 5 · Hexaware Arena</span></div>
      {squads.length > 0 && (
        <div className="a5-panels" aria-label="Squad panels">
          {/* every squad on the map, in squad order: scores are secret until the results, so no places are shown */}
          {[...squads].sort((a, b) => a.number - b.number).map((q) => <div key={q.number} className="a5-panel"><b>#{q.number} {q.name}</b>{q.points !== undefined && <span>{q.points}</span>}</div>)}
        </div>
      )}
      <div className="a5-content">{children}</div>
    </div>
  );
}

/** Lift doors closing on the campus and opening on Floor 5 (plays once per mount). */
export function TowerDTransition({ onDone }: { onDone?: () => void }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = [setTimeout(() => setStep(1), 300), setTimeout(() => setStep(2), 2600), setTimeout(() => setStep(3), 4600), setTimeout(() => onDone?.(), 6200)];
    return () => t.forEach(clearTimeout);
  }, []);
  return (
    <div className={`a5-lift s${step}`} aria-live="assertive">
      <div className="a5-door l" /><div className="a5-door r" />
      <div className="a5-lift-text">
        <small>India Land Tech Park</small>
        <b>{step < 2 ? 'Entering Tower D' : 'Floor 5'}</b>
        <span className="a5-floor">{step < 2 ? 'G' : step < 3 ? '▲ 1 · 2 · 3 · 4' : '5'}</span>
      </div>
    </div>
  );
}

/** Phone banner during the finale on the Coimbatore map */
export function ArenaFiveBanner({ stage, name, text }: { stage: string; name: string; text: string }) {
  return (
    <div className="panel a5-banner">
      <div className="a5-banner-sky"><Skyline /></div>
      <div className="kind-tag">Tower D · Floor 5 · Hexaware Arena</div>
      <h3 style={{ fontSize: 22, margin: '4px 0' }}>Stage {stage}: {name}</h3>
      <div className="muted" style={{ fontSize: 13 }}>{text}</div>
    </div>
  );
}
