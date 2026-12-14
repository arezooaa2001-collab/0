// «بندر بادگیر» — a sunny Persian-Gulf harbour town: sand-coloured adobe houses with tall wind-catchers (بادگیر),
// a domed covered bazaar you can walk through, a water reservoir (آب‌انبار), a caravanserai courtyard with a fountain,
// pomegranate trees and resting camels, a walled date-palm grove, a stone quay and jetty with moored dhows (لنج).
// Night: coloured glass lanterns (emissive + additive halos and light pools, no real lights).
// Interactive: a tea seller (funny line + ship repair toast) and a spice merchant who opens the market.
import * as THREE from 'three';
import { Mk, tpl, frame, install, Glow, lantern, archWallGeo, archPlateGeo, tileMat, winMat, glowVC, adobeMat, rug, pot, pile, relocateSites, dock, npc, folkLazy, walkPts, bindUniforms, V3, PI } from './pack-a.js';
import { rng, clamp } from '../../core/util.js';
import { signBoard, FRUIT } from '../../models/buildings.js';
const vase = (k, x, y, z, h, r, c1, c2) => pot(k, x, y, z, h, r * 1.15, c1, c2);
const fruitPile = (k, x, y, z, color, rad, nx, nz) => pile(k, x, y, z, color, rad * 1.2, Math.min(nx, 3), Math.min(nz, 3));

const VQ = 150, Y0 = 2.6; // quay line (local v, towards the sea) and the town terrace height
const fy = (isl) => isl._fy ?? (isl._fy = Math.atan2(-isl.x, 420 - isl.z)); // the town faces Coral Port
const SAND = [0xecd09e, 0xe6c590, 0xf2dcb2, 0xdfb987, 0xead5ab, 0xf4e6c8, 0xe2bf8c];
const DOORS = [0x1e9aa8, 0x2f62b8, 0x2f8a5a, 0x8a5a33, 0xb8402e, 0x1e9aa8];
const LANT = [0xffb347, 0x4fd6e0, 0xff6b5a, 0xffd36b, 0x7be07b];
const tplCrate = tpl('pa:crate09', () => new THREE.BoxGeometry(0.9, 0.9, 0.9)), tplTorus = tpl('pa:coil', () => new THREE.TorusGeometry(1, 0.11, 4, 10)), tplSlot = tpl('pa:plane', () => new THREE.PlaneGeometry(1, 1));
const C = new THREE.Color();
let A = null; // adobe material (created on first decorate)
const tone = (hex, k) => C.set(hex).multiplyScalar(k).getHex();
const aoY = (H, k0 = 0.8) => (x, y) => k0 + (1 - k0) * clamp((y + H / 2) / (H * 0.4), 0, 1);

// houses: [u, v, w, d, h, rot (front direction in the island frame), badgirs 0|1|2]
const HOUSES = [
  [-49, 128, 9, 10, 5.4, 0, 1], [-38, 129, 8, 9, 7.2, 0, 1], [-25.5, 128, 10, 9, 5.0, 0, 0], [-13, 128.5, 9, 10, 6.4, 0, 2],
  [13, 128, 10, 10, 6.0, 0, 1], [25, 129, 9, 9, 5.2, 0, 0], [37, 128, 8, 10, 7.6, 0, 2], [49, 129, 9, 9, 5.0, 0, 1],
  [-14, 108, 11, 10, 5.6, PI / 2, 1], [14, 108, 11, 10, 6.2, -PI / 2, 1], [-37, 106, 10, 12, 5.0, 0, 1], [38, 107, 11, 11, 6.6, 0, 2],
  [-53, 104, 8, 9, 4.8, 0, 0], [53, 104, 8, 9, 5.0, 0, 1],
  [-19, 88, 13, 10, 5.6, PI / 2, 1], [19, 86, 13, 10, 6.0, -PI / 2, 2], [-19, 64, 12, 10, 4.8, PI / 2, 0], [19, 64, 12, 10, 5.2, -PI / 2, 1],
  [36, 80, 10, 10, 5.4, 0, 1], [46, 60, 9, 9, 4.6, PI, 0],
];
const BAZ = { v0: 52, v1: 98, W: 12, H: 5.4 };
const RES = { u: -44, v: 78, r: 8 };
const CAR = { v0: 2, v1: 38, hw: 20 };
const JET = { u0: 5, u1: 13, len: 40 };

// ---------------------------------------------------------------- terrain
export const biome = { sand: 0xf3dcaa, wet: 0xd4b07c, grass: 0xe9cd96, grass2: 0xdfbd85, rock: 0xc49a70, under: 0xe6cf9c };
export const veg = [
  ['palm', 18, 'beachland', [0.85, 1.15], { coconuts: false }], ['bush', 18, 'land', [0.7, 1.1], { dry: true }], ['grass', 50, 'land', null, { dry: true }],
  ['rock', 22, 'any', [0.8, 2.0]], ['boulder', 8, 'high', [1, 1.8]], ['shell', 16, 'beach'], ['coral', 26, 'shallow'],
];
function shape(isl, c) {
  const { t, x, z, N, under, smoothstep: ss, lerp } = c;
  const yaw = fy(isl); const dx = x - isl.x, dz = z - isl.z; const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const u = dx * cs - dz * sn, v = dx * sn + dz * cs;
  let nat;
  if (t >= 1) nat = under(t);
  else {
    const back = ss(-0.06, -0.42, v / isl.r); // dunes and red rocky hills behind the town
    const hill = Math.pow(ss(0.95, 0.3, t), 0.8); const dune = 0.4 + 0.6 * (N.fbm(u * 0.013 + 3.1, v * 0.013, 3) * 0.5 + 0.5) + 0.25 * N.ridge(u * 0.02, v * 0.02, 2);
    nat = 0.25 + ss(1.0, 0.85, t) * (Y0 - 0.25) + hill * back * (isl.h * 1.7 - Y0) * dune + N.n2(x * 0.06, z * 0.06) * 0.6 * back * ss(0.95, 0.7, t);
  }
  // harbour: the terrace runs square to the quay line, deep water right in front of the quay wall
  const w = ss(84, 58, Math.abs(u)) * ss(VQ - 48, VQ - 28, v); if (w <= 0) return nat;
  const hb = v < VQ - 0.6 ? Y0 : v < VQ + 2.2 ? lerp(Y0, -6, (v - VQ + 0.6) / 2.8) : Math.min(nat, -6);
  return lerp(nat, hb, w);
}
function plan(c) {
  const { isl, zone, path } = c; const F = frame(isl, fy(isl));
  const Z = (u, v, r) => { const p = F.w(u, v); zone(p.x, p.z, r, Y0, 4); };
  const keep = (u, v, r) => { const p = F.w(u, v); isl.keep.push({ x: p.x, z: p.z, r }); };
  const P = (u1, v1, u2, v2, wd) => { const a = F.w(u1, v1), b = F.w(u2, v2); path(a.x, a.z, b.x, b.z, wd); };
  for (const [u, v, w, d] of HOUSES) Z(u, v, Math.hypot(w, d) / 2 + 1);
  for (let v = BAZ.v0; v <= BAZ.v1; v += 11.5) Z(0, v, 10);
  Z(RES.u, RES.v, RES.r + 5); for (let v = CAR.v0 + 6; v <= CAR.v1; v += 12) for (const u of [-12, 0, 12]) Z(u, v, 11);
  for (let u = -60; u <= 60; u += 15) for (let v = 0; v <= VQ; v += 15) keep(u, v, 11.5);
  for (let u = -92; u <= -54; u += 12) for (let v = -4; v <= 58; v += 12) keep(u, v, 9);
  for (let u = 52; u <= 84; u += 12) for (let v = 6; v <= 46; v += 12) keep(u, v, 9);
  P(0, VQ - 16, 0, BAZ.v1 + 2, 3.4); P(0, BAZ.v0 - 2, 0, CAR.v1 + 1, 3.2); P(-58, 118, 58, 118, 2.2); P(-8, 76, -34, 76, 2); P(-56, 52, 56, 52, 2.4);
  c.L('quay', { ...F.w(0, VQ), y: Y0 });
}

