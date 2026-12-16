// Image-based lighting from the procedural sky, rain wetness, and the cloud deck shared by the sky dome and its reflections.
//
// 1) gfxUniform: ONE vec4 uniform shared by every built-in lit material (standard / lambert / phong), set once per frame:
//    x = rain wetness (darker, glossier surfaces), y = sky-light (IBL diffuse) scale, z = sky-reflection (IBL specular) scale.
//    It is added to three's ShaderLib uniforms with a clone() that returns itself, so every material's cloned uniform
//    set keeps the same object; the shader chunks below read it. Patched at import time, before anything compiles.
// 2) EnvLight: a small cube map whose mip levels hold the sky already blurred for each roughness (analytic, no GGX
//    convolution passes), set as scene.environment on medium quality and up. Every standard material then gets
//    directional sky light (blue from above, warm from the low sun, dark sea below) and real reflections of the sky
//    and its clouds (metal, gold, wet stone, glass, the sea). It is re-drawn one cube face per frame (5 tiny draws),
//    only when the sky changed, so it costs nothing measurable; veryLow / low keep the old hemisphere light only.
import * as THREE from 'three';
import { skyNoiseTexture } from '../core/textures.js';
import { NightGlow } from './nightglow.js';

export const gfxUniform = new THREE.Vector4(0, 1, 1, 0);
gfxUniform.clone = function () { return this; };
for (const k of ['standard', 'physical', 'lambert', 'phong']) if (THREE.ShaderLib[k]) THREE.ShaderLib[k].uniforms.uGfx = { value: gfxUniform };
{
  const C = THREE.ShaderChunk; const DECL = '#ifndef GFX_U\n#define GFX_U\nuniform vec4 uGfx;\n#endif\n';
  const patch = (name, from, to) => { const s = C[name]; if (!s.includes(from)) { console.warn('gfx: chunk changed', name); return; } C[name] = s.replace(from, to); };
  C.envmap_physical_pars_fragment = DECL + C.envmap_physical_pars_fragment;
  C.roughnessmap_pars_fragment = DECL + C.roughnessmap_pars_fragment;
  patch('lights_fragment_maps', 'iblIrradiance += getIBLIrradiance( geometryNormal );', 'iblIrradiance += getIBLIrradiance( geometryNormal ) * uGfx.y;');
  // (matte surfaces keep less of the sky sheen: chalky haze on rough wood / grass would wash the colours out)
  patch('lights_fragment_maps', 'radiance += iblRadiance;', 'radiance += iblRadiance * uGfx.z * ( 1.0 - 0.65 * material.roughness * material.roughness );');
  // rain: surfaces darken (soaked) and turn glossy, most on the faces that look up at the sky
  C.lights_physical_fragment = `#ifdef GFX_U
if ( uGfx.x > 0.001 ) {
  float gUp = dot( normal, viewMatrix[ 1 ].xyz );
  float gWet = uGfx.x * mix( 0.45, 1.0, smoothstep( -0.2, 0.8, gUp ) );
  diffuseColor.rgb *= 1.0 - 0.34 * gWet * ( 1.0 - metalnessFactor );
  roughnessFactor = mix( roughnessFactor, 0.12 + roughnessFactor * 0.3, gWet * smoothstep( -0.1, 0.7, gUp ) * 0.85 );
}
#endif
` + C.lights_physical_fragment;
}

// Cloud deck (GLSL): a texture-noise layer projected on a high plane. x = density, y = lighting (0 shaded .. 1 sun side).
// `bias` blurs it through the noise mips (used for the rough levels of the environment map).
export const CLOUD_DECK_GLSL = /* glsl */`
uniform sampler2D uSkyNoise; uniform vec2 uCloudDrift; uniform float uCloudCover;
vec2 cloudDeck(vec3 d, vec3 sunDir, float bias){
  float h = max(d.y, 0.0);
  vec2 p = d.xz / (h + 0.09) * 0.085 + uCloudDrift;
  float b = texture2D(uSkyNoise, p * 2.9 + vec2(0.31, 0.17) + uCloudDrift * 0.7, bias).g;
  float n = texture2D(uSkyNoise, p, bias).r * 0.64 + b * 0.36;
  float th = 1.0 - uCloudCover;
  float dens = smoothstep(th, th + 0.15 + uCloudCover * 0.12, n); // crisp fair-weather puffs, softer overcast
  vec2 sd = sunDir.xz / max(length(sunDir.xz), 1e-3);
  float ns = texture2D(uSkyNoise, p + sd * 0.03, bias + 0.5).r * 0.64 + b * 0.36;
  float lit = clamp(0.62 + (n - ns) * 7.0 - (n - th) * 0.9, 0.0, 1.0);
  return vec2(dens * smoothstep(0.0, 0.16, h), lit);
}`;

