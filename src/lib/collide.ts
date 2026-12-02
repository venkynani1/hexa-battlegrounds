// Solid world for everything that moves on the ground: walls, doors, pillars, furniture, trees, parked cars,
// street furniture. The 3D world registers every static prop it builds (src/three/world.ts); building shells
// come straight from the map, so the rules also hold before the 3D scene exists (2D fallback, teammates).
//
//  • On foot a building is entered only through its front door (the gap in the south wall).
//  • A buggy never enters a building: the whole footprint is solid for it.
//  • Bodies are circles that slide along whatever they touch, so nobody sticks to a wall.
//
// Coordinates are the map's normalised 0..1 (x east, y south); sizes given in world units are divided by WORLD_S.
import type { Building, MapData } from './game';
import { WORLD_S } from './layout';

export type Box = { x0: number; y0: number; x1: number; y1: number; b?: string };
export type Disc = { x: number; y: number; r: number };
type Solid = Box | Disc;
const isDisc = (s: Solid): s is Disc => (s as Disc).r !== undefined;

/** body radii in world units */
export const R_FOOT = 0.5;
export const R_BUGGY = 1.55;
/** wall thickness of a building shell (world units) */
const WALL = 0.5;

const CELL = 0.02;
class Grid {
  private cells = new Map<number, Solid[]>();
  n = 0;
  private key(ix: number, iy: number) { return ix * 4096 + iy; }
  add(s: Solid) {
    const b = isDisc(s) ? { x0: s.x - s.r, y0: s.y - s.r, x1: s.x + s.r, y1: s.y + s.r } : s;
    for (let ix = Math.floor(b.x0 / CELL); ix <= Math.floor(b.x1 / CELL); ix++) for (let iy = Math.floor(b.y0 / CELL); iy <= Math.floor(b.y1 / CELL); iy++) {
      const k = this.key(ix, iy); const l = this.cells.get(k); if (l) l.push(s); else this.cells.set(k, [s]);
    }
    this.n++;
  }
  near(x: number, y: number, r: number, out: Set<Solid>) {
    for (let ix = Math.floor((x - r) / CELL); ix <= Math.floor((x + r) / CELL); ix++) for (let iy = Math.floor((y - r) / CELL); iy <= Math.floor((y + r) / CELL); iy++) {
      const l = this.cells.get(this.key(ix, iy)); if (l) for (const s of l) out.add(s);
    }
  }
  all() { const out = new Set<Solid>(); for (const l of this.cells.values()) for (const s of l) out.add(s); return [...out]; }
}

let ground = new Grid();
const interiors = new Map<string, Grid>();
let shellKey = '';
let shells: { foot: Grid; car: Grid } | null = null;

/** forget everything the 3D world registered (a new scene is about to be built) */
export function resetSolids() { ground = new Grid(); interiors.clear(); }

const N = (v: number) => v / WORLD_S + 0.5;

/** a prop standing on open ground: centre and full size in world units (rotY turns it; the bounding box is kept) */
export function solidBox(cx: number, cz: number, sx: number, sz: number, rotY = 0, grid: Grid = ground) {
  const c = Math.abs(Math.cos(rotY)); const s = Math.abs(Math.sin(rotY));
  const hx = (sx * c + sz * s) / 2; const hz = (sx * s + sz * c) / 2;
  if (hx * 2 > 60 && hz * 2 > 60) return; // ground sheets are never obstacles
  grid.add({ x0: N(cx - hx), y0: N(cz - hz), x1: N(cx + hx), y1: N(cz + hz) });
}
export function solidDisc(cx: number, cz: number, r: number, grid: Grid = ground) { grid.add({ x: N(cx), y: N(cz), r: r / WORLD_S }); }
/** an ellipse-ish pond or lawn feature: a ring of discs is close enough */
export function solidEllipse(cx: number, cz: number, rx: number, rz: number) {
  const r = Math.min(rx, rz);
  if (Math.abs(rx - rz) < r * 0.2) { solidDisc(cx, cz, r); return; }
  const long = Math.max(rx, rz); const n = Math.ceil(long / r) * 2 + 1;
  for (let i = 0; i < n; i++) { const t = (i / (n - 1)) * 2 - 1; const k = Math.sqrt(Math.max(0, 1 - t * t * 0.9)); solidDisc(cx + (rx > rz ? t * (long - r * 0.5) : 0), cz + (rz > rx ? t * (long - r * 0.5) : 0), Math.max(r * 0.35, r * k)); }
}

