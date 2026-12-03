// Geometry batching + primitive helpers. All static chunk content is merged per material.
import * as THREE from 'three';

const _m3 = new THREE.Matrix3();
const _v = new THREE.Vector3();
const _c = new THREE.Color();
const _mat = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const DEF_RM = [0.8, 0];

export function mat(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _p.set(x, y, z); _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

export class Batch {
  constructor() { this.parts = []; this.nv = 0; this.ni = 0; }
  // color: hex number | THREE.Color | null (white). Uses geo's own color attr if present (multiplied)
  add(geo, matrix, color = 0xffffff, rm = DEF_RM) {
    const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, col = geo.attributes.color;
    const n = pos.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Float32Array(n * 3), RM = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { RM[i * 2] = rm[0]; RM[i * 2 + 1] = rm[1]; }
    if (color instanceof THREE.Color) _c.copy(color); else _c.setHex(color);
    const m = matrix || _mat.identity();
    _m3.getNormalMatrix(m);
    for (let i = 0; i < n; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(m);
      P[i * 3] = _v.x; P[i * 3 + 1] = _v.y; P[i * 3 + 2] = _v.z;
      if (nor) { _v.fromBufferAttribute(nor, i).applyMatrix3(_m3).normalize(); N[i * 3] = _v.x; N[i * 3 + 1] = _v.y; N[i * 3 + 2] = _v.z; }
      if (uv) { U[i * 2] = uv.getX(i); U[i * 2 + 1] = uv.getY(i); }
      if (col) { C[i * 3] = col.getX(i) * _c.r; C[i * 3 + 1] = col.getY(i) * _c.g; C[i * 3 + 2] = col.getZ(i) * _c.b; }
      else { C[i * 3] = _c.r; C[i * 3 + 1] = _c.g; C[i * 3 + 2] = _c.b; }
    }
    let I;
    if (geo.index) I = Array.from(geo.index.array); else { I = new Array(n); for (let i = 0; i < n; i++) I[i] = i; }
    if (m.determinant() < 0) for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
    this.parts.push({ P, N, U, C, I, n, RM });
    this.nv += n; this.ni += I.length;
    return this;
  }
  get empty() { return this.parts.length === 0; }
  build() {
    if (!this.parts.length) return null;
    const P = new Float32Array(this.nv * 3), N = new Float32Array(this.nv * 3), U = new Float32Array(this.nv * 2), C = new Float32Array(this.nv * 3), RM = new Float32Array(this.nv * 2);
    const I = this.nv > 65535 ? new Uint32Array(this.ni) : new Uint16Array(this.ni);
    let vo = 0, io = 0;
    for (const p of this.parts) {
      P.set(p.P, vo * 3); N.set(p.N, vo * 3); U.set(p.U, vo * 2); C.set(p.C, vo * 3); RM.set(p.RM, vo * 2);
      for (let k = 0; k < p.I.length; k++) I[io + k] = p.I[k] + vo;
      vo += p.n; io += p.I.length;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    g.setAttribute('rm', new THREE.BufferAttribute(RM, 2));
    g.setIndex(new THREE.BufferAttribute(I, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// keys folded into the single 'multi' material with per-vertex roughness/metalness
export const MULTI = { paint: [0.55, 0], rough: [0.92, 0], plastic: [0.4, 0.05], metal: [0.32, 0.85], chrome: [0.12, 1] };

// Multi-material batch set: key -> Batch
export class BatchSet {
  constructor() { this.map = new Map(); }
  get(key) { let b = this.map.get(key); if (!b) { b = new Batch(); this.map.set(key, b); } return b; }
  add(key, geo, matrix, color) { const rm = MULTI[key]; if (rm) this.get('multi').add(geo, matrix, color, rm); else this.get(key).add(geo, matrix, color); }
  // materials: key -> material; returns array of meshes
  build(materials, group, opts = {}) {
    const out = [];
    for (const [key, b] of this.map) {
      const g = b.build(); if (!g) continue;
      const m = materials[key];
      if (!m) { console.warn('missing material', key); continue; }
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = opts.cast !== false && !m.transparent && key !== 'emissive' && key !== 'water';
      mesh.receiveShadow = opts.receive !== false;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      if (group) group.add(mesh);
      out.push(mesh);
    }
    return out;
  }
}

// Box with UVs in metres * scale (good for tiling facades / textures)
export function boxUV(w, h, d, su = 1, sv = 1, opts = {}) {
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const P = [], N = [], U = [], I = [];
  const faces = [
    // normal, u axis, v axis, size u, size v, center offset
    [[1, 0, 0], [0, 0, -1], [0, 1, 0], d, h, hw],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0], d, h, hw],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1], w, d, hh],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1], w, d, hh],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0], w, h, hd],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0], w, h, hd],
  ];
  const skip = opts.skip || '';
  const names = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
  faces.forEach((f, fi) => {
    if (skip.includes(names[fi])) return;
    const [n, ua, va, su_, sv_, off] = f;
    const base = P.length / 3;
    for (let k = 0; k < 4; k++) {
      const a = (k === 1 || k === 2) ? 0.5 : -0.5, b = (k >= 2) ? 0.5 : -0.5;
      P.push(n[0] * off + ua[0] * a * su_ + va[0] * b * sv_, n[1] * off + ua[1] * a * su_ + va[1] * b * sv_, n[2] * off + ua[2] * a * su_ + va[2] * b * sv_);
      N.push(n[0], n[1], n[2]);
      const uu = (a + 0.5) * su_ * su + (opts.u0 || 0), vv = (b + 0.5) * sv_ * sv + (opts.v0 || 0);
      U.push(uu, vv);
    }
    I.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  return g;
}

// quad in XZ plane (facing up) with metre UVs
export function quadXZ(w, d, su = 1, sv = 1) {
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * su, uv.getY(i) * d * sv);
  return g;
}

// Prism roof (gable) along X with ridge height
export function gableRoof(w, d, h, overhang = 0.4) {
  const hw = w / 2 + overhang, hd = d / 2 + overhang;
  const shape = new THREE.Shape();
  shape.moveTo(-hd, 0); shape.lineTo(hd, 0); shape.lineTo(0, h); shape.lineTo(-hd, 0);
  const g = new THREE.ExtrudeGeometry(shape, { depth: hw * 2, bevelEnabled: false });
  g.translate(0, 0, -hw);
  g.rotateY(Math.PI / 2);
  return g;
}

export function cyl(rt, rb, h, seg = 10, open = false) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
  return g;
}

// Tube between two points (cylinder aligned)
const _up = new THREE.Vector3(0, 1, 0);
export function tubeMatrix(a, b, r = 1) {
  const dir = _v.subVectors(b, a); const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(_up, dir.clone().normalize());
  const m = new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), q, new THREE.Vector3(r, len, r));
  return m;
}

export function disposeObject(o) {
  o.traverse((c) => {
    if (c.geometry && !c.geometry.userData.shared) c.geometry.dispose();
  });
}

// Simple deterministic color jitter
export function jitterColor(hex, r, amt = 0.08) {
  const c = new THREE.Color(hex);
  const hsl = {}; c.getHSL(hsl);
  c.setHSL(hsl.h + (r() - 0.5) * amt * 0.3, THREE.MathUtils.clamp(hsl.s + (r() - 0.5) * amt, 0, 1), THREE.MathUtils.clamp(hsl.l + (r() - 0.5) * amt, 0, 1));
  return c;
}
