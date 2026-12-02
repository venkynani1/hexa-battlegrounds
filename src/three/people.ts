// Captain on foot (rigged character, see rig.ts), parachute, the drop plane and gun tracers. All built in code (no assets).
// Scale: 1 world unit ≈ 1 m (a buggy is ~4.5 long, a person 1.8 tall).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Character } from './rig';

const mat = (c: THREE.ColorRepresentation, o: { rough?: number; metal?: number; emissive?: number; ei?: number } = {}) =>
  new THREE.MeshStandardMaterial({ color: c, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0.05, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 0 });



const plateCache = new Map<string, THREE.Texture>();
function numberTex(n: number, color: string) {
  const key = `${n}|${color}`;
  let t = plateCache.get(key);
  if (t) return t;
  const c = document.createElement('canvas'); c.width = 64; c.height = 48;
  const g = c.getContext('2d')!;
  g.fillStyle = color; g.fillRect(0, 0, 64, 48);
  g.fillStyle = '#ffffff'; g.font = '900 34px Rajdhani, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(n), 32, 26);
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  plateCache.set(key, t);
  return t;
}

export type Avatar = THREE.Group & { userData: { char: Character; aimAt?: number; firedAt?: number; lastFired?: number } };

/** The squad's captain on foot: an original rigged character in the squad colour, number on the back. */
export function makeAvatar(opts: { color: string; number: number }): Avatar {
  const char = new Character({ color: opts.color, number: opts.number, plate: numberTex(opts.number, opts.color) });
  const g = char.root as Avatar;
  g.userData = { char };
  return g;
}

/** Drive the character from what the game already decided: ground speed (m/s), free fall, canopy, aiming, knocked. */
export function animateAvatar(a: Avatar, dt: number, s: { speed: number; fall?: boolean; chute?: boolean; flare?: boolean; landing?: boolean; aiming?: boolean; down?: boolean; reduced?: boolean }) {
  const u = a.userData;
  const fired = !!u.firedAt && u.firedAt !== u.lastFired;
  u.lastFired = u.firedAt;
  u.char.update(dt, { ...s, fired });
}

export function disposeAvatar(a: Avatar) { a.userData.char?.dispose(); }

/**
 * A ram-air parachute (the rectangular wing skydivers fly): nine cells in the squad colour and white, arched
 * span-wise, with suspension lines gathered to two risers at the shoulders and a slider on the lines.
 * The group's origin is the harness point between the shoulders; the wing flies about 5.7 m above it.
 * userData.wing / .lines / .slider are animated by the world (inflation, breathing, steering).
 */
export function makeChute(color: string) {
  const g = new THREE.Group();
  const CELLS = 9; const SPAN = 7.6; const CHORD = 3.1; const R = 6.2; const TOP = 5.7; // arc radius and height of the wing's crown
  const half = (SPAN / 2) / R; // half angle of the arc
  const squad = new THREE.Color(color); const white = new THREE.Color(0xf4f4f0); const dark = squad.clone().multiplyScalar(0.55);
  const pos: number[] = []; const col: number[] = []; const idx: number[] = [];
  // each cell: a slightly bulged top skin, a flat bottom skin, an open nose (dark) and a rib each side
  const at = (u: number, v: number, top: boolean): [number, number, number] => {
    const th = (u * 2 - 1) * half; const thick = top ? 0.42 * Math.sin(Math.min(1, v * 1.25) * Math.PI) ** 0.6 * (1 - v * 0.55) + 0.03 : 0;
    const r = R + thick; return [Math.sin(th) * r, TOP - R + Math.cos(th) * r, (v - 0.4) * CHORD];
  };
  const quad = (a: number[], b: number[], c: number[], d: number[], cl: THREE.Color) => {
    const n = pos.length / 3; pos.push(...a, ...b, ...c, ...d); for (let k = 0; k < 4; k++) col.push(cl.r, cl.g, cl.b); idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  const V = 5;
  for (let c = 0; c < CELLS; c++) {
    const u0 = c / CELLS; const u1 = (c + 1) / CELLS; const um = (u0 + u1) / 2; const cl = c % 2 ? white : squad;
    for (let k = 0; k < V; k++) {
      const v0 = k / V; const v1 = (k + 1) / V;
      // the top skin billows between the ribs: the middle of a cell sits a little higher
      const bulge = (p: [number, number, number]): number[] => [p[0], p[1] + 0.14, p[2]];
      quad(at(u0, v0, true), at(um, v0, true).map((x, i) => (i === 1 ? x + 0.14 : x)), bulge(at(um, v1, true)), at(u0, v1, true), cl);
      quad(at(um, v0, true).map((x, i) => (i === 1 ? x + 0.14 : x)), at(u1, v0, true), at(u1, v1, true), bulge(at(um, v1, true)), cl);
      quad(at(u0, v1, false), at(u1, v1, false), at(u1, v0, false), at(u0, v0, false), cl.clone().multiplyScalar(0.8));
    }
    quad(at(u0, 0, false), at(u1, 0, false), at(u1, 0, true), at(u0, 0, true), dark); // open nose
  }
  for (let c = 0; c <= CELLS; c++) { // ribs
    const u = c / CELLS;
    for (let k = 0; k < V; k++) quad(at(u, k / V, false), at(u, (k + 1) / V, false), at(u, (k + 1) / V, true), at(u, k / V, true), dark);
  }
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wingGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  wingGeo.setIndex(idx); wingGeo.computeVertexNormals();
  const wing = new THREE.Mesh(wingGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide, flatShading: true }));
  wing.castShadow = true; wing.frustumCulled = false;
  // stabilisers: the small panels hanging at the wing tips
  for (const sx of [-1, 1]) {
    const e = at(sx < 0 ? 0 : 1, 0.5, false); const st = new THREE.Mesh(new THREE.PlaneGeometry(CHORD * 0.6, 0.7), new THREE.MeshStandardMaterial({ color: squad, roughness: 0.8, side: THREE.DoubleSide }));
    st.position.set(e[0] + sx * 0.05, e[1] - 0.36, 0.2); st.rotation.y = Math.PI / 2; st.rotation.x = sx * -half * 0.9; wing.add(st);
  }
  g.add(wing);
  // lines: four rows (A–D) along the chord × five across the span each side, gathered into two risers
  const lp: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) {
    const riser = new THREE.Vector3(sx * 0.24, 0.05, 0); const link = new THREE.Vector3(sx * 0.3, 1.25, 0);
    lp.push(riser, link);
    for (let c = 0; c < 5; c++) for (const v of [0.05, 0.35, 0.65, 0.95]) {
      const u = 0.5 + sx * (0.06 + (c / 4) * 0.44); const p = at(u, v, false);
      lp.push(link, new THREE.Vector3(p[0], p[1], p[2]));
    }
  }
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lp), new THREE.LineBasicMaterial({ color: 0x20252b, transparent: true, opacity: 0.8 }));
  lines.frustumCulled = false; g.add(lines);
  const slider = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.55), new THREE.MeshStandardMaterial({ color: white, roughness: 0.9, side: THREE.DoubleSide }));
  slider.rotation.x = -Math.PI / 2; slider.position.y = 1.3; g.add(slider);
  g.userData = { wing, lines, slider };
  return g;
}

