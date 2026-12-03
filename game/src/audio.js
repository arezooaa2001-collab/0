// Procedural WebAudio: engines, footsteps by surface, doors, splashes, waves, wind, rain, thunder,
// sparrow chirps, animal calls (lion roar, tiger growl, elephant…), horns, crashes, gear clunks, ambient beds, gentle music.
import { G } from './ctx.js';
import { SURF, REG } from './world.js';
import { clamp, lerp } from './noise.js';

export class Audio {
  constructor() {
    this.ctx = null; this.sources = []; this.beds = {}; this.engineV = null; this.hornT = new WeakMap(); this.musicT = 0; this.ambT = 0;
    // silence everything while the tab / app is in the background
    document.addEventListener('visibilitychange', () => { if (!this.ctx) return; if (document.hidden) this.ctx.suspend(); else this.ctx.resume(); });
  }
  resume() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const c = this.ctx = new AC();
      this.master = c.createGain(); this.master.gain.value = G.settings.sound; this.master.connect(c.destination);
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(this.master); this.out = comp;
      this.musicBus = c.createGain(); this.musicBus.gain.value = G.settings.music * 0.35; this.musicBus.connect(this.master);
      const n = c.sampleRate * 2; const b = c.createBuffer(1, n, c.sampleRate); const d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noise = b;
      // brown noise for rumbles
      const b2 = c.createBuffer(1, n, c.sampleRate); const d2 = b2.getChannelData(0); let l = 0;
      for (let i = 0; i < n; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d2[i] = l * 3.5; }
      this.brown = b2;
      for (const k of ['wind', 'waves', 'rain', 'city', 'crowd', 'fire', 'waterfall', 'fountain', 'lava', 'jet', 'coaster', 'forest']) this.beds[k] = this.makeBed(k);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  setVolume(v) { if (this.master) this.master.gain.value = v; }
  setMusic(v) { if (this.musicBus) this.musicBus.gain.value = v * 0.35; }
  get ok() { return this.ctx && this.ctx.state === 'running'; }
  // ---------- helpers ----------
  spatial(x, z, ref = 10) {
    const c = G.camera.position; const dx = x - c.x, dz = z - c.z; const d = Math.hypot(dx, dz);
    const yaw = G.camYaw || 0; const rx = -Math.cos(yaw), rz = Math.sin(yaw); // right vector
    const pan = d > 0.1 ? clamp((dx * rx + dz * rz) / d, -1, 1) * 0.8 : 0;
    return { g: ref / (ref + d), pan, d };
  }
  chain(gain = 1, pan = 0) { const c = this.ctx; const g = c.createGain(); g.gain.value = gain; let head = g; if (c.createStereoPanner && pan) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.out); } else g.connect(this.out); return head; }
  noiseSrc(brown = false) { const s = this.ctx.createBufferSource(); s.buffer = brown ? this.brown : this.noise; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.4; return s; }
  burst(dest, { dur = 0.1, freq = 1200, q = 0.8, type = 'bandpass', gain = 0.3, attack = 0.004, brown = false, sweep = 0 } = {}) {
    const c = this.ctx, t = c.currentTime; const s = this.noiseSrc(brown); const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  tone(dest, { type = 'sine', f0 = 440, f1 = null, dur = 0.2, gain = 0.2, attack = 0.005, delay = 0, vib = 0, vibF = 6, filter = 0, q = 1 } = {}) {
    const c = this.ctx, t = c.currentTime + delay; const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    let node = o;
    if (vib) { const l = c.createOscillator(); l.frequency.value = vibF; const lg = c.createGain(); lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.05); }
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    if (filter) { const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = filter; f.Q.value = q; o.connect(f); f.connect(g); } else o.connect(g);
    g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  // ---------- one-shots ----------
  step(surf, sp) {
    if (!this.ok) return; const loud = clamp(0.12 + sp * 0.03, 0.1, 0.32); const d = this.chain(1);
    const P = { water: [900, 0.6, 0.22, 'lowpass'], [SURF.GRASS]: [1400, 0.7, 0.09, 'lowpass'], [SURF.SAND]: [800, 0.6, 0.12, 'lowpass'], [SURF.SNOW]: [2600, 1.2, 0.14, 'bandpass'], [SURF.ASPHALT]: [2400, 1.4, 0.05, 'bandpass'], [SURF.WALK]: [2800, 1.6, 0.05, 'bandpass'], [SURF.ROCK]: [1900, 1.2, 0.06, 'bandpass'], [SURF.DIRT]: [1100, 0.8, 0.08, 'lowpass'], [SURF.MUD]: [500, 0.8, 0.14, 'lowpass'], [SURF.ASH]: [1300, 0.8, 0.1, 'lowpass'], [SURF.FIELD]: [1500, 0.7, 0.1, 'lowpass'] }[surf] || [1500, 0.8, 0.08, 'lowpass'];
    this.burst(d, { freq: P[0] * (0.85 + Math.random() * 0.3), q: P[1], dur: P[2], type: P[3], gain: loud });
    if (surf === SURF.ASPHALT || surf === SURF.WALK || surf === SURF.ROCK) this.tone(d, { type: 'triangle', f0: 180 + Math.random() * 40, f1: 90, dur: 0.06, gain: loud * 0.5 });
    if (surf === 'water') this.burst(d, { freq: 400, q: 1, dur: 0.3, type: 'lowpass', gain: loud * 0.6, attack: 0.04 });
  }
  jump() { if (!this.ok) return; this.burst(this.chain(1), { freq: 900, q: 0.6, dur: 0.18, gain: 0.08, type: 'lowpass', attack: 0.04 }); }
  land(imp, vehicle) {
    if (!this.ok) return; const d = this.chain(1); const k = clamp(imp / 10, 0.2, 1);
    this.tone(d, { f0: vehicle ? 70 : 110, f1: 40, dur: vehicle ? 0.4 : 0.18, gain: 0.35 * k });
    this.burst(d, { freq: vehicle ? 500 : 800, dur: vehicle ? 0.35 : 0.15, gain: 0.25 * k, type: 'lowpass', brown: !!vehicle });
    if (vehicle) for (let i = 0; i < 3; i++) this.tone(d, { type: 'square', f0: 600 + Math.random() * 900, dur: 0.12, gain: 0.02, delay: Math.random() * 0.05 });
  }
  door(kind, x, z) {
    if (!this.ok) return; const s = this.spatial(x, z, 8); if (s.g < 0.08) return; const d = this.chain(s.g, s.pan);
    if (kind === 'car') { this.tone(d, { f0: 95, f1: 55, dur: 0.18, gain: 0.45 }); this.burst(d, { freq: 1800, q: 2, dur: 0.05, gain: 0.25, delay: 0 }); }
    else if (kind === 'slide') { this.burst(d, { freq: 600, q: 0.7, dur: 0.7, gain: 0.08, type: 'lowpass', attack: 0.2 }); this.tone(d, { type: 'sine', f0: 880, dur: 0.25, gain: 0.05 }); this.tone(d, { type: 'sine', f0: 660, dur: 0.35, gain: 0.05, delay: 0.18 }); }
    else { this.tone(d, { type: 'sawtooth', f0: 210, f1: 330, dur: 0.55, gain: 0.04, filter: 900, q: 6, vib: 12, vibF: 18 }); this.burst(d, { freq: 2200, q: 3, dur: 0.04, gain: 0.2 }); }
  }
  splash(x, z, strength = 1) {
    if (!this.ok) return; const s = this.spatial(x, z, 10); const d = this.chain(s.g, s.pan); const k = clamp(strength, 0.3, 2.5);
    this.burst(d, { freq: 2600, q: 0.6, dur: 0.25 + k * 0.35, gain: 0.25 * k, type: 'lowpass', sweep: 0.2 });
    this.tone(d, { f0: 300 * (1.2 - k * 0.2), f1: 90, dur: 0.25, gain: 0.12 * k });
    for (let i = 0; i < 4 + k * 4; i++) this.tone(d, { type: 'sine', f0: 900 + Math.random() * 1600, f1: 1500 + Math.random() * 1500, dur: 0.05, gain: 0.03, delay: 0.1 + Math.random() * 0.6 });
  }
  thunder() { if (!this.ok) return; const d = this.chain(1); this.burst(d, { freq: 160, q: 0.5, dur: 3.5, gain: 0.7, type: 'lowpass', brown: true, attack: 0.08, sweep: 0.4 }); this.burst(d, { freq: 900, q: 0.4, dur: 0.6, gain: 0.25, type: 'lowpass' }); }
  ui(kind = 'click') {
    if (!this.ok) return; const d = this.chain(1);
    if (kind === 'click') this.tone(d, { type: 'triangle', f0: 900, f1: 1200, dur: 0.05, gain: 0.06 });
    else if (kind === 'gear') [523, 659, 784].forEach((f, i) => this.tone(d, { type: 'triangle', f0: f, dur: 0.35, gain: 0.1, delay: i * 0.09 }));
    else if (kind === 'mission') [523, 659, 784, 1046].forEach((f, i) => this.tone(d, { type: 'triangle', f0: f, dur: 0.5, gain: 0.12, delay: i * 0.12 }));
    else if (kind === 'unlock') [392, 523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(d, { type: 'square', f0: f, dur: 0.35, gain: 0.05, delay: i * 0.08, filter: 2000, q: 0.7 }));
    else if (kind === 'goal') { this.burst(d, { freq: 1500, q: 0.4, dur: 2.5, gain: 0.3, attack: 0.2 }); [523, 659, 784].forEach((f, i) => this.tone(d, { type: 'square', f0: f, dur: 0.3, gain: 0.05, delay: i * 0.15 })); }
    else if (kind === 'error') this.tone(d, { type: 'square', f0: 220, f1: 160, dur: 0.2, gain: 0.05 });
  }
  clunk() { if (!this.ok) return; const d = this.chain(1); this.tone(d, { type: 'triangle', f0: 140, f1: 70, dur: 0.08, gain: 0.25 }); this.burst(d, { freq: 3000, q: 3, dur: 0.03, gain: 0.15 }); }
  horn(v) {
    if (!this.ok) return; const last = this.hornT.get(v) || 0; if (performance.now() - last < 450) return; this.hornT.set(v, performance.now());
    const s = this.spatial(v.pos.x, v.pos.z, 14); if (s.g < 0.05) return; const d = this.chain(s.g, s.pan);
    const base = v.isBike ? 520 : v.T && v.T.bus ? 260 : 390 + (v.group.id % 5) * 12;
    this.tone(d, { type: 'square', f0: base, dur: 0.45, gain: 0.07, attack: 0.01, filter: 1400, q: 0.8 }); this.tone(d, { type: 'square', f0: base * 1.26, dur: 0.45, gain: 0.06, attack: 0.01, filter: 1600, q: 0.8 });
  }
  crash(x, z, imp) {
    if (!this.ok) return; const s = this.spatial(x, z, 12); const d = this.chain(s.g, s.pan); const k = clamp(imp / 10, 0.3, 1.5);
    this.burst(d, { freq: 1200, q: 0.5, dur: 0.5 * k, gain: 0.5 * k, type: 'lowpass', brown: false }); this.tone(d, { f0: 80, f1: 40, dur: 0.3, gain: 0.5 * k });
    for (let i = 0; i < 6; i++) this.tone(d, { type: 'square', f0: 700 + Math.random() * 2500, dur: 0.15 + Math.random() * 0.3, gain: 0.025 * k, delay: Math.random() * 0.15, filter: 3000, q: 4 });
  }
  chirp(x, y, z, kind = 'sparrow') {
    if (!this.ok) return; const s = this.spatial(x, z, 7); if (s.g < 0.06) return; const d = this.chain(s.g * 0.9, s.pan);
    if (kind === 'gull') { this.tone(d, { type: 'sawtooth', f0: 1400, f1: 900, dur: 0.35, gain: 0.04, filter: 1500, q: 3 }); this.tone(d, { type: 'sawtooth', f0: 1500, f1: 800, dur: 0.3, gain: 0.04, filter: 1500, q: 3, delay: 0.4 }); return; }
    if (kind === 'crow') { this.tone(d, { type: 'sawtooth', f0: 600, f1: 450, dur: 0.25, gain: 0.05, filter: 900, q: 2 }); return; }
    const n = 2 + Math.floor(Math.random() * 4); const base = 3200 + Math.random() * 1800;
    for (let i = 0; i < n; i++) { const f = base * (0.85 + Math.random() * 0.35); this.tone(d, { type: 'sine', f0: f, f1: f * (Math.random() < 0.5 ? 1.35 : 0.7), dur: 0.05 + Math.random() * 0.05, gain: 0.05, delay: i * (0.09 + Math.random() * 0.05) }); }
  }
  // generic formant voice for animals
  animal(kind, x, z) {
    if (!this.ok) return; const s = this.spatial(x, z, 16); if (s.g < 0.05) return; const d = this.chain(s.g, s.pan);
    const V = {
      lion: () => { this.tone(d, { type: 'sawtooth', f0: 150, f1: 70, dur: 2.0, gain: 0.32, attack: 0.25, filter: 380, q: 2.5, vib: 6, vibF: 25 }); this.burst(d, { freq: 300, q: 0.7, dur: 2, gain: 0.25, type: 'lowpass', brown: true, attack: 0.3 }); },
      tiger: () => { this.tone(d, { type: 'sawtooth', f0: 110, f1: 80, dur: 1.3, gain: 0.3, attack: 0.1, filter: 300, q: 3, vib: 9, vibF: 32 }); this.burst(d, { freq: 500, q: 0.6, dur: 1.2, gain: 0.2, type: 'lowpass', brown: true, attack: 0.1 }); },
      bear: () => this.tone(d, { type: 'sawtooth', f0: 90, f1: 70, dur: 1.2, gain: 0.3, attack: 0.15, filter: 260, q: 3, vib: 7, vibF: 28 }),
      polarbear: () => this.tone(d, { type: 'sawtooth', f0: 85, f1: 65, dur: 1.2, gain: 0.3, attack: 0.15, filter: 250, q: 3, vib: 7, vibF: 28 }),
      elephant: () => { this.tone(d, { type: 'sawtooth', f0: 420, f1: 640, dur: 1.1, gain: 0.12, attack: 0.08, filter: 900, q: 5, vib: 30, vibF: 7 }); this.tone(d, { type: 'square', f0: 840, f1: 1200, dur: 0.9, gain: 0.04, filter: 1600, q: 4 }); },
      wolf: () => this.tone(d, { type: 'sine', f0: 380, f1: 560, dur: 2.2, gain: 0.12, attack: 0.5, vib: 8, vibF: 5 }),
      cow: () => this.tone(d, { type: 'sawtooth', f0: 140, f1: 110, dur: 1.2, gain: 0.18, attack: 0.15, filter: 500, q: 4 }),
      sheep: () => this.tone(d, { type: 'sawtooth', f0: 380, f1: 340, dur: 0.7, gain: 0.08, filter: 1100, q: 5, vib: 40, vibF: 11 }),
      goat: () => this.tone(d, { type: 'sawtooth', f0: 420, f1: 380, dur: 0.6, gain: 0.08, filter: 1200, q: 5, vib: 50, vibF: 13 }),
      chicken: () => { for (let i = 0; i < 3; i++) this.tone(d, { type: 'sawtooth', f0: 700, f1: 900, dur: 0.09, gain: 0.05, delay: i * 0.14, filter: 1500, q: 3 }); },
      duck: () => { for (let i = 0; i < 2; i++) this.tone(d, { type: 'sawtooth', f0: 520, f1: 400, dur: 0.12, gain: 0.07, delay: i * 0.18, filter: 1100, q: 6 }); },
      monkey: () => { for (let i = 0; i < 4; i++) this.tone(d, { type: 'square', f0: 600 + i * 120, f1: 1000 + i * 150, dur: 0.14, gain: 0.04, delay: i * 0.17, filter: 1400, q: 3 }); },
      parrot: () => this.tone(d, { type: 'sawtooth', f0: 1300, f1: 2000, dur: 0.25, gain: 0.05, filter: 2000, q: 4 }),
      frog: () => { for (let i = 0; i < 2; i++) this.tone(d, { type: 'square', f0: 180, f1: 140, dur: 0.12, gain: 0.08, delay: i * 0.22, filter: 600, q: 6 }); },
      camel: () => this.tone(d, { type: 'sawtooth', f0: 160, f1: 120, dur: 0.9, gain: 0.15, filter: 450, q: 3, vib: 20, vibF: 16 }),
      zebra: () => { for (let i = 0; i < 3; i++) this.tone(d, { type: 'sawtooth', f0: 500, f1: 300, dur: 0.15, gain: 0.07, delay: i * 0.2, filter: 900, q: 3 }); },
      horse: () => this.tone(d, { type: 'sawtooth', f0: 700, f1: 300, dur: 0.9, gain: 0.07, filter: 1100, q: 3, vib: 60, vibF: 14 }),
      deer: () => this.tone(d, { type: 'sine', f0: 900, f1: 600, dur: 0.3, gain: 0.05 }),
      penguin: () => this.tone(d, { type: 'sawtooth', f0: 600, f1: 500, dur: 0.5, gain: 0.06, filter: 900, q: 4, vib: 30, vibF: 18 }),
      boar: () => this.tone(d, { type: 'sawtooth', f0: 180, f1: 150, dur: 0.4, gain: 0.12, filter: 500, q: 5, vib: 25, vibF: 30 }),
      fox: () => this.tone(d, { type: 'sawtooth', f0: 900, f1: 700, dur: 0.25, gain: 0.05, filter: 1200, q: 3 }),
      giraffe: () => this.tone(d, { type: 'sine', f0: 120, f1: 100, dur: 0.8, gain: 0.1 }),
    }[kind];
    if (V) V();
  }
  // ---------- engine loop ----------
  engine(v, dt) {
    if (!this.ok) return; const c = this.ctx;
    if (!this.eng) {
      const g = c.createGain(); g.gain.value = 0; g.connect(this.out);
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2.5; f.connect(g);
      const o1 = c.createOscillator(); o1.type = 'sawtooth'; const o2 = c.createOscillator(); o2.type = 'square'; const o3 = c.createOscillator(); o3.type = 'triangle';
      const g1 = c.createGain(), g2 = c.createGain(), g3 = c.createGain(); g1.gain.value = 0.5; g2.gain.value = 0.25; g3.gain.value = 0.6;
      o1.connect(g1); o2.connect(g2); o3.connect(g3); g1.connect(f); g2.connect(f); g3.connect(f);
      const n = this.noiseSrc(); const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 800; nf.Q.value = 1; const ng = c.createGain(); ng.gain.value = 0.0; n.connect(nf); nf.connect(ng); ng.connect(g);
      const sk = this.noiseSrc(); const skf = c.createBiquadFilter(); skf.type = 'bandpass'; skf.frequency.value = 1600; skf.Q.value = 6; const skg = c.createGain(); skg.gain.value = 0; sk.connect(skf); skf.connect(skg); skg.connect(this.out);
      for (const o of [o1, o2, o3, n, sk]) o.start();
      this.eng = { g, f, o1, o2, o3, ng, nf, skg };
    }
    const e = this.eng; const t = c.currentTime; this.engineV = v; this.engT = performance.now();
    const cyl = v.isBike ? 2 : v.T && v.T.bus ? 6 : 4; const fr = Math.max(18, v.rpm / 60 * cyl / 2);
    e.o1.frequency.setTargetAtTime(fr, t, 0.03); e.o2.frequency.setTargetAtTime(fr * 0.5, t, 0.03); e.o3.frequency.setTargetAtTime(fr * (v.isBike ? 2.02 : 1.5), t, 0.03);
    e.f.frequency.setTargetAtTime(300 + v.throttle * 1700 + v.rpm * 0.12, t, 0.05);
    const inside = G.cameraMode === 'fp' && !v.isBike;
    e.g.gain.setTargetAtTime((0.05 + v.throttle * 0.11 + v.rpm / 7000 * 0.05) * (inside ? 0.65 : 1), t, 0.05);
    e.ng.gain.setTargetAtTime(v.throttle * 0.18 + (v.nitroOn ? 0.35 : 0), t, 0.05); e.nf.frequency.setTargetAtTime(v.nitroOn ? 2400 : 700 + v.rpm * 0.1, t, 0.05);
    e.skg.gain.setTargetAtTime(v.slip > 1.2 && !v.air && Math.abs(v.speed) > 3 ? 0.22 : 0, t, 0.04);
  }
  // ---------- ambient beds ----------
  makeBed(kind) {
    const c = this.ctx; const g = c.createGain(); g.gain.value = 0; g.connect(this.out);
    const src = this.noiseSrc(kind === 'waves' || kind === 'lava' || kind === 'jet' || kind === 'wind' || kind === 'coaster');
    const f = c.createBiquadFilter();
    const P = { wind: ['bandpass', 500, 0.5], waves: ['lowpass', 700, 0.6], rain: ['highpass', 1800, 0.4], city: ['lowpass', 260, 0.7], crowd: ['bandpass', 900, 0.8], fire: ['highpass', 2500, 0.8], waterfall: ['lowpass', 1600, 0.4], fountain: ['bandpass', 2200, 0.6], lava: ['lowpass', 140, 0.8], jet: ['lowpass', 1200, 0.5], coaster: ['lowpass', 500, 1], forest: ['bandpass', 3000, 0.4] }[kind];
    f.type = P[0]; f.frequency.value = P[1]; f.Q.value = P[2]; src.connect(f);
    const lfoG = c.createGain(); lfoG.gain.value = 1; f.connect(lfoG); lfoG.connect(g);
    if (kind === 'waves' || kind === 'wind') { const l = c.createOscillator(); l.frequency.value = kind === 'waves' ? 0.13 : 0.07; const lg = c.createGain(); lg.gain.value = 0.55; l.connect(lg); lg.connect(lfoG.gain); l.start(); }
    if (kind === 'fire') { const l = c.createOscillator(); l.type = 'square'; l.frequency.value = 7.3; const lg = c.createGain(); lg.gain.value = 0.6; l.connect(lg); lg.connect(lfoG.gain); l.start(); }
    src.start();
    return { g, cur: 0 };
  }
  addSource(kind, x, z, chunk) { this.sources.push({ kind, x, z, chunk }); }
  removeChunk(key) { this.sources = this.sources.filter((s) => s.chunk !== key); }
  update(dt) {
    if (!this.ok) return; const c = this.ctx; const t = c.currentTime; const cam = G.camera.position;
    if (this.eng && (!G.player.vehicle || performance.now() - this.engT > 250)) { this.eng.g.gain.setTargetAtTime(0, t, 0.08); this.eng.skg.gain.setTargetAtTime(0, t, 0.05); this.eng.ng.gain.setTargetAtTime(0, t, 0.05); }
    const want = { wind: 0, waves: 0, rain: 0, city: 0, crowd: 0, fire: 0, waterfall: 0, fountain: 0, lava: 0, jet: 0, coaster: 0, forest: 0 };
    const r = G.region; const under = G.camUnder;
    want.wind = 0.03 + clamp((cam.y - 20) / 160, 0, 1) * 0.22 + (G.sky.weather === 'storm' ? 0.15 : 0) + (G.player.vehicle ? Math.min(0.15, Math.abs(G.player.vehicle.speed) / 200) : 0);
    const nearSea = [REG.BEACH, REG.LAKE, REG.PORT, REG.SWAMP].includes(r); if (nearSea) { const ws = G.water.surfaceAt(cam.x, cam.z); want.waves = ws ? 0.3 : 0.16; }
    want.rain = G.sky.rain * 0.35 * (G.player.inHouse ? 0.4 : 1);
    if ([REG.DOWNTOWN, REG.SUBURB, REG.BAZAAR, REG.NEON].includes(r)) want.city = 0.12;
    if ([REG.FOREST, REG.JUNGLE, REG.PARK, REG.FLOWERS].includes(r)) want.forest = 0.012 * (1 - G.night);
    for (const s of this.sources) { const d = Math.hypot(s.x - cam.x, s.z - cam.z); const ref = { crowd: 60, jet: 120, waterfall: 30, lava: 40, coaster: 50, fountain: 10, fire: 6 }[s.kind] || 15; const v = ref / (ref + d * d / ref) * ({ crowd: 0.3, jet: 0.25, waterfall: 0.35, lava: 0.3, coaster: 0.15, fountain: 0.15, fire: 0.2 }[s.kind] || 0.2); if (v > (want[s.kind] || 0)) want[s.kind] = v; }
    if (G.stadiumCheer.value > 0) want.crowd = Math.max(want.crowd, G.stadiumCheer.value * 0.6);
    for (const k in this.beds) { const b = this.beds[k]; const w = (want[k] || 0) * (under ? 0.25 : 1); if (Math.abs(b.cur - w) > 0.002) { b.cur = w; b.g.gain.setTargetAtTime(w, t, 0.6); } }
    // ambient random calls
    this.ambT -= dt;
    if (this.ambT <= 0) {
      this.ambT = 1.5 + Math.random() * 4;
      const a = Math.random() * 6.28, d = 15 + Math.random() * 40, x = cam.x + Math.cos(a) * d, z = cam.z + Math.sin(a) * d;
      if (G.night > 0.6 && [REG.FOREST, REG.PARK, REG.FARM, REG.SWAMP, REG.CAMP, REG.JUNGLE].includes(r)) { const d2 = this.chain(0.25); for (let i = 0; i < 6; i++) this.tone(d2, { type: 'sine', f0: 4200, dur: 0.03, gain: 0.03, delay: i * 0.07 }); } // crickets
      else if ([REG.BEACH, REG.PORT, REG.LAKE].includes(r)) this.chirp(x, 10, z, 'gull');
    }
    this.music(dt);
  }
  // gentle generative music (Persian-flavoured mode: Shur on D)
  music(dt) {
    if (G.settings.music <= 0.01) return; this.musicT -= dt; if (this.musicT > 0) return;
    const scale = [293.7, 311.1, 349.2, 392, 440, 466.2, 523.3, 587.3]; const d = this.musicBus;
    this.musicT = 0.42 + (Math.random() < 0.2 ? 0.42 : 0);
    this.step_ = (this.step_ || 0) + 1;
    if (this.step_ % 16 === 1) { const root = [0, 3, 4, 2][Math.floor(this.step_ / 16) % 4]; for (const iv of [0, 2, 4]) this.tone(d, { type: 'sine', f0: scale[(root + iv) % 7] / 2, dur: 6.5, gain: 0.05, attack: 1.2 }); }
    if (Math.random() < 0.62) { this.mi = clamp((this.mi ?? 3) + Math.floor(Math.random() * 5) - 2, 0, 7); this.tone(d, { type: 'triangle', f0: scale[this.mi] * (Math.random() < 0.15 ? 2 : 1), dur: 1.1, gain: 0.06, attack: 0.008 }); }
  }
}
