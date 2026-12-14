// «جزیره‌ی شهربازی شادی» — a cheerful fairground island: a rideable Ferris wheel and carousel (bobbing horses),
// a striped circus big top and a ring-toss stall, a popcorn cart and a balloon stand, a decorative roller coaster with
// a running train, a bell-striker game (ring the bell → coins + confetti), bunting and string lights that glow at
// night, and a long boardwalk pier where the ship moors. No outdoor lights: emissive bulbs + additive halos only.
import * as THREE from 'three';
import { Mk, frame, install, Glow, glowVC, glowPoints, stringLights, bunting, pennant, stripes, instFrom, archPlateGeo, ride, dock, npc, folkLazy, walkPts, bindUniforms, relocateSites, addNightMats, V3, PI } from './pack-a.js';
import { rng, clamp } from '../../core/util.js';
import { signBoard } from '../../models/buildings.js';

const Y0 = 4.0; // fairground level (high enough for lush grass)
const fy = (isl) => isl._fy ?? (isl._fy = Math.atan2(-isl.x, 420 - isl.z)); // the entrance faces Coral Port
const WH = { u: -40, v: 24, R: 14, AX: 17, n: 12 }; // Ferris wheel
const CA = { u: 30, v: 36, R: 8.6 }; // carousel
const BE = { u: 12, v: 68 }; // bell striker
const TOP = { u: -36, v: 80, r: 10 }; // circus big top
const PIER = { v1: 196, w: 6 };
// roller-coaster control points [u, v, y] (closed loop, station along +u at the first two points)
const COASTER = [[6, -32, 3.7], [22, -32, 3.7], [36, -34, 8.5], [48, -38, 18.4], [57, -46, 17.2], [62, -58, 6.2], [56, -72, 4.6], [42, -80, 12], [26, -82, 5.6], [10, -77, 4.3], [-3, -65, 9.2], [-7, -49, 7], [-4, -37, 4.4]];
const BULB = [0xff4d6d, 0xffd60a, 0x4cc9f0, 0x80ed99, 0xff9e00, 0xb388eb];
const FLAGS = [0xff4d6d, 0xffd60a, 0x4cc9f0, 0x80ed99, 0xff9e00, 0xb388eb, 0xffffff];
const PASTEL = [0xff8a8a, 0xffd166, 0x7fd6f5, 0x9be89b, 0xd0a2ff, 0xffb26b];
const PU2 = (B, D, x, y, z, ry = 0) => { B.push(x, y, z, ry); D.push(x, y, z, ry); }, PO2 = (B, D) => { B.pop(); D.pop(); };
const RED = 0xe63946, CREAM = 0xfff3dc, BLUE = 0x2f6fd0, YEL = 0xffd23f;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _t = new THREE.Vector3(), _a = new THREE.Vector3(), _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- terrain
export const biome = { sand: 0xf6e3b4, wet: 0xd9c08c, grass: 0x7fcf5a, grass2: 0x62b84a, rock: 0xa89f92, under: 0xe8d6a0 };
export const veg = [
  ['flowerTree', 14, 'land', [0.9, 1.3]], ['bush', 22, 'land', [0.8, 1.2]], ['flowers', 60, 'land'], ['grass', 40, 'land'], ['sunflower', 14, 'land'],
  ['palm', 14, 'beachland', [0.85, 1.15]], ['rock', 8, 'any', [0.7, 1.4]], ['shell', 14, 'beach'], ['coral', 22, 'shallow'],
];
function loc(isl, x, z) { const a = fy(isl); const dx = x - isl.x, dz = z - isl.z; const c = Math.cos(a), s = Math.sin(a); return { u: dx * c - dz * s, v: dx * s + dz * c }; }
function shape(isl, c) {
  const { t, x, z, N, under, smoothstep: ss, lerp } = c; const { u, v } = loc(isl, x, z);
  let h;
  if (t >= 1) h = under(t);
  else { const roll = Math.max(0, N.fbm(x * 0.018 + 4.2, z * 0.018, 3)) * 6 * ss(0.72, 0.84, t) * (1 - ss(-0.1, 0.25, v / isl.r) * ss(46, 24, Math.abs(u))); h = 0.2 + ss(1.0, 0.86, t) * (Y0 - 0.2) + roll * ss(1.0, 0.9, t); }
  const w = ss(26, 13, Math.abs(u)) * ss(PIER.v1 - 34, PIER.v1 - 14, v); // deep berth at the pier head
  return w > 0 ? lerp(h, Math.min(h, -6.5), w) : h;
}
function plan(c) {
  const { isl, path } = c; const F = frame(isl, fy(isl));
  const keep = (u, v, r) => { const p = F.w(u, v); isl.keep.push({ x: p.x, z: p.z, r }); };
  const P = (u1, v1, u2, v2, wd) => { const a = F.w(u1, v1), b = F.w(u2, v2); path(a.x, a.z, b.x, b.z, wd); };
  const box = (u0, u1, v0, v1, rr = 7) => { for (let u = u0; u <= u1; u += rr) for (let v = v0; v <= v1; v += rr) keep(u, v, rr * 0.8); };
  box(-12, 12, -24, 200); box(-56, -22, 12, 36); box(-74, 0, 52, 64); box(0, 74, 52, 64); box(-14, 72, -92, -22, 8); // midway, wheel, cross path, coaster
  keep(CA.u, CA.v, 13); keep(TOP.u, TOP.v, 15.5); keep(34, 84, 6); keep(BE.u, BE.v, 4.5); box(-18, 18, 108, 150); keep(-40, 34, 6); box(4, 22, 28, 40, 6);
  P(0, 132, 0, -22, 4.4); P(-56, 58, 56, 58, 3); P(-40, 32, -4, 32, 2.6); P(4, 36, 18, 36, 2.6); P(4, -24, 14, -28, 2.4); P(-4, 92, -24, 84, 2.4);
  c.L('plaza', { ...F.w(0, 110), y: Y0 });
}

// ---------------------------------------------------------------- props
function bench(B, D, u, v, ry) {
  PU2(B, D, u, Y0, v, ry);
  for (let i = 0; i < 3; i++) D.box('wood', 1.9, 0.06, 0.13, 0, 0.46, -0.16 + i * 0.16, { color: 0xc0602a });
  for (let i = 0; i < 2; i++) D.box('wood', 1.9, 0.12, 0.05, 0, 0.66 + i * 0.18, -0.3, { r: [-0.18, 0, 0], color: 0xc0602a });
  for (const s of [-1, 1]) { D.box('paint', 0.07, 0.48, 0.5, s * 0.8, 0.24, -0.05, { color: 0x24364f }); D.box('paint', 0.07, 0.5, 0.06, s * 0.8, 0.72, -0.32, { r: [-0.18, 0, 0], color: 0x24364f }); }
  B.colBox(0, 0.4, -0.05, 2.0, 0.8, 0.7);
  PO2(B, D);
}
function lampPost(B, D, G, u, v, h = 4.2, col = 0xfff1c4) {
  B.cyl('paint', 0.09, 0.14, h, u, Y0 + h / 2, v, { color: 0x24364f, seg: 6 }); D.cyl('paint', 0.22, 0.22, 0.16, u, Y0 + 0.08, v, { color: 0x24364f, seg: 6 });
  D.sph(glowVC('bulb', 0.35, 2.4), 0.3, u, Y0 + h + 0.22, v, { color: col, ws: 7, hs: 5 }); D.cyl('paint', 0.05, 0.16, 0.14, u, Y0 + h + 0.52, v, { color: 0x24364f, seg: 6 });
  G.add(V3(u, Y0 + h + 0.22, v), col, 1.3); G.ground(V3(u, Y0 + 0.04, v), 4.2, col);
  B.colCyl(u, Y0, v, 0.2, h);
}
function ringPole(B, u, v, r, h, n, cols) { // pillar of alternating colour rings
  const hh = h / n; for (let i = 0; i < n; i++) B.cyl('gloss', r, r, hh, u, Y0 + hh * (i + 0.5), v, { color: cols[i % cols.length], seg: 10 });
}

