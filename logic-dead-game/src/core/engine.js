// Renderer, camera, quality levels, post-processing
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
// clamps HDR values (sky sun disk overflows half-float -> Inf) and removes NaN before bloom, otherwise bloom whites out the screen
const ClampShader = { uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}', fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c=texture2D(tDiffuse,vUv); if(c.r!=c.r||c.g!=c.g||c.b!=c.b) c.rgb=vec3(0.0); gl_FragColor=vec4(clamp(c.rgb,0.0,4.0),1.0);}' };
// filmic grade: gentle S-curve, saturation, warm highlights / cool shadows, vignette, dither (applied after tone mapping)
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, vig: { value: 0.28 }, sat: { value: 1.08 }, con: { value: 1.06 }, res: { value: new THREE.Vector2(1, 1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float vig, sat, con; uniform vec2 res; varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126,0.7152,0.0722));
      c = mix(vec3(l), c, sat);
      c = clamp((c - 0.5) * con + 0.5, 0.0, 1.0);
      c *= mix(vec3(0.97,0.99,1.03), vec3(1.03,1.0,0.96), smoothstep(0.2, 0.9, l));
      vec2 q = vUv - 0.5; c *= 1.0 - vig * smoothstep(0.25, 0.85, dot(q, q) * 2.2);
      c += (rnd(vUv * res) - 0.5) / 255.0;
      gl_FragColor = vec4(c, 1.0); }`,
};
import { G } from './ctx.js';

export const QUALITY = [
  { name: 'بسیار پایین', scale: 0.75, dpr: 1, shadow: 0, shadowSize: 0, shadowDist: 0, view: 280, detail: 100, npc: 16, traffic: 8, swarm: 150, particles: 300, clouds: 8, seg: 20, voxelR: 2, bloom: 0, fxaa: 1, msaa: 0, grade: 1, ao: 0, water: 0, trees: 0.35, chars: 60, grass: 0, props: 0.4 },
  { name: 'پایین', scale: 0.85, dpr: 1.25, shadow: 1, shadowSize: 1024, shadowDist: 40, view: 360, detail: 130, npc: 24, traffic: 12, swarm: 250, particles: 500, clouds: 12, seg: 24, voxelR: 3, bloom: 0, fxaa: 1, msaa: 0, grade: 1, ao: 0, water: 0, trees: 0.5, chars: 80, grass: 2500, props: 0.6 },
  { name: 'متوسط', scale: 1, dpr: 1.5, shadow: 1, shadowSize: 1024, shadowDist: 55, view: 460, detail: 170, npc: 34, traffic: 16, swarm: 400, particles: 800, clouds: 16, seg: 32, voxelR: 3, bloom: 1, fxaa: 1, msaa: 0, grade: 1, ao: 0, water: 0, trees: 0.65, chars: 100, grass: 5000, props: 0.8 },
  { name: 'بالا', scale: 1, dpr: 1.75, shadow: 2, shadowSize: 2048, shadowDist: 70, view: 600, detail: 210, npc: 46, traffic: 20, swarm: 600, particles: 1200, clouds: 22, seg: 40, voxelR: 4, bloom: 1, fxaa: 1, msaa: 0, grade: 1, ao: 0, water: 0, trees: 0.8, chars: 120, grass: 9000, props: 1 },
  { name: 'بسیار بالا', scale: 1, dpr: 2, shadow: 2, shadowSize: 2048, shadowDist: 85, view: 760, detail: 250, npc: 60, traffic: 26, swarm: 900, particles: 1600, clouds: 28, seg: 48, voxelR: 4, bloom: 1, fxaa: 0, msaa: 4, grade: 1, ao: 0, water: 0, trees: 0.9, chars: 140, grass: 14000, props: 1 },
  { name: 'Ultra', scale: 1, dpr: 2, shadow: 3, shadowSize: 2048, shadowDist: 100, view: 950, detail: 290, npc: 75, traffic: 30, swarm: 1200, particles: 2200, clouds: 34, seg: 56, voxelR: 5, bloom: 1, fxaa: 0, msaa: 4, grade: 1, ao: 0, water: 1, trees: 1, chars: 160, grass: 20000, props: 1 },
  { name: 'Ultra Max', scale: 1, dpr: 2, shadow: 3, shadowSize: 4096, shadowDist: 120, view: 1150, detail: 330, npc: 90, traffic: 36, swarm: 1600, particles: 2800, clouds: 40, seg: 64, voxelR: 5, bloom: 1, fxaa: 0, msaa: 4, grade: 1, ao: 0, water: 1, trees: 1.1, chars: 180, grass: 26000, props: 1 },
  { name: 'Ultra Pro', scale: 1, dpr: 2.5, shadow: 3, shadowSize: 4096, shadowDist: 140, view: 1350, detail: 380, npc: 110, traffic: 42, swarm: 2000, particles: 3400, clouds: 46, seg: 72, voxelR: 6, bloom: 1, fxaa: 0, msaa: 4, grade: 1, ao: 1, water: 1, trees: 1.2, chars: 200, grass: 32000, props: 1 },
  { name: 'Ultra Pro Max', scale: 1, dpr: 2.5, shadow: 3, shadowSize: 4096, shadowDist: 170, view: 1600, detail: 440, npc: 130, traffic: 50, swarm: 2600, particles: 4200, clouds: 54, seg: 84, voxelR: 6, bloom: 1, fxaa: 0, msaa: 4, grade: 1, ao: 1, water: 1, trees: 1.3, chars: 240, grass: 40000, props: 1 },
  { name: 'Extreme Ultimate', scale: 1, dpr: 3, shadow: 3, shadowSize: 4096, shadowDist: 220, view: 2000, detail: 520, npc: 160, traffic: 60, swarm: 3500, particles: 5200, clouds: 64, seg: 96, voxelR: 7, bloom: 1, fxaa: 0, msaa: 4, grade: 1, ao: 1, water: 1, trees: 1.45, chars: 300, grass: 52000, props: 1 },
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
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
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
    if (this.grade) this.grade.uniforms.res.value.set(w * this.pixelRatio(), h * this.pixelRatio());
  },
  buildComposer() {
    if (this.composer) { this.composer.renderTarget1?.dispose(); this.composer.renderTarget2?.dispose(); this.composer.dispose?.(); this.composer = null; }
    this.bloom = null; this.fxaa = null; this.grade = null; this.ao = null;
    const Q = G.Q, pix = this.pixelMode, off = G.S?.settings?.post === false;
    if (off && !pix) return;
    const pr = this.pixelRatio(), w = innerWidth, h = innerHeight;
    const rt = new THREE.WebGLRenderTarget(Math.max(1, w * pr), Math.max(1, h * pr), { type: THREE.HalfFloatType, samples: !pix && Q.msaa && G.renderer.capabilities.isWebGL2 ? Q.msaa : 0 });
    const c = new EffectComposer(G.renderer, rt);
    c.setPixelRatio(pr); c.setSize(w, h);
    c.addPass(new RenderPass(G.scene, G.camera));
    if (Q.ao && !pix) { try { this.ao = new GTAOPass(G.scene, G.camera, w * pr, h * pr); this.ao.blendIntensity = 0.85; this.ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 2.5, scale: 1 }); this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 }); c.addPass(this.ao); } catch (e) { console.warn('AO off', e); this.ao = null; } }
    if (Q.bloom && !pix) { c.addPass(new ShaderPass(ClampShader)); this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.3, 0.45, 2.6); c.addPass(this.bloom); }
    c.addPass(new OutputPass());
    if (Q.grade && !pix) { this.grade = new ShaderPass(GradeShader); this.grade.uniforms.res.value.set(w * pr, h * pr); c.addPass(this.grade); }
    if (Q.fxaa && !pix) { this.fxaa = new FXAAPass(); c.addPass(this.fxaa); }
    this.composer = c;
  },
  setPixelMode(on) {
    this.pixelMode = on; G.renderer.domElement.classList.toggle('pixelated', on);
    this.resize(); this.buildComposer();
  },
  setFilter(css) { G.renderer.domElement.style.filter = css || ''; },
  render() {
    const w = G.dim?.water; if (w?.userData.prerender && w.visible && w.parent && w.parent.parent) w.userData.prerender(G.renderer, G.scene, G.camera);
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
