// Where boots come down: prints in snow, sand and ash, wet prints and little rings in the rain,
// a puff of whatever lies there. One instanced mesh of flat decals that darken (or, for rings,
// brighten) what is under them, so nothing has to be sorted and it costs one draw call.
import { THREE, G, rand } from './core.js';
import { FX } from './particles.js';
import { SU } from './surface.js';
import { terrainAt, TERRAIN } from './terrain.js';

const N = 120;
export class Steps {
  constructor(scene) {
    const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    g.index = p.index; g.setAttribute('position', p.attributes.position); g.setAttribute('uv', p.attributes.uv);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.c = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2);
    for (const q of [this.a, this.b, this.c]) q.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aP', this.a); g.setAttribute('aQ', this.b); g.setAttribute('aS', this.c); g.instanceCount = N; g.userData.shared = true;
    // aP: place and heading; aQ: born, life, kind (0 print, 1 ring), strength; aS: slope along and across
    this.u = { uT: { value: 0 }, uTint: { value: new THREE.Color(0.5, 0.5, 0.55) } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendEquation: THREE.AddEquation, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      vertexShader: `attribute vec4 aP; attribute vec4 aQ; attribute vec2 aS; uniform float uT; varying vec2 vU; varying vec3 vK;
        void main(){ float t = (uT - aQ.x) / max(aQ.y, 0.001); vec3 p = position; float on = step(0.0, t) * step(t, 1.0) * step(0.001, aQ.w);
          vec2 sz = aQ.z > 0.5 ? vec2(0.12 + 0.62 * sqrt(clamp(t, 0.0, 1.0))) : vec2(0.13, 0.31); vU = uv; vK = vec3(clamp(t, 0.0, 1.0), aQ.z, aQ.w);
          p.xz *= sz; p.y = p.z * aS.x + p.x * aS.y; float s = sin(aP.w), c = cos(aP.w); p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
          gl_Position = projectionMatrix * viewMatrix * vec4(p * on + aP.xyz, 1.0); }`,
      fragmentShader: `varying vec2 vU; varying vec3 vK; uniform vec3 uTint;
        float el(vec2 p, vec2 c, vec2 r){ return 1.0 - smoothstep(0.75, 1.05, length((p - c) / r)); }
        void main(){ vec2 q = vU * 2.0 - 1.0; vec3 o = vec3(1.0);
          if (vK.y > 0.5) { float r = length(q), a = (1.0 - vK.x) * vK.z; float w = exp(-pow((r - 0.8) * 9.0, 2.0)) - 0.55 * exp(-pow((r - 0.62) * 9.0, 2.0)); o = vec3(1.0 + w * a * 0.7); }
          else { float a = max(max(el(q, vec2(0.0, -0.38), vec2(0.86, 0.6)), el(q, vec2(0.0, 0.68), vec2(0.72, 0.3))), el(q, vec2(0.0, 0.12), vec2(0.5, 0.6)) * 0.8);
            float tr = 0.72 + 0.28 * step(0.42, fract((vU.y * 9.0) + abs(q.x) * 0.8)); float rim = el(q, vec2(0.0), vec2(1.0)) * (1.0 - a);
            a *= tr * vK.z * (1.0 - smoothstep(0.6, 1.0, vK.x)); o = mix(vec3(1.0), uTint, a) + rim * 0.1 * vK.z * (1.0 - vK.x); }
          gl_FragColor = vec4(o, 1.0); }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.matrixAutoUpdate = false; scene.add(this.mesh); this.i = 0;
  }
  put(x, y, z, yaw, life, kind, k, sx = 0, sz = 0) {
    const i = this.i; this.i = (i + 1) % N;
    this.a.setXYZW(i, x, y + 0.012, z, yaw); this.b.setXYZW(i, this.u.uT.value, life, kind, k); this.c.setXY(i, sx, sz);
    this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true;
  }
  clear() { for (let i = 0; i < N; i++) this.b.setW(i, 0); this.b.needsUpdate = true; }
  add(x, y, z, yaw, side, speed, run) {
    const cov = SU.uCover.value, wet = SU.uEnvA.value.x, hard = 0.4 + 0.6 * run, open = !(G.env && G.env.indoor);
    let h = 0, sx = 0, sz = 0;
    if (TERRAIN.list.length) { h = terrainAt(x, z, y + 1); if (h > 0.05 && Math.abs(h - y) < 0.6) { const s = Math.sin(yaw), c = Math.cos(yaw); y = h; sx = -(terrainAt(x - s * 0.15, z - c * 0.15, y + 1) - terrainAt(x + s * 0.15, z + c * 0.15, y + 1)) / 0.3; sz = (terrainAt(x + c * 0.1, z - s * 0.1, y + 1) - terrainAt(x - c * 0.1, z + s * 0.1, y + 1)) / 0.2; } }
    if (cov.w > 0.25 && open) {
      this.u.uTint.value.setRGB(cov.x * 0.42 + 0.1, cov.y * 0.42 + 0.12, cov.z * 0.42 + 0.16); this.put(x, y, z, yaw + side * 0.1, 26, 0, Math.min(1, 0.35 + cov.w * 0.6), sx, sz);
      for (let i = 0; i < 1 + 4 * run; i++) FX.smoke.spawn(x, y + 0.04, z, rand(-0.5, 0.5) - Math.sin(yaw) * speed * 0.12, rand(0.4, 1.1) * hard, rand(-0.5, 0.5) - Math.cos(yaw) * speed * 0.12, rand(0.4, 0.8), 0.05, 0.3, cov.x, cov.y, cov.z, 0.35, 2, 2);
    } else if (wet > 0.25 && open && y < 0.4) {
      this.put(x, y, z, 0, 0.7, 1, wet);
      for (let i = 0; i < (2 + 6 * run) * wet; i++) FX.smoke.spawn(x, y + 0.03, z, rand(-0.9, 0.9) + Math.sin(yaw) * speed * 0.15, rand(0.7, 1.9) * hard, rand(-0.9, 0.9) + Math.cos(yaw) * speed * 0.15, rand(0.22, 0.4), 0.028, 0.02, 0.75, 0.82, 0.9, 0.55, 0.2, 9);
    } else if (run > 0.35) for (let i = 0; i < 2; i++) FX.smoke.spawn(x, y + 0.04, z, rand(-0.4, 0.4), rand(0.15, 0.45), rand(-0.4, 0.4), rand(0.5, 0.9), 0.08, 0.42, 0.62, 0.57, 0.5, 0.16 * run, 1.6, 0);
  }
  update(dt) { this.u.uT.value += dt; }
}
