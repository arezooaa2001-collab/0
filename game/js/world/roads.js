// What stands along the roads of a world: planks where they cross water, a light every now and then,
// and a signpost with the names of all places where everybody starts.
import { clamp, lerp, TAU } from '../core/util.js';
import { num } from '../ui/text.js';
import { K, lamp, beacon } from './kit.js';
import { board, flag, pole } from './works.js';
import { wire } from './works2.js';
import { timetable } from './movers.js';
import { post, bench } from './places/more.js';
import { span } from './env/b.js';
import { WAYS } from './ways.js';

const shine = (S, x, y, z, c, r = 6, w = 2) => (S.glow ??= []).push({ p: S.world(x, y, z), c, r, w });
const mast = c => S => { S.m('metal', 0x9aa4a8).lathe(0, -.3, 0, [[.26, 0], [.24, .36], [.07, .42], [.055, 1.6], [.13, 1.64], [.13, 1.72], [.03, 1.76]], 12, { c: .15 }); beacon(S, 0, 1.84, 0, c, .1); shine(S, 0, 1.6, 0, c); };
const snow = S => { for (let i = 0; i < 6; i++) { S.m('paint', i & 1 ? 0xf2f0ea : 0xd8262f).cyl(0, i * .42 - .3, 0, .06, .42, 8, {}); } S.round(0, 0, 0, .1, 2.2); flag(S, .05, 2.2, 0, .62, .34, 0xff7a1a, { n: 4, tail: .5 }); lamp(S, 0, 2.32, 0, 0xffc070, 7, .09); };
const LOOK = {
  island: S => K.torch(S, 0, 0, 1.9), pirate: S => K.torch(S, 0, 0, 1.9), castle: S => K.torch(S, 0, 0, 2.1),
  lut: (S, i) => { if (i & 1) return K.torch(S, 0, 0, 1.9); S.m('stone', 0xb58f62); for (const [y, r] of [[.1, .5], [.45, .4], [.75, .3], [1.0, .2], [1.18, .12]]) S.g.sphere((y * 7 % 1 - .5) * .1, y, 0, r, 1.1, .55, 1, 9, 6); S.round(0, 0, 0, .4, 1.1); },
  jurassic: S => post(S, 2.7, 0xffb860), prairie: S => post(S, 2.6, 0xffb860), swamp: S => post(S, 2.5, 0xffa850),
  arctic: snow, alpine: snow, moon: mast(0x5ad0ff), mars: mast(0xff9a3a),
  volcano: S => { S.m('metal', 0x35302d).box(0, -.4, 0, .26, 2, .26, { c: 1, taper: .7 }); lamp(S, 0, 1.75, 0, 0xff6a2a, 9, .13); },
  deep: S => { S.m('metal', 0x7d8f94).tube([[0, -.4, 0], [0, 1, 0], [.12, 1.6, 0], [.36, 1.8, 0]], [.06, .05, .04, .04], 7); lamp(S, .42, 1.72, 0, 0x6affe8, 9, .15); },
  skyisles: S => { S.m('stone', 0x8d877c).box(0, -.3, 0, .46, 1.5, .46, { c: 1, taper: .8 }); S.m('crystal', 0x7fd8ff, 1.4).crystal(0, 1.15, 0, .7, .16); shine(S, 0, 1.4, 0, 0x7fd8ff); },
  cave: S => { S.m('crystal', 0x6ad0ff, 1.5); S.crystal(0, -.1, 0, 1.4, .2); S.crystal(.2, -.1, .1, .9, .15, .4, .1); S.crystal(-.2, -.1, 0, .8, .14, -.4, .2); S.round(0, 0, 0, .3, 1.2); shine(S, 0, .9, 0, 0x6ad0ff, 8, 2.6); },
  alien: S => { K.shroom(S, 1.9, 0x5affc8, 1.8); shine(S, 0, 1.2, 0, 0x5affc8, 7, 2.4); },
  sakura: S => K.lanternStone(S, 0, 0),
  persepolis: S => { S.m('ashlar', 0xb9a176).box(0, -.4, 0, .6, .7, .6, { c: 1 }); S.box(0, .3, 0, .4, 1.1, .4, { c: 1, taper: .85 }); S.lathe(0, 1.4, 0, [[.2, 0], [.36, .16], [.38, .3], [.3, .3], [.2, .2]], 12); (S.fires ??= []).push({ p: S.world(0, 1.66, 0), r: .25 }); }
};
const FOOT = { arctic: ['planks', 0x9a8468], alien: ['metal', 0x6f8f92], persepolis: ['ashlar', 0xb9a176], sakura: ['planks', 0x9a5a3a], volcano: ['rock', 0x4a4038], deep: ['metal', 0x8fa0a4] };

