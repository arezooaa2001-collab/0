import { G } from './core.js';
// Fully synthesised sound: no audio files.
let ctx = null, master = null, noiseBuf = null, amb = null, engine = null, workLoop = null, rainN = null, rotorN = null, jetN = null;
let enabled = true;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = enabled ? 0.8 : 0; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}
function noise(dur, type, freq, q, gain, t0 = 0, attack = 0.005, rate = 1) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = rate; s.loop = dur > 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); const t = ctx.currentTime + t0;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  return { f, g, t };
}
function tone(freq, dur, type = 'sine', gain = 0.2, t0 = 0, slide = 0) {
  const o = ctx.createOscillator(); o.type = type; const t = ctx.currentTime + t0;
  o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  return o;
}

// ------------------------------------------------------------------ the radio: music made on the fly
// four stations, each a small step sequencer (drums, bass, chords and a melody) that never repeats
// exactly: the melody is drawn again from the scale every few bars.
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
export const STATIONS = [
  { name: 'پاپ صنعت‌شهر', bpm: 112, root: 60, scale: [0, 2, 4, 7, 9], prog: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], kick: [0, 4, 8, 12], snare: [4, 12], hat: 2, bass: 'eighth', lead: 'triangle', pad: 'sawtooth', swing: 0 },
  { name: 'آرام و دلنشین', bpm: 80, root: 57, scale: [0, 3, 5, 7, 10], prog: [[0, 3, 7, 10], [5, 8, 12, 15], [10, 14, 17, 20], [3, 7, 10, 14]], kick: [0, 7, 10], snare: [4, 12], hat: 2, bass: 'half', lead: 'sine', pad: 'triangle', swing: 0.18, keys: true },
  { name: 'الکترونیک کارخانه', bpm: 126, root: 57, scale: [0, 3, 5, 7, 10, 12], prog: [[0, 3, 7], [0, 3, 7], [8, 12, 15], [10, 14, 17]], kick: [0, 4, 8, 12], snare: [4, 12], hat: 1, bass: 'offbeat', lead: 'square', pad: 'sawtooth', swing: 0, arp: true },
  { name: 'سنتی (سنتور و دف)', bpm: 96, root: 62, scale: [0, 1.5, 3, 5, 7, 8, 10], prog: [[0, 7], [5, 12], [3, 10], [0, 7]], kick: [0, 6, 9], snare: [3, 12], hat: 3, bass: 'half', lead: 'santur', pad: null, swing: 0.08, daf: true },
];
let music = null;
function mOsc(t, f, dur, type, gain, dest, att = 0.006, slide = 0) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur * 0.6);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
}
function mNoise(t, dur, type, freq, q, gain, dest) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function newMelody(S) {
  const m = [], n = S.scale.length;
  let i = Math.floor(n / 2);
  for (let k = 0; k < 16; k++) {
    if (Math.random() < (S.arp ? 0.9 : 0.55)) { i = Math.max(0, Math.min(n * 2 - 1, i + Math.floor(Math.random() * 5) - 2)); m.push(S.scale[i % n] + 12 * Math.floor(i / n)); } else m.push(null);
  }
  return m;
}
function musicTick() {
  if (!music || !ctx) return;
  const S = STATIONS[music.st], spb = 60 / S.bpm / 4, M = music;
  while (M.next < ctx.currentTime + 0.15) {
    const step = M.step % 16, bar = Math.floor(M.step / 16), ch = S.prog[bar % S.prog.length], t = M.next + (step % 2 ? S.swing * spb : 0), out = M.bus;
    if (step === 0 && bar % 4 === 0) M.mel = newMelody(S);
    // drums
    if (S.kick.includes(step)) { if (S.daf) { mOsc(t, 90, 0.25, 'sine', 0.5, out, 0.003, 55); mNoise(t, 0.12, 'bandpass', 900, 1.2, 0.18, out); } else mOsc(t, 150, 0.22, 'sine', 0.75, out, 0.002, 42); }
    if (S.snare.includes(step)) { if (S.daf) { mNoise(t, 0.08, 'highpass', 3000, 0.7, 0.16, out); mOsc(t, 320, 0.06, 'triangle', 0.08, out); } else { mNoise(t, 0.16, 'bandpass', 1800, 0.8, S.keys ? 0.12 : 0.3, out); mOsc(t, 190, 0.08, 'triangle', 0.12, out); } }
    if (step % S.hat === 0) mNoise(t, step % 4 === 2 ? 0.07 : 0.035, 'highpass', 7000, 0.7, S.keys ? 0.05 : 0.08, out);
    // bass
    const r = S.root - 24 + ch[0];
    if ((S.bass === 'eighth' && step % 2 === 0) || (S.bass === 'half' && step % 8 === 0) || (S.bass === 'offbeat' && step % 4 === 2)) mOsc(t, midi(r), S.bass === 'half' ? spb * 7 : spb * 1.8, S.bass === 'offbeat' ? 'sawtooth' : 'triangle', S.bass === 'offbeat' ? 0.16 : 0.3, out, 0.01);
    // chords: a soft pad on the bar (or electric-piano stabs)
    if (S.pad && step === 0) for (const c of ch) mOsc(t, midi(S.root - 12 + c), spb * 15, S.pad, S.pad === 'sawtooth' ? 0.035 : 0.06, M.padBus, 0.25);
    if (S.keys && (step === 0 || step === 6 || step === 10)) for (const c of ch) mOsc(t, midi(S.root + c), spb * 5, 'sine', 0.045, out, 0.005);
    // melody / arpeggio / santur
    if (S.arp) { const c = ch[step % ch.length] + (step % 8 >= 4 ? 12 : 0); mOsc(t, midi(S.root + c), spb * 0.9, 'square', 0.035, M.padBus); }
    const nt = M.mel && M.mel[step];
    if (nt != null && (bar % 8 >= 2 || S.lead === 'santur')) {
      const f = midi(S.root + 12 + nt);
      if (S.lead === 'santur') { mOsc(t, f, 0.5, 'triangle', 0.09, out, 0.002); mOsc(t + spb * 0.5, f, 0.3, 'triangle', 0.05, out, 0.002); mOsc(t, f * 2, 0.25, 'sine', 0.03, out, 0.002); }
      else mOsc(t, f, spb * (S.arp ? 1 : 1.9), S.lead, S.lead === 'square' ? 0.03 : 0.08, out, 0.01);
    }
    M.next += spb; M.step++;
  }
}
// silence everything while the page is hidden (app in background, tab switched)
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
});

