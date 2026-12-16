// Ambient life drawn on the GPU: leaves and petals drifting down from nearby trees, butterflies over flowers by
// day, fireflies at night and gull flocks circling the islands. One draw call each (fireflies and butterflies
// are never both visible), all motion in the vertex shader from the shared time/wind uniforms. The CPU only
// re-picks nearby anchor points (trees, flowers) twice a second from the lists decor records per island.
// Counts follow the quality preset's `life` factor (0 on veryLow) through instanceCount: no recompiles.
import * as THREE from 'three';
import { shaderTime, windUniform } from '../core/materials.js';
import { particleAtlas } from '../core/textures.js';
import { terrainFx } from '../world/terrain.js';

const MAX = { leaves: 64, flies: 20, glow: 56, birds: 132 };
// isl.life is a flat list: x, ground y, z, plant height, type (see LIFE_TYPES in decor.js)
const LEAF_T = new Set([10, 11, 12, 13, 14]); const FLY_T = new Set([1, 2, 5, 13]); const GLOW_T = new Set([1, 2, 3, 4, 6, 7, 11, 12]);
const LEAF_COL = { 10: [0x9bc64a, 0xc8c25a], 11: [0x7cc04a, 0xa8d060], 12: [0x5fae45, 0x8cc850], 13: [0xff9ec8, 0xffd0e4], 14: [0xb07a3a, 0xd09a50] };
const FLY_COL = [0xff7ab8, 0xffb43a, 0x7ad0ff, 0xb48cff, 0xfff05a, 0xffffff, 0xff6a5a];
const BIRD_SKIP = new Set(['port', 'gull', 'palm', 'twins', 'shell', 'ice']); // these already have gull flocks (or are too cold)

