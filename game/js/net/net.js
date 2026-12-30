// Real friends in the same world. Everybody who has the page open is in one room, and each world is
// a corner of it. The first one in a world is its host and decides about creatures, events and AI
// players. All the others see the same things and decide only about themselves. Without friends
// nothing is sent.
import * as THREE from '../vendor/three.js';
import { strike } from '../world/strikes.js';
import { cleanSpec, makeDef } from '../wish/make.js';
import { clean } from '../wish/dsl.js';
import { CAST } from '../game/cast.js';
import { damp, dampAng, clamp, LAND } from '../core/util.js';

const V = THREE.Vector3, rnd = Math.random, ST = ['move', 'air', 'climb', 'swim', 'sit', 'down', 'fly'], r2 = v => Math.round(v * 100) / 100, r1 = v => Math.round(v * 10) / 10, num = (v, d = 0) => Number.isFinite(v) ? v : d, txt = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
const enc = new TextEncoder(), size = o => enc.encode(JSON.stringify(o)).length, MOST = 3800;
// what is too long for one message travels in pieces
const pieces = m => { const s = JSON.stringify(m), i = Math.floor(rnd() * 1e9).toString(36), L = []; if (s.length > 5e4) return L; for (let a = 0, b; a < s.length; a = b) { b = Math.min(s.length, a + 1000); if (b < s.length && /[\ud800-\udbff]/.test(s[b - 1])) b--; L.push(s.slice(a, b)); } return L.map((s, k) => ({ k: 'pt', d: { i, k, n: L.length, s } })); };
// one world's corner of the room: what is sent carries its name, and only those who are in it listen
const corner = (space, z) => {
  const mine = { z }, off = new Set(), seen = new WeakMap(), keep = f => { off.add(f); return () => { off.delete(f); f(); }; }; let here = new Map();
  const as = q => { const w = q.presence?.w; if (!w || typeof w !== 'object' || w.z !== z) return null; let v = seen.get(q); if (!v) seen.set(q, v = { peer: q.peer, by: q.by, sameTab: q.sameTab, kind: q.kind, presence: w }); return v; };
  return {
    emit: (t, d) => space.emit(t, { z, d }), on: (t, fn, err) => keep(space.on(t, m => { if (m.data?.z === z) fn({ peer: m.peer, by: m.by, sameTab: m.sameTab, kind: m.kind, data: m.data.d }); }, err)),
    presence(p) { for (const k in p) if (p[k] === null) delete mine[k]; else mine[k] = p[k]; return space.presence({ w: { ...mine } }); },
    onPeers: (fn, err) => keep(space.onPeers(c => { const now = new Map(), joined = [], updated = [], left = []; for (const q of c.peers) { const v = as(q); if (!v) continue; now.set(v.peer, v); const o = here.get(v.peer); if (!o) joined.push(v); else if (o !== v) updated.push(v); } for (const [k, v] of here) if (!now.has(k)) left.push(v); here = now; if (joined.length + updated.length + left.length) fn({ peers: [...now.values()], joined, updated, left }); }, err)),
    leave() { for (const f of off) f(); off.clear(); return space.presence({ w: null }); }
  };
};
// what stays in the world after it was wished for; newcomers get only these lines
const LAST = new Set(['weather', 'time', 'sky', 'paint', 'floor', 'liquid', 'water', 'fog', 'gravity', 'terrain', 'light', 'make', 'wear', 'morph', 'player', 'rule', 'forbid', 'screen', 'music', 'slow', 'portal', 'tower', 'trees', 'plant', 'item']);

