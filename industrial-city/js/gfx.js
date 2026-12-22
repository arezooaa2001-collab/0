// Graphics levels and the picture's last steps.
// low · med · high · ultra, plus 'auto' which picks a level for the device and then
// follows the measured frame rate. low and med draw straight to the screen. high and ultra
// draw the scene into a multisampled HDR picture with its depth, and build on that:
//   ambient occlusion from the depth · reflections on wet ground, water and polished floors ·
//   shafts of sunlight · bloom · depth of field for the photo mode · lens, speed and film
import { THREE, G, lerp, clamp, damp } from './core.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export const LEVELS = ['low', 'med', 'high', 'ultra'];
export const LEVEL_FA = { low: 'روان', med: 'متوسط', high: 'فوق‌العاده', ultra: 'فوق‌العاده‌تر', auto: 'خودکار' };
// per level: pixel-ratio cap, shadow map size and radius, particle rate, crowd size, post chain, grass radius and density
export const QL = {
  low: { pr: 1, prMin: 0.6, shadow: 0, sr: 0, fx: 0.5, crowd: 0.75, post: 0, aniso: 4, grass: 0, gd: 0 },
  med: { pr: 1.5, prMin: 0.75, shadow: 2048, sr: 34, fx: 0.8, crowd: 1, post: 0, aniso: 8, grass: 20, gd: 0.8 },
  high: { pr: 2, prMin: 0.9, shadow: 3072, sr: 44, fx: 1, crowd: 1.15, post: 1, aniso: 12, grass: 30, gd: 1.7 },
  ultra: { pr: 2.5, prMin: 1.0, shadow: 4096, sr: 54, fx: 1.4, crowd: 1.4, post: 2, aniso: 16, grass: 42, gd: 2.4 },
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

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// view-space position from the depth picture
const DEPTH = `
uniform sampler2D tDepth; uniform vec2 uNF; uniform vec2 uTan; uniform vec2 uPx;
float zAt(vec2 uv){ float d = texture2D(tDepth, uv).x; return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
vec3 posAt(vec2 uv, float z){ return vec3((uv * 2.0 - 1.0) * uTan * z, -z); }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

const mk = (fs, uniforms, defines, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: VS, fragmentShader: fs, uniforms, defines: defines || {}, depthTest: false, depthWrite: false }, extra));

// ambient occlusion: how much of the room around a point is filled by what the camera sees
const AO_FS = DEPTH + `
varying vec2 vUv; uniform float uR, uF;
void main(){
  float z = zAt(vUv);
  if (z > 140.0) { gl_FragColor = vec4(1.0); return; }
  vec3 p = posAt(vUv, z);
  // the normal from the nearer neighbour on each side, so edges stay clean
  float zl = zAt(vUv - vec2(uPx.x, 0.0)), zr = zAt(vUv + vec2(uPx.x, 0.0)), zd = zAt(vUv - vec2(0.0, uPx.y)), zu = zAt(vUv + vec2(0.0, uPx.y));
  vec3 dx = abs(zl - z) < abs(zr - z) ? p - posAt(vUv - vec2(uPx.x, 0.0), zl) : posAt(vUv + vec2(uPx.x, 0.0), zr) - p;
  vec3 dy = abs(zd - z) < abs(zu - z) ? p - posAt(vUv - vec2(0.0, uPx.y), zd) : posAt(vUv + vec2(0.0, uPx.y), zu) - p;
  vec3 n = normalize(cross(dx, dy));
  float a0 = ign(gl_FragCoord.xy) * 6.2831853, occ = 0.0, occ2 = 0.0;
  // two sizes at once: crevices, and the soft shade of large neighbours
  float r = uR * (0.6 + z * 0.035), rs = min(r / (z * uTan.y) * 0.5, 0.22);
  for (int i = 0; i < NS; i++) {
    float k = (float(i) + 0.5) / float(NS), a = a0 + float(i) * 2.399963;
    vec2 uv = vUv + vec2(cos(a), sin(a) ) * vec2(uTan.y / uTan.x, 1.0) * rs * (k * k * 0.9 + 0.1 * k + 0.012);
    vec3 v = posAt(uv, zAt(uv)) - p;
    float vv = dot(v, v), vn = dot(v, n) - 0.012 * z * 0.12 - 0.008;
    float f = max(0.0, 1.0 - vv / (r * r));
    occ += f * f * max(0.0, vn) / (sqrt(vv) + 0.02);
  }
  float ao = 1.0 - clamp(occ * 2.6 / float(NS), 0.0, 1.0);
  gl_FragColor = vec4(mix(ao, 1.0, smoothstep(70.0, 140.0, z)), 0.0, 0.0, 1.0);
}`;
const AOB_FS = DEPTH + `
varying vec2 vUv; uniform sampler2D t; uniform vec2 dir;
void main(){
  float z = zAt(vUv), s = texture2D(t, vUv).r * 1.4, w = 1.4;
  for (int i = -3; i <= 3; i++) { if (i == 0) continue; vec2 u = vUv + dir * float(i); float k = max(0.0, 1.0 - abs(zAt(u) - z) / (0.06 + z * 0.02)) * (1.0 - abs(float(i)) * 0.18); s += texture2D(t, u).r * k; w += k; }
  gl_FragColor = vec4(s / w, 0.0, 0.0, 1.0);
}`;

// reflections in level surfaces (puddles, water, polished floors): the scene writes how strongly
// a pixel reflects into its alpha, over 1; the ray is walked through the depth picture
const SSR_FS = DEPTH + `
varying vec2 vUv; uniform sampler2D tScene; uniform vec3 uUp; uniform mat4 uInvV; uniform float uTime, uRough;
void main(){
  float k = clamp(texture2D(tScene, vUv).a - 1.0, 0.0, 1.0);
  if (k < 0.02) { gl_FragColor = vec4(0.0); return; }
  float z = zAt(vUv); vec3 p = posAt(vUv, z), v = normalize(p);
  vec3 w = (uInvV * vec4(p, 1.0)).xyz;
  // small waves tilt the mirror; far off they average out
  float fade = 1.0 / (1.0 + z * 0.07);
  vec2 wv = vec2(sin(w.x * 5.1 + uTime * 1.7) + sin(w.z * 7.3 - uTime * 1.3 + w.x), cos(w.z * 6.1 + uTime * 1.5) + sin(w.x * 8.7 + uTime)) * 0.006 * uRough * fade;
  vec3 n = normalize(uUp + (transpose(mat3(uInvV)) * vec3(wv.x, 0.0, wv.y)));
  vec3 r = reflect(v, n);
  float j = ign(gl_FragCoord.xy), s = 0.12 + z * 0.012, st = s; vec3 hit = vec3(0.0); float got = 0.0; vec3 q = p + n * 0.01 * z * 0.2, prev = q;
  q += r * s * j;
  for (int i = 0; i < NR; i++) {
    prev = q; q += r * st; st *= 1.16;
    if (q.z > -uNF.x) break;
    vec2 uv = q.xy / (-q.z * uTan) * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0 || uv.y < 0.0) break;
    float d = -q.z - zAt(uv);
    if (d > 0.0 && d < st * 1.9 + 0.25) {
      vec3 a = prev, b = q;
      for (int m = 0; m < 5; m++) { vec3 c = (a + b) * 0.5; vec2 cu = c.xy / (-c.z * uTan) * 0.5 + 0.5; if (-c.z - zAt(cu) > 0.0) b = c; else a = c; }
      hit = b; got = 1.0; break;
    }
  }
  float f = 0.0; vec3 col = vec3(0.0);
  if (got > 0.5) {
    vec2 uv = hit.xy / (-hit.z * uTan) * 0.5 + 0.5; vec2 e = smoothstep(vec2(0.0), vec2(0.08), uv) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - uv);
    col = min(texture2D(tScene, uv).rgb, vec3(12.0)); f = e.x * e.y;
  }
  gl_FragColor = vec4(col * f, f) * k;
}`;

// sunlight in the haze: bright sky smeared away from the sun, cut by what stands in front of it
const RAY_FS = `
varying vec2 vUv; uniform sampler2D tScene, tDepth; uniform vec2 uSun; uniform float uAsp;
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main(){
  vec2 d = (uSun - vUv); float len = length(d * vec2(uAsp, 1.0)); d *= min(1.0, 0.75 / max(len, 0.001)) / float(NR);
  vec2 u = vUv + d * ign(gl_FragCoord.xy); float s = 0.0, w = 1.0, sw = 0.0;
  for (int i = 0; i < NR; i++) {
    float sky = step(0.99999, texture2D(tDepth, u).x), b = dot(texture2D(tScene, u).rgb, vec3(0.3, 0.5, 0.2));
    s += sky * clamp(b, 0.0, 3.0) * w; sw += w; w *= 0.955; u += d;
  }
  gl_FragColor = vec4(vec3(s / sw) * exp(-len * 1.9), 1.0);
}`;

// bloom: halve and soften five or six times, then add the sizes back up
const DOWN_FS = `
varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float uT, uFirst;
vec3 s(vec2 o){ return min(texture2D(t, vUv + o * px).rgb, vec3(40.0)); }
float ka(vec3 c){ return 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * 0.25); }
void main(){
  vec3 a = s(vec2(-1.0, 1.0)), b = s(vec2(1.0, 1.0)), c = s(vec2(-1.0, -1.0)), d = s(vec2(1.0, -1.0)), e = s(vec2(0.0));
  vec3 f = s(vec2(-2.0, 0.0)), g = s(vec2(2.0, 0.0)), h = s(vec2(0.0, 2.0)), i = s(vec2(0.0, -2.0));
  vec3 r;
  if (uFirst > 0.5) {
    float w0 = ka(a), w1 = ka(b), w2 = ka(c), w3 = ka(d), w4 = ka(e) * 2.0;
    r = (a * w0 + b * w1 + c * w2 + d * w3 + e * w4) / (w0 + w1 + w2 + w3 + w4);
    float l = max(r.r, max(r.g, r.b)), k = max(0.0, l - uT); k = k * k / (k + 0.35); r *= k / max(l, 0.001);
  } else r = (a + b + c + d) * 0.155 + e * 0.18 + (f + g + h + i) * 0.05;
  gl_FragColor = vec4(r, 1.0);
}`;
const UP_FS = `
varying vec2 vUv; uniform sampler2D t, t2; uniform vec2 px; uniform float k;
void main(){
  vec3 s = texture2D(t, vUv).rgb * 4.0;
  s += (texture2D(t, vUv + vec2(px.x, 0.0)).rgb + texture2D(t, vUv - vec2(px.x, 0.0)).rgb + texture2D(t, vUv + vec2(0.0, px.y)).rgb + texture2D(t, vUv - vec2(0.0, px.y)).rgb) * 2.0;
  s += texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv + vec2(-px.x, px.y)).rgb;
  gl_FragColor = vec4(texture2D(t2, vUv).rgb + s / 16.0 * k, 1.0);
}`;

// depth of field: a disc of samples as wide as the point is out of focus
const DOF_FS = DEPTH + `
varying vec2 vUv; uniform sampler2D t; uniform float uFocus, uAp;
float coc(float z){ return clamp(abs(z - uFocus) / z * uAp, 0.0, 1.0); }
void main(){
  float z = zAt(vUv), c = coc(z), a0 = ign(gl_FragCoord.xy) * 6.28; vec3 s = texture2D(t, vUv).rgb; float w = 1.0;
  for (int i = 0; i < 48; i++) {
    float r = sqrt((float(i) + 0.5) / 48.0), a = a0 + float(i) * 2.399963; vec2 u = vUv + vec2(cos(a) * uTan.y / uTan.x, sin(a)) * r * 0.022;
    float z2 = zAt(u), c2 = coc(z2); if (z2 > z) c2 = min(c2, c * 1.6);
    float k = smoothstep(r - 0.12, r + 0.04, c2); vec3 q = min(texture2D(t, u).rgb, vec3(14.0));
    k *= 1.0 + 0.35 * dot(q, vec3(0.33)); s += q * k; w += k;
  }
  gl_FragColor = vec4(s / w, c);
}`;
// the grain the spiral leaves behind is one pattern per 3 x 3 pixels: average it away, only where the picture is soft
const DOF2_FS = `
varying vec2 vUv; uniform sampler2D t; uniform vec2 uPx;
void main(){
  vec4 m = texture2D(t, vUv); vec3 s = m.rgb; float w = 1.0;
  for (int i = 0; i < 24; i++) { int j = i < 12 ? i : i + 1; vec2 o = vec2(float(j % 5) - 2.0, float(j / 5) - 2.0); vec4 q = texture2D(t, vUv + o * uPx); float k = smoothstep(0.02, 0.2, min(q.a, m.a)) * (max(abs(o.x), abs(o.y)) > 1.5 ? 0.5 : 1.0); s += min(q.rgb, vec3(14.0)) * k; w += k; }
  gl_FragColor = vec4(s / w, 1.0);
}`;

// everything together, then the film curve
const FIN_FS = `
varying vec2 vUv; uniform sampler2D tScene, tAO, tSSR, tBloom, tRay; uniform vec2 uPx, uSunUv; uniform vec3 uRayCol;
uniform float uAO, uSSR, uBloom, uRay, uVig, uNight, uWet, uSat, uSpeed, uTime, uAsp, uDrops, uLens, uFlash;
float h1(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// raindrops on the lens
vec2 drops(vec2 uv, float t, out float m){
  vec2 g = uv * vec2(uAsp, 1.0) * 7.0; vec2 c = floor(g); vec2 off = vec2(0.0); m = 0.0;
  for (int k = 0; k < 2; k++) {
    float r = h1(c + float(k) * 17.0), life = fract(t * (0.12 + r * 0.1) + r * 7.0); vec2 q = fract(g) - 0.5 - vec2(h1(c + 3.1 + float(k)) - 0.5, h1(c + 9.7 + float(k)) - 0.5) * 0.6; q.y += life * life * 0.5 * step(0.6, r);
    float rad = 0.05 + 0.09 * r, d = length(q) / rad; float on = step(0.55, h1(c * 1.7 + floor(t * (0.12 + r * 0.1) + r * 7.0))) * (1.0 - life);
    if (d < 1.0) { off += q * (1.0 - d * d) * 0.9 * on; m = max(m, (1.0 - d) * on); }
    g = g * 1.7 + 4.3; c = floor(g);
  }
  return off;
}
void main(){
  vec2 uv = vUv, ctr = uv - 0.5;
  float dm = 0.0;
  if (uDrops > 0.01) uv += drops(uv, uTime, dm) * vec2(1.0 / uAsp, 1.0) * uDrops;
  vec3 c = texture2D(tScene, uv).rgb;
  #ifdef ULTRA
  // the lens spreads colours a hair towards the corners, and a light sharpening
  float ca = dot(ctr, ctr) * 0.0032;
  c.r = texture2D(tScene, uv - ctr * ca).r; c.b = texture2D(tScene, uv + ctr * ca).b;
  #endif
  vec3 blur = (texture2D(tScene, uv + vec2(uPx.x, 0.0)).rgb + texture2D(tScene, uv - vec2(uPx.x, 0.0)).rgb + texture2D(tScene, uv + vec2(0.0, uPx.y)).rgb + texture2D(tScene, uv - vec2(0.0, uPx.y)).rgb) * 0.25;
  vec3 sh = c - blur; c = max(vec3(0.0), c + clamp(sh, -0.12 - c * 0.12, 0.12 + c * 0.12) * 0.32);
  if (uSpeed > 0.01) {
    // speed: the edges of the picture streak past
    float e = smoothstep(0.12, 0.62, length(ctr)) * uSpeed; vec3 s = c;
    for (int i = 1; i < 7; i++) s += texture2D(tScene, uv - ctr * e * 0.03 * float(i)).rgb;
    c = mix(c, s / 7.0, clamp(e * 1.5, 0.0, 1.0));
  }
  float l = dot(c, vec3(0.3, 0.5, 0.2));
  if (uAO > 0.0) { float a = texture2D(tAO, uv).r; a = mix(a, 1.0, smoothstep(0.6, 3.0, l) * 0.6); c *= mix(vec3(1.0), mix(vec3(a), sqrt(vec3(a)), clamp(c * 0.9, 0.0, 1.0)), uAO); }
  if (uSSR > 0.0) { vec4 r = texture2D(tSSR, uv); c = c * (1.0 - r.a * 0.82) + r.rgb * 0.82; }
  vec3 b = texture2D(tBloom, uv).rgb;
  c += b * uBloom;
  if (uRay > 0.001) {
    vec3 r = texture2D(tRay, uv).rgb; c += r * uRayCol * uRay;
    #ifdef ULTRA
    // ghosts of the sun inside the lens
    vec2 v = uSunUv - 0.5; float g = 0.0;
    for (int i = 0; i < 4; i++) { float k = -0.35 - float(i) * 0.42, rad = 0.035 + 0.022 * float(i); vec2 q = (vUv - 0.5 - v * k) * vec2(uAsp, 1.0); g += smoothstep(rad, rad * 0.82, length(q)) * 0.05; }
    c += g * uLens * mix(uRayCol, vec3(0.6, 0.9, 1.0), 0.4);
    #endif
  }
  c += dm * 0.05 * uDrops;
  c += uFlash;
  float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(vec3(0.0), mix(vec3(l2), c, uSat));
  c *= mix(vec3(1.0), vec3(0.9, 0.97, 1.12), uNight * smoothstep(0.5, 0.0, l2) * 0.6);
  vec2 d = ctr; d.x *= 1.2; float vg = dot(d, d); c *= 1.0 - uVig * vg * (0.6 + vg);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // a grain of noise: no bands in the sky, and a hint of film
  gl_FragColor.rgb += (h1(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * GRAIN;
}`;

export class Gfx {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.post = 0; this.rt = null; this.speed = 0; this.t = 0; this.flash = 0;
    this.sun = new THREE.Vector3(); this.fsq = new FullScreenQuad(null);
    // light that is added to the picture must leave the reflection mask in the alpha alone
    const gl = renderer.getContext(), bf = gl.blendFunc.bind(gl);
    gl.blendFunc = (s, d) => (s === gl.SRC_ALPHA && d === gl.ONE ? gl.blendFuncSeparate(s, d, gl.ZERO, gl.ONE) : bf(s, d));
  }
  get composer() { return this.rt; }
  build(post) {
    this.dispose();
    const r = this.renderer;
    // an HDR target needs float colour buffers; without them the plain renderer is used
    if (post && !(r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float'))) post = 0;
    this.post = post;
    if (!post) return;
    const ultra = post === 2, HF = THREE.HalfFloatType;
    const T = (o) => { const t = new THREE.WebGLRenderTarget(4, 4, Object.assign({ depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }, o)); t.texture.generateMipmaps = false; return t; };
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: HF, samples: Math.min(ultra ? 8 : 4, r.capabilities.maxSamples || 4), magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.ao = T(); this.ao2 = T(); this.ssr = T({ type: HF }); this.ray = T({ type: HF });
    this.mips = []; this.ups = [];
    for (let i = 0; i < (ultra ? 6 : 5); i++) { this.mips.push(T({ type: HF })); this.ups.push(T({ type: HF })); }
    this.dof = null;
    const D = this.dU = { tDepth: { value: this.rt.depthTexture }, uNF: { value: new THREE.Vector2(0.15, 1600) }, uTan: { value: new THREE.Vector2(1, 1) } };
    const U = (o) => Object.assign({ uPx: { value: new THREE.Vector2() } }, D, o);
    this.mAO = mk(AO_FS, U({ uR: { value: 0.75 }, uF: { value: 0 } }), { NS: ultra ? 16 : 9 });
    this.mAOB = mk(AOB_FS, U({ t: { value: null }, dir: { value: new THREE.Vector2() } }));
    this.mSSR = mk(SSR_FS, U({ tScene: { value: this.rt.texture }, uUp: { value: new THREE.Vector3() }, uInvV: { value: new THREE.Matrix4() }, uTime: { value: 0 }, uRough: { value: 1 } }), { NR: ultra ? 40 : 26 });
    this.mRay = mk(RAY_FS, { tScene: { value: this.rt.texture }, tDepth: D.tDepth, uSun: { value: new THREE.Vector2() }, uAsp: { value: 1 } }, { NR: ultra ? 40 : 24 });
    this.mDown = mk(DOWN_FS, { t: { value: null }, px: { value: new THREE.Vector2() }, uT: { value: 1 }, uFirst: { value: 0 } });
    this.mUp = mk(UP_FS, { t: { value: null }, t2: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } });
    this.mFin = mk(FIN_FS, {
      tScene: { value: null }, tAO: { value: this.ao.texture }, tSSR: { value: this.ssr.texture }, tBloom: { value: null }, tRay: { value: this.ray.texture },
      uPx: { value: new THREE.Vector2() }, uSunUv: { value: new THREE.Vector2() }, uRayCol: { value: new THREE.Color() },
      uAO: { value: 1 }, uSSR: { value: 0 }, uBloom: { value: 0.4 }, uRay: { value: 0 }, uVig: { value: 0.5 }, uNight: { value: 0 }, uWet: { value: 0 }, uSat: { value: 1 }, uSpeed: { value: 0 }, uTime: { value: 0 }, uAsp: { value: 1 }, uDrops: { value: 0 }, uLens: { value: 0 }, uFlash: { value: 0 },
    }, Object.assign({ GRAIN: ultra ? '0.018' : '0.010' }, ultra ? { ULTRA: '' } : {}));
    this.mats = [this.mAO, this.mAOB, this.mSSR, this.mRay, this.mDown, this.mUp, this.mFin];
    this.resize();
  }
  dispose() {
    if (!this.rt) return;
    for (const t of [this.rt, this.ao, this.ao2, this.ssr, this.ray, ...this.mips, ...this.ups, this.dof, this.dof2]) if (t) t.dispose();
    this.rt.depthTexture.dispose();
    for (const m of this.mats) m.dispose();
    if (this.mDof) { this.mDof.dispose(); this.mDof2.dispose(); this.mDof = null; }
    this.rt = null; this.dof = null; this.dof2 = null; this.dofOn = null;
  }
  // depth of field for photo mode: { focus, aperture }, or null
  setDof(o) {
    if (!this.rt) return;
    this.dofOn = o || null;
    if (o && !this.dof) {
      this.dof = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
      this.dof2 = this.dof.clone(); this.mDof2 = mk(DOF2_FS, { uPx: { value: new THREE.Vector2() }, t: { value: this.dof.texture } });
      this.mDof = mk(DOF_FS, Object.assign({ uPx: { value: new THREE.Vector2() }, t: { value: this.rt.texture }, uFocus: { value: 8 }, uAp: { value: 1 } }, this.dU));
      this.resize();
    }
  }
  resize() {
    if (!this.rt) return;
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(4, s.x), h = Math.max(4, s.y);
    this.rt.setSize(w, h); if (this.dof) { this.dof.setSize(w, h); this.dof2.setSize(w, h); this.mDof2.uniforms.uPx.value.set(1 / w, 1 / h); }
    const w2 = Math.ceil(w / 2), h2 = Math.ceil(h / 2);
    this.ao.setSize(w2, h2); this.ao2.setSize(w2, h2); this.ssr.setSize(w2, h2);
    this.ray.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    let a = w2, b = h2;
    for (let i = 0; i < this.mips.length; i++) { this.mips[i].setSize(a, b); this.ups[i].setSize(a, b); a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); }
    this.mAO.uniforms.uPx.value.set(1 / w2, 1 / h2); this.mAOB.uniforms.uPx.value.set(1 / w2, 1 / h2); this.mFin.uniforms.uPx.value.set(1 / w, 1 / h);
  }
  quad(m, target) { this.fsq.material = m; this.renderer.setRenderTarget(target); this.fsq.render(this.renderer); }
  render(dt, wet = 0) {
    const r = this.renderer, cam = this.camera;
    if (!this.rt) { r.setRenderTarget(null); r.render(this.scene, cam); return; }
    this.t += dt;
    const n = G.night || 0, ultra = this.post === 2, env = G.env, rt = this.rt;
    r.setRenderTarget(rt); r.render(this.scene, cam);
    const ac = r.autoClear, sh = r.shadowMap.autoUpdate; r.autoClear = false; r.shadowMap.autoUpdate = false;
    // the camera's shape, for turning depth back into places
    const ty = Math.tan((cam.fov * Math.PI) / 360) / (cam.zoom || 1); this.dU.uTan.value.set(ty * cam.aspect, ty); this.dU.uNF.value.set(cam.near, cam.far);
    // ---- occlusion
    this.quad(this.mAO, this.ao);
    const ab = this.mAOB.uniforms, px = this.mAO.uniforms.uPx.value;
    ab.t.value = this.ao.texture; ab.dir.value.set(px.x, 0); this.quad(this.mAOB, this.ao2);
    ab.t.value = this.ao2.texture; ab.dir.value.set(0, px.y); this.quad(this.mAOB, this.ao);
    // ---- reflections, only where something can reflect
    const F = this.mFin.uniforms;
    const refl = wet > 0.02 || !!(G.zone && G.zone.shiny);
    F.uSSR.value = refl ? 1 : 0;
    if (refl) {
      const u = this.mSSR.uniforms; u.uTime.value = this.t; u.uRough.value = 1 + wet * 1.5;
      u.uUp.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse); u.uInvV.value.copy(cam.matrixWorld);
      this.quad(this.mSSR, this.ssr);
    }
    // ---- shafts of light from the sun, when it is on the picture or near its edge
    let ray = 0;
    if (env && env.sunDir) {
      const s = this.sun.copy(env.sunDir).multiplyScalar(500).add(cam.position).project(cam);
      cam.getWorldDirection(_d); const front = _d.dot(env.sunDir);
      if (front > 0.05 && env.sunDir.y > -0.06 && !(env.atmo && env.atmo.space)) {
        const su = this.mRay.uniforms.uSun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5), out = Math.max(Math.abs(s.x), Math.abs(s.y));
        const low = clamp(1 - env.sunDir.y * 0.9, 0.25, 1);
        ray = clamp((2.0 - out) / 1.0, 0, 1) * clamp(front * 2.2, 0, 1) * (1 - n) * (1 - wet * 0.8) * (0.16 + 0.34 * low) * (env.rayK || 1);
        F.uSunUv.value.copy(su); F.uLens.value = clamp(1.3 - out, 0, 1) * (1 - n) * (1 - wet);
        F.uRayCol.value.copy(env.uni.uSunCol.value);
      }
    }
    this.rayS = damp(this.rayS || 0, ray, 6, dt || 0.016);
    F.uRay.value = this.rayS > 0.004 ? this.rayS : 0;
    if (F.uRay.value) { this.mRay.uniforms.uAsp.value = cam.aspect; this.quad(this.mRay, this.ray); }
    // ---- depth of field
    let src = rt.texture;
    if (this.dofOn && this.dof) { const u = this.mDof.uniforms; u.uFocus.value = this.dofOn.focus; u.uAp.value = this.dofOn.aperture * 3400; u.t.value = src; this.quad(this.mDof, this.dof); this.quad(this.mDof2, this.dof2); src = this.dof2.texture; }
    // ---- bloom: takes only what is brighter than a sunlit white wall (lamps, hot metal, sparks)
    const M = this.mips, D = this.mDown.uniforms, P = this.mUp.uniforms;
    D.uT.value = lerp(1.75, 0.62, n) - wet * 0.2;
    let t = src, tw = rt.width, th = rt.height;
    for (let i = 0; i < M.length; i++) { D.t.value = t; D.px.value.set(1 / tw, 1 / th); D.uFirst.value = i ? 0 : 1; this.quad(this.mDown, M[i]); t = M[i].texture; tw = M[i].width; th = M[i].height; }
    let up = M[M.length - 1];
    for (let i = M.length - 2; i >= 0; i--) { P.t.value = up.texture; P.t2.value = M[i].texture; P.px.value.set(1 / up.width, 1 / up.height); P.k.value = 0.85; this.quad(this.mUp, this.ups[i]); up = this.ups[i]; }
    // ---- together
    F.tScene.value = src; F.tBloom.value = up.texture; F.tAO.value = this.ao.texture;
    F.uBloom.value = lerp(ultra ? 0.16 : 0.13, ultra ? 0.26 : 0.22, n); F.uAO.value = 0.92;
    F.uNight.value = n; F.uWet.value = wet; F.uSat.value = lerp(1.06, 1.0, n) - wet * 0.08; F.uVig.value = (ultra ? 0.62 : 0.5) + n * 0.15;
    this.speed = damp(this.speed, G.speedBlur || 0, 7, dt || 0.016); F.uSpeed.value = this.speed;
    F.uTime.value = this.t % 100; F.uAsp.value = cam.aspect;
    const raining = env ? Math.max(0, (env.rainNow || 0)) * (env.indoor ? 0 : 1) : 0;
    this.drops = damp(this.drops || 0, raining, raining > (this.drops || 0) ? 0.8 : 0.35, dt || 0.016); F.uDrops.value = this.drops > 0.02 ? this.drops * 0.7 : 0;
    F.uFlash.value = 0;
    this.quad(this.mFin, null);
    r.setRenderTarget(null); r.autoClear = ac; r.shadowMap.autoUpdate = sh;
  }
}
const _d = new THREE.Vector3();