const SIZE = 128; const MAX_LOD = Math.log2(SIZE) - 3; // mips 128 .. 8 (like three's PMREM, which starts at 256)
const lodToRoughness = (lod) => (MAX_LOD > 0 ? 1 - Math.sqrt(1 - lod / MAX_LOD) : 0);

const envFrag = /* glsl */`
uniform vec3 uZenith, uHorizon, uSunDir, uSunColor, uMoonDir, uStormTint, uLow, uCloudLit, uCloudShade;
uniform float uSunVis, uMoonVis, uStorm, uRough, uNight, uCloudAmt;
varying vec3 vWorldDirection;
${CLOUD_DECK_GLSL}
// a pow(cos, k) glow lobe blurred by a roughness lobe of exponent kr (exponents add like variances; energy kept)
float lobe(float c, float k, float a, float kr){ float kk = 1.0 / (1.0 / k + 1.0 / kr); return a * (kk + 1.0) / (k + 1.0) * pow(max(c, 0.0), kk); }
void main(){
  vec3 d = normalize(vWorldDirection);
  float r = uRough, a = r * r; float kr = max(2.0 / (a * a + 1e-4) - 2.0, 1.0);
  float h = d.y; float w = 0.03 + r * 0.9;
  float up = smoothstep(-w, w, h);
  float t = pow(clamp(h, 0.0, 1.0), 0.45);
  vec3 skyC = mix(uHorizon, uZenith, mix(t, 0.69, r * r));
  vec3 lowC = mix(uHorizon * 0.6, uLow, mix(smoothstep(0.0, 0.25, -h), 0.85, r * r));
  vec3 col = mix(lowC, skyC, up);
  float sd = dot(d, uSunDir), md = dot(d, uMoonDir);
  // (the sun disc itself is left out: the sun light draws its highlight; only part of the aureole is kept)
  col += uSunColor * (lobe(sd, 8.0, 0.18, kr) + lobe(sd, 64.0, 0.25, kr)) * uSunVis * mix(up, 1.0, r);
  col += uSunColor * pow(1.0 - min(abs(h), 1.0), mix(12.0, 2.5, r)) * lobe(sd, 2.0, 0.5, kr) * uSunVis;
  col += (vec3(0.5, 0.6, 0.85) * lobe(md, 300.0, 0.6, kr) + vec3(0.25, 0.3, 0.5) * lobe(md, 20.0, 0.12, kr)) * uMoonVis;
  if (uCloudAmt > 0.0 && h > -0.02) {
    vec2 cd = cloudDeck(d, uSunDir, r * 7.0);
    float k = mix(cd.x, uCloudCover * 0.75, smoothstep(0.25, 0.8, r));
    vec3 cc = mix(uCloudShade, uCloudLit, mix(cd.y, 0.55, r));
    cc += uSunColor * lobe(sd, 5.0, 0.9, kr) * uSunVis * (1.0 - uNight) * (1.0 - cd.x * 0.6);
    cc = mix(cc, uHorizon, (1.0 - smoothstep(0.0, 0.3, h)) * 0.6);
    col = mix(col, cc, k * 0.9 * up * uCloudAmt);
  }
  col = mix(col, uStormTint * (0.6 + 0.4 * t), uStorm * 0.85 * mix(up, 1.0, 0.5));
  // the rough (sky-light) levels are a little less saturated than the sky: a softer, less blue fill in the shade
  col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 1.0 - 0.55 * smoothstep(0.45, 1.0, r));
  gl_FragColor = vec4(col, 1.0);
}`;

