// Ships, carts and caravans: what travels between the places of a world.
import * as THREE from '../../vendor/three.js';
import { TAU, lerp, clamp, smooth } from '../../core/util.js';
import { W, hull, hullSolid, skin, sail, flag, lx, lz } from '../works.js';
import { hoop } from '../works2.js';
import { Way, timetable } from '../movers.js';
import { beasts } from '../beasts.js';
import { lamp } from '../kit.js';
import { arc } from './more.js';

const PI = Math.PI, V = THREE.Vector3;
// the cross-section of a hull at t (0 stern, 1 bow), from one rim round the keel to the other
export const section = (H, t, full = .62, m = 10) => arc(m, k => { const a = k * PI, c = Math.cos(a), s = Math.sin(a) ** full, y = H.G(t) - (H.G(t) - H.F(t)) * s; return [-Math.sign(c) * Math.abs(c) ** (full * .9) * H.B(t), y, H.z(t, y)]; });
// how wide the hull is at the height y
const wide = (H, t, y, full) => { const s = clamp((H.G(t) - y) / (H.G(t) - H.F(t)), 0, 1) ** (1 / full); return Math.sqrt(1 - s * s) ** (full * .9) * H.B(t); };

// a three-masted sailing ship. y = 0 is the waterline, the deck lies at about 2.6, the after deck at 5.4.
// o: c wood, sail colour, flag colour, ghost, furled, wreck (no sails, broken masts)
export function galleon(S, o = {}) {
  const l = o.l ?? 27, w = o.w ?? 7.4, f = .5, c = o.c ?? 0x5c3d24, G = o.ghost, dk = G ? 0x5f7470 : 0x94724c, gold = G ? 0x7fb8a8 : 0xc9983a; S.m('planks', c); const H = hull(S, { l, w, h: 5.6, d: 1.9, n: 20, m: 10, bow: .38, stern: .8, rise: .36, full: f, deck: 1.05, lean: .08, in: ['planks', dk], rim: ['planks', 0x3f2a1a], rt: .12 }); hullSolid(S, H, { n: 9 });
  // wales, gun ports and the guns behind them
  for (const [y, r, k] of [[2.3, .1, 0x3a2616], [1.0, .13, 0x3a2616], [3.05, .06, gold]]) { S.m(k === gold ? 'metal' : 'planks', k); for (const s of [-1, 1]) S.tube(arc(16, u => { const t = u * .97 + .005, Y = y + (H.G(t) - H.G(.42)) * .8; return [s * (wide(H, t, Y, f) + .02), Y, H.z(t, Y)]; }), r, 5); }
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const t = .26 + i * .115, y = 1.68 + (H.G(t) - H.G(.42)) * .8, x = wide(H, t, y, f), z = H.z(t, y); S.m('paint', 0x14100c).box(s * x, y - .3, z, .16, .6, .66); S.m('planks', 0x7a2418).box(s * (x + .1), y + .3, z, .5, .06, .66); if (!o.wreck) { S.m('metal', 0x2c2b29); S.g.at(s * (x - .1), y, z, s * PI / 2); lz(S, 0, 0, 0, [[.15, 0], [.11, .85], [.15, .9], [.15, 1.0], [.08, 1.0]], 10); S.g.pop(); } }
  // cabin and after deck
  const z0 = -l / 2 + .5, z1 = -l / 2 + 6.8, zc = (z0 + z1) / 2, cw = w * .80, top = 5.4; S.m('planks', new THREE.Color(c).multiplyScalar(1.25).getHex()).box(0, 1.8, zc, cw, top - 1.8, z1 - z0, { c: 1 }); S.m('planks', dk).box(0, top - .02, zc, cw + .3, .1, z1 - z0 + .3); S.m('metal', gold); for (const y of [3.0, 5.15]) { S.box(0, y, z0 - .04, cw + .1, .12, .1); for (const s of [-1, 1]) S.box(s * cw / 2, y, zc, .1, .12, z1 - z0); } S.m('glass', G ? 0x7affd0 : 0xffc070, 1.5); for (let i = 0; i < 4; i++) S.box((i - 1.5) * cw / 4.4, 3.4, z0 - .03, .82, 1.25, .1); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) S.box(s * cw / 2, 3.5, zc - 1.8 + i * 1.8, .1, .9, .7); S.m('planks', 0x3b2718).box(0, 2.7, z1, 1.0, 1.9, .1);
  S.m('planks', 0x6a4a2e); S.rail(-cw / 2, z0, cw / 2, z0, top); for (const s of [-1, 1]) S.rail(s * cw / 2, z0, s * cw / 2, z1, top); S.rail(-cw / 2, z1, 1.4, z1, top); S.m('planks', dk).stairs(2.15, 2.62, z1 + 1.55, 1.3, top - 2.62, -3); for (const x of [-cw * .42, 0, cw * .42]) lamp(S, x, top + 1.7, z0 - .25, G ? 0x6affc8 : 0xffb860, 11, .17); S.m('metal', 0x35302a); for (const x of [-cw * .42, 0, cw * .42]) S.rod([x, top, z0], [x, top + 1.6, z0 - .25], .04, 5);
  S.m('planks', 0x6a4a2e); S.box(0, top, z0 + 2.4, .24, 1.1, .24); S.g.at(0, top + 1.35, z0 + 2.62); S.m('planks', 0x7d5a38); hoop(S, 0, 0, 0, .55, .05, { n: 18 }); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; S.rod([0, 0, 0], [Math.cos(a) * .74, Math.sin(a) * .74, 0], .03, 4); } S.g.pop();
  // hatch, barrels, bowsprit and a golden figurehead
  S.m('planks', 0x5b422b).box(0, H.yd(.5) - .02, 1.9, 2.2, .3, 2, { c: 1 }); S.m('metal', 0x2c2b29); for (let i = -4; i <= 4; i++) S.box(i * .23, H.yd(.5) + .28, 1.9, .05, .05, 1.9); const yb = H.G(.97); S.m('bark', 0x6a4c30).rod([0, yb - 1.2, l / 2 - 1.4], [0, yb + 2.3, l / 2 + 6], .17, 8); S.m('metal', gold); S.g.at(0, yb - .7, l / 2 + .75, 0, .5); S.g.sphere(0, .5, .1, .22, 1, 1.2, 1, 10, 8); S.g.lathe(0, -.9, 0, [[.05, 0], [.3, .5], [.26, .9], [.12, 1.2]], 10); S.g.pop();
  // masts, yards, sails, shrouds
  const wood = 0x6a4c30, sc = o.sail ?? 0xe4d9bf, M = [[8.2, 16.5, .86], [.4, 19.8, 1], [-6.4, 14.2, .7]]; M.forEach(([z, h, k], m) => {
    const y0 = m === 2 ? top : H.yd(z / l + .5), hh = o.wreck ? h * [.55, .8, .4][m] : h; S.m('bark', wood).tube([[0, y0 - 1, z], [0, hh, z - hh * .02]], [.3 * k + .06, .1], 9); S.round(0, y0, z, .32, Math.min(6, hh - y0)); const Y = [y0 + (h - y0) * .36, y0 + (h - y0) * .66, y0 + (h - y0) * .93], L = [5.6 * k, 4.5 * k, 2.9 * k]; Y.forEach((y, i) => { if (y > hh - .2) return; const zz = z + .32; S.m('bark', wood).rod([-L[i], y, zz], [L[i], y, zz], .11, 6); S.m('cloth', sc); if (o.furled || o.wreck) { if (o.furled) lx(S, -L[i] * .9, y + .2, zz, [[.05, 0], [.24, .3], [.26, L[i] * .9], [.24, L[i] * 1.5], [.05, L[i] * 1.8]], 8); return; } const lo = i ? Y[i - 1] + .22 : m === 2 ? y0 + 2.4 : y0 + 1.5, lw = i ? L[i - 1] * .96 : L[0] * 1.02; sail(S, [-lw, lo, zz], [lw, lo, zz], [L[i] * .93, y - .1, zz], [-L[i] * .93, y - .1, zz], (y - lo) * .3, { free: .35 }); });
    if (o.wreck) return; S.m('metal', 0x2a241c); for (const s of [-1, 1]) { const t = z / l + .5, X = H.B(t) * .98, yr = H.G(t); for (let i = 0; i < 4; i++) S.rod([s * X, yr, z - 1.6 + i * .75], [s * .12, Y[1] - .2, z - .2], .022, 3); for (let i = 1; i < 8; i++) { const u = i / 9, q = [lerp(s * X, s * .12, u), lerp(yr, Y[1], u)]; S.rod([q[0], q[1], lerp(z - 1.6, z - .2, u)], [q[0], q[1], lerp(z + .65, z - .2, u)], .016, 3); } } S.rod([0, hh - .2, z], m === 0 ? [0, yb + 2.2, l / 2 + 5.8] : [0, M[m - 1][1] * .72, M[m - 1][0]], .025, 3);
  });
  if (!o.wreck && !o.furled) { S.m('cloth', sc); for (const k of [0, 1]) sail(S, [0, 6.0 + k * .9, 9.4 + k * 2.4], [0, yb + 1.3 + k * .7, l / 2 + 2.6 + k * 2.6], [0, 12.8 + k * 1.6, 8.9 + k * .9], [0, 12.9 + k * 1.6, 8.8 + k * .9], .5, { tri: 1, free: .5 }); }
  // look-out on the main mast
  if (!o.wreck) { const y = 12.9, z = -.55; S.m('planks', 0x7d5a38).lathe(0, y, z, [[.55, 0], [.95, .15], [1.05, 1.1]], 14, { flat: true }); S.lathe(0, y, z, [[1.0, 1.1], [.9, .15], [.05, .14]], 14, { flat: true }); S.round(0, y - .1, z, 1.0, .25); S.m('bark', wood); S.ladder(0, .62, H.yd(.5), y + .2); flag(S, 0, 19.7, .1, 2.6, 1.5, o.flag ?? 0x15130f, { tail: .3 }); flag(S, 0, 14, -6.6, 1.8, 1, o.flag2 ?? 0xd8344a, { tail: .5 }); }
  // rope ladders on both sides
  for (const s of [-1, 1]) { const t = .47, X = H.B(t) + .16; S.shift(s * X, 0, H.z(t, 2), s * PI / 2); S.m('planks', 0x7d5a38); S.ladder(0, 0, -1.4, H.G(t) + .1); S.unshift(); } return H;
}

