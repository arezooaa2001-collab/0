// Renderer, post-processing (bloom, cinematic grade, vignette, AA) and graphics quality presets.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';

export const QUALITY_PRESETS = {
  veryLow: { name: 'خیلی کم', pixelRatio: 0.55, shadows: 0, bloom: false, post: false, aa: 'none', ocean: 96, density: 0.3, viewDist: 750, particles: 0.35, lights: 1, clouds: 0.4, maxDpr: 1, life: 0, fx: 0 },
  low: { name: 'کم', pixelRatio: 0.7, shadows: 0, bloom: false, post: true, aa: 'none', ocean: 128, density: 0.5, viewDist: 950, particles: 0.55, lights: 2, clouds: 0.6, maxDpr: 1.25, life: 0.5, fx: 0 },
  medium: { name: 'متوسط', pixelRatio: 0.85, shadows: 1024, bloom: true, post: true, aa: 'fxaa', ocean: 176, density: 0.75, viewDist: 1250, particles: 0.8, lights: 3, clouds: 0.8, maxDpr: 1.5, life: 1, fx: 1 },
  high: { name: 'زیاد', pixelRatio: 1.0, shadows: 2048, bloom: true, post: true, aa: 'fxaa', ocean: 224, density: 1.0, viewDist: 1600, particles: 1, lights: 4, clouds: 1, maxDpr: 1.75, life: 1.5, fx: 2 },
  veryHigh: { name: 'خیلی زیاد', pixelRatio: 1.0, shadows: 2048, bloom: true, post: true, aa: 'msaa', ocean: 272, density: 1.25, viewDist: 2000, particles: 1.2, lights: 4, clouds: 1, maxDpr: 2, life: 1.8, fx: 2 },
  ultra: { name: 'فوق‌العاده', pixelRatio: 1.0, shadows: 4096, bloom: true, post: true, aa: 'msaa', ocean: 320, density: 1.5, viewDist: 2400, particles: 1.4, lights: 4, clouds: 1, maxDpr: 2.5, life: 2.2, fx: 2 },
};
export const QUALITY_ORDER = ['veryLow', 'low', 'medium', 'high', 'veryHigh', 'ultra'];

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, uSat: { value: 1.12 }, uContrast: { value: 1.06 }, uVignette: { value: 0.32 }, uWarm: { value: 0.03 },
    uTint: { value: new THREE.Vector3(0, 0, 0) }, uUnder: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 }, uLetterbox: { value: 0 }, uAspect: { value: 1.7 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
  uniform sampler2D tDiffuse; uniform float uSat, uContrast, uVignette, uWarm, uUnder, uTime, uFlash, uLetterbox, uAspect; uniform vec3 uTint;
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
    if (uUnder > 0.0) {
      col = mix(col, col * vec3(0.35, 0.85, 0.95) + vec3(0.0, 0.06, 0.1), uUnder * 0.85);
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
    const isMobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
    this.isMobile = isMobile;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: false });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.setClearColor(0x87b9e0);
    this.qualityKey = 'medium'; this.q = QUALITY_PRESETS.medium; this.auto = true;
    this.composer = null; this.grade = null;
    this.fpsSamples = []; this.autoTimer = 0;
  }
  get maxAnisotropy() { return this.renderer.capabilities.getMaxAnisotropy(); }
  setup(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.applyQuality(this.qualityKey, true);
  }
  // key: preset key or 'auto'
  setQuality(key) {
    if (key === 'auto') { this.auto = true; this.applyQuality(this.isMobile ? 'medium' : 'high', true); }
    else { this.auto = false; this.applyQuality(key, true); }
  }
  applyQuality(key, force = false) {
    if (!force && key === this.qualityKey) return;
    this.qualityKey = key; this.q = QUALITY_PRESETS[key];
    const r = this.renderer; const q = this.q;
    const dpr = Math.min(window.devicePixelRatio || 1, q.maxDpr);
    r.setPixelRatio(dpr * q.pixelRatio);
    r.shadowMap.enabled = q.shadows > 0;
    if (this.onQuality) this.onQuality(q);
    this.buildComposer();
    this.resize();
  }
  buildComposer() {
    if (this.composer) { this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose(); this.composer = null; }
    const q = this.q; if (!q.post) { this.grade = null; return; }
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.aa === 'msaa' ? 4 : 0 });
    const comp = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.camera); comp.addPass(this.renderPass);
    if (q.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.32, 0.55, 0.88); comp.addPass(this.bloom); } else this.bloom = null;
    comp.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader); comp.addPass(this.grade);
    if (q.aa === 'fxaa') comp.addPass(new FXAAPass());
    this.composer = comp;
  }
  setScene(scene) { this.scene = scene; if (this.renderPass) this.renderPass.scene = scene; }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    if (this.camera) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); }
    if (this.grade) this.grade.uniforms.uAspect.value = w / h;
  }
  render(dt) {
    if (this.composer) { this.grade.uniforms.uTime.value += dt; this.composer.render(dt); }
    else this.renderer.render(this.scene, this.camera);
  }
  // Auto quality: only active when the player picked "auto"
  trackFps(dt) {
    if (!this.auto) return;
    this.fpsSamples.push(dt); if (this.fpsSamples.length > 90) this.fpsSamples.shift();
    this.autoTimer += dt; if (this.autoTimer < 4) return; this.autoTimer = 0;
    const avg = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length; const fps = 1 / avg;
    const QO = ['veryLow', 'low', 'medium', 'high', 'veryHigh'];
    const i = Math.max(0, QO.indexOf(this.qualityKey));
    if (fps < 26 && i > 0) this.applyQuality(QO[i - 1]);
    else if (fps > 57 && i < QO.length - 1 && i < 3) this.applyQuality(QO[i + 1]);
  }
  setGrade(p) { if (!this.grade) return; for (const k in p) if (this.grade.uniforms[k]) { const u = this.grade.uniforms[k]; if (u.value && u.value.set && Array.isArray(p[k])) u.value.set(...p[k]); else u.value = p[k]; } }
}
