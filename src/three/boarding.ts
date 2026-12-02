// The boarding beat (the few seconds between the host's Start and take-off): the aircraft at the stand,
// the squads waiting on the apron, and the captain walking up the air stairs, stepping in, door closing.
// Purely presentational: the caller feeds it the seconds since boarding opened (server clock) and the
// length of the beat; nothing here can delay the match. Primitives only, no assets.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { currentQuality, disposeTree, PRESETS } from './quality';
import { animatePlane, makePlane } from './people';
import { makePilot, makeTraveller, Pilot, posePilot } from './pilot';

const PLANE_Y = 4.2;            // fuselage centre line above the apron
const DOOR_Z = -9;              // the forward door, on the +x side
const SILL = PLANE_Y - 0.9;     // door sill = top of the stairs
const TOP_X = 4.0;              // where the steps meet the platform
const FOOT_X = 10.2;            // the foot of the stairs
const START_X = 16.5;           // where the captain walks in from

const ease = (k: number) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };

/** what the beat is showing at k = elapsed / length (also used for the caption) */
export function boardingStep(k: number): 'walk' | 'stairs' | 'enter' | 'door' | 'closed' {
  return k < 0.3 ? 'walk' : k < 0.74 ? 'stairs' : k < 0.84 ? 'enter' : k < 1 ? 'door' : 'closed';
}

function colored(parts: { g: THREE.BufferGeometry; c: number }[]) {
  return mergeGeometries(parts.map(({ g, c }) => {
    const n = g.index ? g.toNonIndexed() : g; const col = new THREE.Color(c); const count = n.getAttribute('position').count;
    const a = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    n.setAttribute('color', new THREE.BufferAttribute(a, 3)); n.deleteAttribute('uv');
    return n;
  }), false)!;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

function sign(text: string, sub: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 192;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0b2a4a'; g.fillRect(0, 0, 512, 192);
  g.fillStyle = '#ffd23d'; g.fillRect(0, 0, 512, 14);
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '800 92px Rajdhani, system-ui, sans-serif'; g.fillText(text, 256, 84);
  g.fillStyle = '#9fd8ff'; g.font = '700 40px Rajdhani, system-ui, sans-serif'; g.fillText(sub, 256, 154);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: t }));
}