// ---------------------------------------------------------------- decorate
function decorate(c) {
  const { game, isl, H } = c; const W = game.world; const r = rng(isl.seed * 7 + 3); const yaw = fy(isl); const F = frame(isl, yaw);
  bindUniforms(game);
  const RM = { remap: { gold: ['gloss', 0xf2c14e], metal: 'paint', wood: 'paint' } }, RG = { remap: { gold: ['gloss', 0xf2c14e], metal: 'gloss', paint: 'gloss', wood: 'gloss' } };
  const B = new Mk(isl.seed, RM), D = new Mk(isl.seed + 1, RM), G = new Glow(); const bulb = glowVC('bulb', 0.35, 2.4);
  const FG = new THREE.Group(); FG.name = 'carnival'; FG.position.set(isl.x, 0, isl.z); FG.rotation.y = yaw; isl.meshes.group.add(FG);
  const spots = []; const sp = (u, v, rot, kind) => { const p = F.w(u, v); spots.push({ x: p.x, z: p.z, y: Y0, rot: rot + yaw, kind }); };
  const wpos = (u, y, v) => { const p = F.w(u, v); return { x: p.x, y, z: p.z }; };
  const ax = { x: new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), z: new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)) }; // island u / v axes in world space
  const g = game;

  // ---- boardwalk pier: starts where the fairground terrace ends, runs out to the deep berth
  let pv0 = 150; for (let v = 112; v < 180; v += 0.5) { const p = F.w(0, v); if (H(p.x, p.z) < Y0 - 0.03) { pv0 = v - 0.6; break; } }
  const pv1 = PIER.v1, pl = pv1 - pv0, pw = PIER.w, pm = (pv0 + pv1) / 2;
  B.box('planks', pw, 0.3, pl, 0, Y0 - 0.15, pm, { color: 0xd9a868, uv: 0.5 });
  B.box('planks', 13, 0.3, 9, 0, Y0 - 0.15, pv1 - 4.5, { color: 0xd9a868, uv: 0.5 });
  B.colBox(0, (Y0 - 7.5) / 2, pm, pw, Y0 + 7.5, pl, { walk: true }); B.colBox(0, (Y0 - 7.5) / 2, pv1 - 4.5, 13, Y0 + 7.5, 9, { walk: true });
  for (let v = pv0 + 3; v <= pv1 - 9; v += 6) for (const s of [-1, 1]) B.cyl('wood', 0.22, 0.22, Y0 + 7.5, s * (pw / 2 - 0.25), (Y0 - 7.5) / 2 - 0.3, v, { color: 0x6b4a32, seg: 6 });
  for (const [x, z] of [[-6, pv1 - 8.5], [6, pv1 - 8.5], [-6, pv1 - 0.5], [6, pv1 - 0.5], [-2, pv1 - 0.5], [2, pv1 - 0.5]]) B.cyl('wood', 0.26, 0.26, Y0 + 7.5, x, (Y0 - 7.5) / 2 - 0.3, z, { color: 0x6b4a32, seg: 6 });
  const rail = (x1, z1, x2, z2) => { const L = Math.hypot(x2 - x1, z2 - z1), ry = Math.atan2(x2 - x1, z2 - z1), mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
    PU2(B, D, mx, Y0, mz, ry); B.box('paint', 0.12, 0.1, L, 0, 1.02, 0, { color: CREAM }); D.box('paint', 0.06, 0.08, L, 0, 0.55, 0, { color: CREAM });
    for (let k = 0; k <= Math.floor(L / 2.4); k++) D.box('paint', 0.1, 1.0, 0.1, 0, 0.5, -L / 2 + Math.min(L, k * 2.4), { color: 0xffffff }); B.colBox(0, 0.6, 0, 0.2, 1.2, L); PO2(B, D); };
  for (const s of [-1, 1]) { rail(s * (pw / 2 - 0.08), pv0 + 0.8, s * (pw / 2 - 0.08), pv1 - 9); rail(s * 3, pv1 - 9, s * 6.42, pv1 - 9); rail(s * 6.42, pv1 - 9, s * 6.42, pv1 - 0.08); rail(s * 6.42, pv1 - 0.08, s * 1.6, pv1 - 0.08); }
  for (let v = pv0 + 8, i = 0; v < pv1 - 10; v += 12, i++) { const s = i % 2 ? 1 : -1; lampPost(B, D, G, s * (pw / 2 - 0.1), v, 3.6, i % 2 ? 0xfff1c4 : 0xffd9a0); }
  for (const s of [-1, 1]) { lampPost(B, D, G, s * 6.4, pv1 - 9, 3.6); B.rod('metal', V3(s * 6.4, Y0 + 3.6, pv1 - 0.1), V3(s * 6.4, Y0 + 7.5, pv1 - 0.1), 0.05, { color: 0xdddddd }); pennant(D, s * 6.4 + 0.02, Y0 + 7.4, pv1 - 0.1, 1.2, 0.9, PI / 2 + s * 0.15, s > 0 ? RED : BLUE); }
  bunting(D, V3(-6.4, Y0 + 3.4, pv1 - 9), V3(6.4, Y0 + 3.4, pv1 - 9), 0.35, 12, FLAGS);
  // life rings on the pier end
  for (const s of [-1, 1]) { D.torus('gloss', 0.38, 0.1, s * 6.5, Y0 + 0.75, pv1 - 4, { r: [0, PI / 2, 0], color: 0xff5a4f, ts: 12, rs: 5 }); }

  // ---- entrance arch with the park sign, ticket booth
  const av = pv0 - 3.5;
  for (const s of [-1, 1]) { ringPole(B, s * 5.3, av, 0.55, 6.6, 6, [RED, CREAM]); B.ico('gold', 0.62, s * 5.3, Y0 + 7.4, av, { detail: 1 }); B.colCyl(s * 5.3, Y0, av, 0.6, 7); }
  B.box('gloss', 12.2, 1.9, 0.4, 0, Y0 + 7.6, av, { color: YEL }); B.box('gloss', 12.6, 0.22, 0.5, 0, Y0 + 8.6, av, { color: RED }); B.box('gloss', 12.6, 0.22, 0.5, 0, Y0 + 6.6, av, { color: RED });
  signBoard(D, 'شهربازی شادی', 0, Y0 + 7.6, av + 0.22, 1.25, { bg: 0x2f6fd0, fg: '#ffffff', frame: 0xffd23f, back: true, thick: 0.02 });
  for (let i = 0; i <= 14; i++) { const x = -6 + i * 12 / 14; for (const [yy, zz] of [[8.82, av + 0.2], [6.38, av + 0.2]]) { const cc = BULB[i % BULB.length]; D.sph(bulb, 0.11, x, Y0 + yy, zz, { color: cc, ws: 5, hs: 3 }); G.add(V3(x, Y0 + yy, zz), cc, 0.8); } }
  { const u = -10, v = av - 3; PU2(B, D, u, Y0, v, PI / 2); B.box('gloss', 2.6, 2.4, 2.4, 0, 1.2, 0, { color: RED }); B.box('paint', 2.8, 0.2, 2.6, 0, 2.5, 0, { color: CREAM }); B.cyl('cloth', 0, 2.2, 1.3, 0, 3.25, 0, { seg: 8, cfn: stripes(8, YEL, CREAM) });
    D.box('paint', 1.4, 0.9, 0.06, 0, 1.55, 1.21, { color: 0x2a3550 }); D.box('wood', 1.7, 0.08, 0.4, 0, 1.06, 1.3, { color: 0xc0602a }); D.sph('gold', 0.2, 0, 4.0, 0, { ws: 6, hs: 4 }); B.colBox(0, 1.3, 0, 2.7, 2.6, 2.5); PO2(B, D); }
  // flower planters along the entrance
  for (const s of [-1, 1]) for (const dv of [-8, 4]) { const u = s * 7.4, v = av + dv; if (dv > 0 && pv0 - v < 0) continue; B.cyl('gloss', 0.7, 0.6, 0.55, u, Y0 + 0.27, v, { color: s > 0 ? BLUE : RED, seg: 8 }); for (let i = 0; i < 6; i++) { const a = i * 1.05; D.ico('paint', 0.2, u + Math.cos(a) * 0.38, Y0 + 0.66, v + Math.sin(a) * 0.38, { color: FLAGS[(i + (s > 0 ? 2 : 0)) % 6] }); } D.ico('paint', 0.42, u, Y0 + 0.7, v, { color: 0x4f9a3a }); B.colCyl(u, Y0, v, 0.7, 0.8); }

  // ---- the midway: poles with lamps, zig-zag string lights
  const poles = []; for (let v = av - 12; v >= -16; v -= 14) poles.push(v);
  for (const v of poles) for (const s of [-1, 1]) { const u = s * 5.6; B.cyl('paint', 0.11, 0.15, 6.4, u, Y0 + 3.2, v, { color: BLUE, seg: 6 }); D.sph('gold', 0.18, u, Y0 + 6.5, v, { ws: 6, hs: 4 }); B.colCyl(u, Y0, v, 0.18, 6.4); }
  for (let i = 0; i < poles.length; i++) {
    const v = poles[i]; stringLights(D, V3(-5.6, Y0 + 6.3, v), V3(5.6, Y0 + 6.3, v), 0.55, 8, { glow: G, ofs: i });
    if (i + 1 < poles.length) { const s = i % 2 ? 1 : -1; stringLights(D, V3(s * 5.6, Y0 + 6.3, v), V3(-s * 5.6, Y0 + 6.3, poles[i + 1]), 0.9, 10, { glow: G, ofs: i + 3 }); }
  }
  for (const [u, v, ry] of [[-8, 98, PI / 2], [8, 92, -PI / 2], [-8, 46, PI / 2], [8, 50, -PI / 2], [-8, 6, PI / 2], [8, 12, -PI / 2]]) { bench(B, D, u, v, ry); sp(u, v, ry, 'bench'); }
  for (const [u, v] of [[-20, 58.5], [20, 58.5], [-44, 58.5], [44, 58.5], [-26, 34], [12, 30], [-14, 18]]) lampPost(B, D, G, u, v + 2, 4.2);
  // bunting over the cross path
  for (const s of [-1, 1]) { for (const u of [12, 26, 40]) { B.cyl('paint', 0.09, 0.12, 5, s * u, Y0 + 2.5, 61.5, { color: 0xffffff, seg: 5 }); B.colCyl(s * u, Y0, 61.5, 0.15, 5); } bunting(D, V3(s * 12, Y0 + 4.9, 61.5), V3(s * 26, Y0 + 4.9, 61.5), 0.5, 14, FLAGS, { ofs: 1 }); bunting(D, V3(s * 26, Y0 + 4.9, 61.5), V3(s * 40, Y0 + 4.9, 61.5), 0.5, 14, FLAGS, { ofs: 4 }); bunting(D, V3(s * 5.6, Y0 + 6.2, 58 - 1.4 * s), V3(s * 12, Y0 + 4.9, 61.5), 0.3, 6, FLAGS); }

  // ---- Ferris wheel (rotor + 12 instanced gondolas that stay upright)
  const WG = new THREE.Group(); WG.position.set(WH.u, Y0, WH.v); FG.add(WG);
  const RO = new Mk(isl.seed + 3, RG); const R = WH.R, NG = WH.n; const rp = [], rc = [];
  const rbulb = (x, y, z, cc) => { RO.sph(bulb, 0.15, x, y, z, { color: cc, ws: 5, hs: 3 }); _c.set(cc); rp.push(x, y, z); rc.push(_c.r, _c.g, _c.b); };
  for (const zz of [-1.15, 1.15]) {
    RO.torus('gloss', R, 0.22, 0, 0, zz, { color: 0xffffff, rs: 4, ts: 36 }); RO.torus('gloss', R * 0.52, 0.16, 0, 0, zz, { color: RED, rs: 4, ts: 24 });
    for (let i = 0; i < NG; i++) { const a = i / NG * PI * 2, b = (i + 0.5) / NG * PI * 2;
      RO.rod('paint', V3(0, 0, zz), V3(Math.cos(a) * R, Math.sin(a) * R, zz), 0.09, { color: YEL, seg: 4 });
      RO.rod('paint', V3(Math.cos(a) * R * 0.52, Math.sin(a) * R * 0.52, zz), V3(Math.cos(b) * R, Math.sin(b) * R, zz), 0.07, { color: 0xffffff, seg: 4 });
      for (const f of [0.38, 0.7]) rbulb(Math.cos(a) * R * f, Math.sin(a) * R * f, zz + Math.sign(zz) * 0.1, BULB[(i + (f > 0.5 ? 2 : 0)) % BULB.length]);
    }
    for (let i = 0; i < 36; i++) { const a = (i + 0.5) / 36 * PI * 2; rbulb(Math.cos(a) * (R + 0.05), Math.sin(a) * (R + 0.05), zz + Math.sign(zz) * 0.2, BULB[i % BULB.length]); }
  }
  for (let i = 0; i < NG; i++) { const a = i / NG * PI * 2; RO.rod('metal', V3(Math.cos(a) * R, Math.sin(a) * R, -1.25), V3(Math.cos(a) * R, Math.sin(a) * R, 1.25), 0.08, { seg: 4, color: 0xdddddd }); }
  RO.cyl('gloss', 1.1, 1.1, 2.9, 0, 0, 0, { r: [PI / 2, 0, 0], seg: 12, color: RED });
  for (const zz of [-1.5, 1.5]) { RO.cyl('gold', 1.5, 1.5, 0.16, 0, 0, zz, { r: [PI / 2, 0, 0], seg: 12 }); for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; RO.cyl('gold', 0, 0.36, 0.9, Math.cos(a) * 1.85, Math.sin(a) * 1.85, zz, { r: [0, 0, a - PI / 2], seg: 4 }); } }
  const rot = RO.finish({ noShadow: false }); const rotor = rot.group; rotor.position.y = WH.AX; WG.add(rotor); addNightMats(game, rot.group.userData.nightMats);
  for (const m of rot.meshes) m.castShadow = m.material !== bulb;
  rotor.add(glowPoints(rp, rc, { size: 1.1 }));
  const GD = new Mk(5, RG);
  GD.rod('metal', V3(0, 0.12, 0), V3(0, -1.05, 0), 0.06, { seg: 4, color: 0xd8d8d8 });
  GD.cyl('gloss', 0.16, 1.2, 0.55, 0, -1.22, 0, { seg: 8, color: 0xffffff }); GD.sph('gloss', 0.17, 0, -0.9, 0, { color: 0xfff6d8, ws: 6, hs: 4 });
  for (let i = 0; i < 4; i++) { const a = i / 4 * PI * 2 + PI / 4; GD.rod('metal', V3(Math.cos(a) * 0.86, -1.46, Math.sin(a) * 0.86), V3(Math.cos(a) * 0.8, -2.02, Math.sin(a) * 0.8), 0.045, { seg: 4, color: 0xd8d8d8 }); }
  GD.cyl('gloss', 1.0, 0.82, 0.74, 0, -2.31, 0, { seg: 10, color: 0xffffff }); GD.cyl('gloss', 1.05, 1.05, 0.12, 0, -1.95, 0, { seg: 10, color: 0xfff0b8 });
  const gres = GD.finish(); const gIM = instFrom(gres, NG, true);
  for (const im of gIM) { WG.add(im); for (let i = 0; i < NG; i++) im.setColorAt(i, _c.set(PASTEL[i % PASTEL.length])); if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  const seatW = new THREE.Object3D(); WG.add(seatW);
  // supports, axle, base pad + fence (static)
  PU2(B, D, WH.u, Y0, WH.v, 0);
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) { B.rod('gloss', V3(sx * 9.4, -0.3, sz * 3.8), V3(sx * 0.5, WH.AX + 0.4, sz * 1.95), 0.36, { color: BLUE, seg: 6 }); B.colCyl(sx * 9.2, -0.5, sz * 3.7, 0.55, 3.5); }
    for (const yy of [4.5, 10]) { const k = yy / WH.AX; const x = 9.4 + (0.5 - 9.4) * k, z = sz * (3.8 + (1.95 - 3.8) * k); B.rod('paint', V3(-x, yy, z), V3(x, yy, z), 0.15, { color: 0xffffff, seg: 5 }); }
  }
  B.cyl('metal', 0.55, 0.55, 4.7, 0, WH.AX, 0, { r: [PI / 2, 0, 0], seg: 10, color: 0xcfd4dc });
  B.box('stone', 24, 0.16, 11.4, 0, 0.0, 0, { color: 0xe8ded0 }); B.colBox(0, -0.42, 0, 24, 1.0, 11.4, { walk: true });
  const fence = (x1, z1, x2, z2) => { const L = Math.hypot(x2 - x1, z2 - z1), ry = Math.atan2(x2 - x1, z2 - z1); PU2(B, D, (x1 + x2) / 2, 0, (z1 + z2) / 2, ry); D.box('paint', 0.08, 0.08, L, 0, 0.95, 0, { color: RED }); D.box('paint', 0.06, 0.06, L, 0, 0.5, 0, { color: 0xffffff }); for (let k = 0; k <= Math.floor(L / 1.5); k++) D.box('paint', 0.08, 1.0, 0.08, 0, 0.5, -L / 2 + Math.min(L, k * 1.5), { color: 0xffffff }); B.colBox(0, 0.6, 0, 0.2, 1.2, L); PO2(B, D); };
  fence(-11.6, -5.4, 11.6, -5.4); fence(-11.6, -5.4, -11.6, 5.4); fence(11.6, -5.4, 11.6, 5.4); fence(-11.6, 5.4, -2.2, 5.4); fence(2.2, 5.4, 11.6, 5.4);
  B.box('gloss', 4.4, 0.06, 1.6, 0, 0.1, 4.6, { color: RED });
  for (const s of [-1, 1]) { B.cyl('gloss', 0.12, 0.12, 2.6, s * 2.2, 1.3, 5.4, { color: YEL, seg: 6 }); B.ico('gold', 0.2, s * 2.2, 2.7, 5.4); }
  B.box('gloss', 4.6, 0.5, 0.12, 0, 2.55, 5.4, { color: BLUE });
  PO2(B, D);

  // ---- carousel: rotating deck + canopy, 10 instanced bobbing horses
  const CG = new THREE.Group(); CG.position.set(CA.u, Y0 + 0.36, CA.v); FG.add(CG);
  PU2(B, D, CA.u, Y0, CA.v, 0); B.cyl('stone', 9.3, 9.5, 0.36, 0, 0.18, 0, { seg: 28, color: 0xf2e6cc }); B.colCyl(0, -0.5, 0, 9.3, 9); PO2(B, D);
  const CR = new Mk(isl.seed + 5, RG); const cp = [], cc2 = []; const HR = 6.3, NH = 10;
  const cbulb = (x, y, z, col) => { CR.sph(bulb, 0.13, x, y, z, { color: col, ws: 5, hs: 3 }); _c.set(col); cp.push(x, y, z); cc2.push(_c.r, _c.g, _c.b); };
  CR.cyl('planks', CA.R, CA.R, 0.22, 0, 0.11, 0, { seg: 28, color: 0xe9c48a, uv: 0.5 }); CR.cyl('gloss', CA.R + 0.06, CA.R + 0.06, 0.26, 0, 0.12, 0, { seg: 28, open: true, color: RED });
  CR.cyl('gloss', 1.3, 1.3, 4.5, 0, 2.47, 0, { seg: 8, cfn: stripes(8, YEL, RED) }); CR.cyl('gold', 1.45, 1.45, 0.25, 0, 0.35, 0, { seg: 8 }); CR.cyl('gold', 1.45, 1.45, 0.25, 0, 4.6, 0, { seg: 8 });
  for (let i = 0; i < NH; i++) { const a = i / NH * PI * 2; CR.cyl('gold', 0.06, 0.06, 4.6, Math.sin(a) * HR, 2.5, Math.cos(a) * HR, { seg: 6 }); }
  CR.cyl('paint', CA.R + 0.2, CA.R + 0.2, 0.18, 0, 4.82, 0, { seg: 28, color: CREAM });
  CR.cyl('cloth', 0, CA.R + 0.6, 2.9, 0, 4.9 + 1.45, 0, { seg: 20, cfn: stripes(20, RED, CREAM) });
  CR.cyl('cloth', CA.R + 0.65, CA.R + 0.65, 0.8, 0, 4.55, 0, { seg: 40, open: true, cfn: stripes(40, BLUE, YEL) });
  CR.sph('gold', 0.42, 0, 7.85, 0, { ws: 8, hs: 6 }); CR.rod('metal', V3(0, 8.1, 0), V3(0, 9.4, 0), 0.04, { color: 0xdddddd, seg: 4 }); pennant(CR, 0.02, 9.35, 0, 1.0, 0.75, PI / 2, RED);
  for (let i = 0; i < 32; i++) { const a = (i + 0.5) / 32 * PI * 2; cbulb(Math.sin(a) * (CA.R + 0.72), 4.12, Math.cos(a) * (CA.R + 0.72), BULB[i % BULB.length]); }
  for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; cbulb(Math.sin(a) * 4.6, 6.1, Math.cos(a) * 4.6, 0xfff1c4); }
  const cres = CR.finish(); const crot = cres.group; CG.add(crot); addNightMats(game, crot.userData.nightMats); for (const m of cres.meshes) m.castShadow = m.material !== bulb;
  crot.add(glowPoints(cp, cc2, { size: 1.0 }));
  const HK = new Mk(9, RG); // horse: origin at the saddle, facing +z
  HK.sph('gloss', 1, 0, -0.33, 0, { sc: [0.34, 0.36, 0.74], color: 0xffffff, ws: 8, hs: 6 });
  HK.beam('gloss', V3(0, -0.22, 0.42), V3(0, 0.36, 0.76), 0.26, 0.34, { color: 0xffffff });
  HK.box('gloss', 0.24, 0.26, 0.56, 0, 0.5, 0.96, { r: [0.55, 0, 0], color: 0xffffff });
  for (const s of [-1, 1]) { HK.box('gloss', 0.04, 0.06, 0.06, s * 0.125, 0.58, 0.96, { color: 0x222222 }); HK.cone('gloss', 0.05, 0.15, s * 0.07, 0.74, 0.82, { seg: 4, color: 0xffffff }); }
  HK.beam('gold', V3(0, 0.12, 0.32), V3(0, 0.68, 0.74), 0.1, 0.16, {});
  for (const s of [-1, 1]) {
    HK.beam('gloss', V3(s * 0.14, -0.5, 0.45), V3(s * 0.14, -0.8, 0.84), 0.12, 0.12, { color: 0xffffff }); HK.beam('gloss', V3(s * 0.14, -0.8, 0.84), V3(s * 0.14, -1.04, 0.7), 0.11, 0.11, { color: 0xffffff }); HK.box('gold', 0.14, 0.1, 0.16, s * 0.14, -1.08, 0.67);
    HK.beam('gloss', V3(s * 0.14, -0.56, -0.42), V3(s * 0.14, -1.1, -0.66), 0.13, 0.13, { color: 0xffffff }); HK.box('gold', 0.15, 0.1, 0.17, s * 0.14, -1.14, -0.68);
  }
  HK.cyl('gold', 0.03, 0.12, 0.7, 0, -0.5, -0.95, { r: [-2.4, 0, 0], seg: 5 });
  HK.box('gloss', 0.42, 0.1, 0.48, 0, -0.01, -0.02, { color: 0xc81d3a }); HK.box('gloss', 0.76, 0.34, 0.56, 0, -0.17, -0.02, { color: 0x3a6fe0 });
  const hres = HK.finish(); const hIM = instFrom(hres, NH, true);
  for (const im of hIM) { crot.add(im); for (let i = 0; i < NH; i++) im.setColorAt(i, _c.set(i % 2 ? 0xffffff : PASTEL[(i >> 1) % PASTEL.length])); if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  const seatC = new THREE.Object3D(); crot.add(seatC);

  // ---- roller coaster: closed track on supports + a 3-car train running with "gravity"
  const curve = new THREE.CatmullRomCurve3(COASTER.map(([u, v, y]) => V3(u, y - 2.4 + Y0, v)), true, 'centripetal');
  const NS = 400, CL = curve.getLength(); const SP = new Float32Array(NS * 3), ST = new Float32Array(NS * 3);
  for (let i = 0; i < NS; i++) { curve.getPointAt(i / NS, _p); curve.getTangentAt(i / NS, _t); SP.set([_p.x, _p.y, _p.z], i * 3); ST.set([_t.x, _t.y, _t.z], i * 3); }
  const TK = new Mk(isl.seed + 7, RG); const lat = (i) => { const tx = ST[i * 3], tz = ST[i * 3 + 2]; const l = Math.hypot(tx, tz) || 1; return [-tz / l, tx / l]; };
  const offCurve = (o, dy) => { const pts = []; for (let i = 0; i < NS; i += 2) { const [lx, lz] = lat(i); pts.push(V3(SP[i * 3] + lx * o, SP[i * 3 + 1] + dy, SP[i * 3 + 2] + lz * o)); } return new THREE.CatmullRomCurve3(pts, true); };
  for (const o of [-0.55, 0.55]) TK.add('gloss', new THREE.TubeGeometry(offCurve(o, 0), 260, 0.08, 4, true), { uv: false, color: RED });
  TK.add('gloss', new THREE.TubeGeometry(offCurve(0, -0.34), 200, 0.15, 4, true), { uv: false, color: YEL });
  for (let i = 0; i < NS; i += 3) { const [lx, lz] = lat(i); const x = SP[i * 3], y = SP[i * 3 + 1] - 0.1, z = SP[i * 3 + 2]; TK.beam('paint', V3(x - lx * 0.62, y, z - lz * 0.62), V3(x + lx * 0.62, y, z + lz * 0.62), 0.12, 0.08, { color: 0x8a5a33 }); }
  let ymax = 0, iTop = 0; for (let i = 0; i < NS; i++) if (SP[i * 3 + 1] > ymax) { ymax = SP[i * 3 + 1]; iTop = i; }
  for (let i = 0; i < NS; i += 9) {
    const x = SP[i * 3], y = SP[i * 3 + 1], z = SP[i * 3 + 2]; if (y < Y0 + 0.6) continue; const [lx, lz] = lat(i);
    TK.rod('paint', V3(x, Y0 - 0.3, z), V3(x, y - 0.42, z), 0.14, { seg: 5, color: 0xf4f4f4 }); B.colCyl(x, Y0 - 0.5, z, 0.3, y - Y0);
    if (y > Y0 + 7) for (const s of [-1, 1]) { const fx = x + lx * s * 2.6, fz = z + lz * s * 2.6; TK.rod('paint', V3(fx, Y0 - 0.3, fz), V3(x + lx * s * 0.2, Y0 + (y - Y0) * 0.62, z + lz * s * 0.2), 0.1, { seg: 4, color: 0xf4f4f4 }); B.colCyl(fx, Y0 - 0.5, fz, 0.25, 3); }
  }
  const tres = TK.finish(); install(c, tres, isl.x, 0, isl.z, yaw, 'group'); for (const m of tres.meshes) m.castShadow = true;
  // station
  PU2(B, D, 14, Y0, -29.9, 0); B.box('planks', 16, 1.1, 2.6, 0, 0.55, 0, { color: 0xd9a868, uv: 0.5 }); B.colBox(0, 0.55, 0, 16, 1.1, 2.6);
  for (const x of [-7.6, 7.6]) for (const z of [-3.6, 1.2]) B.cyl('paint', 0.12, 0.12, 4.6, x, 2.3, z, { color: 0xffffff, seg: 6 });
  B.box('gloss', 16.6, 0.25, 5.6, 0, 4.7, -1.2, { color: RED }); for (let i = 0; i < 9; i++) D.box('cloth', 1.84, 0.6, 0.05, -7.36 + i * 1.84, 4.3, 1.62, { color: i % 2 ? CREAM : RED });
  for (const x of [-7.6, 7.6]) for (const z of [-3.6, 1.2]) B.colCyl(x, -0.5, z, 0.2, 5);
  PO2(B, D);
  const CK = new Mk(3, RG); // coaster car, origin on the track centre, facing +z
  CK.box('gloss', 1.3, 0.62, 1.8, 0, 0.5, 0, { color: 0xffffff }); CK.box('gloss', 1.3, 0.42, 0.5, 0, 0.62, 1.0, { r: [-0.6, 0, 0], color: 0xffffff });
  CK.box('paint', 1.06, 0.5, 0.12, 0, 0.98, -0.1, { color: 0x2a3550 }); CK.box('paint', 1.06, 0.5, 0.12, 0, 0.98, -0.82, { color: 0x2a3550 });
  CK.box('gold', 1.34, 0.1, 1.84, 0, 0.66, 0); CK.box('paint', 1.0, 0.22, 1.5, 0, 0.12, 0, { color: 0x333333 });
  const kres = CK.finish(); const kIM = instFrom(kres, 3, true); for (const im of kIM) { FG.add(im); [RED, YEL, BLUE].forEach((col, i) => im.setColorAt(i, _c.set(col))); if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  const near = (u, v) => { let b = 0, bd = 1e9; for (let i = 0; i < NS; i++) { const d = (SP[i * 3] - u) ** 2 + (SP[i * 3 + 2] - v) ** 2; if (d < bd) { bd = d; b = i; } } return b / NS * CL; };
  const sLift = near(COASTER[1][0], COASTER[1][1]), sTop = iTop / NS * CL, sBrake = near(COASTER[12][0], COASTER[12][1]);
  const CO = { s: sLift - 6, v: 4 };
  const sample = (s, P, T) => { s = ((s % CL) + CL) % CL; const f = s / CL * NS; const i = Math.floor(f) % NS, j = (i + 1) % NS, k = f - Math.floor(f); P.set(SP[i * 3] + (SP[j * 3] - SP[i * 3]) * k, SP[i * 3 + 1] + (SP[j * 3 + 1] - SP[i * 3 + 1]) * k, SP[i * 3 + 2] + (SP[j * 3 + 2] - SP[i * 3 + 2]) * k); T.set(ST[i * 3] + (ST[j * 3] - ST[i * 3]) * k, ST[i * 3 + 1] + (ST[j * 3 + 1] - ST[i * 3 + 1]) * k, ST[i * 3 + 2] + (ST[j * 3 + 2] - ST[i * 3 + 2]) * k); };
  const inRange = (s, a, b) => { s = ((s % CL) + CL) % CL; return a <= b ? s >= a && s <= b : s >= a || s <= b; };

  // ---- circus big top
  { const { u, v, r: tr } = TOP; PU2(B, D, u, Y0, v, 0);
    B.cyl('cloth', tr, tr, 4.4, 0, 2.2, 0, { seg: 24, open: true, cfn: stripes(24, RED, CREAM) });
    B.cyl('cloth', 0, tr + 0.7, 6.4, 0, 4.4 + 3.2, 0, { seg: 24, cfn: stripes(24, RED, CREAM) });
    B.cyl('cloth', tr + 0.75, tr + 0.75, 0.8, 0, 4.15, 0, { seg: 48, open: true, cfn: stripes(48, YEL, BLUE) });
    B.rod('metal', V3(0, 10.6, 0), V3(0, 12.8, 0), 0.07, { color: 0xdddddd }); pennant(D, 0.02, 12.7, 0, 1.6, 1.1, PI / 2, YEL); B.sph('gold', 0.3, 0, 10.75, 0, { ws: 6, hs: 4 });
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2 + 0.3; const x = Math.cos(a) * (tr + 0.4), z = Math.sin(a) * (tr + 0.4); D.rod('metal', V3(x, 4.5, z), V3(x, 6.4, z), 0.04, { color: 0xdddddd, seg: 4 }); pennant(D, x + 0.02, 6.35, z, 0.9, 0.6, -a, FLAGS[i]); }
    for (let i = 0; i < 10; i++) { const a = (i + 0.5) / 10 * PI * 2; if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.4) continue; const x0 = Math.cos(a) * (tr + 0.7), z0 = Math.sin(a) * (tr + 0.7), x1 = Math.cos(a) * (tr + 3.6), z1 = Math.sin(a) * (tr + 3.6); D.rod('paint', V3(x0, 4.1, z0), V3(x1, 0.1, z1), 0.025, { color: 0xe8dcc0, seg: 3 }); D.box('wood', 0.14, 0.4, 0.14, x1, 0.15, z1, { color: 0x6b4a32 }); }
    // entrance towards the midway (+u)
    PU2(B, D, tr - 0.05, 0, 0, PI / 2); B.add('paint', archPlateGeo(3.2, 3.6, 0.12), { p: [0, 0, 0.1], color: 0x3b1f4a });
    for (const s of [-1, 1]) D.add('cloth', archPlateGeo(1.0, 3.4, 0.04), { p: [s * 1.75, 0, 0.3], r: [0, s * 0.5, 0], color: RED });
    signBoard(D, 'سیرک خنده', 0, 5.0, 0.95, 0.9, { bg: 0x7a2fd0, fg: '#fff3a0', frame: 0xffd23f, thick: 0.08 });
    for (const s of [-1, 1]) { B.cyl('gloss', 0.12, 0.12, 5.4, s * 1.9, 2.7, 0.9, { color: YEL, seg: 6 }); D.ico('gold', 0.22, s * 1.9, 5.5, 0.9); B.colCyl(s * 1.9, 0, 0.9, 0.15, 5.4); }
    PO2(B, D);
    B.colCyl(0, -0.5, 0, tr + 0.2, 11); PO2(B, D);
    sp(u + tr + 3, v - 2, -PI / 2, 'look'); sp(u + tr + 3, v + 2, -PI / 2, 'look');
  }

  // ---- ring-toss stall (prizes: teddies), facing the midway
  { PU2(B, D, 34, Y0, 84, -PI / 2);
    B.box('gloss', 6.4, 3.2, 0.2, 0, 1.6, -2.0, { color: 0x3a6fe0 }); for (const s of [-1, 1]) B.box('gloss', 0.2, 3.2, 4.0, s * 3.1, 1.6, 0, { color: CREAM });
    B.box('wood', 6.4, 1.0, 0.6, 0, 0.5, 1.8, { color: 0xffd23f }); for (let i = 0; i < 8; i++) D.box('paint', 0.4, 0.95, 0.04, -2.8 + i * 0.8, 0.5, 2.11, { color: i % 2 ? RED : 0xffffff });
    for (let i = 0; i < 11; i++) B.box('cloth', 0.62, 0.12, 4.9, -3.1 + i * 0.62, 3.45, 0.3, { r: [0.12, 0, 0], color: i % 2 ? CREAM : RED });
    for (let j = 0; j < 2; j++) { D.box('wood', 6.0, 0.08, 0.5, 0, 1.4 + j * 0.85, -1.7, { color: 0x8a5a33 }); for (let i = 0; i < 6; i++) { const x = -2.5 + i, y = 1.44 + j * 0.85; const col = PASTEL[(i + j * 3) % PASTEL.length]; D.sph('cloth', 0.2, x, y + 0.2, -1.66, { color: col, ws: 6, hs: 4 }); D.sph('cloth', 0.14, x, y + 0.5, -1.62, { color: col, ws: 6, hs: 4 }); for (const s of [-1, 1]) D.sph('cloth', 0.06, x + s * 0.1, y + 0.63, -1.62, { color: col, ws: 4, hs: 3 }); } }
    for (let i = 0; i < 5; i++) { D.cyl('gloss', 0.08, 0.1, 0.42, -1.6 + i * 0.8, 1.21, 1.75, { color: 0x2e9e5a, seg: 6 }); D.torus('gloss', 0.16, 0.03, -1.6 + i * 0.8, 1.09, 1.75, { r: [PI / 2, 0, 0], color: FLAGS[i], ts: 10, rs: 3 }); }
    B.colBox(0, 1.6, 0, 6.6, 3.2, 4.4); PO2(B, D); sp(31.4, 84, -PI / 2, 'shop'); }

  // ---- popcorn cart + balloon stand
  const pc = { u: -10, v: av - 14 };
  { PU2(B, D, pc.u, Y0, pc.v, PI / 2);
    B.box('gloss', 2.2, 1.1, 1.2, 0, 0.85, 0, { color: RED }); for (let i = 0; i < 5; i++) D.box('paint', 0.18, 1.08, 0.02, -0.88 + i * 0.44, 0.85, 0.61, { color: 0xffffff });
    for (const s of [-1, 1]) { D.cyl('paint', 0.36, 0.36, 0.1, s * 0.75, 0.36, 0.66, { r: [PI / 2, 0, 0], seg: 10, color: 0x333333 }); D.cyl('gold', 0.1, 0.1, 0.12, s * 0.75, 0.36, 0.68, { r: [PI / 2, 0, 0], seg: 6 }); }
    for (const [x, z] of [[-1, -0.5], [1, -0.5], [-1, 0.5], [1, 0.5]]) D.box('gold', 0.06, 1.3, 0.06, x, 2.05, z);
    D.box('paint', 2.1, 0.06, 1.1, 0, 1.42, 0, { color: 0xfff6d8 }); for (let i = 0; i < 26; i++) D.ico('paint', 0.11 + r() * 0.04, (r() - 0.5) * 1.8, 1.5 + r() * 0.25 * (1 - Math.abs(i / 13 - 1)), (r() - 0.5) * 0.9, { color: r() < 0.3 ? 0xffe58a : 0xfffbea });
    B.cyl('cloth', 0, 1.8, 0.8, 0, 3.1, 0, { seg: 8, cfn: stripes(8, RED, CREAM) }); D.sph('gold', 0.14, 0, 3.55, 0, { ws: 6, hs: 4 });
    D.cyl('paint', 0.13, 0.1, 0.3, 0.6, 1.62, 0.3, { color: RED, seg: 6, cfn: stripes(6, RED, 0xffffff) });
    B.colBox(0, 1.0, 0, 2.4, 2.0, 1.5); PO2(B, D); }
  const bl = { u: 10, v: av - 10 };
  PU2(B, D, bl.u, Y0, bl.v, -PI / 2); B.box('gloss', 1.6, 0.9, 1.0, 0, 0.65, 0, { color: BLUE }); B.box('paint', 1.7, 0.08, 1.1, 0, 1.14, 0, { color: YEL }); for (const s of [-1, 1]) D.cyl('paint', 0.28, 0.28, 0.08, s * 0.55, 0.28, 0.54, { r: [PI / 2, 0, 0], seg: 8, color: 0x333333 }); B.cyl('metal', 0.04, 0.04, 1.6, 0, 1.9, 0, { seg: 4, color: 0xcccccc }); B.colBox(0, 0.8, 0, 1.8, 1.6, 1.2); PO2(B, D);
  const BLk = new Mk(11, RG); const BAL = [];
  for (let i = 0; i < 13; i++) { const a = i * 2.4, d = 0.35 + (i % 4) * 0.22, y = 1.4 + (i % 5) * 0.32 + d * 0.6; const x = Math.cos(a) * d, z = Math.sin(a) * d; BLk.sph('gloss', 0.32, x, y, z, { sc: [1, 1.18, 1], color: FLAGS[i % 6], ws: 8, hs: 6 }); BLk.cone('gloss', 0.07, 0.1, x, y - 0.42, z, { color: FLAGS[i % 6], seg: 4 }); BLk.rod('paint', V3(0, 0, 0), V3(x, y - 0.45, z), 0.008, { seg: 3, color: 0xf0f0f0 }); BAL.push([x, y, z]); }
  const blres = BLk.finish(); const blg = blres.group; { const p = V3(bl.u, Y0 + 2.7, bl.v); blg.position.copy(p); } FG.add(blg);
  const FB = new Mk(12, RG); FB.sph('gloss', 0.34, 0, 0, 0, { sc: [1, 1.18, 1], color: 0xffffff, ws: 8, hs: 6 }); FB.cone('gloss', 0.07, 0.1, 0, -0.44, 0, { color: 0xffffff, seg: 4 }); FB.rod('paint', V3(0, -0.47, 0), V3(0.05, -1.6, 0.02), 0.008, { seg: 3, color: 0xf0f0f0 });
  const fbres = FB.finish(); const fball = fbres.group; fball.visible = false; FG.add(fball);

  // ---- bell striker «قدرت‌سنج»
  const BS = { ph: 0, t: 0, h: 1.05, v: 0, win: false, fails: 0, cd: -1e9, base: 1.05, top: 8.25 };
  PU2(B, D, BE.u, Y0, BE.v, -PI / 2);
  B.box('wood', 2.6, 0.3, 1.8, 0, 0.15, 0.3, { color: 0x8a5a33 }); B.colBox(0, 0.4, 0, 2.6, 0.8, 1.9);
  const bands = [0x3fbf5a, 0x7fd13f, 0xc8dc35, 0xffd23f, 0xffb02e, 0xff8a2e, 0xff5a3a, 0xe63946];
  for (let i = 0; i < 8; i++) B.box('gloss', 1.1, 0.92, 0.24, 0, 0.6 + 0.5 + i * 0.94, -0.35, { color: bands[i] });
  B.box('gloss', 1.5, 0.3, 0.4, 0, 0.7, -0.35, { color: BLUE }); B.colBox(0, 4.5, -0.35, 1.2, 9, 0.5);
  B.rod('metal', V3(0, 0.8, -0.12), V3(0, 8.4, -0.12), 0.05, { seg: 5, color: 0xdddddd });
  B.cyl('gold', 0.18, 0.62, 0.62, 0, 8.75, -0.3, { seg: 12 }); B.sph('gold', 0.16, 0, 9.1, -0.3, { ws: 6, hs: 4 }); B.box('gloss', 1.6, 0.36, 0.3, 0, 8.25, -0.5, { color: RED });
  PO2(B, D);
  D.push(BE.u, Y0, BE.v, -PI / 2); for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const y = 1.2 + i * 0.86, cc = BULB[(i + (s > 0 ? 3 : 0)) % BULB.length]; D.sph(bulb, 0.09, s * 0.66, y, -0.2, { color: cc, ws: 5, hs: 3 }); G.add(D.pt(s * 0.66, y, -0.2), cc, 0.7); }
  D.cyl('gloss', 0.42, 0.46, 0.12, 0, 0.36, 0.65, { seg: 10, color: RED }); D.cyl('gloss', 0.25, 0.25, 0.04, 0, 0.43, 0.65, { seg: 10, color: 0xffffff });
  D.beam('wood', V3(1.25, 0.32, 0.9), V3(1.55, 1.6, 0.55), 0.08, 0.08, { color: 0x8a5a33 }); D.box('gloss', 0.55, 0.3, 0.32, 1.57, 1.7, 0.52, { r: [0, 0, -0.25], color: RED });
  D.pop();
  const PK = new Mk(13, RG); PK.box('gloss', 0.36, 0.24, 0.2, 0, 0, 0, { color: 0xff4d6d }); PK.box('gold', 0.4, 0.05, 0.24, 0, 0.12, 0); const pres = PK.finish(); const puck = pres.group; FG.add(puck);
  const PU = BE.u + 0.12, PV = BE.v; // the rail (local z -0.12 in the striker frame, which is turned -90°)
  puck.position.set(PU, Y0 + BS.h, PV); puck.rotation.y = -PI / 2;

  // ---- little booths along the midway (drinks, hats, goldfish game)
  const kiosk = (u, v, ry, col, kind) => { PU2(B, D, u, Y0, v, ry);
    B.box('gloss', 3.2, 2.5, 2.4, 0, 1.25, -0.2, { color: col }); B.box('paint', 2.6, 1.1, 0.1, 0, 1.75, 1.0, { color: 0x2a2440 }); B.box('wood', 3.3, 0.12, 0.7, 0, 1.12, 1.2, { color: 0xffd23f });
    for (let i = 0; i < 6; i++) B.box('cloth', 0.56, 0.08, 1.5, -1.4 + i * 0.56, 2.72, 1.25, { r: [0.32, 0, 0], color: i % 2 ? CREAM : col });
    B.cyl('cloth', 0, 2.3, 1.1, 0, 3.05, -0.2, { seg: 4, r: [0, PI / 4, 0], cfn: stripes(4, CREAM, col) }); D.sph('gold', 0.14, 0, 3.66, -0.2, { ws: 6, hs: 4 });
    if (kind === 0) for (let i = 0; i < 6; i++) { D.cyl('gloss', 0.1, 0.08, 0.26, -1.25 + i * 0.5, 1.31, 1.25, { seg: 6, color: [0xff6b6b, 0xffd166, 0x80ed99][i % 3] }); D.rod('paint', V3(-1.22 + i * 0.5, 1.4, 1.25), V3(-1.18 + i * 0.5, 1.62, 1.2), 0.015, { seg: 3, color: 0xffffff }); }
    else if (kind === 1) for (let i = 0; i < 5; i++) { const x = -1.2 + i * 0.6, cc = PASTEL[i]; D.cyl('cloth', 0.2, 0.2, 0.05, x, 1.21, 1.25, { seg: 8, color: cc }); D.cyl('cloth', 0.12, 0.13, 0.16, x, 1.31, 1.25, { seg: 8, color: cc }); }
    else for (let i = 0; i < 5; i++) { const x = -1.2 + i * 0.6; D.sph('gloss', 0.17, x, 1.36, 1.25, { color: 0xbff0ff, ws: 7, hs: 5 }); D.box('gloss', 0.1, 0.06, 0.04, x, 1.33, 1.25, { color: 0xff8a2e }); }
    B.colBox(0, 1.3, 0, 3.4, 2.6, 2.9); PO2(B, D); };
  kiosk(13.5, 104, -PI / 2, 0x2fa36b, 0); kiosk(-14, 40, PI / 2, 0x7a3fd0, 1); kiosk(14, 6, -PI / 2, 0xff8a2e, 2); kiosk(-14, -4, PI / 2, 0x2f6fd0, 0);
  sp(11, 104, -PI / 2, 'shop'); sp(-11.5, 40, PI / 2, 'shop'); sp(11.5, 6, -PI / 2, 'shop');

  // ---- flower beds with blossom trees between the attractions (trees instanced)
  { const beds = [[-17, 74], [20, 104], [-22, 112], [20, 16], [-26, 2], [-54, -14], [48, 14], [56, 96], [-56, 100], [40, 112], [-24, -30]]; const tm = [];
    for (const [u, v] of beds) { PU2(B, D, u, Y0, v); B.cyl('stone', 2.3, 2.4, 0.4, 0, 0.12, 0, { seg: 12, color: 0xf2e6cc }); D.cyl('paint', 2.15, 2.15, 0.1, 0, 0.3, 0, { seg: 12, color: 0x5a3a26 });
      for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2 + r(), d = 1.1 + r() * 0.8; D.ico('paint', 0.17 + r() * 0.08, Math.cos(a) * d, 0.45, Math.sin(a) * d, { color: FLAGS[i % 6] }); if (i % 2) D.ico('paint', 0.26, Math.cos(a + 0.3) * d * 0.8, 0.42, Math.sin(a + 0.3) * d * 0.8, { color: 0x4f9a3a }); }
      B.colCyl(0, -0.3, 0, 2.4, 0.75); PO2(B, D); const p = F.w(u, v); const sc = 0.95 + r() * 0.35; tm.push(new THREE.Matrix4().compose(V3(p.x, Y0 + 0.3, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 6.28, 0)), V3(sc, sc, sc))); }
    const tv = c.N.makeVariant('flowerTree', isl.seed * 17 + 3, {}); isl.meshes.deco.add(c.N.instanced(tv, tm, { castShadow: (game.quality?.shadows || 0) > 0, receiveShadow: true })); }

  // ---- install static geometry + glow
  install(c, B.finish(), isl.x, 0, isl.z, yaw, 'group');
  install(c, D.finish({ noShadow: true }), isl.x, 0, isl.z, yaw, 'deco');
  const gl = G.build({ size: 1.5 }); gl.position.set(isl.x, 0, isl.z); gl.rotation.y = yaw; isl.meshes.deco.add(gl);

  // ---- animation (only while visible / near, via animate())
  const FW = { th: 0.13, ride: null }, CS = { th: 0, w: 0.32, ride: null };
  const hb = (i, t) => 0.22 + 1.52 + Math.sin(t * 2.1 + i * 1.7) * 0.3;
  c.animate({ update(dt) {
    const t = g.time;
    // wheel
    if (FW.ride) { const R2 = FW.ride; R2.t += dt; const k = clamp(R2.t / R2.dur, 0, 1); FW.th = R2.th0 + R2.d * (k * k * (3 - 2 * k)); } else FW.th += dt * 0.085;
    rotor.rotation.z = FW.th;
    for (let i = 0; i < NG; i++) { const a = FW.th + i / NG * PI * 2; _p.set(Math.cos(a) * R, WH.AX + Math.sin(a) * R, 0); _e.set(0, 0, Math.sin(t * 1.3 + i) * 0.03, 'YXZ'); _q.setFromEuler(_e); _m.compose(_p, _q, _s); for (const im of gIM) im.setMatrixAt(i, _m); }
    for (const im of gIM) im.instanceMatrix.needsUpdate = true;
    if (FW.ride) { const a = FW.th + FW.ride.k / NG * PI * 2; seatW.position.set(Math.cos(a) * R, WH.AX + Math.sin(a) * R - 2.6, 0); }
    // carousel
    CS.th += dt * (CS.ride ? 0.75 : 0.32); crot.rotation.y = CS.th;
    for (let i = 0; i < NH; i++) { const a = i / NH * PI * 2; _p.set(Math.sin(a) * HR, hb(i, t), Math.cos(a) * HR); _e.set(Math.sin(t * 2.1 + i * 1.7 + 1.2) * 0.08, a + PI / 2, 0, 'YXZ'); _q.setFromEuler(_e); _m.compose(_p, _q, _s); for (const im of hIM) im.setMatrixAt(i, _m); }
    for (const im of hIM) im.instanceMatrix.needsUpdate = true;
    if (CS.ride) { seatC.position.set(0, hb(0, t) - 0.36, HR); seatC.rotation.y = PI / 2; }
    // coaster train
    const want = inRange(CO.s, sLift, sTop) ? 4.2 : inRange(CO.s, sBrake, sLift) ? 5.5 : Math.min(19, Math.sqrt(16 + 2 * 9.8 * Math.max(0, ymax - SP[Math.floor((((CO.s % CL) + CL) % CL) / CL * NS) % NS * 3 + 1])));
    CO.v += (want - CO.v) * Math.min(1, dt * 1.6); CO.s = (CO.s + CO.v * dt) % CL;
    for (let i = 0; i < 3; i++) { sample(CO.s - i * 2.25, _p, _t); _a.copy(_p).add(_t); _m.lookAt(_a, _p, UP); _m.setPosition(_p.x, _p.y + 0.02, _p.z); for (const im of kIM) im.setMatrixAt(i, _m); }
    for (const im of kIM) im.instanceMatrix.needsUpdate = true;
    // balloons sway; one escapes now and then
    blg.rotation.z = Math.sin(t * 0.9) * 0.06; blg.rotation.x = Math.sin(t * 0.7 + 1) * 0.05;
    const ft = (t % 24) / 24; fball.visible = ft < 0.6; if (fball.visible) { const k = ft / 0.6; fball.position.set(bl.u + Math.sin(t * 0.8) * 1.5 + k * 8, Y0 + 3.4 + k * 46, bl.v - k * 6); fball.rotation.z = Math.sin(t * 1.7) * 0.2; }
    // bell striker
    bellStep(dt);
  } });

  // ---- bell striker game
  const topW = wpos(BE.u, Y0 + 8.8, BE.v); const padW = wpos(BE.u - 0.65, Y0 + 0.5, BE.v);
  const FAILS = ['ای بابا! وزنه فقط تا «گربه‌ی خواب‌آلود» بالا رفت! 😹 دوباره بزن!', 'نزدیک بود! زنگوله از ترس قایم شد! 😄', 'این که ضربه‌ی پر طاووس بود! یه کم بازو بگیر و دوباره بزن! 💪', 'وزنه رفت بالا... بعد پشیمون شد برگشت! 🙃'];
  function bellStep(dt) {
    if (!BS.ph) return; const G2 = 24;
    if (BS.ph === 1) { BS.t -= dt; if (BS.t <= 0) { BS.ph = 2; g.audio.play('hit'); g.particles.hitBonk?.(_a.set(padW.x, padW.y, padW.z)); g.cameraCtl.shake?.(0.15);
      BS.win = Math.random() < 0.3 + BS.fails * 0.25; const target = BS.win ? BS.top + 0.4 : BS.base + (BS.top - BS.base) * (0.3 + Math.random() * 0.55); BS.v = Math.sqrt(2 * G2 * (target - BS.base)); } }
    else if (BS.ph === 2) { BS.h += BS.v * dt; BS.v -= G2 * dt;
      if (BS.h >= BS.top) { BS.h = BS.top; BS.v = -1; BS.ph = 3; ding(); } else if (BS.v <= 0) { BS.ph = 3; BS.fails++; g.say(FAILS[Math.floor(Math.random() * FAILS.length)], 3.5); } }
    else { BS.v -= G2 * dt; BS.h += BS.v * dt; if (BS.h <= BS.base) { BS.h = BS.base; BS.ph = 0; } }
    puck.position.y = Y0 + BS.h;
  }
  function ding() {
    g.audio.play('bell'); g.audio.play('confetti'); _a.set(topW.x, topW.y, topW.z); g.particles.confetti?.(_a, 1.4); g.particles.stars?.(_a, 10); BS.fails = 0;
    if (g.time > BS.cd + 45) { BS.cd = g.time; g.addGold(15, false); g.addXP?.(10); g.toast('🔔 دینگ دینگ! زنگ رو به صدا درآوردی! قوی‌ترین ناخدای شهربازی! (+۱۵ 🪙)', 'gold'); g.player.doAction('cheer', 1.6); }
    else g.toast('🔔 دینگ! باز هم زدی! (جایزه‌ی بعدی یه کم دیگه)', 'info');
  }
  const bellIt = wpos(BE.u - 1.9, Y0, BE.v);
  W.addInteract({ id: 'carnival:bell', x: bellIt.x, y: Y0, z: bellIt.z, r: 2.6, icon: '🔨', label: 'پتک بزن! 🔨', enabled: () => !BS.ph, use: () => {
    const p = g.player; if (BS.ph || p.busy()) return; p.heading = yaw + PI / 2; p.group.rotation.y = p.heading; p.doAction('sword', 0.55, { tool: 'sword' }); g.audio.play('sword'); BS.ph = 1; BS.t = 0.32; } });

  // ---- Ferris wheel ride
  const wb = wpos(WH.u, Y0, WH.v + 6.4);
  W.addInteract({ id: 'carnival:wheel', x: wb.x, y: Y0, z: wb.z, r: 2.8, icon: '🎡', label: 'سوار چرخ‌وفلک شو 🎡', enabled: () => !FW.ride, use: () => {
    let k = 0, best = 9; for (let i = 0; i < NG; i++) { let a = FW.th + i / NG * PI * 2 + PI / 2; a = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(a) < best) { best = Math.abs(a); k = i; } }
    let a0 = FW.th + k / NG * PI * 2 + PI / 2; a0 = Math.atan2(Math.sin(a0), Math.cos(a0));
    const a = FW.th + k / NG * PI * 2; seatW.position.set(Math.cos(a) * R, WH.AX + Math.sin(a) * R - 2.6, 0); seatW.rotation.y = 0;
    const dur = 30; const far = new THREE.Vector3(), cpos = new THREE.Vector3();
    const ok = ride(g, { seat: seatW, dur, pose: 'sit', exit: { x: wb.x, y: Y0 + 0.1, z: wb.z, heading: yaw },
      cam(tt, u, pos, look, wp) {
        const w = THREE.MathUtils.smoothstep(u, 0.06, 0.3) * (1 - THREE.MathUtils.smoothstep(u, 0.72, 0.94));
        const ox = 5.0 + (2.3 - 5.0) * w, oy = 2.0 + (1.0 - 2.0) * w, oz = 11.0 + (2.1 - 11.0) * w;
        cpos.copy(wp).addScaledVector(ax.x, ox).addScaledVector(ax.z, oz); cpos.y += oy; pos.copy(cpos);
        far.copy(wp).addScaledVector(ax.z, 60).addScaledVector(ax.x, -8); far.y = wp.y - 14;
        look.set(wp.x, wp.y + 1.1, wp.z).lerp(far, w);
        if (u > 0.48 && !FW.cheered) { FW.cheered = true; g.say('وااای! از این بالا همه‌ی دریا پیداست! 🌅', 3.5); g.audio.play('cheer'); }
      },
      onEnd() { FW.ride = null; FW.cheered = false; } });
    if (ok) { FW.ride = { t: 0, dur, th0: FW.th, d: PI * 2 - a0, k }; FW.cheered = false; g.audio.play('click'); }
  } });

  // ---- carousel ride
  const cb = wpos(CA.u - 10.6, Y0, CA.v); const cc0 = wpos(CA.u, Y0, CA.v);
  W.addInteract({ id: 'carnival:carousel', x: cb.x, y: Y0, z: cb.z, r: 2.8, icon: '🎠', label: 'سوار اسب چرخون شو 🎠', enabled: () => !CS.ride, use: () => {
    seatC.position.set(0, hb(0, g.time) - 0.36, HR); seatC.rotation.y = PI / 2;
    const camP = new THREE.Vector3(cb.x, Y0 + 5.2, cb.z).addScaledVector(ax.x, -5); const tgt = new THREE.Vector3();
    const ok = ride(g, { seat: seatC, dur: 18, pose: 'sit', exit: { x: cb.x, y: Y0 + 0.1, z: cb.z, heading: yaw + PI / 2 },
      cam(tt, u, pos, look, wp) { pos.copy(camP); tgt.set(wp.x, wp.y + 1.1, wp.z).lerp(_a.set(cc0.x, Y0 + 2.5, cc0.z), 0.3); look.copy(tgt); },
      onEnd() { CS.ride = null; } });
    if (ok) { CS.ride = true; g.audio.play('click'); g.say('هورا! اسبم از همه تندتر می‌دوه! 🐴', 3); }
  } });

  // ---- harbour + people
  const step = wpos(0, Y0, pv1 - 1.6); const moor = F.w(0, pv1 + 15);
  dock(game, { id: 'carnival', x: moor.x, z: moor.z, r: 22, step: { x: step.x, y: Y0 + 0.05, z: step.z, heading: yaw + PI } });
  const mid = F.w(0, 50); game.world.portInfo?.ports?.push({ id: 'carnival', x: mid.x, z: mid.z, r: 120 });
  const pcw = wpos(pc.u - 1.3, Y0, pc.v);
  npc(game, 'carnivalPopcorn', { name: 'عمو پفکی', role: 'پاپ‌کورن‌فروش شهربازی', look: { skin: 0xf0c29a, beard: 0xb5651d, hat: 'cap', coat: 0xe63946, shirt: 0xffffff, pants: 0x2f3e66, belt: 0xffd23f, size: 1.02, fat: true, mustache: true } },
    { x: pcw.x, y: Y0, z: pcw.z, rot: yaw + PI / 2, pose: 'idle' }, () => popcorn(g), 'پاپ‌کورن بگیر 🍿');
  for (const [u, v, rot] of [[-30, 32, PI], [-50, 32, PI], [18, 30, -PI / 2], [18, 44, -PI / 2], [6, 66, -PI / 2], [-6, -20, PI], [16, -24, PI]]) sp(u, v, rot, 'look');
  folkLazy(game, isl, 11, () => ({ pts: walkPts(game, F, -64, 64, -26, pv0 - 2, 4, (u, v) => Math.hypot(u, v) < 118), spots }), isl.seed);
  relocateSites(game, isl, (x, z) => { const l = F.l(x, z); return Math.hypot(l.u, l.v * 0.92) > 124 && !(Math.abs(l.u) < 10 && l.v > 100); });
}

