// Dev-only (/lab/world, not in production builds): the real 3D campus with a staged state, for screenshots of
// specific moments — street level, interiors, lifts, free fall, canopy, the on-board flyover, an airdrop.
// #shot=street|interior|lift|freefall|chute|board|drop|cars|tower|arena&q=low|balanced|high&campus=coimbatore
import { useEffect, useRef } from 'react';
import { rpc } from '../lib/api';
import type { MapData } from '../lib/game';
import { WorldScene, WorldState, WorldSquad } from '../three/world';
import { debugSolids, moveBody, R_FOOT, R_BUGGY } from '../lib/collide';

export default function WorldLab() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const hp = new URLSearchParams(location.hash.slice(1));
    if (hp.get('q')) localStorage.setItem('hb_quality', hp.get('q')!);
    const shot = hp.get('shot') || 'street';
    let sc: WorldScene | null = null; let alive = true;
    const campus = hp.get('campus');
    rpc<MapData>('map_data', campus ? { p_campus: campus } : {}).then((map) => {
      if (!alive || !ref.current) return;
      const now = Date.now();
      const at = (id: string, dx = 0, dy = 0) => { const l = map.locations.find((x) => x.id === id); return l ? [l.x + dx, l.y + dy] : [0.5, 0.5]; };
      // both campuses share one layout: ids differ only by the cbt_ prefix
      const pre = (map as any).campus === 'coimbatore' ? 'cbt_' : '';
      const others: WorldSquad[] = [[0.47, 0.6], [0.3, 0.62], [0.62, 0.56], [0.25, 0.56], [0.55, 0.8]].map(([x, y], i) => ({ key: `r${i}`, number: i + 2, x, y, at: now, vx: i % 2 ? 0.004 : -0.003, vy: 0.002 }));
      const home = hp.get('at') ? at(hp.get('at')!, 0.006, 0.004) : [0.194, 0.79];
      const fin = map.locations.find((l) => l.id === `${pre}tr14`)!;
      const me = (o: Partial<WorldSquad>): WorldSquad => ({ key: 'me', number: 1, me: true, x: home[0], y: home[1], at: now, ...o });
      const st: Record<string, { s: WorldState; mode?: 'follow' | 'orbit'; yaw?: number; zoom?: number }> = {
        street: { s: { squads: [me({ foot: true, buggy: [0.21, 0.8] }), ...others] }, yaw: 0.35 },
        interior: { s: { squads: [me({ foot: true, level: 1, bldg: `${pre}eb2`, x: 0.175, y: 0.69 })] }, yaw: -0.6, zoom: 1.2 },
        lift: { s: { squads: [me({ foot: true, level: 0, bldg: `${pre}eb2`, x: 0.205, y: 0.695 })] }, yaw: 0.9 },
        // the finale building from the street, and the finale room on its own floor
        tower: { s: { squads: [me({ foot: true, x: 0.47, y: 0.775 }), ...others] }, yaw: 0, zoom: 1.6 },
        arena: { s: { squads: [me({ foot: true, level: fin.level || 0, bldg: fin.building!, x: fin.x + 0.02, y: fin.y + 0.03 })] }, yaw: -0.5, zoom: 1.2 },
        freefall: { s: { squads: [me({ chute: true, x: 0.47, y: 0.5, jumpAt: now - 600, landAt: now + 26000 }), ...others], plane: { a: [0.05, 0.5], b: [0.95, 0.5], t0: new Date(now - 30000).toISOString(), t1: new Date(now + 20000).toISOString() } } },
        chute: { s: { squads: [me({ chute: true, x: 0.47, y: 0.5, jumpAt: now - 14000, landAt: now + 9000 }), ...others] } },
        board: { s: { squads: [me({ hidden: true }), ...others], plane: { a: [0.02, 0.3], b: [0.98, 0.7], t0: new Date(now - 4000).toISOString(), t1: new Date(now + 60000).toISOString() } } },
        drop: { s: { squads: others, airdrops: [{ key: 'd1', location: `${pre}central_steps`, tier: 'legendary' }] }, mode: 'orbit' },
        buggy: { s: { squads: [me({ x: 0.31, y: 0.585 }), { key: 'r9', number: 7, x: 0.325, y: 0.578, at: Date.now() }] }, yaw: 2.2, zoom: 0.55 },
        loot: { s: { squads: [me({ foot: true, x: 0.194, y: 0.80 })], pickups: ['gun_ar', 'gun_sniper', 'gun_shotgun', 'ammo_rifle', 'ammo_shell', 'vest3', 'vest2', 'helmet2', 'helmet3', 'jammer', 'medkit', 'shield']
          .map((k, i) => ({ id: k, k, x: 0.172 + (i % 6) * 0.009, y: 0.775 + Math.floor(i / 6) * 0.01, l: 0 })) }, yaw: 0, zoom: 0.8 },
        cars: { s: { squads: [me({ x: 0.3, y: 0.86 }), ...others] }, zoom: 2.2, yaw: 2.6 },
      };
      const cfg = st[shot] || st.street;
      sc = new WorldScene(ref.current, map, { mode: cfg.mode || 'follow' });
      if (cfg.yaw !== undefined) sc.yaw = cfg.yaw;
      if (cfg.zoom) sc.setZoom(cfg.zoom);
      if (hp.get('zoom')) sc.setZoom(Number(hp.get('zoom')));
      if (hp.get('yaw')) sc.yaw = Number(hp.get('yaw'));
      // the drop arrives a moment after the scene starts, so the big-screen cut plays from the top
      if (shot === 'drop') { sc.setState({ squads: others }); setTimeout(() => sc?.setState(cfg.s), 800); } else sc.setState(cfg.s);
      (window as any).__lab = { sc, cfg };
      if (hp.get('solids')) setTimeout(() => drawSolids(map), 1500);
    });
    return () => { alive = false; sc?.dispose(); };
  }, []);
  return <div className="world3d" style={{ width: '100vw', height: '100vh' }}><canvas ref={ref} /></div>;
}

