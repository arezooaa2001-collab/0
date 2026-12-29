// Water (and lava, swamp, cloud sea) surface with waves shared between GPU and CPU, plus the tsunami wall.
import * as THREE from '../vendor/three.js';
import { G, S, setG, shared, glslHead, Q } from './globals.js';
import { TERR_H } from './terrain.js';
import { clamp, lerp, sat, smooth, TAU } from '../core/util.js';

// direction, wavelength, steepness-ish amplitude, speed factor
const WAVES = [[1, .25, 46, .62, 1], [.72, .7, 27, .34, 1.05], [-.35, .94, 15.5, .17, 1.1], [.93, -.42, 9.2, .095, 1.2], [.2, 1, 5.3, .05, 1.3]];
WAVES.forEach(w => { const l = Math.hypot(w[0], w[1]); w[0] /= l; w[1] /= l; });
const WGL = `const int NW = ${WAVES.length}; vec4 WV(int i){ ${WAVES.map((w, i) => `if (i == ${i}) return vec4(${w[0].toFixed(4)}, ${w[1].toFixed(4)}, ${(TAU / w[2]).toFixed(5)}, ${w[3].toFixed(4)});`).join(' ')} return vec4(0.); } float WS(int i){ ${WAVES.map((w, i) => `if (i == ${i}) return ${(Math.sqrt(9.81 * TAU / w[2]) * w[4]).toFixed(4)};`).join(' ')} return 0.; }`;

let normTex = null;
export function waterNormals(renderer) {
  if (normTex) return normTex.texture; const N = 512;
  const rt = new THREE.WebGLRenderTarget(N, N, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false, anisotropy: 8 });
  const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: /* glsl */`varying vec2 u;
    vec2 h2(vec2 p, float w){ p = mod(p, w); vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
    float gn(vec2 p, float w){ vec2 i = floor(p), f = fract(p), s = f*f*f*(f*(f*6.-15.)+10.); float r[4]; for (int k = 0; k < 4; k++) { vec2 o = vec2(float(k & 1), float(k >> 1)); float a = h2(i + o, w).x * 6.2831; r[k] = dot(vec2(cos(a), sin(a)), f - o); } return mix(mix(r[0], r[1], s.x), mix(r[2], r[3], s.x), s.y); }
    float H(vec2 p){ float s = 0., a = .5, w = 5.; vec2 q = p * 5.; q += .35 * vec2(gn(p * 6., 6.), gn(p * 6. + 19., 6.)); for (int i = 0; i < 6; i++) { float n = 1. - abs(gn(q, w) * 1.7); s += a * n * n; q = q * 2. + 11.; w *= 2.; a *= .47; } return s; }
    void main(){ float e = 1. / 512., h = H(u), x = H(u + vec2(e, 0.)), y = H(u + vec2(0., e)); vec2 d = vec2(h - x, h - y) / e * .055; gl_FragColor = vec4(d * .5 + .5, h, 1.); }` });
  const sc = new THREE.Scene(); sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)); renderer.setRenderTarget(rt); renderer.render(sc, new THREE.Camera()); renderer.setRenderTarget(null); m.dispose(); normTex = rt; return rt.texture;
}

