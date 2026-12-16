// Procedural vegetation, rocks and sea-life decor, built for INSTANCING.
// makeVariant(kind, seed, opts) -> { parts: [{ geometry, material }], radius, height, collider }
//   One merged geometry per material per variant (vertex colours carry all variation), materials shared
//   between variants (and often between kinds). Foliage materials sway with the shared wind (addSway) plus a
//   per-vertex "flutter" attribute (aFlex = metres of flutter) so frond/leaf tips wiggle while bases stay attached.
// lowVariant(kind, seed, opts) -> same shape, <= 60 triangles, for far LOD (null where it makes no sense).
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, clamp, lerp, smoothstep, TAU, hashStr } from '../core/util.js';
import { mat, addSway, glowMat } from '../core/materials.js';
import { rockTexture, makeCanvas, tileNoise } from '../core/textures.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
const _c = new THREE.Color();

export const KINDS = ['palm', 'bananaTree', 'jungleTree', 'pine', 'bush', 'flowers', 'grass', 'fern', 'cactus', 'mushroom', 'rock', 'boulder',
  'pebbles', 'coral', 'seaweed', 'shell', 'starfish', 'iceCrystal', 'crystal', 'driftwood', 'bamboo', 'reeds', 'lavaRock', 'deadTree',
  'flowerTree', 'sunflower'];

// ---------------------------------------------------------------- colour helpers
const C = (h) => new THREE.Color(h);
const hsl = (h, s, l) => new THREE.Color().setHSL(((h % 1) + 1) % 1, clamp(s, 0, 1), clamp(l, 0, 1), THREE.SRGBColorSpace);
const mix = (a, b, t) => new THREE.Color().copy(a).lerp(b, clamp(t, 0, 1));
function tone(c, k, out = new THREE.Color()) { return out.setRGB(c.r * k, c.g * k, c.b * k); }
function jit(c, r, amt = 0.06) { const h = {}; c.getHSL(h, THREE.SRGBColorSpace); return hsl(h.h + (r() - 0.5) * amt * 0.4, h.s + (r() - 0.5) * amt, h.l + (r() - 0.5) * amt); }

// ---------------------------------------------------------------- 3D value noise
function hash3(x, y, z) { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), fx), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), fx), fy),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), fx), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), fx), fy), fz);
}
function fbm3(x, y, z, oct = 3) { let a = 1, f = 1, s = 0, n = 0; for (let i = 0; i < oct; i++) { s += a * vnoise3(x * f, y * f, z * f); n += a; a *= 0.5; f *= 2.03; } return s / n; }

// ---------------------------------------------------------------- materials (cached, shared)
const SWAY = {
  palm: { amount: 0.5, freq: 1.05, heightScale: 0.085 },
  tree: { amount: 0.32, freq: 0.9, heightScale: 0.07 },
  small: { amount: 0.2, freq: 1.6, heightScale: 0.8 },
  kelp: { amount: 0.42, freq: 0.7, heightScale: 0.2 },
};
const FLUTTER = /* glsl */`
{
  vec3 fip = vec3(0.0);
  #ifdef USE_INSTANCING
    fip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  #endif
  float fph = dot(position, vec3(1.7, 0.9, 1.3)) + fip.x * 0.37 + fip.z * 0.29;
  float fl = aFlex * (sin(uTime * 3.3 + fph) * 0.65 + sin(uTime * 5.9 + fph * 1.7) * 0.35) * (0.55 + length(uWind.xz) * 0.65);
  transformed.y += fl;
  transformed.xz += fl * 0.45 * vec2(cos(fph * 1.3), sin(fph * 0.9));
  #ifdef USE_COLOR
  { // colour life: sun-bleached / yellowing tips on some clumps, broad patches of lusher and drier green
    float th = fract(sin(dot(fip.xz, vec2(12.9898, 78.233))) * 43758.5453);
    float green = clamp((vColor.g - max(vColor.r, vColor.b)) * 5.0, 0.0, 1.0);
    vColor.rgb = mix(vColor.rgb, vColor.rgb * vec3(1.3, 1.12, 0.55), clamp(aFlex * 14.0, 0.0, 1.0) * green * th * 0.6);
    vColor.rgb *= 1.0 + sin(fip.x * 0.045 + 1.3) * sin(fip.z * 0.05 + 0.7) * 0.1 * green;
  }
  #endif
}
#include <project_vertex>`;
function applySway(m, profile, key) {
  const p = SWAY[profile];
  addSway(m, { ...p, key });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (sh, rr) => {
    base(sh, rr);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFlex;').replace('#include <project_vertex>', FLUTTER);
  };
  m.customProgramCacheKey = () => `natsway:${key}:${p.amount}:${p.freq}:${p.heightScale}`;
  return m;
}
function emissiveFromVertexColor(m, key) {
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
  m.customProgramCacheKey = () => key;
  return m;
}
const LEAF_LIGHT = `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
  { float bl = max(dot(-geometryViewDir, directionalLights[0].direction), 0.0); bl *= bl;
    reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 1.05, 0.7) * directionalLights[0].color * bl * bl * 0.35; }
#endif`;
// Bright bark/fibre detail map (values ~0.8..1 so vertex colours keep their brightness)
let _barkTex = null;
function barkTexture() {
  if (_barkTex) return _barkTex;
  const W = 128, Hh = 256; const { canvas, ctx } = makeCanvas(W, Hh); const n = tileNoise(W, 8, 3, 77); const r = rng(91);
  const img = ctx.createImageData(W, Hh); const d = img.data;
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const nn = n[(y % W) * W + x]; const fib = Math.sin(x * 0.55 + nn * 9 + Math.sin(y * 0.03) * 2) * 0.5 + 0.5;
    const v = clamp(0.8 + fib * 0.14 + (nn - 0.5) * 0.12, 0, 1) * 255; const o = (y * W + x) * 4; d[o] = v; d[o + 1] = v * 0.99; d[o + 2] = v * 0.97; d[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  for (let k = 0; k < 40; k++) { ctx.strokeStyle = `rgba(60,40,25,${0.08 + r() * 0.1})`; ctx.lineWidth = 1 + r() * 1.5; ctx.beginPath(); const x = r() * W, y = r() * Hh; ctx.moveTo(x, y); ctx.bezierCurveTo(x + (r() - 0.5) * 6, y + 10, x + (r() - 0.5) * 6, y + 20, x + (r() - 0.5) * 4, y + 26 + r() * 30); ctx.stroke(); }
  const t = new THREE.CanvasTexture(canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  return (_barkTex = t);
}
// surface: bark | solid | leaf | shiny | ice | rock | glow ; profile: none | palm | tree | small | kelp
export function natMat(surface, profile = 'none') {
  return mat(`nature:${surface}:${profile}`, () => {
    const o = { vertexColors: true, roughness: 0.85, metalness: 0 };
    let m;
    if (surface === 'bark') m = new THREE.MeshStandardMaterial({ ...o, map: barkTexture(), roughness: 0.92 });
    else if (surface === 'leaf') m = new THREE.MeshStandardMaterial({ ...o, roughness: 0.72, side: THREE.DoubleSide });
    else if (surface === 'shiny') m = new THREE.MeshStandardMaterial({ ...o, roughness: 0.3 });
    else if (surface === 'ice') m = new THREE.MeshStandardMaterial({ ...o, roughness: 0.12, metalness: 0.05, emissive: 0x3a7aa8, emissiveIntensity: 0.28 });
    else if (surface === 'rock') m = new THREE.MeshStandardMaterial({ ...o, map: rockTexture(0xfaf8f4, 41), roughness: 0.93 });
    else if (surface === 'glow') m = emissiveFromVertexColor(new THREE.MeshStandardMaterial({ ...o, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 0.35 }), 'natglow');
    else m = new THREE.MeshStandardMaterial(o);
    m.name = `nature-${surface}-${profile}`;
    if (profile !== 'none' && surface !== 'glow') applySway(m, profile, `${surface}-${profile}`);
    if (surface === 'leaf') {
      // thin foliage: keep the authored (sky-biased) normals on both sides instead of flipping for back faces
      const prev = m.onBeforeCompile; const pk = m.customProgramCacheKey;
      // + sunlight shining through the leaves when the camera looks toward the sun (golden canopies at dusk)
      m.onBeforeCompile = (sh, rr) => { prev.call(m, sh, rr); sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '')).replace('#include <lights_fragment_end>', LEAF_LIGHT); };
      const base = profile !== 'none' ? pk.call(m) : 'natleaf';
      m.customProgramCacheKey = () => base + ':leafN2';
    }
    return m;
  });
}