const POP_LINES = [
  'پاپ‌کورن داغ و کره‌ای! این‌قدر پف کرده که نزدیک بود پرواز کنه! 🍿',
  'هر دونه‌ش یه «پاق» کوچولوئه! مواظب باش طوطیت همه‌شو نخوره! 🦜',
  'دستور مخفی عمو پفکی: یه قاشق خنده، یه قاشق نمک دریا! 😄',
];
function popcorn(g) {
  const D = g.ui.dialog; g.audio.play('click');
  if (g.time < (g._popT || -1e9) + 60) { D?.show([{ who: 'carnivalPopcorn', text: 'هنوز پاپ‌کورن قبلیت تموم نشده که! دهنت پُره ناخدا! 😂' }]); return; }
  g._popT = g.time; const line = POP_LINES[Math.floor(Math.random() * POP_LINES.length)];
  const give = () => { g.addXP?.(6); g.audio.play('eat'); g.particles?.hearts?.(g.player.pos.clone().setY(g.player.pos.y + 2)); g.player.doAction('cheer', 1.4); g.toast('🍿 قرچ قرچ! پاپ‌کورن خوردی و حسابی سرحال شدی!', 'green'); };
  D ? D.show([{ who: 'carnivalPopcorn', text: line }], { onDone: give }) : give();
}

export default { biome, veg, shape, plan, decorate, surface: (x, z, y, isl) => { const l = loc(isl, x, z); if (Math.abs(l.u) < 7 && l.v > 120 && y > Y0 - 0.2) return 'wood'; return y > 1.9 ? 'grass' : y > 0.3 ? 'sand' : null; } };