const _v = new THREE.Color();
export class EnvLight {
  constructor(game) {
    this.game = game; this.sky = game.sky; this.scene = game.outdoorScene || game.scene; this.enabled = false; this.face = -1; this.idle = 0; this.sig = new Float32Array(20); this.sigNew = new Float32Array(20); this.force = true;
    const rt = new THREE.WebGLCubeRenderTarget(SIZE, { minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: false, type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false });
    for (let lod = 0; lod <= MAX_LOD; lod++) rt.texture.mipmaps.push({ width: SIZE >> lod, height: SIZE >> lod });
    rt.texture.name = 'SkyEnv'; rt.texture.isPMREMTexture = true; this.rt = rt; this.texture = rt.texture;
    this.uniforms = {
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3() }, uSunColor: { value: new THREE.Color() },
      uMoonDir: { value: new THREE.Vector3() }, uStormTint: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uCloudLit: { value: new THREE.Color() }, uCloudShade: { value: new THREE.Color() },
      uSunVis: { value: 0 }, uMoonVis: { value: 0 }, uStorm: { value: 0 }, uRough: { value: 0 }, uNight: { value: 0 }, uCloudAmt: { value: 1 },
      uSkyNoise: { value: skyNoiseTexture() }, uCloudDrift: { value: new THREE.Vector2() }, uCloudCover: { value: 0.3 },
    };
    this.material = new THREE.ShaderMaterial({ name: 'SkyEnv', uniforms: this.uniforms, vertexShader: THREE.ShaderChunk.cube_vert, fragmentShader: envFrag, side: THREE.BackSide, blending: THREE.NoBlending, depthTest: false, depthWrite: false });
    this.envScene = new THREE.Scene(); const box = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), this.material); box.frustumCulled = false; this.envScene.add(box);
    this.cubeCam = new THREE.CubeCamera(0.1, 10, rt);
    this.glow = new NightGlow(game, this.scene);
    // interiors: one more small cube map, a warm room gradient from the interior's own fill light, made on entry
    this.intRT = new THREE.WebGLCubeRenderTarget(32, { minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: false, type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false });
    for (let lod = 0; lod <= 2; lod++) this.intRT.texture.mipmaps.push({ width: 32 >> lod, height: 32 >> lod });
    this.intRT.texture.name = 'RoomEnv'; this.intRT.texture.isPMREMTexture = true; this.intScene = null; this.intScenes = new Set();
  }
  setEnabled(on) {
    this.enabled = on; this.scene.environment = on ? this.texture : null; this.force = true;
    for (const sc of this.intScenes) sc.environment = on ? this.intRT.texture : null; this.intScene = null;
    const O = this.game.ocean?.uniforms; if (O) { O.uEnv.value = this.texture; O.uEnvAmt.value = on ? 0.85 : 0; }
    if (!on) this.sky.hemiScale = 1;
  }
  // every rendered frame, before the scene: global material uniform, hemisphere fill, environment refresh
  frame(renderer, dt, scene) {
    const g = this.game; const outdoor = scene === this.scene;
    gfxUniform.x = outdoor ? (g.weather?.wet || 0) : 0;
    if (outdoor) this.glow.update(dt);
    if (!this.enabled) return;
    if (!outdoor) { if (scene !== this.intScene) this.renderInterior(renderer, scene); gfxUniform.y = this.intK; gfxUniform.z = 0.9; return; }
    const n = this.sky.night;
    gfxUniform.y = 0.45; gfxUniform.z = 0.85;
    this.sky.hemiScale = 0.5 + 0.35 * n;
    if (outdoor) this.step(renderer, dt, (g.quality?.fx ?? 1) >= 2 ? 0.3 : 0.6);
  }
  // a room / cave: soft gradient from its hemisphere fill (ceiling colour above, floor colour below), no sun, no clouds
  renderInterior(renderer, scene) {
    this.intScene = scene; this.intScenes.add(scene); scene.environment = this.intRT.texture;
    let hemi = null; for (const o of scene.children) if (o.isHemisphereLight) { hemi = o; break; }
    const U = this.uniforms; const k = hemi ? hemi.intensity * 0.55 : 0.4;
    U.uZenith.value.copy(hemi ? hemi.color : _v.setRGB(1, 0.9, 0.75)).multiplyScalar(k * 0.8); U.uHorizon.value.copy(U.uZenith.value).multiplyScalar(1.25);
    U.uLow.value.copy(hemi ? hemi.groundColor : _v.setRGB(0.35, 0.25, 0.18)).multiplyScalar(k * 0.7); U.uStormTint.value.setRGB(0, 0, 0);
    U.uSunVis.value = 0; U.uMoonVis.value = 0; U.uStorm.value = 0; U.uNight.value = 0; U.uCloudAmt.value = 0;
    this.intK = /^cave|temple/.test(this.game.interior?.id || '') ? 0.15 : 0.3;
    const prev = this.saveRT(renderer); this.prep(renderer); const rt = this.intRT, cams = this.cubeCam.children;
    for (let f = 0; f < 6; f++) for (let lod = 0; lod <= 2; lod++) { U.uRough.value = 1 - Math.sqrt(1 - lod / 2); const s = 32 >> lod; rt.viewport.set(0, 0, s, s); renderer.setRenderTarget(rt, f, lod); renderer.render(this.envScene, cams[f]); }
    rt.viewport.set(0, 0, 32, 32); this.restoreRT(renderer, prev);
    U.uCloudAmt.value = 1; this.face = -1; this.force = true; // the outdoor map re-snapshots the sky on the way out
  }
  // copy the sky's current state into the env uniforms (once per refresh: all six faces of one refresh match)
  snapshot(out) {
    const s = this.sky, U = this.uniforms, SU = s.uniforms;
    U.uZenith.value.copy(s.zenith); U.uHorizon.value.copy(s.horizon); U.uSunDir.value.copy(s.sunDir); U.uSunColor.value.copy(s.sunColor);
    U.uMoonDir.value.copy(s.moonDir); U.uStormTint.value.copy(SU.uStormTint.value);
    U.uSunVis.value = SU.uSunVis.value; U.uMoonVis.value = SU.uMoonVis.value; U.uStorm.value = SU.uStorm.value; U.uNight.value = s.night;
    // below the horizon: the sea (deep blue-green) and sunlit sand, lit like the scene
    const li = Math.max(0.04, s.sunI * (1 - s.night) * 0.22 + 0.05);
    U.uLow.value.setRGB(0.1, 0.2, 0.22).multiplyScalar(li).lerp(_v.copy(s.horizon).multiplyScalar(0.3), 0.35);
    if (SU.uCloudLit) { U.uCloudLit.value.copy(SU.uCloudLit.value); U.uCloudShade.value.copy(SU.uCloudShade.value); U.uCloudDrift.value.copy(SU.uCloudDrift.value); U.uCloudCover.value = SU.uCloudCover.value; }
    out[0] = s.sunDir.x; out[1] = s.sunDir.y; out[2] = s.sunDir.z; out[3] = s.zenith.r; out[4] = s.zenith.g; out[5] = s.zenith.b; out[6] = s.horizon.r; out[7] = s.horizon.g; out[8] = s.horizon.b;
    out[9] = s.sunColor.r * U.uSunVis.value; out[10] = s.sunColor.g * U.uSunVis.value; out[11] = U.uStorm.value; out[12] = U.uCloudCover.value; out[13] = U.uMoonVis.value;
    out[14] = U.uCloudDrift.value.x * 8; out[15] = U.uCloudDrift.value.y * 8; out[16] = U.uCloudLit.value.r; out[17] = U.uCloudLit.value.g;
  }
  changed() { this.snapshot(this.sigNew); let m = 0; for (let i = 0; i < 18; i++) m = Math.max(m, Math.abs(this.sigNew[i] - this.sig[i])); return m > 0.15 ? 2 : m > 0.012 ? 1 : 0; }
  renderFace(renderer, face) {
    const rt = this.rt, cams = this.cubeCam.children, U = this.uniforms;
    for (let lod = 0; lod <= MAX_LOD; lod++) {
      U.uRough.value = lodToRoughness(lod); const s = SIZE >> lod; rt.viewport.set(0, 0, s, s);
      renderer.setRenderTarget(rt, face, lod); renderer.render(this.envScene, cams[face]);
    }
    rt.viewport.set(0, 0, SIZE, SIZE);
  }
  // all six faces now (loading, quality change)
  renderAll(renderer) { this.prep(renderer); this.snapshot(this.sig); const prev = this.saveRT(renderer); for (let f = 0; f < 6; f++) this.renderFace(renderer, f); this.restoreRT(renderer, prev); this.face = -1; this.force = false; }
  prep(renderer) {
    const cc = this.cubeCam; if (cc.coordinateSystem !== renderer.coordinateSystem) { cc.coordinateSystem = renderer.coordinateSystem; cc.updateCoordinateSystem(); }
    if (!this._prepped) { cc.updateMatrixWorld(true); this._prepped = true; }
  }
  saveRT(r) { this._prev = this._prev || [null, 0, 0]; this._prev[0] = r.getRenderTarget(); this._prev[1] = r.getActiveCubeFace(); this._prev[2] = r.getActiveMipmapLevel(); return this._prev; }
  restoreRT(r, p) { r.setRenderTarget(p[0], p[1], p[2]); }
  // once per frame, before the scene is drawn: continue a refresh (one face per frame) or start one if the sky moved
  step(renderer, dt, interval = 0.5) {
    this.idle += dt;
    if (this.face < 0) {
      const c = this.force ? 1 : this.changed(); // a few dozen float compares
      if (c === 2) { this.idle = 0; this.renderAll(renderer); return; } // time skip, weather snap, teleport: all faces now
      if (!c || this.idle < interval) return;
      this.idle = 0; this.force = false; this.face = 0; this.prep(renderer); this.snapshot(this.sig);
    }
    const prev = this.saveRT(renderer); this.renderFace(renderer, this.face); this.restoreRT(renderer, prev);
    if (++this.face > 5) this.face = -1;
  }
}
