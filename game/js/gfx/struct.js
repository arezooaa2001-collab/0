// Buildings and other man-made things: everything goes into a few merged meshes that share one
// material. Each vertex says which photo texture it uses; special numbers mean windows, glass,
// painted metal or glowing signs. Solid parts register their own collision shapes.
import * as THREE from '../vendor/three.js';
import { extend, Q } from './globals.js';
import { textureArray, texMeta } from './textures.js';
import { Geo, vec } from '../core/geo.js';
import { RNG, TAU, clamp, lerp } from '../core/util.js';

export const SP = { city: 32, ruin: 33, paint: 34, metal: 35, glass: 36, neon: 37, cloth: 38, crystal: 39, holo: 40, skin: 41 };
const hex = c => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };

export async function structMaterial(engine, base, ids) {
  const meta = await texMeta(base), sz = [256, 512, 512, 1024][Q.level], [a, n] = await Promise.all([textureArray(engine.renderer, base, ids, 'c', sz), textureArray(engine.renderer, base, ids, 'n', sz)]);
  const L = Array.from({ length: 16 }, (_, i) => { const m = meta[ids[i]] ?? meta[ids[0]]; return new THREE.Vector4(m.rough, m.b === 'r' ? 1 : 0, 0, 1 / m.m); });
  const u = { tSA: { value: a }, tSN: { value: n }, uSL: { value: L } };
  const m = extend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 'struct', sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aE; varying vec2 vE, vSu; varying vec3 vLo; uniform vec4 uG[20];').replace('#include <begin_vertex>', `#include <begin_vertex>
 vE = aE; vSu = uv; vLo = position;
 if (aE.x > 37.5 && aE.x < 38.5 && aE.y > .001) { // cloth: the value says how freely it moves in the wind
   vec3 q = (modelMatrix * vec4(position, 1.)).xyz, n = objectNormal; float t = uG[0].x, s = .4 + min(uG[6].z, 2.); if (n.x * .93 + n.z * .37 < 0.) n = -n;
   transformed += n * aE.y * s * .30 * (sin(t * (2.6 + s) - aE.y * 3.4 + q.x * .31 + q.z * .27) + .45 * sin(t * 5.7 - aE.y * 6.1 + q.y * 1.4)); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; varying vec2 vE, vSu; varying vec3 vLo; uniform sampler2DArray tSA, tSN; uniform vec4 uSL[16];').replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + FS)
      .replace('#include <map_fragment>', 'vec3 sN, sEm; float sRo, sMe; vec3 sGeo = inverseTransformDirection(normalize(vNormal) * (gl_FrontFacing ? 1. : -1.), viewMatrix); structSurface(diffuseColor.rgb, vColor, sGeo, sN, sRo, sMe, sEm); totalEmissiveRadiance += sEm;').replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sRo;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMe;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(sN, 0.)).xyz); vec3 nonPerturbedNormal = normal;').replace('#include <normal_fragment_maps>', '');
  });
  m.userData.ids = ids; m.userData.meta = meta; m.userData.free = () => { a.userData.free(); n.userData.free(); m.dispose(); }; return m;
}
const FS = /* glsl */`
float sh1(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void structSurface(out vec3 col, vec3 tint, vec3 G0, out vec3 N, out float ro, out float me, out vec3 em){
  float L = floor(vE.x + .5); vec3 p = vFogW; em = vec3(0.); me = 0.; N = G0; vec3 d1 = dFdx(p), d2 = dFdy(p); vec2 u1 = dFdx(vSu), u2 = dFdy(vSu); vec3 a = cross(d2, G0), b = cross(G0, d1); vec3 T = a * u1.x + b * u2.x, B = a * u1.y + b * u2.y; float iv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12)); T *= iv; B *= iv;
  vec4 st = texture2D(tCl, vLo.xz * .037 + vLo.y * .021), s2 = texture2D(tCl, vec2(vLo.x + vLo.z, vLo.y * .35) * .09); // stains stay on things that travel
  if (L < 31.5) { int i = int(L); float k = uSL[i].w; vec2 u = vSu * k; vec3 c = textureGrad(tSA, vec3(u, L), u1 * k, u2 * k).rgb; vec4 n = textureGrad(tSN, vec3(u, L), u1 * k, u2 * k); vec2 nx = n.xy * 2. - 1.; N = normalize(T * nx.x * 1.15 + B * nx.y * 1.15 + G0 * sqrt(max(.05, 1. - dot(nx, nx)))); ro = uSL[i].y > .5 ? n.z : uSL[i].x; col = c * tint * (.80 + .42 * st.r); col *= 1. - .30 * smoothstep(.5, .85, s2.b) * (1. - abs(G0.y)); em = col * vE.y; return; }
  int m = int(L) - 32; float gy = abs(G0.y);
  if (m == 0 || m == 1) {
    if (gy > .7) { col = vec3(.09, .09, .095) * (.7 + .6 * st.r); ro = .85; return; }
    vec2 cs = vec2(3.2, 3.5), g = vSu / cs, id = floor(g), f = fract(g); float bid = floor(vE.y * 97.); float r = sh1(id + bid), r2 = sh1(id * 1.7 + bid + 5.), rf = sh1(vec2(id.y, bid)); vec2 q = abs(f - vec2(.5, .53)); vec2 hw = vec2(.37 + .08 * step(.5, fract(bid * .37)), .33); vec2 fw = fwidth(g) * .75; float win = smoothstep(hw.x + fw.x, hw.x - fw.x, q.x) * smoothstep(hw.y + fw.y, hw.y - fw.y, q.y); float gl0 = step(3.4, vSu.y);
    vec3 wall = tint * (.75 + .5 * st.r) * (1. - .45 * smoothstep(.45, .8, s2.b)); float sl = smoothstep(.06, .03, min(f.y, 1. - f.y)); wall *= 1. - .35 * sl; col = wall; ro = .78;
    vec3 V = normalize(p - cameraPosition); vec3 v = vec3(dot(V, T), dot(V, B), -dot(V, G0));
    if (m == 0) { // lit rooms behind glass, seen with depth
      vec2 rp = (f - .5) * cs; vec3 rd = vec3(v.xy, max(v.z, .05)); vec3 rs = vec3(cs * .5, 3.6); vec3 t3 = vec3((sign(rd.xy) * rs.xy - rp) / (abs(rd.xy) + 1e-4) * sign(rd.xy) * sign(rd.xy), rs.z / rd.z); t3.xy = (rs.xy - sign(rd.xy) * rp) / (abs(rd.xy) + 1e-4); float t = min(min(t3.x, t3.y), t3.z); vec3 h = vec3(rp, 0.) + rd * t; float back = step(t3.z, min(t3.x, t3.y)), ce = step(t3.y, min(t3.x, t3.z));
      vec3 lc = r2 < .52 ? vec3(1., .70, .40) : r2 < .74 ? vec3(.72, .86, 1.) : r2 < .88 ? vec3(1., .32, .62) : vec3(.25, .85, .95); float on = step(.42, r) * step(.12, rf); vec3 rc = mix(vec3(.55), vec3(.35 + .4 * r2, .38, .42), back); rc *= .35 + .65 * smoothstep(3.8, .3, h.z) + ce * step(0., rd.y) * smoothstep(.9, .2, abs(h.x)) * 1.6; float blind = step(.72, sh1(id + 31. + bid)); float bl = blind * step(fract(f.y * 14.), .75) * step(.35, f.y); rc = mix(rc, vec3(.45) * (.6 + .4 * r), bl * .85); float fur = back * step(h.y, -.6 + .5 * r2) * .7; rc *= 1. - fur;
      em = win * on * lc * rc * .85; col = mix(wall, vec3(.012, .015, .02), win); ro = mix(ro, .06, win); me = 0.; em += win * (1. - on) * vec3(.004, .006, .01); }
    else { float br = step(.35, r); float hole = win * smoothstep(.2, .32, r2 * .5 + .5 * texture2D(tCl, vSu * .11).b); vec3 dk = mix(vec3(.012), vec3(.10, .12, .13), (1. - br) * .6); col = mix(wall, dk, win); ro = mix(.9, .12, win * (1. - br)); float mo = smoothstep(.52, .75, st.r + .25 * s2.g - .1 * f.y); col = mix(col, vec3(.10, .13, .045) * (.6 + st.b), mo * (1. - win) * .75); col = mix(col, vec3(.26, .13, .06), smoothstep(.62, .8, s2.b) * .5 * (1. - win)); }
    return; }
  if (m == 2) { col = tint * (.84 + .3 * st.r); ro = .55 + .2 * st.b; col = mix(col, vec3(.20, .10, .05), smoothstep(.66, .82, s2.b + .15 * st.g) * vE.y); }
  else if (m == 3) { col = tint * (.85 + .25 * st.r); ro = .26 + .28 * st.b; me = .92; }
  else if (m == 4) { col = tint * .3; ro = .05; me = .0; em = tint * vE.y; }
  else if (m == 5) { col = tint * .1; ro = .4; float fl = vE.y < 0. ? step(.12, fract(sin(floor(uTime * 9.) * 12.9) * 43758.5)) : 1.; em = tint * abs(vE.y) * fl; }
  else if (m == 6) { col = tint * (.8 + .4 * st.r) * (.92 + .16 * sin(vSu.x * 220.) * sin(vSu.y * 220.)); ro = .88; }
  else if (m == 7) { vec3 V = normalize(cameraPosition - p); float fl = pow(1. - abs(dot(V, G0)), 2.); float vn = texture2D(tCl, vLo.xy * .13 + vLo.z * .11 + V.xz * .12).a; col = tint * (.35 + .5 * vn); ro = .07; em = tint * vE.y * (.18 + .55 * vn * vn + .9 * fl); }
  else if (m == 8) { float sc = .7 + .3 * sin(p.y * 40. - uTime * 6.); col = vec3(0.); ro = 1.; em = tint * vE.y * sc; }
  else { float vn = texture2D(tCl, vSu * .16).g; col = tint * (.55 + .8 * vn); ro = .38; em = tint * vE.y * smoothstep(.35, .1, vn); }
}`;

