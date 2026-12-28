// HDR frame → bloom, sun shafts, ambient occlusion, filmic tone curve, colour grade and screen effects.
import * as THREE from '../vendor/three.js';
import { Q, shared } from './globals.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const mk = (fs, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, fog: false, ...o });

export class Post {
  constructor(renderer) {
    this.r = renderer; this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this.quad = new THREE.Mesh(g); this.quad.frustumCulled = false; this.scene.add(this.quad);
    this.down = mk(DOWN, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = mk(UP, { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation });
    this.shaft = mk(SHAFT, { t: { value: null }, c: { value: new THREE.Vector3() } });
    this.ao = mk(AO, { tD: { value: null }, uP: { value: new THREE.Vector4() }, uNF: { value: new THREE.Vector2() }, px: { value: new THREE.Vector2() } }); this.aob = mk(AOB, { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.u = {
      tC: { value: null }, tB: { value: null }, tR: { value: null }, tA: { value: null }, tCl: shared.tCl, uT: { value: 0 }, uExp: { value: 1 }, uBloom: { value: .09 }, uShaft: { value: new THREE.Vector3() }, uAo: { value: 0 }, asp: { value: 1 }, px: { value: new THREE.Vector2() },
      uSat: { value: 1.12 }, uCon: { value: 1.12 }, uTemp: { value: 0 }, uTintG: { value: 0 }, uLift: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uVig: { value: .28 }, uGrain: { value: .018 },
      uUnder: { value: 0 }, uHeat: { value: 0 }, uHit: { value: 0 }, uLow: { value: 0 }, uSpeed: { value: 0 }, uLens: { value: new THREE.Vector4(0, 0, 0, 0) }, uRip: { value: new THREE.Vector4(0, 0, 0, 0) }, uFade: { value: new THREE.Vector4(0, 0, 0, 0) }, uFx: { value: 0 }, uFxA: { value: 0 }, uRain: { value: 0 }, uAb: { value: 0 }
    };
    this.final = mk(FINAL, this.u); this.fxaa = mk(FXAA, { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.mips = []; this.sunUv = new THREE.Vector3(); this.v = new THREE.Vector3();
  }
  size(w, h) {
    const q = Q.level, half = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.free(); this.w = w; this.h = h; const aa = q >= 2 ? 4 : 0; this.msaa = aa;
    this.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: aa, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    if (q >= 2) { this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.rtAo = [0, 1].map(() => new THREE.WebGLRenderTarget(w >> 1, h >> 1, { ...half, type: THREE.UnsignedByteType })); }
    let bw = w >> (q === 0 ? 2 : 1), bh = h >> (q === 0 ? 2 : 1); for (let i = 0; i < (q === 0 ? 4 : 6) && bw > 4 && bh > 4; i++) { this.mips.push(new THREE.WebGLRenderTarget(bw, bh, half)); bw >>= 1; bh >>= 1; }
    if (q >= 1) this.rtS = new THREE.WebGLRenderTarget(w >> 2, h >> 2, half);
    if (!aa) this.ldr = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  }
  free() { for (const r of [this.main, this.rtS, this.ldr, ...(this.rtAo ?? []), ...this.mips]) r?.dispose(); this.main?.depthTexture?.dispose(); this.mips = []; this.rtAo = this.rtS = this.ldr = null; }
  pass(m, rt) { this.quad.material = m; this.r.setRenderTarget(rt); this.r.render(this.scene, this.cam); }
  run(cam, sunDir, sunVis, target = null) {
    const { r, u, mips } = this; const old = r.autoClear; r.autoClear = false;
    let src = this.main.texture; this.down.uniforms.first.value = 1;
    for (const m of mips) { this.down.uniforms.t.value = src; this.down.uniforms.px.value.set(1 / (src.image.width), 1 / (src.image.height)); this.pass(this.down, m); src = m.texture; this.down.uniforms.first.value = 0; }
    if (this.rtS) { const s = this.v.copy(cam.position).addScaledVector(sunDir, 100).project(cam); const on = s.z < 1 && Math.abs(s.x) < 1.6 && Math.abs(s.y) < 1.6 ? sunVis : 0; const f = on * Math.max(0, 1 - Math.max(0, Math.max(Math.abs(s.x), Math.abs(s.y)) - .9) / .7); u.uShaft.value.set(s.x * .5 + .5, s.y * .5 + .5, f); if (f > .01) { this.shaft.uniforms.t.value = (mips[2] ?? mips[1]).texture; this.shaft.uniforms.c.value.set(s.x * .5 + .5, s.y * .5 + .5, this.w / this.h); this.pass(this.shaft, this.rtS); } }
    for (let i = mips.length - 1; i > 0; i--) { this.up.uniforms.t.value = mips[i].texture; this.up.uniforms.px.value.set(1 / mips[i].width, 1 / mips[i].height); this.pass(this.up, mips[i - 1]); }
    if (this.rtAo && u.uAo.value > 0) { const p = cam.projectionMatrix.elements; this.ao.uniforms.tD.value = this.main.depthTexture; this.ao.uniforms.uP.value.set(1 / p[0], 1 / p[5], p[0], p[5]); this.ao.uniforms.uNF.value.set(cam.near, cam.far); this.ao.uniforms.px.value.set(2 / this.w, 2 / this.h); this.pass(this.ao, this.rtAo[0]); this.aob.uniforms.t.value = this.rtAo[0].texture; this.aob.uniforms.px.value.set(2 / this.w, 2 / this.h); this.pass(this.aob, this.rtAo[1]); u.tA.value = this.rtAo[1].texture; }
    u.tC.value = this.main.texture; u.tB.value = mips[0].texture; u.tR.value = this.rtS?.texture ?? mips[0].texture; u.asp.value = this.w / this.h; u.px.value.set(1 / this.w, 1 / this.h);
    if (this.ldr) { this.pass(this.final, this.ldr); this.fxaa.uniforms.t.value = this.ldr.texture; this.fxaa.uniforms.px.value.set(1 / this.w, 1 / this.h); this.pass(this.fxaa, target); } else this.pass(this.final, target);
    r.autoClear = old; r.setRenderTarget(null);
  }
}

const DOWN = /* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
vec3 s(vec2 o){ vec3 c = texture2D(t, vUv + o * px).rgb; return min(c, vec3(40.)); } float kw(vec3 c){ return 1. / (1. + max(c.r, max(c.g, c.b)) * .35); }
void main(){ vec3 a = s(vec2(-2,2)), b = s(vec2(0,2)), c = s(vec2(2,2)), d = s(vec2(-2,0)), e = s(vec2(0)), f = s(vec2(2,0)), g = s(vec2(-2,-2)), h = s(vec2(0,-2)), i = s(vec2(2,-2)), j = s(vec2(-1,1)), k = s(vec2(1,1)), l = s(vec2(-1,-1)), m = s(vec2(1,-1)); vec3 r;
  if (first > .5) { vec3 g0 = (a+b+d+e)*.25, g1 = (b+c+e+f)*.25, g2 = (d+e+g+h)*.25, g3 = (e+f+h+i)*.25, g4 = (j+k+l+m)*.25; float w0 = kw(g0)*.125, w1 = kw(g1)*.125, w2 = kw(g2)*.125, w3 = kw(g3)*.125, w4 = kw(g4)*.5; r = (g0*w0+g1*w1+g2*w2+g3*w3+g4*w4)/(w0+w1+w2+w3+w4); }
  else r = e*.125 + (a+c+g+i)*.03125 + (b+d+f+h)*.0625 + (j+k+l+m)*.125; gl_FragColor = vec4(max(r, 0.), 1.); }`;
const UP = /* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
void main(){ vec2 p = px; vec3 r = texture2D(t, vUv).rgb * 4.; r += (texture2D(t, vUv + vec2(p.x,0.)).rgb + texture2D(t, vUv - vec2(p.x,0.)).rgb + texture2D(t, vUv + vec2(0.,p.y)).rgb + texture2D(t, vUv - vec2(0.,p.y)).rgb) * 2.; r += texture2D(t, vUv + p).rgb + texture2D(t, vUv - p).rgb + texture2D(t, vUv + vec2(p.x,-p.y)).rgb + texture2D(t, vUv + vec2(-p.x,p.y)).rgb; gl_FragColor = vec4(r / 16. * .92, 1.); }`;
const SHAFT = /* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec3 c;
void main(){ vec2 d = c.xy - vUv; float l = length(d * vec2(c.z, 1.)); float j = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); vec3 a = vec3(0.); float w = 1., ws = 0.; for (int i = 0; i < 26; i++) { vec2 p = vUv + d * ((float(i) + j) / 26.); vec3 s = texture2D(t, p).rgb; s = max(s - 1.4, 0.); s /= 1. + dot(s, vec3(.3)) * .28; a += s * w; ws += w; w *= .962; } gl_FragColor = vec4(a / ws * exp(-l * 2.1) * smoothstep(1.05, .05, l), 1.); }`;
const AO = /* glsl */`varying vec2 vUv; uniform sampler2D tD; uniform vec4 uP; uniform vec2 uNF, px;
float lz(vec2 u){ float d = texture2D(tD, u).r; return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); } vec3 vp(vec2 u){ float z = lz(u); return vec3((u * 2. - 1.) * uP.xy * z, -z); }
void main(){ vec3 p = vp(vUv); if (-p.z > 90.) { gl_FragColor = vec4(1.); return; } vec3 r = vp(vUv + vec2(px.x, 0.)) - p, l = p - vp(vUv - vec2(px.x, 0.)), u = vp(vUv + vec2(0., px.y)) - p, d = p - vp(vUv - vec2(0., px.y)); vec3 dx = abs(r.z) < abs(l.z) ? r : l, dy = abs(u.z) < abs(d.z) ? u : d; vec3 n = normalize(cross(dx, dy));
  float a = 6.2831 * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))), rad = .75, o = 0.; vec2 sc = uP.zw * rad * .5 / -p.z; sc = min(sc, vec2(.12));
  for (int i = 0; i < 11; i++) { float k = (float(i) + .5) / 11., t = a + float(i) * 2.39996; vec2 q = vUv + vec2(cos(t), sin(t)) * sc * sqrt(k); vec3 v = vp(q) - p; float dd = dot(v, v); o += max(0., dot(v, n) - .025 + p.z * .0008) / (dd + .06) * smoothstep(rad * rad * 4., 0., dd); }
  gl_FragColor = vec4(vec3(mix(clamp(1. - o * .17, 0., 1.), 1., smoothstep(45., 90., -p.z))), 1.); }`;
const AOB = /* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; void main(){ float s = 0.; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) s += texture2D(t, vUv + (vec2(float(x), float(y)) - 1.5) * px).r; gl_FragColor = vec4(vec3(s / 16.), 1.); }`;
const FINAL = /* glsl */`varying vec2 vUv; uniform sampler2D tC, tB, tR, tA, tCl; uniform float uT, uExp, uBloom, uAo, asp, uSat, uCon, uTemp, uTintG, uVig, uGrain, uUnder, uHeat, uHit, uLow, uSpeed, uFx, uFxA, uRain, uAb; uniform vec3 uShaft, uLift, uGain; uniform vec4 uLens, uRip, uFade; uniform vec2 px;
vec3 agxC(vec3 x){ vec3 a = x * x, b = a * a; return 15.5 * b * a - 40.14 * b * x + 31.96 * b - 6.868 * a * x + .4298 * a + .1191 * x - .00232; }
vec3 agx(vec3 c){ c = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104) * c; c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0., 1.); return agxC(c); }
vec3 agxE(vec3 c){ return mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116) * c; }
float hs(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){
  vec2 u = vUv; vec2 c = u - .5; int fx = int(uFx + .5);
  if (uUnder > .01) u += uUnder * .0035 * vec2(sin(u.y * 18. + uT * 1.9), cos(u.x * 15. + uT * 1.6));
  if (uHeat > .01) { vec2 n = texture2D(tCl, vec2(u.x * 1.5, u.y * .8 - uT * .06)).rb - .5; u += n * .006 * uHeat * smoothstep(.75, .3, u.y); }
  if (uRain > .02) { vec2 g = vec2(u.x * asp, u.y) * 9.; g.y += uT * .35; vec2 id = floor(g), f = fract(g) - .5; float r = hs(id); if (r > .72) { vec2 o = (vec2(hs(id + 3.), hs(id + 9.)) - .5) * .6; vec2 d = f - o; d.y *= .7; float m = smoothstep(.13 * r, .02, length(d)) * uRain * fract(r * 7. + uT * .23); u -= d * m * .28; } }
  if (uRip.w > .001) { vec2 d = (u - uRip.xy) * vec2(asp, 1.); float l = length(d); float w = exp(-pow((l - uRip.z) * 9., 2.)); u -= normalize(d + 1e-5) / vec2(asp, 1.) * w * uRip.w * .05; }
  float hole = 0.; if (uLens.w > .001) { vec2 d = (u - uLens.xy) * vec2(asp, 1.); float l = length(d), R = uLens.z; float k = R * R / max(l * l, 1e-5); u -= d / vec2(asp, 1.) * min(k * .62, .97) * uLens.w * smoothstep(R * 7., R * 1.2, l); hole = smoothstep(R * 1.03, R * .92, l) * uLens.w; }
  if (fx == 5) { vec2 g = vec2(150. * asp, 150.); u = mix(u, (floor(u * g) + .5) / g, step(.01, uFxA)); }
  if (fx == 6) u += uFxA * .018 * vec2(sin(uT * 1.3 + u.y * 6.), cos(uT * 1.1 + u.x * 5.));
  vec3 col; float ab = (uAb + uHit * .004 + uLow * .0012) ; vec2 cc = (u - .5);
  if (ab > .0002) { col.r = texture2D(tC, u + cc * ab * 2.).r; col.g = texture2D(tC, u).g; col.b = texture2D(tC, u - cc * ab * 2.).b; } else col = texture2D(tC, u).rgb;
  if (uSpeed > .02) { vec3 a = col; float w = 1.; for (int i = 1; i < 7; i++) { float k = float(i) / 7.; float ww = smoothstep(.12, .6, length(cc)); a += texture2D(tC, u - cc * k * .085 * uSpeed * ww).rgb; w += 1.; } col = a / w; }
  if (uAo > 0.) { float ao = texture2D(tA, u).r; float l = dot(col, vec3(.3,.6,.1)) * uExp; col *= mix(1., ao, uAo * (1. - smoothstep(.8, 3., l) * .6)); }
  vec3 bl = texture2D(tB, u).rgb; col = mix(col, bl * .25, uBloom); if (uShaft.z > .01) col += texture2D(tR, u).rgb * uShaft.z * .55;
  col *= 1. - hole; col *= uExp;
  col *= vec3(1. + uTemp * .14, 1. + uTintG * .1, 1. - uTemp * .16);
  col = agx(max(col, 0.)); float l = dot(col, vec3(.2126, .7152, .0722)); col = pow(max(col * uGain + uLift * (1. - col), 0.), vec3(uCon)); l = dot(col, vec3(.2126, .7152, .0722)); col = l + (col - l) * uSat * (1. - uLow * .75); col = agxE(col); col = clamp(col, 0., 1.);
  float v = dot(c * vec2(1., .9), c * vec2(1., .9)); col *= 1. - uVig * smoothstep(.08, .62, v);
  if (uHit > .003 || uLow > .003) { float e = smoothstep(.08, .5, v); col = mix(col, vec3(.42, .015, .01), clamp(e * (uHit * 1.3 + uLow * (.45 + .2 * sin(uT * 5.))), 0., .85)); }
  if (uUnder > .01) col = mix(col, col * vec3(.72, .98, 1.05), uUnder * .6);
  if (fx == 1) col = mix(col, vec3(dot(col, vec3(.3,.59,.11))), uFxA); else if (fx == 2) { float g = dot(col, vec3(.3,.59,.11)); col = mix(col, g * vec3(1.12, .96, .74), uFxA); } else if (fx == 3) col = mix(col, 1. - col, uFxA); else if (fx == 4) { float g = dot(col, vec3(.3,.59,.11)); vec3 th = mix(mix(vec3(.02,.0,.2), vec3(.75,.05,.45), smoothstep(0., .45, g)), mix(vec3(1.,.55,.05), vec3(1.,1.,.8), smoothstep(.7, 1., g)), smoothstep(.35, .75, g)); col = mix(col, th, uFxA); }
  else if (fx == 7) { vec3 o = vec3(.3,.59,.11); vec2 q = px * 1.6; vec3 A = texture2D(tC, u + vec2(q.x, 0.)).rgb, B = texture2D(tC, u - vec2(q.x, 0.)).rgb, D = texture2D(tC, u + vec2(0., q.y)).rgb, F = texture2D(tC, u - vec2(0., q.y)).rgb; float gx = dot(A - B, o), gy = dot(D - F, o), m = dot(A + B + D + F, o) * .25 + .004, e = smoothstep(.34, .78, sqrt(gx * gx + gy * gy) / m); float l = dot(col, o) + .001, st = (floor(l * 6.) + smoothstep(.35, .65, fract(l * 6.))) / 6. + .06; vec3 k = col / l; k = max(mix(vec3(1.), k, 1.45), 0.); vec2 dp = fract(gl_FragCoord.xy / 5.) - .5; float dots = smoothstep(.30, .22, length(dp)) * smoothstep(.42, .20, l) * .16; col = mix(col, clamp(k * st, 0., 1.) * (1. - e * .92) - dots, uFxA); }
  else if (fx == 8) { float g = dot(col, vec3(.3,.59,.11)); col = mix(col, vec3(.08, 1., .22) * pow(g, .8) * (1.05 + .12 * sin(vUv.y * 900.)), uFxA); }
  col += (hs(gl_FragCoord.xy + fract(uT) * 61.) - .5) * uGrain; col = mix(col, uFade.rgb, uFade.a); gl_FragColor = vec4(col, 1.);
}`;
const FXAA = /* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; float L(vec3 c){ return dot(c, vec3(.299,.587,.114)); }
void main(){ vec3 m = texture2D(t, vUv).rgb; float a = L(texture2D(t, vUv + vec2(-1,-1)*px).rgb), b = L(texture2D(t, vUv + vec2(1,-1)*px).rgb), c = L(texture2D(t, vUv + vec2(-1,1)*px).rgb), d = L(texture2D(t, vUv + vec2(1,1)*px).rgb), e = L(m); float mn = min(e, min(min(a,b), min(c,d))), mx = max(e, max(max(a,b), max(c,d))); if (mx - mn < max(.03, mx * .1)) { gl_FragColor = vec4(m, 1.); return; }
  vec2 dir = vec2(-((a+b)-(c+d)), (a+c)-(b+d)); float r = max((a+b+c+d)*.03125, .0078125); dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + r), -8., 8.) * px; vec3 A = .5 * (texture2D(t, vUv + dir * (1./3. - .5)).rgb + texture2D(t, vUv + dir * (2./3. - .5)).rgb), B = A * .5 + .25 * (texture2D(t, vUv - dir * .5).rgb + texture2D(t, vUv + dir * .5).rgb); float lb = L(B); gl_FragColor = vec4(lb < mn || lb > mx ? A : B, 1.); }`;