// ---------------------------------------------------------------- variant builder
const KEEP = ['position', 'normal', 'uv', 'color', 'aFlex'];
const ctx = { i: 0, lx: 0, ly: 0, lz: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, t: 0, w: 0 };
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
function xform(p = [0, 0, 0], r = [0, 0, 0], s = 1) {
  return new THREE.Matrix4().compose(new V3(...p), _q.setFromEuler(_e.set(r[0], r[1], r[2], r[3] || 'XYZ')).clone(), Array.isArray(s) ? new V3(...s) : new V3(s, s, s));
}
class VB {
  constructor() { this.g = new Map(); this.tris = 0; }
  // o: { m | p,r,s, color: hex|Color|fn(c, ctx), flex: number|fn(ctx), uvScale }
  add(material, geo, o = {}) {
    let g = geo.clone();
    const n = g.attributes.position.count;
    if (!g.index) { const ix = new (n > 65535 ? Uint32Array : Uint16Array)(n); for (let i = 0; i < n; i++) ix[i] = i; g.setIndex(new THREE.BufferAttribute(ix, 1)); }
    const fnCol = typeof o.color === 'function', fnFlex = typeof o.flex === 'function';
    const lp = (fnCol || fnFlex) ? Float32Array.from(g.attributes.position.array) : null;
    const m = o.m || (o.p || o.r || o.s ? xform(o.p, o.r, o.s ?? 1) : null);
    if (m) g.applyMatrix4(m);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    else if (o.uvScale) { const uv = g.attributes.uv; for (let i = 0; i < n; i++) uv.setXY(i, uv.getX(i) * o.uvScale, uv.getY(i) * o.uvScale); }
    const P = g.attributes.position.array, N = g.attributes.normal.array, TW = g.attributes.aTW ? g.attributes.aTW.array : null;
    const fill = (i) => {
      ctx.i = i; ctx.x = P[i * 3]; ctx.y = P[i * 3 + 1]; ctx.z = P[i * 3 + 2]; ctx.nx = N[i * 3]; ctx.ny = N[i * 3 + 1]; ctx.nz = N[i * 3 + 2];
      if (lp) { ctx.lx = lp[i * 3]; ctx.ly = lp[i * 3 + 1]; ctx.lz = lp[i * 3 + 2]; }
      if (TW) { ctx.t = TW[i * 2]; ctx.w = TW[i * 2 + 1]; }
    };
    if (o.color !== undefined || !g.attributes.color) {
      const arr = new Float32Array(n * 3); const cc = fnCol ? null : C(o.color ?? 0xffffff);
      for (let i = 0; i < n; i++) {
        if (fnCol) { fill(i); _c.setRGB(1, 1, 1); o.color(_c, ctx); } else _c.copy(cc);
        arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    if (o.flex !== undefined || !g.attributes.aFlex) {
      const arr = new Float32Array(n);
      for (let i = 0; i < n; i++) { if (fnFlex) { fill(i); arr[i] = o.flex(ctx); } else arr[i] = o.flex || 0; }
      g.setAttribute('aFlex', new THREE.BufferAttribute(arr, 1));
    }
    for (const k of Object.keys(g.attributes)) if (!KEEP.includes(k)) g.deleteAttribute(k);
    g.morphAttributes = {};
    if (!this.g.has(material)) this.g.set(material, []);
    this.g.get(material).push(g);
    this.tris += g.index.count / 3;
    return this;
  }
  build() {
    const parts = [];
    for (const [material, list] of this.g) {
      const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      parts.push({ geometry: geo, material });
    }
    return parts;
  }
}

// Mesher: raw triangle soup with per-vertex colour + flex (for leaves, fronds, petals)
class Mesher {
  constructor() { this.p = []; this.c = []; this.f = []; this.i = []; }
  v(p, col, flex = 0) { this.p.push(p.x, p.y, p.z); this.c.push(col.r, col.g, col.b); this.f.push(flex); return this.p.length / 3 - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  get empty() { return this.i.length === 0; }
  // upBias: thin foliage normals are flipped to face the sky and bent upward (soft cartoon lighting)
  geo(upBias = 0.45) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aFlex', new THREE.Float32BufferAttribute(this.f, 1));
    g.setIndex(this.i); g.computeVertexNormals();
    if (upBias !== null) {
      const n = g.attributes.normal;
      for (let i = 0; i < n.count; i++) { let x = n.getX(i), y = n.getY(i), z = n.getZ(i); if (y < 0) { x = -x; y = -y; z = -z; } y += upBias; const l = Math.hypot(x, y, z) || 1; n.setXYZ(i, x / l, y / l, z / l); }
    }
    return g;
  }
  // strip along rows [{p, s, u, w, t}] ; segW columns across ; col(t,w) flex(t,w)
  strip(rows, segW, col, flex, fold = 0) {
    const base = this.p.length / 3; const tmp = new V3();
    for (const row of rows) for (let j = 0; j <= segW; j++) {
      const w = -1 + (2 * j) / segW;
      tmp.copy(row.p).addScaledVector(row.s, w * row.w).addScaledVector(row.u, -fold * Math.abs(w) * row.w);
      this.v(tmp, col(row.t, w), flex(row.t, w));
    }
    const R = segW + 1;
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < segW; j++) { const a = base + i * R + j; this.quad(a, a + R, a + R + 1, a + 1); }
  }
  // folded kite leaflet: base -> tip, widest at `at`
  kite(base, dir, perp, nrm, len, wid, { at = 0.38, fold = 0.3, droop = 0.12, c0, c1, cm, f0 = 0, f1 = 0.05 }) {
    const tip = new V3().copy(base).addScaledVector(dir, len).addScaledVector(UP, -len * droop);
    const m = new V3().copy(base).addScaledVector(dir, len * at).addScaledVector(UP, -len * droop * at * at);
    const l = m.clone().addScaledVector(perp, wid).addScaledVector(nrm, -wid * fold);
    const r = m.clone().addScaledVector(perp, -wid).addScaledVector(nrm, -wid * fold);
    const fm = lerp(f0, f1, at);
    const a = this.v(base, c0, f0), b = this.v(l, cm || c0, fm), c = this.v(tip, c1, f1), d = this.v(r, cm || c0, fm);
    this.tri(a, b, c); this.tri(a, c, d);
  }
}
function rowsFromPath(path, ts, width, upHint = UP, twist = null) {
  const rows = [];
  for (const t of ts) {
    const p = path(t); const T = path(Math.min(1, t + 0.01)).sub(path(Math.max(0, t - 0.01))).normalize();
    let S = new V3().crossVectors(T, upHint); if (S.lengthSq() < 1e-6) S.set(1, 0, 0); S.normalize();
    if (twist) S.applyAxisAngle(T, twist(t));
    const U = new V3().crossVectors(S, T).normalize();
    rows.push({ p, s: S, u: U, w: width(t), t, T });
  }
  return rows;
}

// ---------------------------------------------------------------- geometry primitives
// Tube along path(t) with radius rad(t, angle, ringIndex); ts = ring parameters. aTW = (t, angle).
function tube(path, rad, ts, nR, { uRep = 1, vScale = 0.5 } = {}) {
  if (typeof ts === 'number') { const n = ts; ts = []; for (let i = 0; i <= n; i++) ts.push(i / n); }
  const nL = ts.length - 1; const P = ts.map((t) => path(t)); const T = [];
  for (let i = 0; i <= nL; i++) { const d = new V3().subVectors(P[Math.min(nL, i + 1)], P[Math.max(0, i - 1)]); T.push(d.lengthSq() > 1e-12 ? d.normalize() : UP.clone()); }
  const N = new V3(1, 0, 0); if (Math.abs(T[0].dot(N)) > 0.9) N.set(0, 0, 1);
  N.addScaledVector(T[0], -T[0].dot(N)).normalize();
  const pos = [], uv = [], tw = [], idx = []; let len = 0; const B = new V3(), dir = new V3(), ax = new V3();
  for (let i = 0; i <= nL; i++) {
    if (i > 0) {
      ax.crossVectors(T[i - 1], T[i]); const s = ax.length();
      if (s > 1e-6) N.applyAxisAngle(ax.divideScalar(s), Math.acos(clamp(T[i - 1].dot(T[i]), -1, 1)));
      N.addScaledVector(T[i], -T[i].dot(N)).normalize();
      len += P[i].distanceTo(P[i - 1]);
    }
    B.crossVectors(T[i], N);
    for (let j = 0; j <= nR; j++) {
      const a = (j / nR) * TAU; const rr = rad(ts[i], a, i);
      dir.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      pos.push(P[i].x + dir.x * rr, P[i].y + dir.y * rr, P[i].z + dir.z * rr);
      uv.push((j / nR) * uRep, len * vScale); tw.push(ts[i], a);
    }
  }
  const R = nR + 1;
  for (let i = 0; i < nL; i++) for (let j = 0; j < nR; j++) { const a = i * R + j, b = a + R; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aTW', new THREE.Float32BufferAttribute(tw, 2)); g.setIndex(idx); g.computeVertexNormals();
  const nn = g.attributes.normal;
  for (let i = 0; i <= nL; i++) { const a = i * R, b = a + nR; const x = nn.getX(a) + nn.getX(b), y = nn.getY(a) + nn.getY(b), z = nn.getZ(a) + nn.getZ(b); const l = Math.hypot(x, y, z) || 1; nn.setXYZ(a, x / l, y / l, z / l); nn.setXYZ(b, x / l, y / l, z / l); }
  return g;
}
// Polyline-ish path helper through control points (Catmull-Rom)
function curve(pts) { const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); return (t) => c.getPoint(clamp(t, 0, 1)); }

function icoIndexed(detail) { let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g); return g; }
const _icoCache = new Map();
function ico(detail) { if (!_icoCache.has(detail)) _icoCache.set(detail, icoIndexed(detail)); return _icoCache.get(detail).clone(); }
// soft noisy blob (smooth normals)
function blob(seed, { detail = 1, amp = 0.2, freq = 1.4, sx = 1, sy = 1, sz = 1, flatBottom = null } = {}) {
  const g = ico(detail); const p = g.attributes.position; const o = (seed % 97) * 3.1;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + amp * (fbm3(x * freq + o, y * freq + o * 0.7, z * freq - o, 2) - 0.5) * 2;
    let yy = y * k * sy; if (flatBottom !== null) yy = Math.max(yy, flatBottom);
    p.setXYZ(i, x * k * sx, yy, z * k * sz);
  }
  g.computeVertexNormals();
  return g;
}
// chunky faceted rock (flat normals, non-indexed). Returns geometry with base at y=0 (slightly sunk).
function rockShape(r, { detail = 2, sx = 1, sy = 0.75, sz = 1, cuts = 5, amp = 0.14, freq = 1.3, sink = 0.12, bottom = -0.3 } = {}) {
  const g = ico(detail); const p = g.attributes.position; const o = r() * 50;
  const planes = []; for (let k = 0; k < cuts; k++) { const n = new V3(r() - 0.5, (r() - 0.35) * 1.2, r() - 0.5).normalize(); planes.push({ n, d: r.range(0.6, 0.86) }); }
  const v = new V3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i));
    v.multiplyScalar(1 + amp * (fbm3(v.x * freq + o, v.y * freq, v.z * freq - o, 3) - 0.5) * 2);
    for (const pl of planes) { const dd = v.dot(pl.n) - pl.d; if (dd > 0) v.addScaledVector(pl.n, -dd * 0.92); }
    v.y = Math.max(v.y, bottom);
    p.setXYZ(i, v.x * sx, (v.y - bottom) * sy - sink * sy, v.z * sz);
  }
  const ng = g.toNonIndexed(); ng.computeVertexNormals();
  // spherical-ish uv for the rock detail texture
  const uv = new Float32Array(ng.attributes.position.count * 2); const pp = ng.attributes.position;
  for (let i = 0; i < pp.count; i++) { uv[i * 2] = (Math.atan2(pp.getZ(i), pp.getX(i)) / TAU + 0.5) * 2 * Math.max(sx, sz); uv[i * 2 + 1] = pp.getY(i) * 0.6; }
  ng.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return ng;
}
// per-face colouring for non-indexed geometry: fn(c, cx,cy,cz, nx,ny,nz, faceIndex)
function paintFaces(g, fn) {
  const P = g.attributes.position, N = g.attributes.normal; const n = P.count; const col = new Float32Array(n * 3);
  for (let f = 0; f < n / 3; f++) {
    const a = f * 3; const cx = (P.getX(a) + P.getX(a + 1) + P.getX(a + 2)) / 3, cy = (P.getY(a) + P.getY(a + 1) + P.getY(a + 2)) / 3, cz = (P.getZ(a) + P.getZ(a + 1) + P.getZ(a + 2)) / 3;
    _c.setRGB(1, 1, 1); fn(_c, cx, cy, cz, N.getX(a), N.getY(a), N.getZ(a), f);
    for (let k = 0; k < 3; k++) { col[(a + k) * 3] = _c.r; col[(a + k) * 3 + 1] = _c.g; col[(a + k) * 3 + 2] = _c.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const ao = (y, h = 1, min = 0.62) => min + (1 - min) * smoothstep(0, h, y);

// ---------------------------------------------------------------- shared sub-builders
// Palm-like frond: rachis ribbon + folded leaflet pairs. Adds into Mesher.
function frondInto(M, r, { base, dirH, elev, len, droop, pairs = 15, leafLen, leafW = 0.11, leafDroop = 0.55, c0, c1, crach, flexMax = 0.28, rachW = 0.06, old = false, oldC = null, spread = 0.45 }) {
  const ce = Math.cos(elev), se = Math.sin(elev);
  const path = (s) => new V3().copy(base).addScaledVector(dirH, ce * s * len).addScaledVector(UP, se * s * len - droop * s * s * len);
  const side0 = new V3().crossVectors(dirH, UP).normalize();
  const rows = []; const NR = 8;
  for (let i = 0; i <= NR; i++) {
    const s = i / NR; const p = path(s); const T = path(Math.min(1, s + 0.01)).sub(path(Math.max(0, s - 0.01))).normalize();
    const S = side0.clone(); const U = new V3().crossVectors(S, T).normalize();
    rows.push({ p, s: S, u: U, w: rachW * (1 - s * 0.75), t: s, T });
  }
  M.strip(rows, 2, (t) => mix(crach, c1, t * 0.5), (t) => flexMax * t * t, -0.5);
  for (let k = 0; k < pairs; k++) {
    const s = 0.07 + (0.92 * k) / (pairs - 1);
    const p = path(s); const T = path(Math.min(1, s + 0.01)).sub(path(Math.max(0, s - 0.01))).normalize();
    const S = side0; const U = new V3().crossVectors(S, T).normalize();
    const L = leafLen * (0.3 + 0.7 * Math.sin(Math.PI * clamp(s * 0.95 + 0.08, 0, 1))) * r.range(0.9, 1.1);
    const beta = leafDroop + s * 0.35;
    for (const sd of [-1, 1]) {
      const d = new V3().copy(S).multiplyScalar(sd * Math.cos(beta)).addScaledVector(U, -Math.sin(beta)).addScaledVector(T, spread).normalize();
      const perp = new V3().copy(T).addScaledVector(d, -d.dot(T)).normalize();
      const nrm = new V3().crossVectors(d, perp).normalize(); if (nrm.dot(U) < 0) nrm.negate();
      const lt = r.range(-0.05, 0.05);
      let cc0 = tone(c0, 1 + lt), cc1 = tone(c1, 1 + lt);
      if (old) { cc1 = mix(cc1, oldC, 0.4 + s * 0.6); cc0 = mix(cc0, oldC, s * 0.5); }
      const f0 = flexMax * s * s;
      M.kite(p.clone().addScaledVector(d, rachW * 0.4), d, perp, nrm, L, L * leafW, { at: 0.36, fold: 0.35, droop: 0.12, c0: cc0, c1: cc1, cm: tone(cc0, 0.86), f0, f1: f0 + 0.05 + L * 0.04 });
    }
  }
  return path;
}
// leaves lying on an ellipsoid surface, pointing down-slope (layered foliage look)
function shingles(M, r, c, sx, sy, sz, n, { el0 = -0.4, el1 = 1.2, len, wid, cA, cB, f0 = 0.02, f1 = 0.06, out = 0.96 }) {
  for (let k = 0; k < n; k++) {
    const a = r() * TAU, e = r.range(el0, el1);
    const u = new V3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    const p = c.clone().add(new V3(u.x * sx * out, u.y * sy * out, u.z * sz * out));
    const ns = new V3(u.x / sx, u.y / sy, u.z / sz).normalize();
    const down = new V3(0, -1, 0).addScaledVector(ns, ns.y);
    if (down.lengthSq() < 0.02) down.set(Math.cos(a), 0, Math.sin(a));
    const d = down.normalize().addScaledVector(ns, 0.5).normalize();
    const perp = new V3().crossVectors(ns, d).normalize();
    const col = jit(mix(cA, cB, (e - el0) / (el1 - el0)), r, 0.08);
    M.kite(p.addScaledVector(ns, -len * 0.05), d, perp, ns, len * r.range(0.85, 1.15), wid, { c0: tone(col, 0.85), c1: tone(col, 1.12), cm: col, at: 0.45, droop: 0.04, fold: 0.3, f0, f1 });
  }
}
// cheap bent frond (4 tris) for far LOD
function lodFrond(M, base, dirH, elev, len, droop, w, c0, c1, flex = 0.2) {
  const ce = Math.cos(elev), se = Math.sin(elev);
  const path = (s) => new V3().copy(base).addScaledVector(dirH, ce * s * len).addScaledVector(UP, se * s * len - droop * s * s * len);
  const side = new V3().crossVectors(dirH, UP).normalize();
  const m = path(0.45), tip = path(1);
  const a = M.v(base, c0, 0), l = M.v(m.clone().addScaledVector(side, w).addScaledVector(UP, -w * 0.4), c0, flex * 0.2), rr = M.v(m.clone().addScaledVector(side, -w).addScaledVector(UP, -w * 0.4), c0, flex * 0.2);
  const cm = M.v(path(0.55), mix(c0, c1, 0.5), flex * 0.3), t = M.v(tip, c1, flex);
  M.tri(a, cm, l); M.tri(a, rr, cm); M.tri(l, cm, t); M.tri(cm, rr, t);
}
// little flower head: petals around a centre, facing `n`
function flowerHead(M, r, pos, n, { petals = 5, len = 0.08, wid = 0.4, col, center = 0xffd23f, cup = 0.25, flex = 0.04, centerR = null }) {
  const nn = n.clone().normalize(); const t1 = new V3().crossVectors(nn, Math.abs(nn.y) > 0.9 ? new V3(1, 0, 0) : UP).normalize(); const t2 = new V3().crossVectors(nn, t1);
  const pc = C(col); const a0 = r() * TAU;
  for (let i = 0; i < petals; i++) {
    const a = a0 + (i / petals) * TAU;
    const d = t1.clone().multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a)).addScaledVector(nn, cup).normalize();
    const perp = new V3().crossVectors(nn, d).normalize();
    const L = len * r.range(0.9, 1.1);
    const tip = pos.clone().addScaledVector(d, L);
    const m = pos.clone().addScaledVector(d, L * 0.55);
    const b = M.v(pos.clone().addScaledVector(nn, 0.004), tone(pc, 0.8), flex);
    const lft = M.v(m.clone().addScaledVector(perp, L * wid), pc, flex), rgt = M.v(m.clone().addScaledVector(perp, -L * wid), pc, flex);
    const tp = M.v(tip, tone(pc, 1.12), flex * 1.2);
    M.tri(b, lft, tp); M.tri(b, tp, rgt);
  }
  // centre: small pyramid dome
  const cr = centerR ?? len * 0.32; const cc = C(center); const top = M.v(pos.clone().addScaledVector(nn, cr * 0.8), tone(cc, 1.15), flex);
  const ring = []; for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ring.push(M.v(pos.clone().addScaledVector(t1, Math.cos(a) * cr).addScaledVector(t2, Math.sin(a) * cr).addScaledVector(nn, 0.008), tone(cc, 0.8), flex)); }
  for (let i = 0; i < 6; i++) M.tri(top, ring[i], ring[(i + 1) % 6]);
}
// a ribbon blade (grass / reed / leaf), from base along dir, bending away
function bladeInto(M, base, dirH, { h, w, lean = 0.4, segs = 3, c0, c1, flex = 0.06, twist = 0, fold = 0.25 }) {
  const path = (t) => new V3().copy(base).addScaledVector(dirH, lean * h * t * t).addScaledVector(UP, h * t * (1 - lean * 0.25 * t * t));
  const ts = []; for (let i = 0; i <= segs; i++) ts.push(i / segs);
  const side = new V3().crossVectors(dirH, UP).normalize().applyAxisAngle(UP, twist);
  const rows = ts.map((t) => { const p = path(t); const T = path(Math.min(1, t + 0.01)).sub(path(Math.max(0, t - 0.01))).normalize(); const U = new V3().crossVectors(side, T).normalize(); return { p, s: side, u: U, w: w * (1 - Math.pow(t, 1.6)), t }; });
  M.strip(rows, 2, (t) => mix(c0, c1, t), (t) => flex * t * t, fold);
}

// ================================================================= KIND BUILDERS
// each: (vb, r, o, lod) -> { radius, height, collider }

function palm(vb, r, o, lod) {
  const H = o.height ?? r.range(6.5, 11);
  const bark = natMat('bark', 'palm'), leaf = natMat('leaf', 'palm');
  const la = r() * TAU, lean = r.range(0.06, 0.22) * H, wob = r.range(-0.07, 0.07) * H;
  const ld = new V3(Math.cos(la), 0, Math.sin(la)), lpv = new V3(-ld.z, 0, ld.x);
  const path = (t) => new V3().addScaledVector(ld, lean * Math.pow(t, 1.8)).addScaledVector(lpv, wob * Math.sin(t * Math.PI)).setY(t * H);
  const R0 = 0.17 + H * 0.013; const top = path(1);
  const nF = r.int(7, 10); const fr = [];
  for (let k = 0; k < nF; k++) {
    const young = k < 2;
    fr.push({ az: (k / nF) * TAU + r.range(-0.25, 0.25), elev: young ? r.range(0.65, 1.0) : r.range(-0.15, 0.4), len: H * r.range(0.36, 0.45) * (young ? 0.62 : 1),
      droop: young ? r.range(0.15, 0.3) : r.range(0.45, 0.85), old: !young && r() < 0.2, hue: r.range(-0.015, 0.02), lit: r.range(-0.03, 0.04) });
  }
  const coco = []; const nCoco = o.coconuts === false ? 0 : r.int(2, 5);
  for (let i = 0; i < nCoco; i++) coco.push({ a: r() * TAU, y: r.range(-0.1, 0.12), green: r() < 0.35, s: r.range(0.9, 1.1) });
  const lightC = hsl(0.085, 0.45, 0.62), darkC = hsl(0.075, 0.42, 0.34);
  const crownC = hsl(0.14, 0.35, 0.36);
  let maxReach = 0; for (const f of fr) maxReach = Math.max(maxReach, f.len * Math.cos(Math.min(f.elev, 0.5)) * 0.95);
  const res = { radius: lean + maxReach + 0.3, height: H + 1.0, collider: { r: R0 * 1.3, h: H } };
  if (lod) {
    vb.add(bark, tube(path, (t) => R0 * lerp(1.25, 0.75, t), [0, 0.5, 1], 4), { color: (c, q) => c.copy(mix(lightC, darkC, 0.45)).multiplyScalar(ao(q.y, 1.5)) });
    const M = new Mesher(); const use = fr.filter((f, i) => i >= 2).slice(0, 6);
    for (const f of use) { const d = new V3(Math.cos(f.az), 0, Math.sin(f.az)); lodFrond(M, top.clone().addScaledVector(UP, 0.1), d, f.elev, f.len, f.droop, f.len * 0.22, hsl(0.29 + f.hue, 0.55, 0.3), hsl(0.24 + f.hue, 0.6, 0.46), 0.25); }
    vb.add(leaf, M.geo());
    return res;
  }
  // trunk with ring bands (2 rings per band: narrow light bottom, wide dark lip)
  const nb = Math.max(6, Math.round(H * 1.45)); const ts = [];
  for (let b = 0; b < nb; b++) ts.push(b / nb, (b + 0.8) / nb); ts.push(1);
  const rad = (t, a, i) => {
    const taper = lerp(1, 0.66, t) * (1 + 0.5 * (1 - smoothstep(0, 0.09, t)));
    const band = i === ts.length - 1 ? 1 : (i % 2 === 0 ? 0.9 : 1.09);
    return R0 * taper * band * (1 + 0.035 * Math.sin(a * 3 + i * 1.7));
  };
  vb.add(bark, tube(path, rad, ts, 9, { uRep: 2, vScale: 0.35 }), {
    color: (c, q) => {
      const f = (Math.round(q.t * nb * 10) / 10) % 1; const lip = f > 0.5 ? 1 : 0;
      c.copy(lip ? darkC : lightC);
      const st = vnoise3(Math.cos(q.w) * 2.5, q.t * 6, Math.sin(q.w) * 2.5); c.multiplyScalar((0.88 + st * 0.24) * ao(q.y, 1.3, 0.7));
    },
  });
  // crown bulb + frond sheaths
  vb.add(bark, new THREE.SphereGeometry(R0 * 1.45, 9, 6), { p: [top.x, top.y + 0.02, top.z], s: [1, 0.85, 1], color: (c, q) => c.copy(crownC).multiplyScalar(0.8 + 0.3 * smoothstep(top.y - 0.3, top.y + 0.4, q.y)) });
  for (const cc of coco) {
    const p = top.clone().add(new V3(Math.cos(cc.a) * R0 * 1.6, -R0 * 1.0 + cc.y, Math.sin(cc.a) * R0 * 1.6));
    const base = cc.green ? hsl(0.2, 0.55, 0.38) : hsl(0.07, 0.5, 0.28);
    vb.add(bark, new THREE.SphereGeometry(0.2 * cc.s, 7, 5), { p: [p.x, p.y, p.z], s: [1, 1.08, 1], color: (c, q) => c.copy(base).multiplyScalar(0.75 + 0.45 * smoothstep(p.y - 0.15, p.y + 0.15, q.y)) });
  }
  const M = new Mesher(); const oldC = hsl(0.12, 0.6, 0.48);
  for (const f of fr) {
    const d = new V3(Math.cos(f.az), 0, Math.sin(f.az));
    frondInto(M, r, { base: top.clone().addScaledVector(d, R0 * 0.5).addScaledVector(UP, 0.12), dirH: d, elev: f.elev, len: f.len, droop: f.droop, pairs: 15,
      leafLen: f.len * 0.33, leafW: 0.14, c0: hsl(0.3 + f.hue, 0.6, 0.3 + f.lit), c1: hsl(0.24 + f.hue, 0.68, 0.47 + f.lit), crach: hsl(0.17, 0.45, 0.42), old: f.old, oldC, flexMax: 0.3 });
  }
  vb.add(leaf, M.geo());
  return res;
}

