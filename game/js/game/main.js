// One game in one world: owns every moving thing, the rules of damage, the waves and the order in
// which everything is updated each frame. Screens listen to the events it emits.
import * as THREE from '../vendor/three.js';
import { setG, G, S as SL, Q } from '../gfx/globals.js';
import { restPacks } from '../core/pack.js';
import { World } from '../world/world.js';
import { LOUD } from '../world/life.js';
import { Marks } from '../gfx/marks.js';
import { Trail } from './trail.js';
import { Air } from './air.js';
import { Events, EV, WHO } from '../world/events.js';
import { strike, STRIKES } from '../world/strikes.js';
import { Person } from '../ent/person.js';
import { Garage } from '../ent/vehicle.js';
import { Creatures, FOES } from '../ent/creature.js';
import { Shots, lob } from '../ent/shots.js';
import { Items } from '../ent/items.js';
import { Bot } from '../ent/bots.js';
import { Worm } from '../ent/rigs.js';
import { Player } from './player.js';
import { Waves } from './waves.js';
import { PERKS } from './perks.js';
import { EMOTES } from '../gfx/human.js';
import { Emitter, RNG, clamp, damp, hashStr, lerp, oops, smooth, TAU } from '../core/util.js';

const V = THREE.Vector3, rnd = Math.random, _a = new V(), _b = new V(), _c = new V(), _d = new V();
export class Game extends Emitter {
  constructor(engine, inp, set, o = {}) { super(); this.e = engine; this.inp = inp; this.set = set; this.base = o.base ?? 'assets/'; this.audio = o.audio ?? null; this.fa = o.fa ?? true; this.net = null; this.host = true; this.n = 0; this.t = 0; this.mods = {}; this.people = new Map(); this.bots = []; this.w = null; this.photo = false; this.slow = 1; this.tag = Math.floor(rnd() * 46656).toString(36); }
  nid() { return this.tag + (this.n++).toString(36); }

