// Who leaves tracks: everybody on foot, hoof, paw and wheel, as long as the ground is soft enough.
// Sand and snow keep a deep print, soil and grass a faint one, asphalt none (only rubber of a skid and
// the wet soles of somebody who just came out of the water).
import * as THREE from '../vendor/three.js';
import { G, S } from '../gfx/globals.js';
import { PRINT as P, TRACK as T } from '../gfx/tracks.js';
import { FOES } from '../ent/creature.js';
import { clamp, angDiff } from '../core/util.js';

// how far something sinks in, the colour of the hollow, how strong its relief is
const NONE = [0, [1, 1, 1], 0], SNOW = [1, [.80, .87, .97], 1.25];
const SOFT = {
  snow: SNOW, beach: [.95, [.82, .76, .68], 1.1], dune: [.95, [.84, .77, .68], 1.1], soil: [.8, [.70, .64, .58], .9], dry: [.55, [.76, .70, .64], .65], meadow: [.44, [.62, .64, .54], .35], grass: [.44, [.62, .64, .54], .35], forest: [.62, [.68, .63, .58], .6], leaves: [.5, [.70, .64, .60], .5],
  gravel: [.42, [.76, .73, .70], .45], strata: [.22, [.80, .76, .73], .25], pale: [.75, [.78, .76, .74], .9], dark: [.5, [.66, .64, .64], .6], cracked: [.16, [.78, .76, .74], .2], coral: [.35, [.76, .72, .70], .35], rubble: [.22, [.76, .74, .72], .25], ice: [.14, [.90, .95, 1], .3]
};
const OWN = {
  moon: { soil: [1, [.72, .72, .73], 1.2], dry: [.95, [.72, .72, .73], 1.1], gravel: [.75, [.74, .74, .75], .9] }, mars: { soil: [.95, [.76, .68, .62], 1.1], gravel: [.6, [.76, .70, .66], .7] }, volcano: { gravel: [.85, [.66, .64, .63], 1], rubble: [.4, [.68, .66, .65], .5] }, swamp: { meadow: [.72, [.54, .52, .44], .8], forest: [.8, [.54, .50, .44], .85], soil: [.95, [.52, .48, .42], 1] }, prairie: { soil: [.85, [.68, .62, .54], .95] }, deep: { gravel: [.6, [.76, .75, .74], .7] }, arctic: { rock: [.10, [.9, .93, .97], .2] }
};
const STAY = { moon: 1e7, mars: 420, lut: 100, arctic: 170, alpine: 150, volcano: 120 };
// foot of every kind: [print, half width, half length, distance between left and right, legs], in hip heights
const FEET = {
  hoof: [P.hoof, .068, .076, .13, 4], cloven: [P.cloven, .052, .064, .13, 4], deer: [P.cloven, .045, .060, .11, 4], paw: [P.paw, .088, .090, .13, 4], small: [P.paw, .16, .20, .2, 4], bear: [P.paw, .13, .155, .25, 4], pad: [P.pad, .125, .135, .22, 4], tort: [P.pad, .24, .24, .9, 4], bird: [P.claw, .17, .20, .2, 2], web: [P.web, .26, .30, .4, 2],
  dino: [P.dino, .145, .175, .15, 2], slim: [P.dino, .13, .16, .16, 2], man: [P.bare, .088, .125, .12, 2], sole: [P.boot, .10, .14, .13, 2], mech: [P.plate, .20, .24, .3, 2], hand: [P.hand, .11, .14, .25, 4], point: [P.dot, .07, .07, 1.7, 8], croc: [P.web, .24, .26, 1.2, 4]
};
const WHO = {
  hoof: 'horse donkey zebra unicorn', cloven: 'cow bull camel giraffe', deer: 'deer doe reindeer gazelle sheep goat ibex boar pig grazer', paw: 'lion tiger leopard wolf hellwolf dog cat fox icefox', small: 'rabbit hare squirrel mouse puff capybara', bear: 'bear panda', pad: 'elephant longneck trike', tort: 'tortoise', bird: 'hen crane flamingo heron peacock owl crow gull pigeon dove sparrow eagle vulture ptero', web: 'duck swan penguin frog',
  dino: 'trex spino', slim: 'raptor compy', man: 'zombie skeleton yeti', sole: 'knight robot', mech: 'mech', hand: 'monkey gorilla', point: 'spider scorpion mantis crab', croc: 'croc'
};
const FOOT = {}; for (const k in WHO) for (const n of WHO[k].split(' ')) FOOT[n] = FEET[k];
// wheels, chains and skis: [to the side, half width, to the front, pattern, how deep]
const TYRES = {
  jeep: [[.88, .21, -1.1, T.tyre, 1], [-.88, .21, -1.1, T.tyre, 1]], buggy: [[.84, .19, -1.1, T.tyre, 1], [-.84, .19, -1.1, T.tyre, 1]], quad: [[.40, .19, -.77, T.tyre, .9], [-.40, .19, -.77, T.tyre, .9]], bike: [[0, .15, -.8, T.tyre, .9]], rover: [[.98, .19, -1.1, T.tyre, 1], [-.98, .19, -1.1, T.tyre, 1]], tractor: [[1.10, .46, -1.1, T.lug, 1.1], [-1.10, .46, -1.1, T.lug, 1.1]],
  tank: [[1.5, .44, -1.8, T.chain, 1.2], [-1.5, .44, -1.8, T.chain, 1.2]], drill: [[.95, .40, -1.2, T.chain, 1.1], [-.95, .40, -1.2, T.chain, 1.1]], snowmobile: [[0, .27, -.6, T.chain, 1], [.48, .09, .6, T.slide, .8], [-.48, .09, .6, T.slide, .8]], board: [[0, .20, -.55, T.slide, 1]], airboat: [[0, .85, -1.6, T.slide, .6]]
};
const V = THREE.Vector3, _a = new V(), _b = new V(), WET = [.52, .52, .53], RUBBER = [.40, .40, .41], { sin, cos, hypot, abs, min, max, atan2 } = Math;