function bananaTree(vb, r, o, lod) {
  const H = o.height ?? r.range(3.2, 4.6);
  const stem = natMat('bark', 'palm'), leaf = natMat('leaf', 'palm');
  const sh = H * 0.62; const R0 = r.range(0.17, 0.22);
  const lean = new V3(r.range(-0.2, 0.2), 0, r.range(-0.2, 0.2));
  const path = (t) => new V3(lean.x * t * t, t * sh, lean.z * t * t);
  const top = path(1);
  const nL = r.int(6, 8); const leaves = [];
  for (let k = 0; k < nL; k++) leaves.push({ az: (k / nL) * TAU + r.range(-0.3, 0.3), elev: r.range(0.55, 1.15), len: r.range(1.7, 2.4) * H / 4, w: r.range(0.24, 0.3) * H / 4, droop: r.range(0.5, 1.1), tear: r() < 0.6 ? r.int(1, 4) : -1, dry: r() < 0.25, tw: r.range(-0.4, 0.4) });
  const bunchAz = r() * TAU;
  const res = { radius: 2.3 * H / 4, height: H + 0.4, collider: { r: R0 * 1.4, h: sh } };
  const stemA = hsl(0.22, 0.45, 0.55), stemB = hsl(0.15, 0.4, 0.42);
  if (lod) {
    vb.add(stem, tube(path, (t) => R0 * lerp(1.2, 0.8, t), [0, 1], 4), { color: (c) => c.copy(stemA) });
    const M = new Mesher();
    for (const lf of leaves.slice(0, 6)) lodFrond(M, top, new V3(Math.cos(lf.az), 0, Math.sin(lf.az)), lf.elev * 0.8, lf.len * 1.1, lf.droop * 0.8, lf.w * 0.5, hsl(0.27, 0.6, 0.33), hsl(0.23, 0.65, 0.48), 0.15);
    vb.add(leaf, M.geo());
    return res;
  }
  vb.add(leaf, tube(path, (t, a) => R0 * lerp(1.25, 0.8, t) * (1 + 0.05 * Math.sin(a * 5 + t * 4)) * (1 + 0.25 * Math.pow(1 - t, 6)), 6, 10), {
    color: (c, q) => { const s = vnoise3(Math.cos(q.w) * 3, q.t * 5, Math.sin(q.w) * 3); const st = Math.sin(q.w * 5 + q.t * 4) > 0.55; c.copy(mix(stemB, stemA, q.t * 0.6 + s * 0.4)); if (st) c.multiplyScalar(0.82); c.multiplyScalar(ao(q.y, 0.8)); },
  });
  const M = new Mesher();
  for (const lf of leaves) {
    const d = new V3(Math.cos(lf.az), 0, Math.sin(lf.az));
    const base = top.clone().addScaledVector(UP, -0.05);
    const ce = Math.cos(lf.elev), se = Math.sin(lf.elev);
    const petL = 0.25;
    const path2 = (s) => new V3().copy(base).addScaledVector(d, ce * s * (lf.len + petL)).addScaledVector(UP, se * s * (lf.len + petL) - lf.droop * s * s * lf.len);
    const t0 = petL / (lf.len + petL);
    const ts = []; for (let i = 0; i <= 9; i++) ts.push(t0 + ((1 - t0) * i) / 9);
    const rows = rowsFromPath(path2, ts, (t) => { const u = (t - t0) / (1 - t0); return lf.w * Math.pow(Math.sin(Math.PI * clamp(u * 0.92 + 0.06, 0, 1)), 0.7) * (u > 0.93 ? 0.6 : 1); }, UP, (t) => lf.tw * t);
    const g0 = lf.dry ? hsl(0.2, 0.5, 0.4) : hsl(0.28, 0.6, 0.36), g1 = lf.dry ? hsl(0.11, 0.55, 0.55) : hsl(0.24, 0.7, 0.52);
    const midC = hsl(0.18, 0.55, 0.62);
    const baseIdx = M.p.length / 3; const segW = 4;
    M.strip(rows, segW, (t, w) => { const u = (t - t0) / (1 - t0); const e = Math.abs(w); const c = mix(g0, g1, u * 0.8 + (1 - e) * 0.15); return e < 0.01 ? mix(c, midC, 0.6) : (e > 0.99 ? tone(c, lf.dry && u > 0.5 ? 0.75 : 0.88) : c); }, (t, w) => 0.18 * t * t + Math.abs(w) * 0.05 * t, -0.35);
    // tears: remove a couple of edge quads -> notch
    if (lf.tear > 0) {
      const R = segW + 1; const rowI = lf.tear + 1; const sideJ = r() < 0.5 ? 0 : segW - 1;
      const a = baseIdx + rowI * R + sideJ;
      const kill = new Set([a, a + R, a + R + 1, a + 1].join(','));
      for (let q = M.i.length - 3; q >= 0; q -= 3) { const tri = [M.i[q], M.i[q + 1], M.i[q + 2]]; if (tri.every((v) => [a, a + R, a + R + 1, a + 1].includes(v))) M.i.splice(q, 3); }
      void kill;
    }
    // petiole/stalk
    const pr = rowsFromPath(path2, [0, t0 * 0.5, t0], () => 0.045);
    M.strip(pr, 2, () => hsl(0.2, 0.45, 0.4), () => 0, -0.6);
  }
  vb.add(leaf, M.geo());
  // banana bunch: stalk hanging down + hands of bananas + purple bud
  const bd = new V3(Math.cos(bunchAz), 0, Math.sin(bunchAz));
  const sp = curve([top.clone().addScaledVector(UP, -0.1), top.clone().addScaledVector(bd, 0.35).addScaledVector(UP, 0.05), top.clone().addScaledVector(bd, 0.55).addScaledVector(UP, -0.4), top.clone().addScaledVector(bd, 0.6).addScaledVector(UP, -1.2)]);
  vb.add(leaf, tube(sp, (t) => 0.045 * (1 - t * 0.3), 6, 5), { color: (c) => c.copy(hsl(0.2, 0.45, 0.38)), flex: (q) => 0.02 * q.t });
  const yel = hsl(0.14, 0.85, 0.58), grn = hsl(0.22, 0.6, 0.45);
  const ripe = r();
  for (let h = 0; h < 3; h++) {
    const t = 0.52 + h * 0.13; const c0 = sp(t); const n = 6 - h;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + h * 0.5;
      const out = new V3(Math.cos(a), 0, Math.sin(a));
      const bp = curve([c0.clone().addScaledVector(out, 0.04), c0.clone().addScaledVector(out, 0.14).addScaledVector(UP, 0.02), c0.clone().addScaledVector(out, 0.2).addScaledVector(UP, 0.12), c0.clone().addScaledVector(out, 0.2).addScaledVector(UP, 0.24)]);
      const col = mix(grn, yel, clamp(ripe + h * 0.1 + r.range(-0.1, 0.1), 0, 1));
      vb.add(leaf, tube(bp, (t2) => 0.038 * Math.pow(Math.sin(Math.PI * clamp(t2 * 0.9 + 0.08, 0, 1)), 0.6), [0, 0.3, 0.65, 1], 5), { color: (c, q) => c.copy(q.t > 0.92 || q.t < 0.05 ? hsl(0.08, 0.5, 0.25) : col), flex: 0.01 });
    }
  }
  const bud = sp(1);
  vb.add(leaf, new THREE.SphereGeometry(0.1, 7, 6), { p: [bud.x, bud.y - 0.08, bud.z], s: [1, 1.7, 1], color: (c, q) => c.copy(hsl(0.93, 0.5, 0.3)).multiplyScalar(0.8 + 0.4 * smoothstep(bud.y - 0.3, bud.y, q.y)), flex: 0.02 });
  return res;
}

function jungleTree(vb, r, o, lod) {
  const H = o.height ?? r.range(11, 17);
  const bark = natMat('bark', 'tree'), leaf = natMat('leaf', 'tree');
  const R0 = r.range(0.38, 0.5) * H / 14;
  const lx = r.range(-0.5, 0.5), lz = r.range(-0.5, 0.5);
  const trunkH = H * 0.72;
  const path = curve([new V3(0, 0, 0), new V3(lx * 0.3, trunkH * 0.35, lz * 0.2), new V3(lx * 0.6, trunkH * 0.7, lz * 0.8), new V3(lx, trunkH, lz)]);
  const top = path(1);
  // canopy clumps in tiers
  const clumps = []; const nb = r.int(4, 6);
  clumps.push({ p: top.clone().add(new V3(0, H * 0.14, 0)), s: H * r.range(0.2, 0.24), sy: 0.55 });
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * TAU + r.range(-0.3, 0.3); const d = H * r.range(0.2, 0.3);
    clumps.push({ p: top.clone().add(new V3(Math.cos(a) * d, r.range(-0.06, 0.08) * H, Math.sin(a) * d)), s: H * r.range(0.14, 0.19), sy: 0.5, a, d });
  }
  for (let i = 0; i < 3; i++) { const a = r() * TAU, d = H * r.range(0.08, 0.16); clumps.push({ p: top.clone().add(new V3(Math.cos(a) * d, H * r.range(0.2, 0.26), Math.sin(a) * d)), s: H * r.range(0.11, 0.15), sy: 0.6 }); }
  const g0 = hsl(0.33 + r.range(-0.02, 0.02), 0.55, 0.26), g1 = hsl(0.27 + r.range(-0.03, 0.03), 0.62, 0.5);
  const barkA = hsl(0.08, 0.24, 0.5), barkB = hsl(0.07, 0.26, 0.34), lichen = hsl(0.22, 0.35, 0.52);
  let rad = 0; for (const c of clumps) rad = Math.max(rad, Math.hypot(c.p.x, c.p.z) + c.s);
  const res = { radius: rad, height: H * 1.05, collider: { r: R0 * 1.4, h: trunkH } };
  const clumpCol = (cl) => (c, q) => { const k = smoothstep(cl.p.y - cl.s * 0.5, cl.p.y + cl.s * 0.5, q.y); c.copy(mix(g0, g1, k * 0.85 + q.ny * 0.15)); };
  if (lod) {
    vb.add(bark, tube(path, (t) => R0 * lerp(1.3, 0.7, t), [0, 0.5, 1], 4), { color: (c) => c.copy(barkA) });
    for (const cl of [clumps[0], clumps[1], clumps[Math.min(3, clumps.length - 1)]]) vb.add(leaf, new THREE.OctahedronGeometry(1, 0), { p: [cl.p.x, cl.p.y, cl.p.z], s: [cl.s * 1.35, cl.s * cl.sy * 1.5, cl.s * 1.35], color: clumpCol(cl) });
    return res;
  }
  vb.add(bark, tube(path, (t, a) => R0 * lerp(1.15, 0.62, t) * (1 + 0.6 * Math.pow(1 - smoothstep(0, 0.12, t), 2)) * (1 + 0.06 * Math.sin(a * 4 + t * 9)), 8, 9, { uRep: 2, vScale: 0.25 }), {
    color: (c, q) => { const n = fbm3(Math.cos(q.w) * 2, q.t * 7, Math.sin(q.w) * 2, 2); c.copy(mix(barkB, barkA, n)); if (n > 0.62) c.lerp(lichen, 0.5); c.multiplyScalar(ao(q.y, 2)); },
  });
  // buttress roots
  const nR = r.int(4, 6);
  for (let i = 0; i < nR; i++) {
    const a = (i / nR) * TAU + r.range(-0.3, 0.3); const len = R0 * r.range(3.2, 4.4), hh = R0 * r.range(3.5, 5);
    const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(len, 0); s.quadraticCurveTo(len * 0.25, hh * 0.15, 0, hh); s.lineTo(0, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: R0 * 0.35, bevelEnabled: true, bevelThickness: R0 * 0.12, bevelSize: R0 * 0.1, bevelSegments: 1, curveSegments: 5 });
    g.translate(R0 * 0.3, -0.05, -R0 * 0.17);
    vb.add(bark, g, { m: new THREE.Matrix4().makeRotationY(-a), color: (c, q) => c.copy(mix(barkB, barkA, 0.5 + q.ny * 0.3)).multiplyScalar(ao(q.y, 1.5, 0.6)) });
  }
  // branches to the outer clumps
  for (const cl of clumps) {
    if (!cl.a) continue;
    const from = path(r.range(0.72, 0.95));
    const bp = curve([from, from.clone().lerp(cl.p, 0.5).add(new V3(0, cl.s * 0.25, 0)), cl.p.clone().add(new V3(0, -cl.s * 0.2, 0))]);
    vb.add(bark, tube(bp, (t) => R0 * 0.38 * (1 - t * 0.55), 4, 5), { color: (c) => c.copy(barkA) });
  }
  for (const cl of clumps) vb.add(leaf, blob(r.int(1, 999), { detail: 1, amp: 0.28, freq: 1.6, sx: cl.s, sy: cl.s * cl.sy, sz: cl.s }), { p: [cl.p.x, cl.p.y, cl.p.z], r: [0, r() * TAU, 0], color: clumpCol(cl), flex: (q) => 0.04 * smoothstep(cl.p.y - cl.s * 0.3, cl.p.y + cl.s * 0.4, q.y) });
  // layered leaves lying on the clumps (scalloped silhouette)
  const M = new Mesher();
  for (const cl of clumps) shingles(M, r, cl.p, cl.s, cl.s * cl.sy, cl.s, 14, { el0: -0.5, el1: 1.3, len: cl.s * 0.5, wid: cl.s * 0.17, cA: tone(g0, 1.25), cB: g1, f0: 0.03, f1: 0.09 });
  // hanging vines with small leaves
  const nV = r.int(3, 6);
  for (let i = 0; i < nV; i++) {
    const cl = clumps[1 + (i % (clumps.length - 1))]; const a = r() * TAU; const s0 = cl.p.clone().add(new V3(Math.cos(a) * cl.s * 0.6, -cl.s * cl.sy * 0.5, Math.sin(a) * cl.s * 0.6));
    const L = r.range(2.5, Math.min(6, s0.y - 1.2));
    if (L < 1.5) continue;
    const vp = curve([s0, s0.clone().add(new V3(r.range(-0.3, 0.3), -L * 0.4, r.range(-0.3, 0.3))), s0.clone().add(new V3(r.range(-0.4, 0.4), -L, r.range(-0.4, 0.4)))]);
    const vc = hsl(0.23, 0.4, 0.3);
    const rows = rowsFromPath(vp, [0, 0.25, 0.5, 0.75, 1], () => 0.035, new V3(1, 0, 0));
    M.strip(rows, 2, () => vc, (t) => 0.02 + t * 0.18, -0.8);
    for (let k = 1; k <= 5; k++) {
      const t = k / 6; const p = vp(t); const sd = k % 2 ? 1 : -1; const d = new V3(sd * 0.7, -0.4, r.range(-0.5, 0.5)).normalize();
      const perp = new V3().crossVectors(d, UP).normalize(); const nrm = new V3().crossVectors(perp, d).normalize();
      M.kite(p, d, perp, nrm, 0.28, 0.09, { c0: hsl(0.3, 0.55, 0.3), c1: hsl(0.27, 0.6, 0.45), at: 0.45, droop: 0.1, f0: 0.02 + t * 0.18, f1: 0.05 + t * 0.2 });
    }
  }
  vb.add(leaf, M.geo());
  return res;
}