// a road that ends at the sea: a landing stage on either side and a raft that is pulled across on a rope
function crossing(w, [ax, az], id) {
  const p = w.places.find(q => q.id === id); if (!p) return; const wl = w.env.water.level, s = Math.sin(p.yaw), c = Math.cos(p.yaw); let B = null;
  for (const k of [0, .7, 1.1, 1.4]) { const dx = p.x + s * p.r * k - ax, dz = p.z + c * p.r * k - az, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d, dep = t => wl - w.t.heightAt(ax + ux * t, az + uz * t); let a = 0, b; while (a < d && dep(a) < 1.2) a += .5; b = a; while (b < d && dep(b) > 1.2) b += .5; if (a < 26 && b < d && b - a > 24 && (!B || b - a < B.b - B.a)) B = { a, b, ux, uz, far: b + 7 }; }
  if (!B) return; const yaw = Math.atan2(B.ux, B.uz), at = t => [ax + B.ux * t, az + B.uz * t], n0 = B.a + 5, n1 = B.far - B.b + 5, side = S => { S.m('bark', 0x5c442c); S.rod([2.6, -4, 0], [2.6, 2.5, 0], .14, 8); lamp(S, 2.6, 2.7, 0, 0xffb060, 10, .16); };
  for (const [t, y, n] of [[0, yaw, n0], [B.far, yaw + Math.PI, n1]]) { const [x, z] = at(t), dh = Math.max(.1, wl + .95 - w.t.heightAt(x, z)); w.put(x, z, y, 2, S => { K.pier(S, n, 2.8); S.m('planks', 0x7d6446).stairs(0, -dh - .1, -Math.max(.6, dh * .8), 2.6, dh + .18, Math.max(1.2, dh * 1.6)); S.shift(0, 0, n - .3); side(S); S.unshift(); }, { force: true, y: wl + .95 }); }
  const L = B.far - n1 - n0, D = L - 7.6, [mx, mz] = at(n0 + L / 2); if (D < 12) return; w.S.begin(mx, 0, mz, yaw); w.S.m('cloth', 0xb9a27a); wire(w.S, [2.6, wl + 3.1, -L / 2 - .3], [2.6, wl + 3.1, L / 2 + .3], L * .012, .035, 24); w.S.end();
  const tt = timetable({ len: D, v: 4.2, a: .6, stops: [0, D], wait: 9, back: true });
  w.mov.make(S => {
    S.m('planks', 0x8a6a48); for (let i = 0; i < 17; i++) S.box(0, -.12, -3.4 + i * .425, 4.1, .12, .39, { bottom: true }); S.solid(0, -.5, 0, 4.1, .5, 7.4); S.m('bark', 0x5a4129); for (const x of [-1.5, 0, 1.5]) S.rod([x, -.42, -3.7], [x, -.42, 3.7], .3, 9); S.m('planks', 0x6d4e30); S.rail(-2, -3.4, -2, 3.4, 0); S.rail(2, -3.4, 2, 3.4, 0);
    S.m('bark', 0x5a4129); for (const x of [-1.95, 1.95]) for (const z of [-2.2, 2.2]) { S.rod([x, 0, z], [x, 2.7, z], .07, 7); S.round(x, 0, z, .09, 2.7); } for (const z of [-2.2, 2.2]) S.rod([-1.95, 2.65, z], [1.95, 2.65, z], .05, 6); for (let i = 0; i < 8; i++) { S.m('cloth', i & 1 ? 0xf0e6d2 : 0xc9402e); const x0 = -2.2 + i * .55, y = x => 2.72 + (1 - (x / 2.2) ** 2) * .75, r = [[x0, y(x0), 2.6], [x0 + .55, y(x0 + .55), 2.6], [x0 + .55, y(x0 + .55), -2.6], [x0, y(x0), -2.6]]; S.poly(r); S.poly([...r].reverse()); }
    S.shift(-1.3, 0, 0, Math.PI / 2); bench(S, 0x7a5636); S.unshift(); K.barrel(S, 1.5, 0, -1.5, .8); K.crate(S, 1.45, 0, -.5, .7, .3); S.m('metal', 0x4a4d50); S.g.at(2.35, 2.1, 0, 0, 0, Math.PI / 2); S.g.cyl(0, -.05, 0, .3, .1, 14); S.g.pop(); S.rod([1.95, 1.95, -2.2], [1.95, 1.95, 2.2], .05, 6); S.rod([1.95, 1.95, 0], [2.4, 2.1, 0], .05, 6); lamp(S, 0, 3.05, 0, 0xffc070, 9, .13); flag(S, -1.95, 3.5, 2.2, .9, .5, 0xf0b429, { tail: .4 }); S.m('bark', 0x5a4129).rod([-1.95, 2.6, 2.2], [-1.95, 3.6, 2.2], .035, 5);
  }, (t, q) => { const [x, z] = at(n0 + 3.8 + tt.at(t)); q.x = x; q.z = z; q.y = wl + 1.06 + Math.sin(t * .9) * .035; q.yaw = yaw; q.roll = Math.sin(t * .7) * .012; q.pitch = Math.sin(t * .8 + 1) * .008; }, { far: 700, box: [2.1, -.5, 2.8, 3.7, -3.7] });
}