// what is left of a ship on the beach: keel and ribs, planks only between t0 and t1
export function ribs(S, o = {}) {
  const l = o.l ?? 22, w = o.w ?? 6.6, h = o.h ?? 5, d = .6, H = hull(S, { l, w, h, d, bare: true, inside: false, rim: false, bow: .38, stern: .7, rise: .3, full: .55 }), n = o.n ?? 15; S.m('planks', o.c ?? 0x6b5137); S.tube(arc(12, t => [0, H.F(t) + .1, H.z(t, H.F(t))]), .24, 6);
  for (let i = 0; i < n; i++) { const t = .03 + i / (n - 1) * .93, P = section(H, t, .55, 14), k = o.whole ? 1 : (.55 + .45 * Math.abs(Math.sin(i * 2.3))), a = Math.round((1 - k) * 5), b = Math.round((1 - (.5 + .5 * Math.abs(Math.sin(i * 1.7 + 1)))) * 5) * (o.whole ? 0 : 1); S.tube(P.slice(a, P.length - b), .15, 5); }
  if (o.planks) { S.m('planks', o.pc ?? 0x5c4630); const [t0, t1, j0 = 0, j1 = 14] = o.planks; const R = arc(10, u => section(H, lerp(t0, t1, u), .55, 14).slice(j0, j1 + 1)); skin(S, R, { two: true }); } for (const [t, s] of [[.2, 1], [.5, -1], [.8, 1]]) { S.round(H.B(t) * s * .8, 0, H.z(t, 1), .6, 3); } S.solid(0, -.5, 0, .8, .9, l * .9); return H;
}

