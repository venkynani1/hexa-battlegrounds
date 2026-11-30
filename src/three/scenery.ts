// Scenery for the Coimbatore campus edition: every other real building footprint around India Land Tech Park
// (OpenStreetMap, public/maps/cbe/scenery.json) extruded in the Siruseri style, the neighbourhood streets,
// and the area names floating over their localities. Loaded after the playable world; purely visual.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Opts = { S: number; quality: string; places: { name: string; x: number; y: number; kind: string }[]; W: (x: number, y: number) => THREE.Vector3;
  /** walk-in buildings (padded) and ground-level game places: no scenery building may stand on them */
  avoidRects: { x0: number; y0: number; x1: number; y1: number }[]; avoidPts: { x: number; y: number }[] };
type Data = { b: { p: number[][]; h: number; t: number; n?: string }[]; r: { w: number; p: number[][] }[] };

// pastel plaster, cream and brick: what the streets of Saravanampatti and Keeranatham look like from above
const WALLS = [0xf1ece1, 0xe9dfc9, 0xf3e2b8, 0xe7c9b0, 0xd9e4ea, 0xf0d6d6, 0xe2e8d4, 0xcfd6dc, 0xf4efe7, 0xc98f6b];
const CHUNKS = 4;

function windowTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(40,58,78,0.78)'; g.fillRect(12, 16, 40, 24);           // a window per bay and storey
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(12, 16, 40, 3);
  g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, 58, 64, 6);                 // floor-slab line
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function areaLabel(text: string, sub: string): THREE.Sprite {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d')!;
  g.font = '800 54px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.strokeStyle = 'rgba(10,16,28,0.75)'; g.strokeText(text.toUpperCase(), 256, 54); g.fillStyle = '#ffffff'; g.fillText(text.toUpperCase(), 256, 54);
  g.font = '600 26px system-ui, sans-serif'; g.lineWidth = 6; g.strokeText(sub, 256, 102); g.fillStyle = '#ffd56b'; g.fillText(sub, 256, 102);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  s.scale.set(96, 24, 1); s.renderOrder = 5;
  return s;
}

