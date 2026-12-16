// Renderer, post-processing (bloom, cinematic grade, vignette, AA) and graphics quality presets.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const QUALITY_PRESETS = {
  veryLow: { name: 'خیلی کم', pixelRatio: 0.55, shadows: 0, bloom: false, post: false, aa: 'none', ocean: 96, density: 0.3, viewDist: 750, particles: 0.35, lights: 1, clouds: 0.4, maxDpr: 1, life: 0, fx: 0, env: 0 },
  low: { name: 'کم', pixelRatio: 0.7, shadows: 0, bloom: false, post: true, aa: 'none', ocean: 128, density: 0.5, viewDist: 950, particles: 0.55, lights: 2, clouds: 0.6, maxDpr: 1.25, life: 0.5, fx: 0, env: 0 },
  medium: { name: 'متوسط', pixelRatio: 0.85, shadows: 1024, bloom: true, post: true, aa: 'fxaa', ocean: 176, density: 0.75, viewDist: 1250, particles: 0.8, lights: 3, clouds: 0.8, maxDpr: 1.5, life: 1, fx: 1, env: 1 },
  high: { name: 'زیاد', pixelRatio: 1.0, shadows: 2048, bloom: true, post: true, aa: 'fxaa', ocean: 224, density: 1.0, viewDist: 1600, particles: 1, lights: 4, clouds: 1, maxDpr: 1.75, life: 1.5, fx: 2, env: 1 },
  veryHigh: { name: 'خیلی زیاد', pixelRatio: 1.0, shadows: 2048, bloom: true, post: true, aa: 'msaa', ocean: 272, density: 1.25, viewDist: 2000, particles: 1.2, lights: 4, clouds: 1, maxDpr: 2, life: 1.8, fx: 2, env: 1 },
  ultra: { name: 'فوق‌العاده', pixelRatio: 1.0, shadows: 4096, bloom: true, post: true, aa: 'msaa', ocean: 320, density: 1.5, viewDist: 2400, particles: 1.4, lights: 4, clouds: 1, maxDpr: 2.5, life: 2.2, fx: 2, env: 1 },
};
// env: sky environment lighting & reflections (fx/envlight.js); like shadows and post it is part of the shader pipeline,
// so only a quality picked by hand turns it on or off (auto steps keep it)
export const QUALITY_ORDER = ['veryLow', 'low', 'medium', 'high', 'veryHigh', 'ultra'];

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, uSat: { value: 1.12 }, uContrast: { value: 1.06 }, uVignette: { value: 0.32 }, uWarm: { value: 0.03 },
    uTint: { value: new THREE.Vector3(0, 0, 0) }, uUnder: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 }, uLetterbox: { value: 0 }, uAspect: { value: 1.7 },
    uSun: { value: new THREE.Vector3(0.5, 0.5, 0) }, uSunCol: { value: new THREE.Color(1, 0.9, 0.7) }, uRays: { value: 0 }, // sun glare / flare / low-sun rays (Renderer.setSun)
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
  uniform sampler2D tDiffuse; uniform float uSat, uContrast, uVignette, uWarm, uUnder, uTime, uFlash, uLetterbox, uAspect; uniform vec3 uTint;
  uniform vec3 uSun, uSunCol; uniform float uRays;
  varying vec2 vUv;
  void main(){
    vec2 uv = vUv;
    if (uUnder > 0.0) uv += vec2(sin(uv.y * 30.0 + uTime * 2.0), cos(uv.x * 25.0 + uTime * 1.7)) * 0.0025 * uUnder;
    vec4 c = texture2D(tDiffuse, uv);
    vec3 col = c.rgb;
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(l), col, uSat);
    col = (col - 0.5) * uContrast + 0.5;
    // split toning: warm highlights, cool shadows
    col += vec3(uWarm, uWarm * 0.4, -uWarm * 0.6) * smoothstep(0.4, 1.0, l);
    col += vec3(-0.01, 0.0, 0.025) * (1.0 - smoothstep(0.0, 0.4, l));
    col += uTint;
    if (uSun.z > 0.002) {
      // sun glare: only when the sun itself is visible (its pixel is still bright, i.e. not behind an island or a sail)
      vec3 sp = texture2D(tDiffuse, uSun.xy).rgb; float k = uSun.z * smoothstep(0.72, 0.94, dot(sp, vec3(0.3333)));
      vec2 sv = (vUv - uSun.xy) * vec2(uAspect, 1.0); float r = length(sv);
      col += uSunCol * (exp(-r * 7.0) * 0.13 + exp(-r * 22.0) * 0.2 + exp(-abs(sv.y) * 150.0) * exp(-abs(sv.x) * 2.5) * 0.08) * k;
      // a few soft coloured ghosts on the line through the screen centre
      vec2 ax = vec2(0.5) - uSun.xy;
      for (int i = 0; i < 3; i++) { float fi = float(i); float gr = length((vUv - uSun.xy - ax * (0.7 + fi * 0.55)) * vec2(uAspect, 1.0)); float sz = 0.03 + fi * 0.035;
        col += mix(vec3(1.0, 0.62, 0.3), vec3(0.35, 0.75, 1.0), fi * 0.5) * (smoothstep(sz, sz * 0.55, gr) * 0.05 + smoothstep(sz * 1.1, sz, gr) * 0.025) * k; }
      // low sun (high+): light shafts, a short march toward the sun through bright sky pixels
      if (uRays > 0.002) {
        float acc = 0.0; for (int i = 0; i < 6; i++) { vec2 q = mix(vUv, uSun.xy, (float(i) + 0.5) / 6.0 * 0.9); acc += smoothstep(0.62, 0.92, dot(texture2D(tDiffuse, q).rgb, vec3(0.3333))); }
        col += uSunCol * (acc / 6.0) * exp(-r * 1.8) * 0.22 * uRays * k;
      }
    }
    if (uUnder > 0.0) {
      col = mix(col, col * vec3(0.32, 0.82, 0.93) + vec3(0.0, 0.05, 0.09), uUnder * 0.85);
      // light shafts slanting down from the surface (drifting slowly), and the water getting darker with depth / distance
      float sx = vUv.x * uAspect + vUv.y * 0.32;
      float sh = sin(sx * 7.0 + uTime * 0.3) * 0.5 + sin(sx * 17.0 - uTime * 0.55) * 0.3 + sin(sx * 31.0 + uTime * 0.8) * 0.2;
      sh = smoothstep(0.25, 0.95, sh) * smoothstep(0.1, 1.0, vUv.y);
      col += vec3(0.3, 0.7, 0.75) * sh * 0.2 * uUnder;
      col *= 1.0 - (1.0 - vUv.y) * 0.38 * uUnder;
    }
    vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0) / uAspect * 1.6;
    float vig = smoothstep(0.5, 1.35, length(d));
    col *= 1.0 - vig * uVignette;
    col += vec3(1.0) * uFlash;
    if (uLetterbox > 0.0) { float b = uLetterbox * 0.11; if (vUv.y < b || vUv.y > 1.0 - b) col = vec3(0.0); }
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
  }`,
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const isMobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || !!window.AndroidBridge;
    this.isMobile = isMobile;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: false });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.setClearColor(0x87b9e0);
    this.qualityKey = 'medium'; this.q = QUALITY_PRESETS.medium; this.auto = true; this.selKey = null;
    this.composer = null; this.grade = null;
    // frame-time tracking for dynamic resolution / auto quality
    this.ft = []; this.evalT = 0; this.target = 60; this.measuredFps = 60;
    this.dynRes = true; this.dynScale = 1; this.minScale = isMobile ? 0.55 : 0.6;
    this.holdT = 0; this.holdLen = 20; this.upHold = 0; this.upHoldLen = 8; this.pending = null;
    this.slowT = 0; this.autoDowns = 0;
  }
  get maxAnisotropy() { return this.renderer.capabilities.getMaxAnisotropy(); }
  setup(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.applyQuality(this.qualityKey, true);
  }
  // key: preset key or 'auto'. Picking a preset by hand is the only thing that may rebuild shaders (shadows on/off, post on/off).
  setQuality(key) {
    if (key === this.selKey) return; this.selKey = key;
    this.dynScale = 1; this.pending = null; this.slowT = 0; this.autoDowns = 0; this.ft.length = 0;
    if (key === 'auto') { this.auto = true; this.applyQuality(this.isMobile ? 'medium' : 'high', true); }
    else { this.auto = false; this.applyQuality(QUALITY_PRESETS[key] ? key : 'medium', true); }
  }
  setDynamicResolution(on) { this.dynRes = !!on; if (!on && this.dynScale !== 1) { this.dynScale = 1; this.applyPixelRatio(); } }
  setTargetFps(fps) { this.target = fps || 60; this.ft.length = 0; }
  basePixelRatio() { return Math.min(window.devicePixelRatio || 1, this.q.maxDpr) * this.q.pixelRatio; }
  applyPixelRatio() {
    const pr = Math.max(0.3, this.basePixelRatio() * this.dynScale);
    if (Math.abs(this.renderer.getPixelRatio() - pr) < 1e-3) return;
    this.renderer.setPixelRatio(pr); this.resize();
  }
  // keepPipeline: an automatic step down that changes only cheap knobs (resolution, view distance, shadow-map size,
  // bloom, AA, ocean grid) and never shadows on/off or post on/off, which would recompile every material.
  applyQuality(key, force = false, keepPipeline = false) {
    if (!force && key === this.qualityKey) return;
    const cur = this.q; let q = QUALITY_PRESETS[key];
    if (keepPipeline) { q = { ...q, shadows: cur.shadows > 0 ? Math.max(512, Math.min(cur.shadows, q.shadows || 512)) : 0, post: cur.post, env: cur.env }; if (!q.post) q.bloom = false; }
    this.qualityKey = key; this.q = q;
    const r = this.renderer;
    r.setPixelRatio(Math.max(0.3, this.basePixelRatio() * this.dynScale));
    if (!keepPipeline) { r.shadowMap.enabled = q.shadows > 0; this.env?.setEnabled(!!q.env); }
    if (this.onQuality) this.onQuality(q);
    this.buildComposer();
    this.resize();
  }
  buildComposer() {
    if (this.composer) { this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose(); for (const p of this.composer.passes) p.dispose?.(); this.composer = null; }
    const q = this.q; if (!q.post) { this.grade = null; return; }
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.aa === 'msaa' ? 4 : 0 });
    const comp = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.camera); comp.addPass(this.renderPass);
    if (q.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.32, 0.55, 0.88); comp.addPass(this.bloom); } else this.bloom = null;
    comp.addPass(new OutputPass());
    const prev = this.grade; this.grade = new ShaderPass(GradeShader); comp.addPass(this.grade);
    if (prev) for (const k in prev.uniforms) if (k !== 'tDiffuse' && this.grade.uniforms[k]) { const v = prev.uniforms[k].value; if (v && v.clone) this.grade.uniforms[k].value.copy(v); else this.grade.uniforms[k].value = v; }
    if (q.aa === 'fxaa') comp.addPass(new FXAAPass());
    this.composer = comp;
  }
  setScene(scene) { this.scene = scene; if (this.renderPass) this.renderPass.scene = scene; }
  // sky environment lighting (EnvLight): on/off follows the preset's env flag
  attachEnv(env) { this.env = env; env.setEnabled(!!this.q.env); env.renderAll(this.renderer); }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    if (this.camera) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); }
    if (this.grade) this.grade.uniforms.uAspect.value = w / h;
  }
  render(dt) {
    this.env?.frame(this.renderer, dt, this.scene);
    if (this.composer) { this.grade.uniforms.uTime.value += dt; this.composer.render(dt); }
    else this.renderer.render(this.scene, this.camera);
  }
  // Called once per frame with the real (unclamped) frame time.
  // 1) dynamic resolution: the render scale follows the frame rate in small steps (cheap, no shader work);
  //    if lowering it does not help (CPU- or vsync-bound) it is undone and left alone for a while.
  // 2) auto quality (only in "auto"): steps a preset down rarely, only when the scale is already at its floor,
  //    and never toggles shadows/post-processing, so there are no recompiles and no back-and-forth.
  trackFps(raw) {
    if (!(raw > 0)) return;
    if (raw > 0.25) { this.ft.length = 0; this.evalT = 0; return; } // a hitch or a tab switch says nothing about steady speed
    const ft = this.ft; ft.push(raw); if (ft.length > 120) ft.shift();
    this.evalT += raw; this.holdT = Math.max(0, this.holdT - raw); this.upHold = Math.max(0, this.upHold - raw);
    if (this.evalT < 1.5 || ft.length < 24) return; this.evalT = 0;
    const s = ft.slice().sort((a, b) => a - b); const fps = 1 / s[Math.floor(s.length * 0.6)];
    this.measuredFps = fps;
    const T = this.target, lo = T * 0.76, hi = T * 0.93;
    if (this.dynRes) {
      const pend = this.pending; this.pending = null;
      if (pend && pend.down && fps < pend.fps * 1.05) {
        // smaller picture did not make it faster: put it back and stop trying for a while (longer each time)
        this.dynScale = pend.from; this.applyPixelRatio(); this.holdT = this.holdLen; this.holdLen = Math.min(240, this.holdLen * 2); ft.length = 0; return;
      }
      let k = this.dynScale;
      if (fps < lo && this.holdT <= 0) { k -= fps < T * 0.55 ? 0.1 : 0.05; this.upHold = this.upHoldLen; this.upHoldLen = Math.min(60, this.upHoldLen * 1.5); }
      else if (fps > hi && this.upHold <= 0) k += 0.05;
      k = Math.round(clamp(k, this.minScale, 1) * 20) / 20;
      if (k !== this.dynScale) { this.pending = { from: this.dynScale, fps, down: k < this.dynScale }; this.dynScale = k; this.applyPixelRatio(); ft.length = 0; }
    }
    if (this.auto) {
      const atFloor = !this.dynRes || this.dynScale <= this.minScale + 1e-3 || this.holdT > 0;
      if (fps < T * 0.45 && atFloor) this.slowT += 1.5; else this.slowT = Math.max(0, this.slowT - 3);
      const i = QUALITY_ORDER.indexOf(this.qualityKey);
      if (this.slowT >= 9 && this.autoDowns < 3 && i > 0) {
        this.slowT = 0; this.autoDowns++; this.dynScale = Math.round(Math.min(1, this.dynScale + 0.15) * 20) / 20; this.pending = null;
        this.applyQuality(QUALITY_ORDER[i - 1], false, true); ft.length = 0;
      }
    }
  }
  setGrade(p) { if (!this.grade) return; for (const k in p) if (this.grade.uniforms[k]) { const u = this.grade.uniforms[k]; if (u.value && u.value.set && Array.isArray(p[k])) u.value.set(...p[k]); else u.value = p[k]; } }
  // sun glare, lens ghosts and (fx >= 2) low-sun shafts in the grade pass: uniforms only, no extra pass
  setSun(sky, camera) {
    const U = this.grade?.uniforms; if (!U?.uSun) return;
    this.timeGrade(U, sky);
    if (!sky || !camera) { U.uSun.value.z = 0; return; }
    const d = sky.sunDir; camera.getWorldDirection(_sunV); const facing = _sunV.dot(d);
    const vis = (sky.uniforms.uSunVis.value || 0) * (1 - sky.night) * (1 - clamp01(sky.uniforms.uStorm.value * 1.4));
    if (facing < 0.2 || vis < 0.01) { U.uSun.value.z = 0; return; }
    _sunV.copy(camera.position).addScaledVector(d, 1000).project(camera);
    const x = _sunV.x * 0.5 + 0.5, y = _sunV.y * 0.5 + 0.5; const off = Math.max(0, Math.abs(x - 0.5) - 0.5, Math.abs(y - 0.5) - 0.5);
    U.uSun.value.set(x, y, vis * Math.max(0, 1 - off * 6) * 0.9);
    U.uSunCol.value.copy(sky.sunColor).lerp(_white, 0.35);
    U.uRays.value = (this.q.fx ?? 0) >= 2 ? clamp01(1 - (d.y - 0.05) / 0.3) : 0;
  }
}
// colour grade that follows the light: golden hour warmer and richer, night a little cooler and softer (moonlight),
// storms greyer and harder; interiors / underwater use the neutral grade. Uniforms only.
Renderer.prototype.timeGrade = function (U, sky) {
  let sat = 1.12, con = 1.06, warm = 0.03, tr = 0, tg = 0, tb = 0;
  if (sky) {
    const n = sky.night, st = clamp01(sky.uniforms.uStorm.value * 1.2), e = sky.sunDir.y;
    const gold = clamp01(1 - Math.abs(e - 0.08) / 0.22) * (1 - n) * (1 - st);
    sat += gold * 0.08 - n * 0.14 - st * 0.18; con += gold * 0.03 - n * 0.03 + st * 0.04; warm += gold * 0.045 - n * 0.015;
    tr = -0.006 * n; tg = -0.002 * n; tb = 0.014 * n + st * 0.006;
  }
  U.uSat.value = sat; U.uContrast.value = con; U.uWarm.value = warm; U.uTint.value.set(tr, tg, tb);
};
const _sunV = new THREE.Vector3(); const _white = new THREE.Color(1, 1, 1);
const clamp01 = (v) => Math.min(1, Math.max(0, v));
