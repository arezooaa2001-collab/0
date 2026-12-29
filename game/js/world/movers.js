// Big things that travel through a world on their own: trains, ships, cable cars, balloons. One can
// stand on them and is carried along. Where each of them is depends only on a clock that all players
// share, so nothing about them has to be sent.
import * as THREE from '../vendor/three.js';
import { clamp, lerp, angDiff } from '../core/util.js';

const V = THREE.Vector3, wall = () => Date.now() / 1000 - 1.7e9;
export class Movers {
  constructor(w) { this.w = w; this.list = []; this.t = null; this.off = 0; }
  now() { return wall() + this.off; }
  // the host's clock counts; the quickest of its messages is the most exact one
  sync(t) { const e = t - wall(); if (!(Math.abs(e) < 1e7)) return; this.off = this.got && e < this.off ? this.off + (e - this.off) * .05 : e; this.got = true; }

  // draw something around its own origin and let it travel: pose(t, q, i) tells where number i is.
  // o: n how many, box [half width, y0, y1, front z, back z], ram damage in front, far, on(m, dt, d)
  make(draw, pose, o = {}) {
    const { w } = this, S = w.S, A = S.apart(draw, true), out = [], b = A.mesh.geometry.boundingSphere; for (const c of A.reg) w.ph.remove(c);
    for (let i = 0; i < (o.n ?? 1); i++) {
      const mesh = i ? S.twin(A.mesh) : A.mesh, m = { mesh, i, o, pose, q: { x: 0, y: -900, z: 0, yaw: 0, pitch: 0, roll: 0 }, v: new V(), R: b.radius + b.center.length(), in: false, new: true }; mesh.rotation.order = 'YXZ'; mesh.castShadow = o.shadow ?? true;
      m.C = A.reg.map(k => { const c = i ? { ...k, cells: [] } : k; c.mv = m; return { c, x: k.x, z: k.z, y0: k.y0, y1: k.y1, yaw: k.yaw ?? 0, ramp: k.ramp }; }); m.D = A.ladders.map(k => { const l = { ...k, mv: m, off: true }; S.ladders.push(l); return { l, x: k.x, z: k.z, y0: k.y0, y1: k.y1, yaw: k.yaw }; }); 
      m.P = []; for (const [L, T] of [[A.fires, w.fires], [A.smokes, w.smokes], [A.glow, null]]) for (const k of L) { const n = { ...k, p: new V(1e9, 0, 0) }; T?.push(n); m.P.push({ n, a: k.p, lamp: !T }); } w.group.add(mesh); this.list.push(m); out.push(m);
    } return o.n ? out : out[0];
  }
  update(dt) {
    const w = this.w, g = w.game, T = this.now(), e = this.t === null ? 99 : T - this.t, free = g && Math.abs((g.sl ?? 1) - 1) > .15; if (!this.list.length) return; if (free && this.t !== null) this.t += dt; else if (Math.abs(e) > 6) this.t = T; else this.t += dt * clamp(1 + e * .4, .6, 1.5); const cam = w.e.camera.position;
    for (const m of this.list) {
      const q = m.q, { x, y, z, yaw: a } = q; m.pose(this.t, q, m.i); const jump = m.new || Math.hypot(q.x - x, q.z - z) > 9; m.new = false; if (jump || dt < 1e-4) m.v.set(0, 0, 0); else m.v.set((q.x - x) / dt, (q.y - y) / dt, (q.z - z) / dt); const d = Math.hypot(q.x - cam.x, q.y - cam.y, q.z - cam.z); m.mesh.visible = d < (m.o.far ?? 1100); m.mesh.position.set(q.x, q.y, q.z); m.mesh.rotation.set(q.pitch, q.yaw, q.roll); if (m.P.length && m.mesh.visible && d < 190) { m.mesh.updateMatrixWorld(); for (const k of m.P) { k.n.p.copy(k.a).applyMatrix4(m.mesh.matrixWorld); if (k.lamp && d < 46) w.e.light(k.n.p, k.n.c, k.n.w * 9, k.n.r); } } else if (m.P.length && !m.mesh.visible) for (const k of m.P) k.n.p.y = -9999;
      let near = false; if (g && (m.C.length || m.D.length)) for (const p of g.people.values()) if ((p.p.x - q.x) ** 2 + (p.p.z - q.z) ** 2 < (m.R + 16) ** 2) { near = true; break; }
      if (near) this.solid(m); else if (m.in) { m.in = false; for (const k of m.C) w.ph.remove(k.c); for (const k of m.D) k.l.off = true; }
      if (near || m.had) this.carry(m, x, y, z, a, jump); if (near && m.o.ram && !jump) this.ram(m, dt); const h = m.o.hum; if (h && g && d < h[2] && (h[4] || m.v.lengthSq() > .1)) g.loop(h[0], h[1] * (1 - d / h[2]) ** 1.5, h[3] ?? 1); m.o.on?.(m, dt, d);
    }
  }
  // its solid parts and ladders where it is now
  solid(m) {
    const q = m.q, ph = this.w.ph, c = Math.cos(q.yaw), s = Math.sin(q.yaw), sp = Math.sin(q.pitch), sr = Math.sin(q.roll); m.in = true;
    for (const k of m.C) { const o = k.c, dy = q.y - k.z * sp + k.x * sr; o.y0 = k.y0 + dy; o.y1 = k.y1 + dy; if (k.ramp || Math.abs(sp) > .008 && o.k === 'b' && o.hz > .8 && Math.abs(k.yaw) < .1) o.ramp = [(k.ramp?.[0] ?? k.y1) + dy + o.hz * sp, (k.ramp?.[1] ?? k.y1) + dy - o.hz * sp]; else o.ramp = undefined; ph.carry(o, q.x + k.x * c + k.z * s, q.z - k.x * s + k.z * c, q.yaw + k.yaw); }
    for (const k of m.D) { const l = k.l, dy = q.y - k.z * sp + k.x * sr; l.off = false; l.x = q.x + k.x * c + k.z * s; l.z = q.z - k.x * s + k.z * c; l.y0 = k.y0 + dy; l.y1 = k.y1 + dy; l.yaw = q.yaw + k.yaw; }
  }
  // whoever stands on it comes along; who jumps off keeps its speed
  carry(m, x, y, z, a, jump) {
    const g = this.w.game, q = m.q, da = angDiff(a, q.yaw), c = Math.cos(da), s = Math.sin(da), B = m.o.box ?? [m.R, -m.R, m.R, m.R, -m.R]; m.had = false;
    for (const p of g.people.values()) {
      if (p.onM !== m) continue; if (jump || !p.alive || p.veh || p.has('fly')) { p.onM = null; continue; } const dx = p.p.x - x, dz = p.p.z - z, ox = q.x + dx * c + dz * s - p.p.x, oz = q.z - dx * s + dz * c - p.p.z, oy = q.y - y; p.p.x += ox; p.p.z += oz; p.p.y += oy; p.yaw += da; if (p.ns) { p.ns.x += ox; p.ns.y += oy; p.ns.z += oz; } if (p === g.me) { for (const v of [g.pl.foc, g.pl.pos]) { v.x += ox; v.y += oy; v.z += oz; } g.pl.yaw += da; } m.had = true;
      if (p.kind !== 'peer' && !p.ground && p.st !== 'climb') { const X = p.p.x - q.x, Z = p.p.z - q.z, C = Math.cos(q.yaw), N = Math.sin(q.yaw), lx = X * C - Z * N, lz = X * N + Z * C; if (Math.abs(lx) > B[0] + 1.3 || lz > B[3] + 1.6 || lz < B[4] - 1.6 || p.airT > 2.6) { p.v.x += m.v.x; p.v.z += m.v.z; p.onM = null; } }
    }
  }
  // in front of a train is no good place to be
  ram(m, dt) {
    const g = this.w.game, q = m.q, v = Math.hypot(m.v.x, m.v.z), B = m.o.box; if (v < 3 || !B) return; const C = Math.cos(q.yaw), N = Math.sin(q.yaw), f = m.v.x * N + m.v.z * C > 0 ? 1 : -1, F = f > 0 ? B[3] : -B[4], hit = (p, r) => { const X = p.x - q.x, Z = p.z - q.z, lx = X * C - Z * N, lz = (X * N + Z * C) * f; return Math.abs(lx) < B[0] + r && p.y < q.y + B[2] - .3 && p.y > q.y + B[1] - 1.6 && lz > F - 2.4 && lz < F + r + v * dt * 2.5 ? lx || .1 : 0; };
    for (const p of g.mine()) { if (!p.alive || p.onM === m) continue; const w = p.veh; if (w && w.driver === p) { const k = hit(w.p, w.def.r * .8); if (k && !(w.rt > g.t)) { w.rt = g.t + .7; w.hurt(m.o.ram * .8, w.p.clone()); w.sp *= -.4; g.snd('crash', w.p, 1); } continue; } const k = hit(p.p, .4); if (k && p.kt <= 0) { p.hurt(m.o.ram * clamp(v / 12, .4, 1.4), { type: 'crush' }); const s = Math.sign(k) * 4; p.knock(m.v.x * 1.1 + C * s, 6.5, m.v.z * 1.1 - N * s, 1.3); g.snd('thud', p.p, 1); } }
    if (g.host) for (const c of g.crea.list) if (c.alive && c.d.type === 'g' && !c.d.boss) { const k = hit(c.p, c.r); if (k && !(c.rt > g.t)) { c.rt = g.t + .8; c.hurt(m.o.ram * 5, null, { any: true, push: new V(m.v.x * .8, 6, m.v.z * .8) }); g.snd('thud', c.p, 1); } }
  }
  dispose() { for (const m of this.list) m.mesh.geometry.dispose(); this.list.length = 0; }
}

