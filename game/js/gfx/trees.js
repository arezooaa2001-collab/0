// Tree generator: trunk and limbs as tapered tubes, foliage as bent cards whose normals follow the
// shape of the crown. Every species has a detailed and a light version.
import * as THREE from '../vendor/three.js';
import { Geo, vec } from '../core/geo.js';
import { RNG, TAU, lerp, clamp, smooth } from '../core/util.js';

const T = vec(), S = vec(), O = vec(), M = vec(), Q1 = new THREE.Quaternion();
function perp(d, out, a) { out.set(Math.abs(d.y) > .8 ? 1 : 0, Math.abs(d.y) > .8 ? 0 : 1, 0); out.cross(d).normalize(); return out.applyAxisAngle(d, a); }

// one foliage card: starts at p, runs along dir, droops by `sag`; normals mixed with the crown's
function card(g, p, dir, len, wid, roll, sag, crown, ao, rows = 2, flex = .5, phase = 0, flip = 1, cup = 0) {
  const w = perp(dir, vec(), roll), d = dir.clone(), q = p.clone(), n = vec(), cn = vec(); const base = g.nv, cols = cup ? 2 : 1;
  for (let i = 0; i <= rows; i++) { const t = i / rows; n.crossVectors(w, d).normalize(); if (crown) { cn.copy(q).sub(crown.c); cn.x /= crown.r.x; cn.y /= crown.r.y; cn.z /= crown.r.z; cn.normalize(); if (n.dot(cn) < 0) n.negate(); n.multiplyScalar(.35).add(cn).normalize(); } g.ex = [flex * (.7 + .5 * t), phase]; for (let c = 0; c <= cols; c++) { const s = c / cols - .5, e = cup ? Math.abs(s) * 2 * cup * wid : 0; g.vert(q.x + w.x * s * wid, q.y + w.y * s * wid + e, q.z + w.z * s * wid, n.x, n.y, n.z, flip > 0 ? c / cols : 1 - c / cols, t, ao * (.86 + .14 * t)); } q.addScaledVector(d, len / rows); d.y -= sag / rows; d.normalize(); w.addScaledVector(d, -w.dot(d)).normalize(); }
  for (let i = 0; i < rows; i++) for (let c = 0; c < cols; c++) { const a = base + i * (cols + 1) + c, b = a + cols + 1; g.tri(a, a + 1, b); g.tri(a + 1, b + 1, b); }
}
// cards whose texture runs along u (fronds, big leaves)
function frond(g, p, dir, len, wid, sag, seg, cup, ao, flex, phase, tw = 0) {
  const d = dir.clone(), w = vec(), q = p.clone(), up = vec(), base = g.nv; w.crossVectors(d, vec(0, 1, 0)); if (w.lengthSq() < .01) w.set(1, 0, 0); w.normalize().applyAxisAngle(d, tw);
  for (let i = 0; i <= seg; i++) { const t = i / seg; up.crossVectors(w, d).normalize(); g.ex = [flex * t, phase]; for (let c = 0; c < 3; c++) { const s = (c - 1) / 2, e = -Math.abs(s) * 2 * cup * wid; const nx = up.x + w.x * s * 1.1, ny = up.y + .35, nz = up.z + w.z * s * 1.1, l = Math.hypot(nx, ny, nz); g.vert(q.x + w.x * s * wid + up.x * e, q.y + w.y * s * wid + up.y * e, q.z + w.z * s * wid + up.z * e, nx / l, ny / l, nz / l, t, .5 + s, ao * (.7 + .4 * t)); } q.addScaledVector(d, len / seg); d.y -= sag / seg * (.5 + t); d.normalize(); }
  for (let i = 0; i < seg; i++) for (let c = 0; c < 2; c++) { const a = base + i * 3 + c, b = a + 3; g.tri(a, a + 1, b); g.tri(a + 1, b + 1, b); }
}