function pine(vb, r, o, lod) {
  const H = o.height ?? r.range(5, 9); const snow = !!o.snow;
  const bark = natMat('bark', 'tree'), leaf = natMat('leaf', 'tree');
  const nT = r.int(4, 5); const R = H * r.range(0.26, 0.32); const trunkH = H * 0.18;
  const tiers = [];
  for (let i = 0; i < nT; i++) { const u = i / nT; tiers.push({ y0: trunkH + u * (H - trunkH) * 0.82, h: (H - trunkH) * (0.42 - u * 0.12), rad: R * (1 - u * 0.72) * r.range(0.92, 1.05), rot: r() * TAU }); }
  const dark = hsl(0.42 + r.range(-0.02, 0.02), 0.5, 0.18), light = hsl(0.36 + r.range(-0.02, 0.02), 0.5, 0.38);
  const res = { radius: R * 1.05, height: H, collider: { r: H * 0.035 + 0.12, h: H * 0.6 } };
  const barkC = hsl(0.07, 0.4, 0.42);
  // star-skirt cone: apex at top, jagged drooping rim
  const tierGeo = (t, nS, jag, rimDroop) => {
    const M = new Mesher(); const apex = new V3(0, t.y0 + t.h, 0);
    const ap = M.v(apex, snow ? hsl(0.58, 0.3, 0.92) : light, 0.03);
    const rim = []; const inner = [];
    for (let i = 0; i < nS * 2; i++) {
      const a = t.rot + (i / (nS * 2)) * TAU; const tipV = i % 2 === 0;
      const rr = t.rad * (tipV ? 1 : jag); const y = t.y0 - (tipV ? rimDroop : 0) * t.h;
      rim.push(M.v(new V3(Math.cos(a) * rr, y, Math.sin(a) * rr), tipV ? light : mix(dark, light, 0.4), tipV ? 0.06 : 0.03));
      inner.push(M.v(new V3(Math.cos(a) * rr * 0.55, t.y0 + t.h * 0.05, Math.sin(a) * rr * 0.55), dark, 0.0));
    }
    const n = rim.length;
    for (let i = 0; i < n; i++) { M.tri(ap, rim[(i + 1) % n], rim[i]); M.tri(rim[i], rim[(i + 1) % n], inner[(i + 1) % n]); M.tri(rim[i], inner[(i + 1) % n], inner[i]); }
    return M;
  };
  if (lod) {
    vb.add(bark, new THREE.CylinderGeometry(H * 0.03, H * 0.045, trunkH * 1.2, 4, 1, true), { p: [0, trunkH * 0.6, 0], color: barkC });
    const M = new Mesher();
    for (let i = 0; i < 3; i++) {
      const t = tiers[Math.min(tiers.length - 1, Math.round((i * (tiers.length - 1)) / 2))]; const ap = M.v(new V3(0, t.y0 + t.h * 1.1, 0), snow ? C(0xeef4ff) : light);
      const rim = []; for (let k = 0; k < 6; k++) { const a = t.rot + (k / 6) * TAU; rim.push(M.v(new V3(Math.cos(a) * t.rad, t.y0, Math.sin(a) * t.rad), dark)); }
      for (let k = 0; k < 6; k++) M.tri(ap, rim[(k + 1) % 6], rim[k]);
    }
    vb.add(leaf, M.geo());
    return res;
  }
  vb.add(bark, tube((t) => new V3(0, t * H * 0.85, 0), (t) => H * lerp(0.05, 0.012, t) * (1 + 0.3 * (1 - smoothstep(0, 0.06, t))), 5, 7, { uRep: 1, vScale: 0.4 }), { color: (c, q) => c.copy(barkC).multiplyScalar(ao(q.y, 1.2)) });
  for (const t of tiers) {
    vb.add(leaf, tierGeo(t, r.int(8, 11), 0.74, 0.16).geo());
    if (snow) {
      const s = { ...t, y0: t.y0 + t.h * 0.3, h: t.h * 0.72, rad: t.rad * 0.78, rot: t.rot + 0.2 };
      const M = new Mesher(); const ap = M.v(new V3(0, s.y0 + s.h + 0.04, 0), C(0xffffff), 0.02); const rim = []; const n = 14;
      for (let i = 0; i < n; i++) { const a = s.rot + (i / n) * TAU; const drip = i % 2 === 0 ? 0.18 : 0; rim.push(M.v(new V3(Math.cos(a) * s.rad, s.y0 + s.h * 0.25 - drip * s.h, Math.sin(a) * s.rad), i % 2 ? C(0xdfeaff) : C(0xf4f8ff), 0.04)); }
      for (let i = 0; i < n; i++) M.tri(ap, rim[(i + 1) % n], rim[i]);
      vb.add(leaf, M.geo());
    }
  }
  return res;
}

function bush(vb, r, o, lod) {
  const S = (o.size ?? 1) * r.range(0.7, 1.15);
  const leaf = natMat('leaf', 'small');
  const hue = 0.3 + r.range(-0.04, 0.03);
  const g0 = hsl(hue + 0.03, 0.55, 0.26), g1 = hsl(hue - 0.03, 0.62, 0.5);
  const blobs = [{ p: new V3(0, S * 0.55, 0), s: S * 0.72 }];
  const nb = r.int(2, 4);
  for (let i = 0; i < nb; i++) { const a = (i / nb) * TAU + r.range(-0.4, 0.4); blobs.push({ p: new V3(Math.cos(a) * S * 0.55, S * r.range(0.32, 0.45), Math.sin(a) * S * 0.55), s: S * r.range(0.42, 0.55) }); }
  const col = (c, q) => { const k = smoothstep(0, S * 1.2, q.y); c.copy(mix(g0, g1, k * 0.8 + Math.max(0, q.ny) * 0.25)); };
  const res = { radius: S * 1.15, height: S * 1.3, collider: null };
  if (lod) {
    for (const b of blobs.slice(0, 2)) vb.add(leaf, new THREE.IcosahedronGeometry(1, 0), { p: [b.p.x, b.p.y, b.p.z], s: [b.s, b.s * 0.85, b.s], color: col });
    return res;
  }
  for (const b of blobs) vb.add(leaf, blob(r.int(1, 999), { detail: 1, amp: 0.22, freq: 1.8, sx: b.s, sy: b.s * 0.82, sz: b.s }), { p: [b.p.x, b.p.y, b.p.z], color: col, flex: (q) => 0.025 * smoothstep(0, S, q.y) });
  const M = new Mesher();
  for (const b of blobs) shingles(M, r, b.p, b.s, b.s * 0.82, b.s, 9, { el0: -0.2, el1: 1.3, len: b.s * 0.45, wid: b.s * 0.16, cA: tone(g0, 1.4), cB: tone(g1, 1.05), f0: 0.02, f1: 0.05 });
  if (o.flowers) {
    const pal = [0xff5c8a, 0xffd23f, 0xffffff, 0xff7043, 0xc77dff, 0xff3b3b];
    const fc = [r.pick(pal), r.pick(pal)]; const n = r.int(10, 16);
    for (let k = 0; k < n; k++) {
      const b = blobs[k % blobs.length]; const a = r() * TAU, e = r.range(0.15, 1.2);
      const d = new V3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
      const p = b.p.clone().add(new V3(d.x * b.s * 1.06, d.y * b.s * 0.82 * 1.06, d.z * b.s * 1.06));
      flowerHead(M, r, p, d, { petals: 5, len: S * 0.12, wid: 0.45, col: fc[k % 2], center: 0xffc21a, cup: 0.15, flex: 0.03 });
    }
  }
  vb.add(leaf, M.geo());
  return res;
}

const FLOWER_COLS = [0xff4d6d, 0xff8fab, 0xffd23f, 0xff7b25, 0xb66dff, 0xffffff, 0x5aa9ff, 0xff3bd2, 0xfff07a];
function flowers(vb, r, o) {
  const leaf = natMat('leaf', 'small'); const M = new Mesher();
  const n = r.int(5, 9); const S = o.size ?? 1;
  const stemC = hsl(0.3, 0.5, 0.32), stemC2 = hsl(0.27, 0.55, 0.45);
  const palette = o.colors || [r.pick(FLOWER_COLS), r.pick(FLOWER_COLS), r.pick(FLOWER_COLS)];
  // base leaves
  for (let k = 0; k < r.int(5, 8); k++) { const a = r() * TAU; bladeInto(M, new V3(Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08).multiplyScalar(S), new V3(Math.cos(a), 0, Math.sin(a)), { h: S * r.range(0.16, 0.28), w: S * 0.045, lean: 0.9, segs: 3, c0: hsl(0.32, 0.5, 0.22), c1: hsl(0.28, 0.6, 0.42), flex: 0.02 }); }
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.36 * S; const base = new V3(Math.cos(a) * d, 0, Math.sin(a) * d);
    const h = S * r.range(0.25, 0.55); const la = r() * TAU; const lean = r.range(0.03, 0.12) * S;
    const top = base.clone().add(new V3(Math.cos(la) * lean, h, Math.sin(la) * lean));
    const sp = (t) => base.clone().lerp(top, t).add(new V3(Math.cos(la) * lean * (t * t - t) * 0.5, 0, Math.sin(la) * lean * (t * t - t) * 0.5));
    const rows = rowsFromPath(sp, [0, 0.35, 0.7, 1], () => 0.012 * S);
    M.strip(rows, 2, (t) => mix(stemC, stemC2, t), (t) => 0.035 * t * t, -0.9);
    // stem leaf
    const lt = r.range(0.25, 0.5); const lp = sp(lt); const ld = new V3(Math.cos(la + 2), 0.6, Math.sin(la + 2)).normalize();
    const perp = new V3().crossVectors(ld, UP).normalize(); const nrm = new V3().crossVectors(perp, ld).normalize();
    M.kite(lp, ld, perp, nrm, S * 0.09, S * 0.03, { c0: stemC, c1: stemC2, at: 0.4, droop: 0.2, f0: 0.01, f1: 0.03 });
    const type = r.pick(['daisy', 'round', 'tulip', 'round']); const fc = r.pick(palette);
    const face = new V3(Math.cos(la) * 0.5, 1, Math.sin(la) * 0.5).normalize();
    if (type === 'daisy') flowerHead(M, r, top, face, { petals: r.int(9, 12), len: S * 0.075, wid: 0.18, col: fc, center: 0xffb81a, cup: 0.1, flex: 0.04, centerR: S * 0.025 });
    else if (type === 'round') flowerHead(M, r, top, face, { petals: 5, len: S * 0.07, wid: 0.5, col: fc, center: r.pick([0xffd23f, 0x7a3b12, 0xffffff]), cup: 0.25, flex: 0.04 });
    else { flowerHead(M, r, top, face, { petals: 3, len: S * 0.08, wid: 0.5, col: fc, center: 0xffe066, cup: 1.1, flex: 0.04, centerR: S * 0.018 }); flowerHead(M, r, top.clone().addScaledVector(face, 0.005), face, { petals: 3, len: S * 0.07, wid: 0.5, col: fc, center: 0xffe066, cup: 1.6, flex: 0.04, centerR: S * 0.012 }); }
  }
  vb.add(leaf, M.geo());
  return { radius: 0.5 * S, height: 0.6 * S, collider: null };
}

function grass(vb, r, o) {
  const leaf = natMat('leaf', 'small'); const M = new Mesher();
  const S = o.size ?? 1; const n = r.int(10, 16);
  const hue = 0.27 + r.range(-0.03, 0.03); const dry = o.dry ?? (r() < 0.15);
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = r() * 0.12 * S; const dir = new V3(Math.cos(a), 0, Math.sin(a));
    const yellow = dry || r() < 0.12;
    bladeInto(M, dir.clone().multiplyScalar(d), dir, { h: S * r.range(0.35, 0.75), w: S * r.range(0.025, 0.04), lean: r.range(0.25, 0.7), segs: 3, c0: hsl(hue + 0.03, 0.55, 0.3), c1: yellow ? hsl(0.14, 0.6, 0.6) : hsl(hue - 0.02, 0.62, 0.5 + r.range(-0.05, 0.08)), flex: 0.06 * S, twist: r.range(-0.4, 0.4) });
  }
  vb.add(leaf, M.geo());
  return { radius: 0.45 * S, height: 0.75 * S, collider: null };
}

function fern(vb, r, o) {
  const leaf = natMat('leaf', 'small'); const M = new Mesher(); const S = o.size ?? 1;
  const n = r.int(7, 10); const hue = 0.33 + r.range(-0.02, 0.02);
  for (let k = 0; k < n; k++) {
    const az = (k / n) * TAU + r.range(-0.2, 0.2); const d = new V3(Math.cos(az), 0, Math.sin(az));
    frondInto(M, r, { base: new V3(0, 0.02, 0).addScaledVector(d, 0.05), dirH: d, elev: r.range(0.7, 1.05), len: S * r.range(0.75, 1.05), droop: r.range(0.6, 0.9), pairs: 12, leafLen: S * 0.2, leafW: 0.17, leafDroop: 0.2, spread: 0.3,
      c0: hsl(hue + 0.02, 0.55, 0.28), c1: hsl(hue - 0.04, 0.62, 0.48), crach: hsl(0.25, 0.45, 0.35), flexMax: 0.1, rachW: 0.02 });
  }
  // fiddleheads
  for (let k = 0; k < r.int(1, 2); k++) {
    const a = r() * TAU; const b = new V3(Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06); const hh = S * 0.22; const cr = S * 0.045;
    const fp = (t) => { if (t < 0.6) return b.clone().add(new V3(0, (t / 0.6) * hh, 0)); const u = (t - 0.6) / 0.4; const ang = u * 1.6 * TAU; const rr = cr * (1 - u * 0.7); return b.clone().add(new V3(Math.sin(ang) * rr * Math.cos(a), hh + cr - Math.cos(ang) * rr, Math.sin(ang) * rr * Math.sin(a))); };
    vb.add(leaf, tube(fp, (t) => 0.016 * S * (1 - t * 0.55), 28, 4), { color: (c, q) => c.copy(mix(hsl(0.3, 0.5, 0.32), hsl(0.24, 0.55, 0.52), q.t)), flex: (q) => 0.02 * q.t });
  }
  vb.add(leaf, M.geo());
  return { radius: 0.9 * S, height: 0.8 * S, collider: null };
}