export class Trail {
  constructor(g) { this.g = g; this.w = g.w; this.T = g.w.tracks; const L = g.w.t.o.layers, own = OWN[g.w.env.id] ?? {}; this.soft = [0, 1, 2, 3].map(i => own[L[i]?.t] ?? SOFT[L[i]?.t] ?? NONE); this.stay = STAY[g.w.env.id] ?? 80; this.sole = ['moon', 'mars'].includes(g.w.env.id) ? P.boot : P.shoe; this.o = { k: 0, c: [1, 1, 1], r: 0 }; this.near = (this.T?.feet.far ?? 0) * .7; }
  // what the ground at this place does with a foot
  ground(x, z) {
    const o = this.o, t = this.w.t, N = t.N, i = Math.round((x + t.half) / t.cell), j = Math.round((z + t.half) / t.cell); o.k = 0; if (i < 0 || j < 0 || i >= N || j >= N) return o; const M = t.M, q = (j * N + i) * 4, a = M[q] / 255, b = M[q + 1] / 255, d = M[q + 2] / 255, W = [max(0, 1 - a - b - d), a, b, d], c = o.c; let k = 0, r = 0, s = 0; c[0] = c[1] = c[2] = 0;
    for (let n = 0; n < 4; n++) { const L = this.soft[n], w = W[n] * (L[0] + .02); k += W[n] * L[0]; r += w * L[2]; s += w; for (let m = 0; m < 3; m++) c[m] += w * L[1][m]; } r /= s; for (let m = 0; m < 3; m++) c[m] /= s;
    const md = G[S.world * 4], tint = G[S.tint * 4 + 3], wet = G[2], snow = G[3]; if (snow > .05) { const e = min(1, snow * 1.3); k += (SNOW[0] - k) * e; r += (SNOW[2] - r) * e; for (let m = 0; m < 3; m++) c[m] += (SNOW[1][m] - c[m]) * e; } else if (wet > .3 && k > .2) { k = min(1, k * (1 + .5 * wet)); for (let m = 0; m < 3; m++) c[m] *= 1 - .22 * wet; } if (tint > .4 && (md === 2 || md === 3 || md === 4 || md === 8)) k *= .12; o.k = k > .06 ? k : 0; o.r = r; return o;
  }
  // does somebody whose middle is at p stand on the land itself (not on a floor, a bridge or in the water)
  on(p, x, z, m) { const w = this.w, h = w.height(x, z); return abs(w.height(p.x, p.z) - p.y) < m && (w.env.under || w.wl(x, z) < h + .04); }
  update(dt) {
    if (!this.T || !dt) return; const g = this.g, cam = g.e.camera.position, F = this.T.feet.far * .9, L = this.T.lines.far * .9; for (const p of g.people.values()) this.person(p, dt, cam, F); for (const c of g.crea.list) if (c.alive && c.rig && c.d.type === 'g' && c.ground !== false) this.walk(c, c.kind, (c.d.hip || 1) * c.size, (c.d.len || .3) * c.size, c.p, c.yaw, c.spd, dt, cam, F);
    for (const v of g.veh.list) if (!v.dead && v.root?.visible !== false) this.drive(v, dt, cam, F, L); this.T.update(dt);
  }
  person(p, dt, cam, F) {
    const dx = p.p.x - cam.x, dz = p.p.z - cam.z, f = p.tr_ ??= { f: [{}, {}], lo: 0, air: 0, wet: 0 }; if (!p.alive || p.veh || !p.av || p.hide || dx * dx + dz * dz > F * F) { f.air = 0; return; } const w = this.w; if (!w.env.under && w.wl(p.p.x, p.p.z) > p.p.y + .03) f.wet = 1;
    if (p.st !== 'move' || !p.ground) { f.air += dt; return; } const hs = hypot(p.v.x, p.v.z); if (p.mo?.rig) { const d = p.mo.d, z = p.mo.size; if (d.type === 'g') this.walk(p, p.mo.kind, (d.hip || 1) * z, (d.len || .3) * z, p.p, p.yaw, hs, dt, cam, F); return; }
    const fell = f.air > .32; f.air = 0; if (hs < .35 && !fell) return; const b = p.av.b, s = p.size;
    for (let i = 0; i < 2; i++) { const q = f.f[i]; (i ? b.footR : b.footL).getWorldPosition(_a); (i ? b.toeR : b.toeL).getWorldPosition(_b); q.x = _a.x * .45 + _b.x * .55; q.z = _a.z * .45 + _b.z * .55; q.yaw = atan2(_b.x - _a.x, _b.z - _a.z); q.py = q.y; q.y = min(_a.y - .10 * s, _b.y - .03 * s) - p.p.y - p.oy; }
    if (fell) { for (let i = 0; i < 2; i++) { f.f[i].done = true; this.step(p, f, f.f[i], i, 1.1, s); } return; }
    // whichever foot is lower carries the weight; it prints once it has stopped sinking
    const [l, r] = f.f, n = l.y < r.y - .012 * s ? 0 : r.y < l.y - .012 * s ? 1 : f.lo, q = f.f[n]; if (n !== f.lo) { f.lo = n; q.done = false; q.t = 0; } if (q.done || q.py === undefined) return; q.t = (q.t ?? 0) + dt; if (q.y >= q.py - .004 * s || q.t > .13) { q.done = true; this.step(p, f, q, n, .84 + .16 * min(1, hs / 6), s); }
  }
  step(p, f, q, right, k, s) {
    if (!this.on(p.p, q.x, q.z, .20 * max(1, s))) return; const g = this.ground(q.x, q.z), e = 1.12 + .38 * g.k, a = .13 * s, l = .165 * s; f.wet *= .9; if (f.wet > .25 && g.k < .55) this.T.print(this.sole, q.x, q.z, q.yaw, a * 1.1, l * 1.1, f.wet, WET, .04, 16, !right); if (g.k) this.T.print(this.sole, q.x, q.z, q.yaw, a * e, l * e, min(1, g.k * k), g.c, g.r, this.stay, !right);
  }
  // animals and monsters: the next foot after every bit of way
  walk(o, kind, H, len, p, yaw, spd, dt, cam, F) {
    const f = FOOT[kind]; if (!f || spd < .15) return; const dx = p.x - cam.x, dz = p.z - cam.z, far = F * min(1.2, max(.34, H * 1.1)); if (dx * dx + dz * dz > far * far) return; const n = f[4], gap = H * (n === 8 ? .22 : n === 4 ? .52 : .95) * (1 + min(1.1, spd / (H * 7))); o.trD = (o.trD ?? 0) + spd * dt; if (o.trD < gap) return; o.trD = min(o.trD - gap, gap * .5); const i = o.trN = ((o.trN ?? 0) + 1) % 8, right = i % 2 === 1, fore = n === 4 ? (i % 4 === 0 || i % 4 === 3 ? 1 : -1) : n === 8 ? (i % 3 - 1) : 0, sd = (right ? -1 : 1) * H * f[3] * (n === 8 ? .6 + .4 * ((i * 7) % 5) / 5 : .5), fw = fore * len * .8 + (n === 2 ? H * .1 : 0), s = sin(yaw), c = cos(yaw), x = p.x + s * fw + c * sd, z = p.z + c * fw - s * sd;
    if (!this.on(p, x, z, .3 * max(1, H))) return; const g = this.ground(x, z), e = 1.05 + .3 * g.k; if (g.k) this.T.print(f[0], x, z, yaw + (right ? -.10 : .10) * (n === 2 ? 1 : .5), H * f[1] * e, H * f[2] * e, min(1, g.k * (H > 1.5 ? 1.25 : 1)), g.c, g.r, this.stay, !right);
  }
  drive(v, dt, cam, F, L) {
    const d = v.def, p = v.p, s = v.scale, dx = p.x - cam.x, dz = p.z - cam.z; if (dx * dx + dz * dz > L * L) { v.tr_ = null; return; } const sp = hypot(v.v.x, v.v.z);
    if (d.beast || v.kind === 'horse') { if (v.ground !== false && d.arch === 'car') { const k = d.beast ?? 'horse', f = FOES[k]; this.walk(v, k, (f.hip || 1) * (d.mz ?? 1.18) * s, (f.len || .3) * (d.mz ?? 1.18) * s, p, v.yaw, sp, dt, cam, F); } return; }
    const R = TYRES[v.kind]; if (!R) return; const Q = v.tr_ ??= R.map(() => ({})), sn = sin(v.yaw), cs = cos(v.yaw), slip = abs(v.v.x * cs - v.v.z * sn), up = v.ground === false || v.arch === 'boat';
    R.forEach(([a, hw, b, tile, dp], i) => {
      const q = Q[i], x = p.x + (sn * b + cs * a) * s, z = p.z + (cs * b - sn * a) * s; if (up || !this.on(p, x, z, .45 * s)) { q.i = undefined; return; } const e = hypot(x - q.x, z - q.z); if (q.i !== undefined && (e > 6 || !(e >= 0))) q.i = undefined;
      if (q.i !== undefined && e < .05) return; const dir = atan2(x - q.x, z - q.z), turn = q.i === undefined ? 1 : abs(angDiff(q.dir ?? dir, dir));
      if (q.i !== undefined && this.T.lines.own[q.i] === q && e < 2.6 && turn < .10) { this.T.lines.grow(q.i, (x + q.x) / 2, (z + q.z) / 2, dir, e / 2); q.e = e; q.ex = x; q.ez = z; return; }
      // a new piece starts where the last one ended
      const x0 = q.i === undefined ? x : q.ex ?? q.x, z0 = q.i === undefined ? z : q.ez ?? q.z, g = this.ground(x, z), skid = slip > 3 || v.in?.brake && sp > 7; let k = min(1, g.k * dp), c = g.c, r = g.r, t = tile; if (k < .2 && skid && tile !== T.slide) { k = clamp((slip + (v.in?.brake ? 4 : 0)) / 9, .25, .9); c = RUBBER; r = 0; t = T.slide; } q.v = ((q.v ?? 0) + (q.i === undefined ? 0 : q.e ?? 0)) % 1; q.x = x0; q.z = z0; q.e = 0; q.ex = q.ez = undefined; if (sp < .4) { q.i = undefined; return; }
      const y1 = q.i === undefined ? atan2(v.v.x, v.v.z) : atan2(x - x0, z - z0), l = hypot(x - x0, z - z0); q.dir = l > .02 ? y1 : undefined; q.i = this.T.strip(t, x0, z0, x + (l < .02 ? sin(y1) * .02 : 0), z + (l < .02 ? cos(y1) * .02 : 0), hw * s, k, c, r, this.stay * 1.2, q.v); this.T.lines.own[q.i] = q;
    });
  }
}
