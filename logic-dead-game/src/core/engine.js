// Renderer, camera, quality levels, post-processing
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
// clamps HDR values (sky sun disk overflows half-float -> Inf) and removes NaN before bloom, otherwise bloom whites out the screen
const ClampShader = { uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}', fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c=texture2D(tDiffuse,vUv); if(c.r!=c.r||c.g!=c.g||c.b!=c.b) c.rgb=vec3(0.0); gl_FragColor=vec4(clamp(c.rgb,0.0,4.0),1.0);}' };
import { G } from './ctx.js';

export const QUALITY = [
  { name: 'بسیار پایین', scale: 0.5, dpr: 1, shadow: 0, shadowSize: 0, shadowDist: 0, view: 260, detail: 90, npc: 14, traffic: 6, swarm: 150, particles: 300, clouds: 6, seg: 16, voxelR: 2, bloom: 0, fxaa: 0, water: 0, trees: 0.25, chars: 60 },
  { name: 'پایین', scale: 0.65, dpr: 1, shadow: 0, shadowSize: 0, shadowDist: 0, view: 340, detail: 120, npc: 22, traffic: 10, swarm: 250, particles: 500, clouds: 10, seg: 20, voxelR: 3, bloom: 0, fxaa: 0, water: 0, trees: 0.4, chars: 80 },
  { name: 'متوسط', scale: 0.8, dpr: 1.25, shadow: 1, shadowSize: 512, shadowDist: 40, view: 450, detail: 160, npc: 32, traffic: 14, swarm: 400, particles: 800, clouds: 14, seg: 28, voxelR: 3, bloom: 0, fxaa: 0, water: 0, trees: 0.55, chars: 100 },
  { name: 'بالا', scale: 0.9, dpr: 1.5, shadow: 1, shadowSize: 1024, shadowDist: 60, view: 600, detail: 200, npc: 45, traffic: 18, swarm: 600, particles: 1200, clouds: 20, seg: 36, voxelR: 4, bloom: 0, fxaa: 0, water: 0, trees: 0.7, chars: 120 },
  { name: 'بسیار بالا', scale: 1, dpr: 1.5, shadow: 2, shadowSize: 1024, shadowDist: 80, view: 750, detail: 240, npc: 60, traffic: 24, swarm: 900, particles: 1600, clouds: 26, seg: 44, voxelR: 4, bloom: 1, fxaa: 0, water: 0, trees: 0.8, chars: 140 },
  { name: 'Ultra', scale: 1, dpr: 1.75, shadow: 2, shadowSize: 2048, shadowDist: 100, view: 950, detail: 280, npc: 75, traffic: 30, swarm: 1200, particles: 2200, clouds: 32, seg: 52, voxelR: 5, bloom: 1, fxaa: 0, water: 1, trees: 0.9, chars: 160 },
  { name: 'Ultra Max', scale: 1, dpr: 2, shadow: 2, shadowSize: 2048, shadowDist: 120, view: 1150, detail: 320, npc: 90, traffic: 36, swarm: 1600, particles: 2800, clouds: 38, seg: 60, voxelR: 5, bloom: 1, fxaa: 1, water: 1, trees: 1, chars: 180 },
  { name: 'Ultra Pro', scale: 1, dpr: 2, shadow: 3, shadowSize: 2048, shadowDist: 140, view: 1350, detail: 380, npc: 110, traffic: 42, swarm: 2000, particles: 3400, clouds: 44, seg: 68, voxelR: 6, bloom: 1, fxaa: 1, water: 1, trees: 1.1, chars: 200 },
  { name: 'Ultra Pro Max', scale: 1, dpr: 2.5, shadow: 3, shadowSize: 4096, shadowDist: 170, view: 1600, detail: 440, npc: 130, traffic: 50, swarm: 2600, particles: 4200, clouds: 52, seg: 80, voxelR: 6, bloom: 1, fxaa: 1, water: 1, trees: 1.25, chars: 240 },
  { name: 'Extreme Ultimate', scale: 1, dpr: 3, shadow: 3, shadowSize: 4096, shadowDist: 220, view: 2000, detail: 520, npc: 160, traffic: 60, swarm: 3500, particles: 5200, clouds: 64, seg: 96, voxelR: 7, bloom: 1, fxaa: 1, water: 1, trees: 1.4, chars: 300 },
];

