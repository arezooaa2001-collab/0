/**
 * audio.js — procedural audio for "Stormy Sea Treasures".
 *
 * Everything is synthesized with the Web Audio API: no imports, no assets.
 *
 *   - Shared buffers: white / pink / brown / crackle noise, Karplus-Strong
 *     pluck samples and a generated reverb impulse response (built once).
 *   - SFX: one-shot cartoon sound recipes (oscillators + filtered noise).
 *   - MUSIC: a lookahead step sequencer playing original, generative
 *     shanty / adventure tunes with per-mood song data and variations.
 *   - Ambience: lazily-built looping noise beds plus random ambient events.
 *
 * Bus layout:
 *   music ─┐                         ┌─ ui (bypasses underwater muffle)
 *   sfx  ──┼─ world (lowpass) ─ pre ─┴─ compressor ─ limiter ─ master ─ out
 *   amb  ──┤
 *   reverb ┘  (fed by musicWet / sfxWet sends)
 *
 * Every public method is guarded: without a working AudioContext the whole
 * system silently does nothing.
 */

// ---------------------------------------------------------------------------
// Constants & tiny helpers
// ---------------------------------------------------------------------------
const MAX_VOICES = 24;   // concurrent one-shot SFX voices (oldest is stolen)
// Seconds of music scheduled ahead of currentTime. The scheduler runs on the main thread, so a long frame
// (shader compile, island streaming, GC) must not starve it: a short horizon made the music drop out and come
// back while entering the game on phones. Nodes are cheap; silence is not.
const AHEAD_DESKTOP = 0.6, AHEAD_MOBILE = 1.2;
const IS_MOBILE = typeof navigator !== 'undefined' && (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '') || !!(globalThis && globalThis.AndroidBridge));
const XFADE = 2.0;       // music crossfade time in seconds

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const fcap = (f) => clamp(f, 1, 20000);
const quiet = (p) => { if (p && p.catch) p.catch(() => {}); }; // swallow promise rejections

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];

/** Semitone offset of a (possibly negative / multi-octave) scale degree. */
function semi(scale, deg) {
  const o = Math.floor(deg / 7);
  return o * 12 + scale[deg - o * 7];
}

/** Triad on scale degree `c`, each tone wrapped into [base, base + 12). */
function chord(scale, c, root, base) {
  return [c, c + 2, c + 4].map((d) => {
    let m = root + semi(scale, d);
    while (m < base) m += 12;
    while (m >= base + 12) m -= 12;
    return m;
  });
}

// ---------------------------------------------------------------------------
// Buffer generation (runs once at unlock)
// ---------------------------------------------------------------------------
function normalize(d, rms, peak) {
  let s = 0, p = 0;
  for (let i = 0; i < d.length; i++) { s += d[i] * d[i]; p = Math.max(p, Math.abs(d[i])); }
  const k = Math.min(rms / (Math.sqrt(s / d.length) || 1), peak / (p || 1));
  for (let i = 0; i < d.length; i++) d[i] = clamp(d[i] * k, -1, 1);
}

/** Looping noise buffer; the tail is crossfaded into the head so loops are seamless. */
function makeNoise(c, kind, sec) {
  const sr = c.sampleRate, L = Math.floor(sr * sec), n = Math.floor(sr * 0.05);
  const d = new Float32Array(L + n);
  let b0 = 0, b1 = 0, b2 = 0, last = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'white') d[i] = w;
    else if (kind === 'pink') { // Paul Kellet's economy pink filter
      b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = b0 + b1 + b2 + w * 0.1848;
    } else if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last; }
    else if (Math.random() < 0.0012) { // crackle: sparse, quickly decaying grains
      const a = rnd(0.2, 1), len = rnd(10, 60) | 0;
      for (let j = 0; j < len && i + j < d.length; j++) d[i + j] += a * Math.exp(-j / (len * 0.25)) * (Math.random() * 2 - 1);
    }
  }
  for (let i = 0; i < n; i++) { const w = i / n; d[i] = d[i] * w + d[L + i] * (1 - w); }
  const out = d.subarray(0, L);
  normalize(out, kind === 'crackle' ? 1 : 0.3, 0.95);
  const buf = c.createBuffer(1, L, sr);
  buf.getChannelData(0).set(out);
  return buf;
}

/** Karplus-Strong plucked string rendered once at a base frequency. */
function makeKS(c, f, sec = 2) {
  const sr = c.sampleRate, n = Math.floor(sr * sec), N = Math.max(2, Math.round(sr / f - 0.5));
  const d = new Float32Array(n), rho = Math.pow(0.001, 1 / (f * 1.8));
  let mean = 0;
  for (let i = 0; i < N; i++) { d[i] = Math.random() * 2 - 1; mean += d[i] / N; }
  for (let i = 0; i < N; i++) d[i] -= mean;
  for (let i = 1; i < N; i++) d[i] = 0.5 * (d[i] + d[i - 1]); // soften the pick
  for (let i = N; i < n; i++) d[i] = rho * 0.5 * (d[i - N] + (i > N ? d[i - N - 1] : 0));
  const fade = Math.floor(sr * 0.25);
  for (let i = 0; i < fade; i++) d[n - 1 - i] *= i / fade;
  normalize(d, 1, 0.8);
  const buf = c.createBuffer(1, n, sr);
  buf.getChannelData(0).set(d);
  return { buf, base: sr / (N + 0.5) };
}

/** Stereo reverb impulse: decaying noise that gets darker over time. */
function makeIR(c, sec = 2.6) {
  const sr = c.sampleRate, n = Math.floor(sr * sec), buf = c.createBuffer(2, n, sr), pre = Math.floor(sr * 0.012);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let y = 0;
    for (let i = pre; i < n; i++) {
      const x = i / n;
      y += (Math.random() * 2 - 1 - y) * (0.9 - 0.75 * x);
      d[i] = y * Math.pow(1 - x, 2.6);
    }
  }
  return buf;
}

// ---------------------------------------------------------------------------
// Node helpers used by music instruments
// ---------------------------------------------------------------------------
function osc(c, type, f) { const o = c.createOscillator(); o.type = type; o.frequency.value = fcap(f); return o; }
function biq(c, type, f, Q = 1) { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = fcap(f); b.Q.value = Q; return b; }
function gainN(c, v = 0) { const g = c.createGain(); g.gain.value = v; return g; }
function wire(...n) { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; }
function disconnectAll(list) { for (const n of list) { try { n.disconnect(); } catch (e) { /* ignore */ } } }
function noiseSrc(s, kind = 'white') { const b = s.ctx.createBufferSource(); b.buffer = s._buf[kind]; b.loop = true; return b; }

/** Start sources at t, stop at end, and disconnect everything once finished. */
function run(srcs, nodes, t, end) {
  for (const s of srcs) {
    s.start(t, s.loop ? Math.random() * s.buffer.duration * 0.8 : 0);
    s.stop(end);
  }
  srcs[0].onended = () => {
    for (const n of srcs) n.disconnect();
    for (const n of nodes) n.disconnect();
  };
}

/** Attack -> (slight decay to sus) -> release envelope. */
function asr(p, t, a, lvl, rel, r, sus = 1) {
  const rr = Math.max(rel, t + a + 0.005);
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(lvl, t + a);
  p.linearRampToValueAtTime(lvl * sus, rr);
  p.linearRampToValueAtTime(0, rr + r);
}

/** Percussive envelope: quick attack, exponential decay. */
function perc(p, t, a, lvl, d) {
  p.setValueAtTime(0.0001, t);
  p.linearRampToValueAtTime(Math.max(lvl, 0.0002), t + a);
  p.exponentialRampToValueAtTime(0.0001, t + a + d);
}

/** Delayed-onset vibrato curve (in cents) for setValueCurveAtTime. */
function vib(dur, rate, cents, delay = 0.15) {
  const n = Math.max(2, Math.ceil(dur * 60)), a = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const tt = (i / (n - 1)) * dur;
    a[i] = cents * clamp((tt - delay) / 0.25, 0, 1) * Math.sin(6.2832 * rate * tt);
  }
  return a;
}

// ---------------------------------------------------------------------------
// Music instruments: (sys, out, time, midi, duration, velocity)
// ---------------------------------------------------------------------------
const INST = {
  // bowed fiddle: two saws, lowpass, delayed vibrato
  fiddle(s, out, t, m, dur, vel) {
    const c = s.ctx, f = mtof(m), end = t + dur + 0.14;
    const o1 = osc(c, 'sawtooth', f), o2 = osc(c, 'sawtooth', f * 1.004);
    const lp = biq(c, 'lowpass', Math.min(6500, f * 4 + 700), 0.8), g = gainN(c);
    const v = vib(end - t, 5.5, 13);
    o1.detune.setValueCurveAtTime(v, t, end - t);
    o2.detune.setValueCurveAtTime(v, t, end - t);
    asr(g.gain, t, 0.06, vel * 0.1, t + dur, 0.12, 0.8);
    o1.connect(lp); o2.connect(lp); wire(lp, g, out); run([o1, o2], [lp, g], t, end);
  },
  // tin whistle: sine + soft octave, breathy vibrato
  whistle(s, out, t, m, dur, vel) {
    const c = s.ctx, f = mtof(m), end = t + dur + 0.08;
    const o = osc(c, 'sine', f), o2 = osc(c, 'triangle', f * 2), g2 = gainN(c, 0.12), g = gainN(c);
    o.detune.setValueCurveAtTime(vib(end - t, 6, 18, 0.12), t, end - t);
    asr(g.gain, t, 0.03, vel * 0.2, t + dur, 0.06, 0.85);
    o.connect(g); wire(o2, g2, g); g.connect(out); run([o, o2], [g2, g], t, end);
  },
  // accordion / concertina: detuned square + saw (musette beating) through a wide bandpass
  accordion(s, out, t, m, dur, vel) {
    const c = s.ctx, f = mtof(m), end = t + dur + 0.08;
    const o1 = osc(c, 'square', f * 0.9965), o2 = osc(c, 'sawtooth', f * 1.0035);
    const bp = biq(c, 'bandpass', 1300, 0.45), g = gainN(c);
    o1.detune.setValueCurveAtTime(vib(end - t, 5, 6, 0.1), t, end - t);
    asr(g.gain, t, 0.025, vel * 0.1, t + dur, 0.07, 0.9);
    o1.connect(bp); o2.connect(bp); wire(bp, g, out); run([o1, o2], [bp, g], t, end);
  },
  // plucked string from the pre-rendered Karplus-Strong buffers
  pluck(s, out, t, m, dur, vel) {
    const c = s.ctx, f = mtof(m);
    let best = s._ks[0];
    for (const k of s._ks) if (Math.abs(Math.log(f / k.base)) < Math.abs(Math.log(f / best.base))) best = k;
    const src = c.createBufferSource(), g = gainN(c);
    src.buffer = best.buf;
    src.playbackRate.value = f / best.base;
    const end = t + Math.min(dur + 0.9, best.buf.duration / src.playbackRate.value);
    g.gain.setValueAtTime(vel * 0.5, t);
    g.gain.setTargetAtTime(0, end - 0.15, 0.04);
    wire(src, g, out); run([src], [g], t, end);
  },
  // round upright-ish bass
  bass(s, out, t, m, dur, vel) {
    const c = s.ctx, f = mtof(m), end = t + dur + 0.08;
    const o1 = osc(c, 'triangle', f), o2 = osc(c, 'sine', f), lp = biq(c, 'lowpass', 750, 0.7), g = gainN(c);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.34, t + 0.01);
    g.gain.exponentialRampToValueAtTime(vel * 0.15, t + Math.max(0.05, dur));
    g.gain.linearRampToValueAtTime(0, end);
    o1.connect(lp); o2.connect(lp); wire(lp, g, out); run([o1, o2], [lp, g], t, end);
  },
  // low brass: detuned saws + sub square with a filter "blat"
  brass(s, out, t, m, dur, vel) {
    const c = s.ctx, f = mtof(m), end = t + dur + 0.12;
    const o1 = osc(c, 'sawtooth', f * 0.995), o2 = osc(c, 'sawtooth', f * 1.005), o3 = osc(c, 'square', f * 0.5);
    const g3 = gainN(c, 0.35), lp = biq(c, 'lowpass', f, 1.6), g = gainN(c);
    lp.frequency.setValueAtTime(fcap(f * 1.2), t);
    lp.frequency.exponentialRampToValueAtTime(fcap(Math.min(9000, f * 7)), t + 0.06);
    lp.frequency.setTargetAtTime(fcap(Math.min(6000, f * 3.5)), t + 0.08, 0.15);
    asr(g.gain, t, 0.035, vel * 0.085, t + dur, 0.1, 0.8);
    o1.connect(lp); o2.connect(lp); wire(o3, g3, lp); wire(lp, g, out); run([o1, o2, o3], [g3, lp, g], t, end);
  },
  // glockenspiel-like bell with inharmonic partials
  bell(s, out, t, m, dur, vel) {
    const c = s.ctx, f = mtof(m), srcs = [], nodes = [];
    [[1, 1, 1.6], [2.76, 0.3, 0.6], [5.4, 0.12, 0.25]].forEach(([r, a, d]) => {
      const o = osc(c, 'sine', f * r), g = gainN(c);
      perc(g.gain, t, 0.003, vel * 0.16 * a, d);
      wire(o, g, out); srcs.push(o); nodes.push(g);
    });
    run(srcs, nodes, t, t + 1.7);
  },
  // music box: pure tine + soft 3rd harmonic
  musicbox(s, out, t, m, dur, vel) {
    const c = s.ctx, f = mtof(m), o = osc(c, 'sine', f), o2 = osc(c, 'sine', f * 3), g = gainN(c), g2 = gainN(c);
    perc(g.gain, t, 0.002, vel * 0.2, 1.3);
    perc(g2.gain, t, 0.002, vel * 0.03, 0.35);
    wire(o, g, out); wire(o2, g2, out); run([o, o2], [g, g2], t, t + 1.4);
  },
  // soft pad: detuned triangles + quiet saw, slow attack
  pad(s, out, t, m, dur, vel) {
    const c = s.ctx, f = mtof(m), end = t + dur + 0.9;
    const o1 = osc(c, 'triangle', f * 0.996), o2 = osc(c, 'triangle', f * 1.004), o3 = osc(c, 'sawtooth', f);
    const g3 = gainN(c, 0.25), lp = biq(c, 'lowpass', 1100, 0.6), g = gainN(c);
    asr(g.gain, t, Math.min(0.6, dur * 0.4), vel * 0.07, t + dur, 0.85);
    o1.connect(lp); o2.connect(lp); wire(o3, g3, lp); wire(lp, g, out); run([o1, o2, o3], [g3, lp, g], t, end);
  },
  // short low string (spiccato ostinato)
  lowstring(s, out, t, m, dur, vel) {
    const c = s.ctx, f = mtof(m), end = t + dur + 0.06;
    const o1 = osc(c, 'sawtooth', f * 0.997), o2 = osc(c, 'sawtooth', f * 1.003), lp = biq(c, 'lowpass', 900, 1), g = gainN(c);
    asr(g.gain, t, 0.008, vel * 0.09, t + dur, 0.05, 0.55);
    o1.connect(lp); o2.connect(lp); wire(lp, g, out); run([o1, o2], [lp, g], t, end);
  },
  // water drip "plip" for the cave
  drip(s, out, t, m, dur, vel) {
    const c = s.ctx, f = rnd(900, 1400), o = osc(c, 'sine', f), g = gainN(c);
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 2.2, t + 0.06);
    perc(g.gain, t, 0.003, vel * 0.15, 0.08);
    wire(o, g, out); run([o], [g], t, t + 0.12);
  },
};