export function buildScenery(scene: THREE.Scene, o: Opts) {
  const group = new THREE.Group(); group.name = 'scenery'; scene.add(group);
  let dead = false;
  const tex = windowTex();
  const wallMat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const streetMat = new THREE.MeshStandardMaterial({ color: 0x4a4e55, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1 });
  const mats = [wallMat, roofMat, streetMat];

  // area names over their localities
  for (const p of o.places) {
    const c = o.W(p.x, p.y);
    const s = areaLabel(p.name, p.kind === 'area' ? 'Coimbatore' : p.kind === 'campus' ? 'Campus' : '');
    s.position.set(c.x, p.kind === 'area' ? 70 : 50, c.z); group.add(s);
  }

  fetch('/maps/cbe/scenery.json').then((r) => r.json()).then((d: Data) => {
    if (dead) return;
    const lowEnd = o.quality === 'low';
    const S = o.S; const col = new THREE.Color();
    const bins: { walls: THREE.BufferGeometry[]; roofs: THREE.BufferGeometry[]; streets: THREE.BufferGeometry[] }[] =
      Array.from({ length: CHUNKS * CHUNKS }, () => ({ walls: [], roofs: [], streets: [] }));
    const binOf = (x: number, y: number) => Math.min(CHUNKS - 1, Math.max(0, Math.floor(x * CHUNKS))) + Math.min(CHUNKS - 1, Math.max(0, Math.floor(y * CHUNKS))) * CHUNKS;
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

    for (const b of d.b) {
      let pts = b.p; if (pts.length > 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts = pts.slice(0, -1);
      if (pts.length < 3) continue;
      let cx = 0; let cy = 0; for (const [x, y] of pts) { cx += x; cy += y; } cx /= pts.length; cy /= pts.length;
      const xs = pts.map((q) => q[0]); const ys = pts.map((q) => q[1]); const bx0 = Math.min(...xs); const bx1 = Math.max(...xs); const by0 = Math.min(...ys); const by1 = Math.max(...ys);
      const pad = 6 / S; const pr = 10 / S;
      if (o.avoidRects.some((r) => bx1 > r.x0 - pad && bx0 < r.x1 + pad && by1 > r.y0 - pad && by0 < r.y1 + pad)) continue;
      if (o.avoidPts.some((q) => q.x > bx0 - pr && q.x < bx1 + pr && q.y > by0 - pr && q.y < by1 + pr)) continue;
      // phones: drop the smallest sheds far from the action
      if (lowEnd && pts.length <= 4 && rnd() < 0.25) continue;
      const h = Math.max(4, Math.min(48, b.h * 1.05));
      const wc = col.setHex(WALLS[Math.floor(rnd() * WALLS.length)]).clone().multiplyScalar(0.92 + rnd() * 0.1);
      const v2 = pts.map(([x, y]) => { const p = o.W(x, y); return new THREE.Vector2(p.x, p.z); });
      // walls: one quad per side; u along the wall (a bay every 4.5 units), v per storey (3.5 units)
      const pos: number[] = []; const uv: number[] = []; const cl: number[] = [];
      for (let i = 0; i < v2.length; i++) {
        const a = v2[i]; const c = v2[(i + 1) % v2.length]; const L = a.distanceTo(c); const u1 = Math.max(1, Math.round(L / 4.5)); const vv = Math.max(1, Math.round(h / 3.5));
        pos.push(a.x, 0, a.y, c.x, 0, c.y, c.x, h, c.y, a.x, 0, a.y, c.x, h, c.y, a.x, h, a.y);
        uv.push(0, 0, u1, 0, u1, vv, 0, 0, u1, vv, 0, vv);
        for (let k = 0; k < 6; k++) { const shade = k === 2 || k === 4 || k === 5 ? 1 : 0.8; cl.push(wc.r * shade, wc.g * shade, wc.b * shade); }
      }
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); wg.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
      wg.computeVertexNormals();
      // roof: the footprint, a little lighter grey with a parapet tint
      const tris = THREE.ShapeUtils.triangulateShape(v2, []);
      const rp: number[] = []; const rc: number[] = []; const rg = 0.72 + rnd() * 0.14;
      for (const t of tris) for (const k of [t[0], t[2], t[1]]) { rp.push(v2[k].x, h, v2[k].y); rc.push(rg, rg * 0.98, rg * 0.95); }
      const roof = new THREE.BufferGeometry();
      roof.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); roof.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3));
      roof.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(rp.length / 3).fill(0).flatMap(() => [0, 1, 0]), 3));
      const bin = bins[binOf(cx, cy)]; bin.walls.push(wg); bin.roofs.push(roof);
    }

    // neighbourhood streets: flat ribbons with rounded joins (a disc at every bend)
    for (const r of d.r) {
      const w = Math.max(3.2, r.w * S);
      const pos: number[] = [];
      for (let i = 0; i < r.p.length - 1; i++) {
        const a = o.W(r.p[i][0], r.p[i][1]); const b = o.W(r.p[i + 1][0], r.p[i + 1][1]);
        const dx = b.x - a.x; const dz = b.z - a.z; const L = Math.hypot(dx, dz) || 1; const nx = (-dz / L) * w / 2; const nz = (dx / L) * w / 2;
        pos.push(a.x + nx, 0.2, a.z + nz, b.x + nx, 0.2, b.z + nz, b.x - nx, 0.2, b.z - nz, a.x + nx, 0.2, a.z + nz, b.x - nx, 0.2, b.z - nz, a.x - nx, 0.2, a.z - nz);
        if (i > 0) for (let k = 0; k < 8; k++) { const t0 = (k / 8) * Math.PI * 2; const t1 = ((k + 1) / 8) * Math.PI * 2; pos.push(a.x, 0.2, a.z, a.x + Math.cos(t1) * w / 2, 0.2, a.z + Math.sin(t1) * w / 2, a.x + Math.cos(t0) * w / 2, 0.2, a.z + Math.sin(t0) * w / 2); }
      }
      if (!pos.length) continue;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill(0).flatMap(() => [0, 1, 0]), 3));
      const m = r.p[Math.floor(r.p.length / 2)]; bins[binOf(m[0], m[1])].streets.push(g);
    }

    for (const bin of bins) {
      const add = (gs: THREE.BufferGeometry[], mat: THREE.Material, shadow: boolean) => {
        if (!gs.length) return; const g = mergeGeometries(gs, false); gs.forEach((x) => x.dispose()); if (!g) return;
        g.computeBoundingSphere(); const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.castShadow = shadow && !lowEnd; mesh.matrixAutoUpdate = false; group.add(mesh);
      };
      add(bin.streets, streetMat, false); add(bin.walls, wallMat, false); add(bin.roofs, roofMat, false);
    }
  }).catch(() => { /* scenery is decoration: the game plays without it */ });

  return {
    dispose() {
      dead = true; scene.remove(group);
      group.traverse((x: any) => { if (x.geometry) x.geometry.dispose(); if (x.material?.map && x.isSprite) { x.material.map.dispose(); x.material.dispose(); } });
      mats.forEach((m) => m.dispose()); tex.dispose();
    },
  };
}
