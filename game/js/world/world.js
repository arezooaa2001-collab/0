// One playable world: land, water, plants, buildings, towers, weather and everything that moves on
// its own. The game asks it for ground heights, free places and collisions.
import * as THREE from '../vendor/three.js';
import { Terrain } from '../gfx/terrain.js';
import { Water, Tsunami } from '../gfx/water.js';
import { Veg } from '../gfx/veg.js';
import { Fx } from '../gfx/fx.js';
import { Weather, AIR } from '../gfx/weather.js';
import { Struct } from '../gfx/struct.js';
import { sdfMesh } from '../gfx/sdf.js';
import { texMeta } from '../gfx/textures.js';
import { setG, G, S as SL, Q, shared } from '../gfx/globals.js';
import { loadPack } from '../core/pack.js';
import { Phys } from './phys.js';
import { Tower } from './towers.js';
import { K } from './kit.js';
import { PLACES, raise, travel } from './places.js';
import { WAYS } from './ways.js';
import { roads } from './roads.js';
import { Movers } from './movers.js';
import { Tracks } from '../gfx/tracks.js';
import { Life } from './life.js';
import { garden } from './garden.js';
import { RNG, makeNoise, hashStr, Emitter, TAU, lerp, clamp, smooth, damp, oops } from '../core/util.js';

const V = THREE.Vector3;
export class World extends Emitter {
  constructor(engine, env, base = 'assets/') { super(); this.e = engine; this.env = env; this.base = base; this.group = new THREE.Group(); this.towers = []; this.anim = []; this.fires = []; this.smokes = []; this.taken = []; this.time = 0; this.gravity = env.gravity ?? 1; this.R0 = env.R ?? 380; this.fogMul = 1; this.tide = 0; }

