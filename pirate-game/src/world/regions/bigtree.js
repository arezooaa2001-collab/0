// «درخت کهن غول‌پیکر» — one ancient giant tree on a forested island: a 58 m trunk with arching roots, three layered
// canopy tiers on big branches, a spiral plank walkway climbing round the trunk with landings (tree houses, lanterns),
// rope bridges to two pillar trees with huts, real rope ladders (the game's rope climbing), a lookout on the crown
// with a telescope, and a zipline back down to the meadow. Night: lanterns, glowing windows and fireflies.
import * as THREE from 'three';
import { Mk, frame, install, Glow, glowPoints, lantern, winMat, vcMat, dock, npc, folkLazy, walkPts, bindUniforms, relocateSites, ride, V3, PI } from './pack-a.js';
import { rng, clamp } from '../../core/util.js';
import { signBoard } from '../../models/buildings.js';

const Y0 = 5; // ground level at the tree
const TA = { u: 0, v: -8 }; // tree axis (local frame)
const TH = 58; // trunk height
const DS = 0.5, RISE = 0.11, WWD = 2.2; // walkway segment length, rise per segment, width
const FAIRY = [0xffd36b, 0xff8fb1, 0x8fe3ff, 0xffd36b, 0xb6ff8f, 0xffb36b];
const LAND = [{ n: 127, len: 16, dx: 5.5 }, { n: 259, len: 14, dx: 5.0 }, { n: 377, len: 14, dx: 4.6 }, { n: 477, len: 16, dx: 4.6 }]; // landings: after n rising segments, len flat segments, deck depth
const TIERS = [{ h: 22, r0: 11, r1: 30, s: 7.2 }, { h: 35, r0: 10, r1: 25, s: 6.4 }, { h: 48, r0: 9, r1: 19, s: 5.4 }];
const LOOK = { h: 58.2, r: 8.6 };
const SAT = { r: 26, rp: 3.4, top: 22 };
const fy = (isl) => isl._fy ?? (isl._fy = Math.atan2(-isl.x, 420 - isl.z));
const R = (h) => { const k = clamp(h, 0, 60); return 4.2 + 3.0 * Math.pow(1 - k / 60, 1.4) + 2.5 * Math.exp(-k / 3); };
const P = (rho, th) => ({ x: TA.u + rho * Math.sin(th), z: TA.v + rho * Math.cos(th) }); // tree polar → local (u, v)
const BARK = 0x7a5236, LEAF = [0x5fae3e, 0x4f9e36, 0x6cbb48, 0x3f8a30, 0x79c455];
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

// ---------------------------------------------------------------- spiral walkway (deterministic, shared by plan + decorate)
let SPIRAL = null;
function spiral() {
  if (SPIRAL) return SPIRAL;
  const segs = []; let th = -0.55, h = 0, rising = 0, li = 0;
  const push = (land) => { const Rw = R(h) + 0.25 + WWD / 2; const dth = DS / Rw; segs.push({ th: th + dth / 2, h, Rw, dth, land }); th += dth; };
  while (li < LAND.length) {
    h = +(h + RISE).toFixed(3); push(-1); rising++;
    if (rising === LAND[li].n) { for (let k = 0; k < LAND[li].len; k++) push(li); li++; }
  }
  const lands = LAND.map((L, i) => { const a = segs.findIndex((s) => s.land === i); return { ...L, i0: a, i1: a + L.len - 1, h: segs[a].h, th0: segs[a].th - segs[a].dth / 2, th1: segs[a + L.len - 1].th + segs[a].dth / 2, Rw: segs[a].Rw }; });
  return (SPIRAL = { segs, lands });
}
// a canopy blob (centre rho, th, y; horizontal radius hr, half height hh) must stay clear of the landing decks + houses
function blobClear(S, rho, th, y, hr, hh) {
  if (!S.prot) { const L0 = S.lands[0]; S.prot = []; for (const sd of [-1, 1]) { const thD = sd < 0 ? L0.th0 : L0.th1, a = P(L0.Rw + 3, thD), c = P(SAT.r, thD + sd * 0.55); S.prot.push({ ...a, r: 3 }, { x: (a.x + c.x) / 2, z: (a.z + c.z) / 2, r: 3 }, { ...c, r: SAT.rp + 2.5 }); } }
  if (y - hh < S.lands[0].h + 6.5) { const p = P(rho, th); for (const q of S.prot) if (Math.hypot(p.x - q.x, p.z - q.z) < hr + q.r) return false; } // open sky over the bridges + pillar-tree huts
  for (const Ld of S.lands) { if (y - hh > Ld.h + 5.2 || y + hh < Ld.h - 0.6) continue; let d = Math.abs(th - (Ld.th0 + Ld.th1) / 2) % (PI * 2); if (d > PI) d = PI * 2 - d;
    if (d * Math.max(6, rho - hr) < hr + (Ld.th1 - Ld.th0) * Ld.Rw / 2 + 1.5) return false; }
  return true;
}
// a branch point (rho, th, y, radius br) must not pass through the walkway / decks or the head room above them
function branchClear(S, rho, th, y, br) {
  for (const s of S.segs) { if (y < s.h - 0.5 - br || y > s.h + 2.4 + br) continue; const ro = s.Rw + WWD / 2 + (s.land >= 0 ? LAND[s.land].dx : 0) + 0.4 + br; if (rho > ro) continue;
    let d = Math.abs(th - s.th) % (PI * 2); if (d > PI) d = PI * 2 - d; if (d * rho < 1.2 + br) return false; }
  return true;
}
// ---------------------------------------------------------------- terrain
export const biome = { sand: 0xf1dfa8, wet: 0xd1bb83, grass: 0x6fbf4a, grass2: 0x55a83c, rock: 0x8f8a7c, under: 0xd8c896 };
export const veg = [
  ['jungleTree', 52, 'land', [0.9, 1.4]], ['flowerTree', 14, 'land', [0.9, 1.2]], ['fern', 70, 'land', [0.8, 1.4]], ['bush', 60, 'land', [0.8, 1.3]], ['grass', 140, 'land'], ['flowers', 70, 'land'],
  ['mushroom', 26, 'land', [0.8, 1.6]], ['rock', 18, 'any', [0.7, 1.6]], ['palm', 22, 'beach', [0.85, 1.2]], ['shell', 14, 'beach'], ['coral', 24, 'shallow'], ['seaweed', 26, 'shallow'],
];
function loc(isl, x, z) { const a = fy(isl); const dx = x - isl.x, dz = z - isl.z; const c = Math.cos(a), s = Math.sin(a); return { u: dx * c - dz * s, v: dx * s + dz * c }; }
function shape(isl, c) {
  const { t, x, z, N, under, smoothstep: ss, lerp } = c; if (t >= 1) return under(t);
  const { u, v } = loc(isl, x, z);
  let h = 0.3 + ss(1.0, 0.8, t) * 3.2 + Math.max(0, N.fbm(x * 0.012 + 2.3, z * 0.012, 3)) * 13 * ss(0.86, 0.4, t) * (1 - 0.7 * ss(-10, 70, v));
  const fr = ss(-6, 26, v) * (1 - ss(16, 34, Math.abs(u))) * (1 - ss(0.86, 0.95, t)); // smooth meadow corridor down to the beach
  if (fr > 0) h = lerp(h, lerp(Y0, 1.8, ss(24, 150, v)), fr);
  const d = Math.hypot(u - TA.u, v - TA.v); h = lerp(Y0, h, ss(32, 54, d)); // flat mound under the tree
  return h;
}
function plan(c) {
  const { isl, path } = c; const F = frame(isl, fy(isl));
  const keep = (u, v, r) => { const p = F.w(u, v); isl.keep.push({ x: p.x, z: p.z, r }); };
  const PA = (u1, v1, u2, v2, wd) => { const a = F.w(u1, v1), b = F.w(u2, v2); path(a.x, a.z, b.x, b.z, wd); };
  for (let k = 0; k < 40; k++) { const a = k / 40 * PI * 2; for (const rr of [8, 18, 28]) { const p = P(rr, a); keep(p.x, p.z, rr < 10 ? 10 : 8); } }
  for (let v = 20; v <= 200; v += 8) keep(0, v, 9);
  const S = spiral(); const L1 = S.lands[0];
  for (const s of [-1, 1]) { const th = (s < 0 ? L1.th0 : L1.th1) + s * 0.55; const p = P(SAT.r, th); keep(p.x, p.z, 7); }
  const zip = zipEnds(); for (let k = 0; k <= 12; k++) { const t = 0.35 + k / 12 * 0.65; keep(zip.s.x + (zip.e.x - zip.s.x) * t, zip.s.z + (zip.e.z - zip.s.z) * t, 7); }
  PA(0, 26, 0, 165, 3.6); PA(0, 26, zip.e.x, zip.e.z, 2.6); const st = P(R(0) + 2, -0.6); PA(st.x, st.z, 0, 26, 3);
  c.L('bigTree', { ...F.w(TA.u, TA.v), y: Y0 });
}
function zipEnds() { const th = 0.25; const s = P(LOOK.r - 0.6, th), e = { x: TA.u + Math.sin(th) * 118, z: TA.v + Math.cos(th) * 118 }; return { th, s, e }; }

