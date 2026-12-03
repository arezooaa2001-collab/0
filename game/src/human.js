// Procedural skinned humans: skeleton, generated body/clothes, layered procedural animation, two-bone IK,
// wet-cloth shading that follows the water line in bind space (only the parts that went under water get wet).
import * as THREE from 'three';
import { G } from './ctx.js';
import { U, patch } from './materials.js';
import { mulberry32, smoothstep, clamp, lerp, pick } from './noise.js';

export const BONES = ['root', 'hips', 'spine', 'chest', 'neck', 'head',
  'shL', 'uaL', 'laL', 'haL', 'fiL', 'thL', 'shR', 'uaR', 'laR', 'haR', 'fiR', 'thR',
  'ulL', 'llL', 'ftL', 'toL', 'ulR', 'llR', 'ftR', 'toR'];
const BI = Object.fromEntries(BONES.map((n, i) => [n, i]));
const NB = BONES.length;
const PARENT = { hips: 'root', spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck' };
for (const s of ['L', 'R']) Object.assign(PARENT, { ['sh' + s]: 'chest', ['ua' + s]: 'sh' + s, ['la' + s]: 'ua' + s, ['ha' + s]: 'la' + s, ['fi' + s]: 'ha' + s, ['th' + s]: 'ha' + s, ['ul' + s]: 'hips', ['ll' + s]: 'ul' + s, ['ft' + s]: 'll' + s, ['to' + s]: 'ft' + s });
const BIND = { root: [0, 0, 0], hips: [0, 0.95, 0], spine: [0, 1.07, 0], chest: [0, 1.24, 0], neck: [0, 1.45, 0], head: [0, 1.53, 0] };
for (const [s, sx] of [['L', 1], ['R', -1]]) Object.assign(BIND, {
  ['sh' + s]: [0.05 * sx, 1.415, 0], ['ua' + s]: [0.185 * sx, 1.405, 0], ['la' + s]: [0.185 * sx, 1.125, 0], ['ha' + s]: [0.185 * sx, 0.885, 0],
  ['fi' + s]: [0.185 * sx, 0.797, 0.002], ['th' + s]: [0.18 * sx, 0.862, 0.026],
  ['ul' + s]: [0.092 * sx, 0.925, 0], ['ll' + s]: [0.092 * sx, 0.505, 0.004], ['ft' + s]: [0.092 * sx, 0.088, -0.01], ['to' + s]: [0.092 * sx, 0.025, 0.125],
});

// ---------------- appearance ----------------
const SKIN = [0xf3cda4, 0xe8b88a, 0xd29a6a, 0xb97c4c, 0x8d5a34, 0x6a4024, 0xf8dcc0];
const HAIR = [0x161210, 0x2a1c12, 0x4a3018, 0x7a5230, 0xb08850, 0x9a3a1c, 0x8a8a8a, 0x22201e];
const SHIRT = [0xd23a3a, 0x2a62c8, 0x2a9a5a, 0xf0c030, 0xf2f2f2, 0x222222, 0x8a3ab8, 0xf08a2a, 0x40b0c8, 0xe86aa0, 0x6a8a3a, 0x3a3a6a, 0xc8b89a, 0x9a2a4a];
const PANTS = [0x2e3e5e, 0x3a4c70, 0x1e1e22, 0x6a6050, 0x8a7a5a, 0x4a4a4e, 0x2a3a2a, 0x5a3a2a];
const SHOES = [0x1a1a1a, 0xf0f0f0, 0x6a4a2a, 0x2a3a6a, 0xc03030, 0x3a3a3a];
const SCARF = [0x1a1a1a, 0x3a2a4a, 0x6a2a3a, 0x2a4a6a, 0xa05a3a, 0x4a6a5a, 0xc0a080];
export const OUTFITS = ['casual', 'business', 'swim', 'hiker', 'vendor', 'lifeguard', 'kid', 'winter', 'sport', 'driver'];

export function makeLook(seed, outfit = 'casual', forceGender) {
  const r = mulberry32(seed * 7919 + 13);
  const female = forceGender ? forceGender === 'f' : r() < 0.48;
  const L = {
    seed, outfit, female, kid: outfit === 'kid',
    skin: pick(r, SKIN), hair: pick(r, HAIR), shirt: pick(r, SHIRT), pants: pick(r, PANTS), shoes: pick(r, SHOES),
    sleeves: 'short', legs: 'long', hairStyle: female ? pick(r, ['long', 'ponytail', 'bun', 'scarf', 'scarf', 'long']) : pick(r, ['short', 'short', 'buzz', 'bald', 'curly', 'cap']),
    beard: !female && r() < 0.35, glasses: r() < 0.15, scarfCol: pick(r, SCARF), hat: null, backpack: false, apron: false, top: true,
  };
  switch (outfit) {
    case 'business': L.sleeves = 'long'; L.shirt = pick(r, [0xf2f2f2, 0xc8d8f0, 0xe8e0d0]); L.pants = pick(r, [0x1e1e22, 0x2a2e3a, 0x3a3a3e]); L.shoes = 0x1a1410; L.jacket = r() < 0.6 ? pick(r, [0x1e2230, 0x2a2a2e, 0x3a3020]) : null; break;
    case 'swim': L.legs = 'shorts'; L.top = female; L.sleeves = 'none'; L.shirt = pick(r, [0xe03050, 0x2060e0, 0x20b0a0, 0xf0a020, 0x111111]); L.pants = female ? L.shirt : pick(r, [0x2060e0, 0xe04020, 0x20a060, 0xf0c020, 0x8a2ab8]); L.shoes = null; if (L.hairStyle === 'scarf') L.hairStyle = 'bun'; break;
    case 'hiker': L.sleeves = 'long'; L.shirt = pick(r, [0x3a6a3a, 0xc05020, 0x2a4a8a, 0x8a6a3a]); L.pants = pick(r, [0x6a6050, 0x4a4a3a, 0x3a3a3a]); L.shoes = 0x5a3a1a; L.backpack = true; L.hat = r() < 0.5 ? 'bucket' : null; break;
    case 'vendor': L.apron = true; L.sleeves = r() < 0.5 ? 'long' : 'short'; break;
    case 'lifeguard': L.shirt = 0xf0d020; L.pants = 0xd02020; L.legs = 'shorts'; L.sleeves = 'none'; L.hat = 'cap'; L.capCol = 0xd02020; L.shoes = null; if (L.hairStyle === 'scarf') L.hairStyle = 'ponytail'; break;
    case 'kid': L.legs = r() < 0.5 ? 'shorts' : 'long'; L.beard = false; if (L.hairStyle === 'scarf') L.hairStyle = 'ponytail'; break;
    case 'winter': L.sleeves = 'long'; L.shirt = pick(r, [0xc02a2a, 0x2a4a8a, 0x1a1a1a, 0x6a3a8a, 0xe0e0e0]); L.hat = 'beanie'; L.capCol = pick(r, SHIRT); L.coat = true; break;
    case 'sport': L.legs = 'shorts'; L.sleeves = 'none'; L.shoes = 0xf0f0f0; break;
    case 'driver': L.sleeves = r() < 0.5 ? 'long' : 'short'; break;
    default: L.sleeves = r() < 0.3 ? 'long' : 'short'; L.legs = r() < 0.12 ? 'shorts' : 'long';
  }
  if (L.hairStyle === 'cap' && !L.hat) { L.hat = 'cap'; L.capCol = pick(r, SHIRT); L.hairStyle = 'short'; }
  L.height = L.kid ? 0.6 + r() * 0.12 : (female ? 0.94 : 1.0) * (0.95 + r() * 0.1);
  L.girth = 0.92 + r() * 0.2;
  return L;
}

// ---------------- geometry builder ----------------
class SkinBuilder {
  constructor() { this.P = []; this.N = []; this.C = []; this.SI = []; this.SW = []; this.M = []; this.I = []; }
  // weightFn(x,y,z) -> [[bone, w], ...] ; colFn(x,y,z) -> [color, cloth, rough]
  add(geo, matrix, colFn, weightFn) {
    const g = geo.index ? geo : geo; const pos = g.attributes.position, nor = g.attributes.normal; const n = pos.count; const base = this.P.length / 3;
    const v = new THREE.Vector3(), nn = new THREE.Vector3(); const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(matrix); nn.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      this.P.push(v.x, v.y, v.z); this.N.push(nn.x, nn.y, nn.z);
      const [col, cloth, rough] = colFn(v.x, v.y, v.z); this.C.push(col.r, col.g, col.b); this.M.push(cloth, rough);
      const w = weightFn(v.x, v.y, v.z); let tot = 0; for (const p of w) tot += p[1];
      for (let k = 0; k < 4; k++) { const p = w[k]; this.SI.push(p ? p[0] : 0); this.SW.push(p ? p[1] / tot : 0); }
    }
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) this.I.push(a[i] + base); } else for (let i = 0; i < n; i++) this.I.push(base + i);
    if (matrix.determinant() < 0) for (let i = this.I.length - (g.index ? g.index.count : n); i < this.I.length; i += 3) { const t = this.I[i + 1]; this.I[i + 1] = this.I[i + 2]; this.I[i + 2] = t; }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.M, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.SI, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.SW, 4));
    g.setIndex(this.I); g.userData.shared = true;
    return g;
  }
}
const M4 = (x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ')), new THREE.Vector3(sx, sy, sz));
const one = (b) => () => [[BI[b], 1]];
// vertical limb from bone a (top, y0) to b (bottom, y1). blends 50% with parent at top and with child at bottom
function limbW(a, parent, child, y0, y1, band = 0.05) {
  return (x, y) => {
    const out = [[BI[a], 1]];
    const top = 1 - smoothstep(0, band, y0 - y), bot = 1 - smoothstep(0, band, y - y1);
    if (parent && top > 0) { out.push([BI[parent], top * 0.5]); out[0][1] -= top * 0.5; }
    if (child && bot > 0) { out.push([BI[child], bot * 0.5]); out[0][1] -= bot * 0.5; }
    return out;
  };
}
function torsoW(x, y) {
  const ax = Math.abs(x); const side = x > 0 ? 'L' : 'R';
  let w;
  if (y < 0.98) w = [['hips', 1]];
  else if (y < 1.12) { const t = (y - 0.98) / 0.14; w = [['hips', 1 - t], ['spine', t]]; }
  else if (y < 1.2) w = [['spine', 1]];
  else if (y < 1.3) { const t = (y - 1.2) / 0.1; w = [['spine', 1 - t], ['chest', t]]; }
  else w = [['chest', 1]];
  const sh = smoothstep(0.09, 0.17, ax) * smoothstep(1.3, 1.4, y) * 0.55;
  if (sh > 0) { for (const p of w) p[1] *= 1 - sh; w.push(['sh' + side, sh]); }
  const neck = smoothstep(1.44, 1.49, y) * (1 - smoothstep(0.04, 0.08, ax)) * 0.5;
  if (neck > 0) { for (const p of w) p[1] *= 1 - neck; w.push(['neck', neck]); }
  // upper thighs follow legs a bit
  if (y < 0.93 && ax > 0.03) { const t = smoothstep(0.93, 0.84, y) * 0.7; for (const p of w) p[1] *= 1 - t; w.push(['ul' + side, t]); }
  return w.map(([b, v]) => [BI[b], v]);
}
const _c = new THREE.Color();
const col = (hex) => new THREE.Color(hex);

function lathe(profile, seg = 14, sz = 0.66) {
  // densify the profile so clothing colour edges stay crisp
  const pts = [];
  for (let i = 0; i < profile.length - 1; i++) { const [r0, y0] = profile[i], [r1, y1] = profile[i + 1]; const n = Math.max(1, Math.ceil(Math.abs(y1 - y0) / 0.015)); for (let k = 0; k < n; k++) { const t = k / n; pts.push(new THREE.Vector2(r0 + (r1 - r0) * t, y0 + (y1 - y0) * t)); } }
  pts.push(new THREE.Vector2(...profile[profile.length - 1]));
  const g = new THREE.LatheGeometry(pts, seg); g.scale(1, 1, sz); return g;
}

const geoCache = new Map();
export function buildHumanGeometry(L) {
  const key = JSON.stringify(L);
  if (geoCache.has(key)) return geoCache.get(key);
  const B = new SkinBuilder();
  const skin = col(L.skin), shirt = col(L.shirt), pants = col(L.pants), hairC = col(L.hair), shoes = L.shoes ? col(L.shoes) : skin;
  const jacket = L.jacket ? col(L.jacket) : null;
  const f = L.female, gi = L.girth;
  const S = (c) => [c, 0, 0.55], CL = (c) => [c, 1, 0.85];
  // ---- torso ----
  const prof = f
    ? [[0.001, 0.84], [0.09, 0.85], [0.155, 0.9], [0.172, 0.97], [0.15, 1.04], [0.13, 1.1], [0.14, 1.18], [0.158, 1.25], [0.16, 1.32], [0.148, 1.39], [0.12, 1.43], [0.06, 1.47], [0.045, 1.48]]
    : [[0.001, 0.84], [0.09, 0.85], [0.15, 0.9], [0.162, 0.97], [0.158, 1.04], [0.155, 1.1], [0.162, 1.18], [0.176, 1.26], [0.185, 1.33], [0.175, 1.39], [0.14, 1.43], [0.065, 1.47], [0.048, 1.48]];
  const tg = lathe(prof.map(([r, y]) => [r * gi, y]), 16, 0.62);
  const waist = 1.01;
  const torsoCol = (x, y, z) => {
    if (y < waist) return CL(pants);
    if (y < waist + 0.025 && L.top && L.outfit !== 'swim') return [col(0x2a1a10), 1, 0.5]; // belt
    if (L.outfit === 'swim') { if (f && y > 1.2 && y < 1.36) return CL(shirt); return S(skin); }
    if (!L.top) return S(skin);
    if (jacket && Math.abs(x) > 0.035 + (y - 1.0) * 0.06) return CL(jacket);
    if (L.apron && z > 0.04 && y < 1.36) return CL(col(0xf4f0e8));
    if (y > 1.43 && Math.abs(x) < 0.05) return S(skin); // collar opening
    if (L.sleeves === 'none' && Math.abs(x) > 0.11 && y > 1.32) return S(skin);
    return CL(L.coat ? col(L.shirt).multiplyScalar(0.9) : shirt);
  };
  B.add(tg, M4(), torsoCol, torsoW);
  if (f && L.top) { // chest
    for (const sx of [-1, 1]) B.add(new THREE.SphereGeometry(0.064, 12, 10), M4(sx * 0.058, 1.275, 0.052, 1, 0.88, 0.72), L.outfit === 'swim' ? () => CL(shirt) : torsoCol, () => [[BI.chest, 1]]);
  }
  if (L.coat) B.add(lathe([[0.17, 0.84], [0.19, 0.95], [0.175, 1.05], [0.16, 1.1]], 16, 0.68), M4(), () => CL(col(L.shirt).multiplyScalar(0.8)), torsoW);
  // ---- neck & head ----
  B.add(new THREE.CylinderGeometry(0.043, 0.05, 0.12, 10), M4(0, 1.5, 0.005), (x, y) => (L.hat === 'beanie' && y < 1.5 ? CL(col(L.capCol)) : S(skin)), (x, y) => [[BI.neck, 1 - smoothstep(1.5, 1.56, y) * 0.5], [BI.head, smoothstep(1.5, 1.56, y) * 0.5]]);
  const H = one('head');
  B.add(new THREE.SphereGeometry(0.103, 18, 14), M4(0, 1.635, 0.01, 0.9, 1.08, 1.0), () => S(skin), H);
  B.add(new THREE.SphereGeometry(0.06, 12, 8), M4(0, 1.575, 0.045, 1.05, 0.75, 0.9), () => (L.beard ? [hairC, 1, 0.9] : S(skin)), H); // jaw
  B.add(new THREE.SphereGeometry(0.018, 8, 6), M4(0, 1.628, 0.107, 0.9, 1.2, 1.1), () => S(skin.clone().multiplyScalar(0.96)), H); // nose
  for (const sx of [-1, 1]) {
    B.add(new THREE.SphereGeometry(0.016, 10, 8), M4(sx * 0.036, 1.655, 0.087), () => [col(0xf4f4f0), 0, 0.15], H);
    B.add(new THREE.SphereGeometry(0.0095, 8, 6), M4(sx * 0.036, 1.655, 0.1), () => [col(pick(mulberry32(L.seed), [0x3a2414, 0x2a4a6a, 0x3a5a2a, 0x1a1210])), 0, 0.1], H);
    B.add(new THREE.BoxGeometry(0.03, 0.007, 0.01), M4(sx * 0.037, 1.68, 0.095, 1, 1, 1, 0, 0, sx * -0.12), () => [hairC, 1, 0.9], H);
    B.add(new THREE.SphereGeometry(0.022, 8, 6), M4(sx * 0.094, 1.633, 0.0, 0.45, 1, 0.75), () => S(skin.clone().multiplyScalar(0.95)), H);
  }
  B.add(new THREE.BoxGeometry(0.034, 0.007, 0.01), M4(0, 1.586, 0.094), () => [col(0x9a4a44), 0, 0.4], H);
  if (L.glasses) { for (const sx of [-1, 1]) B.add(new THREE.TorusGeometry(0.017, 0.003, 4, 12), M4(sx * 0.036, 1.655, 0.104), () => [col(0x111111), 0, 0.2], H); B.add(new THREE.BoxGeometry(0.2, 0.004, 0.004), M4(0, 1.66, 0.1), () => [col(0x111111), 0, 0.2], H); }
  // hair
  const hc = () => [hairC, 1, 0.75];
  const cap = (rad, thetaLen, sy = 1.08, yy = 1.645, zz = 0.0) => B.add(new THREE.SphereGeometry(rad, 18, 10, 0, Math.PI * 2, 0, thetaLen), M4(0, yy, zz, 0.93, sy, 1.02, -0.25), hc, H);
  switch (L.hairStyle) {
    case 'short': cap(0.109, 1.35); break;
    case 'buzz': cap(0.106, 1.25); break;
    case 'curly': cap(0.112, 1.4); for (let k = 0; k < 14; k++) { const a = k / 14 * 6.28; B.add(new THREE.SphereGeometry(0.03, 6, 4), M4(Math.cos(a) * 0.08, 1.7 + Math.sin(k * 2.1) * 0.02, Math.sin(a) * 0.08 - 0.01), hc, H); } break;
    case 'long': cap(0.111, 1.5); B.add(new THREE.CapsuleGeometry(0.075, 0.16, 4, 10), M4(0, 1.53, -0.055, 1.35, 1, 0.55), hc, (x, y) => [[BI.head, smoothstep(1.4, 1.55, y)], [BI.chest, 1 - smoothstep(1.4, 1.55, y)]]); break;
    case 'ponytail': cap(0.11, 1.45); B.add(new THREE.CapsuleGeometry(0.03, 0.16, 4, 8), M4(0, 1.6, -0.12, 1, 1, 1, 0.35), hc, H); break;
    case 'bun': cap(0.11, 1.45); B.add(new THREE.SphereGeometry(0.05, 10, 8), M4(0, 1.71, -0.08), hc, H); break;
    case 'scarf': {
      const sc = () => [col(L.scarfCol), 1, 0.9];
      B.add(new THREE.SphereGeometry(0.122, 18, 12, Math.PI * 0.62, Math.PI * 1.76, 0, Math.PI * 0.72), M4(0, 1.64, -0.005, 0.95, 1.08, 1.05), sc, H);
      B.add(new THREE.SphereGeometry(0.122, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.38), M4(0, 1.64, -0.005, 0.95, 1.08, 1.05), sc, H);
      B.add(new THREE.CylinderGeometry(0.075, 0.16, 0.2, 16, 1, true), M4(0, 1.47, -0.005, 1, 1, 0.8), sc, (x, y) => [[BI.head, smoothstep(1.42, 1.56, y)], [BI.chest, 1 - smoothstep(1.42, 1.56, y)]]);
      break;
    }
    default: break;
  }
  if (L.hat === 'cap') { const cc = () => [col(L.capCol || 0x2a62c8), 1, 0.8]; B.add(new THREE.SphereGeometry(0.113, 16, 8, 0, 6.29, 0, 1.45), M4(0, 1.655, 0, 0.95, 1, 1.03), cc, H); B.add(new THREE.CylinderGeometry(0.09, 0.09, 0.008, 14, 1, false, -1.2, 2.4), M4(0, 1.672, 0.07, 1, 1, 0.9), cc, H); }
  if (L.hat === 'beanie') B.add(new THREE.SphereGeometry(0.116, 16, 8, 0, 6.29, 0, 1.5), M4(0, 1.648, -0.004, 0.95, 1.12, 1.03), () => [col(L.capCol), 1, 0.95], H);
  if (L.hat === 'bucket') { const bc = () => [col(0xb8a878), 1, 0.9]; B.add(new THREE.SphereGeometry(0.115, 16, 8, 0, 6.29, 0, 1.5), M4(0, 1.65, 0, 0.95, 1.1, 1.03), bc, H); B.add(new THREE.CylinderGeometry(0.15, 0.16, 0.035, 18, 1, true), M4(0, 1.665, 0), bc, H); }
  // ---- arms ----
  for (const [s, sx] of [['L', 1], ['R', -1]]) {
    const X = 0.185 * sx;
    const sleeveTo = L.sleeves === 'long' ? 0.9 : L.sleeves === 'short' ? 1.25 : 9;
    const armCol = (x, y) => (L.top && y > sleeveTo && L.outfit !== 'swim' ? CL(jacket || (L.coat ? col(L.shirt).multiplyScalar(0.9) : shirt)) : S(skin));
    B.add(new THREE.SphereGeometry(0.058 * gi, 10, 8), M4(X * 0.95, 1.4, 0, 1, 0.9, 0.95), armCol, () => [[BI['ua' + s], 0.6], [BI['sh' + s], 0.4]]);
    const ua = new THREE.CylinderGeometry(0.05 * gi, 0.041, 0.3, 12, 14); B.add(ua, M4(X, 1.265, 0), armCol, limbW('ua' + s, 'sh' + s, 'la' + s, 1.4, 1.13, 0.05));
    B.add(new THREE.SphereGeometry(0.042, 10, 8), M4(X, 1.125, 0), armCol, () => [[BI['ua' + s], 0.5], [BI['la' + s], 0.5]]);
    const la = new THREE.CylinderGeometry(0.041, 0.031, 0.25, 12, 12); B.add(la, M4(X, 1.0, 0), armCol, limbW('la' + s, 'ua' + s, 'ha' + s, 1.125, 0.885, 0.04));
    // hand: palm thin in x
    B.add(new THREE.SphereGeometry(0.032, 10, 8), M4(X, 0.885, 0, 0.8, 0.8, 0.9), () => S(skin), () => [[BI['la' + s], 0.4], [BI['ha' + s], 0.6]]);
    B.add(new THREE.BoxGeometry(0.03, 0.085, 0.078), M4(X, 0.84, 0.002), () => S(skin), one('ha' + s));
    for (let k = 0; k < 4; k++) {
      const z = -0.027 + k * 0.018; const len = [0.062, 0.075, 0.072, 0.058][k];
      B.add(new THREE.CapsuleGeometry(0.0085, len, 2, 6), M4(X, 0.797 - len / 2, z), () => S(skin), one('fi' + s));
    }
    B.add(new THREE.CapsuleGeometry(0.01, 0.05, 2, 6), M4(X - sx * 0.006, 0.83, 0.045, 1, 1, 1, 0.5, 0, 0), () => S(skin), one('th' + s));
    // ---- legs ----
    const LX = 0.092 * sx;
    const legTo = L.legs === 'long' ? 0.12 : 0.62;
    const legCol = (x, y) => (y > legTo ? CL(pants) : S(skin));
    B.add(new THREE.CylinderGeometry(0.082 * gi, 0.058, 0.42, 12, 18), M4(LX, 0.715, 0), legCol, limbW('ul' + s, 'hips', 'll' + s, 0.94, 0.505, 0.06));
    B.add(new THREE.SphereGeometry(0.058, 10, 8), M4(LX, 0.505, 0.004), legCol, () => [[BI['ul' + s], 0.5], [BI['ll' + s], 0.5]]);
    const shin = new THREE.CylinderGeometry(0.058, 0.04, 0.42, 12, 16); B.add(shin, M4(LX, 0.295, 0.004), legCol, limbW('ll' + s, 'ul' + s, 'ft' + s, 0.505, 0.088, 0.05));
    if (L.shoes) {
      const sc = () => [shoes, 1, 0.6];
      const footW = (x, y, z) => (z > 0.1 ? [[BI['to' + s], smoothstep(0.1, 0.14, z)], [BI['ft' + s], 1 - smoothstep(0.1, 0.14, z)]] : y > 0.1 ? [[BI['ll' + s], 0.35], [BI['ft' + s], 0.65]] : [[BI['ft' + s], 1]]);
      B.add(new THREE.SphereGeometry(0.047, 12, 8), M4(LX, 0.085, -0.012, 1, 1.1, 1.1), sc, footW);
      B.add(new THREE.CapsuleGeometry(0.046, 0.17, 4, 12), M4(LX, 0.045, 0.06, 1.0, 1, 0.82, Math.PI / 2), sc, footW);
      B.add(new THREE.CapsuleGeometry(0.05, 0.18, 3, 12), M4(LX, 0.016, 0.06, 1.02, 1, 0.3, Math.PI / 2), () => [col(L.shoes === 0xf0f0f0 ? 0xd8d8d8 : 0x262626), 1, 0.9], footW);
    } else {
      B.add(new THREE.SphereGeometry(0.04, 10, 8), M4(LX, 0.07, -0.01), () => S(skin), () => [[BI['ll' + s], 0.4], [BI['ft' + s], 0.6]]);
      B.add(new THREE.CapsuleGeometry(0.038, 0.14, 3, 8), M4(LX, 0.035, 0.05, 1.1, 0.8, 1, Math.PI / 2), () => S(skin), (x, y, z) => [[BI[z > 0.12 ? 'to' + s : 'ft' + s], 1]]);
    }
  }
  if (L.backpack) B.add(new THREE.BoxGeometry(0.26, 0.36, 0.14), M4(0, 1.22, -0.17), () => [col(0xc04020), 1, 0.8], () => [[BI.chest, 1]]);
  const g = B.build();
  if (geoCache.size > 60) geoCache.delete(geoCache.keys().next().value);
  geoCache.set(key, g);
  return g;
}

// ---------------- material ----------------
let sharedMat = null;
export function humanMaterial(own = false) {
  if (!own && sharedMat) return sharedMat;
  const wet = { uWetH: { value: -1 }, uWetK: { value: 0 }, uRainWet: { value: 0 } };
  const m = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }), 'human', {
    uniforms: wet,
    vHead: 'attribute vec2 aMat; varying vec2 vMat; varying vec3 vBP;\n',
    vMain: 'vMat = aMat; vBP = position;',
    fHead: 'uniform float uWetH; uniform float uWetK; uniform float uRainWet; varying vec2 vMat; varying vec3 vBP;\n',
    fColor: `
      float wl = uWetH + (texture2D(uNoise, vBP.xz * 4.0 + vBP.y * 0.5).r - 0.5) * 0.06;
      float wet = max(smoothstep(wl + 0.012, wl - 0.012, vBP.y) * uWetK, uRainWet);
      float fab = vMat.x * (0.9 + 0.2 * texture2D(uNoise, vBP.xy * 31.0 + vBP.zz * 17.0).r);
      diffuseColor.rgb *= mix(1.0, fab, vMat.x);
      diffuseColor.rgb *= mix(1.0, mix(0.9, 0.52, vMat.x), wet);
    `,
    fRough: 'roughnessFactor = mix(vMat.y, mix(0.25, 0.3, vMat.x), wet);',
  });
  m.userData.wet = wet;
  if (!own) sharedMat = m;
  return m;
}