// a line through the land that knows its length: rails, a ship's course, a cable
export class Way {
  constructor(pts, { closed = false, step = 2 } = {}) {
    const c = new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : new V(...p)), closed, 'centripetal'); c.arcLengthDivisions = 1200; const n = this.n = Math.max(6, Math.round(c.getLength() / step)); this.len = c.getLength(); this.st = this.len / n; this.closed = closed; this.P = c.getSpacedPoints(n);
  }
  // the point s metres from the start; an open way goes on straight at both ends
  at(s, o = new V()) { const { P, n, st } = this; if (this.closed) s = (s % this.len + this.len) % this.len; const k = clamp(Math.floor(s / st), 0, n - 1); return o.lerpVectors(P[k], P[k + 1], s / st - k); }
  // something L long on two axles
  put(s, L, q) { const a = this.at(s - L / 2, _a), b = this.at(s + L / 2, _b); q.x = (a.x + b.x) / 2; q.y = (a.y + b.y) / 2; q.z = (a.z + b.z) / 2; q.yaw = Math.atan2(b.x - a.x, b.z - a.z); q.pitch = -Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)); q.roll = 0; return q; }
}
const _a = new V(), _b = new V();

// how far along something is at every moment: it speeds up, rolls, slows down and waits at its stops.
// back: it turns round at the end; gap: it stays away for so long before it comes again
export function timetable({ len, v = 10, a = 1.2, stops = [], wait = 12, back = false, gap = 0 }) {
  const X = [], st = .1, run = (S, from) => { let x = 0, sp = from; const L = [...S].sort((p, q) => p - q); let i = 0; while (i < L.length && L[i] < .5) { for (let k = 0; k < wait / st; k++) X.push(L[i]); sp = 0; i++; } while (x < len) { const d = i < L.length ? L[i] - x : 1e9; sp = Math.min(v, sp + a * st, d < 1e9 ? Math.sqrt(2 * a * d) + .06 : 1e9); x = Math.min(len, x + sp * st); if (d < 1e9 && L[i] - x < .08) { x = L[i++]; sp = 0; X.push(x); for (let k = 0; k < wait / st; k++) X.push(x); } else X.push(x); } };
  run(stops, stops.some(s => s < .5) ? 0 : v); if (back) { const n = X.length; run(stops.map(s => len - s), stops.some(s => s > len - .5) ? 0 : v); for (let i = n; i < X.length; i++) X[i] = len - X[i]; } for (let k = 0; k < gap / st; k++) X.push(X.at(-1)); const n = X.length, T = n * st;
  return { T, X, at(t) { t = (t % T + T) % T / st; const i = Math.floor(t), p = X[i % n], q = X[(i + 1) % n]; return Math.abs(q - p) > 5 ? p : lerp(p, q, t - i); }, dir(t) { t = (t % T + T) % T / st; const i = Math.floor(t); return Math.sign(X[(i + 1) % n] - X[i % n]); } };
}