  // build a world and put everybody in it; tick(0…1) reports progress and may refuse to go on
  async enter(env, o = {}) {
    const tick = o.tick ?? (async () => {}); this.env = env; this.seed = o.seed ?? (rnd() * 1e9) | 0; this.rng = new RNG(this.seed); this.t = 0; this.mods = {}; this.diff = { dmg: 1, ...(o.diff ?? {}) }; this.timers = []; this.fl = []; this.skies = []; this.fires = []; this.worms = []; this.spk = []; this.over = false; this.lives = o.lives ?? 3; this.stats = { kills: 0, dealt: 0, wishes: 0, waves: 0, tsunamis: 0, found: 0 }; this.found = new Set(); this.seekP = null; this.slow = 1; this.slowT = 0; this.photo = false; this.lensP = null;
    const w = this.w = new World(this.e, env, this.base); w.game = this; await w.load(k => tick(k * .72)); if (this.gone) return this; w.fx.snd = (n, p, v) => this.snd(n, p, v); w.stepCol ??= env.dust ?? DUST[env.id] ?? [.46, .40, .32]; this.marks_ = new Marks(w); this.trail = new Trail(this); this.air = new Air(this); this.crea = new Creatures(this); this.veh = new Garage(this); this.shots = new Shots(this); this.items = new Items(this); this.ev = new Events(this); w.on('tower-fall', T => this.emit('tower', T, 'fall'));
    this.me = new Person(this, { id: o.id ?? 'me', name: o.name ?? 'You', kind: 'me', av: o.av ?? 'h1', color: o.color ?? '#ffd27a' }); this.people.set(this.me.id, this.me); this.me.hooks = 3; this.place(this.me, 0); this.me.yaw = this.face(); this.pl = new Player(this, this.inp); this.pl.look(Math.sin(this.me.yaw), Math.cos(this.me.yaw)); this.pl.reset(this.me); await tick(.74); await this.me.body(); await tick(.8);
    for (const b of o.bots ?? []) this.addBot(b, true); await Promise.all([...this.people.values()].filter(p => p.kind === 'bot').map(p => p.job)); await tick(.9); await this.veh.stock(env.veh); this.items.stock(); await tick(.97); this.waves = new Waves(this); this.audio?.world(env); this.look(); await this.warm(); await tick(1); this.crea.prepare([...WHO.dinos.slice(0, env.under || env.water ? 6 : 4), ...(env.foe ?? []), ...Object.keys(env.haz ?? {}).flatMap(k => WHO[k] ?? [])]); return this;
  }
  // look around once so that shaders are ready before the player can move
  async warm() { this.pl.camera(.1); const c = this.e.camera; this.w.update(.05, c.position); this.e.update(.05); this.w.late(c.position); this.veh.show(0); for (const p of this.people.values()) p.draw(.016); this.e.shadowNow = true; this.e.update(.01); try { await this.e.compile(this.e.scene); } catch { /* compiled on first draw instead */ } }
  face() { const w = this.w, T = w.tower(...w.spawn); return T ? Math.atan2(T.x - w.spawn[0], T.z - w.spawn[1]) : 0; }
  place(p, i) { const w = this.w, [sx, sz] = w.spawn; if (!i) { p.place(sx, sz); return; } for (let k = 0; k < 30; k++) { const a = this.face() + (i % 2 ? 1 : -1) * (.5 + .42 * ((i >> 1) % 4) + k * .13), r = 3 + (i % 4) * 1.5 + k * .25, x = sx + Math.sin(a) * r, z = sz + Math.cos(a) * r, y = w.height(x, z); if (!w.ph.near(x, z, .8).length && (w.env.under || w.water.mode === 4 ? y > (w.env.floorY ?? -1e9) : w.wl(x, z) - y < .4) && Math.abs(y - w.height(sx, sz)) < 4) { p.place(x, z); return; } } p.place(sx + 1, sz); }
  addBot(b, quiet) { const p = new Person(this, { id: b.id ?? 'b' + this.nid(), name: b.name, av: b.av, color: b.color, kind: 'bot' }); p.bot = b; this.people.set(p.id, p); this.place(p, this.people.size); p.yaw = rnd() * TAU; p.maxHp = 100; p.hooks = 0; this.bots.push(p.brain = new Bot(this, p, b)); p.job = p.body(); if (!quiet) this.emit('join', p); return p; }
  removePerson(id) { const p = this.people.get(id); if (!p || p === this.me) return; this.people.delete(id); const i = this.bots.findIndex(b => b.p === p); if (i >= 0) this.bots.splice(i, 1); p.remove(); this.emit('part', p); }
  async addPeer(id, o) { if (this.people.has(id)) return this.people.get(id); const p = new Person(this, { id, name: o.name, av: o.av ?? 'h3', color: o.color, kind: 'peer' }); this.people.set(id, p); this.place(p, this.people.size); await p.body(); this.emit('join', p); return p; }
  leave() { if (!this.w) return; this.gone = true; this.wish?.clear(); for (const e of [...this.ev?.list ?? []]) try { e.up?.end?.(); } catch { /* the world is going away anyway */ } this.crea?.clear(); this.veh?.clear(); this.shots?.clear(); this.items?.clear(); for (const p of this.people.values()) p.remove(); this.people.clear(); this.bots.length = 0; for (const x of this.worms ?? []) x.dispose(); this.marks_?.dispose(); this.w.dispose(); this.w = null; restPacks(); this.audio?.world(null); const u = this.e.post.u; for (const k of ['uFx', 'uFxA', 'uHeat', 'uHit', 'uLow', 'uAb', 'uUnder', 'uSpeed']) u[k].value = 0; u.uLens.value.set(0, 0, 0, 0); u.uRip.value.set(0, 0, 0, 0); u.uFade.value.set(0, 0, 0, 0); setG('flash', 0, 0, 0); setG('tint', 0, 0, 0, 0); setG('wave', 0, 0, 0, 0); this.m.clear(); }

  // ── who is who ──
  person(id) { return this.people.get(id) ?? null; }
  prey() { return [...this.people.values()]; }
  mine() { const o = [this.me]; if (this.host) for (const b of this.bots) o.push(b.p); return o; }
  focus(p) { if (!p) { const A = this.prey().filter(q => q.alive); return (A.length && rnd() < .5 ? A[rnd() * A.length | 0] : this.me).p; } let b = this.me.p, bd = 1e9; for (const q of this.people.values()) { if (!q.alive) continue; const d = q.p.distanceToSquared(p); if (d < bd) { bd = d; b = q.p; } } return b; }
  crowd(T) { let n = 0; for (const p of this.people.values()) if (p.alive && (p.onTop === T && p.p.y > T.y + T.H - 1 || p.lad === T.lad)) n++; return n; }
  get wave() { return this.waves?.n || 1; }
  get marks() { return this.marks_.list; }