const common = /* glsl */`
uniform float uTime; uniform vec3 uWind; uniform float uDay;
attribute vec4 aAnchor; attribute vec4 aSeed; attribute vec3 aTint;
varying vec2 vUv; varying vec3 vCol;
#include <fog_pars_vertex>
`;
const fragAtlas = /* glsl */`
uniform sampler2D uAtlas; varying vec2 vUv; varying vec3 vCol;
#include <fog_pars_fragment>
void main(){
  vec4 t = texture2D(uAtlas, vUv); if (t.a < 0.45) discard;
  gl_FragColor = vec4(t.rgb * vCol, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
const atlasUv = (tile) => `vUv = (vec2(${tile % 4}.0, ${Math.floor(tile / 4)}.0) + vec2(uv.x, 1.0 - uv.y)) / 4.0; vUv.y = 1.0 - vUv.y;`;

// leaves: fall from a random spot in the canopy, drift downwind, swing and tumble, then loop
const leafVert = common + /* glsl */`
void main(){
  float P = 5.0 + aSeed.x * 5.0; float t = fract(uTime / P + aSeed.y);
  vec3 p = aAnchor.xyz; float ang = aSeed.w * 6.2832; float rad = (0.25 + aSeed.z * 0.75) * clamp(aAnchor.w * 0.3, 0.8, 2.6);
  p.xz += vec2(cos(ang), sin(ang)) * rad; p.y += aAnchor.w * 0.82;
  float fall = t * aAnchor.w * 0.85; p.y -= fall;
  p.xz += uWind.xz * fall * 0.5;
  float sw = uTime * (1.6 + aSeed.x * 1.2) + aSeed.y * 40.0;
  p.x += sin(sw) * 0.5 * min(1.0, t * 5.0); p.z += cos(sw * 0.8) * 0.35 * min(1.0, t * 5.0);
  float s = 0.34 * smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.88, 1.0, t));
  float a1 = sw * 1.3, a2 = sw * 0.6 + aSeed.z * 6.0;
  vec3 ax = normalize(vec3(cos(a1), sin(a1) * 0.7, sin(a1) * 0.5));
  vec3 ay = normalize(cross(ax, vec3(0.35 * sin(a2), 1.0, 0.35 * cos(a2))));
  vec3 wp = p + (ax * position.x + ay * position.y) * s;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0); gl_Position = projectionMatrix * mvPosition;
  ${atlasUv(8)}
  vCol = aTint * uDay * (0.8 + 0.25 * sin(a1 + 1.0));
  #include <fog_vertex>
}`;

// butterflies: two wings hinged on the body, flapping; wander in loops around a flower patch, little hops
const flyVert = common + /* glsl */`
void main(){
  float t = uTime + aSeed.y * 50.0; float R = aAnchor.w;
  vec3 c = aAnchor.xyz;
  float f1 = 0.35 + aSeed.x * 0.3, f2 = 0.27 + aSeed.z * 0.3;
  vec3 p = c + vec3(sin(t * f1 + aSeed.w * 6.0) * R, 0.7 + aSeed.z * 0.9 + sin(t * 1.7 + aSeed.x * 5.0) * 0.25 + max(0.0, sin(t * 0.9)) * 0.4, sin(t * f2 + aSeed.y * 6.0) * R * 0.8);
  vec2 v = vec2(cos(t * f1 + aSeed.w * 6.0) * R * f1, cos(t * f2 + aSeed.y * 6.0) * R * 0.8 * f2);
  vec2 fw = normalize(v + vec2(0.0001)); vec3 F = vec3(fw.x, 0.0, fw.y); vec3 Rt = vec3(fw.y, 0.0, -fw.x);
  float flap = (sin(t * (13.0 + aSeed.x * 6.0)) * 0.5 + 0.5) * 1.25 - 0.15;
  vec3 local = Rt * cos(flap) * position.x + vec3(0.0, 1.0, 0.0) * sin(flap) * abs(position.x) + F * position.y;
  float s = 0.24 + aSeed.z * 0.08;
  vec3 wp = p + local * s;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0); gl_Position = projectionMatrix * mvPosition;
  vUv = uv;
  vCol = aTint * uDay;
  #include <fog_vertex>
}`;
const flyFrag = /* glsl */`
varying vec2 vUv; varying vec3 vCol;
#include <fog_pars_fragment>
void main(){
  // uv.x 0 at the body .. 1 at the wing tip; uv.y 0 back .. 1 front: a fore-wing and a hind-wing lobe
  vec2 u = vUv; float x = u.x;
  float d1 = length((vec2(x, u.y) - vec2(0.42, 0.68)) * vec2(1.0, 1.35));
  float d2 = length((vec2(x, u.y) - vec2(0.34, 0.27)) * vec2(1.15, 1.25));
  float d = min(d1 / 0.44, d2 / 0.3); if (d > 1.0 || x < 0.04) discard;
  vec3 col = mix(vCol, vCol * 0.35, smoothstep(0.72, 0.86, d)); col = mix(col, vec3(1.0) * length(vCol) * 0.6, step(length(vec2(x, u.y) - vec2(0.62, 0.74)), 0.07));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// fireflies: soft glowing points that drift low over the plants and blink
const glowVert = common + /* glsl */`
uniform float uNight; varying float vA;
void main(){
  float t = uTime * (0.25 + aSeed.x * 0.2) + aSeed.y * 30.0; float R = aAnchor.w;
  vec3 p = aAnchor.xyz + vec3(sin(t + aSeed.w * 6.0) * R, 0.35 + aSeed.z * 1.6 + sin(t * 2.3 + aSeed.x * 9.0) * 0.3, cos(t * 0.8 + aSeed.y * 6.0) * R);
  float blink = pow(max(0.0, sin(uTime * (0.9 + aSeed.z * 0.8) + aSeed.w * 30.0)), 4.0);
  vec4 mvPosition = viewMatrix * vec4(p, 1.0); mvPosition.xy += position.xy * (0.3 + 0.35 * blink);
  vA = blink * uNight * smoothstep(1.5, 4.0, -mvPosition.z); // no big blobs right in front of the camera
  gl_Position = projectionMatrix * mvPosition;
  ${atlasUv(0)}
  vCol = aTint;
  #include <fog_vertex>
}`;
const glowFrag = /* glsl */`
uniform sampler2D uAtlas; varying vec2 vUv; varying vec3 vCol; varying float vA;
#include <fog_pars_fragment>
void main(){
  float a = texture2D(uAtlas, vUv).a * vA; if (a < 0.01) discard;
  gl_FragColor = vec4(vCol * (1.0 + 2.0 * a), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// gulls: loop around a point over the island, bank into the turn, flap in bursts then glide
const birdVert = common + /* glsl */`
attribute float aShade;
void main(){
  float dir = aSeed.z > 0.5 ? 1.0 : -1.0; float R = aAnchor.w;
  float ang = aSeed.y * 6.2832 + uTime * (6.0 + aSeed.x * 4.0) / R * dir;
  vec3 p = aAnchor.xyz + vec3(cos(ang) * R, sin(uTime * 0.3 + aSeed.w * 6.0) * 2.0, sin(ang) * R);
  vec3 F = normalize(vec3(-sin(ang), 0.0, cos(ang)) * dir); vec3 Rt = normalize(cross(F, vec3(0.0, 1.0, 0.0)));
  float bank = 0.35 * dir; vec3 U = vec3(0.0, cos(bank), 0.0) + Rt * sin(bank); Rt = Rt * cos(bank) - vec3(0.0, sin(bank), 0.0);
  float burst = smoothstep(0.2, 0.6, sin(uTime * 0.45 + aSeed.w * 20.0));
  float flap = sin(uTime * 9.0 + aSeed.x * 30.0) * 0.55 * burst + 0.12;
  float ax = abs(position.x); float lift = sin(flap) * ax + (ax > 0.45 ? sin(flap * 1.6) * (ax - 0.45) : 0.0);
  vec3 local = Rt * position.x + U * (position.y + lift) + F * position.z;
  vec3 wp = p + local * (1.9 + aSeed.x * 0.8);
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0); gl_Position = projectionMatrix * mvPosition;
  vUv = uv; vCol = aTint * aShade * uDay;
  #include <fog_vertex>
}`;
const flatFrag = /* glsl */`
varying vec2 vUv; varying vec3 vCol;
#include <fog_pars_fragment>
void main(){
  gl_FragColor = vec4(vCol, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const _c = new THREE.Color();
function makeLayer(scene, base, max, vert, frag, o = {}) {
  const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k]);
  const A = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); return a; };
  const aAnchor = A(4), aSeed = A(4), aTint = A(3); aAnchor.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aAnchor', aAnchor); g.setAttribute('aSeed', aSeed); g.setAttribute('aTint', aTint); g.instanceCount = 0;
  for (let i = 0; i < max * 4; i++) aSeed.array[i] = Math.random();
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uDay: { value: 1 }, uNight: { value: 0 }, uAtlas: { value: null } }]);
  uniforms.uTime = shaderTime; uniforms.uWind = windUniform; uniforms.uAtlas.value = o.atlas ? particleAtlas() : null;
  const m = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms, fog: true, side: THREE.DoubleSide, transparent: !!o.additive, depthWrite: !o.additive, blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = o.additive ? 4 : 0; mesh.name = o.name || 'ambient';
  scene.add(mesh);
  return { mesh, g, aAnchor, aSeed, aTint, uniforms, max, n: 0 };
}

