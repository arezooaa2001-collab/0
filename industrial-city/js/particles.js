import { THREE, G, rand } from './core.js';
import { T } from './textures.js';

// CPU-simulated point sprites with per-particle size, colour and alpha.
const VS = `
attribute float size; attribute vec4 pcol;
varying vec4 vC; varying float vFog;
uniform float uScale; uniform float uFogNear; uniform float uFogFar;
void main(){
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  gl_PointSize = min(size * uScale / max(0.1,-mv.z), 512.0);
  vC = pcol;
  vFog = smoothstep(uFogNear, uFogFar, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
uniform sampler2D map; uniform vec3 uFogColor; uniform float uAdd;
varying vec4 vC; varying float vFog;
void main(){
  vec4 t = texture2D(map, gl_PointCoord);
  vec4 c = vC * t;
  if(uAdd > 0.5){ c.rgb *= c.a * (1.0 - vFog); gl_FragColor = vec4(c.rgb, 1.0); }
  else { c.rgb = mix(c.rgb, uFogColor, vFog); gl_FragColor = c; }
  if(c.a < 0.004 && uAdd < 0.5) discard;
}`;

export class Particles {
  constructor(max, additive, map) {
    this.max = max; this.n = 0;
    const f = (k) => new Float32Array(max * k);
    this.p = f(3); this.v = f(3); this.age = f(1); this.life = f(1); this.s0 = f(1); this.s1 = f(1);
    this.col = f(4); this.a0 = f(1); this.drag = f(1); this.grav = f(1);
    this.geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(f(3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(f(1), 1).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(f(4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.aPos); this.geo.setAttribute('size', this.aSize); this.geo.setAttribute('pcol', this.aCol);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
      blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
      uniforms: { map: { value: map }, uScale: { value: 400 }, uFogNear: { value: 60 }, uFogFar: { value: 300 }, uFogColor: { value: new THREE.Color() }, uAdd: { value: additive ? 1 : 0 } },
    });
    if (additive) { this.mat.blendSrc = THREE.OneFactor; this.mat.blendDst = THREE.OneFactor; this.mat.blendEquation = THREE.AddEquation; }
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false; this.points.renderOrder = additive ? 4 : 3;
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, drag = 0, grav = 0) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.age[i] = 0; this.life[i] = life; this.s0[i] = s0; this.s1[i] = s1;
    this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.a0[i] = a;
    this.drag[i] = drag; this.grav[i] = grav;
  }
  clear() { this.n = 0; }
  update(dt) {
    const P = this.aPos.array, S = this.aSize.array, C = this.aCol.array;
    let i = 0;
    while (i < this.n) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { this.kill(i); continue; }
      const k = Math.exp(-this.drag[i] * dt);
      this.v[i * 3] *= k; this.v[i * 3 + 2] *= k; this.v[i * 3 + 1] = this.v[i * 3 + 1] * k - this.grav[i] * dt;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      if (this.grav[i] > 0 && this.p[i * 3 + 1] < 0.02) { this.p[i * 3 + 1] = 0.02; this.v[i * 3 + 1] *= -0.3; this.v[i * 3] *= 0.6; this.v[i * 3 + 2] *= 0.6; }
      const t = this.age[i] / this.life[i];
      P[i * 3] = this.p[i * 3]; P[i * 3 + 1] = this.p[i * 3 + 1]; P[i * 3 + 2] = this.p[i * 3 + 2];
      S[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      C[i * 4] = this.col[i * 4]; C[i * 4 + 1] = this.col[i * 4 + 1]; C[i * 4 + 2] = this.col[i * 4 + 2];
      C[i * 4 + 3] = this.a0[i] * Math.min(1, t * 8) * (1 - t) * (1 - t * 0.3);
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    this.aPos.needsUpdate = this.aSize.needsUpdate = this.aCol.needsUpdate = true;
    this.aPos.clearUpdateRanges(); this.aPos.addUpdateRange(0, this.n * 3);
    this.aSize.clearUpdateRanges(); this.aSize.addUpdateRange(0, this.n);
    this.aCol.clearUpdateRanges(); this.aCol.addUpdateRange(0, this.n * 4);
  }
  kill(i) {
    const j = --this.n;
    if (i === j) return;
    for (let k = 0; k < 3; k++) { this.p[i * 3 + k] = this.p[j * 3 + k]; this.v[i * 3 + k] = this.v[j * 3 + k]; }
    for (let k = 0; k < 3; k++) this.col[i * 4 + k] = this.col[j * 4 + k];
    this.age[i] = this.age[j]; this.life[i] = this.life[j]; this.s0[i] = this.s0[j]; this.s1[i] = this.s1[j];
    this.a0[i] = this.a0[j]; this.drag[i] = this.drag[j]; this.grav[i] = this.grav[j];
  }
}

export const FX = { smoke: null, add: null };
export function initFX(scene) {
  FX.smoke = new Particles(2600, false, T.smoke);
  FX.add = new Particles(2200, true, T.soft);
  scene.add(FX.smoke.points); scene.add(FX.add.points);
}
export function fxScale(h, fov) {
  const s = h / (2 * Math.tan((fov * Math.PI) / 360));
  FX.smoke.mat.uniforms.uScale.value = s; FX.add.mat.uniforms.uScale.value = s;
}
export function fxFog(color, near, far) {
  for (const p of [FX.smoke, FX.add]) { p.mat.uniforms.uFogColor.value.copy(color); p.mat.uniforms.uFogNear.value = near; p.mat.uniforms.uFogFar.value = far; }
}

// ---- emitter presets ----
export const emit = {
  steam(x, y, z, k = 1) { FX.smoke.spawn(x + rand(-1, 1) * k, y, z + rand(-1, 1) * k, rand(-0.4, 0.4), rand(2.5, 4) * k, rand(-0.4, 0.4), rand(5, 8), 3 * k, 14 * k, 0.95, 0.96, 0.98, 0.55, 0.15, -0.15); },
  smoke(x, y, z, k = 1) { const g = rand(0.32, 0.45); FX.smoke.spawn(x + rand(-0.3, 0.3), y, z + rand(-0.3, 0.3), rand(0.2, 0.8), rand(1.8, 2.8), rand(-0.3, 0.3), rand(5, 7), 1.5 * k, 7 * k, g, g, g * 1.02, 0.5, 0.1, -0.05); },
  fire(x, y, z, k = 1) {
    FX.add.spawn(x + rand(-0.25, 0.25) * k, y, z + rand(-0.25, 0.25) * k, rand(-0.2, 0.2), rand(1.5, 3) * k, rand(-0.2, 0.2), rand(0.5, 0.9), 1.1 * k, 0.2 * k, 1, rand(0.35, 0.6), 0.1, 0.9, 0.5, -1.5);
    if (Math.random() < 0.3) FX.smoke.spawn(x, y + 1 * k, z, rand(-0.3, 0.3), rand(1.5, 2.5), rand(-0.3, 0.3), rand(2, 3.5), 0.8 * k, 3.5 * k, 0.15, 0.14, 0.13, 0.45, 0.2, -0.1);
  },
  flare(x, y, z) {
    FX.add.spawn(x + rand(-0.3, 0.3), y, z + rand(-0.3, 0.3), rand(-0.6, 0.6) + 0.8, rand(3, 5.5), rand(-0.6, 0.6), rand(0.5, 1.0), 3.5, 0.8, 1, rand(0.4, 0.65), 0.12, 0.9, 0.6, -2);
  },
  sparks(x, y, z, n = 6) {
    for (let i = 0; i < n; i++) FX.add.spawn(x, y, z, rand(-2.5, 2.5), rand(1, 4.5), rand(-2.5, 2.5), rand(0.3, 0.8), 0.09, 0.03, 1, rand(0.7, 0.95), 0.4, 1, 0.5, 9.8);
  },
  weld(x, y, z) {
    FX.add.spawn(x, y, z, 0, 0, 0, 0.08, 0.6, 0.3, 0.7, 0.85, 1, 1, 0, 0);
    emit.sparks(x, y, z, 3);
  },
  water(x, y, z, dx = 0, dz = 0, k = 1) { FX.smoke.spawn(x, y, z, dx + rand(-0.6, 0.6), rand(4, 7) * k, dz + rand(-0.6, 0.6), rand(0.9, 1.4), 0.15, 0.6, 0.75, 0.88, 1, 0.75, 0.2, 9.8); },
  gas(x, y, z, dx, dy, dz) { FX.smoke.spawn(x, y, z, dx * rand(3, 5) + rand(-0.4, 0.4), dy * rand(3, 5) + rand(-0.2, 0.5), dz * rand(3, 5) + rand(-0.4, 0.4), rand(0.8, 1.4), 0.2, 1.6, 0.85, 0.95, 0.88, 0.45, 1.6, -0.3); },
  dust(x, y, z, n = 6, k = 1) { for (let i = 0; i < n; i++) { const a = rand(0, 6.28); FX.smoke.spawn(x, y + 0.05, z, Math.cos(a) * rand(0.8, 2) * k, rand(0.2, 0.8), Math.sin(a) * rand(0.8, 2) * k, rand(0.5, 0.9), 0.25, 0.9 * k, 0.72, 0.66, 0.58, 0.45, 3, -0.2); } },
  bubbles(x, y, z, r = 2) { FX.add.spawn(x + rand(-r, r), y, z + rand(-r, r), 0, rand(0.2, 0.6), 0, rand(0.4, 0.9), 0.12, 0.22, 0.35, 0.45, 0.5, 0.5, 0, -0.1); },
  coin(x, y, z) { for (let i = 0; i < 18; i++) { const a = rand(0, 6.28); FX.add.spawn(x, y, z, Math.cos(a) * rand(1, 3), rand(2, 6), Math.sin(a) * rand(1, 3), rand(0.6, 1.1), 0.22, 0.05, 1, 0.8, 0.2, 1, 0.5, 8); } },
  confetti(x, y, z) { for (let i = 0; i < 60; i++) { const a = rand(0, 6.28), c = [[1, 0.3, 0.3], [0.3, 1, 0.4], [0.3, 0.6, 1], [1, 0.9, 0.2], [1, 0.4, 1]][i % 5]; FX.add.spawn(x, y, z, Math.cos(a) * rand(2, 6), rand(4, 10), Math.sin(a) * rand(2, 6), rand(1.2, 2.2), 0.18, 0.12, c[0], c[1], c[2], 1, 1.2, 6); } },
  trail(x, y, z, r, g, b) { FX.add.spawn(x, y, z, rand(-0.2, 0.2), rand(-0.2, 0.2), rand(-0.2, 0.2), 0.35, 0.35, 0.05, r, g, b, 0.6, 2, 0); },
};

// register a persistent emitter on the current zone
export function addEmitter(fn, rate, x, y, z, opt = {}) {
  const e = { fn, rate, x, y, z, acc: 0, on: opt.on !== false, range: opt.range || 140, args: opt.args };
  G.emitters.push(e); return e;
}
export function updateEmitters(dt, px, pz) {
  const q = G.quality === 'low' ? 0.45 : G.quality === 'med' ? 0.75 : 1;
  for (const e of G.emitters) {
    if (!e.on) continue;
    const dx = e.x - px, dz = e.z - pz;
    if (dx * dx + dz * dz > e.range * e.range) continue;
    e.acc += e.rate * q * dt;
    while (e.acc >= 1) { e.acc -= 1; e.fn(e.x, e.y, e.z, e.args); }
  }
}