/** #solids=1 — a top-down plan of everything solid, and whether every ground place can still be reached on foot / by buggy */
function drawSolids(map: MapData) {
  const N = 1100; const c = document.createElement('canvas'); c.width = c.height = N;
  c.style.cssText = 'position:fixed;inset:0;margin:auto;height:100vh;width:100vh;z-index:99;background:#0b1424';
  const g = c.getContext('2d')!; const d = debugSolids(map);
  const draw = (list: any[], col: string) => { g.fillStyle = col; for (const s of list) { if (s.r !== undefined) { g.beginPath(); g.arc(s.x * N, s.y * N, Math.max(1, s.r * N), 0, 7); g.fill(); } else g.fillRect(s.x0 * N, s.y0 * N, Math.max(1, (s.x1 - s.x0) * N), Math.max(1, (s.y1 - s.y0) * N)); } };
  g.fillStyle = '#16233a'; for (const b of map.buildings || []) g.fillRect(b.x0 * N, b.y0 * N, (b.x1 - b.x0) * N, (b.y1 - b.y0) * N);
  draw(d.ground, '#ffb347'); draw(d.walls, '#ff4d5e');
  // flood fill from the main gate: which cells can a body stand in?
  const report: Record<string, string[]> = {};
  for (const [name, r, vehicle] of [['foot', R_FOOT, false], ['buggy', R_BUGGY, true]] as const) {
    const G = 700; const free = new Uint8Array(G * G); const seen = new Uint8Array(G * G);
    const ok = (ix: number, iy: number) => { const x = (ix + 0.5) / G; const y = (iy + 0.5) / G; const m = moveBody(map, [x, y], [x, y], { r, level: 0, vehicle }); return !m.hit; };
    for (let i = 0; i < G * G; i++) free[i] = ok(i % G, Math.floor(i / G)) ? 1 : 0;
    const gate = map.locations.find((l) => l.kind === 'gate')!; const q = [Math.floor(gate.x * G) + Math.floor(Math.min(0.97, gate.y) * G) * G]; seen[q[0]] = 1;
    while (q.length) { const k = q.pop()!; const x = k % G; const y = Math.floor(k / G); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx; const ny = y + dy; if (nx < 0 || ny < 0 || nx >= G || ny >= G) continue; const nk = nx + ny * G; if (!seen[nk] && free[nk]) { seen[nk] = 1; q.push(nk); } } }
    if (name === 'foot') { g.fillStyle = 'rgba(46,230,255,0.10)'; for (let i = 0; i < G * G; i++) if (seen[i]) g.fillRect(((i % G) / G) * N, (Math.floor(i / G) / G) * N, N / G + 0.5, N / G + 0.5); }
    const bad: string[] = [];
    for (const l of map.locations) {
      if ((l.level || 0) !== 0 || l.kind === 'start' || !l.enabled || (vehicle && l.building)) continue;
      const rad = 0.018 * 0.75; let reach = false;
      for (let ix = Math.floor((l.x - rad) * G); ix <= (l.x + rad) * G && !reach; ix++) for (let iy = Math.floor((l.y - rad) * G); iy <= (l.y + rad) * G; iy++) if (ix >= 0 && iy >= 0 && ix < G && iy < G && seen[ix + iy * G] && Math.hypot((ix + 0.5) / G - l.x, (iy + 0.5) / G - l.y) < rad) { reach = true; break; }
      if (!reach) bad.push(l.id);
      if (name === 'foot') { g.strokeStyle = reach ? '#5dff9e' : '#ff00ff'; g.lineWidth = 2; g.beginPath(); g.arc(l.x * N, l.y * N, 0.018 * N, 0, 7); g.stroke(); }
    }
    report[name] = bad;
  }
  (window as any).__solids = { ground: d.ground.length, walls: d.walls.length, unreachable: report };
  g.fillStyle = '#fff'; g.font = '14px monospace'; g.fillText(JSON.stringify((window as any).__solids), 8, 16);
  document.body.appendChild(c);
}
