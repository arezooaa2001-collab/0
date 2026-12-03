// Trees (procedural branches + leaf cards, instanced with dithered LOD), grass/flowers/wheat, rocks
import * as THREE from 'three';
import { G } from './ctx.js';
import { U, patch } from './materials.js';
import { barkTex, leafTex, noiseTex } from './textures.js';
import { mulberry32, noise2, hash01, smoothstep, clamp } from './noise.js';
import { Batch } from './geo.js';
import { REG, CHUNK, roadDist, CORRIDOR, WL, localCoords } from './world.js';
import { heightAt, normalAt } from './terrain.js';
import { query } from './physics.js';

// ---------- tree prototypes ----------
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

function branchSeg(batch, p0, p1, r0, r1, col, seg = 7) {
  const dir = _a.subVectors(p1, p0); const len = dir.length(); if (len < 0.01) return;
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
  // uv scale along bark
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, r0 * 8), uv.getY(i) * len * 0.5);
  _q.setFromUnitVectors(_up, dir.normalize());
  _m.compose(_b.addVectors(p0, p1).multiplyScalar(0.5), _q, new THREE.Vector3(1, 1, 1));
  batch.add(g, _m, col);
}

function leafCards(list, center, radius, count, r, size, normalCenter, tint) {
  for (let i = 0; i < count; i++) {
    const p = new THREE.Vector3((r() - 0.5) * 2, (r() - 0.4) * 1.6, (r() - 0.5) * 2).normalize().multiplyScalar(radius * (0.3 + r() * 0.7)).add(center);
    const s = size * (0.75 + r() * 0.5);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * Math.PI, r() * Math.PI * 2, r() * Math.PI));
    const n = p.clone().sub(normalCenter).normalize();
    n.y = n.y * 0.7 + 0.3; n.normalize();
    const sh = 0.8 + r() * 0.35;
    list.push({ p, s, q, n, c: [tint[0] * sh, tint[1] * sh, tint[2] * sh] });
  }
}
function cardsToGeo(list, stretch = 1) {
  const n = list.length; const P = new Float32Array(n * 12), N = new Float32Array(n * 12), UV = new Float32Array(n * 8), C = new Float32Array(n * 12); const I = [];
  const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  const v = new THREE.Vector3();
  list.forEach((L, k) => {
    corners.forEach(([x, y], ci) => {
      v.set(x * L.s, y * L.s * stretch, 0).applyQuaternion(L.q).add(L.p);
      const o = (k * 4 + ci) * 3; P[o] = v.x; P[o + 1] = v.y; P[o + 2] = v.z;
      N[o] = L.n.x; N[o + 1] = L.n.y; N[o + 2] = L.n.z; C[o] = Math.pow(L.c[0], 2.2); C[o + 1] = Math.pow(L.c[1], 2.2); C[o + 2] = Math.pow(L.c[2], 2.2);
      UV[(k * 4 + ci) * 2] = x + 0.5; UV[(k * 4 + ci) * 2 + 1] = y + 0.5;
    });
    const b = k * 4; I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(UV, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setIndex(I); g.computeBoundingSphere();
  return g;
}

function growBroadleaf(seed, o) {
  const r = mulberry32(seed);
  const trunk = new Batch(); const cards = []; const perches = [];
  const barkCol = new THREE.Color(o.bark || 0x8a7058);
  const canopyC = new THREE.Vector3(0, o.h * 0.75, 0);
  const rec = (p0, dir, len, rad, depth) => {
    // curved branch in 2 segments
    const mid = p0.clone().addScaledVector(dir, len * 0.5);
    const bend = new THREE.Vector3(r() - 0.5, r() * 0.3, r() - 0.5).multiplyScalar(len * 0.15);
    mid.add(bend);
    const p1 = mid.clone().addScaledVector(dir, len * 0.5);
    branchSeg(trunk, p0, mid, rad, rad * 0.85, barkCol, depth === 0 ? 10 : 6);
    branchSeg(trunk, mid, p1, rad * 0.85, rad * 0.68, barkCol, depth === 0 ? 10 : 6);
    if (depth >= o.depth) {
      if (!o.bare) leafCards(cards, p1, o.leafR, o.leafN, r, o.leafS, canopyC, o.leaf);
      perches.push(p1.clone().lerp(p0, 0.15));
      return;
    }
    if (depth >= 1) perches.push(mid.clone());
    const kids = depth === 0 ? o.kids0 : 2 + Math.floor(r() * 2);
    for (let k = 0; k < kids; k++) {
      const yaw = (k / kids) * Math.PI * 2 + r() * 1.2;
      const pitch = (o.spread || 0.7) + r() * 0.35;
      const nd = new THREE.Vector3(Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch));
      nd.lerp(dir, depth === 0 ? 0.25 : 0.4).normalize();
      if (o.flat && depth >= 1) { nd.y *= 0.4; nd.normalize(); }
      const start = depth === 0 ? p0.clone().lerp(p1, 0.72 + r() * 0.28) : p1;
      rec(start, nd, len * (0.62 + r() * 0.14), rad * 0.58, depth + 1);
    }
  };
  // root flare
  branchSeg(trunk, new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, 0.6, 0), o.r * 1.6, o.r * 1.05, barkCol, 10);
  rec(new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(0, 1, 0), o.h * 0.5, o.r, 0);
  return { trunk: trunk.build(), leaves: cards.length ? cardsToGeo(cards) : null, perches, h: o.h, r: o.r };
}

const _X = new THREE.Vector3(1, 0, 0), _Y = new THREE.Vector3(0, 1, 0), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
function growPine(seed, o) {
  const r = mulberry32(seed);
  const trunk = new Batch(); const cards = []; const perches = [];
  const bark = new THREE.Color(0x6b5240);
  const H = o.h;
  branchSeg(trunk, new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, H, 0), o.r, o.r * 0.15, bark, 9);
  const center = new THREE.Vector3(0, H * 0.5, 0);
  for (let y = H * 0.18; y < H * 0.97; y += 0.55 + r() * 0.25) {
    const t = (y - H * 0.18) / (H * 0.8);
    const len = (1 - t) * H * 0.33 + 0.4;
    const n = 5 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const yaw = (k / n) * Math.PI * 2 + r() + y;
      const d = new THREE.Vector3(Math.sin(yaw), -0.25 - r() * 0.15, Math.cos(yaw)).normalize();
      const p0 = new THREE.Vector3(0, y, 0), p1 = p0.clone().addScaledVector(d, len);
      branchSeg(trunk, p0, p1, 0.06 * (1 - t) + 0.02, 0.015, bark, 4);
      const cnt = Math.max(2, Math.floor(len * 2.6));
      for (let c = 0; c < cnt; c++) {
        const p = p0.clone().lerp(p1, 0.25 + 0.75 * (c / cnt)); p.y += 0.08;
        // spray card: twig axis points outward along the branch, drooping; every other card is rolled so the tree reads full from the side
        const roll = (c % 2 ? 0 : (r() < 0.5 ? -1 : 1) * 1.15) + (r() - 0.5) * 0.4;
        const q = new THREE.Quaternion().setFromAxisAngle(_Y, yaw + (r() - 0.5) * 0.5).multiply(_qa.setFromAxisAngle(_X, Math.PI / 2 + 0.2 + r() * 0.25)).multiply(_qb.setFromAxisAngle(_Y, roll));
        const nn = p.clone().sub(center).normalize(); nn.y = nn.y * 0.5 + 0.5; nn.normalize();
        const sh = 0.8 + r() * 0.3;
        cards.push({ p, s: 1.15 + r() * 0.45, q, n: nn, c: [o.leaf[0] * sh, o.leaf[1] * sh, o.leaf[2] * sh] });
      }
      if (k % 2 === 0 && t < 0.8) perches.push(p0.clone().lerp(p1, 0.7));
    }
  }
  return { trunk: trunk.build(), leaves: cardsToGeo(cards), perches, h: H, r: o.r };
}