// ---------------- poses ----------------
// pose buffer: eulers (ZXY) per bone + hip offset + root rotation/offset
class Pose {
  constructor() { this.e = new Float32Array(NB * 3); this.hip = new Float32Array(3); this.root = new Float32Array(6); }
  zero() { this.e.fill(0); this.hip.fill(0); this.root.fill(0); return this; }
  set(b, x, y = 0, z = 0) { const i = BI[b] * 3; this.e[i] = x; this.e[i + 1] = y; this.e[i + 2] = z; }
  add(b, x, y = 0, z = 0) { const i = BI[b] * 3; this.e[i] += x; this.e[i + 1] += y; this.e[i + 2] += z; }
  mixIn(p, w) { for (let i = 0; i < this.e.length; i++) this.e[i] += p.e[i] * w; for (let i = 0; i < 3; i++) this.hip[i] += p.hip[i] * w; for (let i = 0; i < 6; i++) this.root[i] += p.root[i] * w; }
}
const sin = Math.sin, cos = Math.cos, PI = Math.PI;
const POSES = {
  ground(o, h, t) {
    const v = h.speed; const wk = smoothstep(0.05, 1.1, v); const rk = smoothstep(2.4, 4.6, v); const p = h.phase;
    const A = lerp(0.42, 0.78, rk) * wk, K0 = lerp(0.06, 0.22, rk) * wk, KA = lerp(0.62, 1.45, rk) * wk;
    const s = sin(p), c = cos(p);
    // breathing idle
    const br = sin(t * 1.6 + h.seedF * 6) * (1 - wk);
    o.set('spine', 0.02 * br + lerp(0.02, 0.2, rk) * wk, 0.1 * s * wk * (1 - rk * 0.4), 0);
    o.set('chest', 0.015 * br + 0.04 * rk, -0.2 * s * wk, 0);
    o.set('neck', -lerp(0.02, 0.15, rk) * wk, 0.06 * s * wk, 0);
    o.set('head', -0.04 * rk + h.lookP, h.lookY, 0);
    o.hip[1] = -lerp(0.025, 0.06, rk) * wk * (1 - cos(2 * p)) * 0.5 + lerp(0, 0.03, rk) * wk * Math.max(0, -cos(2 * p));
    o.hip[0] = 0.02 * sin(t * 0.7 + h.seedF * 3) * (1 - wk);
    o.set('hips', 0, 0.12 * s * wk, 0.035 * c * wk + 0.02 * sin(t * 0.7 + h.seedF * 3) * (1 - wk));
    for (const [sd, sg] of [['L', 1], ['R', -1]]) {
      const ls = s * sg, lc = c * sg; // phase per leg (R is opposite)
      const swing = Math.max(0, sg > 0 ? c : -c);
      o.set('ul' + sd, -A * ls - 0.04 * rk, 0, sg * 0.02);
      o.set('ll' + sd, K0 + KA * Math.pow(swing, 1.3) + 0.05 * (1 - wk), 0, 0);
      o.set('ft' + sd, -0.12 * ls * wk + (swing > 0.6 ? -0.15 : 0.05) * wk, 0, 0);
      const armA = lerp(0.32, 0.75, rk) * wk;
      o.set('ua' + sd, armA * ls + 0.03, 0, sg * (0.07 + 0.03 * rk));
      o.set('la' + sd, -(lerp(0.18, 1.35, rk) * wk + 0.12 + 0.2 * Math.max(0, -ls) * wk), 0, 0);
      o.set('ha' + sd, 0, 0, 0);
      o.set('fi' + sd, 0, 0, -sg * lerp(0.25, 0.8, rk));
      o.set('th' + sd, 0, 0, -sg * 0.2);
    }
    if (h.landT > 0) { const k = sin(Math.min(1, h.landT / 0.3) * PI) * h.landK; o.hip[1] -= 0.18 * k; for (const sd of ['L', 'R']) { o.add('ul' + sd, -0.6 * k); o.add('ll' + sd, 1.1 * k); o.add('ft' + sd, -0.5 * k); } o.add('spine', 0.3 * k); }
  },
  air(o, h, t) {
    const up = smoothstep(-2, 2, h.vy);
    const fl = sin(t * 9) * (1 - up);
    o.set('spine', lerp(0.05, 0.15, up)); o.set('chest', 0.05);
    o.set('ulL', lerp(-0.4, -0.9, up), 0, 0.08); o.set('ulR', lerp(-0.1, -0.35, up), 0, -0.08);
    o.set('llL', lerp(0.5, 1.4, up)); o.set('llR', lerp(0.35, 0.9, up));
    o.set('ftL', -0.2); o.set('ftR', -0.1);
    o.set('uaL', lerp(-0.4, -1.4, up) + fl * 0.3, 0, lerp(1.0, 0.35, up)); o.set('uaR', lerp(-0.4, -1.2, up) - fl * 0.3, 0, -lerp(1.0, 0.35, up));
    o.set('laL', -0.5); o.set('laR', -0.5);
    o.set('head', -0.1);
  },
  swim(o, h, t) {
    const p = h.swimPhase; const mv = smoothstep(0.1, 0.8, h.speed);
    // crawl when moving (body horizontal), tread water when idle
    o.root[0] = lerp(0, 1.32, mv); o.root[4] = lerp(0, 1.0, mv); o.root[5] = lerp(0, -0.55, mv);
    o.set('neck', -0.6 * mv, 0.35 * mv * Math.max(0, sin(p)) ** 4, 0); o.set('head', -0.3 * mv);
    o.set('hips', 0, 0.25 * sin(p) * mv, 0.1 * sin(p) * mv);
    for (const [sd, sg, ph] of [['L', 1, 0], ['R', -1, PI]]) {
      const a = p + ph;
      // crawl: continuous windmill; tread: sculling
      const crawlX = -((a % (2 * PI)) + 2 * PI) % (2 * PI);
      const treadX = -0.4 + 0.25 * sin(t * 2.5 + ph);
      o.set('ua' + sd, lerp(treadX, crawlX - 0.4, mv), 0, sg * lerp(0.95 + 0.25 * sin(t * 2.5 + ph), 0.15, mv));
      o.set('la' + sd, -lerp(0.9 + 0.2 * sin(t * 2.5 + ph + 1), 0.3 + 0.6 * Math.max(0, sin(a)), mv), 0, 0);
      o.set('ha' + sd, 0, sg * lerp(0.6 * sin(t * 2.5 + ph), 0, mv), 0);
      o.set('fi' + sd, 0, 0, -sg * 0.15);
      o.set('ul' + sd, lerp(-0.55 + 0.35 * sin(t * 3 + ph), 0.3 * sin(p * 3 + ph), mv), 0, sg * lerp(0.25, 0.03, mv));
      o.set('ll' + sd, lerp(1.1 + 0.4 * sin(t * 3 + ph + 1), 0.25 + 0.2 * sin(p * 3 + ph + 1), mv));
      o.set('ft' + sd, lerp(0.3, 0.7, mv));
    }
  },
  sit(o, h, t) { // bench / car passenger / driver base
    const rec = h.sitRecline ?? 0.12;
    o.hip[1] = -0.47; o.hip[2] = 0.0;
    o.set('hips', 0); o.set('spine', -rec); o.set('chest', 0.02); o.set('neck', rec * 0.6); o.set('head', h.lookP, h.lookY, 0);
    for (const [sd, sg] of [['L', 1], ['R', -1]]) {
      o.set('ul' + sd, -1.5, 0, sg * 0.06); o.set('ll' + sd, 1.45); o.set('ft' + sd, 0.05);
      o.set('ua' + sd, -0.4, 0, sg * 0.12); o.set('la' + sd, -0.95); o.set('ha' + sd, 0, sg * 0.2, 0); o.set('fi' + sd, 0, 0, -sg * 0.5);
    }
  },
  ride(o, h, t) { // motorbike
    o.hip[1] = -0.3; o.hip[2] = -0.02;
    o.set('spine', 0.35); o.set('chest', 0.1); o.set('neck', -0.35); o.set('head', -0.05 + h.lookP, h.lookY, 0);
    for (const [sd, sg] of [['L', 1], ['R', -1]]) { o.set('ul' + sd, -1.05, 0, sg * 0.28); o.set('ll' + sd, 1.65); o.set('ft' + sd, 0.25); o.set('ua' + sd, -0.9, 0, sg * 0.25); o.set('la' + sd, -0.4); o.set('fi' + sd, 0, 0, -sg * 1.3); }
  },
  lie(o, h, t) { o.root[0] = -PI / 2; o.root[4] = 0.13; o.root[5] = -0.95; o.set('head', 0.15 + 0.05 * sin(t * 0.3)); for (const [sd, sg] of [['L', 1], ['R', -1]]) { o.set('ua' + sd, -0.2, 0, sg * 0.35); o.set('la' + sd, -0.2); o.set('ul' + sd, 0, 0, sg * 0.08); o.set('ll' + sd, sd === 'L' ? 0.6 + 0.1 * sin(t * 0.5) : 0.05); o.set('ul' + sd, sd === 'L' ? -0.5 : 0, 0, sg * 0.08); o.set('ft' + sd, 0.6); } o.set('spine', -0.02 * sin(t * 1.4)); },
  climb(o, h, t) {
    const p = h.phase; const mv = smoothstep(0.05, 0.5, h.speed);
    o.set('spine', 0.25); o.set('neck', -0.5); o.set('head', -0.2);
    for (const [sd, sg, ph] of [['L', 1, 0], ['R', -1, PI]]) {
      const s = sin(p + ph) * mv;
      o.set('ua' + sd, -2.5 + 0.45 * s, 0, sg * 0.35); o.set('la' + sd, -0.6 - 0.4 * Math.max(0, -s)); o.set('fi' + sd, 0, 0, -sg * 1.1);
      o.set('ul' + sd, -0.9 - 0.45 * s, 0, sg * 0.18); o.set('ll' + sd, 1.2 + 0.5 * s); o.set('ft' + sd, -0.3);
    }
    o.hip[2] = -0.12;
  },
  kneel(o, h, t) { // digging in sand / building
    const k = sin(t * 3 + h.seedF * 5);
    o.hip[1] = -0.5; o.set('spine', 0.5); o.set('chest', 0.2); o.set('neck', -0.3); o.set('head', -0.2);
    for (const [sd, sg] of [['L', 1], ['R', -1]]) { o.set('ul' + sd, -0.2, 0, sg * 0.12); o.set('ll' + sd, 1.75); o.set('ft' + sd, 0.6); o.set('ua' + sd, -0.9 - 0.35 * k * sg, 0, sg * 0.15); o.set('la' + sd, -0.4 + 0.2 * k); o.set('fi' + sd, 0, 0, -sg * 0.6); }
  },
  fish(o, h, t) { POSES.ground(o, h, t); o.set('uaR', -0.9 + 0.08 * sin(t * 0.8), 0, -0.1); o.set('laR', -0.6); o.set('uaL', -0.7, 0, 0.2); o.set('laL', -0.9); o.set('fiR', 0, 0, 1.3); o.set('fiL', 0, 0, -1.3); },
  wave(o, h, t) { POSES.ground(o, h, t); o.set('uaR', -0.2, 0, -2.6); o.set('laR', -0.3, 0, -0.3 + 0.45 * sin(t * 8)); o.set('head', -0.05, -0.2, 0.05); },
  dance(o, h, t) {
    const b = t * 2 * PI * 1.05 + h.seedF * 3; o.hip[1] = -0.04 * Math.abs(sin(b)); o.set('hips', 0, 0.25 * sin(b / 2), 0.08 * sin(b));
    o.set('chest', 0.05, -0.2 * sin(b / 2), -0.1 * sin(b)); o.set('head', 0.1 * sin(b), 0.2 * sin(b / 2));
    for (const [sd, sg] of [['L', 1], ['R', -1]]) { o.set('ua' + sd, -1.2 + 0.6 * sin(b + (sg > 0 ? 0 : PI)), 0, sg * (0.6 + 0.3 * sin(b))); o.set('la' + sd, -1.2); o.set('ul' + sd, -0.15 - 0.2 * Math.max(0, sin(b + (sg > 0 ? 0 : PI))), 0, sg * 0.1); o.set('ll' + sd, 0.25 + 0.3 * Math.max(0, sin(b + (sg > 0 ? 0 : PI)))); }
  },
  talk(o, h, t) { POSES.ground(o, h, t); const g = sin(t * 2.3 + h.seedF * 9); o.set('uaR', -0.5 + 0.2 * g, 0, -0.2); o.set('laR', -1.2 + 0.3 * g); o.set('haR', 0.2 * g, 0.4, 0); o.set('head', 0.05 * sin(t * 3), 0.15 * sin(t * 0.9), 0); },
  play(o, h, t) { const ph = t * 4 + h.seedF * 6; o.hip[1] = -0.12 + 0.06 * Math.abs(sin(ph)); o.set('spine', 0.25); for (const [sd, sg] of [['L', 1], ['R', -1]]) { o.set('ul' + sd, -0.55, 0, sg * 0.2); o.set('ll' + sd, 0.9); o.set('ua' + sd, -1.0 - 0.8 * Math.max(0, sin(ph * 0.5)), 0, sg * 0.2); o.set('la' + sd, -0.3); } },
  skate(o, h, t) { const ph = t * 1.6 + h.seedF * 4; o.hip[1] = -0.08; o.set('spine', 0.35); o.set('hips', 0, 0.2 * sin(ph), 0); for (const [sd, sg] of [['L', 1], ['R', -1]]) { const k = Math.max(0, sin(ph + (sg > 0 ? 0 : PI))); o.set('ul' + sd, -0.35 + 0.2 * k, 0, sg * (0.05 + 0.4 * k)); o.set('ll' + sd, 0.5 - 0.3 * k); o.set('ua' + sd, 0.4 * sin(ph + (sg > 0 ? PI : 0)), 0, sg * 0.3); o.set('la' + sd, -0.3); } },
  guitar(o, h, t) { POSES.sit(o, h, t); o.set('uaR', -0.6, 0, -0.25); o.set('laR', -1.2 + 0.18 * sin(t * 12)); o.set('uaL', -0.9, 0, 0.5); o.set('laL', -1.6); o.set('head', -0.25, 0.3, 0); },
  fallen(o, h, t) { o.root[0] = -PI / 2 + 0.05; o.root[4] = 0.12; o.root[5] = -0.9; for (const [sd, sg] of [['L', 1], ['R', -1]]) { o.set('ua' + sd, -0.3, 0, sg * 1.2); o.set('la' + sd, -0.5); o.set('ul' + sd, -0.2, 0, sg * 0.25); o.set('ll' + sd, 0.4); } o.set('head', 0.1, 0.5, 0); },
  stand(o, h, t) { POSES.ground(o, h, t); },
};
POSES.passenger = POSES.sit; POSES.drive = POSES.sit;