/**
 * Where the scene builder's props go while it works: `null` = not collected. The batching helpers call `collect`
 * for every part; parts that reach walking height (between knee and head) become obstacles, floor paint and
 * rooftops do not.
 */
let sink: { grid: Grid; y: number } | null = null;
export function collectInto(target: 'ground' | { bldg: string; level: number; y: number } | null) {
  if (target === null) { sink = null; return; }
  if (target === 'ground') { sink = { grid: ground, y: 0 }; return; }
  const k = `${target.bldg}|${target.level}`;
  let g = interiors.get(k); if (!g) { g = new Grid(); interiors.set(k, g); }
  sink = { grid: g, y: target.y };
}
/** pause collection for props that must stay walk-through (boom gates, door glass…) */
export function uncollected<T>(f: () => T): T { const s = sink; sink = null; try { return f(); } finally { sink = s; } }

/** size is the part's full extent after scaling (world units); y is its centre height */
export function collect(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rotY = 0, round = false) {
  if (!sink) return;
  const lo = cy - sy / 2 - sink.y; const hi = cy + sy / 2 - sink.y;
  if (hi < 0.5 || lo > 1.5) return;         // under the knee or over the head
  if (Math.max(sx, sz) > 90) return;         // slabs, lawns, road sheets
  if (round) solidDisc(cx, cz, Math.max(sx, sz) / 2, sink.grid); else solidBox(cx, cz, sx, sz, rotY, sink.grid);
}

/** half width of a building's doorway in world units (matches the glass door the 3D world draws) */
export const doorHalf = (b: Building) => Math.max(1.6, Math.min(8, (b.x1 - b.x0) * WORLD_S * 0.25) / 2);

function buildShells(map: MapData) {
  const foot = new Grid(); const car = new Grid(); const t = WALL / WORLD_S;
  for (const b of map.buildings || []) {
    car.add({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, b: b.id });
    const g = doorHalf(b) / WORLD_S; const dx = b.door[0];
    if (b.door_n) {                                                            // north, with a doorway
      if (dx - g > b.x0) foot.add({ x0: b.x0, y0: b.y0, x1: dx - g, y1: b.y0 + t, b: b.id });
      if (dx + g < b.x1) foot.add({ x0: dx + g, y0: b.y0, x1: b.x1, y1: b.y0 + t, b: b.id });
    } else foot.add({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y0 + t, b: b.id });  // north
    foot.add({ x0: b.x0, y0: b.y0, x1: b.x0 + t, y1: b.y1, b: b.id });        // west
    foot.add({ x0: b.x1 - t, y0: b.y0, x1: b.x1, y1: b.y1, b: b.id });        // east
    if (dx - g > b.x0) foot.add({ x0: b.x0, y0: b.y1 - t, x1: dx - g, y1: b.y1, b: b.id }); // south, left of the door
    if (dx + g < b.x1) foot.add({ x0: dx + g, y0: b.y1 - t, x1: b.x1, y1: b.y1, b: b.id }); // south, right of the door
  }
  return { foot, car };
}
let shellMap: MapData | null = null; let shellS = 0;
function shellsOf(map: MapData) {
  // hot path (every collision pass of every body, every frame): the same map object and scale → no work at all
  if (shells && shellMap === map && shellS === WORLD_S) return shells;
  const k = `${WORLD_S}|${(map.buildings || []).map((b) => `${b.id}${b.x0}${b.y0}${b.x1}${b.y1}`).join()}`;
  if (!shells || k !== shellKey) { shells = buildShells(map); shellKey = k; }
  shellMap = map; shellS = WORLD_S;
  return shells;
}