function growPalm(seed, o) {
  const r = mulberry32(seed);
  const trunk = new Batch(); const cards = []; const perches = [];
  const bark = new THREE.Color(0x9a7a58);
  const H = o.h; const lean = new THREE.Vector3(r() - 0.5, 0, r() - 0.5).normalize().multiplyScalar(H * 0.18);
  let prev = new THREE.Vector3(0, -0.2, 0);
  const segs = 10;
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const p = new THREE.Vector3(lean.x * t * t, H * t, lean.z * t * t);
    branchSeg(trunk, prev, p, o.r * (1.1 - t * 0.35) * (i % 2 ? 1.05 : 0.95), o.r * (1.05 - t * 0.35), bark.clone().multiplyScalar(i % 2 ? 1 : 0.85), 8);
    prev = p;
  }
  const top = prev.clone();
  // coconuts
  for (let k = 0; k < 4; k++) { const g = new THREE.SphereGeometry(0.16, 8, 6); const a = k * 1.6; trunk.add(g, new THREE.Matrix4().makeTranslation(top.x + Math.cos(a) * 0.25, top.y - 0.3, top.z + Math.sin(a) * 0.25), 0x5a3d1e); }
  // fronds as drooping strips of cards
  const nF = 9;
  for (let f = 0; f < nF; f++) {
    const yaw = (f / nF) * Math.PI * 2 + r() * 0.3;
    const L = 3.2 + r() * 1.2;
    for (let s = 0; s < 6; s++) {
      const t = (s + 0.5) / 6;
      const p = new THREE.Vector3(Math.sin(yaw) * L * t, 0.6 * t - 1.9 * t * t, Math.cos(yaw) * L * t).add(top);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + t * 1.1, yaw, 0, 'YXZ'));
      const sh = 0.85 + r() * 0.25;
      cards.push({ p, s: 1.25, q, n: new THREE.Vector3(Math.sin(yaw) * 0.4, 0.9, Math.cos(yaw) * 0.4).normalize(), c: [o.leaf[0] * sh, o.leaf[1] * sh, o.leaf[2] * sh] });
    }
    perches.push(new THREE.Vector3(Math.sin(yaw) * L * 0.35, 0.1, Math.cos(yaw) * L * 0.35).add(top));
  }
  return { trunk: trunk.build(), leaves: cardsToGeo(cards, 0.55), perches, h: H, r: o.r };
}