function cactus(vb, r, o, lod) {
  const solid = natMat('solid'); const H = o.height ?? r.range(2.4, 4.6); const R = H * r.range(0.085, 0.11);
  const ribs = 10; const g0 = hsl(0.36, 0.45, 0.3), g1 = hsl(0.3, 0.5, 0.52);
  const ribR = (Rb, dome) => (t, a) => { const top = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, t - dome) / (1 - dome), 2))); return Rb * (1 + 0.075 * Math.cos(a * ribs)) * (t > dome ? Math.max(top, 0.0) : 1); };
  const ribCol = (c, q) => { const ridge = Math.cos(q.w * ribs) * 0.5 + 0.5; c.copy(mix(g0, g1, ridge * 0.8 + 0.1)).multiplyScalar(ao(q.y, 0.8, 0.7)); };
  const arms = []; const na = o.arms ?? r.int(1, 3);
  for (let i = 0; i < na; i++) arms.push({ a: (i / Math.max(1, na)) * TAU + r.range(-0.5, 0.5) + (i === 0 ? 0 : Math.PI * 0.3), y: H * r.range(0.3, 0.55), out: R * r.range(1.9, 2.6), up: H * r.range(0.25, 0.42) });
  const res = { radius: R * 3.2, height: H, collider: { r: R * 1.1, h: H } };
  if (lod) {
    vb.add(solid, tube((t) => new V3(0, t * H, 0), (t) => (t > 0.99 ? 0.001 : R * (t > 0.8 ? 0.85 : 1)), [0, 0.86, 1], 5), { color: (c, q) => c.copy(mix(g0, g1, 0.5 + 0.4 * Math.cos(q.w * 5))) });
    for (const am of arms.slice(0, 2)) { const d = new V3(Math.cos(am.a), 0, Math.sin(am.a)); const ap = curve([d.clone().multiplyScalar(R * 0.3).setY(am.y), d.clone().multiplyScalar(am.out).setY(am.y + R * 0.4), d.clone().multiplyScalar(am.out).setY(am.y + am.up)]); vb.add(solid, tube(ap, (t) => (t > 0.99 ? 0.001 : R * 0.6), [0, 0.5, 1], 4), { color: g1 }); }
    return res;
  }
  const ts = [0, 0.05, 0.25, 0.5, 0.7, 0.82, 0.88, 0.93, 0.97, 1];
  vb.add(solid, tube((t) => new V3(0, t * H, 0), ribR(R, 0.86), ts, ribs * 2), { color: ribCol });
  const M = new Mesher(); const spine = C(0xfff6d8);
  const addSpines = (path, Rb, n) => { for (let k = 0; k < n; k++) { const t = r.range(0.08, 0.9); const a = (Math.floor(r() * ribs) / ribs) * TAU; const p = path(t); const d = new V3(Math.cos(a), 0, Math.sin(a)); const b = p.clone().addScaledVector(d, Rb * 1.07); const tp = b.clone().addScaledVector(d, Rb * 0.18).add(new V3(0, Rb * 0.08, 0)); const s = new V3(-d.z, 0, d.x).multiplyScalar(Rb * 0.04); M.tri(M.v(b.clone().add(s), spine), M.v(tp, spine), M.v(b.clone().sub(s), spine)); } };
  addSpines((t) => new V3(0, t * H, 0), R, 40);
  const fl = [0xff6fae, 0xff8fc8, 0xffd0e4];
  const flowerAt = (p, Rb) => { for (let k = 0; k < r.int(1, 3); k++) { const a = r() * TAU; const q = p.clone().add(new V3(Math.cos(a) * Rb * 0.45, -Rb * 0.05, Math.sin(a) * Rb * 0.45)); flowerHead(M, r, q, new V3(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5), { petals: 6, len: Rb * 0.45, wid: 0.4, col: r.pick(fl), center: 0xffe066, cup: 0.6 }); } };
  flowerAt(new V3(0, H * 0.985, 0), R);
  for (const am of arms) {
    const d = new V3(Math.cos(am.a), 0, Math.sin(am.a)); const Ra = R * 0.62;
    const ap = curve([d.clone().multiplyScalar(R * 0.3).setY(am.y), d.clone().multiplyScalar(am.out * 0.8).setY(am.y + Ra * 0.15), d.clone().multiplyScalar(am.out).setY(am.y + Ra * 1.4), d.clone().multiplyScalar(am.out).setY(am.y + am.up)]);
    vb.add(solid, tube(ap, ribR(Ra, 0.85), [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.85, 0.92, 0.97, 1], ribs * 2), { color: ribCol });
    addSpines(ap, Ra, 10);
    if (r() < 0.75) flowerAt(ap(1).add(new V3(0, -Ra * 0.05, 0)), Ra);
  }
  vb.add(natMat('leaf'), M.geo());
  return res;
}

const SPOT = new THREE.SphereGeometry(1, 8, 3, 0, TAU, 0, Math.PI / 2);
function mushroom(vb, r, o, lod) {
  const solid = natMat('solid'); const glow = !!o.glow; const glowM = natMat('glow');
  const H = o.height ?? r.range(2, 4.5);
  const capC = o.color != null ? C(o.color) : hsl(0.0 + r.range(-0.01, 0.025), 0.78, 0.5);
  const res = { radius: H * 0.6, height: H * 1.05, collider: { r: H * 0.1, h: H } };
  const one = (pos, h, flatness, lean, small) => {
    const capR = h * r.range(0.42, 0.55) * (flatness > 0.5 ? 1.1 : 1); const capH = capR * lerp(0.75, 0.4, flatness); const stemR = h * 0.1;
    const top = new V3(pos.x + lean.x * h, pos.y + h, pos.z + lean.z * h);
    const sp = (t) => new V3(pos.x + lean.x * h * t * t, pos.y + t * h * 0.97, pos.z + lean.z * h * t * t);
    if (lod) {
      vb.add(solid, new THREE.CylinderGeometry(stemR * 0.9, stemR * 1.2, h, 5, 1, true), { p: [pos.x + lean.x * h * 0.5, pos.y + h / 2, pos.z + lean.z * h * 0.5], color: 0xf3e6cc });
      vb.add(solid, new THREE.ConeGeometry(capR, capH * 1.2, 7, 1), { p: [top.x, top.y + capH * 0.3, top.z], color: capC });
      return;
    }
    const stemCol = C(0xfff6e4), stemCol2 = C(0xe6d4b0);
    vb.add(solid, tube(sp, (t, a) => stemR * (1 + 0.55 * Math.pow(1 - t, 3) - 0.08 * Math.sin(t * Math.PI)) * (1 + 0.04 * Math.sin(a * 5)), 6, 10), { color: (c, q) => { c.copy(mix(stemCol2, stemCol, smoothstep(0, 0.4, q.t))); c.multiplyScalar(0.92 + 0.08 * Math.sin(q.w * 10)); } });
    // skirt ring
    if (!small) { const p = sp(0.7); const sk = new THREE.CylinderGeometry(stemR * 0.95, stemR * 1.75, h * 0.1, 20, 1, true); const pp = sk.attributes.position; for (let i = 0; i < pp.count; i++) if (pp.getY(i) < 0) { const a = Math.atan2(pp.getZ(i), pp.getX(i)); pp.setY(i, pp.getY(i) + Math.sin(a * 9) * h * 0.02); } sk.computeVertexNormals(); vb.add(solid, sk, { p: [p.x, p.y, p.z], color: (c, q) => c.copy(stemCol).multiplyScalar(0.8 + 0.2 * (Math.sin(Math.atan2(q.lz, q.lx) * 9) * 0.5 + 0.5)) }); }
    // cap: lathe dome with curled rim
    const prof = [new THREE.Vector2(capR * 0.88, -capH * 0.14), new THREE.Vector2(capR * 0.98, -capH * 0.11)]; const N = small ? 6 : 9;
    for (let i = N; i >= 0; i--) { const u = i / N; const a = u * Math.PI * 0.5; prof.push(new THREE.Vector2(Math.sin(a) * capR * (1 + 0.04 * Math.sin(u * 3)) + 0.0001, Math.cos(a) * capH)); }
    const capG = new THREE.LatheGeometry(prof, small ? 12 : 18);
    const tilt = [lean.z * 0.6, 0, -lean.x * 0.6];
    const capCol2 = tone(capC, 1.25), capCol0 = tone(capC, 0.72);
    vb.add(solid, capG, { p: [top.x, top.y, top.z], r: tilt, color: (c, q) => { const k = q.ly / capH; c.copy(k < 0 ? capCol0 : mix(capC, capCol2, k)); } });
    // gills underside
    const gp = [new THREE.Vector2(stemR * 0.9, -capH * 0.05), new THREE.Vector2(capR * 0.88, -capH * 0.14)];
    const gG = new THREE.LatheGeometry(gp, 24);
    const gillA = glow ? C(0x5fe0ff) : C(0xf0dcc0), gillB = glow ? C(0x1f6fd0) : C(0xc4a582);
    vb.add(glow ? glowM : solid, gG, { p: [top.x, top.y, top.z], r: tilt, color: (c, q) => { const a = Math.atan2(q.lz, q.lx); c.copy(Math.sin(a * 12) > 0 ? gillA : gillB); if (glow) c.multiplyScalar(0.55 + 0.45 * smoothstep(stemR, capR, Math.hypot(q.lx, q.lz))); } });
    // spots
    const nS = small ? r.int(3, 5) : r.int(7, 12); const m = xform([top.x, top.y, top.z], tilt, 1);
    for (let k = 0; k < nS; k++) {
      const a = r() * TAU, el = r.range(0.12, 1.25) * (k === 0 ? 0 : 1); const sr = capR * r.range(0.09, 0.16) * (k === 0 ? 1.3 : 1);
      const ny = Math.cos(el), nr = Math.sin(el);
      const p = new V3(Math.cos(a) * nr * capR, ny * capH, Math.sin(a) * nr * capR);
      const n = new V3(p.x / (capR * capR), p.y / (capH * capH), p.z / (capR * capR)).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(UP, n);
      const sm = new THREE.Matrix4().compose(p.clone().addScaledVector(n, -sr * 0.12), q, new V3(sr, sr * 0.28, sr)); sm.premultiply(m);
      vb.add(glow ? glowM : solid, SPOT, { m: sm, color: glow ? C(0xa8e8ff).multiplyScalar(0.55) : C(0xfffbf0) });
    }
  };
  const lean = new V3(r.range(-0.12, 0.12), 0, r.range(-0.12, 0.12));
  one(new V3(0, 0, 0), H, r(), lean, false);
  if (!lod && o.babies !== false) {
    const nb = r.int(0, 2);
    for (let i = 0; i < nb; i++) { const a = r() * TAU; const d = H * r.range(0.4, 0.6); one(new V3(Math.cos(a) * d, 0, Math.sin(a) * d), H * r.range(0.22, 0.38), r(), new V3(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15), true); }
  }
  return res;
}

// ---------------------------------------------------------------- rocks
const ROCK = {
  beach: { base: 0xb9ab98, alt: 0xd6c8b2, dark: 0x8a7d6c, cuts: 3, amp: 0.12, sy: 0.6 },
  cliff: { base: 0x9a948c, alt: 0xb4aea4, dark: 0x6e6a64, cuts: 6, amp: 0.14, sy: 0.85, moss: 0.55, strata: true },
  volcanic: { base: 0x4a4550, alt: 0x6a6270, dark: 0x2a2630, cuts: 5, amp: 0.2, sy: 0.7 },
  ice: { base: 0xbfe2f5, alt: 0xe6f6ff, dark: 0x7fb4d6, cuts: 7, amp: 0.08, sy: 0.8, ice: true },
  moss: { base: 0x8d8a80, alt: 0xa29e92, dark: 0x66635c, cuts: 4, amp: 0.15, sy: 0.7, moss: 0.42 },
};
function rockInto(vb, r, style, size, { detail = 2, pos = [0, 0, 0], rot = 0, lod = false, sy = null } = {}) {
  const st = ROCK[style] || ROCK.cliff;
  const sx = size * r.range(0.85, 1.15), sz = size * r.range(0.8, 1.1), syy = size * (sy ?? st.sy) * r.range(0.85, 1.2);
  const g = rockShape(r, { detail: lod ? 0 : detail, sx, sy: syy, sz, cuts: lod ? 2 : st.cuts, amp: st.amp });
  const base = C(st.base), alt = C(st.alt), dark = C(st.dark);
  const moss0 = hsl(0.25, 0.5, 0.34), moss1 = hsl(0.21, 0.6, 0.5); const o = r() * 40;
  const top = syy * 1.0;
  paintFaces(g, (c, x, y, z, nx, ny, nz, f) => {
    const n = fbm3(x * 0.9 / size + o, y * 0.9 / size, z * 0.9 / size, 2);
    c.copy(mix(base, alt, n * 1.3 - 0.2 + ny * 0.25));
    if (st.strata) { const b = Math.sin((y / size) * 9 + n * 3); if (b > 0.65) c.lerp(dark, 0.35); }
    const crack = Math.abs(vnoise3(x * 2.2 / size + o, y * 2.2 / size, z * 2.2 / size) - 0.5);
    if (!lod && crack < 0.035) c.lerp(dark, 0.7);
    c.multiplyScalar(lerp(0.88, 1.08, hash3(f, 7, 3)) * ao(y, top * 0.5, 0.72));
    if (st.moss && ny > st.moss + (n - 0.5) * 0.5) c.copy(mix(moss0, moss1, n + ny * 0.3)).multiplyScalar(lerp(0.9, 1.08, hash3(f, 1, 9)));
    if (st.ice) { c.lerp(C(0xffffff), smoothstep(0.55, 0.95, ny) * 0.6); }
  });
  vb.add(natMat(st.ice ? 'ice' : 'rock'), g, { m: xform(pos, [0, rot, 0], 1), uvScale: 1 });
  return { sx, sy: syy, sz };
}
function rock(vb, r, o, lod) {
  const style = o.style || r.pick(['beach', 'cliff', 'moss']);
  const size = (o.size ?? 1) * r.range(0.7, 1.4);
  const d = rockInto(vb, r, style, size, { detail: size > 0.9 ? 2 : 1, lod, rot: r() * TAU });
  // small companion stones
  if (!lod && style !== 'ice' && r() < 0.6) for (let i = 0; i < r.int(1, 2); i++) { const a = r() * TAU; const s = size * r.range(0.22, 0.35); rockInto(vb, r, style, s, { detail: 0, pos: [Math.cos(a) * (d.sx + s * 0.5), 0, Math.sin(a) * (d.sz + s * 0.5)] }); }
  const rr = Math.max(d.sx, d.sz);
  return { radius: rr * 1.4, height: d.sy, collider: { r: rr * 0.85, h: d.sy } };
}
function boulder(vb, r, o, lod) {
  const style = o.style || r.pick(['cliff', 'moss', 'beach']);
  const size = o.size ?? r.range(1.6, 3.0);
  const d = rockInto(vb, r, style, size, { detail: 2, lod, rot: r() * TAU, sy: r.range(0.75, 1.0) });
  if (!lod) {
    for (let i = 0; i < r.int(2, 4); i++) { const a = r() * TAU; const s = size * r.range(0.15, 0.3); rockInto(vb, r, style, s, { detail: 1, pos: [Math.cos(a) * (d.sx * 0.95 + s * 0.3), 0, Math.sin(a) * (d.sz * 0.95 + s * 0.3)], rot: r() * TAU }); }
    if (style !== 'ice' && style !== 'volcanic') {
      const leaf = natMat('leaf', 'small'); const M = new Mesher();
      for (let k = 0; k < r.int(1, 3); k++) { const a = r() * TAU; const p = new V3(Math.cos(a) * d.sx * 1.02, 0, Math.sin(a) * d.sz * 1.02); for (let b = 0; b < 6; b++) { const aa = r() * TAU; const dir = new V3(Math.cos(aa), 0, Math.sin(aa)); bladeInto(M, p.clone().addScaledVector(dir, 0.05), dir, { h: r.range(0.3, 0.55), w: 0.035, lean: 0.5, c0: hsl(0.3, 0.55, 0.22), c1: hsl(0.25, 0.6, 0.48), flex: 0.05 }); } }
      vb.add(leaf, M.geo());
    }
  }
  const rr = Math.max(d.sx, d.sz);
  return { radius: rr * 1.3, height: d.sy, collider: { r: rr * 0.9, h: d.sy } };
}
function pebbles(vb, r, o) {
  const n = r.int(6, 12); const S = o.size ?? 1; const cols = [0x9d9890, 0xc9bfae, 0x6f7378, 0xe8e2d6, 0xa88f72, 0x7d8a8f];
  const rm = natMat('rock');
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.75 * S; const s = S * r.range(0.07, 0.16);
    const g = rockShape(r, { detail: 1, sx: s, sy: s * r.range(0.45, 0.7), sz: s * r.range(0.7, 1), cuts: 2, amp: 0.1, sink: 0.25 });
    const base = C(r.pick(cols));
    paintFaces(g, (c, x, y, z, nx, ny, nz, f) => c.copy(base).multiplyScalar(lerp(0.85, 1.1, hash3(f, i, 2)) * (0.85 + ny * 0.2)));
    vb.add(rm, g, { m: xform([Math.cos(a) * d, 0, Math.sin(a) * d], [0, r() * TAU, 0], 1) });
  }
  return { radius: 0.85 * S, height: 0.15 * S, collider: null };
}

