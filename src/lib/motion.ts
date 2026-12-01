// Smooth squad movement on every screen.
//  • Teammates: the captain's phone broadcasts position + velocity straight to its own squad over a
//    Supabase Realtime broadcast channel (no database round trip). Teammates dead-reckon between
//    messages, so the squad glides instead of jumping every couple of seconds.
//  • Rivals: a cheap positions-only RPC every ~2 s, also with velocity, dead-reckoned in between.
// The server stays authoritative for game rules; this is presentation only.
import { useEffect, useRef } from 'react';
import { supabase } from './supabase';
import { rpc } from './api';
import { serverTime } from './time';

export type Motion = { x: number; y: number; vx: number; vy: number; l: number; b?: string | null; h?: number; t: number; moving?: boolean; /** the raw positions-feed record (HP, on foot, parachute, buggy…) */ q?: any };

const MAX_EXTRAPOLATE = 1.2; // seconds: never run on past a lost message for long
/** Positions that come from the ~2 s poll are carried a little longer so squads do not stop between polls. */
export const POLL_EXTRAPOLATE = 4.5;

/** Where a moving thing is now, given its last known position and velocity. */
export function predict(m: Motion, now = serverTime(), max = MAX_EXTRAPOLATE) {
  const dt = Math.max(0, Math.min(max, (now - m.t) / 1000));
  return { x: Math.max(0.02, Math.min(0.98, m.x + m.vx * dt)), y: Math.max(0.02, Math.min(0.98, m.y + m.vy * dt)) };
}

/**
 * Captain → teammates link for one squad. The captain calls `send` every frame; it only transmits
 * when direction or speed changes noticeably (or as a heartbeat), keeping Realtime traffic tiny.
 */
export function useSquadLink(teamId: string | null | undefined, isCaptain: boolean) {
  const latest = useRef<Motion | null>(null);
  const chan = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const last = useRef<{ at: number; vx: number; vy: number; l: number; moving: boolean }>({ at: 0, vx: 0, vy: 0, l: 0, moving: false });

  useEffect(() => {
    if (!supabase || !teamId) return;
    const c = supabase.channel(`mv-${teamId}`, { config: { broadcast: { self: false, ack: false } } });
    if (!isCaptain) {
      c.on('broadcast', { event: 'm' }, ({ payload }) => {
        const p = payload as Motion;
        if (typeof p?.x !== 'number' || typeof p?.y !== 'number') return;
        // both phones keep a server-synced clock; fall back to "just now" if the stamp looks wrong
        const st = Number((p as any).st); const now = serverTime();
        latest.current = { ...p, t: Number.isFinite(st) && Math.abs(now - st) < 1500 ? st : now - 120 };
      });
    }
    c.subscribe();
    chan.current = c;
    return () => { supabase!.removeChannel(c); chan.current = null; };
  }, [teamId, isCaptain]);

  function send(m: { x: number; y: number; vx: number; vy: number; l: number; h?: number }, force = false) {
    const c = chan.current;
    if (!c || !isCaptain) return;
    const now = performance.now();
    const L = last.current;
    const moving = Math.hypot(m.vx, m.vy) > 1e-5;
    const dirChange = Math.abs(Math.atan2(m.vy, m.vx) - Math.atan2(L.vy, L.vx));
    const turn = moving && L.moving && Math.min(dirChange, Math.PI * 2 - dirChange) > 0.21; // ~12°
    const speed = Math.abs(Math.hypot(m.vx, m.vy) - Math.hypot(L.vx, L.vy)) > 0.2 * Math.max(1e-4, Math.hypot(L.vx, L.vy));
    const due = (moving && now - L.at > 1200) || (!moving && L.moving) || m.l !== L.l || moving !== L.moving;
    if (!force && !due && !((turn || speed) && now - L.at > 180)) return;
    last.current = { at: now, vx: m.vx, vy: m.vy, l: m.l, moving };
    c.send({ type: 'broadcast', event: 'm', payload: { ...m, x: +m.x.toFixed(5), y: +m.y.toFixed(5), vx: +m.vx.toFixed(6), vy: +m.vy.toFixed(6), st: serverTime() } });
  }
  return { latest, send };
}

/** Positions feed (arena_positions, or `rivals` inside player_state for teammates) → prediction map. */
export function rivalMap(squads: any[] | null | undefined) {
  const t = serverTime();
  const next = new Map<string, Motion>();
  for (const q of squads || []) {
    if (!q?.pos) continue;
    const v = q.vel || [0, 0];
    // `age` = how long ago the server recorded this position: start the prediction from then
    const age = q.vel && typeof q.age === 'number' ? Math.min(3, Math.max(0, q.age)) * 1000 : 0;
    next.set(q.id, { x: q.pos[0], y: q.pos[1], vx: v[0] || 0, vy: v[1] || 0, l: q.level || 0, b: q.bldg ?? null, t: t - age, moving: !!q.vel, q });
  }
  return next;
}

/** Rival squads' positions + velocity, polled while `enabled` (the captain); teammates get them inside player_state. */
export function useRivals(token: string | null, enabled: boolean, fast = false) {
  const rivals = useRef(new Map<string, Motion>());
  useEffect(() => {
    if (!token || !enabled) return;
    let stop = false; let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (stop) return;
      if (document.visibilityState === 'visible') {
        try {
          const r = await rpc<any>('arena_positions', { p_token: token });
          rivals.current = rivalMap(r.squads);
        } catch { /* the full state refresh still covers positions */ }
      }
      // the captain steers and fights: every ~3.8 s; teammates watch: every ~7.5 s (positions are extrapolated in between)
      timer = setTimeout(poll, fast ? 3500 + Math.random() * 700 : 6800 + Math.random() * 1400);
    };
    poll();
    return () => { stop = true; clearTimeout(timer); };
  }, [token, enabled, fast]);
  return rivals;
}