export class BoardingStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.5, 900);
  private plane = makePlane();
  private pilot: Pilot;
  private door = new THREE.Group();
  private stairs = new THREE.Group();
  private beacon: THREE.Mesh;
  private raf = 0;
  private ro: ResizeObserver;
  private tight = false;
  private aim = new THREE.Vector3(8, 2, DOOR_Z);
  private tmp = new THREE.Vector3();
  /** seconds since boarding opened, and the length of the beat (both from the server clock) */
  elapsed = 0; length = 4;

  constructor(private canvas: HTMLCanvasElement, opts: { gate?: number; colors?: string[] } = {}) {
    const q = PRESETS[currentQuality()];
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(q.maxDpr, window.devicePixelRatio || 1));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = q.shadows; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const sc = this.scene;
    // an environment for reflections: metal and glass otherwise render near-black
    { const pm = new THREE.PMREMGenerator(r); sc.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
    sc.background = new THREE.Color(0xa9cfee);
    sc.fog = new THREE.Fog(0xc4dcef, 120, 620);
    sc.add(new THREE.HemisphereLight(0xe6f2ff, 0x7c8068, 1.35));
    const sun = new THREE.DirectionalLight(0xfff0d2, 2.4); sun.position.set(26, 40, -34);
    if (q.shadows) {
      sun.castShadow = true; sun.shadow.mapSize.set(q.shadowSize, q.shadowSize); sun.shadow.bias = -0.0012;
      const s = sun.shadow.camera; s.left = -30; s.right = 30; s.top = 30; s.bottom = -30; s.near = 5; s.far = 140;
    }
    sc.add(sun);

    // the apron, its markings and the terminal behind the aircraft
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshLambertMaterial({ color: 0x8b9097 }));
    apron.rotation.x = -Math.PI / 2; apron.receiveShadow = true; sc.add(apron);
    const marks = new THREE.Mesh(colored([
      { g: box(0.35, 0.02, 80, 0, 0.02, 0), c: 0xf2c230 },                                  // lead-in line under the fuselage
      { g: box(16, 0.02, 0.35, 0, 0.02, -19), c: 0xf2c230 },                                // stop bar
      { g: box(13, 0.02, 0.25, 12.6, 0.02, DOOR_Z - 1.3), c: 0xffffff }, { g: box(13, 0.02, 0.25, 12.6, 0.02, DOOR_Z + 1.3), c: 0xffffff }, // the walkway to the stairs
      ...Array.from({ length: 9 }, (_, i) => ({ g: box(0.7, 0.02, 2.6, 7.4 + i * 1.3, 0.015, DOOR_Z), c: i % 2 ? 0x8b9097 : 0xe9edf2 })),
    ]), new THREE.MeshBasicMaterial({ vertexColors: true }));
    sc.add(marks);
    const glass = new THREE.MeshStandardMaterial({ color: 0x3f6f95, roughness: 0.2, metalness: 0.6 });
    const wall = new THREE.MeshStandardMaterial({ color: 0xe4e9ef, roughness: 0.6 });
    const term = new THREE.Mesh(new THREE.BoxGeometry(22, 15, 190), [glass, glass, wall, wall, wall, wall]); term.position.set(-52, 7.5, 30); sc.add(term);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(27, 1.2, 196), wall); roof.position.set(-51, 15.6, 30); sc.add(roof);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3, 42, 10), wall); tower.position.set(-70, 21, 118); sc.add(tower);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 4.2, 5, 10), glass); cab.position.set(-70, 44, 118); sc.add(cab);
    const gate = sign(`GATE ${opts.gate || 1}`, 'NOW BOARDING'); gate.position.set(19.5, 5.2, DOOR_Z + 5.4); gate.scale.set(6.4, 2.4, 1); sc.add(gate);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 4.2, 6), new THREE.MeshLambertMaterial({ color: 0x4a5562 })); pole.position.set(19.5, 2.1, DOOR_Z + 5.4); sc.add(pole);

    // the aircraft at the stand (nose towards −z), on its gear, forward door open
    this.plane.position.y = PLANE_Y;
    const gear = new THREE.Mesh(colored([
      ...[[0, -11.5], [-3.1, 1.2], [3.1, 1.2]].flatMap(([x, z]) => [
        { g: new THREE.CylinderGeometry(0.16, 0.16, 1.9, 8).translate(x, -2.9, z), c: 0xb9c0c9 },
        { g: new THREE.CylinderGeometry(0.62, 0.62, 0.5, 14).rotateZ(Math.PI / 2).translate(x - 0.36, -3.58, z), c: 0x1b1d21 },
        { g: new THREE.CylinderGeometry(0.62, 0.62, 0.5, 14).rotateZ(Math.PI / 2).translate(x + 0.36, -3.58, z), c: 0x1b1d21 },
      ]),
      { g: box(0.16, 2.0, 1.12, 2.6, 0.1, DOOR_Z), c: 0x0c1118 },                           // the open doorway
      { g: box(0.05, 2.16, 1.28, 2.585, 0.1, DOOR_Z), c: 0x1e8fd6 },                        // door frame
    ]), new THREE.MeshLambertMaterial({ vertexColors: true }));
    gear.castShadow = q.shadows; this.plane.add(gear);
    const panel = new THREE.Mesh(colored([
      { g: box(0.09, 2.0, 1.12, 0, 0, -0.56), c: 0xdfe4ea }, { g: box(0.1, 0.34, 0.4, 0, 0.5, -0.56), c: 0x9fd8ff }, { g: box(0.1, 0.1, 0.5, 0, -0.1, -0.56), c: 0x4a5562 },
    ]), new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.door.add(panel); this.door.position.set(2.7, 0.1, DOOR_Z + 0.56); this.plane.add(this.door);   // hinged on its aft edge
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
    this.beacon.position.set(0, 2.9, 0); this.plane.add(this.beacon);
    sc.add(this.plane);

    // air stairs: platform at the sill, twelve steps down to the apron, side panels and hand rails
    const N = 12; const rise = SILL / N; const run = (FOOT_X - TOP_X) / N;
    const st: { g: THREE.BufferGeometry; c: number }[] = [{ g: box(TOP_X - 2.72, 0.14, 1.7, (TOP_X + 2.72) / 2, SILL - 0.07, DOOR_Z), c: 0xc9cfd6 }];
    for (let i = 0; i < N; i++) {
      const y = SILL - (i + 1) * rise;
      st.push({ g: box(run + 0.04, 0.1, 1.6, TOP_X + (i + 0.5) * run, y + rise - 0.05, DOOR_Z), c: i % 2 ? 0xc9cfd6 : 0xaab2bc });
      st.push({ g: box(0.06, 0.11, 1.6, TOP_X + i * run + 0.03, y + rise - 0.05, DOOR_Z), c: 0xf2c230 });
    }
    const len = Math.hypot(FOOT_X - TOP_X, SILL); const ang = Math.atan2(SILL, FOOT_X - TOP_X);
    for (const dz of [-0.84, 0.84]) {
      st.push({ g: new THREE.BoxGeometry(len, 1.0, 0.06).translate(0, -0.42, 0).rotateZ(-ang).translate((TOP_X + FOOT_X) / 2, SILL / 2, DOOR_Z + dz), c: 0xf4f6f9 });
      st.push({ g: new THREE.BoxGeometry(len, 0.07, 0.07).rotateZ(-ang).translate((TOP_X + FOOT_X) / 2, SILL / 2 + 1.05, DOOR_Z + dz), c: 0x1e8fd6 });
      st.push({ g: box(TOP_X - 2.72, 0.07, 0.07, (TOP_X + 2.72) / 2, SILL + 1.05, DOOR_Z + dz), c: 0x1e8fd6 });
      for (let i = 0; i <= 4; i++) {
        const x = TOP_X + (i / 4) * (FOOT_X - TOP_X - 0.2); const y = SILL - (i / 4) * (SILL - 0.1);
        st.push({ g: box(0.06, 1.05, 0.06, x, y + 0.52, DOOR_Z + dz), c: 0x8d97a3 });
      }
    }
    st.push({ g: box(3.4, 0.5, 1.9, 5.6, 0.55, DOOR_Z), c: 0x2f6f9a });                      // the stair truck's chassis
    st.push({ g: box(0.16, SILL - 0.8, 0.16, 4.2, (SILL - 0.8) / 2 + 0.6, DOOR_Z - 0.7), c: 0x8d97a3 }, { g: box(0.16, SILL - 0.8, 0.16, 4.2, (SILL - 0.8) / 2 + 0.6, DOOR_Z + 0.7), c: 0x8d97a3 });
    for (const [x, z] of [[4.4, -0.95], [4.4, 0.95], [6.8, -0.95], [6.8, 0.95]]) st.push({ g: new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12).rotateX(Math.PI / 2).translate(x, 0.36, DOOR_Z + z), c: 0x1b1d21 });
    const stairs = new THREE.Mesh(colored(st), new THREE.MeshLambertMaterial({ vertexColors: true }));
    stairs.castShadow = q.shadows; stairs.receiveShadow = q.shadows;
    this.stairs.add(stairs); sc.add(this.stairs);

    // the squads at the gate: a few travellers per squad colour, beside the walkway, facing the stairs
    const cols = (opts.colors?.length ? opts.colors : ['#ffc23d', '#33a8ff', '#ff4d4d', '#2fd67b', '#b07cff', '#ff8a3d']).slice(0, 16);
    const per = cols.length <= 6 ? 3 : cols.length <= 10 ? 2 : 1;
    let n = 0;
    cols.forEach((c, i) => {
      for (let k = 0; k < per; k++) {
        const t = makeTraveller(c, i * 7 + k * 3 + 1, q.shadows);
        const col = n % 8; const row = Math.floor(n / 8); n++;
        t.position.set(11.4 + col * 1.15 + ((i * 13 + k * 5) % 5) * 0.08, 0, DOOR_Z + 2.1 + row * 1.05 + ((i * 7 + k) % 3) * 0.12);
        t.rotation.y = Math.PI * 0.72 + (((i + k) * 29) % 9 - 4) * 0.06;                     // looking towards the aircraft door
        sc.add(t);
      }
    });
    // a belt barrier between them and the walkway
    const belt: { g: THREE.BufferGeometry; c: number }[] = [{ g: box(10.4, 0.07, 0.03, 15.6, 0.95, DOOR_Z + 1.55), c: 0x1e8fd6 }];
    for (let i = 0; i <= 4; i++) belt.push({ g: new THREE.CylinderGeometry(0.05, 0.05, 1.0, 6).translate(10.4 + i * 2.6, 0.5, DOOR_Z + 1.55), c: 0x4a5562 }, { g: new THREE.CylinderGeometry(0.2, 0.2, 0.05, 10).translate(10.4 + i * 2.6, 0.03, DOOR_Z + 1.55), c: 0x4a5562 });
    sc.add(new THREE.Mesh(colored(belt), new THREE.MeshLambertMaterial({ vertexColors: true })));

    this.pilot = makePilot(q.shadows); this.pilot.scale.setScalar(1.12); this.pilot.rotation.y = Math.PI / 2; sc.add(this.pilot);

    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas);
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  private resize() {
    const w = this.canvas.clientWidth || 1; const h = this.canvas.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
    // keep the same width of apron in view on every shape of screen (stairs + door + the captain's walk)
    // small screens (the card on a phone) frame the stairs and follow the captain instead of showing the whole stand
    this.tight = w < 640;
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(this.tight ? 22 : 33)) / (w / h));
    this.camera.fov = Math.min(80, Math.max(30, THREE.MathUtils.radToDeg(half * 2)));
    this.camera.updateProjectionMatrix();
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    if (document.hidden) return;
    const k = Math.max(0, this.elapsed / Math.max(0.5, this.length));
    const p = this.pilot; const z = DOOR_Z;
    let stride = 1;
    if (k < 0.3) { p.position.set(START_X + (FOOT_X - START_X) * (k / 0.3), 0, z); }
    else if (k < 0.74) { const c = (k - 0.3) / 0.44; p.position.set(FOOT_X + (TOP_X - FOOT_X) * c, SILL * c, z); }
    else if (k < 0.84) { const c = (k - 0.74) / 0.1; p.position.set(TOP_X + (1.9 - TOP_X) * c, SILL, z); stride = 0.7; }
    p.visible = k < 0.84;
    // about two steps a second whatever the length of the beat
    posePilot(p, (this.elapsed * Math.PI * 2 * 2.1) % (Math.PI * 2), stride);
    this.door.rotation.y = -1.85 * (1 - ease((k - 0.84) / 0.16));
    // once the door is shut the beacon flashes and the stairs pull away
    this.beacon.visible = k >= 1 && Math.sin(now / 90) > 0.2;
    this.stairs.position.x = k > 1 ? Math.min(9, ease((k - 1) * 0.8) * 9) : 0;
    animatePlane(this.plane, k >= 0.95 ? now / 1000 : 0);
    const push = ease(Math.min(1, k));
    if (this.tight) {
      const px = k < 0.84 ? Math.min(11.5, Math.max(3.2, p.position.x)) : 3.2; const py = k < 0.84 ? p.position.y : SILL;
      this.aim.lerp(this.tmp.set(px * 0.7 + 1.6, py * 0.62 + 1.5, z), 0.12);
      this.camera.position.set(11.6 - push * 1.4, 3.3 + push * 0.9, -22.5 + push * 2);
      this.camera.lookAt(this.aim);
    } else {
      this.camera.position.set(15.5 - push * 2.2, 3.5 + push * 0.5, -28 + push * 3.2);
      this.camera.lookAt(7.6 - push * 1.2, 2.5 + push * 0.4, z);
    }
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    cancelAnimationFrame(this.raf); this.ro.disconnect();
    disposeTree(this.scene);
    this.renderer.dispose();
  }
}