export function roads(w, S) {
  const id = w.env.id, look = LOOK[id], wet = w.env.water && !w.env.under, wl = wet ? w.env.water.level : -1e9, h = (x, z) => w.t.heightAt(x, z), clear = (x, z, r) => !w.ph.near(x, z, r).some(c => w.ph.inside(c, x, z, r)); let k = 0;
  for (const [, hw, P, on] of WAYS[id] ?? []) {
    if (on) crossing(w, P.slice(-2), on);
    // points every metre, each with the direction of the road
    const L = []; for (let i = 2; i < P.length; i += 2) { const dx = P[i] - P[i - 2], dz = P[i + 1] - P[i - 1], l = Math.hypot(dx, dz) || 1, n = Math.max(1, Math.round(l)); for (let j = 0; j < n; j++) L.push([P[i - 2] + dx * j / n, P[i - 1] + dz * j / n, Math.atan2(dx, dz)]); } L.push([P.at(-2), P.at(-1), L.at(-1)?.[2] ?? 0]);
    // planks over the water
    for (let i = 0; i < L.length; i++) {
      if (h(L[i][0], L[i][1]) > wl + .08) continue; let a = i, b = i; while (b + 1 < L.length && (h(L[b + 1][0], L[b + 1][1]) < wl + .08 || b + 2 < L.length && h(L[b + 2][0], L[b + 2][1]) < wl + .08)) b++; a = Math.max(0, a - 2); b = Math.min(L.length - 1, b + 2); i = b; if (b - a < 3) continue;
      const Y = q => Math.max(wl + .46, h(q[0], q[1]) + .04), ya = Y(L[a]), yb = Y(L[b]), n = Math.max(1, Math.round((b - a) / 2.8)), W = Math.min(2.6, hw * 2 - .8), [m, c] = FOOT[id] ?? ['planks', 0x7d6446];
      // a wide stretch gets a proper bridge
      const [ax, az] = L[a], [bx, bz] = L[b], D = Math.hypot(bx - ax, bz - az); if (id !== 'swamp' && D > 9 && D > (b - a) * .9) {
        const up = Math.min(2.2, D * .065), yaw = Math.atan2(bx - ax, bz - az); span(w, ax, az, bx, bz, { w: W + .3, y0: ya, y1: yb, sag: -up, m, c }); S.begin((ax + bx) / 2, 0, (az + bz) / 2, yaw); S.m(m === 'planks' ? 'bark' : m, m === 'planks' ? 0x57432f : c); const k = Math.max(2, Math.round(D / 5)); for (let i = 1; i < k; i++) { const t = i / k, z = (t - .5) * D, y = lerp(ya, yb, t) + up * 4 * t * (1 - t), g = h(ax + (bx - ax) * t, az + (bz - az) * t) - .6; for (const s of [-1, 1]) S.rod([s * W * .5, g, z], [s * W * .46, y - .05, z], .13, 7); S.beam([-W * .55, y - .2, z], [W * .55, y - .2, z], .2, .2); } for (const z of [-D / 2, D / 2]) for (const s of [-1, 1]) { const y = z < 0 ? ya : yb; S.rod([s * (W / 2 + .15), y - .6, z], [s * (W / 2 + .15), y + 1.5, z], .11, 8); lamp(S, s * (W / 2 + .15), y + 1.66, z, 0xffb860, 8, .12); } S.end(); continue;
      }
      for (let j = 0; j < n; j++) { const p = L[Math.round(lerp(a, b, j / n))], q = L[Math.round(lerp(a, b, (j + 1) / n))], x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, l = Math.hypot(q[0] - p[0], q[1] - p[1]), y = lerp(ya, yb, (j + .5) / n), g = Math.min(-.4, h(x, z) - y - .5); S.begin(x, y + (j & 1) * .012, z, Math.atan2(q[0] - p[0], q[1] - p[1])); S.m(m, c).box(0, -.12, 0, W, .12, l + .3, { bottom: true }); S.solid(0, -.4, 0, W, .4, l + .3); S.m(m === 'planks' ? 'bark' : m, m === 'planks' ? 0x57432f : c); for (const s of [-1, 1]) { S.rod([s * W * .46, g, -l / 2], [s * W * .46, .92, -l / 2], .07, 6); S.rod([s * W * .46, .84, -l / 2], [s * W * .46, .84, l / 2], .035, 4); } S.end(); }
    }
    // lights at the side
    if (look) for (let i = 14; i < L.length - 6; i += 31) for (const s of k & 1 ? [1, -1] : [-1, 1]) { const [x, z, a] = L[i], X = x + Math.cos(a) * s * (hw + 1.1), Z = z - Math.sin(a) * s * (hw + 1.1), y = h(X, Z); if (y < wl + .1 || w.t.slopeAt(X, Z) > .55 || !clear(X, Z, .9) || w.onRoad(X, Z, .3)) continue; w.claim(X, Z, 1); S.begin(X, y, Z, a + (s > 0 ? -Math.PI / 2 : Math.PI / 2)); look(S, k); S.end(); k++; break; }
  }
  // the signpost: one arrow for each place, pointing straight at it
  const [sx, sz] = w.spawn, T = w.tower(sx, sz), f = T ? Math.atan2(T.x - sx, T.z - sz) : 0; let at = null; for (let i = 0; i < 120 && !at; i++) { const a = f + (i & 1 ? 1 : -1) * (.62 + (i % 40 >> 1) * .17), r = 5.6 + (i % 5) * .5 + (i / 40 | 0) * 2.6, x = sx + Math.sin(a) * r, z = sz + Math.cos(a) * r; if (h(x, z) > wl + (i < 40 ? .15 : -.9) && w.t.slopeAt(x, z) < .5 && clear(x, z, 1.3) && !w.onRoad(x, z, .5)) at = [x, z]; }
  if (!at || !w.places.length) return; const [x, z] = at, y = h(x, z), N = w.places.length; w.signpost = [x, y, z]; w.claim(x, z, 1.6); S.begin(x, y, z, 0); S.m('bark', 0x5a4129).cyl(0, -.5, 0, .1, 2.7 + N * .37, 9, { r0: .13 }); S.round(0, 0, 0, .15, 3); S.m('metal', 0xd9a83a); S.g.sphere(0, 2.26 + N * .37, 0, .13, 1, 1, 1, 9, 7); S.end();
  [...w.places].sort((a, b) => Math.hypot(b.x - x, b.z - z) - Math.hypot(a.x - x, a.z - z)).forEach((p, i) => {
    const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), a = Math.atan2(dx, dz), W = 1.95, H = .31, Y = y + 1.78 + i * .37, c = [0x8a5a34, 0x7d4f2c][i & 1], o = .06 + W / 2, X = x + dx / d * o, Z = z + dz / d * o, m = Math.round(d / 10) * 10; board(w, new w.group.position.constructor(X, Y, Z), a - Math.PI / 2, [`${p.fa} · ${num(m)} متر`, `${p.en} · ${m} m`], { w: W, h: H, bg: c, rim: false, far: 60, t: .03, glow: { moon: .55, cave: .5, deep: .5, volcano: .35, arctic: .3, alien: .35, swamp: .3 }[id] ?? .12 });
    S.begin(X, Y, Z, a - Math.PI / 2); S.m('planks', c); for (const s of [1, -1]) { const t = [[W / 2, -H / 2, s * .028], [W / 2 + .2, 0, s * .028], [W / 2, H / 2, s * .028]]; S.poly(s > 0 ? t : t.reverse()); } S.box(0, H / 2, 0, W, .018, .058); S.box(0, -H / 2 - .018, 0, W, .018, .058, { bottom: true }); S.end();
  });
}