/**
 * Gunfire effects for one map: every shot (after the server has decided hit or miss) is broadcast so
 * every phone and the big screen can draw the tracer at once. Presentation only — damage is on the server.
 */
export type Shot = { a: number; b: number; hit: boolean; crit?: boolean; dmg?: number; ko?: boolean; w?: string };
export function useShots(arenaId: string | null | undefined, onShot: (s: Shot) => void) {
  const chan = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const cb = useRef(onShot);
  cb.current = onShot;
  useEffect(() => {
    if (!supabase || !arenaId) return;
    const c = supabase.channel(`fx-${arenaId}`, { config: { broadcast: { self: false, ack: false } } });
    c.on('broadcast', { event: 's' }, ({ payload }) => {
      // anyone with the page could send on this channel: accept only well-formed shots (effects only — the server owns damage)
      const p = payload as any;
      const int = (v: any) => Number.isInteger(v) && v > 0 && v < 1000;
      if (!p || !int(p.a) || !int(p.b) || p.a === p.b || typeof p.hit !== 'boolean') return;
      cb.current({ a: p.a, b: p.b, hit: p.hit, crit: p.crit === true, ko: p.ko === true,
        dmg: typeof p.dmg === 'number' && p.dmg >= 0 && p.dmg <= 100 ? Math.round(p.dmg) : undefined,
        w: typeof p.w === 'string' && /^[a-z0-9_]{1,24}$/.test(p.w) ? p.w : undefined });
    });
    c.subscribe();
    chan.current = c;
    return () => { supabase!.removeChannel(c); chan.current = null; };
  }, [arenaId]);
  // others get the shot without the shooter's private `mine` mark (their screens draw the whole shot)
  return (s: Shot) => { const { mine, ...pub } = s as Shot & { mine?: boolean }; void mine; chan.current?.send({ type: 'broadcast', event: 's', payload: pub }); cb.current(s); };
}

/**
 * A run along a route (flat x0, y0, x1, y1, … from the server: around buildings, in through the door) at
 * fraction p of the way: where the squad is and which way it is heading (unit vector × route length).
 */
export function alongPath(path: number[], p: number): { x: number; y: number; dx: number; dy: number; len: number } {
  const n = Math.floor(path.length / 2);
  let total = 0;
  for (let i = 0; i < n - 1; i++) total += Math.hypot(path[2 * i + 2] - path[2 * i], path[2 * i + 3] - path[2 * i + 1]);
  const want = total * Math.max(0, Math.min(1, p)); let acc = 0;
  for (let i = 0; i < n - 1; i++) {
    const ax = path[2 * i]; const ay = path[2 * i + 1]; const bx = path[2 * i + 2]; const by = path[2 * i + 3];
    const seg = Math.hypot(bx - ax, by - ay);
    if (acc + seg >= want || i === n - 2) {
      const k = seg > 1e-9 ? Math.max(0, Math.min(1, (want - acc) / seg)) : 1;
      return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k, dx: seg > 1e-9 ? (bx - ax) / seg : 0, dy: seg > 1e-9 ? (by - ay) / seg : 0, len: total };
    }
    acc += seg;
  }
  return { x: path[0], y: path[1], dx: 0, dy: 0, len: total };
}

/** a rival that is on a server route right now: its place and velocity along the route (else null) */
export function onRoute(q: any, now = serverTime()): { x: number; y: number; vx: number; vy: number } | null {
  if (!q || !Array.isArray(q.path) || q.path.length < 4 || !q.t0 || !q.t1) return null;
  const a = new Date(q.t0).getTime(); const b = new Date(q.t1).getTime();
  if (!(b > a) || now > b + 400) return null;
  const r = alongPath(q.path, (now - a) / (b - a));
  const spd = r.len / ((b - a) / 1000);
  return { x: r.x, y: r.y, vx: now < b ? r.dx * spd : 0, vy: now < b ? r.dy * spd : 0 };
}

/**
 * The squad's shared map marker: whoever drops a pin (any role, also in the plane before the jump), the whole squad
 * sees it. Presentation only, over the squad's own broadcast channel.
 */
export function useSquadMarker(teamId: string | null | undefined, onRemote: (m: { x: number; y: number; by: string } | null) => void) {
  const chan = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const cb = useRef(onRemote); cb.current = onRemote;
  useEffect(() => {
    if (!supabase || !teamId) return;
    const c = supabase.channel(`pin-${teamId}`, { config: { broadcast: { self: false, ack: false } } });
    c.on('broadcast', { event: 'p' }, ({ payload }) => {
      const p = payload as any;
      if (p && p.clear === true) { cb.current(null); return; }
      if (!p || typeof p.x !== 'number' || typeof p.y !== 'number' || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) return;
      cb.current({ x: p.x, y: p.y, by: typeof p.by === 'string' ? p.by.slice(0, 24) : 'A teammate' });
    });
    c.subscribe(); chan.current = c;
    return () => { supabase!.removeChannel(c); chan.current = null; };
  }, [teamId]);
  return (m: [number, number] | null, by: string) => {
    chan.current?.send({ type: 'broadcast', event: 'p', payload: m ? { x: +m[0].toFixed(4), y: +m[1].toFixed(4), by } : { clear: true } });
  };
}
