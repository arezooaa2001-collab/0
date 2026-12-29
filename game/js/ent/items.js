// Pick-ups: glowing things lying around the world and dropped by enemies.
import * as THREE from '../vendor/three.js';
import { sdfMesh } from '../gfx/sdf.js';
import { RNG, TAU } from '../core/util.js';

const V = THREE.Vector3, rnd = Math.random;
export const ITEMS = {
  heal: { fa: 'سلامتی', en: 'Health', c: 0xff3b3b, g: [4, .5, .4], use: p => p.heal(45) },
  shield: { fa: 'سپر', en: 'Shield', c: 0x37b7ff, g: [.5, 2.4, 5], use: p => { p.sh = Math.min(150, p.sh + 60); } },
  speed: { fa: 'سرعت', en: 'Speed', c: 0xffc31f, g: [5, 3, .4], use: p => p.mod('speed', 1.45, 14) },
  power: { fa: 'قدرت دوبرابر', en: 'Double power', c: 0xff6a1f, g: [6, 2, .3], use: p => p.mod('power', 2.2, 16) },
  jump: { fa: 'پرش بلند', en: 'High jump', c: 0x4fe06a, g: [.8, 4.4, 1], use: p => { p.mod('jump', 2.4, 18); p.mod('nofall', 1, 20); } },
  star: { fa: 'ستاره', en: 'Star', c: 0xffd94a, g: [5, 4, .8], use: (p, g) => g.score(p, 60) },
  hook: { fa: 'شارژ قلاب', en: 'Hook charge', c: 0xc9d3da, g: [2, 2.4, 2.8], use: p => { p.hooks = Math.min(5, (p.hooks ?? 0) + 2); } }
};
const box = (x, y, z, a, b, c, col, o) => ({ t: 'box', p: [x, y, z], s: [a, b, c], r: .03, c: col, ...o });
let shapes = null;
function shape(k) {
  shapes ??= {}; if (shapes[k]) return shapes[k]; const d = ITEMS[k], mk = (g, m) => { const x = new THREE.Mesh(g, m); x.castShadow = true; return x; }; const M = new THREE.MeshStandardMaterial({ color: d.c, emissive: d.c, emissiveIntensity: .55, roughness: .28, metalness: .15 }), W = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: .4 }), G = new THREE.Group();
  if (k === 'heal') { G.add(mk(new THREE.BoxGeometry(.5, .36, .22), W)); const a = mk(new THREE.BoxGeometry(.26, .09, .24), M), b = mk(new THREE.BoxGeometry(.09, .26, .24), M); G.add(a, b); const h = mk(new THREE.TorusGeometry(.09, .02, 6, 12, Math.PI), W); h.position.y = .18; G.add(h); }
  else if (k === 'shield') { const s = new THREE.Shape(); s.moveTo(0, .32); s.quadraticCurveTo(.16, .24, .28, .24); s.quadraticCurveTo(.30, -.08, 0, -.34); s.quadraticCurveTo(-.30, -.08, -.28, .24); s.quadraticCurveTo(-.16, .24, 0, .32); G.add(mk(new THREE.ExtrudeGeometry(s, { depth: .08, bevelSize: .02, bevelThickness: .02, bevelSegments: 2 }).translate(0, 0, -.04), M)); }
  else if (k === 'speed') { const s = new THREE.Shape([[.04, .36], [-.2, -.02], [-.02, -.02], [-.08, -.36], [.2, .06], [.02, .06]].map(p => new THREE.Vector2(...p))); G.add(mk(new THREE.ExtrudeGeometry(s, { depth: .08, bevelSize: .015, bevelThickness: .015, bevelSegments: 2 }).translate(0, 0, -.04), M)); }
  else if (k === 'star') { const p = []; for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + Math.PI / 2, r = i & 1 ? .14 : .34; p.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)); } G.add(mk(new THREE.ExtrudeGeometry(new THREE.Shape(p), { depth: .08, bevelSize: .03, bevelThickness: .03, bevelSegments: 2 }).translate(0, 0, -.04), M)); }
  else if (k === 'jump') { for (const y of [-.12, .1]) { const s = new THREE.Shape([[-.28, -.1], [0, .16], [.28, -.1], [.28, -.24], [0, .02], [-.28, -.24]].map(p => new THREE.Vector2(...p))); const m = mk(new THREE.ExtrudeGeometry(s, { depth: .1, bevelSize: .015, bevelThickness: .015, bevelSegments: 1 }).translate(0, 0, -.05), M); m.position.y = y + .04; G.add(m); } }
  else if (k === 'power') { G.add(mk(new THREE.OctahedronGeometry(.3, 0).scale(.75, 1.15, .75), M)); }
  else { G.add(mk(new THREE.TorusGeometry(.16, .035, 8, 18, 4.4), M)); const m = mk(new THREE.CylinderGeometry(.035, .035, .34, 8), M); m.position.set(0, .28, 0); G.add(m); } return shapes[k] = G;
}
export class Items {
  constructor(g) { this.g = g; this.list = []; this.n = 0; }
  add(k, x, z, o = {}) { if (!ITEMS[k]) return null; const w = this.g.w, i = { k, d: ITEMS[k], id: o.id ?? this.g.nid(), p: new V(x, o.y ?? w.ph.floor(x, z, w.height(x, z) + 1, .5), z), t: rnd() * 9, ttl: o.ttl ?? 0, back: o.back ?? 0, off: 0 }; if (!w.env.under && w.water.level > i.p.y && o.y === undefined && w.water.mode !== 4) i.p.y = w.water.level; i.m = shape(k).clone(); w.group.add(i.m); this.list.push(i); return i; }
  // some near every tower, some on top, some in the open; the same places and names for everybody who is here
  stock() { const g = this.g, w = g.w, R = new RNG((g.seed ?? 1) + 77), K = ['heal', 'shield', 'speed', 'power', 'jump', 'star', 'hook']; for (const t of w.towers) { this.add(R.pick(['heal', 'shield', 'hook']), t.x + (R.next() - .5) * 2, t.z - 1 + (R.next() - .5) * 1.4, { y: t.y + t.H, back: 60, id: 'st' + this.list.length }); } for (let i = 0; i < 16; i++) { const s = w.spot(w.spawn[0], w.spawn[1], 12, 110, { water: false, rng: R }), k = R.pick(K); if (s) this.add(k, s.x, s.z, { back: 45, id: 'so' + i }); }
    for (let i = 0; i < 20; i++) { const a = R.next() * TAU, r = 120 + Math.sqrt(R.next()) * (w.R0 - 145), s = w.spot(Math.cos(a) * r, Math.sin(a) * r, 0, 26, { water: false, rng: R }), k = R.pick(K); if (s) this.add(k, s.x, s.z, { back: 45, id: 'sf' + i }); } for (const p of w.places) for (const [i, [x, z, y]] of p.gifts.entries()) this.add(R.pick(['star', 'power', 'shield', 'heal']), x, z, { y, back: 90, id: 'sp' + p.i + i }); }
  drop(p, big) { const k = ['heal', 'heal', 'star', 'star', 'power', 'speed', 'shield', 'hook'], n = big ? 4 : rnd() < .34 ? 1 : 0; for (let i = 0; i < n; i++) { const q = this.add(k[rnd() * k.length | 0], p.x + (rnd() - .5) * 3, p.z + (rnd() - .5) * 3, { ttl: 22 }); if (q) this.g.net?.cast('it', { k: q.k, i: q.id, x: +q.p.x.toFixed(2), z: +q.p.z.toFixed(2), t: 22 }); } }
  update(dt, cam) {
    const g = this.g; for (let i = this.list.length - 1; i >= 0; i--) { const q = this.list[i]; q.t += dt; if (q.off > 0) { q.off -= dt; if (q.off <= 0) { q.m.visible = true; g.w.fx.magic(q.p, q.d.g, .5, 8); } continue; } if (q.ttl && (q.ttl -= dt) <= 0) { this.take(i); continue; } const D = cam.distanceToSquared(q.p); q.m.visible = D < 12000; if (q.m.visible) { q.m.position.set(q.p.x, q.p.y + .62 + Math.sin(q.t * 2.2) * .1, q.p.z); q.m.rotation.y = q.t * 1.7; if (q.ttl && q.ttl < 4) q.m.visible = Math.sin(q.t * 14) > 0; if (D < 1600 && rnd() < dt * 3) g.w.fx.p({ x: q.p.x + (rnd() - .5) * .6, y: q.p.y + .3, z: q.p.z + (rnd() - .5) * .6, vy: .7, s: .05, s1: .01, life: 1.1, c: [...q.d.g, .8], c1: [...q.d.g, 0], em: 1, cell: 12 }); }
      for (const p of g.mine()) if (p.alive && Math.abs(p.p.y - q.p.y) < 2.2 && Math.hypot(p.p.x - q.p.x, p.p.z - q.p.z) < (p.veh ? 2.6 : 1.25) * Math.max(1, p.size)) { q.d.use(p, g); g.w.fx.magic(q.p, q.d.g, .7, 12); g.snd(q.k === 'star' ? 'coin' : 'pickup', q.p, .8); g.emit('pickup', p, q.k); if (g.net) g.net.took(q.id); this.take(i, true); break; } }
  }
  take(i, used) { const q = this.list[i]; if (used && q.back) { q.off = q.back; q.m.visible = false; return; } q.m.removeFromParent(); this.list.splice(i, 1); }
  taken(id) { const i = this.list.findIndex(q => q.id === id); if (i >= 0) this.take(i, true); }
  clear() { for (const q of this.list) q.m.removeFromParent(); this.list.length = 0; }
}