const PixelShader = {
  uniforms: { tDiffuse: { value: null }, res: { value: new THREE.Vector2(1, 1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c=texture2D(tDiffuse,vUv); gl_FragColor=vec4(floor(c.rgb*6.0+0.5)/6.0,c.a);}',
};

export const Engine = {
  init() {
    const canvas = document.getElementById('game');
    let r;
    try { r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }); }
    catch (e) { document.getElementById('fatal').style.display = 'flex'; throw e; }
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    G.renderer = r;
    G.scene = new THREE.Scene();
    G.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 3000);
    G.scene.add(G.camera);
    G.scene.fog = new THREE.Fog(0xbfd8ff, 200, 800);
    addEventListener('resize', () => this.resize());
    this.fpsHist = []; this.autoTimer = 0; this.pixelMode = false;
    this.composer = null;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); G.ui?.toast('گرافیک موقتاً قطع شد؛ در حال بازیابی...'); });
  },
  applyQuality(level, silent) {
    level = Math.max(0, Math.min(QUALITY.length - 1, level | 0));
    const prev = G.Q; G.Q = { ...QUALITY[level], level }; G.S.settings.quality = level;
    const r = G.renderer;
    const shadowOn = G.Q.shadow > 0;
    if (r.shadowMap.enabled !== shadowOn) { r.shadowMap.enabled = shadowOn; G.scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.needsUpdate = true); }); }
    r.shadowMap.type = G.Q.shadow >= 2 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.resize();
    this.buildComposer();
    if (G.sky) G.sky.applyQuality();
    if (G.dim && prev && (prev.view !== G.Q.view || prev.seg !== G.Q.seg)) G.dim.onQuality?.();
    G.crowd?.applyQuality?.(); G.particles?.applyQuality?.();
    if (!silent) G.ui?.toast('کیفیت گرافیک: ' + G.Q.name);
  },
  pixelRatio() {
    if (this.pixelMode) return 0.18;
    return Math.min(devicePixelRatio || 1, G.Q.dpr) * G.Q.scale * (G.S.settings.renderScale || 1);
  },
  resize() {
    const r = G.renderer, w = innerWidth, h = innerHeight;
    r.setPixelRatio(this.pixelRatio()); r.setSize(w, h, false);
    G.camera.aspect = w / h; G.camera.updateProjectionMatrix();
    if (this.composer) { this.composer.setPixelRatio(this.pixelRatio()); this.composer.setSize(w, h); }
    if (this.fxaa) this.fxaa.setSize?.(w * this.pixelRatio(), h * this.pixelRatio());
  },
  buildComposer() {
    if (this.composer) { this.composer.dispose?.(); this.composer = null; }
    this.bloom = null; this.fxaa = null;
    const Q = G.Q;
    if (!(Q.bloom || Q.fxaa || this.pixelMode)) return;
    const c = new EffectComposer(G.renderer);
    c.setPixelRatio(this.pixelRatio()); c.setSize(innerWidth, innerHeight);
    c.addPass(new RenderPass(G.scene, G.camera));
    if (Q.bloom && !this.pixelMode) { c.addPass(new ShaderPass(ClampShader)); this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.28, 0.4, 2.0); c.addPass(this.bloom); }
    c.addPass(new OutputPass());
    if (Q.fxaa && !this.pixelMode) { this.fxaa = new FXAAPass(); c.addPass(this.fxaa); }
    this.composer = c;
  },
  setPixelMode(on) {
    this.pixelMode = on; G.renderer.domElement.classList.toggle('pixelated', on);
    this.resize(); this.buildComposer();
  },
  setFilter(css) { G.renderer.domElement.style.filter = css || ''; },
  render() {
    if (this.composer) this.composer.render(); else G.renderer.render(G.scene, G.camera);
  },
  trackFps(dt) {
    this.fpsHist.push(dt); if (this.fpsHist.length > 60) this.fpsHist.shift();
    const avg = this.fpsHist.reduce((a, b) => a + b, 0) / this.fpsHist.length; this.fps = 1 / avg;
    if (!G.S.settings.autoQuality) return;
    this.autoTimer += dt;
    if (this.autoTimer > 4 && this.fpsHist.length >= 60) {
      const lv = G.Q.level;
      if (this.fps < 26 && lv > 0) { this.applyQuality(lv - 1, true); G.ui?.toast('تنظیم خودکار: کیفیت ' + G.Q.name); this.autoTimer = 0; this.fpsHist.length = 0; }
      else if (this.fps > 57 && this.autoTimer > 12 && lv < (G.S.settings.autoMax ?? 6)) { this.applyQuality(lv + 1, true); this.autoTimer = 0; this.fpsHist.length = 0; }
    }
  },
};