  // the lie of the land before anything is built: levelled ground, where the towers and places go, and earth trodden bare
  survey() {
    const { env } = this, seed = hashStr(env.id), N = this.N = makeNoise(env.seed ?? seed), R = this.R = new RNG(env.seed ?? seed); const land = this.land = env.make(N, R, this);
    const raw = land.height; this.pads = [...(land.pads ?? [])]; this.spawn = env.spawn ?? [0, 0]; const tp = this.pickTowers(raw, R), flat = env.tower.pad ?? 1, lay = (t, lo) => { const y = raw(t.x, t.z), h = t.h ?? Math.max(y, env.tower.min ?? -1e3, lo); if (flat) this.pads.push({ x: t.x, z: t.z, r: 5.5, f: 7 + Math.max(0, h - y) * 1.6, h }); return h; }, lo = Math.min(...tp.map(t => lay(t, -1e3)));
    // the wide land further out: places to discover and more towers, none of them lower than the first ones
    const RO = this.RO = new RNG((env.seed ?? seed) + 77), PL = this.places = (PLACES[env.id] ?? []).map((p, i) => ({ ...p, i, x: p.at[0], z: p.at[1], yaw: p.at[2] ?? 0 })); for (const p of PL) for (const q of p.pads ?? []) { const s = Math.sin(p.yaw), c = Math.cos(p.yaw), x = p.x + q[0] * c + q[1] * s, z = p.z - q[0] * s + q[1] * c; this.pads.push({ x, z, r: q[2], f: q[3], h: q[4] ?? (q[5] !== undefined ? raw(p.x, p.z) + q[5] : raw(x, z)) }); }
    const to = this.pickOuter(raw, RO, tp); for (const t of to) lay(t, lo); this.tp = [...tp, ...to];
    const grid = new Map(), gk = (i, j) => (i + 99) * 256 + j + 99; for (const p of this.pads) { const o = p.r + p.f; for (let i = Math.floor((p.x - o) / 48); i <= Math.floor((p.x + o) / 48); i++) for (let j = Math.floor((p.z - o) / 48); j <= Math.floor((p.z + o) / 48); j++) (grid.get(gk(i, j)) ?? grid.set(gk(i, j), []).get(gk(i, j))).push(p); }
    const hf = (x, z) => { let h = raw(x, z); const L = grid.get(gk(Math.floor(x / 48), Math.floor(z / 48))); if (L) for (const p of L) { const dx = x - p.x, dz = z - p.z, d = dx * dx + dz * dz, o = p.r + p.f; if (d < o * o) h = lerp(p.h, h, smooth(p.r, o, Math.sqrt(d))); } return h; };
    // squares, gardens and the roads out to the places: [ground layer, x, z, …] with a radius, half a width and depth, or an end point and half a width; layer -1 brings back what was there
    const marks = [], C = 32, cells = new Map(), key = (i, j) => (i + 99) * 256 + j + 99; for (const [l, hw, P] of WAYS[env.id] ?? []) for (let i = 2; i < P.length; i += 2) marks.push({ l, x: P[i - 2], z: P[i - 1], dx: P[i] - P[i - 2], dz: P[i + 1] - P[i - 1], w: hw, road: 1 });
    for (const p of PL) { const s = Math.sin(p.yaw), c = Math.cos(p.yaw), at = (x, z) => [p.x + x * c + z * s, p.z - x * s + z * c]; for (const q of p.trod ?? []) { const [x, z] = at(q[1], q[2]); if (q.length === 6) { const [a, b] = at(q[3], q[4]); marks.push({ l: q[0], x, z, dx: a - x, dz: b - z, w: q[5] }); } else marks.push({ l: q[0], x, z, dx: 0, dz: 0, w: q[3], ...(q.length === 5 ? { d: q[4], s, c } : {}) }); } }
    for (const m of marks) { m.n = m.dx * m.dx + m.dz * m.dz; const o = (m.d ? Math.hypot(m.w, m.d) : m.w) + 3, x0 = Math.min(m.x, m.x + m.dx) - o, x1 = Math.max(m.x, m.x + m.dx) + o, z0 = Math.min(m.z, m.z + m.dz) - o, z1 = Math.max(m.z, m.z + m.dz) + o; for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) (cells.get(key(i, j)) ?? cells.set(key(i, j), []).get(key(i, j))).push(m); }
    const far = (m, x, z) => { x -= m.x; z -= m.z; if (m.d) { const a = Math.abs(x * m.c - z * m.s) - m.w, b = Math.abs(x * m.s + z * m.c) - m.d; return Math.max(a, b); } const t = m.n ? clamp((x * m.dx + z * m.dz) / m.n) : 0; return Math.hypot(x - m.dx * t, z - m.dz * t) - m.w; }, near = (x, z) => cells.get(key(Math.floor(x / C), Math.floor(z / C)));
    // whether a point lies on a road, for whatever is strewn or grows by itself
    this.onRoad = (x, z, m = 0) => { const L = near(x, z); if (L) for (const q of L) if (q.road && far(q, x, z) < m) return true; return false; };
    const splat = (x, z, h, sl, w, ao) => { land.splat(x, z, h, sl, w, ao); const L = near(x, z); if (!L) return; let e; const W = [...w]; for (const m of L) { let d = far(m, x, z); if (d > 2.6) continue; e ??= N.fbm(x * .17, z * .17, 2); const k = smooth(1.3, -1.1, d + e * (m.road ? 1.9 : 1.1)); if (k <= 0) continue; if (m.l < 0) { for (let i = 0; i < 4; i++) w[i] = lerp(w[i], W[i], k); continue; } for (let i = 0; i < 4; i++) w[i] *= 1 - k; if (m.l > 0) w[m.l] += k; } };
    return { raw, hf, tp, to, PL, RO, splat };
  }

  async load(tick = async () => {}) {
    const { env, e: E, base } = this, seed = hashStr(env.id), { raw, hf, tp, to, PL, RO, splat } = this.survey(), { land, N, R } = this;
    const T = this.t = new Terrain(E, { ...land, height: hf, splat, far: land.far ?? raw }); await T.generate(k => tick(.02 + k * .26)); this.ph = new Phys(T); await tick(.3); await T.build(E.renderer, base); this.group.add(T.group); await tick(.42);
    this.wo = { level: -999, wave: 0, mode: 'water', color: 0x0b4a5a, shallow: 0x2f9c93, density: .09, foam: 1, foamCol: 0xffffff, ...(env.water ?? env.flood ?? {}) }; if (!env.water) this.wo.level = -999; this.water = new Water(E, this.wo); this.water.bind(T); this.group.add(this.water.mesh); this.wave = new Tsunami(E, env.wave ?? 'water'); this.group.add(this.wave.mesh);
    this.fx = new Fx(E); this.fx.ground = (x, z) => Math.max(T.heightAt(x, z), this.water.level > -500 && !env.under ? this.water.level - .4 : -1e4); this.group.add(this.fx.group); this.wx = new Weather(E, T); this.group.add(this.wx.group); await tick(.46);
    const S = this.S = new Struct(E, await texMeta(base), this.ph, seed + 3); S.fires = this.fires; S.smokes = this.smokes; this.mov = new Movers(this); const up = t => { const tw = new Tower(this, S, t.style ?? env.tower.style, t.x, t.z, t.yaw, t.H ?? env.tower.H ?? 21, { ...env.tower.o, ...t.o }); this.towers.push(tw); this.group.add(tw.mesh); this.claim(t.x, t.z, 7); }; for (const t of tp) up(t); for (const t of to) this.claim(t.x, t.z, 9); for (const p of PL) this.claim(p.x, p.z, p.r);
    await tick(.5); this.later = []; if (env.build) { env.build(this, S, R, K, N); } const later = this.later; this.later = null; await tick(.52); for (const t of to) up(t); for (const p of PL) raise(this, S, RO, N, p); travel(this, S, RO, N); roads(this, S); await tick(.54); for (const q of later) q(); this.group.add(S.finish()); this.bakeGlow(); await tick(.56); await S.ready(base); this.wind = this.wx.wind; await tick(.64);
    this.veg = new Veg(E, T, base, seed + 9); this.group.add(this.veg.group); this.ph.veg = this.veg; this.veg.level = () => this.water.level; const av = (x, z, rule) => !rule.float && this.onRoad(x, z, rule.low || /reed|shrub|tuft|agave|fern|bush|kelp|broad/.test(rule.k) ? .2 : 1.2) || Math.hypot(x - this.spawn[0], z - this.spawn[1]) < (rule.low ? 1.2 : /reed|shrub|tuft|agave|fern|bush|kelp/.test(rule.k) ? 5 : 8.5) || (rule.loose ? this.taken.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < (o.r * .55) ** 2) : this.taken.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < o.r * o.r)); const rules = [...env.veg?.(N, this) ?? [], ...PL.flatMap(p => p.veg?.(p.site) ?? []), ...garden(this, N)]; let i = 0; for (const r of rules) { await this.veg.add({ avoid: av, ...r }); await tick(.64 + .24 * ++i / rules.length); } for (const g of [].concat(env.grass ?? [])) await this.veg.grass(g);
    await tick(.9); this.ambience(); this.wx.keep = [...(env.keep ?? []), ...(AIR[env.id] ?? [])]; this.wx.base.wet = env.wet ?? 0; this.wx.base.snow = env.snowy ?? 0; this.wx.set(env.weather ?? 'clear', env.weatherO); this.wx.jump(); try { this.tracks = new Tracks(this); this.life = new Life(this); } catch (e) { oops('life', e); } E.scene.add(this.group); await Promise.all(this.jobs ?? []); await tick(.95); return this;
  }
  // light that lamps, fires and crystals throw on the ground, walls and people around them
  bakeGlow() {
    const src = [...(this.S.glow ?? []), ...(this.glows ?? []), ...this.fires.map(f => ({ p: f.p, c: f.lc ?? 0xff8a3a, r: 7 + f.r * 13, w: .7 + f.r * 2.2 }))], n = 512, sz = 1 / G[SL.terr * 4], F = new Float32Array(n * n * 5), c = new THREE.Color(); if (!src.length) return;
    for (const s of src) { c.set(s.c); const cx = (s.p.x / sz + .5) * n, cz = (s.p.z / sz + .5) * n, r = s.r / sz * n, x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(n - 1, Math.ceil(cx + r)), z0 = Math.max(0, Math.floor(cz - r)), z1 = Math.min(n - 1, Math.ceil(cz + r)); for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const d = Math.hypot(x + .5 - cx, z + .5 - cz) / r; if (d >= 1) continue; const k = s.w * (1 - d * d) ** 2 / (1 + d * d * 9), o = (z * n + x) * 5; F[o] += c.r * k; F[o + 1] += c.g * k; F[o + 2] += c.b * k; F[o + 3] += k * s.p.y; F[o + 4] += k; } }
    const H = new Uint16Array(n * n * 4), h = THREE.DataUtils.toHalfFloat; for (let i = 0; i < n * n; i++) { const o = i * 5, w = F[o + 4]; if (!w) continue; H[i * 4] = h(F[o]); H[i * 4 + 1] = h(F[o + 1]); H[i * 4 + 2] = h(F[o + 2]); H[i * 4 + 3] = h(F[o + 3] / w); } const t = this.tGl = new THREE.DataTexture(H, n, n, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; shared.tGl.value = t;
  }
  ambience() { const { env, e: E } = this; E.sky.set({ ...env.sky }); this.t0 = env.sky.time ?? 12; this.tt = this.t0; E.grade = { con: 1.24, sat: 1.18, ...env.grade }; const f = this.fogP = { d: .0011, b: .012, y: 0, max: .97, start: 20, a: [1, 1, 1], ...env.fog }; f.d *= env.fogK ?? .74; setG('fogA', ...f.a, f.start); E.reflectY = env.mirror ?? (env.water && !env.under && !['lava', 'cloud', 'swamp', 'ice'].includes(env.water.mode) ? env.water.level : null); this.reflect0 = E.reflectY; }

  // towers: one near the start, the rest on two rings, always on ground one can reach
  pickTowers(h, R) {
    const T = this.env.tower, out = [], sl = (x, z) => Math.hypot(h(x - 4, z) - h(x + 4, z), h(x, z - 4) - h(x, z + 4)) / 8, n = T.n ?? 7; if (T.at) return T.at.map(([x, z, yaw, o]) => ({ x, z, yaw: yaw ?? 0, ...o }));
    const rings = [[24, 34], [52, 74], [52, 74], [52, 78], [96, 130], [96, 135], [100, 140], [100, 145], [110, 150]]; const [sx, sz] = this.spawn; const a0 = R.next() * TAU;
    for (let i = 0; i < n; i++) { let b = null, bs = -1e9; const [r0, r1] = rings[i]; for (let k = 0; k < 70 || k < 260 && bs < -70; k++) { const a = i === 0 || k >= 70 ? R.next() * TAU : a0 + (i <= 3 ? i / 3 : (i - 4) / (n - 4) + .13) * TAU + (R.next() - .5) * 1.5, r = R.range(r0, r1) * (T.spread ?? 1), x = sx + Math.cos(a) * r, z = sz + Math.sin(a) * r, y = h(x, z); let s = -sl(x, z) * 14 - Math.abs(y - (T.at0 ?? 4)) * .12; if (T.ok && !T.ok(x, z, y)) s -= 80; for (const o of out) { const d = Math.hypot(o.x - x, o.z - z); if (d < 42) s -= (42 - d) * 1.5; } if (s > bs) { bs = s; b = { x, z }; } } b.yaw = Math.atan2(sx - b.x, sz - b.z) + (R.next() - .5) * .8; if (i === 0) b.yaw = Math.atan2(sx - b.x, sz - b.z); out.push(b); }
    return out;
  }
  // two more rings around the middle of the world; a place that suits nobody stays empty
  pickOuter(h, R, tp) {
    const T = this.env.tower, out = [], sl = (x, z) => Math.hypot(h(x - 4, z) - h(x + 4, z), h(x, z - 4) - h(x, z + 4)) / 8, [sx, sz] = this.spawn; if (T.out) return T.out.map(([x, z, yaw, o]) => ({ x, z, yaw: yaw ?? Math.atan2(sx - x, sz - z), ...o })); if (T.at) return out;
    for (const [q0, q1, n] of [[.5, .63, 5], [.74, .92, 7]]) { const a0 = R.next() * TAU; for (let i = 0; i < n; i++) { let b = null, bs = -52; for (let k = 0; k < 90; k++) { const a = a0 + (i + (R.next() - .5) * .8) / n * TAU, r = R.range(q0, q1) * this.R0, x = Math.cos(a) * r, z = Math.sin(a) * r, y = h(x, z); let s = -sl(x, z) * 14 - Math.abs(y - (T.at0 ?? 4)) * .12; if (T.ok && !T.ok(x, z, y)) s -= 80; for (const o of [...tp, ...out]) { const d = Math.hypot(o.x - x, o.z - z); if (d < 84) s -= (84 - d) * 1.2; } for (const p of this.places) if (Math.hypot(p.x - x, p.z - z) < p.r + 14) s -= 80; if (s > bs) { bs = s; b = { x, z }; } } if (b) { b.yaw = Math.atan2(sx - b.x, sz - b.z) + (R.next() - .5) * 1.2; out.push(b); } } }
    return out;
  }
  claim(x, z, r) { this.taken.push({ x, z, r }); }
  free(x, z, r) { return !this.onRoad(x, z, r * .8) && !this.taken.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + r) ** 2) && Math.hypot(x - this.spawn[0], z - this.spawn[1]) > r + 5; }
  // place a building: claims the ground, starts it at terrain height
  put(x, z, yaw, r, fn, o = {}) { if (!o.force && !this.free(x, z, r)) return false; if (r) this.claim(x, z, r); const y = o.y ?? this.t.heightAt(x, z); this.S.begin(x, y + (o.dy ?? 0), z, yaw); fn(this.S); this.S.end(); return true; }
  // things lying about around the start; what covers wide ground is also strewn, thinner, over the land further out
  scatter(n, r0, r1, r, fn, o = {}) { if (this.later && r1 >= 100 && o.outer !== 0) this.later.push(() => this.strew(Math.round(n * (o.outer ?? 1.6)), 0, 0, Math.max(150, r1 * .95), this.R0 - 8, r, fn, o)); return this.strew(n, ...this.spawn, r0, r1, r, fn, o); }
  strew(n, cx, cz, r0, r1, r, fn, o = {}) { const R = this.R; let c = 0; for (let k = 0; k < n * 14 && c < n; k++) { const a = R.next() * TAU, d = Math.sqrt(R.range(r0 * r0, r1 * r1)), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, y = this.t.heightAt(x, z); if (o.max !== undefined && y > o.max) continue; if (y < (o.min ?? -1e9) || this.t.slopeAt(x, z) > (o.slope ?? .4)) continue; if (this.put(x, z, o.yaw?.(x, z) ?? R.next() * TAU, r, S => fn(S, x, z, y, c), o)) c++; } return c; }
  add(obj) { this.group.add(obj); return obj; }
  sdf(parts, kind, x, y, z, o = {}) { const m = sdfMesh(parts, kind, o); m.position.set(x, y, z); if (o.yaw) m.rotation.y = o.yaw; if (o.s) m.scale.setScalar(o.s); this.group.add(m); return m; }
  // a packed model used as scenery
  model(id, x, z, yaw = 0, o = {}) { const job = loadPack(id, this.base, THREE).then(p => { const i = p.instantiate({ cloneMaterials: !!o.tint }), s = o.s ?? 1, y = (o.y ?? this.t.heightAt(x, z)) + (o.dy ?? 0); i.root.position.set(x, y, z); i.root.rotation.set(o.rx ?? 0, yaw, o.rz ?? 0, 'YXZ'); i.root.scale.setScalar(s); if (o.tint) for (const m of i.meshes) { m.material.color.multiply(new THREE.Color(o.tint)); if (o.rough) m.material.roughness = o.rough; } if (o.solid !== false && p.box) { const b = p.box; this.ph.add({ k: 'b', x, z, y0: y, y1: y + (b[4] - 0) * s, hx: (b[3] - b[0]) / 2 * s * .9, hz: (b[5] - b[2]) / 2 * s * .92, yaw }); } this.group.add(i.root); if (i.skeleton) i.root.updateMatrixWorld(true); o.done?.(i); return i; }).catch(e => console.warn('model', id, e)); (this.jobs ??= []).push(job); return job; }

  height(x, z) { return this.t.heightAt(x, z); }
  wl(x, z) { return this.water.levelAt(x, z); }
  // a place on the ground for something to appear
  spot(cx, cz, r0, r1, o = {}) { const rn = o.rng ? () => o.rng.next() : Math.random; let b = null, bs = -1e9; for (let k = 0; k < 26; k++) { const a = rn() * TAU, r = lerp(r0, r1, rn()), x = clamp(cx + Math.cos(a) * r, -this.R0 - 20, this.R0 + 20), z = clamp(cz + Math.sin(a) * r, -this.R0 - 20, this.R0 + 20), y = this.t.heightAt(x, z), wd = this.water.level - y; let s = -this.t.slopeAt(x, z) * 4 + rn(); if (this.env.water && !this.env.under) { if (o.water) s += wd > (o.deep ?? 2) ? 10 : -10 + wd; else if (wd > .4) s -= 8 + wd; } if (this.ph.near(x, z, 1.5).length) s -= 5; if (y < (this.env.floorY ?? -1e9)) s -= 50; if (s > bs) { bs = s; b = new V(x, y, z); } } return b; }
  // a place by its name, the way people write it
  placeOf(s) { const P = v => String(v ?? '').toLowerCase().replace(/^place:/, '').replace(/[\u200c\u200e\u200f_\s-]+/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/ة|ۀ/g, 'ه').replace(/^the/, ''), q = P(s), L = this.places ?? []; if (q.length < 3) return null; return L.find(p => P(p.id) === q || P(p.fa) === q || P(p.en) === q) ?? (q.length > 4 ? L.find(p => [p.fa, p.en].some(n => { n = P(n); return n.includes(q) || q.includes(n); })) : null) ?? null; }
  tower(x, z, ok = true) { let b = null, bd = 1e9; for (const t of this.towers) { if (ok && !t.ok) continue; const d = Math.hypot(t.lad.x - x, t.lad.z - z); if (d < bd) { bd = d; b = t; } } if (b) b.d = bd; return b; }
  setTime(h) { this.tt = ((h % 24) + 24) % 24; }

  update(dt, cam) {
    const E = this.e, s = E.sky, w = this.wx; this.time += dt; w.update(dt, G[SL.cam * 4 + 3] > .5); s.cur.cloud = w.cur.cloud * (this.env.sky.cloudMul ?? 1); s.cur.storm = Math.round(damp(s.cur.storm, w.cur.dim, .7, dt) * 40) / 40 || (w.cur.dim > .02 ? .025 : 0); if (Math.abs(s.cur.storm - w.cur.dim) < .03) s.cur.storm = Math.round(w.cur.dim * 40) / 40;
    // the clock eases towards the wanted hour in small steps, because each step recomputes the sky
    this.tc = (this.tc ?? 0) - dt; let d = this.tt - s.cur.time; if (d > 12) d -= 24; if (d < -12) d += 24; if (Math.abs(d) > .02 && this.tc <= 0) { this.tc = .12; s.cur.time = (s.cur.time + clamp(d * .14, -.55, .55) + Math.sign(d) * .015 + 24) % 24; if (Math.abs(d) < .06) s.cur.time = this.tt; }
    // the sun on rain that has just passed: a rainbow for a while
    { const rain = w.w.fall?.includes('rain') && w.cur.wet > .3; this.wetT = rain ? 80 : Math.max(0, (this.wetT ?? 0) - dt); s.cur.bow = damp(s.cur.bow ?? 0, this.env.under || this.env.cave ? 0 : Math.max(this.bow ?? 0, .9 * smooth(0, 16, this.wetT) * (1 - smooth(.62, .92, w.cur.cloud)) * (1 - w.cur.dim) * (1 - (s.night ?? 0)) * (s.p.custom?.fixed ? 0 : 1)), .6, dt); }
    const f = this.fogP, F = this.fogMul, hz = w.cur.haze * Math.min(1, F) + Math.max(0, F - 3) * .0011, thick = clamp(hz / .012), k = f.d * w.cur.fog * F + hz, t = w.cur.tint; setG('fog', k, lerp(f.b * (w.cur.fog > 3 ? .5 : 1), .004, thick), f.y, Math.max(f.max, thick * .99)); setG('fogA', f.a[0] * t[0], f.a[1] * t[1], f.a[2] * t[2], lerp(f.start, 2, thick)); G[SL.fogB * 4 + 3] = s.cover = this.env.under ? 0 : 1 - Math.exp(-hz * 74); this.fx.wind.copy(w.wind); if (w.w.puff && hz > .01) this.drift(dt, cam, hz / .03);
    for (const a of this.anim) a(dt, E.time, cam); this.S.cull(cam); for (const o of this.towers) o.update(dt); this.veg.update(dt, cam); this.water.update(cam); try { this.life?.update(dt, cam); } catch (e) { oops('life', e); this.life.dispose(); this.life = null; }
    // fires near the camera burn, far ones sleep
    this.ft = (this.ft ?? 0) + dt; if (this.ft > .05) { const q = Math.min(.1, this.ft); this.ft = 0; let n = 0; for (const i of this.fires) { if (i.off) continue; const d2 = i.p.distanceToSquared(cam); if (d2 < 4900 && n++ < 10) this.fx.flame(i.p, i.r, q, { smoke: i.r > .4, n: d2 > 900 ? .5 : 1, c: i.c }); } n = 0; for (const i of this.smokes) if (i.p.distanceToSquared(cam) < 26000 && n++ < 6) this.fx.smoke(i.p, i.r ?? .5, q, { rate: i.rate ?? 3, a: i.a ?? .22, up: i.up ?? 1.4, life: i.life ?? 6, grow: 5, c: i.c }); }
    let n = 0; for (const i of this.fires) if (!i.off && i.p.distanceToSquared(cam) < 2500 && n++ < 4) E.light(i.p, i.lc ?? 0xff8a3a, (8 + 60 * i.r) * (.85 + .2 * Math.sin(E.time * 13 + i.p.x) * Math.sin(E.time * 7.3)), 10 + i.r * 14);
    this.t.flush(); const L = s.lightDir; if (!this.sd || this.sd.dot(L) < .99996) { this.sd = L.clone(); this.t.shade(L); }
  }
  // walls of sand or snow the storm drives past
  drift(dt, cam, k) { const w = this.wx, C = w.w.puff, X = Math.cos(w.dir), Z = Math.sin(w.dir), v = 13 * w.gust; for (let i = this.fx.num(dt * 30 * k); i--;) { const s = -8 - Math.random() * 30, q = (Math.random() - .5) * 52, x = cam.x + X * s - Z * q, z = cam.z + Z * s + X * q, h = Math.random() ** 2 * 7, y = Math.max(this.height(x, z), this.wl(x, z)) + .4 + h, L = .8 + Math.random() * .35; this.fx.p({ x, y, z, vx: X * v * (.8 + Math.random() * .5), vy: .2 + Math.random() * .5, vz: Z * v * (.8 + Math.random() * .5), s: 1.6 + h * .3, s1: 5 + h * .7, life: 1.9 + Math.random() * 1.2, c: [C[0] * L, C[1] * L, C[2] * L, .30], c1: [C[0] * L, C[1] * L, C[2] * L, 0], fin: .3, cell: 1 + (Math.random() * 2 | 0), rv: (Math.random() - .5) * .9 }); } }
  late(cam) { this.t.update(cam, this.e.frustum); }
  // change the land and keep plants on it
  dig(x, z, r, fn, mat) { this.t.edit(x, z, r, fn, mat); this.veg.reground(x, z, r); }
  dispose() { this.e.scene.remove(this.group); if (this.tGl) { this.tGl.dispose(); shared.tGl.value = this.noGl ??= new THREE.DataTexture(new Uint8Array(4), 1, 1); shared.tGl.value.needsUpdate = true; } this.t.dispose(); this.water.dispose(); this.wave.dispose(); this.fx.dispose(); this.wx.dispose(); this.mov?.dispose(); for (const r of this.rigs ?? []) r.dispose(); this.tracks?.dispose(); this.life?.dispose(); this.S?.dispose(); this.veg?.dispose(); for (const t of this.towers) t.dispose(); this.m = null;
    // whatever else hangs in the world: signs with their writing, single things, skeletons
    this.group.traverse(o => { o.geometry?.dispose(); o.skeleton?.dispose(); for (const m of [].concat(o.material ?? [])) if (m.map?.isCanvasTexture) { m.map.dispose(); m.dispose(); } }); }
}