// ---------------- the Human ----------------
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const tmpPose = new Pose(), outPose = new Pose();

export class Human {
  constructor(look, opts = {}) {
    this.look = look;
    this.group = new THREE.Group();
    this.bones = {}; const list = [];
    for (const n of BONES) {
      const b = new THREE.Bone(); b.name = n; this.bones[n] = b; list.push(b);
      const p = BIND[n], pp = PARENT[n] ? BIND[PARENT[n]] : [0, 0, 0];
      b.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
      if (PARENT[n]) this.bones[PARENT[n]].add(b);
    }
    this.bindPos = list.map((b) => b.position.clone());
    this.skeleton = new THREE.Skeleton(list);
    this.mat = opts.ownMaterial ? humanMaterial(true) : humanMaterial(false);
    const geo = buildHumanGeometry(look);
    this.mesh = new THREE.SkinnedMesh(geo, this.mat);
    this.mesh.add(this.bones.root); this.mesh.bind(this.skeleton);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.2);
    this.group.add(this.mesh);
    this.group.scale.setScalar(look.height);
    // anim state
    this.state = 'ground'; this.w = { ground: 1 }; this.speed = 0; this.phase = 0; this.swimPhase = 0; this.vy = 0; this.landT = 0; this.landK = 0;
    this.lookY = 0; this.lookP = 0; this.seedF = (look.seed % 1000) / 1000; this.ik = {}; this.sitRecline = 0.12;
    this.wetH = -1; this.wetK = 0; this.dripT = 0; this.stepCb = null; this.lastStep = 0; this.fp = false;
    this.props = {};
  }
  setState(s) { this.state = s; if (!(s in this.w)) this.w[s] = 0; }
  attach(boneName, obj, key) { if (this.props[key]) this.detach(key); this.bones[boneName].add(obj); this.props[key] = obj; return obj; }
  detach(key) { const o = this.props[key]; if (o) { o.parent && o.parent.remove(o); delete this.props[key]; } }
  setFirstPerson(on) { this.fp = on; this.bones.head.scale.setScalar(on ? 0.001 : 1); }
  // wetness: depth of water relative to feet (metres, body space); sets wet line
  soak(depthBody) { if (depthBody > 0.02) { const hh = Math.min(2, depthBody / this.look.height); if (hh > this.wetH - 0.02 || this.wetK < 0.2) { this.wetH = Math.max(this.wetK > 0.05 ? this.wetH : -1, hh); } this.wetK = 1; } }
  updateWet(dt, rain) {
    if (this.wetK > 0) { this.wetK = Math.max(0, this.wetK - dt / 75); if (this.wetK === 0) this.wetH = -1; }
    const u = this.mat.userData.wet; if (!u) return;
    u.uWetH.value = this.wetH; u.uWetK.value = smoothstep(0, 0.35, this.wetK); u.uRainWet.value = rain;
  }

  update(dt, t) {
    // advance blend weights
    for (const k in this.w) { const tgt = k === this.state ? 1 : 0; this.w[k] += (tgt - this.w[k]) * Math.min(1, dt * (k === 'drive' || this.state === 'drive' ? 14 : 9)); if (this.w[k] < 0.001 && k !== this.state) delete this.w[k]; }
    if (this.landT > 0) this.landT -= dt;
    // phase
    if (this.state === 'ground' || this.state === 'climb') {
      const stride = lerp(1.35, 2.5, smoothstep(2.4, 4.6, this.speed));
      const prev = this.phase; this.phase += (this.speed / stride) * 2 * PI * dt;
      if (Math.floor(prev / PI) !== Math.floor(this.phase / PI) && this.speed > 0.3 && this.stepCb) this.stepCb(Math.floor(this.phase / PI) % 2 ? 'R' : 'L', this.speed);
    }
    if (this.state === 'swim') this.swimPhase += dt * (1.2 + this.speed * 1.4);
    // compose pose
    outPose.zero(); let tot = 0;
    for (const k in this.w) { const w = this.w[k]; if (w <= 0) continue; tmpPose.zero(); (POSES[k] || POSES.ground)(tmpPose, this, t); outPose.mixIn(tmpPose, w); tot += w; }
    if (tot > 0 && Math.abs(tot - 1) > 1e-3) { const inv = 1 / tot; outPose.e.forEach((v, i) => (outPose.e[i] = v * inv)); for (let i = 0; i < 3; i++) outPose.hip[i] *= inv; for (let i = 0; i < 6; i++) outPose.root[i] *= inv; }
    this.applyPose(outPose);
    this.group.updateMatrixWorld(true);
    this.applyIK();
    if (this.wetK > 0.3 && G.particles && this.mesh.visible) { this.dripT -= dt; if (this.dripT < 0) { this.dripT = 0.12; const p = this.group.position; const hh = this.wetH * this.look.height; G.particles.emit('drip', p.x + (Math.random() - 0.5) * 0.3, p.y + Math.random() * Math.min(hh, 1.5), p.z + (Math.random() - 0.5) * 0.3, 0, -0.5, 0, 1, 0.1); } }
  }
  applyPose(p) {
    const b = this.bones;
    for (let i = 0; i < NB; i++) {
      const bone = this.skeleton.bones[i];
      if (i === 0) continue;
      _e.set(p.e[i * 3], p.e[i * 3 + 1], p.e[i * 3 + 2], 'ZXY'); bone.quaternion.setFromEuler(_e);
    }
    b.hips.position.set(this.bindPos[1].x + p.hip[0], this.bindPos[1].y + p.hip[1], this.bindPos[1].z + p.hip[2]);
    _e.set(p.root[0], p.root[1], p.root[2], 'YXZ'); b.root.quaternion.setFromEuler(_e);
    b.root.position.set(p.root[3], p.root[4], p.root[5]);
  }
  // ---- IK ----
  applyIK() {
    const k = this.ik;
    if (k.handL) this.solveArm('L', k.handL);
    if (k.handR) this.solveArm('R', k.handR);
    if (k.footL) this.solveLeg('L', k.footL);
    if (k.footR) this.solveLeg('R', k.footR);
    if (k.lookAt) this.solveLook(k.lookAt);
  }
  solveLook(target) {
    const hb = this.bones.head; hb.getWorldPosition(_v1); const d = _v2.copy(target).sub(_v1);
    this.group.getWorldQuaternion(_q); d.applyQuaternion(_q.invert());
    const yaw = clamp(Math.atan2(d.x, d.z), -1.1, 1.1), pitch = clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.6, 0.6);
    this.lookY += (yaw - this.lookY) * 0.1; this.lookP += (pitch - this.lookP) * 0.1;
  }
  // two-bone IK in world space. target {pos, pole, fing (finger dir), palm (palm normal), curl}
  solveChain(A, Bn, C, T, pole, legMode) {
    A.getWorldPosition(_v1); Bn.getWorldPosition(_v2); C.getWorldPosition(_v3);
    const L1 = _v1.distanceTo(_v2), L2 = _v2.distanceTo(_v3);
    const dir = _v4.copy(T).sub(_v1); let d = dir.length(); dir.divideScalar(d || 1);
    d = clamp(d, Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-3);
    const a = (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d); const hgt = Math.sqrt(Math.max(0, L1 * L1 - a * a * L1 * L1));
    const pp = _v5.copy(pole).addScaledVector(dir, -pole.dot(dir)); if (pp.lengthSq() < 1e-8) pp.set(0, 0, 1); pp.normalize();
    const E = new THREE.Vector3().copy(_v1).addScaledVector(dir, a * L1).addScaledVector(pp, hgt);
    const Tc = new THREE.Vector3().copy(_v1).addScaledVector(dir, d);
    // upper bone world basis: y = -(E-S), z = toward bend side
    const d1 = _y.copy(E).sub(_v1).normalize();
    const perp = _z.copy(Tc).sub(_v1); perp.addScaledVector(d1, -perp.dot(d1)); if (perp.lengthSq() < 1e-8) perp.copy(pp).negate(); perp.normalize();
    if (legMode) perp.negate();
    const y1 = d1.clone().negate(); const z1 = perp.clone(); const x1 = new THREE.Vector3().crossVectors(y1, z1);
    const qA = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(x1, y1, z1));
    const d2 = new THREE.Vector3().copy(Tc).sub(E).normalize();
    const z2 = z1.clone().addScaledVector(d2, -z1.dot(d2)); if (z2.lengthSq() < 1e-8) z2.copy(z1); z2.normalize();
    // forearm continues twist; bend axis orientation
    const y2 = d2.clone().negate(); const zz = legMode ? z2 : z2; const x2 = new THREE.Vector3().crossVectors(y2, zz);
    const qB = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(x2, y2, zz));
    this.setWorldQ(A, qA); this.setWorldQ(Bn, qB, qA);
    return qB;
  }
  setWorldQ(bone, qWorld, parentWorld) {
    if (parentWorld) _q2.copy(parentWorld); else bone.parent.getWorldQuaternion(_q2);
    bone.quaternion.copy(_q2.invert().multiply(qWorld));
    bone.updateMatrixWorld(true);
  }
  solveArm(s, k) {
    const b = this.bones; const qB = this.solveChain(b['ua' + s], b['la' + s], b['ha' + s], k.pos, k.pole, false);
    if (k.fing) {
      const y = k.fing.clone().negate().normalize(); const pn = k.palm.clone(); pn.addScaledVector(y, -pn.dot(y)).normalize();
      const x = s === 'L' ? pn.clone().negate() : pn.clone(); const z = new THREE.Vector3().crossVectors(x, y);
      this.setWorldQ(b['ha' + s], new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(x, y, z)), qB);
    }
    if (k.curl !== undefined) { const sg = s === 'L' ? 1 : -1; b['fi' + s].quaternion.setFromEuler(_e.set(0, 0, -sg * k.curl, 'ZXY')); b['th' + s].quaternion.setFromEuler(_e.set(-k.curl * 0.4, 0, -sg * k.curl * 0.6, 'ZXY')); b['ha' + s].updateMatrixWorld(true); }
  }
  solveLeg(s, k) {
    const b = this.bones; const qB = this.solveChain(b['ul' + s], b['ll' + s], b['ft' + s], k.pos, k.pole, true);
    if (k.fwd) { const z = k.fwd.clone().normalize(); const y = k.up.clone(); y.addScaledVector(z, -y.dot(z)).normalize(); const x = new THREE.Vector3().crossVectors(y, z); this.setWorldQ(b['ft' + s], new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(x, y, z)), qB); }
  }
  headWorld(out = new THREE.Vector3()) { this.bones.head.updateWorldMatrix(true, false); return out.setFromMatrixPosition(this.bones.head.matrixWorld); }
  boneWorld(name, out = new THREE.Vector3()) { return out.setFromMatrixPosition(this.bones[name].matrixWorld); }
  dispose() { if (this.mat !== sharedMat) this.mat.dispose(); this.skeleton.dispose(); }
}

