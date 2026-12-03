// Wildlife: procedural rigid-skinned animals (one draw call each) with gaits (walk/trot/gallop, hop, waddle, fly),
// behaviours (predators stare and roar, grazers graze and flee, herds, ducks swim) and calls.
import * as THREE from 'three';
import { G } from './ctx.js';
import { groundAt } from './physics.js';
import { heightAt } from './terrain.js';
import { clamp, damp, dampAngle, angleDiff, lerp, mulberry32 } from './noise.js';

const PI = Math.PI;
// ---------------- species ----------------
// L body length, BH body height, W width, H body centre height, lr leg radius, nl neck length, na neck angle (up), hl/hh/hw head
const S = {
  lion: { name: 'شیر', L: 1.75, BH: 0.72, W: 0.62, H: 0.95, lr: 0.09, nl: 0.32, na: 0.45, hl: 0.44, hh: 0.36, hw: 0.34, col: 0xc8964a, mane: 0x6a3a1a, ears: 'round', tail: 'tuft', beh: 'predator', walk: 1.3, run: 8.5, call: 'lion' },
  tiger: { name: 'ببر', L: 1.9, BH: 0.7, W: 0.56, H: 0.88, lr: 0.085, nl: 0.28, na: 0.35, hl: 0.42, hh: 0.34, hw: 0.34, col: 0xe07a20, pat: 'stripes', ears: 'round', tail: 'long', beh: 'predator', walk: 1.3, run: 9, call: 'tiger' },
  deer: { name: 'گوزن', L: 1.3, BH: 0.55, W: 0.42, H: 1.05, lr: 0.04, nl: 0.5, na: 0.95, hl: 0.36, hh: 0.2, hw: 0.17, col: 0x8a5a30, ears: 'long', horns: 'antlers', tail: 'short', beh: 'skittish', walk: 1.2, run: 10, call: 'deer' },
  rabbit: { name: 'خرگوش', L: 0.36, BH: 0.24, W: 0.2, H: 0.2, lr: 0.03, nl: 0.06, na: 0.6, hl: 0.15, hh: 0.12, hw: 0.11, col: 0x9a8a78, ears: 'bunny', tail: 'puff', beh: 'skittish', gait: 'hop', walk: 0.8, run: 7 },
  bear: { name: 'خرس', L: 1.7, BH: 0.95, W: 0.85, H: 0.95, lr: 0.13, nl: 0.2, na: 0.15, hl: 0.42, hh: 0.36, hw: 0.4, col: 0x4a3020, ears: 'round', tail: 'short', beh: 'predator', walk: 1.1, run: 7, call: 'bear' },
  polarbear: { name: 'خرس قطبی', L: 1.9, BH: 0.95, W: 0.85, H: 1.0, lr: 0.13, nl: 0.3, na: 0.2, hl: 0.44, hh: 0.34, hw: 0.36, col: 0xf0ece0, ears: 'round', tail: 'short', beh: 'predator', walk: 1.1, run: 6, call: 'polarbear' },
  wolf: { name: 'گرگ', L: 1.1, BH: 0.42, W: 0.34, H: 0.72, lr: 0.05, nl: 0.25, na: 0.5, hl: 0.36, hh: 0.2, hw: 0.2, col: 0x7a7a78, ears: 'pointy', tail: 'bushy', beh: 'predator', walk: 1.4, run: 9, call: 'wolf' },
  fox: { name: 'روباه', L: 0.7, BH: 0.28, W: 0.22, H: 0.38, lr: 0.03, nl: 0.16, na: 0.5, hl: 0.24, hh: 0.14, hw: 0.14, col: 0xd06a20, ears: 'pointy', tail: 'bushy', beh: 'skittish', walk: 1.2, run: 8, call: 'fox' },
  elephant: { name: 'فیل', L: 3.2, BH: 2.0, W: 1.7, H: 2.45, lr: 0.28, nl: 0.25, na: 0.1, hl: 1.0, hh: 1.0, hw: 0.95, col: 0x8a8a8a, ears: 'flap', trunk: true, tusks: true, tail: 'thin', beh: 'calm', walk: 1.2, run: 4, call: 'elephant' },
  zebra: { name: 'گورخر', L: 1.85, BH: 0.72, W: 0.55, H: 1.15, lr: 0.055, nl: 0.7, na: 0.85, hl: 0.56, hh: 0.24, hw: 0.2, col: 0xf4f4f0, pat: 'zebra', ears: 'pointy', maneS: 0x111111, tail: 'thin', beh: 'skittish', walk: 1.4, run: 11, call: 'zebra' },
  giraffe: { name: 'زرافه', L: 1.9, BH: 0.95, W: 0.7, H: 2.3, lr: 0.06, nl: 2.1, na: 1.12, hl: 0.55, hh: 0.24, hw: 0.2, col: 0xe8b060, pat: 'spots', ears: 'pointy', horns: 'ossicones', tail: 'tuft', beh: 'calm', walk: 1.2, run: 6, call: 'giraffe' },
  boar: { name: 'گراز', L: 1.15, BH: 0.6, W: 0.5, H: 0.55, lr: 0.06, nl: 0.1, na: 0, hl: 0.42, hh: 0.3, hw: 0.28, col: 0x4a3a2a, ears: 'pointy', tusks: true, tail: 'thin', beh: 'skittish', walk: 1.1, run: 7, call: 'boar' },
  squirrel: { name: 'سنجاب', L: 0.22, BH: 0.13, W: 0.12, H: 0.12, lr: 0.018, nl: 0.05, na: 0.7, hl: 0.09, hh: 0.08, hw: 0.08, col: 0xa0521e, ears: 'pointy', tail: 'squirrel', beh: 'skittish', gait: 'hop', walk: 1, run: 5 },
  goat: { name: 'بز', L: 1.0, BH: 0.5, W: 0.36, H: 0.75, lr: 0.045, nl: 0.35, na: 0.8, hl: 0.3, hh: 0.18, hw: 0.15, col: 0xe8e0d0, ears: 'long', horns: 'goat', tail: 'short', beh: 'calm', walk: 1, run: 6, call: 'goat' },
  cow: { name: 'گاو', L: 2.0, BH: 0.95, W: 0.8, H: 1.15, lr: 0.08, nl: 0.35, na: 0.3, hl: 0.5, hh: 0.3, hw: 0.3, col: 0xf2f2ee, pat: 'cow', ears: 'long', horns: 'cow', tail: 'tuft', beh: 'calm', walk: 0.9, run: 4, call: 'cow' },
  sheep: { name: 'گوسفند', L: 1.1, BH: 0.72, W: 0.68, H: 0.72, lr: 0.04, nl: 0.2, na: 0.5, hl: 0.3, hh: 0.18, hw: 0.16, col: 0xf0ece0, head: 0x2a2420, ears: 'long', tail: 'short', fluffy: true, beh: 'calm', walk: 0.9, run: 5, call: 'sheep' },
  camel: { name: 'شتر', L: 2.3, BH: 0.9, W: 0.7, H: 1.65, lr: 0.07, nl: 1.05, na: 0.55, hl: 0.5, hh: 0.24, hw: 0.22, col: 0xc8a060, ears: 'round', hump: true, tail: 'thin', beh: 'calm', walk: 1.1, run: 5, call: 'camel' },
  monkey: { name: 'میمون', L: 0.5, BH: 0.32, W: 0.3, H: 0.42, lr: 0.035, nl: 0.08, na: 0.6, hl: 0.18, hh: 0.17, hw: 0.17, col: 0x6a4a2a, face: 0xd8b090, ears: 'round', tail: 'monkey', beh: 'calm', walk: 1, run: 4, call: 'monkey' },
  duck: { name: 'اردک', bird: 'duck', L: 0.4, H: 0.22, col: 0xf2f0e8, headC: 0x1a6a3a, beak: 0xf0a020, beh: 'calm', walk: 0.5, run: 1.5, call: 'duck', swim: true },
  chicken: { name: 'مرغ', bird: 'chicken', L: 0.34, H: 0.3, col: 0xf0e8d8, headC: 0xf0e8d8, beak: 0xe0a020, comb: true, beh: 'calm', walk: 0.6, run: 2.5, call: 'chicken' },
  penguin: { name: 'پنگوئن', bird: 'penguin', L: 0.4, H: 0.55, col: 0x1a1c22, belly: 0xf4f4f4, beak: 0xf0a020, beh: 'calm', walk: 0.5, run: 1.4, call: 'penguin' },
  parrot: { name: 'طوطی', bird: 'parrot', L: 0.3, H: 0.2, col: 0x20b040, headC: 0xe02020, beak: 0x333333, beh: 'flyer', walk: 0.4, run: 6, call: 'parrot' },
  frog: { name: 'قورباغه', frog: true, L: 0.14, H: 0.05, col: 0x3a9a30, beh: 'skittish', gait: 'hop', walk: 0.5, run: 2.5, call: 'frog' },
  butterfly: { name: 'پروانه', fly: true, beh: 'flyer', walk: 1, run: 2.5 },
};
export const ANIMAL_NAMES = Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v.name]));