// ---------------------------------------------------------------- sea life
const CORAL_COLS = [0xff6fa8, 0xff8a3c, 0xffd23f, 0xa45cff, 0x2ed3c6, 0xff4d6d, 0x5a8bff, 0xff9ad5];
function coral(vb, r, o) {
  const solid = natMat('solid'); const type = o.type || r.pick(['brain', 'branch', 'fan', 'tube']);
  const S = (o.size ?? 1) * r.range(0.75, 1.2); const base = C(o.color ?? r.pick(CORAL_COLS));
  const light = tone(base, 1.35), dark = tone(base, 0.6);
  if (type === 'brain') {
    const R = S * 0.55, sy = 0.68;
    vb.add(solid, blob(r.int(1, 999), { detail: 2, amp: 0.06, freq: 1.2, sx: R, sy: R * sy, sz: R, flatBottom: -0.12 * R }), { p: [0, 0.02, 0], color: (c, q) => c.copy(mix(dark, base, 0.35 + smoothstep(0, R * sy, q.y) * 0.4)) });
    const nRing = 4; const ph = r() * TAU;
    for (let k = 0; k < nRing; k++) {
      const th0 = 0.18 + k * 0.34; const wig = r.range(5, 8); const amp = 0.09;
      const path = (t) => { const phi = t * TAU; const th = th0 + amp * Math.sin(phi * wig + ph + k * 1.7); const st = Math.sin(th), ct = Math.cos(th); return new V3(Math.cos(phi) * st * R * 1.02, ct * R * sy * 1.02 + 0.02, Math.sin(phi) * st * R * 1.02); };
      vb.add(solid, tube(path, () => R * 0.075, 36 + k * 6, 3), { color: (c, q) => c.copy(mix(base, light, 0.4 + 0.3 * smoothstep(0, R * sy, q.y))) });
    }
    vb.add(solid, new THREE.SphereGeometry(R * 0.16, 6, 4), { p: [0, R * sy + 0.02, 0], s: [1, 0.6, 1], color: light });
    return { radius: S * 0.65, height: S * 0.5, collider: null };
  }
  if (type === 'branch') {
    const tips = [];
    const grow = (p, d, len, rad, depth) => {
      const end = p.clone().addScaledVector(d, len);
      const bp = curve([p, p.clone().addScaledVector(d, len * 0.5).add(new V3(r.range(-0.05, 0.05), 0, r.range(-0.05, 0.05)).multiplyScalar(S)), end]);
      vb.add(solid, tube(bp, (t) => rad * (1 - t * 0.25), 3, 5), { color: (c, q) => c.copy(mix(dark, base, 0.4 + depth * 0.2 + q.t * 0.2)) });
      if (depth >= 2 || len < 0.12 * S) { tips.push({ p: end, r: rad * 0.85 }); return; }
      const n = r.int(2, 3);
      for (let i = 0; i < n; i++) { const nd = d.clone().add(new V3(r.range(-0.9, 0.9), r.range(0.1, 0.6), r.range(-0.9, 0.9))).normalize(); grow(end, nd, len * r.range(0.6, 0.8), rad * 0.72, depth + 1); }
    };
    const nTr = r.int(2, 3);
    for (let i = 0; i < nTr; i++) { const a = r() * TAU; grow(new V3(Math.cos(a) * 0.06 * S, -0.05, Math.sin(a) * 0.06 * S), new V3(Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4).normalize(), S * r.range(0.3, 0.45), S * 0.06, 0); }
    for (const t of tips) vb.add(solid, new THREE.OctahedronGeometry(t.r * 1.2, 0), { p: [t.p.x, t.p.y, t.p.z], color: light });
    return { radius: S * 0.8, height: S * 1.1, collider: null };
  }
  if (type === 'fan') {
    // lacy fan in a plane: branching rods + translucent-looking webbing triangles
    const M = new Mesher(); const fanC = base, rodC = tone(base, 0.7);
    const lines = [];
    const grow = (p, a, len, depth) => {
      const end = p.clone().add(new V3(Math.sin(a) * len, Math.cos(a) * len, 0)); lines.push([p, end, depth]);
      if (depth >= 4) return;
      grow(end, a + r.range(0.2, 0.45), len * r.range(0.75, 0.9), depth + 1); grow(end, a - r.range(0.2, 0.45), len * r.range(0.75, 0.9), depth + 1);
    };
    grow(new V3(0, 0, 0), 0, S * 0.3, 0);
    const w0 = S * 0.025;
    for (const [a, b, dpt] of lines) {
      const d = b.clone().sub(a).normalize(); const s = new V3(-d.y, d.x, 0).multiplyScalar(w0 * (1 - dpt * 0.15));
      const bend = (p) => p.clone().setZ(p.z + Math.pow(p.x / Math.max(0.01, Math.hypot(p.x, p.y)), 2) * Math.hypot(p.x, p.y) * 0.35 + 0.01);
      const v = [a.clone().add(s), b.clone().add(s), b.clone().sub(s), a.clone().sub(s)].map((p) => M.v(bend(p), rodC));
      M.quad(v[0], v[1], v[2], v[3]);
    }
    // webbing between leaves of the tree: fan-shaped mesh with holes pattern via vertex colours
    const NA = 14, NRr = 5; const R = S * 1.05; const idx = [];
    for (let j = 0; j <= NRr; j++) for (let i = 0; i <= NA; i++) {
      const a = -1.2 + (2.4 * i) / NA; const rr = R * (0.18 + (0.82 * j) / NRr) * (1 + 0.08 * Math.sin(i * 2.7 + j));
      const p = new V3(Math.sin(a) * rr, Math.cos(a) * rr * 0.95 + S * 0.05, Math.sin(i * 1.3 + j * 0.7) * S * 0.03 + Math.pow(Math.sin(a), 2) * rr * 0.35);
      const hole = hash3(i, j, 5) < 0.3;
      idx.push(M.v(p, hole ? tone(fanC, 0.55) : mix(fanC, light, j / NRr * 0.6)));
    }
    for (let j = 0; j < NRr; j++) for (let i = 0; i < NA; i++) { if (j > 0 && hash3(i, j, 11) < 0.22) continue; const a = idx[j * (NA + 1) + i], b = idx[(j + 1) * (NA + 1) + i]; M.quad(a, b, b + 1, a + 1); }
    vb.add(natMat('leaf', 'kelp'), M.geo(), { r: [0, r() * TAU, 0], flex: (q) => 0.03 * q.y });
    return { radius: S * 1.0, height: S * 1.1, collider: null };
  }
  // tube coral cluster
  const n = r.int(4, 8);
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.25 * S; const h = S * r.range(0.35, 0.9); const rad = S * r.range(0.05, 0.09);
    const lean = new V3(Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25).normalize();
    const col = i % 3 === 0 ? tone(base, 1.15) : base; const inside = tone(col, 0.35);
    const prof = [new THREE.Vector2(rad * 0.75, h * 0.98), new THREE.Vector2(rad * 0.75, h * 0.5), new THREE.Vector2(rad * 0.9, h), new THREE.Vector2(rad * 1.25, h * 1.02), new THREE.Vector2(rad * 1.12, h * 0.96), new THREE.Vector2(rad, h * 0.6), new THREE.Vector2(rad * 1.15, 0)].reverse();
    const g = new THREE.LatheGeometry(prof, 9);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, lean);
    vb.add(solid, g, { m: new THREE.Matrix4().compose(new V3(Math.cos(a) * d, -0.05, Math.sin(a) * d), q, new V3(1, 1, 1)), color: (c, qq) => { const inner = Math.hypot(qq.lx, qq.lz) < rad * 0.8; c.copy(inner ? inside : mix(tone(col, 0.7), mix(col, light, 0.5), qq.ly / h)); } });
  }
  return { radius: S * 0.45, height: S, collider: null };
}

function seaweed(vb, r, o) {
  const leaf = natMat('leaf', 'kelp'); const M = new Mesher(); const H = o.height ?? r.range(2.2, 5.5);
  const n = r.int(3, 6); const kind = r.int(0, 2);
  const c0 = [hsl(0.33, 0.6, 0.24), hsl(0.16, 0.6, 0.26), hsl(0.42, 0.55, 0.22)][kind], c1 = [hsl(0.26, 0.7, 0.52), hsl(0.13, 0.7, 0.5), hsl(0.36, 0.6, 0.48)][kind];
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = r() * 0.22; const h = H * r.range(0.55, 1); const ph = r() * TAU; const amp = r.range(0.1, 0.22); const ang = r() * TAU;
    const dir = new V3(Math.cos(ang), 0, Math.sin(ang)); const lean = new V3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(r.range(0.1, 0.4));
    const sp = (t) => new V3(Math.cos(a) * d, t * h, Math.sin(a) * d).addScaledVector(dir, Math.sin(t * 6 + ph) * amp * t).addScaledVector(lean, t * t);
    const ts = []; for (let k = 0; k <= 14; k++) ts.push(k / 14);
    const W = r.range(0.12, 0.2);
    const rows = rowsFromPath(sp, ts, (t) => W * Math.pow(Math.sin(Math.PI * clamp(t * 0.95 + 0.05, 0, 1)), 0.5) * (1 + 0.18 * Math.sin(t * 31 + ph)), new V3(-dir.z, 0, dir.x), (t) => t * 3 + ph);
    const cc1 = jit(c1, r, 0.1);
    M.strip(rows, 2, (t, w) => (Math.abs(w) < 0.1 ? mix(c0, cc1, t * 0.7 + 0.1) : mix(c0, cc1, t * 0.9 + 0.1 + Math.abs(w) * 0.1)), (t, w) => 0.08 * t + Math.abs(w) * 0.03 * t, 0.3);
    if (kind === 1) for (let k = 2; k <= 6; k += 2) {
      const bp = sp(k / 8); const br = 0.05 + r() * 0.02; const bc = hsl(0.12, 0.7, 0.55);
      const tp = M.v(bp.clone().add(new V3(0, br, 0)), tone(bc, 1.2), 0.08 * k / 8); const bt = M.v(bp.clone().add(new V3(0, -br, 0)), tone(bc, 0.7), 0.08 * k / 8);
      const ring = [0, 1, 2, 3, 4].map((j) => M.v(bp.clone().add(new V3(Math.cos(j * 1.2566) * br, 0, Math.sin(j * 1.2566) * br)), bc, 0.08 * k / 8));
      for (let j = 0; j < 5; j++) { M.tri(tp, ring[(j + 1) % 5], ring[j]); M.tri(bt, ring[j], ring[(j + 1) % 5]); }
    }
  }
  vb.add(leaf, M.geo());
  return { radius: 0.7, height: H, collider: null };
}

function shell(vb, r, o) {
  const shiny = natMat('shiny'); const S = (o.size ?? 1) * r.range(0.22, 0.38);
  const type = o.type || r.pick(['scallop', 'conch', 'cowrie', 'scallop']);
  const pal = [0xffc9a8, 0xffb3c6, 0xfff1d6, 0xe8c8ff, 0xffd98a, 0xf7a072];
  const c1 = C(r.pick(pal)), c2 = tone(c1, 0.72), c3 = C(0xfffaf0);
  if (type === 'scallop') {
    const NA = 16, NR = 5; const M = new Mesher(); const ribs = 9; const grid = [];
    for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) {
      const u = -0.95 + (1.9 * i) / NA; const v = j / NR; const rr = S * v;
      const rib = Math.cos(u * ribs * 1.65) * 0.5 + 0.5;
      const p = new V3(Math.sin(u) * rr, S * 0.28 * Math.sin(v * Math.PI * 0.9) * Math.cos(u * 0.8) + rib * S * 0.035 * v, -Math.cos(u) * rr * 0.95 + S * 0.45);
      grid.push(M.v(p, mix(c2, mix(c1, c3, v * 0.5), rib * 0.8 + 0.1)));
    }
    for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const a = grid[j * (NA + 1) + i], b = grid[(j + 1) * (NA + 1) + i]; M.quad(a, a + 1, b + 1, b); }
    // hinge ears
    const e0 = M.v(new V3(0, 0.01, S * 0.45), c2); const e1 = M.v(new V3(S * 0.22, 0.01, S * 0.42), c1); const e2 = M.v(new V3(-S * 0.22, 0.01, S * 0.42), c1); const e3 = M.v(new V3(0, 0.01, S * 0.3), c1);
    M.tri(e0, e3, e1); M.tri(e0, e2, e3);
    const g = M.geo(); vb.add(natMat('leaf'), g, { r: [0, r() * TAU, 0] });
    return { radius: S, height: S * 0.3, collider: null };
  }
  if (type === 'conch') {
    // spindle with stepped whorls, shoulder knobs and a pink opening, lying on its side
    const prof = []; const N = 18;
    for (let i = 0; i <= N; i++) {
      const t = i / N; let rr;
      if (t < 0.25) rr = lerp(0.06, 0.5, t / 0.25); else if (t < 0.62) rr = 0.5 - (t - 0.25) * 0.15; else { const u = (t - 0.62) / 0.38; rr = 0.44 * (1 - u) * (1 - 0.35 * Math.sin(u * 30) * u * 0.3); }
      prof.push(new THREE.Vector2(Math.max(rr * S, 0.0005), t * S * 1.3));
    }
    const m = xform([0, S * 0.27, 0], [Math.PI / 2 - 0.08, 0, 0], 1).premultiply(new THREE.Matrix4().makeRotationY(r() * TAU));
    vb.add(shiny, new THREE.LatheGeometry(prof, 10), { m, color: (c, q) => { const t = q.ly / (S * 1.3); const ang = Math.atan2(q.lz, q.lx); const band = Math.sin(t * 34 - ang * 1.0) > 0.45; c.copy(t > 0.62 ? (band ? c2 : mix(c1, c3, 0.3)) : (Math.sin(ang * 3 + t * 20) > 0.6 ? c2 : mix(c1, c3, 0.5 - t * 0.4))); } });
    for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; const kn = new THREE.ConeGeometry(S * 0.08, S * 0.18, 5); const mm = xform([Math.cos(a) * S * 0.47, S * 0.62 * 1.3 * 0.55, Math.sin(a) * S * 0.47], [0, 0, 0], 1); mm.multiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, new V3(Math.cos(a), 0.3, Math.sin(a)).normalize()))); vb.add(shiny, kn, { m: m.clone().multiply(mm), color: c3 }); }
    vb.add(shiny, new THREE.SphereGeometry(S * 0.3, 10, 6), { m: m.clone().multiply(xform([S * 0.12, S * 0.22, 0], [0, 0, 0], [0.5, 1.5, 1])), color: (c, q) => c.copy(C(0xff9db0)).multiplyScalar(0.8 + 0.3 * smoothstep(-S * 0.3, S * 0.3, q.ly)) });
    return { radius: S * 0.8, height: S * 0.6, collider: null };
  }
  // cowrie: glossy spotted dome with a toothed slit underneath
  const g = new THREE.SphereGeometry(S * 0.5, 14, 9, 0, TAU, 0, Math.PI * 0.62);
  const o2 = r() * 20; const spot = C(0xfffaf0), dk = tone(c1, 0.55);
  vb.add(shiny, g, { p: [0, -S * 0.05, 0], s: [0.75, 0.8, 1.2], r: [0, r() * TAU, 0], color: (c, q) => { const v = vnoise3(q.lx * 9 / S + o2, q.ly * 9 / S, q.lz * 9 / S); c.copy(mix(c2, c1, q.ly / (S * 0.5) + 0.3)); if (v > 0.66) c.copy(spot); else if (v < 0.22) c.copy(dk); } });
  return { radius: S * 0.6, height: S * 0.35, collider: null };
}

function starfish(vb, r, o) {
  const solid = natMat('solid'); const S = (o.size ?? 1) * r.range(0.18, 0.32);
  const base = C(r.pick([0xff7b35, 0xff4d4d, 0xb66dff, 0xff8fab, 0xffc53d])); const light = tone(base, 1.35), dark = tone(base, 0.65);
  const M = new Mesher(); const NA = 40, NR = 4; const grid = []; const rot = r() * TAU; const H = S * 0.24;
  const edge = (a) => S * (0.3 + 0.7 * Math.pow(Math.abs(Math.cos(a * 2.5)), 1.6));
  const centre = M.v(new V3(0, H * 1.25, 0), light);
  for (let j = 1; j <= NR; j++) for (let i = 0; i < NA; i++) {
    const a = (i / NA) * TAU; const u = j / NR; const e = edge(a); const rr = e * u;
    const hgt = H * (1 - Math.pow(u, 2.2)) * (0.6 + 0.4 * e / S) + 0.01;
    const curl = u === 1 ? 0 : Math.pow(u, 3) * S * 0.04 * Math.sin(a * 5 + rot);
    grid.push(M.v(new V3(Math.cos(a + rot) * rr, hgt + curl, Math.sin(a + rot) * rr), u === 1 ? dark : mix(base, light, (1 - u) * 0.6)));
  }
  for (let i = 0; i < NA; i++) M.tri(centre, grid[(i + 1) % NA], grid[i]);
  for (let j = 0; j < NR - 1; j++) for (let i = 0; i < NA; i++) { const a = grid[j * NA + i], b = grid[j * NA + (i + 1) % NA], c = grid[(j + 1) * NA + i], d = grid[(j + 1) * NA + (i + 1) % NA]; M.quad(a, b, d, c); }
  // bumps along the arms
  for (let k = 0; k < 5; k++) for (let s = 1; s <= 3; s++) {
    const a = (k / 5) * TAU + rot; const rr = S * (0.2 + s * 0.2); const u = rr / S;
    const p = new V3(Math.cos(a) * rr, H * (1 - Math.pow(u, 2.2)) + 0.012, Math.sin(a) * rr); const bs = S * 0.05 * (1.2 - u * 0.5);
    const tp = M.v(p.clone().add(new V3(0, bs, 0)), C(0xfff2d6)); const ring = [0, 1, 2, 3].map((j) => M.v(p.clone().add(new V3(Math.cos(a + j * 1.571) * bs, 0, Math.sin(a + j * 1.571) * bs)), light));
    for (let j = 0; j < 4; j++) M.tri(tp, ring[(j + 1) % 4], ring[j]);
  }
  vb.add(solid, M.geo(null));
  return { radius: S, height: S * 0.25, collider: null };
}