/** The drop plane: a big transport with four engines and lights. Faces −z. */
export function makePlane() {
  const g = new THREE.Group();
  const hullM = mat(0xdfe4ea, { rough: 0.35, metal: 0.5 });
  const darkM = mat(0x4a5562, { rough: 0.5, metal: 0.4 });
  const fus = new THREE.Mesh(new THREE.CapsuleGeometry(2.6, 26, 6, 16), hullM); fus.rotation.x = Math.PI / 2; g.add(fus);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.64, 2.64, 22, 16, 1, true, -0.4, 0.8), mat(0x1e8fd6, { rough: 0.4 })); stripe.rotation.x = Math.PI / 2; g.add(stripe);
  // swept, tapered wings and tailplane (an airliner, like the one in the take-off footage)
  const swept = (span: number, root: number, tip: number, sweep: number, thick: number) => {
    const geo = new THREE.BoxGeometry(span, thick, root, 8, 1, 1); const pa = geo.getAttribute('position');
    for (let i = 0; i < pa.count; i++) {
      const u = Math.abs(pa.getX(i)) / (span / 2);
      pa.setZ(i, pa.getZ(i) * (1 - u * (1 - tip / root)) + u * sweep); pa.setY(i, pa.getY(i) * (1 - u * 0.5) + u * 0.9);
    }
    geo.computeVertexNormals(); return geo;
  };
  const wing = new THREE.Mesh(swept(44, 8, 2.4, 6, 0.6), hullM); wing.position.set(0, -0.6, -1); g.add(wing);
  const tailW = new THREE.Mesh(swept(16, 3.6, 1.4, 2.5, 0.35), hullM); tailW.position.set(0, 1.6, 12.5); g.add(tailW);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), hullM); nose.rotation.x = -Math.PI / 2; nose.scale.set(1, 1.5, 1); nose.position.set(0, 0, -15.6); g.add(nose);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7, 4.5), mat(0x1e8fd6, { rough: 0.4 })); fin.position.set(0, 5, 13.5); g.add(fin);
  // two turbofans under the wings: nacelle, dark intake, a pylon up to the wing
  for (const x of [-8.5, 8.5]) {
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.15, 5.2, 16), hullM); eng.rotation.x = Math.PI / 2; eng.position.set(x, -2.1, -3.2); g.add(eng);
    const intake = new THREE.Mesh(new THREE.CircleGeometry(1.2, 16), darkM); intake.position.set(x, -2.1, -5.82); intake.rotation.y = Math.PI; g.add(intake);
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.4, 3), hullM); pylon.position.set(x, -1.1, -2.4); g.add(pylon);
    const fan = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 0.06), darkM); fan.position.set(x, -2.1, -5.7); fan.name = 'prop'; g.add(fan);
  }
  // cabin windows: 18 panes, one mesh
  const panes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) for (const sx of [-1, 1]) panes.push(new THREE.PlaneGeometry(0.6, 0.5).rotateY(sx * Math.PI / 2).translate(sx * 2.62, 0.9, -9 + i * 2.2));
  g.add(new THREE.Mesh(mergeGeometries(panes, false)!, new THREE.MeshBasicMaterial({ color: 0x9fd8ff })));
  const red = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3333 })); red.position.set(-22, 0.6, -1); g.add(red);
  const grn = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: 0x33ff66 })); grn.position.set(22, 0.6, -1); g.add(grn);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })); beacon.position.set(0, -2.7, 0); beacon.name = 'beacon'; g.add(beacon);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}

export function animatePlane(p: THREE.Object3D, t: number) {
  p.children.forEach((c) => { if (c.name === 'prop') c.rotation.z = t * 40; if (c.name === 'beacon') c.visible = Math.sin(t * 6) > 0.6; });
}
