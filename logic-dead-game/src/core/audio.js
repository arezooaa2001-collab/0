// Procedural audio: SFX, character voices, engine, ambience and an original music sequencer
import { G } from './ctx.js';
import { mulberry, clamp } from './util.js';

const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

class AudioSys {
  constructor() { this.ctx = null; this.vol = { master: 0.8, music: 0.5, sfx: 0.8 }; this.style = null; this.nextStep = 0; this.step = 0; this.bar = 0; }
  init() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 4;
    this.master = c.createGain(); this.master.connect(this.comp); this.comp.connect(c.destination);
    this.sfxBus = c.createGain(); this.sfxBus.connect(this.master);
    this.musicBus = c.createGain(); this.musicBus.connect(this.master);
    // a crunchy bus for phonk
    this.crunch = c.createWaveShaper(); const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 3.2); } this.crunch.curve = curve;
    this.crunchGain = c.createGain(); this.crunchGain.gain.value = 0.55; this.crunch.connect(this.crunchGain); this.crunchGain.connect(this.musicBus);
    const len = c.sampleRate * 2; this.noiseBuf = c.createBuffer(1, len, c.sampleRate); const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    this.timer = setInterval(() => this.schedule(), 25);
  }
  applyVolumes() {
    if (!this.ctx) return; const s = G.S?.settings || {};
    this.vol.master = s.volume ?? 0.8; this.vol.music = s.music ?? 0.5; this.vol.sfx = s.sfx ?? 0.8;
    this.master.gain.value = this.vol.master; this.musicBus.gain.value = this.vol.music * 0.55; this.sfxBus.gain.value = this.vol.sfx;
  }
  get now() { return this.ctx ? this.ctx.currentTime : 0; }
  env(g, t, a, peak, dur, rel = 0.05) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a); g.gain.setValueAtTime(Math.max(peak, 0.0002), t + Math.max(a, dur - rel)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
  tone(type, f0, dur, vol, o = {}) {
    if (!this.ctx) return; const c = this.ctx, t = (o.t ?? c.currentTime) + (o.delay || 0);
    const osc = c.createOscillator(); osc.type = type; osc.frequency.setValueAtTime(Math.max(f0, 1), t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(o.f1, 1), t + dur);
    if (o.detune) osc.detune.value = o.detune;
    const g = c.createGain(); this.env(g, t, o.attack ?? 0.005, vol, dur, o.rel ?? Math.min(0.1, dur * 0.5));
    let node = osc;
    if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = o.q || 1; node.connect(f); node = f; }
    if (o.vib) { const l = c.createOscillator(); l.frequency.value = o.vib; const lg = c.createGain(); lg.gain.value = f0 * 0.03; l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + dur + 0.05); }
    node.connect(g); g.connect(o.dest || this.sfxBus); osc.start(t); osc.stop(t + dur + 0.05);
    return osc;
  }
  noise(dur, vol, o = {}) {
    if (!this.ctx) return; const c = this.ctx, t = (o.t ?? c.currentTime) + (o.delay || 0);
    const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f || 1000, t); f.Q.value = o.q ?? 1;
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    const g = c.createGain(); this.env(g, t, o.attack ?? 0.005, vol, dur, o.rel ?? dur * 0.5);
    src.connect(f); f.connect(g); g.connect(o.dest || this.sfxBus); src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  sfx(name, p = 1) {
    if (!this.ctx) return;
    switch (name) {
      case 'click': this.tone('sine', 900, 0.06, 0.15, { f1: 1400 }); break;
      case 'open': this.tone('triangle', 500, 0.12, 0.15, { f1: 900 }); break;
      case 'close': this.tone('triangle', 800, 0.1, 0.12, { f1: 400 }); break;
      case 'jump': this.tone('square', 260, 0.16, 0.08, { f1: 520, lp: 2000 }); break;
      case 'land': this.noise(0.12, 0.2 * p, { type: 'lowpass', f: 400 }); break;
      case 'step': this.noise(0.05, 0.05 * p, { type: 'bandpass', f: 700 + Math.random() * 500, q: 2 }); break;
      case 'coin': this.tone('square', 988, 0.07, 0.1, { lp: 5000 }); this.tone('square', 1319, 0.25, 0.1, { delay: 0.07, lp: 5000 }); break;
      case 'cash': for (let i = 0; i < 6; i++) this.tone('square', 1200 + i * 180, 0.08, 0.06, { delay: i * 0.04, lp: 6000 }); this.noise(0.4, 0.1, { type: 'highpass', f: 5000 }); break;
      case 'poof': this.noise(0.45, 0.35, { type: 'bandpass', f: 2500, f1: 300, q: 0.8 }); this.tone('sine', 600, 0.3, 0.15, { f1: 120 }); break;
      case 'pop': this.tone('sine', 400, 0.08, 0.25, { f1: 1200 }); break;
      case 'whoosh': this.noise(0.5, 0.25, { type: 'bandpass', f: 400, f1: 3000, q: 1.5, attack: 0.15 }); break;
      case 'teleport': this.tone('sine', 300, 0.6, 0.15, { f1: 2400 }); this.tone('triangle', 2400, 0.6, 0.08, { f1: 300, delay: 0.1 }); this.noise(0.6, 0.12, { type: 'highpass', f: 3000 }); break;
      case 'transform': for (let i = 0; i < 8; i++) this.tone('triangle', 400 * Math.pow(1.19, i), 0.12, 0.09, { delay: i * 0.05 }); this.noise(0.5, 0.1, { type: 'highpass', f: 4000 }); break;
      case 'grow': this.tone('sawtooth', 80, 1.0, 0.12, { f1: 400, lp: 900 }); this.tone('sine', 60, 1.0, 0.2, { f1: 200 }); break;
      case 'shrink': this.tone('sawtooth', 600, 0.6, 0.08, { f1: 1800, lp: 3000 }); break;
      case 'thunder': this.noise(2.8, 0.6, { type: 'lowpass', f: 900, f1: 80, attack: 0.02, delay: p }); this.noise(1.2, 0.4, { type: 'lowpass', f: 300, delay: p + 0.1 }); break;
      case 'door': this.tone('square', 120, 0.15, 0.08, { lp: 600 }); this.noise(0.15, 0.1, { type: 'lowpass', f: 600 }); break;
      case 'horn': this.tone('sawtooth', 392, 0.45, 0.12, { lp: 1500 }); this.tone('sawtooth', 494, 0.45, 0.1, { lp: 1500 }); break;
      case 'error': this.tone('square', 200, 0.18, 0.1, { lp: 1200 }); this.tone('square', 150, 0.25, 0.1, { delay: 0.15, lp: 1200 }); break;
      case 'success': [0, 4, 7, 12].forEach((n, i) => this.tone('triangle', mtof(72 + n), 0.25, 0.12, { delay: i * 0.08 })); break;
      case 'levelup': [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => this.tone('square', mtof(67 + n), 0.18, 0.07, { delay: i * 0.07, lp: 4000 })); break;
      case 'break': this.noise(0.15, 0.3, { type: 'bandpass', f: 600 + Math.random() * 400, q: 1 }); break;
      case 'place': this.noise(0.08, 0.25, { type: 'lowpass', f: 900 }); this.tone('sine', 180, 0.08, 0.15); break;
      case 'hit': this.tone('square', 150, 0.1, 0.18, { f1: 60, lp: 800 }); this.noise(0.1, 0.2, { type: 'lowpass', f: 1500 }); break;
      case 'boo': this.tone('sine', 220, 1.1, 0.25, { f1: 110, vib: 6, attack: 0.1 }); break;
      case 'cheer': for (let i = 0; i < 3; i++) this.noise(1.4, 0.12, { type: 'bandpass', f: 900 + i * 700, q: 3, attack: 0.2, delay: i * 0.05 }); break;
      case 'firework': this.tone('sine', 300, 0.6, 0.06, { f1: 1500 }); this.noise(0.9, 0.4, { type: 'lowpass', f: 2500, f1: 200, delay: 0.6 }); break;
      case 'slash': this.noise(0.22, 0.3, { type: 'highpass', f: 2000, f1: 6000, attack: 0.02 }); this.tone('sine', 1800, 0.2, 0.06, { f1: 3000 }); break;
      case 'shield': this.tone('sine', 220, 1.2, 0.15, { f1: 440, vib: 8 }); this.tone('triangle', 660, 1.2, 0.05, { vib: 5 }); break;
      case 'eat': for (let i = 0; i < 3; i++) this.noise(0.07, 0.2, { type: 'bandpass', f: 1500, q: 3, delay: i * 0.13 }); break;
      case 'elevator': this.tone('sine', mtof(76), 0.4, 0.15); this.tone('sine', mtof(72), 0.6, 0.15, { delay: 0.3 }); break;
      case 'beep': this.tone('square', 1000, 0.08, 0.08, { lp: 3000 }); break;
      case 'hurt': this.tone('sawtooth', 300, 0.25, 0.12, { f1: 120, lp: 1500 }); break;
    }
  }
  /** each spell gets its own sound signature derived from its index */
  spell(i, cat = 0) {
    if (!this.ctx) return;
    const r = mulberry(i * 977 + 13), waves = ['sine', 'triangle', 'square', 'sawtooth'];
    const base = 220 * Math.pow(2, Math.floor(r() * 24) / 12), w = waves[(i + cat) % 4], n = 3 + Math.floor(r() * 5);
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19];
    for (let k = 0; k < n; k++) this.tone(w, base * Math.pow(2, scale[Math.floor(r() * scale.length)] / 12), 0.18, 0.07, { delay: k * (0.04 + r() * 0.05), lp: 3000 + r() * 4000 });
    this.tone('sine', base / 2, 0.7, 0.12, { f1: base * (r() > 0.5 ? 2 : 0.5) });
    this.noise(0.7, 0.09, { type: 'highpass', f: 3000 + r() * 4000, attack: 0.05 });
  }
  /** gibberish voice: profile {pitch, wave, speed} */
  voice(p, syll = 6) {
    if (!this.ctx) return; const t = this.now;
    for (let i = 0; i < Math.min(syll, 14); i++) {
      const f = p.pitch * (0.85 + Math.random() * 0.4), d = p.speed * (0.6 + Math.random() * 0.6);
      this.tone(p.wave || 'triangle', f, d, 0.07, { t: t + i * p.speed * 1.05, f1: f * (0.8 + Math.random() * 0.5), lp: p.lp || 2500, vib: p.vib });
    }
  }
  // ---- engine
  engineStart(profile) {
    if (!this.ctx || this.eng) return; const c = this.ctx;
    const o1 = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o1.type = profile.wave || 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 600; g.gain.value = 0;
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.sfxBus); o1.start(); o2.start();
    this.eng = { o1, o2, f, g, base: profile.base || 40 };
    g.gain.linearRampToValueAtTime(0.09, c.currentTime + 0.4);
    this.tone('sawtooth', 50, 0.6, 0.15, { f1: 140, lp: 700 });
  }
  engineSet(rpm, throttle) {
    if (!this.eng) return; const e = this.eng, t = this.now, f = e.base + rpm * 0.028;
    e.o1.frequency.setTargetAtTime(f, t, 0.05); e.o2.frequency.setTargetAtTime(f * 0.501, t, 0.05);
    e.f.frequency.setTargetAtTime(400 + throttle * 1800 + rpm * 0.2, t, 0.08); e.g.gain.setTargetAtTime(0.05 + throttle * 0.06, t, 0.1);
  }
  engineStop() { if (!this.eng) return; const e = this.eng, t = this.now; e.g.gain.setTargetAtTime(0, t, 0.15); e.o1.stop(t + 0.6); e.o2.stop(t + 0.6); this.eng = null; }
  // ---- ambience
  ambience(rain, wind) {
    if (!this.ctx) return; const c = this.ctx;
    if (!this.amb) {
      const mk = (type, f) => { const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.sfxBus); s.start(); return g; };
      this.amb = { rain: mk('highpass', 1200), wind: mk('lowpass', 500) };
    }
    this.amb.rain.gain.setTargetAtTime(rain * 0.18, this.now, 0.5); this.amb.wind.gain.setTargetAtTime(wind * 0.2, this.now, 0.5);
  }
  // ---- music
  setMusic(style) { if (style === this.style) return; this.style = style; this.step = 0; this.bar = 0; if (this.ctx) this.nextStep = this.ctx.currentTime + 0.1; this.rng = mulberry((style || '').length * 7919 + Date.now() % 1000); this.genPatterns(); }
  genPatterns() {
    const r = this.rng || Math.random; this.pat = { mel: [], arp: [] };
    for (let i = 0; i < 16; i++) this.pat.mel.push(r() < 0.55 ? Math.floor(r() * 8) : -1);
    for (let i = 0; i < 16; i++) this.pat.arp.push(Math.floor(r() * 4));
    this.pat.hatRoll = Math.floor(r() * 4);
  }
  schedule() {
    if (!this.ctx || !this.style || this.ctx.state !== 'running') return;
    const S = STYLES[this.style]; if (!S) return;
    const spb = 60 / S.bpm / (S.div || 4);
    while (this.nextStep < this.ctx.currentTime + 0.12) {
      try { S.play(this, this.nextStep, this.step % S.steps, this.bar); } catch (e) { }
      this.nextStep += spb * (S.swing && this.step % 2 === 0 ? 1.12 : S.swing && this.step % 2 ? 0.88 : 1);
      this.step++; if (this.step % S.steps === 0) { this.bar++; if (this.bar % 4 === 0) this.genPatterns(); }
    }
  }
  // instruments (music bus)
  kick(t, v = 1) { this.tone('sine', 150, 0.35, 0.9 * v, { t, f1: 42, dest: this.musicBus }); }
  snare(t, v = 1) { this.noise(0.18, 0.45 * v, { t, type: 'highpass', f: 1500, dest: this.musicBus }); this.tone('triangle', 220, 0.1, 0.3 * v, { t, f1: 160, dest: this.musicBus }); }
  clap(t, v = 1) { for (let i = 0; i < 3; i++) this.noise(0.08, 0.3 * v, { t: t + i * 0.012, type: 'bandpass', f: 1300, q: 1.2, dest: this.musicBus }); }
  hat(t, v = 1, open) { this.noise(open ? 0.22 : 0.04, 0.18 * v, { t, type: 'highpass', f: 7500, dest: this.musicBus }); }
  cowbell(t, m, v = 1) { const f = mtof(m); this.tone('square', f, 0.22, 0.12 * v, { t, lp: 3000, dest: this.crunch }); this.tone('square', f * 1.48, 0.22, 0.08 * v, { t, lp: 3000, dest: this.crunch }); }
  b808(t, m, d, v = 1, slide) { this.tone('sine', mtof(m), d, 0.6 * v, { t, f1: slide ? mtof(slide) : undefined, dest: this.crunch, rel: 0.1 }); }
  bass(t, m, d, v = 1) { this.tone('sawtooth', mtof(m), d, 0.22 * v, { t, lp: 700, q: 4, dest: this.musicBus }); }
  lead(t, m, d, v = 1, w = 'square') { this.tone(w, mtof(m), d, 0.08 * v, { t, lp: 4000, dest: this.musicBus, vib: d > 0.3 ? 5 : 0 }); }
  pad(t, ms, d, v = 1) { ms.forEach(m => { this.tone('sawtooth', mtof(m), d, 0.03 * v, { t, lp: 1400, attack: d * 0.3, rel: d * 0.4, dest: this.musicBus, detune: -8 }); this.tone('sawtooth', mtof(m), d, 0.03 * v, { t, lp: 1400, attack: d * 0.3, rel: d * 0.4, dest: this.musicBus, detune: 8 }); }); }
  pluck(t, m, v = 1) { this.tone('triangle', mtof(m), 0.5, 0.14 * v, { t, dest: this.musicBus, rel: 0.45, attack: 0.002 }); this.tone('sine', mtof(m + 12), 0.25, 0.05 * v, { t, dest: this.musicBus, detune: 6 }); }
  daf(t, v = 1, edge) { if (!edge) this.tone('sine', 90, 0.25, 0.5 * v, { t, f1: 60, dest: this.musicBus }); this.noise(edge ? 0.12 : 0.2, (edge ? 0.25 : 0.12) * v, { t, type: 'highpass', f: 5000, dest: this.musicBus }); }
  bell(t, m, v = 1) { this.tone('sine', mtof(m), 1.2, 0.08 * v, { t, dest: this.musicBus, rel: 1.1 }); this.tone('sine', mtof(m) * 2.76, 0.6, 0.03 * v, { t, dest: this.musicBus }); }
}