function growCactus(seed) {
  const r = mulberry32(seed);
  const b = new Batch(); const col = new THREE.Color(0x3f7a3a);
  const H = 3 + r() * 2.5;
  const col2 = (g) => { const c = new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3); const pos = g.attributes.position; for (let i = 0; i < pos.count; i++) { const a = Math.atan2(pos.getZ(i), pos.getX(i)); const s = 0.8 + 0.2 * Math.cos(a * 12); c.setXYZ(i, s, s, s); } g.setAttribute('color', c); return g; };
  const capsule = (len, rad) => col2(new THREE.CapsuleGeometry(rad, len, 4, 14));
  b.add(capsule(H, 0.32), new THREE.Matrix4().makeTranslation(0, H / 2, 0), col);
  const arms = 1 + Math.floor(r() * 3);
  for (let k = 0; k < arms; k++) {
    const a = r() * Math.PI * 2, y = H * (0.35 + r() * 0.3), L = 0.6 + r() * 0.4, up = 0.8 + r() * 1.2;
    const dx = Math.cos(a), dz = Math.sin(a);
    const hg = capsule(L, 0.2); hg.rotateZ(Math.PI / 2); hg.rotateY(-a);
    b.add(hg, new THREE.Matrix4().makeTranslation(dx * (0.32 + L / 2), y, dz * (0.32 + L / 2)), col);
    b.add(capsule(up, 0.2), new THREE.Matrix4().makeTranslation(dx * (0.32 + L), y + up / 2, dz * (0.32 + L)), col);
  }
  return { trunk: b.build(), leaves: null, perches: [new THREE.Vector3(0, H + 0.3, 0)], h: H, r: 0.35, noBark: true };
}

const SPECIES = [
  { name: 'oak', make: (s) => growBroadleaf(s, { h: 9, r: 0.32, depth: 3, kids0: 3, leafR: 1.6, leafN: 18, leafS: 1.95, leaf: [0.42, 0.62, 0.26] }), lo: 'round', loCol: 0x41632a },
  { name: 'birch', make: (s) => growBroadleaf(s, { h: 11, r: 0.2, depth: 3, kids0: 3, spread: 0.45, leafR: 1.2, leafN: 15, leafS: 1.5, leaf: [0.62, 0.76, 0.32], bark: 0xe8e4dc }), lo: 'tall', loCol: 0x7a9a3c },
  { name: 'pine', make: (s) => growPine(s, { h: 13, r: 0.3, leaf: [0.2, 0.38, 0.2] }), lo: 'cone', loCol: 0x24452a },
  { name: 'palm', make: (s) => growPalm(s, { h: 8, r: 0.22, leaf: [0.45, 0.66, 0.25] }), lo: 'palm', loCol: 0x4e7a2c },
  { name: 'snowpine', make: (s) => growPine(s, { h: 11, r: 0.28, leaf: [0.95, 0.98, 1.0] }), lo: 'cone', loCol: 0xc8d2d6 },
  { name: 'jungle', make: (s) => growBroadleaf(s, { h: 15, r: 0.45, depth: 3, kids0: 4, spread: 1.0, flat: true, leafR: 2.1, leafN: 18, leafS: 2.5, leaf: [0.25, 0.55, 0.2] }), lo: 'umbrella', loCol: 0x225a24 },
  { name: 'dead', make: (s) => growBroadleaf(s, { h: 8, r: 0.25, depth: 3, kids0: 3, bare: true, leafR: 1, leafN: 0, leafS: 1, leaf: [0, 0, 0], bark: 0x5a4a3c }), lo: 'dead', loCol: 0x4a3e34 },
  { name: 'cactus', make: (s) => growCactus(s), lo: 'none', loCol: 0x3f7a3a },
  { name: 'bush', make: (s) => growBroadleaf(s, { h: 1.6, r: 0.06, depth: 2, kids0: 4, spread: 1.0, leafR: 0.75, leafN: 13, leafS: 1.0, leaf: [0.35, 0.55, 0.22] }), lo: 'bush', loCol: 0x3d5e26 },
  { name: 'cherry', make: (s) => growBroadleaf(s, { h: 7, r: 0.26, depth: 3, kids0: 3, spread: 0.9, leafR: 1.5, leafN: 17, leafS: 1.75, leaf: [1.0, 0.68, 0.82], bark: 0x5a3a30 }), lo: 'round', loCol: 0xe8a0c0 },
  { name: 'autumn', make: (s) => growBroadleaf(s, { h: 9, r: 0.3, depth: 3, kids0: 3, leafR: 1.6, leafN: 18, leafS: 1.9, leaf: [0.95, 0.5, 0.15] }), lo: 'round', loCol: 0xc0601c },
];
export const SP = Object.fromEntries(SPECIES.map((s, i) => [s.name, i]));