// ---------------- pattern textures ----------------
const texCache = {};
function patternTex(kind) {
  if (texCache[kind]) return texCache[kind];
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 256);
  const r = mulberry32(kind.length * 77);
  const W = 230; // right strip stays white (unpatterned parts sample there)
  if (kind === 'stripes' || kind === 'zebra') {
    x.fillStyle = kind === 'zebra' ? '#111' : '#1a1008';
    for (let k = 0; k < (kind === 'zebra' ? 26 : 18); k++) {
      const v = (k + r() * 0.4) / (kind === 'zebra' ? 26 : 18) * 256; const th = kind === 'zebra' ? 4 + r() * 3 : 2 + r() * 4;
      x.beginPath(); x.moveTo(0, v);
      for (let u = 0; u <= W; u += 8) x.lineTo(u, v + Math.sin(u * 0.05 + k) * 3 + (r() - 0.5) * 2 - th * Math.abs(Math.sin(u / W * PI)));
      for (let u = W; u >= 0; u -= 8) x.lineTo(u, v + Math.sin(u * 0.05 + k) * 3 + th * Math.abs(Math.sin(u / W * PI)));
      x.fill();
    }
  } else if (kind === 'spots') {
    x.fillStyle = '#7a4a1a';
    for (let k = 0; k < 90; k++) { const u = r() * W, v = r() * 256, s = 8 + r() * 10; x.beginPath(); for (let a = 0; a < 6; a++) { const aa = a / 6 * PI * 2 + r() * 0.5; x.lineTo(u + Math.cos(aa) * s * (0.7 + r() * 0.4), v + Math.sin(aa) * s * (0.7 + r() * 0.4)); } x.fill(); }
  } else if (kind === 'cow') {
    x.fillStyle = '#1a1a1a';
    for (let k = 0; k < 9; k++) { const u = r() * W, v = r() * 256, s = 18 + r() * 26; x.beginPath(); for (let a = 0; a < 10; a++) { const aa = a / 10 * PI * 2; x.lineTo(u + Math.cos(aa) * s * (0.6 + r() * 0.6), v + Math.sin(aa) * s * (0.6 + r() * 0.6)); } x.fill(); }
  } else if (kind === 'fur') {
    for (let k = 0; k < 4000; k++) { const g = 200 + r() * 55; x.fillStyle = `rgb(${g},${g},${g})`; x.fillRect(r() * W, r() * 256, 2, 4); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; texCache[kind] = t; return t;
}

// ---------------- rigid skinned geometry ----------------
const BN = ['root', 'body', 'neck', 'head', 'jaw', 'tail1', 'tail2', 'fl1', 'fl2', 'fr1', 'fr2', 'bl1', 'bl2', 'br1', 'br2', 'trunk1', 'trunk2', 'wingL', 'wingR', 'earL', 'earR'];
const BI = Object.fromEntries(BN.map((n, i) => [n, i]));
class Rig {
  constructor() { this.parts = []; this.bonePos = {}; this.parent = {}; }
  bone(name, parent, x, y, z) { this.bonePos[name] = [x, y, z]; this.parent[name] = parent; }
  add(bone, geo, m, color, pat = false) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); if (m) g.applyMatrix4(m);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { if (pat) uv.setX(i, uv.getX(i) * 0.88); else uv.setXY(i, 0.97, 0.5); }
    this.parts.push({ g, bone, color: new THREE.Color(color) });
  }
  build() {
    let n = 0; for (const p of this.parts) n += p.g.attributes.position.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), UV = new Float32Array(n * 2), C = new Float32Array(n * 3), SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
    let o = 0;
    for (const p of this.parts) {
      const g = p.g; if (!g.attributes.normal) g.computeVertexNormals(); const c = g.attributes.position.count; const bi = BI[p.bone];
      P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); UV.set(g.attributes.uv.array, o * 2);
      for (let i = 0; i < c; i++) { C[(o + i) * 3] = p.color.r; C[(o + i) * 3 + 1] = p.color.g; C[(o + i) * 3 + 2] = p.color.b; SI[(o + i) * 4] = bi; SW[(o + i) * 4] = 1; }
      o += c;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
    geo.computeBoundingSphere();
    return { geo, bonePos: this.bonePos, parent: this.parent };
  }
}
const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const sph = (s = 12) => new THREE.SphereGeometry(1, s, Math.max(6, s * 0.6 | 0));
const zsph = () => { const g = new THREE.SphereGeometry(1, 16, 12); g.rotateX(PI / 2); return g; }; // poles on z: latitude rings wrap the long axis
const cyl = (rt, rb, h, s = 8) => { const g = new THREE.CylinderGeometry(rt, rb, h, s); g.translate(0, -h / 2, 0); return g; }; // hangs down from origin
const zcyl = (rt, rb, h, s = 8) => { const g = new THREE.CylinderGeometry(rb, rt, h, s); g.translate(0, h / 2, 0); g.rotateX(PI / 2); return g; }; // along +z

