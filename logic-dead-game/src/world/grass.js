// GPU grass: one draw call of curved blades that tile around the camera (world-stable), height & density from a
// small terrain texture regenerated as the player moves, wind sway, player push, distance fade.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { mulberry } from '../core/util.js';

const RES = 64;

export class Grass {
  /** dim must provide heightAt(x,z) and grassAt(x,z) -> 0..1 density */
  constructor(dim) {
    this.dim = dim; this.n = 0; this.mesh = null; this.F = 0;
    this.data = new Float32Array(RES * RES * 4);
    this.tex = new THREE.DataTexture(this.data, RES, RES, THREE.RGBAFormat, THREE.FloatType);
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter; this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping;
    this.U = { uTex: { value: this.tex }, uCenter: { value: new THREE.Vector2(1e9, 1e9) }, uExt: { value: 1 }, uF: { value: 1 }, uCam: { value: new THREE.Vector3() }, uPlayer: { value: new THREE.Vector3() }, uTime: { value: 0 }, uWind: { value: 1 } };
    this.center = new THREE.Vector2(1e9, 1e9); this.job = null;
    this.rebuild();
  }
  rebuild() {
    const n = Math.round(G.Q.grass || 0);
    if (this.mesh) { this.dim.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; }
    this.n = n; if (!n) return;
    this.F = n > 20000 ? 90 : n > 8000 ? 72 : 54; this.U.uF.value = this.F; this.U.uExt.value = this.F * 1.6;
    // tufts of 4 blades, each blade 2 segments (5 verts), bent and tapered
    const SEG = 2, VPB = SEG * 2 + 1, PER = 4, r = mulberry(4242), nb = n * PER;
    const pos = new Float32Array(nb * VPB * 3), aBlade = new Float32Array(nb * VPB * 4), aV = new Float32Array(nb * VPB * 2), idx = [];
    for (let tuft = 0; tuft < n; tuft++) {
      const tx = r() * this.F, tz = r() * this.F, th = 0.25 + r() * 0.35, hue = r();
      for (let q = 0; q < PER; q++) {
        const b = tuft * PER + q, x = tx + (r() - 0.5) * 0.35, z = tz + (r() - 0.5) * 0.35, h = th * (0.7 + r() * 0.6), w = 0.05 + r() * 0.04, rot = r() * Math.PI * 2, lean = 0.2 + r() * 0.5;
        for (let k = 0; k <= SEG; k++) {
          const t = k / SEG, half = w * (1 - t * 0.9) * 0.5;
          for (const sgn of (k === SEG ? [0] : [-1, 1])) {
            const vi = b * VPB + (k === SEG ? SEG * 2 : k * 2 + (sgn > 0 ? 1 : 0));
            pos[vi * 3] = sgn * half; pos[vi * 3 + 1] = t; pos[vi * 3 + 2] = 0;
            aBlade.set([x, z, rot, h], vi * 4); aV.set([t, lean + Math.floor(hue * 8) * 10], vi * 2);
          }
        }
        const o = b * VPB; for (let k = 0; k < SEG; k++) { const a = o + k * 2, c = a + 2; if (k < SEG - 1) idx.push(a, a + 1, c, a + 1, c + 1, c); else idx.push(a, a + 1, o + SEG * 2); }
      }
    }
    void nb;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aBlade', new THREE.BufferAttribute(aBlade, 4)); g.setAttribute('aV', new THREE.BufferAttribute(aV, 2));
    g.setIndex(nb * VPB > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0, side: THREE.DoubleSide, vertexColors: false });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.U);
      sh.vertexShader = `uniform sampler2D uTex; uniform vec2 uCenter; uniform float uExt, uF, uTime, uWind; uniform vec3 uCam, uPlayer;
attribute vec4 aBlade; attribute vec2 aV; varying vec3 vGC; varying float vGT;
` + sh.vertexShader
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          objectNormal = vec3(0.0, 1.0, 0.0);`)
        .replace('#include <begin_vertex>', `
          vec2 base = aBlade.xy; vec2 wp = base + floor((uCam.xz - base) / uF + 0.5) * uF;
          vec2 tuv = (wp - uCenter) / uExt + 0.5;
          vec4 T = texture2D(uTex, tuv);
          float hsh = fract(sin(dot(floor(base * 2.0), vec2(12.9898, 78.233))) * 43758.5453);
          float dist = length(wp - uCam.xz); float fade = 1.0 - smoothstep(uF * 0.32, uF * 0.48, dist);
          float inside = step(0.0, tuv.x) * step(tuv.x, 1.0) * step(0.0, tuv.y) * step(tuv.y, 1.0);
          float keep = step(hsh, T.g) * step(0.55, T.g) * inside * fade;
          float t = aV.x, H = aBlade.w * (0.6 + 0.6 * T.g) * keep;
          float c = cos(aBlade.z), s = sin(aBlade.z);
          vec3 transformed = vec3(position.x * c, 0.0, position.x * s);
          float bend = aV.y - floor(aV.y / 10.0) * 10.0;
          float w = sin(uTime * 1.7 + wp.x * 0.21 + wp.y * 0.17) * 0.5 + sin(uTime * 3.1 + wp.x * 0.7) * 0.18;
          vec2 dir = vec2(-s, c) * bend + vec2(0.8, 0.35) * w * 0.45 * uWind;
          vec2 away = wp - uPlayer.xz; float pd = length(away); float push = (1.0 - smoothstep(0.4, 1.6, pd)) * step(abs(uPlayer.y - T.r), 1.5);
          dir += normalize(away + 1e-4) * push * 1.4;
          transformed.xz += dir * t * t * H; transformed.y = t * H * (1.0 - 0.25 * length(dir) * t);
          transformed.xz += wp; transformed.y += T.r;
          vGT = t; vGC = mix(vec3(0.06, 0.2, 0.025), vec3(0.15, 0.32, 0.05), T.b) * mix(0.8, 1.2, hsh);`)
        .replace('#include <project_vertex>', `vec4 mvPosition = viewMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;`)
        .replace('#include <worldpos_vertex>', `vec4 worldPosition = vec4(transformed, 1.0);`);
      sh.fragmentShader = 'varying vec3 vGC; varying float vGT;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb = vGC * mix(0.55, 1.25, vGT);`);
    };
    m.customProgramCacheKey = () => 'grass1';
    const mesh = this.mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false;
    this.dim.root.add(mesh); this.center.set(1e9, 1e9);
  }
  regen(cx, cz) {
    const E = this.F * 1.6, d = this.data, step = E / (RES - 1);
    // build progressively (rows per frame) into the live buffer of a second texture, then swap
    this.job = { cx, cz, row: 0, buf: new Float32Array(RES * RES * 4), E, step };
  }
  work(budgetRows) {
    const j = this.job; if (!j) return;
    for (let n = 0; n < budgetRows && j.row < RES; n++, j.row++) {
      const z = j.cz - j.E / 2 + j.row * j.step;
      for (let i = 0; i < RES; i++) {
        const x = j.cx - j.E / 2 + i * j.step, k = (j.row * RES + i) * 4;
        j.buf[k] = this.dim.heightAt(x, z); j.buf[k + 1] = this.dim.grassAt(x, z); j.buf[k + 2] = (Math.sin(x * 0.013 + z * 0.021) * 0.5 + 0.5) * 0.7 + Math.sin(x * 0.09) * 0.15 + 0.15; j.buf[k + 3] = 1;
      }
    }
    if (j.row >= RES) { this.data.set(j.buf); this.tex.needsUpdate = true; this.U.uCenter.value.set(j.cx, j.cz); this.center.set(j.cx, j.cz); this.job = null; }
  }
  update(dt) {
    if (!this.mesh) return;
    const cam = G.camera.position; this.U.uCam.value.copy(cam); this.U.uTime.value += dt; if (G.player) this.U.uPlayer.value.copy(G.player.pos);
    const w = G.S.world.weather; this.U.uWind.value += ((w === 'storm' ? 3 : w === 'rain' ? 1.8 : 1) - this.U.uWind.value) * Math.min(1, dt);
    const far = Math.hypot(cam.x - this.center.x, cam.z - this.center.y) > this.F * 0.22;
    this.mesh.visible = cam.y - this.dim.heightAt(cam.x, cam.z) < this.F * 0.7 && (G.player?.scale ?? 1) < 6;
    if (far && !this.job && this.mesh.visible) { const s = 8; this.regen(Math.round(cam.x / s) * s, Math.round(cam.z / s) * s); }
    if (this.job) this.work(this.center.x > 1e8 ? RES : 12);
  }
  dispose() { if (this.mesh) { this.mesh.geometry.dispose(); this.mesh.material.dispose(); } this.tex.dispose(); }
}