function loGeo(kind, h, col) {
  const b = new Batch(); const c = new THREE.Color(col); const bark = new THREE.Color(0x5e4838);
  const ico = (rad) => new THREE.IcosahedronGeometry(rad, 1);
  switch (kind) {
    case 'round': b.add(new THREE.CylinderGeometry(0.2, 0.3, h * 0.55, 5), new THREE.Matrix4().makeTranslation(0, h * 0.27, 0), bark); b.add(ico(h * 0.34), new THREE.Matrix4().makeTranslation(0, h * 0.68, 0), c); b.add(ico(h * 0.24), new THREE.Matrix4().makeTranslation(h * 0.15, h * 0.8, 0.1), c.clone().multiplyScalar(1.1)); break;
    case 'tall': b.add(new THREE.CylinderGeometry(0.12, 0.2, h * 0.7, 5), new THREE.Matrix4().makeTranslation(0, h * 0.35, 0), 0xe0dcd0); { const g = ico(h * 0.22); g.scale(1, 1.6, 1); b.add(g, new THREE.Matrix4().makeTranslation(0, h * 0.68, 0), c); } break;
    case 'cone': b.add(new THREE.CylinderGeometry(0.15, 0.25, h * 0.3, 5), new THREE.Matrix4().makeTranslation(0, h * 0.15, 0), bark); b.add(new THREE.ConeGeometry(h * 0.3, h * 0.82, 8), new THREE.Matrix4().makeTranslation(0, h * 0.57, 0), c); break;
    case 'palm': b.add(new THREE.CylinderGeometry(0.15, 0.24, h, 5), new THREE.Matrix4().makeTranslation(0, h / 2, 0), 0x9a7a58); { const g = new THREE.ConeGeometry(3.2, 1.4, 7); g.rotateX(Math.PI); b.add(g, new THREE.Matrix4().makeTranslation(0, h - 0.2, 0), c); } break;
    case 'umbrella': b.add(new THREE.CylinderGeometry(0.3, 0.5, h * 0.75, 5), new THREE.Matrix4().makeTranslation(0, h * 0.37, 0), bark); { const g = ico(h * 0.38); g.scale(1.2, 0.45, 1.2); b.add(g, new THREE.Matrix4().makeTranslation(0, h * 0.82, 0), c); } break;
    case 'dead': b.add(new THREE.CylinderGeometry(0.1, 0.28, h * 0.8, 5), new THREE.Matrix4().makeTranslation(0, h * 0.4, 0), col); break;
    case 'bush': { const g = ico(0.9); g.scale(1, 0.75, 1); b.add(g, new THREE.Matrix4().makeTranslation(0, 0.6, 0), c); } break;
    default: return null;
  }
  return b.build();
}

// ---------- materials with wind + dithered LOD crossfade ----------
const LOD_VS = (hi) => `
  vec3 _ip = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float _dist = distance(_ip.xz, uCam.xz);
  vFade = smoothstep(uLodR - 5.0, uLodR, _dist);
  float _ph = _ip.x * 0.37 + _ip.z * 0.23;
  float _hk = max(transformed.y, 0.0);
  float _sw = (sin(uTime * 1.3 + _ph) * 0.6 + sin(uTime * 2.1 + _ph * 1.7) * 0.3) * uWindStr * 0.012 * _hk * _hk / (1.0 + _hk * 0.08);
  transformed.x += _sw * uWind.x; transformed.z += _sw * uWind.y;
`;
const LEAF_VS = `
  float _fl = sin(uTime * 5.0 + position.x * 3.1 + position.z * 2.7 + _ph) * 0.05 * uWindStr;
  transformed.y += _fl; transformed.x += _fl * 0.6;
`;
const DITHER = `float _d = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));`;
const lodUni = { uLodR: { value: 60 } };

function treeMat(base, hi, leaf, key) {
  return patch(base, key, {
    uniforms: lodUni,
    vHead: 'uniform float uLodR; varying float vFade;\n',
    vMain: LOD_VS(hi) + (leaf ? LEAF_VS : ''),
    fHead: 'uniform float uLodR; varying float vFade;\n',
    fColor: DITHER + (hi ? 'if (_d < vFade) discard;' : 'if (_d >= vFade) discard;'),
  });
}
function depthMat(leaf, hi) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leaf ? leafTex(0) : null, alphaTest: leaf ? 0.45 : 0 });
  return patch(m, 'treedepth' + (leaf ? 'L' : 'T') + (hi ? 'h' : 'l'), { uniforms: lodUni, vHead: 'uniform float uLodR; varying float vFade;\n', vMain: LOD_VS(hi) + (leaf ? LEAF_VS : '') });
}