// ---------------------------------------------------------------- building blocks
function badgir(B, D, x, y, z, bw, bh, col, n = 2) {
  B.box(A, bw, bh, bw, x, y + bh / 2, z, { color: col, jit: 0.02, shade: aoY(bh, 0.88) });
  const top = y + bh; const sh = Math.min(2.4, bh * 0.45); const sw = bw / (2 * n + 1);
  for (let f = 0; f < 4; f++) {
    const a = f * PI / 2; const cs = Math.cos(a), sn = Math.sin(a);
    for (let i = 0; i < n; i++) { const off = -bw / 2 + sw * (2 * i + 1.5); B.add('paint', tplSlot, { p: [x + cs * off + sn * (bw / 2 + 0.02), top - 0.42 - sh / 2, z - sn * off + cs * (bw / 2 + 0.02)], r: [0, a, 0], sc: [sw, sh, 1], color: 0x3a2516, uv: false }); }
  }
  const lc = tone(col, 1.06);
  B.box(A, bw + 0.34, 0.26, bw + 0.34, x, top + 0.13, z, { color: lc });
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) B.box(A, 0.34, 0.34, 0.34, x + sx * bw / 2, top + 0.43, z + sz * bw / 2, { color: lc });
  D.box('wood', bw + 0.9, 0.12, 0.12, x, top - 2.2, z, { color: 0x6b4226 });
  D.box('wood', 0.12, 0.12, bw + 0.9, x, top - 2.7, z, { color: 0x6b4226 });
}
function archWindow(D, x, y, z, s = 1, frame = 0x1e9aa8) {
  D.add(frame === 'tile' ? tileMat() : 'paint', archPlateGeo(0.95 * s, 1.5 * s, 0.08), { p: [x, y, z + 0.03], color: frame === 'tile' ? 0xffffff : frame, uv: 0.6 });
  D.add(winMat(), archPlateGeo(0.68 * s, 1.24 * s, 0.06), { p: [x, y + 0.06 * s, z + 0.06] });
  D.box('wood', 0.05, 1.05 * s, 0.05, x, y + 0.6 * s, z + 0.1, { color: 0x4a2c18 }); D.box('wood', 0.62 * s, 0.05, 0.05, x, y + 0.55 * s, z + 0.1, { color: 0x4a2c18 });
  D.box(A, 1.1 * s, 0.1, 0.24, x, y - 0.03, z + 0.1, { color: 0xf2e6cc });
}
function rugGeo(D, x, y, z, w, h, ry = 0, pal = 0, flat = false) { rug(D, x, y + (flat ? 0.01 : 0), z + (flat ? 0 : 0.03), w, h, pal, { flat, ry }); }
function house(B, D, G, r, [u, v, w, d, h, rot, nb]) {
  const col = r.pick(SAND); const door = r.pick(DOORS); const pc = tone(col, 1.05);
  B.push(u, Y0, v, rot); D.push(u, Y0, v, rot);
  B.box(A, w, h + 0.8, d, 0, (h - 0.8) / 2, 0, { color: col, jit: 0.025, shade: aoY(h + 0.8), wonk: 0.01 });
  B.box(A, w + 0.22, 0.5, d + 0.22, 0, 0.05, 0, { color: tone(col, 0.84) });
  for (const s of [-1, 1]) { B.box(A, w + 0.12, 0.5, 0.28, 0, h + 0.25, s * (d / 2 - 0.08), { color: pc }); B.box(A, 0.28, 0.5, d - 0.2, s * (w / 2 - 0.08), h + 0.25, 0, { color: pc }); }
  for (let x = -w / 2 + 0.55; x <= w / 2 - 0.4; x += 1.25) B.box(A, 0.45, 0.34, 0.3, x, h + 0.66, d / 2 - 0.08, { color: pc });
  B.colBox(0, (h - 0.8) / 2, 0, w, h + 0.8, d);
  // roof beam ends + front details
  for (let x = -w / 2 + 0.7; x < w / 2 - 0.3; x += 1.25) D.box('wood', 0.13, 0.13, 0.5, x, h - 0.32, d / 2 + 0.2, { color: 0x6b4226 });
  for (let z = -d / 2 + 1.2; z < d / 2 - 0.3; z += 1.6) for (const s of [-1, 1]) D.box('wood', 0.5, 0.13, 0.13, s * (w / 2 + 0.2), h - 0.32, z, { color: 0x6b4226 });
  const dx = clamp((r() - 0.5) * (w - 3.4), -w / 2 + 1.5, w / 2 - 1.5); const fz = d / 2;
  D.add(tileMat(), archPlateGeo(1.9, 3.05, 0.1), { p: [dx, 0, fz + 0.02], uv: 0.55 });
  D.add('doorwood', archPlateGeo(1.3, 2.55, 0.12), { p: [dx, 0, fz + 0.06], color: door });
  for (const yy of [0.6, 1.5]) for (const xx of [-0.3, 0.3]) D.sph('gold', 0.045, dx + xx, yy, fz + 0.13, { ws: 4, hs: 3 });
  D.box('stone', 2.0, 0.12, 0.7, dx, 0.06, fz + 0.35, { color: 0xd8c8a8 });
  const lx = dx + (dx > 0 ? -1.25 : 1.25); D.box('metal', 0.05, 0.05, 0.5, lx, 2.75, fz + 0.25, { color: 0x2f2a24 });
  lantern(D, lx, 2.72, fz + 0.48, 0.95, r.pick(LANT), G, { y: 0.03, r: 3.2 });
  // windows (upper floor; ground floor beside the door)
  const nw = Math.max(1, Math.floor(w / 3));
  for (let i = 0; i < nw; i++) { const x = -w / 2 + (i + 0.5) * w / nw; if (Math.abs(x - dx) < 1.4 && h < 6.5) continue; archWindow(D, x, h > 6.5 ? h - 2.6 : 1.4, fz, h > 6.5 ? 1 : 0.85, r() < 0.4 ? 'tile' : door); }
  if (h > 6.5) { // carved wooden balcony (mashrabiya)
    const bx = dx > 0 ? -w / 4 : w / 4;
    D.box('wood', 2.3, 1.7, 0.7, bx, h - 2.6, fz + 0.35, { color: 0x7a4a26 }); D.box('wood', 2.5, 0.14, 0.85, bx, h - 1.68, fz + 0.4, { color: 0x5a3418 });
    for (let i = -2; i <= 2; i++) D.box('wood', 0.05, 1.5, 0.05, bx + i * 0.42, h - 2.6, fz + 0.72, { color: 0x4a2c18 });
    for (let j = -1; j <= 1; j++) D.box('wood', 2.2, 0.05, 0.05, bx, h - 2.6 + j * 0.45, fz + 0.72, { color: 0x4a2c18 });
    for (const s of [-1, 1]) D.beam('wood', V3(bx + s * 0.9, h - 3.45, fz + 0.65), V3(bx + s * 0.9, h - 4.3, fz + 0.02), 0.1, 0.1, { color: 0x5a3418 });
  }
  if (r() < 0.5) rugGeo(D, (r() - 0.5) * (w - 2), h + 0.05, fz + 0.18, 1.3, 1.5, 0, r.int(0, 3));
  if (r() < 0.6) vase(D, dx + (r() < 0.5 ? -1.3 : 1.3), 0, fz + 0.45, 0.7, 0.28, r.pick([0xc8643a, 0x1e9aa8, 0xd8a050]), 0xf2e6cc);
  // wind-catchers on the roof (back corners)
  for (let i = 0; i < nb; i++) { const bw = 1.8 + r() * 0.8; const sx = nb === 2 ? (i ? 1 : -1) : (r() < 0.5 ? -1 : 1); badgir(B, D, sx * (w / 2 - bw / 2 - 0.5), h, -(d / 2 - bw / 2 - 0.5), bw, 4.2 + r() * 2.8 + (nb === 2 ? 0 : 0.8), pc, bw > 2.2 ? 3 : 2); }
  if (r() < 0.35) { const a = V3(-w / 2 + 0.6, h + 1.1, -d / 2 + 0.8), b = V3(w / 2 - 0.6, h + 1.0, d / 2 - 1.2); D.tube('paint', new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).setY(h + 0.8), b), 0.012, { color: 0xeeeeee }); for (let k = 1; k < 4; k++) { const p = a.clone().lerp(b, k / 4); D.box('cloth', 0.5, 0.55, 0.02, p.x, p.y - 0.4, p.z, { r: [0, Math.atan2(b.x - a.x, b.z - a.z) + PI / 2, 0], color: r.pick([0xffffff, 0xe74c3c, 0x2f80c8, 0xf1c40f]) }); } }
  B.pop(); D.pop();
}
function pishtaq(B, D, G, x, z, ry, W, H, aw, ah, depth = 1.4) { // portal frame with a pointed arch, tile panel, pinnacles
  B.push(x, Y0, z, ry); D.push(x, Y0, z, ry);
  B.add(A, archWallGeo(W, H, depth, aw, ah), { color: 0xe9cf9e, uv: 0.33 });
  D.add(tileMat(), archWallGeo(aw + 2.6, ah + 1.8, 0.12, aw, ah), { p: [0, 0, depth / 2 + 0.05], uv: 0.45 });
  for (const s of [-1, 1]) D.box(A, 0.3, ah + 1.8, 0.3, s * (aw / 2 + 1.45), (ah + 1.8) / 2, depth / 2 + 0.1, { color: 0xf6e7c6 });
  D.box(A, aw + 3.2, 0.3, 0.3, 0, ah + 1.95, depth / 2 + 0.1, { color: 0xf6e7c6 });
  D.box(tileMat(), aw + 2.6, 0.7, 0.1, 0, ah + 2.6, depth / 2 + 0.05, { color: 0x9fd6ff, uv: 0.8 });
  for (const s of [-1, 1]) { B.cyl(A, 0.45, 0.5, 2.2, s * (W / 2 - 0.45), H + 1.1, 0, { color: 0xe9cf9e, seg: 8 }); B.dome(tileMat(), 0.55, s * (W / 2 - 0.45), H + 2.2, 0, { k: 1.4, ws: 8, hs: 4 }); }
  for (let i = -3; i <= 3; i++) B.box(A, 0.5, 0.4, depth, i * (W / 7.5), H + 0.2, 0, { color: 0xf0dbb0 });
  for (const s of [-1, 1]) { B.colBox(s * (W + aw) / 4, H / 2, 0, (W - aw) / 2, H, depth); lantern(D, s * (aw / 2 + 0.75), ah - 0.4, depth / 2 + 0.55, 1.2, 0xffb347, G, { y: 0.03, r: 4 }); D.box('metal', 0.06, 0.06, 0.6, s * (aw / 2 + 0.75), ah - 0.37, depth / 2 + 0.3, { color: 0x2f2a24 }); }
  B.colBox(0, (ah + H) / 2, 0, aw, H - ah, depth);
  B.pop(); D.pop();
}
function pomegranate(D, x, y, z, r) {
  D.box('stone', 2.4, 0.45, 2.4, x, y + 0.12, z, { color: 0xd8c8a8 }); D.box('paint', 2.1, 0.05, 2.1, x, y + 0.36, z, { color: 0x6b4a2a });
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + r(); D.beam('wood', V3(x, y + 0.3, z), V3(x + Math.cos(a) * 0.5, y + 2.1, z + Math.sin(a) * 0.5), 0.14, 0.14, { color: 0x6b4a32 }); }
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * PI * 2 + r(); const rr = i ? 0.9 : 0; const R = 0.85 + r() * 0.3; const bx = x + Math.cos(a) * rr, by = y + 2.6 + (i ? r() * 0.5 : 0.7), bz = z + Math.sin(a) * rr;
    D.ico('paint', R, bx, by, bz, { color: r.pick([0x3f8a3a, 0x4a9a40, 0x357a33]), jit: 0.08, detail: 1 });
    for (let k = 0; k < 2; k++) { const fa = r() * PI * 2, fe = (r() - 0.3) * 1.2; const fx = bx + Math.cos(fa) * Math.cos(fe) * R * 0.92, fyy = by + Math.sin(fe) * R * 0.92, fz = bz + Math.sin(fa) * Math.cos(fe) * R * 0.92; D.ico('gloss', 0.16, fx, fyy, fz, { color: 0xe02a3e }); }
  }
}
function camel(D, H, x, y, z, ry, saddle) { // sitting cartoon camel; head + neck go to H (animated)
  D.push(x, y, z, ry);
  const tan = 0xd6a46a, dk = 0xb8834a;
  D.sph('paint', 1, 0, 0.75, 0, { sc: [0.8, 0.62, 1.35], color: tan, ws: 12, hs: 8 });
  D.sph('paint', 0.62, 0, 1.35, -0.1, { sc: [1, 1.05, 1.1], color: tan, ws: 10, hs: 7 });
  D.sph('paint', 0.14, 0, 1.95, -0.1, { color: dk, ws: 6, hs: 4 });
  for (const s of [-1, 1]) for (const zz of [0.85, -0.85]) D.cyl('paint', 0.17, 0.2, 1.1, s * 0.62, 0.2, zz, { r: [PI / 2, 0, 0], color: dk, seg: 7 });
  D.cyl('paint', 0.05, 0.08, 0.6, 0, 0.6, -1.4, { r: [0.9, 0, 0], color: dk, seg: 5 });
  if (saddle) { D.box('cloth', 1.75, 0.08, 1.2, 0, 1.42, 0.45, { color: 0xb8322a, r: [0.15, 0, 0] }); for (const s of [-1, 1]) { D.box('cloth', 0.3, 0.7, 0.8, s * 0.95, 0.95, 0.45, { color: 0x1f3c78 }); D.box('cloth', 0.31, 0.12, 0.81, s * 0.95, 0.8, 0.45, { color: 0xf2c14e }); } }
  D.pop();
  // head + neck around the pivot at the neck base (camel-local 0, 1.2, 1.3)
  H.cyl('paint', 0.24, 0.3, 1.5, 0, 0.25, 0.05, { r: [0.55, 0, 0], color: tan, seg: 8 });
  H.sph('paint', 0.34, 0, 0.95, 0.55, { sc: [0.85, 0.85, 1.3], color: tan, ws: 10, hs: 7 });
  H.sph('paint', 0.2, 0, 0.82, 0.95, { sc: [1.1, 0.8, 1], color: 0xc89058, ws: 8, hs: 6 });
  for (const s of [-1, 1]) { H.sph('paint', 0.09, s * 0.24, 1.12, 0.65, { color: 0xffffff, ws: 6, hs: 5 }); H.sph('paint', 0.05, s * 0.27, 1.13, 0.71, { color: 0x1a1a1a, ws: 5, hs: 4 }); H.cyl('paint', 0.04, 0.07, 0.22, s * 0.25, 1.25, 0.42, { r: [0, 0, s * 0.6], color: dk, seg: 5 }); }
  H.box('paint', 0.3, 0.03, 0.05, 0, 0.72, 1.08, { color: 0x6b3a2a });
}
// lateen-rigged dhow (bow +z); 2 materials -> 2 draw calls
function dhow(seed, L = 14, Bm = 3.8) {
  const k = new Mk(seed); const r = k.r; const hullC = r.pick([0xa0632e, 0x8f5428, 0xb07038]), trim = r.pick([0x1e9aa8, 0x2f62b8, 0xd8a030]);
  const geo = new THREE.BufferGeometry(); const NL = 12, NA = 8; const pos = [];
  const sec = (t) => { const s = Math.sin(PI * clamp(t, 0, 1)); const hw = Bm / 2 * Math.max(t < 0.2 ? 0.55 + t * 2.2 : 0, Math.pow(s, 0.55)); const top = 1.5 + Math.pow(Math.max(0, t - 0.6) / 0.4, 2) * 1.6 + Math.pow(Math.max(0, 0.18 - t) / 0.18, 2) * 1.3; const bot = -1.0 * Math.pow(s, 0.35); return { hw, top, bot, z: (t - 0.5) * L + Math.pow(Math.max(0, t - 0.75) / 0.25, 2) * 1.6 * (1 - 0) }; };
  const pt = (t, a) => { const S = sec(t); return [Math.sin(a) * S.hw, S.top - (S.top - S.bot) * Math.cos(a) * (1 - 0.2 * Math.sin(a) ** 2), S.z]; };
  for (let i = 0; i < NL; i++) for (let j = 0; j < NA; j++) {
    const t0 = i / NL, t1 = (i + 1) / NL, a0 = -PI / 2 + j / NA * PI, a1 = -PI / 2 + (j + 1) / NA * PI;
    const A = pt(t0, a0), Bp = pt(t1, a0), Cp = pt(t1, a1), Dp = pt(t0, a1); pos.push(...A, ...Cp, ...Bp, ...A, ...Dp, ...Cp);
  }
  for (const s of [-1, 1]) { const S = sec(0.001); void S; } // (stern stays open under the poop deck)
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
  const cw = new THREE.Color(0xf2ebdc), ct = new THREE.Color(trim), ch = new THREE.Color(hullC), cd = new THREE.Color(hullC).multiplyScalar(0.75);
  k.add('wood', geo, { uv: false, cfn: (x, y) => (y < 0.05 ? cw : y < 0.32 ? ct : y > 2.0 ? cd : ch), shade: (x, y) => 0.85 + 0.15 * clamp((y + 1) / 2.5, 0, 1) });
  k.add('wood', geo, { inv: true, uv: false, color: 0x6b4226 }); // inside of the hull
  k.box('wood', Bm * 0.86, 0.12, L * 0.8, 0, 1.25, 0, { color: 0xc8a070, uv: false });
  k.box('wood', Bm * 0.9, 0.9, 2.8, 0, 1.75, -L / 2 + 1.9, { color: hullC, uv: false }); k.box('wood', Bm * 0.95, 0.12, 3.0, 0, 2.22, -L / 2 + 1.9, { color: 0xc8a070, uv: false });
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.box('wood', 0.06, 0.6, 0.06, s * Bm * 0.43, 2.55, -L / 2 + 0.7 + i * 0.75, { color: 0x6b4226, uv: false });
  // mast (raked forward), lateen yard and sail
  const mb = V3(0, 1.2, 1.0), mt = V3(0, 9.2, 1.9); k.rod('wood', mb, mt, 0.16, { r2: 0.1, color: 0x7a4a26, seg: 6 });
  const ya = V3(0, 2.6, L * 0.48), yb = V3(0, 12.2, -L * 0.36); k.rod('wood', ya, yb, 0.1, { color: 0x7a4a26, seg: 5 });
  const clew = V3(0.2, 2.3, -L * 0.36); const sail = new THREE.BufferGeometry(); const sp = []; const n = 6;
  const P = (i, j) => { const a = ya.clone().lerp(yb, i / n); const b = a.clone().lerp(clew, j / n); const belly = Math.sin(PI * i / n) * Math.sin(PI * j / n * 0.9) * 1.1; b.x += belly + 0.15; return b; };
  for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) { const A = P(i, j), Bq = P(i + 1, j), Cq = P(i, j + 1); sp.push(A.x, A.y, A.z, Bq.x, Bq.y, Bq.z, Cq.x, Cq.y, Cq.z); if (j < n - i - 1) { const D2 = P(i + 1, j + 1); sp.push(Bq.x, Bq.y, Bq.z, D2.x, D2.y, D2.z, Cq.x, Cq.y, Cq.z); } }
  sail.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sail.computeVertexNormals();
  k.add('cloth', sail, { uv: false, color: r.pick([0xf6ecd6, 0xf2e2c2, 0xfff4dc]), shade: (x, y) => 0.9 + 0.1 * Math.sin(y * 2.2) });
  k.rod('cloth', V3(0, 1.4, L * 0.47), mt, 0.025, { color: 0x8a7050, seg: 3 }); k.rod('cloth', V3(0, 2.3, -L * 0.42), clew, 0.025, { color: 0x8a7050, seg: 3 });
  for (const s of [-1, 1]) k.rod('cloth', V3(s * Bm * 0.45, 1.5, 0.6), mt, 0.02, { color: 0x8a7050, seg: 3 });
  k.box('cloth', 0.9, 0.5, 0.02, 0, 12.4, -L * 0.36 - 0.5, { r: [0, PI / 2, 0], color: trim });
  return k.finish();
}