export const Audio = {
  init() { ensure(); if (ctx && ctx.state === 'suspended') ctx.resume(); },
  // the radio: station index, or -1 for off
  radio(st) {
    ensure(); if (!ctx) return;
    if (music) { const m = music; m.g.gain.setTargetAtTime(0, ctx.currentTime, 0.3); clearInterval(m.iv); setTimeout(() => { try { m.g.disconnect(); } catch (e) {} }, 1500); music = null; }
    if (st == null || st < 0) return;
    const g = ctx.createGain(); g.gain.value = 0; g.connect(master); g.gain.setTargetAtTime(0.34, ctx.currentTime, 0.4);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600; lp.connect(g);
    music = { st, g, bus: g, padBus: lp, step: 0, next: ctx.currentTime + 0.1, mel: null };
    music.iv = setInterval(musicTick, 40); musicTick();
  },
  setEnabled(on) { enabled = on; if (master) master.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.05); },
  get on() { return enabled; },
  play(name, k = 1) {
    if (!ctx || !enabled) return;
    switch (name) {
      case 'step': noise(0.07, 'bandpass', 900 + Math.random() * 500, 1.2, 0.09 * k); noise(0.05, 'lowpass', 220, 1, 0.12 * k); break;
      case 'stepMetal': noise(0.09, 'bandpass', 2400 + Math.random() * 600, 4, 0.08 * k); tone(420 + Math.random() * 80, 0.08, 'triangle', 0.025 * k); break;
      case 'jump': noise(0.25, 'bandpass', 700, 0.8, 0.12); tone(180, 0.18, 'sine', 0.08, 0, 180); break;
      case 'land': tone(95, 0.16, 'sine', 0.25 * k, 0, -50); noise(0.12, 'lowpass', 400, 1, 0.2 * k); break;
      case 'flip': { const n = noise(0.6, 'bandpass', 500, 2.5, 0.22, 0, 0.12); n.f.frequency.setValueAtTime(400, n.t); n.f.frequency.exponentialRampToValueAtTime(2400, n.t + 0.3); n.f.frequency.exponentialRampToValueAtTime(500, n.t + 0.6); break; }
      case 'coin': tone(988, 0.12, 'square', 0.05); tone(1319, 0.35, 'square', 0.05, 0.09); tone(2637, 0.25, 'sine', 0.04, 0.12); break;
      case 'radio': noise(0.18, 'bandpass', 1800, 3, 0.12); [0, 0.14, 0.28].forEach((t, i) => tone(i === 2 ? 1175 : 880, 0.1, 'square', 0.05, 0.2 + t)); break;
      case 'complete': [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.4, 'triangle', 0.1, i * 0.1)); tone(2093, 0.6, 'sine', 0.04, 0.4); break;
      case 'big': [392, 523, 659, 784, 1047, 1319].forEach((f, i) => { tone(f, 0.6, 'triangle', 0.09, i * 0.11); tone(f * 2, 0.4, 'sine', 0.03, i * 0.11); }); break;
      case 'click': tone(1500, 0.04, 'square', 0.03); break;
      case 'lock': tone(900, 0.05, 'square', 0.035); tone(600, 0.09, 'square', 0.035, 0.06); noise(0.04, 'highpass', 3000, 1, 0.05, 0.05); break;
      case 'deny': tone(220, 0.15, 'square', 0.06); tone(180, 0.2, 'square', 0.06, 0.12); break;
      case 'door': noise(0.8, 'highpass', 2500, 0.5, 0.18 * k, 0, 0.02); tone(120, 0.2, 'sine', 0.15 * k, 0.6); break;
      case 'horn': tone(330, 0.55, 'sawtooth', 0.06 * k); tone(415, 0.55, 'sawtooth', 0.06 * k); break;
      case 'toot': tone(520, 0.14, 'square', 0.04 * k); tone(520, 0.14, 'square', 0.04 * k, 0.2); break;
      case 'reverse': tone(1180, 0.22, 'square', 0.03 * k); break;
      case 'hydraulic': noise(0.5, 'bandpass', 900, 3, 0.05 * k, 0, 0.08, 0.7); tone(140, 0.45, 'sawtooth', 0.012 * k, 0, 30); break;
      case 'press': tone(90, 0.25, 'sine', 0.2 * k, 0, -40); noise(0.12, 'lowpass', 500, 1, 0.12 * k); break;
      case 'clank': [0, 1].forEach((i) => { tone(700 + Math.random() * 300, 0.25, 'triangle', 0.05, i * 0.02); tone(1650 + Math.random() * 400, 0.18, 'sine', 0.03, i * 0.02); }); noise(0.05, 'highpass', 3000, 1, 0.05); break;
      case 'ratchet': for (let i = 0; i < 3; i++) noise(0.025, 'highpass', 4000, 2, 0.08, i * 0.05); break;
      case 'beep': tone(1400, 0.07, 'square', 0.04 * k); break;
      case 'hiss': noise(0.6, 'highpass', 3500, 0.7, 0.07, 0, 0.1); break;
      case 'spray': noise(0.5, 'bandpass', 1500, 0.6, 0.12, 0, 0.05); break;
      case 'weld': for (let i = 0; i < 5; i++) noise(0.03, 'highpass', 5000, 1, 0.07, Math.random() * 0.3); break;
      case 'splash': noise(0.5, 'lowpass', 1200, 0.5, 0.1); break;
      case 'pickup': tone(500, 0.08, 'sine', 0.1, 0, 300); break;
      case 'drop': tone(300, 0.1, 'sine', 0.12 * k, 0, -150); noise(0.08, 'lowpass', 600, 1, 0.12 * k); break;
      case 'sit': noise(0.25, 'lowpass', 500, 1, 0.1, 0, 0.05); break;
      case 'chat': for (let i = 0; i < 4; i++) tone(260 + Math.random() * 260, 0.07, 'square', 0.018, i * 0.08); break;
      case 'alarm': for (let i = 0; i < 3; i++) { tone(880, 0.22, 'square', 0.05, i * 0.5); tone(660, 0.22, 'square', 0.05, i * 0.5 + 0.25); } break;
      case 'siren': { const o = tone(700, 1.2, 'sawtooth', 0.035 * k, 0, 0); if (o && o.frequency) { const t = ctx.currentTime; o.frequency.setValueAtTime(650, t); o.frequency.linearRampToValueAtTime(1050, t + 0.6); o.frequency.linearRampToValueAtTime(650, t + 1.2); } break; }
      case 'thunder': { noise(2.8, 'lowpass', 180, 0.7, 0.5, 0, 0.02, 0.6); noise(1.4, 'lowpass', 600, 0.8, 0.18, 0.05, 0.01); tone(48, 2.2, 'sine', 0.18, 0.1, -20); break; }
      case 'whoosh': { const n = noise(0.7, 'bandpass', 500, 1.6, 0.2 * k, 0, 0.05); n.f.frequency.setValueAtTime(300, n.t); n.f.frequency.exponentialRampToValueAtTime(3000, n.t + 0.6); tone(160, 0.5, 'sine', 0.05 * k, 0, 620); break; }
      case 'boom': noise(1.4, 'lowpass', 320, 0.7, 0.42 * k, 0, 0.004); tone(60, 0.9, 'sine', 0.2 * k, 0, -30); for (let i = 0; i < 10; i++) noise(0.04, 'highpass', 5000, 1, 0.06 * k, 0.25 + Math.random() * 0.9); break;
      case 'tele': tone(260, 0.5, 'sine', 0.09, 0, 1300); tone(520, 0.55, 'triangle', 0.05, 0.06, 2400); noise(0.45, 'highpass', 3000, 0.7, 0.06, 0, 0.1); break;
      case 'ding': tone(1319, 0.5, 'sine', 0.08); tone(1760, 0.7, 'sine', 0.06, 0.16); break;
      case 'shutter': noise(0.03, 'highpass', 4500, 1, 0.16); tone(2200, 0.03, 'square', 0.02); noise(0.06, 'bandpass', 1400, 2, 0.12, 0.07); tone(160, 0.08, 'sine', 0.08, 0.07, -60); break;
      case 'bark': [0, 0.17].forEach((t, i) => { const o = tone(i ? 520 : 470, 0.11, 'sawtooth', 0.07 * k, t, -260); noise(0.09, 'bandpass', 900, 1.4, 0.13 * k, t); }); break;
      case 'yip': { tone(820, 0.08, 'sawtooth', 0.05 * k, 0, -380); noise(0.06, 'bandpass', 1300, 1.6, 0.08 * k); break; }
      case 'whistle': { const o = tone(1500, 0.42, 'sine', 0.06, 0, 0); if (o && o.frequency) { const t = ctx.currentTime; o.frequency.setValueAtTime(1300, t); o.frequency.linearRampToValueAtTime(2300, t + 0.16); o.frequency.linearRampToValueAtTime(1600, t + 0.4); } break; }
      case 'boing': tone(220, 0.35, 'sine', 0.12, 0, 520); tone(330, 0.2, 'triangle', 0.04, 0.05, 300); break;
      case 'buy': tone(660, 0.1, 'square', 0.05); tone(990, 0.2, 'square', 0.05, 0.08); noise(0.2, 'highpass', 4000, 1, 0.04, 0.05); break;
      // tyres squealing in a drift
      case 'screech': { const n = noise(0.35, 'bandpass', 2600 + Math.random() * 600, 6, 0.06 * k, 0, 0.02); tone(1900 + Math.random() * 300, 0.3, 'sawtooth', 0.012 * k, 0, -200); break; }
      // a trick added to the combo: a short rising blip, higher with the multiplier
      case 'combo': { const f = 520 * Math.pow(1.0595, Math.min(24, k * 2)); tone(f, 0.09, 'square', 0.035); tone(f * 1.5, 0.14, 'triangle', 0.04, 0.05); break; }
      case 'zap': tone(1600, 0.18, 'sawtooth', 0.04, 0, -1200); noise(0.2, 'highpass', 5000, 1, 0.08, 0, 0.01); break;
      // the saucer: a warbling hum
      case 'ufo': for (let i = 0; i < 6; i++) tone(420 + (i % 2) * 140, 0.22, 'sine', 0.05 * k, i * 0.18, i % 2 ? -120 : 120); break;
      // a crowd cheering
      case 'cheer': noise(1.8, 'bandpass', 1400, 0.6, 0.16 * k, 0, 0.15); noise(1.2, 'bandpass', 2600, 1, 0.06 * k, 0.2, 0.1); for (let i = 0; i < 3; i++) tone(900 + i * 200, 0.3, 'triangle', 0.02, 0.3 + i * 0.15); break;
      // horns from the garage
      case 'hornTrain': tone(311, 1.1, 'sawtooth', 0.05 * k); tone(370, 1.1, 'sawtooth', 0.05 * k); tone(466, 1.1, 'sawtooth', 0.04 * k); break;
      case 'hornTune': [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'square', 0.04 * k, i * 0.14)); break;
      case 'hornClown': tone(500, 0.18, 'sine', 0.1 * k, 0, 300); tone(400, 0.25, 'sine', 0.1 * k, 0.2, -150); break;
      case 'bikeRev': tone(110, 0.5, 'sawtooth', 0.06 * k, 0, 140); noise(0.4, 'lowpass', 700, 1, 0.06 * k); break;
      case 'drone': tone(180, 0.6, 'sawtooth', 0.02 * k, 0, 220); noise(0.6, 'bandpass', 2400, 2, 0.04 * k, 0, 0.1); break;
    }
  },
  ambient(kind) {
    if (!ctx) return;
    if (amb) { const a = amb; a.g.gain.setTargetAtTime(0, ctx.currentTime, 0.5); setTimeout(() => a.nodes.forEach((n) => { try { n.stop(); } catch (e) {} }), 2500); amb = null; }
    if (!kind) return;
    const g = ctx.createGain(); g.gain.value = 0; g.connect(master); g.gain.setTargetAtTime(0.5, ctx.currentTime, 1.2);
    const nodes = [];
    const wind = ctx.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = kind === 'travel' ? 700 : 380;
    const wg = ctx.createGain(); wg.gain.value = kind === 'travel' ? 0.22 : 0.12;
    wind.connect(wf); wf.connect(wg); wg.connect(g); wind.start(); nodes.push(wind);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08; const lg = ctx.createGain(); lg.gain.value = 120; lfo.connect(lg); lg.connect(wf.frequency); lfo.start(); nodes.push(lfo);
    const hum = (f, type, gain) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; const og = ctx.createGain(); og.gain.value = gain; o.connect(og); og.connect(g); o.start(); nodes.push(o); };
    const band = (f, q, gain, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = rate; const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = f; bf.Q.value = q; const bg = ctx.createGain(); bg.gain.value = gain; s.connect(bf); bf.connect(bg); bg.connect(g); s.start(); nodes.push(s); };
    if (kind === 'power') { hum(100, 'sawtooth', 0.012); hum(200, 'sine', 0.01); hum(50, 'sine', 0.03); }
    if (kind === 'industrial') { hum(55, 'sawtooth', 0.01); band(300, 0.7, 0.05); }
    if (kind === 'gas') { band(5000, 0.5, 0.025); hum(40, 'sine', 0.04); band(150, 1, 0.07); }
    if (kind === 'water') { band(900, 0.4, 0.07); band(2500, 0.6, 0.02); }
    if (kind === 'fuel') { hum(45, 'sine', 0.035); band(250, 0.8, 0.05); }
    if (kind === 'city') { band(500, 0.3, 0.06); hum(70, 'sine', 0.015); }
    if (kind === 'desert') { band(700, 0.5, 0.06, 1.3); band(2200, 1, 0.012); }
    if (kind === 'snow') { band(1200, 4, 0.03); band(450, 0.5, 0.08); }
    if (kind === 'volcano') { hum(32, 'sine', 0.06); band(120, 0.8, 0.1); band(3000, 0.4, 0.01, 2); }
    if (kind === 'space') { hum(55, 'sine', 0.02); hum(82.5, 'sine', 0.012); hum(110.3, 'sine', 0.008); wg.gain.value = 0.02; }
    if (kind === 'harbor') { band(400, 0.4, 0.1, 0.6); band(1400, 0.5, 0.025); }
    if (kind === 'wind') { band(600, 0.6, 0.12, 1.5); }
    if (kind === 'forest') { band(3800, 6, 0.012); band(300, 0.4, 0.04); }
    if (kind === 'crystal') { hum(523, 'sine', 0.004); hum(659, 'sine', 0.003); hum(784, 'sine', 0.003); band(5000, 4, 0.008); }
    if (kind === 'fun') { band(800, 0.4, 0.05); hum(220, 'triangle', 0.003); }
    if (kind === 'tech') { hum(60, 'sawtooth', 0.006); hum(120, 'sine', 0.01); band(6000, 2, 0.006); }
    if (kind === 'air') { band(250, 0.5, 0.08); hum(90, 'sawtooth', 0.004); }
    if (kind === 'farm') { band(3200, 5, 0.01); band(500, 0.4, 0.04); }
    amb = { g, nodes };
  },
  // a sound from a place in the world: quieter with distance, silent when far
  near(name, x, z, range = 28) {
    const p = G.player; if (!p) return;
    const d = Math.hypot(p.pos.x - x, p.pos.z - z); if (d > range) return;
    const k = 1 - d / range; this.play(name, k * k);
  },
  engine(on, level = 0) {
    if (!ctx) return;
    if (on && !engine) {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(master);
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 38;
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 76;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
      const g2 = ctx.createGain(); g2.gain.value = 0.25;
      o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(g);
      o1.start(); o2.start();
      engine = { g, o1, o2, f };
    }
    if (!on && engine) { const e = engine; e.g.gain.setTargetAtTime(0, ctx.currentTime, 0.3); setTimeout(() => { try { e.o1.stop(); e.o2.stop(); } catch (er) {} }, 1500); engine = null; return; }
    if (engine) {
      const t = ctx.currentTime;
      engine.g.gain.setTargetAtTime(0.06 + level * 0.07, t, 0.2);
      engine.o1.frequency.setTargetAtTime(36 + level * 40, t, 0.3);
      engine.o2.frequency.setTargetAtTime(72 + level * 80, t, 0.3);
      engine.f.frequency.setTargetAtTime(220 + level * 500, t, 0.3);
    }
  },
  // helicopter: the low thump of the blades (noise chopped at the blade-pass rate) and the high
  // whine of the turbine. spin 0..1 is the rotor speed, vol the loudness by distance, load 0..1
  rotor(spin, vol = 1, load = 0) {
    if (!ctx) return;
    if (spin > 0.001 && !rotorN) {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(master);
      const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; f.Q.value = 0.9;
      const chop = ctx.createGain(); chop.gain.value = 0.45;
      const lfo = ctx.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = 4;
      const lg = ctx.createGain(); lg.gain.value = -0.45; lfo.connect(lg); lg.connect(chop.gain);
      s.connect(f); f.connect(chop); chop.connect(g);
      const thump = ctx.createOscillator(); thump.type = 'sine'; thump.frequency.value = 48;
      const tg = ctx.createGain(); tg.gain.value = 0.25; lg.connect(tg.gain); thump.connect(tg); tg.connect(g);
      const wh = ctx.createOscillator(); wh.type = 'triangle'; wh.frequency.value = 900;
      const wg = ctx.createGain(); wg.gain.value = 0; wh.connect(wg); wg.connect(master);
      s.start(); lfo.start(); thump.start(); wh.start();
      rotorN = { g, f, lfo, wh, wg, s, thump };
    }
    if (!rotorN) return;
    const t = ctx.currentTime, r = rotorN;
    if (spin <= 0.001) {
      rotorN = null; r.g.gain.setTargetAtTime(0, t, 0.3); r.wg.gain.setTargetAtTime(0, t, 0.2);
      setTimeout(() => { try { r.s.stop(); r.lfo.stop(); r.wh.stop(); r.thump.stop(); } catch (e) { /* stopped */ } }, 1500);
      return;
    }
    r.g.gain.setTargetAtTime(spin * vol * (0.42 + load * 0.12), t, 0.15);
    r.lfo.frequency.setTargetAtTime(3 + spin * 14.5, t, 0.2);
    r.f.frequency.setTargetAtTime(160 + spin * 380 + load * 160, t, 0.25);
    r.wh.frequency.setTargetAtTime(500 + spin * 1900 + load * 120, t, 0.4);
    r.wg.gain.setTargetAtTime(spin * vol * 0.012, t, 0.3);
  },
  // jetpack thrust: a roar with crackle, level 0..1
  jet(level) {
    if (!ctx) return;
    if (level > 0.01 && !jetN) {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(master);
      const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = 0.8;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.5;
      const lo = ctx.createBiquadFilter(); lo.type = 'lowpass'; lo.frequency.value = 180;
      const lg = ctx.createGain(); lg.gain.value = 1.6;
      s.connect(f); f.connect(g); s.connect(lo); lo.connect(lg); lg.connect(g); s.start();
      jetN = { g, f, s };
    }
    if (!jetN) return;
    const t = ctx.currentTime, r = jetN;
    if (level <= 0.01) { jetN = null; r.g.gain.setTargetAtTime(0, t, 0.08); setTimeout(() => { try { r.s.stop(); } catch (e) { /* stopped */ } }, 800); return; }
    r.g.gain.setTargetAtTime(level * 0.3, t, 0.05);
    r.f.frequency.setTargetAtTime(500 + level * 900, t, 0.1);
  },
  // steady rain hiss, level 0..1
  rain(level) {
    if (!ctx) return;
    if (level > 0.02 && !rainN) {
      const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.35;
      const g = ctx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(master); s.start();
      rainN = { s, g };
    }
    if (rainN) {
      rainN.g.gain.setTargetAtTime(level * 0.16, ctx.currentTime, 0.4);
      if (level <= 0.02) { const r = rainN; rainN = null; r.g.gain.setTargetAtTime(0, ctx.currentTime, 0.3); setTimeout(() => { try { r.s.stop(); } catch (e) {} }, 1500); }
    }
  },
  work(kind) {
    if (!ctx) return;
    if (workLoop) { clearInterval(workLoop); workLoop = null; }
    if (!kind) return;
    const map = { wrench: 'ratchet', valve: 'clank', hammer: 'clank', panel: 'beep', type: 'beep', inspect: 'beep', spray: 'spray', drill: 'ratchet', sample: 'splash', clean: 'hiss', weld: 'weld', crouch: 'ratchet' };
    const snd = map[kind] || 'clank', every = kind === 'hammer' ? 555 : kind === 'spray' ? 450 : 380;
    this.play(snd);
    workLoop = setInterval(() => this.play(snd, 0.8), every);
  },
};