// ---------------------------------------------------------------------------
// Percussion: (sys, out, time, velocity)
// K kick, S snare, T tambourine, H shaker, W woodblock, M tom, C crash, P timpani
// ---------------------------------------------------------------------------
const DRUM = {
  K(s, out, t, v) {
    const c = s.ctx, o = osc(c, 'sine', 150), g = gainN(c);
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    perc(g.gain, t, 0.003, v * 0.8, 0.38);
    wire(o, g, out); run([o], [g], t, t + 0.45);
  },
  S(s, out, t, v) {
    const c = s.ctx, n = noiseSrc(s), bp = biq(c, 'bandpass', 1900, 0.6), g = gainN(c), o = osc(c, 'triangle', 185), g2 = gainN(c);
    perc(g.gain, t, 0.002, v * 0.5, 0.16);
    perc(g2.gain, t, 0.002, v * 0.3, 0.07);
    wire(n, bp, g, out); wire(o, g2, out); run([n, o], [bp, g, g2], t, t + 0.2);
  },
  T(s, out, t, v) {
    const c = s.ctx, n = noiseSrc(s), hp = biq(c, 'highpass', 6500, 0.7), g = gainN(c);
    perc(g.gain, t, 0.002, v * 0.3, 0.04);
    g.gain.linearRampToValueAtTime(v * 0.18, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    wire(n, hp, g, out); run([n], [hp, g], t, t + 0.18);
  },
  H(s, out, t, v) {
    const c = s.ctx, n = noiseSrc(s), hp = biq(c, 'highpass', 6000, 0.7), g = gainN(c);
    perc(g.gain, t, 0.012, v * 0.16, 0.05);
    wire(n, hp, g, out); run([n], [hp, g], t, t + 0.08);
  },
  W(s, out, t, v) {
    const c = s.ctx, o = osc(c, 'sine', 950), o2 = osc(c, 'sine', 1460), g = gainN(c), g2 = gainN(c);
    perc(g.gain, t, 0.001, v * 0.35, 0.06);
    perc(g2.gain, t, 0.001, v * 0.15, 0.035);
    wire(o, g, out); wire(o2, g2, out); run([o, o2], [g, g2], t, t + 0.1);
  },
  M(s, out, t, v) {
    const c = s.ctx, o = osc(c, 'sine', 190), g = gainN(c);
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(95, t + 0.2);
    perc(g.gain, t, 0.002, v * 0.6, 0.32);
    wire(o, g, out); run([o], [g], t, t + 0.38);
  },
  C(s, out, t, v) {
    const c = s.ctx, n = noiseSrc(s), hp = biq(c, 'highpass', 3500, 0.6), g = gainN(c);
    perc(g.gain, t, 0.002, v * 0.22, 1.4);
    wire(n, hp, g, out); run([n], [hp, g], t, t + 1.45);
  },
  P(s, out, t, v) {
    const c = s.ctx, o = osc(c, 'sine', 98), o2 = osc(c, 'triangle', 147), g = gainN(c), g2 = gainN(c);
    o.frequency.setValueAtTime(100, t);
    o.frequency.exponentialRampToValueAtTime(88, t + 0.5);
    perc(g.gain, t, 0.004, v * 0.65, 0.9);
    perc(g2.gain, t, 0.004, v * 0.12, 0.3);
    wire(o, g, out); wire(o2, g2, out); run([o, o2], [g, g2], t, t + 1);
  },
};

// ---------------------------------------------------------------------------
// Music data
//
// Melody strings: one char per `melRes` steps, '|' and spaces are ignored.
//   '1'..'7' = scale degrees (middle octave), 'a'..'g' = octave below,
//   'A'..'G' = octave above, '.' = hold previous note, '_' = rest.
// Bass strings use the same chars relative to the current chord root.
// Comp strings: 'c' short chord stab, 'C' held chord, 'p' pad chord,
//   'a' next arpeggio tone (arp indices: 0 root, 1 third, 2 fifth, 3 octave).
// Drum strings: 'x' hit, 'o' soft hit, one char per step.
// Each section is 4 bars; `c` lists the chord (scale degree) per bar.
// All melodies are original.
// ---------------------------------------------------------------------------
const MUSIC = {
  // majestic, inviting title theme
  menu: {
    bpm: 92, sub: 2, spb: 8, root: 50, scale: MAJOR, leadOct: 12, form: 'AABC', rev: 0.35, gain: 0.8,
    lead: ['fiddle', 'brass', 'fiddle', 'whistle'],
    sec: {
      A: [{ c: [0, 3, 4, 0], m: '1...3.5.|4...6.5.|5.4.3.2.|3.......' },
        { c: [0, 4, 5, 3], m: 'A...5...|7...5.6.|A.7.6.5.|4.......' }],
      B: [{ c: [5, 3, 1, 4], m: '6...5.6.|A...7.6.|5...4.3.|2.......' },
        { c: [3, 0, 3, 4], m: '4.5.6.A.|A...3.5.|6.5.4.6.|5.......' }],
      C: [{ c: [1, 4, 0, 0], m: '2.3.4.5.|6.5.7...|A.......|__.5.6.7' }],
    },
    bass: ['1...5...', '1.......', '1...1.5.'],
    comp: [
      [{ inst: 'pad', pat: 'p.......', vel: 0.7, oct: 0 }, { inst: 'pluck', pat: 'a.a.a.a.', arp: [0, 1, 2, 3] }],
      [{ inst: 'pad', pat: 'p.......', vel: 0.6, oct: 0 }, { inst: 'pluck', pat: 'a..a..a.', arp: [0, 2, 3] }],
      [{ inst: 'accordion', pat: 'C...C...', vel: 0.45, oct: 0 }, { inst: 'pluck', pat: '..a...a.', arp: [1, 2] }],
    ],
    drums: [{ K: 'x.......' }, { K: 'x...x...', T: '..o...o.' }, { K: 'x.......', P: '....o...' }],
    fill: { K: 'x...x...', S: '....oxox', P: 'x.......' },
    hit: ['P'],
    onSection(sys, tr, t) {
      const d = tr.def;
      INST.bell(sys, tr.fade, t, d.root + 24 + semi(d.scale, tr.ph.c[0]), 2, 0.45);
    },
  },

  // relaxed 6/8 sailing shanty in D dorian
  sail: {
    bpm: 64, sub: 3, spb: 6, root: 50, scale: DORIAN, leadOct: 12, form: 'AABA', rev: 0.3, octUp: true, gain: 0.85,
    lead: ['fiddle', 'whistle', 'accordion'],
    sec: {
      A: [{ c: [0, 6, 0, 4], m: '1..3.5|7..6.5|4.53.2|1.....' },
        { c: [0, 3, 0, 4], m: '5..6.5|4..6.A|7.65.4|5.....' },
        { c: [0, 6, 3, 0], m: 'A..7.5|7..4.2|4.56.4|1.....' }],
      B: [{ c: [2, 6, 3, 4], m: '3..5.7|7..5.4|4..6.4|5.....' },
        { c: [2, 0, 6, 4], m: '7.65.3|5.43.1|2.3.4.|5.._..' }],
    },
    bass: ['1.....', '1..5..', '1..e..'],
    comp: [
      [{ inst: 'pluck', pat: '.a.aa.', arp: [0, 1, 2, 1] }],
      [{ inst: 'pluck', pat: 'a.aa.a', arp: [0, 2, 1, 2] }],
      [{ inst: 'accordion', pat: 'C.....', vel: 0.4, oct: 0 }, { inst: 'pluck', pat: '...a.a', arp: [2, 1] }],
    ],
    drums: [{ K: 'x.....', T: '...o..' }, { K: 'x..o..', T: 'o..x..' }, { K: 'x.....', W: '...x..', H: '.o..o.' }],
    fill: { K: 'x..x..', T: 'x.xx.x', W: '....xx' },
  },

  // happy upbeat port jig in G major, accordion forward
  port: {
    bpm: 112, sub: 3, spb: 6, root: 55, scale: MAJOR, leadOct: 12, form: 'AABB', rev: 0.2, gain: 0.8,
    lead: ['accordion', 'fiddle', 'accordion', 'whistle'],
    sec: {
      A: [{ c: [0, 0, 4, 4], m: '1.35.3|A.53.1|2.45.7|B.A7.5' },
        { c: [0, 3, 4, 0], m: '3.13.5|6.54.3|2.32.g|1.....' },
        { c: [0, 5, 3, 4], m: '5.35.A|6.57.6|A.65.4|2.3.4.' }],
      B: [{ c: [5, 3, 4, 4], m: '6.56.7|A.76.5|4.32.3|2.._..' },
        { c: [3, 0, 4, 0], m: '4.34.6|5.35.A|7.65.4|3.1...' },
        { c: [1, 4, 0, 5], m: '2.12.4|7.65.4|3.53.1|6.....' }],
    },
    bass: ['1..5..', '1..A..', '1..3..'],
    comp: [
      [{ inst: 'accordion', pat: '..c..c', vel: 0.6, oct: 0 }],
      [{ inst: 'pluck', pat: '.aa.aa', arp: [0, 1, 2, 1], oct: 0 }],
      [{ inst: 'accordion', pat: '.cc.cc', vel: 0.45, oct: 0 }],
    ],
    drums: [{ K: 'x..x..', T: 'x.ox.o' }, { K: 'x..x..', T: 'o.xo.x', W: '..x...' }, { K: 'x..x..', S: '...o..', T: 'xoxxox' }],
    fill: { K: 'x..x..', S: '..x.xx', T: 'xxxxxx', W: 'x.x.x.' },
  },

  // fast, driving, minor but fun
  battle: {
    bpm: 140, sub: 4, spb: 16, melRes: 2, root: 57, scale: MINOR, leadOct: 12, form: 'AABA', rev: 0.18, octUp: true, gain: 0.8,
    lead: ['fiddle', 'accordion', 'fiddle'],
    sec: {
      A: [{ c: [0, 5, 6, 0], m: '1135A.53|6543_.1.|2246B.64|5.3.1...' },
        { c: [0, 6, 5, 4], m: '5.A.7.5.|4.7.6.4.|3.6.5.3.|2.3.4.5.' },
        { c: [3, 0, 3, 4], m: '4466A.64|5.3.1.3.|4.6.A.6.|5.4.2.g.' }],
      B: [{ c: [5, 2, 6, 4], m: '6...5.6.|5...3.5.|4...2.4.|5.4.3.2.' },
        { c: [5, 6, 0, 0], m: '6.6.A.6.|7.7.B.7.|A.7.5.3.|1..._...' }],
    },
    bass: ['1.1.1.1.1.1.5.5.', '1.A.1.A.1.A.5.3.', '1..1..1.1..1..5.'],
    comp: [
      [{ inst: 'accordion', pat: '..c...c...c...c.', vel: 0.55, oct: 0 }],
      [{ inst: 'pluck', pat: 'a.a.a.a.a.a.a.a.', arp: [0, 1, 2, 3, 2, 1] }],
      [{ inst: 'accordion', pat: 'c..c..c...c..c..', vel: 0.5, oct: 0 }],
    ],
    drums: [
      { K: 'x.....x...x.....', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.' },
      { K: 'x..x..x...x..x..', S: '....x.......x..o', H: 'xoxoxoxoxoxoxoxo' },
      { K: 'x.....x.x.....x.', S: '....x..o....x...', T: '..x...x...x...x.' },
    ],
    fill: { K: 'x.....x.x.......', S: '....x.......xxxx', M: '........x.x.x...', H: 'x.x.x.x.........' },
    hit: ['C'],
  },

  // battle, but bigger: low brass stabs, goofy-dramatic chromatic slides
  boss: {
    bpm: 128, sub: 4, spb: 16, melRes: 2, root: 52, scale: MINOR, leadOct: 12, form: 'AABB', rev: 0.25, gain: 0.75,
    lead: ['brass', 'fiddle', 'brass'],
    sec: {
      A: [{ c: [0, 0, 5, 4], m: '1..1..3.|2..1..g.|6..5..3.|5.......' },
        { c: [0, 3, 5, 6], m: '5.5.6.7.|A...6...|5.4.3.4.|7.......' }],
      B: [{ c: [5, 6, 0, 0], m: '3.3.3.5.|4.4.4.7.|A.7.5.3.|1.......' },
        { c: [3, 4, 5, 6], m: '6.A.6.4.|5.7.5.2.|3.6.A.C.|B...7...' }],
    },
    bass: ['1.1.1.1.1.1.1.1.', '1..1..1.A.1.5.1.'],
    comp: [
      [{ inst: 'lowstring', pat: 'aaaaaaaaaaaaaaaa', arp: [0, 0, 3, 0], oct: -12 }],
      [{ inst: 'accordion', pat: '..c...c...c...c.', vel: 0.45, oct: 0 }],
    ],
    drums: [
      { K: 'x..x..x.x..x..x.', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.' },
      { K: 'x.x...x.x.x...x.', S: '....x.......x.xx', M: '..............x.' },
    ],
    fill: { K: 'x...x...x...x...', M: 'x.x.x.x.x.x.x.x.', S: '............xxxx' },
    hit: ['C', 'P'],
    brass: ['x..x..x.........', 'x.....x...x.....', 'X...............'],
    onSection(sys, tr) { tr.brass = pick(tr.def.brass); },
    extra(sys, tr, s, t, c, bis) {
      const d = tr.def, r = d.root - 12 + semi(d.scale, c), ch = tr.brass && tr.brass[s];
      if (ch === 'x' || ch === 'X') {
        const dur = ch === 'X' ? tr.sd * 10 : tr.sd * 1.6;
        INST.brass(sys, tr.fade, t, r, dur, 0.9);
        INST.brass(sys, tr.fade, t, r + 7, dur, 0.6);
      }
      // goofy "wah-wah-wah" chromatic descent on fill bars
      if (bis === 3 && tr.fill && (s === 8 || s === 10 || s === 12)) INST.brass(sys, tr.fade, t, r + 6 - (s - 8) / 2, tr.sd * 1.8, 0.8);
    },
  },

  // mysterious, sparse, echoing plucks and bells
  cave: {
    bpm: 68, sub: 2, spb: 8, root: 57, scale: MINOR, leadOct: 12, form: 'AABA', rev: 0.55, echo: 1.5, gain: 1.1,
    lead: ['pluck', 'bell', 'pluck', 'musicbox'],
    sec: {
      A: [{ c: [0, 0, 5, 5], m: '5.__3.__|____2.1_|6.__5.__|________' },
        { c: [0, 6, 3, 0], m: 'A.____7.|5.______|4.__6.__|5.______' }],
      B: [{ c: [3, 3, 0, 4], m: '_.4.6.A.|________|_.C.B.7.|5.______' },
        { c: [5, 2, 6, 0], m: '3.______|__5.____|4.__2.__|1.______' }],
    },
    bass: ['1.......', '1...e...', '........'], bassVel: 0.55,
    comp: [
      [{ inst: 'pluck', pat: 'a...a...', arp: [0, 2, 1], vel: 0.45, oct: 0 }],
      [{ inst: 'pluck', pat: '..a...a.', arp: [2, 1, 0], vel: 0.4, oct: 0 }],
      [{ inst: 'bell', pat: '....a...', arp: [2, 1, 0], vel: 0.3, oct: 24 }],
    ],
    drums: [{ K: 'o.......' }, {}, { W: 'o.....o.' }],
    fillP: 0,
    onSection(sys, tr, t) { // low drone under each section
      const d = tr.def, len = tr.sd * d.spb * 4;
      INST.pad(sys, tr.fade, t, d.root - 12, len, 0.6);
      INST.pad(sys, tr.fade, t, d.root - 5, len, 0.4);
    },
    extra(sys, tr, s, t) {
      const d = tr.def;
      if (Math.random() < 0.05) INST.bell(sys, tr.fade, t, d.root + 24 + pick([0, 3, 5, 7, 10, 12]), 1, 0.35);
      if (Math.random() < 0.015) INST.drip(sys, tr.fade, t, 0, 0, 0.6);
    },
  },

  // calm night waltz: music box, bells and pads
  night: {
    bpm: 76, sub: 2, spb: 6, root: 60, scale: MAJOR, leadOct: 12, form: 'AABA', rev: 0.45, echo: 3, gain: 1.1,
    lead: ['musicbox', 'bell', 'musicbox'],
    sec: {
      A: [{ c: [0, 3, 5, 4], m: '5.3.1.|6.4.A.|7.5.3.|2.....' },
        { c: [0, 2, 3, 4], m: '1.3.5.|7.5.3.|6.A.6.|5.....' }],
      B: [{ c: [3, 4, 0, 0], m: 'A.6.4.|7.5.2.|3.5.A.|1.....' },
        { c: [5, 1, 4, 0], m: '3.5.6.|4.6.A.|7.B.5.|A.....' }],
    },
    bass: ['1.....', '1...5.'], bassVel: 0.5,
    comp: [
      [{ inst: 'pad', pat: 'p.....', vel: 0.6, oct: 0 }],
      [{ inst: 'pad', pat: 'p.....', vel: 0.5, oct: 0 }, { inst: 'pluck', pat: '..a.a.', arp: [1, 2], vel: 0.3, oct: 0 }],
    ],
    drums: [{}, { H: '....o.' }],
    fillP: 0,
    extra(sys, tr, s, t, c) {
      const d = tr.def;
      if (Math.random() < 0.035) INST.musicbox(sys, tr.fade, t, d.root + 24 + semi(d.scale, c + pick([0, 2, 4])), 1, 0.3);
    },
  },

  // tense storm: fast low-string pulse, long fiddle lines, timpani
  storm: {
    bpm: 116, sub: 4, spb: 16, melRes: 4, root: 48, scale: MINOR, leadOct: 12, form: 'AABA', rev: 0.3, gain: 0.8,
    lead: ['fiddle', 'brass', 'fiddle'],
    sec: {
      A: [{ c: [0, 5, 6, 4], m: '5...|6...|7.6.|5...' },
        { c: [0, 3, 0, 4], m: '1.3.|4...|3.2.|g...' }],
      B: [{ c: [5, 2, 6, 6], m: 'A...|7...|B.A.|7...' },
        { c: [5, 6, 0, 0], m: 'A.7.|6.7.|5...|5.__' }],
    },
    bass: ['1...............', '1.......1.......'],
    comp: [
      [{ inst: 'lowstring', pat: 'a.a.a.a.a.a.a.a.', arp: [0, 0, 3, 0, 2, 0, 3, 2], oct: -12 }],
      [{ inst: 'lowstring', pat: 'aaaaaaaaaaaaaaaa', arp: [0, 0, 2, 0], oct: -12, vel: 0.6 }],
    ],
    drums: [
      { K: 'x.......x.......', H: 'o.o.o.o.o.o.o.o.' },
      { K: 'x.....x.x.......', S: '............x...', H: 'o.o.o.o.o.o.o.o.' },
    ],
    fill: { K: 'x.......x.......', P: '........x.x.xxxx', M: '....x.x.........' },
    hit: ['P'],
  },
};

/** Scale-degree char -> degree index (see notation above). */
function degOf(ch) {
  if (ch >= '1' && ch <= '7') return ch.charCodeAt(0) - 49;
  let i = 'abcdefg'.indexOf(ch);
  if (i >= 0) return i - 7;
  i = 'ABCDEFG'.indexOf(ch);
  return i >= 0 ? i + 7 : null;
}

/** Parse a pattern string into per-position events { v, len } (len counts held steps). */
function parse(str, map) {
  const s = str.replace(/[|\s]/g, ''), out = new Array(s.length).fill(null);
  let cur = null;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '.') { if (cur) cur.len++; continue; }
    const v = ch === '_' ? null : map(ch);
    cur = v == null ? null : (out[i] = { v, len: 1 });
  }
  return out;
}

// pre-parse all song data once
for (const k in MUSIC) {
  const d = MUSIC[k];
  for (const L in d.sec) for (const ph of d.sec[L]) ph._p = parse(ph.m, degOf);
  d._bass = d.bass.map((b) => parse(b, degOf));
  for (const layers of d.comp) for (const L of layers) L._p = parse(L.pat, (ch) => ('cCap'.includes(ch) ? ch : null));
}

// ---------------------------------------------------------------------------
// SFX voice: owns every node of one one-shot sound so it can be stolen and
// disconnected as a unit. Recipes build into `v.in`.
// ---------------------------------------------------------------------------
const VOW = { a: [800, 1200], o: [480, 820], u: [330, 760], e: [520, 1850], i: [300, 2250] };

class Voice {
  constructor(sys, p) {
    this.s = sys; this.c = sys.ctx; this.p = p;
    this.nodes = []; this.srcs = []; this.endT = 0; this.end = 0; this.in = null; this.out = null;
  }
  n(node) { this.nodes.push(node); return node; }
  gain(v = 1) { return this.n(gainN(this.c, v)); }
  filt(type, f, Q = 1) { return this.n(biq(this.c, type, f, Q)); }
  src(node, t0, t1, off = 0) {
    this.n(node); this.srcs.push(node);
    node.start(t0, off); node.stop(t1);
    if (t1 > this.endT) this.endT = t1;
    return node;
  }
  osc(type, f, t0, t1) { return this.src(osc(this.c, type, f * this.p), t0, t1); }
  noise(kind, t0, t1, rate = 1) {
    const b = this.c.createBufferSource();
    b.buffer = this.s._buf[kind]; b.loop = true; b.playbackRate.value = rate;
    return this.src(b, t0, t1, Math.random() * b.buffer.duration * 0.8);
  }
  lfo(rate, depth, param, t0, t1, type = 'sine') {
    const o = this.src(osc(this.c, type, rate), t0, t1), g = this.gain(depth);
    o.connect(g); g.connect(param);
    return g;
  }
  /** Ramp a frequency param through [[dt, value], ...] points. */
  path(param, t, pts, k, lin) {
    for (const [dt, f] of pts) {
      const v = fcap(f * k);
      if (lin) param.linearRampToValueAtTime(v, t + dt); else param.exponentialRampToValueAtTime(v, t + dt);
    }
  }
  /** Gain envelope: 'perc' (default) or sustained with o.sus. */
  env(g, t, dur, vol, o) {
    const a = Math.min(o.a ?? 0.005, dur * 0.9), p = g.gain, lvl = Math.max(vol, 0.0002);
    p.setValueAtTime(0.0001, t);
    p.linearRampToValueAtTime(lvl, t + a);
    if (o.sus) {
      const rs = Math.max(t + a, t + dur - (o.r ?? 0.06));
      p.setValueAtTime(lvl, rs);
      p.linearRampToValueAtTime(0.0001, t + dur);
    } else p.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  /** Oscillator note. o: a, sus, r, path, lin, vib [rate, cents], fm [rate, hz, endHz], filter [type, f, Q], fpath, dest */
  tone(type, f, t, dur, vol, o = {}) {
    const os = this.osc(type, f, t, t + dur + 0.02), g = this.gain(0);
    if (o.path) { os.frequency.setValueAtTime(fcap(f * this.p), t); this.path(os.frequency, t, o.path, this.p, o.lin); }
    if (o.vib) this.lfo(o.vib[0], o.vib[1], os.detune, t, t + dur);
    if (o.fm) {
      const lg = this.lfo(o.fm[0], o.fm[1] * this.p, os.frequency, t, t + dur);
      if (o.fm[2] != null) {
        lg.gain.setValueAtTime(o.fm[1] * this.p, t);
        lg.gain.exponentialRampToValueAtTime(Math.max(0.01, o.fm[2] * this.p), t + dur);
      }
    }
    let head = os;
    if (o.filter) {
      const [ft, ff, fq] = o.filter, bf = this.filt(ft, ff * this.p, fq ?? 1);
      if (o.fpath) { bf.frequency.setValueAtTime(fcap(ff * this.p), t); this.path(bf.frequency, t, o.fpath, this.p); }
      os.connect(bf); head = bf;
    }
    head.connect(g);
    this.env(g, t, dur, vol, o);
    g.connect(o.dest || this.in);
    return { os, g };
  }
  /** Filtered noise burst. o: kind, type, f, Q, path, lin, a, sus, r, rate, dest */
  burst(t, dur, vol, o = {}) {
    const src = this.noise(o.kind || 'white', t, t + dur + 0.02, o.rate || 1);
    const f = o.f || 1000, bf = this.filt(o.type || 'bandpass', f * this.p, o.Q ?? 1), g = this.gain(0);
    if (o.path) { bf.frequency.setValueAtTime(fcap(f * this.p), t); this.path(bf.frequency, t, o.path, this.p, o.lin); }
    src.connect(bf); bf.connect(g);
    this.env(g, t, dur, vol, o);
    g.connect(o.dest || this.in);
    return { src, bf, g };
  }
  /** Cartoon "voice": saw through two formant bandpasses morphing between vowels. */
  formant(t, dur, f0a, f0b, va, vb, vol, o = {}) {
    const os = this.osc('sawtooth', f0a, t, t + dur + 0.03), g = this.gain(0), A = VOW[va], B = VOW[vb];
    os.frequency.setValueAtTime(fcap(f0a * this.p), t);
    os.frequency.exponentialRampToValueAtTime(fcap(f0b * this.p), t + dur);
    if (o.vib) this.lfo(o.vib[0], o.vib[1], os.detune, t, t + dur);
    for (let k = 0; k < 2; k++) {
      const bp = this.filt('bandpass', A[k], k ? 9 : 6);
      bp.frequency.setValueAtTime(A[k], t);
      bp.frequency.linearRampToValueAtTime(B[k], t + dur);
      os.connect(bp); bp.connect(g);
    }
    this.env(g, t, dur, vol, { a: o.a ?? 0.03, sus: true, r: o.r ?? 0.06 });
    g.connect(o.dest || this.in);
  }
  /** Quick fade + stop (voice stealing). */
  kill(now) {
    try {
      this.out.gain.cancelScheduledValues(now);
      this.out.gain.setValueAtTime(this.out.gain.value, now);
      this.out.gain.linearRampToValueAtTime(0, now + 0.04);
    } catch (e) { /* ignore */ }
    for (const s of this.srcs) { try { s.stop(now + 0.05); } catch (e) { /* ignore */ } }
    this.end = now + 0.06;
  }
  dispose() { disconnectAll(this.nodes); this.nodes.length = 0; this.srcs.length = 0; }
}

// --- shared recipe helpers -------------------------------------------------
function creakOn(v, t, dur, vol, f0) {
  v.tone('sawtooth', f0, t, dur, vol, { a: dur * 0.25, sus: true, r: dur * 0.3, path: [[dur * 0.5, f0 * rnd(1.4, 1.9)], [dur, f0 * rnd(0.9, 1.2)]], filter: ['bandpass', rnd(650, 1100), 7] });
  v.tone('square', f0 * 0.5, t, dur * 0.8, vol * 0.4, { a: dur * 0.2, sus: true, r: dur * 0.3, path: [[dur * 0.8, f0 * 0.8]], filter: ['bandpass', rnd(1500, 2200), 9] });
}
function ding(v, t, f, d, vol) { v.tone('triangle', f, t, d, vol); v.tone('sine', f * 2.01, t, d * 0.5, vol * 0.3); }
function bellAt(v, t, f, vol, len = 1) {
  [[1, 1, 2.4], [2.01, 0.5, 1.6], [2.76, 0.35, 1.0], [4.07, 0.2, 0.6]].forEach(([r, a, d]) => v.tone('sine', f * r, t, d * len, vol * a, { a: 0.002 }));
}
function brassy(v, t, m, d, vol, o = {}) {
  const f = mtof(m), x = { a: 0.025, sus: true, r: 0.09, filter: ['lowpass', Math.min(f * 5, 5000), 1.4], ...o };
  v.tone('sawtooth', f, t, d, vol, x);
  v.tone('sawtooth', f * 1.006, t, d, vol * 0.7, x);
  v.tone('square', f * 0.5, t, d, vol * 0.4, x);
}
function droplets(v, t, n, span, vol) {
  for (let i = 0; i < n; i++) { const f = rnd(700, 1500); v.tone('sine', f, t + rnd(0, span), 0.06, vol, { path: [[0.05, f * rnd(1.6, 2.4)]] }); }
}

// Per-sound reverb send (default 0.1) and sounds routed to the UI bus.
const REV = { funWhaleSong: 0.5, funStar: 0.25, chestOpen: 0.35, magic: 0.4, achievement: 0.35, bell: 0.35, ghost: 0.45, whale: 0.45, thunder: 0.25, hornBoss: 0.3, levelUp: 0.2, questComplete: 0.2, wave: 0.2, cheer: 0.15, dolphin: 0.3 };
const UI_SFX = new Set(['click', 'open', 'close', 'error', 'buy', 'sell', 'levelUp', 'questComplete', 'achievement', 'unlock', 'photo']);

// ---------------------------------------------------------------------------
// SFX recipes: (voice, startTime)
// ---------------------------------------------------------------------------
const SFX = {
  // --- ship & combat ---------------------------------------------------------
  cannon(v, t) {
    v.tone('sine', 120, t, 0.55, 1.0, { a: 0.004, path: [[0.3, 36]] });
    v.tone('triangle', 65, t, 0.45, 0.5, { path: [[0.4, 30]] });
    v.burst(t, 0.07, 0.6, { type: 'highpass', f: 1400, Q: 0.5 });
    v.burst(t, 0.7, 0.9, { kind: 'pink', type: 'lowpass', f: 3500, Q: 0.7, path: [[0.5, 220]] });
    v.burst(t + 0.04, 1.9, 0.8, { kind: 'brown', type: 'lowpass', f: 240, Q: 0.7, a: 0.08 });
  },
  chainShot(v, t) {
    const trem = v.gain(0.6);
    trem.connect(v.in);
    v.lfo(19, 0.4, trem.gain, t, t + 1.1);
    v.burst(t, 1.1, 1.4, { type: 'bandpass', f: 1500, Q: 2, path: [[1.1, 450]], a: 0.05, dest: trem });
    v.tone('sawtooth', 120, t, 1.1, 0.45, { path: [[1.1, 70]], filter: ['lowpass', 700, 3], dest: trem });
    v.burst(t, 0.06, 0.5, { type: 'highpass', f: 1200 });
  },
  colorShot(v, t) {
    v.tone('sine', 340, t, 0.1, 0.6, { path: [[0.09, 130]] });
    v.burst(t, 0.03, 0.4, { type: 'highpass', f: 1200 });
    const s = t + 0.12;
    v.burst(s, 0.3, 0.7, { kind: 'pink', type: 'bandpass', f: 1300, Q: 3, path: [[0.25, 350]] });
    v.tone('sawtooth', 200, s, 0.16, 0.15, { path: [[0.15, 80]], filter: ['lowpass', 800, 6] });
    droplets(v, s + 0.05, 3, 0.2, 0.08);
  },
  hornBoss(v, t) { // dramatic "dun-dun-DUNNN" with a goofy wah on the last note
    brassy(v, t, 43, 0.26, 0.3);
    brassy(v, t + 0.32, 43, 0.26, 0.3);
    brassy(v, t + 0.64, 39, 1.5, 0.34, { r: 0.4, vib: [5, 25], fpath: [[0.3, 1800], [0.6, 380], [0.9, 1500], [1.5, 300]] });
    v.burst(t, 0.3, 0.2, { kind: 'brown', type: 'lowpass', f: 200 });
  },
  sword(v, t) {
    v.burst(t, 0.22, 2.0, { type: 'bandpass', f: 500, Q: 2.5, path: [[0.1, 3200], [0.22, 1200]], a: 0.07 });
    v.tone('sine', 3400, t + 0.07, 0.3, 0.15);
    v.tone('sine', 5100, t + 0.07, 0.2, 0.08);
  },
  hit(v, t) { // cartoon bonk
    v.tone('sine', 520, t, 0.16, 0.7, { path: [[0.1, 170]] });
    v.tone('triangle', 260, t, 0.08, 0.3);
    v.burst(t, 0.03, 0.4, { type: 'bandpass', f: 1800, Q: 1 });
  },
  poof(v, t) { // defeat puff + slide whistle
    v.burst(t, 0.35, 0.7, { kind: 'pink', type: 'lowpass', f: 2200, Q: 0.7, path: [[0.3, 400]], a: 0.02 });
    v.tone('sine', 1700, t + 0.12, 0.85, 0.25, { sus: true, a: 0.04, r: 0.1, path: [[0.85, 280]], vib: [7, 25] });
  },
  creak(v, t) {
    creakOn(v, t, rnd(0.5, 0.9), 1.5, rnd(28, 55));
    if (Math.random() < 0.5) creakOn(v, t + rnd(0.5, 0.8), rnd(0.25, 0.4), 0.9, rnd(40, 70));
  },
  rope(v, t) {
    v.tone('triangle', 520, t, 0.45, 0.45, { sus: true, a: 0.08, r: 0.1, path: [[0.2, 780], [0.45, 690]], vib: [14, 40], filter: ['bandpass', 1200, 2] });
    v.burst(t, 0.45, 0.15, { type: 'bandpass', f: 1500, Q: 3, a: 0.1 });
  },
  sailUnfurl(v, t) {
    let tt = t;
    for (let i = 0; i < 6; i++) { v.burst(tt, 0.12, 1.4 * (1 - i * 0.1), { kind: 'pink', type: 'lowpass', f: rnd(900, 1600), Q: 1.2, a: 0.015 }); tt += 0.1 - i * 0.008; }
    v.burst(t, 0.7, 0.6, { type: 'bandpass', f: 500, path: [[0.6, 1500]], a: 0.25 });
  },
  anchor(v, t) {
    for (let i = 0; i < 16; i++) {
      const tt = t + i * rnd(0.045, 0.07);
      v.burst(tt, 0.05, rnd(0.6, 1), { type: 'bandpass', f: rnd(3000, 5500), Q: 4 });
      if (i % 3 === 0) v.tone('square', rnd(1800, 3200), tt, 0.04, 0.04, { filter: ['highpass', 1500, 1] });
    }
    SFX.splash(v, t + 1.05);
  },
  bell(v, t) { // ship bell: ding-ding
    for (const k of [0, 0.45]) { bellAt(v, t + k, 740, 0.3); v.burst(t + k, 0.01, 0.2, { type: 'highpass', f: 2000 }); }
  },
  // --- water -------------------------------------------------------------------
  splash(v, t) {
    v.burst(t, 0.55, 1.9, { kind: 'pink', type: 'bandpass', f: 1800, Q: 0.8, path: [[0.5, 500]], a: 0.01 });
    v.burst(t, 0.25, 0.7, { type: 'highpass', f: 3000, Q: 0.5 });
    droplets(v, t + 0.08, 4, 0.35, 0.2);
  },
  bigSplash(v, t) {
    v.tone('sine', 90, t, 0.4, 0.8, { path: [[0.35, 35]] });
    v.burst(t, 1.3, 0.9, { kind: 'pink', type: 'lowpass', f: 5000, Q: 0.6, path: [[1.2, 350]], a: 0.02 });
    v.burst(t + 0.02, 0.8, 0.45, { type: 'bandpass', f: 2500, Q: 0.6, path: [[0.7, 900]] });
    droplets(v, t + 0.15, 8, 0.8, 0.1);
  },
  swim(v, t) {
    v.burst(t, 0.35, 1.5, { kind: 'pink', type: 'bandpass', f: 900, Q: 1.2, path: [[0.3, 400]], a: 0.08 });
    v.tone('sine', 350, t + 0.12, 0.08, 0.3, { path: [[0.07, 900]] });
  },
  bubble(v, t) {
    const n = 1 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) { const f = rnd(250, 500); v.tone('sine', f, t + i * rnd(0.05, 0.12), 0.09, 0.35, { path: [[0.08, f * 3]] }); }
  },
  dive(v, t) {
    v.burst(t, 0.3, 0.7, { type: 'bandpass', f: 2000, path: [[0.3, 500]], a: 0.1 });
    SFX.splash(v, t + 0.25);
    for (let i = 0; i < 6; i++) { const f = 600 - i * 60; v.tone('sine', f, t + 0.45 + i * 0.08, 0.08, 0.3, { path: [[0.07, f * 2.5]] }); }
  },
  wave(v, t) { // single wave crashing on the beach
    v.burst(t, 3.0, 0.6, { kind: 'pink', type: 'lowpass', f: 400, Q: 0.6, a: 0.8, path: [[0.8, 3200], [3.0, 700]] });
    v.burst(t + 0.7, 2.2, 0.25, { type: 'highpass', f: 3000, a: 0.15 });
    v.burst(t + 0.7, 0.6, 0.4, { kind: 'brown', type: 'lowpass', f: 150 });
  },
  gust(v, t) {
    v.burst(t, 1.8, 1.7, { kind: 'pink', type: 'bandpass', f: 300, Q: 1.2, a: 0.5, path: [[0.6, 1200], [1.8, 400]] });
    v.tone('sine', 900, t, 1.6, 0.06, { sus: true, a: 0.6, r: 0.8, path: [[0.7, 1300], [1.6, 800]] });
  },
  // --- weather -----------------------------------------------------------------
  thunder(v, t) { // rolling, randomized rumble with a soft initial crack
    const d = rnd(0, 0.25);
    v.burst(t + d, 0.25, 0.5, { type: 'highpass', f: 1200, Q: 0.6 });
    const src = v.noise('brown', t, t + 8), lp = v.filt('lowpass', rnd(160, 280), 0.9), g = v.gain(0);
    let tt = t + d;
    const n = 3 + ((Math.random() * 4) | 0);
    g.gain.setValueAtTime(0, t);
    for (let i = 0; i < n; i++) {
      g.gain.linearRampToValueAtTime(rnd(0.6, 1) * (1 - (i / n) * 0.6), tt + rnd(0.08, 0.3));
      tt += rnd(0.4, 1.1);
      g.gain.linearRampToValueAtTime(rnd(0.2, 0.4), tt);
    }
    g.gain.linearRampToValueAtTime(0, Math.min(t + 7.9, tt + rnd(1.5, 2.5)));
    lp.frequency.setValueAtTime(lp.frequency.value, t);
    lp.frequency.exponentialRampToValueAtTime(90, t + 7);
    src.connect(lp); lp.connect(g); g.connect(v.in);
  },
  lightningCrack(v, t) {
    for (let i = 0; i < 4; i++) v.burst(t + i * rnd(0.02, 0.05), 0.12, 0.8 * (1 - i * 0.2), { type: 'highpass', f: 900 + i * 300, Q: 0.7 });
    v.burst(t, 0.8, 0.4, { type: 'bandpass', f: 2000, Q: 0.5, path: [[0.8, 500]] });
    v.tone('sine', 90, t, 0.3, 0.6, { path: [[0.25, 40]] });
  },
  // --- treasure ----------------------------------------------------------------
  coin(v, t) {
    v.tone('triangle', 1318.5, t, 0.08, 0.35);
    v.tone('triangle', 1975.5, t + 0.07, 0.45, 0.35);
    v.tone('sine', 3951, t + 0.07, 0.25, 0.08);
  },
  coins(v, t) {
    const fs = [1568, 1760, 1976, 2093, 2349, 2637, 3136];
    for (let i = 0; i < 14; i++) ding(v, t + Math.pow(Math.random(), 1.3) * 0.9, pick(fs), 0.18, rnd(0.16, 0.34));
    v.burst(t, 0.9, 0.15, { type: 'highpass', f: 7000, a: 0.05 });
  },
  chestOpen(v, t) {
    creakOn(v, t, 0.55, 0.45, 35);
    [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => {
      const f = 1046.5 * Math.pow(2, s / 12), tt = t + 0.45 + i * 0.07;
      v.tone('sine', f, tt, 0.9, 0.16);
      v.tone('triangle', f * 2, tt, 0.3, 0.04);
    });
    v.burst(t + 0.45, 1.2, 0.12, { type: 'highpass', f: 6000, a: 0.3 });
  },
  dig(v, t) {
    v.burst(t, 0.14, 1.2, { type: 'bandpass', f: 2200, Q: 1.2, path: [[0.12, 1200]], a: 0.01 });
    v.burst(t + 0.02, 0.18, 1.4, { kind: 'brown', type: 'lowpass', f: 600, Q: 0.8 });
    v.burst(t + 0.05, 0.25, 0.6, { kind: 'crackle', type: 'bandpass', f: 3000, Q: 0.7 });
  },
  magic(v, t) {
    const ms = [84, 86, 88, 91, 93, 96, 98, 100, 103];
    for (let i = 0; i < 9; i++) v.tone(i % 2 ? 'sine' : 'triangle', mtof(pick(ms)), t + rnd(0, 0.7), 0.35, 0.24);
    v.burst(t, 0.8, 0.22, { type: 'highpass', f: 5000, a: 0.3 });
    v.tone('sine', 600, t, 0.6, 0.12, { path: [[0.6, 2400]] });
  },
  unlock(v, t) {
    v.burst(t, 0.02, 0.5, { type: 'bandpass', f: 3000, Q: 3 });
    v.burst(t + 0.08, 0.025, 0.5, { type: 'bandpass', f: 2200, Q: 3 });
    v.tone('triangle', mtof(79), t + 0.15, 0.3, 0.25);
    v.tone('triangle', mtof(84), t + 0.25, 0.5, 0.25);
  },
  // --- movement ----------------------------------------------------------------
  footSand(v, t) {
    v.burst(t, 0.1, 0.9, { kind: 'pink', type: 'lowpass', f: rnd(900, 1300), Q: 0.6, a: 0.02 });
    v.burst(t, 0.09, 0.4, { kind: 'crackle', type: 'highpass', f: 2500, a: 0.015 });
  },
  footWood(v, t) {
    const f = rnd(170, 210);
    v.tone('sine', f, t, 0.08, 0.5, { path: [[0.06, f * 0.6]] });
    v.burst(t, 0.05, 0.3, { type: 'bandpass', f: 900, Q: 2 });
    v.tone('triangle', f * 2.2, t, 0.04, 0.08);
  },
  footGrass(v, t) {
    v.burst(t, 0.12, 0.7, { type: 'highpass', f: rnd(1900, 2500), a: 0.03, Q: 0.5 });
    v.burst(t + 0.02, 0.08, 0.3, { kind: 'crackle', type: 'bandpass', f: 5000, Q: 1 });
  },
  footStone(v, t) {
    v.burst(t, 0.035, 0.7, { type: 'bandpass', f: rnd(2300, 2900), Q: 2.5 });
    v.tone('sine', 320, t, 0.05, 0.4, { path: [[0.04, 240]] });
  },
  footSnow(v, t) {
    v.burst(t, 0.16, 2.6, { kind: 'crackle', type: 'bandpass', f: rnd(1600, 2000), Q: 0.8, a: 0.04 });
    v.burst(t, 0.14, 0.4, { kind: 'pink', type: 'lowpass', f: 2500, a: 0.04 });
  },
  jump(v, t) {
    v.tone('sine', 220, t, 0.28, 0.4, { path: [[0.18, 700]], vib: [30, 60] });
    v.tone('square', 220, t, 0.18, 0.05, { path: [[0.18, 700]], filter: ['lowpass', 1500, 1] });
    v.burst(t, 0.25, 0.25, { type: 'bandpass', f: 600, Q: 1.5, path: [[0.2, 2200]], a: 0.05 });
  },
  land(v, t) {
    v.tone('sine', 140, t, 0.15, 0.5, { path: [[0.12, 55]] });
    v.burst(t, 0.12, 0.35, { kind: 'pink', type: 'lowpass', f: 900 });
  },
  ladder(v, t) {
    const f = rnd(200, 240);
    v.tone('sine', f, t, 0.07, 0.45, { path: [[0.06, f * 0.6]] });
    v.burst(t, 0.04, 0.25, { type: 'bandpass', f: 1100, Q: 2 });
    if (Math.random() < 0.5) creakOn(v, t + 0.05, 0.22, 0.15, 60);
  },
  door(v, t) {
    creakOn(v, t, 0.5, 0.35, 40);
    v.tone('sine', 95, t + 0.55, 0.25, 0.7, { path: [[0.2, 60]] });
    v.burst(t + 0.55, 0.12, 0.4, { kind: 'pink', type: 'lowpass', f: 700 });
  },
  trap(v, t) { // cartoon spring "boing"
    v.burst(t, 0.03, 0.4, { type: 'highpass', f: 1500 });
    v.tone('sine', 260, t, 0.8, 0.45, { fm: [16, 90, 4], path: [[0.8, 330]] });
    v.tone('triangle', 520, t, 0.3, 0.12, { fm: [16, 180, 5] });
  },
  rockRoll(v, t) { // ~2 s rolling rumble with random bumps
    const src = v.noise('brown', t, t + 2.3), lp = v.filt('lowpass', 220, 0.8), g = v.gain(0), cv = new Float32Array(48);
    for (let i = 0; i < cv.length; i++) { const x = i / (cv.length - 1); cv[i] = Math.min(1, x * 6) * Math.min(1, (1 - x) * 3) * rnd(0.5, 1); }
    g.gain.setValueCurveAtTime(cv, t, 2.2);
    src.connect(lp); lp.connect(g); g.connect(v.in);
    for (let i = 0; i < 6; i++) v.tone('sine', rnd(80, 130), t + rnd(0.1, 1.9), 0.12, 0.35, { path: [[0.1, 50]] });
    v.burst(t, 2.2, 0.15, { kind: 'crackle', type: 'lowpass', f: 1500, a: 0.3 });
  },
  eat(v, t) {
    for (let i = 0; i < 3; i++) {
      v.burst(t + i * 0.15, 0.08, 0.5, { kind: 'crackle', type: 'bandpass', f: rnd(1200, 2200), Q: 1 });
      v.burst(t + i * 0.15, 0.06, 0.3, { kind: 'pink', type: 'lowpass', f: 900 });
    }
    v.tone('sine', 320, t + 0.5, 0.12, 0.4, { path: [[0.1, 160]] });
  },
  // --- creatures ---------------------------------------------------------------
  parrot(v, t) {
    for (const k of [0, 0.22]) v.tone('sawtooth', 820, t + k, 0.18, 1.3, { a: 0.01, path: [[0.05, 1350], [0.18, 950]], fm: [38, 120], filter: ['bandpass', 2000, 2.5] });
  },
  parrotTalk(v, t) {
    let tt = t;
    const n = 5 + ((Math.random() * 4) | 0);
    for (let i = 0; i < n; i++) {
      const f = rnd(650, 1500), d = i === n - 1 ? 0.16 : rnd(0.05, 0.12);
      v.tone('square', f, tt, d, 0.7, { a: 0.008, path: [[d, i === n - 1 ? f * 1.5 : f * rnd(0.8, 1.3)]], filter: ['bandpass', rnd(1200, 2600), 3] });
      tt += d + rnd(0.02, 0.07);
    }
  },
  seagull(v, t) {
    const n = 2 + ((Math.random() * 2) | 0);
    for (let k = 0; k < n; k++) {
      const tt = t + k * rnd(0.22, 0.3);
      v.tone('triangle', 1750, tt, 0.24, 0.45, { a: 0.02, path: [[0.06, 2100], [0.24, 1250]], vib: [22, 70], filter: ['bandpass', 2200, 1.5] });
      v.tone('sine', 3500, tt, 0.18, 0.04, { path: [[0.06, 4200], [0.18, 2500]] });
    }
  },
  whale(v, t) { // deep, friendly "wooOOoo"
    v.tone('sine', 110, t, 2.6, 0.3, { sus: true, a: 0.4, r: 0.6, path: [[0.8, 210], [1.8, 170], [2.6, 120]], vib: [4, 20] });
    v.tone('triangle', 220, t, 2.6, 0.12, { sus: true, a: 0.4, r: 0.6, path: [[0.8, 420], [1.8, 340], [2.6, 240]], filter: ['lowpass', 900, 1] });
  },
  dolphin(v, t) {
    for (let i = 0; i < 10; i++) v.burst(t + i * 0.025, 0.006, 0.5, { type: 'bandpass', f: 4500, Q: 3 });
    v.tone('sine', 2600, t + 0.3, 0.55, 0.22, { sus: true, a: 0.03, r: 0.08, path: [[0.15, 4200], [0.35, 3200], [0.55, 4600]], vib: [12, 80] });
  },
  monkey(v, t) { // ooh-ooh-aah
    v.formant(t, 0.2, 380, 520, 'u', 'o', 0.6);
    v.formant(t + 0.25, 0.2, 420, 560, 'u', 'o', 0.6);
    v.formant(t + 0.52, 0.45, 520, 820, 'o', 'a', 0.55, { vib: [9, 40] });
  },
  penguin(v, t) {
    for (const [k, f] of [[0, 340], [0.28, 390]]) {
      v.tone('sawtooth', f, t + k, 0.2, 1.8, { path: [[0.08, f * 1.25], [0.2, f * 1.05]], filter: ['bandpass', 1100, 4] });
    }
  },
  crab(v, t) {
    for (let i = 0; i < 6; i++) {
      const tt = t + Math.floor(i / 2) * 0.16 + (i % 2) * 0.045;
      v.burst(tt, 0.015, 2.5, { type: 'bandpass', f: rnd(2500, 3500), Q: 1.5 });
      v.tone('square', rnd(1400, 1800), tt, 0.025, 0.5, { filter: ['bandpass', 2500, 3] });
    }
  },
  octopus(v, t) {
    for (let i = 0; i < 5; i++) { const f = rnd(160, 300); v.tone('sine', f, t + i * rnd(0.09, 0.14), 0.1, 0.4, { path: [[0.09, f * 2.5]] }); }
    v.formant(t, 0.4, 150, 110, 'u', 'o', 1.0, { vib: [12, 60] });
  },
  ghost(v, t) { // silly "wooOOooo", more funny than scary
    v.tone('sine', 330, t, 1.6, 0.28, { sus: true, a: 0.3, r: 0.4, path: [[0.5, 520], [1.0, 470], [1.6, 300]], vib: [6, 45] });
    v.tone('triangle', 660, t, 1.6, 0.07, { sus: true, a: 0.3, r: 0.4, path: [[0.5, 1040], [1.0, 940], [1.6, 600]], filter: ['lowpass', 1200, 1] });
    v.burst(t, 1.5, 0.08, { kind: 'pink', type: 'bandpass', f: 800, Q: 2, a: 0.4 });
  },
  fishBite(v, t) {
    v.tone('sine', 700, t, 0.1, 0.5, { path: [[0.08, 220]] });
    v.burst(t, 0.12, 0.3, { type: 'bandpass', f: 1200, Q: 1.5 });
    v.tone('sine', 300, t + 0.15, 0.12, 0.3, { path: [[0.1, 520]] });
    v.tone('sine', 300, t + 0.3, 0.1, 0.2, { path: [[0.1, 480]] });
  },
  reel(v, t) {
    let tt = t;
    for (let i = 0; i < 20; i++) { v.burst(tt, 0.018, 2.0, { type: 'bandpass', f: 3800, Q: 1.5 }); tt += 0.07 - i * 0.002; }
    v.tone('sawtooth', 90, t, 1.0, 0.15, { path: [[1, 140]], filter: ['bandpass', 900, 3] });
  },
  fishCatch(v, t) {
    SFX.splash(v, t);
    [72, 76, 79, 84].forEach((m, i) => ding(v, t + 0.2 + i * 0.08, mtof(m), i === 3 ? 0.6 : 0.2, 0.3));
  },
  // --- celebration -------------------------------------------------------------
  cheer(v, t) { // small crowd "hoo-ray!"
    for (let i = 0; i < 7; i++) { const f = rnd(170, 380); v.formant(t + rnd(0, 0.15), rnd(0.9, 1.3), f, f * rnd(1.3, 1.6), 'u', 'e', 0.25, { vib: [rnd(5, 7), 30] }); }
    v.burst(t, 1.4, 0.25, { kind: 'pink', type: 'bandpass', f: 1000, Q: 0.8, a: 0.15 });
    for (let i = 0; i < 10; i++) v.burst(t + rnd(0.1, 1.3), 0.02, 0.25, { type: 'bandpass', f: 1500, Q: 1.2 });
  },
  confetti(v, t) {
    v.burst(t, 0.04, 0.8, { type: 'highpass', f: 1000, Q: 0.7 });
    v.tone('sine', 420, t, 0.09, 0.45, { path: [[0.08, 160]] });
    for (let i = 0; i < 6; i++) v.tone('triangle', rnd(2000, 4000), t + 0.08 + i * rnd(0.04, 0.1), 0.15, 0.1);
    v.burst(t + 0.05, 0.6, 0.15, { kind: 'crackle', type: 'highpass', f: 4000, a: 0.05 });
  },
  levelUp(v, t) {
    [72, 76, 79].forEach((m, i) => brassy(v, t + i * 0.09, m, 0.1, 0.12));
    brassy(v, t + 0.27, 84, 0.65, 0.14, { vib: [6, 15] });
    [96, 100, 103].forEach((m, i) => ding(v, t + 0.3 + i * 0.06, mtof(m), 0.6, 0.06));
  },
  questComplete(v, t) {
    [[0, 67, 0.12], [0.12, 72, 0.12], [0.24, 76, 0.12], [0.36, 79, 0.24], [0.62, 76, 0.1], [0.74, 79, 0.6]].forEach(([dt, m, d]) => brassy(v, t + dt, m, d, 0.11));
    [[0, 48, 0.3], [0.36, 55, 0.25], [0.74, 48, 0.6]].forEach(([dt, m, d]) => v.tone('triangle', mtof(m), t + dt, d, 0.3, { sus: true, r: 0.1 }));
    bellAt(v, t + 0.74, mtof(91), 0.1);
  },
  achievement(v, t) {
    [84, 86, 88, 91, 93, 96, 98, 100].forEach((m, i) => ding(v, t + i * 0.05, mtof(m), 0.4, 0.15));
    [84, 88, 91].forEach((m) => bellAt(v, t + 0.42, mtof(m), 0.12, 0.7));
    v.burst(t, 1.0, 0.1, { type: 'highpass', f: 6000, a: 0.3 });
  },
  // --- UI ------------------------------------------------------------------------
  click(v, t) {
    v.tone('sine', 1500, t, 0.03, 0.4, { path: [[0.03, 1100]] });
    v.burst(t, 0.01, 0.15, { type: 'highpass', f: 3000 });
  },
  open(v, t) {
    v.tone('sine', 420, t, 0.14, 0.3, { path: [[0.12, 840]] });
    v.tone('triangle', 630, t + 0.04, 0.12, 0.12, { path: [[0.1, 1260]] });
    v.burst(t, 0.12, 0.08, { f: 1500, path: [[0.12, 3000]], a: 0.04 });
  },
  close(v, t) {
    v.tone('sine', 840, t, 0.14, 0.3, { path: [[0.12, 420]] });
    v.tone('triangle', 1260, t + 0.04, 0.12, 0.12, { path: [[0.1, 630]] });
    v.burst(t, 0.12, 0.08, { f: 3000, path: [[0.12, 1500]], a: 0.04 });
  },
  error(v, t) { // soft buzz
    for (const k of [0, 0.15]) {
      v.tone('square', 155, t + k, 0.12, 0.15, { sus: true, a: 0.01, r: 0.03, filter: ['lowpass', 700, 1] });
      v.tone('square', 163, t + k, 0.12, 0.12, { sus: true, a: 0.01, r: 0.03, filter: ['lowpass', 700, 1] });
    }
  },
  buy(v, t) { // ka-ching
    v.burst(t, 0.03, 0.4, { type: 'bandpass', f: 3000, Q: 2 });
    v.tone('sine', 300, t, 0.05, 0.3, { path: [[0.05, 180]] });
    ding(v, t + 0.06, 2093, 0.6, 0.22);
    ding(v, t + 0.06, 2637, 0.6, 0.18);
    for (let i = 0; i < 4; i++) ding(v, t + 0.15 + i * rnd(0.04, 0.08), rnd(1800, 3000), 0.15, 0.07);
  },
  sell(v, t) {
    [2637, 2093, 1760].forEach((f, i) => ding(v, t + i * 0.06, f, 0.25, 0.32));
    v.tone('sine', 500, t + 0.2, 0.08, 0.25, { path: [[0.07, 250]] });
  },
  photo(v, t) {
    v.burst(t, 0.02, 1.5, { type: 'highpass', f: 2000 });
    v.burst(t + 0.07, 0.025, 1.3, { type: 'bandpass', f: 2500, Q: 2 });
    v.tone('square', 1100, t + 0.1, 0.18, 0.04, { path: [[0.18, 1400]], filter: ['lowpass', 2000, 1] });
  },
  // --- private ambience events -------------------------------------------------
  _laugh(v, t) {
    const f = rnd(200, 330);
    for (let i = 0; i < 4; i++) v.formant(t + i * 0.13, 0.09, f * (1 - i * 0.04), f * (0.97 - i * 0.04), 'a', 'a', 0.6, { a: 0.01, r: 0.03 });
  },
  _chatter(v, t) {
    let tt = t;
    const f = rnd(150, 300), vs = Object.keys(VOW), n = 3 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) { const d = rnd(0.08, 0.14); v.formant(tt, d, f * rnd(0.9, 1.15), f * rnd(0.9, 1.15), pick(vs), pick(vs), 0.5, { a: 0.015, r: 0.03 }); tt += d + rnd(0.02, 0.06); }
  },
  _bird(v, t) {
    const k = Math.random();
    if (k < 0.4) for (let i = 0; i < 3; i++) v.tone('sine', 3000, t + i * 0.1, 0.07, 0.15, { path: [[0.03, 4200], [0.07, 2800]] });
    else if (k < 0.7) v.tone('sine', 3400, t, 0.4, 0.12, { fm: [28, 500] });
    else { v.tone('sine', 2500, t, 0.18, 0.14, { path: [[0.18, 2900]] }); v.tone('sine', 2100, t + 0.24, 0.22, 0.14, { path: [[0.22, 1800]] }); }
  },
  _pop(v, t) {
    v.burst(t, 0.02, 2.0, { type: 'bandpass', f: rnd(1500, 4000), Q: 1 });
  },
  _slap(v, t) { // a wave slapping the bow, then a little spray
    v.burst(t, 0.35, 0.9, { kind: 'brown', type: 'lowpass', f: 500, a: 0.02, path: [[0.3, 180]] });
    v.burst(t + 0.05, 0.5, 0.22, { type: 'highpass', f: 2500, a: 0.06 });
  },
  _owl(v, t) { // hoo… hoo-hoo
    for (const [d, len] of [[0, 0.32], [0.55, 0.16], [0.75, 0.34]]) v.tone('sine', 400, t + d, len, 0.22, { a: 0.05, r: 0.12, path: [[len * 0.4, 430], [len, 360]] });
  },
  _frog(v, t) { // a throaty croak or two
    const n = Math.random() < 0.5 ? 1 : 2;
    for (let i = 0; i < n; i++) v.tone('square', 140, t + i * 0.32, 0.22, 0.12, { fm: [38, 60], a: 0.02, r: 0.06, path: [[0.2, 115]] });
  },
  _flap(v, t) { // slack canvas snapping in the wind
    for (let i = 0; i < 3; i++) v.burst(t + i * rnd(0.07, 0.12), 0.07, 0.7, { kind: 'pink', type: 'bandpass', f: rnd(600, 1100), Q: 0.8, a: 0.005 });
  },
  // --- regions pack B ------------------------------------------------------------
  boing(v, t) { // jelly trampoline / hay bounce: springy wobble
    v.tone('sine', 140, t, 0.5, 0.55, { path: [[0.12, 520], [0.5, 380]], vib: [18, 90] });
    v.tone('triangle', 280, t + 0.01, 0.35, 0.18, { path: [[0.12, 1040], [0.35, 700]], vib: [18, 90] });
    v.burst(t, 0.05, 0.12, { type: 'lowpass', f: 600 });
  },
  dinoHonk(v, t) { // friendly long-neck "hoooonk" (low, soft, a bit silly)
    const f = rnd(90, 120);
    v.formant(t, 0.55, f, f * 1.25, 'o', 'u', 0.9, { a: 0.06, r: 0.15, vib: [5, 25] });
    v.formant(t + 0.5, 0.35, f * 1.2, f * 0.85, 'u', 'o', 0.6, { a: 0.03, r: 0.12 });
  },
  baa(v, t) { // sheep / goat bleat
    const f = rnd(330, 420);
    v.formant(t, 0.42, f, f * 0.92, 'e', 'a', 0.55, { a: 0.03, r: 0.1, vib: [11, 70] });
  },
  // --- town life & sea traffic (appended) ---------------------------------------
  tuneLute(v, t) { // a few plucked tar notes in a Persian-ish mode
    const sc = [62, 63, 66, 67, 69, 70, 72, 74]; let tt = t; let i = (Math.random() * 4) | 0;
    for (let k = 0; k < 5; k++) { i = Math.max(0, Math.min(sc.length - 1, i + pick([-1, 1, 1, 2, -2]))); const f = mtof(sc[i]); const d = pick([0.16, 0.16, 0.32]); v.tone('triangle', f, tt, d + 0.25, 0.16, { a: 0.003 }); v.tone('sawtooth', f, tt, 0.12, 0.04, { a: 0.002, filter: ['lowpass', 2200, 1] }); tt += d; }
  },
  tuneFlute(v, t) { // breathy ney phrase
    const sc = [74, 75, 78, 79, 81, 82, 84]; let tt = t; let i = 2;
    for (let k = 0; k < 4; k++) { i = Math.max(0, Math.min(sc.length - 1, i + pick([-1, 1, 2, -2]))); const d = pick([0.3, 0.45, 0.6]); v.tone('sine', mtof(sc[i]), tt, d, 0.1, { a: 0.06, sus: true, r: 0.1, vib: [5, 18] }); v.burst(tt, d, 0.03, { type: 'bandpass', f: mtof(sc[i]) * 2, Q: 4, a: 0.05, sus: true }); tt += d * 0.92; }
  },
  drumBeat(v, t) { // daf / tombak: dum - tak tak - dum
    [[0, 'dum'], [0.22, 'tak'], [0.33, 'tak'], [0.55, 'dum'], [0.77, 'tak']].forEach(([dt, k]) => {
      if (k === 'dum') { v.tone('sine', 110, t + dt, 0.22, 0.32, { path: [[0.2, 62]] }); v.burst(t + dt, 0.06, 0.12, { kind: 'pink', type: 'lowpass', f: 600 }); }
      else { v.burst(t + dt, 0.05, 0.22, { type: 'bandpass', f: 2600, Q: 1.4 }); v.tone('triangle', 420, t + dt, 0.05, 0.08); for (let j = 0; j < 3; j++) v.burst(t + dt + j * 0.012, 0.03, 0.05, { type: 'highpass', f: 6000 }); }
    });
  },
  bark(v, t) { // friendly "woof woof"
    for (const k of [0, 0.22]) { const f = rnd(330, 420); v.formant(t + k, 0.12, f, f * 0.7, 'o', 'a', 0.5, { a: 0.005, r: 0.04 }); v.burst(t + k, 0.05, 0.12, { type: 'bandpass', f: 900, Q: 1 }); }
  },
  coo(v, t) { // pigeon "croo-coo"
    v.tone('sine', 420, t, 0.28, 0.12, { path: [[0.12, 520], [0.28, 380]], vib: [18, 40] });
    v.tone('sine', 400, t + 0.34, 0.22, 0.1, { path: [[0.22, 340]], vib: [16, 35] });
  },
  shipHorn(v, t) { // a merchant ship's friendly horn: two low toots
    for (const [k, d] of [[0, 0.35], [0.5, 0.8]]) { brassy(v, t + k, 45, d, 0.16, { r: 0.2, vib: [4, 10] }); v.tone('sine', mtof(33), t + k, d, 0.2, { sus: true, a: 0.04, r: 0.2 }); }
  },
  clap(v, t) { // a few people clapping
    for (let i = 0; i < 9; i++) v.burst(t + i * rnd(0.09, 0.13) + rnd(0, 0.03), 0.03, 0.35, { type: 'bandpass', f: rnd(1200, 2200), Q: 1.2 });
  },
  handBell(v, t) { // the night watchman's little bell
    for (const k of [0, 0.28, 0.56]) bellAt(v, t + k, 1320 + rnd(-20, 20), 0.12, 0.6);
  },
  splashSmall(v, t) {
    v.burst(t, 0.25, 0.3, { type: 'bandpass', f: 1200, Q: 0.8, path: [[0.25, 500]] });
    for (let i = 0; i < 4; i++) v.tone('sine', rnd(700, 1300), t + 0.05 + i * 0.05, 0.06, 0.06, { path: [[0.06, rnd(1500, 2200)]] });
  },
  // --- fun features (dolphin rides, paraglider, spyglass, detector, fireworks, wishes, targets, zipline) ---
  funWhistle(v, t) { // two-note "wheee-whoo" whistle to call a dolphin
    v.tone('sine', 1250, t, 0.32, 0.32, { sus: true, a: 0.03, r: 0.05, path: [[0.12, 1900], [0.3, 1850]], vib: [7, 22] });
    v.tone('sine', 1700, t + 0.38, 0.42, 0.3, { sus: true, a: 0.03, r: 0.1, path: [[0.2, 2300], [0.42, 1500]], vib: [6, 30] });
    v.burst(t, 0.8, 0.05, { type: 'bandpass', f: 2400, Q: 6, a: 0.05 });
  },
  funGlide(v, t) { // canopy pops open: whoosh + flutter
    v.burst(t, 0.55, 1.2, { kind: 'pink', type: 'bandpass', f: 400, Q: 1, path: [[0.25, 1800], [0.55, 700]], a: 0.04 });
    for (let i = 0; i < 6; i++) v.burst(t + 0.1 + i * 0.05, 0.03, 0.35, { type: 'bandpass', f: 900, Q: 2 });
    v.tone('triangle', 330, t + 0.15, 0.35, 0.15, { path: [[0.3, 660]] });
  },
  funFold(v, t) { v.burst(t, 0.3, 0.7, { kind: 'pink', type: 'bandpass', f: 1500, Q: 1, path: [[0.3, 400]], a: 0.02 }); v.tone('sine', 520, t, 0.2, 0.12, { path: [[0.2, 260]] }); },
  funSpy(v, t) { // brass tube sliding open
    v.burst(t, 0.25, 0.4, { type: 'bandpass', f: 2600, Q: 4, path: [[0.25, 1200]], a: 0.04 });
    v.tone('triangle', 1400, t + 0.22, 0.06, 0.18); v.tone('sine', 2100, t + 0.24, 0.12, 0.08);
  },
  funBeep(v, t) { v.tone('square', 1320, t, 0.06, 0.12, { filter: ['lowpass', 3200, 1], r: 0.02 }); v.tone('sine', 1320, t, 0.08, 0.2); },
  funRocket(v, t) { // rising whistle
    v.tone('sine', 700, t, 1.5, 0.16, { sus: true, a: 0.05, r: 0.2, path: [[1.5, 2600]], vib: [11, 25] });
    v.burst(t, 1.4, 0.35, { kind: 'pink', type: 'bandpass', f: 2200, Q: 1.5, a: 0.05, path: [[1.4, 3500]] });
  },
  funBang(v, t) { // round boom with a sparkly tail
    v.tone('sine', 95, t, 0.7, 0.9, { a: 0.004, path: [[0.5, 38]] });
    v.burst(t, 1.1, 1.1, { kind: 'brown', type: 'lowpass', f: 600, Q: 0.7, path: [[0.8, 150]] });
    v.burst(t, 0.06, 0.5, { type: 'highpass', f: 1500 });
    for (let i = 0; i < 12; i++) v.burst(t + 0.25 + rnd(0, 1.2), 0.015, 0.18, { type: 'bandpass', f: rnd(2500, 6000), Q: 2 });
  },
  funCrackle(v, t) {
    v.tone('sine', 110, t, 0.5, 0.6, { a: 0.004, path: [[0.4, 45]] });
    v.burst(t, 0.6, 0.6, { kind: 'brown', type: 'lowpass', f: 500 });
    for (let i = 0; i < 26; i++) v.burst(t + 0.2 + rnd(0, 1.4), 0.012, 0.3, { type: 'bandpass', f: rnd(1800, 5000), Q: 1.5 });
  },
  funMeteor(v, t) { v.tone('sine', 2600, t, 0.9, 0.06, { a: 0.2, path: [[0.9, 1600]] }); v.burst(t, 0.9, 0.06, { type: 'highpass', f: 6000, a: 0.3 }); },
  funWish(v, t) { // twinkly rising chime
    const ms = [79, 83, 86, 91, 95, 98];
    ms.forEach((m, i) => { v.tone('sine', mtof(m), t + i * 0.08, 0.6, 0.2); v.tone('triangle', mtof(m + 12), t + i * 0.08 + 0.01, 0.3, 0.05); });
    v.burst(t, 1.0, 0.12, { type: 'highpass', f: 6500, a: 0.2 });
  },
  funPop(v, t) { // balloon pop
    v.burst(t, 0.06, 2.2, { type: 'bandpass', f: 1800, Q: 0.8 });
    v.tone('sine', 900, t, 0.08, 0.3, { path: [[0.08, 250]] });
    v.burst(t + 0.04, 0.3, 0.2, { kind: 'pink', type: 'highpass', f: 2500, a: 0.01 });
  },
  funQuack(v, t) { // rubber duck squeak-quack
    v.formant(t, 0.16, 520, 640, 'a', 'e', 0.5, { a: 0.01, r: 0.04 });
    v.tone('sawtooth', 620, t, 0.16, 0.12, { path: [[0.08, 720], [0.16, 480]], filter: ['bandpass', 1400, 4] });
    v.tone('sine', 1400, t + 0.18, 0.12, 0.12, { path: [[0.12, 2000]] });
  },
  funZip(v, t) { // trolley whirr on the cable
    v.burst(t, 1.0, 0.45, { type: 'bandpass', f: 900, Q: 5, a: 0.15, path: [[1.0, 1300]] });
    v.tone('sawtooth', 160, t, 1.0, 0.06, { sus: true, a: 0.15, r: 0.2, fm: [38, 30], filter: ['lowpass', 900, 2] });
  },
  // --- fun pack 2 (balloon, horses, whales, storm hazards, pearls, campfire, sea shanty) ---
  funBurner(v, t) { // propane burner roar
    v.burst(t, 0.6, 0.55, { kind: 'brown', type: 'lowpass', f: 700, Q: 0.7, a: 0.05, sus: true, r: 0.15 });
    v.burst(t, 0.6, 0.22, { type: 'bandpass', f: 1800, Q: 0.8, a: 0.05, sus: true, r: 0.15 });
    v.tone('sawtooth', 70, t, 0.6, 0.05, { sus: true, a: 0.05, r: 0.15, filter: ['lowpass', 300, 1], fm: [23, 8] });
  },
  funStar(v, t) { // bright two-note chime
    [88, 95].forEach((m, i) => { v.tone('sine', mtof(m), t + i * 0.09, 0.7, 0.2); v.tone('triangle', mtof(m + 12), t + i * 0.09, 0.3, 0.05); });
  },
  funNeigh(v, t) { // horse whinny: a wobbly high call sliding down, then a breath
    v.formant(t, 0.9, 900, 420, 'i', 'a', 0.5, { a: 0.02, r: 0.2, vib: [11, 140] });
    v.burst(t + 0.75, 0.25, 0.25, { kind: 'pink', type: 'bandpass', f: 700, Q: 1 });
  },
  funSnort(v, t) { v.burst(t, 0.22, 0.5, { kind: 'pink', type: 'bandpass', f: 500, Q: 1.2, path: [[0.22, 300]] }); v.burst(t + 0.05, 0.1, 0.2, { type: 'highpass', f: 2500 }); },
  funHoof(v, t) { // clip-clop
    for (const k of [0, 0.11]) { v.tone('sine', 520 + rnd(-40, 40), t + k, 0.06, 0.35, { path: [[0.05, 300]] }); v.burst(t + k, 0.03, 0.25, { type: 'bandpass', f: 1600, Q: 2 }); }
  },
  funKnock(v, t) { // a show-jumping bar knocked down: wooden clatter
    for (let i = 0; i < 5; i++) { const k = i * rnd(0.07, 0.12); v.tone('triangle', rnd(300, 520), t + k, 0.08, 0.3 - i * 0.04, { path: [[0.07, 200]] }); v.burst(t + k, 0.04, 0.2, { type: 'bandpass', f: 1200, Q: 2 }); }
  },
  funWhaleSong(v, t) { // slow, eerie whale calls
    for (const [k, a, b, d] of [[0, 180, 320, 1.8], [1.6, 260, 150, 2.0], [3.4, 140, 240, 1.6], [4.8, 300, 420, 1.4]]) {
      v.tone('sine', a, t + k, d, 0.28, { sus: true, a: 0.35, r: 0.5, path: [[d * 0.6, b], [d, a * 0.9]], vib: [3, 25] });
      v.tone('triangle', a * 2, t + k, d, 0.06, { sus: true, a: 0.4, r: 0.5, path: [[d * 0.6, b * 2], [d, a * 1.8]] });
    }
  },
  funSpout(v, t) { // twisting wind roar of a waterspout
    v.burst(t, 1.4, 0.7, { kind: 'brown', type: 'bandpass', f: 400, Q: 0.8, a: 0.3, sus: true, r: 0.5, path: [[0.7, 900], [1.4, 500]] });
    v.burst(t, 1.4, 0.25, { kind: 'pink', type: 'bandpass', f: 2200, Q: 1.5, a: 0.3, sus: true, r: 0.5, path: [[0.7, 3200], [1.4, 1800]] });
  },
  funIgnite(v, t) { v.burst(t, 0.5, 0.6, { kind: 'pink', type: 'bandpass', f: 600, Q: 0.8, path: [[0.4, 1600]], a: 0.04 }); for (let i = 0; i < 6; i++) v.burst(t + 0.2 + rnd(0, 0.5), 0.015, 0.3, { type: 'bandpass', f: rnd(2000, 4500), Q: 2 }); },
  funCampCrackle(v, t) { v.burst(t, 1.2, 0.08, { kind: 'brown', type: 'lowpass', f: 400, sus: true, a: 0.2, r: 0.3 }); for (let i = 0; i < 7; i++) v.burst(t + rnd(0, 1.1), 0.012, rnd(0.08, 0.25), { type: 'bandpass', f: rnd(1500, 5000), Q: 1.5 }); },
  funSizzle(v, t) { v.burst(t, 1.2, 0.22, { type: 'highpass', f: 4000, a: 0.05, sus: true, r: 0.4 }); for (let i = 0; i < 8; i++) v.burst(t + rnd(0, 1.0), 0.01, 0.15, { type: 'bandpass', f: rnd(3000, 6000), Q: 2 }); },
  funStoryHum(v, t) { v.formant(t, 0.5, 140, 120, 'o', 'u', 0.35, { a: 0.05, r: 0.1 }); v.formant(t + 0.55, 0.4, 150, 130, 'a', 'o', 0.3, { a: 0.04, r: 0.1 }); },
  funLullaby(v, t) { [72, 76, 79, 76, 74, 72].forEach((m, i) => v.tone('sine', mtof(m), t + i * 0.32, 0.5, 0.14, { a: 0.03 })); },
  funMorning(v, t) { [67, 72, 76, 79].forEach((m, i) => v.tone('triangle', mtof(m), t + i * 0.12, 0.35, 0.16)); for (let i = 0; i < 3; i++) v.tone('sine', 3000, t + 0.6 + i * 0.1, 0.07, 0.1, { path: [[0.03, 4200], [0.07, 2800]] }); },
  funBonk(v, t) { v.tone('square', 180, t, 0.12, 0.12, { path: [[0.1, 120]], filter: ['lowpass', 900, 1] }); },
  shantyNote(v, t) { // the hero's sung melody note: concertina squeeze + an "oh-ah" voice (pitch = ratio over D4)
    const f = mtof(62);
    v.tone('square', f, t, 0.32, 0.08, { a: 0.02, sus: true, r: 0.1, filter: ['lowpass', 2200, 1], vib: [5.5, 10] });
    v.tone('sawtooth', f * 1.005, t, 0.32, 0.05, { a: 0.02, sus: true, r: 0.1, filter: ['lowpass', 1800, 1] });
    v.formant(t, 0.3, f, f, 'o', 'a', 0.25, { a: 0.02, r: 0.08 });
  },
  shantyStomp(v, t) { v.tone('sine', 95, t, 0.18, 0.5, { path: [[0.15, 55]] }); v.burst(t, 0.06, 0.3, { kind: 'pink', type: 'lowpass', f: 900 }); },
  shantyClap(v, t) { for (let i = 0; i < 4; i++) v.burst(t + i * 0.008 + rnd(0, 0.006), 0.035, 0.3, { type: 'bandpass', f: rnd(1300, 2100), Q: 1.2 }); },
  shantyBass(v, t) { const f = mtof(38); v.tone('triangle', f, t, 0.55, 0.35, { a: 0.01 }); v.tone('sine', f * 2, t, 0.3, 0.1); },
};

