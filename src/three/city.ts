// Operation Coimbatore: the city world. A 56 km square built from OpenStreetMap (public/maps/coimbatore):
// terrain with the Western Ghats, lakes and rivers, the highway network with flyovers, the whole city as
// streamed building tiles (near: real footprints; far: density blocks), landmark silhouettes and traffic.
// Same normalised coordinates as Siruseri; the world is drawn at S = 2800 units (1 unit = 20 m).
// Building heights are exaggerated ×2 (landmarks more) so the city reads from a tactical drone camera.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const CITY_S = 2800;        // 1 world unit = 20 m on the city map (Siruseri: 560 units for 1.6 km)
const SIZE_M = 56000;
const UNIT_M = SIZE_M / CITY_S;     // 100 m per world unit
const HX = 2;                       // building height exaggeration
const K = 5;                        // sizes below were drawn for 100 m units; ×5 for 20 m units
const BASE = '/maps/coimbatore/';
const W = (u: number, v: number) => new THREE.Vector3((u - 0.5) * CITY_S, 0, (v - 0.5) * CITY_S);

export type CityMeta = { tiles: number; tile_m: number; index: Record<string, [number, number]>; terrain: { n: number; min: number; max: number };
  places: { name: string; kind: string; u: number; v: number }[]; attribution: string };
type Base = { roads: { c: number; p: number[][]; b?: number; n?: string }[]; rail: { p: number[][]; b?: number }[]; rivers: { p: number[][] }[];
  water: { p: number[][]; n?: string }[]; land: { k: string; p: number[][] }[]; density: { n: number; v: number[] } };

export type Landmark = { id: string; kind: string; name: string; uv: number[]; approx?: boolean };

let cache: Promise<{ meta: CityMeta; base: Base; ter: Int16Array }> | null = null;
export function loadCityData() {
  if (!cache) cache = Promise.all([
    fetch(BASE + 'meta.json').then((r) => r.json()),
    fetch(BASE + 'base.json').then((r) => r.json()),
    fetch(BASE + 'terrain.bin').then((r) => r.arrayBuffer()),
  ]).then(([meta, base, tb]) => ({ meta, base, ter: new Int16Array(tb.slice(10)) }));
  return cache;
}

const mat = {
  road1: new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.85 }),
  road2: new THREE.MeshStandardMaterial({ color: 0x36393e, roughness: 0.88 }),
  roadMinor: new THREE.MeshStandardMaterial({ color: 0x55565a, roughness: 0.95 }),
  paint: new THREE.MeshBasicMaterial({ color: 0xf2e7b8 }),
  rail: new THREE.MeshStandardMaterial({ color: 0x5b4a40, roughness: 1 }),
  water: new THREE.MeshStandardMaterial({ color: 0x1f5f86, roughness: 0.08, metalness: 0.5, transparent: true, opacity: 0.95 }),
  bld: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.04 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x6fa6c8, roughness: 0.08, metalness: 0.85, emissive: 0x0a1a28 }),
  glassGold: new THREE.MeshStandardMaterial({ color: 0xc9b37a, roughness: 0.12, metalness: 0.9, emissive: 0x2a2008 }),
  concrete: new THREE.MeshStandardMaterial({ color: 0xd9d3c7, roughness: 0.85 }),
  pillar: new THREE.MeshStandardMaterial({ color: 0xb9b3a8, roughness: 0.9 }),
  ground: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: false }),
  tree: new THREE.MeshStandardMaterial({ color: 0x2f6a2a, roughness: 0.95, flatShading: true }),
  tank: new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.6 }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x5b4330, roughness: 1 }),
  car: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.5 }),
  lamp: new THREE.MeshBasicMaterial({ color: 0xfff1c4 }),
  runway: new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.95 }),
  temple: new THREE.MeshStandardMaterial({ color: 0xe8c98a, roughness: 0.7 }),
  roofRed: new THREE.MeshStandardMaterial({ color: 0xa3523a, roughness: 0.9 }),
};
for (const m of [mat.road1, mat.road2, mat.roadMinor, mat.paint, mat.rail, mat.water, mat.runway]) m.side = THREE.DoubleSide;
mat.road1.polygonOffset = true; mat.road1.polygonOffsetFactor = -2; mat.road1.polygonOffsetUnits = -6;
mat.road2.polygonOffset = true; mat.road2.polygonOffsetFactor = -2; mat.road2.polygonOffsetUnits = -6;
mat.roadMinor.polygonOffset = true; mat.roadMinor.polygonOffsetFactor = -1; mat.roadMinor.polygonOffsetUnits = -4;
mat.paint.polygonOffset = true; mat.paint.polygonOffsetFactor = -3; mat.paint.polygonOffsetUnits = -8;
mat.water.polygonOffset = true; mat.water.polygonOffsetFactor = -1; mat.water.polygonOffsetUnits = -3;
mat.rail.polygonOffset = true; mat.rail.polygonOffsetFactor = -2; mat.rail.polygonOffsetUnits = -5;