  // ── sound and light ──
  snd(n, p, v = 1, r = 1) { this.audio?.play(n, p, v, r); if (p && LOUD[n] && v > .12) this.w?.life?.scare(p.x, p.z, LOUD[n] * Math.min(1.5, .4 + v * .6)); }
  loop(n, v, r) { if (v > .01) this.audio?.loop(n, v, r); }
  netSnd(n, p, v) { this.net?.cast('snd', { n, p: p ? [p.x, p.y, p.z].map(Math.round) : 0, v }); this.snd(n, p, v); }
  flash(c, k, hold) { if (hold) { this.fh = k > .001 ? [c[0] * k, c[1] * k, c[2] * k] : null; return; } this.fl.push({ c, k, t: 0 }); }
  bolt(p, c) { const w = this.w, top = _b.set(p.x + (rnd() - .5) * 40, (w.ceil ? w.ceil(p.x, p.z) : p.y + 170), p.z + (rnd() - .5) * 40).clone(); w.fx.bolt(top, p.clone(), { w: .22, br: 7, c }); this.e.light(_a.copy(p).setY(p.y + 4), 0xa8c4ff, 900, 90, .3); this.flash(c ? c.map(x => x / 6) : [.9, 1, 1.5], 1); this.snd('thunder', p, 1.3); w.fx.shake(p, .5, 70); }
  sky(n) { if (n) this.skies.push(n); else this.skies.shift(); const k = this.skies.at(-1) ?? this.skyW ?? this.env.weather ?? 'clear'; this.w.wx.set(k, this.skies.length || this.skyW ? undefined : this.env.weatherO); this.audio?.weather(this.w.wx.w.snd); }
  setSky(n) { this.skyW = n; if (!this.skies.length) { this.w.wx.set(n ?? this.env.weather ?? 'clear', n ? undefined : this.env.weatherO); this.audio?.weather(this.w.wx.w.snd); } }
  // long-lasting looks (wishes own them) put back after an event has borrowed them
  look() { this.relook?.(); }
  lens(p, r) { this.lensP = p ? { p, r } : null; }

  // ── time ──
  after(t, fn) { this.timers.push([t, fn]); }
  slowmo(k, t) { this.slow = k; this.slowT = t; }

