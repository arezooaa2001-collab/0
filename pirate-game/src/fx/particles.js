// GPU-instanced billboard particle system with an atlas of 16 sprite types and many presets
// (splashes, cannon smoke, coloured cartoon smoke, confetti, stars, coins, sparkles, dust, bubbles, fireworks...).
import * as THREE from 'three';
import { particleAtlas } from '../core/textures.js';

export const TILE = { soft: 0, smoke: 1, star: 2, spark: 3, confetti: 4, coin: 5, drop: 6, ring: 7, leaf: 8, bubble: 9, heart: 10, sparkle: 11, splash: 12, dust: 13, note: 14, snow: 15 };

const _bsDrop = { pos: null, count: 3, tile: TILE.drop, colors: [0xffffff, 0xe4f7ff], size: [0.25, 0.55], vel: null, speed: [1, 3], spreadY: 0.4, up: [2, 4.5], gravity: 11, life: [0.45, 0.8], alpha: 0.9, spin: 0, rot: 0, radius: 0.4 };
const _bsMist = { pos: null, count: 1, tile: TILE.splash, color: 0xf4fbff, size: [1, 1.8], grow: 1.6, vel: [0, 0.6, 0], speed: [0.2, 0.8], drag: 1.5, life: [0.35, 0.6], alpha: 0.5, spin: 0.5, radius: 0.3 };

const vert = /* glsl */`
attribute vec3 aPos; attribute vec4 aColor; attribute vec3 aMisc; // size, tile, rot
varying vec2 vUv; varying vec4 vColor;
#include <fog_pars_vertex>
void main(){
  float tile = aMisc.y; float c = cos(aMisc.z), s = sin(aMisc.z);
  vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
  vec2 cell = vec2(mod(tile, 4.0), floor(tile / 4.0));
  vUv = (cell + vec2(uv.x, 1.0 - uv.y)) / 4.0; vUv.y = 1.0 - vUv.y;
  vColor = aColor;
  vec4 mvPosition = modelViewMatrix * vec4(aPos, 1.0);
  mvPosition.xy += p * aMisc.x;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const frag = /* glsl */`
uniform sampler2D uAtlas; varying vec2 vUv; varying vec4 vColor;
#include <fog_pars_fragment>
void main(){
  vec4 t = texture2D(uAtlas, vUv);
  vec4 c = vec4(t.rgb * vColor.rgb, t.a * vColor.a);
  if (c.a < 0.01) discard;
  gl_FragColor = c;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

class System {
  constructor(scene, max, additive) {
    this.max = max; this.n = 0;
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.attributes.position = base.attributes.position; g.attributes.uv = base.attributes.uv;
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); this.aColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.aMisc = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    for (const a of [this.aPos, this.aColor, this.aMisc]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPos', this.aPos); g.setAttribute('aColor', this.aColor); g.setAttribute('aMisc', this.aMisc); g.instanceCount = 0;
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uAtlas: { value: null } }]); uniforms.uAtlas.value = particleAtlas();
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms, transparent: true, depthWrite: false, fog: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 6 : 5;
    scene.add(this.mesh); this.geo = g;
    // simulation arrays
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max); this.c0 = new Float32Array(max * 4); this.c1 = new Float32Array(max * 4);
    this.tile = new Float32Array(max); this.rot = new Float32Array(max); this.spin = new Float32Array(max); this.grav = new Float32Array(max); this.drag = new Float32Array(max); this.floor = new Float32Array(max);
  }
  spawn(o) {
    if (this.n >= this.max) return -1; const i = this.n++;
    this.p.set(o.p, i * 3); this.v.set(o.v, i * 3); this.life[i] = 0; this.maxLife[i] = o.life; this.s0[i] = o.s0; this.s1[i] = o.s1;
    this.c0.set(o.c0, i * 4); this.c1.set(o.c1, i * 4); this.tile[i] = o.tile; this.rot[i] = o.rot; this.spin[i] = o.spin; this.grav[i] = o.grav; this.drag[i] = o.drag; this.floor[i] = o.floor ?? -1e9;
    return i;
  }
  kill(i) {
    const j = --this.n; if (i === j) return;
    this.p.copyWithin(i * 3, j * 3, j * 3 + 3); this.v.copyWithin(i * 3, j * 3, j * 3 + 3); this.c0.copyWithin(i * 4, j * 4, j * 4 + 4); this.c1.copyWithin(i * 4, j * 4, j * 4 + 4);
    this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j]; this.s0[i] = this.s0[j]; this.s1[i] = this.s1[j]; this.tile[i] = this.tile[j]; this.rot[i] = this.rot[j]; this.spin[i] = this.spin[j]; this.grav[i] = this.grav[j]; this.drag[i] = this.drag[j]; this.floor[i] = this.floor[j];
  }
  update(dt) {
    const P = this.aPos.array, C = this.aColor.array, M = this.aMisc.array;
    for (let i = 0; i < this.n; i++) {
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) { this.kill(i); i--; continue; }
      const t = this.life[i] / this.maxLife[i]; const k = i * 3, q = i * 4;
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.v[k] *= d; this.v[k + 1] = this.v[k + 1] * d - this.grav[i] * dt; this.v[k + 2] *= d;
      this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt;
      if (this.p[k + 1] < this.floor[i]) { this.p[k + 1] = this.floor[i]; this.v[k + 1] *= -0.3; this.v[k] *= 0.6; this.v[k + 2] *= 0.6; }
      this.rot[i] += this.spin[i] * dt;
      P[k] = this.p[k]; P[k + 1] = this.p[k + 1]; P[k + 2] = this.p[k + 2];
      const fadeIn = Math.min(1, t * 8);
      C[q] = this.c0[q] + (this.c1[q] - this.c0[q]) * t; C[q + 1] = this.c0[q + 1] + (this.c1[q + 1] - this.c0[q + 1]) * t; C[q + 2] = this.c0[q + 2] + (this.c1[q + 2] - this.c0[q + 2]) * t;
      C[q + 3] = (this.c0[q + 3] + (this.c1[q + 3] - this.c0[q + 3]) * t) * fadeIn;
      M[k] = this.s0[i] + (this.s1[i] - this.s0[i]) * t; M[k + 1] = this.tile[i]; M[k + 2] = this.rot[i];
    }
    this.geo.instanceCount = this.n;
    if (this.n) { this.aPos.needsUpdate = true; this.aColor.needsUpdate = true; this.aMisc.needsUpdate = true; }
  }
}

