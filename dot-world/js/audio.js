'use strict';
// صداها همگی همین‌جا ساخته می‌شوند؛ هر نت هم یک «نقطه» است
const Sound = { on: true };
{
  let ac, out, eng, engG, noiseB, next = 0, deg = 7;
  const SCALE = [0, 150, 300, 500, 700, 800, 1000]; // چیزی شبیه شور (سِنت)
  const hz = q => { const d = Math.round(q); return 220 * 2 ** (Math.floor(d / 7) + SCALE[((d % 7) + 7) % 7] / 1200); };
  Sound.start = () => {
    if (ac) { ac.resume?.(); return; }
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createGain(); out.gain.value = Sound.on ? .5 : 0; out.connect(ac.destination);
      noiseB = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      eng = ac.createOscillator(); eng.type = 'sawtooth'; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260; engG = ac.createGain(); engG.gain.value = 0; eng.connect(f).connect(engG).connect(out); eng.start();
      next = ac.currentTime + .8;
    } catch { ac = null; }
  };
  Sound.set = v => { Sound.on = v; if (ac) out.gain.setTargetAtTime(v ? .5 : 0, ac.currentTime, .05); };
  Sound.sleep = v => { if (ac) v ? ac.suspend() : ac.resume(); };
  const tone = (f, t, len, vol, type = 'triangle', to) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + .05); };
  const noise = (t, len, vol, f0, f1, type = 'bandpass') => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseB; b.type = type; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(b).connect(g).connect(out); s.start(t, Math.random() * .5); s.stop(t + len); };
  const FX = {
    orb: t => [7, 9, 11, 14].forEach((d, i) => tone(hz(d + 7), t + i * .055, .5, .16)),
    win: t => [7, 9, 11, 14, 11, 14, 16, 18].forEach((d, i) => tone(hz(d + 7), t + i * .09, .8, .17)),
    fail: t => [9, 8, 7].forEach((d, i) => tone(hz(d), t + i * .18, .6, .16)),
    take: t => [7, 11].forEach((d, i) => tone(hz(d + 7), t + i * .1, .5, .15)),
    step: t => noise(t, .05, .09, 900, 500), jump: t => tone(240, t, .16, .1, 'sine', 420), burst: t => { noise(t, .7, .3, 2600, 300); for (let i = 0; i < 9; i++) tone(hz(4 + Math.random() * 16), t + i * .03, .3, .05); },
    form: t => { for (let i = 0; i < 9; i++) tone(hz(5 + i), t + i * .035, .3, .05); }, crash: t => { noise(t, .35, .5, 700, 120, 'lowpass'); FX.burst(t); }, horn: t => { tone(392, t, .4, .12, 'square'); tone(494, t, .4, .1, 'square'); },
    meow: t => { tone(560, t, .18, .08, 'sawtooth', 860); tone(860, t + .17, .32, .08, 'sawtooth', 480); }, kick: t => { tone(170, t, .14, .4, 'sine', 60); noise(t, .05, .12, 1200, 600); }, door: t => noise(t, .14, .3, 400, 140, 'lowpass')
  };
  Sound.fx = n => { if (ac && Sound.on) FX[n](ac.currentTime + .005); };
  Sound.tick = (carV, night) => {
    if (!ac) return; const t = ac.currentTime;
    engG.gain.setTargetAtTime(carV === null ? 0 : .06 + Math.min(Math.abs(carV) / 300, .06), t, .1); if (carV !== null) eng.frequency.setTargetAtTime(48 + Math.abs(carV) % 9 * 7 + Math.abs(carV) * 2.2, t, .08);
    if (Sound.on && t > next) { // مضرابِ تنک و آهسته
      deg = clamp(deg + pick([-2, -1, -1, 1, 1, 2, 3, -3]), 2, 15); const riz = Math.random() < .2 ? 5 : 1; for (let i = 0; i < riz; i++) tone(hz(deg), t + i * .085, 1.5, .055 * (night ? .8 : 1)); if (Math.random() < .3) tone(hz(deg - 7), t, 2.2, .045); next = t + pick([.45, .45, .9, .9, 1.35, 2.7]);
    }
  };
}
