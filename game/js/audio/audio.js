// Where the sounds go: distance, direction, echo, loops that follow the engines and the weather,
// voices of the place, and the music. Starts with the first touch, as browsers demand.
import { SFX, TAKES, LOOPS, SR, echo, hp } from './synth.js';
import { Music } from './music.js';
import { clamp, smooth, damp } from '../core/util.js';

const rnd = Math.random;
// how far a sound carries in metres (reference distance); others 9
const FAR = { roar: 30, thunder: 260, boom: 48, nuke: 400, cannon: 55, siren: 400, crash: 22, slam: 30, stomp: 20, collapse: 50, rumble: 90, screech: 26, dying: 24, jetpass: 160, whistle: 60, volley: 40, geyser: 24, gust: 50, blackhole: 50, crack: 20, crack2: 18, ufo: 40, wave: 400, splash: 13, laser: 20, rocket: 24, pulse: 22, emp: 60, growl: 14, whinny: 18, hoof: 9, step: 4, wade: 5, jump: 4, land: 7, coin: 8, pickup: 8, mg: 20, shot: 12, fire: 16, wish: 400, charge: 30, crystal: 18, throw: 12, burn: 12, death: 16, bite: 12, grind: 20, torpedo: 30 };
const STEP = { arctic: 'snow', alpine: 'snow', city: 'stone', castle: 'grass', ruins: 'stone', cave: 'stone', jurassic: 'grass', prairie: 'grass', swamp: 'grass', sakura: 'grass', skyisles: 'grass', volcano: 'stone', deep: 'dull', pirate: 'wood' };
// what is heard in a place: [loop, loudness] and living things [sound, seconds between, loudness, far]
const PLACE = {
  wind: { L: [['wind', .34]] }, cold: { L: [['wind', .3]], S: [['howl', 42, .3, 90]] }, birds: { S: [['bird', 3.6, .34, 30]] }, jungle: { L: [['insects', .16]], S: [['jungle', 4.2, .4, 34], ['bird', 6, .3, 30]] }, swamp: { L: [['insects', .2]], S: [['frog', 2.6, .4, 22]] }, cave: { L: [['cavern', .5]], S: [['creak', 30, .2, 26]] }, drips: { S: [['drip', 1.9, .4, 14]] }, waves: { L: [['waves', .5]] }, gulls: { S: [['gull', 8, .34, 46]] }, alien: { S: [['alien', 6, .3, 40]] }, stream: { L: [['stream', .34]] }, lava: { L: [['lava', .5]] },
  rumble: { S: [['rumble', 19, .5, 120]] }, city: { L: [['city', .5]], S: [['horn', 17, .3, 90]] }, rain: {}, deep: { L: [['abyss', .7]], S: [['whale', 21, .4, 70], ['drip', 9, .12, 10]] }, hum: { L: [['hum', .4]] }, crows: { S: [['caw', 9, .34, 40]] }, night: { L: [['crickets', .16]], S: [['owl', 24, .3, 34]] }
};
const ROOM = { cave: [3.4, .5, .55, 0], ruins: [1.9, .5, .3, .02], city: [1.7, .6, .28, .03], castle: [1.8, .5, .22, .03], deep: [2.8, .18, .4, 0], alien: [2.6, .7, .28, .02], persepolis: [1.6, .5, .2, .03], mars: [1.2, .3, .14, .03], moon: [.7, .3, .1, 0], volcano: [2, .4, .2, .04] };
const IDLE = { electric: .5, hover: .8, sub: .75, rocket: .85, rotor: .8, diesel: .62, prop: .55, jet: .5, motor: .5 };

