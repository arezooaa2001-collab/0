// CPU-simulated GPU-rendered particles: splash, smoke, fire, sparks, dust, sand, mist, drips, leaves, fireflies
import * as THREE from 'three';
import { softDotTex, smokeTex } from './textures.js';

const VS = `
attribute float aSize; attribute vec4 aCol; attribute float aRot;
varying vec4 vCol; varying float vRot;
uniform float uScale;
void main(){
  vCol = aCol; vRot = aRot;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
uniform sampler2D uTex; varying vec4 vCol; varying float vRot;
void main(){
  vec2 p = gl_PointCoord - 0.5; float c = cos(vRot), s = sin(vRot);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
  vec4 t = texture2D(uTex, p);
  gl_FragColor = vec4(vCol.rgb, vCol.a * t.a * t.r);
  if (gl_FragColor.a < 0.01) discard;
}`;

const KINDS = {
  splash: { tex: 0, add: false, g: -9.8, drag: 0.6, life: [0.5, 1.1], size: [0.18, 0.05], col: [0.85, 0.93, 1, 0.85] },
  foam: { tex: 0, add: false, g: -2, drag: 2, life: [0.6, 1.4], size: [0.25, 0.4], col: [0.95, 0.98, 1, 0.6] },
  drip: { tex: 0, add: false, g: -9.8, drag: 0.1, life: [0.3, 0.6], size: [0.05, 0.04], col: [0.8, 0.9, 1, 0.8] },
  smoke: { tex: 1, add: false, g: 0.8, drag: 0.8, life: [2, 4], size: [0.6, 3.2], col: [0.55, 0.55, 0.56, 0.35] },
  tire: { tex: 1, add: false, g: 0.4, drag: 1.4, life: [1.2, 2.4], size: [0.6, 2.8], col: [0.85, 0.85, 0.85, 0.35] },
  exhaust: { tex: 1, add: false, g: 0.5, drag: 1.2, life: [0.6, 1.2], size: [0.15, 0.9], col: [0.6, 0.6, 0.62, 0.18] },
  dust: { tex: 1, add: false, g: 0.2, drag: 1.5, life: [0.8, 1.8], size: [0.4, 1.8], col: [0.62, 0.55, 0.42, 0.3] },
  sand: { tex: 0, add: false, g: -9.8, drag: 0.4, life: [0.4, 0.9], size: [0.06, 0.04], col: [0.86, 0.75, 0.52, 1] },
  snowp: { tex: 0, add: false, g: -6, drag: 0.6, life: [0.4, 0.9], size: [0.09, 0.05], col: [1, 1, 1, 1] },
  fire: { tex: 1, add: true, g: 2.5, drag: 0.8, life: [0.5, 1.1], size: [0.7, 0.15], col: [1, 0.55, 0.18, 0.9] },
  ember: { tex: 0, add: true, g: 1.6, drag: 0.3, life: [1, 2.2], size: [0.07, 0.03], col: [1, 0.6, 0.2, 1] },
  spark: { tex: 0, add: true, g: -9.8, drag: 0.2, life: [0.25, 0.6], size: [0.08, 0.02], col: [1, 0.8, 0.4, 1] },
  nitro: { tex: 1, add: true, g: 0, drag: 2.5, life: [0.12, 0.3], size: [0.5, 0.15], col: [0.35, 0.6, 1, 0.9] },
  mist: { tex: 1, add: false, g: 0.6, drag: 1.2, life: [2, 3.5], size: [1.5, 5], col: [0.92, 0.95, 1, 0.22] },
  lavaB: { tex: 0, add: true, g: -9.8, drag: 0.05, life: [2, 3.5], size: [0.9, 0.5], col: [1, 0.45, 0.1, 1] },
  leaf: { tex: 0, add: false, g: -0.6, drag: 1.6, life: [5, 9], size: [0.12, 0.12], col: [0.75, 0.5, 0.2, 1] },
  firefly: { tex: 0, add: true, g: 0, drag: 0.5, life: [3, 6], size: [0.12, 0.1], col: [0.85, 1, 0.4, 1] },
  bubble: { tex: 0, add: false, g: 2.5, drag: 1.2, life: [0.8, 1.6], size: [0.06, 0.1], col: [0.9, 0.95, 1, 0.6] },
  confetti: { tex: 0, add: false, g: -2.5, drag: 1.5, life: [2, 4], size: [0.12, 0.12], col: [1, 1, 1, 1] },
  water: { tex: 0, add: false, g: -9.8, drag: 0.2, life: [0.8, 1.4], size: [0.12, 0.08], col: [0.75, 0.88, 1, 0.7] },
};

