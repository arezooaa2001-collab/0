// Candy island models: lollipops, cotton-candy trees, gumdrops, bonbons, candy canes, gingerbread houses,
// the giant ice-cream cone, chocolate fountain, jelly blocks and gummy bears. Low-poly, vertex coloured.
import * as THREE from 'three';
import { mat, shaderTime } from '../../core/materials.js';
import { rng } from '../../core/util.js';
import { Geo, vcMat, glowMat, tintMat, eye, PI, TAU } from './packb.js';

const _c = new THREE.Color();
export const CANDY = { pink: 0xff7ab8, red: 0xf2394f, mint: 0x63e0b0, white: 0xfff8f2, yellow: 0xffd84a, purple: 0xa66bff, orange: 0xffa23a, blue: 0x6ec8ff, lilac: 0xd9a8ff, ginger: 0xc27a3e, gingerD: 0x8f5226, choco: 0x5a2e16, chocoL: 0x7a4426, cream: 0xfff0d8 };

// ---------------------------------------------------------------- materials
export const matte = () => vcMat(0.82);
export const gloss = () => vcMat(0.26);
export const jellyMat = () => mat('candy:jelly', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.8, depthWrite: true }));
export const lampMat = () => glowMat('candyLamp', 0.35, 2.6);
let _waffle = null;
function waffleTex() {
  if (_waffle) return _waffle;
  const s = 128; const cv = document.createElement('canvas'); cv.width = cv.height = s; const x = cv.getContext('2d');
  x.fillStyle = '#e8a75a'; x.fillRect(0, 0, s, s);
  x.strokeStyle = '#b8742e'; x.lineWidth = 9;
  for (let i = -s; i < s * 2; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + s, s); x.stroke(); x.beginPath(); x.moveTo(i, s); x.lineTo(i + s, 0); x.stroke(); }
  x.strokeStyle = 'rgba(255,230,170,0.6)'; x.lineWidth = 2;
  for (let i = -s; i < s * 2; i += 32) { x.beginPath(); x.moveTo(i + 4, 0); x.lineTo(i + s + 4, s); x.stroke(); }
  _waffle = new THREE.CanvasTexture(cv); _waffle.wrapS = _waffle.wrapT = THREE.RepeatWrapping; _waffle.colorSpace = THREE.SRGBColorSpace; _waffle.repeat.set(4, 2);
  return _waffle;
}
export const waffleMat = () => mat('candy:waffle', () => new THREE.MeshStandardMaterial({ map: waffleTex(), roughness: 0.85 }));
let _chocTex = null;
function chocTex() {
  if (_chocTex) return _chocTex;
  const s = 128; const cv = document.createElement('canvas'); cv.width = cv.height = s; const x = cv.getContext('2d'); const r = rng(5);
  x.fillStyle = '#5c2f17'; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 26; i++) { x.strokeStyle = `rgba(${150 + r() * 60},${90 + r() * 40},${50 + r() * 30},${0.25 + r() * 0.3})`; x.lineWidth = 2 + r() * 4; x.beginPath(); const y0 = r() * s; x.moveTo(0, y0); x.bezierCurveTo(s * 0.3, y0 + (r() - 0.5) * 40, s * 0.6, y0 + (r() - 0.5) * 40, s, y0); x.stroke(); }
  _chocTex = new THREE.CanvasTexture(cv); _chocTex.wrapS = _chocTex.wrapT = THREE.RepeatWrapping; _chocTex.colorSpace = THREE.SRGBColorSpace; return _chocTex;
}
// glossy flowing chocolate (UV scroll along v)
export const chocoMat = () => mat('candy:choco', () => {
  const m = new THREE.MeshStandardMaterial({ map: chocTex(), color: 0xffffff, roughness: 0.18, metalness: 0.05 });
  m.onBeforeCompile = (sh) => { sh.uniforms.uTime = shaderTime; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv.y -= uTime * 0.25;\n#endif'); };
  m.customProgramCacheKey = () => 'candychoco'; return m;
});

// ---------------------------------------------------------------- helpers
// flat polar disc (front+back) with swirl paint, axis = +z, centred
function swirlDisc(G, m, R, th, colA, colB, o = {}) {
  const ca = new THREE.Color(colA), cb = new THREE.Color(colB);
  const paint = (x, y) => { const rr = Math.hypot(x, y) / R, a = Math.atan2(y, x); return Math.sin(a * (o.arms || 2) + rr * 9) > 0 ? ca : cb; };
  const ring = new THREE.RingGeometry(0.001, R, 28, 5);
  G.add(m, ring, { ...o, p: [0, 0, th / 2], paint });
  G.add(m, ring.clone().rotateY(PI), { ...o, p: [0, 0, -th / 2], paint: (x, y) => paint(-x, y) });
  G.add(m, new THREE.CylinderGeometry(R, R, th, 28, 1, true).rotateX(PI / 2), { ...o, paint: (x, y) => paint(x, y) });
}
// candy-cane: J-shaped striped tube (height h, hook radius hr), in the xy plane, hook toward +x
export function caneInto(G, m, h, r, hr = 0.35, o = {}) {
  const pts = []; for (let i = 0; i <= 6; i++) pts.push(new THREE.Vector3(0, (h - hr) * i / 6, 0));
  for (let i = 1; i <= 8; i++) { const a = PI * i / 8; pts.push(new THREE.Vector3(hr - Math.cos(a) * hr, h - hr + Math.sin(a) * hr, 0)); }
  pts.push(new THREE.Vector3(hr * 2, h - hr - hr * 0.6, 0));
  const red = new THREE.Color(o.c1 ?? CANDY.red), white = new THREE.Color(o.c2 ?? CANDY.white);
  G.add(m, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), o.seg || 18, r, o.rs || 6, false), { ...o, paint: (x, y, z) => (Math.sin((y + x * 0.8 + z * 0.3) * (o.freq || 7)) > 0 ? red : white) });
  G.sph(m, r, 0, 0, 0, { ...o, color: o.c1 ?? CANDY.red, ws: 6, hs: 3 });
}
// sugar-coated dome (gumdrop) radius R, height h, base at y=0
const GUM = new Map();
export function gumdropGeo(R = 0.5, h = 0.6, seed = 1, ws = 12, hs = 6) {
  const key = `${R},${h},${seed},${ws},${hs}`; if (GUM.has(key)) return GUM.get(key);
  const g = new THREE.SphereGeometry(1, ws, hs, 0, TAU, 0, PI / 2); GUM.set(key, g); const p = g.attributes.position; const r = rng(seed);
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); const k = 1 + (r() - 0.5) * 0.04; p.setXYZ(i, p.getX(i) * R * (1 + (1 - y) * 0.12) * k, Math.pow(y, 0.8) * h, p.getZ(i) * R * (1 + (1 - y) * 0.12) * k); }
  g.computeVertexNormals(); return g;
}