export const MODES = { water: 0, lava: 1, swamp: 2, glow: 3, cloud: 4, ice: 5, sand: 6, mud: 7 };
const SURF = /* glsl */`
uniform sampler2D tW, tMir; uniform mat4 uMir; uniform vec4 uW, uWc; uniform vec3 uFoam, uSh; uniform int uMode;
#define uSunC uG[2].rgb
vec3 envRefl(vec3 r, vec3 wp, vec3 n, float k){
  vec3 c = skyAt(normalize(vec3(r.x, abs(r.y) + .015, r.z)));
  #if QL > 1
  if (uG[19].x > .5 && k > .01) { vec4 q = uMir * vec4(wp.x, uG[19].y, wp.z, 1.); vec2 u = q.xy / q.w; u += n.xz * vec2(.075, .11) * min(1., 14. / max(q.w, 1.) + .35); if (u.x > .001 && u.x < .999 && u.y > .001 && u.y < .999) c = mix(c, texture2D(tMir, u).rgb, k); }
  #endif
  return c; }
vec4 lavaSurf(vec3 p, vec3 V, out vec3 N){
  vec2 f = vec2(uTime * .011, uTime * .006); float a = texture2D(tCl, p.xz * .011 + f).r, b = texture2D(tCl, p.xz * .037 - f * 1.7 + a * .18).r, c = texture2D(tCl, p.xz * .11 + f * 2. + b * .1).b; vec4 cell = texture2D(tCl, p.xz * .024 + f * .6 + a * .12);
  float crack = smoothstep(.10, .62, cell.a + (c - .5) * .5) ; float heat = clamp(smoothstep(.50, .74, a * .6 + b * .5) + crack * .85, 0., 1.);
  N = normalize(vec3((b - .5) * .9, 1., (c - .5) * .9)); vec3 hot = mix(vec3(.9, .07, .008), vec3(3.4, .95, .13), smoothstep(.3, 1., heat)); vec3 crust = vec3(.018, .014, .013) * (.6 + c); vec3 col = mix(crust * (uSunC * max(dot(N, uSun), 0.) * .32 + .5), hot * 2.3, heat * heat); return vec4(col, 1.); }
`;