export class Ambient {
  constructor(game) {
    this.name = 'ambient'; this.game = game; this.t = 0; this.key = '';
    this.pick = new Float32Array(48 * 5); this.cand = new Float32Array(1024 * 6); // scratch: nearest anchors
  }
  init() {
    const g = this.game; const S = g.scene;
    const quad = new THREE.PlaneGeometry(1, 1);
    // two wings side by side: x -1..0 and 0..1 (uv.x 0 at the body)
    const wings = new THREE.BufferGeometry(); wings.setAttribute('position', new THREE.Float32BufferAttribute([-1, -0.5, 0, 0, -0.5, 0, 0, 0.5, 0, -1, 0.5, 0, 0, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0, 0, 0.5, 0], 3));
    wings.setAttribute('uv', new THREE.Float32BufferAttribute([1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2)); wings.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    this.leaves = makeLayer(S, quad, MAX.leaves, leafVert, fragAtlas, { atlas: true, name: 'ambient-leaves' });
    this.flies = makeLayer(S, wings, MAX.flies, flyVert, flyFrag, { name: 'ambient-butterflies' });
    this.glow = makeLayer(S, quad, MAX.glow, glowVert, glowFrag, { atlas: true, additive: true, name: 'ambient-fireflies' });
    for (let i = 0; i < MAX.glow; i++) { _c.setHSL(0.17 + Math.random() * 0.08, 1, 0.6); this.glow.aTint.setXYZ(i, _c.r, _c.g, _c.b); }
    for (let i = 0; i < MAX.flies; i++) { _c.set(FLY_COL[i % FLY_COL.length]); this.flies.aTint.setXYZ(i, _c.r, _c.g, _c.b); }
    // a gull: body + inner and outer wing panels (outer tips darker)
    const bp = [], bs = [], bi = []; const q4 = (a, b, c, d, sh) => { const o = bp.length / 3; bp.push(...a, ...b, ...c, ...d); bs.push(sh, sh, sh, sh); bi.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    for (const sd of [-1, 1]) { q4([0, 0, 0.18], [0.45 * sd, 0.03, 0.1], [0.45 * sd, 0.03, -0.12], [0, 0, -0.14], 1); q4([0.45 * sd, 0.03, 0.1], [0.95 * sd, -0.04, -0.02], [0.95 * sd, -0.04, -0.12], [0.45 * sd, 0.03, -0.12], 0.45); }
    q4([-0.06, 0.02, 0.32], [0.06, 0.02, 0.32], [0.05, 0, -0.38], [-0.05, 0, -0.38], 0.92);
    const bird = new THREE.BufferGeometry(); bird.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bird.setAttribute('aShade', new THREE.Float32BufferAttribute(bs, 1)); bird.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(bp.length / 3 * 2), 2)); bird.setIndex(bi);
    this.birds = makeLayer(S, bird, MAX.birds, birdVert, flatFrag, { name: 'ambient-gulls' });
    // birds: static flocks over the islands without one, interleaved so lower quality thins every flock evenly
    const isl = (g.world?.islands || g.islands || []).filter((i) => !BIRD_SKIP.has(i.id) && (i.h || 10) > 2);
    const B = this.birds; let n = 0;
    for (let k = 0; n < MAX.birds && isl.length; k++) for (const i of isl) {
      if (n >= MAX.birds) break; const a = (k * 2.4 + i.seed) % 6.28; const off = i.r * 0.25 * ((k % 3) / 2);
      B.aAnchor.setXYZW(n, i.x + Math.cos(a) * off, Math.max(16, (i.h || 10) + 10) + (k % 4) * 3 + Math.random() * 3, i.z + Math.sin(a) * off, 16 + Math.random() * Math.max(12, i.r * 0.35));
      _c.setRGB(0.97, 0.97, 0.95); B.aTint.setXYZ(n, _c.r, _c.g, _c.b); n++;
    }
    B.count = n; B.aAnchor.needsUpdate = true; B.aTint.needsUpdate = true;
    this.leaves.aTint.needsUpdate = true; this.flies.aTint.needsUpdate = true; this.glow.aTint.needsUpdate = true;
  }
  update(dt) {
    const g = this.game; if (!this.leaves) return;
    const life = g.quality?.life ?? 1; const indoor = !!g.inInterior;
    const night = g.sky?.night ?? 0; const day = 1 - night * 0.72;
    this.leaves.uniforms.uDay.value = this.flies.uniforms.uDay.value = this.birds.uniforms.uDay.value = day;
    // shader detail switches are uniforms (no recompiles when quality changes): sea sparkles & seabed caustics medium+
    const fx = g.quality?.fx ?? 1; if (g.ocean?.uniforms?.uFx) g.ocean.uniforms.uFx.value = fx >= 1 ? 1 : 0;
    terrainFx.uDetail.value = fx >= 1 ? 1 : 0;
    terrainFx.uCaus.value = fx >= 1 && g.sky ? g.sky.uniforms.uSunVis.value * (1 - night) * (1 - Math.min(1, (g.weather?.storm || 0) * 1.5)) * (fx >= 2 ? 0.85 : 0.7) : 0;
    this.glow.uniforms.uNight.value = Math.min(1, Math.max(0, (night - 0.35) * 2.5));
    // gulls: always there (count by quality), hidden indoors and in very bad weather
    const bn = indoor ? 0 : Math.min(this.birds.count, Math.round(this.birds.count * Math.min(1, life * 0.6)) * (g.weather?.storm > 0.6 ? 0 : 1));
    this.birds.g.instanceCount = bn; this.birds.mesh.visible = bn > 0;
    this.t -= dt; if (this.t > 0) return; this.t = 0.5;
    // nearby anchors from the islands around the camera
    const c = g.camera.position; const pick = this.pick; let np = 0;
    if (!indoor && life > 0 && c.y < 60) np = this.gather(c.x, c.z, 55);
    const want = (L, n) => Math.min(L.max, Math.round(n * life));
    this.fill(this.leaves, LEAF_T, np, want(this.leaves, 26), (L, i, a) => { const t = pick[a * 5 + 4]; const cs = LEAF_COL[t] || LEAF_COL[12]; _c.set(cs[i & 1]); L.aTint.setXYZ(i, _c.r, _c.g, _c.b); L.aAnchor.setXYZW(i, pick[a * 5], pick[a * 5 + 1], pick[a * 5 + 2], Math.max(2.5, pick[a * 5 + 3])); });
    const dayFlies = night < 0.4 && !(g.weather?.rain > 0.3);
    this.fill(this.flies, FLY_T, dayFlies ? np : 0, want(this.flies, 9), (L, i, a) => { L.aAnchor.setXYZW(i, pick[a * 5], pick[a * 5 + 1], pick[a * 5 + 2], 1.2 + (i % 3) * 0.8); }, 6, 2);
    this.fill(this.glow, GLOW_T, night > 0.35 ? np : 0, want(this.glow, 30), (L, i, a) => { L.aAnchor.setXYZW(i, pick[a * 5], pick[a * 5 + 1], pick[a * 5 + 2], 1.5 + (i % 4) * 0.9); }, 16, 3);
  }
  // nearest (up to 48) plant anchors within r of (x, z), written to this.pick as x, y, z, height, type
  gather(x, z, r) {
    const W = this.game.world; const list = W?.islands || this.game.islands || []; const cand = this.cand; let n = 0;
    for (const isl of list) {
      const L = isl.life; if (!L || Math.hypot(isl.x - x, isl.z - z) > isl.r * 1.2 + r) continue;
      for (let k = 0; k < L.length && n < 1024; k += 5) { const dx = L[k] - x, dz = L[k + 2] - z; const d = dx * dx + dz * dz; if (d > r * r) continue; const o = n * 6; cand[o] = d; cand[o + 1] = L[k]; cand[o + 2] = L[k + 1]; cand[o + 3] = L[k + 2]; cand[o + 4] = L[k + 3]; cand[o + 5] = L[k + 4]; n++; }
    }
    // partial selection of the 48 nearest
    const K = Math.min(48, n); const P = this.pick;
    for (let s = 0; s < K; s++) { let b = s; for (let j = s + 1; j < n; j++) if (cand[j * 6] < cand[b * 6]) b = j; if (b !== s) for (let q = 0; q < 6; q++) { const t = cand[s * 6 + q]; cand[s * 6 + q] = cand[b * 6 + q]; cand[b * 6 + q] = t; } P[s * 5] = cand[s * 6 + 1]; P[s * 5 + 1] = cand[s * 6 + 2]; P[s * 5 + 2] = cand[s * 6 + 3]; P[s * 5 + 3] = cand[s * 6 + 4]; P[s * 5 + 4] = cand[s * 6 + 5]; }
    return K;
  }
  // spread `want` instances over the picked anchors of the given types; only touches buffers when the set changes
  // (only the `cap` nearest anchors are used, so the life gathers where the player is instead of thinning out)
  fill(L, types, np, want, set, cap = 8, per = 4) {
    const pick = this.pick; let na = 0; const idx = L._idx || (L._idx = new Int16Array(48)); let sig = 0;
    for (let a = 0; a < np && na < cap; a++) if (types.has(pick[a * 5 + 4])) { idx[na++] = a; sig = (sig * 31 + Math.round(pick[a * 5]) * 7 + Math.round(pick[a * 5 + 2])) | 0; }
    const n = na ? Math.min(want, na * per) : 0;
    if (n === L.n && sig === L.sig) return;
    L.n = n; L.sig = sig; L.g.instanceCount = n; L.mesh.visible = n > 0; if (!n) return;
    for (let i = 0; i < n; i++) set(L, i, idx[i % na]);
    L.aAnchor.needsUpdate = true; L.aTint.needsUpdate = true;
  }
}