// accessory props attached to bones
export function makeProp(kind) {
  const g = new THREE.Group(); const m = (c, r = 0.6, mt = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: mt });
  switch (kind) {
    case 'helmet': { const h = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 12, 0, 6.29, 0, 1.75), m(0xd02020, 0.25, 0.2)); h.position.set(0, 0.11, -0.005); h.scale.set(0.95, 1.05, 1.08); const v = new THREE.Mesh(new THREE.SphereGeometry(0.137, 16, 8, -1.0, 2.0, 1.0, 0.75), new THREE.MeshStandardMaterial({ color: 0x101820, roughness: 0.05, metalness: 0.5, transparent: true, opacity: 0.7 })); v.position.copy(h.position); v.scale.copy(h.scale); g.add(h, v); break; }
    case 'climbHelmet': { const h = new THREE.Mesh(new THREE.SphereGeometry(0.122, 16, 10, 0, 6.29, 0, 1.4), m(0xf0b020, 0.4)); h.position.set(0, 0.115, -0.005); g.add(h); const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 10), new THREE.MeshBasicMaterial({ color: 0xfff4c0 })); lamp.rotation.x = Math.PI / 2; lamp.position.set(0, 0.17, 0.11); g.add(lamp); break; }
    case 'rope': { const r = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 6, 20), m(0xe04020, 0.9)); r.rotation.set(0.2, 0, 0.9); r.position.set(-0.05, 0.02, -0.02); g.add(r); break; }
    case 'harness': { const r = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.018, 6, 24), m(0x2a2a2a, 0.7)); r.rotation.x = Math.PI / 2; r.scale.set(1, 0.65, 1); g.add(r); for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.006, 4, 10), m(0xc0c0c8, 0.2, 1)); c.position.set(0.12 - k * 0.04, -0.03, 0.07); g.add(c); } break; }
    case 'rod': { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.012, 2.6, 6), m(0x2a2a2a, 0.4)); r.position.set(0, -0.2, 1.1); r.rotation.x = Math.PI / 2 - 0.6; g.add(r); break; }
    case 'guitar': { const b = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), m(0xa0602a, 0.4)); b.scale.set(1, 1.2, 0.35); const n = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.03), m(0x3a2a1a)); n.position.y = 0.42; g.add(b, n); g.rotation.z = 1.2; g.position.set(0, 0, 0.12); break; }
    case 'shovel': { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.35, 6), m(0xe04020)); const s = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.01), m(0x2060e0)); s.position.y = -0.2; g.add(h, s); g.position.y = -0.1; break; }
    case 'phone': { const p = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.13, 0.065), m(0x111111, 0.2, 0.5)); p.position.y = -0.06; g.add(p); break; }
    default: break;
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