export class TreeManager {
  constructor(scene) {
    this.scene = scene;
    this.protos = [];
    const barkM = treeMat(new THREE.MeshStandardMaterial({ map: barkTex(), vertexColors: true, roughness: 0.95 }), true, false, 'barkhi');
    const plainM = treeMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), true, false, 'cactushi');
    const leafM = [0, 1, 2].map((k) => treeMat(new THREE.MeshStandardMaterial({ map: leafTex(k), vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }), true, true, 'leafhi'));
    const loM = treeMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), false, false, 'treelo');
    this.depthT = depthMat(false, true); this.depthL = depthMat(true, true);
    SPECIES.forEach((sp, i) => {
      const variants = [];
      for (let v = 0; v < 2; v++) variants.push(sp.make(1000 + i * 17 + v * 101));
      const pinelike = sp.name === 'pine' || sp.name === 'snowpine';
      const P = { sp, variants, loGeo: loGeo(sp.lo, variants[0].h, sp.loCol), meshes: [], loMesh: null, list: [], hiCount: 0 };
      variants.forEach((vr) => {
        const tm = new THREE.InstancedMesh(vr.trunk, vr.noBark ? plainM : barkM, 512);
        tm.castShadow = true; tm.receiveShadow = true; tm.frustumCulled = false; tm.count = 0; tm.customDepthMaterial = this.depthT;
        scene.add(tm);
        let lm = null;
        if (vr.leaves) { lm = new THREE.InstancedMesh(vr.leaves, leafM[sp.name === 'snowpine' ? 2 : pinelike ? 1 : 0], 512); lm.castShadow = true; lm.receiveShadow = true; lm.frustumCulled = false; lm.count = 0; lm.customDepthMaterial = this.depthL; scene.add(lm); }
        P.meshes.push({ tm, lm, vr });
      });
      if (P.loGeo) { P.loMesh = new THREE.InstancedMesh(P.loGeo, loM, 4096); P.loMesh.frustumCulled = false; P.loMesh.count = 0; P.loMesh.receiveShadow = false; scene.add(P.loMesh); }
      this.protos.push(P);
    });
    this.chunks = new Set(); this.dirtyLo = true; this.hiCenter = new THREE.Vector3(1e9, 0, 0);
    this.hiTrees = [];
    this.setRadius(60);
  }
  setRadius(r) { this.R = r; lodUni.uLodR.value = r; this.hiCenter.x = 1e9; }
  addChunk(ch) { this.chunks.add(ch); this.dirtyLo = true; this.hiCenter.x = 1e9; }
  removeChunk(ch) { this.chunks.delete(ch); this.dirtyLo = true; this.hiCenter.x = 1e9; }

  update(cam) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const setM = (t) => { q.setFromAxisAngle(up, t.rot); s.setScalar(t.s); p.set(t.x, t.y, t.z); return m.compose(p, q, s); };
    if (this.dirtyLo) {
      this.dirtyLo = false;
      const counts = this.protos.map(() => 0);
      for (const ch of this.chunks) for (const t of ch.trees) {
        const P = this.protos[t.proto]; if (!P.loMesh) continue;
        const c = counts[t.proto]; if (c >= P.loMesh.instanceMatrix.count) continue;
        P.loMesh.setMatrixAt(c, setM(t)); counts[t.proto] = c + 1;
      }
      this.protos.forEach((P, i) => { if (P.loMesh) { P.loMesh.count = counts[i]; P.loMesh.instanceMatrix.needsUpdate = true; P.loMesh.visible = counts[i] > 0; } });
    }
    if (cam.distanceToSquared(this.hiCenter) > 64) {
      this.hiCenter.copy(cam);
      const R = this.R + 12, R2 = R * R;
      const counts = this.protos.map((P) => P.meshes.map(() => 0));
      this.hiTrees.length = 0;
      for (const ch of this.chunks) {
        const dxc = ch.ci * CHUNK + CHUNK / 2 - cam.x, dzc = ch.cj * CHUNK + CHUNK / 2 - cam.z;
        if (dxc * dxc + dzc * dzc > (R + 90) * (R + 90)) continue;
        for (const t of ch.trees) {
          const dx = t.x - cam.x, dz = t.z - cam.z; if (dx * dx + dz * dz > R2) continue;
          const P = this.protos[t.proto]; const vi = t.v % P.meshes.length; const M = P.meshes[vi];
          const c = counts[t.proto][vi]; if (c >= 512) continue;
          setM(t); M.tm.setMatrixAt(c, m); if (M.lm) M.lm.setMatrixAt(c, m);
          counts[t.proto][vi] = c + 1;
          this.hiTrees.push(t);
        }
      }
      this.protos.forEach((P, i) => P.meshes.forEach((M, vi) => {
        const c = counts[i][vi]; M.tm.count = c; M.tm.instanceMatrix.needsUpdate = true; M.tm.visible = c > 0;
        if (M.lm) { M.lm.count = c; M.lm.instanceMatrix.needsUpdate = true; M.lm.visible = c > 0; }
      }));
    }
  }
  // world perch points of nearby hi trees
  perchesNear(x, z, rad, out = []) {
    out.length = 0;
    const v = new THREE.Vector3();
    for (const t of this.hiTrees) {
      const dx = t.x - x, dz = t.z - z; if (dx * dx + dz * dz > rad * rad) continue;
      const P = this.protos[t.proto]; const vr = P.meshes[t.v % P.meshes.length].vr;
      const c = Math.cos(t.rot), s = Math.sin(t.rot);
      for (let k = 0; k < vr.perches.length; k += 2) {
        const pp = vr.perches[k];
        out.push({ x: t.x + (pp.x * c + pp.z * s) * t.s, y: t.y + pp.y * t.s, z: t.z + (-pp.x * s + pp.z * c) * t.s, tree: t });
      }
    }
    return out;
  }
  trunkRadius(proto) { return this.protos[proto].variants[0].r; }
}