// ---------------------------------------------------------------- decorate
function decorate(c) {
  const { game, isl, H } = c; const g = game; const W = game.world; const r = rng(isl.seed * 5 + 3); const yaw = fy(isl); const F = frame(isl, yaw);
  bindUniforms(game);
  const B = new Mk(isl.seed, { remap: { gold: ['gloss', 0xf2c14e], metal: 'paint', doorwood: 'wood', planks: 'wood' } });
  const D = new Mk(isl.seed + 1, { remap: { gold: ['gloss', 0xf2c14e], metal: 'paint', wood: 'paint', planks: 'paint', stone: 'paint', cloth: 'paint', roof: 'paint' } }), G = new Glow();
  const leafM = vcMat('bigLeaf', { flatShading: true, roughness: 0.88 });
  const S = spiral(); const L = S.lands; isl._spiral = { segs: S.segs, lands: S.lands, TA, Y0 }; /* tests: walkway geometry */ const wpos = (u, y, v) => { const p = F.w(u, v); return { x: p.x, y, z: p.z }; };
  const Hl = (u, v) => { const p = F.w(u, v); return H(p.x, p.z); };
  const spots = [];
  const sp = (u, y, v, rot, kind = 'look') => { const p = F.w(u, v); spots.push({ x: p.x, z: p.z, y, rot: rot + yaw, kind }); };

  // ---- trunk: lathe with bark grooves, flared base; collider bands (sides only)
  { const pts = []; for (let h = -3; h <= TH; h += h < 8 ? 1 : 3) pts.push(new THREE.Vector2(R(Math.max(0, h)) + (h < 0 ? 0.4 : 0), Y0 + h)); pts.push(new THREE.Vector2(R(TH) - 0.3, Y0 + TH + 0.2), new THREE.Vector2(0.001, Y0 + TH + 0.25));
    B.add('wood', new THREE.LatheGeometry(pts, 24), { p: [TA.u, 0, TA.v], color: BARK, uv: 0.12, shade: (x, y, z) => 0.74 + 0.26 * (0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 11 + y * 0.07 + Math.sin(y * 0.21) * 1.5)) });
    const hb = [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6.5, 8, 10, 13, 17, 22, 28, 35, 43, 51, TH]; for (let i = 0; i < hb.length - 1; i++) B.colCyl(TA.u, Y0 + hb[i], TA.v, R(hb[i]) - 0.08, hb[i + 1] - hb[i] + 0.05).noWalk = true;
    // knots + a cheeky face-like hollow at the base (a door to nowhere: a cosy little hollow)
    for (let i = 0; i < 9; i++) { const h = 8 + i * 5.6, a = i * 2.3 + 0.4; const p = P(R(h) - 0.15, a); B.sph('wood', 0.7 + (i % 3) * 0.2, p.x, Y0 + h, p.z, { sc: [1, 1.3, 0.5], r: [0, a, 0], color: 0x5e3f28, ws: 7, hs: 5 }); }
  }
  // ---- arching roots (tapered rods) away from the walkway start
  { const th0 = S.segs[0].th; for (let k = 0; k < 6; k++) { const a = th0 + 3.05 + k * 0.54 + (r() - 0.5) * 0.12; const reach = 19 + r() * 5, arch = 4.6 + r() * 0.8;
      const curve = new THREE.CubicBezierCurve3(V3(0, 2.6, 0), V3(9, arch + 0.8, 0), V3(reach - 4, arch, 0), V3(reach, -1.2, 0)); const n = 9; let prev = null;
      for (let i = 0; i <= n; i++) { const q = curve.getPoint(i / n); const rr = 1.5 - 1.05 * (i / n); const pp = P(R(3) - 1 + q.x, a); const cur = V3(pp.x, Y0 + q.y, pp.z);
        if (prev) { B.rod('wood', prev.p, cur, prev.r, { r2: rr, color: 0x6e4a30, seg: 8 }); B.sph('wood', rr, cur.x, cur.y, cur.z, { color: 0x6e4a30, ws: 8, hs: 5 }); const m = prev.p.clone().lerp(cur, 0.5); B.colCyl(m.x, m.y - rr, m.z, rr * 0.9, rr * 2); }
        prev = { p: cur, r: rr }; } } }

  // ---- spiral walkway: plank segments, struts, rail posts + rope, lanterns
  const segs = S.segs; const post = []; let lastLand = -1;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]; const p = P(s.Rw, s.th); const y = Y0 + s.h;
    B.box('wood', DS + 0.05, 0.16, WWD, p.x, y - 0.08, p.z, { r: [0, s.th, 0], color: i % 3 ? 0xb07a48 : 0xa06c3e, uv: 0.5 }); B.colBox(p.x, y - 0.2, p.z, DS + 0.05, 0.4, WWD, { rot: s.th, walk: true });
    if (i % 8 === 4) { const a = P(R(s.h - 1.8) - 0.2, s.th), b = P(s.Rw + WWD / 2 - 0.15, s.th); B.beam('wood', V3(a.x, y - 1.9, a.z), V3(b.x, y - 0.18, b.z), 0.16, 0.16, { color: 0x6b4226 }); }
    if (s.land >= 0) { lastLand = s.land; continue; }
    if (i % 4 === 0) post.push({ i, p: P(s.Rw + WWD / 2 - 0.08, s.th), y, lamp: i % 24 === 0 && i > 4, th: s.th, land: lastLand });
  }
  for (let k = 0; k < post.length; k++) {
    const q = post[k]; const top = q.lamp ? 2.1 : 1.05; B.cyl('wood', 0.06, 0.07, top, q.p.x, q.y + top / 2, q.p.z, { color: 0x5a3a22, seg: 5 });
    if (q.lamp) { const a = P(segs[q.i].Rw + WWD / 2 - 0.75, q.th); D.beam('paint', V3(q.p.x, q.y + 2.05, q.p.z), V3(a.x, q.y + 2.05, a.z), 0.06, 0.06, { color: 0x3a2a1e }); lantern(D, a.x, q.y + 2.03, a.z, 0.9, 0xffc061, G, { y: q.y + 0.02, r: 3 }); G.add(V3(a.x, q.y + 1.65, a.z), 0xffa040, 2.2); } // + a wide halo: the tree twinkles from the sea at night
    const n = post[k + 1]; if (!n || n.i - q.i !== 4) continue;
    B.rod('paint', V3(q.p.x, q.y + 1.0, q.p.z), V3(n.p.x, n.y + 1.0, n.p.z), 0.035, { color: 0xc9a46a, seg: 4 }); if (k % 2) G.add(V3((q.p.x + n.p.x) / 2, (q.y + n.y) / 2 + 1.06, (q.p.z + n.p.z) / 2), FAIRY[k % FAIRY.length], 0.42); // fairy lights on the rope B.rod('paint', V3(q.p.x, q.y + 0.55, q.p.z), V3(n.p.x, n.y + 0.55, n.p.z), 0.03, { color: 0xc9a46a, seg: 4 });
    const m = { x: (q.p.x + n.p.x) / 2, z: (q.p.z + n.p.z) / 2 }; const len = Math.hypot(n.p.x - q.p.x, n.p.z - q.p.z); const ya = Math.min(q.y, n.y), yb = Math.max(q.y, n.y) + 1.05;
    B.colBox(m.x, (ya + yb) / 2, m.z, len + 0.1, yb - ya, 0.2, { rot: Math.atan2(n.p.x - q.p.x, n.p.z - q.p.z) - PI / 2 });
  }
  // ---- landing decks (wide flat parts of the walkway): plank sectors, struts, rails with gaps
  const deckRail = (rho, th0, th1, y, gaps = []) => { const n = Math.max(2, Math.round((th1 - th0) * rho / 1.6)); let prev = null;
    for (let k = 0; k <= n; k++) { const th = th0 + (th1 - th0) * k / n; const p = P(rho, th); const gap = gaps.some(([a, b]) => th > a && th < b);
      if (!gap || !prev) B.cyl('wood', 0.07, 0.08, 1.1, p.x, y + 0.55, p.z, { color: 0x5a3a22, seg: 5 });
      if (prev && !gap && !prev.gap) { B.rod('paint', V3(prev.p.x, y + 1.02, prev.p.z), V3(p.x, y + 1.02, p.z), 0.04, { color: 0xc9a46a, seg: 4 }); B.colBox((prev.p.x + p.x) / 2, y + 0.55, (prev.p.z + p.z) / 2, Math.hypot(p.x - prev.p.x, p.z - prev.p.z) + 0.1, 1.1, 0.2, { rot: Math.atan2(p.x - prev.p.x, p.z - prev.p.z) - PI / 2 }); }
      prev = { p, gap }; } };
  const radRail = (th, r0, r1, y) => { const a = P(r0, th), b = P(r1, th); B.cyl('wood', 0.07, 0.08, 1.1, b.x, y + 0.55, b.z, { color: 0x5a3a22, seg: 5 }); B.rod('paint', V3(a.x, y + 1.02, a.z), V3(b.x, y + 1.02, b.z), 0.04, { color: 0xc9a46a, seg: 4 }); B.colBox((a.x + b.x) / 2, y + 0.55, (a.z + b.z) / 2, 0.2, 1.1, r1 - r0, { rot: th }); };
  const deck = (Ld, gaps, cut = 0) => {
    const y = Y0 + Ld.h; const ri = Ld.Rw + WWD / 2, ro = ri + Ld.dx;
    for (let i = Ld.i0; i <= Ld.i1; i++) { const s = segs[i]; const p = P((ri + ro) / 2, s.th); const w = s.dth * ro + 0.06;
      B.box('wood', w, 0.16, Ld.dx, p.x, y - 0.08, p.z, { r: [0, s.th, 0], color: i % 2 ? 0xb88250 : 0xa87444, uv: 0.5 }); B.colBox(p.x, y - 0.2, p.z, w, 0.4, Ld.dx, { rot: s.th, walk: true });
      if ((i - Ld.i0) % 5 === 2) { const a = P(R(Ld.h - 2.6) - 0.2, s.th), b = P(ro - 0.4, s.th); B.beam('wood', V3(a.x, y - 2.8, a.z), V3(b.x, y - 0.18, b.z), 0.2, 0.2, { color: 0x6b4226 }); } }
    deckRail(ro - 0.1, Ld.th0, Ld.th1, y, gaps); radRail(Ld.th0 + 0.02, ri + 0.1, ro - 0.1 - cut, y); radRail(Ld.th1 - 0.02, ri + 0.1, ro - 0.1 - cut, y);
    return { y, ri, ro };
  };
  // L1: bridges to two pillar trees with huts; L2/L3: tree houses; L4: rope ladder up to the lookout
  const sats = [-1, 1].map((s) => ({ s, th: (s < 0 ? L[0].th0 : L[0].th1) + s * 0.55 }));
  const D1 = deck(L[0], sats.map(({ s }) => (s < 0 ? [L[0].th0 - 1, L[0].th0 + 0.12] : [L[0].th1 - 0.12, L[0].th1 + 1])), 2.0);
  const D2 = deck(L[1], []), D3 = deck(L[2], []);
  const l4th = (L[3].th0 + L[3].th1) / 2; const D4 = deck(L[3], [[l4th - 0.09, l4th + 0.09]]);
  // ---- tree houses
  const cabin = (Ld, Dk, frac, wdt, dep, ht, roofC, wallC) => {
    const th = Ld.th0 + (Ld.th1 - Ld.th0) * frac; const rc = Dk.ro - dep / 2 - 0.5; const p = P(rc, th); const y = Dk.y;
    B.push(p.x, y, p.z, th); // local +z = outwards
    B.box('wood', wdt, ht, dep, 0, ht / 2, 0, { color: wallC, uv: 0.6, shade: (x, yy) => 0.85 + 0.15 * clamp((yy + ht / 2) / ht, 0, 1) }); B.colBox(0, ht / 2, 0, wdt, ht, dep);
    for (const sx of [-1, 1]) B.box('wood', 0.18, ht, 0.18, sx * (wdt / 2 - 0.02), ht / 2, -dep / 2 + 0.02, { color: 0x5a3a22 });
    B.cone('roof', Math.max(wdt, dep) * 0.78, ht * 0.75, 0, ht + ht * 0.36, 0, { color: roofC, seg: 7, r: [0, PI / 7, 0] }); B.sph('roof', 0.22, 0, ht + ht * 0.75, 0, { color: 0xe8b84a, ws: 6, hs: 4 });
    const wm = winMat(); for (const sx of [-1, 1]) { B.torus('wood', 0.38, 0.07, sx * wdt * 0.25, ht * 0.6, dep / 2 + 0.02, { color: 0x5a3a22, ts: 12, rs: 3 }); B.cyl(wm, 0.34, 0.34, 0.05, sx * wdt * 0.25, ht * 0.6, dep / 2 + 0.01, { r: [PI / 2, 0, 0], seg: 12 }); }
    B.box('wood', 0.9, 1.7, 0.08, wdt / 2 + 0.01, 0.85, 0, { r: [0, PI / 2, 0], color: 0x8a4a26 }); B.sph('gloss', 0.06, wdt / 2 + 0.07, 0.85, 0.3, { color: 0xf2c14e, ws: 5, hs: 3 });
    B.cyl(wm, 0.3, 0.3, 0.05, -wdt / 2 - 0.02, ht * 0.62, 0, { r: [0, 0, PI / 2], seg: 12 }); B.torus('wood', 0.34, 0.06, -wdt / 2 - 0.03, ht * 0.62, 0, { r: [0, PI / 2, 0], color: 0x5a3a22, ts: 12, rs: 3 });
    for (const sx of [-1, 1]) { B.box('wood', 0.9, 0.25, 0.3, sx * wdt * 0.25, ht * 0.6 - 0.62, dep / 2 + 0.18, { color: 0x7a4a26 }); for (let f = 0; f < 4; f++) B.sph('gloss', 0.11, sx * wdt * 0.25 - 0.33 + f * 0.22, ht * 0.6 - 0.44, dep / 2 + 0.18, { color: [0xff5d73, 0xffd23f, 0xff8fd0, 0xfff1d6][f], ws: 5, hs: 3 }); }
    B.box('wood', 0.5, 0.07, 0.07, wdt / 2 + 0.25, ht - 0.25, -dep / 2 + 0.45, { color: 0x3a2a1e }); const lp = B.pt(wdt / 2 + 0.45, ht - 0.27, -dep / 2 + 0.45); B.pop();
    lantern(D, lp.x, lp.y, lp.z, 0.9, 0xffc061, G, { y: y + 0.02, r: 3.2 });
  };
  cabin(L[1], D2, 0.55, 3.4, 3.0, 2.8, 0xd8603a, 0xc9955e); cabin(L[2], D3, 0.5, 3.0, 2.6, 2.6, 0x4f8fc0, 0xd0a070);
  // benches + flower barrels on L1, a signpost at the walkway start
  { const th = (L[0].th0 + L[0].th1) / 2; const p = P(D1.ro - 1.0, th); B.push(p.x, D1.y, p.z, th); B.box('wood', 2.2, 0.12, 0.5, 0, 0.45, 0, { color: 0x9a6234 }); for (const sx of [-1, 1]) B.box('wood', 0.12, 0.45, 0.45, sx * 0.9, 0.22, 0, { color: 0x6b4226 }); B.colBox(0, 0.25, 0, 2.2, 0.5, 0.5); B.pop();
    const lp = P(D1.ro - 0.5, th + 0.18), la = P(D1.ro - 1.1, th + 0.18); B.cyl('wood', 0.07, 0.09, 2.5, lp.x, D1.y + 1.25, lp.z, { color: 0x5a3a22, seg: 5 }); D.beam('paint', V3(lp.x, D1.y + 2.45, lp.z), V3(la.x, D1.y + 2.45, la.z), 0.06, 0.06, { color: 0x3a2a1e }); lantern(D, la.x, D1.y + 2.43, la.z, 1, 0xffc061, G, { y: D1.y + 0.02, r: 3.5 }); }
  { const s0 = segs[0]; const p = P(s0.Rw + 2.4, s0.th - 0.12); B.cyl('wood', 0.09, 0.11, 2.6, p.x, Y0 + 1.3, p.z, { color: 0x6b4226, seg: 6 }); B.colCyl(p.x, Y0, p.z, 0.15, 2.6);
    D.push(p.x, Y0, p.z, s0.th + PI / 2 + 0.5); signBoard(D, 'درخت کهن ⬆', 0, 2.3, 0.12, 0.42, { bg: 0x3f7a3a, fg: '#fff6d8', frame: 0x5a3820, back: true }); D.pop(); }

  // ---- pillar trees: trunk, platform, hut, rope ladder; rope bridges from L1
  const ladders = [];
  for (const st of sats) {
    const c0 = P(SAT.r, st.th); const gy = Hl(c0.x, c0.z); const py = Y0 + L[0].h;
    B.cyl('wood', 0.9, 1.5, SAT.top + 2, c0.x, gy + (SAT.top + 2) / 2 - 1, c0.z, { color: BARK, seg: 12, uv: 0.15, shade: (x, y, z) => 0.78 + 0.22 * (0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 7 + y * 0.3)) });
    B.cone('wood', 2.6, 2.2, c0.x, gy + 0.7, c0.z, { color: 0x6e4a30, seg: 12 }); B.colCyl(c0.x, gy - 1, c0.z, 1.35, SAT.top + 2).noWalk = true;
    B.cyl('wood', SAT.rp, SAT.rp, 0.3, c0.x, py - 0.15, c0.z, { color: 0xb07a48, seg: 16, uv: 0.5 }); B.colCyl(c0.x, py - 0.4, c0.z, SAT.rp, 0.4);
    for (let k = 0; k < 4; k++) { const a = k / 4 * PI * 2 + 0.4; const b = { x: c0.x + Math.sin(a) * (SAT.rp - 0.4), z: c0.z + Math.cos(a) * (SAT.rp - 0.4) }; B.beam('wood', V3(c0.x + Math.sin(a) * 1.0, py - 2.6, c0.z + Math.cos(a) * 1.0), V3(b.x, py - 0.2, b.z), 0.16, 0.16, { color: 0x6b4226 }); }
    // bridge from the L1 deck corner to the platform rim
    const thd = st.s < 0 ? L[0].th0 + 0.045 : L[0].th1 - 0.045; const a0 = P(D1.ro - 0.6, thd); const dir = { x: c0.x - a0.x, z: c0.z - a0.z }; const dl = Math.hypot(dir.x, dir.z); dir.x /= dl; dir.z /= dl;
    const b0 = { x: c0.x - dir.x * (SAT.rp - 0.5), z: c0.z - dir.z * (SAT.rp - 0.5) }; const bl = Math.hypot(b0.x - a0.x, b0.z - a0.z); const nb = Math.round(bl / 0.42); const bry = Math.atan2(dir.x, dir.z); const sag = 0.55;
    const side = { x: dir.z, z: -dir.x }; let pr = null;
    for (let k = 0; k <= nb; k++) { const t = k / nb; const y = py - sag * 4 * t * (1 - t); const x = a0.x + (b0.x - a0.x) * t, z = a0.z + (b0.z - a0.z) * t;
      if (k < nb) { const t2 = (k + 0.5) / nb; const y2 = py - sag * 4 * t2 * (1 - t2); const xm = a0.x + (b0.x - a0.x) * t2, zm = a0.z + (b0.z - a0.z) * t2;
        B.box('wood', 1.5, 0.08, bl / nb - 0.06, xm, y2 - 0.04, zm, { r: [0, bry, 0], color: k % 2 ? 0xb88250 : 0xa06c3e }); B.colBox(xm, y2 - 0.2, zm, 1.5, 0.4, bl / nb + 0.02, { rot: bry, walk: true }); }
      const cur = { x, z, y }; if (pr) for (const sd of [-1, 1]) { const o = 0.78 * sd; D.rod('paint', V3(pr.x + side.x * o, pr.y + 1.0, pr.z + side.z * o), V3(x + side.x * o, y + 1.0, z + side.z * o), 0.03, { color: 0xc9a46a, seg: 3 }); }
      if (k % 3 === 0) for (const sd of [-1, 1]) { const o = 0.78 * sd; D.rod('paint', V3(x + side.x * o, y, z + side.z * o), V3(x + side.x * o, y + 1.0, z + side.z * o), 0.025, { color: 0xc9a46a, seg: 3 }); }
      pr = cur; }
    for (const sd of [-1, 1]) { const o = 0.85 * sd; for (let k = 0; k < 4; k++) { const t = (k + 0.5) / 4; const y = py - sag * 4 * t * (1 - t); B.colBox(a0.x + (b0.x - a0.x) * t + side.x * o, y + 0.5, a0.z + (b0.z - a0.z) * t + side.z * o, 0.15, 1.2, bl / 4 + 0.2, { rot: bry }); } }
    // platform rail with gaps (bridge side + ladder side), hut on the far side
    const tb = Math.atan2(-dir.x, -dir.z), tl = Math.atan2(dir.x, dir.z) + st.s * 0.9; const n = 14;
    for (let k = 0; k < n; k++) { const a = k / n * PI * 2, a2 = (k + 1) / n * PI * 2; const gap = [tb, tl].some((gA) => { let d = Math.abs(((a + a2) / 2 - gA) % (PI * 2)); if (d > PI) d = PI * 2 - d; return d < 0.42; }); if (gap) continue;
      const p1 = { x: c0.x + Math.sin(a) * (SAT.rp - 0.1), z: c0.z + Math.cos(a) * (SAT.rp - 0.1) }, p2 = { x: c0.x + Math.sin(a2) * (SAT.rp - 0.1), z: c0.z + Math.cos(a2) * (SAT.rp - 0.1) };
      B.cyl('wood', 0.06, 0.07, 1.05, p1.x, py + 0.52, p1.z, { color: 0x5a3a22, seg: 5 }); B.rod('paint', V3(p1.x, py + 1.0, p1.z), V3(p2.x, py + 1.0, p2.z), 0.035, { color: 0xc9a46a, seg: 4 }); B.colBox((p1.x + p2.x) / 2, py + 0.55, (p1.z + p2.z) / 2, Math.hypot(p2.x - p1.x, p2.z - p1.z) + 0.1, 1.1, 0.2, { rot: Math.atan2(p2.x - p1.x, p2.z - p1.z) - PI / 2 }); }
    { const ah = tb + PI + st.s * 0.15; const hp = { x: c0.x + Math.sin(ah) * 2.05, z: c0.z + Math.cos(ah) * 2.05 }; B.push(hp.x, py, hp.z, ah);
      B.box('wood', 2.0, 1.9, 1.2, 0, 0.95, 0, { color: 0xd0a070 }); B.colBox(0, 0.95, 0, 2.0, 1.9, 1.2); B.box('roof', 2.5, 0.12, 1.8, 0, 2.05, 0.1, { r: [-0.35, 0, 0], color: 0x3f9a6a });
      B.cyl(winMat(), 0.26, 0.26, 0.05, 0, 1.15, 0.61, { r: [PI / 2, 0, 0], seg: 10 }); B.torus('wood', 0.3, 0.05, 0, 1.15, 0.63, { color: 0x5a3a22, ts: 10, rs: 3 }); B.pop();
      const lp = { x: c0.x + Math.sin(tb + 0.5) * 1.3, z: c0.z + Math.cos(tb + 0.5) * 1.3 }; lantern(D, lp.x, py + 2.6, lp.z, 0.9, 0xffc061, G, { y: py + 0.02, r: 3 }); }
    // rope ladder (the game's rope climbing): hangs just outside the rim
    const lx = c0.x + Math.sin(tl) * (SAT.rp + 0.3), lz = c0.z + Math.cos(tl) * (SAT.rp + 0.3); const ly0 = Hl(lx, lz); const tp = { x: c0.x + Math.sin(tl) * (SAT.rp - 0.9), z: c0.z + Math.cos(tl) * (SAT.rp - 0.9) };
    ropeLadder(D, lx, lz, ly0, py + 0.9, tl);
    ladders.push({ id: 'bigtree:ladder' + (st.s < 0 ? 0 : 1), x: lx, z: lz, y0: ly0, y1: py + 0.6, top: { x: tp.x, y: py, z: tp.z }, face: tl + PI });
  }
  // L4 → lookout ladder
  { const lx = P(LOOK.r + 0.35, l4th), tp = P(LOOK.r - 1.3, l4th); ropeLadder(D, lx.x, lx.z, Y0 + L[3].h, Y0 + LOOK.h + 0.9, l4th); ladders.push({ id: 'bigtree:ladder2', x: lx.x, z: lx.z, y0: Y0 + L[3].h, y1: Y0 + LOOK.h + 0.6, top: { x: tp.x, y: Y0 + LOOK.h, z: tp.z }, face: l4th + PI }); }

  // ---- lookout on the crown: round deck, rail (ladder + zipline gaps), mast with bunting, telescope
  const zip = zipEnds(); const ly = Y0 + LOOK.h;
  { B.cyl('wood', LOOK.r, LOOK.r - 0.4, 0.4, TA.u, ly - 0.2, TA.v, { color: 0xb88250, seg: 24, uv: 0.5 }); B.colCyl(TA.u, ly - 0.45, TA.v, LOOK.r, 0.45);
    for (let k = 0; k < 10; k++) { const a = k / 10 * PI * 2; const a1 = P(R(TH - 3) - 0.2, a), b1 = P(LOOK.r - 0.5, a); B.beam('wood', V3(a1.x, ly - 3.4, a1.z), V3(b1.x, ly - 0.35, b1.z), 0.22, 0.22, { color: 0x6b4226 }); }
    const n = 22; for (let k = 0; k < n; k++) { const a = k / n * PI * 2, a2 = (k + 1) / n * PI * 2; const mid = (a + a2) / 2; const gap = [l4th, zip.th].some((gA) => { let d = Math.abs((mid - gA) % (PI * 2)); if (d > PI) d = PI * 2 - d; return d < 0.2; }); if (gap) continue;
      const p1 = P(LOOK.r - 0.15, a), p2 = P(LOOK.r - 0.15, a2); B.cyl('wood', 0.07, 0.08, 1.1, p1.x, ly + 0.55, p1.z, { color: 0x5a3a22, seg: 5 }); B.rod('paint', V3(p1.x, ly + 1.05, p1.z), V3(p2.x, ly + 1.05, p2.z), 0.045, { color: 0xc9a46a, seg: 4 }); B.colBox((p1.x + p2.x) / 2, ly + 0.55, (p1.z + p2.z) / 2, Math.hypot(p2.x - p1.x, p2.z - p1.z) + 0.1, 1.1, 0.2, { rot: Math.atan2(p2.x - p1.x, p2.z - p1.z) - PI / 2 }); }
    B.cyl('wood', 0.14, 0.18, 7, TA.u, ly + 3.5, TA.v, { color: 0x5a3a22, seg: 6 }); B.colCyl(TA.u, ly, TA.v, 0.25, 7);
    D.cone('paint', 1.0, 1.4, TA.u, ly + 6.2, TA.v, { color: 0x4fae5a, seg: 4 }); // little leaf pennant
    const cols = [0xff5d73, 0xffd23f, 0x4cc9f0, 0x80ed99, 0xff9e00, 0xb388eb];
    for (const [k, a] of [0.9, 2.6, 4.2, 5.6].entries()) { const e = P(LOOK.r - 0.12, a); const st0 = V3(TA.u, ly + 6.6, TA.v), en = V3(e.x, ly + 2.45, e.z); D.rod('paint', st0, en, 0.015, { color: 0xf6f1e2, seg: 3 }); // bunting from the mast top to the lantern posts
      for (let f = 1; f < 6; f++) { const q = st0.clone().lerp(en, f / 6); D.cone('paint', 0.16, 0.3, q.x, q.y - 0.18, q.z, { color: cols[(k + f) % 6], seg: 3, r: [PI, a, 0] }); } }
    const tp = P(LOOK.r - 1.6, zip.th + 0.75); D.push(tp.x, ly, tp.z, zip.th + 0.75); for (let k = 0; k < 3; k++) { const a = k / 3 * PI * 2; D.rod('paint', V3(Math.sin(a) * 0.45, 0, Math.cos(a) * 0.45), V3(0, 1.1, 0), 0.03, { color: 0x5a3a22, seg: 3 }); }
    D.cyl('gloss', 0.09, 0.13, 0.9, 0, 1.25, 0.1, { r: [PI / 2 - 0.25, 0, 0], color: 0xc89a3a, seg: 8 }); D.cyl('gloss', 0.14, 0.14, 0.06, 0, 1.36, 0.56, { r: [PI / 2 - 0.25, 0, 0], color: 0x2a3a55, seg: 8 }); D.pop(); B.colCyl(tp.x, ly, tp.z, 0.4, 1.3);
    for (const a of [0.9, 2.6, 4.2, 5.6]) { const pp = P(LOOK.r - 0.12, a), lp = P(LOOK.r - 0.75, a); B.cyl('wood', 0.07, 0.08, 2.4, pp.x, ly + 1.2, pp.z, { color: 0x5a3a22, seg: 5 }); D.beam('paint', V3(pp.x, ly + 2.35, pp.z), V3(lp.x, ly + 2.35, lp.z), 0.06, 0.06, { color: 0x3a2a1e }); lantern(D, lp.x, ly + 2.33, lp.z, 0.9, 0xffc061, G, { y: ly + 0.02, r: 3 }); G.add(V3(lp.x, ly + 1.95, lp.z), 0xffa040, 2.4); } // lanterns on tall rail posts
    const tw = wpos(tp.x, ly, tp.z); W.addInteract({ id: 'bigtree:telescope', x: tw.x, y: ly, z: tw.z, r: 2.2, dy: 3, icon: '🔭', label: 'نگاه با دوربین 🔭', use: () => telescope(g) });
  }
  // ---- zipline: anchor post at the lookout rim, rope down to a landing deck in the meadow
  const zs = V3(zip.s.x, ly + 2.7, zip.s.z); const egy = Hl(zip.e.x, zip.e.z); const ze = V3(zip.e.x, egy + 3.1, zip.e.z);
  { B.cyl('wood', 0.16, 0.2, 3.2, zip.s.x, ly + 1.6, zip.s.z, { color: 0x5a3a22, seg: 6 }); B.colCyl(zip.s.x, ly, zip.s.z, 0.25, 3.2);
    const dir = Math.atan2(ze.x - zs.x, ze.z - zs.z), zhl = Math.hypot(ze.x - zs.x, ze.z - zs.z); const yE = ze.y - (zs.y - ze.y) / zhl * 1.7; // the rope runs on to the end post (same line)
    D.rod('paint', zs, V3(ze.x + Math.sin(dir) * 1.7, yE, ze.z + Math.cos(dir) * 1.7), 0.045, { color: 0x6a5a4a, seg: 4 }); B.push(zip.e.x, egy, zip.e.z, dir);
    B.box('wood', 3.2, 0.3, 3.2, 0, 0.35, -0.2, { color: 0xb07a48 }); B.colBox(0, 0.25, -0.2, 3.2, 0.5, 3.2, { walk: true }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.cyl('wood', 0.12, 0.12, 0.6, sx * 1.4, 0.2, -0.2 + sz * 1.4, { color: 0x5a3a22, seg: 5 });
    const ph = yE - egy + 0.25; B.cyl('wood', 0.18, 0.22, ph, 0, ph / 2, 1.7, { color: 0x5a3a22, seg: 6 }); B.colCyl(0, 0, 1.7, 0.25, ph); B.pop();
  }
  const zt = new Mk(91, { remap: { metal: 'paint' } }); zt.torus('paint', 0.16, 0.04, 0, 0.1, 0, { r: [0, PI / 2, 0], color: 0x3a3a40, ts: 10, rs: 3 }); zt.box('paint', 0.06, 0.5, 0.06, 0, -0.18, 0, { color: 0x3a3a40 }); zt.cyl('paint', 0.04, 0.04, 0.7, 0, -0.45, 0, { r: [0, 0, PI / 2], color: 0xd63a2a, seg: 6 });
  const trolley = zt.finish().group; const FG = new THREE.Group(); FG.name = 'bigtreeMoving'; FG.position.set(isl.x, 0, isl.z); FG.rotation.y = yaw; isl.meshes.group.add(FG); FG.add(trolley); trolley.position.copy(zs).addScaledVector(_w.copy(ze).sub(zs).normalize(), 1.2);
  const seat = new THREE.Group(); FG.add(seat); const zdir = _w.copy(ze).sub(zs).normalize().clone(); const zlen = zs.distanceTo(ze);

  // ---- canopy tiers: squashed leaf blobs on big branches (kept clear of the walkway, decks and zipline)
  for (const [ti, T] of TIERS.entries()) {
    const wo = R(T.h) + 0.25 + WWD + 1.4; // walkway outer edge + clearance at this tier
    const n = Math.round((T.r1 * 2 * PI) / (T.s * 1.3)); let placed = 0; const bl = []; // blobs (for branch targets)
    for (let k = 0; k < n * 3 && placed < n * 1.5; k++) {
      const s0 = T.s * (0.75 + r() * 0.45), hr = s0 * 1.15, hh = s0 * 0.55; const a = k * 2.399 + ti * 0.7; const rmin = Math.max(T.r0, wo + hr * 0.85);
      const rho = rmin + r() * Math.max(1, T.r1 - rmin); const y = T.h + (r() - 0.5) * 2.4 - (rho - rmin) * 0.1;
      if (!blobClear(S, rho, a, y, hr, hh) || zipNear(zip, rho, a, y, ly, s0)) continue;
      const p = P(rho, a); placed++; bl.push({ a, rho, y });
      B.ico(leafM, s0, p.x, Y0 + y, p.z, { detail: 1, sc: [1.15, 0.55, 1.15], r: [0, r() * 6, 0], color: LEAF[(k + ti) % LEAF.length], jit: 0.06, shade: (x, yy) => 0.72 + 0.28 * clamp(yy / hh * 0.5 + 0.5, 0, 1) });
      if (r() < 0.3) for (let v = 0; v < 2; v++) { const q = P(rho + (r() - 0.5) * s0, a + (r() - 0.5) * 0.3); const vl = 2 + r() * 4; D.cyl('paint', 0.05, 0.05, vl, q.x, Y0 + y - hh * 0.8 - vl / 2, q.z, { color: 0x3f8a30, seg: 3 }); }
    }
    // big branches from the trunk up into the tier, only where they miss the walkway + its head room
    let made = 0; for (let k = 0; k < bl.length && made < 6; k++) { const t0 = bl[(k * 5) % bl.length]; const a = t0.a; const h0 = T.h - 7; const re = Math.min(t0.rho - 2, wo + 3);
      let ok = true; for (let q = 0; q <= 8 && ok; q++) { const t = q / 8; if (!branchClear(S, R(h0) + (re - R(h0)) * t, a, h0 + (t0.y - 1 - h0) * t, 0.9 - 0.4 * t)) ok = false; } if (!ok) continue;
      const a0 = P(R(h0) - 0.4, a), b0 = P(re, a), c0 = P(t0.rho - 1, a); B.rod('wood', V3(a0.x, Y0 + h0, a0.z), V3(b0.x, Y0 + t0.y - 1, b0.z), 1.0, { r2: 0.55, color: BARK, seg: 7 }); B.rod('wood', V3(b0.x, Y0 + t0.y - 1, b0.z), V3(c0.x, Y0 + t0.y, c0.z), 0.55, { r2: 0.3, color: BARK, seg: 6 }); made++; }
  }

  // ---- install static geometry + glow + fireflies
  install(c, B.finish(), isl.x, 0, isl.z, yaw, 'group');
  install(c, D.finish({ noShadow: true }), isl.x, 0, isl.z, yaw, 'deco');
  const gl = G.build({ size: 1.5 }); gl.position.set(isl.x, 0, isl.z); gl.rotation.y = yaw; isl.meshes.deco.add(gl);
  { const pts = [], cols = []; const fc = [[0.85, 1, 0.42], [1, 0.92, 0.45], [0.7, 1, 0.6]];
    for (let k = 0; k < 150; k++) { const a = r() * PI * 2; const onTree = k < 40; const rho = onTree ? 9 + r() * 16 : 14 + r() * 60; const p = P(rho, a); const gy = onTree ? Y0 + 10 + r() * 34 : Hl(p.x, p.z) + 0.6 + r() * 2.6; if (!onTree && gy < 1.5) continue; pts.push(p.x, gy, p.z); cols.push(...fc[k % 3]); }
    const ff = glowPoints(pts, cols, { size: 0.7, fly: 1.4 }); ff.position.set(isl.x, 0, isl.z); ff.rotation.y = yaw; isl.meshes.deco.add(ff); }

  // ---- interactions: rope ladders (up and down), zipline
  for (const Ld of ladders) {
    const wb = wpos(Ld.x, Ld.y0, Ld.z), wt = wpos(Ld.top.x, Ld.top.y, Ld.top.z); const RP = { x: wb.x, z: wb.z, y0: Ld.y0, y1: Ld.y1, top: { x: wt.x, y: Ld.top.y, z: wt.z }, face: Ld.face + yaw };
    W.addInteract({ id: Ld.id, x: wb.x, y: Ld.y0, z: wb.z, r: 2.4, dy: 3, icon: '🪜', label: 'از نردبان طنابی بالا برو 🪜', use: (p) => (p || g.player).grabRope?.(RP) });
    W.addInteract({ id: Ld.id + 'Top', x: wt.x, y: Ld.top.y, z: wt.z, r: 1.6, dy: 2.5, icon: '🪜', label: 'از نردبان پایین برو 🪜', use: (p) => { const pl = p || g.player; pl.grabRope?.(RP); pl.pos.y = Math.min(RP.y1 - 0.3, pl.pos.y); } });
  }
  const zw = wpos(P(LOOK.r - 1.6, zip.th).x, ly, P(LOOK.r - 1.6, zip.th).z); const ZR = { busy: false };
  const zh = Math.hypot(zdir.x, zdir.z); const exitP = { x: ze.x + zdir.x / zh * 2.4 + zdir.z / zh * 1.9, z: ze.z + zdir.z / zh * 2.4 - zdir.x / zh * 1.9 }; // beside the end post, not behind it const exW = wpos(exitP.x, Hl(exitP.x, exitP.z), exitP.z);
  W.addInteract({ id: 'bigtree:zip', x: zw.x, y: ly, z: zw.z, r: 2.2, dy: 3, icon: '🪂', label: 'با طناب سُر بخور پایین! 🪂', enabled: () => !ZR.busy, use: () => {
    const dur = Math.max(7, zlen / 15); const cpos = new THREE.Vector3(), fw = new THREE.Vector3(); let cheer = false;
    seat.position.copy(zs).setY(zs.y - 1.95); seat.rotation.set(0, Math.atan2(zdir.x, zdir.z), 0); trolley.position.copy(zs);
    const ok = ride(g, { seat, dur, pose: 'rope', exit: { x: exW.x, y: exW.y + 0.1, z: exW.z, heading: yaw + Math.atan2(zdir.x, zdir.z) },
      tick(dt) { ZR.t += dt; const u = clamp(ZR.t / dur, 0, 1); const e = u < 0.15 ? (u / 0.15) ** 2 * 0.075 : u > 0.9 ? 1 - ((1 - u) / 0.1) ** 2 * 0.05 : 0.075 + (u - 0.15) / 0.75 * 0.875;
        const d = e * (zlen - 1.5); trolley.position.copy(zs).addScaledVector(zdir, d); seat.position.copy(trolley.position); seat.position.y -= 1.95; seat.rotation.z = Math.sin(ZR.t * 3) * 0.06; },
      cam(tt, u, pos, look, wp) { fw.copy(zdir); fw.y = 0; fw.normalize().applyAxisAngle(_v.set(0, 1, 0), yaw); cpos.copy(wp).addScaledVector(fw, -7); cpos.y = wp.y + 3.2; pos.copy(cpos); look.copy(wp).addScaledVector(fw, 12); look.y = wp.y - 2;
        if (u > 0.35 && !cheer) { cheer = true; g.say('ووووییییی! مثل پرنده‌ها پرواز می‌کنم! 🦜', 3); g.audio.play('cheer', { vol: 0.6 }); } },
      onEnd(aborted) { ZR.busy = false; trolley.position.copy(zs).addScaledVector(zdir, 1.2); seat.rotation.z = 0; if (!aborted && !g.state.opened.bigtreeZip) { g.state.opened.bigtreeZip = 1; g.addXP?.(30); g.toast('🪂 هوراااا! از بالای درخت کهن تا پایین سُر خوردی!', 'gold'); } } });
    if (ok) { ZR.busy = true; ZR.t = 0; g.audio.play('rope'); }
  } });

  // ---- people: grandpa Root at the foot of the tree, folk in the meadow
  const gp = P(R(0) + 4.2, segs[0].th - 0.45); const gw = wpos(gp.x, Y0, gp.z);
  npc(game, 'bigtreeGrandpa', { name: 'بابابزرگ ریشه', role: 'نگهبان درخت کهن', look: { skin: 0xe8b890, beard: 0xf2f2f2, hat: 'straw', coat: 0x4f8a3a, shirt: 0xf6e9c8, pants: 0x6b4a2a, belt: 0x8a5a2a, size: 1.0, fat: false, mustache: true } },
    { x: gw.x, y: Y0, z: gw.z, rot: yaw + segs[0].th - 0.45, pose: 'idle' }, () => grandpa(g), 'صحبت با بابابزرگ ریشه 🌳');
  for (let k = 0; k < 6; k++) { const a = segs[0].th + 1.2 + k * 0.9; const p = P(R(0) + 6 + (k % 2) * 6, a); sp(p.x, Y0, p.z, Math.atan2(-Math.sin(a), -Math.cos(a))); }
  folkLazy(game, isl, 7, () => ({ pts: walkPts(game, F, -70, 70, -70, 120, 5, (u, v) => { const d = Math.hypot(u - TA.u, v - TA.v); return d > 16 && d < 75; }), spots }), isl.seed);
  // harbour: pier from the beach in front
  let pv0 = 140, sv = 150; for (let v = 60; v < 200; v += 0.5) { if (Hl(0, v) < 1.6 && pv0 === 140) pv0 = v - 1.2; if (Hl(0, v) < 0.35) { sv = v; break; } }
  const pv1 = sv + 22; const pk = new Mk(isl.seed + 7, { remap: { metal: 'paint', planks: 'wood' } });
  pk.box('wood', 4, 0.3, pv1 - pv0, 0, 1.55, (pv0 + pv1) / 2, { color: 0xc89058, uv: 0.5 }); pk.colBox(0, (1.7 - 7) / 2, (pv0 + pv1) / 2, 4, 1.7 + 7, pv1 - pv0, { walk: true });
  for (let v = pv0 + 2; v <= pv1; v += 4) for (const s of [-1, 1]) pk.cyl('wood', 0.2, 0.2, 9, s * 1.75, -2.9, v, { color: 0x5a3a26, seg: 6 });
  for (const v of [pv0 + 6, pv1 - 1]) { pk.cyl('wood', 0.1, 0.12, 3.2, 1.75, 3.2, v, { color: 0x3a2a1e, seg: 5 }); lantern(pk, 1.75, 4.7, v, 1, 0xffc061, G2(), { y: 1.7, r: 3 }); }
  install(c, pk.finish(), isl.x, 0, isl.z, yaw, 'deco');
  const step = wpos(0, 1.72, pv1 - 1.5); const moor = F.w(0, pv1 + 14);
  dock(game, { id: 'bigtree', x: moor.x, z: moor.z, r: 22, step: { x: step.x, y: step.y, z: step.z, heading: yaw + PI } });
  const pc = F.w(0, pv1); game.world.portInfo?.ports?.push({ id: 'bigtree', x: pc.x, z: pc.z, r: 110 });
  relocateSites(game, isl, (x, z) => { const l = F.l(x, z); return Math.hypot(l.u - TA.u, l.v - TA.v) > 40 && !(Math.abs(l.u) < 8 && l.v > 20); });
}
let _g2 = null; function G2() { return _g2 || (_g2 = { add() { return this; }, ground() { return this; } }); } // pier lanterns: no halos (kept cheap)
function zipNear(zip, rho, a, y, ly, s) { const p = P(rho, a); const dx = zip.e.x - zip.s.x, dz = zip.e.z - zip.s.z; const L2 = dx * dx + dz * dz; const t = clamp(((p.x - zip.s.x) * dx + (p.z - zip.s.z) * dz) / L2, 0, 1); const d = Math.hypot(p.x - zip.s.x - dx * t, p.z - zip.s.z - dz * t); const zy = (ly - Y0 + 2.7) * (1 - t); return d < s * 1.3 && Math.abs(zy - y) < s * 0.9 + 1.5; }
// rope ladder: two side ropes + rungs, hanging from y1 to y0, facing angle th (rungs perpendicular)
function ropeLadder(k, x, z, y0, y1, th) { const sx = Math.cos(th) * 0.28, sz = -Math.sin(th) * 0.28; for (const s of [-1, 1]) k.rod('paint', V3(x + sx * s, y0, z + sz * s), V3(x + sx * s, y1, z + sz * s), 0.03, { color: 0xc9a46a, seg: 3 });
  for (let y = y0 + 0.3; y < y1 - 0.1; y += 0.38) k.box('paint', 0.62, 0.05, 0.08, x, y, z, { r: [0, th, 0], color: 0x8a5a33 }); }

