// Original sound effects synthesised with the Web Audio API — no audio files,
// nothing licensed. Audio starts only after the player taps (browser policy).
import { store } from './api';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = store.get('hb_muted') === '1';
let volume = Number(store.get('hb_volume') ?? '0.8');
/** perceived loudness: the slider is squared so its middle sounds like the middle */
const level = (v: number) => v * v;
let noiseBuf: AudioBuffer | null = null;

export function unlockAudio() {
  try {
    if (!ctx) {
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx!.createGain();
      master.gain.value = muted ? 0 : level(volume);
      // safety limiter: everything can be loud, nothing can clip, however many sounds stack up
      const lim = ctx!.createDynamicsCompressor();
      lim.threshold.value = -6; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.1;
      master.connect(lim).connect(ctx!.destination);
      // one shared 2 s noise buffer (a random start each time) instead of a new buffer per sound
      noiseBuf = ctx!.createBuffer(1, ctx!.sampleRate * 2, ctx!.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    // iOS: play through the ringer switch (Safari 16.4+), and come back after a call or a screen lock ('interrupted')
    try { const as = (navigator as any).audioSession; if (as && as.type !== 'playback') as.type = 'playback'; } catch { /* older Safari */ }
    if (ctx!.state !== 'running') ctx!.resume().catch(() => {});
  } catch { /* audio unavailable */ }
}

export const audioReady = () => !!ctx && ctx.state === 'running';
/** the shared audio graph for the ambience layer (null until the player has tapped once) */
export const audioGraph = () => (ctx && master && ctx.state === 'running' ? { ctx, master } : null);
export const isMuted = () => muted;
export const getVolume = () => volume;

export function setMuted(m: boolean) {
  muted = m;
  store.set('hb_muted', m ? '1' : '0');
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : level(volume), ctx.currentTime, 0.02);
}
export function setVolume(v: number) {
  volume = v;
  store.set('hb_volume', String(v));
  if (master && ctx && !muted) master.gain.setTargetAtTime(level(v), ctx.currentTime, 0.02);
}

// one-shots sit about 10 dB higher than before (the limiter keeps stacks clean); sounds asked for while the
// context is suspended are dropped, not queued to fire all at once on resume
const BOOST = 3.2;
function tone(freq: number, dur: number, opts: { type?: OscillatorType; at?: number; gain?: number; to?: number } = {}) {
  if (!ctx || !master || muted || ctx.state !== 'running') return;
  const t0 = ctx.currentTime + (opts.at || 0);
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = opts.type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.min(1, (opts.gain ?? 0.25) * BOOST), t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(dur: number, { at = 0, gain = 0.15, filter = 800, band = false } = {}) {
  if (!ctx || !master || muted || !noiseBuf || ctx.state !== 'running') return;
  const t0 = ctx.currentTime + at;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf; src.loop = dur > 1.8;
  const f = ctx.createBiquadFilter();
  f.type = band ? 'bandpass' : 'lowpass';
  f.frequency.value = filter;
  const g = ctx.createGain();
  g.gain.setValueAtTime(Math.min(1, gain * BOOST), t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0, Math.random() * 1.5); src.stop(t0 + dur + 0.05);
}
/** a gunshot: the high crack every gun has, then the gun's own body; a little random pitch/level per shot */
function gun(crackGain: number, body: () => void) {
  noise(0.014, { gain: crackGain, filter: 5000, band: true });
  body();
}
const vary = (v: number, k = 0.04) => v * (1 - k + Math.random() * 2 * k);

export const sfx = {
  tap: () => tone(660, 0.06, { type: 'triangle', gain: 0.12 }),
  success: () => { tone(523, 0.12, { type: 'triangle' }); tone(659, 0.12, { type: 'triangle', at: 0.1 }); tone(988, 0.25, { type: 'triangle', at: 0.2 }); },
  fail: () => { tone(220, 0.18, { type: 'sawtooth', gain: 0.12 }); tone(160, 0.3, { type: 'sawtooth', at: 0.15, gain: 0.12 }); },
  mission: () => { tone(392, 0.1, { type: 'square', gain: 0.08 }); tone(784, 0.18, { type: 'square', at: 0.1, gain: 0.08 }); },
  loot: () => { [0, 0.07, 0.14, 0.21].forEach((at, i) => tone(700 + i * 180, 0.12, { type: 'triangle', at, gain: 0.12 })); },
  enemy: () => { tone(880, 0.15, { type: 'square', gain: 0.16 }); tone(880, 0.15, { type: 'square', at: 0.25, gain: 0.16 }); },
  /** each gun has its own voice: a sniper's deep crack, a shotgun's boom, an SMG's light snap */
  weapon: (id = 'pistol') => {
    const g = vary(1, 0.08);
    if (id.includes('sniper')) gun(0.5 * g, () => { noise(0.8, { gain: 0.3 * g, filter: 700 }); tone(vary(90), 0.6, { type: 'sawtooth', to: 34, gain: 0.2 * g }); });
    else if (id.includes('shotgun')) gun(0.35 * g, () => { noise(0.4, { gain: 0.32 * g, filter: 900 }); noise(0.3, { at: 0.02, gain: 0.2 * g, filter: 1600 }); tone(vary(110), 0.3, { type: 'square', to: 45, gain: 0.16 * g }); });
    else if (id.includes('smg')) gun(0.22 * g, () => { noise(0.1, { gain: 0.14 * g, filter: 3600 }); tone(vary(230), 0.08, { type: 'sawtooth', to: 120, gain: 0.08 * g }); });
    else if (id.includes('ar')) gun(0.3 * g, () => { noise(0.09, { gain: 0.2 * g, filter: 3500 }); tone(vary(200), 0.12, { type: 'sawtooth', to: 90, gain: 0.12 * g }); });
    else gun(0.26 * g, () => { noise(0.22, { gain: 0.2 * g, filter: 1800 }); tone(vary(180), 0.22, { type: 'sawtooth', to: 70, gain: 0.14 * g }); });
  },
  damage: () => { noise(0.35, { gain: 0.25, filter: 600 }); tone(110, 0.35, { type: 'sawtooth', to: 55, gain: 0.12 }); },
  airdrop: () => { tone(300, 0.8, { type: 'sine', to: 900, gain: 0.12 }); tone(1200, 0.2, { type: 'triangle', at: 0.8, gain: 0.1 }); },
  zone: () => { tone(500, 0.5, { type: 'sawtooth', to: 900, gain: 0.15 }); tone(900, 0.5, { type: 'sawtooth', at: 0.5, to: 500, gain: 0.15 }); },
  tick: () => tone(1000, 0.05, { type: 'square', gain: 0.1 }),
  siren: () => { for (let i = 0; i < 3; i++) { tone(620, 0.32, { type: 'sawtooth', at: i * 0.64, to: 980, gain: 0.16 }); tone(980, 0.32, { type: 'sawtooth', at: i * 0.64 + 0.32, to: 620, gain: 0.16 }); } },
  slam: () => { noise(0.5, { gain: 0.3, filter: 400 }); tone(80, 0.5, { type: 'square', to: 40, gain: 0.14 }); },
  pickup: () => { tone(880, 0.07, { type: 'triangle', gain: 0.12 }); tone(1320, 0.12, { type: 'triangle', at: 0.06, gain: 0.12 }); },
  stairs: () => { [0, 0.09, 0.18, 0.27].forEach((at, i) => tone(300 + i * 60, 0.06, { type: 'square', at, gain: 0.06 })); },
  go: () => tone(1400, 0.35, { type: 'square', gain: 0.1 }),
  shuttle: () => { noise(2.5, { gain: 0.12, filter: 300 }); tone(70, 2.5, { type: 'sawtooth', to: 110, gain: 0.06 }); },
  gate: () => { tone(330, 0.2, { type: 'triangle' }); tone(495, 0.4, { type: 'triangle', at: 0.18 }); },
  transmission: () => { for (let i = 0; i < 6; i++) tone(200 + Math.random() * 1200, 0.05, { type: 'square', at: i * 0.06, gain: 0.06 }); noise(0.4, { at: 0.35, gain: 0.08, filter: 3000 }); },
  reveal: () => {
    const notes = [392, 523, 659, 784, 1047];
    notes.forEach((f, i) => tone(f, 0.35, { type: 'triangle', at: i * 0.14, gain: 0.16 }));
    tone(1047, 1.2, { type: 'sine', at: 0.75, gain: 0.12 });
  },
};

// Simple vibration helper for phones (no-op where unsupported).
export function buzz(pattern: number | number[]) {
  try { if (!muted) navigator.vibrate?.(pattern); } catch { /* unsupported */ }
}
