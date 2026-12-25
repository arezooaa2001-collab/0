'use strict';
/* ---------- every sound is synthesised here, there are no audio files ---------- */
const Snd = (() => {
  let ctx, out, noise, wind, beat = 0, nextBeat = 0, nextBird = 2, nextNote = 4, sirens = [];
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { ctx = new AC(); } catch { return; }
    const comp = ctx.createDynamicsCompressor(); comp.connect(ctx.destination);
    out = ctx.createGain(); out.gain.value = G.sound ? .8 : 0; out.connect(comp);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    wind = ctx.createGain(); wind.gain.value = .035; s.connect(f).connect(wind).connect(out); s.start();
  }
  const mute = on => { G.sound = on; if (out) out.gain.setTargetAtTime(on ? .8 : 0, ctx.currentTime, .05); };
  /** volume and pan for a world position */
  function where(p, range = 60) {
    if (!p || !G.cam) return { v: 1, pan: 0 };
    const dx = p.x - G.cam.position.x, dz = p.z - G.cam.position.z, d = Math.hypot(dx, dz);
    const r = _v.set(1, 0, 0).applyQuaternion(G.cam.quaternion);
    return { v: 1 / (1 + (d / (range * .28)) ** 2), pan: clamp((dx * r.x + dz * r.z) / (d + 4), -.8, .8) };
  }
  function bus(p, range) {
    const w = where(p, range), g = ctx.createGain(); g.gain.value = w.v;
    if (ctx.createStereoPanner) { const s = ctx.createStereoPanner(); s.pan.value = w.pan; g.connect(s).connect(out); } else g.connect(out);
    return g;
  }
  function tone(to, type, f0, f1, dur, vol, at = 0, curve) {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + (curve || .006)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(to); o.start(t); o.stop(t + dur + .02); return o;
  }
  function hiss(to, type, f0, f1, q, dur, vol, at = 0, atk = .004) {
    const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + atk); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(f).connect(g).connect(to); s.start(t, Math.random()); s.stop(t + dur + .02);
  }
  const S = {
    init, mute,
    chop(p, k = 0) { const b = bus(p); hiss(b, 'bandpass', 1500, 600, 1.2, .09, .9); tone(b, 'sine', 190 - k * 40, 70, .16, .9); tone(b, 'triangle', 420 - k * 60, 210, .08, .35); hiss(b, 'highpass', 3500, 2500, .7, .05, .25, .01); },
    creak(p, dur = 1.6) { const b = bus(p, 90); for (let i = 0, t = 0; t < dur; i++) { const f = rnd(75, 150) + i * 3; tone(b, 'sawtooth', f, f * rnd(.7, 1.2), .07, .09 + .1 * t / dur, t); hiss(b, 'bandpass', rnd(500, 1400), 400, 6, .05, .3, t); t += rnd(.05, .17) * (1.3 - t / dur); } },
    snap(p) { const b = bus(p, 100); for (let i = 0; i < 7; i++) hiss(b, 'bandpass', rnd(900, 3200), 500, 1.5, .05, 1, i * rnd(.015, .05)); tone(b, 'square', 150, 50, .12, .4); },
    whoosh(p, dur = 1.4) { hiss(bus(p, 100), 'bandpass', 260, 900, .8, dur, .7, 0, dur * .85); },
    thud(p, k = 1) { const b = bus(p, 130); tone(b, 'sine', 95, 28, .55, 1.1 * k); hiss(b, 'lowpass', 900, 120, .5, .5, .9 * k); for (let i = 0; i < 8; i++) hiss(b, 'bandpass', rnd(1500, 4200), 1000, 1, .06, .25 * k, .03 + i * rnd(.02, .05)); },
    leaves(p) { hiss(bus(p), 'highpass', 4200, 2600, .5, .35, .22, 0, .05); },
    wood() { const b = bus(); const f = pick([330, 392, 440]); tone(b, 'triangle', f, f * .98, .16, .35); tone(b, 'sine', f * 2.7, f * 2.6, .06, .2); },
    coin() { const b = bus(); tone(b, 'square', 988, 988, .06, .07); tone(b, 'square', 1319, 1319, .2, .07, .06); },
    ui() { if (ctx) tone(bus(), 'triangle', 520, 700, .06, .16); },
    no() { const b = bus(); tone(b, 'triangle', 240, 180, .12, .25); tone(b, 'triangle', 190, 140, .16, .25, .12); },
    pop(p) { tone(bus(p), 'sine', 300, 900, .09, .35); },
    poof(p) { const b = bus(p, 90); hiss(b, 'lowpass', 2600, 300, .6, .45, .8); [523, 659, 784, 1047, 1319].forEach((f, i) => tone(b, 'triangle', f, f, .25, .16, i * .05)); },
    hammer(p) { const b = bus(p); tone(b, 'square', 900, 500, .04, .15); tone(b, 'sine', 260, 120, .09, .5); },
    step(p, wet) { hiss(bus(p, 22), 'lowpass', wet ? 1400 : 700, 240, .7, .09, .16); },
    giantStep(p) { const b = bus(p, 210); tone(b, 'sine', 62, 26, .5, 1.3); hiss(b, 'lowpass', 300, 60, .6, .35, .7); },
    roar(p, k = 1) {
      const z = G.scary ? .6 : 1; // the frightening beast roars deeper and rougher
      const b = bus(p, 220), t = ctx.currentTime, f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.Q.value = 1.1;
      f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(900, t + .45); f.frequency.linearRampToValueAtTime(260, t + 1.5);
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(1.2 * k, t + .15); g.gain.setValueAtTime(1.1 * k, t + .9); g.gain.exponentialRampToValueAtTime(.001, t + 1.7);
      f.connect(g).connect(b);
      for (const m of G.scary ? [z, z * 1.06, z * 1.51, z * 2.9] : [1, 1.51, 2.02]) {
        const o = ctx.createOscillator(), l = ctx.createOscillator(), lg = ctx.createGain(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(80 * m, t); o.frequency.linearRampToValueAtTime(165 * m, t + .5); o.frequency.linearRampToValueAtTime(62 * m, t + 1.7);
        l.frequency.value = G.scary ? 31 : 23; lg.gain.value = G.scary ? 26 : 14; l.connect(lg).connect(o.frequency); o.connect(f); o.start(t); l.start(t); o.stop(t + 1.8); l.stop(t + 1.8);
      }
      hiss(b, 'lowpass', 1200, 300, .5, 1.4, .5 * k, 0, .2);
    },
    metal(p) { const b = bus(p, 150); for (const f of [211, 347, 523, 811, 1240]) tone(b, 'triangle', f * rnd(.96, 1.05), f * .96, rnd(.5, 1.1), .22); hiss(b, 'highpass', 2600, 1800, .7, .2, .5); },
    boom(p) { const b = bus(p, 260); tone(b, 'sine', 120, 22, 1.2, 1.5); hiss(b, 'lowpass', 3200, 90, .5, 1.3, 1.3); },
    siren(sec) {
      if (!ctx) return; const t = ctx.currentTime, o = ctx.createOscillator(), l = ctx.createOscillator(), lg = ctx.createGain(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = 640; l.type = 'triangle'; l.frequency.value = .55; lg.gain.value = 210; f.type = 'lowpass'; f.frequency.value = 1500;
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.2, t + .3); g.gain.setValueAtTime(.2, t + sec - 3); g.gain.linearRampToValueAtTime(.0001, t + sec);
      l.connect(lg).connect(o.frequency); o.connect(f).connect(g).connect(out); o.start(t); l.start(t); o.stop(t + sec); l.stop(t + sec); sirens.push(g);
    },
    sirenOff() { for (const g of sirens) { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, .4); } sirens = []; },
    jelly(p) { const b = bus(p); tone(b, 'sine', 240, 760, .13, .45); tone(b, 'sine', 700, 200, .16, .25, .07); },
    splat(p) { const b = bus(p); hiss(b, 'lowpass', 1800, 250, 2, .18, .7); tone(b, 'sine', 420, 110, .2, .4); },
    claw(p) { const b = bus(p); for (let i = 0; i < 3; i++) hiss(b, 'bandpass', 3400, 900, 2, .13, .45, i * .035); },
    squeak(p) { const b = bus(p, 50); tone(b, 'triangle', 620, 1150, .12, .22); tone(b, 'triangle', 1050, 760, .16, .2, .12); },
    talk(pitch = 1) { if (ctx) tone(bus(), 'triangle', rnd(190, 330) * pitch, rnd(180, 330) * pitch, .07, .13); },
    alert() { const b = bus(); [392, 370, 392].forEach((f, i) => tone(b, 'square', f, f, .14, .1, i * .15)); },
    win() { const b = bus();[523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => { tone(b, 'triangle', f, f, .32, .3, i * .13); tone(b, 'sine', f / 2, f / 2, .32, .25, i * .13); }); },
    sad() { const b = bus();[440, 415, 370, 311].forEach((f, i) => tone(b, 'triangle', f, f * .97, .34, .28, i * .24)); },
    /** birds, crickets, a sparse melody and the chase drum */
    ambient(dt, night, danger) {
      if (!ctx || !G.sound) return;
      if ((nextBird -= dt) < 0) {
        nextBird = night ? rnd(.5, 1.6) : rnd(1.2, 5);
        const g = ctx.createGain(); g.gain.value = rnd(.15, .6); const s = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (s.pan) s.pan.value = rnd(-.9, .9); g.connect(s).connect(out);
        if (night) for (let i = 0; i < 4; i++) tone(g, 'sine', 4300, 4250, .035, .07, i * .06);
        else { const f = rnd(1900, 3600), n = 2 + Math.floor(rnd(4)); for (let i = 0; i < n; i++) tone(g, 'sine', f * rnd(.85, 1.2), f * rnd(.8, 1.3), rnd(.06, .14), .11, i * rnd(.1, .18)); }
      }
      if (danger > .5) {
        if ((nextBeat -= dt) < 0) { nextBeat = danger > .9 ? .24 : .46; beat++; const b = bus(); tone(b, 'sine', beat % 4 ? 88 : 122, 45, .17, .5); if (beat % 2) hiss(b, 'highpass', 5000, 4000, .5, .03, .09); if (beat % 8 === 0) tone(b, 'sawtooth', 110, 116, .4, .07); }
      } else if ((nextNote -= dt) < 0) {
        nextNote = rnd(.45, 2.6); const scale = night ? [220, 262, 294, 330, 392] : [392, 440, 523, 587, 659, 784];
        const f = pick(scale), b = bus(); tone(b, 'sine', f, f, 1.5, .07); tone(b, 'triangle', f * 2, f * 2, .5, .025);
      }
    }
  };
  // before the first tap there is no audio context: every effect is then a no-op
  for (const k of Object.keys(S)) if (!['init', 'mute', 'siren', 'ambient', 'ui', 'talk'].includes(k)) { const f = S[k]; S[k] = (...a) => { if (ctx && G.sound) try { f(...a); } catch { } }; }
  return S;
})();