export class Water {
  constructor(engine, o) {
    this.e = engine; this.o = o; this.level = o.level ?? 0; this.wave = o.wave ?? .7; this.mode = MODES[o.mode ?? 'water']; this.flood = { on: false, level: this.level, front: -9999, dx: 1, dz: 0 };
    const nR = [44, 64, 92, 120][Q.level], nA = [72, 96, 144, 192][Q.level], g = new THREE.BufferGeometry(), P = [], X = []; P.push(0, 0, 0);
    for (let r = 0; r < nR; r++) { const k = (r + 1) / nR, R = 1.1 * (r + 1) + 5200 * Math.pow(k, 5.2); for (let a = 0; a < nA; a++) { const t = (a + (r & 1) * .5) / nA * TAU; P.push(Math.cos(t) * R, 0, Math.sin(t) * R); } }
    for (let a = 0; a < nA; a++) X.push(0, 1 + (a + 1) % nA, 1 + a); for (let r = 0; r < nR - 1; r++) for (let a = 0; a < nA; a++) { const i = 1 + r * nA + a, j = 1 + r * nA + (a + 1) % nA, k = i + nA, l = j + nA; if (r & 1) X.push(i, j, l, i, l, k); else X.push(i, j, k, j, l, k); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(X);
    const c = new THREE.Color(o.color ?? 0x0b4a5a);
    this.uni = { ...shared, tW: { value: waterNormals(engine.renderer) }, uW: { value: new THREE.Vector4(this.wave, o.foam ?? 1, o.rough ?? 0, o.clear ?? 0) }, uWc: { value: new THREE.Vector4(c.r, c.g, c.b, 1) }, uFoam: { value: new THREE.Color(o.foamCol ?? 0xffffff) }, uSh: { value: new THREE.Color(o.shallow ?? 0x2f9c93) }, uMode: { value: this.mode }, tH: { value: null }, tF: { value: null }, uR: { value: new THREE.Vector4(1, 1, 1, 1) }, uOff: { value: new THREE.Vector2() } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.uni, fog: false, transparent: true, depthWrite: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: glslHead(true) + TERR_H + VS, fragmentShader: glslHead() + SURF + FS });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.layers.set(1);
    setG('water', c.r, c.g, c.b, o.density ?? .09); this.apply();
  }
  apply() { const f = this.flood; setG('world', undefined === this._m ? G[S.world * 4] : this._m); G[S.world * 4 + 2] = this.level; G[S.world * 4 + 3] = 1; setG('flood', f.dx, f.dz, f.on ? f.front : -99999, f.on ? f.level : this.level); }
  // change what the liquid is made of: water, lava, sand, mud, cloud...
  look(o) { const u = this.uni, C = new THREE.Color(); if (o.mode !== undefined || o.reset) { this.mode = MODES[o.mode ?? 'water'] ?? 0; u.uMode.value = this.mode; } if (o.wave !== undefined) { this.wave = o.wave; u.uW.value.x = o.wave; } if (o.foam !== undefined) u.uW.value.y = o.foam; if (o.foamCol !== undefined) u.uFoam.value.set(o.foamCol); if (o.shallow !== undefined) u.uSh.value.set(o.shallow); if (o.color !== undefined) { C.set(o.color); u.uWc.value.set(C.r, C.g, C.b, 1); setG('water', C.r, C.g, C.b, o.density ?? this.dens ?? .09); } if (o.density !== undefined) { this.dens = o.density; G[S.water * 4 + 3] = o.density; } this.now = { ...(this.now ?? this.o), ...o }; }
  bind(terrain) { this.t = terrain; this.uni.tH.value = terrain.tH; this.uni.tF.value = terrain.tF; this.uni.uR.value = terrain.uni.uR.value; }
  levelAt(x, z) { const f = this.flood; if (!f.on) return this.level; const s = x * f.dx + z * f.dz - f.front, k = smooth(-30, 4, s); return Math.max(this.level, f.level + (this.level - f.level) * k); }
  amp(x, z) { const lv = this.levelAt(x, z); const d = this.t ? lv - this.t.heightAt(x, z) : 20; return this.wave * smooth(.1, 7, d) * (this.mode === 1 || this.mode === 2 ? .25 : 1); }
  heightAt(x, z) { const lv = this.levelAt(x, z); if (lv < -500) return lv; const a = this.amp(x, z); if (a < .01) return lv; let y = 0; const t = this.e.time; WAVES.forEach(w => { y += w[3] * Math.sin((x * w[0] + z * w[1]) * TAU / w[2] - t * Math.sqrt(9.81 * TAU / w[2]) * w[4]); }); return lv + y * a; }
  normalAt(x, z, out) { const r = 1.2; return out.set(this.heightAt(x - r, z) - this.heightAt(x + r, z), 2 * r, this.heightAt(x, z - r) - this.heightAt(x, z + r)).normalize(); }
  update(cam) { this.uni.uOff.value.set(Math.round(cam.x / 2) * 2, Math.round(cam.z / 2) * 2); this.apply(); const any = this.level > -500 || this.flood.on; this.mesh.visible = any; const y = this.levelAt(cam.x, cam.z); G[S.cam * 4 + 3] = this.under = any && cam.y < this.heightAt(cam.x, cam.z) - .03 && this.mode !== 1 ? 1 : 0; this.mat.side = this.under ? THREE.DoubleSide : THREE.FrontSide; }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); }
}