export const SPECIES = {
  oak: { bark: 'bark', leaf: 'leaf_oak', h: 12.5, r: .42, trunk: .36, lv: [7, 5, 0], ang: [1.0, .8], len: [.50, .55], up: .16, gn: .20, card: 2.5, n: 7, tint: [1, 1, 1], crown: [1, .72] },
  maple: { bark: 'bark', leaf: 'leaf_oak', h: 10.5, r: .34, trunk: .32, lv: [7, 4, 0], ang: [.95, .8], len: [.5, .55], up: .2, gn: .18, card: 2.2, n: 7, tint: [2.3, .62, .22], crown: [1, .75] },
  jungle: { bark: 'bark', leaf: 'leaf_ash', h: 23, r: .7, trunk: .60, lv: [8, 4, 0], ang: [1.15, .85], len: [.36, .55], up: .22, gn: .16, card: 3.6, n: 7, tint: [.86, 1.02, .8], crown: [1.1, .5], butt: 1, vine: 7 },
  sakura: { bark: 'cherry', leaf: 'leaf_sakura', h: 7.4, r: .34, trunk: .26, lv: [7, 5, 0], ang: [1.05, .85], len: [.62, .55], up: .10, gn: .30, card: 1.95, n: 7, tint: [1, 1, 1], crown: [1.15, .6], soft: 1 },
  swamp: { bark: 'bark', leaf: 'leaf_ash', h: 17, r: .5, trunk: .52, lv: [8, 4, 0], ang: [1.25, .9], len: [.34, .5], up: .08, gn: .26, card: 2.8, n: 5, tint: [.72, .8, .62], crown: [1.15, .42], flare: 2.6, moss: 13 },
  dead: { bark: 'bark', leaf: null, h: 8.5, r: .3, trunk: .34, lv: [6, 5, 3], ang: [.95, .85], len: [.48, .55], up: .12, gn: .34, card: 0, n: 0, tint: [1, 1, 1], crown: [1, .7] },
  birch: { bark: 'palmbark', leaf: 'leaf_oak', h: 11, r: .2, trunk: .30, lv: [10, 3, 0], ang: [.8, .7], len: [.30, .5], up: .06, gn: .14, card: 1.7, n: 6, tint: [1.45, 1.25, .5], crown: [.7, 1] },
  acacia: { bark: 'bark', leaf: 'leaf_ash', h: 9, r: .3, trunk: .50, lv: [7, 5, 0], ang: [.85, .9], len: [.55, .5], up: -.05, gn: .20, card: 1.9, n: 6, tint: [.95, .98, .7], crown: [1.4, .22] }
};