// ---------------------------------------------------------------- instanced vegetation models (parts lists)
// One tinted material for all candy plants: white vertex colours with aTint=1 take the instance colour, so a single
// InstancedMesh draws every lollipop (or cotton tree, bonbon) in many colours = 1 draw call per kind.
export const tint = () => tintMat('candy', 0.38);
export function lollipopTree(seed) {
  const G = new Geo(); const M = tint(); const r = rng(seed); const h = 2.6, R = 0.9; const W = new THREE.Color(CANDY.white), T = new THREE.Color(0xffffff);
  G.cyl(M, 0.07, 0.08, h, 0, h / 2, 0, { color: CANDY.white, seg: 5, tint: 0 });
  // swirl disc: coloured arms (tinted) + white arms (not tinted): paint the tint attribute through two passes
  const ring = new THREE.RingGeometry(0.001, R, 18, 4); const arm = (x, y) => Math.sin(Math.atan2(y, x) * 2 + Math.hypot(x, y) / R * 9) > 0;
  G.push(0, h + R * 0.85, 0, 0);
  for (const sd of [1, -1]) {
    const g = sd > 0 ? ring : ring.clone().rotateY(PI);
    G.add(M, g, { p: [0, 0, sd * 0.11], paint: (x, y) => (arm(sd * x, y) ? T : W), tint: 1 });
  }
  G.add(M, new THREE.CylinderGeometry(R, R, 0.22, 18, 1, true).rotateX(PI / 2), { color: 0xffffff });
  G.pop();
  // the tint attribute must follow the white arms: patch it (white vertices -> 0)
  for (const g of G.groups.get(M)) { const c = g.attributes.color, t = g.attributes.aTint; for (let i = 0; i < c.count; i++) if (c.getX(i) < 0.999 || c.getZ(i) < 0.95) t.setX(i, 0); }
  G.sph(M, 0.11, 0.12, h + 0.05, 0, { color: 0xffffff, s: [1.4, 0.7, 0.7], ws: 6, hs: 4 }); G.sph(M, 0.11, -0.12, h + 0.05, 0, { color: 0xffffff, s: [1.4, 0.7, 0.7], ws: 6, hs: 4 });
  void r; return G.parts();
}
export function cottonTree(seed) {
  const G = new Geo(); const M = tint(); const r = rng(seed); const h = 2.5;
  const ca = new THREE.Color(CANDY.white), cb = new THREE.Color(CANDY.pink);
  G.add(M, new THREE.CylinderGeometry(0.06, 0.07, h + 0.4, 5, 4), { p: [0, (h + 0.4) / 2, 0], paint: (x, y, z) => (Math.sin(y * 9 + Math.atan2(z, x)) > 0 ? ca : cb), tint: 0 });
  const blob = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 5; i++) {
    const a = i * 2.3 + r(), d = i ? 0.45 + r() * 0.35 : 0; const s = i ? 0.55 + r() * 0.3 : 0.95;
    G.add(M, blob, { p: [Math.sin(a) * d, h + 0.5 + (i ? (r() - 0.3) * 0.6 : 0.2), Math.cos(a) * d], s: [s, s * 0.85, s], shade: (x, y) => 0.9 + y * 0.1 });
  }
  return G.parts();
}
export function gumdropBush(seed) {
  const G = new Geo(); const r = rng(seed); const cols = [CANDY.red, CANDY.mint, CANDY.yellow, CANDY.purple, CANDY.orange, CANDY.pink];
  for (let i = 0; i < 5; i++) { const a = i * 1.3 + r(), d = i ? 0.3 + r() * 0.35 : 0; const s = 0.7 + r() * 0.5; G.add(tint(), gumdropGeo(0.32 * s, 0.42 * s, seed + i, 9, 4), { p: [Math.sin(a) * d, -0.02, Math.cos(a) * d], color: cols[(seed + i) % cols.length], tint: 0 }); }
  return G.parts();
}
export function bonbon() {
  const G = new Geo(); const W = new THREE.Color(CANDY.white), T = new THREE.Color(0xffffff);
  G.add(tint(), new THREE.SphereGeometry(0.42, 10, 7), { p: [0, 0.36, 0], s: [1.35, 0.85, 0.85], paint: (x, y, z) => (Math.sin(Math.atan2(z, y) * 3 + x * 6) > 0 ? T : W) });
  for (const g of G.groups.get(tint())) { const c = g.attributes.color, t = g.attributes.aTint; for (let i = 0; i < c.count; i++) if (c.getZ(i) < 0.95) t.setX(i, 0); }
  for (const sd of [-1, 1]) G.add(tint(), new THREE.ConeGeometry(0.34, 0.5, 7, 1, true).rotateZ(sd * PI / 2), { p: [sd * 0.78, 0.36, 0], shade: (x, y, z) => (Math.sin(Math.atan2(z, y) * 4) > 0 ? 1 : 0.8) });
  return G.parts();
}
// long thin capsule sprinkle (instanced with instanceColor)
export function sprinkleParts() { const G = new Geo(); G.add(gloss(), new THREE.CapsuleGeometry(0.035, 0.16, 1, 4).rotateZ(PI / 2), { p: [0, 0.035, 0], color: 0xffffff }); return G.parts(); }
// wrapped candy pickup (glowing a little so it is easy to spot)
export function pickupParts() {
  const G = new Geo(); const ca = new THREE.Color(CANDY.pink), cb = new THREE.Color(CANDY.white); const M = glowMat('candyPickup', 0.25, 1.2);
  G.add(M, new THREE.SphereGeometry(0.26, 12, 8), { s: [1.3, 0.9, 0.9], paint: (x, y, z) => (Math.sin(Math.atan2(z, y) * 3 + x * 9) > 0 ? ca : cb) });
  for (const sd of [-1, 1]) G.add(M, new THREE.ConeGeometry(0.2, 0.3, 7, 1, true).rotateZ(sd * PI / 2), { p: [sd * 0.46, 0, 0], color: CANDY.yellow });
  return G.parts();
}

