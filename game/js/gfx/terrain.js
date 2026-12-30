// Heightfield terrain: 2 m samples near the play area, a coarse field out to the horizon, one instanced
// draw with distance-based detail, photo materials blended by height and slope, and sun shadows cast by
// the land itself worked out on the CPU.
import * as THREE from '../vendor/three.js';
import { G, S, setG, shared, Q, extend } from './globals.js';
import { clamp, lerp, sat, smooth } from '../core/util.js';
import { textureArray, texMeta } from './textures.js';

const half = THREE.DataUtils.toHalfFloat;

export class Terrain {
  constructor(engine, o) {
    this.e = engine; this.o = o; this.size = o.size ?? 1024; this.N = 513; this.cell = this.size / 512; this.half = this.size / 2;
    const n = this.N * this.N; this.H = new Float32Array(n); this.M = new Uint8Array(n * 4); this.I = new Uint16Array(n * 4); this.AO = new Float32Array(n); this.SH = new Float32Array(n);
    this.FN = 129; this.farSize = 8192; this.F = new Float32Array(this.FN * this.FN * 4);
    this.group = new THREE.Group();
  }
  async generate(tick) {
    const { N, cell, half: hs, H, o } = this; let t0 = performance.now();
    for (let j = 0; j < N; j++) {
      const z = j * cell - hs; for (let i = 0; i < N; i++) H[j * N + i] = o.height(i * cell - hs, z);
      if (performance.now() - t0 > 24) { await tick?.(j / N * .6); t0 = performance.now(); }
    }
    o.post?.(this); this.info(0, 0, N - 1, N - 1); await tick?.(.75); this.splat(0, 0, N - 1, N - 1); await tick?.(.9);
    const F = this.F, FN = this.FN, fs = this.farSize, fc = fs / (FN - 1), fh = o.far ?? o.height;
    for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) F[(j * FN + i) * 4] = fh(i * fc - fs / 2, j * fc - fs / 2);
    for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) { const g = (a, b) => F[(clamp(b, 0, FN - 1) * FN + clamp(a, 0, FN - 1)) * 4]; const dx = (g(i - 1, j) - g(i + 1, j)) / (2 * fc), dz = (g(i, j - 1) - g(i, j + 1)) / (2 * fc), l = Math.hypot(dx, 1, dz); const k = (j * FN + i) * 4; F[k + 1] = dx / l; F[k + 2] = dz / l; }
    this.textures(); return this;
  }
  raw(i, j) { const N = this.N; return this.H[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)]; }
  heightAt(x, z) {
    const N = this.N, u = clamp((x + this.half) / this.cell, 0, N - 1.0001), v = clamp((z + this.half) / this.cell, 0, N - 1.0001), i = u | 0, j = v | 0, fx = u - i, fz = v - j, k = j * N + i, H = this.H;
    return fx + fz < 1 ? H[k] + (H[k + 1] - H[k]) * fx + (H[k + N] - H[k]) * fz : H[k + N + 1] + (H[k + N] - H[k + N + 1]) * (1 - fx) + (H[k + 1] - H[k + N + 1]) * (1 - fz);
  }
  normalAt(x, z, out = new THREE.Vector3(), r = 1.5) { return out.set(this.heightAt(x - r, z) - this.heightAt(x + r, z), 2 * r, this.heightAt(x, z - r) - this.heightAt(x, z + r)).normalize(); }
