// Night glow for every lamp the world builders placed (lamp posts, wall lanterns, the lighthouse, shop lamps...): a soft
// halo around the flame and a warm pool of light on the ground beneath it, faded in at dusk. No real lights: two
// instanced draws for the whole world (only at night, medium quality and up), materials made at load.
// Spots come from decor.js place() (game.lightSpots); a spot hides when its building is hidden (secret islands, far LOD).
import * as THREE from 'three';
import { shaderTime } from '../core/materials.js';

const HALO_VS = /* glsl */`
attribute vec4 aP; attribute vec3 aC; uniform float uNight, uTime; varying vec2 vUv; varying vec3 vC;
void main(){
  vec4 mv = viewMatrix * vec4(aP.xyz, 1.0); float d = -mv.z;
  float fade = uNight * (1.0 - smoothstep(160.0, 420.0, d)) * step(0.001, aP.w) * step(0.5, d);
  float fl = 0.92 + 0.08 * sin(uTime * 7.3 + aP.x * 3.1) * sin(uTime * 4.1 + aP.z * 1.7);
  float s = aP.w * (1.0 + d * 0.006);
  mv.xy += position.xy * s; mv.z += min(s * 0.9, d * 0.5);
  gl_Position = projectionMatrix * mv; vUv = position.xy; vC = aC * fade * fl;
}`;
const HALO_FS = /* glsl */`
varying vec2 vUv; varying vec3 vC;
void main(){
  float r = dot(vUv, vUv); if (r > 1.0) discard;
  float a = exp(-r * 6.0) * 0.55 + exp(-r * 40.0) * 0.9;
  gl_FragColor = vec4(vC * a * (1.0 - r), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const POOL_VS = /* glsl */`
attribute vec4 aG; attribute vec3 aC; uniform float uNight; varying vec2 vUv; varying vec3 vC;
void main(){
  vec3 wp = vec3(aG.x + position.x * aG.w, aG.y, aG.z + position.y * aG.w);
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mv; vUv = position.xy; vC = aC * uNight * (1.0 - smoothstep(90.0, 200.0, -mv.z)) * step(0.001, aG.w);
}`;
const POOL_FS = /* glsl */`
varying vec2 vUv; varying vec3 vC;
void main(){
  float r = dot(vUv, vUv); if (r > 1.0) discard;
  float a = (1.0 - r) * (1.0 - r); a *= a * 0.6 + 0.4;
  gl_FragColor = vec4(vC * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const _c = new THREE.Color();
function quadGeo(cap, attrs) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [n, k] of attrs) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); }
  g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7); return g;
}

export class NightGlow {
  constructor(game, scene) {
    this.game = game; this.n = -1; this.cap = 0; this.t = 0; this.night = 0;
    this.uniforms = { uNight: { value: 0 }, uTime: shaderTime };
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false };
    this.haloMat = new THREE.ShaderMaterial({ name: 'NightHalo', vertexShader: HALO_VS, fragmentShader: HALO_FS, uniforms: this.uniforms, ...add });
    this.poolMat = new THREE.ShaderMaterial({ name: 'NightPool', vertexShader: POOL_VS, fragmentShader: POOL_FS, uniforms: this.uniforms, ...add, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    this.alloc(256);
    this.halo = new THREE.Mesh(this.haloGeo, this.haloMat); this.pool = new THREE.Mesh(this.poolGeo, this.poolMat);
    for (const m of [this.halo, this.pool]) { m.frustumCulled = false; m.visible = false; m.matrixAutoUpdate = false; scene.add(m); }
    this.halo.renderOrder = 6; this.pool.renderOrder = 2; this.halo.name = 'nightHalos'; this.pool.name = 'nightPools';
  }
  alloc(cap) {
    this.cap = cap;
    this.haloGeo?.dispose(); this.poolGeo?.dispose();
    this.haloGeo = quadGeo(cap, [['aP', 4], ['aC', 3]]); this.poolGeo = quadGeo(cap, [['aG', 4], ['aC', 3]]);
    if (this.halo) { this.halo.geometry = this.haloGeo; this.pool.geometry = this.poolGeo; }
  }
  // (re)fill the instance buffers from game.lightSpots; hidden buildings give their spots size 0
  fill() {
    const L = this.game.lightSpots || []; const n = L.length;
    if (n > this.cap) this.alloc(Math.max(n, this.cap * 2));
    const P = this.haloGeo.attributes.aP, PC = this.haloGeo.attributes.aC, G = this.poolGeo.attributes.aG, GC = this.poolGeo.attributes.aC;
    let np = 0;
    for (let i = 0; i < n; i++) {
      const s = L[i]; const on = s.on !== false; _c.set(s.col ?? 0xffb050);
      const k = s.k ?? 1; P.setXYZW(i, s.x, s.y, s.z, on ? 0.5 + 0.5 * k : 0); PC.setXYZ(i, _c.r * 1.1, _c.g, _c.b * 0.9);
      const hgt = s.y - s.base;
      if (hgt > 0.3 && hgt < 7) { G.setXYZW(np, s.x, s.base + 0.05, s.z, on ? Math.min(5.5, 1.4 + hgt * 0.8) * Math.sqrt(k) : 0); GC.setXYZ(np, _c.r * 0.42, _c.g * 0.34, _c.b * 0.22); np++; }
    }
    this.haloGeo.instanceCount = n; this.poolGeo.instanceCount = np;
    for (const a of [P, PC, G, GC]) a.needsUpdate = true;
    this.n = n;
  }
  // spots whose building (or island) is hidden switch off; checked a few times a second, buffers only touched on change
  checkVisible() {
    const L = this.game.lightSpots; if (!L) return false; let changed = false;
    for (const s of L) {
      let on = true; for (let o = s.g; o; o = o.parent) if (!o.visible) { on = false; break; }
      if (on !== (s.on !== false)) { s.on = on; changed = true; }
    }
    return changed;
  }
  update(dt) {
    const g = this.game; const night = g.sky?.night ?? 0; const fx = g.quality?.fx ?? 0;
    const k = Math.min(1, Math.max(0, (night - 0.15) / 0.5));
    const show = k > 0.001 && fx >= 1 && !g.inInterior;
    this.uniforms.uNight.value = k;
    if (show) {
      const L = g.lightSpots; this.t -= dt;
      if ((L?.length || 0) !== this.n) { this.checkVisible(); this.fill(); this.t = 0.5; }
      else if (this.t <= 0) { this.t = 0.5; if (this.checkVisible()) this.fill(); }
    }
    this.halo.visible = show && this.n > 0; this.pool.visible = show && this.poolGeo.instanceCount > 0;
  }
}
