// Foam wake ribbons behind ships + a foam collar around the hull at the waterline.
import * as THREE from 'three';
import { foamTexture } from '../core/textures.js';

const wakeVert = /* glsl */`
attribute float aAge; attribute float aSide;
varying vec2 vUv; varying float vAge; varying float vSide;
#include <fog_pars_vertex>
void main(){ vUv = uv; vAge = aAge; vSide = aSide; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`;
const wakeFrag = /* glsl */`
uniform sampler2D uFoam; uniform float uTime; uniform vec3 uColor; uniform float uOpacity;
uniform vec3 uAmb, uSunC; uniform float uSunI;
varying vec2 vUv; varying float vAge; varying float vSide;
#include <fog_pars_fragment>
void main(){
  float f = texture2D(uFoam, vec2(vUv.x * 0.6, vUv.y * 0.15 + uTime * 0.02)).a;
  float f2 = texture2D(uFoam, vec2(vUv.x * 1.3 + 0.3, vUv.y * 0.31)).a;
  float edge = 1.0 - abs(vSide);
  float rim = smoothstep(0.0, 0.35, edge) * (0.55 + 0.45 * smoothstep(0.4, 0.0, edge));
  float a = (f * 0.8 + f2 * 0.5) * rim * (1.0 - vAge) * uOpacity;
  if (a < 0.02) discard;
  gl_FragColor = vec4(uColor * min(vec3(1.0), (uAmb * 0.85 + uSunC * uSunI * 0.45) * 1.3 + 0.06), a); // lit like the ocean's own foam
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

let _mat = null;
function wakeMaterial() {
  if (_mat) return _mat;
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uFoam: { value: null }, uTime: { value: 0 }, uColor: { value: new THREE.Color(1, 1, 1) }, uOpacity: { value: 0.9 }, uAmb: { value: new THREE.Color(0.8, 0.8, 0.8) }, uSunC: { value: new THREE.Color(1, 1, 1) }, uSunI: { value: 0.5 } }]);
  uniforms.uFoam.value = foamTexture();
  _mat = new THREE.ShaderMaterial({ vertexShader: wakeVert, fragmentShader: wakeFrag, uniforms, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  return _mat;
}
export function wakeMaterialRef() { return wakeMaterial(); }

export class Wake {
  constructor(scene, ocean, { points = 48, width = 3, spread = 0.35, life = 9 } = {}) {
    this.ocean = ocean; this.N = points; this.width = width; this.spread = spread; this.life = life;
    this.pts = []; this.lastPos = null; this.dist = 0;
    const n = points * 2;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3); this.uv = new Float32Array(n * 2); this.age = new Float32Array(n); this.side = new Float32Array(n);
    for (let i = 0; i < points; i++) { this.side[i * 2] = -1; this.side[i * 2 + 1] = 1; this.uv[i * 4] = 0; this.uv[i * 4 + 2] = 1; }
    const idx = []; for (let i = 0; i < points - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.geo.setIndex(idx);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aAge', new THREE.BufferAttribute(this.age, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSide', new THREE.BufferAttribute(this.side, 1));
    this.mesh = new THREE.Mesh(this.geo, wakeMaterial()); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
    const OU = ocean?.uniforms; if (OU?.uAmbient) { const U = this.mesh.material.uniforms; U.uAmb = OU.uAmbient; U.uSunC = OU.uSunColor; U.uSunI = OU.uSunInt; } // share the ocean's light
    scene.add(this.mesh);
    // hull foam collar
    this.collar = null;
  }
  addCollar(scene, length, beam) {
    const seg = 28; const pos = new Float32Array(seg * 2 * 3); const uv = new Float32Array(seg * 2 * 2); const age = new Float32Array(seg * 2); const side = new Float32Array(seg * 2);
    this.collarLocal = [];
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2; const ca = Math.cos(a), sa = Math.sin(a);
      const shape = 1 - 0.35 * Math.max(0, sa); // pointier bow
      for (let k = 0; k < 2; k++) { const r = k === 0 ? 0.92 : 1.35; this.collarLocal.push([ca * beam * 0.5 * r * shape, sa * length * 0.5 * r]); uv[(i * 2 + k) * 2] = k; uv[(i * 2 + k) * 2 + 1] = i / seg * 8; side[i * 2 + k] = k === 0 ? -0.2 : 1; age[i * 2 + k] = 0.2; }
    }
    const idx = []; for (let i = 0; i < seg; i++) { const a = i * 2, b = ((i + 1) % seg) * 2; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aAge', new THREE.BufferAttribute(age, 1).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    this.collar = new THREE.Mesh(g, wakeMaterial()); this.collar.frustumCulled = false; this.collar.renderOrder = 3; scene.add(this.collar);
  }
  update(dt, pos, heading, speed, visible = true) {
    this.mesh.visible = visible; if (this.collar) this.collar.visible = visible;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    // stern point
    const L = this.sternOffset || 0;
    const sx = pos.x - fx * L, sz = pos.z - fz * L;
    if (!this.lastPos) this.lastPos = new THREE.Vector2(sx, sz);
    let moved = Math.hypot(sx - this.lastPos.x, sz - this.lastPos.y);
    if (moved > 40) { this.pts.length = 0; this.lastPos.set(sx, sz); moved = 0; } // teleported: don't stretch the old trail across the sea
    if (moved > 1.6 && Math.abs(speed) > 0.6) { this.pts.unshift({ x: sx, z: sz, t: 0, w: Math.min(1, Math.abs(speed) / 8), d: this.dist }); this.dist += moved; this.lastPos.set(sx, sz); if (this.pts.length > this.N) this.pts.pop(); }
    for (const p of this.pts) p.t += dt;
    while (this.pts.length && this.pts[this.pts.length - 1].t > this.life) this.pts.pop();
    const n = this.pts.length; const P = this.pos, U = this.uv, A = this.age;
    // head point stays glued to the stern
    const list = n ? [{ x: sx, z: sz, t: 0, w: this.pts[0].w, d: this.dist + moved }, ...this.pts] : [];
    const m = Math.min(list.length, this.N);
    for (let i = 0; i < this.N; i++) {
      const j = Math.min(i, m - 1);
      if (m < 2) { for (let k = 0; k < 2; k++) { P[(i * 2 + k) * 3] = pos.x; P[(i * 2 + k) * 3 + 1] = -50; P[(i * 2 + k) * 3 + 2] = pos.z; A[i * 2 + k] = 1; } continue; }
      const p = list[j]; const q = list[Math.min(j + 1, m - 1)]; const o = list[Math.max(j - 1, 0)];
      let dx = o.x - q.x, dz = o.z - q.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const age = Math.min(1, p.t / this.life);
      const w = (this.width * 0.5 + p.t * this.spread * 3) * (0.4 + 0.6 * p.w);
      for (let k = 0; k < 2; k++) {
        const s = k === 0 ? -1 : 1; const x = p.x + -dz * w * s, z = p.z + dx * w * s;
        const v = (i * 2 + k) * 3; P[v] = x; P[v + 2] = z; P[v + 1] = this.ocean.heightAt(x, z) + 0.08;
        U[(i * 2 + k) * 2] = k; U[(i * 2 + k) * 2 + 1] = p.d * 0.25; A[i * 2 + k] = i >= m ? 1 : age;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.uv.needsUpdate = true; this.geo.attributes.aAge.needsUpdate = true;
    if (this.collar) {
      const cp = this.collar.geometry.attributes.position.array; const ca = this.collar.geometry.attributes.aAge.array;
      const c = Math.cos(heading), s = Math.sin(heading); const op = Math.min(1, 0.35 + Math.abs(speed) / 8);
      for (let i = 0; i < this.collarLocal.length; i++) {
        const [lx, lz] = this.collarLocal[i]; const x = pos.x + lx * c + lz * s, z = pos.z - lx * s + lz * c;
        cp[i * 3] = x; cp[i * 3 + 2] = z; cp[i * 3 + 1] = this.ocean.heightAt(x, z) + 0.06; ca[i] = 1 - op * (i % 2 === 0 ? 0.9 : 0.75);
      }
      this.collar.geometry.attributes.position.needsUpdate = true; this.collar.geometry.attributes.aAge.needsUpdate = true;
    }
  }
  dispose(scene) { scene.remove(this.mesh); this.geo.dispose(); if (this.collar) { scene.remove(this.collar); this.collar.geometry.dispose(); } }
}