const geoCache = {};
function buildQuad(kind) {
  const s = S[kind]; const R = new Rig(); const col = s.col; const dark = 0x1a1410;
  const { L, BH, W, H, lr, nl, na, hl, hh, hw } = s;
  const legTop = H - BH * 0.18; const up = legTop * 0.52, lo = legTop - up;
  R.bone('root', null, 0, 0, 0); R.bone('body', 'root', 0, H, 0);
  const neckP = [0, H + BH * 0.22, L * 0.42]; R.bone('neck', 'body', ...neckP);
  const nd = [0, Math.sin(na) * nl, Math.cos(na) * nl];
  const headP = [neckP[0] + nd[0], neckP[1] + nd[1], neckP[2] + nd[2]]; R.bone('head', 'neck', ...headP);
  R.bone('jaw', 'head', headP[0], headP[1] - hh * 0.25, headP[2] + hl * 0.25);
  const tailP = [0, H + BH * 0.25, -L * 0.48]; R.bone('tail1', 'body', ...tailP); R.bone('tail2', 'tail1', tailP[0], tailP[1] - 0.25 * Math.max(0.3, L * 0.3), tailP[2] - 0.12 * L);
  const lx = W * 0.3, fz = L * 0.33, bz = -L * 0.33;
  for (const [n, x, z] of [['fl', lx, fz], ['fr', -lx, fz], ['bl', lx, bz], ['br', -lx, bz]]) { R.bone(n + '1', 'body', x, legTop, z); R.bone(n + '2', n + '1', x, legTop - up, z); }
  if (s.trunk) { R.bone('trunk1', 'head', 0, headP[1] - hh * 0.05, headP[2] + hl * 0.55); R.bone('trunk2', 'trunk1', 0, headP[1] - hh * 0.6, headP[2] + hl * 0.62); }
  R.bone('earL', 'head', hw * 0.4, headP[1] + hh * 0.3, headP[2] - hl * 0.05); R.bone('earR', 'head', -hw * 0.4, headP[1] + hh * 0.3, headP[2] - hl * 0.05);
  const pat = !!s.pat;
  // torso + chest + rump
  R.add('body', zsph(), M4(0, H, 0, 0, 0, 0, W / 2, BH / 2, L / 2), col, pat);
  R.add('body', sph(), M4(0, H + BH * 0.05, L * 0.28, 0, 0, 0, W * 0.52, BH * 0.55, L * 0.26), col, pat);
  R.add('body', sph(), M4(0, H + BH * 0.02, -L * 0.28, 0, 0, 0, W * 0.5, BH * 0.5, L * 0.24), col, pat);
  if (s.hump) R.add('body', sph(), M4(0, H + BH * 0.55, -L * 0.02, 0, 0, 0, W * 0.32, BH * 0.45, L * 0.2), col);
  if (s.fluffy) for (let k = 0; k < 9; k++) { const a = k / 9 * PI * 2; R.add('body', sph(8), M4(Math.cos(a) * W * 0.32, H + Math.sin(a) * BH * 0.3, (k % 3 - 1) * L * 0.28, 0, 0, 0, W * 0.28, BH * 0.28, L * 0.22), col); }
  // neck
  const neckLen = Math.hypot(nd[1], nd[2]) + hh * 0.3;
  const ng = zcyl(Math.max(hw * 0.42, W * 0.12), W * 0.3, neckLen, 10); R.add('neck', ng, M4(neckP[0], neckP[1], neckP[2], -na, 0, 0), col, pat);
  if (s.mane) { R.add('neck', sph(10), M4(headP[0], headP[1] - hh * 0.05, headP[2] - hl * 0.12, 0, 0, 0, hw * 1.2, hh * 1.25, hl * 0.6), s.mane); R.add('neck', sph(10), M4(neckP[0], neckP[1] + 0.05, neckP[2] + 0.05, 0, 0, 0, W * 0.5, BH * 0.62, L * 0.18), s.mane); }
  if (s.maneS) R.add('neck', boxG(0.04, 0.12, neckLen * 0.95), M4(0, (neckP[1] + headP[1]) / 2 + 0.12, (neckP[2] + headP[2]) / 2 - 0.05, -na, 0, 0), s.maneS);
  // head
  R.add('head', zsph(), M4(headP[0], headP[1], headP[2] + hl * 0.1, 0, 0, 0, hw / 2, hh / 2, hl * 0.42), s.head || s.face || col, pat && kind !== 'giraffe');
  R.add('head', zsph(), M4(headP[0], headP[1] - hh * 0.12, headP[2] + hl * 0.42, 0, 0, 0, hw * 0.33, hh * 0.3, hl * 0.3), s.face || s.head || col);
  R.add('jaw', zsph(), M4(headP[0], headP[1] - hh * 0.3, headP[2] + hl * 0.35, 0, 0, 0, hw * 0.28, hh * 0.14, hl * 0.3), s.face || s.head || col);
  R.add('head', sph(6), M4(headP[0], headP[1] - hh * 0.05, headP[2] + hl * 0.72, 0, 0, 0, hw * 0.12, hh * 0.1, 0.03 + hl * 0.03), dark); // nose
  for (const sx of [1, -1]) R.add('head', sph(6), M4(sx * hw * 0.36, headP[1] + hh * 0.14, headP[2] + hl * 0.3, 0, 0, 0, 0.012 + hw * 0.05, 0.012 + hw * 0.05, 0.01 + hw * 0.04), 0x0a0806);
  // ears
  for (const [b, sx] of [['earL', 1], ['earR', -1]]) {
    const ep = R.bonePos[b];
    if (s.ears === 'round') R.add(b, sph(8), M4(ep[0], ep[1] + hh * 0.06, ep[2], 0, 0, 0, hw * 0.16, hh * 0.16, hw * 0.07), col);
    else if (s.ears === 'pointy') R.add(b, coneG(hw * 0.14, hh * 0.45), M4(ep[0], ep[1] + hh * 0.2, ep[2], 0, 0, -sx * 0.25), col);
    else if (s.ears === 'long') R.add(b, sph(8), M4(ep[0] + sx * hw * 0.25, ep[1], ep[2], 0, 0, -sx * 0.9, hw * 0.1, hh * 0.45, hw * 0.06), col);
    else if (s.ears === 'bunny') R.add(b, sph(8), M4(ep[0], ep[1] + hh * 0.7, ep[2] - hl * 0.1, -0.2, 0, -sx * 0.15, hw * 0.13, hh * 0.85, hw * 0.06), col);
    else if (s.ears === 'flap') R.add(b, sph(10), M4(ep[0] + sx * hw * 0.35, ep[1] - hh * 0.3, ep[2] - hl * 0.15, 0, -sx * 0.2, 0, 0.06, hh * 0.55, hl * 0.45), 0x7a7a7a);
  }
  // horns
  const hp = R.bonePos.head;
  if (s.horns === 'antlers') for (const sx of [1, -1]) { R.add('head', cyl(0.015, 0.02, 0.45), M4(sx * 0.06, hp[1] + hh * 0.4, hp[2], 0.3, 0, sx * 0.4).multiply(M4(0, 0.45, 0, PI)), 0xd8c8a0); for (let k = 0; k < 3; k++) R.add('head', cyl(0.008, 0.012, 0.18), M4(sx * (0.12 + k * 0.05), hp[1] + hh * 0.4 + 0.15 + k * 0.1, hp[2] + 0.02, -0.5, 0, sx * 0.2).multiply(M4(0, 0.18, 0, PI)), 0xd8c8a0); }
  if (s.horns === 'ossicones') for (const sx of [1, -1]) R.add('head', cyl(0.02, 0.025, 0.14), M4(sx * 0.05, hp[1] + hh * 0.45 + 0.14, hp[2] - 0.05, 0, 0, 0), 0x5a3a1a);
  if (s.horns === 'goat') for (const sx of [1, -1]) R.add('head', torusG(0.08, 0.018), M4(sx * 0.06, hp[1] + hh * 0.5, hp[2] - 0.05, 0, PI / 2, 0), 0x8a7a60);
  if (s.horns === 'cow') for (const sx of [1, -1]) R.add('head', coneG(0.03, 0.16), M4(sx * hw * 0.55, hp[1] + hh * 0.35, hp[2], 0, 0, -sx * 1.1), 0xe8e0c8);
  if (s.tusks) for (const sx of [1, -1]) R.add('head', coneG(kind === 'boar' ? 0.015 : 0.06, kind === 'boar' ? 0.08 : 0.75), M4(sx * hw * 0.22, hp[1] - hh * 0.3, hp[2] + hl * 0.5, kind === 'boar' ? -0.4 : 1.2, 0, 0), 0xf4ecd8);
  if (s.trunk) { const t1 = R.bonePos.trunk1, t2 = R.bonePos.trunk2; R.add('trunk1', cyl(0.13, 0.11, t1[1] - t2[1] + 0.05), M4(t1[0], t1[1], t1[2]), col); R.add('trunk2', cyl(0.1, 0.06, 0.8), M4(t2[0], t2[1], t2[2]), col); }
  // legs
  for (const n of ['fl', 'fr', 'bl', 'br']) {
    const p1 = R.bonePos[n + '1'], p2 = R.bonePos[n + '2']; const back = n[0] === 'b';
    R.add(n + '1', cyl(lr * (back ? 1.7 : 1.4), lr, up + 0.02, 8), M4(p1[0], p1[1] + (back ? BH * 0.1 : 0.04), p1[2], 0, 0, 0, 1, (up + (back ? BH * 0.1 : 0.04)) / up, 1), col, pat);
    R.add(n + '2', cyl(lr, lr * 0.82, lo, 8), M4(p2[0], p2[1], p2[2]), s.sock || col, pat);
    R.add(n + '2', sph(8), M4(p2[0], 0.03 + lr * 0.3, p2[2] + lr * 0.4, 0, 0, 0, lr * 1.1, lr * 0.6 + 0.01, lr * 1.5), ['lion', 'tiger', 'bear', 'polarbear', 'wolf', 'fox', 'monkey', 'squirrel', 'rabbit'].includes(kind) ? col : dark);
  }
  // tail
  const t1 = R.bonePos.tail1, t2 = R.bonePos.tail2; const tl1 = Math.hypot(t1[1] - t2[1], t1[2] - t2[2]);
  const tr = Math.max(0.012, L * 0.022);
  if (s.tail !== 'puff' && s.tail !== 'short') R.add('tail1', zcyl(tr, tr * 1.4, tl1 * 1.05, 6), M4(t1[0], t1[1], t1[2], PI - Math.atan2(t1[1] - t2[1], t1[2] - t2[2]) - PI, PI, 0), col, pat);
  if (s.tail === 'long' || s.tail === 'tuft' || s.tail === 'thin' || s.tail === 'monkey') { R.add('tail2', cyl(tr * 0.9, tr * 0.6, L * (s.tail === 'monkey' ? 0.9 : s.tail === 'thin' ? 0.35 : 0.5)), M4(t2[0], t2[1], t2[2], 0.3, 0, 0), col, pat); if (s.tail === 'tuft' || s.tail === 'thin') R.add('tail2', sph(6), M4(t2[0], t2[1] - L * (s.tail === 'thin' ? 0.34 : 0.48), t2[2] - 0.1 * L * 0.3, 0, 0, 0, tr * 2.2, tr * 4, tr * 2.2), s.mane || 0x2a2018); }
  if (s.tail === 'bushy') R.add('tail2', sph(8), M4(t2[0], t2[1] - L * 0.15, t2[2] - L * 0.12, 0.6, 0, 0, L * 0.09, L * 0.3, L * 0.09), col);
  if (s.tail === 'squirrel') R.add('tail2', sph(8), M4(0, H + L * 0.6, -L * 0.6, -0.4, 0, 0, L * 0.25, L * 0.7, L * 0.22), col);
  if (s.tail === 'puff') R.add('tail1', sph(6), M4(t1[0], t1[1], t1[2] + 0.01, 0, 0, 0, L * 0.12, L * 0.12, L * 0.1), 0xf0ece4);
  if (s.tail === 'short') R.add('tail1', sph(6), M4(t1[0], t1[1] - 0.03, t1[2] - 0.02, 0, 0, 0, tr * 2, L * 0.08, tr * 2), col);
  return R.build();
}
function boxG(w, h, d) { return new THREE.BoxGeometry(w, h, d); }
function coneG(r, h) { const g = new THREE.ConeGeometry(r, h, 8); g.translate(0, h / 2, 0); return g; }
function torusG(R0, r) { return new THREE.TorusGeometry(R0, r, 6, 12, PI * 1.3); }

