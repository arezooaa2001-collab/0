'use strict';
/* ---------- every sound is synthesised here, there are no audio files ---------- */
const Snd = (() => {
  let ctx, out, noise, wind, rainG, padG, padO = [], whisT = 6, howlT = 9, beat = 0, nextBeat = 0, nextBird = 2, nextNote = 4, sirens = [];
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
    const r = ctx.createBufferSource(), rf = ctx.createBiquadFilter(); r.buffer = noise; r.loop = true; rf.type = 'highpass'; rf.frequency.value = 1500; rainG = ctx.createGain(); rainG.gain.value = 0; r.connect(rf).connect(rainG).connect(out); r.start();
    // a low chord that swells when things get dangerous
    padG = ctx.createGain(); padG.gain.value = 0; const pf = ctx.createBiquadFilter(); pf.type = 'lowpass'; pf.frequency.value = 260; pf.connect(padG).connect(out); for (const q of [55, 58.3, 82.4, 110.6]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = q; o.connect(pf); o.start(); padO.push(o); }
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
    clink(p, k = 1) { const b = bus(p, 80); for (const f of [1320, 2110, 3170]) tone(b, 'triangle', f * k * rnd(.97, 1.03), f * k * .98, rnd(.12, .34), .2); hiss(b, 'highpass', 4200, 3000, .7, .04, .5); },
    rock(p, k = 1) { const b = bus(p, 100); tone(b, 'sine', 130, 48, .2, .8 * k); for (let i = 0; i < 6 * k + 2; i++) hiss(b, 'bandpass', rnd(500, 1700), 320, 1.4, .09, .55 * k, i * rnd(.02, .06)); },
    thunder(k = 1) { const b = bus(), g = ctx.createGain(); g.gain.value = k; g.connect(b); hiss(g, 'lowpass', 2600, 60, .5, .5, 1.1); for (let i = 0; i < 6; i++) hiss(g, 'lowpass', rnd(260, 620), 45, .6, rnd(.9, 2.2), rnd(.4, .9), .1 + i * rnd(.2, .42), .08); tone(g, 'sine', 58, 24, 2.4, 1, .05); },
    bite(p) { const b = bus(p, 90); hiss(b, 'bandpass', 2600, 700, 2, .06, 1); tone(b, 'square', 170, 60, .1, .5); tone(b, 'sine', 95, 34, .5, 1); hiss(b, 'lowpass', 900, 200, 1, .22, .6, .05); },
    heart(k = 1) { const b = bus(); tone(b, 'sine', 64, 38, .16, .85 * k); tone(b, 'sine', 54, 32, .2, .6 * k, .2); },
    /** air drawn through a wet throat, right behind you */
    breath(p, k = 1) { const b = bus(p, 60); hiss(b, 'bandpass', 520, 1500, 3, 1, .32 * k, 0, .7); hiss(b, 'bandpass', 1100, 330, 2.5, 1.5, .4 * k, 1.15, .3); for (let i = 0; i < 9; i++) tone(b, 'sawtooth', rnd(52, 74), 44, .05, .12 * k, 1.2 + i * .11); },
    click(p) { const b = bus(p, 70); for (let i = 0, t = 0; i < 13; i++) { hiss(b, 'bandpass', rnd(1500, 2600), 900, 9, .025, 1, t); t += rnd(.03, .1); } },
    growl(p, k = 1) { const b = bus(p, 80); for (const f of [47, 63]) { const o = tone(b, 'sawtooth', f, f * .8, 1.1, .3 * k, 0, .2); void o; } hiss(b, 'lowpass', 500, 180, 2, 1, .35 * k, 0, .2); },
    /** something has been standing there all the time */
    sting(k = 1) { const b = bus(), f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = .5; f.connect(b); for (const q of [932, 988, 1109, 1175, 1397]) { tone(f, 'sawtooth', q, q * 1.03, 1.9, .085 * k, 0, .03); } tone(b, 'sine', 52, 30, 1.7, .9 * k, 0, .02); hiss(b, 'highpass', 5200, 2600, .7, .9, .1 * k, 0, .02); },
    /** a voice from the dark that is almost a person's */
    mimic(p, n = 5) { const b = bus(p, 190), f0 = rnd(150, 235); let t = ctx.currentTime + .02; for (let i = 0; i < n; i++) { const du = rnd(.15, .3), end = i === n - 1, f = f0 * (end ? .5 : rnd(.88, 1.16)), [A, B] = pick([[730, 1090], [530, 1840], [390, 1990], [570, 840], [440, 1020]]), o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 1.06, t); o.frequency.linearRampToValueAtTime(f * (end ? .55 : .94), t + du * (end ? 2.4 : 1)); const L = du * (end ? 2.4 : 1); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.55, t + .04); g.gain.setValueAtTime(.5, t + L * .6); g.gain.exponentialRampToValueAtTime(.001, t + L); for (const [F, v] of [[A, 1], [B, .5]]) { const q = ctx.createBiquadFilter(), v2 = ctx.createGain(); q.type = 'bandpass'; q.frequency.value = F; q.Q.value = 7; v2.gain.value = v; o.connect(q).connect(v2).connect(g); } g.connect(b); o.start(t); o.stop(t + L + .05); t += L + rnd(.03, .09); } hiss(b, 'bandpass', 900, 500, 2, 1.4, .12, 0, .3); },
    /** knuckles on an old wooden door */
    knock(p, n = 3, k = 1) { const b = bus(p, 70); for (let i = 0; i < n; i++) { const t = i * .36; tone(b, 'sine', 175, 78, .13, 1.1 * k, t); tone(b, 'triangle', 420, 190, .05, .4 * k, t); hiss(b, 'lowpass', 1500, 300, 1.2, .07, .7 * k, t); } },
    /** a laugh with no breath in it */
    giggle(p, k = 1) { const b = bus(p, 90); for (let i = 0; i < 8; i++) { const t = i * .135 + .02 * (i % 3), f = 500 - i * 27; tone(b, 'sawtooth', f, f * .72, .085, .1 * k, t); tone(b, 'triangle', f * 1.5, f, .08, .16 * k, t); hiss(b, 'bandpass', 1700 - i * 90, 900, 4, .08, .3 * k, t); } },
    rune(p, n = 1) { const b = bus(p, 90); [392, 466, 587, 784, 932, 1175, 1568].slice(0, 2 + n).forEach((f, i) => { tone(b, 'sine', f, f, 1.6, .26, i * .11); tone(b, 'triangle', f * 2.01, f * 2, .9, .07, i * .11); }); hiss(b, 'highpass', 6000, 3000, .7, 1.2, .09, 0, .3); },
    wave(p) { const b = bus(p, 260); tone(b, 'sine', 70, 240, .5, .9, 0, .3); tone(b, 'sine', 240, 40, 1.5, 1.2, .45, .02); hiss(b, 'bandpass', 500, 5200, .7, 1.1, .8, .1, .5); [523, 784, 1047, 1568].forEach(f => tone(b, 'triangle', f, f * .99, 1.9, .13, .45, .02)); },
    scream(p, k = 1) { const b = bus(p, 230); for (const [f, d] of [[620, 1.5], [933, 1.4], [1408, 1.2]]) { tone(b, 'sawtooth', f, f * 1.7, d * .35, .16 * k, 0, .05); tone(b, 'sawtooth', f * 1.7, f * .55, d * .7, .16 * k, d * .33, .02); } hiss(b, 'bandpass', 2400, 900, .8, 1.5, .8 * k, 0, .12); tone(b, 'sawtooth', 74, 40, 1.6, .5 * k, 0, .1); },
    bell(p) { const b = bus(p, 240); for (let i = 0; i < 4; i++) for (const [f, v] of [[880, .3], [1318, .16], [2093, .1]]) tone(b, 'sine', f, f * .995, .9, v, i * .42); },
    bark(p) { const b = bus(p, 120); for (const t of [0, .24]) { tone(b, 'sawtooth', 420, 170, .13, .4, t); hiss(b, 'bandpass', 1200, 500, 1.5, .11, .5, t); } },
    twang(p) { const b = bus(p, 120); tone(b, 'triangle', 190, 70, .5, .8); hiss(b, 'bandpass', 700, 1800, 1, .4, .6, .04, .1); },
    tune(p) { const b = bus(p, 90); [659, 784, 880, 784, 659, 587, 659, 523, 587, 659, 784, 659].forEach((f, i) => { tone(b, 'triangle', f, f, .7, .2, i * .36); tone(b, 'sine', f * 2, f * 2, .5, .07, i * .36); }); },
    slip(p) { const b = bus(p, 160); tone(b, 'sine', 300, 1500, .35, .5); tone(b, 'sine', 1500, 200, .5, .4, .35); },
    fizz(p) { hiss(bus(p, 90), 'highpass', 2200, 5200, .6, 1.4, .5, 0, .1); },
    chirp(p) { const b = bus(p, 60); for (let i = 0; i < 5; i++) tone(b, 'sine', rnd(2400, 3600), rnd(2200, 3900), .07, .12, i * .08); },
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
    ambient(dt, night, danger, near = 0) {
      if (!ctx || !G.sound) return; const t = ctx.currentTime, X = World.WX, sc = G.scary ? 1 : 0, live = G.mode === 'play';
      wind.gain.setTargetAtTime(.035 + X.wind * .16 + sc * .025, t, .8); rainG.gain.setTargetAtTime(X.rain * .17, t, .6); padG.gain.setTargetAtTime(live ? danger * (.05 + sc * .07) + sc * night * .022 : 0, t, .7); padO[1].frequency.setTargetAtTime(danger > .6 ? 58.3 : 65.4, t, 1);
      if (live && sc) { if ((whisT -= dt) < 0) { whisT = rnd(10, 26) * (night ? .7 : 1.3); const a = G.player.yaw + Math.PI + rnd(-1, 1), P = G.player.pos; pick([S.breath, S.click, S.growl])({ x: P.x + Math.sin(a) * 9, z: P.z + Math.cos(a) * 9 }, .55); } } if (night && (howlT -= dt) < 0) { howlT = rnd(18, 40); const b = bus({ x: G.cam.position.x + rnd(-60, 60), z: G.cam.position.z + rnd(-60, 60) }, 150); tone(b, 'sine', 300, 560, .9, .2, 0, .3); tone(b, 'sine', 560, 330, 1.5, .2, .85, .1); }
      if (near > .14) nextBird = rnd(1.5, 3); // the forest holds its breath when he is close
      else if ((nextBird -= dt) < 0) {
        nextBird = night ? rnd(.5, 1.6) : rnd(1.2, 5);
        const g = ctx.createGain(); g.gain.value = rnd(.15, .6); const s = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (s.pan) s.pan.value = rnd(-.9, .9); g.connect(s).connect(out);
        if (night) for (let i = 0; i < 4; i++) tone(g, 'sine', 4300, 4250, .035, .07, i * .06);
        else { const f = rnd(1900, 3600), n = 2 + Math.floor(rnd(4)); for (let i = 0; i < n; i++) tone(g, 'sine', f * rnd(.85, 1.2), f * rnd(.8, 1.3), rnd(.06, .14), .11, i * rnd(.1, .18)); }
      }
      if (danger > .5) {
        if ((nextBeat -= dt) < 0) { nextBeat = danger > .9 ? .24 : .46; beat++; const b = bus(); tone(b, 'sine', beat % 4 ? 88 : 122, 45, .17, .5); if (beat % 2) hiss(b, 'highpass', 5000, 4000, .5, .03, .09); if (beat % 8 === 0) tone(b, 'sawtooth', 110, 116, .4, .07); }
      } else if ((nextNote -= dt) < 0) {
        nextNote = rnd(.45, 2.6) * (sc ? 1.8 : 1); const scale = sc ? [131, 139, 156, 185, 196, 233] : night ? [220, 262, 294, 330, 392] : [392, 440, 523, 587, 659, 784];
        const f = pick(scale), b = bus(); tone(b, 'sine', f, f, 1.5, .07); tone(b, 'triangle', f * 2, f * 2, .5, .025);
      }
    }
  };
  // before the first tap there is no audio context: every effect is then a no-op
  for (const k of Object.keys(S)) if (!['init', 'mute', 'siren', 'ambient', 'ui', 'talk'].includes(k)) { const f = S[k]; S[k] = (...a) => { if (ctx && G.sound) try { f(...a); } catch { } }; }
  return S;
})();
