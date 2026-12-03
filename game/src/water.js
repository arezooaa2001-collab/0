// Ocean / lake surface: Gerstner waves (GPU + identical CPU copy for buoyancy and push), shore foam from a
// streamed depth texture, ripples and splashes, pools and lava queries.
import * as THREE from 'three';
import { G } from './ctx.js';
import { U } from './materials.js';
import { heightAt } from './terrain.js';
import { regionAt, REG, WL } from './world.js';
import { clamp, damp, smoothstep } from './noise.js';

// wave set: direction (normalised), wavelength, steepness, amplitude scale
const WAVES = [
  [0.15, 1.0, 22, 0.42, 0.55], [-0.35, 0.94, 13, 0.36, 0.32], [0.6, 0.8, 7.5, 0.3, 0.17],
  [-0.8, 0.6, 4.2, 0.25, 0.08], [0.25, -0.97, 3.1, 0.2, 0.05], [0.95, 0.3, 1.9, 0.18, 0.03],
].map(([dx, dz, L, Q, A]) => { const l = Math.hypot(dx, dz); const k = 2 * Math.PI / L; return { dx: dx / l, dz: dz / l, k, w: Math.sqrt(9.8 * k), Q, A }; });

const GLSL_WAVES = WAVES.map((w, i) => `W[${i}] = vec4(${w.dx.toFixed(4)}, ${w.dz.toFixed(4)}, ${w.k.toFixed(4)}, ${w.w.toFixed(4)}); WQ[${i}] = vec2(${w.Q.toFixed(3)}, ${w.A.toFixed(3)});`).join('\n');

const TEX_N = 128, TEX_SPAN = 512;