export const buildingAt = (map: MapData | null, x: number, y: number) => (map?.buildings || []).find((B) => x > B.x0 && x < B.x1 && y > B.y0 && y < B.y1) || null;

export type Body = { r: number; level?: number; bldg?: string | null; vehicle?: boolean; sealed?: (id: string) => boolean };
export type Moved = { x: number; y: number; hit: boolean; wall: string | null };

const scratch = new Set<Solid>();
function resolve(map: MapData, p: { x: number; y: number }, body: Body, r: number, out: Moved) {
  const level = body.level || 0;
  for (let pass = 0; pass < 3; pass++) {
    scratch.clear();
    let home: Building | null = null;
    if (level === 0) {
      ground.near(p.x, p.y, r, scratch);
      const sh = shellsOf(map);
      (body.vehicle ? sh.car : sh.foot).near(p.x, p.y, r, scratch);
      if (!body.vehicle) { home = buildingAt(map, p.x, p.y); if (home) interiors.get(`${home.id}|0`)?.near(p.x, p.y, r, scratch); }
    } else {
      home = (map.buildings || []).find((b) => b.id === body.bldg) || null;
      if (home) {
        const m = (WALL + 0.25) / WORLD_S + r;
        p.x = Math.max(home.x0 + m, Math.min(home.x1 - m, p.x)); p.y = Math.max(home.y0 + m, Math.min(home.y1 - m, p.y));
        interiors.get(`${home.id}|${level}`)?.near(p.x, p.y, r, scratch);
      }
    }
    let moved = false;
    for (const s of scratch) {
      if (isDisc(s)) {
        const dx = p.x - s.x; const dy = p.y - s.y; const d = Math.hypot(dx, dy); const min = r + s.r;
        if (d >= min) continue;
        if (d < 1e-9) { p.x += min; } else { p.x = s.x + (dx / d) * min; p.y = s.y + (dy / d) * min; }
        moved = true; out.hit = true;
      } else {
        const qx = Math.max(s.x0, Math.min(s.x1, p.x)); const qy = Math.max(s.y0, Math.min(s.y1, p.y));
        const dx = p.x - qx; const dy = p.y - qy; const d = Math.hypot(dx, dy);
        if (d >= r) continue;
        if (d > 1e-9) { p.x = qx + (dx / d) * r; p.y = qy + (dy / d) * r; } else {
          // the centre is inside the box: leave through the nearest face
          const l = p.x - s.x0; const rr = s.x1 - p.x; const u = p.y - s.y0; const dn = s.y1 - p.y; const m = Math.min(l, rr, u, dn);
          if (m === l) p.x = s.x0 - r; else if (m === rr) p.x = s.x1 + r; else if (m === u) p.y = s.y0 - r; else p.y = s.y1 + r;
        }
        moved = true; out.hit = true; if (s.b) out.wall = s.b;
      }
    }
    if (!moved) break;
  }
}

/**
 * Move a body from `from` towards `to`, sliding along anything solid. Small steps, so nothing is tunnelled through
 * at any frame rate. Returns where the body ends up, whether it touched something and which building wall.
 */
export function moveBody(map: MapData | null, from: [number, number], to: [number, number], body: Body): Moved {
  const out: Moved = { x: to[0], y: to[1], hit: false, wall: null };
  if (!map) return out;
  const r = body.r / WORLD_S;
  const dx = to[0] - from[0]; const dy = to[1] - from[1]; const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.min(24, Math.ceil(dist / (r * 0.6))));
  const p = { x: from[0], y: from[1] };
  for (let i = 0; i < steps; i++) { p.x += dx / steps; p.y += dy / steps; resolve(map, p, body, r, out); }
  out.x = Math.max(0.005, Math.min(0.995, p.x)); out.y = Math.max(0.005, Math.min(0.995, p.y));
  return out;
}

/** every solid on the ground (debug overlay in the dev lab) */
export function debugSolids(map: MapData | null) {
  const sh = map ? shellsOf(map) : null;
  return { ground: ground.all(), walls: sh ? sh.foot.all() : [], interiors: [...interiors.entries()].map(([k, g]) => ({ k, solids: g.all() })) };
}
