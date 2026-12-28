// Things that fly and hit: tank shells, rockets, cannon balls, fireballs, lasers, arrows, rocks.
// Each one is a point with a drawn trail; who it can hurt depends on who fired it.
import * as THREE from '../vendor/three.js';
import { clamp, damp, oops, TAU } from '../core/util.js';
import { makeRock } from '../gfx/trees.js';

const V = THREE.Vector3, rnd = Math.random, _a = new V(), _b = new V(), _d = new V();
// c: glow colour (HDR), s: drawn size, solid: colour of a real little body, hot: burning trail
const LOOK = {
  shell: { c: [6, 3, .8], s: .22, trail: .5, boom: 1 }, ball: { solid: 0x1c1c1e, s: .32, boom: 1, smoke: 1 }, rocket: { c: [7, 3, .6], s: .26, smoke: 1, boom: 1, fire: 1 }, torpedo: { solid: 0x39424a, s: .28, bub: 1, boom: 1 }, star: { c: [5, 3.8, 1.2], s: .34, spark: 1, magic: [6, 4.2, 1.4] },
  laser: { c: [9, .8, .35], s: .07, long: 2.4 }, fireball: { c: [7, 2.3, .3], s: .85, fire: 1, boom: 1 }, rock: { solid: 0x6d645a, s: .75, dust: 1, boom: 0 }, arrow: { solid: 0x3b2c1c, s: .035, long: 1.1 }, boulder: { solid: 0x5c544c, s: 1.5, dust: 1, boom: 0 }, bomb: { solid: 0x23272a, s: .5, boom: 1 }, lava: { c: [6, 1.6, .15], s: .7, fire: 1, boom: 1 }, ice: { c: [.8, 2, 3.2], s: .5, spark: 1, magic: [.8, 2.4, 4] }, meteor: { c: [7, 2.6, .5], s: 1.4, fire: 1, boom: 1, smoke: 1 }, plasma: { c: [1.2, 5, 7], s: .5, spark: 1, magic: [1, 4, 6] }
};
const geos = {}; const geo = k => geos[k] ??= k === 'arrow' ? new THREE.CylinderGeometry(1, 1, 30, 5).rotateX(Math.PI / 2) : k === 'torpedo' ? new THREE.CapsuleGeometry(.8, 3.4, 4, 10).rotateX(Math.PI / 2) : k === 'bomb' ? new THREE.LatheGeometry([[0, -1.7], [.26, -1.62], [.46, -1.3], [.55, -.7], [.55, .1], [.42, .75], [.2, 1.25], [.2, 1.35], [.52, 1.42], [.52, 1.95], [.45, 1.95], [.45, 1.46], [0, 1.4]].map(q => new THREE.Vector2(...q)), 14) : k === 'ball' ? new THREE.SphereGeometry(1, 14, 10) : new THREE.DodecahedronGeometry(1, 1);
const mats = {}; const mat = c => mats[c] ??= new THREE.MeshStandardMaterial({ color: c, roughness: .75, metalness: .1 });