// how thick the grass stands here, 0–1
  lush(x, z) { const { N, cell, half } = this, i = clamp(Math.round((x + half) / cell), 0, N - 1), j = clamp(Math.round((z + half) / cell), 0, N - 1); return this.M[(j * N + i) * 4 + 3] / 255; }
    slopeAt(x, z) { const r = 2; return Math.hypot(this.heightAt(x - r, z) - this.heightAt(x + r, z), this.heightAt(x, z - r) - this.heightAt(x, z + r)) / (2 * r); }
  ray(o, d, max = 200, step = 1.2) { let t = 0, pt = 0; while (t < max) { const y = o.y + d.y * t - this.heightAt(o.x + d.x * t, o.z + d.z * t); if (y < 0) { let a = pt, b = t; for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (o.y + d.y * m < this.heightAt(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; } return a; } pt = t; t += Math.max(step, y * .4); } return max; }
  info(i0, j0, i1, j1) {
    const { N, cell, H, I, AO } = this; i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(N - 1, i1); j1 = Math.min(N - 1, j1);
    const D = [[1, 0], [.7, .7], [0, 1], [-.7, .7], [-1, 0], [-.7, -.7], [0, -1], [.7, -.7]], R = [2, 6, 16];
    for (let j = j0 & ~1; j <= j1; j += 2) for (let i = i0 & ~1; i <= i1; i += 2) { const h = this.raw(i, j); let s = 0; for (const d of D) { let m = 0; for (const r of R) { const q = (this.raw(i + Math.round(d[0] * r), j + Math.round(d[1] * r)) - h) / (r * cell); if (q > m) m = q; } s += m / Math.sqrt(1 + m * m); } const a = Math.pow(1 - s / 8, 1.35); AO[j * N + i] = a; }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N + i; const i2 = i & ~1, j2 = j & ~1, i3 = Math.min(N - 1, i2 + 2), j3 = Math.min(N - 1, j2 + 2), fx = (i - i2) / 2, fz = (j - j2) / 2; const ao = lerp(lerp(AO[j2 * N + i2], AO[j2 * N + i3], fx), lerp(AO[j3 * N + i2], AO[j3 * N + i3], fx), fz);
      const dx = this.raw(i - 1, j) - this.raw(i + 1, j), dz = this.raw(i, j - 1) - this.raw(i, j + 1), l = Math.hypot(dx, 2 * cell, dz);
      I[k * 4] = half(dx / l); I[k * 4 + 1] = half(dz / l); I[k * 4 + 2] = half(ao || 1); I[k * 4 + 3] = half(H[k]);
    }
  }
  splat(i0, j0, i1, j1) {
    const { N, cell, half: hs, H, M, o } = this, w = [0, 0, 0, 0];
    for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) {
      const k = j * N + i, sl = Math.hypot(this.raw(i - 1, j) - this.raw(i + 1, j), this.raw(i, j - 1) - this.raw(i, j + 1)) / (2 * cell);
      w[0] = w[1] = w[2] = w[3] = 0; o.splat(i * cell - hs, j * cell - hs, H[k], sl, w, this.AO[(j & ~1) * N + (i & ~1)]); M[k * 4] = clamp(w[1], 0, 1) * 255; M[k * 4 + 1] = clamp(w[2], 0, 1) * 255; M[k * 4 + 2] = clamp(w[3], 0, 1) * 255; M[k * 4 + 3] = clamp(w[0], 0, 1) * 255;
    }
  }
  textures() {
    const N = this.N, mk = (d, f, t, lin = true, n = N) => { const x = new THREE.DataTexture(d, n, n, f, t); x.minFilter = x.magFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; x.needsUpdate = true; return x; };
    this.tH = mk(this.H, THREE.RedFormat, THREE.FloatType, false); this.tI = mk(this.I, THREE.RGBAFormat, THREE.HalfFloatType); this.tM = mk(this.M, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.S16 = new Uint16Array(N * N); this.tS = mk(this.S16, THREE.RedFormat, THREE.HalfFloatType); this.tF = mk(this.F, THREE.RGBAFormat, THREE.FloatType, false, this.FN);
  }
  // Sweep away from the sun, carrying the height of the shadow edge along (one pass over the field).
  shade(sun) {
    const { N, cell, H, SH, S16 } = this, hx = sun.x, hz = sun.z, hl = Math.hypot(hx, hz); if (sun.y <= .01) { SH.fill(-1e3); }
    else if (hl < .02) SH.set(H); else {
      const mj = Math.abs(hx) > Math.abs(hz), a = mj ? hx : hz, b = mj ? hz : hx, st = Math.sign(a), sk = b / Math.abs(a), drop = cell * Math.hypot(1, sk) * sun.y / hl;
      for (let q = 0; q < N; q++) { const p = st > 0 ? N - 1 - q : q, pr = p + st; for (let r = 0; r < N; r++) { const k = mj ? r * N + p : p * N + r; let s = H[k]; if (q > 0) { const u = r + sk, ui = Math.floor(u), f = u - ui; if (ui >= 0 && ui < N - 1) { const g = mj ? SH[ui * N + pr] * (1 - f) + SH[(ui + 1) * N + pr] * f : SH[pr * N + ui] * (1 - f) + SH[pr * N + ui + 1] * f; if (g - drop > s) s = g - drop; } } SH[k] = s; } }
    }
    for (let i = 0; i < SH.length; i++) S16[i] = half(Math.max(-500, SH[i] - H[i] < .02 ? SH[i] - 1.2 : SH[i])); this.tS.needsUpdate = true; this.shadeDir = sun.clone();
  }
  // change the ground in a disc: fn(dist 0..1, height, x, z) → new height; mat optional layer weights
  edit(x, z, r, fn, mat) {
    const { N, cell, half: hs, H, M } = this, ci = (x + hs) / cell, cj = (z + hs) / cell, rr = r / cell, i0 = Math.floor(ci - rr), i1 = Math.ceil(ci + rr), j0 = Math.floor(cj - rr), j1 = Math.ceil(cj + rr);
    for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) { const d = Math.hypot(i - ci, j - cj) / rr; if (d > 1) continue; const k = j * N + i; if (fn) H[k] = clamp(fn(d, H[k], i * cell - hs, j * cell - hs), -80, 400); }
    if (typeof mat === 'number') { const L = [3, 0, 1, 2][mat]; mat = (d, W, o) => { const k = Math.min(1, (1 - d) * 3); for (let q = 0; q < 4; q++) W[o + q] += ((q === L ? 255 : 0) - W[o + q]) * k; }; }
    this.info(i0 - 16, j0 - 16, i1 + 16, j1 + 16); this.splat(i0 - 1, j0 - 1, i1 + 1, j1 + 1);
    if (mat) for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) { const d = Math.hypot(i - ci, j - cj) / rr; if (d > 1) continue; mat(d, M, (j * N + i) * 4); }
    this.dirty = true;
  }
  flush() { if (!this.dirty) return; this.dirty = false; this.tH.needsUpdate = this.tI.needsUpdate = this.tM.needsUpdate = true; if (this.shadeDir) this.shade(this.shadeDir); this.onEdit?.(); }

  async build(renderer, base) {
    const L = this.o.layers, meta = await texMeta(base), sz = [512, 512, 1024, 1024][Q.level]; const ids = L.map(l => l.t);
    const [a, n] = await Promise.all([textureArray(renderer, base, ids, 'c', sz), textureArray(renderer, base, ids, 'n', sz)]); this.arr = [a, n];
    const q = Q.level === 0 ? 16 : 32, node = Q.level === 0 ? this.cell * 16 : this.cell * 32; this.q = q; this.node = node; this.R0 = Q.level === 0 ? 2.45 * node : 2.6 * node;
    const g = new THREE.InstancedBufferGeometry(), P = new Float32Array((q + 1) * (q + 1) * 3), X = []; for (let j = 0; j <= q; j++) for (let i = 0; i <= q; i++) P.set([i, 0, j], (j * (q + 1) + i) * 3);
    for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) { const p = j * (q + 1) + i; X.push(p, p + q + 1, p + 1, p + 1, p + q + 1, p + q + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(X); this.max = 700; this.inst = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3), 3); this.inst.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iN', this.inst); g.instanceCount = 0;
    const lay = i => L[i] ?? L[0], fac = l => { const m = meta[l.t].mean, c = l.c ? new THREE.Color(l.c) : new THREE.Color(...m); return new THREE.Vector4(c.r / m[0], c.g / m[1], c.b / m[2], 1 / (l.m ?? meta[l.t].m)); };
    const uni = this.uni = {
      tA: { value: a }, tN: { value: n }, tM: { value: this.tM }, tH: { value: this.tH }, tF: { value: this.tF }, uLc: { value: [0, 1, 2, 3].map(i => fac(lay(i))) }, uLp: { value: [0, 1, 2, 3].map(i => new THREE.Vector4(lay(i).r ?? meta[lay(i).t].rough, lay(i).n ?? 1, lay(i).emit ?? 0, lay(i).glint ?? 0)) },
      uR: { value: new THREE.Vector4(this.R0 / this.cell, this.size, this.N, this.FN) }, uLav: { value: new THREE.Color(...(this.o.lava ?? [3.2, .55, .06])) }, uFarS: { value: new THREE.Vector4(...(this.o.farRule ?? [.55, .95, 1e4, 1e5])) }, uMac: { value: this.o.macro ?? .3 }
    };
    const m = this.mat = extend(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), 'terrain' + ids.length, sh => {
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + TV).replace('#include <beginnormal_vertex>', 'vec3 tpos = terrPos(); vec3 objectNormal = vFarN;').replace('#include <begin_vertex>', 'vec3 transformed = tpos;');
      sh.fragmentShader = '#define TERRAIN\n' + sh.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray;').replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + TF)
        .replace('#include <map_fragment>', 'vec3 tWN, tEm; float tRo; terrainSurface(diffuseColor.rgb, tWN, tRo, tEm); totalEmissiveRadiance += tEm;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tRo;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(tWN, 0.)).xyz); vec3 nonPerturbedNormal = normal;').replace('#include <normal_fragment_maps>', '');
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.matrixAutoUpdate = false; this.group.add(this.mesh);
    shared.tI.value = this.tI; shared.tS.value = this.tS; setG('terr', 512 / 513 / this.size, this.cell, this.N, this.half);
    this.box = new THREE.Box3(); this.ranges = this.levels(); return this;
  }
  // min/max height per node for culling
  levels() { const { N, H } = this, n = Math.round(512 / (this.node / this.cell)), st = this.node / this.cell, r = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let a = 1e9, b = -1e9; for (let y = 0; y <= st; y += 2) for (let x = 0; x <= st; x += 2) { const h = H[(j * st + y) * N + i * st + x]; if (h < a) a = h; if (h > b) b = h; } r.push(a, b); } this.rn = n; return r; }
  update(cam, frustum) {
    const a = this.inst.array; let c = 0; const cx = cam.x, cz = cam.z, B = this.box, hs = this.half, top = this.o.top ?? 260;
    const visit = (x, z, s, lv) => {
      const nx = clamp(cx, x, x + s), nz = clamp(cz, z, z + s), d = Math.hypot(nx - cx, nz - cz); let lo = this.o.low ?? -60, hi = top;
      if (lv <= 2 && x >= -hs && z >= -hs && x + s <= hs && z + s <= hs) { lo = 1e9; hi = -1e9; const k = 1 << lv, i0 = Math.round((x + hs) / this.node), j0 = Math.round((z + hs) / this.node); for (let j = j0; j < j0 + k; j++) for (let i = i0; i < i0 + k; i++) { const o = (j * this.rn + i) * 2; if (this.ranges[o] < lo) lo = this.ranges[o]; if (this.ranges[o + 1] > hi) hi = this.ranges[o + 1]; } }
      B.min.set(x, lo - 2, z); B.max.set(x + s, hi + 2, z + s); if (!frustum.intersectsBox(B)) return;
      if (lv > 0 && d < this.R0 * (1 << (lv - 1))) { const h = s / 2; visit(x, z, h, lv - 1); visit(x + h, z, h, lv - 1); visit(x, z + h, h, lv - 1); visit(x + h, z + h, h, lv - 1); return; }
      if (c < this.max) { a[c * 3] = x; a[c * 3 + 1] = z; a[c * 3 + 2] = s / this.q; c++; }
    };
    let lv = 0, s = this.node; while (s < this.farSize) { s *= 2; lv++; } visit(-s / 2, -s / 2, s, lv);
    this.mesh.geometry.instanceCount = c; this.inst.needsUpdate = true; this.count = c;
  }
  dispose() { this.mesh?.geometry.dispose(); this.mat?.dispose(); for (const t of [this.tH, this.tI, this.tM, this.tS, this.tF]) t?.dispose(); this.arr?.forEach(t => t.userData.free()); }
}

