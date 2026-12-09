// core.js — shared helpers: random numbers, math, Persian digits, sound, procedural textures
'use strict';

const T = 5;          // tile size (world units)
const WALL_H = 5.5;   // wall / tunnel height
const V3 = THREE.Vector3;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = {
  range: (rng, a, b) => a + (b - a) * rng(),
  int: (rng, a, b) => a + Math.floor(rng() * (b - a + 1)),
  pick: (rng, arr) => arr[Math.floor(rng() * arr.length)],
  shuffle(rng, arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }
};
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeIO = t => { t = clamp(t, 0, 1); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
const dampAngle = (a, b, k, dt) => a + angDiff(a, b) * (1 - Math.exp(-k * dt));

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const fa = n => String(n).replace(/\d/g, d => FA_DIGITS[d]);

function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function shadeHex(h, f) { // f>0 lighten, f<0 darken
  const c = hexToRgb(h).map(v => Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f)));
  return '#' + c.map(v => clamp(v, 0, 255).toString(16).padStart(2, '0')).join('');
}
function hueShift(h, deg, lightF) {
  const c = new THREE.Color(h); const hsl = {}; c.getHSL(hsl);
  c.setHSL((hsl.h + deg / 360 + 1) % 1, hsl.s, clamp(hsl.l * (1 + (lightF || 0)), 0, 1));
  return '#' + c.getHexString();
}