const VS = /* glsl */`
uniform vec4 uW; uniform vec2 uOff; uniform int uMode; varying vec3 vP, vN; varying vec2 vD; varying float vH; ${WGL}
void main(){
  vec2 p = position.xz + uOff; float base = waterAt(p); float gh = terrH(p); float dep = base - gh; float cd = distance(p, cameraPosition.xz);
  float a = uW.x * smoothstep(.1, 7., dep) * (uMode == 1 || uMode == 2 ? .25 : 1.) * (1. - smoothstep(500., 1500., cd)); vec3 q = vec3(p.x, base, p.y); vec2 dn = vec2(0.); float h = 0.;
  for (int i = 0; i < NW; i++) { vec4 w = WV(i); if (cd * w.z > 260.) continue; float ph = dot(p, w.xy) * w.z - uTime * WS(i), s = sin(ph), c = cos(ph); h += w.w * s; dn += w.xy * w.z * w.w * c; q.xz += w.xy * c * w.w * -.55 * a * -1.; }
  q.y += h * a; if (base < -500.) q.y = -900.;
  vP = q; vN = vec3(-dn.x * a, 1., -dn.y * a); vH = h * a; vD = vec2(dep, gh); gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.);
}`;
const FS = /* glsl */`
varying vec3 vP, vN; varying vec2 vD; varying float vH;
void main(){
  vec3 V = normalize(cameraPosition - vP); float dist = distance(cameraPosition, vP); vec2 p = vP.xz; float t = uTime; vec3 N = normalize(vN);
  vec2 tuv = terrUV(p); float inb = step(abs(tuv.x - .5), .499) * step(abs(tuv.y - .5), .499); float gh = mix(vD.y, texture2D(tI, tuv).a, inb), dep = vP.y - gh; if (dep < -.35) discard;
  if (uMode == 1) { vec3 n; vec4 c = lavaSurf(vP, V, n); float edge = smoothstep(1.4, .1, dep); c.rgb += vec3(3.2, .8, .1) * edge * .7; vec4 fg = fogOf(vP, cameraPosition); gl_FragColor = vec4(mix(c.rgb, fg.rgb, fg.a * .8), 1.); return; }
  float cal = uMode == 2 ? .22 : 1.; float ns = mix(.30, .06, smoothstep(60., 900., dist)) * clamp(uW.x * .8 + .35, .2, 1.5) * cal;
  vec2 w1 = texture2D(tW, p * .043 + vec2(t * .019, t * .011)).rg - .5, w2 = texture2D(tW, p * .117 - vec2(t * .027, -t * .016)).rg - .5, w3 = texture2D(tW, p * .013 + vec2(-t * .006, t * .008)).rg - .5; vec2 nn = (w1 * .9 + w2 * .65 * (1. - smoothstep(30., 200., dist)) + w3 * .9) * 2.;
  N = normalize(N + vec3(nn.x, 0., nn.y) * ns);
  vec3 L = uSun; float sh = worldSun(vP + vec3(0., .1, 0.)); bool under = uG[9].w > .5;
  if (under) { vec3 n = -N; float cv = max(dot(V, n), 0.); vec3 rf = refract(-V, n, 1.33); float win = smoothstep(.60, .74, cv + nn.x * .16); vec3 sk = skyAt(length(rf) > .1 ? rf : vec3(0., 1., 0.)) + uSunC * pow(max(dot(length(rf) > .1 ? rf : vec3(0., 1., 0.), L), 0.), 300.) * 6.; vec3 wc = uG[13].rgb * uG[16].x; vec3 c = mix(wc * 1.15 + .04 * nn.x, sk * vec3(.7, .95, 1.) + wc * .25, win); vec4 fg = fogOf(vP - vec3(0., .05, 0.), cameraPosition); c = mix(c, fg.rgb, fg.a); gl_FragColor = vec4(c, 1.); return; }
  float nv = max(dot(N, V), .0); float F = .02 + .98 * pow(1. - nv, 5.); F = min(F, .86); F *= smoothstep(.0, .22, dep) * (1. - .25 * smoothstep(300., 2500., dist)); vec3 R = reflect(-V, N); float flat_ = 1. - smoothstep(.3, 3., abs(vP.y - uG[19].y)); vec3 rc = envRefl(R, vP, N, flat_);
  vec3 Hh = normalize(V + L); float nh = max(dot(N, Hh), 0.); float glit = pow(nh, mix(900., 260., smoothstep(40., 600., dist))) * mix(9., 3.2, smoothstep(40., 600., dist)); vec3 spec = uSunC * glit * sh * (.03 + F) * 2.6; spec = min(spec, vec3(26.));
  vec3 scat = uG[13].rgb * uG[16].x; float crest = clamp(vH * .55 + .25, 0., 1.); float thru = pow(max(dot(-V, L), 0.), 3.) * .8 + .22; vec3 sss = uSh * (uSunC * .10 * sh * thru * crest + uG[16].x * .05 * crest) * cal;
  // foam at the shore, on crests and in the churn behind a tsunami front
  float fl = dot(p, uG[12].xy) - uG[12].z; float churn = uG[12].z > -9000. ? smoothstep(-190., -8., fl) * step(fl, 6.) : 0.;
  float n1 = texture2D(tW, p * .075 + nn * .02 + vec2(t * .012, 0.)).b, n2 = texture2D(tCl, p * .055 + vec2(0., t * .006)).a; float pat = smoothstep(.36, .82, n1) * .7 + n2 * .55;
  float lap = sin(dep * 2.6 - t * 1.15 + n1 * 3.); float shore = smoothstep(1.7, .02, dep) * (.45 + .55 * smoothstep(.1, .95, lap)) + smoothstep(.34, .0, dep) * .8; float cr = smoothstep(.62, 1.25, vH + (n1 - .4) * .8) * uW.x; float fo = clamp((shore * pat * 1.5 + shore * shore * .35 + cr * pat * 1.3) * uW.y + churn * (pat * 1.3 + .22), 0., 1.) * step(uMode == 2 ? 2. : 0., 1.); if (uMode == 2) fo = 0.;
  float dv = max(dot(N, L), 0.); vec3 fc = uFoam * (uSunC * (.25 + .75 * dv) * sh * .26 + skyAt(vec3(0., 1., 0.)) * .75);
  vec3 col = rc * F + spec + sss; float a = clamp(F + dot(sss, vec3(.2)), 0., 1.);
  if (uMode == 2) { float al = smoothstep(.52, .66, texture2D(tCl, p * .021).r * .7 + texture2D(tCl, p * .16).b * .33); vec3 ac = vec3(.075, .11, .022) * (.6 + texture2D(tCl, p * .9).b) * (uSunC * .3 * sh * dv + skyAt(vec3(0., 1., 0.)) * .8); col = mix(col, ac, al * .86); a = mix(a, 1., al * .86); }
  if (uMode == 3) { float gl = pow(clamp(n2 * .9 + crest * .25, 0., 1.), 2.); col += uSh * gl * .75; a = min(1., a + gl * .35); }
  if (uMode == 5) { float ck = smoothstep(.35, .9, n2); vec3 ic = mix(vec3(.55, .72, .82), vec3(.9, .95, 1.), ck) * (uSunC * .24 * sh * dv + skyAt(vec3(0., 1., 0.)) * .7); col = mix(col, ic, .72); a = mix(a, 1., .82); }
  if (uMode == 4 || uMode == 6 || uMode == 7) { vec3 bc = uWc.rgb; float r1 = texture2D(tCl, p * .012 + t * .002).r, r2 = texture2D(tCl, p * .05 - t * .004).b; float li = clamp(dv * (.55 + .8 * r1) * (.7 + .5 * r2), 0., 1.5); vec3 c = bc * (uSunC * .30 * sh * li + skyAt(vec3(0., 1., 0.)) * .8 * (.6 + r1 * .7)); col = c; a = uMode == 4 ? smoothstep(-.3, 5., dep + r1 * 3.) * .97 : smoothstep(0., .5, dep); fo *= uMode == 4 ? 0. : .5; }
  col = mix(col, fc, fo); a = mix(a, 1., fo);
  float ed = smoothstep(-.02, .10, dep); col *= ed; a *= ed; vec4 fg = fogOf(vP, cameraPosition); 
  float bgk = 1. - a; col = mix(col, fg.rgb * a, fg.a); gl_FragColor = vec4(col, a);
}`;