// ---------------------------------------------------------------- decorate
function decorate(c) {
  const { game, isl, N } = c; const W = game.world; const r = rng(isl.seed * 7 + 1); const yaw = fy(isl); const F = frame(isl, yaw);
  bindUniforms(game); A = adobeMat();
  const B = new Mk(isl.seed), D = new Mk(isl.seed + 1, { remap: { gold: ['gloss', 0xe8b84a], metal: 'paint', doorwood: 'wood', planks: 'wood' } }), G = new Glow(); const tile = tileMat();
  const spots = [];
  const sp = (u, y, v, rot, kind) => { const p = F.w(u, v); spots.push({ x: p.x, z: p.z, y, rot: rot + yaw, kind }); };
  // ---- quay, quay wall, bastions, jetty
  B.box('stone', 117, 1.2, 18, 0, Y0 - 0.55, VQ - 8.6, { color: 0xd9c49a, uv: 0.3 });
  B.box('stone', 117, 8.7, 1.6, 0, Y0 - 4.3, VQ, { color: 0xc7ad80, uv: 0.4, shade: (x, y) => (y > 0 ? 1 : 0.55) });
  B.box('stone', 117.4, 0.1, 1.9, 0, Y0 + 0.02, VQ + 0.05, { color: 0xeadbbb });
  B.colBox(0, Y0 - 4.3, VQ, 117, 8.7, 1.6, { walk: true }); B.colBox(0, Y0 - 0.55, VQ - 8.6, 117, 1.2, 18, { walk: true });
  for (const s of [-1, 1]) { B.cyl('stone', 3.2, 3.6, 10.6, s * 59, Y0 - 4.3 + 0.95, VQ - 0.6, { color: 0xc7ad80, seg: 12, uv: 0.4 }); B.cyl('stone', 3.5, 3.5, 0.3, s * 59, Y0 + 1.0, VQ - 0.6, { color: 0xeadbbb, seg: 12 }); for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; B.box('stone', 0.8, 0.6, 0.5, s * 59 + Math.cos(a) * 3.2, Y0 + 1.45, VQ - 0.6 + Math.sin(a) * 3.2, { r: [0, -a, 0], color: 0xeadbbb }); } B.colCyl(s * 59, -6, VQ - 0.6, 3.6, Y0 + 7.8); }
  const jl = JET.len, ju = (JET.u0 + JET.u1) / 2, jw = JET.u1 - JET.u0;
  B.box('stone', jw, 9, jl, ju, Y0 - 4.5, VQ + jl / 2, { color: 0xc7ad80, uv: 0.4, shade: (x, y) => (y > 0 ? 1 : 0.55) });
  B.box('stone', 14, 9, 6, ju, Y0 - 4.5, VQ + jl - 3, { color: 0xc7ad80, uv: 0.4, shade: (x, y) => (y > 0 ? 1 : 0.55) });
  B.box('stone', jw + 0.3, 0.2, jl, ju, Y0, VQ + jl / 2, { color: 0xeadbbb }); B.box('stone', 14.3, 0.2, 6.3, ju, Y0, VQ + jl - 3, { color: 0xeadbbb });
  B.colBox(ju, Y0 - 4.5, VQ + jl / 2, jw, 9.2, jl, { walk: true }); B.colBox(ju, Y0 - 4.5, VQ + jl - 3, 14, 9.2, 6, { walk: true });
  // beacon tower at the jetty head
  { const bx = ju + 5, bz = VQ + jl - 3.5; B.cyl(A, 1.1, 1.35, 7, bx, Y0 + 3.5, bz, { color: 0xf2dcb2, seg: 10 }); B.box(tile, 2.9, 0.5, 2.9, bx, Y0 + 7.2, bz, { uv: 0.6 }); B.cyl(A, 1.5, 1.5, 0.3, bx, Y0 + 7.6, bz, { color: 0xf6e7c6, seg: 10 });
    lantern(D, bx, Y0 + 9.3, bz, 1.6, 0xffc060, G); for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4; D.box('wood', 0.1, 1.5, 0.1, bx + Math.cos(a) * 1.2, Y0 + 8.5, bz + Math.sin(a) * 1.2, { color: 0x5a3418 }); } D.dome(tile, 1.5, bx, Y0 + 9.25, bz, { k: 0.8, ws: 10, hs: 4 });
    B.colCyl(bx, Y0, bz, 1.4, 8); }
  // bollards, coils, crates, sacks, nets along the quay and the jetty
  const boll = (u, v) => { D.cyl('metal', 0.2, 0.26, 0.55, u, Y0 + 0.47, v, { color: 0x3a3d44, seg: 6 }); D.sph('metal', 0.24, u, Y0 + 0.75, v, { color: 0x3a3d44, ws: 6, hs: 3 }); B.colCyl(u, Y0 + 0.2, v, 0.28, 0.8); };
  for (let u = -54; u <= 54; u += 9) if (Math.abs(u - ju) > 6) boll(u, VQ - 0.6);
  for (let v = VQ + 4; v < VQ + jl - 6; v += 7) { boll(JET.u0 + 0.5, v); boll(JET.u1 - 0.5, v); }
  for (const [u, v, k] of [[-44, 140, 0], [-40, 139, 1], [30, 141, 2], [33, 139, 0], [46, 140, 1], [-6, 146, 2], [20, 146, 0], [ju - 1.8, VQ + 30, 1]]) {
    if (k === 0) { for (let i = 0; i < 3; i++) D.add('planks', tplCrate, { p: [u + i * 0.95, Y0 + 0.47, v], color: 0xd9a868, jit: 0.06, uv: 0.55 }); D.add('planks', tplCrate, { p: [u + 0.5, Y0 + 1.37, v], color: 0xd9a868, jit: 0.06, uv: 0.55 }); B.colBox(u + 0.95, Y0 + 0.9, v, 2.9, 1.8, 1); }
    else if (k === 1) { for (let i = 0; i < 4; i++) { const cc = r.pick([0xd8c08a, 0xc9a46a, 0xe6d0a0]); D.sph('cloth', 0.36, u + (i % 2) * 0.7, Y0 + 0.4 + (i > 1 ? 0.5 : 0), v + (i > 1 ? 0.2 : 0), { sc: [1, 0.85, 0.8], color: cc, ws: 6, hs: 4 }); } B.colBox(u + 0.35, Y0 + 0.5, v, 1.6, 1, 1); }
    else { for (let i = 0; i < 4; i++) D.add('paint', tplTorus, { p: [u, Y0 + 0.06 + i * 0.08, v], r: [PI / 2, 0, 0], color: 0xc9a46a, s: 0.4 - i * 0.02 }); }
  }
  // quay lamp posts
  for (let u = -50; u <= 50; u += 16.5) { if (Math.abs(u - ju) < 5) continue; const v = VQ - 2.2; D.box('wood', 0.22, 3.4, 0.22, u, Y0 + 1.7, v, { color: 0x6b4226 }); D.box('stone', 0.5, 0.3, 0.5, u, Y0 + 0.15, v, { color: 0xeadbbb }); D.box('wood', 0.9, 0.12, 0.12, u + 0.4, Y0 + 3.35, v, { color: 0x5a3418 }); lantern(D, u + 0.75, Y0 + 3.28, v, 1, r.pick(LANT), G, { y: Y0 + 0.08, r: 4.2 }); B.colCyl(u, Y0, v, 0.25, 3.4); }
  for (let v = VQ + 8; v < VQ + jl - 4; v += 12) { const u = JET.u1 - 0.4; D.box('wood', 0.22, 3.4, 0.22, u, Y0 + 1.7, v, { color: 0x6b4226 }); D.box('wood', 0.12, 0.12, 0.9, u, Y0 + 3.35, v + 0.4, { color: 0x5a3418 }); lantern(D, u, Y0 + 3.28, v + 0.75, 1, r.pick(LANT), G, { y: Y0 + 0.15, r: 3.6 }); }
  // ---- tea house on the quay
  { const u0 = -18, v0 = 140.5; D.push(u0, Y0, v0, 0);
    for (const [x, z] of [[-6, -3.6], [6, -3.6], [-6, 3.6], [6, 3.6]]) { D.box('wood', 0.3, 3.4, 0.3, x, 1.7, z, { color: 0x7a4a26 }); B.colCyl(u0 + x, Y0, v0 + z, 0.25, 3.4); }
    D.box('wood', 12.6, 0.25, 7.8, 0, 3.45, 0, { color: 0x6b4226 }); D.box('straw', 13, 0.18, 8.2, 0, 3.65, 0, { color: 0xe8cc8a, uv: 0.6 });
    for (let i = 0; i < 14; i++) { const x = -6.2 + i * 0.95; D.box('cloth', 0.95, 0.5, 0.03, x, 3.15, 4.15, { color: i % 2 ? 0xfff4dc : 0x1e9aa8 }); }
    for (const [x, z, ry] of [[-3.6, 1.2, 0], [0.4, 1.6, 0], [3.8, 1.0, 0]]) { D.box('wood', 2.3, 0.45, 1.6, x, 0.225, z, { r: [0, ry, 0], color: 0x8a5a33 }); rugGeo(D, x, 0.47, z, 2.2, 1.5, 0, r.int(0, 3), true); D.cyl('cloth', 0.17, 0.17, 1.9, x, 0.65, z - 0.6, { r: [0, 0, PI / 2], color: r.pick([0xf2c14e, 0xb8322a, 0x1e9aa8]), seg: 8 }); D.box('wood', 0.5, 0.06, 0.5, x + 0.4, 0.5, z + 0.2, { color: 0xb07a48 }); for (let g = 0; g < 2; g++) D.cyl('gloss', 0.035, 0.03, 0.1, x + 0.3 + g * 0.18, 0.58, z + 0.2, { color: 0xc8402a, seg: 6 }); B.colBox(u0 + x, Y0 + 0.225, v0 + z, 2.3, 0.45, 1.6, { walk: true }); sp(u0 + x, Y0 + 0.47, v0 + z + 0.1, PI, 'bench'); }
    // counter + samovar
    D.box('wood', 4.2, 1.05, 0.9, 0, 0.53, -2.4, { color: 0x7a4a26 }); D.box(tile, 4.25, 0.5, 0.05, 0, 0.6, -1.93, { uv: 0.6 }); D.box('wood', 4.4, 0.08, 1.05, 0, 1.08, -2.4, { color: 0x5a3418 }); B.colBox(u0, Y0 + 0.53, v0 - 2.4, 4.2, 1.06, 0.9);
    D.cyl('gold', 0.26, 0.32, 0.55, -1.2, 1.4, -2.45, { seg: 10 }); D.sph('gold', 0.28, -1.2, 1.75, -2.45, { ws: 10, hs: 6 }); D.cyl('gold', 0.12, 0.16, 0.18, -1.2, 2.06, -2.45, { seg: 8 }); D.sph('gloss', 0.13, -1.2, 2.24, -2.45, { color: 0xf6f1e8, ws: 8, hs: 6 }); D.cyl('gold', 0.03, 0.03, 0.3, -0.92, 1.35, -2.2, { r: [0, 0, 1.2], seg: 5 });
    for (let g = 0; g < 6; g++) D.cyl('gloss', 0.04, 0.035, 0.11, 0.2 + g * 0.22, 1.18, -2.3, { color: 0xc8402a, seg: 6 }); D.sph('paint', 0.16, 1.6, 1.2, -2.5, { sc: [1, 0.6, 1], color: 0xf6f1e8, ws: 8, hs: 5 });
    D.box('wood', 4.4, 2.5, 0.15, 0, 1.25, -3.6, { color: 0x6b4226 }); for (let i = 0; i < 3; i++) D.box('wood', 3.8, 0.06, 0.4, 0, 1.6 + i * 0.5, -3.4, { color: 0x8a5a33 }); for (let i = 0; i < 6; i++) vase(D, -1.5 + i * 0.6, 1.63 + (i % 3) * 0.5, -3.4, 0.28, 0.12, r.pick([0x1e9aa8, 0xc8643a, 0xf2e6cc, 0x2f62b8]), null);
    lantern(D, -3, 3.3, 0, 1, 0xffb347, G, { y: 0.04, r: 4.5 }); lantern(D, 3, 3.3, 0, 1, 0x4fd6e0, G, { y: 0.04, r: 4.5 }); lantern(D, 0, 3.3, -2.4, 0.9, 0xff6b5a, G);
    signBoard(D, 'چای‌خانه‌ی مش‌قاسم', 0, 4.25, 4.2, 0.8, { bg: 0x1e6f7a, fg: '#ffe9b0', icon: '🫖' });
    D.pop(); }
  // ---- houses
  for (const h of HOUSES) house(B, D, G, r, h);
  // paved main street + plaza, benches, potted oleanders, a pottery cart, water jars
  D.box('stone', 9, 0.06, VQ - 17 - BAZ.v1, 0, Y0 + 0.03, (VQ - 17 + BAZ.v1) / 2, { color: 0xe6d6b0, uv: 0.4 });
  D.box('stone', 18, 0.06, BAZ.v0 - CAR.v1 - 1, 0, Y0 + 0.03, (BAZ.v0 + CAR.v1 + 1) / 2, { color: 0xe6d6b0, uv: 0.4 });
  const oleander = (u, v) => { vase(D, u, Y0, v, 0.75, 0.42, 0xc8643a, 0xf2e6cc, 0.8); D.ico('paint', 0.7, u, Y0 + 1.35, v, { color: 0x3f8a3a, jit: 0.08, detail: 1 }); D.ico('paint', 0.5, u + 0.3, Y0 + 1.75, v - 0.2, { color: 0x4a9a40, jit: 0.08, detail: 1 }); for (let i = 0; i < 6; i++) { const a = r() * PI * 2, e = r() * 1.2; D.ico('paint', 0.11, u + Math.cos(a) * 0.68 * Math.cos(e), Y0 + 1.4 + Math.sin(e) * 0.6, v + Math.sin(a) * 0.68 * Math.cos(e), { color: r.pick([0xff6fa8, 0xff8fb1, 0xffffff]) }); } B.colCyl(u, Y0, v, 0.45, 1.2); };
  for (const [u, v] of [[-8, 132], [8.6, 132], [-8.6, 100.5], [8.6, 100.5], [-26, 133.6], [31, 133.8]]) oleander(u, v);
  for (const [u, v] of [[-17.2, 133.9], [-16.3, 134.1], [20.5, 133.9], [44.6, 134.2]]) { vase(D, u, Y0, v, 0.95, 0.36, 0xd8a868, 0xa86a3a, 0.6); }
  { D.push(-5.5, Y0, 113, 0.5); D.box('wood', 1.6, 0.5, 2.4, 0, 0.75, 0, { color: 0x9a6234 }); for (const s of [-1, 1]) { D.cyl('wood', 0.45, 0.45, 0.12, s * 0.9, 0.45, -0.3, { r: [0, 0, PI / 2], color: 0x6b4226, seg: 10 }); D.cyl('metal', 0.1, 0.1, 0.16, s * 0.9, 0.45, -0.3, { r: [0, 0, PI / 2], color: 0x333333, seg: 6 }); } D.beam('wood', V3(-0.4, 0.6, 1.2), V3(-0.4, 0.15, 2.6), 0.1, 0.1, { color: 0x6b4226 }); D.beam('wood', V3(0.4, 0.6, 1.2), V3(0.4, 0.15, 2.6), 0.1, 0.1, { color: 0x6b4226 });
    for (let i = 0; i < 6; i++) vase(D, -0.45 + (i % 2) * 0.9, 1.0, -0.8 + Math.floor(i / 2) * 0.75, 0.55, 0.22, r.pick([0x1e9aa8, 0xc8643a, 0x2f62b8, 0xe9d2a8]), r.pick([0xf2e6cc, 0x1b3f8f]));
    D.pop(); const p = { u: -5.5, v: 113 }; B.colCyl(p.u, Y0, p.v, 1.3, 1.6); }
  { D.push(6.9, Y0, 124.5, PI / 2); D.box('wood', 2.6, 0.45, 1.5, 0, 0.225, 0, { color: 0x8a5a33 }); rugGeo(D, 0, 0.47, 0, 2.5, 1.4, 0, 2, true); D.cyl('cloth', 0.17, 0.17, 2.3, 0, 0.65, -0.55, { r: [0, 0, PI / 2], color: 0xb8322a, seg: 8 }); D.pop(); B.colBox(6.9, Y0 + 0.225, 124.5, 1.5, 0.45, 2.6, { walk: true }); sp(6.9, Y0 + 0.47, 124.5, -PI / 2, 'bench'); }
  // string of lanterns across the main street
  for (const v of [118, 102]) { const a = V3(-8, Y0 + 5.2, v), b = V3(8, Y0 + 5.2, v); D.tube('paint', new THREE.QuadraticBezierCurve3(a, V3(0, Y0 + 4.3, v), b), 0.015, { color: 0x3a2a1a }); for (let i = 1; i < 6; i++) { const t = i / 6; const p = new THREE.QuadraticBezierCurve3(a, V3(0, Y0 + 4.3, v), b).getPoint(t); lantern(D, p.x, p.y, p.z, 0.7, LANT[i % LANT.length], G, i % 2 ? { y: Y0 + 0.08, r: 4 } : 0); } }
  // ---- covered bazaar
  { const { v0, v1, W: BW, H } = BAZ; const L = v1 - v0, vc = (v0 + v1) / 2;
    for (const s of [-1, 1]) {
      B.box(A, 1.0, H + 0.8, L, s * (BW / 2 + 0.5), Y0 + (H - 0.8) / 2, vc, { color: 0xe6c590, shade: aoY(H + 0.8) }); B.colBox(s * (BW / 2 + 0.5), Y0 + (H - 0.8) / 2, vc, 1.0, H + 0.8, L);
      for (let v = v0 + 5.75; v < v1; v += 11.5) { B.box(A, 0.6, H, 1.4, s * (BW / 2 + 1.25), Y0 + H / 2, v - 5.75, { color: 0xdcb683 }); D.add('paint', archPlateGeo(2.4, 3.4, 0.05), { p: [s * (BW / 2 + 1.03), Y0 + 0.6, v], r: [0, s * PI / 2, 0], color: 0x8a6440 }); D.add(winMat(), archPlateGeo(0.9, 1.2, 0.05), { p: [s * (BW / 2 + 1.06), Y0 + 2.2, v], r: [0, s * PI / 2, 0] }); }
    }
    B.box(A, BW + 2.6, 0.7, L, 0, Y0 + H + 0.35, vc, { color: 0xf0d9ad }); B.colBox(0, Y0 + H + 0.35, vc, BW + 2.6, 0.7, L);
    for (const s of [-1, 1]) B.box(A, 0.3, 0.45, L, s * (BW / 2 + 1.15), Y0 + H + 0.92, vc, { color: 0xf4e3c0 });
    D.box('stone', BW, 0.06, L, 0, Y0 + 0.02, vc, { color: 0xd9c49a, uv: 0.35 });
    for (let i = 0; i < 4; i++) {
      const v = v0 + 5.75 + i * 11.5; const big = i === 1 || i === 2;
      B.box(A, 9.2, 0.9, 9.2, 0, Y0 + H + 1.15, v, { color: 0xe6c590 });
      if (big) B.dome(tile, 4.3, 0, Y0 + H + 1.6, v, { k: 1.08, ws: 18, hs: 7, uv: 0.35 }); else B.dome(A, 4.3, 0, Y0 + H + 1.6, v, { k: 0.92, ws: 18, hs: 7, color: 0xe9cf9e, uv: 0.1 });
      const tp = Y0 + H + 1.6 + 4.3 * (big ? 1.08 : 0.92);
      B.cyl(A, 0.55, 0.75, 0.8, 0, tp + 0.2, v, { color: 0xf4e3c0, seg: 8 }); B.dome(big ? 'gold' : tile, 0.55, 0, tp + 0.6, v, { k: 1.3, ws: 8, hs: 4 });
      D.cyl(glowVC('oculus', 1.25, 0.12), 1.0, 1.0, 0.05, 0, Y0 + H - 0.02, v, { color: 0xfff1cf, seg: 12 });
      if (i > 0) { B.add(A, archWallGeo(BW, H, 0.9, 9.4, H - 0.3), { p: [0, Y0, v - 5.75], color: 0xead2a4, uv: 0.33 }); }
    }
    // stalls along both walls (one per bay and side)
    const KINDS = ['spice', 'pottery', 'rugs', 'dates', 'lamps', 'cloth', 'spice', 'sweets'];
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
      const v = v0 + 5.75 + i * 11.5; const kind = KINDS[(i * 2 + (s > 0 ? 1 : 0)) % KINDS.length]; const u = s * 4.3;
      D.push(u, Y0, v, s > 0 ? -PI / 2 : PI / 2); // face the aisle (+z)
      D.box('wood', 6.4, 0.95, 1.0, 0, 0.48, 0, { color: 0x8a5a33, jit: 0.04 }); D.box('wood', 6.6, 0.08, 1.15, 0, 0.98, 0.02, { color: 0x5a3418 });
      D.box(tile, 6.3, 0.35, 0.04, 0, 0.55, 0.52, { uv: 0.6 });
      if (kind === 'spice') { const S = [0xe8a317, 0xc8402a, 0x8a2232, 0x7aa43a, 0xf2d06b, 0x9c5a2a, 0xe86a1a, 0x5a3a2a]; for (let j = 0; j < 8; j++) { const x = -2.7 + j * 0.78; D.cyl('wood', 0.34, 0.3, 0.12, x, 1.08, 0, { color: 0xb07a48, seg: 10 }); D.cyl('paint', 0, 0.3, 0.32, x, 1.29, 0, { color: S[j], seg: 10, shade: (px, py) => 0.88 + 0.25 * (py + 0.16) }); } }
      else if (kind === 'pottery') { for (let j = 0; j < 5; j++) vase(D, -2.4 + j * 1.2, 1.02, (j % 2) * 0.2 - 0.1, 0.5 + (j % 3) * 0.18, 0.2 + (j % 2) * 0.06, r.pick([0x1e9aa8, 0xc8643a, 0x2f62b8, 0xe9d2a8]), r.pick([0xf2e6cc, 0x1b3f8f, null])); }
      else if (kind === 'rugs') { for (let j = 0; j < 4; j++) D.box('cloth', 1.4, 0.12, 0.85, -2 + j * 1.35, 1.08 + (j % 2) * 0.12, 0, { color: r.pick([0xa8202a, 0x1f3c78, 0x1f7f86, 0x7a2a3a]) }); }
      else if (kind === 'dates') { for (let j = 0; j < 5; j++) { D.box('wood', 0.9, 0.12, 0.7, -2.4 + j * 1.2, 1.06, 0, { color: 0xb07a48 }); fruitPile(D, -2.4 + j * 1.2, 1.1, 0, [0x6b3a1e, 0x8a4a24, FRUIT.orange, 0x5a2e14, FRUIT.pome][j], 0.07, 4, 3); } }
      else if (kind === 'lamps') { for (let j = 0; j < 5; j++) lantern(D, -2.4 + j * 1.2, 2.3, 0.1, 0.9, LANT[j], G); D.box('wood', 6.2, 0.08, 0.08, 0, 2.34, 0.1, { color: 0x5a3418 }); for (let j = 0; j < 4; j++) D.cyl('gold', 0.18, 0.24, 0.3, -2 + j * 1.3, 1.17, 0, { seg: 8 }); }
      else if (kind === 'cloth') { for (let j = 0; j < 6; j++) D.cyl('cloth', 0.17, 0.17, 0.95, -2.5 + j * 1.0, 1.18, 0, { r: [PI / 2, 0, 0], color: r.pick([0xe74c3c, 0x2f80c8, 0xf1c40f, 0x8e44ad, 0x27ae60, 0xff8fb1]), seg: 8 }); }
      else { for (let j = 0; j < 4; j++) { D.cyl('wood', 0.45, 0.45, 0.06, -2.2 + j * 1.45, 1.05, 0, { color: 0xc89050, seg: 12 }); fruitPile(D, -2.2 + j * 1.45, 1.08, 0, [0xf2c14e, 0xe8d0a0, 0xd88a3a, 0xf6e6c0][j], 0.06, 4, 4); } }
      // back wall: shelves, hanging rugs, awning
      D.box('wood', 6.2, 0.08, 0.5, 0, 2.0, -1.4, { color: 0x6b4226 }); for (let j = 0; j < 4; j++) vase(D, -2.4 + j * 1.6, 2.04, -1.4, 0.35 + (j % 2) * 0.15, 0.14, r.pick([0x1e9aa8, 0xc8643a, 0xf2e6cc]), null);
      rugGeo(D, -1.6, 3.3, -1.45, 1.8, 2.0, 0, i + (s > 0 ? 1 : 0)); rugGeo(D, 1.6, 3.3, -1.45, 1.8, 2.0, 0, i + 2);
      for (let j = 0; j < 8; j++) D.box('cloth', 0.8, 0.04, 1.4, -2.8 + j * 0.8, 4.3, 0.1, { r: [0.35, 0, 0], color: j % 2 ? 0xfff4dc : [0xb8322a, 0x1e9aa8, 0x2f62b8, 0x2f8a5a][(i + (s > 0 ? 1 : 0)) % 4] });
      D.pop();
      B.colBox(u, Y0 + 0.5, v, 1.0, 1.0, 6.4); sp(s * 2.9, Y0, v + (r() - 0.5) * 3, s > 0 ? PI / 2 : -PI / 2, 'shop');
    }
    for (let v = v0 + 3; v < v1 - 1; v += 4) lantern(D, 0, Y0 + H - 0.1, v, 1.05, LANT[Math.round(v) % LANT.length], G, { y: Y0 + 0.08, r: 3.4 });
    pishtaq(B, D, G, 0, v1 + 0.2, 0, BW + 4, H + 3.6, 6.2, 6.4); pishtaq(B, D, G, 0, v0 - 0.2, PI, BW + 4, H + 3.6, 6.2, 6.4);
  }
  // ---- water reservoir (آب‌انبار)
  { const { u, v, r: R } = RES;
    B.cyl(A, R, R + 0.3, 3.2, u, Y0 + 1.1, v, { color: 0xdcb683, seg: 20 }); B.dome(A, R, u, Y0 + 2.7, v, { k: 1.12, ws: 22, hs: 9, color: 0xe2bd88, uv: 0.09 });
    for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; B.box(A, 0.3, 0.3, 0.6, u + Math.cos(a) * (R + 0.1), Y0 + 2.75, v + Math.sin(a) * (R + 0.1), { r: [0, -a, 0], color: 0xf0d9ad }); }
    B.cyl(A, 0.9, 1.2, 1.4, u, Y0 + 2.7 + R * 1.12 + 0.4, v, { color: 0xf0d9ad, seg: 10 }); B.cyl(tile, 1.0, 1.0, 0.35, u, Y0 + 2.7 + R * 1.12 + 1.0, v, { seg: 10 }); B.dome('gold', 0.5, u, Y0 + 2.7 + R * 1.12 + 1.2, v, { k: 1.5, ws: 8, hs: 4 });
    B.colCyl(u, Y0 - 0.5, v, R + 0.3, 3.5 + R);
    for (let i = 0; i < 4; i++) { const a = PI / 4 + i * PI / 2; const x = u + Math.cos(a) * (R + 3.5), z = v + Math.sin(a) * (R + 3.5); badgir(B, D, x, Y0 - 0.5, z, 2.4, 11.5 + (i % 2) * 1.2, 0xe6c590, 3); B.colBox(x, Y0 + 5, z, 2.4, 11, 2.4); }
    // portal towards the street (+u) with stairs down into the dark
    pishtaq(B, D, G, u + R + 0.4, v, PI / 2, 6.4, 6.6, 2.6, 3.8, 1.2);
    D.add('black', archPlateGeo(2.5, 3.7, 0.05), { p: [u + R + 0.12, Y0, v], r: [0, PI / 2, 0] });
    D.box('stone', 0.9, 0.14, 3.0, u + R + 1.2, Y0 + 0.07, v, { color: 0xd8c8a8 });
    D.box('stone', 1.8, 0.7, 0.8, u + R + 2.6, Y0 + 0.35, v + 3.3, { color: 0xd8c8a8 }); D.box('water', 1.5, 0.05, 0.55, u + R + 2.6, Y0 + 0.68, v + 3.3, {}); D.cyl('gold', 0.05, 0.05, 0.4, u + R + 2.6, Y0 + 0.95, v + 2.95, { r: [PI / 2, 0, 0], seg: 6 }); B.colBox(u + R + 2.6, Y0 + 0.35, v + 3.3, 1.8, 0.7, 0.8);
  }
  // ---- caravanserai
  { const { v0, v1, hw } = CAR; const vc = (v0 + v1) / 2, H = 6, T = 1.2; const iu = hw - T - 5, iv0 = v0 + T + 5, iv1 = v1 - T - 5;
    const SC = 0xe3c08a;
    for (const s of [-1, 1]) { B.box(A, T, H + 0.6, v1 - v0, s * (hw - T / 2), Y0 + (H - 0.6) / 2, vc, { color: SC, shade: aoY(H + 0.6) }); B.colBox(s * (hw - T / 2), Y0 + (H - 0.6) / 2, vc, T, H + 0.6, v1 - v0); }
    B.box(A, hw * 2, H + 0.6, T, 0, Y0 + (H - 0.6) / 2, v0 + T / 2, { color: SC, shade: aoY(H + 0.6) }); B.colBox(0, Y0 + (H - 0.6) / 2, v0 + T / 2, hw * 2, H + 0.6, T);
    for (const s of [-1, 1]) { B.box(A, hw - 3.2, H + 0.6, T, s * (hw + 3.2) / 2, Y0 + (H - 0.6) / 2, v1 - T / 2, { color: SC, shade: aoY(H + 0.6) }); B.colBox(s * (hw + 3.2) / 2, Y0 + (H - 0.6) / 2, v1 - T / 2, hw - 3.2, H + 0.6, T); }
    // corner towers
    for (const [x, z] of [[-hw, v0], [hw, v0], [-hw, v1], [hw, v1]]) { B.cyl(A, 2.3, 2.6, H + 2, x, Y0 + (H + 2) / 2 - 0.5, z, { color: 0xdcb683, seg: 12 }); B.cyl(A, 2.6, 2.4, 0.5, x, Y0 + H + 1.6, z, { color: 0xf0d9ad, seg: 12 }); for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; B.box(A, 0.7, 0.55, 0.45, x + Math.cos(a) * 2.4, Y0 + H + 2.1, z + Math.sin(a) * 2.4, { r: [0, -a, 0], color: 0xf0d9ad }); } B.colCyl(x, Y0 - 0.5, z, 2.6, H + 2.5); }
    // parapet with merlons on the outer walls
    for (const s of [-1, 1]) for (let v = v0 + 1.5; v < v1 - 1; v += 1.3) B.box(A, 0.5, 0.5, 0.5, s * (hw - 0.4), Y0 + H + 0.25, v, { color: 0xf0d9ad });
    for (let x = -hw + 1.5; x < hw - 1; x += 1.3) B.box(A, 0.5, 0.5, 0.5, x, Y0 + H + 0.25, v0 + 0.4, { color: 0xf0d9ad });
    // room roofs + inner arcades with dark iwans
    const arcade = (x, z, ry, len, n, gate) => { const sw = len / n; B.push(x, Y0, z, ry); D.push(x, Y0, z, ry);
      for (let i = 0; i < n; i++) { const cx = -len / 2 + sw * (i + 0.5); B.add(A, archWallGeo(sw, 4.8, 0.7, sw * 0.66, 3.7), { p: [cx, 0, 0], color: 0xead2a4, uv: 0.33 }); if (gate !== i) { D.box('paint', sw, 4.2, 0.1, cx, 2.1, -2.0, { color: 0x4a3322 }); B.colBox(cx, 2.4, -0.3, sw, 4.8, 1.0); D.box('stone', sw * 0.62, 0.35, 1.4, cx, 0.18, -1.0, { color: 0xd8c8a8 }); } }
      B.box(A, len + 0.2, 0.6, 6.4, 0, 5.1, -2.9, { color: 0xf0d9ad }); D.box(tile, len, 0.35, 0.06, 0, 4.55, 0.38, { uv: 0.6 });
      B.pop(); D.pop(); };
    arcade(-iu, (iv0 + iv1) / 2, PI / 2, iv1 - iv0 + 0.01, 6); arcade(iu, (iv0 + iv1) / 2, -PI / 2, iv1 - iv0 + 0.01, 6);
    arcade(0, iv0, 0, iu * 2, 7); arcade(0, iv1, PI, iu * 2, 7, 3);
    for (const s of [-1, 1]) B.box(A, 5.2, 0.6, 5.2, s * (iu + 2.6), Y0 + 5.1, iv0 - 2.6, { color: 0xf0d9ad });
    for (const s of [-1, 1]) B.box(A, 5.2, 0.6, 5.2, s * (iu + 2.6), Y0 + 5.1, iv1 + 2.6, { color: 0xf0d9ad });
    badgir(B, D, -hw + 4.2, Y0 + 5.4, v0 + 3.8, 2.6, 5.2, 0xecd09e, 3); badgir(B, D, hw - 4.2, Y0 + 5.4, v0 + 3.8, 2.6, 5.2, 0xecd09e, 3);
    // gate passage + main portal
    pishtaq(B, D, G, 0, v1 + 0.9, 0, 13, H + 4.4, 4.4, 5.8, 2.0);
    for (const s of [-1, 1]) { D.push(s * 2.15, Y0, v1 - 0.2, s * 1.25); D.box('doorwood', 2.1, 4.6, 0.16, -s * 1.05, 2.3, 0, { color: 0x7a4a26 }); for (const yy of [0.8, 2.3, 3.8]) D.box('metal', 1.9, 0.08, 0.04, -s * 1.05, yy, 0.1, { color: 0x2a2a2a }); D.pop(); }
    D.box('stone', 4.4, 0.06, 8, 0, Y0 + 0.03, v1 - 3.4, { color: 0xd9c49a });
    // courtyard: fountain pool
    { const x = 0, z = vc + 0.5; D.cyl('stone', 3.6, 3.7, 0.6, x, Y0 + 0.3, z, { color: 0xeadbbb, seg: 8 }); D.cyl(tile, 3.66, 3.66, 0.25, x, Y0 + 0.4, z, { seg: 8, uv: 0.7 }); D.cyl('water', 3.2, 3.2, 0.05, x, Y0 + 0.48, z, { seg: 8 });
      D.cyl('stone', 0.35, 0.5, 1.2, x, Y0 + 0.6, z, { color: 0xeadbbb, seg: 8 }); D.cyl('stone', 0.9, 0.3, 0.3, x, Y0 + 1.3, z, { color: 0xeadbbb, seg: 10 }); D.cyl('water', 0.8, 0.8, 0.05, x, Y0 + 1.43, z, { seg: 10 });
      D.cyl('fall', 0.06, 0.32, 0.7, x, Y0 + 1.75, z, { seg: 8 }); D.cyl('fall', 0.78, 0.85, 0.9, x, Y0 + 1.0, z, { seg: 10, open: true });
      B.colCyl(x, Y0, z, 3.7, 0.62); }
    for (const [x, z] of [[-8.5, iv0 + 4], [8.5, iv0 + 4], [-8.5, iv1 - 4], [8.5, iv1 - 4]]) { pomegranate(D, x, Y0, z, r); B.colCyl(x, Y0, z, 0.55, 2.5); }
    D.box('stone', 3.2, 0.05, iv1 - iv0, 0, Y0 + 0.025, vc, { color: 0xe6d6b0, uv: 0.4 }); D.box('stone', iu * 2, 0.05, 3.2, 0, Y0 + 0.025, vc + 0.5, { color: 0xe6d6b0, uv: 0.4 });
    // takhts with rugs + camels
    for (const [x, z] of [[-6.5, vc + 0.5], [6.5, vc + 0.5]]) { D.box('wood', 2.6, 0.45, 1.7, x, Y0 + 0.225, z, { color: 0x8a5a33 }); rugGeo(D, x, Y0 + 0.47, z, 2.5, 1.6, 0, r.int(0, 3), true); D.cyl('cloth', 0.17, 0.17, 2.2, x, Y0 + 0.65, z + (x < 0 ? -0.65 : 0.65), { r: [0, 0, PI / 2], color: 0xf2c14e, seg: 8 }); B.colBox(x, Y0 + 0.225, z, 2.6, 0.45, 1.7, { walk: true }); sp(x, Y0 + 0.47, z + (x < 0 ? 0.2 : -0.2), x < 0 ? 0 : PI, 'bench'); }
    const H2 = new Mk(isl.seed + 5), H3 = new Mk(isl.seed + 6);
    camel(D, H2, -4.5, Y0, iv0 + 1.6, 0.4, true); camel(D, H3, 6.5, Y0, iv1 - 1.8, PI + 0.5, false);
    B.colCyl(-4.5, Y0, iv0 + 1.6, 1.2, 2.2); B.colCyl(6.5, Y0, iv1 - 1.8, 1.2, 2.2);
    for (const [hk, x, z, ry] of [[H2, -4.5, iv0 + 1.6, 0.4], [H3, 6.5, iv1 - 1.8, PI + 0.5]]) { // heads chew and look around
      const res = hk.finish({ noShadow: true }); const outer = new THREE.Group(); outer.position.set(isl.x, 0, isl.z); outer.rotation.y = yaw;
      const piv = new THREE.Group(); piv.position.set(x + Math.sin(ry) * 1.3, Y0 + 1.2, z + Math.cos(ry) * 1.3); piv.rotation.y = ry;
      const nod = new THREE.Group(); nod.add(res.group); piv.add(nod); outer.add(piv); isl.meshes.deco.add(outer);
      const ph = r() * 6; let t = 0; c.animate({ update: (dt) => { t += dt; nod.rotation.y = Math.sin(t * 0.37 + ph) * 0.35; nod.rotation.x = Math.sin(t * 2.6 + ph) * 0.025 + Math.max(0, Math.sin(t * 0.21 + ph)) * 0.12; } });
    }
    for (const [x, z] of [[-3, iv0 + 0.4], [-2.2, iv0 + 0.5], [10.5, iv0 + 2.6], [-10.6, iv1 - 1]]) { D.sph('cloth', 0.36, x, Y0 + 0.36, z, { sc: [1, 0.85, 0.8], color: r.pick([0xd8c08a, 0xc9a46a]), ws: 8, hs: 6 }); }
    // lanterns: portal, corners, strings over the courtyard
    for (const [x, z] of [[-iu + 0.6, iv0 + 0.6], [iu - 0.6, iv0 + 0.6], [-iu + 0.6, iv1 - 0.6], [iu - 0.6, iv1 - 0.6]]) lantern(D, x, Y0 + 4.3, z, 1, 0xffb347, G, { y: Y0 + 0.08, r: 3.5 });
    for (const [a, b] of [[V3(-iu, Y0 + 4.6, iv0), V3(iu, Y0 + 4.6, iv1)], [V3(iu, Y0 + 4.6, iv0), V3(-iu, Y0 + 4.6, iv1)]]) { const cv = new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).setY(Y0 + 3.6), b); D.tube('paint', cv, 0.015, { color: 0x3a2a1a, seg: 12 }); for (let i = 1; i < 9; i++) { if (i === 4 || i === 5) continue; const p = cv.getPoint(i / 9); lantern(D, p.x, p.y, p.z, 0.6, LANT[i % LANT.length], G); } }
  }
  // plaza well between bazaar and caravanserai
  { const u = -9, v = 45; D.cyl('stone', 1.2, 1.3, 0.9, u, Y0 + 0.45, v, { color: 0xd8c8a8, seg: 12 }); D.cyl('water', 1.0, 1.0, 0.05, u, Y0 + 0.75, v, { seg: 12 }); for (const s of [-1, 1]) D.box('wood', 0.16, 2.4, 0.16, u + s * 1.1, Y0 + 1.2, v, { color: 0x6b4226 }); D.box('wood', 2.6, 0.16, 0.16, u, Y0 + 2.4, v, { color: 0x5a3418 }); D.cyl('wood', 0.25, 0.2, 0.3, u, Y0 + 1.6, v, { color: 0x8a5a33, seg: 8 }); B.colCyl(u, Y0, v, 1.3, 0.95); }
  // walled date-palm grove with an irrigation channel
  const palms = []; const grove = (u0, u1, v0, v1) => {
    for (let u = u0 + 3; u <= u1 - 3; u += 7) for (let v = v0 + 3; v <= v1 - 3; v += 7.5) { const pu = u + (r() - 0.5) * 2.5, pv = v + (r() - 0.5) * 2.5; const p = F.w(pu, pv); palms.push([p.x, game.terrain.heightAt(p.x, p.z), p.z, 0.95 + r() * 0.3]); }
    const wall = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.ceil(L / 6); for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n; const x0 = a[0] + (b[0] - a[0]) * t0, z0 = a[1] + (b[1] - a[1]) * t0, x1 = a[0] + (b[0] - a[0]) * t1, z1 = a[1] + (b[1] - a[1]) * t1; const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; const p = F.w(mx, mz); const h = Math.min(game.terrain.heightAt(F.w(x0, z0).x, F.w(x0, z0).z), game.terrain.heightAt(F.w(x1, z1).x, F.w(x1, z1).z), game.terrain.heightAt(p.x, p.z)); const ry = Math.atan2(x1 - x0, z1 - z0); D.box(A, 0.6, 1.9, L / n + 0.05, mx, h + 0.35, mz, { r: [0, ry, 0], color: 0xdcb683, wonk: 0.02 }); D.box(A, 0.75, 0.15, L / n + 0.1, mx, h + 1.35, mz, { r: [0, ry, 0], color: 0xecd09e }); B.colBox(mx, h + 0.35, mz, 0.6, 1.9, L / n, { rot: ry }); } };
    wall([u0, v0], [u1, v0]); wall([u1, v0], [u1, v1 - 9]); wall([u0, v1], [u1, v1]); wall([u0, v0 + 9], [u0, v1]);
  };
  grove(-94, -56, -6, 58); grove(52, 84, 4, 48);
  for (const [u0, v0, u1, v1] of [[-75, -4, -75, 56], [68, 6, 68, 46]]) { const L = v1 - v0; for (let i = 0; i < L; i += 4) { const p = F.w(u0, v0 + i + 2); const h = game.terrain.heightAt(p.x, p.z); D.box('stone', 1.1, 0.25, 4.05, u0, h + 0.02, v0 + i + 2, { color: 0xd8c8a8 }); D.box('water', 0.7, 0.05, 4.05, u0, h + 0.12, v0 + i + 2, {}); } }
  { const v = N.makeVariant('palm', isl.seed * 31 + 1, { coconuts: false }); const mats = palms.map(([x, y, z, s]) => new THREE.Matrix4().compose(V3(x, y - 0.1, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 6.28, 0)), V3(s, s, s)));
    const gp = N.instanced(v, mats, { castShadow: (game.quality?.shadows || 0) > 0, receiveShadow: true }); isl.meshes.deco.add(gp);
    for (const [x, y, z, s] of palms) W.colliders.add({ type: 'cyl', x, y: y - 1, z, r: 0.45 * s, h: 9 * s, noShip: true }, 'rg:' + isl.id);
  }
  // ---- dhows (bobbing)
  const dh = [[2.0, VQ + 21, 0, 14], [16.0, VQ + 17, PI, 13], [-34, VQ + 32, 0.65, 15]];
  dh.forEach(([u, v, ry, L], i) => {
    const res = dhow(isl.seed + 20 + i, L, L * 0.27); const p = F.w(u, v);
    const g = install(c, res, p.x, 0, p.z, yaw + ry, 'group');
    W.colliders.add({ type: 'box', x: p.x, y: 0.6, z: p.z, w: L * 0.27, h: 4.4, d: L * 0.95, rot: yaw + ry, noCam: true }, 'rg:' + isl.id);
    const ph = i * 1.7; let t = 0; c.animate({ update: (d) => { t += d; g.group.position.y = Math.sin(t * 1.1 + ph) * 0.12 - 0.15; g.group.rotation.z = Math.sin(t * 0.8 + ph) * 0.035; g.group.rotation.x = Math.sin(t * 0.6 + ph * 2) * 0.015; } });
  });
  // ---- finish
  install(c, B.finish(), isl.x, 0, isl.z, yaw, 'group');
  const det = install(c, D.finish({ noShadow: true }), isl.x, 0, isl.z, yaw, 'deco');
  const gl = G.build({ size: 1.6 }); gl.position.set(isl.x, 0, isl.z); gl.rotation.y = yaw; isl.meshes.deco.add(gl); void det;
  // ---- harbour: mooring + market
  const step = F.w(7, VQ + jl - 1.5); const moor = F.w(8, VQ + jl + 14);
  dock(game, { id: 'badgir', x: moor.x, z: moor.z, r: 22, step: { x: step.x, y: Y0 + 0.05, z: step.z, heading: yaw + PI } });
  const mid = F.w(0, 95); game.world.portInfo?.ports?.push({ id: 'badgir', x: mid.x, z: mid.z, r: 125 });
  // ---- people
  const tp = F.w(-18, 137.2); const mp = F.w(5.15, BAZ.v0 + 5.75 + 23);
  npc(game, 'badgirTea', { name: 'مش‌قاسم چایی', role: 'چای‌فروش بندر', look: { skin: 0xc98d62, beard: 0xdddddd, hat: 'turban', coat: 0x1e6f7a, shirt: 0xf6e7c1, pants: 0x4a3b2a, belt: 0xd4a33a, size: 1.0, fat: true, mustache: true } },
    { x: tp.x, y: Y0, z: tp.z, rot: yaw, pose: 'idle' }, () => teaTalk(game), 'چای بخور 🫖');
  npc(game, 'badgirMerchant', { name: 'حاج‌صادق ادویه‌فروش', role: 'تاجر بازار بادگیر', look: { skin: 0xb9805a, beard: 0x2b1a0e, hat: 'turban', coat: 0x9b3d6b, shirt: 0xfff1d6, pants: 0x3b2a1e, belt: 0xf2c14e, size: 1.08 } },
    { x: mp.x, y: Y0, z: mp.z, rot: yaw - PI / 2, pose: 'shop' }, () => merchantTalk(game), 'بازار ادویه ⚖️');
  for (let u = -45; u <= 45; u += 15) if (Math.abs(u) > 6) sp(u, Y0, VQ - 1.5, 0, 'look');
  folkLazy(game, isl, 9, () => ({ pts: walkPts(game, F, -56, 56, 8, VQ - 2, 4, (u, v) => !(v > BAZ.v0 - 1 && v < BAZ.v1 + 1 && Math.abs(u) > 3.5 && Math.abs(u) < 9)), spots }), isl.seed);
  relocateSites(game, isl, (x, z) => { const l = F.l(x, z); return !(Math.abs(l.u) < 66 && l.v > -4 && l.v < VQ + 45) && !(l.u < -50 && l.u > -98 && l.v > -10 && l.v < 62) && !(l.u > 48 && l.u < 88 && l.v > 0 && l.v < 52); });
}