export function makeTree(kind, seed, lod = 0) {
  const s = SPECIES[kind], R = new RNG(seed * 7919 + 13), bark = new Geo(6000), leaf = new Geo(9000), H = s.h * R.range(.88, 1.1); let tips = []; const seg = lod ? [5, 3, 3] : [9, 5, 3], th = H * s.trunk;
  const limb = (p, d, len, r, lv, root = 0) => {
    const n = lod ? [6, 3, 2][lv] : [10, 5, 3][lv], path = [p.clone()], rad = [r * (lv === 0 && s.flare ? s.flare : lv === 0 ? 1.45 : 1)]; const q = p.clone(), dir = d.clone(), st = len / n; const pts = [];
    for (let i = 1; i <= n; i++) { const t = i / n; dir.x += (R.next() - .5) * s.gn * (lv ? 1.2 : .55); dir.z += (R.next() - .5) * s.gn * (lv ? 1.2 : .55); dir.y += s.up * (lv ? .7 : .2) + (R.next() - .5) * s.gn * .5; dir.normalize(); q.addScaledVector(dir, st); path.push(q.clone()); let k = lerp(1, lv === 0 ? .32 : .22, Math.pow(t, .85)); if (lv === 0 && s.flare) k *= 1 + (s.flare - 1) * Math.exp(-t * n * .75); rad.push(Math.max(.012, r * k)); pts.push([q.clone(), dir.clone(), t]); }
    bark.tube(path, rad, seg[lv], { uv: lv ? .8 : 1.5, flex: t => [root + (lv ? .35 * t : .16 * t * t) * (1 + lv * .4), 0], k: () => lv === 0 ? 1 : .82 });
    const flexTip = root + (lv ? .35 : .16);
    const cn = s.lv[lv]; if (cn && lv < 2) { const start = lv === 0 ? s.trunk : .28; let az = R.next() * TAU; for (let i = 0; i < cn; i++) { const t = lerp(start, 1, (i + R.next() * .7) / cn), f = t * n, a = path[Math.min(n, Math.floor(f))], b = path[Math.min(n, Math.floor(f) + 1)], pp = a.clone().lerp(b, f % 1); az += 2.399 + (R.next() - .5) * .7; const dd = (pts[Math.min(n - 1, Math.floor(f))] ?? pts[n - 1])[1]; const out = perp(dd, vec(), az); const an = s.ang[Math.min(1, lv)] * R.range(.75, 1.15) * (lv === 0 ? lerp(1.05, .55, (t - start) / (1 - start)) : 1); const nd = dd.clone().multiplyScalar(Math.cos(an)).addScaledVector(out, Math.sin(an)).normalize(); limb(pp, nd, len * s.len[Math.min(1, lv)] * R.range(.8, 1.15) * (lv === 0 ? lerp(1.1, .72, (t - start) / (1 - start)) : 1), r * lerp(1, .32, t) * .62, lv + 1, root + (lv ? .35 * t : .16 * t * t)); } }
    if (lv >= 1 || !cn) for (const [a, b, t] of pts) if (lv === 1 ? t > .35 : true) tips.push([a, b, t, lv, flexTip]);
  };
  limb(vec(0, -.25, 0), vec((R.next() - .5) * .12, 1, (R.next() - .5) * .12).normalize(), H * .86, s.r * R.range(.9, 1.1), 0);
  if (s.butt) for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + R.next(), l = R.range(1.4, 2.3), c = Math.cos(a), q = Math.sin(a); bark.tube([vec(c * .15, 3.4, q * .15), vec(c * .75, 1.3, q * .75), vec(c * l, -.15, q * l)], [.10, .24, .15], 5, { uv: 1.5 }); }
  // crown bounds → soft lighting
  const bb = new THREE.Box3(); tips.forEach(t => bb.expandByPoint(t[0])); const c = bb.getCenter(vec()), r = bb.getSize(vec()).multiplyScalar(.5).addScalar(s.card * .45); c.y -= r.y * .35; const crown = { c, r }; let rad = Math.max(r.x, r.z);
  if (s.leaf) {
    const list = lod ? tips.filter((_, i) => i % 5 < 2) : tips, sc = lod ? 1.42 : 1.08; leaf.col = s.tint;
    for (const [p, d, t, lv, fx] of list) { const k = lod ? 1 : s.n > 6 ? 2 : 1; for (let i = 0; i < k; i++) { O.copy(p).sub(c); const dd = Math.sqrt((O.x / r.x) ** 2 + (O.y / r.y) ** 2 + (O.z / r.z) ** 2); O.normalize(); const dir = d.clone().multiplyScalar(.55).addScaledVector(O, .75).add(vec((R.next() - .5) * 1.15, (R.next() - .3) * .7, (R.next() - .5) * 1.15)).normalize(); const ao = lerp(.42, 1.08, smooth(.25, 1.05, dd)) * lerp(.8, 1.05, clamp(O.y * .5 + .5)) * R.range(.9, 1.1), len = s.card * sc * R.range(.75, 1.15); const q = p.clone().addScaledVector(dir, -len * .16); card(leaf, q, dir, len, len * R.range(.9, 1.08), R.next() * TAU, R.range(.1, .6), crown, ao, lod ? 1 : 2, fx + .25, R.next(), R.next() < .5 ? 1 : -1); } }
    if (s.moss) for (let i = 0; i < (lod ? s.moss / 2 : s.moss * 1.6); i++) { const t = R.pick(tips); if (t[0].y < H * .4) continue; const l = R.range(1.6, 4.2); hang.push([t[0], l]); }
  }
  const vines = []; if (s.vine && !lod) for (let i = 0; i < s.vine; i++) { const t = R.pick(tips); vines.push([t[0].clone(), R.range(4, Math.max(5, t[0].y - 2))]); }
  const mg = []; for (const [p, l] of hang.splice(0)) mg.push([p.clone(), l]);
  let moss = null; if (mg.length || vines.length) { const m = new Geo(2000); m.col = mg.length ? [.85, .9, .8] : [.8, .95, .75]; for (const [p, l] of mg.length ? mg : vines) for (let k = 0; k < 2; k++) { const a = R.next() * TAU, w = (mg.length ? l * .42 : .9) / 2, cx = Math.cos(a) * w, cz = Math.sin(a) * w, n = 3, b = m.nv; for (let i = 0; i <= n; i++) { const t = i / n; m.ex = [.35 + t * .9, R.next() * .1]; m.vert(p.x - cx, p.y - l * t, p.z - cz, -cz / w, .3, cx / w, 0, 1 - t, .8 + .3 * t); m.vert(p.x + cx, p.y - l * t, p.z + cz, -cz / w, .3, cx / w, 1, 1 - t, .8 + .3 * t); } for (let i = 0; i < n; i++) { const q = b + i * 2; m.tri(q, q + 1, q + 2); m.tri(q + 1, q + 3, q + 2); } } moss = m; }
  return { bark, leaf: s.leaf ? leaf : null, moss, mossTex: mg.length ? 'leaf_moss' : 'leaf_vine', h: Math.max(H, bb.max.y + s.card * .4), rad: rad, trunk: s.r * (s.flare ? 1.5 : 1.15), spec: s };
}
const hang = [];