const rnd = (a, b) => a + Math.random() * (b - a);
const _c = new THREE.Color();
function rgba(c, a = 1, out = [0, 0, 0, 0]) { _c.set(c); out[0] = _c.r; out[1] = _c.g; out[2] = _c.b; out[3] = a; return out; }
// scratch objects so emitting particles allocates nothing per particle
const _dir = new THREE.Vector3(); const _sp = { p: [0, 0, 0], v: [0, 0, 0], life: 1, s0: 1, s1: 1, c0: [0, 0, 0, 0], c1: [0, 0, 0, 0], tile: 0, rot: 0, spin: 0, grav: 0, drag: 0, floor: undefined };
const _one = [0xffffff];

export class Particles {
  constructor(scene) {
    this.normal = new System(scene, 3000, false);
    this.add = new System(scene, 1500, true);
    this.scale = 1;
  }
  setScale(s) { this.scale = s; }
  update(dt) { this.normal.update(dt); this.add.update(dt); }
  // generic emitter
  emit(o) {
    const count = Math.max(1, Math.round((o.count || 1) * (o.noScale ? 1 : this.scale)));
    const sys = o.additive ? this.add : this.normal;
    const colors = o.colors || (o.color !== undefined ? (_one[0] = o.color, _one) : (_one[0] = 0xffffff, _one));
    const S = _sp;
    for (let n = 0; n < count; n++) {
      const dir = _dir.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)); if (o.flat) dir.y = 0; dir.normalize();
      const sp = rnd(o.speed?.[0] ?? 0, o.speed?.[1] ?? 1);
      const v = S.v; v[0] = dir.x * sp * (o.spreadXZ ?? 1); v[1] = dir.y * sp * (o.spreadY ?? 1); v[2] = dir.z * sp * (o.spreadXZ ?? 1);
      if (o.vel) { v[0] += o.vel[0]; v[1] += o.vel[1]; v[2] += o.vel[2]; }
      if (o.up) v[1] += rnd(o.up[0], o.up[1]);
      const r = o.radius || 0;
      S.p[0] = o.pos.x + rnd(-r, r); S.p[1] = o.pos.y + rnd(-r, r) * (o.radiusY ?? 1); S.p[2] = o.pos.z + rnd(-r, r);
      const col = colors[Math.floor(Math.random() * colors.length)];
      const a0 = o.alpha ?? 1; const s = rnd(o.size?.[0] ?? 1, o.size?.[1] ?? 1);
      S.life = rnd(o.life?.[0] ?? 1, o.life?.[1] ?? 1); S.s0 = s; S.s1 = s * (o.grow ?? 1); rgba(col, a0, S.c0); rgba(o.colorEnd ?? col, o.alphaEnd ?? 0, S.c1);
      S.tile = o.tile ?? 0; S.rot = o.rot ?? Math.random() * 6.28; S.spin = rnd(-1, 1) * (o.spin ?? 1); S.grav = o.gravity ?? 0; S.drag = o.drag ?? 0; S.floor = o.floor;
      sys.spawn(S);
    }
  }
  // ---- presets ----
  splash(pos, scale = 1) {
    this.emit({ pos, count: 22 * scale, tile: TILE.drop, colors: [0xffffff, 0xd8f4ff], size: [0.35 * scale, 0.7 * scale], speed: [2, 5 * scale], spreadY: 0.3, up: [4 * scale, 9 * scale], gravity: 14, life: [0.6, 1.2], alpha: 0.95, spin: 0, floor: pos.y - 0.5 });
    this.emit({ pos, count: 6 * scale, tile: TILE.splash, color: 0xffffff, size: [1.5 * scale, 2.5 * scale], grow: 1.8, speed: [0, 1], up: [1, 3], gravity: 3, life: [0.5, 0.9], alpha: 0.9 });
    this.emit({ pos: { x: pos.x, y: pos.y + 0.1, z: pos.z }, count: 2, tile: TILE.ring, color: 0xffffff, size: [1 * scale, 1.5 * scale], grow: 4, life: [1, 1.6], alpha: 0.8, spin: 0, speed: [0, 0] });
  }
  bigSplash(pos, scale = 2) { this.splash(pos, scale); this.emit({ pos, count: 10, tile: TILE.smoke, color: 0xeaf6ff, size: [3, 5], grow: 2, up: [2, 5], speed: [1, 3], life: [1, 2], alpha: 0.6, drag: 1 }); }
  cannonSmoke(pos, dir) {
    this.emit({ pos, count: 14, tile: TILE.smoke, colors: [0xf2f2f2, 0xdadada, 0xc9c9c9], size: [1.2, 2.4], grow: 3.2, vel: [dir.x * 9, 1.2, dir.z * 9], speed: [0.5, 2.5], drag: 1.6, life: [1.5, 3], alpha: 0.85, gravity: -0.6 });
    this.emit({ pos, count: 8, tile: TILE.spark, additive: true, colors: [0xffd060, 0xff8a30], size: [0.6, 1.4], vel: [dir.x * 14, 1, dir.z * 14], speed: [1, 4], drag: 3, life: [0.15, 0.35], alpha: 1 });
    this.emit({ pos, count: 1, tile: TILE.soft, additive: true, color: 0xffb040, size: [4, 4], grow: 0.3, life: [0.15, 0.15], alpha: 1, speed: [0, 0] });
    if (this.scale >= 0.75) this.smokeRing({ x: pos.x + dir.x * 1.2, y: pos.y + 0.2, z: pos.z + dir.z * 1.2 }, dir);
  }
  colorSmoke(pos, scale = 1) {
    const cols = [0xff5fa2, 0x7b6cff, 0x4ad6ff, 0x67e36a, 0xffd34d, 0xff8a3d];
    this.emit({ pos, count: 26 * scale, tile: TILE.smoke, colors: cols, size: [1.5 * scale, 3 * scale], grow: 2.6, speed: [1.5, 5 * scale], up: [1, 4], drag: 1.2, life: [1.5, 3], alpha: 0.9, gravity: -0.8 });
    this.emit({ pos, count: 12 * scale, tile: TILE.star, colors: [0xfff27a, 0xffffff], size: [0.5, 1.1], speed: [4, 9], up: [3, 7], gravity: 6, life: [0.8, 1.4], alpha: 1, spin: 5, additive: true });
  }
  confetti(pos, scale = 1) {
    this.emit({ pos, count: 60 * scale, tile: TILE.confetti, colors: [0xff4d6d, 0xffd60a, 0x4cc9f0, 0x80ed99, 0xb388eb, 0xff9e00], size: [0.15, 0.3], speed: [3, 9], up: [4, 10], gravity: 7, drag: 1.5, life: [2, 3.5], alpha: 1, alphaEnd: 0.8, spin: 10 });
  }
  stars(pos, count = 6) { this.emit({ pos, count, tile: TILE.star, colors: [0xfff07a, 0xffffff, 0xffc94d], size: [0.3, 0.6], speed: [2, 4], up: [2, 4], gravity: 5, life: [0.6, 1.1], spin: 6, additive: true, noScale: true }); }
  coins(pos, count = 30) {
    this.emit({ pos, count, tile: TILE.coin, colors: [0xffffff], size: [0.25, 0.4], speed: [2, 5], up: [6, 11], gravity: 16, life: [1.0, 1.6], alpha: 1, alphaEnd: 1, spin: 12, floor: pos.y - 0.2, noScale: true });
    this.sparkle(pos, 20);
  }
  sparkle(pos, count = 12, color = 0xfff3a0) { this.emit({ pos, count, tile: TILE.sparkle, colors: [color, 0xffffff], size: [0.3, 0.8], grow: 0.2, speed: [0.5, 3], up: [0.5, 2], life: [0.5, 1.2], additive: true, spin: 2, radius: 0.5 }); }
  dust(pos, color = 0xe6d3a3, count = 8) { this.emit({ pos, count, tile: TILE.dust, color, size: [0.4, 0.9], grow: 2.2, speed: [0.5, 1.8], up: [0.3, 1.2], drag: 2, life: [0.6, 1.1], alpha: 0.7, spreadY: 0.2 }); }
  sand(pos) { this.emit({ pos, count: 14, tile: TILE.drop, colors: [0xe8cf8f, 0xd2b071], size: [0.12, 0.25], speed: [1, 3], up: [3, 5], gravity: 14, life: [0.5, 0.8], alpha: 1, floor: pos.y - 0.1 }); this.dust(pos, 0xe6d3a3, 5); }
  bubbles(pos, count = 6) { this.emit({ pos, count, tile: TILE.bubble, color: 0xdff6ff, size: [0.1, 0.3], speed: [0.2, 0.6], up: [1, 2.5], life: [1, 2], alpha: 0.85, radius: 0.3 }); }
  leaves(pos, count = 6) { this.emit({ pos, count, tile: TILE.leaf, colors: [0x5fbf3f, 0x8fd14f, 0x3f9a2f], size: [0.2, 0.4], speed: [1, 3], up: [0, 1], gravity: 0.9, drag: 1, life: [2, 4], spin: 3, radius: 1.5 }); }
  hearts(pos) { this.emit({ pos, count: 5, tile: TILE.heart, colors: [0xff5c8a, 0xff8fab], size: [0.3, 0.5], up: [1, 2], speed: [0.3, 1], life: [1, 1.6], spin: 0.5, noScale: true }); }
  notes(pos) { this.emit({ pos, count: 2, tile: TILE.note, colors: [0xffd60a, 0x4cc9f0, 0xff4d6d], size: [0.3, 0.45], up: [1, 1.8], speed: [0.2, 0.6], life: [1.2, 1.8], spin: 0.4, noScale: true }); }
  fireworks(pos) {
    const cols = [[0xff4d6d, 0xffb3c1], [0x4cc9f0, 0xbde0fe], [0xffd60a, 0xfff3b0], [0x80ed99, 0xd8f3dc], [0xb388eb, 0xe0c3fc]];
    const c = cols[Math.floor(Math.random() * cols.length)];
    this.emit({ pos, count: 60, tile: TILE.spark, colors: c, size: [0.6, 1.2], speed: [12, 18], gravity: 4, drag: 1.2, life: [1.2, 2], additive: true, noScale: true });
    this.emit({ pos, count: 20, tile: TILE.sparkle, colors: [0xffffff], size: [0.6, 1], speed: [6, 14], gravity: 3, drag: 1, life: [1, 1.6], additive: true, noScale: true });
  }
  spout(pos) { this.emit({ pos, count: 30, tile: TILE.drop, colors: [0xffffff, 0xcfefff], size: [0.4, 0.8], speed: [0.5, 2], up: [9, 14], gravity: 9, life: [1.2, 1.9], alpha: 0.9, spin: 0 }); this.emit({ pos: { x: pos.x, y: pos.y + 6, z: pos.z }, count: 8, tile: TILE.smoke, color: 0xffffff, size: [2, 3], grow: 2, up: [1, 2], life: [1.5, 2.5], alpha: 0.5 }); }
  lava(pos) { this.emit({ pos, count: 6, tile: TILE.soft, additive: true, colors: [0xff6a00, 0xffb000, 0xff3d00], size: [1, 2.4], speed: [2, 6], up: [8, 16], gravity: 12, life: [1.2, 2], alpha: 1, colorEnd: 0x441100, noScale: true }); }
  volcanoSmoke(pos) { this.emit({ pos, count: 2, tile: TILE.smoke, colors: [0x6b6b6b, 0x8a8a8a, 0x575757], size: [10, 16], grow: 3, up: [6, 10], speed: [1, 3], life: [8, 12], alpha: 0.6, drag: 0.1, noScale: true }); }
  fire(pos, scale = 1) { this.emit({ pos, count: 2, tile: TILE.soft, additive: true, colors: [0xff7b00, 0xffb703], size: [0.4 * scale, 0.8 * scale], grow: 0.2, up: [1, 2.2], speed: [0.1, 0.4], life: [0.4, 0.8], colorEnd: 0xff2a00, noScale: true }); }
  ghostWisps(pos) { this.emit({ pos, count: 2, tile: TILE.soft, additive: true, colors: [0x6bffb8, 0x9dffd8], size: [1, 2.5], grow: 1.6, up: [0.5, 1.5], speed: [0.2, 1], life: [1.5, 2.5], alpha: 0.6, radius: 3, noScale: true }); }
  rainSplash(pos) { this.normal.spawn({ p: [pos.x, pos.y, pos.z], v: [0, 0, 0], life: 0.35, s0: 0.15, s1: 0.6, c0: [1, 1, 1, 0.6], c1: [1, 1, 1, 0], tile: TILE.ring, rot: 0, spin: 0, grav: 0, drag: 0 }); }
  footDust(pos, color, count = 2, k = 1) { this.emit({ pos, count, tile: TILE.dust, color, size: [0.2 * k, 0.35 * k], grow: 2, up: [0.2, 0.6], speed: [0.2, 0.6], life: [0.4, 0.7], alpha: 0.5, drag: 3, noScale: true }); }
  // small splash of a foot in shallow water: a few drops and a ripple ring
  wade(pos, k = 1) {
    this.emit({ pos, count: 4 * k, tile: TILE.drop, colors: [0xffffff, 0xd8f4ff], size: [0.12 * k, 0.26 * k], speed: [0.6, 1.6], spreadY: 0.2, up: [1.5, 3.2], gravity: 12, life: [0.3, 0.55], alpha: 0.9, spin: 0, floor: pos.y - 0.2 });
    this.emit({ pos: { x: pos.x, y: pos.y + 0.03, z: pos.z }, count: 1, tile: TILE.ring, color: 0xffffff, size: [0.35 * k, 0.5 * k], grow: 3, life: [0.6, 0.9], alpha: 0.6, spin: 0, speed: [0, 0], noScale: true });
  }
  // bow spray: white drops thrown forward/outward from the stem plus a fine mist
  bowSpray(pos, vel, k = 1) { // called every frame at speed: reuses its option objects (no allocations)
    const d = _bsDrop, m = _bsMist; d.pos = m.pos = pos; d.vel = vel; d.count = 3 * k; d.size[0] = 0.25 * k; d.size[1] = 0.55 * k;
    this.emit(d); m.count = k; m.size[0] = 0.7 * k; m.size[1] = 1.3 * k; m.vel[0] = vel[0] * 0.4; m.vel[2] = vel[2] * 0.4; this.emit(m);
  }
  // a puffy smoke ring that drifts out of a cannon mouth and widens
  smokeRing(pos, dir) { this.emit({ pos, count: 1, tile: TILE.ring, color: 0xeeeeee, colorEnd: 0xdadada, size: [1.1, 1.3], grow: 3.4, vel: [dir.x * 4, 1.1, dir.z * 4], speed: [0, 0.2], drag: 1.1, life: [2.2, 2.6], alpha: 0.55, alphaEnd: 0, spin: 0.2, noScale: true }); }
  hitBonk(pos) { this.stars(pos, 7); this.emit({ pos, count: 1, tile: TILE.soft, additive: true, color: 0xffffff, size: [1.5, 1.5], grow: 2, life: [0.2, 0.2], speed: [0, 0], noScale: true }); }
  paint(pos) { this.emit({ pos, count: 30, tile: TILE.soft, colors: [0xff4dd2, 0x4dffea, 0xfff94d, 0x8a4dff], size: [0.5, 1.2], speed: [3, 8], up: [2, 6], gravity: 9, life: [0.8, 1.4], alpha: 1, noScale: true }); }
}