// ---------------------------------------------------------------- interactions
const TEA_LINES = [
  'چای دارچینی داغ! یه قلپ بخوری، بادبان‌هات خودشون باد می‌کنن! 🫖',
  'این چای اون‌قدر شیرینه که مرغ‌های دریایی هم صف کشیدن! 🐦',
  'چای با هل و یه حبه قند... ناخدا، حالا دیگه هیچ موجی حریفت نیست! 💪',
  'می‌گن هر کی چای مش‌قاسم رو بخوره، کشتیش دیگه نشتی نمی‌ده! 🔧',
];
function teaTalk(game) {
  const g = game; const now = g.time; const D = g.ui.dialog; g.audio.play('click');
  if (now < (g._badgirTeaT || -1e9) + 90) { D?.show([{ who: 'badgirTea', text: 'هنوز چای قبلیت داغه ناخدا! یه کم صبر کن تا سماور دوباره قل‌قل کنه 😄' }]); return; }
  g._badgirTeaT = now; const line = TEA_LINES[Math.floor(Math.random() * TEA_LINES.length)];
  const give = () => {
    const s = g.ship; const heal = Math.round(s.maxHp * 0.25); const before = s.hp; s.hp = Math.min(s.maxHp, s.hp + heal);
    g.addXP?.(8); g.audio.play('eat'); g.particles?.hearts?.(g.player.pos.clone().setY(g.player.pos.y + 2), 6);
    g.toast(s.hp > before ? `🫖 چای خوردی! نجارهای بندر کشتی رو تعمیر کردن (+${Math.round(s.hp - before)} ❤️)` : '🫖 به به! چای دارچینی خوردی و حسابی سرحال شدی!', 'green');
  };
  D ? D.show([{ who: 'badgirTea', text: line }], { onDone: give }) : give();
}
function merchantTalk(game) {
  const g = game; const D = g.ui.dialog; const S = g.state; const met = (S.story.flags.met = S.story.flags.met || {});
  const open = () => g.ui.menus?.open('market', { npc: 'badgirMerchant', port: 'badgir' });
  if (!met.badgirMerchant && D) { met.badgirMerchant = true; D.show([{ who: 'badgirMerchant', text: 'خوش اومدی به بازار بادگیر! زعفرون، خرما، فرش و ادویه‌ی هفت رنگ... بو کن ببین چه عطری داره! 🌶️' }, { who: 'badgirMerchant', text: 'جنس خوب داری؟ می‌خرم! جنس خوب می‌خوای؟ می‌فروشم! 😄' }], { onDone: open }); }
  else open();
}

export default { biome, veg, shape, plan, decorate, surface: (x, z, y, isl) => { const F = frame(isl, fy(isl)); const l = F.l(x, z); if (Math.abs(l.u) < 60 && l.v > 0 && l.v < VQ + 45 && y > 2.3) return 'stone'; return y > 1.8 ? 'sand' : null; } };