// ---------------------------------------------------------------- crystals
function prism(rad, h, tipH, sides = 6) {
  const pts = [new THREE.Vector2(0.0001, -0.1), new THREE.Vector2(rad, -0.1), new THREE.Vector2(rad, h), new THREE.Vector2(rad * 0.25, h + tipH), new THREE.Vector2(0.0001, h + tipH * 1.02)];
  const g = new THREE.LatheGeometry(pts, sides).toNonIndexed(); g.computeVertexNormals(); return g;
}
function crystalCluster(vb, r, material, cols, S, n, lod, baseRock) {
  const glowy = material === natMat('glow');
  let maxH = 0;
  if (baseRock && !lod) rockInto(vb, r, baseRock, S * 0.5, { detail: 1, sy: 0.45 });
  const list = [];
  for (let i = 0; i < n; i++) {
    const main = i === 0; const a = r() * TAU; const tilt = main ? r.range(0, 0.15) : r.range(0.25, 0.75);
    const h = S * (main ? r.range(1.1, 1.5) : r.range(0.4, 0.95)); const rad = S * (main ? 0.2 : r.range(0.09, 0.15));
    list.push({ a, tilt, h, rad, d: main ? 0 : S * r.range(0.1, 0.3), col: cols[i % cols.length] });
  }
  for (const k of (lod ? list.slice(0, 3) : list)) {
    const g = lod ? new THREE.LatheGeometry([new THREE.Vector2(k.rad, -0.1), new THREE.Vector2(k.rad, k.h * 0.75), new THREE.Vector2(0.0001, k.h)], 4).toNonIndexed() : prism(k.rad, k.h * 0.78, k.h * 0.22, 6);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(k.tilt * Math.sin(k.a), r() * TAU, -k.tilt * Math.cos(k.a)));
    const m = new THREE.Matrix4().compose(new V3(Math.cos(k.a) * k.d, 0, Math.sin(k.a) * k.d), q, new V3(1, 1, 1));
    maxH = Math.max(maxH, k.h * Math.cos(k.tilt));
    const c0 = tone(k.col, glowy ? 0.55 : 1), c1 = glowy ? k.col : tone(k.col, 1.5);
    vb.add(material, g, { m, color: (c, qq) => { const f = Math.floor(qq.i / 3); c.copy(mix(c0, c1, qq.ly / k.h * 0.8)).multiplyScalar(lerp(0.75, 1.1, hash3(f, 3, 1))); } });
  }
  return maxH;
}
function iceCrystal(vb, r, o, lod) {
  const S = (o.size ?? 1) * r.range(0.9, 1.6);
  const cols = [C(0xbfeaff), C(0xe6f8ff), C(0x9fd8ff)];
  const h = crystalCluster(vb, r, natMat('ice'), cols, S, r.int(5, 8), lod, null);
  return { radius: S * 0.7, height: h, collider: { r: S * 0.35, h } };
}
const CRYSTAL_COLS = [0xb066ff, 0x37d6ff, 0xff5ccf, 0x4dffb0, 0xffd23f];
function crystal(vb, r, o, lod) {
  const S = (o.size ?? 1) * r.range(0.8, 1.4); const base = C(o.color ?? r.pick(CRYSTAL_COLS));
  const cols = [tone(base, 0.8), base, mix(base, C(0xffffff), 0.15)];
  const h = crystalCluster(vb, r, natMat('glow'), cols, S, r.int(5, 9), lod, 'volcanic');
  return { radius: S * 0.7, height: h, collider: { r: S * 0.35, h } };
}

// ---------------------------------------------------------------- wood things
function driftwood(vb, r, o, lod) {
  const bark = natMat('bark'); const L = (o.size ?? 1) * r.range(1.8, 3.2); const R = L * r.range(0.06, 0.08);
  const c0 = C(0xd8ccb6), c1 = C(0xa8977e), c2 = C(0xf0e6d6);
  const yaw = r() * TAU; const m = xform([0, 0, 0], [0, yaw, 0], 1);
  const path = curve([new V3(-L / 2, R * 0.7, 0), new V3(-L / 6, R * 0.8, r.range(-0.15, 0.15)), new V3(L / 6, R * 0.75, r.range(-0.15, 0.15)), new V3(L / 2, R * 0.6, r.range(-0.1, 0.1))]);
  const col = (c, q) => { const s = vnoise3(Math.cos(q.w) * 3, q.t * 14, Math.sin(q.w) * 3); c.copy(mix(c1, c0, s)); if (s > 0.75) c.lerp(c2, 0.5); c.multiplyScalar(ao(q.y, R * 1.5, 0.75)); };
  const res = { radius: L * 0.55, height: R * 2, collider: { r: R * 1.2, h: R * 1.8 } };
  if (lod) { vb.add(bark, tube(path, () => R, [0, 0.5, 1], 4), { m, color: c0 }); return res; }
  vb.add(bark, tube(path, (t, a) => R * (1 - t * 0.35) * (1 + 0.12 * Math.sin(a * 3 + t * 11)) * (t < 0.08 ? 1 + (0.08 - t) * 5 : 1), 10, 8, { uRep: 1, vScale: 0.6 }), { m, color: col });
  // roots at the thick end
  for (let k = 0; k < r.int(3, 4); k++) { const a = r() * TAU; const s = path(0.02); const rp = curve([s, s.clone().add(new V3(-R * 1.5, Math.sin(a) * R * 1.8, Math.cos(a) * R * 1.8)), s.clone().add(new V3(-R * 2.6, Math.sin(a) * R * 2.6 - R * 0.8, Math.cos(a) * R * 3.2))]); vb.add(bark, tube(rp, (t) => R * 0.35 * (1 - t * 0.85), 4, 5), { m, color: col }); }
  // branch stubs
  for (let k = 0; k < r.int(1, 3); k++) { const t = r.range(0.3, 0.8); const s = path(t); const a = r.range(0.3, 1.2) * r.sign(); const bp = curve([s, s.clone().add(new V3(R * 1.5, R * 2.0 * Math.cos(a), R * 2.5 * Math.sin(a))), s.clone().add(new V3(R * 3.5, R * 3.2 * Math.cos(a), R * 4 * Math.sin(a)))]); vb.add(bark, tube(bp, (tt) => R * 0.4 * (1 - tt * 0.7), 3, 5), { m, color: col }); }
  return res;
}

function bamboo(vb, r, o, lod) {
  const bark = natMat('bark', 'tree'), leaf = natMat('leaf', 'tree');
  const H = o.height ?? r.range(5, 8.5); const n = r.int(5, 8);
  const g0 = hsl(0.25, 0.55, 0.42), g1 = hsl(0.2, 0.6, 0.56), node = hsl(0.16, 0.45, 0.34);
  const culms = [];
  for (let i = 0; i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.45; culms.push({ base: new V3(Math.cos(a) * d, 0, Math.sin(a) * d), lean: new V3(Math.cos(a) * r.range(0.3, 0.9), 0, Math.sin(a) * r.range(0.3, 0.9)), h: H * r.range(0.65, 1), rad: r.range(0.075, 0.11) }); }
  const res = { radius: 1.6, height: H, collider: { r: 0.55, h: H } };
  if (lod) {
    for (const c of culms.slice(0, 3)) vb.add(bark, tube((t) => c.base.clone().addScaledVector(c.lean, t * t).setY(t * c.h), () => c.rad * 1.2, [0, 1], 3), { color: g0 });
    const M = new Mesher(); for (const c of culms.slice(0, 4)) { const tp = c.base.clone().add(c.lean).setY(c.h); lodFrond(M, tp.clone().add(new V3(0, -0.6, 0)), c.lean.clone().setY(0).normalize(), 0.4, 1.4, 0.6, 0.35, hsl(0.28, 0.55, 0.32), hsl(0.24, 0.6, 0.48), 0.15); }
    vb.add(leaf, M.geo()); return res;
  }
  const M = new Mesher();
  for (const c of culms) {
    const nn = Math.max(4, Math.round(c.h / 0.85)); const ts = [];
    for (let k = 0; k < nn; k++) ts.push(k / nn, (k + 0.12) / nn, (k + 0.9) / nn); ts.push(1);
    const path = (t) => c.base.clone().addScaledVector(c.lean, t * t).setY(t * c.h);
    vb.add(bark, tube(path, (t, a, i) => c.rad * (1 - t * 0.3) * (i % 3 === 0 && i < ts.length - 1 ? 1.18 : 1), ts, 6, { uRep: 0.5, vScale: 0.3 }), {
      color: (cc, q) => { const f = (Math.round(q.t * nn * 100) / 100) % 1; cc.copy(f < 0.05 ? node : (f < 0.2 ? g1 : mix(g0, g1, f * 0.5))); cc.multiplyScalar(ao(q.y, 1, 0.75)); },
    });
    // leaf sprigs at upper nodes
    for (let k = Math.floor(nn * 0.55); k < nn; k++) {
      if (r() < 0.2) continue;
      const t = k / nn; const p = path(t); const a = r() * TAU; const d = new V3(Math.cos(a), 0, Math.sin(a));
      for (let l = 0; l < r.int(4, 6); l++) {
        const ld = d.clone().applyAxisAngle(UP, r.range(-0.6, 0.6)).add(new V3(0, r.range(-0.5, 0.1), 0)).normalize();
        const perp = new V3().crossVectors(ld, UP).normalize(); const nrm = new V3().crossVectors(perp, ld).normalize();
        M.kite(p.clone().addScaledVector(d, c.rad), ld, perp, nrm, r.range(0.6, 0.95), 0.085, { c0: hsl(0.28, 0.55, 0.34), c1: hsl(0.23, 0.65, 0.52), at: 0.3, droop: 0.25, f0: 0.04, f1: 0.12 });
      }
    }
  }
  vb.add(leaf, M.geo());
  return res;
}

function reeds(vb, r, o) {
  const leaf = natMat('leaf', 'small'); const solid = natMat('solid', 'small'); const M = new Mesher(); const S = o.size ?? 1;
  const n = r.int(8, 13);
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.3 * S; const base = new V3(Math.cos(a) * d, 0, Math.sin(a) * d); const dir = new V3(Math.cos(a), 0, Math.sin(a));
    const h = S * r.range(1.0, 1.8);
    if (r() < 0.45) {
      const lean = r.range(0.04, 0.12);
      const sp = (t) => base.clone().addScaledVector(dir, lean * h * t * t).setY(t * h);
      const rows = rowsFromPath(sp, [0, 0.33, 0.66, 1], () => 0.012 * S);
      M.strip(rows, 2, (t) => mix(hsl(0.25, 0.45, 0.28), hsl(0.2, 0.45, 0.45), t), (t) => 0.03 * t, -0.9);
      const top = sp(0.86);
      vb.add(solid, new THREE.CapsuleGeometry(0.035 * S, 0.18 * S, 2, 6), { p: [top.x, top.y, top.z], color: (c, q) => c.copy(hsl(0.06, 0.55, 0.25)).multiplyScalar(0.85 + 0.3 * smoothstep(-0.1, 0.1, q.ly)) });
    } else bladeInto(M, base, dir, { h: h * 0.85, w: 0.03 * S, lean: r.range(0.15, 0.45), segs: 4, c0: hsl(0.26, 0.5, 0.25), c1: hsl(0.2, 0.5, 0.52), flex: 0.06, twist: r.range(-0.5, 0.5) });
  }
  vb.add(leaf, M.geo());
  return { radius: 0.5 * S, height: 1.8 * S, collider: null };
}

// glowing crack strips walked over a rock surface (raycast from inside)
function surfaceCracks(M, r, geo, ctr, size, n, { width = 0.06, steps = 12, stepA = 0.13, hot0, hot1, mid }) {
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); mesh.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(); const hit = (dir) => { rc.set(ctr, dir); const h = rc.intersectObject(mesh, false)[0]; return h ? { p: h.point, n: h.face.normal.clone() } : null; };
  const walk = (d0, t0, len, w0) => {
    const pts = []; const dir = d0.clone(); const tg = t0.clone();
    for (let i = 0; i < len; i++) {
      const h = hit(dir); if (!h || h.n.y < -0.3) break; pts.push(h);
      tg.add(new V3(r() - 0.5, (r() - 0.5) * 0.6, r() - 0.5).multiplyScalar(0.9)); tg.addScaledVector(dir, -tg.dot(dir)).normalize();
      dir.addScaledVector(tg, stepA).normalize();
      if (i === Math.floor(len / 2) && len > 6 && r() < 0.7) walk(dir.clone(), tg.clone().applyAxisAngle(dir, r.sign() * r.range(0.6, 1.2)), Math.floor(len * 0.5), w0 * 0.7);
    }
    if (pts.length < 2) return;
    const L = [], Cc = [], R = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)].p, b = pts[Math.min(pts.length - 1, i + 1)].p; const T = b.clone().sub(a).normalize();
      const nn = pts[i].n; const side = new V3().crossVectors(T, nn).normalize(); const u = i / (pts.length - 1);
      const w = w0 * size * Math.sin(Math.PI * clamp(u * 0.9 + 0.1, 0, 1)) * (0.7 + 0.5 * r());
      const base = pts[i].p.clone().addScaledVector(nn, size * 0.012);
      L.push(M.v(base.clone().addScaledVector(side, w), hot0)); Cc.push(M.v(base.clone().addScaledVector(nn, size * 0.004), i % 2 ? hot1 : mid)); R.push(M.v(base.clone().addScaledVector(side, -w), hot0));
    }
    for (let i = 0; i < pts.length - 1; i++) { M.quad(L[i], L[i + 1], Cc[i + 1], Cc[i]); M.quad(Cc[i], Cc[i + 1], R[i + 1], R[i]); }
  };
  for (let k = 0; k < n; k++) {
    const d = new V3(r() - 0.5, r.range(0.05, 0.9), r() - 0.5).normalize();
    const t = new V3().crossVectors(d, new V3(r() - 0.5, r() - 0.5, r() - 0.5)).normalize();
    walk(d, t, steps, width);
  }
  mesh.material.dispose();
}
function lavaRock(vb, r, o, lod) {
  const size = (o.size ?? 1) * r.range(0.8, 1.6);
  const sx = size * r.range(0.9, 1.2), sy = size * r.range(0.6, 0.85), sz = size;
  const g = rockShape(r, { detail: lod ? 0 : 2, sx, sy, sz, cuts: 5, amp: 0.18 });
  if (lod) {
    const P = g.attributes.position; const rockF = [], hotF = [];
    const cy = (f) => (P.getY(f * 3) + P.getY(f * 3 + 1) + P.getY(f * 3 + 2)) / 3;
    for (let f = 0; f < P.count / 3; f++) (f % 3 === 0 && cy(f) > sy * 0.3 ? hotF : rockF).push(f);
    const sub = (faces, col) => { const pos = []; for (const f of faces) for (let j = 0; j < 3; j++) pos.push(P.getX(f * 3 + j), P.getY(f * 3 + j), P.getZ(f * 3 + j)); const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.computeVertexNormals(); return [gg, col]; };
    const [rg, rc] = sub(rockF, 0x342e32); vb.add(natMat('rock'), rg, { color: rc });
    if (hotF.length) { const [hg] = sub(hotF, 0); const lo = C(0x8a1c04), hi = C(0xffb020); vb.add(natMat('glow'), hg, { color: (c, q) => c.copy(mix(lo, hi, clamp((q.y - sy * 0.3) / (sy * 0.55), 0, 1))) }); }
    return { radius: size * 1.2, height: sy, collider: { r: size * 0.85, h: sy * 0.9 } };
  }
  const d0 = C(0x2a2629), d1 = C(0x4a4248), red = C(0x5a2a22);
  paintFaces(g, (c, x, y, z, nx, ny, nz, f) => { c.copy(mix(d0, d1, hash3(f, 2, 2) * 0.7 + ny * 0.3)); if (y < sy * 0.25) c.lerp(red, 0.35 * (1 - y / (sy * 0.25))); });
  vb.add(natMat('rock'), g);
  if (!lod) {
    const M = new Mesher();
    surfaceCracks(M, r, g, new V3(0, sy * 0.3, 0), size, r.int(3, 5), { width: 0.045, steps: 14, stepA: 0.12, hot0: C(0xff4a00), hot1: C(0xffd24a), mid: C(0xffa31a) });
    if (!M.empty) vb.add(natMat('glow'), M.geo());
  }
  return { radius: size * 1.2, height: sy, collider: { r: size * 0.85, h: sy * 0.9 } };
}