function buildBird(kind) {
  const s = S[kind]; const R = new Rig(); const L = s.L, H = s.H;
  R.bone('root', null, 0, 0, 0); R.bone('body', 'root', 0, H, 0);
  const penguin = s.bird === 'penguin';
  const headP = penguin ? [0, H + L * 0.62, L * 0.05] : [0, H + L * 0.42, L * 0.42]; R.bone('neck', 'body', 0, H + L * 0.15, L * 0.2); R.bone('head', 'neck', ...headP); R.bone('jaw', 'head', ...headP);
  R.bone('tail1', 'body', 0, H, -L * 0.45); R.bone('tail2', 'tail1', 0, H, -L * 0.6);
  for (const [n, x] of [['bl', L * 0.12], ['br', -L * 0.12]]) { R.bone(n + '1', 'body', x, H - L * 0.12, penguin ? 0 : -L * 0.02); R.bone(n + '2', n + '1', x, H * 0.4, 0); }
  R.bone('wingL', 'body', L * 0.22, H + L * 0.12, L * 0.05); R.bone('wingR', 'body', -L * 0.22, H + L * 0.12, L * 0.05);
  if (penguin) { R.add('body', sph(14), M4(0, H + L * 0.15, 0, 0, 0, 0, L * 0.45, L * 0.75, L * 0.42), s.col); R.add('body', sph(12), M4(0, H + L * 0.1, L * 0.12, 0, 0, 0, L * 0.36, L * 0.62, L * 0.32), s.belly); }
  else { R.add('body', zsph(), M4(0, H + L * 0.05, 0, -0.15, 0, 0, L * 0.3, L * 0.3, L * 0.55), s.col); }
  R.add('head', sph(10), M4(headP[0], headP[1], headP[2], 0, 0, 0, L * 0.2, L * 0.2, L * 0.22), s.headC || s.col);
  R.add('head', coneG(L * 0.06, L * 0.22), M4(headP[0], headP[1] - L * 0.03, headP[2] + L * 0.16, PI / 2, 0, 0), s.beak);
  if (s.bird === 'duck') R.add('head', boxG(L * 0.14, L * 0.04, L * 0.2), M4(headP[0], headP[1] - L * 0.05, headP[2] + L * 0.22), s.beak);
  for (const sx of [1, -1]) R.add('head', sph(5), M4(sx * L * 0.14, headP[1] + L * 0.05, headP[2] + L * 0.08, 0, 0, 0, L * 0.03, L * 0.03, L * 0.03), 0x050505);
  if (s.comb) R.add('head', boxG(L * 0.03, L * 0.12, L * 0.18), M4(0, headP[1] + L * 0.2, headP[2]), 0xd02020);
  if (!penguin) R.add('neck', zcyl(L * 0.12, L * 0.18, L * 0.38), M4(0, H + L * 0.12, L * 0.18, -1.0, 0, 0), s.headC && s.bird === 'duck' ? s.headC : s.col);
  for (const [w, sx] of [['wingL', 1], ['wingR', -1]]) { const p = R.bonePos[w]; R.add(w, sph(8), M4(p[0] + sx * L * (penguin ? 0.06 : 0.2), p[1] - (penguin ? L * 0.25 : 0), p[2] - L * 0.12, 0, 0, sx * (penguin ? 0.15 : 0.1), penguin ? L * 0.06 : L * 0.25, penguin ? L * 0.4 : L * 0.04, penguin ? L * 0.18 : L * 0.35), s.bird === 'parrot' ? 0x2050e0 : s.col); }
  R.add('tail1', boxG(L * 0.25, L * 0.04, L * 0.3), M4(0, H + L * 0.08, -L * 0.55, 0.3), s.bird === 'parrot' ? 0x2050e0 : s.col);
  for (const n of ['bl', 'br']) { const p = R.bonePos[n + '1']; R.add(n + '1', cyl(L * 0.025, L * 0.02, p[1] * 0.98), M4(p[0], p[1], p[2]), 0xe09020); R.add(n + '1', boxG(L * 0.18, L * 0.02, L * 0.22), M4(p[0], 0.01, p[2] + L * 0.06), 0xe09020); }
  return R.build();
}
function buildFrog() {
  const R = new Rig(); const c = 0x3a9a30;
  R.bone('root', null, 0, 0, 0); R.bone('body', 'root', 0, 0.05, 0); R.bone('head', 'body', 0, 0.07, 0.06); R.bone('jaw', 'head', 0, 0.06, 0.07);
  for (const [n, x, z] of [['fl', 0.04, 0.05], ['fr', -0.04, 0.05], ['bl', 0.05, -0.05], ['br', -0.05, -0.05]]) { R.bone(n + '1', 'body', x, 0.05, z); R.bone(n + '2', n + '1', x * 1.5, 0.02, z); }
  R.add('body', sph(10), M4(0, 0.05, 0, 0, 0, 0, 0.06, 0.04, 0.08), c); R.add('head', sph(10), M4(0, 0.07, 0.06, 0, 0, 0, 0.055, 0.035, 0.05), c);
  for (const sx of [1, -1]) R.add('head', sph(6), M4(sx * 0.035, 0.1, 0.07, 0, 0, 0, 0.018, 0.018, 0.018), 0xe0d040);
  for (const n of ['bl', 'br', 'fl', 'fr']) { const p = R.bonePos[n + '1']; const b = n[0] === 'b'; R.add(n + '1', sph(6), M4(p[0] * (b ? 1.4 : 1.2), 0.03, p[2] + (b ? -0.02 : 0.01), 0, 0, 0, b ? 0.03 : 0.015, 0.02, b ? 0.06 : 0.03), c); }
  return R.build();
}
function buildButterfly(col) {
  const R = new Rig(); R.bone('root', null, 0, 0, 0); R.bone('body', 'root', 0, 0, 0); R.bone('wingL', 'body', 0.005, 0, 0); R.bone('wingR', 'body', -0.005, 0, 0);
  R.add('body', zsph(), M4(0, 0, 0, 0, 0, 0, 0.008, 0.008, 0.035), 0x1a1a1a);
  for (const [w, sx] of [['wingL', 1], ['wingR', -1]]) { const g = new THREE.CircleGeometry(0.05, 10); g.rotateX(-PI / 2); R.add(w, g, M4(sx * 0.045, 0, 0.012, 0, 0, 0, 1, 1, 1.1), col); const g2 = new THREE.CircleGeometry(0.035, 8); g2.rotateX(-PI / 2); R.add(w, g2, M4(sx * 0.032, 0, -0.03), col); }
  return R.build();
}