// a person on the wire, small enough to be sent ten times a second
const packP = p => { const a = p.aimT > 0 && p.in.aim ? [r2(p.in.aim.x), r2(p.in.aim.y), r2(p.in.aim.z)] : 0, v = p.veh; return [r2(p.p.x), r2(p.p.y), r2(p.p.z), r2(p.yaw), r1(p.v.x), r1(p.v.y), r1(p.v.z), Math.max(0, ST.indexOf(p.st)), Math.ceil(p.alive ? p.hp : 0), a, v ? [v.id, v.kind, r2(v.p.x), r2(v.p.y), r2(v.p.z), r2(v.yaw), r2(v.pitch), r2(v.roll), r1(v.sp), v.scale, r2(v.tyaw ?? 0)] : 0, Math.round(p.score)]; };
export class Net {
  constructor(space, o) { this.space = space; this.o = o; this.id = 'p' + Math.floor(rnd() * 2 ** 40).toString(36); this.j = Date.now(); this.P = new Map(); this.box = []; this.host = true; this.hostId = this.id; this.mute = false; this.r = null; this.g = null; this.tp = 0; this.ts = 0; this.tb = 0; this.hits = new Map(); this.hist = new Map(); this.fresh = []; this.off = []; this.crew = new Map(); }
  // ── the room ──
  async open(env) {
    this.env = env; this.r = corner(this.space, env.id + '.' + LAND); this.off.push(this.r.on('g', m => { if (m.sameTab || m.kind === 'agent') return; this.hear(m); }, () => { this.lost = true; }), this.r.onPeers(c => this.people(c), () => { this.lost = true; }));
    await Promise.race([new Promise(r => { this.met = r; }), new Promise(r => setTimeout(r, 900))]); if (this.shut) return false;
    try { await this.r.emit('g', [{ k: 'hi' }]); } catch (e) { if (e?.code === 'not_permitted') this.mute = true; else if (e?.code !== 'upstream_error') this.lost = true; } this.show(true); this.role(); return true;
  }
  show(full) { if (!this.r) return; const g = this.g, m = g?.me, o = { s: m && g.w ? packP(m) : null }; if (full) Object.assign(o, { i: this.id, n: this.o.name, a: this.o.av, c: this.o.color, j: this.j, e: this.mute || this.zz ? 0 : 1, h: this.host && g && !this.zz ? 1 : null }); if (full || this.rosterNew) { this.rosterNew = false; o.b = this.host && g ? g.bots.slice(0, 14).map(b => [b.p.id, b.p.name, b.p.avId, b.p.color]) : null; } this.r.presence(o).catch(() => {}); }
  close() { this.shut = true; for (const f of this.off) f(); this.off.length = 0; this.r?.leave().catch(() => {}); this.r = null; this.P.clear(); this.g = null; }
  attach(g) {
    this.g = g; g.net = this; g.host = this.host; this.off.push(g.on('spawned', c => { if (this.host) this.fresh.push(c); }), g.on('slain', (c, from) => { if (this.host) this.cast('sl', { i: c.id, b: from?.id ?? null }); }), g.on('join', () => { this.rosterNew = true; }), g.on('part', () => { this.rosterNew = true; }), g.on('say', (p, text, kind) => { if (text && !this.hush && (p === g.me || p.bot)) this.cast('chat', { p: p.id, t: text.slice(0, 900), b: kind === 'bot' ? 1 : 0 }); })); if (!this.host) for (const b of [...g.bots]) g.removePerson(b.p.id); this.show(true); for (const q of this.P.values()) this.meet(q); this.role(); if (!this.host) this.cast('ask', {});
  }
  // a tab in the background stands still, so somebody else has to run the world meanwhile
  sleep(on) { on = !!on; if (!this.r || !!this.zz === on) return; this.zz = on; this.show(true); this.role(); if (!on && this.g && !this.host) this.cast('ask', {}); this.flush(); }
  others() { return this.r && !this.lost && this.P.size > 0; }
  people(c) {
    for (const q of c.left) { const o = [...this.P.values()].find(x => x.peer === q.peer); if (o) { this.P.delete(o.i); if (this.g) this.g.removePerson(o.i); } }
    for (const q of [...c.joined, ...c.updated]) { if (q.sameTab || q.kind === 'agent') continue; const d = q.presence ?? {}, i = txt(d.i, 20); if (!i) continue; let o = this.P.get(i); if (o && o.peer !== q.peer) continue; /* the same tab, back in the world as somebody new */ if (!o) for (const x of [...this.P.values()]) if (x.peer === q.peer) { this.P.delete(x.i); this.g?.removePerson(x.i); } if (!o) { if (this.P.size > 14) continue; o = { i, peer: q.peer }; this.P.set(i, o); } Object.assign(o, { n: txt(d.n, 24) || 'Player', a: /^h([1-9]|1[0-2])$/.test(d.a) ? d.a : 'h3', c: /^#[0-9a-f]{6}$/i.test(d.c) ? d.c : '#9fd0ff', j: num(d.j), e: d.e ? 1 : 0, h: d.h ? 1 : 0, by: q.by }); if (Array.isArray(d.b)) o.b = d.b; const ready = !o.s && Array.isArray(d.s); if (Array.isArray(d.s)) o.s = d.s; if (this.g) this.meet(o); /* those who may only look cannot ask */ if (ready && !o.e && this.host && this.g) setTimeout(() => this.g && this.tellAll(), 300); } this.role(); if (this.P.size) this.met?.();
  }
  // the first of those who may send is the host, and stays it
  role() { const L = [...this.P.values()].filter(q => q.e).map(q => [q.h ? 0 : 1, q.j, q.i]); if (!this.mute && !this.zz) L.push([this.g && this.host ? 0 : 1, this.j, this.id]); L.sort((a, b) => a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : 1)); const h = L[0]?.[2] ?? this.id, was = this.host; this.hostId = h; this.host = h === this.id; if (this.host !== was) { if (this.g) this.turn(); this.show(true); } if (!this.host) this.crewOf(this.P.get(h)); }
  turn() {
    const g = this.g; g.host = this.host; if (this.host) { for (const c of g.crea.list) c.net = false; for (const p of [...g.people.values()]) if (p.bot && p.kind === 'peer') { const o = { ...p.bot, id: p.id, name: p.name, av: p.avId, color: p.color }, at = p.p.clone(); g.removePerson(p.id); g.addBot(o, true).p.copy(at); } g.waves.n = Math.max(1, g.waves.n); if (g.waves.state === 'wave') g.waves.make(); }
    else { for (const b of [...g.bots]) g.removePerson(b.p.id); for (const c of g.crea.list) c.gone = 1; g.ev.stop(); this.cast('ask', {}); } g.emit('host', this.host);
  }
  // somebody's body and last known place
  meet(o) { const g = this.g; if (!g?.w || g.gone) return; let p = g.person(o.i); if (!p) { if (!o.s || o.busy) return; o.busy = true; g.addPeer(o.i, { name: o.n, av: o.a, color: o.c }).then(p => { o.busy = false; p.real = true; }); p = g.person(o.i); if (!p) return; } p.name = o.n; if (o.s) this.follow(p, o.s); }
  crewOf(q) { const g = this.g; if (!g?.w || !q?.b) return; const ids = new Set(); for (const b of q.b.slice(0, 14)) { if (!Array.isArray(b)) continue; const id = txt(b[0], 24); ids.add(id); if (!g.person(id) && !this.crew.has(id)) { this.crew.set(id, 1); g.addPeer(id, { name: txt(b[1], 24), av: /^h([1-9]|1[0-2])$/.test(b[2]) ? b[2] : 'h1', color: txt(b[3], 9) || '#ffffff' }).then(() => this.crew.delete(id)); const p = g.person(id); if (p) p.bot = { who: 'a player', ...CAST.find(q => q.id === id), id, name: p.name }; } } for (const p of [...g.people.values()]) if (p.kind === 'peer' && p.bot && !ids.has(p.id)) g.removePerson(p.id); }
  follow(p, s) {
    if (!Array.isArray(s) || s.length < 9) return; const g = this.g, a = s[9]; p.net({ x: num(s[0]), y: num(s[1]), z: num(s[2]), r: num(s[3]), vx: num(s[4]), vy: num(s[5]), vz: num(s[6]), st: ST[s[7]] ?? 'move', hp: clamp(num(s[8]), 0, 9999), a: Array.isArray(a) ? a.map(x => num(x)) : null }); p.score = num(s[11]); const q = s[10];
    if (Array.isArray(q)) { let v = p.veh; if (v && v.id !== q[0]) { g.veh.leave(p, true); v = null; } if (!v) { v = g.veh.list.find(x => x.id === q[0]); if (!v) { if (this.making?.has(q[0]) || g.veh.was(q[0])) return; (this.making ??= new Set()).add(q[0]); g.veh.add(txt(q[1], 14) || 'jeep', num(q[2]), num(q[4]), num(q[5]), { id: txt(q[0], 40), temp: true, size: clamp(num(q[9], 1), .2, 6) }).catch(() => {}).finally(() => this.making.delete(q[0])); return; } if (v.driver && v.driver !== p) return; v.driver = p; p.veh = v; g.emit('enter', p, v); } v.ns = q; v.nt = 0; v.net = drive; } else if (p.veh) g.veh.leave(p, true);
  }

  // ── sending ──
  cast(k, d) { if (k === 'w') this.hist.set(d.w, { H: d, t: this.g?.t ?? 0, L: [] }); if (k === 'wl') this.hist.get(d.w)?.L.push(d); if (this.hist.size > 40) this.hist.delete(this.hist.keys().next().value); if (!this.others() || this.mute) return; this.box.push({ k, d }); if (this.box.length > 300) this.box.splice(0, 60); }
  send(m) { if (!this.others() || this.mute) return; this.box.push(m); }
  hit(c, n) { this.hits.set(c.id, (this.hits.get(c.id) ?? 0) + n); }
  took(id) { this.cast('took', { i: id }); }
  fired(end) { this.cast('fi', { p: this.id, e: [r1(end.x), r1(end.y), r1(end.z)] }); }
  act(kind, x) { this.cast('act', { p: this.id, a: kind, x }); }
  flush() { let L = [], n = 2, sent = 0; while (this.box.length && sent < 3) { const m = this.box[0], s = size(m) + 1; if (s > MOST) { this.box.splice(0, 1, ...pieces(m)); continue; } if (n + s > MOST) { this.r.emit('g', L).catch(() => {}); L = []; n = 2; sent++; continue; } L.push(this.box.shift()); n += s; } if (L.length) this.r.emit('g', L).catch(() => {}); }
  update(real) {
    const g = this.g; if (!this.r || this.lost || !g?.w) return; const more = this.others(); this.tp += real; this.ts += real; this.tb += real; if (this.tp > (more ? .1 : 3)) { this.tp = 0; this.show(this.sf = !this.sf && rnd() < .05); } if (!more) { this.fresh.length = 0; this.hits.clear(); return; }
    if (this.fresh.length && this.host) { for (const c of this.fresh) if (!c.wish && !c.gone) this.cast('cr', card(c)); this.fresh.length = 0; }
    if (this.host && this.ts > .125) { this.ts = 0; const b = g.bots.map(q => [q.p.id, ...packP(q.p)]), c = g.crea.list.filter(q => q.alive).map(q => q.state()); for (let i = 0; i < Math.max(b.length, 1); i += 12) if (b.length) this.send({ k: 'bs', d: b.slice(i, i + 12) }); for (let i = 0; i < c.length; i += 36) this.send({ k: 'cs', d: c.slice(i, i + 36) }); this.tw = (this.tw ?? 0) + 1; if (this.tw > 20) { this.tw = 0; this.cast('ck', { t: Math.round(g.w.mov.now() * 1e3) / 1e3 }); this.cast('tw', g.w.towers.map(T => T.ok || T.state === 'rising' ? 1 : 0)); } }
    if (this.tb > .07) { this.tb = 0; if (this.hits.size) { if (!this.host) this.cast('hit', { p: this.id, h: [...this.hits].slice(0, 30).map(([i, n]) => [i, r1(n)]) }); this.hits.clear(); } this.flush(); }
  }

  // ── hearing ──
  hear(m) { const L = Array.isArray(m.data) ? m.data : [m.data]; for (const q of L.slice(0, 80)) { if (!q || typeof q !== 'object' || typeof q.k !== 'string' || !Object.hasOwn(IN, q.k) || (this.zz && MOMENT.has(q.k))) continue; try { IN[q.k](this, q.d ?? {}, m); } catch (e) { console.warn('net', q.k, e); } } }
  fromHost(m) { return this.P.get(this.hostId)?.peer === m.peer; }
  // everything a newcomer must know
  tellAll() {
    const g = this.g; if (!g?.w) return; g.waves.tell(); this.cast('tw', g.w.towers.map(T => T.ok || T.state === 'rising' ? 1 : 0)); for (const c of g.crea.list) if (c.alive) this.cast('cr', card(c)); for (const q of g.items.list) if (q.off > 0) this.cast('took', { i: q.id }); else if (q.ttl > 3 && !q.w) this.cast('it', { k: q.k, i: q.id, x: r2(q.p.x), z: r2(q.p.z), t: r1(q.ttl) }); for (const e of g.ev.list) this.cast('ev', { k: e.k, s: e.s, lv: e.lv, p: e.p, dur: e.dur, by: e.by, el: r1(e.t) });
    for (const [w, h] of this.hist) { if (g.wish.lives(w) < 2) continue; const el = r1(g.t - h.t), L = h.L.filter(x => LAST.has(x.a.do)); if (!L.length) continue; this.send({ k: 'w', d: { ...h.H, el } }); for (const l of L) this.send({ k: 'wl', d: { ...l, el } }); } this.rosterNew = true; this.show(true);
  }
}
// a creature's passport
const card = c => ({ i: c.id, k: c.kind, x: r1(c.p.x), y: r1(c.p.y), z: r1(c.p.z), r: r2(c.yaw), s: r2(c.size), sd: c.side, o: c.owner, n: c.name, t: c.tint, hp: r2(c.maxHp / Math.max(1, (c.d.hp ?? 60) * Math.max(.2, c.size) ** .8)), d: r2(c.dk), sp: r2(c.sk), lv: c.lv, ...(c.spec ? { spec: slim(c.spec), def: { type: c.d.type, hp: c.d.hp, sp: c.d.sp, dmg: c.d.dmg, reach: c.d.reach, h: c.d.h, r: c.d.r, len: c.d.len, calm: c.d.calm, still: c.d.still, shy: c.d.shy } } : {}) });
const slim = S => ({ style: S.style, mat: S.mat, alpha: S.alpha, size: r1(Math.max(...S.box)), act: S.act, parts: S.parts.map(p => [p.s, ...p.p.map(r2), ...p.d.map(r2), (p.em === 1 ? '!' : p.em ? '~' : '') + p.c, p.g, ...p.r.map(v => Math.round(v * 57.2958))]) });

// and back: only numbers and known words get in
const bodyOf = ({ spec: s, def: d, n }) => { const S = typeof s === 'object' ? cleanSpec({ style: s.style, mat: s.mat, alpha: s.alpha, size: s.size, parts: s.parts, kept: true }) : null; if (!S) return {}; S.act = txt(s.act, 12);
  const o = makeDef(S, { name: txt(n, 40), act: S.act, fly: d?.type === 'f', swim: d?.type === 's' }); for (const [k, a, b] of [['hp', 1, 9000], ['sp', 0, 60], ['dmg', 0, 400], ['reach', 0, 40], ['h', .1, 80], ['r', .05, 40], ['len', 0, 60]]) if (Number.isFinite(d?.[k])) o[k] = clamp(d[k], a, b); for (const k of ['calm', 'still', 'shy']) if (d?.[k]) o[k] = 1; return { spec: S, def: o }; };
// things that only matter while one is looking
const MOMENT = new Set(['ck', 'st', 'snd', 'fs', 'fi', 'act', 'cs', 'bs', 'ty']);

// a vehicle somebody else drives: glide towards the last thing we heard
function drive(dt) { const n = this.ns; if (!n) return; this.nt += dt; const s = Math.sin(n[5]), c = Math.cos(n[5]), k = Math.min(.3, this.nt) * num(n[8]), x = num(n[2]) + s * k, y = num(n[3]), z = num(n[4]) + c * k, ox = this.p.x, oy = this.p.y, oz = this.p.z; if (Math.hypot(x - this.p.x, z - this.p.z) > 24) this.p.set(x, y, z); this.p.x = damp(this.p.x, x, 9, dt); this.p.y = damp(this.p.y, y, 10, dt); this.p.z = damp(this.p.z, z, 9, dt); if (dt > 0) this.v.set((this.p.x - ox) / dt, (this.p.y - oy) / dt, (this.p.z - oz) / dt); const d = Math.atan2(Math.sin(n[5] - this.yaw), Math.cos(n[5] - this.yaw)); this.steer = clamp(d * -3, -1, 1); this.yaw = dampAng(this.yaw, n[5], 9, dt); this.pitch = damp(this.pitch, num(n[6]), 9, dt); this.roll = damp(this.roll, num(n[7]), 9, dt); this.sp = num(n[8]); this.tyaw = num(n[10]); this.ground = true; this.spin = (this.spin ?? 0) + this.sp * dt; if (this.driver) { this.driver.p.copy(this.p); this.driver.v.copy(this.v); } }

const IN = {
  pt(N, d, m) { const B = N.bits ??= new Map(), id = m.peer + txt(d.i, 12), k = num(d.k, -1); let b = B.get(id); if (!b) { if (B.size > 12) B.delete(B.keys().next().value); B.set(id, b = { n: clamp(num(d.n), 1, 60), c: 0, L: [] }); } if (k < 0 || k >= b.n || b.L[k] !== undefined || typeof d.s !== 'string') return; b.L[k] = d.s.slice(0, 1000); if (++b.c < b.n) return; B.delete(id); const q = JSON.parse(b.L.join('')); if (q?.k !== 'pt') N.hear({ ...m, data: [q] }); },
  hi() {}, ask(N) { if (N.host && (N.asked ?? 0) < performance.now() - 1500) { N.asked = performance.now(); setTimeout(() => N.tellAll(), 60); } },
  ev(N, d, m) { const g = N.g; if (!g || !N.fromHost(m) || g.ev.list.some(e => e.k === d.k && e.s === d.s)) return; const e = g.ev.begin({ k: d.k, s: num(d.s), lv: num(d.lv, 1), p: d.p ?? {}, dur: clamp(num(d.dur, 20), 1, 600), by: d.by ?? null }); if (e && d.el > 1 && e.up) for (let t = 0; t < Math.min(90, d.el); t += .1) { e.t += .1; e.up(.1); } },
  es(N, d, m) { if (N.g?.ev && N.fromHost(m)) N.g.ev.stop(d.k ?? undefined); }, st(N, s, m) { if (N.g && N.fromHost(m)) strike(N.g, s); }, snd(N, d) { N.g?.snd(txt(d.n, 20), Array.isArray(d.p) ? new V(...d.p.map(x => num(x))) : null, clamp(num(d.v, 1), 0, 2)); }, ck(N, d, m) { if (N.g?.w && N.fromHost(m)) N.g.w.mov.sync(num(d.t, NaN)); }, wv(N, d, m) { if (N.g?.waves && N.fromHost(m)) N.g.waves.sync({ n: num(d.n, 1), s: ['intro', 'wave', 'rest'].includes(d.s) ? d.s : 'wave', t: num(d.t), d: num(d.d, 60) }); },
  fs(N, d, m) { if (!N.g || !N.fromHost(m)) return; const p = new V(...d.p.map(x => num(x))), v = new V(...d.v.map(x => num(x))); N.g.shots.add({ k: txt(d.k, 12), p, v, dmg: num(d.dmg), r: num(d.r), g: num(d.g), foe: true }); },
  cr(N, d, m) { const g = N.g; if (!g || !N.fromHost(m) || g.crea.get(d.i)) return; const c = g.crea.spawn(d.spec ? 'custom' : txt(d.k, 16), { id: txt(d.i, 60), x: num(d.x), y: num(d.y), z: num(d.z), yaw: num(d.r), size: num(d.s, 1), side: d.sd === 'friend' ? 'friend' : 'foe', owner: d.o ?? null, name: d.n ? txt(d.n, 40) : undefined, tint: d.t ?? undefined, hp: num(d.hp, 1), dmg: num(d.d, 1), sp: num(d.sp, 1), lv: num(d.lv, 1), ...(d.spec ? bodyOf(d) : {}), force: true }); if (c) { c.net = true; c.ns = { x: c.p.x, y: num(d.y), z: c.p.z, r: num(d.r), t: 0 }; } },
  cs(N, L, m) { const g = N.g; if (!g || !N.fromHost(m) || !Array.isArray(L)) return; for (const s of L) { const c = g.crea.get(s[0]); if (c && c.alive) c.push(s); else if (!c && !(N.want?.get(s[0]) > g.t)) { (N.want ??= new Map()).set(s[0], g.t + 6); N.cast('who', { i: s[0] }); } } }, who(N, d) { if (!N.host || !N.g) return; const c = N.g.crea.get(d.i); if (c?.alive) N.cast('cr', card(c)); },
  bs(N, L, m) { const g = N.g; if (!g || !N.fromHost(m) || !Array.isArray(L)) return; for (const s of L) { const p = g.person(s[0]); if (p?.kind === 'peer') N.follow(p, s.slice(1)); } }, tw(N, L, m) { const g = N.g; if (!g || !N.fromHost(m) || !Array.isArray(L)) return; L.forEach((k, i) => { const T = g.w.towers[i]; if (!T) return; if (!k && T.ok) T.collapse(); else if (k && !T.ok && T.state !== 'rising' && T.state !== 'falling') T.repair(); }); },
  sl(N, d, m) { const g = N.g; if (!g || !N.fromHost(m)) return; g.crea.get(d.i)?.die(g.person(d.b)); }, hit(N, d) { const g = N.g; if (!g || !N.host || !Array.isArray(d.h)) return; const P = g.person(d.p); for (const [i, n] of d.h) g.crea.get(i)?.hurt(clamp(num(n), 0, 4000), P, { any: true }); }, took(N, d) { N.g?.items.taken(d.i); }, it(N, d, m) { const g = N.g; if (g?.items && N.fromHost(m) && !g.items.list.some(q => q.id === d.i)) g.items.add(txt(d.k, 10), num(d.x), num(d.z), { id: txt(d.i, 40), ttl: num(d.t, 22) }); },
  fi(N, d) { const g = N.g, p = g?.person(d.p); if (!p || p.kind !== 'peer') return; const e = new V(...d.e.map(x => num(x))), o = p.chest(new V()); p.in.aim = (p._na ??= new V()).copy(e).sub(o).normalize(); p.aimT = 1; p.kick = 1; const a = p.av?.gun && !p.veh?.def.inside ? p.av.muzzle(new V()) : o; g.w.fx.ribbon({ pts: [a, e], w: .028, c: [3, 2, 6], ttl: .09 }); g.w.fx.sparks(e, 4, [3, 2, 6], 4); g.snd('shot', p.p, .3); if (N.host) g.emit('fired', p); },
  act(N, d) { const g = N.g, p = g?.person(d.p); if (!p || p.kind !== 'peer') return; if (d.a === 'pulse') g.pulse(p); else if (d.a === 'em') p.av?.emote(['wave', 'dance', 'cheer', 'laugh', 'look'][d.x] ?? 'wave'); else if (d.a === 'died') { g.snd('death', p.p, 1); g.emit('peer-died', p); } else if (d.a === 'rev') g.w.fx.magic(p.p, [.6, 3, 4], 1.4); },
  w(N, d) { const g = N.g; if (!g?.wish) return; const H = { w: txt(d.w, 30), by: txt(d.by, 24), name: txt(d.name, 24), text: txt(d.text, 600), o: Array.isArray(d.o) ? d.o.slice(0, 4).map(x => num(x)) : [0, 0, 0, 0], ai: !!d.ai, quiet: !!(d.quiet || d.el) }; if (g.wish.all.has(H.w)) return; N.hist.set(H.w, { H, t: g.t - num(d.el), L: [] }); g.wish.begin(H); if (!d.el && H.text) g.emit('wished', { w: H.w, by: H.by, name: H.name, text: H.text, color: g.person(H.by)?.color ?? '#9fd0ff', ai: H.ai }); },
  wl(N, d) { const g = N.g, h = N.hist.get(d.w); if (!g?.wish || !h || !d.a || typeof d.a !== 'object' || h.L.some(l => l.i === d.i)) return; h.L.push({ w: d.w, i: d.i, a: d.a }); const a = clean(d.a); if (!a) return; if (d.el) { if (typeof a.sec === 'number') { a.sec -= d.el; if (a.sec < 1.5) return; } if (typeof a.at === 'number') a.at = Math.max(0, a.at - d.el); for (const k of ['heal', 'hp', 'launch', 'tp', 'kill', 'score', 'swap', 'shield', 'lives', 'push']) delete a[k]; } g.wish.play(d.w, d.i, a); },
  wr(N, d) { N.g?.wish?.remote(d); }, ty(N, d, m) { const p = N.g?.person(d.p); if (p && N.fromHost(m)) N.g.emit('typing', p, clamp(num(d.d, 2), .5, 6)); },
  chat(N, d, m) { const g = N.g; if (!g) return; const p = g.person(txt(d.p, 24)); if (!p || p.kind === 'me' || (!p.bot && p.kind !== 'peer')) return; N.hush = true; try { g.emit('say', p, txt(d.t, 900), d.b ? 'bot' : 'peer'); } finally { N.hush = false; } }
};
export { packP, slim };