class Pool {
  constructor(scene, tex, additive, N) {
    this.N = N; this.n = 0;
    this.pos = new Float32Array(N * 3); this.vel = new Float32Array(N * 3); this.age = new Float32Array(N); this.life = new Float32Array(N);
    this.s0 = new Float32Array(N); this.s1 = new Float32Array(N); this.col = new Float32Array(N * 4); this.g = new Float32Array(N); this.drag = new Float32Array(N); this.rot = new Float32Array(N); this.rv = new Float32Array(N);
    this.wob = new Float32Array(N);
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(N * 3), 3); this.aSize = new THREE.BufferAttribute(new Float32Array(N), 1); this.aCol = new THREE.BufferAttribute(new Float32Array(N * 4), 4); this.aRot = new THREE.BufferAttribute(new Float32Array(N), 1);
    for (const a of [this.aPos, this.aSize, this.aCol, this.aRot]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos); geo.setAttribute('aSize', this.aSize); geo.setAttribute('aCol', this.aCol); geo.setAttribute('aRot', this.aRot);
    this.uni = { uTex: { value: tex }, uScale: { value: 600 } };
    const mat = new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(geo, mat); this.points.frustumCulled = false; this.points.renderOrder = 5;
    scene.add(this.points);
  }
  spawn(k, x, y, z, vx, vy, vz, col, sizeMul, lifeMul) {
    if (this.n >= this.N) return;
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.age[i] = 0; this.life[i] = (k.life[0] + Math.random() * (k.life[1] - k.life[0])) * lifeMul;
    this.s0[i] = k.size[0] * sizeMul; this.s1[i] = k.size[1] * sizeMul;
    const c = col || k.col; this.col[i * 4] = c[0]; this.col[i * 4 + 1] = c[1]; this.col[i * 4 + 2] = c[2]; this.col[i * 4 + 3] = c[3] ?? k.col[3];
    this.g[i] = k.g; this.drag[i] = k.drag; this.rot[i] = Math.random() * 6.28; this.rv[i] = (Math.random() - 0.5) * 2; this.wob[i] = k === KINDS.firefly || k === KINDS.leaf ? 1 : 0;
  }
  update(dt, t) {
    let n = this.n;
    for (let i = 0; i < n; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { // swap-remove
        n--; const j = n;
        if (i !== j) {
          for (let c = 0; c < 3; c++) { this.pos[i * 3 + c] = this.pos[j * 3 + c]; this.vel[i * 3 + c] = this.vel[j * 3 + c]; }
          for (let c = 0; c < 4; c++) this.col[i * 4 + c] = this.col[j * 4 + c];
          this.age[i] = this.age[j]; this.life[i] = this.life[j]; this.s0[i] = this.s0[j]; this.s1[i] = this.s1[j]; this.g[i] = this.g[j]; this.drag[i] = this.drag[j]; this.rot[i] = this.rot[j]; this.rv[i] = this.rv[j]; this.wob[i] = this.wob[j];
        }
        i--; continue;
      }
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= d; this.vel[i * 3 + 2] *= d; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d + this.g[i] * dt;
      if (this.wob[i]) { this.vel[i * 3] += Math.sin(t * 2 + i) * dt * 0.8; this.vel[i * 3 + 2] += Math.cos(t * 1.7 + i * 1.3) * dt * 0.8; }
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.rot[i] += this.rv[i] * dt;
    }
    this.n = n;
    const P = this.aPos.array, S = this.aSize.array, C = this.aCol.array, R = this.aRot.array;
    for (let i = 0; i < n; i++) {
      const k = this.age[i] / this.life[i];
      P[i * 3] = this.pos[i * 3]; P[i * 3 + 1] = this.pos[i * 3 + 1]; P[i * 3 + 2] = this.pos[i * 3 + 2];
      S[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      const fade = Math.min(1, k * 6) * (1 - k * k) * (this.wob[i] ? 0.6 + 0.4 * Math.sin(t * 6 + i) : 1);
      C[i * 4] = this.col[i * 4]; C[i * 4 + 1] = this.col[i * 4 + 1]; C[i * 4 + 2] = this.col[i * 4 + 2]; C[i * 4 + 3] = this.col[i * 4 + 3] * fade;
      R[i] = this.rot[i];
    }
    this.points.geometry.setDrawRange(0, n);
    for (const a of [this.aPos, this.aSize, this.aCol, this.aRot]) a.needsUpdate = true;
  }
}

export class Particles {
  constructor(scene) {
    this.pools = [
      new Pool(scene, softDotTex(), false, 3000), new Pool(scene, smokeTex(), false, 1500),
      new Pool(scene, softDotTex(), true, 1500), new Pool(scene, smokeTex(), true, 800),
    ];
    this.mul = 1;
  }
  setScale(h) { for (const p of this.pools) p.uni.uScale.value = h * 0.9; }
  emit(kind, x, y, z, vx = 0, vy = 0, vz = 0, count = 1, spread = 0.5, opts = {}) {
    const k = KINDS[kind]; if (!k) return;
    const pool = this.pools[(k.add ? 2 : 0) + k.tex];
    count = Math.max(1, Math.round(count * this.mul));
    for (let i = 0; i < count; i++) {
      const c = opts.colFn ? opts.colFn() : opts.col;
      pool.spawn(k, x + (Math.random() - 0.5) * (opts.area || 0), y + (Math.random() - 0.5) * (opts.areaY || 0), z + (Math.random() - 0.5) * (opts.area || 0),
        vx + (Math.random() - 0.5) * spread * 2, vy + (Math.random() - 0.5) * spread * 2 * (opts.spreadY ?? 1), vz + (Math.random() - 0.5) * spread * 2, c, opts.size || 1, opts.life || 1);
    }
  }
  update(dt, t) { for (const p of this.pools) p.update(dt, t); }
}
