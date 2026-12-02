// The flight's captain and the squads waiting at the gate, for the boarding beat. Low-poly, built from
// primitives (no assets): white shirt with four-bar epaulettes, dark tie, navy trousers, peaked cap.
// 1 unit ≈ 1 m; a figure stands 1.8 tall with its feet at y = 0 and faces −z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Part = { g: THREE.BufferGeometry; c: number };

/** several coloured primitives → one mesh (one draw call) */
function merged(parts: Part[], shadows: boolean) {
  const geos = parts.map(({ g, c }) => {
    const n = g.index ? g.toNonIndexed() : g;
    const col = new THREE.Color(c); const count = n.getAttribute('position').count;
    const a = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    n.setAttribute('color', new THREE.BufferAttribute(a, 3));
    n.deleteAttribute('uv');
    return n;
  });
  const m = new THREE.Mesh(mergeGeometries(geos, false)!, new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.castShadow = shadows;
  return m;
}
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

const SKIN = 0xc98f65; const NAVY = 0x16233f; const WHITE = 0xf6f8fb; const GOLD = 0xf2c230; const BLACK = 0x14161a;

export type Pilot = THREE.Group & { userData: { legL: THREE.Object3D; legR: THREE.Object3D; armL: THREE.Object3D; armR: THREE.Object3D; body: THREE.Object3D } };

/** The captain: cap, white shirt, epaulettes, tie, flight bag in the right hand. */
export function makePilot(shadows = false): Pilot {
  const g = new THREE.Group() as Pilot;
  const body = merged([
    { g: box(0.52, 0.62, 0.3, 0, 1.2, 0), c: WHITE },                    // shirt
    { g: box(0.5, 0.12, 0.29, 0, 0.86, 0), c: NAVY },                    // belt line
    { g: box(0.09, 0.44, 0.02, 0, 1.24, -0.16), c: BLACK },              // tie
    { g: box(0.14, 0.05, 0.02, 0, 1.47, -0.16), c: BLACK },              // tie knot
    { g: box(0.1, 0.04, 0.02, -0.14, 1.36, -0.16), c: GOLD },            // wings badge
    { g: box(0.2, 0.05, 0.3, -0.27, 1.53, 0), c: NAVY },                 // epaulettes …
    { g: box(0.2, 0.05, 0.3, 0.27, 1.53, 0), c: NAVY },
    ...[-0.1, -0.035, 0.03, 0.095].flatMap((z) => [-0.27, 0.27].map((x) => ({ g: box(0.2, 0.012, 0.035, x, 1.561, z), c: GOLD }))), // … four gold bars each
    { g: new THREE.CylinderGeometry(0.07, 0.08, 0.1, 8).translate(0, 1.56, 0), c: SKIN },              // neck
    { g: new THREE.SphereGeometry(0.17, 12, 10).translate(0, 1.74, 0), c: SKIN },                       // head
    { g: new THREE.CylinderGeometry(0.185, 0.18, 0.08, 14).translate(0, 1.86, 0), c: NAVY },            // cap band
    { g: new THREE.CylinderGeometry(0.235, 0.19, 0.075, 14).translate(0, 1.935, 0), c: WHITE },         // cap crown
    { g: new THREE.CylinderGeometry(0.2, 0.2, 0.015, 14, 1, false, Math.PI * 0.5, Math.PI).translate(0, 1.825, -0.07), c: BLACK }, // visor
    { g: box(0.09, 0.07, 0.02, 0, 1.875, -0.185), c: GOLD },             // cap badge
  ], shadows);
  g.add(body);
  const limb = (parts: Part[], x: number, y: number) => { const p = new THREE.Group(); p.position.set(x, y, 0); p.add(merged(parts, shadows)); g.add(p); return p; };
  const leg = (x: number) => limb([{ g: box(0.2, 0.84, 0.22, 0, -0.42, 0), c: NAVY }, { g: box(0.2, 0.08, 0.32, 0, -0.84, -0.05), c: BLACK }], x, 0.88);
  const arm = (x: number, bag: boolean) => limb([
    { g: box(0.15, 0.3, 0.17, 0, -0.14, 0), c: WHITE }, { g: box(0.12, 0.34, 0.13, 0, -0.45, 0), c: SKIN },
    ...(bag ? [{ g: box(0.14, 0.34, 0.46, 0, -0.84, 0), c: BLACK }, { g: box(0.145, 0.03, 0.47, 0, -0.74, 0), c: GOLD }] : []),
  ], x, 1.48);
  g.userData = { legL: leg(-0.13), legR: leg(0.13), armL: arm(-0.34, false), armR: arm(0.34, true), body };
  return g;
}

/** walk cycle: `phase` advances by 2π per two steps; `amount` 0 = standing, 1 = full stride */
export function posePilot(p: Pilot, phase: number, amount: number) {
  const s = Math.sin(phase) * 0.6 * amount;
  p.userData.legL.rotation.x = s; p.userData.legR.rotation.x = -s;
  p.userData.armL.rotation.x = -s * 0.8; p.userData.armR.rotation.x = s * 0.25;
  p.userData.body.position.y = Math.abs(Math.cos(phase)) * 0.035 * amount;
}

/** A squad member waiting at the gate: one mesh, shirt in the squad colour. */
export function makeTraveller(color: THREE.ColorRepresentation, seed: number, shadows = false) {
  const c = new THREE.Color(color).getHex();
  const hair = [0x1c1410, 0x2e2018, 0x0f0f12, 0x4a3324][seed % 4];
  const skin = [0xc98f65, 0xa9714b, 0xe0ac86, 0x8a5a3c][(seed >> 2) % 4];
  const h = 0.94 + ((seed * 37) % 10) / 100;
  const m = merged([
    { g: box(0.2, 0.84, 0.22, -0.13, 0.42, 0), c: 0x2a3140 }, { g: box(0.2, 0.84, 0.22, 0.13, 0.42, 0), c: 0x2a3140 },
    { g: box(0.52, 0.62, 0.3, 0, 1.2, 0), c },
    { g: box(0.14, 0.6, 0.16, -0.34, 1.2, 0), c }, { g: box(0.14, 0.6, 0.16, 0.34, 1.2, 0), c },
    { g: new THREE.SphereGeometry(0.17, 10, 8).translate(0, 1.72, 0), c: skin },
    { g: new THREE.SphereGeometry(0.18, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 1.74, 0.01), c: hair },
    { g: box(0.36, 0.44, 0.16, 0, 1.22, 0.23), c: 0x3b4252 },                                           // backpack
  ], shadows);
  m.scale.setScalar(h);
  return m;
}