export class Audio {
  constructor(set) { this.set = set; this.c = null; this.B = new Map(); this.L = new Map(); this.V = []; this.last = {}; this.q = []; this.env = null; this.S = []; this.mus = null; this.want = null; this.lv = 1; }
  // from the first click or key press
  unlock() {
    if (this.c) { if (this.c.state !== 'running') this.c.resume?.().catch(() => {}); return; } const K = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (!K) return; let c; try { c = this.c = new K({ latencyHint: 'interactive' }); } catch { return; }
    const G = (v, to) => { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }; this.lim = c.createDynamicsCompressor(); Object.entries({ threshold: -13, knee: 14, ratio: 6, attack: .003, release: .22 }).forEach(([k, v]) => { this.lim[k].value = v; }); this.master = G(0); this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000; this.lp.connect(this.lim); this.lim.connect(this.master); this.master.connect(c.destination); this.sfx = G(1, this.lp); this.amb = G(1, this.lp); this.dry = G(1, this.lim); this.conv = c.createConvolver(); this.wet = G(.2); this.conv.connect(this.wet); this.wet.connect(this.lp); this.send = G(1, this.conv); this.musG = G(1, this.lim); this.mus = new Music(c, this.musG, this.send); this.room(); this.levels(); c.resume?.().catch(() => {}); if (this.want) this.mus.set(...this.want); if (this.wth) this.weather(this.wth); this.fill();
    document.addEventListener('visibilitychange', () => { if (document.hidden) c.suspend?.().catch(() => {}); else c.resume?.().catch(() => {}); });
  }
  levels() { if (!this.c) return; const s = this.set, t = this.c.currentTime, on = s.mute ? 0 : 1; this.master.gain.setTargetAtTime(on * (s.vol ?? 1) * .95, t, .08); this.musG.gain.setTargetAtTime((s.mus ?? .6) * .62, t, .1); this.sfx.gain.setTargetAtTime(s.sfx ?? 1, t, .05); this.amb.gain.setTargetAtTime((s.sfx ?? 1) * .85, t, .1); }
  room() { if (!this.c) return; const [s, b, w, p] = ROOM[this.env?.id] ?? [1.3, .45, .1, .05], E = echo(s, b, p), k = SR / this.c.sampleRate, n = Math.floor((E[0].length - 1) / k), B = this.c.createBuffer(2, n, this.c.sampleRate); for (const i of [0, 1]) { const o = B.getChannelData(i), a = E[i]; for (let j = 0; j < n; j++) { const x = j * k, q = x | 0; o[j] = a[q] + (a[q + 1] - a[q]) * (x - q); } } this.conv.buffer = B; // the echo must have the sample rate of the device
    this.wet.gain.value = w; }

  // ── making the sounds, a few at a time while nothing else needs the processor ──
  buf(k, x) { const b = this.c.createBuffer(1, x.length, SR); b.copyToChannel(x, 0); return b; }
  get(n, alt) { const id = alt ? n + alt : n, T = TAKES[n] ?? 1; let a = this.B.get(id); if (!a) { if (!SFX[n]) return null; this.B.set(id, a = []); } if (a.length < T && (!a.length || rnd() < .3)) { a.push(this.buf(id, hp(SFX[n](alt)))); return a.at(-1); } return a[rnd() * a.length | 0]; }
  fill() { const go = () => { if (!this.c || !this.q.length) { this.busy = false; return; } const t = performance.now(); while (this.q.length && performance.now() - t < 7) this.q.shift()(); setTimeout(go, 30); }; if (!this.busy) { this.busy = true; setTimeout(go, 50); } }
  prepare(L) { for (const n of L) this.q.push(() => this.get(n)); if (this.c) this.fill(); }

