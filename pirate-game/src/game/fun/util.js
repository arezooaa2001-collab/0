// Small shared helpers for the fun features: allocation-free particle puffs, vertex-coloured merged meshes,
// Persian digits and a DOM helper.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function fa(n) { return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]); }
export function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

// one particle without temporary objects (the particle system copies these arrays)
const P = [0, 0, 0], V = [0, 0, 0], C0 = [1, 1, 1, 1], C1 = [1, 1, 1, 0]; const _c = new THREE.Color();
const SP = { p: P, v: V, life: 1, s0: 1, s1: 1, c0: C0, c1: C1, tile: 0, rot: 0, spin: 0, grav: 0, drag: 0, floor: -1e9 };
export function puff(particles, o, x, y, z, vx, vy, vz) {
  const sys = o.additive ? particles.add : particles.normal; if (sys.n >= sys.max) return;
  P[0] = x; P[1] = y; P[2] = z; V[0] = vx; V[1] = vy; V[2] = vz;
  _c.set(o.color ?? 0xffffff); C0[0] = C1[0] = _c.r; C0[1] = C1[1] = _c.g; C0[2] = C1[2] = _c.b;
  if (o.colorEnd !== undefined) { _c.set(o.colorEnd); C1[0] = _c.r; C1[1] = _c.g; C1[2] = _c.b; }
  C0[3] = o.alpha ?? 1; C1[3] = o.alphaEnd ?? 0;
  SP.life = o.life ?? 1; SP.s0 = o.size ?? 1; SP.s1 = SP.s0 * (o.grow ?? 1); SP.tile = o.tile ?? 0; SP.rot = Math.random() * 6.28; SP.spin = (Math.random() * 2 - 1) * (o.spin ?? 1);
  SP.grav = o.gravity ?? 0; SP.drag = o.drag ?? 0; SP.floor = o.floor ?? -1e9;
  sys.spawn(SP);
}

// merge [{ geo, color, m: Matrix4? }] into one vertex-coloured geometry (one draw call)
export function colorGeo(parts) {
  const list = parts.map(({ geo, color, m }) => {
    let g = geo.index ? geo.toNonIndexed() : geo.clone(); if (m) g.applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count; const c = new Float32Array(n * 3); _c.set(color);
    for (let i = 0; i < n; i++) { c[i * 3] = _c.r; c[i * 3 + 1] = _c.g; c[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
  });
  const out = mergeGeometries(list, false); out.computeBoundingSphere(); return out;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
export function mtx(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) { return _m.clone().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)); }