const GP_LINES = ['این درخت از مادربزرگِ مادربزرگِ مادربزرگم هم پیرتره! تازه هنوز هر بهار جوونه می‌زنه! 🌱', 'یه راز: از بالای درخت یه طناب سُرسُره‌ای هست... ولی محکم بچسب، کلاهت باد می‌بره! 🪂', 'اون بالا یه دوربین دوچشمی هست. سلام منو به ابرها برسون! ☁️', 'شب‌ها کرم‌های شب‌تاب میان مهمونی. من براشون لالایی می‌خونم! ✨'];
function grandpa(g) {
  const D = g.ui.dialog; g.audio.play('click'); const line = GP_LINES[Math.floor(Math.random() * GP_LINES.length)];
  const give = () => { if (g.time > (g._gpT || -1e9) + 90) { g._gpT = g.time; g.addXP?.(8); g.particles?.hearts?.(g.player.pos.clone().setY(g.player.pos.y + 2)); g.toast('🌰 بابابزرگ ریشه بهت یه بادوم برشته داد. خوشمزه بود!', 'green'); } };
  D ? D.show([{ who: 'bigtreeGrandpa', text: line }], { onDone: give }) : give();
}
function telescope(g) {
  g.player.doAction('spyglass', 3, { tool: 'spyglass' }); g.audio.play('click');
  g.say(g.state.opened.bigtreeLook ? 'اون دور دورا یه کشتی دزد دریایی دیدم... نه بابا، یه نهنگ بود که داشت عطسه می‌کرد! 🐳' : 'وااای! از این بالا همه‌ی جزیره‌ها مثل کلوچه‌های کوچولو پیدان! 🏝️', 4);
  if (!g.state.opened.bigtreeLook) { g.state.opened.bigtreeLook = 1; g.addXP?.(20); }
}

export default { biome, veg, shape, plan, decorate,
  surface: (x, z, y, isl) => { const l = loc(isl, x, z); const d = Math.hypot(l.u - TA.u, l.v - TA.v); if (y > Y0 + 0.6 && d < 34) return 'wood'; return y > 2 ? 'grass' : y > 0.3 ? 'sand' : null; } };