export const TERR_H = /* glsl */`
uniform highp sampler2D tH, tF; uniform vec4 uR;
float hNear(vec2 p){ vec2 t = clamp((p / uR.y + .5) * (uR.z - 1.), vec2(0.), vec2(uR.z - 1.001)); vec2 i = floor(t), f = t - i; ivec2 c = ivec2(i); return mix(mix(texelFetch(tH, c, 0).r, texelFetch(tH, c + ivec2(1,0), 0).r, f.x), mix(texelFetch(tH, c + ivec2(0,1), 0).r, texelFetch(tH, c + ivec2(1,1), 0).r, f.x), f.y); }
vec3 hFar(vec2 p){ vec2 t = clamp((p / 8192. + .5) * (uR.w - 1.), vec2(0.), vec2(uR.w - 1.001)); vec2 i = floor(t), f = t - i; ivec2 c = ivec2(i); return mix(mix(texelFetch(tF, c, 0).rgb, texelFetch(tF, c + ivec2(1,0), 0).rgb, f.x), mix(texelFetch(tF, c + ivec2(0,1), 0).rgb, texelFetch(tF, c + ivec2(1,1), 0).rgb, f.x), f.y); }
float farK(vec2 p){ float e = max(abs(p.x), abs(p.y)); return smoothstep(uR.y * .5 - 100., uR.y * .5 - 6., e); }
float terrH(vec2 p){ float k = farK(p); float h = k < 1. ? hNear(p) : 0.; return k > 0. ? mix(h, hFar(p).x, k) : h; }
`;
const TV = TERR_H + /* glsl */`
attribute vec3 iN; varying vec3 vFarN;
vec3 terrPos(){ vec2 g = position.xz, p = iN.xy + g * iN.z; float d = distance(p, cameraPosition.xz), e = uR.x * iN.z, k = clamp((d - e * .74) / (e * .22), 0., 1.); g -= fract(g * .5) * 2. * k; p = iN.xy + g * iN.z; vec3 f = hFar(p); float fk = farK(p); vFarN = vec3(f.y, sqrt(max(.05, 1. - f.y*f.y - f.z*f.z)), f.z); return vec3(p.x, fk >= 1. ? f.x : mix(hNear(p), f.x, fk), p.y); }
`;
const TF = /* glsl */`
uniform sampler2DArray tA, tN; uniform sampler2D tM, tMir; uniform mat4 uMir; uniform vec4 uLc[4], uLp[4], uFarS; uniform vec3 uLav; uniform float uMac; varying vec3 vFarN;
vec2 gx_, gy_;
vec3 tAlb(vec2 u, int l){ vec4 c = uLc[l]; float s = c.w; vec3 a = textureGrad(tA, vec3(u * s, float(l)), gx_ * s, gy_ * s).rgb; return a * c.rgb; }
vec3 tNrm(vec2 u, int l){ float s = uLc[l].w; vec3 n = textureGrad(tN, vec3(u * s, float(l)), gx_ * s, gy_ * s).rgb; return vec3((n.xy * 2. - 1.) * uLp[l].y, n.z); }
void terrainSurface(inout vec3 col, out vec3 N, out float ro, out vec3 em){
  vec3 p = vFogW; float dist = distance(p, cameraPosition); vec2 tuv = terrUV(p.xz); vec4 ti = texture2D(tI, tuv); float e = max(abs(p.x), abs(p.z)), fk = smoothstep(uG[11].w - 90., uG[11].w - 8., e);
  N = normalize(mix(vec3(ti.x, sqrt(max(.03, 1. - ti.x*ti.x - ti.y*ti.y)), ti.y), normalize(vFarN), fk)); vec3 N0 = N;
  vec4 w = texture2D(tM, tuv); vec4 mac = texture2D(tCl, p.xz * .0061), mac2 = texture2D(tCl, p.xz * .043 + .37);
  if (fk > 0.) { float sl = length(N.xz) / max(N.y, .05); float c1 = smoothstep(uFarS.x, uFarS.y, sl + (mac2.r - .5) * .5), c2 = smoothstep(uFarS.z, uFarS.w, p.y + (mac.r - .5) * 40.) * (1. - c1 * .7); vec4 fw = vec4(c1, c2, 0., 0.); w = mix(w, fw, fk); }
  float w0 = max(0., 1. - w.x - w.y - w.z); vec4 W = vec4(w0, w.xyz); em = vec3(0.);
  gx_ = dFdx(p.xz); gy_ = dFdy(p.xz); vec3 dpx = dFdx(p), dpy = dFdy(p);
  vec3 cs[4]; vec3 ns[4]; vec4 hh = vec4(0.); vec4 b;
  float fz = smoothstep(14., 90., dist), near = 1. - smoothstep(60., 220., dist);
  for (int i = 0; i < 4; i++) { cs[i] = vec3(0.); ns[i] = vec3(0., 0., .5); }
  #if QL > 0
  #define FARMIX(I) { vec3 far = tAlb(p.zx * .187 + 7.3, I); cs[I] = mix(cs[I], far, .25 + .45 * fz); }
  #else
  #define FARMIX(I)
  #endif
  #define LAYER(I, WGT) if (WGT > .012) { cs[I] = tAlb(p.xz, I); FARMIX(I) ns[I] = tNrm(p.xz, I); hh[I] = ns[I].z; }
  LAYER(0, W.x)
  if (W.y > .012) { // cliffs: projected from the sides so the rock does not stretch
    vec3 bn = pow(abs(N), vec3(5.)); bn /= bn.x + bn.y + bn.z; vec3 c = vec3(0.), nn = vec3(0.); vec2 sx = gx_, sy = gy_; float sc = 1.;
    if (bn.x > .02) { gx_ = dpx.zy; gy_ = dpy.zy; c += bn.x * mix(tAlb(p.zy, 1), tAlb(p.zy * .23 + 3.1, 1), .3 + .4 * fz); vec3 t = tNrm(p.zy, 1); nn += bn.x * vec3(0., t.y, t.x); hh.y += bn.x * t.z; }
    if (bn.z > .02) { gx_ = dpx.xy; gy_ = dpy.xy; c += bn.z * mix(tAlb(p.xy, 1), tAlb(p.xy * .23 + 1.7, 1), .3 + .4 * fz); vec3 t = tNrm(p.xy, 1); nn += bn.z * vec3(t.x, t.y, 0.); hh.y += bn.z * t.z; }
    gx_ = sx; gy_ = sy;
    if (bn.y > .02) { c += bn.y * mix(tAlb(p.xz, 1), tAlb(p.xz * .23, 1), .3 + .4 * fz); vec3 t = tNrm(p.xz, 1); nn += bn.y * vec3(t.x, 0., t.y); hh.y += bn.y * t.z; }
    cs[1] = c; ns[1] = nn; }
  LAYER(2, W.z)
  LAYER(3, W.w)
  b = W + (hh - .5) * .62 * smoothstep(0., .22, W); float mx = max(max(b.x, b.y), max(b.z, b.w)) - .16; b = max(b - mx, 0.) * step(.012, W); b /= max(b.x + b.y + b.z + b.w, 1e-4);
  col = cs[0] * b.x + cs[1] * b.y + cs[2] * b.z + cs[3] * b.w;
  float mv = (mac.r - .5) * 1.5 + (mac2.r - .5) * .7; col *= 1. + mv * uMac; col = mix(col, col * vec3(1.10, 1., .84), clamp(mac.b * 1.6 - .5, 0., 1.) * uMac);
  vec2 f = ns[0].xy * b.x + ns[2].xy * b.z + ns[3].xy * b.w; vec3 dn = vec3(f.x, 0., f.y) + ns[1] * vec3(1., step(.012, W.y), 1.) * b.y * vec3(1., 1., 1.);
  if (W.y <= .012) dn = vec3(f.x, 0., f.y);
  ro = dot(b, vec4(uLp[0].x, uLp[1].x, uLp[2].x, uLp[3].x)); float hgt = dot(b, hh);
  N = normalize(N + dn * (.35 + .65 * near));
  // hot cracks
  vec4 emw = b * vec4(uLp[0].z, uLp[1].z, uLp[2].z, uLp[3].z); float es = emw.x + emw.y + emw.z + emw.w; if (es > .003) { float cr = smoothstep(.34, .04, hgt); float pul = .7 + .5 * sin(uTime * .8 + mac2.r * 14.) * mac2.g; em += uLav * cr * es * pul * (.6 + .8 * mac.r); }
  float gl = dot(b, vec4(uLp[0].w, uLp[1].w, uLp[2].w, uLp[3].w)); if (gl > .01 && near > .05) { vec2 gp = p.xz * 34.; vec2 id = floor(gp); float r = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453); vec3 vd = normalize(cameraPosition - p); float g = step(.985, r) * pow(max(0., dot(normalize(vd + uSun), normalize(N + (fract(vec3(r * 91.7, r * 47.3, r * 23.9)) - .5) * .9))), 60.); col += g * gl * 5. * near; }
  float wetp = uG[0].z; if (wetp > .3) { float pud = smoothstep(.3, .9, wetp) * smoothstep(.42 + (mac2.g - .5) * .5, .2, hgt * .6 + (mac.b - .3) * .7) * smoothstep(.985, .998, N0.y); N = normalize(mix(N, N0, pud)); ro = mix(ro, .03, pud); col *= 1. - .35 * pud;
    #if QL > 1
    if (uG[19].x > .5 && uG[8].z < -500.) { vec4 q = uMir * vec4(p.x, uG[19].y, p.z, 1.); vec2 mu = q.xy / q.w + (N.xz - N0.xz) * .03 + dn.xz * .012 * (1. - pud); vec3 vv = normalize(cameraPosition - p); float fr = .03 + .97 * pow(1. - max(dot(vv, N0), 0.), 4.5); vec3 rc = texture2D(tMir, clamp(mu, .002, .998)).rgb; if (pud < .6) rc = (rc + texture2D(tMir, clamp(mu + vec2(0., .012), .002, .998)).rgb + texture2D(tMir, clamp(mu - vec2(.004, .015), .002, .998)).rgb) / 3.; em += rc * fr * mix(.42, 1., pud) * smoothstep(.3, .8, wetp) * step(abs(p.y - uG[19].y), .6); }
    #endif
  }
}
`;
