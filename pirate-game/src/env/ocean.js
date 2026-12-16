// Animated ocean: Gerstner waves, depth-based colour (turquoise shallows -> deep blue), shore & crest foam,
// sun/moon glints, rain ripples. CPU wave sampler matches the shader for buoyancy.
import * as THREE from 'three';
import { smoothstep, clamp } from '../core/util.js';
import { foamTexture, waterNormalTexture } from '../core/textures.js';
import { WORLD_SIZE } from '../world/data.js';

const WAVES = [
  [1.0, 0.32, 0.15, 64], [0.62, 0.8, 0.12, 33], [-0.35, 1.0, 0.10, 19], [0.92, -0.42, 0.075, 9.5], [-0.72, -0.6, 0.06, 5.3],
].map(([x, z, s, l]) => { const n = Math.hypot(x, z); return { dx: x / n, dz: z / n, steep: s, len: l, k: (2 * Math.PI) / l, c: Math.sqrt(9.8 / ((2 * Math.PI) / l)) }; });

const vert = /* glsl */`
uniform float uTime, uWaveScale, uWorldSize;
uniform sampler2D uDepthTex;
uniform vec4 uWaves[5];
varying vec3 vWorld; varying vec3 vNormal; varying float vCrest; varying float vDist;
#include <fog_pars_vertex>
float seabed(vec2 p){ vec2 uv = (p + uWorldSize) / (2.0 * uWorldSize); return texture2D(uDepthTex, uv).r * 40.0 - 30.0; }
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 p = wp.xz;
  float depth = -seabed(p);
  float shoreFade = 0.15 + 0.85 * smoothstep(0.0, 8.0, depth);
  float dist = length(p - cameraPosition.xz);
  vec3 disp = vec3(0.0); vec3 tang = vec3(1.0, 0.0, 0.0); vec3 bin = vec3(0.0, 0.0, 1.0);
  for (int i = 0; i < 5; i++) {
    vec4 w = uWaves[i];
    float fade = i >= 3 ? 1.0 - smoothstep(70.0, 240.0, dist) : 1.0;
    float steep = w.z * uWaveScale * shoreFade * fade;
    float k = 6.2831853 / w.w; float c = sqrt(9.8 / k);
    float f = k * (dot(w.xy, p) - c * uTime);
    float a = steep / k; float sf = sin(f), cf = cos(f);
    disp += vec3(w.x * a * cf, a * sf, w.y * a * cf);
    tang += vec3(-w.x * w.x * steep * sf, w.x * steep * cf, -w.x * w.y * steep * sf);
    bin += vec3(-w.x * w.y * steep * sf, w.y * steep * cf, -w.y * w.y * steep * sf);
  }
  wp.xyz += disp;
  vNormal = normalize(cross(bin, tang));
  vCrest = disp.y; vWorld = wp.xyz; vDist = dist;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const frag = /* glsl */`
