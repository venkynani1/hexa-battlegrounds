// The flight from Chennai International Airport to Hexaware Siruseri, as one cinematic driven by
// progress p (0 → 1): taxi and take-off on runway 07, climb out over the city, cruise above the
// clouds along the coast (OMR), then descend towards the campus. Primitives only, no assets.
// The take-off (also the stand-in whenever the real take-off clip is not available): the aircraft
// accelerates down the runway on its gear, rotates, lifts off, tucks the gear away and climbs out,
// with runway rumble in the camera and a synthesised engine note.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { currentQuality, PRESETS, reducedMotion } from './quality';
import { animatePlane, makePlane } from './people';
import { audioGraph } from '../lib/sound';

const LEN = 5200;          // runway start → campus, in world units
const CRUISE = 260;
const ROTATE = 0.14;       // nose-up angle at lift-off
const ROLL = 0.13; const CLIMB = 0.32;   // the same marks flightPath uses

/** engines: 0 = silent, 1 = take-off power */
export function enginePower(p: number) {
  if (p <= 0) return 0.3;
  if (p < ROLL) return 0.45 + 0.55 * Math.min(1, (p / ROLL) * 2.2);
  if (p < CLIMB) return 1 - 0.45 * ((p - ROLL) / (CLIMB - ROLL));
  return Math.max(0, 0.55 * (1 - (p - CLIMB) / 0.08));   // fades into the cruise (the cabin has its own ambience)
}

/** landing gear for the drop plane (people.ts builds the airframe): nose leg and two main legs, in the plane's own space */
function makeGear() {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z] of [[0, -11.5], [-3.1, 1.2], [3.1, 1.2]]) {
    parts.push(new THREE.CylinderGeometry(0.17, 0.17, 1.9, 8).translate(x, -3.1, z));
    for (const dx of [-0.36, 0.36]) parts.push(new THREE.CylinderGeometry(0.62, 0.62, 0.5, 12).rotateZ(Math.PI / 2).translate(x + dx, -3.99, z));
  }
  const g = new THREE.Mesh(mergeGeometries(parts, false)!, new THREE.MeshLambertMaterial({ color: 0x23262b }));
  g.name = 'gear';
  return g;
}

/** A turboprop note that follows the throttle. Uses the game's own audio graph (silent until the player has tapped once; follows mute and volume). */
class EngineSound {
  private n: { src: AudioBufferSourceNode; osc: OscillatorNode; lp: BiquadFilterNode; gain: GainNode; ctx: AudioContext } | null = null;
  set(power: number) {
    if (!this.n) {
      if (power <= 0.01) return;
      const g = audioGraph(); if (!g) return;
      const { ctx, master } = g;
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = buf.getChannelData(0); let last = 0;
      for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      const og = ctx.createGain(); og.gain.value = 0.16;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      const gain = ctx.createGain(); gain.gain.value = 0;
      src.connect(lp); osc.connect(og).connect(lp); lp.connect(gain).connect(master);
      src.start(); osc.start();
      this.n = { src, osc, lp, gain, ctx };
    }
    const { ctx, osc, lp, gain } = this.n; const t = ctx.currentTime;
    gain.gain.setTargetAtTime(0.5 * power, t, 0.25);
    osc.frequency.setTargetAtTime(52 + 64 * power, t, 0.3);
    lp.frequency.setTargetAtTime(160 + 900 * power, t, 0.3);
  }
  stop() {
    const n = this.n; this.n = null; if (!n) return;
    try { n.gain.gain.setTargetAtTime(0, n.ctx.currentTime, 0.1); n.src.stop(n.ctx.currentTime + 0.5); n.osc.stop(n.ctx.currentTime + 0.5); } catch { /* already stopped */ }
  }
}