// a ship that calls at landing stages. stops: shares of the course
export function liner(w, draw, pts, stops, o = {}) {
  const way = new Way(pts.map(([x, z]) => new V(x, 0, z)), { closed: true, step: 4 }), tt = timetable({ len: way.len, v: o.v ?? 5, a: o.a ?? .35, stops: stops.map(s => s * way.len), wait: o.wait ?? 16 }), N = o.n ?? 1; w.mov.make(draw, (t, q, i) => { way.put(tt.at(t + i / N * tt.T), o.L ?? 6, q); q.y = Math.max(w.wl(q.x, q.z), w.t.heightAt(q.x, q.z) + (o.keel ?? 1)) + Math.sin(t * .8 + i) * .1; q.roll = Math.sin(t * .6 + i) * .035; q.pitch = Math.sin(t * .9 + i * 3) * .025; }, { n: N, far: 1000, box: o.box ?? [1.6, 0, 3, 5, -5], hum: o.hum }); return { way, tt };
}

// wooden cart: y = 0 is the ground. awning: with a round cloth roof; load: 'hay' | 'sacks' | 'barrels'
export const wagon = (o = {}) => S => {
  const c = o.c ?? 0x7a5636, wd = 1.7, L = 3.5; S.m('planks', c).box(0, .92, 0, wd, .12, L, { bottom: true, c: 1 }); for (const s of [-1, 1]) { S.box(s * wd / 2, 1.04, 0, .08, .55, L, { bottom: true }); S.solid(s * wd / 2, 1, 0, .1, .6, L, 0, { rail: 1, noray: 1 }); S.box(0, 1.04, s * L / 2, wd, .55, .08, { bottom: true }); } S.m('bark', 0x5b412a); for (const s of [-1, 1]) S.rod([s * .42, .95, L / 2 - .2], [s * .5, 1.05, L / 2 + 2.6], .05, 6); for (const z of [-1.1, 1.1]) S.rod([-.8, .62, z], [.8, .62, z], .06, 6); S.m('planks', c).box(0, 1.5, L / 2 - .1, wd * .9, .08, .5, { bottom: true });
  if (o.awning) { S.m('cloth', o.awning); const n = 10; skin(S, [L / 2 - .5, .4, -.5, -L / 2 + .02].map((z, i) => arc(n, u => { const a = u * PI; return [Math.cos(a) * wd * .56, 1.55 + Math.sin(a) * 1.35 - (i % 3 ? .05 : 0), z]; })), { two: true }); S.m('bark', 0x5b412a); for (const z of [L / 2 - .5, -L / 2 + .02]) S.tube(arc(10, u => [Math.cos(u * PI) * wd * .55, 1.5 + Math.sin(u * PI) * 1.33, z]), .035, 4); }
  const R = S.R; if (o.load === 'hay') { S.m('dry', 0xb89a4e); S.g.sphere(0, 1.5, -.2, 1, .95, .75, 1.55, 14, 9); S.solid(0, 1, -.2, 1.5, 1.1, 2.6); } else if (o.load === 'sacks') { for (let i = 0; i < 9; i++) { S.m('cloth', [0xb9a27a, 0xa88c62, 0xc4b08a][i % 3]); S.g.sphere((i % 3 - 1) * .5, 1.28 + (i > 5 ? .35 : 0), -1.1 + (i / 3 | 0) % 3 * .75, .34, 1, .8, 1.15, 9, 7); } } else if (o.load === 'barrels') for (let i = 0; i < 6; i++) { S.m('planks', 0x7d5a38).lathe((i & 1 ? .4 : -.4), 1.04, -1.15 + (i >> 1) * .85, [[.26, 0], [.34, .35], [.34, .5], [.26, .85], [0, .86]], 12); S.m('metal', 0x5b5a55); for (const y of [.2, .62]) S.g.lathe((i & 1 ? .4 : -.4), 1.04 + y, -1.15 + (i >> 1) * .85, [[.325, 0], [.33, .06]], 12, { flat: true }); } if (o.lamp !== false) lamp(S, wd * .5 + .12, 1.75, L / 2 - .1, 0xffb860, 8, .12);
};
export const cartwheels = (r, wd, c = 0x6a4a2c) => S => { for (const s of [-1, 1]) { S.m('planks', c); S.g.at(s * wd / 2, 0, 0, PI / 2); hoop(S, 0, 0, 0, r - .05, .055, { n: 20, seg: 5 }); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; S.rod([0, 0, 0], [Math.cos(a) * (r - .05), Math.sin(a) * (r - .05), 0], .026, 4); } S.g.pop(); S.m('metal', 0x4a4a48); lx(S, s * wd / 2 - .09, 0, 0, [[0, 0], [.1, 0], [.1, .18], [0, .18]], 8, { flat: true }); } };