  // ── one sound ──
  play(n, p = null, v = 1, r = 1) {
    const c = this.c; if (!c || c.state !== 'running' || this.set.mute) return; const alt = n === 'step' ? this.stp : undefined, now = c.currentTime, gap = n === 'mg' || n === 'step' ? .03 : .05, l = this.last[n]; if (l && now - l < gap) return; let g = v, pan = 0, d = 0, cut = 20000;
    if (p && this.cam) { const e = this.cam, dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z; d = Math.hypot(dx, dy, dz); const ref = FAR[n] ?? 9; g *= ref / (ref + Math.max(0, d - 2)); g *= 1 - smooth(ref * 9, ref * 16, d); if (d > 1) pan = clamp((dx * this.rx + dz * this.rz) / d * .85, -.9, .9); cut = 20000 * Math.exp(-d / (ref * 7 + 60)); }
    if (g < .008) return; if (this.V.length > 30) { let i = 0; for (let k = 1; k < this.V.length; k++) if (this.V[k].g < this.V[i].g) i = k; if (this.V[i].g > g) return; try { this.V[i].s.stop(); } catch { /* already over */ } this.V.splice(i, 1); }
    const b = this.get(n, alt); if (!b) return; this.last[n] = now; const s = c.createBufferSource(), G = c.createGain(); s.buffer = b; s.playbackRate.value = clamp(r * (this.sl ?? 1) * (n === 'coin' || n === 'perk' || n === 'wish' ? 1 : .96 + rnd() * .08), .1, 5); G.gain.value = Math.min(1.6, g); let o = s; if (cut < 9000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(260, cut); o.connect(f); o = f; } o.connect(G); o = G; if (pan && c.createStereoPanner) { const P = c.createStereoPanner(); P.pan.value = pan; o.connect(P); o = P; } const ui = !p && UI.has(n); o.connect(ui ? this.dry : this.sfx); if (!ui) { const w = c.createGain(); w.gain.value = .5 + smooth(6, 60, d) * 1.1; o.connect(w); w.connect(this.send); }
    // sound needs its time: far lightning is seen first
    s.start(now + (d > 40 ? Math.min(1.4, d / 340) : 0)); const q = { s, g }; this.V.push(q); s.onended = () => { const i = this.V.indexOf(q); if (i >= 0) this.V.splice(i, 1); };
  }
  ui(n, v = .6, r = 1) { this.play(n, null, v, r); }
  // ask for it every frame while it should be heard; it fades by itself afterwards
  loop(n, v = 1, r = 1, bus, slow) { let l = this.L.get(n); if (!l) { if (v < .01 || !LOOPS[n]) return; this.L.set(n, l = { v: 0, r, to: 0, rt: r, bus, sl: slow }); } l.to = Math.max(l.to, v); l.rt = r; }
  weather(n) { this.wth = n ?? null; }

  // ── places ──
  world(env) { this.env = env; this.S = []; this.bed = []; this.heartT = 0; if (!env) { this.stp = undefined; this.wth = null; for (const l of this.L.values()) l.to = 0; if (this.c) this.room(); return; } this.stp = STEP[env.id] ?? 'sand'; this.night0 = !['cave', 'deep', 'moon', 'mars', 'city', 'arctic', 'alpine', 'volcano', 'alien'].includes(env.id); for (const a of env.amb ?? []) this.place(a); if (this.c) this.room(); this.tune(null); this.prepare(['step', 'jump', 'land', 'hurt', 'shot', 'hook', 'pulse', 'roar', 'growl', 'bite', 'boom', 'splash', 'siren', 'crash', 'wave', 'win', 'thud', 'wish', 'magic', 'coin', 'pickup', 'top']); }
  place(a) { const P = PLACE[a]; if (!P) return; for (const l of P.L ?? []) this.bed.push(l); for (const s of P.S ?? []) this.S.push({ n: s[0], every: s[1], v: s[2], far: s[3], t: rnd() * s[1], night: a === 'night', day: ['bird', 'jungle', 'gull'].includes(s[0]) }); }
  tune(m) { this.want = m ? [m.mood, m.bpm ?? 100] : this.env ? this.env.music ?? ['bright', 92] : ['menu', 72]; this.mus?.set(...this.want); }