export class Shots {
  constructor(g) { this.g = g; this.list = []; this.gh = []; this.st = null; this.stones().catch(e => console.warn('stones', e)); }
  // falling stones are cut from the rock of this world
  async stones() { const V = this.g.w.veg, r = V.kinds.find(q => q.rock)?.rule ?? { tex: this.g.env.id === 'city' ? 'concrete' : 'rock' }, m = await V.rockMat(r); this.st = { m, g: [3, 8, 14].map(s => makeRock(s, V.noise, { d: 2, cuts: r.cuts })) }; }
  body(k, L) { const S = (k === 'boulder' || k === 'rock') && this.st; return S ? new THREE.Mesh(S.g[rnd() * 3 | 0], S.m) : new THREE.Mesh(geo(k), mat(L.solid)); }
  // {k, p, v, dmg, r (blast radius, 0 = direct hit only), from, foe, g, home, ttl}
  add(o) { const L = LOOK[o.k] ?? LOOK.shell, s = { ...o, p: o.p.clone(), v: o.v.clone(), t: 0, L, ttl: o.ttl ?? 6 }; if (L.solid !== undefined) { const m = s.m = this.body(o.k, L); m.scale.setScalar(L.s * (o.size ?? 1)); m.castShadow = true; m.position.copy(s.p); this.g.w.group.add(m); s.rx = rnd() * 6; } if (L.long) { s.tr = this.g.w.fx.ribbon({ pts: [s.p.clone(), s.p.clone()], w: L.s, c: L.c ?? [.3, .24, .16], add: L.solid === undefined, a: 1 }); } this.list.push(s); return s; }
  // only for show: something on its way to a marked spot, arriving after d seconds; up: height of the arc
  ghost(k, a, b, d, up = 0, size = 1) { const L = LOOK[k] ?? LOOK.shell, s = { k, L, a: a.clone(), b: b.clone(), d, up, size, t: 0, p: a.clone(), v: new V() }; if (L.solid !== undefined) { const m = s.m = this.body(k, L); m.scale.setScalar(L.s * size); m.castShadow = true; m.position.copy(a); this.g.w.group.add(m); } this.gh.push(s); return s; }
  ghosts(dt) { for (let i = this.gh.length - 1; i >= 0; i--) { const s = this.gh[i], u = (s.t += dt) / s.d; if (u >= 1) { this.gh.splice(i, 1); if (s.m) { if (s.k === 'arrow') { const m = s.m; m.position.copy(s.b); this.g.w.fx.after(5, () => m.removeFromParent()); } else s.m.removeFromParent(); } continue; } _b.copy(s.p); s.p.lerpVectors(s.a, s.b, u); s.p.y += Math.sin(u * Math.PI) * s.up; s.v.subVectors(s.p, _b).divideScalar(Math.max(dt, .001)); if (s.m) { s.m.position.copy(s.p); if (s.k === 'arrow') s.m.lookAt(_a.copy(s.p).add(s.v)); else if (s.k !== 'bomb') { s.m.rotation.x += dt * 4; s.m.rotation.z += dt * 2.5; } } this.trail(s, dt); } }
  update(dt) {
    this.ghosts(dt); for (let i = this.list.length - 1; i >= 0; i--) { const s = this.list[i]; if (!s) continue; try { this.fly(i, s, dt); } catch (e) { oops('shot ' + s.k, e); const j = this.list.indexOf(s); if (j >= 0) this.list.splice(j, 1); s.m?.removeFromParent(); } }
  }
  fly(i, s, dt) {
    const g = this.g, w = g.w; { const L = s.L; s.t += dt; if (s.t > s.ttl) { this.kill(i, s, null); return; } if (s.g) s.v.y -= s.g * dt; if (s.home && s.t > .12) { const sp = s.v.length(), t = g.crea.aim(s.p, _d.copy(s.v).normalize(), 60, .82); if (t) { t.mid(_a).sub(s.p).normalize(); _d.lerp(_a, 1 - Math.exp(-4.5 * dt)).normalize(); s.v.copy(_d).multiplyScalar(sp); } }
      const l = s.v.length() * dt; _d.copy(s.v).normalize(); let hit = null, ht = l + .05; if (!s.foe) { const c = g.crea.ray(s.p, _d, ht + (L.s ?? .2)); if (c) { hit = c; ht = Math.min(g.crea.rt, ht); } } else hit = this.people(s, _d, ht);
      const R = w.ph.ray(s.p, _d, ht, { ground: true, trees: true, skip: s.skip }); if (R.hit && R.t <= ht) { hit = R.c?.tower ? R.c : 'wall'; ht = R.t; } if (!hit && !w.env.under && s.k !== 'torpedo' && w.water.level > -500) { const lv = w.water.levelAt(s.p.x, s.p.z); if (s.p.y > lv && s.p.y + s.v.y * dt < lv) { hit = 'water'; ht = (s.p.y - lv) / Math.max(.001, -_d.y); } }
      s.p.addScaledVector(_d, Math.min(l, ht)); if (hit) { this.kill(i, s, hit); return; } if (s.m) { s.m.position.copy(s.p); if (s.k === 'arrow' || s.k === 'torpedo') s.m.lookAt(_a.copy(s.p).add(_d)); else { s.m.rotation.x += dt * 5; s.m.rotation.z += dt * 3; } } if (s.tr) { s.tr.pts[0].copy(s.p); s.tr.pts[1].copy(s.p).addScaledVector(_d, -Math.min(L.long, s.t * s.v.length())); } this.trail(s, dt);
    }
  }
  trail(s, dt) {
    const fx = this.g.w.fx, L = s.L, p = s.p, z = s.size ?? 1; if (L.c && !L.long) fx.p({ x: p.x, y: p.y, z: p.z, s: L.s * z * 1.3, s1: L.s * z * .4, life: .09, c: [...L.c, 1], c1: [...L.c, 0], em: 1, cell: 0 }); if (L.c && L.s > .3 && s.t % .1 < dt) this.g.e.light(p, new THREE.Color(L.c[0] / 9, L.c[1] / 9, L.c[2] / 9), 90, 16);
    if (L.fire && rnd() < dt * 70) fx.p({ x: p.x, y: p.y, z: p.z, vx: s.v.x * .1 + (rnd() - .5) * 2, vy: s.v.y * .1 + rnd(), vz: s.v.z * .1 + (rnd() - .5) * 2, s: L.s * z * .8, s1: L.s * z * .2, life: .3 + rnd() * .3, c: [5.4, 1.5, .15, .9], c1: [1.4, .2, .02, 0], em: 1, cell: 3 + (rnd() * 2 | 0), rv: 2 }); if (L.smoke && rnd() < dt * 45) fx.p({ x: p.x, y: p.y, z: p.z, vx: (rnd() - .5), vy: .5, vz: (rnd() - .5), s: .22 * z, s1: 1.1 * z, life: .9 + rnd() * .6, c: [.45, .43, .41, .4], c1: [.5, .5, .5, 0], cell: 1, wind: .4, drag: 1 }); if (L.bub && rnd() < dt * 60) fx.p({ x: p.x, y: p.y, z: p.z, vy: 1.2, vx: rnd() - .5, vz: rnd() - .5, s: .06, s1: .16, life: 1.2, c: [.7, .9, 1, .6], cell: 13 }); if (L.spark && rnd() < dt * 60) fx.p({ x: p.x, y: p.y, z: p.z, vx: (rnd() - .5) * 2, vy: (rnd() - .5) * 2, vz: (rnd() - .5) * 2, s: .07, s1: .01, life: .5, c: [...L.c, 1], c1: [...L.c, 0], em: 1, cell: 12 });
  }
  people(s, d, L) { for (const p of this.g.people.values()) { if (!p.alive || p === s.from) continue; const v = p.veh, h = v && !v.def.open ? v.def.h * v.scale : p.tall, r = v && !v.def.open ? v.def.r * v.scale : .45 * p.size, cy = p.p.y + h / 2, ox = p.p.x - s.p.x, oz = p.p.z - s.p.z, tc = clamp(ox * d.x + (cy - s.p.y) * d.y + oz * d.z, 0, L), x = s.p.x + d.x * tc - p.p.x, y = s.p.y + d.y * tc - cy, z = s.p.z + d.z * tc - p.p.z; if (Math.hypot(x, z) < r + (s.L.s ?? .2) && Math.abs(y) < h / 2 + .2) return p; } return null; }
  kill(i, s, hit) {
    this.list.splice(i, 1); if (s.m) s.m.removeFromParent(); if (s.tr) s.tr.dead = true; if (!hit) return; const g = this.g, w = g.w, fx = w.fx, p = s.p, L = s.L; if (hit === 'water') { fx.splash(p, Math.max(1.2, (s.r || 1) * .6)); }
    if (s.r) { if (L.magic) { fx.magic(p, L.magic, s.r * .55, 30); g.snd('zap', p, .7); } else if (L.boom) fx.boom(p, s.r, L.c && s.k === 'fireball' ? { chunks: 2 } : {}); else { fx.dust(p, s.r * 1.2); fx.shake(p, .35, 34); g.snd('crash', p, .9); for (let k = 0; k < 7; k++) fx.chunk(p, _a.set((rnd() - .5) * 8, 3 + rnd() * 5, (rnd() - .5) * 8), .15 + rnd() * .3, L.solid ?? 0x5a5148); }
      if (s.foe) { g.hurtArea(p, s.r * 1.05, s.dmg * (g.mods.foeDmg ?? 1), s.k, null, { knock: s.r > 3 ? 7 : 0 }); } else if (s.from && g.mine().includes(s.from)) { g.crea.blast(p, s.r, s.dmg, s.from); if (g.mods.pvp) g.hurtArea(p, s.r, s.dmg * .6, s.k, s.from); } if (g.host && hit?.tower) hit.tower.damage(s.foe ? s.dmg * .35 : 0, p); if (s.k === 'ice' && s.foe) for (const q of g.mine()) if (q.p.distanceTo(p) < s.r) q.mod('speed', .5, 3); return; }
    fx.sparks(p, 7, L.c ?? [3, 2.4, 1.6], 4); if (hit.p && hit.hurt && g.mine().includes(hit)) { if (hit.veh && !hit.veh.def.open) hit.veh.hurt(s.dmg, p); else hit.hurt(s.dmg * (g.mods.foeDmg ?? 1), { type: s.k, from: s.from }); } if (s.k === 'arrow' && hit === 'wall' && s.m) { const m = s.m; w.group.add(m); fx.after(6, () => m.removeFromParent()); }
  }
  clear() { for (const s of [...this.list, ...this.gh]) { s.m?.removeFromParent(); if (s.tr) s.tr.dead = true; } this.list.length = this.gh.length = 0; }
}

// velocity that carries a thrown thing from a to b with gravity g at the given speed
export function lob(a, b, speed, g, out = new V()) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, D = Math.hypot(dx, dz), T = Math.max(.25, D / speed); return out.set(dx / T, dy / T + .5 * g * T, dz / T); }