// ---------------------------------------------------------------- the wave itself
const MATS = {
  water: { c: 0x0c4250, c2: 0x3fb7a6, foam: 0xf4f8fa, em: 0 }, sand: { c: 0xa8763f, c2: 0xd9a869, foam: 0xe4c08c, em: 0, dry: 1 }, lava: { c: 0x2a0a04, c2: 0xff5a10, foam: 0xffb347, em: 1, dry: 1 }, mud: { c: 0x3a2213, c2: 0x6b4527, foam: 0x8d6b4b, em: 0, dry: .6 },
  snow: { c: 0xb9c9dc, c2: 0xe9f1fb, foam: 0xffffff, em: 0, dry: 1 }, cloud: { c: 0xb7c0d2, c2: 0xf0f2f8, foam: 0xffffff, em: 0, dry: 1 }, glow: { c: 0x10203f, c2: 0x37e0c8, foam: 0xb8fff0, em: .35 }, dust: { c: 0x75706a, c2: 0xaaa59c, foam: 0xc9c4ba, em: 0, dry: 1 }, blood: { c: 0x3a0610, c2: 0x9c1f2e, foam: 0xe7a6a6, em: 0 }, gold: { c: 0x6e4710, c2: 0xffc642, foam: 0xfff0b8, em: .12 }
};
export class Tsunami {
  constructor(engine, kind = 'water') {
    this.e = engine; const ns = [26, 34, 48, 64][Q.level], nl = [100, 144, 220, 280][Q.level], P = [], X = []; for (let l = 0; l <= nl; l++) for (let s = 0; s <= ns; s++) P.push(l / nl * 2 - 1, s / ns, 0);
    for (let l = 0; l < nl; l++) for (let s = 0; s < ns; s++) { const a = l * (ns + 1) + s; X.push(a, a + 1, a + ns + 1, a + 1, a + ns + 2, a + ns + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(X);
    const m = MATS[kind] ?? MATS.water, C = h => new THREE.Color(h); this.kind = kind;
    this.uni = { ...shared, tW: { value: waterNormals(engine.renderer) }, uA: { value: new THREE.Vector4(0, 22, 420, 12) }, uD: { value: new THREE.Vector4(1, 0, 0, 1) }, uC1: { value: C(m.c) }, uC2: { value: C(m.c2) }, uCf: { value: C(m.foam) }, uK: { value: new THREE.Vector4(m.em, m.dry ?? 0, 1, 0) } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.uni, side: THREE.DoubleSide, transparent: true, vertexShader: glslHead(true) + TV, fragmentShader: glslHead() + TFs })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.visible = false; this.st = 1040 / nl;
  }
  // a wall of water 1040 m long that keeps its middle beside the camera
  set(front, height, level, dx, dz, vis, side = 0) { const u = this.uni; u.uA.value.set(front, height, 520, level); u.uD.value.set(dx, dz, Math.round(side / this.st) * this.st, vis); this.mesh.visible = vis > .01; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
const TV = /* glsl */`
uniform vec4 uA, uD; varying vec3 vP, vN; varying vec2 vS;
vec3 prof(float l, float s){ // s: 0 toe in front → .55 crest → 1 back
  float q = l + uD.z / uA.z; float n1 = texture2D(tCl, vec2(q * 1. + uTime * .006, uTime * .004)).r, n2 = texture2D(tCl, vec2(q * 4.2 - uTime * .012, .3 + uTime * .01)).b; float H = uA.y * (.80 + .42 * (n1 - .3) + .16 * (n2 - .5)) * (1. - .45 * pow(abs(l), 4.)); float curl = .5 + 1.1 * n2; float x, y;
  if (s < .5) { float k = s / .5; float a = k * 1.5708; x = mix(30., 5., sin(a)) ; y = H * (1. - cos(a)) * .93; y = max(y, 0.); }
  else if (s < .62) { float k = (s - .5) / .12; float a = k * 3.1416; x = 5. + curl * 5.5 * sin(a * .8) - k * 3.; y = H * (.93 + .09 * sin(a * .5 + .3) - (k > .7 ? 0. : 0.)); }
  else { float k = (s - .62) / .38; x = mix(2., -120., k * k); y = mix(H, uA.w, 1. - pow(1. - k, 2.2)); }
  float wob = (texture2D(tCl, vec2(q * 6.8, s * 1.3 - uTime * .05)).b - .5); x += wob * 3.; y += wob * 1.6 * smoothstep(0., .3, s); return vec3(x, y, l * uA.z + uD.z); }
void main(){ float l = position.x, s = position.y; vec3 a = prof(l, s), b = prof(l + .004, s), c = prof(l, min(1., s + .012)), d = prof(l, max(0., s - .012)); vec3 T = b - a, U = c - d; vec3 n = normalize(cross(U, T)); vec2 D = uD.xy, Pp = vec2(-D.y, D.x); float base = uG[8].z > -500. ? uG[8].z : 0.;
  vec2 o = D * (uA.x + a.x) + Pp * a.z; vP = vec3(o.x, base + a.y * uD.w - (1. - uD.w) * 3., o.y); vN = vec3(D.x * n.x + Pp.x * n.z, n.y, D.y * n.x + Pp.y * n.z); if (vN.y < 0. && s > .62) vN = -vN; vS = vec2(l * uA.z, s); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`;
const TFs = /* glsl */`
uniform sampler2D tW; uniform vec4 uA, uD, uK; uniform vec3 uC1, uC2, uCf; varying vec3 vP, vN; varying vec2 vS;
#define uSunC uG[2].rgb
void main(){
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN); if (dot(N, V) < 0.) N = -N; float s = vS.y, t = uTime; vec2 u = vec2((vS.x + uD.z) * .05, s * 1.9); float up = t * .22;
  vec4 a = texture2D(tW, u * vec2(1., 1.) - vec2(0., up)), b = texture2D(tW, u * 2.7 + vec2(t * .02, -up * 1.7)), c = texture2D(tCl, u * .6 - vec2(0., up * .5)); vec2 d = (a.rg + b.rg - 1.); vec2 D = uD.xy; N = normalize(N + (vec3(-D.y, 0., D.x) * d.x + vec3(0., 1., 0.) * d.y) * .8);
  vec3 L = uSun; float sh = mix(1., worldSun(vP), .6), nl = max(dot(N, L), 0.), nv = max(dot(N, V), 0.); vec3 amb = skyAt(vec3(0., 1., 0.)) * .8 + uG[14].rgb * .4; float crest = smoothstep(.30, .52, s) * smoothstep(.75, .56, s), toe = smoothstep(.13, .0, s);
  float str = smoothstep(.34, .85, a.b * .7 + b.b * .5 + crest * .35 + toe * .4); float fo = clamp(crest * (.35 + str) + toe * (.5 + str) + str * .42 + smoothstep(.6, .9, s) * str * .6, 0., 1.);
  float thin = smoothstep(.16, .5, s) * smoothstep(.66, .5, s); vec3 body = mix(uC1, uC2, thin * (.25 + .75 * pow(max(dot(-V, L), 0.), 2.)) + .10); vec3 col;
  if (uK.y > .5) { float r = c.r * .6 + b.b * .5; vec3 al = mix(uC1, uC2, clamp(r * 1.2 - .1 + crest * .3, 0., 1.)); col = al * (uSunC * .30 * sh * (nl * .8 + .2) + amb); col = mix(col, uCf * (uSunC * .28 * (nl * .6 + .4) * sh + amb), fo * .55); }
  else { float F = .02 + .98 * pow(1. - nv, 5.); vec3 R = reflect(-V, N); vec3 rc = skyAt(normalize(vec3(R.x, abs(R.y) + .02, R.z))); vec3 H = normalize(V + L); col = body * (uSunC * .22 * sh * (.35 + nl * .5 + thin * .8) + amb * .8); col = mix(col, rc, min(F, .7)); col += uSunC * pow(max(dot(N, H), 0.), 180.) * 1.3 * sh; col = mix(col, uCf * (uSunC * .27 * (nl * .7 + .3) * sh + amb), fo); }
  if (uK.x > 0.) { float h = smoothstep(.35, .8, c.r * .5 + b.b * .55 + crest * .25); col += mix(vec3(1., .08, .01), vec3(3.4, 1.2, .2), h) * h * h * uK.x * 2.6 * mix(vec3(1.), uC2 * 1.2, step(uK.x, .9)); }
  vec4 fg = fogOf(vP, cameraPosition); col = mix(col, fg.rgb, fg.a * .92); float edge = smoothstep(1., .82, s) * smoothstep(uA.z, uA.z * .86, abs(vS.x)); gl_FragColor = vec4(col, edge * uD.w); }`;