const NEARBY = { ashlar: 0xb29d7a, masonry: 0x6f675c, stone: 0x7e7a72, planks: 0x7a5c40, bark: 0x645b47, plaster: 0xc9bfa6, slate: 0x4a5058, tile: 0x97532d, brick: 0x836654, concrete: 0x807a70, rust: 0x76503a, tread: 0x5c5f62, snow: 0xe8edf2, dry: 0xa18a55, rock: 0x7a6d5e, dark: 0x3c3733 };
export class Struct {
  constructor(engine, meta, phys, seed = 1) { this.e = engine; this.meta = meta; this.ids = []; this.mt = null; this.ms = []; this.ph = phys; this.R = new RNG(seed); this.cells = new Map(); this.group = new THREE.Group(); this.tr = [[0, 0, 0, 0]]; this.g = null; this.cs = 72; this.lib = []; this.solo = null; this.pad = new Geo(8000); this.fine = []; }
  // start an object at a place; it is drawn on a work sheet and then goes to the mesh of that part of
  // the map (or its own mesh). Small things have meshes of their own that are only shown from near
  begin(x, y, z, yaw = 0, own = false) { this.depth = (this.depth ?? 0) + 1; if (this.depth === 1) { this.o0 = [x, z]; this.g = own ? this.solo = new Geo(3000) : this.pad; this.reg = []; } this.shift(x, y, z, yaw); return this; }
  end() { this.unshift(); if (--this.depth === 0) { if (this.g === this.pad) this.file(); this.g = null; this.solo = null; } return this; }
  file() { const g = this.pad; if (g.ni) { const s = g.span(), [x, z] = this.o0, far = Math.max(Math.abs(x), Math.abs(z)) > 430, cs = far ? 260 : this.cs, k = (far ? 'w' : Math.max(...s) < 5.6 ? 'f' : 'b') + Math.floor(x / cs) + ',' + Math.floor(z / cs); (this.cells.get(k) ?? this.cells.set(k, new Geo(4000)).get(k)).append(g); } g.nv = g.ni = 0; }
  cull(c) { const o = this.c0 ??= new THREE.Vector3(1e9, 0, 0); if ((o.x - c.x) ** 2 + (o.z - c.z) ** 2 < 20) return; o.copy(c); const r = [90, 135, 210, 330][Q.level]; for (const m of this.fine) { const b = m.geometry.boundingSphere; m.visible = Math.hypot(b.center.x - c.x, b.center.y - c.y, b.center.z - c.z) - b.radius < r; } }
  shift(x, y, z, yaw = 0) { const [a, b, c, w] = this.tr.at(-1), cs = Math.cos(w), sn = Math.sin(w); this.tr.push([a + x * cs + z * sn, b + y, c - x * sn + z * cs, w + yaw]); if (!(this.solo && this.tr.length === 2)) this.g.at(x, y, z, yaw); else this.g.at(0, 0, 0, 0); return this; }
  unshift() { this.tr.pop(); this.g.pop(); return this; }
  world(x, y, z) { const [a, b, c, w] = this.tr.at(-1), cs = Math.cos(w), sn = Math.sin(w); return vec(a + x * cs + z * sn, b + y, c - x * sn + z * cs); }
  get yaw() { return this.tr.at(-1)[3]; }
  // choose the surface: a photo texture (hex colour sets its average tone) or a special one
  m(name, c, e = 0) { const g = this.g; if (name in SP) { g.ex = [SP[name], e]; g.col = c == null ? [.6, .6, .6] : hex(c); } else { let i = this.ids.indexOf(name); if (i < 0 && !this.mt && this.ids.length < 16) i = this.ids.push(name) - 1; if (i < 0) return this.m('paint', c ?? NEARBY[name] ?? 0x888888, e); const mean = this.meta[name].mean; g.ex = [i, e]; if (c == null) g.col = [1, 1, 1]; else { const h = hex(c); g.col = h.map((v, k) => v / mean[k]); } } return this; }
  solid(x, y0, z, w, h, d, yaw = 0, o = {}) { if (!this.ph) return null; const p = this.world(x, y0, z); const c = this.ph.add({ k: 'b', x: p.x, z: p.z, y0: p.y, y1: p.y + h, hx: w / 2, hz: d / 2, yaw: this.yaw + yaw, ...o, ...(o.ramp ? { ramp: o.ramp.map(v => p.y + v) } : {}) }); this.reg.push(c); return c; }
  round(x, y0, z, r, h, o = {}) { if (!this.ph) return null; const p = this.world(x, y0, z); const c = this.ph.add({ k: 'c', x: p.x, z: p.z, y0: p.y, y1: p.y + h, r, ...o }); this.reg.push(c); return c; }
  box(x, y, z, w, h, d, o = {}) { this.g.box(x, y, z, w, h, d, o); if (o.c) this.solid(x, y, z, w, h, d, o.rot ?? 0, typeof o.c === 'object' ? o.c : {}); return this; }
  cyl(x, y, z, r, h, seg = 12, o = {}) { this.g.cyl(x, y, z, r, h, seg, o); if (o.c) this.round(x, y, z, Math.max(r, o.r0 ?? r), h); return this; }
  lathe(x, y, z, prof, seg = 20, o = {}) { this.g.lathe(x, y, z, prof, seg, o); if (o.c) this.round(x, y + prof[0][1], z, typeof o.c === 'number' ? o.c : Math.max(...prof.map(p => p[0])), prof.at(-1)[1] - prof[0][1]); return this; }
  // square bar between two points
  beam(a, b, t = .2, t2 = t) { const A = vec(...a), B = vec(...b), d = B.clone().sub(A), l = d.length(); d.normalize(); const q = new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), d); this.g.push(new THREE.Matrix4().compose(A, q, vec(1, 1, 1))); this.g.box(0, 0, 0, t, l, t2, { top: true, bottom: true }); this.g.pop(); return this; }
  rod(a, b, r = .05, seg = 6) { this.g.bar(vec(...a), vec(...b), r, seg); return this; }
  tube(pts, r, seg = 8, o) { const p = pts.map(q => Array.isArray(q) ? vec(...q) : q); this.g.tube(p, typeof r === 'number' ? p.map(() => r) : r, seg, o); return this; }
  // flat polygon given as points around its edge
  poly(pts, o = {}) { const v = pts.map(p => vec(...p)); if (v.length === 4) this.g.quad(...v, o); else { const n = vec().crossVectors(v[1].clone().sub(v[0]), v[2].clone().sub(v[0])).normalize(), t = v[1].clone().sub(v[0]).normalize(), b = vec().crossVectors(n, t); const id = v.map((p, i) => { const q = p.clone().sub(v[0]), [a, e] = o.uv ? o.uv(pts[i]) : [q.dot(t), q.dot(b)]; return this.g.vert(p.x, p.y, p.z, n.x, n.y, n.z, a, e, o.k ?? 1); }); for (let i = 1; i < id.length - 1; i++) this.g.tri(id[0], id[i], id[i + 1]); } return this; }
  slab(pts, th) { this.poly(pts); const n = pts.length; const lo = pts.map(p => [p[0], p[1] - th, p[2]]); this.poly([...lo].reverse(), { k: .6 }); for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.poly([lo[i], lo[j], pts[j], pts[i]]); } return this; }
  gable(x, y, z, w, d, h, o = {}) { const v = o.over ?? .5, t = o.t ?? .16, W = w / 2 + v, D = d / 2 + v, k = h / (w / 2), yl = y - v * k; this.slab([[x - W, yl, z + D], [x, y + h, z + D], [x, y + h, z - D], [x - W, yl, z - D]].map(p => p), t); this.slab([[x, y + h, z + D], [x + W, yl, z + D], [x + W, yl, z - D], [x, y + h, z - D]], t); if (o.wall) { this.m(...o.wall); this.poly([[x - w / 2, y, z + d / 2 - .02], [x + w / 2, y, z + d / 2 - .02], [x, y + h - t, z + d / 2 - .02]]); this.poly([[x + w / 2, y, z - d / 2 + .02], [x - w / 2, y, z - d / 2 + .02], [x, y + h - t, z - d / 2 + .02]]); } return this; }
  // four-sided roof; curl bends the eaves upwards like East Asian roofs
  hip(x, y, z, w, d, h, o = {}) {
    const v = o.over ?? .6, n = o.curl ? 7 : 1, cu = o.curl ?? 0, W = w / 2 + v, D = d / 2 + v, rx = o.ridge ?? Math.max(0, (w - d) / 2 * .9), g = this.g; const sec = t => { const s = 1 - t; return y + h * (cu ? Math.pow(t, 1 + cu * .55) : t); };
    const lay = t => { const s = 1 - t, X = lerp(rx + .02, W, s), Z = lerp(.02, D, s); return [X, Z, sec(t)]; };
    for (let i = 0; i < n; i++) { const [x0, z0, y0] = lay(i / n), [x1, z1, y1] = lay((i + 1) / n), up = c => cu * .28 * (1 - c) ** 3; const u0 = up(i / n), u1 = up((i + 1) / n); const side = (a0, a1, b0, b1, m) => { const q = 6; for (let j = 0; j < q; j++) { const f = j / q * 2 - 1, k = (j + 1) / q * 2 - 1, e = t => Math.abs(t) ** 3; g.quad(vec(...m(f * a0, y0 + u0 * e(f), b0)), vec(...m(k * a0, y0 + u0 * e(k), b0)), vec(...m(k * a1, y1 + u1 * e(k), b1)), vec(...m(f * a1, y1 + u1 * e(f), b1)), { u0: f * a0, v0: i * .6 }); } }; side(x0, x1, z0, z1, (a, b, c) => [x + a, b, z + c]); side(x0, x1, z0, z1, (a, b, c) => [x - a, b, z - c]); side(z0, z1, x0, x1, (a, b, c) => [x + c, b, z - a]); side(z0, z1, x0, x1, (a, b, c) => [x - c, b, z + a]); }
    g.quad(vec(x - W, y - .02, z - D), vec(x + W, y - .02, z - D), vec(x + W, y - .02, z + D), vec(x - W, y - .02, z + D), { k: .35 }); return this;
  }
  // steps rise towards +z, with a negative run towards -z
  stairs(x, y, z, w, h, run, o = {}) { if (run < 0) { this.shift(x, y, z, Math.PI); this.stairs(0, 0, 0, w, h, -run, o); return this.unshift(); } const n = Math.max(2, Math.round(h / .22)), r = run / n; for (let i = 0; i < n; i++) this.g.box(x, y, z - run / 2 + r * (i + .5) + 0, w, h * (i + 1) / n, r, {}); this.solid(x, y, z, w, h, run, 0, { ramp: [.05, h] }); return this; }
  ladder(x, z, y0, y1, o = {}) { const w = .32; for (const s of [-1, 1]) this.g.box(x + s * w, y0, z, .07, y1 - y0 + 1.05, .07); for (let y = y0 + .3; y < y1 + .1; y += .34) this.g.box(x, y, z, w * 2, .05, .05, { bottom: true }); const p = this.world(x, y0, z); const l = { x: p.x, z: p.z, y0: p.y, y1: p.y + (y1 - y0), yaw: this.yaw + (o.yaw ?? 0) }; (this.ladders ??= []).push(l); return l; }
  rail(x0, z0, x1, z1, y, o = {}) { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 1.3)), h = o.h ?? 1.05, a = Math.atan2(x1 - x0, z1 - z0), t = o.t ?? .07; for (let i = 0; i <= n; i++) this.g.box(lerp(x0, x1, i / n), y, lerp(z0, z1, i / n), t, h, t); for (const k of o.bars ?? [1, .52]) this.beam([x0, y + h * k, z0], [x1, y + h * k, z1], t * .9); this.solid((x0 + x1) / 2, y, (z0 + z1) / 2, .12, h, l, a, { rail: 1 }); return this; }
  crystal(x, y, z, h, r, tx = 0, tz = 0, seg = 6) { const g = this.g; g.at(x, y, z, this.R.next() * 6, tx, tz); const k = [r * .82, r, r * .93, 0], H = [-.4, h * .12, h * .78, h], P = []; for (let i = 0; i < 4; i++) { P.push([]); for (let s = 0; s < seg; s++) { const a = s / seg * TAU, q = 1 + .22 * Math.sin(s * 2.3 + h); P[i].push(vec(Math.cos(a) * k[i] * q, H[i] + (i === 2 ? Math.sin(s * 1.7) * r * .5 : 0), -Math.sin(a) * k[i] * q)); } } for (let i = 0; i < 3; i++) for (let s = 0; s < seg; s++) { const n = (s + 1) % seg; if (i === 2) { this._t(P[i][s], P[i][n], P[3][0]); } else g.quad(P[i][s], P[i][n], P[i + 1][n], P[i + 1][s]); } g.pop(); return this; }
  _t(a, b, c) { const n = vec().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize(), g = this.g; g.tri(g.vert(a.x, a.y, a.z, n.x, n.y, n.z, 0, 0), g.vert(b.x, b.y, b.z, n.x, n.y, n.z, 1, 0), g.vert(c.x, c.y, c.z, n.x, n.y, n.z, .5, 1)); }
  // wall with a round-headed (or pointed) opening
  arch(x, y, z, w, h, d, ow, oh, o = {}) { const g = this.g, n = 10, r = ow / 2, hs = oh - (o.point ? r * 1.25 : r), b = d / 2; const pts = []; pts.push([-r, 0]); for (let i = 0; i <= n; i++) { const a = Math.PI * (1 - i / n), px = Math.cos(a) * r, py = Math.sin(a) * r; pts.push([px, hs + (o.point ? (1 - Math.abs(px / r) ** 1.55) * r * 1.25 : py)]); } pts.push([r, 0]); g.at(x, y, z); for (const s of [1, -1]) { const Z = s * b, q = (a, b2, c, e) => s > 0 ? g.quad(a, b2, c, e, { u0: a.x, v0: a.y }) : g.quad(b2, a, e, c, { u0: -b2.x, v0: b2.y }); q(vec(-w / 2, 0, Z), vec(-r, 0, Z), vec(-r, h, Z), vec(-w / 2, h, Z)); q(vec(r, 0, Z), vec(w / 2, 0, Z), vec(w / 2, h, Z), vec(r, h, Z)); for (let i = 1; i < pts.length - 2; i++) { const [a, c] = [pts[i], pts[i + 1]]; const V = [vec(a[0], a[1], Z), vec(c[0], c[1], Z), vec(c[0], h, Z), vec(a[0], h, Z)]; const I = (s > 0 ? V : [V[1], V[0], V[3], V[2]]).map(p => g.vert(p.x, p.y, p.z, 0, 0, s, s * p.x, p.y)); g.tri(I[0], I[1], I[2]); g.tri(I[0], I[2], I[3]); } } for (let i = 0; i < pts.length - 1; i++) { const [a, c] = [pts[i], pts[i + 1]]; g.quad(vec(a[0], a[1], -b), vec(a[0], a[1], b), vec(c[0], c[1], b), vec(c[0], c[1], -b), { k: .62 }); } g.quad(vec(-w / 2, h, b), vec(w / 2, h, b), vec(w / 2, h, -b), vec(-w / 2, h, -b)); g.quad(vec(-w / 2, 0, -b), vec(-w / 2, 0, b), vec(-w / 2, h, b), vec(-w / 2, h, -b)); g.quad(vec(w / 2, 0, b), vec(w / 2, 0, -b), vec(w / 2, h, -b), vec(w / 2, h, b)); g.pop(); const sw = (w - ow) / 2; if (o.c !== false) { this.solid(x - (ow + sw) / 2, y, z, sw, h, d); this.solid(x + (ow + sw) / 2, y, z, sw, h, d); this.solid(x, y + oh, z, ow, h - oh, d); } return this; }
  // a piece with a mesh of its own, drawn around its own origin, also while something else is being built
  apart(draw, solid = false) {
    const L = ['glow', 'fires', 'smokes', 'ladders'], n = L.map(k => (this[k] ??= []).length), k = [this.g, this.solo, this.tr, this.depth, this.reg, this.ph, this.o0]; this.tr = [[0, 0, 0, 0]]; this.depth = 0; if (!solid) this.ph = null;
    this.begin(0, 0, 0, 0, true); draw(this); const mesh = this.mesh(), reg = this.reg; this.end(); [this.g, this.solo, this.tr, this.depth, this.reg, this.ph, this.o0] = k; mesh.geometry.computeBoundingSphere(); return Object.assign({ mesh, reg }, ...L.map((q, i) => ({ [q]: this[q].splice(n[i]) })));
  }
  // the same thing once more, for a second place
  twin(m) { const n = new THREE.Mesh(m.geometry, m.material); n.castShadow = n.receiveShadow = true; if (!this.mt) this.ms.push(n); return n; }
  mesh(g = this.solo) { const m = new THREE.Mesh(g.build(), this.mt ?? undefined); m.castShadow = m.receiveShadow = true; if (!this.mt) this.ms.push(m); return m; }
  // photo textures are fetched once it is known which ones are used
  async ready(base) { if (!this.ids.length) this.ids.push('planks'); this.mt = await structMaterial(this.e, base, this.ids); for (const m of this.ms) m.material = this.mt; this.ms.length = 0; return this.mt; }
  finish() { for (const [k, g] of this.cells) if (g.ni) { const m = this.mesh(g); m.geometry.computeBoundingSphere(); this.group.add(m); if (k[0] === 'f') this.fine.push(m); } this.cells.clear(); this.pad = new Geo(16); return this.group; }
  dispose() { this.group.traverse(o => o.geometry?.dispose()); this.mt?.userData.free(); }
}