function cityTex(seed: number) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const g = c.getContext('2d')!;
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#c9cdd3'; g.fillRect(0, 0, 64, 128);
  for (let y = 6; y < 124; y += 10) for (let x = 5; x < 60; x += 9) { g.fillStyle = rnd() < 0.5 ? '#5e7da0' : '#8aa4bf'; g.fillRect(x, y, 6, 6); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** where the plane is at progress p (x along the route, y altitude) and its pitch */
export function flightPath(p: number) {
  const roll = 0.13; const climb = 0.32; const descend = 0.8;
  // the roll: full power, then the nose comes up for the last quarter of it (rotation) before the wheels leave
  if (p < roll) { const k = p / roll; const rot = Math.max(0, (k - 0.74) / 0.26); return { x: 120 + k * k * 520, y: 2.6, pitch: ROTATE * rot * rot * (3 - 2 * rot), phase: 'Take-off roll' }; }
  if (p < climb) { const k = (p - roll) / (climb - roll); return { x: 640 + k * 900, y: 2.6 + (CRUISE - 2.6) * (1 - Math.cos(k * Math.PI)) / 2, pitch: ROTATE * (1 - k) + 0.2 * Math.sin(k * Math.PI), phase: 'Climbing out of Chennai' }; }
  if (p < descend) { const k = (p - climb) / (descend - climb); return { x: 1540 + k * 2900, y: CRUISE, pitch: 0, phase: 'Cruising along OMR' }; }
  const k = (p - descend) / (1 - descend);
  return { x: 4440 + k * 760, y: CRUISE - 110 * k, pitch: -0.08 * Math.sin(k * Math.PI), phase: 'Approaching Hexaware Siruseri' };
}

export class FlightStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(48, 1, 1, 9000);
  private plane = makePlane();
  private clouds: THREE.Sprite[] = [];
  private raf = 0;
  private ro: ResizeObserver;
  private camPos = new THREE.Vector3(60, 12, 40);
  private gear = makeGear();
  private engine = new EngineSound();
  private still = reducedMotion();
  progress = 0;

  constructor(private canvas: HTMLCanvasElement, campus?: string) {
    const cbe = campus === 'coimbatore';
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: PRESETS[currentQuality()].antialias, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(PRESETS[currentQuality()].maxDpr, window.devicePixelRatio || 1));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
    const sc = this.scene;
    // an environment for reflections: metal and glass otherwise render near-black
    { const pm = new THREE.PMREMGenerator(r); sc.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
    sc.background = new THREE.Color(0x9fc9ec);
    sc.fog = new THREE.Fog(0xb9d6ee, 600, 3600);
    sc.add(new THREE.HemisphereLight(0xdcefff, 0x5a6b48, 1.3));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.2); sun.position.set(-400, 800, 300); sc.add(sun);

    // land, sea and the coastline running along the route
    const land = new THREE.Mesh(new THREE.PlaneGeometry(9000, 3000), new THREE.MeshLambertMaterial({ color: 0x7f9a5a }));
    land.rotation.x = -Math.PI / 2; land.position.set(2600, 0, -900); sc.add(land);
    // Siruseri: the flight follows the coast; Coimbatore: inland over the Kongu plains towards the Western Ghats
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 3000), cbe ? new THREE.MeshLambertMaterial({ color: 0x8a8a52 }) : new THREE.MeshStandardMaterial({ color: 0x2f74a8, roughness: 0.25, metalness: 0.2 }));
    sea.rotation.x = -Math.PI / 2; sea.position.set(2600, -0.5, 1900); sc.add(sea);
    const beach = new THREE.Mesh(new THREE.PlaneGeometry(9000, 60), new THREE.MeshLambertMaterial({ color: 0xe9d7a8 }));
    beach.rotation.x = -Math.PI / 2; beach.position.set(2600, 0.2, 420); if (!cbe) sc.add(beach);
    if (cbe) {
      // the Western Ghats rising behind Coimbatore
      const hm = new THREE.MeshLambertMaterial({ color: 0x2f5a2c, flatShading: true });
      for (let i = 0; i < 26; i++) {
        const hgt = 160 + ((i * 97) % 230); const cone = new THREE.Mesh(new THREE.ConeGeometry(260 + ((i * 53) % 200), hgt, 7), hm);
        cone.position.set(5400 + ((i * 131) % 900), hgt / 2 - 5, -1500 + ((i * 337) % 3000)); sc.add(cone);
      }
    }

    // the airport: runway with markings, taxiway, terminal and tower
    const rw = new THREE.Mesh(new THREE.PlaneGeometry(1500, 46), new THREE.MeshLambertMaterial({ color: 0x3a3d42 }));
    rw.rotation.x = -Math.PI / 2; rw.position.set(700, 0.3, 0); sc.add(rw);
    const markM = new THREE.MeshBasicMaterial({ color: 0xf2f2f2 });
    for (let x = 0; x < 1440; x += 40) { const m = new THREE.Mesh(new THREE.PlaneGeometry(22, 1.2), markM); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.35, 0); sc.add(m); }
    for (let k = -3; k <= 3; k++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(26, 2), markM); m.rotation.x = -Math.PI / 2; m.position.set(-30, 0.35, k * 5.5); sc.add(m); }
    const term = new THREE.Mesh(new THREE.BoxGeometry(360, 22, 60), new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.3, metalness: 0.4 }));
    term.position.set(380, 11, -170); sc.add(term);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(40, 40, 360, 20, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x9fb4c8, roughness: 0.4, metalness: 0.5 }));
    roof.rotation.z = Math.PI / 2; roof.scale.set(1, 1, 0.4); roof.position.set(380, 22, -170); sc.add(roof);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(5, 7, 70, 10), new THREE.MeshStandardMaterial({ color: 0xe8e8e8 })); tower.position.set(700, 35, -120); sc.add(tower);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(11, 9, 9, 10), new THREE.MeshStandardMaterial({ color: 0x2a4a66, metalness: 0.5, roughness: 0.2 })); cab.position.set(700, 74, -120); sc.add(cab);
    const sign = labelSprite(cbe ? 'COIMBATORE · CJB' : 'CHENNAI · MAA', '#0b2a4a', '#ffffff'); sign.position.set(380, 48, -140); sign.scale.set(120, 22, 1); sc.add(sign);

    // the city under the climb-out and cruise
    const texes = [cityTex(11), cityTex(57), cityTex(91)];
    const mats = texes.map((t) => new THREE.MeshLambertMaterial({ map: t }));
    const box = new THREE.BoxGeometry(1, 1, 1);
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const m of mats) {
      const inst = new THREE.InstancedMesh(box, m, 380);
      const d = new THREE.Object3D();
      for (let i = 0; i < 380; i++) {
        const x = 1100 + rnd() * 3500; const z = -1100 + rnd() * 1450;
        const h = 10 + Math.pow(rnd(), 2.2) * (x < 2600 ? 110 : 55);
        d.position.set(x, h / 2, z + (Math.abs(z) < 90 ? 200 : 0)); d.scale.set(14 + rnd() * 24, h, 14 + rnd() * 24); d.updateMatrix();
        inst.setMatrixAt(i, d.matrix);
      }
      sc.add(inst);
    }
    // the road to the campus (Siruseri: OMR; Coimbatore: Avinashi Road / Sathy Road)
    const road = new THREE.Mesh(new THREE.PlaneGeometry(5000, 16), new THREE.MeshLambertMaterial({ color: 0x55585e }));
    road.rotation.x = -Math.PI / 2; road.position.set(2900, 0.4, 140); sc.add(road);

    // the campus at the end of the route
    const camp = new THREE.Group(); camp.position.set(5150, 0, 0);
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(560, 560), new THREE.MeshLambertMaterial({ color: 0x5f9a46 })); lawn.rotation.x = -Math.PI / 2; lawn.position.y = 0.3; camp.add(lawn);
    // facades with rows of windows (not plain boxes)
    const fac = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d')!;
      g.fillStyle = '#e9ecef'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#3d6c92'; for (let y = 6; y < 64; y += 16) g.fillRect(0, y, 64, 8);
      g.fillStyle = 'rgba(0,0,0,0.12)'; for (let x = 0; x < 64; x += 8) g.fillRect(x, 0, 1, 64);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 2); return t; })();
    const bm = new THREE.MeshStandardMaterial({ color: 0xffffff, map: fac, roughness: 0.5 }); const gm = new THREE.MeshStandardMaterial({ color: cbe ? 0xc9b37a : 0x2f6f9a, roughness: 0.15, metalness: cbe ? 0.8 : 0.5 });
    for (const [x, z, w, h, d] of [[-130, -120, 120, 34, 70], [90, -150, 140, 40, 80], [140, 90, 120, 30, 90], [-120, 120, 90, 26, 70], [0, 10, 70, 20, 60]] as number[][]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [bm, bm, bm, bm, gm, gm]); b.position.set(x, h / 2, z); camp.add(b);
    }
    const hx = labelSprite('HEXAWARE', '#ffffff', '#1e8fd6'); hx.position.set(0, 70, 0); hx.scale.set(150, 30, 1); camp.add(hx);
    sc.add(camp);

    // clouds
    const cloudTex = (() => {
      const c = document.createElement('canvas'); c.width = 128; c.height = 128; const g = c.getContext('2d')!;
      for (let i = 0; i < 9; i++) { const gr = g.createRadialGradient(30 + Math.random() * 68, 40 + Math.random() * 48, 2, 64, 64, 50); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    for (let i = 0; i < 70; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.6, depthWrite: false }));
      sp.position.set(1200 + Math.random() * 3600, 120 + Math.random() * 60, (Math.random() < 0.5 ? -1 : 1) * (300 + Math.random() * 600)); sp.scale.setScalar(120 + Math.random() * 140); // clear of the camera's path
      sc.add(sp); this.clouds.push(sp);
    }
    this.plane.scale.setScalar(1.3);
    this.plane.add(this.gear);
    sc.add(this.plane);

    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas);
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  private resize() {
    const w = this.canvas.clientWidth || 1; const h = this.canvas.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
    this.camera.fov = h > w ? 62 : 46; this.camera.updateProjectionMatrix();
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    if (document.hidden) return;
    const p = Math.max(0, Math.min(1, this.progress));
    const f = flightPath(p);
    this.plane.position.set(f.x, f.y + 3.4, 0);
    this.plane.rotation.set(0, -Math.PI / 2, 0);
    this.plane.rotateX(f.pitch);
    animatePlane(this.plane, now / 1000);
    // gear up: the legs swing away in the first part of the climb
    const up = Math.min(1, Math.max(0, (p - ROLL - 0.012) / 0.05));
    this.gear.visible = up < 1;
    this.gear.position.y = up * 1.7; this.gear.scale.y = 1 - up * 0.75;
    this.engine.set(enginePower(p));
    // chase camera: low beside the runway, then behind and above in the air
    const air = Math.min(1, Math.max(0, (p - 0.08) / 0.2));
    const want = new THREE.Vector3(f.x - 70 - air * 60, f.y + 10 + air * 34, 46 + air * 20);
    this.camPos.lerp(want, 0.08);
    this.camera.position.copy(this.camPos);
    // runway rumble: grows with speed, gone a moment after the wheels leave the ground
    const rumble = this.still ? 0 : p < ROLL ? 0.15 + 0.85 * (p / ROLL) : Math.max(0, 1 - (p - ROLL) / 0.035);
    if (rumble > 0) {
      const t = now / 1000;
      this.camera.position.x += Math.sin(t * 61) * 0.22 * rumble;
      this.camera.position.y += (Math.sin(t * 47 + 1.3) * 0.34 + Math.sin(t * 113) * 0.12) * rumble;
    }
    this.camera.lookAt(f.x + 40 + air * 80, f.y - air * 28, 0);
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    cancelAnimationFrame(this.raf); this.ro.disconnect();
    this.engine.stop();
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry?.dispose?.(); });
    this.renderer.dispose();
  }
}

function labelSprite(text: string, color: string, bg: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, 512, 96);
  g.fillStyle = color; g.font = '800 58px Rajdhani, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: t }));
}