const MINOR = [0, 2, 3, 5, 7, 8, 10, 12], MAJOR = [0, 2, 4, 5, 7, 9, 11, 12], SHUR = [0, 1, 3, 5, 7, 8, 10, 12];
const STYLES = {
  electro: { bpm: 124, steps: 16, play(a, t, s, bar) {
    const prog = [57, 53, 48, 55][bar % 4];
    if (s % 4 === 0) a.kick(t); if (s % 4 === 2) a.hat(t, 1, true); else a.hat(t, 0.5);
    if (s === 4 || s === 12) a.clap(t);
    if (s % 2 === 1) a.bass(t, prog - 24 + (s % 8 === 7 ? 12 : 0), 0.12);
    if (s === 0) a.pad(t, [prog, prog + 3, prog + 7].map(m => m + (bar % 2 ? 0 : 12)), 1.9, 0.8);
    if (bar % 8 >= 4) { const n = a.pat.arp[s]; a.lead(t, prog + 12 + [0, 3, 7, 12][n], 0.1, 0.8, 'sawtooth'); }
    else if (a.pat.mel[s] >= 0 && s % 2 === 0) a.lead(t, prog + 12 + MINOR[a.pat.mel[s]], 0.2, 0.7);
  } },
  phonk: { bpm: 140, steps: 16, play(a, t, s, bar) {
    const root = [41, 41, 44, 39][bar % 4];
    if (s === 0 || s === 10 || (s === 7 && bar % 2)) a.kick(t, 1.1);
    if (s === 8) { a.snare(t); a.clap(t, 0.6); }
    if (s % 2 === 0) a.hat(t, 0.5); else if (a.pat.hatRoll === bar % 4 && s > 11) a.hat(t, 0.4);
    if (s === 0) a.b808(t, root - 12, 0.9, 1, s === 0 && bar % 4 === 3 ? root - 17 : null);
    if (s === 10) a.b808(t, root - 12 + 3, 0.4, 0.8);
    const m = a.pat.mel[s]; if (m >= 0) a.cowbell(t, root + 24 + MINOR[m], 0.9);
  } },
  persian: { bpm: 112, steps: 12, div: 4, play(a, t, s, bar) {
    if (s === 0 || s === 6) a.daf(t, 1); if (s === 3 || s === 9 || s === 11) a.daf(t, 0.6, true); if (s === 4) a.daf(t, 0.5);
    const root = 62; if (s === 0) a.tone('triangle', mtof(root - 24), 1.6, 0.12, { t, dest: a.musicBus, lp: 600 });
    const m = a.pat.mel[s]; if (m >= 0) { a.pluck(t, root + SHUR[m]); if (s % 3 === 0) a.pluck(t + 0.06, root + SHUR[m]); }
  } },
  chip: { bpm: 150, steps: 16, play(a, t, s, bar) {
    const prog = [60, 57, 53, 55][bar % 4];
    if (s % 8 === 0) a.tone('sine', 120, 0.15, 0.5, { t, f1: 50, dest: a.musicBus }); if (s % 8 === 4) a.noise(0.08, 0.2, { t, type: 'highpass', f: 3000, dest: a.musicBus });
    if (s % 2 === 0) a.tone('triangle', mtof(prog - 24 + (s % 4 ? 7 : 0)), 0.12, 0.2, { t, dest: a.musicBus });
    const m = a.pat.mel[s]; if (m >= 0) a.tone('square', mtof(prog + 12 + MAJOR[m]), 0.11, 0.06, { t, dest: a.musicBus, lp: 5000 });
  } },
  spooky: { bpm: 84, steps: 16, play(a, t, s, bar) {
    if (s === 0) { a.tone('sawtooth', mtof(38), 2.8, 0.05, { t, lp: 300, dest: a.musicBus }); a.kick(t, 0.6); }
    if (s === 8) a.kick(t, 0.4);
    const dim = [0, 3, 6, 9, 12, 15, 18, 21]; const m = a.pat.mel[s];
    if (m >= 0 && s % 4 === 0) a.tone('sine', mtof(62 + dim[m]), 0.6, 0.07, { t, vib: 6, attack: 0.1, dest: a.musicBus });
    if (s === 14 && bar % 2) a.bell(t, 74);
  } },
  space: { bpm: 70, steps: 16, play(a, t, s, bar) {
    const prog = [57, 53, 60, 55][bar % 4];
    if (s === 0) a.pad(t, [prog, prog + 4, prog + 7, prog + 11], 3.3, 1);
    const m = a.pat.mel[s]; if (m >= 0 && s % 3 === 0) a.bell(t, prog + 12 + MAJOR[m], 0.8);
  } },
  city: { bpm: 92, steps: 16, swing: true, play(a, t, s, bar) {
    const prog = [53, 57, 55, 52][bar % 4];
    if (s === 0 || s === 10) a.kick(t, 0.7); if (s === 4 || s === 12) a.snare(t, 0.5); if (s % 2 === 0) a.hat(t, 0.35);
    if (s === 0) [0, 4, 7, 11].forEach(n => a.tone('sine', mtof(prog + n), 1.7, 0.04, { t, dest: a.musicBus, attack: 0.02 }));
    if (s === 0 || s === 8) a.tone('triangle', mtof(prog - 24), 0.6, 0.18, { t, dest: a.musicBus, lp: 500 });
    const m = a.pat.mel[s]; if (m >= 0 && s % 4 === 2) a.tone('triangle', mtof(prog + 12 + MAJOR[m]), 0.3, 0.06, { t, dest: a.musicBus });
  } },
  heaven: { bpm: 80, steps: 16, play(a, t, s, bar) {
    const prog = [60, 65, 67, 64][bar % 4];
    if (s === 0) a.pad(t, [prog, prog + 4, prog + 7], 3, 0.9);
    if (s % 2 === 0) a.pluck(t, prog + 12 + MAJOR[a.pat.arp[s] * 2 % 8], 0.6);
  } },
  rap: { bpm: 92, steps: 16, play(a, t, s, bar) {
    const root = 40;
    if (s === 0 || s === 7 || s === 10) a.kick(t, 1.1); if (s === 4 || s === 12) { a.snare(t); a.clap(t, 0.5); }
    if (s % 2 === 0) a.hat(t, 0.4); if (s === 0) a.b808(t, root - 12, 0.7, 0.9);
    const m = a.pat.mel[s]; if (m >= 0 && s % 4 === 0) a.cowbell(t, root + 26 + MINOR[m], 0.6);
  } },
};
export const MUSIC_STYLES = { electro: 'الکترونیک', phonk: 'فونک', persian: 'شاد ایرانی', chip: 'پیکسلی', spooky: 'ترسناک کارتونی', space: 'فضایی', city: 'شهری', heaven: 'آسمانی', rap: 'بیت رپ' };
export const Audio = new AudioSys();
export const clampVol = v => clamp(v, 0, 1);