let animMat = null;
function materialFor(kind) {
  const s = S[kind]; const key = s.pat || (s.fluffy ? 'fur' : 'none');
  materialFor.c = materialFor.c || {};
  if (materialFor.c[key]) return materialFor.c[key];
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: kind === 'butterfly' ? 0.6 : 0.85, map: key !== 'none' ? patternTex(key) : null, side: kind === 'butterfly' ? THREE.DoubleSide : THREE.FrontSide });
  materialFor.c[key] = m; return m;
}
function getGeo(kind, extra) {
  const k = kind + (extra || ''); if (geoCache[k]) return geoCache[k];
  const s = S[kind];
  const r = s.fly ? buildButterfly(extra) : s.frog ? buildFrog() : s.bird ? buildBird(kind) : buildQuad(kind);
  r.geo.userData.shared = true; geoCache[k] = r; return r;
}

// ---------------- animal instance ----------------
class Animal {
  constructor(kind, x, z, home, r) {
    const s = S[kind]; this.kind = kind; this.s = s; this.r = r;
    const extra = s.fly ? [0xff8a20, 0x40a0ff, 0xffe040, 0xe050c0, 0xffffff][Math.floor(r() * 5)] : '';
    const G0 = getGeo(kind, extra); const bones = {}; const list = [];
    for (const n of BN) { const b = new THREE.Bone(); b.name = n; bones[n] = b; list.push(b); }
    for (const n of BN) { const p = G0.bonePos[n] || [0, 0, 0]; const par = G0.parent[n]; const pp = par ? G0.bonePos[par] : [0, 0, 0]; bones[n].position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]); if (par) bones[par].add(bones[n]); else if (n !== 'root') bones.root.add(bones[n]); }
    this.mesh = new THREE.SkinnedMesh(G0.geo, materialFor(kind)); this.mesh.add(bones.root); this.mesh.bind(new THREE.Skeleton(list));
    this.mesh.castShadow = !s.fly; this.mesh.frustumCulled = false; this.bones = bones;
    this.group = new THREE.Group(); this.group.add(this.mesh); G.scene.add(this.group);
    this.scale = s.fly ? 1 : 0.85 + r() * 0.3; if (kind === 'lion' && r() < 0.5) this.female = true; this.group.scale.setScalar(this.scale);
    this.pos = new THREE.Vector3(x, heightAt(x, z), z); this.home = home; this.yaw = r() * PI * 2; this.speed = 0; this.phase = r() * 10; this.state = 'idle'; this.t = r() * 5; this.target = null;
    this.callT = 5 + r() * 25; this.alert = 0; this.lod = 0; this.fly = s.fly || s.bird === 'parrot'; this.alt = this.fly ? 1 + r() * 2 : 0; this.roarT = 0;
    if (this.fly) { this.pos.y += this.alt; this.flyA = r() * 6; }
  }
  dispose() { G.scene.remove(this.group); this.mesh.skeleton.dispose(); }
}