// ---------------------------------------------------------------- sound (synthesised, no files)
const Sound = {
  ctx: null, master: null, on: true, amb: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = this.on ? 0.55 : 0; this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate; const b = this.ctx.createBuffer(1, len, len); const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; this.noiseBuf = b;
      this.startAmbient();
    } catch (e) { this.ctx = null; }
  },
  setOn(v) { this.on = v; if (this.master) this.master.gain.setTargetAtTime(v ? 0.55 : 0, this.ctx.currentTime, 0.05); },
  tone(freq, dur, type, vol, slideTo, delay) {
    if (!this.ctx) return; const t = this.ctx.currentTime + (delay || 0);
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t); if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  },
  noise(dur, vol, freq, q, type, delay, sweepTo) {
    if (!this.ctx) return; const t = this.ctx.currentTime + (delay || 0);
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.setValueAtTime(freq || 1000, t); f.Q.value = q || 1;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  },
  startAmbient() {
    const c = this.ctx; const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; const g = c.createGain(); g.gain.value = 0.05;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07; const lg = c.createGain(); lg.gain.value = 120; lfo.connect(lg); lg.connect(f.frequency);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(); lfo.start();
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 55; const og = c.createGain(); og.gain.value = 0.018; o.connect(og); og.connect(this.master); o.start();
  },
  shoot() { this.tone(880, 0.12, 'square', 0.08, 220); this.tone(1320, 0.07, 'sine', 0.06, 440); this.noise(0.08, 0.08, 3000, 0.8, 'highpass'); },
  hit() { this.tone(420, 0.09, 'triangle', 0.14, 260); },
  poof() { [660, 880, 1100, 1320].forEach((f, i) => this.tone(f, 0.16, 'sine', 0.09, f * 1.2, i * 0.045)); this.noise(0.25, 0.08, 1800, 0.6, 'bandpass', 0, 5000); },
  hurt() { this.tone(160, 0.25, 'sawtooth', 0.1, 70); this.noise(0.15, 0.12, 400, 1, 'lowpass'); },
  pickup() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.1, 0, i * 0.06)); },
  reload() { this.noise(0.05, 0.15, 2400, 3, 'bandpass'); this.noise(0.06, 0.15, 1600, 3, 'bandpass', 0.35); this.tone(300, 0.05, 'square', 0.05, 0, 0.36); },
  empty() { this.noise(0.03, 0.12, 3500, 4, 'bandpass'); },
  step(run) { this.noise(run ? 0.07 : 0.06, run ? 0.07 : 0.045, 260 + Math.random() * 80, 1.5, 'lowpass'); },
  paper() { this.noise(0.35, 0.1, 2500, 0.7, 'bandpass', 0, 6000); this.noise(0.2, 0.06, 4000, 0.7, 'highpass', 0.25); },
  enemyShot() { this.tone(300, 0.18, 'sine', 0.06, 600); },
  win() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.12, 0, i * 0.11)); },
  door() { this.tone(196, 0.8, 'sine', 0.12, 392); this.tone(294, 0.8, 'sine', 0.08, 588, 0.15); },
  lose() { [392, 330, 262].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.1, f * 0.9, i * 0.18)); },
  coin() { const f = 1480 + Math.random() * 180; this.tone(f, 0.06, 'square', 0.03); this.tone(f * 1.34, 0.13, 'sine', 0.05, 0, 0.05); },
  dash() { this.noise(0.24, 0.15, 500, 0.8, 'bandpass', 0, 3400); this.tone(220, 0.18, 'sine', 0.05, 520); },
  boom() { this.noise(0.55, 0.26, 900, 0.7, 'lowpass', 0, 110); this.tone(120, 0.45, 'sine', 0.16, 42); [784, 1046].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.05, f * 1.5, 0.05 + i * 0.06)); },
  chest() { this.noise(0.2, 0.12, 420, 2, 'bandpass', 0, 900); [523, 659, 784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.08, 0, 0.25 + i * 0.07)); },
  swap() { this.noise(0.05, 0.1, 2200, 3, 'bandpass'); this.tone(660, 0.07, 'square', 0.04, 990, 0.05); },
  spread() { this.noise(0.18, 0.17, 1700, 0.6, 'bandpass', 0, 380); this.tone(330, 0.15, 'square', 0.07, 110); this.tone(990, 0.08, 'sine', 0.05, 1980); },
  laser() { this.tone(1900 + Math.random() * 200, 0.06, 'sawtooth', 0.03, 900); },
  bubble() { this.tone(260, 0.22, 'sine', 0.13, 880); this.noise(0.12, 0.05, 1300, 2, 'bandpass'); },
  crit() { this.tone(1760, 0.12, 'triangle', 0.08, 2637); this.tone(420, 0.09, 'triangle', 0.1, 260); },
  combo(n) { const f = 523 * Math.pow(1.06, Math.min(n, 24)); this.tone(f, 0.16, 'triangle', 0.08, f * 1.5); },
  buy() { [784, 1046, 1318, 1568].forEach((f, i) => this.tone(f, 0.16, 'square', 0.045, 0, i * 0.06)); },
  shield() { this.tone(440, 0.35, 'sine', 0.09, 880); this.tone(660, 0.35, 'sine', 0.06, 1320, 0.06); },
  block() { this.tone(980, 0.14, 'triangle', 0.09, 620); this.noise(0.08, 0.06, 3000, 2, 'bandpass'); },
  slowmo() { this.tone(420, 1.4, 'sine', 0.12, 90); this.noise(1.2, 0.06, 2400, 0.6, 'bandpass', 0, 300); },
  drone() { this.tone(1250, 0.06, 'square', 0.022, 1900); },
  star(i) { this.tone(659 * Math.pow(1.26, i), 0.35, 'triangle', 0.11); this.tone(1318 * Math.pow(1.26, i), 0.25, 'sine', 0.05, 0, 0.04); },
  pc() { [988, 1319, 1760].forEach((f, i) => this.tone(f, 0.08, 'square', 0.03, 0, i * 0.08)); this.noise(0.4, 0.03, 5200, 0.8, 'highpass', 0.05); },
  camSw() { this.noise(0.07, 0.07, 4200, 1.2, 'highpass'); this.tone(1500, 0.04, 'square', 0.02, 0, 0.03); },
  tele() { this.tone(260, 0.45, 'sine', 0.12, 1500); this.tone(520, 0.4, 'triangle', 0.06, 2100, 0.05); this.noise(0.4, 0.06, 1200, 0.7, 'bandpass', 0, 6000); },
  stairs() { [392, 494, 587, 784].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.09, 0, i * 0.09)); this.noise(0.6, 0.05, 900, 0.6, 'bandpass', 0, 3000); },
  // v5: super powers, new weapons, bosses, golden creature, vaults, missions, achievements, wheel, arena
  superReady() { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.07, f * 1.02, i * 0.05)); },
  nova() { this.noise(0.9, 0.3, 1400, 0.5, 'lowpass', 0, 90); this.tone(90, 0.8, 'sine', 0.22, 38); [523, 784, 1046, 1568].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.07, f * 1.5, i * 0.04)); },
  freeze() { [1568, 2093, 2637, 3136].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.06, f * 0.7, i * 0.05)); this.noise(0.8, 0.12, 6000, 0.8, 'highpass', 0, 2500); },
  meteor() { this.noise(0.5, 0.1, 400, 0.7, 'bandpass', 0, 3200); this.tone(1200, 0.4, 'sine', 0.05, 300); },
  zap() { this.noise(0.12, 0.16, 5200, 0.7, 'highpass'); this.tone(1900, 0.09, 'sawtooth', 0.05, 380); this.tone(140, 0.12, 'square', 0.05, 70); },
  disc() { this.noise(0.25, 0.07, 1200, 3, 'bandpass', 0, 2600); this.tone(620, 0.16, 'triangle', 0.05, 980); },
  catchDisc() { this.tone(1320, 0.06, 'square', 0.03); this.noise(0.04, 0.08, 2600, 3, 'bandpass'); },
  bossIntro() { [196, 262, 330, 392].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.11, 0, i * 0.14)); this.tone(98, 1.1, 'sine', 0.14, 0, 0.1); },
  bossCharge() { this.tone(220, 0.6, 'triangle', 0.08, 660); this.noise(0.6, 0.05, 600, 1.2, 'bandpass', 0, 2400); },
  slam() { this.noise(0.5, 0.28, 700, 0.6, 'lowpass', 0, 80); this.tone(70, 0.5, 'sine', 0.2, 35); },
  summon() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.25, 'sine', 0.07, f * 1.5, i * 0.08)); },
  golden() { [1046, 1318, 1568, 2093, 1568, 2093].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.06, 0, i * 0.07)); },
  key() { [1318, 1760, 2349].forEach((f, i) => this.tone(f, 0.3, 'sine', 0.08, 0, i * 0.08)); this.noise(0.2, 0.04, 6000, 1, 'highpass', 0.1); },
  vault() { this.noise(0.4, 0.14, 300, 2, 'bandpass', 0, 700); [392, 523, 659, 784, 1046, 1318, 1568, 2093].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.08, 0, 0.35 + i * 0.07)); },
  mission() { [659, 880, 1175].forEach((f, i) => this.tone(f, 0.2, 'square', 0.04, 0, i * 0.07)); this.tone(1760, 0.35, 'sine', 0.05, 0, 0.22); },
  ach() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.09, 0, i * 0.09)); this.tone(2093, 0.5, 'sine', 0.05, 0, 0.36); },
  tick() { this.tone(2400, 0.025, 'square', 0.025); },
  wave() { this.tone(330, 0.3, 'square', 0.06, 0); this.tone(440, 0.3, 'square', 0.06, 0, 0.18); this.tone(660, 0.5, 'triangle', 0.08, 0, 0.36); }
};