/** A flat ribbon along a polyline (roads, rail, rivers), y above ground. */
function ribbon(pts: THREE.Vector3[], w: number, y: number): THREE.BufferGeometry | null {
  if (pts.length < 2) return null;
  const pos: number[] = []; const idx: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]; const b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x; const dz = b.z - a.z; const L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L * w / 2; const nz = dx / L * w / 2;
    pos.push(pts[i].x + nx, y + pts[i].y, pts[i].z + nz, pts[i].x - nx, y + pts[i].y, pts[i].z - nz);
    if (i > 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const opts_q = (q: string) => (q === 'low' ? 110 : q === 'medium' ? 150 : 192);

export class CityLayer {
  group = new THREE.Group();
  meta!: CityMeta;
  private base!: Base;
  private ter!: Int16Array;
  private nT = 256;
  private tiles = new Map<string, THREE.Object3D | 'loading'>();
  private far: THREE.InstancedMesh | null = null;
  private farByTile = new Map<string, { i: number; m: THREE.Matrix4 }[]>();
  private cars: { mesh: THREE.InstancedMesh; paths: { pts: THREE.Vector3[]; len: number; cum: number[] }[]; t: Float32Array; v: Float32Array } | null = null;
  private radius = 2;
  private disposed = false;
  private lastKey = '';
  /** places the game must keep flat (mission nodes), normalised */
  flat: number[][] = [];
  ready: Promise<void>;

  constructor(private scene: THREE.Scene, private opts: { quality: 'low' | 'medium' | 'high'; landmarks: Landmark[]; flat: number[][] }) {
    this.flat = opts.flat;
    this.radius = opts.quality === 'high' ? 2 : 1;
    this.scene.add(this.group);
    this.ready = loadCityData().then(({ meta, base, ter }) => {
      if (this.disposed) return;
      this.meta = meta; this.base = base; this.ter = ter; this.nT = meta.terrain.n;
      this.buildTerrain();
      this.buildWater();
      this.buildRoads();
      this.buildFar();
      this.buildLandmarks(opts.landmarks);
      this.buildTraffic();
    });
  }

  /** ground height (world units) at normalised u, v — 0 on the plains and around every mission node */
  height(u: number, v: number) {
    if (!this.ter) return 0;
    const n = this.nT; const x = Math.max(0, Math.min(n - 1.001, u * n - 0.5)); const y = Math.max(0, Math.min(n - 1.001, v * n - 0.5));
    const i = Math.floor(x); const j = Math.floor(y); const fx = x - i; const fy = y - j;
    const e = (a: number, b: number) => this.ter[b * n + a];
    const h = (e(i, j) * (1 - fx) + e(i + 1, j) * fx) * (1 - fy) + (e(i, j + 1) * (1 - fx) + e(i + 1, j + 1) * fx) * fy;
    let raise = Math.max(0, h - 520) / UNIT_M * 1.2;      // plains (the city is 380–480 m) stay flat; hills rise, exaggerated ×1.2
    for (const f of this.flat) { const d = Math.hypot(f[0] - u, f[1] - v); if (d < 0.03) raise *= Math.max(0, (d - 0.012) / 0.018); }
    return raise;
  }

  private buildTerrain() {
    const N = opts_q(this.opts.quality); const ext = 1.6;                        // the map square plus a margin of countryside
    const g = new THREE.PlaneGeometry(CITY_S * ext, CITY_S * ext, N, N);
    g.rotateX(-Math.PI / 2);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const dens = this.base.density; const dn = dens.n;
    const c = new THREE.Color();
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k); const z = pos.getZ(k);
      const u = x / CITY_S + 0.5; const v = z / CITY_S + 0.5;
      const inside = u >= 0 && u <= 1 && v >= 0 && v <= 1;
      const h = inside ? this.height(u, v) : Math.max(0, this.height(Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v))) * 0.8);
      pos.setY(k, h - 0.2);
      // colour: farmland green → forest on the hills → warm urban beige where buildings are dense
      const di = Math.min(dn - 1, Math.max(0, Math.floor(u * dn))); const dj = Math.min(dn - 1, Math.max(0, Math.floor(v * dn)));
      const d = inside ? dens.v[dj * dn + di] / 255 : 0;
      const hill = Math.min(1, h / 40);
      const n1 = Math.sin(x * 0.37) * Math.cos(z * 0.29) * 0.04 + Math.sin(x * 1.7 + z * 1.3) * 0.02;
      const dry = Math.max(0, Math.min(1, 0.5 + Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.013) * 0.9 + n1 * 4));
      c.setRGB(0.16 + n1, 0.3 + n1, 0.1);                  // irrigated green
      c.lerp(new THREE.Color(0.42, 0.3, 0.17), dry * 0.5);  // dry red-brown Kongu soil
      c.lerp(new THREE.Color(0.07, 0.19, 0.07), hill);      // Western Ghats forest
      c.lerp(new THREE.Color(0.42, 0.39, 0.35), Math.min(0.75, d * 1.4)); // city
      col.set([c.r, c.g, c.b], k * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat.ground); m.receiveShadow = true;
    this.group.add(m);
    // land use patches (parks, forests, industry) as tinted overlays on the plains
    const geos: Record<string, THREE.BufferGeometry[]> = {};
    for (const l of this.base.land) {
      if (!['park', 'forest', 'ind', 'air', 'farm', 'grass'].includes(l.k)) continue;
      const shape = new THREE.Shape(l.p.map(([u, v]) => new THREE.Vector2((u - 0.5) * CITY_S, (v - 0.5) * CITY_S)));
      const sg = new THREE.ShapeGeometry(shape); sg.deleteAttribute('uv'); sg.rotateX(Math.PI / 2); sg.translate(0, 0.02, 0);
      (geos[l.k] ||= []).push(sg);
    }
    const tint: Record<string, number> = { park: 0x4f8f3e, forest: 0x2d5a2a, ind: 0x8d8a86, air: 0x9a9c98, farm: 0x7d8a45, grass: 0x6f9a4a };
    for (const [k, list] of Object.entries(geos)) {
      const merged = mergeGeometries(list, false); if (!merged) continue;
      const mm = new THREE.MeshStandardMaterial({ color: tint[k], roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      const mesh = new THREE.Mesh(merged, mm); mesh.receiveShadow = true; this.group.add(mesh);
    }
  }

  private buildWater() {
    const list: THREE.BufferGeometry[] = [];
    for (const w of this.base.water) {
      const shape = new THREE.Shape(w.p.map(([u, v]) => new THREE.Vector2((u - 0.5) * CITY_S, (v - 0.5) * CITY_S)));
      const g = new THREE.ShapeGeometry(shape); g.deleteAttribute('uv'); g.rotateX(Math.PI / 2); g.translate(0, 0.15, 0); list.push(g);
    }
    for (const r of this.base.rivers) {
      const g = ribbon(r.p.map(([u, v]) => W(u, v)), 2.2, 0.15); if (g) list.push(g);
    }
    const merged = mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
    if (merged) { merged.computeVertexNormals(); const m = new THREE.Mesh(merged, mat.water); m.renderOrder = 1; this.group.add(m); }
  }

  private buildRoads() {
    const W1: THREE.BufferGeometry[] = []; const W2: THREE.BufferGeometry[] = []; const PAINT: THREE.BufferGeometry[] = []; const RAIL: THREE.BufferGeometry[] = [];
    const piers: THREE.Vector3[] = [];
    const width = [0, 2.4, 1.8, 1.25, 0.9];
    for (const r of this.base.roads) {
      const lift = r.b ? 3 : 0;
      const pts = r.p.map(([u, v]) => { const p = W(u, v); p.y = this.height(u, v) + lift; return p; });
      const g = ribbon(pts, width[r.c] || 0.8, 0.25);
      if (!g) continue;
      (r.c <= 2 ? W1 : W2).push(g);
      if (r.c <= 2) { const pg = ribbon(pts, 0.14, 0.3); if (pg) PAINT.push(pg); }
      if (r.b) for (let i = 0; i < pts.length; i += 2) piers.push(pts[i]);
    }
    for (const r of this.base.rail) {
      const pts = r.p.map(([u, v]) => { const p = W(u, v); p.y = this.height(u, v) + (r.b ? 2 : 0); return p; });
      const g = ribbon(pts, 0.8, 0.2); if (g) RAIL.push(g);
    }
    const add = (list: THREE.BufferGeometry[], m: THREE.Material, order: number) => {
      const merged = mergeGeometries(list, false); if (!merged) return;
      const mesh = new THREE.Mesh(merged, m); mesh.receiveShadow = true; mesh.renderOrder = order; this.group.add(mesh);
    };
    add(W2, mat.road2, 2); add(W1, mat.road1, 3); add(PAINT, mat.paint, 4); add(RAIL, mat.rail, 2);
    if (piers.length) {
      const pier = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 1, 1.2), mat.pillar, piers.length);
      const m4 = new THREE.Matrix4();
      piers.forEach((p, i) => { m4.compose(new THREE.Vector3(p.x, p.y / 2, p.z), new THREE.Quaternion(), new THREE.Vector3(1, Math.max(0.2, p.y), 1)); pier.setMatrixAt(i, m4); });
      pier.castShadow = false; this.group.add(pier);
    }
    // streetlights along the arterials (lit at dusk on the projector), sparse instancing
    const lamps: THREE.Vector3[] = [];
    for (const r of this.base.roads) if (r.c <= 2) for (let i = 0; i < r.p.length; i += 3) { const p = W(r.p[i][0], r.p[i][1]); p.y = this.height(r.p[i][0], r.p[i][1]); lamps.push(p); }
    if (lamps.length) {
      const lm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.12, 4.5, 4), mat.pillar, lamps.length);
      const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.4, 6, 4), mat.lamp, lamps.length);
      const m4 = new THREE.Matrix4();
      lamps.forEach((p, i) => {
        m4.makeTranslation(p.x + 2.2, p.y + 2.25, p.z); lm.setMatrixAt(i, m4);
        m4.makeTranslation(p.x + 2.2, p.y + 4.6, p.z); head.setMatrixAt(i, m4);
      });
      this.group.add(lm, head);
    }
  }

  /** LOD 2: the whole city as density blocks (cheap; seen from far and on the projector's wide shots) */
  private buildFar() {
    const { n, v } = this.base.density;
    const cells: [number, number, number][] = [];
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const d = v[j * n + i] / 255; if (d < 0.04) continue;
      const k = Math.min(3, Math.round(d * 6));
      for (let q = 0; q < k; q++) cells.push([(i + rnd()) / n, (j + rnd()) / n, d]);
    }
    const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
    const im = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ roughness: 0.85 }), cells.length);
    const m4 = new THREE.Matrix4(); const c = new THREE.Color(); const q = new THREE.Quaternion();
    cells.forEach(([u, vv, d], k) => {
      const p = W(u, vv); p.y = this.height(u, vv);
      const s = (0.6 + rnd() * 1.4) * K; const h = (0.12 + rnd() * 0.5 + d * 0.9) * HX * 0.4 * K;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
      m4.compose(p, q, new THREE.Vector3(s, h, s * (0.6 + rnd() * 0.8)));
      im.setMatrixAt(k, m4);
      const key = `${Math.floor(u * this.meta.tiles)}_${Math.floor(vv * this.meta.tiles)}`;
      const lst = this.farByTile.get(key) || []; lst.push({ i: k, m: m4.clone() }); this.farByTile.set(key, lst);
      im.setColorAt(k, c.setHSL(0.09 + rnd() * 0.05, 0.2 + rnd() * 0.15, 0.6 + rnd() * 0.16));
    });
    im.castShadow = false; im.receiveShadow = true;
    this.far = im; this.group.add(im);
  }

  /** Call every frame with the camera's ground focus: streams detailed building tiles around it. */
  update(focus: THREE.Vector3, camHeight: number, t: number) {
    if (!this.meta) return;
    // traffic
    if (this.cars) {
      const { mesh, paths, t: tt, v } = this.cars; const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion();
      for (let i = 0; i < paths.length; i++) {
        const P = paths[i]; tt[i] = (tt[i] + v[i] * 0.016) % P.len;
        let k = 1; while (k < P.cum.length - 1 && P.cum[k] < tt[i]) k++;
        const a = P.pts[k - 1]; const b = P.pts[k]; const f = (tt[i] - P.cum[k - 1]) / Math.max(1e-6, P.cum[k] - P.cum[k - 1]);
        const x = a.x + (b.x - a.x) * f; const z = a.z + (b.z - a.z) * f;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(b.x - a.x, b.z - a.z));
        m4.compose(new THREE.Vector3(x, a.y + 0.5, z), q, new THREE.Vector3(1, 1, 1)); mesh.setMatrixAt(i, m4);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.far) this.far.visible = true;
    const T = this.meta.tile_m / UNIT_M;                       // 100 units per tile
    const ti = Math.floor((focus.x + CITY_S / 2) / T); const tj = Math.floor((focus.z + CITY_S / 2) / T);
    const r = camHeight > 900 ? 0 : camHeight > 450 ? Math.min(1, this.radius) : this.radius;
    const key = `${ti}_${tj}_${r}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const want = new Set<string>();
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) want.add(`${ti + di}_${tj + dj}`);
    for (const [k, o] of this.tiles) if (!want.has(k) && o !== 'loading') { this.farShow(k, true); this.group.remove(o); (o as THREE.Mesh).geometry?.dispose(); o.traverse((c: any) => c.geometry?.dispose()); this.tiles.delete(k); }
    for (const k of want) if (!this.tiles.has(k) && this.meta.index[k]) this.loadTile(k);
    void t;
  }

  private farShow(k: string, show: boolean) {
    const lst = this.farByTile.get(k); if (!lst || !this.far) return;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const e of lst) this.far.setMatrixAt(e.i, show ? e.m : zero);
    this.far.instanceMatrix.needsUpdate = true;
  }

  private async loadTile(k: string) {
    this.tiles.set(k, 'loading');
    try {
      const buf = await (await fetch(`${BASE}tiles/${k}.bin`)).arrayBuffer();
      if (this.disposed || !this.tiles.has(k)) return;
      const obj = this.buildTile(k, buf);
      if (this.tiles.get(k) !== 'loading') { obj.traverse((c: any) => c.geometry?.dispose()); return; }
      this.tiles.set(k, obj); this.group.add(obj);
      this.farShow(k, false);
    } catch { this.tiles.delete(k); }
  }

  /** LOD 0/1: real OSM footprints extruded, one merged mesh per tile; local roads as one ribbon mesh. */
  private buildTile(k: string, buf: ArrayBuffer) {
    const [ti, tj] = k.split('_').map(Number);
    const dv = new DataView(buf); let o = 4;
    const TU = this.meta.tile_m / UNIT_M; const ox = ti * TU - CITY_S / 2; const oz = tj * TU - CITY_S / 2;   // tile origin in units
    const nb = dv.getUint32(o, true); o += 4;
    const pos: number[] = []; const col: number[] = []; const idx: number[] = [];
    const tanks: THREE.Vector3[] = [];
    const c = new THREE.Color();
    let seed = ti * 7919 + tj * 104729;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // painted concrete: cream, pale yellow, pale pink, white, sky blue, terracotta; industry blue-grey
    const PAL = [[0.11, 0.32, 0.78], [0.14, 0.38, 0.72], [0.98, 0.25, 0.78], [0.1, 0.06, 0.86], [0.56, 0.3, 0.72], [0.04, 0.42, 0.6], [0.58, 0.1, 0.62]];
    for (let b = 0; b < nb; b++) {
      const n = dv.getUint8(o); const hM = dv.getUint8(o + 1); const ty = dv.getUint8(o + 2) & 127; o += 3;
      const pts: THREE.Vector2[] = [];
      for (let i = 0; i < n; i++) { pts.push(new THREE.Vector2(ox + dv.getInt16(o, true) / 10 / UNIT_M, oz + dv.getInt16(o + 2, true) / 10 / UNIT_M)); o += 4; }
      if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse();
      const cx = pts.reduce((s, p) => s + p.x, 0) / n; const cz = pts.reduce((s, p) => s + p.y, 0) / n;
      const base = this.height(cx / CITY_S + 0.5, cz / CITY_S + 0.5);
      const h = Math.max(0.2, (hM / UNIT_M) * HX);
      const p0 = PAL[ty === 6 || ty === 7 ? 6 : ty === 5 ? 3 : ty === 3 || ty === 4 ? 4 : Math.floor(rnd() * 6)];
      c.setHSL(p0[0] + (rnd() - 0.5) * 0.03, p0[1], p0[2] - rnd() * 0.12);
      const roof = (h < 0.9 && rnd() < 0.35) ? new THREE.Color().setHSL(0.03, 0.5, 0.38) : new THREE.Color().setHSL(0.1, 0.05, 0.55 + rnd() * 0.12);
      // walls
      const start = pos.length / 3;
      for (let i = 0; i < n; i++) {
        const a = pts[i]; const bb = pts[(i + 1) % n]; const v = pos.length / 3;
        pos.push(a.x, base, a.y, bb.x, base, bb.y, bb.x, base + h, bb.y, a.x, base + h, a.y);
        const shade = 0.78 + 0.22 * Math.abs(Math.sin(Math.atan2(bb.y - a.y, bb.x - a.x) + 0.6));
        for (let q = 0; q < 4; q++) col.push(c.r * shade, c.g * shade, c.b * shade);
        idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
      }
      // roof
      const tris = THREE.ShapeUtils.triangulateShape(pts, []);
      const rv = pos.length / 3;
      for (const p of pts) { pos.push(p.x, base + h, p.y); col.push(roof.r, roof.g, roof.b); }
      for (const t of tris) idx.push(rv + t[0], rv + t[2], rv + t[1]);
      if (rnd() < 0.25 && h > 0.5) tanks.push(new THREE.Vector3(cx, base + h, cz));
      void start;
    }
    const grp = new THREE.Group();
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat.bld); m.castShadow = false; m.receiveShadow = true; grp.add(m);
    }
    // the black Sintex water tank on every other roof
    if (tanks.length) {
      const tm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.13, 0.26, 7), mat.tank, tanks.length);
      const mt = new THREE.Matrix4();
      tanks.forEach((p, i) => { mt.makeTranslation(p.x, p.y + 0.18, p.z); tm.setMatrixAt(i, mt); });
      grp.add(tm);
    }
    // local streets
    const nr = dv.getUint32(o, true); o += 4;
    const roads: THREE.BufferGeometry[] = [];
    for (let r = 0; r < nr; r++) {
      const cls = dv.getUint8(o); const n = dv.getUint16(o + 1, true); o += 3;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < n; i++) { const x = ox + dv.getInt16(o, true) / 10 / UNIT_M; const z = oz + dv.getInt16(o + 2, true) / 10 / UNIT_M; o += 4; pts.push(new THREE.Vector3(x, this.height(x / CITY_S + 0.5, z / CITY_S + 0.5), z)); }
      const g = ribbon(pts, cls === 5 ? 0.6 : 0.4, 0.12); if (g) roads.push(g);
    }
    const mr = mergeGeometries(roads, false);
    if (mr) { const m = new THREE.Mesh(mr, mat.roadMinor); m.receiveShadow = true; m.renderOrder = 1; grp.add(m); }
    // a few trees in the gaps of the tile
    const nt = Math.min(400, Math.round(nb * 0.4) + 60);
    const trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), mat.tree, nt);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < nt; i++) {
      const x = ox + rnd() * TU; const z = oz + rnd() * TU; const y = this.height(x / CITY_S + 0.5, z / CITY_S + 0.5);
      const s = 0.6 + rnd() * 0.7; m4.compose(new THREE.Vector3(x, y + 0.5 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s * 1.1, s)); trees.setMatrixAt(i, m4);
    }
    trees.castShadow = false; grp.add(trees);
    return grp;
  }

  /** LOD 0 landmark silhouettes (exterior only, artistic) */
  private buildLandmarks(list: Landmark[]) {
    for (const l of list) {
      const p = W(l.uv[0], l.uv[1]); p.y = this.height(l.uv[0], l.uv[1]);
      const g = new THREE.Group(); g.position.copy(p); g.name = `lm_${l.id}`; g.scale.setScalar(K * 0.8);
      if (l.kind === 'tower_d') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 4.2, 1.1), mat.glassGold); body.position.y = 2.1; body.castShadow = true;
        const core = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.6, 1.2), mat.concrete); core.position.set(0.55, 2.3, 0);
        const crown = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.15, 1.2), mat.concrete); crown.position.y = 4.25;
        const band = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.12, 1.15), new THREE.MeshBasicMaterial({ color: 0x41e0ff })); band.position.y = 0.85 * 4.2 * 5 / 6;   // the 5th floor glows
        g.add(body, core, crown, band);
      } else if (l.kind === 'itpark') {
        for (const [dx, dz, h] of [[-1.6, -0.4, 2.8], [-1.6, 1.0, 2.4], [1.6, 1.2, 3.0], [0, 1.9, 2.2]] as const) {
          const t = new THREE.Mesh(new THREE.BoxGeometry(1.1, h, 0.9), mat.glass); t.position.set(dx, h / 2, dz); t.castShadow = true;
          const fr = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.1, 0.94), mat.concrete); fr.position.set(dx, h, dz);
          g.add(t, fr);
        }
      } else if (l.kind === 'airport') {
        const run = new THREE.Mesh(new THREE.BoxGeometry(29, 0.05, 0.6), mat.runway); run.rotation.y = -0.14; run.position.y = 0.06;
        const term = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 1.1), mat.glass); term.position.set(0, 0.25, 2.2);
        const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 2.8, 16, 1, false, 0, Math.PI), mat.concrete); roof.rotation.z = Math.PI / 2; roof.scale.set(1, 1, 0.28); roof.position.set(0, 0.5, 2.2);
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.6, 8), mat.concrete); tower.position.set(1.8, 0.8, 1.4);
        const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.22, 0.3, 8), mat.glass); cab.position.set(1.8, 1.7, 1.4);
        g.add(run, term, roof, tower, cab);
      } else if (l.kind === 'station') {
        const hall = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 0.8), mat.roofRed); hall.position.y = 0.25;
        const clock = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.2, 0.4), mat.concrete); clock.position.set(0, 0.6, 0.2);
        for (let i = -2; i <= 2; i++) { const pl = new THREE.Mesh(new THREE.BoxGeometry(4, 0.06, 0.18), mat.concrete); pl.position.set(0, 0.08, -0.8 + i * 0.35); g.add(pl); }
        g.add(hall, clock);
      } else if (l.kind === 'mall') {
        const box = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 1.6), mat.concrete); box.position.y = 0.45; box.castShadow = true;
        const front = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.6, 0.1), mat.glass); front.position.set(0, 0.5, 0.82);
        g.add(box, front);
      } else if (l.kind === 'expo') {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat.concrete); dome.scale.y = 0.45;
        g.add(dome);
      } else if (l.kind === 'temple') {
        for (let k = 0; k < 5; k++) { const tier = new THREE.Mesh(new THREE.BoxGeometry(1 - k * 0.17, 0.32, 0.7 - k * 0.11), mat.temple); tier.position.y = 0.16 + k * 0.3; g.add(tier); }
        const top = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 6), new THREE.MeshStandardMaterial({ color: 0xf3c34a, metalness: 0.6, roughness: 0.3 })); top.position.y = 1.7; g.add(top);
      } else if (l.kind === 'flyover') {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.06, 6, 40), new THREE.MeshBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0.6 })); ring.rotation.x = Math.PI / 2; ring.position.y = 1.1;
        g.add(ring);
      }
      g.traverse((c: any) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
      this.group.add(g);
    }
  }

  /** vehicles as environmental scenery: cars running along the highways */
  private buildTraffic() {
    const paths = this.base.roads.filter((r) => r.c <= 2 && r.p.length >= 3).map((r) => {
      const pts = r.p.map(([u, v]) => { const p = W(u, v); p.y = this.height(u, v) + (r.b ? 3 : 0); return p; });
      const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
      return { pts, len: cum[cum.length - 1], cum };
    }).filter((p) => p.len > 30);
    if (!paths.length) return;
    const n = Math.min(this.opts.quality === 'low' ? 90 : 260, paths.length * 3);
    const chosen = Array.from({ length: n }, (_, i) => paths[(i * 7919) % paths.length]);
    const g = new THREE.BoxGeometry(0.7, 0.5, 1.5);
    const mesh = new THREE.InstancedMesh(g, mat.car, n);
    const c = new THREE.Color();
    const t = new Float32Array(n); const v = new Float32Array(n);
    for (let i = 0; i < n; i++) { t[i] = (i * 13.37) % chosen[i].len; v[i] = 2 + ((i * 37) % 10) / 3; mesh.setColorAt(i, c.setHSL(((i * 0.137) % 1), 0.5, 0.5)); }
    this.cars = { mesh, paths: chosen, t, v };
    this.group.add(mesh);
  }

  dispose() {
    this.disposed = true;
    this.group.traverse((c: any) => { c.geometry?.dispose?.(); });
    this.scene.remove(this.group);
  }
}
