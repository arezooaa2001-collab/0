// What people and animals leave in the air: breath that turns to mist in the cold, bubbles under water.
import * as THREE from '../vendor/three.js';
import { Q } from '../gfx/globals.js';
import { clamp, damp, lerp } from '../core/util.js';

const V = THREE.Vector3, _a = new V(), WARM = /bear|yeti|wolf|horse|camel|deer|moose|mammoth|bison|bull|cow|goat|ibex|sheep|lion|tiger|leopard|panther|dog|fox|gorilla|monkey|panda|elephant|rhino|hippo|boar|unicorn|donkey|zebra|raptor|trex|spino/, { sin, cos, hypot, random: rnd } = Math;

export class Air {
  constructor(g) { this.g = g; this.w = g.w; this.S = new Map(); this.frost = (g.w.env.snowy ?? 0) > .3 || g.w.env.id === 'arctic'; this.far = [90, 200, 420, 700][Q.level]; }
  // the rhythm of one pair of lungs; returns how much air leaves now (0–1)
  breath(id, run, dt) { let s = this.S.get(id); if (!s) this.S.set(id, s = { t: rnd(), e: 0, q: 0, n: 0 }); s.n = 0; s.e = damp(s.e, run, .35, dt); s.t += dt * lerp(.27, .74, s.e); const f = s.t % 1; s.out = f < .36 ? sin(f / .36 * Math.PI) : 0; return s; }
  update(dt) {
    const g = this.g, w = this.w, cam = g.e.camera.position, under = !!w.env.under, cold = !under && (this.frost || w.wx.cur.snow > .45); if (!cold && !under || dt <= 0) return; if (this.S.size > 80) this.S.clear();
    for (const p of g.people.values()) {
      const d2 = p.p.distanceToSquared(cam); if (!p.alive || !p.av || p.mo || d2 > this.far || p.has('invisible')) continue; const v = p.veh ? p.veh.v : p.v, s = this.breath(p.id, clamp(hypot(p.v.x, p.v.z) / 7.5, 0, 1) * (p.veh ? 0 : 1), dt); if (!s.out) continue;
      const z = p.size, yaw = p.veh ? p.av.root.rotation.y + (p.av.root.parent?.rotation?.y ?? 0) : p.yaw, X = sin(yaw), Z = cos(yaw); p.av.b.head.getWorldPosition(_a); this.puff(s, dt, _a.x + X * .11 * z, _a.y + .02 * z, _a.z + Z * .11 * z, X, Z, v, z, under);
    }
    for (const c of g.crea.list) { if (!c.alive || !WARM.test(c.k ?? '') || c.p.distanceToSquared(cam) > this.far * 1.6) continue; const s = this.breath(c.id, clamp(hypot(c.v.x, c.v.z) / 8, 0, 1), dt); if (!s.out) continue; c.muzzle(_a); this.puff(s, dt, _a.x, _a.y, _a.z, sin(c.yaw), cos(c.yaw), c.v, clamp(c.size * (c.d.h ?? 1.6) / 1.6, .5, 4), under); }
  }
  puff(s, dt, x, y, z, X, Z, v, k, under) {
    const fx = this.w.fx, e = .7 + s.e * .6;
    if (under) { s.q += dt * 13 * s.out; while (s.q > 1) { s.q--; const r = (.018 + rnd() * .04) * k; fx.p({ x: x + (rnd() - .5) * .07 * k, y, z: z + (rnd() - .5) * .07 * k, vx: v.x * .4 + X * .5 + (rnd() - .5) * .4, vy: .9 + rnd() * .9, vz: v.z * .4 + Z * .5 + (rnd() - .5) * .4, drag: .5, g: -.6, s: r, s1: r * 1.7, life: 1.6 + rnd() * 1.6, c: [.85, .95, 1, .75], c1: [.85, .95, 1, 0], cell: 13 }); } return; }
    s.q += dt * 24 * s.out * e; while (s.q > 1) { s.q--; const a = .5 * s.out * e; fx.p({ x, y, z, vx: v.x * .75 + X * (1.05 + rnd() * .5) * k ** .5 + (rnd() - .5) * .22, vy: .01 + rnd() * .11, vz: v.z * .75 + Z * (1.05 + rnd() * .5) * k ** .5 + (rnd() - .5) * .22, drag: 2.6, s: .05 * k, s1: (.27 + rnd() * .15) * k, life: 1.2 + rnd() * .7, c: [.95, .98, 1.04, a], c1: [.95, .98, 1.04, 0], em: .12, cell: 1 + (rnd() * 2 | 0), rv: (rnd() - .5) * .9, wind: .22, fin: .10 }); }
  }
}