function deadTree(vb, r, o, lod) {
  const bark = natMat('bark', 'tree'); const H = o.height ?? r.range(3.5, 6);
  const c0 = hsl(0.07, 0.28, 0.4), c1 = hsl(0.08, 0.26, 0.6);
  const tw = r.range(0.7, 1.1) * r.sign(); const R0 = H * 0.055; const sw = r.range(0.06, 0.1) * H; const ph = r() * TAU;
  const path = (t) => new V3(Math.sin(t * 3.2 + ph) * sw * t, t * H * 0.72, Math.cos(t * 2.6 + ph) * sw * t - sw * 0.5 * t);
  const res = { radius: H * 0.5, height: H, collider: { r: R0 * 1.3, h: H * 0.7 } };
  const col = (c, q) => { const s = Math.sin(q.w * 3 + q.t * 16 * tw); c.copy(mix(c0, c1, 0.5 + s * 0.35 + q.t * 0.15)).multiplyScalar(ao(q.y, 1.2)); };
  const nb = r.int(3, 5); const br = [];
  for (let k = 0; k < nb; k++) br.push({ t0: r.range(0.55, 1.0), a: (k / nb) * TAU + r.range(-0.4, 0.4), L: H * r.range(0.28, 0.42), rise: r.range(0.35, 0.8), sgn: r.sign(), sub: r() < 0.6 });
  if (lod) {
    vb.add(bark, tube(path, (t) => R0 * (1 - t * 0.5), [0, 0.5, 1], 4), { color: c0 });
    for (const b of br.slice(0, 3)) { const s0 = path(b.t0); const d = new V3(Math.cos(b.a), b.rise, Math.sin(b.a)).normalize(); vb.add(bark, tube((t) => s0.clone().addScaledVector(d, t * b.L), () => R0 * 0.35, [0, 1], 3), { color: c0 }); }
    return res;
  }
  vb.add(bark, tube(path, (t, a) => R0 * (1 - t * 0.5) * (1 + 0.55 * Math.pow(1 - smoothstep(0, 0.15, t), 2)) * (1 + 0.09 * Math.sin(a * 3 + t * 16 * tw)), 12, 9, { uRep: 1, vScale: 0.5 }), { color: col });
  // roots
  for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + r.range(-0.3, 0.3); const rp = curve([new V3(Math.cos(a) * R0 * 0.6, R0 * 1.2, Math.sin(a) * R0 * 0.6), new V3(Math.cos(a) * R0 * 1.8, R0 * 0.3, Math.sin(a) * R0 * 1.8), new V3(Math.cos(a) * R0 * 3.0, -0.05, Math.sin(a) * R0 * 3.0)]); vb.add(bark, tube(rp, (t) => R0 * 0.42 * (1 - t * 0.7), 4, 5), { color: col }); }
  // curly branches
  const M = new Mesher(); const leafC0 = hsl(0.27, 0.6, 0.38), leafC1 = hsl(0.22, 0.7, 0.55);
  const branch = (s0, a, L, rise, sgn, rad, curlTurns) => {
    const d = new V3(Math.cos(a), 0, Math.sin(a)); const curlR = L * 0.2;
    const endA = s0.clone().addScaledVector(d, L * 0.75).add(new V3(0, L * rise, 0));
    const bp = (t) => {
      if (t < 0.65) { const u = t / 0.65; return s0.clone().addScaledVector(d, u * L * 0.75).add(new V3(0, Math.sin(u * Math.PI * 0.5) * L * rise, 0)); }
      const u = (t - 0.65) / 0.35; const ang = u * curlTurns * TAU; const rr = curlR * (1 - u * 0.55);
      return endA.clone().addScaledVector(d, Math.sin(ang) * rr).add(new V3(0, (1 - Math.cos(ang)) * rr * sgn, 0));
    };
    vb.add(bark, tube(bp, (t) => rad * (1 - t * 0.75), 18, 4), { color: (c, q) => c.copy(mix(c0, c1, 0.4 + q.t * 0.5)) });
    // sprout two cheerful leaves near the curl
    const lp = bp(0.6); for (const sd of [-1, 1]) { const ld = new V3(Math.cos(a + sd * 1.2), 0.7, Math.sin(a + sd * 1.2)).normalize(); const perp = new V3().crossVectors(ld, UP).normalize(); const nrm = new V3().crossVectors(perp, ld).normalize(); M.kite(lp, ld, perp, nrm, L * 0.22, L * 0.08, { c0: leafC0, c1: leafC1, at: 0.45, droop: 0.1, f0: 0.03, f1: 0.07 }); }
    return bp;
  };
  for (const b of br) {
    const bp = branch(path(b.t0), b.a, b.L, b.rise, b.sgn, R0 * 0.48 * (1 - b.t0 * 0.3), 1.25);
    if (b.sub) branch(bp(0.35), b.a + r.range(0.6, 1.1) * r.sign(), b.L * 0.45, r.range(0.4, 0.9), -b.sgn, R0 * 0.22, 1.1);
  }
  const top = path(1); branch(top, r() * TAU, H * 0.22, 1.2, r.sign(), R0 * 0.4, 1.3);
  vb.add(natMat('leaf', 'tree'), M.geo());
  return res;
}

function flowerTree(vb, r, o, lod) {
  const bark = natMat('bark', 'tree'), leaf = natMat('leaf', 'tree'); const H = o.height ?? r.range(4, 6.5);
  const R0 = H * 0.045; const tH = H * 0.5;
  const pink = o.color != null ? C(o.color) : hsl(0.93 + r.range(-0.02, 0.03), 0.85, 0.76);
  const ph = {}; pink.getHSL(ph, THREE.SRGBColorSpace); const p0 = hsl(ph.h, Math.min(1, ph.s + 0.1), ph.l * 0.72), p1 = mix(pink, C(0xffffff), 0.35);
  const bc0 = hsl(0.03, 0.3, 0.24), bc1 = hsl(0.04, 0.28, 0.36);
  const path = curve([new V3(0, 0, 0), new V3(r.range(-0.3, 0.3), tH * 0.5, r.range(-0.3, 0.3)), new V3(r.range(-0.4, 0.4), tH, r.range(-0.4, 0.4))]);
  const top = path(1);
  const clumps = [{ p: top.clone().add(new V3(0, H * 0.28, 0)), s: H * 0.26 }]; const nb = r.int(4, 6);
  for (let i = 0; i < nb; i++) { const a = (i / nb) * TAU + r.range(-0.3, 0.3); const d = H * r.range(0.22, 0.32); clumps.push({ p: top.clone().add(new V3(Math.cos(a) * d, H * r.range(0.08, 0.22), Math.sin(a) * d)), s: H * r.range(0.16, 0.22), a }); }
  const col = (cl) => (c, q) => { const k = smoothstep(cl.p.y - cl.s, cl.p.y + cl.s, q.y); c.copy(mix(p0, p1, k)); const n = vnoise3(q.x * 4, q.y * 4, q.z * 4); if (n > 0.7) c.lerp(C(0xffffff), 0.5); else if (n < 0.25) c.lerp(tone(pink, 0.85), 0.5); };
  const res = { radius: H * 0.55, height: H * 1.0, collider: { r: R0 * 1.3, h: tH } };
  const bcol = (c, q) => c.copy(mix(bc0, bc1, vnoise3(Math.cos(q.w) * 2, q.t * 6, Math.sin(q.w) * 2))).multiplyScalar(ao(q.y, 1));
  if (lod) { vb.add(bark, tube(path, (t) => R0 * (1.2 - t * 0.5), [0, 1], 4), { color: bc0 }); for (const cl of clumps.slice(0, 3)) vb.add(leaf, new THREE.OctahedronGeometry(1, 0), { p: [cl.p.x, cl.p.y, cl.p.z], s: [cl.s * 1.3, cl.s * 1.0, cl.s * 1.3], color: col(cl) }); return res; }
  vb.add(bark, tube(path, (t, a) => R0 * (1.25 - t * 0.5) * (1 + 0.4 * Math.pow(1 - smoothstep(0, 0.12, t), 2)) * (1 + 0.07 * Math.sin(a * 3 + t * 8)), 6, 8), { color: bcol });
  for (const cl of clumps) {
    if (cl.a !== undefined) { const from = path(r.range(0.75, 1)); const bp = curve([from, from.clone().lerp(cl.p, 0.5).add(new V3(0, cl.s * 0.4, 0)), cl.p.clone().add(new V3(0, -cl.s * 0.3, 0))]); vb.add(bark, tube(bp, (t) => R0 * 0.55 * (1 - t * 0.5), 4, 5), { color: bcol }); }
    vb.add(leaf, blob(r.int(1, 999), { detail: 1, amp: 0.3, freq: 1.7, sx: cl.s, sy: cl.s * 0.72, sz: cl.s }), { p: [cl.p.x, cl.p.y, cl.p.z], color: col(cl), flex: 0.03 });
  }
  // blossoms dotted around the surface
  const M = new Mesher();
  for (const cl of clumps) for (let k = 0; k < 6; k++) { const a = r() * TAU, e = r.range(-0.2, 1.2); const d = new V3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)); const p = cl.p.clone().add(new V3(d.x * cl.s * 0.95, d.y * cl.s * 0.72 * 0.95, d.z * cl.s * 0.95)); flowerHead(M, r, p, d, { petals: 5, len: cl.s * 0.16, wid: 0.55, col: r() < 0.5 ? 0xffffff : 0xffc2dc, center: 0xff6fa8, cup: 0.1, flex: 0.03 }); }
  vb.add(leaf, M.geo());
  return res;
}

function sunflower(vb, r, o) {
  const leaf = natMat('leaf', 'small'); const M = new Mesher(); const n = o.count ?? r.int(1, 3);
  const st0 = hsl(0.28, 0.5, 0.3), st1 = hsl(0.25, 0.55, 0.42);
  let maxH = 0;
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = i === 0 ? 0 : r.range(0.25, 0.45); const base = new V3(Math.cos(a) * d, 0, Math.sin(a) * d);
    const h = r.range(1.4, 2.3) * (i === 0 ? 1 : 0.8); maxH = Math.max(maxH, h);
    const face = r() * TAU; const fd = new V3(Math.sin(face), 0, Math.cos(face));
    const sp = (t) => base.clone().addScaledVector(fd, 0.12 * t * t * t).setY(t * h);
    const sv = (o2) => 0.035 * (1 - o2 * 0.3);
    vb.add(leaf, tube(sp, sv, 5, 5), { color: (c, q) => c.copy(mix(st0, st1, q.t)), flex: (q) => 0.03 * q.t * q.t });
    // big heart leaves
    for (let k = 0; k < r.int(3, 5); k++) {
      const t = r.range(0.2, 0.7); const p = sp(t); const la = r() * TAU; const ld = new V3(Math.cos(la), 0.35, Math.sin(la)).normalize();
      const L = r.range(0.3, 0.42);
      const lp = (u) => p.clone().addScaledVector(ld, u * L).add(new V3(0, -u * u * L * 0.45, 0));
      const rows = rowsFromPath(lp, [0, 0.15, 0.35, 0.6, 0.85, 1], (u) => L * 0.42 * Math.sin(Math.PI * Math.pow(u, 0.75)) * (u < 0.15 ? 0.6 : 1));
      M.strip(rows, 2, (u, w) => (Math.abs(w) < 0.1 ? hsl(0.22, 0.5, 0.5) : mix(hsl(0.3, 0.55, 0.26), hsl(0.26, 0.6, 0.4), u)), (u) => 0.03 + u * 0.04, -0.25);
    }
    // head
    const hc = sp(1).add(new V3(0, 0.03, 0)); const hn = fd.clone().add(new V3(0, 0.35, 0)).normalize(); const HR = r.range(0.2, 0.28);
    const t1 = new V3().crossVectors(hn, UP).normalize(); const t2 = new V3().crossVectors(t1, hn).normalize();
    const disc0 = C(0x3a2210), disc1 = C(0x7a4a1a), disc2 = C(0xb5761f);
    const fl = 0.05;
    const ctr = M.v(hc.clone().addScaledVector(hn, HR * 0.18), disc0, fl); const NA = 16; const rings = [0.45, 0.8, 1.0]; let prev = null;
    for (let k = 0; k < rings.length; k++) {
      const cur = [];
      for (let j = 0; j < NA; j++) { const ang = (j / NA) * TAU; const rr = HR * rings[k]; cur.push(M.v(hc.clone().addScaledVector(t1, Math.cos(ang) * rr).addScaledVector(t2, Math.sin(ang) * rr).addScaledVector(hn, HR * 0.18 * (1 - rings[k] * rings[k]) + 0.01), k === 0 ? disc1 : (k === 1 ? (j % 2 ? disc0 : disc1) : disc2), fl)); }
      for (let j = 0; j < NA; j++) { if (!prev) M.tri(ctr, cur[j], cur[(j + 1) % NA]); else M.quad(prev[j], cur[j], cur[(j + 1) % NA], prev[(j + 1) % NA]); }
      prev = cur;
    }
    // back (green calyx)
    const back = M.v(hc.clone().addScaledVector(hn, -HR * 0.3), st0, fl);
    for (let j = 0; j < NA; j++) M.tri(back, prev[(j + 1) % NA], prev[j]);
    // petals (2 layers)
    for (let layer = 0; layer < 2; layer++) {
      const np = 16; const pc = layer === 0 ? C(0xffb300) : C(0xffd83a);
      for (let j = 0; j < np; j++) {
        const ang = ((j + layer * 0.5) / np) * TAU; const dir = t1.clone().multiplyScalar(Math.cos(ang)).addScaledVector(t2, Math.sin(ang));
        const b = hc.clone().addScaledVector(dir, HR * 0.92).addScaledVector(hn, -layer * 0.012);
        const pd = dir.clone().addScaledVector(hn, layer === 0 ? -0.15 : 0.05).normalize(); const perp = new V3().crossVectors(hn, dir).normalize();
        M.kite(b, pd, perp, hn, HR * (layer === 0 ? 0.62 : 0.55), HR * 0.12, { c0: tone(pc, 0.85), c1: tone(pc, 1.1), at: 0.4, droop: 0.05, fold: 0.2, f0: fl, f1: fl + 0.02 });
      }
    }
  }
  vb.add(leaf, M.geo());
  return { radius: 0.6, height: maxH + 0.3, collider: null };
}

// ================================================================= public API
const BUILDERS = { palm, bananaTree, jungleTree, pine, bush, flowers, grass, fern, cactus, mushroom, rock, boulder, pebbles, coral, seaweed, shell, starfish, iceCrystal, crystal, driftwood, bamboo, reeds, lavaRock, deadTree, flowerTree, sunflower };
const LOD_KINDS = new Set(['palm', 'bananaTree', 'jungleTree', 'pine', 'bush', 'cactus', 'mushroom', 'rock', 'boulder', 'iceCrystal', 'crystal', 'driftwood', 'bamboo', 'lavaRock', 'deadTree', 'flowerTree']);
const _variants = new Map();

function build(kind, seed, opts, lod) {
  const fn = BUILDERS[kind]; if (!fn) throw new Error('nature: unknown kind ' + kind);
  const key = `${kind}:${seed}:${lod ? 1 : 0}:${JSON.stringify(opts)}`;
  if (_variants.has(key)) return _variants.get(key);
  const r = rng((seed * 7919 + hashStr(kind)) | 0);
  const vb = new VB();
  const info = fn(vb, r, opts, lod);
  const out = { kind, seed, parts: vb.build(), radius: info.radius, height: info.height, collider: info.collider, tris: vb.tris };
  _variants.set(key, out);
  return out;
}
// Full-detail variant. parts: one { geometry, material } per material; geometry is centred at the base (y up).
export function makeVariant(kind, seed = 1, opts = {}) { return build(kind, seed, opts, false); }
// Very cheap (<= 60 tris) far-LOD version of the same seed; null for kinds where it makes no sense.
export function lowVariant(kind, seed = 1, opts = {}) { return LOD_KINDS.has(kind) ? build(kind, seed, opts, true) : null; }
// Convenience: a plain Group of meshes for one-off placement (not instanced).
export function variantMesh(kind, seed = 1, opts = {}, lod = false) {
  const v = lod ? lowVariant(kind, seed, opts) : makeVariant(kind, seed, opts);
  const g = new THREE.Group(); g.name = kind;
  if (!v) return g;
  for (const p of v.parts) { const m = new THREE.Mesh(p.geometry, p.material); m.castShadow = true; m.receiveShadow = true; g.add(m); }
  g.userData.variant = v;
  return g;
}
// Build one InstancedMesh per part for a list of matrices (helper for the game / previews).
export function instanced(variant, matrices, { castShadow = true, receiveShadow = true } = {}) {
  const g = new THREE.Group();
  for (const p of variant.parts) {
    const im = new THREE.InstancedMesh(p.geometry, p.material, matrices.length);
    matrices.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceMatrix.needsUpdate = true;
    im.castShadow = castShadow; im.receiveShadow = receiveShadow; im.computeBoundingSphere();
    g.add(im);
  }
  return g;
}
void glowMat;