export function makePalm(seed, lod = 0, o = {}) {
  const R = new RNG(seed * 104729 + 7), b = new Geo(1600), l = new Geo(4000), H = (o.h ?? 9) * R.range(.8, 1.2), a = R.next() * TAU, lean = R.range(.5, 2.6) * (o.lean ?? 1), n = lod ? 7 : 16, path = [], rad = [];
  for (let i = 0; i <= n; i++) { const t = i / n, k = t * t * .6 + t * .4; path.push(vec(Math.cos(a) * lean * k * k * 1.3, -.3 + t * H, Math.sin(a) * lean * k * k * 1.3)); rad.push(lerp(.26, .135, Math.pow(t, .6)) * (1 + (i & 1 ? .07 : 0)) * (i === 0 ? 1.5 : 1) * (o.fat ?? 1)); }
  b.tube(path, rad, lod ? 5 : 9, { uv: .9, flex: t => [.22 * t * t, 0] }); const top = path[n], c = o.n ?? 17; l.col = o.tint ?? [1, 1, 1];
  for (let i = 0; i < (lod ? Math.ceil(c * .6) : c); i++) { const k = i / c, az = i * 2.399 + R.next() * .4, el = lerp(1.15, -.42, k) + R.range(-.12, .12), d = vec(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)); frond(l, top.clone().addScaledVector(d, .1), d, (o.fl ?? 3.9) * R.range(.85, 1.12), (o.fw ?? 1.35) * (lod ? 1.3 : 1), lerp(1.5, 1.0, k), lod ? 3 : 7, .22, lerp(1.08, .62, k), .75, R.next(), R.range(-.25, .25)); }
  if (!lod && !o.nonut) { b.col = [.42, .30, .16]; for (let i = 0; i < 5; i++) { const q = i * 1.3 + R.next(); b.ex = [.22, 0]; b.sphere(top.x + Math.cos(q) * .22, top.y - .16 - R.next() * .1, top.z + Math.sin(q) * .22, .13, 1, 1.12, 1, 7, 5); } }
  return { bark: b, leaf: l, h: H + 1.4, rad: 3.8, trunk: .3, spec: { bark: 'palmbark', leaf: 'leaf_palm' } };
}

export function makePine(seed, lod = 0, o = {}) {
  const R = new RNG(seed * 31337 + 3), b = new Geo(800), l = new Geo(6000), H = (o.h ?? 15) * R.range(.78, 1.18), W = (o.w ?? .20) * H, n = 6, path = [], rad = []; for (let i = 0; i <= n; i++) { const t = i / n; path.push(vec((R.next() - .5) * .16 * t, -.3 + t * H, (R.next() - .5) * .16 * t)); rad.push(lerp(H * .020, .02, t)); }
  b.tube(path, rad, lod ? 5 : 8, { uv: 1.1, flex: t => [.14 * t * t, 0] }); const lay = Math.round(H * (lod ? .75 : 1.55) * (o.lay ?? 1)); l.col = o.tint ?? [1, 1, 1]; const st = o.start ?? .10; const crown = { c: vec(0, H * .32, 0), r: vec(W, H * .62, W) };
  for (let i = 0; i < lay; i++) { const t = Math.pow(i / lay, .92), y = lerp(H * st, H * .97, t), rr = W * Math.pow(1 - t, o.shape ?? .82) * R.range(.82, 1.14) + .28, k = Math.max(3, Math.round((lod ? 4 : 6) * (1 - t * .35))); for (let j = 0; j < k; j++) { const a = (j + R.next() * .5) / k * TAU + i * 1.1, dn = lerp(-.32, .5, t) + R.range(-.1, .1) + (o.up ?? 0), d = vec(Math.cos(a), dn, Math.sin(a)).normalize(); const w = perp(d, vec(), 0); const roll = Math.atan2(0, 1); card(l, vec(Math.cos(a) * .05, y, Math.sin(a) * .05), d, rr * (lod ? 1.15 : 1.06), rr * (lod ? 1.35 : 1.02) * (o.fat ?? 1), Math.PI / 2 * (Math.abs(d.y) > .8 ? 1 : 0) + Math.PI / 2 + R.range(-.35, .35), .32, crown, lerp(.62, 1.1, t) * R.range(.88, 1.08), lod ? 1 : 2, .14 * t * t + .22, R.next()); } }
  card(l, vec(0, H * .9, 0), vec(0, 1, 0), H * .13, H * .085, 0, 0, crown, 1.05, 1, .3, 0); card(l, vec(0, H * .9, 0), vec(0, 1, 0), H * .13, H * .085, 1.57, 0, crown, 1.05, 1, .3, 0);
  return { bark: b, leaf: l, h: H * 1.03, rad: W, trunk: H * .024, spec: { bark: 'pinebark', leaf: 'leaf_pine' } };
}