// animals and carts one behind the other on a closed course over the land.
// parts: { back: metres behind the first, side, len } and either kind (an animal) with load (drawn on its
// back), or draw (a cart) with wheels [[z, radius, track]]. o: v, n caravans, stops (shares of the course)
export function caravan(w, pts, parts, o = {}) {
  const way = new Way(pts.map(([x, z]) => new V(x, 0, z)), { closed: true, step: 3 }), N = o.n ?? 1, v = o.v ?? 1.7, tt = o.stops ? timetable({ len: way.len, v, a: .7, stops: o.stops.map(s => s * way.len), wait: o.wait ?? 15 }) : null, T = tt?.T ?? way.len / v, at = (t, i) => tt ? tt.at(t + i / N * T) : (t + i / N * T) * v;
  const pose = (p, t, q, i) => { const L = p.len ?? 1.8, s = at(t, i) - (p.back ?? 0); way.put(s, L, q); const c = Math.cos(q.yaw), n = Math.sin(q.yaw), sd = p.side ?? 0; q.x += c * sd; q.z -= n * sd; const a = w.t.heightAt(q.x - n * L / 2, q.z - c * L / 2), b = w.t.heightAt(q.x + n * L / 2, q.z + c * L / 2); q.y = (a + b) / 2; q.pitch = -Math.atan2(b - a, L); q.roll = 0; return s; };
  for (const p of parts) if (p.kind) { beasts(w, p.kind, N, (t, q, i) => { pose(p, t, q, i); }, { size: p.size, gains: p.gain ? [p.gain] : undefined, far: o.far }); w.mov.make(S => { p.load?.(S); S.round(0, 0, .35, .5, 1.7); S.round(0, 0, -.45, .5, 1.7); }, (t, q, i) => { pose(p, t, q, i); q.y += Math.abs(Math.sin(at(t, i) * 2.2 + (p.back ?? 0))) * (p.bob ?? .04); }, { n: N, far: o.far ?? 240 }); }
    else { w.mov.make(p.draw, (t, q, i) => { pose(p, t, q, i); }, { n: N, far: 420, box: [.9, .9, 3, 2.2, -2.2], hum: p.hum }); for (const [z, r, tr] of p.wheels ?? []) w.mov.make(cartwheels(r, tr), (t, q, i) => { const s = pose(p, t, q, i), c = Math.cos(q.yaw), n = Math.sin(q.yaw), sp = Math.sin(q.pitch); q.x += n * z; q.z += c * z; q.y += r - sp * z; q.pitch = s / r % TAU; }, { n: N, far: 200, shadow: false }); }
  for (let s = 0; s < way.len; s += 7) { const p = way.at(s); w.claim(p.x, p.z, o.clear ?? 2.6); } return { way, at };
}
// two horses side by side in front of a cart
export const team = (draw, o = {}) => [{ kind: 'horse', side: -.62, back: 0, gain: o.gain ?? [1, 1, 1], len: 1.7 }, { kind: 'horse', side: .62, back: .1, gain: o.gain2 ?? [.62, .5, .42], len: 1.7 }, { draw, back: 4.6, len: 2.4, wheels: [[1.1, .62, 1.9], [-1.1, .62, 1.9]] }];

// a swan on the water
export const swan = S => { S.m('cloth', 0xf4f2ec); S.g.sphere(0, .16, 0, .34, .85, .62, 1.5, 12, 8); for (const s of [-1, 1]) { S.g.at(s * .2, .3, -.08, 0, .16, s * -.2); S.g.sphere(0, 0, 0, .3, .45, .5, 1.45, 9, 6); S.g.pop(); } S.tube([[0, .2, .42], [0, .42, .62], [0, .78, .55], [0, 1.02, .56], [0, 1.05, .7]], [.12, .085, .06, .06, .07], 8, { cap: true }); S.g.sphere(0, 1.05, .7, .09, 1, .9, 1.2, 8, 6); S.m('paint', 0xe07a1c); S.g.at(0, 1.02, .78, 0, PI / 2 + .15); S.g.lathe(0, 0, 0, [[.045, 0], [.01, .17]], 6); S.g.pop(); S.m('dark', 0x15130f); for (const s of [-1, 1]) S.g.sphere(s * .06, 1.08, .76, .02, 1, 1, 1, 5, 4); };