uniform float uTime, uWaveScale, uWorldSize, uRain, uStorm, uSunInt, uMoonInt, uUnder, uFx, uEnvAmt;
uniform samplerCube uEnv; // the sky environment map (medium+): reflected clouds and sun glow
uniform vec4 uClear[2]; // crystal-clear water zones (x, z, radius, strength): sunken ruins / lagoons seen from above
uniform vec3 uSunDir, uSunColor, uMoonDir, uSkyZenith, uSkyHorizon, uShallow, uDeep, uAmbient;
uniform sampler2D uDepthTex, uNormalTex, uFoamTex;
varying vec3 vWorld; varying vec3 vNormal; varying float vCrest; varying float vDist;
#include <fog_pars_fragment>
float seabed(vec2 p){ vec2 uv = (p + uWorldSize) / (2.0 * uWorldSize); return texture2D(uDepthTex, uv).r * 40.0 - 30.0; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
void main(){
  vec3 V = normalize(cameraPosition - vWorld);
  vec2 uv = vWorld.xz;
  float detail = 1.0 - smoothstep(30.0, 380.0, vDist);
  vec3 n1 = texture2D(uNormalTex, uv * 0.035 + vec2(uTime * 0.011, uTime * 0.007)).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(uNormalTex, uv * 0.095 + vec2(-uTime * 0.018, uTime * 0.013)).xyz * 2.0 - 1.0;
  vec3 n3 = texture2D(uNormalTex, uv * 0.31 + vec2(uTime * 0.05, -uTime * 0.04)).xyz * 2.0 - 1.0;
  vec2 nd = n1.xy + n2.xy * 0.7 + n3.xy * (0.35 + uRain * 1.6);
  // rain rings
  if (uRain > 0.01 && vDist < 120.0) {
    vec2 g = uv * 0.9; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
    float h = hash(id); float t = fract(uTime * 1.3 + h);
    float r = length(f + (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.5);
    float ring = sin((r - t * 0.5) * 40.0) * smoothstep(0.5 * t + 0.08, 0.5 * t, r) * (1.0 - t);
    nd += (f / max(r, 0.01)) * ring * uRain * 0.8;
  }
  float ns = (0.1 + uStorm * 0.25 + uRain * 0.1) * detail + 0.02;
  vec3 N = normalize(vNormal + vec3(nd.x, 0.0, nd.y) * ns);
  bool front = gl_FrontFacing;
  if (!front) N = -N;
  float NdV = max(dot(N, V), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  float bed = seabed(vWorld.xz);
  float depth = max(vWorld.y - bed, 0.0);
  vec3 midC = mix(uShallow, uDeep, 0.55) * vec3(0.55, 0.95, 1.1);
  vec3 water = mix(uShallow, midC, smoothstep(0.3, 6.0, depth));
  water = mix(water, uDeep, smoothstep(5.0, 24.0, depth));
  float diff = max(dot(N, uSunDir), 0.0);
  vec3 light = uAmbient + uSunColor * uSunInt * (0.25 + 0.5 * diff);
  // shallow water scatters less light back (most of it reaches the sand): clearer, less milky lagoons
  vec3 body = water * light * mix(0.62, 1.0, smoothstep(0.4, 6.0, depth));
  // broad slow patches of darker / lighter sea (wind-roughened vs calm water) so open water is never one flat blue
  if (uFx > 0.5) { vec2 pw = texture2D(uNormalTex, uv * 0.0045 + vec2(uTime * 0.002, 0.0)).xy - 0.5; body *= 1.0 + (pw.x + pw.y) * 0.55; }
  // subsurface scattering on crests facing the sun
  float crestN = clamp(vCrest / (1.1 * uWaveScale + 0.05), 0.0, 1.0);
  float sss = crestN * pow(max(dot(-V, uSunDir) * 0.5 + 0.5, 0.0), 2.0);
  body += vec3(0.1, 0.55, 0.5) * sss * 0.45 * uSunInt;
  // reflection of the sky
  vec3 R = reflect(-V, N); R.y = abs(R.y);
  // far away the facets that face the eye tilt up and reflect higher, bluer sky: deeper blue toward the horizon
  R.y = max(R.y, 0.05 + 0.16 * smoothstep(60.0, 700.0, vDist) * (1.0 - uStorm * 0.5)); R = normalize(R);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(R.y, 0.35));
  if (uEnvAmt > 0.0) sky = mix(sky, min(textureLod(uEnv, vec3(R.x, max(R.y, 0.03), R.z), 0.5 + smoothstep(25.0, 500.0, vDist) * 1.6 + uStorm * 0.8).rgb, uSkyHorizon * 1.25 + 0.05), uEnvAmt);
  float sd = max(dot(R, uSunDir), 0.0);
  float spec = pow(sd, 900.0) * 40.0 + pow(sd, 120.0) * 0.9 + pow(sd, 12.0) * 0.06;
  vec3 col = mix(body, sky, fres * 0.72 * mix(0.45, 1.0, smoothstep(0.4, 4.0, depth))) + uSunColor * spec * uSunInt * (1.0 - uStorm * 0.85);
  float md = max(dot(R, uMoonDir), 0.0);
  vec2 mc = uv * 2.6; float mgl = step(0.965, hash(floor(mc) + floor(uTime * 4.0) + 31.0)) * smoothstep(0.32, 0.0, length(fract(mc) - 0.5));
  float mpath = pow(md, 60.0);
  col += vec3(0.75, 0.85, 1.0) * (pow(md, 2500.0) * 3.0 + mpath * 0.1 + mpath * mgl * 2.2 * detail) * uMoonInt;
  // sparkle glints
  vec2 gc = uv * 5.0; vec2 gf = fract(gc) - 0.5;
  float glint = step(0.992, hash(floor(gc) + floor(uTime * 5.0))) * smoothstep(0.22, 0.0, length(gf)) * pow(sd, 60.0) * detail;
  col += uSunColor * glint * 2.2 * uSunInt;
  if (uFx > 0.5) {
    vec2 gc2 = uv * 1.7 + 13.0; float tw = floor(uTime * 3.0 + hash(floor(gc2)) * 7.0);
    float g2 = step(0.985, hash(floor(gc2) + tw)) * smoothstep(0.3, 0.0, length(fract(gc2) - 0.5)) * pow(sd, 7.0) * detail * (1.0 - uStorm);
    col += uSunColor * g2 * 1.8 * uSunInt;
  }
  // foam: shoreline bands + wave crests
  float swash = sin(uTime * 0.75 + (uv.x + uv.y) * 0.04) * 0.5 + 0.5;
  float shore = 1.0 - smoothstep(0.0, 0.08 + 0.2 * swash, depth);
  float bands = smoothstep(0.86, 1.0, sin(depth * 2.4 - uTime * 1.4) * 0.5 + 0.5) * (1.0 - smoothstep(0.3, 2.4, depth));
  float ft = texture2D(uFoamTex, uv * 0.085 + vec2(uTime * 0.012, 0.0)).a;
  float ft2 = texture2D(uFoamTex, uv * 0.19 - vec2(0.0, uTime * 0.015)).a;
  float crest = smoothstep(0.7, 1.0, crestN) * (smoothstep(0.7, 1.3, uWaveScale) * 0.6 + uStorm) * detail;
  float foam = clamp(shore * (0.3 + smoothstep(0.3, 0.75, ft) * 0.7) + bands * ft * 0.7 + crest * ft2 * ft, 0.0, 1.0);
  vec3 foamCol = vec3(0.95, 0.98, 1.0) * (uAmbient * 0.85 + uSunColor * uSunInt * 0.45 + vec3(0.04));
  col = mix(col, foamCol, foam * 0.92);
  float alpha = mix(0.34, 0.97, smoothstep(0.15, 6.5, depth));
  for (int i = 0; i < 2; i++) { float ck = uClear[i].w * (1.0 - smoothstep(uClear[i].z * 0.75, uClear[i].z, length(vWorld.xz - uClear[i].xy))); alpha = mix(alpha, min(alpha, mix(0.42, 0.85, smoothstep(2.0, 14.0, depth))), ck); }
  alpha = max(alpha, foam * 0.95);
  alpha = mix(alpha, 1.0, fres * 0.6);
  if (!front) {
    // seen from below: bright window to the sky with teal tint
    col = mix(vec3(0.05, 0.35, 0.42), sky * 1.2, pow(NdV, 2.0) * 0.6) * (uAmbient + uSunColor * uSunInt * 0.4);
    alpha = 0.9;
  }
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

function oceanGeometry(N, R, inner) {
  // dense near center, growing outward: v = A*u + B*u^3
  const A = inner * N / 2; const B = R - A;
  const map = (u) => Math.sign(u) * (A * Math.abs(u) + B * Math.pow(Math.abs(u), 3));
  const n = N + 1; const pos = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = (i / N) * 2 - 1, v = (j / N) * 2 - 1; const k = (j * n + i) * 3;
    pos[k] = map(u); pos[k + 1] = 0; pos[k + 2] = map(v);
  }
  const idx = new Uint32Array(N * N * 6); let o = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = c; idx[o++] = d; idx[o++] = b; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R * 1.5);
  return g;
}

export class Ocean {
  constructor(scene, terrain, res = 220) {
    this.terrain = terrain; this.scene = scene; this.time = 0; this.waveScale = 0.55; this.targetWaveScale = 0.55;
    const wv = WAVES.map((w) => new THREE.Vector4(w.dx, w.dz, w.steep, w.len));
    this.uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uWaveScale: { value: this.waveScale }, uWorldSize: { value: WORLD_SIZE }, uWaves: { value: wv },
      uDepthTex: { value: terrain.depthTex }, uNormalTex: { value: waterNormalTexture() }, uFoamTex: { value: foamTexture() },
      uRain: { value: 0 }, uStorm: { value: 0 }, uSunInt: { value: 1 }, uMoonInt: { value: 0 }, uUnder: { value: 0 }, uFx: { value: 1 },
      uClear: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(1, 1, 1) }, uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
      uSkyZenith: { value: new THREE.Color() }, uSkyHorizon: { value: new THREE.Color() },
      uEnv: { value: null }, uEnvAmt: { value: 0 },
      uShallow: { value: new THREE.Color(0x2fe0cf) }, uDeep: { value: new THREE.Color(0x0a3f86) }, uAmbient: { value: new THREE.Color(0.4, 0.45, 0.5) },
    }]);
    this.uniforms.uWaves.value = wv;
    this.material = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: this.uniforms, transparent: true, fog: true, side: THREE.DoubleSide, depthWrite: true });
    this.setResolution(res);
  }
  // crystal-clear water over a zone (slot 0/1): x, z, radius (m), strength 0..1
  setClearZone(i, x, z, r, k = 1) { this.uniforms.uClear.value[i].set(x, z, r, k); }
  setResolution(res) {
    if (this.mesh && this.res === res) return;
    this.res = res;
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
    this.mesh = new THREE.Mesh(oceanGeometry(res, 3400, 1.6 * 220 / res), this.material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.name = 'ocean';
    this.scene.add(this.mesh);
  }
  // CPU wave sample (matches shader, without distance fade)
  sample(x, z, out = { y: 0, nx: 0, nz: 0 }) {
    const bed = this.terrain.heightAt(x, z); const depth = -bed;
    const shoreFade = 0.15 + 0.85 * smoothstep(0, 8, depth);
    let px = x, pz = z;
    for (let it = 0; it < 2; it++) {
      let dx = 0, dz = 0;
      for (const w of WAVES) { const steep = w.steep * this.waveScale * shoreFade; const f = w.k * (w.dx * px + w.dz * pz - w.c * this.time); const a = steep / w.k; const cf = Math.cos(f); dx += w.dx * a * cf; dz += w.dz * a * cf; }
      px = x - dx; pz = z - dz;
    }
    let y = 0, tx = 0, tz = 0;
    for (const w of WAVES) {
      const steep = w.steep * this.waveScale * shoreFade; const f = w.k * (w.dx * px + w.dz * pz - w.c * this.time); const a = steep / w.k;
      y += a * Math.sin(f); const cf = Math.cos(f); tx += w.dx * steep * cf; tz += w.dz * steep * cf;
    }
    out.y = y; out.nx = -tx; out.nz = -tz; out.depth = depth;
    return out;
  }
  heightAt(x, z) { return this.sample(x, z, _s).y; }
  update(dt, camera, sky, weather) {
    this.time += dt;
    this.waveScale += (this.targetWaveScale - this.waveScale) * Math.min(1, dt * 0.3);
    const U = this.uniforms; U.uTime.value = this.time; U.uWaveScale.value = this.waveScale;
    const snap = 8; this.mesh.position.set(Math.round(camera.position.x / snap) * snap, 0, Math.round(camera.position.z / snap) * snap);
    U.uSunDir.value.copy(sky.lightDir.y > 0 && sky.sunDir.y > -0.02 ? sky.sunDir : sky.lightDir);
    U.uSunColor.value.copy(sky.sun.color); U.uSunInt.value = sky.sunDir.y > -0.02 ? sky.sun.intensity * 0.55 : 0.05;
    U.uMoonDir.value.copy(sky.moonDir); U.uMoonInt.value = sky.uniforms.uMoonVis.value * (1 - weather.storm);
    U.uSkyZenith.value.copy(sky.zenith).lerp(sky.uniforms.uStormTint.value, sky.uniforms.uStorm.value);
    U.uSkyHorizon.value.copy(sky.horizon).lerp(sky.uniforms.uStormTint.value, sky.uniforms.uStorm.value);
    const amb = U.uAmbient.value.copy(sky.hemi.color).multiplyScalar(sky.hemiI * 0.42);
    amb.addScalar(sky.flash * 0.6);
    U.uRain.value = weather.rain; U.uStorm.value = weather.storm;
    const st = weather.storm;
    U.uShallow.value.setRGB(0.12, 0.86, 0.74).lerp(_oc.setRGB(0.18, 0.4, 0.42), st * 0.7);
    U.uDeep.value.setRGB(0.004, 0.075, 0.28).lerp(_oc.setRGB(0.03, 0.1, 0.14), st * 0.8);
  }
}
const _s = { y: 0, nx: 0, nz: 0 }; const _oc = new THREE.Color();
export { WAVES };
export const clampScale = (v) => clamp(v, 0.2, 1.8);