// low plants: ferns, big-leaf plants, shrubs, reeds …
export function makePlant(kind, seed, lod = 0) {
  const R = new RNG(seed * 7 + 5), l = new Geo(900); let tex = 'leaf_fern', h = 1, rad = 1;
  if (kind === 'fern') { const n = lod ? 6 : 11; for (let i = 0; i < n; i++) { const a = i * 2.399 + R.next() * .5, e = R.range(.35, 1.05), d = vec(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)); frond(l, vec(0, 0, 0), d, R.range(1.1, 1.7), .62, 1.5, lod ? 2 : 5, .12, R.range(.8, 1.05), .5, R.next()); } h = 1.1; rad = 1.3; }
  else if (kind === 'broad') { tex = 'leaf_broad'; const n = lod ? 5 : 9; for (let i = 0; i < n; i++) { const a = i * 2.399 + R.next() * .6, e = R.range(.55, 1.25), d = vec(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)); frond(l, vec(0, -.05, 0), d, R.range(1.5, 2.7), R.range(.55, .8), 1.6, lod ? 2 : 6, .16, R.range(.75, 1.05), .55, R.next()); } h = 2; rad = 1.6; }
  else if (kind === 'agave') { tex = 'leaf_broad'; l.col = [.9, 1.0, 1.15]; const n = 15; for (let i = 0; i < n; i++) { const a = i * 2.399, e = lerp(.15, 1.3, i / n), d = vec(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)); frond(l, vec(0, 0, 0), d, R.range(.6, .95), .22, .25, 2, .3, R.range(.8, 1.05), .06, R.next()); } h = .9; rad = .8; }
  else { const S2 = { shrub: ['leaf_shrub', 1.5, 1.35, 4], reed: ['leaf_reed', 2.1, 1.7, 3], wheat: ['leaf_wheat', 1.15, 1.2, 2], bush: ['leaf_oak', 1.7, 1.9, 6], bushAsh: ['leaf_ash', 1.9, 2.1, 6], bushPink: ['leaf_sakura', 1.2, 1.4, 5], kelp: ['leaf_kelp', 8.5, 2.1, 2], tuft: ['leaf_grass', 1, 1.15, 3] }[kind]; tex = S2[0]; h = S2[1]; const n = lod ? 2 : S2[3], c = { c: vec(0, -h * .4, 0), r: vec(1, 1.3, 1) }; for (let i = 0; i < n; i++) { const a = i / n * Math.PI + R.next() * .4, t = kind.startsWith('bush') ? .55 : .08, d = vec(Math.sin(a) * t * (i & 1 ? 1 : -1), 1, Math.cos(a) * t * (i & 1 ? 1 : -1)).normalize(); const w = R.range(.88, 1.12); card(l, vec(Math.sin(a) * .05, -.06, Math.cos(a) * .05), d, h * w, S2[2] * w, a, .12, c, R.range(.85, 1.05), kind === 'kelp' ? 9 : 2, kind === 'kelp' ? 1.7 : .6, R.next()); } rad = S2[2] * .5; }
  return { bark: null, leaf: l, h, rad, trunk: 0, spec: { leaf: tex } };
}