// ---------------------------------------------------------------- structures (into a Geo in the current frame)
// gingerbread house facing +z, footprint w x d; returns height
export function gingerHouse(G, o = {}) {
  const r = rng(o.seed || 3); const w = o.w || 5, d = o.d || 4.4, wh = o.h || 3; const Mm = matte(), Mg = gloss(); const W = o.windowMat;
  const ginger = o.color || CANDY.ginger; const gD = CANDY.gingerD; const ice = CANDY.white;
  // walls with a darker baked rim
  G.box(Mm, w, wh, d, 0, wh / 2, 0, { color: ginger, shade: (x, y) => 0.86 + 0.14 * Math.min(1, (y + wh / 2) / wh + 0.3) });
  G.box(Mm, w + 0.25, 0.3, d + 0.25, 0, 0.12, 0, { color: gD });
  // icing: corners, wall tops, base dots
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) G.cyl(Mm, 0.13, 0.13, wh, sx * w / 2, wh / 2, sz * d / 2, { color: ice, seg: 6 });
  for (const sz of [-1, 1]) G.box(Mm, w + 0.2, 0.18, 0.18, 0, wh, sz * d / 2, { color: ice });
  for (let i = 0; i < Math.round(w / 0.45); i++) G.sph(Mm, 0.09, -w / 2 + 0.25 + i * 0.45, 0.42, d / 2 + 0.06, { color: [CANDY.red, CANDY.mint, CANDY.yellow][i % 3], ws: 6, hs: 4 });
  // gable roof: gingerbread slabs + thick icing with drips
  const rh = o.roofH || 2.2; const half = d / 2 + 0.45; const slope = Math.atan2(rh, half); const L = Math.hypot(rh, half) + 0.15;
  for (const sz of [-1, 1]) {
    G.add(Mm, new THREE.BoxGeometry(w + 0.9, 0.28, L), { p: [0, wh + rh / 2, sz * half / 2], r: [sz * slope, 0, 0], color: gD });
    G.add(Mm, new THREE.BoxGeometry(w + 1.0, 0.16, L * 0.96), { p: [0, wh + rh / 2 + 0.2, sz * half / 2 + sz * 0.02], r: [sz * slope, 0, 0], color: ice });
    for (let i = 0; i < Math.round(w / 0.5) + 2; i++) { const x = -w / 2 - 0.4 + i * 0.5; G.sph(Mm, 0.12, x, wh - 0.02 - (i % 2) * 0.1, sz * (half + 0.02), { color: ice, s: [1, 1.8 + (i % 3) * 0.4, 1], ws: 6, hs: 5 }); }
  }
  // gable triangles
  const tri = new THREE.Shape(); tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, rh * 0.95); tri.lineTo(-d / 2, 0);
  for (const sx of [-1, 1]) G.add(Mm, new THREE.ShapeGeometry(tri).rotateY(sx * PI / 2), { p: [sx * w / 2, wh, 0], color: ginger });
  // gumdrops along the ridge
  for (let i = 0; i < 5; i++) G.add(Mg, gumdropGeo(0.22, 0.3, i), { p: [-w / 2 + 0.4 + i * (w - 0.8) / 4, wh + rh + 0.1, 0], color: [CANDY.red, CANDY.yellow, CANDY.mint, CANDY.purple, CANDY.orange][i] });
  // chocolate-bar door with candy-cane frame
  G.box(Mm, 1.1, 1.9, 0.12, 0, 0.95, d / 2 + 0.06, { color: CANDY.choco });
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) G.box(Mm, 0.42, 0.48, 0.06, -0.23 + j * 0.46, 0.4 + i * 0.58, d / 2 + 0.14, { color: CANDY.chocoL });
  G.sph(Mg, 0.07, 0.38, 0.95, d / 2 + 0.2, { color: CANDY.yellow });
  for (const sx of [-1, 1]) { G.push(sx * 0.68, 0, d / 2 + 0.12, 0); caneInto(G, Mg, 2.1, 0.07, 0.22, { c1: CANDY.red, freq: 9 }); G.pop(); }
  // windows (glow at night) with icing frames + shutters made of wafers
  const wins = o.wins || [[-w * 0.3, 1.7], [w * 0.3, 1.7]];
  for (const [x, y] of wins) {
    G.box(W, 0.8, 0.8, 0.06, x, y, d / 2 + 0.04, { color: 0xffffff });
    G.box(Mm, 0.98, 0.12, 0.12, x, y + 0.46, d / 2 + 0.08, { color: ice }); G.box(Mm, 0.98, 0.12, 0.12, x, y - 0.46, d / 2 + 0.08, { color: ice });
    G.box(Mm, 0.12, 0.8, 0.1, x, y, d / 2 + 0.08, { color: ice }); G.box(Mm, 0.8, 0.1, 0.1, x, y, d / 2 + 0.08, { color: ice });
  }
  for (const sx of [-1, 1]) { G.box(W, 0.06, 0.8, 0.8, sx * (w / 2 + 0.03), 1.7, 0, { color: 0xffffff }); G.box(Mm, 0.1, 0.95, 0.95, sx * (w / 2 + 0.02), 1.7, 0, { color: ice, s: [1, 1, 1] }); }
  // peppermint round window in the front gable
  G.push(0, wh + rh * 0.42, half - 0.32 + 0.05, 0); swirlDisc(G, Mg, 0.42, 0.08, CANDY.red, CANDY.white, { arms: 4 }); G.pop();
  // chimney with icing cap
  G.box(Mm, 0.7, 1.6, 0.7, w * 0.28, wh + rh * 0.8, -d * 0.18, { color: CANDY.red, paint: (x, y) => (Math.sin(y * 9) > 0 ? new THREE.Color(CANDY.red) : new THREE.Color(CANDY.white)) });
  G.box(Mm, 0.85, 0.18, 0.85, w * 0.28, wh + rh * 0.8 + 0.85, -d * 0.18, { color: ice });
  void r; G.colBox(0, (wh + rh * 0.6) / 2, 0, w + 0.3, wh + rh * 0.6, d + 0.3);
  return wh + rh;
}
// macaron stack + giant swirl lollipop (plaza centrepiece)
export function giantLollipop(G) {
  const Mm = matte(), Mg = gloss(); const cols = [CANDY.pink, CANDY.mint, CANDY.lilac, CANDY.yellow];
  for (let i = 0; i < 4; i++) { const R = 1.6 - i * 0.28, y = i * 0.62; G.cyl(Mm, R, R, 0.26, 0, y + 0.13, 0, { color: cols[i], seg: 20 }); G.cyl(Mm, R - 0.05, R - 0.05, 0.12, 0, y + 0.32, 0, { color: CANDY.cream, seg: 20 }); G.cyl(Mm, R, R, 0.26, 0, y + 0.51, 0, { color: cols[i], seg: 20 }); }
  G.cyl(Mm, 0.16, 0.18, 6.2, 0, 2.5 + 3.1, 0, { color: CANDY.white, seg: 8 });
  G.push(0, 8.6 + 0.4, 0, 0.3); swirlDisc(G, Mg, 2.3, 0.45, CANDY.pink, CANDY.white, { arms: 3 }); G.pop();
  G.push(0, 8.6 + 0.4, 0, 0.3 + PI / 2); swirlDisc(G, Mg, 2.3, 0.45, CANDY.mint, CANDY.yellow, { arms: 3 }); G.pop();
  G.colCyl(0, -0.5, 0, 1.7, 2.9);
}
// giant ice-cream cone with three scoops, drips, sprinkles and a cherry. base (cone tip) at y=0.
export function iceCream(G, r) {
  const Mg = gloss(), Mm = matte(); const H = 9, R = 3.4;
  G.add(waffleMat(), new THREE.ConeGeometry(R, H, 24, 4, true).rotateX(PI), { p: [0, H / 2, 0] });
  G.add(waffleMat(), new THREE.TorusGeometry(R, 0.32, 8, 26).rotateX(PI / 2), { p: [0, H, 0] });
  const scoops = [[0, H + 1.9, 0.35, 2.9, 0xff8fbf, null], [-1.25, H + 4.2, -0.2, 2.4, 0x8be8c0, 0x4a2a16], [1.0, H + 5.6, 0.25, 2.1, 0x7a4426, null]];
  for (const [x, y, z, rr, c, chip] of scoops) {
    const g = new THREE.SphereGeometry(rr, 20, 14); const p = g.attributes.position; const k0 = r() * 10;
    for (let i = 0; i < p.count; i++) { const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i); const a = Math.atan2(vz, vx); let yy = vy; if (vy < -rr * 0.2) yy = vy - Math.max(0, Math.sin(a * 5 + k0)) * rr * 0.45 * (-vy / rr); p.setXYZ(i, vx * (1 + 0.04 * Math.sin(a * 7 + vy * 3)), yy, vz * (1 + 0.04 * Math.sin(a * 7 + vy * 3))); }
    g.computeVertexNormals(); const cc = new THREE.Color(c), ch = chip ? new THREE.Color(chip) : null;
    G.add(Mg, g, { p: [x, y, z], paint: (px, py, pz) => (ch && Math.sin(px * 5.3) * Math.sin(py * 4.7) * Math.sin(pz * 5.1) > 0.55 ? ch : _c.copy(cc).offsetHSL(0, 0, py / rr * 0.06)) });
  }
  // cherry & wafer stick
  G.sph(Mg, 0.55, 1.1, H + 8.0, 0.4, { color: 0xe0162e }); G.tube(Mm, [new THREE.Vector3(1.1, H + 8.4, 0.4), new THREE.Vector3(1.3, H + 9.1, 0.3), new THREE.Vector3(1.7, H + 9.5, 0.2)], 0.06, { color: 0x3f7a2a, seg: 6, rs: 4 });
  G.add(waffleMat(), new THREE.BoxGeometry(0.5, 3.2, 0.5), { p: [-0.4, H + 6.4, 1.1], r: [0.3, 0, -0.35] });
  // sprinkles on the top scoops
  const sp = [CANDY.red, CANDY.yellow, CANDY.blue, CANDY.white, CANDY.mint, CANDY.purple];
  for (let i = 0; i < 40; i++) { const s = scoops[i % 3]; const a = r() * TAU, e = 0.25 + r() * 1.0; const dx = Math.cos(e) * Math.cos(a), dy = Math.sin(e), dz = Math.cos(e) * Math.sin(a); G.add(Mg, new THREE.CapsuleGeometry(0.07, 0.3, 2, 4), { p: [s[0] + dx * s[3], s[1] + dy * s[3], s[2] + dz * s[3]], r: [r() * 3, r() * 3, r() * 3], color: sp[i % sp.length] }); }
  G.colCyl(0, -1, 0, 1.6, H * 0.6 + 1); G.colCyl(0, H * 0.45, 0, R * 0.8, H * 0.55);
}
// chocolate fountain (3 tiers) in a pond; flowing sheets use chocoMat
export function chocoFountain(G) {
  const Mm = matte(); const CM = chocoMat();
  const tiers = [[2.2, 1.0], [1.4, 2.2], [0.8, 3.3]];
  G.cyl(Mm, 0.4, 0.55, 3.6, 0, 1.6, 0, { color: 0xe8d2b0, seg: 10 });
  for (const [R, y] of tiers) {
    G.add(Mm, new THREE.CylinderGeometry(R, R * 0.55, 0.45, 20), { p: [0, y, 0], color: 0xf3e3c6 });
    G.add(CM, new THREE.CylinderGeometry(R * 0.96, R * 0.96, 0.06, 20), { p: [0, y + 0.22, 0] });
    G.add(CM, new THREE.CylinderGeometry(R * 1.02, R * 1.1, y - 0.2 > 0 ? 0.95 : 0.5, 20, 1, true), { p: [0, y - 0.25, 0] });
  }
  G.sph(gloss(), 0.35, 0, 3.75, 0, { color: 0xe0162e });
  G.colCyl(0, -0.5, 0, 2.3, 2.0);
}
// jelly block (rounded box) for trampolines
export function jellyGeo() { const g = new THREE.BoxGeometry(3, 1.1, 3, 4, 2, 4); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 - 0.08 * (Math.abs(x) / 1.5) * (Math.abs(z) / 1.5); p.setXYZ(i, x * k, y + 0.55, z * k); } g.computeVertexNormals(); return g; }
// gummy bear (~0.9 m) — instanced with instanceColor tint; eyes not tinted
export function gummyBearParts() {
  const G = new Geo(); const M = jellyMat();
  const o = { color: 0xffffff, ws: 9, hs: 6 }, s = { color: 0xffffff, ws: 7, hs: 5 };
  G.sph(M, 0.3, 0, 0.42, 0, { ...o, s: [1, 1.2, 0.85] });
  G.sph(M, 0.25, 0, 0.88, 0.02, o);
  for (const sd of [-1, 1]) { G.sph(M, 0.09, sd * 0.17, 1.08, 0, s); G.sph(M, 0.1, sd * 0.24, 0.12, 0.04, { ...s, s: [1, 1.2, 1.1] }); G.sph(M, 0.08, sd * 0.3, 0.55, 0.05, { ...s, s: [1, 1.6, 1] }); }
  G.sph(M, 0.08, 0, 0.82, 0.24, { ...s, s: [1.2, 0.8, 0.7] });
  for (const sd of [-1, 1]) G.sph(M, 0.04, sd * 0.09, 0.95, 0.22, { color: 0x1a1010, ws: 5, hs: 4 });
  return G.parts();
}
export { swirlDisc, eye };