// ---------------------------------------------------------------- procedural textures
function canv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h || w; return c; }
function speckle(ctx, rng, S, n, cols, a0, a1, s0, s1) {
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = R.range(rng, a0, a1); ctx.fillStyle = R.pick(rng, cols);
    const s = R.range(rng, s0, s1); ctx.fillRect(rng() * S, rng() * S, s, s);
  }
  ctx.globalAlpha = 1;
}
function grad(ctx, S, y0, y1, c0, c1) { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, c0); g.addColorStop(1, c1); ctx.fillStyle = g; ctx.fillRect(0, Math.min(y0, y1), S, Math.abs(y1 - y0)); }
function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// Every pattern paints a colour canvas (c) and a height canvas (h) in step
const PATTERNS = {
  bricks(c, h, rng, p, S, opt) {
    c.fillStyle = p.mortar; c.fillRect(0, 0, S, S); h.fillStyle = '#222'; h.fillRect(0, 0, S, S);
    const rows = opt.rows || 9, bh = S / rows, bw = S / (opt.cols || 4), m = S / 128;
    for (let r = 0; r < rows; r++) for (let k = -1; k < (opt.cols || 4) + 1; k++) {
      const x = k * bw + (r % 2 ? bw / 2 : 0) + R.range(rng, -2, 2), y = r * bh;
      c.fillStyle = shadeHex(R.pick(rng, p.wall), R.range(rng, -0.12, 0.1)); rrect(c, x + m, y + m, bw - 2 * m, bh - 2 * m, m * 1.5); c.fill();
      const v = R.int(rng, 150, 215); h.fillStyle = `rgb(${v},${v},${v})`; rrect(h, x + m, y + m, bw - 2 * m, bh - 2 * m, m * 2); h.fill();
      if (p.sprinkle) for (let i = 0; i < 4; i++) { c.fillStyle = R.pick(rng, p.sprinkle); c.fillRect(x + rng() * bw, y + rng() * bh, S / 90, S / 45); }
    }
  },
  blocks(c, h, rng, p, S) { PATTERNS.bricks(c, h, rng, p, S, { rows: 4, cols: 2 }); },
  cobble(c, h, rng, p, S) {
    c.fillStyle = p.mortar; c.fillRect(0, 0, S, S); h.fillStyle = '#1a1a1a'; h.fillRect(0, 0, S, S);
    for (let i = 0; i < 70; i++) {
      const x = rng() * S, y = rng() * S, rx = R.range(rng, S / 22, S / 11), ry = rx * R.range(rng, 0.6, 1);
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        c.fillStyle = shadeHex(R.pick(rng, p.wall), R.range(rng, -0.15, 0.08));
        c.beginPath(); c.ellipse(x + ox, y + oy, rx, ry, rng() * 3, 0, 7); c.fill();
        const v = R.int(rng, 140, 220); h.fillStyle = `rgb(${v},${v},${v})`; h.beginPath(); h.ellipse(x + ox, y + oy, rx * 0.92, ry * 0.92, 0, 0, 7); h.fill();
      }
    }
    if (p.glowCrack) { c.strokeStyle = p.glowCrack; c.lineWidth = S / 200; c.globalAlpha = 0.85; for (let i = 0; i < 6; i++) { c.beginPath(); let x = rng() * S, y = rng() * S; c.moveTo(x, y); for (let k = 0; k < 8; k++) { x += R.range(rng, -S / 14, S / 14); y += R.range(rng, -S / 14, S / 14); c.lineTo(x, y); } c.stroke(); } c.globalAlpha = 1; }
  },
  sand(c, h, rng, p, S) {
    for (let y = 0; y < S; y += S / 32) { const v = R.range(rng, -0.08, 0.08); c.fillStyle = shadeHex(R.pick(rng, p.wall), v); c.fillRect(0, y, S, S / 32 + 1); const g = 150 + v * 300 | 0; h.fillStyle = `rgb(${g},${g},${g})`; h.fillRect(0, y, S, S / 32 + 1); }
    PATTERNS._lines(c, h, rng, p, S, 4);
  },
  _lines(c, h, rng, p, S, n) { c.strokeStyle = p.mortar; h.strokeStyle = '#111'; c.lineWidth = h.lineWidth = S / 160; for (let i = 0; i < n; i++) { const y = rng() * S; for (const ctx of [c, h]) { ctx.beginPath(); ctx.moveTo(0, y); for (let x = 0; x <= S; x += S / 16) ctx.lineTo(x, y + Math.sin(x * 0.05 + i) * S / 60); ctx.stroke(); } } },
  ice(c, h, rng, p, S) {
    grad(c, S, 0, S, p.wall[2] || p.wall[0], p.wall[1]); h.fillStyle = '#999'; h.fillRect(0, 0, S, S);
    for (let i = 0; i < 40; i++) { c.globalAlpha = 0.18; c.fillStyle = R.pick(rng, p.wall); const x = rng() * S, y = rng() * S, r = R.range(rng, S / 20, S / 6); c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r * .6, y); c.lineTo(x, y + r); c.lineTo(x - r * .6, y); c.fill(); }
    c.globalAlpha = 0.7; c.strokeStyle = '#ffffff'; h.strokeStyle = '#444'; c.lineWidth = h.lineWidth = S / 300;
    for (let i = 0; i < 9; i++) { let x = rng() * S, y = rng() * S; c.beginPath(); h.beginPath(); c.moveTo(x, y); h.moveTo(x, y); for (let k = 0; k < 6; k++) { x += R.range(rng, -S / 9, S / 9); y += R.range(rng, -S / 9, S / 9); c.lineTo(x, y); h.lineTo(x, y); } c.stroke(); h.stroke(); }
    c.globalAlpha = 1; speckle(c, rng, S, 300, ['#ffffff'], 0.2, 0.7, 1, 3);
  },
  crystal(c, h, rng, p, S) {
    c.fillStyle = p.mortar; c.fillRect(0, 0, S, S); h.fillStyle = '#333'; h.fillRect(0, 0, S, S);
    for (let i = 0; i < 46; i++) {
      const x = rng() * S, y = rng() * S, r = R.range(rng, S / 16, S / 7), n = R.int(rng, 5, 7), a0 = rng() * 6;
      const pts = []; for (let k = 0; k < n; k++) { const a = a0 + k / n * 6.283, rr = r * R.range(rng, 0.6, 1); pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]); }
      const col = R.pick(rng, p.wall); const g = c.createLinearGradient(x - r, y - r, x + r, y + r); g.addColorStop(0, shadeHex(col, 0.35)); g.addColorStop(1, shadeHex(col, -0.3));
      c.fillStyle = g; c.beginPath(); pts.forEach((q, k) => k ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.closePath(); c.fill();
      const v = R.int(rng, 150, 230); h.fillStyle = `rgb(${v},${v},${v})`; h.beginPath(); pts.forEach((q, k) => k ? h.lineTo(q[0], q[1]) : h.moveTo(q[0], q[1])); h.closePath(); h.fill();
    }
    speckle(c, rng, S, 200, ['#ffffff'], 0.3, 0.9, 1, 2.5);
  },
  panels(c, h, rng, p, S) {
    c.fillStyle = p.mortar; c.fillRect(0, 0, S, S); h.fillStyle = '#222'; h.fillRect(0, 0, S, S);
    const n = 3, w = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = i * w + 3, y = j * w + 3, ww = w - 6; const col = R.pick(rng, p.wall);
      const g = c.createLinearGradient(x, y, x + ww, y + ww); g.addColorStop(0, shadeHex(col, 0.12)); g.addColorStop(1, shadeHex(col, -0.12));
      c.fillStyle = g; c.fillRect(x, y, ww, ww); h.fillStyle = '#bbb'; h.fillRect(x, y, ww, ww);
      c.fillStyle = shadeHex(col, -0.35); h.fillStyle = '#eee';
      for (const [rx, ry] of [[8, 8], [ww - 8, 8], [8, ww - 8], [ww - 8, ww - 8]]) { c.beginPath(); c.arc(x + rx, y + ry, S / 110, 0, 7); c.fill(); h.beginPath(); h.arc(x + rx, y + ry, S / 110, 0, 7); h.fill(); }
      if (rng() < .35) { c.fillStyle = shadeHex(col, -0.2); for (let k = 0; k < 5; k++) c.fillRect(x + ww * .2, y + ww * (.3 + k * .1), ww * .6, S / 180); }
    }
    if (p.stars) speckle(c, rng, S, 160, ['#ffffff', '#cfc4ff', '#9fe7ff'], 0.4, 1, 1, 2.6);
    if (p.stripe) { c.fillStyle = p.stripe; c.globalAlpha = .85; c.fillRect(0, S * .62, S, S / 22); c.globalAlpha = 1; }
  },
  planks(c, h, rng, p, S) {
    const n = 6, w = S / n;
    for (let i = 0; i < n; i++) {
      const col = shadeHex(R.pick(rng, p.wall), R.range(rng, -0.1, 0.1)); c.fillStyle = col; c.fillRect(i * w, 0, w, S);
      h.fillStyle = '#aaa'; h.fillRect(i * w, 0, w, S);
      c.strokeStyle = shadeHex(col, -0.25); c.lineWidth = 1; c.globalAlpha = 0.5;
      for (let k = 0; k < 7; k++) { c.beginPath(); const x0 = i * w + rng() * w; c.moveTo(x0, 0); for (let y = 0; y <= S; y += 16) c.lineTo(x0 + Math.sin(y * 0.03 + k) * 3, y); c.stroke(); }
      c.globalAlpha = 1; c.fillStyle = p.mortar; c.fillRect(i * w, 0, 3, S); h.fillStyle = '#222'; h.fillRect(i * w, 0, 3, S);
      c.fillStyle = shadeHex(col, -0.4); for (const y of [S * .12, S * .88]) { c.beginPath(); c.arc(i * w + w / 2, y, 3, 0, 7); c.fill(); }
    }
  },
  hedge(c, h, rng, p, S) {
    c.fillStyle = p.mortar; c.fillRect(0, 0, S, S); h.fillStyle = '#333'; h.fillRect(0, 0, S, S);
    for (let i = 0; i < 1500; i++) {
      const x = rng() * S, y = rng() * S, r = R.range(rng, S / 90, S / 40); const col = shadeHex(R.pick(rng, p.wall), R.range(rng, -0.2, 0.15));
      c.fillStyle = col; c.beginPath(); c.ellipse(x, y, r * 1.6, r, rng() * 3, 0, 7); c.fill();
      const v = R.int(rng, 120, 240); h.fillStyle = `rgb(${v},${v},${v})`; h.beginPath(); h.ellipse(x, y, r * 1.6, r, 0, 0, 7); h.fill();
    }
    if (p.flowers) for (let i = 0; i < 26; i++) { c.fillStyle = R.pick(rng, p.flowers); const x = rng() * S, y = rng() * S; for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(x + Math.cos(k * 1.26) * 4, y + Math.sin(k * 1.26) * 4, 3.2, 0, 7); c.fill(); } c.fillStyle = '#ffe36b'; c.beginPath(); c.arc(x, y, 2.4, 0, 7); c.fill(); }
  },
  books(c, h, rng, p, S) {
    c.fillStyle = p.mortar; c.fillRect(0, 0, S, S); h.fillStyle = '#222'; h.fillRect(0, 0, S, S);
    const shelves = 5, sh = S / shelves;
    for (let s = 0; s < shelves; s++) {
      const y0 = s * sh; c.fillStyle = shadeHex(p.wood, -0.1); c.fillRect(0, y0 + sh - S / 40, S, S / 40); h.fillStyle = '#ccc'; h.fillRect(0, y0 + sh - S / 40, S, S / 40);
      let x = 2; while (x < S - 4) {
        const bw = R.range(rng, S / 60, S / 30), bh = R.range(rng, sh * 0.62, sh * 0.88); const col = R.pick(rng, p.wall);
        if (rng() < 0.06) { x += bw * 1.5; continue; }
        c.fillStyle = shadeHex(col, R.range(rng, -0.15, 0.1)); c.fillRect(x, y0 + sh - S / 40 - bh, bw - 1, bh);
        c.fillStyle = '#e9cf7d'; c.globalAlpha = .6; c.fillRect(x, y0 + sh - S / 40 - bh * .8, bw - 1, 2); c.fillRect(x, y0 + sh - S / 40 - bh * .25, bw - 1, 2); c.globalAlpha = 1;
        const v = R.int(rng, 140, 210); h.fillStyle = `rgb(${v},${v},${v})`; h.fillRect(x, y0 + sh - S / 40 - bh, bw - 1, bh); x += bw;
      }
    }
  },
  coral(c, h, rng, p, S) {
    grad(c, S, 0, S, p.wall[0], p.wall[1]); h.fillStyle = '#777'; h.fillRect(0, 0, S, S);
    for (let i = 0; i < 260; i++) { const x = rng() * S, y = rng() * S, r = R.range(rng, S / 80, S / 22); const v = R.int(rng, 60, 230);
      c.fillStyle = shadeHex(R.pick(rng, p.wall), R.range(rng, -0.25, 0.2)); c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); h.fillStyle = `rgb(${v},${v},${v})`; h.beginPath(); h.arc(x, y, r, 0, 7); h.fill(); }
    speckle(c, rng, S, 160, p.sprinkle || ['#ffd1e8'], 0.5, 0.9, 2, 4);
  }
};
const FLOORS = {
  flag(c, h, rng, p, S) {
    c.fillStyle = p.mortar; c.fillRect(0, 0, S, S); h.fillStyle = '#222'; h.fillRect(0, 0, S, S);
    const n = 2, w = S / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { c.fillStyle = shadeHex(R.pick(rng, p.floor), R.range(rng, -0.1, 0.08)); rrect(c, i * w + 3, j * w + 3, w - 6, w - 6, 6); c.fill(); h.fillStyle = '#bbb'; rrect(h, i * w + 3, j * w + 3, w - 6, w - 6, 6); h.fill(); }
    speckle(c, rng, S, 500, [p.mortar, shadeHex(p.floor[0], 0.2)], 0.15, 0.4, 1, 4);
  },
  dirt(c, h, rng, p, S) { c.fillStyle = p.floor[0]; c.fillRect(0, 0, S, S); h.fillStyle = '#888'; h.fillRect(0, 0, S, S); speckle(c, rng, S, 2400, p.floor.concat([p.mortar]), 0.2, 0.6, 2, 7); speckle(h, rng, S, 900, ['#444', '#ccc'], 0.3, 0.6, 2, 6); },
  smooth(c, h, rng, p, S) { grad(c, S, 0, S, p.floor[0], p.floor[1]); h.fillStyle = '#999'; h.fillRect(0, 0, S, S); speckle(c, rng, S, 300, ['#ffffff'], 0.08, 0.3, 2, 6); c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 1; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(rng() * S, rng() * S); c.lineTo(rng() * S, rng() * S); c.stroke(); } },
  wood(c, h, rng, p, S) { PATTERNS.planks(c, h, rng, { wall: p.floor, mortar: p.mortar }, S); },
  metal(c, h, rng, p, S) { PATTERNS.panels(c, h, rng, { wall: p.floor, mortar: p.mortar }, S); },
  grass(c, h, rng, p, S) { c.fillStyle = p.floor[0]; c.fillRect(0, 0, S, S); h.fillStyle = '#777'; h.fillRect(0, 0, S, S); for (let i = 0; i < 2600; i++) { c.strokeStyle = shadeHex(R.pick(rng, p.floor), R.range(rng, -0.2, 0.2)); c.lineWidth = 1.4; const x = rng() * S, y = rng() * S; c.beginPath(); c.moveTo(x, y); c.lineTo(x + R.range(rng, -3, 3), y - R.range(rng, 3, 8)); c.stroke(); } if (p.leaves) speckle(c, rng, S, 160, p.leaves, 0.7, 1, 4, 8); },
  checker(c, h, rng, p, S) { const n = 4, w = S / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { c.fillStyle = (i + j) % 2 ? p.floor[0] : p.floor[1]; c.fillRect(i * w, j * w, w, w); } h.fillStyle = '#999'; h.fillRect(0, 0, S, S); speckle(c, rng, S, 120, p.sprinkle || ['#fff'], 0.6, 0.9, 3, 6); },
  carpet(c, h, rng, p, S) { FLOORS.wood(c, h, rng, { floor: [p.wood, shadeHex(p.wood, -0.1)], mortar: shadeHex(p.wood, -0.5) }, S); c.fillStyle = p.floor[0]; c.fillRect(S * .18, 0, S * .64, S); c.strokeStyle = p.floor[1]; c.lineWidth = S / 40; c.strokeRect(S * .24, -10, S * .52, S + 20); speckle(c, rng, S, 400, [p.floor[1]], 0.15, 0.3, 2, 4); }
};

const texCache = [];
function makeTex(fn, pal, seed, S, rep) {
  const rng = mulberry32(seed); const a = canv(S), b = canv(S);
  const c = a.getContext('2d'), h = b.getContext('2d');
  fn(c, h, rng, pal, S, {});
  const map = new THREE.CanvasTexture(a); map.encoding = THREE.sRGBEncoding; map.anisotropy = 4;
  const bump = new THREE.CanvasTexture(b);
  for (const t of [map, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(rep, rep); texCache.push(t); }
  return { map, bump, canvas: a };
}
// soft wall-base shading baked as a vertical gradient on top of a wall texture
function bakeWallAO(canvas) {
  const c = canvas.getContext('2d'), S = canvas.width;
  grad(c, S, S * 0.78, S, 'rgba(0,0,0,0)', 'rgba(0,0,0,0.55)');
  grad(c, S, S * 0.16, 0, 'rgba(0,0,0,0)', 'rgba(0,0,0,0.45)');
}
function radialTex(inner, outer) {
  const a = canv(128), c = a.getContext('2d'); const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner); g.addColorStop(1, outer); c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(a); return t;
}