export class Water {
  constructor(scene) {
    this.amp = 1; this.targetAmp = 1;
    this.uni = {
      uAmp: { value: 1 }, uDepthTex: { value: null }, uDepthC: { value: new THREE.Vector3(0, 0, TEX_SPAN) },
      uDeep: { value: new THREE.Color(0x0b4a6a) }, uShallow: { value: new THREE.Color(0x2fb7c0) }, uFoamT: { value: null },
    };
    // depth textures (double buffered)
    this.tex = [0, 1].map(() => { const t = new THREE.DataTexture(new Uint8Array(TEX_N * TEX_N * 4), TEX_N, TEX_N, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t; });
    this.front = 0; this.job = null; this.texC = { x: 1e9, z: 1e9 };
    for (let i = 0; i < TEX_N * TEX_N; i++) this.tex[0].image.data[i * 4] = 255; // start as "land" until first fill
    this.uni.uDepthTex.value = this.tex[0];

    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0.0, transparent: true, side: THREE.DoubleSide, envMapIntensity: 1.25 });
    const uni = this.uni;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U, uni);
      const head = `uniform float uTime; uniform float uNight; uniform float uRain; uniform vec3 uCam; uniform sampler2D uNoise; uniform float uAmp; uniform sampler2D uDepthTex; uniform vec3 uDepthC; uniform vec3 uDeep; uniform vec3 uShallow;
        varying vec3 vWPos; varying float vCrest; varying float vFade;\n`;
      sh.vertexShader = head + sh.vertexShader
        .replace('#include <beginnormal_vertex>', `
          vec4 W[6]; vec2 WQ[6]; ${GLSL_WAVES}
          vec3 wp0 = (modelMatrix * vec4(position, 1.0)).xyz;
          float dist = length(wp0.xz - uCam.xz);
          float fade = 1.0 - smoothstep(60.0, 420.0, dist); vFade = fade;
          vec2 dUv = (wp0.xz - uDepthC.xy) / uDepthC.z + 0.5;
          float dEnc = texture2D(uDepthTex, dUv).r; float dd = (dEnc - 0.5) * 2.0; float terr = sign(dd) * dd * dd * 20.0;
          float depth = max(0.0, -terr);
          float shoal = smoothstep(0.0, 4.0, depth) * 0.75 + 0.25;
          vec3 disp = vec3(0.0); vec3 nrm = vec3(0.0, 1.0, 0.0); float crest = 0.0;
          for (int i = 0; i < 6; i++) {
            vec2 D = W[i].xy; float k = W[i].z; float w = W[i].w; float A = WQ[i].y * uAmp * fade * shoal; float Q = WQ[i].x;
            float th = k * dot(D, wp0.xz) - w * uTime;
            float c = cos(th), s = sin(th);
            disp.x += Q * A * D.x * c; disp.z += Q * A * D.y * c; disp.y += A * s;
            nrm.x -= D.x * k * A * c; nrm.z -= D.y * k * A * c; nrm.y -= Q * k * A * s;
            crest += max(0.0, s) * A * k * Q;
          }
          vCrest = crest;
          vec3 objectNormal = normalize(nrm);
          #ifdef USE_TANGENT
            vec3 objectTangent = vec3(tangent.xyz);
          #endif
        `)
        .replace('#include <begin_vertex>', `vec3 transformed = position + disp;`)
        .replace('#include <fog_vertex>', `#include <fog_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.fragmentShader = head + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 dUv = (vWPos.xz - uDepthC.xy) / uDepthC.z + 0.5;
          float dEnc = texture2D(uDepthTex, dUv).r; float dd = (dEnc - 0.5) * 2.0; float terr = sign(dd) * dd * dd * 20.0;
          float depth = max(0.0, vWPos.y - terr);
          vec3 wcol = mix(uShallow, uDeep, smoothstep(0.2, 7.0, depth));
          wcol *= mix(1.0, 0.35, uNight);
          float n1 = texture2D(uNoise, vWPos.xz * 0.06 + vec2(uTime * 0.02, uTime * 0.013)).r;
          float n2 = texture2D(uNoise, vWPos.xz * 0.19 - vec2(uTime * 0.03, -uTime * 0.021)).r;
          float shore = 1.0 - smoothstep(0.0, 0.9 + n1 * 0.6, depth);
          float band = smoothstep(0.55, 0.9, sin(depth * 6.0 - uTime * 1.6 + n1 * 5.0) * 0.5 + 0.5) * (1.0 - smoothstep(0.0, 2.2, depth));
          float foam = clamp(shore * 0.9 + band * 0.6 + smoothstep(0.32, 0.6, vCrest + n2 * 0.25) * 0.8, 0.0, 1.0) * smoothstep(0.35, 0.65, n2 + 0.3);
          diffuseColor.rgb = mix(wcol, vec3(0.95, 0.97, 1.0) * mix(1.0, 0.4, uNight), foam);
          diffuseColor.a = mix(clamp(0.45 + depth * 0.22, 0.45, 0.93), 1.0, foam * 0.9) * smoothstep(-0.02, 0.06, depth + 0.05);
          float wFoam = foam;
        `)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec2 q = vWPos.xz;
            float e = 0.15;
            float a0 = texture2D(uNoise, q * 0.21 + vec2(uTime * 0.04, uTime * 0.025)).r + texture2D(uNoise, q * 0.47 - vec2(uTime * 0.05, -uTime * 0.03)).r * 0.6;
            float ax = texture2D(uNoise, (q + vec2(e, 0.0)) * 0.21 + vec2(uTime * 0.04, uTime * 0.025)).r + texture2D(uNoise, (q + vec2(e, 0.0)) * 0.47 - vec2(uTime * 0.05, -uTime * 0.03)).r * 0.6;
            float az = texture2D(uNoise, (q + vec2(0.0, e)) * 0.21 + vec2(uTime * 0.04, uTime * 0.025)).r + texture2D(uNoise, (q + vec2(0.0, e)) * 0.47 - vec2(uTime * 0.05, -uTime * 0.03)).r * 0.6;
            vec3 dn = vec3(a0 - ax, 0.0, a0 - az) * (1.6 + uRain * 1.5) * vFade;
            normal = normalize(normal + (viewMatrix * vec4(dn, 0.0)).xyz);
          }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = mix(0.04 + uRain * 0.12, 0.8, wFoam);`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          // subsurface glow on crests (sun-facing)
          gl_FragColor.rgb += vec3(0.02, 0.09, 0.08) * smoothstep(0.1, 0.5, vCrest) * (1.0 - uNight);`);
    };
    mat.customProgramCacheKey = () => 'water';
    this.mat = mat;
    // non-uniform grid concentrating vertices at the centre
    const N = 180, R = 1600; const P = [], I = [];
    const f = (u) => Math.sign(u) * Math.pow(Math.abs(u), 2.2) * R;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) P.push(f(i / N * 2 - 1), 0, f(j / N * 2 - 1));
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; I.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(P.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(I);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R * 1.5);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.receiveShadow = true; this.mesh.renderOrder = 1; this.mesh.frustumCulled = false;
    scene.add(this.mesh);

    // ripples (instanced rings on the surface)
    this.maxRip = 64; this.rips = [];
    const rg = new THREE.PlaneGeometry(1, 1); rg.rotateX(-Math.PI / 2);
    const rm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
      vertexShader: 'attribute float aT; varying vec2 vUv; varying float vT; void main(){ vUv = uv; vT = aT; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec2 vUv; varying float vT; void main(){ float r = length(vUv-0.5)*2.0; float ring = smoothstep(0.08,0.0,abs(r-0.8)) + smoothstep(0.06,0.0,abs(r-0.55))*0.5; gl_FragColor = vec4(1.0,1.0,1.0, ring*(1.0-vT)*0.5); }' });
    this.ripMesh = new THREE.InstancedMesh(rg, rm, this.maxRip); this.ripMesh.count = 0; this.ripMesh.frustumCulled = false; this.ripMesh.renderOrder = 3;
    this.ripT = new THREE.InstancedBufferAttribute(new Float32Array(this.maxRip), 1); rg.setAttribute('aT', this.ripT);
    scene.add(this.ripMesh);
    this._m = new THREE.Matrix4();
  }

  // ---------- CPU wave model (same as shader) ----------
  waveAt(x, z, t = U.uTime.value, out = { h: 0, vx: 0, vz: 0 }) {
    const A0 = this.amp; let h = 0, vx = 0, vz = 0;
    const cam = G.camera ? G.camera.position : { x, z };
    const fade = 1 - smoothstep(60, 420, Math.hypot(x - cam.x, z - cam.z));
    const depth = Math.max(0, WL - heightAt(x, z)); const shoal = smoothstep(0, 4, depth) * 0.75 + 0.25;
    for (const w of WAVES) {
      const A = w.A * A0 * fade * shoal; const th = w.k * (w.dx * x + w.dz * z) - w.w * t;
      h += A * Math.sin(th);
      const s = Math.sin(th) * w.Q * A * w.w; vx += w.dx * s; vz += w.dz * s;
    }
    out.h = WL + h; out.vx = vx; out.vz = vz; return out;
  }
  // water surface at a point: sea/lake (terrain below WL) or a pool volume; returns null if dry
  surfaceAt(x, z, out = { y: 0, kind: '', vx: 0, vz: 0, bottom: 0 }) {
    for (const v of G.waterVols) if (x > v.x0 && x < v.x1 && z > v.z0 && z < v.z1) { out.y = v.y + Math.sin(U.uTime.value * 2 + x) * 0.02; out.kind = 'pool'; out.vx = out.vz = 0; out.bottom = v.bottom; return out; }
    const tH = heightAt(x, z);
    if (tH > WL + 0.9) return null;
    this.waveAt(x, z, U.uTime.value, out);
    if (out.h <= tH) return null;
    out.y = out.h; out.kind = 'sea'; out.bottom = tH; return out;
  }
  lavaAt(x, z, y) { for (const l of G.lavaPools) if (Math.hypot(x - l.x, z - l.z) < l.r && y < l.y + 0.6) return l; return null; }

  ripple(x, z, size = 1.5, y = null) {
    if (this.rips.length >= this.maxRip) this.rips.shift();
    const s = this.surfaceAt(x, z); const yy = y ?? (s ? s.y : WL);
    this.rips.push({ x, z, y: yy + 0.03, t: 0, size, life: 1.6 });
  }
  splash(x, z, strength = 1) {
    const s = this.surfaceAt(x, z); const y = s ? s.y : WL;
    const P = G.particles; if (!P) return;
    P.emit('splash', x, y + 0.05, z, 0, 3.5 * strength + 1.5, 0, Math.round(26 * strength), 1.6 * Math.sqrt(strength), { area: 0.6 });
    P.emit('foam', x, y + 0.02, z, 0, 0.3, 0, Math.round(12 * strength), 1.2, { area: 1.2 });
    P.emit('mist', x, y + 0.4, z, 0, 1, 0, Math.max(1, Math.round(2 * strength)), 0.6, { size: 0.5 * strength });
    for (let k = 0; k < 3; k++) this.ripple(x, z, 1.5 + k * 1.2 * strength, y);
    if (G.audio) G.audio.splash(x, z, strength);
  }

  update(dt, cam, regionType) {
    // amplitude per region (sea is wild, lakes calm, swamp still)
    this.targetAmp = regionType === REG.BEACH || regionType === REG.PORT ? 1.0 : regionType === REG.LAKE ? 0.4 : regionType === REG.SWAMP ? 0.12 : 0.35;
    if (G.sky && G.sky.weather === 'storm') this.targetAmp *= 1.7;
    this.amp = damp(this.amp, this.targetAmp, 0.3, dt); this.uni.uAmp.value = this.amp;
    const deep = regionType === REG.SWAMP ? 0x2a3a1a : regionType === REG.LAKE ? 0x0f4a5a : 0x0b3f66;
    const sh = regionType === REG.SWAMP ? 0x5a6a2a : regionType === REG.LAKE ? 0x3aa8a8 : 0x2fc1c6;
    this.uni.uDeep.value.lerp(new THREE.Color(deep), 1 - Math.exp(-dt)); this.uni.uShallow.value.lerp(new THREE.Color(sh), 1 - Math.exp(-dt));
    const step = 8; this.mesh.position.set(Math.round(cam.x / step) * step, WL, Math.round(cam.z / step) * step);
    // depth texture streaming
    if (!this.job && Math.hypot(cam.x - this.texC.x, cam.z - this.texC.z) > TEX_SPAN * 0.2) this.job = { cx: Math.round(cam.x / 16) * 16, cz: Math.round(cam.z / 16) * 16, row: 0 };
    if (this.job) {
      const j = this.job; const back = this.tex[1 - this.front]; const d = back.image.data; const rows = j.first ? TEX_N : 12;
      const px = TEX_SPAN / TEX_N;
      for (let r = 0; r < rows && j.row < TEX_N; r++, j.row++) {
        const z = j.cz - TEX_SPAN / 2 + (j.row + 0.5) * px;
        for (let i = 0; i < TEX_N; i++) {
          const x = j.cx - TEX_SPAN / 2 + (i + 0.5) * px; const h = clamp(heightAt(x, z) - WL, -20, 20);
          const e = 0.5 + 0.5 * Math.sign(h) * Math.sqrt(Math.abs(h) / 20);
          d[(j.row * TEX_N + i) * 4] = Math.round(e * 255);
        }
      }
      if (j.row >= TEX_N) { back.needsUpdate = true; this.front = 1 - this.front; this.uni.uDepthTex.value = back; this.uni.uDepthC.value.set(j.cx, j.cz, TEX_SPAN); this.texC = { x: j.cx, z: j.cz }; this.job = null; }
    }
    // ripples
    let n = 0; const m = this._m;
    for (let i = this.rips.length - 1; i >= 0; i--) { const r = this.rips[i]; r.t += dt; if (r.t > r.life) this.rips.splice(i, 1); }
    for (const r of this.rips) { const k = r.t / r.life; const s = r.size * (0.4 + k * 2.2); m.makeScale(s, 1, s).setPosition(r.x, r.y, r.z); this.ripMesh.setMatrixAt(n, m); this.ripT.array[n] = k; n++; }
    this.ripMesh.count = n; this.ripMesh.instanceMatrix.needsUpdate = true; this.ripT.needsUpdate = true;
  }
  forceDepthRefresh(cam) { this.job = { cx: Math.round(cam.x / 16) * 16, cz: Math.round(cam.z / 16) * 16, row: 0, first: true }; }
}