// ---------- grass / flowers / wheat / reeds ----------
function bladeClump(r, kind) {
  const P = [], C = [], N = [], I = [], UV = [];
  const blades = kind === 'wheat' ? 6 : kind === 'reed' ? 4 : 9;
  for (let b = 0; b < blades; b++) {
    const a = r() * Math.PI * 2, rad = r() * 0.28;
    const bx = Math.cos(a) * rad, bz = Math.sin(a) * rad;
    const h = kind === 'wheat' ? 0.9 + r() * 0.3 : kind === 'reed' ? 1.4 + r() * 0.8 : 0.32 + r() * 0.35;
    const w = kind === 'reed' ? 0.03 : kind === 'wheat' ? 0.022 : 0.024 + r() * 0.016;
    const yaw = r() * Math.PI, lean = (r() - 0.5) * 0.5;
    const dx = Math.cos(yaw), dz = Math.sin(yaw);
    const base = P.length / 3; const segs = 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs; const ww = w * (1 - t * 0.85);
      const off = lean * t * t * h;
      const x = bx + off * dz, z = bz - off * dx, y = t * h;
      P.push(x - dx * ww, y, z - dz * ww, x + dx * ww, y, z + dz * ww);
      const g = 0.45 + t * 0.55;
      if (kind === 'wheat') C.push(0.85 * g, 0.68 * g, 0.32 * g, 0.85 * g, 0.68 * g, 0.32 * g);
      else if (kind === 'reed') C.push(0.45 * g, 0.5 * g, 0.28 * g, 0.45 * g, 0.5 * g, 0.28 * g);
      else { const v = r() * 0.12; C.push((0.36 + v) * g, (0.54 + v * 0.5) * g, 0.2 * g, (0.36 + v) * g, (0.54 + v * 0.5) * g, 0.2 * g); }
      N.push(dz * 0.3, 0.9, -dx * 0.3, dz * 0.3, 0.9, -dx * 0.3);
      UV.push(0, t, 1, t);
      if (s < segs) { const o = base + s * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
    if (kind === 'wheat') { // ear
      const top = base + segs * 2; const ex = bx + lean * h * dz, ez = bz - lean * h * dx;
      const e0 = P.length / 3;
      P.push(ex - 0.03, h, ez, ex + 0.03, h, ez, ex, h + 0.16, ez); C.push(0.95, 0.78, 0.38, 0.95, 0.78, 0.38, 1, 0.85, 0.45); N.push(0, 1, 0, 0, 1, 0, 0, 1, 0); UV.push(0, 1, 1, 1, 0.5, 1.2);
      I.push(e0, e0 + 1, e0 + 2);
    }
  }
  if (kind === 'flower') {
    for (let f = 0; f < 3; f++) {
      const a = r() * 6.28, rad = r() * 0.25, x = Math.cos(a) * rad, z = Math.sin(a) * rad, h = 0.35 + r() * 0.3;
      const base = P.length / 3;
      P.push(x - 0.012, 0, z, x + 0.012, 0, z, x, h, z); C.push(0.25, 0.5, 0.18, 0.25, 0.5, 0.18, 0.3, 0.6, 0.2); N.push(0, 1, 0, 0, 1, 0, 0, 1, 0); UV.push(0, 0, 1, 0, 0.5, 1); I.push(base, base + 1, base + 2);
      const hue = [[1, 0.2, 0.3], [1, 0.85, 0.2], [0.7, 0.35, 1], [1, 1, 1], [1, 0.5, 0.75], [0.3, 0.5, 1]][Math.floor(r() * 6)];
      const c0 = P.length / 3;
      P.push(x, h + 0.02, z);  C.push(1, 0.9, 0.3); N.push(0, 1, 0); UV.push(0.5, 1);
      for (let k = 0; k < 6; k++) { const aa = (k / 6) * 6.28; P.push(x + Math.cos(aa) * 0.07, h, z + Math.sin(aa) * 0.07); C.push(hue[0], hue[1], hue[2]); N.push(0, 1, 0); UV.push(0.5, 1); }
      for (let k = 0; k < 6; k++) I.push(c0, c0 + 1 + ((k + 1) % 6), c0 + 1 + k);
    }
  }
  for (let i = 0; i < C.length; i++) C[i] = Math.pow(C[i], 2.2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(I);
  return g;
}

const grassUni = { uGR: { value: 40 }, uPush: { value: new THREE.Vector4(0, 0, 0, 0) }, uPush2: { value: new THREE.Vector4(0, 0, 0, 0) } };
function grassMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  return patch(m, 'grass', {
    uniforms: grassUni,
    vHead: 'uniform float uGR; uniform vec4 uPush; uniform vec4 uPush2;\n',
    vMain: `
      vec3 _ip = (modelMatrix * instanceMatrix * vec4(0.0,0.0,0.0,1.0)).xyz;
      float _d = distance(_ip.xz, uCam.xz);
      float _k = 1.0 - smoothstep(uGR * 0.6, uGR, _d);
      float _t = uv.y;
      transformed.y *= _k;
      float _ph = _ip.x * 0.7 + _ip.z * 0.5;
      float _w = (sin(uTime * 2.2 + _ph) * 0.6 + sin(uTime * 3.7 + _ph * 1.9) * 0.25 + 0.35) * uWindStr;
      transformed.x += _w * 0.09 * _t * _t * uWind.x; transformed.z += _w * 0.09 * _t * _t * uWind.y;
      vec2 _pd = _ip.xz - uPush.xz; float _pl = length(_pd);
      float _pk = (1.0 - smoothstep(0.0, uPush.w, _pl)) * _t * _t;
      transformed.xz += normalize(_pd + 0.0001) * _pk * 0.45; transformed.y -= _pk * 0.25;
      vec2 _pd2 = _ip.xz - uPush2.xz; float _pl2 = length(_pd2);
      float _pk2 = (1.0 - smoothstep(0.0, uPush2.w, _pl2)) * _t * _t;
      transformed.xz += normalize(_pd2 + 0.0001) * _pk2 * 0.6; transformed.y -= _pk2 * 0.3;
    `,
  });
}

const TILE = 8;
export class GrassSystem {
  constructor(scene) {
    const r = mulberry32(5);
    this.kinds = ['grass', 'flower', 'wheat', 'reed'];
    this.cap = { grass: 26000, flower: 6000, wheat: 9000, reed: 3000 };
    this.per = { grass: 130, flower: 40, wheat: 110, reed: 30 };
    const mat = grassMat();
    this.meshes = {};
    for (const k of this.kinds) {
      const im = new THREE.InstancedMesh(bladeClump(r, k), mat, this.cap[k]);
      im.frustumCulled = false; im.count = 0; im.receiveShadow = true; im.castShadow = false;
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.cap[k] * 3).fill(1), 3);
      scene.add(im); this.meshes[k] = im;
    }
    this.tiles = new Map(); this.center = { x: 1e9, z: 0 };
    this.free = {}; for (const k of this.kinds) { const n = Math.floor(this.cap[k] / this.per[k]); this.free[k] = Array.from({ length: n }, (_, i) => n - 1 - i); }
    this.density = 1; this.R = 40; this.queue = [];
    this.zones = []; // extra explicit grass zones {x0,z0,x1,z1}
    this.mat = mat;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.used = {};
    for (const k of this.kinds) { const im = this.meshes[k]; for (let i = 0; i < this.cap[k]; i++) im.setMatrixAt(i, zero); im.count = 0; this.used[k] = new Set(); }
  }
  takeSlot(k) {
    const f = this.free[k]; if (!f.length) return undefined;
    const slot = f.pop(); this.used[k].add(slot); this.recount(k); return slot;
  }
  recount(k) { let m = -1; for (const s of this.used[k]) if (s > m) m = s; this.meshes[k].count = (m + 1) * this.per[k]; }
  configure(q) { this.density = q.grass; this.R = q.grassR; grassUni.uGR.value = q.grassR; this.center.x = 1e9; for (const [key, t] of this.tiles) this.releaseTile(key, t); this.tiles.clear(); }
  setPush(i, x, z, r) { (i === 0 ? grassUni.uPush : grassUni.uPush2).value.set(x, 0, z, r); }
  kindFor(x, z, h, ny) {
    if (roadDist(x, z) < CORRIDOR + 0.5) return null;
    if (h < WL + 0.25 || ny < 0.8) return null;
    const c = localCoords(x, z);
    switch (c.t) {
      case REG.DESERT: case REG.SNOW: case REG.VOLCANO: case REG.AIRPORT: case REG.RACE: case REG.STUNT: case REG.PORT: case REG.DOWNTOWN: case REG.NEON: case REG.BAZAAR: return null;
      case REG.BEACH: return c.lz > 75 ? 'grass' : null;
      case REG.LAKE: case REG.CAMP: return h > 1.3 ? 'grass' : null;
      case REG.FARM: { const fx = Math.floor((c.lx + 400) / 34), fz = Math.floor((c.lz + 400) / 26); const k = Math.abs(fx * 7 + fz * 13) % 4; return k === 0 ? 'wheat' : k === 3 ? 'wheat' : k === 1 ? 'grass' : null; }
      case REG.FLOWERS: return 'flower';
      case REG.SWAMP: return h < 0.7 ? 'reed' : 'grass';
      case REG.MOUNTAIN: return h < 70 ? 'grass' : null;
      case REG.CANYON: return h > 33 ? 'grass' : null;
      default: return 'grass';
    }
  }
  releaseTile(key, t) {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const [k, slot] of t.slots) {
      const im = this.meshes[k]; const per = this.per[k];
      for (let i = 0; i < per; i++) im.setMatrixAt(slot * per + i, zero);
      im.instanceMatrix.needsUpdate = true;
      this.free[k].push(slot); this.free[k].sort((a, b) => b - a);
      this.used[k].delete(slot); this.recount(k);
    }
  }
  fillTile(tx, tz) {
    const r = mulberry32((tx * 92821) ^ (tz * 68917) ^ 1234);
    const t = { slots: new Map() };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3();
    const used = {};
    const boxes = [];
    query(tx * TILE, tz * TILE, tx * TILE + TILE, tz * TILE + TILE, boxes);
    const solid = boxes.filter((b) => !b.low && b.k === 'box' && b.y1 - b.y0 > 0.3);
    const cx = tx * TILE + TILE / 2, cz = tz * TILE + TILE / 2;
    const ch = heightAt(cx, cz); normalAt(cx, cz, nrm);
    const baseKind = this.kindFor(cx, cz, ch, nrm.y);
    const zoneHit = this.zones.some((zn) => zn.x0 < tx * TILE + TILE && zn.x1 > tx * TILE && zn.z0 < tz * TILE + TILE && zn.z1 > tz * TILE);
    if (!baseKind && !zoneHit) return t;
    const kinds = baseKind === 'grass' ? ['grass', 'flower'] : baseKind ? [baseKind, 'grass'] : ['grass'];
    for (const k of kinds) {
      const per = this.per[k];
      let n = Math.floor(per * this.density * (k === 'flower' && baseKind === 'grass' ? 0.15 : k === 'grass' && baseKind !== 'grass' && baseKind ? 0.3 : 1));
      if (n <= 0) continue;
      const dc = Math.hypot(cx - this.camX, cz - this.camZ);
      if (dc > this.R * 0.5) n = Math.floor(n * 0.55);
      if (n <= 0) continue;
      const slot = this.takeSlot(k); if (slot === undefined) continue;
      t.slots.set(k, slot);
      const im = this.meshes[k];
      let c = 0;
      for (let i = 0; i < per; i++) {
        let ok = i < n;
        let x = tx * TILE + r() * TILE, z = tz * TILE + r() * TILE;
        let h = 0;
        if (ok) {
          h = heightAt(x, z);
          const inZone = this.zones.some((zn) => x > zn.x0 && x < zn.x1 && z > zn.z0 && z < zn.z1);
          if (!inZone) {
            normalAt(x, z, nrm);
            const kk = this.kindFor(x, z, h, nrm.y);
            if (kk !== k && !(k === 'flower' && kk === 'grass') && !(k === 'grass' && kk)) ok = false;
          } else { const zn = this.zones.find((zn) => x > zn.x0 && x < zn.x1 && z > zn.z0 && z < zn.z1); h = zn.y !== undefined ? zn.y : h; }
          if (ok) for (const b of solid) if (x > b.x0 - 0.2 && x < b.x1 + 0.2 && z > b.z0 - 0.2 && z < b.z1 + 0.2 && b.y0 < h + 1) { ok = false; break; }
        }
        if (ok) { q.setFromAxisAngle(up, r() * 6.28); const sc = (0.75 + r() * 0.6) * (dc > this.R * 0.5 ? 1.25 : 1); s.set(sc, sc * (0.8 + r() * 0.4), sc); p.set(x, h - 0.03, z); m.compose(p, q, s); }
        else m.makeScale(0, 0, 0);
        im.setMatrixAt(slot * per + i, m);
        const tint = 0.85 + r() * 0.3; im.instanceColor.setXYZ(slot * per + i, tint, tint * (0.95 + r() * 0.1), tint);
        c++;
      }
      im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
    }
    return t;
  }
  update(cam, budgetTiles = 6) {
    if (this.density <= 0) return;
    const R = this.R; this.camX = cam.x; this.camZ = cam.z;
    const ctx = Math.floor(cam.x / TILE), ctz = Math.floor(cam.z / TILE);
    if (ctx !== this.center.x || ctz !== this.center.z) {
      this.center.x = ctx; this.center.z = ctz;
      const rt = Math.ceil(R / TILE);
      const want = new Set();
      for (let dz = -rt; dz <= rt; dz++) for (let dx = -rt; dx <= rt; dx++) {
        const wx = (ctx + dx + 0.5) * TILE - cam.x, wz = (ctz + dz + 0.5) * TILE - cam.z;
        if (wx * wx + wz * wz > (R + TILE) * (R + TILE)) continue;
        want.add((ctx + dx) + ',' + (ctz + dz));
      }
      for (const [key, t] of this.tiles) if (!want.has(key)) { this.releaseTile(key, t); this.tiles.delete(key); }
      this.queue = [...want].filter((k) => !this.tiles.has(k)).sort((a, b) => {
        const [ax, az] = a.split(',').map(Number), [bx, bz] = b.split(',').map(Number);
        return ((ax - ctx) ** 2 + (az - ctz) ** 2) - ((bx - ctx) ** 2 + (bz - ctz) ** 2);
      });
    }
    let n = 0;
    while (this.queue.length && n < budgetTiles) {
      const key = this.queue.shift(); if (this.tiles.has(key)) continue;
      const [tx, tz] = key.split(',').map(Number);
      this.tiles.set(key, this.fillTile(tx, tz)); n++;
    }
  }
  invalidateArea(x0, z0, x1, z1) {
    for (const [key, t] of this.tiles) {
      const [tx, tz] = key.split(',').map(Number);
      if (tx * TILE > x1 || tx * TILE + TILE < x0 || tz * TILE > z1 || tz * TILE + TILE < z0) continue;
      this.releaseTile(key, t); this.tiles.delete(key);
    }
    this.center.x = 1e9;
  }
}

// ---------- rocks ----------
const rockGeos = [];
export function rockGeo(i) {
  if (!rockGeos.length) {
    for (let k = 0; k < 4; k++) {
      const g = new THREE.IcosahedronGeometry(1, 2); const pos = g.attributes.position; const r = mulberry32(k * 7 + 3);
      const o1 = r() * 10, o2 = r() * 10;
      for (let v = 0; v < pos.count; v++) {
        const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
        const n = 1 + 0.22 * noise2(x * 1.6 + o1, z * 1.6 + y * 0.8 + o2) + 0.1 * noise2(x * 4 + o2, y * 4 + o1);
        pos.setXYZ(v, x * n * (1 + k * 0.1), y * n * (0.55 + r() * 0.05), z * n);
      }
      g.computeVertexNormals();
      rockGeos.push(g);
    }
  }
  return rockGeos[i % rockGeos.length];
}