  // ── marks, strikes and other set pieces ──
  mark(p, r, ttl, c) { return this.marks_.add({ x: p.x, y: p.y, z: p.z, r, ttl, c }); }
  markLine(s, ttl) { return this.marks_.add({ x: s.x, z: s.z, r: s.r, L: s.L ?? 22, a: s.a ?? 0, ttl }); }
  strike(s) { for (const k of ['x', 'z', 'y', 'a', 'L', 'd', 'r', 'z']) if (typeof s[k] === 'number') s[k] = Math.round(s[k] * 100) / 100; this.net?.cast('st', s); strike(this, s); }
  burn(p, r, t) { const w = this.w; if (w.env.under || w.height(p.x, p.z) < w.wl(p.x, p.z) - .2 && w.water.mode !== 1) return; const f = { p: new V(p.x, p.y, p.z), r, t }; this.fires.push(f); if (this.fires.length > 26) this.fires.shift(); return f; }
  spikes(p, r, tint) { const w = this.w, n = 9, g = this.spG ??= new THREE.ConeGeometry(.5, 1, 6).translate(0, .5, 0), m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: tint, emissive: tint, emissiveIntensity: 1.1, roughness: .12, metalness: .1, flatShading: true }), n), L = []; for (let i = 0; i < n; i++) { const a = i / n * TAU, q = i ? r * (.35 + .55 * rnd()) : 0; L.push([p.x + Math.cos(a) * q, p.z + Math.sin(a) * q, (i ? 1.4 + rnd() * 2 : 4.2) * r / 3, (i ? .5 : .85) * r / 3, a, i ? .2 + rnd() * .4 : 0]); } m.castShadow = true; m.frustumCulled = false; w.group.add(m); this.spk.push({ m, L, t: 0, y: p.y }); w.fx.magic(p, new THREE.Color(tint).toArray().map(v => v * 5), r * .5); w.fx.dust(p, 2); this.snd('crystal', p, 1); }
  worm(p, a) { this.worms.push(new Worm(this.w, p, a, { c: this.env.id === 'mars' ? 0x8a4a30 : 0x9a7650 })); }
  nuke(p, r) { const w = this.w, fx = w.fx, q = p.clone(); this.flash([9, 8, 6], 1); this.e.post.u.uFade.value.set(1, 1, .95, 1); this.fade = 1; fx.boom(q, r * .55, { chunks: 40, sparks: 90, shake: 1.4 }); fx.shell({ p: q, r: r * 3.4, r0: 2, ttl: 1.6, c: [1.6, 1.3, 1], mode: 0 }); fx.shell({ p: q.clone().setY(q.y + 1), r: r * 4, r0: 2, ttl: 2.2, c: [.9, .8, .7], mode: 0, flat: .08 }); fx.loop(7, (dt, t) => { const h = Math.min(1, t / 3), y = q.y + 6 + h * 62; for (let i = fx.num(dt * 46); i--;) { const a = rnd() * TAU, R = 5 + rnd() * 4; fx.p({ x: q.x + Math.cos(a) * R, y: q.y + rnd() * (y - q.y), z: q.z + Math.sin(a) * R, vy: 14, vx: Math.cos(a), vz: Math.sin(a), drag: .4, s: 6, s1: 11, life: 4.5, c: [.62, .36, .18, .7], c1: [.16, .14, .13, 0], em: Math.max(0, .6 - t * .2), em1: 0, cell: 1 + (rnd() * 2 | 0), rv: .3 }); } for (let i = fx.num(dt * 60); i--;) { const a = rnd() * TAU, R = 9 + 22 * h; fx.p({ x: q.x + Math.cos(a) * R, y: y + 4 * Math.sin(a * 3), z: q.z + Math.sin(a) * R, vx: Math.cos(a) * 7, vy: 3 + rnd() * 5, vz: Math.sin(a) * 7, drag: .5, s: 9, s1: 19, life: 5.5, c: [.9, .42, .16, .8], c1: [.2, .17, .15, 0], em: Math.max(0, .8 - t * .22), em1: 0, cell: 1 + (rnd() * 2 | 0), rv: .3 }); } this.e.light(_a.set(q.x, y, q.z), 0xff9040, 2600 * Math.max(0, 1 - t / 6), 200); }); this.snd('nuke', q, 2); if (this.host) for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; this.burn(_a.set(q.x + Math.cos(a) * r * .5, w.height(q.x + Math.cos(a) * r * .5, q.z + Math.sin(a) * r * .5), q.z + Math.sin(a) * r * .5), 1.6, 9); } w.veg.hit(q.x, q.z, r * 1.6, { fell: true }); }

  // ── damage ──
  hurtArea(p, r, dmg, type, from, o = {}) {
    for (const q of this.mine()) { if (!q.alive || q === from && !this.mods.selfHurt) continue; const c = q.chest(_a), v = q.veh, d = Math.max(0, Math.hypot(c.x - p.x, (c.y - p.y) * .8, c.z - p.z) - .5 - (v ? v.def.r * v.scale : 0)); if (d > r) continue; const k = 1 - d / r * .6; if (v && !v.def.open) { v.hurt(dmg * k * 1.1, p); if (v.def.inside || !q.alive) continue; q.hurt(dmg * k * .3, { type, from }); continue; } q.hurt(dmg * k, { type, from }); if (o.knock && q.alive && k > .5) { const x = c.x - p.x, z = c.z - p.z, l = Math.hypot(x, z) || 1, f = o.knock * k; q.knock(x / l * f * .8, f * .75, z / l * f * .8, .7 + f * .05); } }
    if (this.host) for (const v of this.veh.list) if (!v.driver && !v.dead && v.parts) { const d = v.p.distanceTo(p) - v.def.r; if (d < r) v.hurt(dmg * (1 - Math.max(0, d) / r * .6), p); }
  }
  // energy pistol and machine guns: instant hit with a bright streak
  shot(P, o, d, dmg, q = {}) {
    const w = this.w; let t = 130, hit = null; const c = this.crea.ray(o, d, t); if (c && !(c.side === 'friend' && c.owner === P.id)) { t = this.crea.rt; hit = c; } if (this.mods.pvp && this.mine().includes(P)) { for (const e of this.people.values()) { if (e === P || !e.alive) continue; const m = e.chest(_b).sub(o), k = m.dot(d); if (k > 0 && k < t && m.addScaledVector(d, -k).length() < .55 * e.size) { t = k; hit = e; } } }
    const R = w.ph.ray(o, d, t, { ground: true, trees: true }); if (R.hit && R.t < t) { t = R.t; hit = R.c?.tower ? null : 'wall'; } const end = _c.copy(o).addScaledVector(d, t).clone(), a = q.c ? o.clone() : P.av && !P.veh?.def.inside && P.av.gun ? P.av.muzzle(new V()) : o.clone(), col = q.c ?? PISTOL[P.kind] ?? [1, 5, 4.4]; w.fx.ribbon({ pts: [a.clone().lerp(end, .02), end], w: .028, c: col, ttl: .09 }); w.fx.p({ x: a.x, y: a.y, z: a.z, s: .2, s1: .05, life: .06, c: [...col, 1], c1: [...col, 0], em: 1, cell: 0 }); if (hit) w.fx.sparks(end, hit === 'wall' ? 4 : 7, col, 4); this.snd(q.snd ?? 'shot', P.p, P === this.me ? .5 : .3, .95 + rnd() * .1);
    if (hit?.hurt && this.mine().includes(P)) { const head = hit.d && end.y > hit.p.y + hit.d.h * hit.size * .8 && hit.d.type === 'g'; hit.hurt(dmg * (head ? 1.6 : 1), P, { head, at: end }); } if (this.net && P === this.me) this.net.fired(end);
  }
  foeShot(o) { const p = o.p.clone(), to = o.to.clone(), g = o.g ?? (o.k === 'rock' || o.k === 'boulder' ? 15 : 0), v = new V(); if (g) lob(p, to, o.v, g, v); else { v.copy(to).sub(p).normalize(); const s = o.sp ?? 0; v.x += (rnd() - .5) * s; v.y += (rnd() - .5) * s; v.z += (rnd() - .5) * s; v.normalize().multiplyScalar(o.v); } const m = { k: o.k, dmg: o.dmg, r: o.r ?? 0, g, foe: true }; this.net?.cast('fs', { ...m, p: r2(p), v: r2(v) }); this.shots.add({ ...m, p, v }); this.snd({ laser: 'laser', fireball: 'fire', plasma: 'zap' }[o.k] ?? 'throw', p, .7); }
  pulse(P) { const w = this.w, p = P.chest(new V()), R = 9 * Math.sqrt(P.mod('power')); w.fx.shell({ p, r: R, r0: .4, ttl: .5, c: [.5, 2.4, 3.4], mode: 0 }); w.fx.shell({ p: p.clone().setY(P.p.y + .3), r: R * 1.1, r0: .4, ttl: .6, c: [.5, 2, 2.8], mode: 0, flat: .1 }); w.fx.dust(P.p, 5, w.stepCol, 16, .4); w.fx.shake(p, .4, 30); this.e.light(p, 0x66e0ff, 340, 26, .4); this.snd('pulse', p, 1); this.emit('pulse', P); if (!this.mine().includes(P)) return; for (const c of this.crea.list) { if (!c.alive || c.side === 'friend') continue; const m = c.mid(_b).sub(p), d = m.length() - c.r; if (d > R) continue; m.setY(0).normalize(); c.hurt(46 * P.mod('power') * (1 - d / R * .5), P, { push: m.multiplyScalar(14).setY(6).clone() }); if (c.at !== null && !c.d.boss) c.at = null; c.slow = 1.6; } if (this.mods.pvp) this.hurtArea(p, R, 22, 'pulse', P, { knock: 10 }); this.net?.act?.('pulse'); }
  emote(i) { this.me.av?.emote(EMOTES[i]); this.net?.act?.('em', i); this.emit('emote', this.me, i); }
  score(p, n) { n = Math.round(n * (p.perk.greed ?? 1)); p.score += n; if (p === this.me) this.emit('score', n); }
  say(p, text, kind) { this.emit('say', p, text, kind); }
  emit(k, ...a) { this[ON[k]]?.(...a); super.emit(k, ...a); }

  // ── reactions that belong to the rules ──
  onDied(p, o) {
    p.deaths = (p.deaths ?? 0) + 1; this.snd(p === this.me ? 'mydeath' : 'death', p.p, 1); if (p === this.me) { this.lives--; this.slowmo(.35, .9); this.net?.act?.('died', { t: o.type }); if (this.lives <= 0) { this.over = true; this.after(2.4, () => this.emit('gameover')); } else this.after(4.2, () => { if (!this.over && !p.alive) this.respawn(p); }); } else if (p.kind === 'bot' && this.host) { this.after(6 + rnd() * 7, () => { if (this.people.has(p.id) && !p.alive) this.respawn(p); }); }
  }
  respawn(p) { const w = this.w, D = this.ev.danger(p.p); let T = null; if (D.high) { let b = 1e9; for (const t of w.towers) if (t.ok) { const d = Math.hypot(t.x - p.p.x, t.z - p.p.z); if (d < b) { b = d; T = t; } } } if (T) { p.revive(T.x + (rnd() - .5), T.z + .6, T.y + T.H + .1); p.onTop = T; } else { const s = w.spot(p.p.x, p.p.z, 8, 34, { water: false }), [x, z] = s && (w.env.floorY === undefined || s.y > w.env.floorY) ? [s.x, s.z] : w.spawn; p.revive(x, z); } w.fx.magic(p.p, [.6, 3, 4], 1.4); this.snd('revive', p.p, .9); if (p === this.me) { p.hooks = Math.max(p.hooks, 3); this.pl.reset(p); this.net?.act?.('rev'); } }
  onHurt(p, d, o) { if (p === this.me) { this.hitK = Math.min(1, (this.hitK ?? 0) + d / 34 + .1); if (d > 3) { this.snd('hurt', p.p, clamp(d / 30, .3, 1)); this.w.fx.shake(null, clamp(d / 90, .05, .5), 1); } } else if (d > 6 && rnd() < .4) this.snd('hurt2', p.p, .5); }
  onSlain(c, from) { if (from?.kind === 'me') { this.stats.kills++; this.me.kills++; this.score(this.me, (c.d.pts ?? 50) * c.lv ** .15); if (c.d.big) this.slowmo(.4, .5); } else if (from) { from.kills++; from.score += c.d.pts ?? 50; } if (this.host && c.side !== 'friend') { const D = c.mid(_a); this.items.drop(D, c.d.big); } if (from?.perk?.vamp && from.alive) from.heal(from.perk.vamp * (c.d.big ? 4 : 1)); }
  onDealt(p, n) { this.stats.dealt += n; }
  onTop_(p, T) { if (p === this.me) this.snd('top', p.p, .5); }
  onSurvived(k) { if (!this.me.alive) return; this.stats.tsunamis++; this.score(this.me, 150); this.emit('toast', 'survived', k); }
  onLand(p, h) { if (p === this.me || h > 9) this.snd('land', p.p, clamp(h / 18, .1, .9)); if (p === this.me && h > 12) this.w.fx.shake(null, h / 60, 1); }
  onStep(p, s) { this.snd(this.w.wl(p.p.x, p.p.z) > p.p.y + .1 && !this.env.under ? 'wade' : 'step', p.p, p === this.me ? .22 : .14, .9 + rnd() * .2); }
  onJump(p) { if (p === this.me) this.snd('jump', p.p, .3); }

  // ── one frame ──
  frame(real) {
    if (!this.w || this.gone) return; real = Math.min(real, .05); if (this.slowT > 0) { this.slowT -= real; if (this.slowT <= 0) this.slow = 1; } this.sl = damp(this.sl ?? 1, this.slow * (this.mods.time ?? 1) * (this.hold ?? 1), 9, real); const dt = real * this.sl, w = this.w, E = this.e, me = this.me; this.t += dt; w.gravity = this.env.gravity ?? 1;
    for (let i = this.timers.length - 1; i >= 0; i--) { const q = this.timers[i]; if ((q[0] -= dt) <= 0) { this.timers.splice(i, 1); try { q[1](); } catch (e) { console.error('timer', e); } if (!this.w) return; } }
    this.run(w.mov, 'update', dt); this.run(this.pl, 'update', real); if (this.host) for (const b of this.bots) this.run(b, 'update', dt); me.hooks = Math.min(3 + (me.perk.hooks ?? 0), (me.hooks ?? 0) + dt / 12 * (me.perk.hookRate ?? 1)); for (const p of this.people.values()) this.run(p, 'step', dt); this.run(this.veh, 'update', dt); this.run(this.crea, 'update', dt); this.run(this.shots, 'update', dt); this.run(this.items, 'update', dt, E.camera.position); this.run(this.ev, 'update', dt); this.run(this.waves, 'update', dt); this.run(this.wish, 'update', dt); this.run(this.net, 'update', real); if (!this.w) return; this.run(this, 'extras', dt);
    this.run(this.pl, 'camera', real); this.run(this.veh, 'show', dt); for (const p of this.people.values()) this.run(p, 'draw', dt); this.run(this.wish, 'late', dt); this.run(this.crea, 'show', dt); this.run(this.trail, 'update', dt); this.run(this.air, 'update', dt); for (const q of this.fires) w.fx.flame(q.p, q.r, dt, { n: .8, smoke: q.r > 1 });
    const cam = E.camera.position; w.update(dt, cam); this.light(real); E.update(dt); w.late(cam); w.fx.update(dt, cam); this.lensing(); if (this.audio) this.run(this.audio, 'update', real, E.camera, this); E.render();
  }
  // every part of the world on its own: a mistake in one of them does not stop the others
  run(o, m, a, b, c) { if (o) try { o[m](a, b, c); } catch (e) { oops(`${o.constructor.name}.${m}`, e); } }
  // whoever gets to a place has found it; all of them are worth a life
  seek() {
    const me = this.me, L = this.w.places ?? []; if (!me?.alive || !L.length) return; let b = null, bd = 1e9; for (const p of L) { if (this.found.has(p.id)) continue; const d = Math.hypot(p.x - me.p.x, p.z - me.p.z); if (d > p.r + 7) { if (d < bd) { bd = d; b = p; } continue; } this.found.add(p.id); const n = this.stats.found = this.found.size, all = n === L.length; this.score(me, all ? 400 : 100); if (all) this.lives = Math.min(99, this.lives + 1); this.w.fx.magic(me.chest(_a), [5, 3.6, .9], 1.1, 22); this.emit('found', p, n, L.length); }
    this.seekP = b; this.seekD = bd;
  }
  // fires on the ground, crystals, worms, ambient lightning
  extras(dt) {
    const w = this.w; this.marks_.update(dt); this.ft = (this.ft ?? 0) + dt; const tick = this.ft > .3; if (tick) { this.ft = 0; this.seek(); } for (let i = this.fires.length - 1; i >= 0; i--) { const f = this.fires[i]; f.t -= dt; if (f.t <= 0) { this.fires.splice(i, 1); continue; } if (f.t < 1.5) f.r *= Math.exp(-dt); if (tick) { for (const p of this.mine()) if (p.alive && !p.veh && Math.hypot(p.p.x - f.p.x, p.p.z - f.p.z) < f.r + .5 && Math.abs(p.p.y - f.p.y) < 2) p.hurt(5, { type: 'fire' }); if (this.host) for (const c of this.crea.list) if (c.alive && c.d.type === 'g' && !['drake', 'dragon', 'hellwolf'].includes(c.kind) && Math.hypot(c.p.x - f.p.x, c.p.z - f.p.z) < f.r + c.r) c.hurt(5, null, { any: true }); } }
    for (let i = this.spk.length - 1; i >= 0; i--) { const s = this.spk[i], M = this.M4 ??= new THREE.Matrix4(), q = this.Q4 ??= new THREE.Quaternion(), e = this.E3 ??= new THREE.Euler(); s.t += dt; const k = smooth(0, .12, s.t) * smooth(3.4, 2.6, s.t); s.L.forEach(([x, z, h, r, a, l], j) => { e.set(Math.sin(a) * l, 0, -Math.cos(a) * l); s.m.setMatrixAt(j, M.compose(_a.set(x, s.y - .3, z), q.setFromEuler(e), _b.set(r * 1.6, h * Math.max(.001, k), r * 1.6))); }); s.m.instanceMatrix.needsUpdate = true; if (s.t > 3.4) { s.m.removeFromParent(); s.m.material.dispose(); s.m.dispose(); this.spk.splice(i, 1); } }
    for (let i = this.worms.length - 1; i >= 0; i--) if (!this.worms[i].update(dt)) { this.worms[i].dispose(); this.worms.splice(i, 1); } const b = w.wx.w.bolts; if (b && (this.bt = (this.bt ?? 3) - dt) <= 0) { this.bt = b * (.5 + rnd()); const c = this.e.camera.position, a = rnd() * TAU, r = 90 + rnd() * 160, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, y = w.height(x, z); w.fx.bolt(_a.set(x + 20, y + 190, z).clone(), _b.set(x, y, z).clone(), { w: .3, br: 6 }); this.flash([.55, .65, .95], 1); this.snd('thunder', _b, .9); }
    // storms wet people get slowed by mud, deserts shimmer
    const u = this.e.post.u, me = this.me; this.hitK = Math.max(0, (this.hitK ?? 0) - dt * 2.2); u.uHit.value = this.hitK; u.uLow.value = damp(u.uLow.value, me.alive ? smooth(.34, .08, me.hp / me.maxHp) : .9, 4, dt); if (this.fade > 0) { this.fade = Math.max(0, this.fade - dt * .55); u.uFade.value.w = this.fade; }
  }
  light(dt) { let r = 0, g = 0, b = 0; for (let i = this.fl.length - 1; i >= 0; i--) { const f = this.fl[i]; f.t += dt; const k = f.k * Math.max(0, 1 - f.t / .42) * (f.t < .3 && Math.sin(f.t * 70) > .3 ? .55 : 1); if (f.t > .42) this.fl.splice(i, 1); r += f.c[0] * k; g += f.c[1] * k; b += f.c[2] * k; } if (this.fh) { r += this.fh[0]; g += this.fh[1]; b += this.fh[2]; } const s = this.set.flash === false ? .25 : 1; setG('flash', r * s, g * s, b * s); }
  lensing() { const q = this.e.post.u.uLens.value, L = this.lensP; if (!L) { q.w = 0; return; } const o = this.e.project(L.p, this._pj ??= {}), c = this.e.canvas; if (o.z < .5) { q.w = 0; return; } const h = 1 / Math.tan(this.e.camera.fov * Math.PI / 360) * .5; q.set(o.x / c.clientWidth, 1 - o.y / c.clientHeight, L.r * .30 / o.z * h, 1); }
}
const ON = { died: 'onDied', hurt: 'onHurt', slain: 'onSlain', dealt: 'onDealt', top: 'onTop_', survived: 'onSurvived', land: 'onLand', step: 'onStep', jump: 'onJump' };
const PISTOL = { me: [1, 5.4, 4.6], bot: [5, 3, .8], peer: [3, 2, 6] };
const r2 = v => [v.x, v.y, v.z].map(q => Math.round(q * 50) / 50);
const DUST = { island: [.76, .68, .52], jurassic: [.36, .30, .22], lut: [.74, .56, .38], arctic: [.9, .93, .97], volcano: [.24, .21, .19], city: [.34, .34, .36], ruins: [.42, .38, .32], moon: [.52, .52, .53], mars: [.62, .34, .22], deep: [.46, .48, .44], skyisles: [.42, .42, .28], alpine: [.93, .95, .98], prairie: [.52, .42, .28], swamp: [.24, .24, .16], cave: [.32, .32, .38], castle: [.40, .35, .26], pirate: [.72, .64, .48], alien: [.36, .34, .44], sakura: [.46, .40, .34], persepolis: [.68, .56, .40] };
export { EV, FOES, STRIKES, PERKS };
