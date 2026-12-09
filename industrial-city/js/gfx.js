// Graphics levels and the post-processing chain.
// low · med · high · ultra, plus 'auto' which picks a level for the device and then
// follows the measured frame rate. high and ultra render through a composer: an HDR
// multisampled scene pass, a bloom pass that only catches real light (lamps, molten
// steel, sparks, fire) and a grading pass (contrast, saturation, warm vignette).
import { THREE, G, lerp } from './core.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';

export const LEVELS = ['low', 'med', 'high', 'ultra'];
export const LEVEL_FA = { low: 'روان', med: 'متوسط', high: 'فوق‌العاده', ultra: 'فوق‌العاده‌تر', auto: 'خودکار' };
// per level: pixel-ratio cap, shadow map size and radius, particle rate, crowd size, post chain
export const QL = {
  low: { pr: 1, prMin: 0.6, shadow: 0, sr: 0, fx: 0.5, crowd: 0.75, post: 0, aniso: 4 },
  med: { pr: 1.5, prMin: 0.75, shadow: 2048, sr: 34, fx: 0.8, crowd: 1, post: 0, aniso: 8 },
  high: { pr: 2, prMin: 0.9, shadow: 3072, sr: 44, fx: 1, crowd: 1.15, post: 1, aniso: 12 },
  ultra: { pr: 2.5, prMin: 1.0, shadow: 4096, sr: 54, fx: 1.4, crowd: 1.4, post: 2, aniso: 16 },
};
export const qLevel = () => QL[G.quality] || QL.high;
export const qn = () => Math.max(0, LEVELS.indexOf(G.quality));

// a first guess from the device; the frame rate then corrects it
export function detectLevel(renderer) {
  if (typeof window !== 'undefined' && window.__forceQ) return window.__forceQ;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4;
  let gpu = '';
  try {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).toLowerCase();
  } catch (e) { /* hidden */ }
  if (/swiftshader|llvmpipe|software|softpipe/.test(gpu)) return 'low';
  if (coarse) {
    if (mem <= 3 || cores <= 4) return 'low';
    if (mem >= 6 && /apple gpu|adreno[^0-9]*(7[3-9]\d|8\d\d)|mali-g7[1-9]|mali-g[6-9]1\d|immortalis|xclipse/.test(gpu)) return 'high';
    return 'med';
  }
  if (/rtx|radeon rx|rx [5-9]\d{3}|apple m[1-9]|arc a\d|gtx 1[06-9]\d0/.test(gpu)) return 'ultra';
  if (/intel|uhd|iris|mali|adreno|powervr/.test(gpu)) return 'med';
  return 'high';
}

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uSat: { value: 1.1 }, uCon: { value: 1.05 }, uVig: { value: 0.55 }, uWarm: { value: 0.04 }, uNight: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
uniform sampler2D tDiffuse; uniform float uSat, uCon, uVig, uWarm, uNight; varying vec2 vUv;
void main(){
  vec4 c = texture2D(tDiffuse, vUv);
  float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  c.rgb = mix(vec3(l), c.rgb, uSat);
  // contrast around mid grey in log-ish space keeps highlights for the tone mapper
  c.rgb = max(vec3(0.0), (c.rgb - 0.18) * uCon + 0.18);
  // warm highlights by day, cool shadows by night
  c.rgb *= mix(vec3(1.0 + uWarm, 1.0, 1.0 - uWarm), vec3(0.94, 0.98, 1.08), uNight * smoothstep(0.6, 0.0, l));
  vec2 d = vUv - 0.5; d.x *= 1.25;
  c.rgb *= 1.0 - uVig * dot(d, d);
  gl_FragColor = c;
}`,
};

export class Gfx {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.composer = null; this.post = 0;
  }
  build(post) {
    this.dispose();
    const r = this.renderer;
    // an HDR target needs float colour buffers; without them the plain renderer is used
    if (post && !(r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float'))) post = 0;
    this.post = post;
    if (!post) return;
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const samples = Math.min(post === 2 ? 8 : 4, r.capabilities.maxSamples || 4);
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples });
    const c = this.composer = new EffectComposer(r, rt);
    c.setPixelRatio(r.getPixelRatio()); c.setSize(innerWidth, innerHeight);
    c.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, post === 2 ? 0.55 : 0.4, 1.9);
    c.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    c.addPass(this.grade);
    c.addPass(new OutputPass());
  }
  dispose() {
    if (!this.composer) return;
    for (const p of this.composer.passes) if (p.dispose) p.dispose();
    this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose();
    this.composer = null; this.bloom = null; this.grade = null; this.bokeh = null;
  }
  // depth of field for photo mode: a bokeh pass right after the scene render, made on first use
  setDof(o) {
    if (!this.composer) return;
    if (!o) { if (this.bokeh) this.bokeh.enabled = false; return; }
    if (!this.bokeh) {
      this.bokeh = new BokehPass(this.scene, this.camera, { focus: 10, aperture: 0.0004, maxblur: 0.012 });
      this.composer.insertPass(this.bokeh, 1);
    }
    const u = this.bokeh.uniforms;
    this.bokeh.enabled = true; u.focus.value = o.focus; u.aperture.value = o.aperture; u.maxblur.value = 0.013;
  }
  resize() { if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(innerWidth, innerHeight); } }
  render(dt, wet = 0) {
    if (!this.composer) { this.renderer.render(this.scene, this.camera); return; }
    // bloom only takes what is brighter than a sunlit white wall: lamps at night, hot metal, sparks
    const n = G.night || 0, ultra = this.post === 2;
    this.bloom.threshold = lerp(1.85, 0.72, n) - wet * 0.25;
    this.bloom.strength = lerp(ultra ? 0.42 : 0.32, ultra ? 0.8 : 0.65, n);
    const u = this.grade.uniforms;
    u.uNight.value = n; u.uSat.value = lerp(1.12, 1.0, n) - wet * 0.12; u.uCon.value = ultra ? 1.07 : 1.04;
    u.uVig.value = (ultra ? 0.62 : 0.45) + n * 0.2; u.uWarm.value = 0.035 * (1 - n) * (1 - wet);
    this.composer.render(dt);
  }
}