export function makeCactus(seed) {
  const R = new RNG(seed * 77 + 5), g = new Geo(3000), H = R.range(3.2, 5.6); const arm = (path, r) => { const n = 9, base = g.nv, S2 = 27; const T2 = vec(), U = vec(1, 0, 0), W = vec(); path.forEach((p, i) => { T2.subVectors(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]).normalize(); U.addScaledVector(T2, -U.dot(T2)).normalize(); W.crossVectors(T2, U); const t = i / (path.length - 1), rr = r * Math.sqrt(Math.max(.0, 1 - Math.pow(Math.max(0, (t - .86) / .14), 2))) * (i === 0 ? .85 : 1); for (let s = 0; s <= S2; s++) { const a = s / S2 * TAU, rib = .82 + .18 * Math.cos(a * n), q = rr * rib; const nx = Math.cos(a + Math.sin(a * n) * .35), nz = Math.sin(a + Math.sin(a * n) * .35); const k = .55 + .5 * (rib - .64) / .36; g.col = [.27 * k, .37 * k, .15 * k]; g.vert(p.x + (U.x * Math.cos(a) + W.x * Math.sin(a)) * q, p.y + (U.y * Math.cos(a) + W.y * Math.sin(a)) * q, p.z + (U.z * Math.cos(a) + W.z * Math.sin(a)) * q, U.x * nx + W.x * nz, U.y * nx + W.y * nz, U.z * nx + W.z * nz, s / S2 * 2, t * 3); } }); for (let i = 0; i < path.length - 1; i++) for (let s = 0; s < S2; s++) { const a = base + i * (S2 + 1) + s, b = a + S2 + 1; g.tri(a, a + 1, b); g.tri(a + 1, b + 1, b); } };
  const col = []; for (let i = 0; i <= 12; i++) col.push(vec(Math.sin(i * .4) * .03, -.2 + H * i / 12, 0)); arm(col, .3); const k = R.int(1, 3); for (let i = 0; i < k; i++) { const a = i * 2.3 + R.next(), y = H * R.range(.34, .58), l = R.range(.9, 1.9), p = []; for (let j = 0; j <= 9; j++) { const t = j / 9, o = Math.min(1, t / .35); p.push(vec(Math.cos(a) * (.2 + .62 * Math.sin(o * 1.57)), y + (t < .35 ? .28 * (1 - Math.cos(o * 1.57)) : .28 + (t - .35) / .65 * l), Math.sin(a) * (.2 + .62 * Math.sin(o * 1.57)))); } arm(p, .19); } return { bark: g, leaf: null, h: H, rad: .9, trunk: .38, spec: { bark: null } };
}

// boulders and stones: a sphere pushed around by ridged noise, with box-projected texture coordinates
export function makeRock(seed, noise, o = {}) {
  const d = o.d ?? 3, g0 = new THREE.IcosahedronGeometry(1, d === 3 ? 7 : d === 2 ? 4 : 2), p = g0.attributes.position, R = new RNG(seed * 17 + 3), n = p.count, P = new Float32Array(n * 3), s = [R.range(.75, 1.3), R.range(.55, .95), R.range(.75, 1.3)], ox = R.next() * 50, q = vec(); const cuts = Array.from({ length: o.cuts ?? 9 }, () => { const a = vec(R.next() - .5, R.next() - .4, R.next() - .5).normalize(); return [a, R.range(.58, .92)]; }); const map = new Map(), pos = [], idx = [];
  for (let i = 0; i < n; i++) { q.fromBufferAttribute(p, i); const key = `${q.x.toFixed(4)},${q.y.toFixed(4)},${q.z.toFixed(4)}`; let k = map.get(key); if (k === undefined) { const dir = q.clone(); let r = 1; for (const [a, c] of cuts) { const e = dir.dot(a); if (e > 0) r = Math.min(r, c / e); } const m = noise.fbm(dir.x * 1.7 + ox + dir.y, dir.z * 1.7 - dir.y * .8, 4) * .32 + noise.ridge(dir.x * 3 + ox, dir.z * 3 + dir.y * 2.2, 3) * .10; r *= 1 + m; k = pos.length / 3; map.set(key, k); pos.push(dir.x * r * s[0], dir.y * r * s[1], dir.z * r * s[2]); } idx.push(k); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const N = g.attributes.normal, m = pos.length / 3, U = new Float32Array(m * 2), C = new Float32Array(m * 3); for (let i = 0; i < m; i++) { const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)), az = Math.abs(N.getZ(i)), x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; if (ay > ax && ay > az) { U[i * 2] = x; U[i * 2 + 1] = z; } else if (ax > az) { U[i * 2] = z; U[i * 2 + 1] = y; } else { U[i * 2] = x; U[i * 2 + 1] = y; } const k = .72 + .28 * smooth(-.7, .4, y); C[i * 3] = C[i * 3 + 1] = C[i * 3 + 2] = k; } g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('aE', new THREE.BufferAttribute(new Float32Array(m * 2), 2)); g.computeBoundingSphere(); return g;
}
