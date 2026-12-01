// Dev-only (/lab/memories, not in production builds): the memories page with a made-up journey, for
// screenshots. #long = a long match (several mission-log pages), #empty = a squad that solved nothing,
// #cbe = the Coimbatore edition, #names = very long names (overflow check).
import Memories, { Mem } from '../pages/Memories';
import type { Journey, Solved, Zone } from '../lib/journey';

const T0 = Date.parse('2026-12-01T10:00:00+05:30');
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
const ch = (title: string, category: string, place: string, building: string | null, floor: string | null, points: number, min: number, hint = false, kind = 'mission'): Solved =>
  ({ title, category, kind, difficulty: 1, place, building, floor, points, at: at(min), hint });

function fake(): Mem {
  const h = window.location.hash;
  const cbe = h.includes('cbe'); const long = h.includes('long'); const empty = h.includes('empty'); const names = h.includes('names');
  const P = cbe
    ? [['Tower D Lobby', 'Tower D', 'G'], ['Cafeteria Upper Deck', 'Cafeteria', '1'], ['SDB 1 · Level 4 War Room', 'SDB 1', '4'], ['Bosch Canteen Terrace', 'Bosch Canteen', '1'], ['Tower D · Level 4 Training Rooms', 'Tower D', '4'], ['Tower D Rooftop', 'Tower D', '6']]
    : [['Central Fountain', null, null], ['Help Center', 'Hexavarsity', 'G'], ['Costa Coffee', 'Hexavarsity', 'G'], ['Cricket Ground', null, null], ['P2 Floor 2 · QA Lab', 'Phase 2 Tower', '2'], ['Training Room 14 — Final Battleground', 'Hexavarsity', '3']];
  const XY = cbe ? [[0.52, 0.5], [0.46, 0.56], [0.6, 0.44], [0.4, 0.42], [0.52, 0.5], [0.52, 0.5]] : [[0.47, 0.44], [0.47, 0.64], [0.43, 0.7], [0.2, 0.3], [0.77, 0.68], [0.47, 0.64]];
  const pl = (i: number) => P[i % P.length] as [string, string | null, string | null];
  const mk = (i: number, title: string, cat: string, pts: number, min: number, hint = false, kind = 'mission') => ch(title, cat, pl(i)[0], pl(i)[1], pl(i)[2], pts, min, hint, kind);
  const zones: Zone[] = [
    { stage: 0, label: 'Deployment', from: at(4), to: at(12), ring: null, failed: 0, points: 200, solved: [mk(0, 'Bomb Defusal', 'game', 100, 6), mk(1, names ? 'The Extraordinarily Long Challenge Title That Nobody Could Ever Fit On One Line Of A Card' : 'Drop Code', 'cipher', 100, 9, true)] },
    { stage: 1, label: 'Exploration', from: at(12), to: at(24), ring: 1, failed: 1, points: 350, solved: [mk(2, 'Barista Rush', 'memory', 100, 14), mk(3, 'Intelligence Exchange', 'tech', 100, 18, false, 'relay'), mk(4, 'Radio Intercept', 'decoding', 150, 22)] },
    { stage: 2, label: 'First Contact', from: at(24), to: at(36), ring: 2, failed: 2, points: 0, solved: [] },
    { stage: 3, label: 'Conflict & Intelligence', from: at(36), to: at(48), ring: 3, failed: 0, points: 400, solved: [mk(4, 'Vault Sequence', 'logic', 250, 40, false, 'airdrop'), mk(1, 'Cricket Scoreboard', 'cricket', 150, 45)] },
    { stage: 4, label: 'Final Convergence', from: at(48), to: at(54), ring: 4, failed: 0, points: 150, solved: [mk(2, 'Memory Cards', 'cards', 150, 50)] },
    { stage: 5, label: 'The Finale', from: at(54), to: at(62), ring: 5, failed: 1, points: 600, solved: [mk(5, 'Entry Lock', 'cipher', 300, 55, false, 'finale_entry'), mk(5, 'Simultaneous Battle', 'memory', 300, 58, false, 'finale_battle')] },
  ];
  if (long) for (const z of zones.slice(0, 5)) for (let k = 0; k < 6; k++) z.solved.push(mk(k, `Extra challenge ${k + 1} of ${z.label}`, 'riddle', 100, 10 + k));
  if (empty) for (const z of zones) { z.solved = []; z.points = 0; z.failed = z.stage === 1 ? 2 : 0; }
  for (const z of zones) z.points = z.solved.reduce((s, c) => s + c.points, 0);
  const places = empty ? [] : P.map((p, i) => ({ id: `p${i}`, name: p[0] as string, kind: p[1] ? 'room' : 'amenity', building: p[1], floor: p[2], x: XY[i][0], y: XY[i][1], at: at(5 + i * 9) }));
  if (long) for (let i = 0; i < 12; i++) places.push({ id: `x${i}`, name: `Extra place number ${i + 1}`, kind: 'hub', building: null, floor: null, x: 0.3 + (i % 4) * 0.12, y: 0.25 + Math.floor(i / 4) * 0.2, at: at(20 + i) });
  const solved = zones.reduce((s, z) => s + z.solved.length, 0);
  const squadName = names ? 'The Unstoppable Byte Benders Of The Seventh Floor' : 'Code Ninjas';
  const me = names ? 'Venkatanarasimharajuvaripeta Subramanian' : 'Ananya';
  const journey: Journey = {
    pass: { passenger: me, squad: 7, squad_name: squadName, role: 'decoder', flight: 'HX 262', map: 2, gate: '2', seat: '07C', boarding_at: at(0), landed_at: at(4), event: `Hexaware Battlegrounds × ${cbe ? 'Operation Coimbatore' : 'Operation Siruseri'}` },
    zones, places,
    duels: empty ? [] : [{ opponent: 3, opponent_name: 'Bug Hunters', result: 'won', at: at(30) }, { opponent: 11, opponent_name: 'Stack Smashers', result: 'lost', at: at(41) }],
    airdrops: empty ? [] : [{ tier: 'legendary', place: pl(4)[0], at: at(40) }],
    finale: empty ? [] : [{ stage: 'A', kind: 'finale_entry', title: 'Entry Lock', won: true, points: 300, at: at(55) }, { stage: 'C', kind: 'finale_battle', title: 'Simultaneous Battle', won: true, points: 300, at: at(58) }, { stage: 'E', kind: 'final_code', title: 'The Final Code', won: false, points: 0, at: at(61) }],
    summary: { zones: zones.length, solved, failed: zones.reduce((s, z) => s + z.failed, 0), places: places.length, duels_won: empty ? 0 : 1, finale_won: empty ? 0 : 2 },
  };
  return {
    event: { name: journey.pass.event, code: 'LAB01', date: at(0) }, campus: cbe ? 'coimbatore' : 'siruseri', me: { name: me, role: 'decoder' },
    team: { id: 'lab-team', number: 7, name: squadName, points: empty ? 0 : 1700 + (long ? 3000 : 0), missions: empty ? 0 : solved, battles: empty ? 0 : 2, kills: empty ? 0 : 1, rank: null, map: 2 },
    squad: [{ name: 'Rahul', role: 'captain', me: false }, { name: 'Priya', role: 'scout', me: false }, { name: me, role: 'decoder', me: true }, { name: 'Karthik', role: 'intel', me: false }],
    photo: { v: 0, has: false }, achievements: empty ? ['🎖 Played as Decoder'] : ['🧠 Master decoders', '⚔ Finale battle won', '🛡 Survived the zone', '📦 Airdrop claimed', '🎖 Played as Decoder'], finished: true, journey,
  };
}

export default function MemoriesLab() {
  const m = fake();
  (window as any).__mem = m;
  return <div style={{ minHeight: '100vh', overflow: 'auto' }}><Memories preview={m} /></div>;
}