  update(real, cam, g) {
    const c = this.c; if (!c) return; if (cam) { const e = cam.matrixWorld.elements; this.cam = cam.position; this.rx = e[0]; this.rz = e[2]; } this.sl = g ? clamp(g.sl ?? 1, .3, 1.3) : 1; const t = c.currentTime;
    if (g?.w) this.scene(real, g); else if (this.L.size) { /* menu: loops fade away */ }
    for (const [n, l] of this.L) { l.v = damp(l.v, l.to, l.to > l.v ? (l.sl ? .8 : 7) : (l.sl ? .7 : 4), real); l.r = damp(l.r, l.rt, 9, real); if (l.v < .004 && l.to <= 0) { if (l.s) { try { l.s.stop(); } catch { /* already over */ } l.G.disconnect(); } this.L.delete(n); continue; } if (!l.s) { let b = this.B.get('L' + n); if (!b) this.B.set('L' + n, b = this.buf(n, LOOPS[n]())); l.s = c.createBufferSource(); l.s.buffer = b; l.s.loop = true; l.G = c.createGain(); l.G.gain.value = 0; l.s.connect(l.G); l.G.connect(l.bus === 'amb' ? this.amb : this.sfx); if (l.bus !== 'amb') l.G.connect(this.send); l.s.start(t, rnd() * b.duration); } l.G.gain.setTargetAtTime(l.v, t, .03); l.s.playbackRate.setTargetAtTime(clamp(l.r * this.sl, .1, 4), t, .04); l.to = 0; }
    this.mus.update(real, this.I ?? .15);
  }
  // engines, weather, the voices of nature and how tense the music should be
  scene(real, g) {
    const me = g.me, w = g.w, E = g.e, un = E.post.u.uUnder.value; const cut = un > .4 ? (g.env.under ? 4200 : 620) : !me.alive ? 900 : g.env.id === 'moon' ? 5200 : 20000; this.lp.frequency.setTargetAtTime(cut, this.c.currentTime, .08); const night = E.sky.night ?? 0;
    for (const v of g.veh.list) { if (!v.driver || v.dead || !v.parts) continue; const n = v.def.snd, mine = v.driver === me; if (n === 'hoof') continue; const d = mine ? 0 : this.cam.distanceTo(v.p); if (d > 110) continue; const rp = clamp(v.rpm ?? 0), base = IDLE[n] ?? .5, vol = (mine ? .42 : .5 * 12 / (12 + d)) * (.6 + .4 * rp); if (n === 'wind') { this.loop('wind', .7 * clamp(Math.abs(v.sp) / 20) * (mine ? 1 : 0), .9 + clamp(Math.abs(v.sp) / 30), 'sfx'); continue; } if (n === 'rocket' && v.ground && !(rp > .1)) continue; if (mine || !this.L.has(n)) this.loop(n, vol, base + rp * (n === 'rotor' ? .3 : n === 'sub' ? .4 : 1.05) + (v.bo ?? 0) * .22, 'sfx'); }
    const sp = me.v.length(); if (!me.veh && sp > 11) this.loop('wind', clamp((sp - 11) / 26) * .7, 1.1 + sp * .01, 'sfx'); if (this.wth) this.loop(this.wth, (this.wth === 'storm' ? .8 : .6) * (g.env.under ? .1 : 1) * (un > .4 ? .3 : 1), 1, 'amb', true); for (const [n, v] of this.bed) this.loop(n, v * (n === 'insects' ? .7 + .5 * night : 1) * (n === 'waves' ? this.shore(g) : 1), 1, 'amb', true); if (night > .55 && this.night0 && !this.wth) this.loop('crickets', .15 * night, 1, 'amb', true);
    const loud = g.ev.busy ? .35 : 1; for (const s of this.S) { if ((s.t -= real) > 0) continue; s.t = s.every * (.4 + rnd() * 1.2) / loud; if (s.day && night > .6 || (this.wth && s.day && rnd() < .6)) continue; const a = rnd() * 6.283, r = s.far * (.5 + rnd()); this.play(s.n, { x: this.cam.x + Math.cos(a) * r, y: this.cam.y + 6, z: this.cam.z + Math.sin(a) * r }, s.v * 2.6, .85 + rnd() * .3); }
    // heartbeat when almost dead
    if (me.alive && me.hp < me.maxHp * .28) { if ((this.heartT -= real) <= 0) { this.heartT = .62 + me.hp / me.maxHp; this.play('heart', null, .8); } }
    let near = 0; for (const q of g.crea.list) if (q.alive && q.side !== 'friend' && !q.d.calm) { const d = q.p.distanceTo(me.p); if (d < (q.d.big ? 60 : 26)) near += q.d.big ? .3 : .07; } const big = g.ev.list.some(e => e.d.big || e.d.high), W = g.waves; this.I = clamp((W.state === 'wave' ? .30 + Math.min(.2, W.n * .025) : .12) + (big ? .3 : g.ev.busy ? .1 : 0) + Math.min(.32, near) + (me.alive && me.hp < me.maxHp * .3 ? .08 : 0)); if (!me.alive) this.I = .05;
  }
  shore(g) { if ((this.shT = (this.shT ?? 0) - .02) <= 0) { this.shT = .6; let b = 99; for (let i = 0; i < 12; i++) for (const r of [8, 20, 40, 70]) { const x = this.cam.x + Math.cos(i * .524) * r, z = this.cam.z + Math.sin(i * .524) * r; if (g.w.wl(x, z) > g.w.height(x, z) + .3) { b = Math.min(b, r); break; } } this.shv = 1.15 - smooth(4, 80, b); } return this.shv ?? .6; }
}
const UI = new Set(['tap', 'open', 'close', 'type', 'tick', 'bad', 'msg', 'coin', 'pickup', 'perk', 'top', 'win', 'heart', 'wish', 'magic', 'mydeath', 'revive']);