export class Animals {
  constructor() { this.list = []; this.specs = []; this.r = mulberry32(99); this.seenT = 0; }
  onChunkReady(ch) { for (const a of ch.spawns.animals) this.specs.push(Object.assign({ chunk: ch.key, live: [] }, a)); }
  onChunkUnload(ch) { for (const sp of this.specs) if (sp.chunk === ch.key) for (const a of sp.live) this.kill(a); this.specs = this.specs.filter((s) => s.chunk !== ch.key); }
  kill(a) { a.dispose(); const i = this.list.indexOf(a); if (i >= 0) this.list.splice(i, 1); if (a.spec) a.spec.live = a.spec.live.filter((x) => x !== a); }
  nearest(x, z, maxD = 60) { let best = null, bd = maxD; for (const a of this.list) { const d = Math.hypot(a.pos.x - x, a.pos.z - z); if (d < bd) { bd = d; best = a; } } return best; }

  update(dt) {
    const p = G.focus; const budget = (G.q ? G.q.animals : 10) * 2;
    // spawn / despawn specs by distance
    for (const sp of this.specs) {
      const d = Math.hypot(sp.x - p.x, sp.z - p.z);
      if (d < 170 && !sp.live.length && this.list.length < budget) {
        if (!S[sp.kind]) continue;
        for (let k = 0; k < sp.n; k++) { const a = new Animal(sp.kind, sp.x + (this.r() - 0.5) * 8 * Math.sqrt(sp.n), sp.z + (this.r() - 0.5) * 8 * Math.sqrt(sp.n), { x: sp.x, z: sp.z, r: S[sp.kind].fly ? 10 : 35 }, this.r); a.spec = sp; sp.live.push(a); this.list.push(a); }
      } else if (d > 230 && sp.live.length) for (const a of sp.live.slice()) this.kill(a);
    }
    const cam = G.camera.position; const pl = G.player;
    this.seenT -= dt; const checkSeen = this.seenT <= 0; if (checkSeen) this.seenT = 0.5;
    for (const a of this.list) {
      const dc = a.pos.distanceTo(cam); a.group.visible = dc < (a.s.L > 1 ? 160 : 60);
      this.think(a, dt, pl);
      a.group.position.copy(a.pos); a.group.rotation.set(0, a.yaw, 0);
      if (a.group.visible) { a.lod -= dt; if (a.lod <= 0) { a.lod = dc < 40 ? 0 : dc < 90 ? 0.05 : 0.15; this.animate(a, Math.max(dt, a.lod)); } }
      if (checkSeen && dc < 30 && !G.stats.animalsSeen.has(a.kind)) { G.stats.animalsSeen.add(a.kind); if (G.toast) G.toast(`👀 یک ${a.s.name} دیدی!`); if (G.missions) G.missions.bump(); }
    }
  }
  think(a, dt, pl) {
    const s = a.s; const r = this.r;
    const pp = pl.vehicle ? pl.vehicle.pos : pl.pos; const dx = pp.x - a.pos.x, dz = pp.z - a.pos.z; const pd = Math.hypot(dx, dz);
    let want = 0, ty = a.yaw;
    a.callT -= dt;
    if (a.callT <= 0) { a.callT = 8 + r() * 25; if (s.call && G.audio && pd < 80) { G.audio.animal(s.call, a.pos.x, a.pos.z); if (s.beh === 'predator') a.roarT = 1.8; } }
    if (a.roarT > 0) a.roarT -= dt;
    if (a.fly) return this.flyThink(a, dt, pd, dx, dz);
    if (s.beh === 'predator' && pd < 22 && pl.mode !== 'ride') {
      // stare, approach a bit, roar when too close
      a.state = 'alert'; ty = Math.atan2(dx, dz);
      if (pd > 9) want = s.walk * 0.8; else want = 0;
      if (pd < 7 && a.roarT <= 0 && r() < dt * 0.8) { a.roarT = 2; if (G.audio) G.audio.animal(s.call, a.pos.x, a.pos.z); if (G.camRig && pd < 9) G.camRig.shake = 0.35; G.stats.roared = (G.stats.roared || 0) + 1; }
      if (pd < 3.5) { want = -s.walk; } // step back, it's a friendly game
    } else if ((s.beh === 'skittish' && pd < 13) || (s.beh === 'calm' && pd < 2.5) || a.alert > 0) {
      if (pd < 13) a.alert = 2.5; a.alert -= dt;
      a.state = 'flee'; ty = Math.atan2(-dx, -dz); want = s.beh === 'calm' ? s.walk * 1.8 : s.run;
    } else {
      // wander around home
      a.t -= dt;
      if (a.state !== 'walk' && a.t <= 0) { const ang = r() * PI * 2, rr = r() * a.home.r; a.target = { x: a.home.x + Math.cos(ang) * rr, z: a.home.z + Math.sin(ang) * rr }; a.state = 'walk'; }
      if (a.state === 'walk' && a.target) { const tx = a.target.x - a.pos.x, tz = a.target.z - a.pos.z; ty = Math.atan2(tx, tz); want = s.walk; if (Math.hypot(tx, tz) < 1 || a.t < -25) { a.state = r() < 0.5 ? 'graze' : 'idle'; a.t = 4 + r() * 10; } }
      else if (a.state === 'flee' || a.state === 'alert') { a.state = 'idle'; a.t = 2; }
    }
    a.yaw = dampAngle(a.yaw, ty, want > s.walk * 1.5 ? 5 : 2.2, dt);
    a.speed = damp(a.speed, want, 3, dt);
    const nx = a.pos.x + Math.sin(a.yaw) * a.speed * dt, nz = a.pos.z + Math.cos(a.yaw) * a.speed * dt;
    // water: ducks swim, others avoid deep water
    const ws = G.water.surfaceAt(nx, nz); const g = heightAt(nx, nz);
    if (ws && ws.y - g > 0.35 && !s.swim) { a.yaw += PI * 0.5 * dt * 4; a.target = null; a.state = 'idle'; a.t = 1; return; }
    a.pos.x = nx; a.pos.z = nz;
    if (ws && s.swim && ws.y > g) { a.pos.y = ws.y - a.s.H * 0.55; a.swimming = true; } else { a.pos.y = groundAt(nx, nz, a.pos.y + 1.5, 0.1); a.swimming = false; }
  }
  flyThink(a, dt, pd, dx, dz) {
    const s = a.s; a.flyA += dt * (s.fly ? 0.9 : 0.35);
    const R = s.fly ? 3 + Math.sin(a.flyA * 0.37) * 2 : 14;
    const tx = a.home.x + Math.cos(a.flyA) * R + Math.sin(a.flyA * 2.3) * (s.fly ? 1 : 3), tz = a.home.z + Math.sin(a.flyA * (s.fly ? 1.3 : 1)) * R;
    const ground = heightAt(a.pos.x, a.pos.z); const alt = s.fly ? 0.8 + Math.sin(a.flyA * 3.1) * 0.5 + (pd < 3 ? 1.5 : 0) : 9 + Math.sin(a.flyA) * 3;
    const ny = ground + alt; const vx = tx - a.pos.x, vz = tz - a.pos.z;
    a.yaw = dampAngle(a.yaw, Math.atan2(vx, vz), 3, dt);
    const sp = s.fly ? 1.4 : 6; a.pos.x += Math.sin(a.yaw) * sp * dt; a.pos.z += Math.cos(a.yaw) * sp * dt; a.pos.y = damp(a.pos.y, ny, 2, dt); a.speed = sp;
  }
  animate(a, dt) {
    const b = a.bones; const s = a.s; const sp = a.speed;
    if (a.fly) { const f = s.fly ? 22 : 12; const w = Math.sin(G.time * f + a.phase) * (s.fly ? 1.1 : 0.9); b.wingL.rotation.z = w; b.wingR.rotation.z = -w; b.body.rotation.x = s.fly ? -0.3 : 0; return; }
    const stride = Math.max(0.3, (s.L || 0.4) * (sp > s.walk * 1.8 ? 1.9 : 1.1));
    a.phase += sp / stride * dt;
    const ph = a.phase * PI * 2; const run = sp > s.walk * 1.8; const moving = sp > 0.08;
    const amp = moving ? (run ? 0.75 : 0.42) * Math.min(1, sp / s.walk) : 0;
    if (s.bird) {
      const w = Math.sin(ph); b.bl1.rotation.x = -w * amp * 1.2; b.br1.rotation.x = w * amp * 1.2;
      b.body.rotation.z = s.bird === 'penguin' ? Math.sin(ph) * 0.18 * Math.min(1, sp * 2) : 0;
      b.wingL.rotation.z = s.bird === 'penguin' ? 0.25 + Math.abs(Math.sin(ph)) * 0.2 * Math.min(1, sp) : 0; b.wingR.rotation.z = -b.wingL.rotation.z;
      const peck = a.state === 'graze' ? Math.max(0, Math.sin(G.time * 5 + a.phase)) : 0; b.neck.rotation.x = peck * 0.9; b.head.rotation.x = peck * 0.5;
      b.body.position.y = s.H + (a.swimming ? Math.sin(G.time * 2 + a.phase) * 0.01 : Math.abs(Math.sin(ph)) * 0.02);
      return;
    }
    if (s.gait === 'hop') {
      const hop = moving ? Math.max(0, Math.sin(ph)) : 0; b.body.position.y = (s.H) + hop * (s.frog ? 0.12 : s.L * 0.45);
      b.body.rotation.x = moving ? -Math.cos(ph) * 0.25 : 0;
      for (const n of ['bl', 'br']) { b[n + '1'].rotation.x = moving ? -Math.cos(ph) * 0.8 : 0.0; }
      for (const n of ['fl', 'fr']) b[n + '1'].rotation.x = moving ? Math.cos(ph) * 0.6 : 0;
      if (b.earL) { b.earL.rotation.x = -hop * 0.3; b.earR.rotation.x = -hop * 0.3; }
      return;
    }
    // quadruped gait
    const offs = run ? { fl: 0, fr: 0.12, bl: 0.5, br: 0.62 } : { bl: 0, fl: 0.25, br: 0.5, fr: 0.75 };
    for (const n of ['fl', 'fr', 'bl', 'br']) {
      const p = ph + offs[n] * PI * 2; const sw = Math.sin(p);
      b[n + '1'].rotation.x = -sw * amp;
      const lift = Math.max(0, Math.cos(p)); b[n + '2'].rotation.x = lift * amp * (n[0] === 'f' ? 1.3 : 0.8);
    }
    const lie = (a.state === 'idle' && s.beh === 'predator' && a.t > 2) || a.lying;
    a.lieK = damp(a.lieK || 0, lie && !moving ? 1 : 0, 2, dt);
    const lk = a.lieK;
    b.body.position.y = s.H - lk * s.H * 0.55 + (moving ? Math.abs(Math.sin(ph * (run ? 1 : 2))) * s.H * (run ? 0.06 : 0.02) : Math.sin(G.time * 1.6 + a.phase) * s.H * 0.004);
    b.body.rotation.x = run ? Math.sin(ph) * 0.08 : 0;
    if (lk > 0.01) { for (const n of ['fl', 'fr']) { b[n + '1'].rotation.x = lerp(b[n + '1'].rotation.x, -1.45, lk); b[n + '2'].rotation.x = lerp(b[n + '2'].rotation.x, 0.1, lk); } for (const n of ['bl', 'br']) { b[n + '1'].rotation.x = lerp(b[n + '1'].rotation.x, -1.3, lk); b[n + '2'].rotation.x = lerp(b[n + '2'].rotation.x, 2.4, lk); } }
    // head / neck
    const graze = a.state === 'graze' && !moving ? 1 : 0; a.grazeK = damp(a.grazeK || 0, graze, 2, dt);
    const roar = a.roarT > 0 ? Math.sin(Math.min(1, (2 - a.roarT) / 0.4) * PI * 0.5) * (a.roarT > 0.3 ? 1 : a.roarT / 0.3) : 0;
    b.neck.rotation.x = a.grazeK * (s.na + 0.55) * 0.9 - roar * 0.35 + (moving ? Math.sin(ph * 2) * 0.04 : 0);
    b.head.rotation.x = a.grazeK * 0.4 - roar * 0.25 + Math.sin(G.time * 0.7 + a.phase) * 0.05;
    b.jaw.rotation.x = roar * 0.55 + (a.grazeK > 0.5 ? Math.max(0, Math.sin(G.time * 6)) * 0.12 : 0);
    if (a.state === 'alert') { const pl = G.player.pos; const want = clamp(angleDiff(a.yaw, Math.atan2(pl.x - a.pos.x, pl.z - a.pos.z)), -0.8, 0.8); b.neck.rotation.y = damp(b.neck.rotation.y, want, 4, dt); } else b.neck.rotation.y = damp(b.neck.rotation.y, Math.sin(G.time * 0.3 + a.phase) * 0.3, 1, dt);
    b.tail1.rotation.x = 0.3 + Math.sin(G.time * 1.3 + a.phase) * 0.15; b.tail1.rotation.y = Math.sin(G.time * (moving ? 4 : 1.7) + a.phase) * 0.4; b.tail2.rotation.y = Math.sin(G.time * 2.1 + a.phase) * 0.3;
    if (s.trunk) { b.trunk1.rotation.x = Math.sin(G.time * 0.9 + a.phase) * 0.15 - roar * 0.9; b.trunk2.rotation.x = Math.sin(G.time * 1.2 + a.phase) * 0.3 - roar * 1.4; }
    if (s.ears === 'flap') { const f = Math.sin(G.time * 1.5 + a.phase) * 0.3; b.earL.rotation.y = f; b.earR.rotation.y = -f; }
  }
}