// ---------------------------------------------------------------------------
// Ambience
// ---------------------------------------------------------------------------
const AMB_KEYS = ['wind', 'waves', 'rain', 'storm', 'seagulls', 'crowd', 'creak', 'fire', 'jungle', 'underwater', 'hull', 'surf', 'night', 'luff'];
// output level per continuous bed (seagulls / creak are event-only)
// hull: water rushing along the moving ship · surf: breakers near the shore · night: crickets on land after dark ·
// luff (event-only): sails flapping when the ship points into the wind
const BED_GAIN = { wind: 0.65, waves: 0.6, rain: 0.65, storm: 0.5, crowd: 1.0, fire: 0.45, jungle: 1.2, underwater: 0.35, hull: 0.5, surf: 0.45, night: 0.8 };

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export class AudioSystem {
  constructor() {
    this.ctx = null;
    this._dead = false;      // permanently disabled (no Web Audio / fatal error)
    this._warned = false;    // warn at most once
    this._g = null;          // bus nodes (built at unlock)
    this._vol = { master: 1, music: 0.7, sfx: 1 };
    this._muted = false;
    this._mode = 'none';
    this._tracks = []; this._voices = []; this._dying = [];
    this._amb = {}; this._beds = {}; this._uw = false;
    for (const k of AMB_KEYS) this._amb[k] = 0;
    this._timer = null; this._lastPump = 0; this._lastPlay = {}; this._nextSwell = 0;
    this._suspended = false; this._unlockAt = -1e9;
  }

  /** Call from a user gesture. Creates / resumes the AudioContext. Safe to repeat. */
  unlock() {
    if (this._dead) return;
    try {
      if (!this.ctx) {
        const AC = typeof globalThis !== 'undefined' && (globalThis.AudioContext || globalThis.webkitAudioContext);
        if (!AC) { this._dead = true; return; }
        // 'playback' = larger output buffer: no crackles/dropouts when a phone's CPU is busy with WebGL
        try { this.ctx = new AC({ latencyHint: IS_MOBILE ? 'playback' : 'interactive' }); } catch (e) { this.ctx = new AC(); }
        this._build();
      }
      this._suspended = false;
      this._unlockAt = this._nowMs();
      if (this.ctx.state !== 'running') quiet(this.ctx.resume());
      // iOS: playing a tiny silent buffer inside the gesture fully unlocks output
      const b = this.ctx.createBufferSource();
      b.buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      b.connect(this.ctx.destination);
      b.start(0);
      b.onended = () => b.disconnect();
      this._startTimer();
      if (this._mode !== 'none' && !this._tracks.some((tr) => !tr.stopAt)) this._startTrack(this._mode, 1.0);
      this._applyAmbience();
    } catch (e) {
      this._fail(e, true);
    }
  }

  get ready() {
    try { return !!(this.ctx && !this._dead && this.ctx.state === 'running'); } catch (e) { return false; }
  }

  setMasterVolume(v) { this._vol.master = clamp(num(v, 1), 0, 1); this._safe(() => this._applyVolumes()); }
  setMusicVolume(v) { this._vol.music = clamp(num(v, 1), 0, 1); this._safe(() => this._applyVolumes()); }
  setSfxVolume(v) { this._vol.sfx = clamp(num(v, 1), 0, 1); this._safe(() => this._applyVolumes()); }
  setMuted(m) { this._muted = !!m; this._safe(() => this._applyVolumes()); }

  /** One-shot SFX. opts: { volume, pitch, pan, distance } */
  play(name, opts = {}) {
    if (!this.ctx || this._dead) return;
    try { this._play(name, opts || {}, null); } catch (e) { this._fail(e); }
  }

  /** Crossfade to a music mood ('none' fades out). Same mode = no-op. */
  setMusic(mode) {
    try {
      if (mode == null || mode === false) mode = 'none';
      if (mode === this._mode || (mode !== 'none' && !Object.prototype.hasOwnProperty.call(MUSIC, mode))) return;
      this._mode = mode;
      if (!this._g || this._dead) return;
      const now = this.ctx.currentTime, had = this._tracks.some((tr) => !tr.stopAt);
      this._stopTracks(now);
      if (mode !== 'none') this._startTrack(mode, had ? XFADE : 1.0);
    } catch (e) { this._fail(e); }
  }

  /** Continuous ambience levels (any subset), each 0..1; underwater is boolean. */
  setAmbience(params) {
    try {
      if (!params || typeof params !== 'object') return;
      for (const k of AMB_KEYS) {
        if (!(k in params)) continue;
        this._amb[k] = k === 'underwater' ? (params[k] ? 1 : 0) : clamp(num(params[k], 0), 0, 1);
      }
      if (this._g && !this._dead) this._applyAmbience();
    } catch (e) { this._fail(e); }
  }

  /** Per-frame tick: schedules music and ambient events (cheap; self-throttled). */
  update(dt) {
    if (!this._g || this._dead) return;
    try { this._pump(); } catch (e) { this._fail(e); }
  }

  /** App backgrounded: pause the context and the scheduler. */
  suspend() {
    if (!this.ctx || this._dead) return;
    try { this._suspended = true; this._stopTimer(); quiet(this.ctx.suspend()); } catch (e) { this._fail(e); }
  }

  /** App foregrounded again. */
  resume() {
    if (!this.ctx || this._dead) return;
    try { this._suspended = false; quiet(this.ctx.resume()); this._startTimer(); } catch (e) { this._fail(e); }
  }

  // -------------------------------------------------------------------------
  // internals
  // -------------------------------------------------------------------------
  _nowMs() { return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now(); }

  _safe(fn) { if (this._g && !this._dead) { try { fn(); } catch (e) { this._fail(e); } } }

  _fail(e, fatal) {
    if (!this._warned) {
      this._warned = true;
      try { console.warn('[audio] disabled feature:', e && e.message ? e.message : e); } catch (x) { /* ignore */ }
    }
    if (fatal) {
      this._dead = true;
      this._stopTimer();
      try { if (this.ctx && this.ctx.close) quiet(this.ctx.close()); } catch (x) { /* ignore */ }
    }
  }

  /** Build shared buffers and the master bus graph. */
  _build() {
    const c = this.ctx;
    this._buf = {
      white: makeNoise(c, 'white', 2),
      pink: makeNoise(c, 'pink', 4),
      brown: makeNoise(c, 'brown', 4),
      crackle: makeNoise(c, 'crackle', 3),
    };
    this._ks = [110, 220, 440, 880].map((f) => makeKS(c, f));
    const G = {};
    G.master = gainN(c, 0);
    G.comp = c.createDynamicsCompressor();
    // gentle glue compression (note: browsers add automatic makeup gain)
    G.comp.threshold.value = -14; G.comp.knee.value = 12; G.comp.ratio.value = 2.5;
    G.comp.attack.value = 0.005; G.comp.release.value = 0.25;
    G.lim = c.createDynamicsCompressor();
    G.lim.threshold.value = -2; G.lim.knee.value = 0; G.lim.ratio.value = 20;
    G.lim.attack.value = 0.002; G.lim.release.value = 0.12;
    G.pre = gainN(c, 0.65);
    wire(G.pre, G.comp, G.lim, G.master, c.destination);
    G.world = biq(c, 'lowpass', 20000, 0.5); // underwater muffle
    G.world.connect(G.pre);
    G.ui = gainN(c, 1); G.ui.connect(G.pre);
    G.music = gainN(c, 1); G.music.connect(G.world);
    G.sfx = gainN(c, 1); G.sfx.connect(G.world);
    G.amb = gainN(c, 1); G.amb.connect(G.world);
    G.rev = c.createConvolver();
    G.rev.buffer = makeIR(c, IS_MOBILE ? 1.7 : 2.6); // shorter tail = far less convolution work on phones
    G.revOut = gainN(c, 0.9);
    wire(G.rev, G.revOut, G.world);
    G.musicWet = gainN(c, 1); G.musicWet.connect(G.rev);
    G.sfxWet = gainN(c, 1); G.sfxWet.connect(G.rev);
    this._g = G;
    this._applyVolumes(0.3);
  }

  _applyVolumes(tc = 0.05) {
    const g = this._g, now = this.ctx.currentTime, set = (p, v, k = tc) => { p.cancelScheduledValues(now); p.setTargetAtTime(v, now, k); };
    const mv = this._vol.music * (this._uw ? 0.65 : 1), sv = this._vol.sfx;
    set(g.music.gain, mv); set(g.musicWet.gain, mv);
    set(g.sfx.gain, sv); set(g.sfxWet.gain, sv); set(g.ui.gain, sv); set(g.amb.gain, sv);
    set(g.master.gain, this._muted ? 0 : this._vol.master * 0.85, 0.12); // headroom; fades on mute
  }

  _startTimer() {
    if (!this._timer && typeof setInterval === 'function') this._timer = setInterval(() => { try { this._pump(); } catch (e) { this._fail(e); } }, 40);
  }
  _stopTimer() { if (this._timer) { clearInterval(this._timer); this._timer = null; } }

  /** Scheduler heartbeat (from setInterval and update()). */
  _pump() {
    const c = this.ctx;
    if (!c || this._dead || c.state !== 'running') return;
    const now = c.currentTime, dt = now - this._lastPump;
    if (dt < 0.012) return;
    this._lastPump = now;
    // schedule further ahead when the heartbeat is throttled (background tabs)
    this._schedMusic(now, now + Math.max(IS_MOBILE ? AHEAD_MOBILE : AHEAD_DESKTOP, Math.min(2.5, dt * 1.5)));
    this._ambientTick(now, Math.min(dt, 0.5));
    this._gc(now);
  }

  // --- SFX -----------------------------------------------------------------
  _play(name, o, bus) {
    const fn = Object.prototype.hasOwnProperty.call(SFX, name) ? SFX[name] : null;
    if (typeof fn !== 'function' || !this._g) return;
    const c = this.ctx;
    // ignore while suspended, except right after unlock() (resume is async)
    if (c.state !== 'running' && (this._suspended || this._nowMs() - this._unlockAt > 1500)) return;
    const now = c.currentTime;
    if (now - (this._lastPlay[name] ?? -1) < 0.025) return; // de-duplicate spam
    const vol = clamp(num(o.volume, 1), 0, 4), p = clamp(num(o.pitch, 1), 0.25, 4);
    const pan = clamp(num(o.pan, 0), -1, 1), dist = Math.max(0, num(o.distance, 0));
    const att = dist > 0 ? (1 / (1 + dist / 25)) * Math.max(0, 1 - dist / 250) : 1;
    if (vol * att < 0.003) return;
    this._lastPlay[name] = now;
    if (this._voices.length >= MAX_VOICES) { const old = this._voices.shift(); old.kill(now); this._dying.push(old); }

    const v = new Voice(this, p), t = now + 0.005, ui = !bus && UI_SFX.has(name);
    v.in = v.gain(1);
    let head = v.in;
    if (dist > 2) { const lp = v.filt('lowpass', Math.max(500, 18000 * Math.exp(-dist / 55)), 0.7); head.connect(lp); head = lp; }
    if (pan && c.createStereoPanner) { const sp = v.n(c.createStereoPanner()); sp.pan.value = pan; head.connect(sp); head = sp; }
    v.out = v.gain(vol * att);
    head.connect(v.out);
    v.out.connect(bus || (ui ? this._g.ui : this._g.sfx));
    const rev = REV[name] ?? 0.1;
    if (!ui && rev > 0) { const s = v.gain(rev); v.out.connect(s); s.connect(this._g.sfxWet); }
    fn(v, t);
    v.end = v.endT + 0.1;
    this._voices.push(v);
  }

  _gc(now) {
    let j = 0;
    for (const v of this._voices) { if (v.end < now) v.dispose(); else this._voices[j++] = v; }
    this._voices.length = j;
    if (this._dying.length) {
      j = 0;
      for (const v of this._dying) { if (v.end < now) v.dispose(); else this._dying[j++] = v; }
      this._dying.length = j;
    }
    // finished music tracks
    for (let i = this._tracks.length - 1; i >= 0; i--) {
      const tr = this._tracks[i];
      if (tr.stopAt && now > tr.stopAt + 0.5) {
        disconnectAll(tr.nodes);
        this._tracks.splice(i, 1);
      }
    }
    // ambience beds that have been silent for a while
    for (const k in this._beds) {
      const b = this._beds[k];
      if (b.zeroAt && now - b.zeroAt > 5) {
        for (const s of b.srcs) { try { s.stop(); } catch (e) { /* already stopped */ } }
        disconnectAll(b.nodes);
        delete this._beds[k];
      }
    }
  }

  // --- music ---------------------------------------------------------------
  _startTrack(mode, fadeIn) {
    const d = MUSIC[mode], c = this.ctx, G = this._g, now = c.currentTime;
    const tr = { mode, def: d, step: 0, sec: 0, next: now + 0.1, sd: 60 / d.bpm / d.sub, arp: 0, stopAt: 0, nodes: [] };
    tr.fade = gainN(c, 0);
    tr.fade.gain.setValueAtTime(0, now);
    tr.fade.gain.linearRampToValueAtTime(d.gain ?? 1, now + fadeIn);
    tr.fade.connect(G.music);
    tr.send = gainN(c, d.rev ?? 0.2);
    wire(tr.fade, tr.send, G.musicWet);
    tr.nodes.push(tr.fade, tr.send);
    if (d.echo) { // feedback delay (cave / night)
      const dl = c.createDelay(2), fb = gainN(c, 0.35), lp = biq(c, 'lowpass', 2500, 0.7), eo = gainN(c, 0.35);
      dl.delayTime.value = Math.min(1.9, d.echo * tr.sd);
      wire(tr.fade, dl, lp, fb, dl);
      wire(lp, eo, G.music);
      tr.nodes.push(dl, fb, lp, eo);
    }
    this._tracks.push(tr);
  }

  _stopTracks(now) {
    for (const tr of this._tracks) {
      if (tr.stopAt) continue;
      const p = tr.fade.gain;
      p.cancelScheduledValues(now);
      p.setValueAtTime(p.value, now);
      p.linearRampToValueAtTime(0, now + XFADE);
      tr.stopAt = now + XFADE;
    }
  }

  _schedMusic(now, horizon) {
    for (const tr of this._tracks) {
      if (tr.next < now + 0.01) {
        // fell behind (main thread stalled longer than the horizon): skip the missed steps instead of firing
        // them all at once, and stay on the beat grid so the tune carries on in time
        const n = Math.ceil((now + 0.01 - tr.next) / tr.sd);
        if (n > 256) tr.next = now + 0.05; else { tr.next += n * tr.sd; tr.step += n; }
      }
      const lim = tr.stopAt ? Math.min(horizon, tr.stopAt) : horizon;
      while (tr.next < lim) {
        try { this._step(tr, tr.next); } catch (e) { this._fail(e); }
        tr.next += tr.sd;
        tr.step++;
      }
    }
  }

  /** Start of a 4-bar section: pick phrase, instruments and patterns (variation). */
  _section(tr, t) {
    const d = tr.def, pool = d.sec[d.form[tr.sec % d.form.length]];
    let ph = pick(pool);
    if (pool.length > 1 && ph === tr.ph) ph = pool[(pool.indexOf(ph) + 1) % pool.length];
    tr.ph = ph;
    const drop = tr.sec > 1 && !tr.dropped && Math.random() < 0.1; // occasional lead-less breakdown
    tr.dropped = drop;
    tr.lead = drop ? null : pick(d.lead);
    tr.up = d.octUp && Math.random() < 0.2 ? 12 : 0;
    tr.comp = pick(d.comp);
    tr.bass = pick(d._bass);
    tr.drums = pick(d.drums);
    tr.fill = Math.random() < (d.fillP ?? 0.6);
    tr.sec++;
    if (d.onSection) d.onSection(this, tr, t);
  }

  _step(tr, t) {
    const d = tr.def, spb = d.spb, s = tr.step % spb, bis = Math.floor(tr.step / spb) % 4, out = tr.fade, sd = tr.sd;
    if ((s === 0 && bis === 0) || !tr.ph) this._section(tr, t); // (a track that fell behind before its first step has no phrase yet)
    const c = tr.ph.c[bis];
    // drums (fill pattern on the last bar of a section)
    const dr = bis === 3 && tr.fill && d.fill ? d.fill : tr.drums;
    for (const k in dr) {
      const ch = dr[k][s];
      if (ch === 'x' || ch === 'o') DRUM[k](this, out, t, ch === 'x' ? 1 : 0.45);
    }
    if (s === 0 && bis === 0 && d.hit) for (const k of d.hit) DRUM[k](this, out, t, 0.8);
    // bass
    const bn = tr.bass[s];
    if (bn) INST.bass(this, out, t, d.root - 12 + semi(d.scale, c + bn.v), bn.len * sd * 0.92, d.bassVel ?? 0.8);
    // accompaniment layers
    for (const L of tr.comp) {
      const e = L._p[s];
      if (!e) continue;
      const vel = L.vel ?? 0.7, tones = chord(d.scale, c, d.root, d.root + (L.oct ?? 12));
      const dur = (e.v === 'c' ? 0.8 : e.len) * sd;
      if (e.v === 'a') {
        const ai = L.arp[tr.arp++ % L.arp.length];
        INST[L.inst](this, out, t, ai > 2 ? tones[0] + 12 : tones[ai], dur, vel);
      } else for (const m of tones) INST[L.inst](this, out, t, m, dur, vel * 0.6);
    }
    // lead melody
    const mr = d.melRes || 1;
    if (tr.lead && s % mr === 0) {
      const n = tr.ph._p[bis * (spb / mr) + s / mr];
      if (n) {
        const m = d.root + d.leadOct + tr.up + semi(d.scale, n.v), vel = (d.leadVel ?? 0.8) * rnd(0.88, 1);
        let dur = n.len * mr * sd * 0.92, tt = t + Math.random() * 0.006;
        if ((tr.lead === 'fiddle' || tr.lead === 'whistle') && dur > 0.35 && Math.random() < 0.15) { // grace note
          INST[tr.lead](this, out, tt, m + semi(d.scale, n.v + 1) - semi(d.scale, n.v), 0.06, vel * 0.6);
          tt += 0.06; dur -= 0.06;
        }
        INST[tr.lead](this, out, tt, m, dur, vel);
      }
    }
    if (d.extra) d.extra(this, tr, s, t, c, bis);
  }

  // --- ambience ------------------------------------------------------------
  _applyAmbience() {
    const now = this.ctx.currentTime, A = this._amb;
    for (const k in BED_GAIN) {
      const v = A[k] || 0;
      let b = this._beds[k];
      if (v > 0.001 && !b) b = this._beds[k] = this._bed(k);
      if (!b) continue;
      b.out.gain.setTargetAtTime(v * BED_GAIN[k], now, 0.8);
      b.zeroAt = v > 0.001 ? 0 : b.zeroAt || now;
    }
    const uw = !!A.underwater;
    if (uw !== this._uw) {
      this._uw = uw;
      const f = this._g.world.frequency;
      f.cancelScheduledValues(now);
      f.setTargetAtTime(uw ? 650 : 20000, now, uw ? 0.15 : 0.3);
      this._applyVolumes(0.4);
    }
  }

  /** Build one looping ambience bed (lazily, on first non-zero level). */
  _bed(key) {
    const c = this.ctx, b = { nodes: [], srcs: [], zeroAt: 0 };
    const N = (n) => (b.nodes.push(n), n);
    const F = (type, f, Q = 0.7) => N(biq(c, type, f, Q));
    const G = (v) => N(gainN(c, v));
    const S = (n) => { N(n); b.srcs.push(n); return n; };
    const loop = (kind, rate = 1) => {
      const s = S(c.createBufferSource());
      s.buffer = this._buf[kind]; s.loop = true; s.playbackRate.value = rate;
      s.start(c.currentTime, Math.random() * s.buffer.duration * 0.9);
      return s;
    };
    const lfo = (rate, depth, param, type = 'sine') => {
      const o = S(osc(c, type, rate)), g = G(depth);
      o.connect(g); g.connect(param); o.start();
    };
    b.out = G(0);
    b.out.connect(this._g.amb);
    let g, f;
    switch (key) {
      case 'wind':
        f = F('bandpass', 450, 0.8); g = G(0.9); wire(loop('pink'), f, g, b.out);
        lfo(0.07, 250, f.frequency); lfo(0.11, 0.35, g.gain);
        f = F('bandpass', 1300, 14); g = G(0.5); wire(loop('white', 0.8), f, g, b.out); // whistling
        lfo(0.045, 350, f.frequency); lfo(0.09, 0.4, g.gain);
        break;
      case 'waves':
        g = G(0.8); wire(loop('brown'), F('lowpass', 320), g, b.out); lfo(0.08, 0.25, g.gain);
        b.wash = G(0.05); wire(loop('pink'), F('bandpass', 700, 0.5), b.wash, b.out);
        break;
      case 'rain':
        wire(loop('white'), F('highpass', 2800), G(0.35), b.out);
        wire(loop('crackle'), F('highpass', 1500), G(0.8), b.out);
        wire(loop('pink'), F('lowpass', 1500), G(0.25), b.out);
        break;
      case 'storm':
        g = G(1.1); wire(loop('brown'), F('lowpass', 110, 0.9), g, b.out); lfo(0.05, 0.5, g.gain);
        f = F('bandpass', 320, 0.9); g = G(0.6); wire(loop('pink', 0.9), f, g, b.out);
        lfo(0.09, 180, f.frequency); lfo(0.13, 0.3, g.gain);
        break;
      case 'crowd': { // babble: noise through modulated formant bands
        const src = loop('pink');
        [[500, 2.5, 3.3], [1150, 3, 4.7], [2500, 3, 6.1]].forEach(([fr, q, r]) => {
          const gg = G(0.5); wire(src, F('bandpass', fr, q), gg, b.out); lfo(r, 0.45, gg.gain, 'triangle');
        });
        break;
      }
      case 'fire':
        wire(loop('crackle', 0.8), F('bandpass', 2800), G(0.9), b.out);
        g = G(0.6); wire(loop('brown'), F('lowpass', 320), g, b.out); lfo(0.4, 0.25, g.gain);
        break;
      case 'jungle': // two chirping insects with slow gating + leafy hiss
        for (const [fr, am, gate] of [[4700, 31, 0.13], [6100, 43, 0.07]]) {
          const o = S(osc(c, 'sine', fr)), gg = G(0.035), gt = G(0.5);
          wire(o, gg, gt, b.out); o.start();
          lfo(am, 0.035, gg.gain, 'square'); lfo(gate, 0.5, gt.gain);
        }
        wire(loop('pink'), F('highpass', 3500), G(0.15), b.out);
        break;
      case 'underwater':
        g = G(1); wire(loop('brown'), F('lowpass', 180, 1), g, b.out); lfo(0.15, 0.3, g.gain);
        break;
      case 'hull': // water hissing past the planks, with a slow slosh as the bow rises and falls
        f = F('bandpass', 900, 0.6); g = G(0.7); wire(loop('pink', 1.1), f, g, b.out); lfo(0.21, 260, f.frequency); lfo(0.33, 0.3, g.gain);
        g = G(0.6); wire(loop('brown'), F('lowpass', 240, 0.8), g, b.out); lfo(0.27, 0.35, g.gain);
        break;
      case 'surf': // the low roar of breakers further along the beach
        g = G(0.9); wire(loop('brown', 0.9), F('lowpass', 260, 0.7), g, b.out); lfo(0.06, 0.4, g.gain);
        g = G(0.25); wire(loop('pink'), F('bandpass', 1400, 0.5), g, b.out); lfo(0.09, 0.2, g.gain);
        break;
      case 'night': // crickets: two chirping in their own rhythm, plus a faint high hiss of insects far off
        for (const [fr, am, gate, lv] of [[4300, 19, 1.3, 0.03], [3800, 23, 0.85, 0.025], [5200, 29, 2.1, 0.012]]) {
          const o = S(osc(c, 'sine', fr)), gg = G(lv), gt = G(0.5);
          wire(o, gg, gt, b.out); o.start();
          lfo(am, lv, gg.gain, 'square'); lfo(gate, 0.5, gt.gain, 'square');
        }
        wire(loop('pink'), F('highpass', 5000), G(0.06), b.out);
        break;
    }
    return b;
  }

  /** Random ambient events, rates proportional to the ambience levels. */
  _ambientTick(now, dt) {
    const A = this._amb, amb = this._g.amb;
    const hit = (rate) => rate > 0 && Math.random() < rate * dt;
    if (this._voices.length < 16) {
      if (hit(A.seagulls * 0.22)) this._play('seagull', { volume: 0.55, pan: rnd(-0.9, 0.9), distance: rnd(10, 70), pitch: rnd(0.9, 1.15) }, amb);
      if (hit(A.creak * 0.3)) this._play('creak', { volume: 0.6 * A.creak, pan: rnd(-0.7, 0.7), pitch: rnd(0.8, 1.25) }, amb);
      if (hit(A.crowd * 0.4)) this._play(Math.random() < 0.35 ? '_laugh' : '_chatter', { volume: 0.55 * A.crowd, pan: rnd(-0.8, 0.8), distance: rnd(3, 25) }, amb);
      if (hit(A.fire * 3)) this._play('_pop', { volume: 0.5 * A.fire, pan: rnd(-0.3, 0.3), pitch: rnd(0.7, 1.4) }, amb);
      if (hit(A.jungle * 0.6)) this._play('_bird', { volume: 0.5 * A.jungle, pan: rnd(-1, 1), distance: rnd(5, 40), pitch: rnd(0.85, 1.2) }, amb);
      if (hit(A.storm * 0.07)) this._play('thunder', { volume: 0.5 + 0.5 * A.storm, pan: rnd(-0.6, 0.6), distance: rnd(20, 110) }, amb);
      if (A.underwater && hit(0.8)) this._play('bubble', { volume: 0.3, pan: rnd(-0.8, 0.8), pitch: rnd(0.6, 1.5) }, amb);
      if (hit(A.hull * 0.7)) this._play('_slap', { volume: 0.25 + 0.45 * A.hull, pan: rnd(-0.5, 0.5), pitch: rnd(0.8, 1.2) }, amb);
      if (hit(A.surf * 0.16)) this._play('wave', { volume: 0.3 + 0.5 * A.surf, pan: rnd(-0.8, 0.8), distance: 40 - 30 * A.surf, pitch: rnd(0.85, 1.1) }, amb);
      if (hit(A.night * 0.025)) this._play('_owl', { volume: 0.45 * A.night, pan: rnd(-0.9, 0.9), distance: rnd(15, 60), pitch: rnd(0.92, 1.08) }, amb);
      if (hit(A.night * A.jungle * 0.12)) this._play('_frog', { volume: 0.4, pan: rnd(-0.9, 0.9), distance: rnd(5, 30), pitch: rnd(0.8, 1.25) }, amb);
      if (hit(A.luff * 2.2)) this._play('_flap', { volume: 0.3 + 0.5 * A.luff, pan: rnd(-0.4, 0.4), pitch: rnd(0.85, 1.15) }, amb);
    }
    // periodic wash swells on the waves bed
    const w = this._beds.waves;
    if (w && A.waves > 0 && now >= this._nextSwell) {
      w.wash.gain.setTargetAtTime(0.9, now, 0.7);
      w.wash.gain.setTargetAtTime(0.06, now + 1.6, 1.1);
      this._nextSwell = now + rnd(4, 8);
    }
  }
}

export default AudioSystem;
