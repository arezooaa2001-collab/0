// Detailed shared vegetation geometry (vertex-colour AO, irregular silhouettes) + wind-sway instanced materials
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry, vnoise2 } from '../core/util.js';

const cache = {};
const n3 = (x, y, z, s) => vnoise2(x * 1.7 + z * 0.61 + s, y * 1.7 - z * 0.37 - s, 7) * 2 - 1;
function setColor(g, fn) {
  const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { fn(p.getX(i), p.getY(i), p.getZ(i), n ? n.getX(i) : 0, n ? n.getY(i) : 1, n ? n.getZ(i) : 0, c); a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const clean = g => { if (!g.attributes.normal) g.computeVertexNormals(); const x = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'color'].includes(k)) x.deleteAttribute(k); return x; };
function displace(g0, amt, seed, freq = 1.6) {
  g0.deleteAttribute('normal'); g0.deleteAttribute('uv'); const g = mergeVertices(g0); const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const l = v.length() || 1; const d = 1 + n3(v.x * freq, v.y * freq, v.z * freq, seed) * amt; v.multiplyScalar(d); p.setXYZ(i, v.x, v.y, v.z); void l; }
  g.computeVertexNormals(); return g;
}

/** deciduous crown, unit-ish radius centred at origin; grey AO in vertex colours (instance colour gives hue) */
function crown() {
  const r = mulberry(17), parts = [];
  const blobs = [[0, 0.15, 0, 0.72], [0.45, -0.05, 0.1, 0.5], [-0.42, 0.0, -0.15, 0.52], [0.1, -0.1, 0.48, 0.44], [-0.1, 0.05, -0.5, 0.44], [0.05, 0.55, 0.05, 0.44], [0.35, 0.35, -0.3, 0.38], [-0.3, 0.38, 0.3, 0.38]];
  for (const [x, y, z, s] of blobs) { const g = displace(new THREE.IcosahedronGeometry(s, s > 0.7 ? 2 : 1), 0.22, r() * 10, 3.2); g.translate(x, y, z); parts.push(clean(g)); }
  const g = mergeGeometries(parts);
  return setColor(g, (x, y, z, nx, ny, nz, c) => { const out = Math.min(1, Math.hypot(x, y * 0.8, z) / 0.95); const ao = 0.38 + 0.42 * out + 0.25 * Math.max(0, y + 0.2) + 0.08 * ny; const v = Math.min(1.15, ao) * (0.9 + 0.2 * Math.abs(n3(x * 4, y * 4, z * 4, 3))); c.setRGB(v, v * 1.02, v * 0.95); });
}
/** trunk with three branches, height 1 (scaled per tree), base at 0 */
function trunk() {
  const parts = [clean(new THREE.CylinderGeometry(0.22, 0.38, 1, 8, 2).translate(0, 0.5, 0))];
  const add = (len, r0, ang, rotY, y) => { const b = new THREE.CylinderGeometry(r0 * 0.5, r0, len, 6).translate(0, len / 2, 0); b.rotateZ(ang); b.rotateY(rotY); b.translate(0, y, 0); parts.push(clean(b)); };
  add(0.5, 0.12, 0.85, 0.3, 0.62); add(0.45, 0.11, 0.8, 2.4, 0.7); add(0.4, 0.1, 0.75, 4.3, 0.8);
  const root = new THREE.CylinderGeometry(0.4, 0.55, 0.12, 9).translate(0, 0.06, 0); parts.push(clean(root));
  const g = mergeGeometries(parts);
  return setColor(g, (x, y, z, nx, ny, nz, c) => { const ring = 0.85 + 0.15 * Math.sin(Math.atan2(z, x) * 9 + y * 6); const v = (0.55 + 0.45 * Math.min(1, y)) * ring; c.setRGB(0.42 * v, 0.3 * v, 0.2 * v); });
}
/** pine: stacked drooping tiers, height 1, base at 0 (grey AO) */
function pine() {
  const parts = [], T = 6;
  for (let i = 0; i < T; i++) {
    const t = i / T, r = 1 - t * 0.78, h = 0.3 - t * 0.08, y = 0.1 + t * 0.78;
    const g = new THREE.ConeGeometry(r, h, 11, 2); const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const yy = p.getY(k); if (yy < -h * 0.4) { const a = Math.atan2(p.getZ(k), p.getX(k)); const tip = 0.5 + 0.5 * Math.cos(a * 11); p.setY(k, yy - tip * h * 0.35); p.setX(k, p.getX(k) * (0.92 + tip * 0.12)); p.setZ(k, p.getZ(k) * (0.92 + tip * 0.12)); } }
    g.translate(0, y + h / 2, 0); g.computeVertexNormals(); parts.push(clean(g));
  }
  const g = mergeGeometries(parts);
  return setColor(g, (x, y, z, nx, ny, nz, c) => { const t = y; const tier = (t - 0.1) / 0.78 * T; const f = tier - Math.floor(tier); const v = 0.45 + 0.55 * Math.min(1, f * 1.3) * (0.8 + 0.2 * Math.hypot(x, z)); c.setRGB(v * 0.95, v, v * 0.92); });
}
/** palm, real size ~9.5 m, coloured (instance colour should be ~white) */
function palm() {
  const parts = [], curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.2, 5, 0.1), new THREE.Vector3(1.1, 9.2, 0.4));
  const SEG = 14;
  for (let i = 0; i < SEG; i++) { const a = curve.getPoint(i / SEG), b = curve.getPoint((i + 1) / SEG); const len = a.distanceTo(b); const r0 = 0.3 - i * 0.012; const c = new THREE.CylinderGeometry(r0 * 0.88, r0 * 1.05, len, 8); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); c.applyQuaternion(q); c.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); parts.push(setColor(clean(c), (x, y, z, nx, ny, nz, col) => { const v = 0.7 + 0.3 * Math.sin(y * 9); col.setRGB(0.48 * v, 0.38 * v, 0.27 * v); })); }
  const top = curve.getPoint(1);
  for (let f = 0; f < 9; f++) {
    const ang = f / 9 * Math.PI * 2 + (f % 2) * 0.2, L = 3.6 + (f % 3) * 0.4, N = 7, pos = [], idx = [];
    for (let k = 0; k <= N; k++) { const t = k / N, d = t * L, droop = -Math.pow(t, 1.8) * 2.2 + t * 0.9, w = Math.sin(t * Math.PI) * 0.55 + 0.05; const cx = Math.cos(ang) * d, cz = Math.sin(ang) * d; const px = -Math.sin(ang) * w, pz = Math.cos(ang) * w; pos.push(cx - px, droop - w * 0.25, cz - pz, cx, droop + 0.06, cz, cx + px, droop - w * 0.25, cz + pz); if (k < N) { const o = k * 3; idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4, o + 1, o + 4, o + 2, o + 2, o + 4, o + 5); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.translate(top.x, top.y, top.z); g.computeVertexNormals();
    parts.push(setColor(clean(g), (x, y, z, nx, ny, nz, col) => { const d = Math.hypot(x - top.x, z - top.z) / L; const v = 0.75 + 0.35 * (1 - d); col.setRGB(0.22 * v, 0.5 * v, 0.16 * v); }));
  }
  const coco = new THREE.SphereGeometry(0.2, 8, 6); for (let k = 0; k < 4; k++) { const c = coco.clone().translate(top.x + Math.cos(k * 1.6) * 0.3, top.y - 0.35, top.z + Math.sin(k * 1.6) * 0.3); parts.push(setColor(clean(c), (x, y, z, nx, ny, nz, col) => col.setRGB(0.35, 0.25, 0.12))); }
  const g = mergeGeometries(parts); return g;
}
function cactus() {
  const rib = (g, r) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); const k = 1 + 0.08 * Math.cos(a * 12); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); return g; };
  const parts = [clean(rib(new THREE.CapsuleGeometry(0.45, 3.4, 4, 16).translate(0, 2.15, 0)))];
  for (const [s, y, h] of [[1, 1.7, 1.2], [-1, 2.3, 0.9]]) { const arm = rib(new THREE.CapsuleGeometry(0.28, 0.6, 3, 12)); arm.rotateZ(Math.PI / 2); arm.translate(s * 0.75, y, 0); parts.push(clean(arm)); const up = rib(new THREE.CapsuleGeometry(0.28, h, 3, 12)).translate(s * 1.15, y + h / 2 + 0.2, 0); parts.push(clean(up)); }
  const g = mergeGeometries(parts);
  return setColor(g, (x, y, z, nx, ny, nz, c) => { const a = Math.atan2(z, x); const v = 0.75 + 0.25 * Math.cos(a * 12); c.setRGB(0.3 * v, 0.52 * v, 0.24 * v); });
}
function rock() {
  const g = displace(new THREE.IcosahedronGeometry(1, 2), 0.28, 5, 1.3); const x = clean(g);
  return setColor(x, (px, py, pz, nx, ny, nz, c) => { const v = 0.75 + 0.3 * n3(px * 3, py * 3, pz * 3, 2); const moss = Math.max(0, ny - 0.55) * 1.6; c.setRGB(0.55 * v * (1 - moss * 0.4), 0.53 * v * (1 - moss * 0.1), 0.5 * v * (1 - moss * 0.5)); });
}
function bush() {
  const parts = []; const r = mulberry(99);
  for (let i = 0; i < 3; i++) { const g = displace(new THREE.IcosahedronGeometry(0.5 + r() * 0.2, 1), 0.25, r() * 9, 3); g.translate((r() - 0.5) * 0.8, 0.35 + r() * 0.2, (r() - 0.5) * 0.8); parts.push(clean(g)); }
  const g = mergeGeometries(parts);
  return setColor(g, (x, y, z, nx, ny, nz, c) => { const v = 0.45 + 0.55 * Math.min(1, y / 0.8); c.setRGB(v, v, v * 0.95); });
}
function lowGeos() {
  const g = {};
  g.round = setColor(clean(mergeGeometries([[0, 0.12, 0, 0.75], [0.42, -0.05, 0.1, 0.5], [-0.4, 0.0, -0.15, 0.52], [0.05, 0.45, 0.05, 0.45]].map(([x, y, z, s]) => { const q = new THREE.IcosahedronGeometry(s, 0); q.translate(x, y, z); return q; }))), (x, y, z, nx, ny, nz, c) => { const v = 0.5 + 0.4 * Math.max(0, y + 0.3); c.setRGB(v, v, v); });
  g.pine = setColor(clean(mergeGeometries([0, 1, 2].map(i => new THREE.ConeGeometry(1 - i * 0.28, 0.45, 7).translate(0, 0.22 + i * 0.27, 0)))), (x, y, z, nx, ny, nz, c) => { const v = 0.55 + 0.35 * ny; c.setRGB(v * 0.95, v, v * 0.92); });
  g.trunk = setColor(clean(new THREE.CylinderGeometry(0.22, 0.38, 1, 5).translate(0, 0.5, 0)), (x, y, z, nx, ny, nz, c) => c.setRGB(0.3, 0.21, 0.14));
  g.palm = g.round; g.cactus = setColor(clean(new THREE.CapsuleGeometry(0.45, 3.4, 2, 6).translate(0, 2.15, 0)), (x, y, z, nx, ny, nz, c) => c.setRGB(0.28, 0.48, 0.22));
  g.rock = setColor(clean(new THREE.IcosahedronGeometry(1, 0)), (x, y, z, nx, ny, nz, c) => c.setRGB(0.5, 0.48, 0.45));
  for (const k in g) { g[k].userData.shared = true; g[k].computeBoundingSphere(); }
  return g;
}
export function floraLow() { return cache.lo ||= lowGeos(); }
export function floraGeos() {
  if (cache.g) return cache.g;
  const g = { trunk: trunk(), round: crown(), pine: pine(), palm: palm(), cactus: cactus(), rock: rock(), bush: bush() };
  for (const k in g) { g[k].userData.shared = true; g[k].computeBoundingSphere(); }
  return cache.g = g;
}
/** instanced vegetation material with wind sway (uses U.uTime / U.uWind) */
export function floraMaterial(U, o = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: o.rough ?? 0.85, metalness: 0, side: o.side ?? THREE.FrontSide, flatShading: !!o.flat });
  const amt = o.sway ?? 0.05;
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uWind = U.uWind;
    sh.vertexShader = 'uniform float uTime; uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 _ip = instanceMatrix[3].xz; float _ph = _ip.x * 0.37 + _ip.y * 0.23;
        float _h = max(position.y + ${o.pivot ?? '0.0'}, 0.0);
        float _sw = (sin(uTime * 1.4 + _ph) * 0.7 + sin(uTime * 2.9 + _ph * 1.7) * 0.3) * ${amt.toFixed(3)} * uWind * _h * _h;
        transformed.x += _sw; transformed.z += _sw * 0.6;
      #endif`);
  };
  m.customProgramCacheKey = () => 'flora' + amt + (o.pivot ?? 0);
  m.userData.shared = true;
  return m;
}
