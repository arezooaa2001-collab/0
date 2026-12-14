// Shared helpers for the region pack «بادگیر / شهربازی / قلعه / درخت کهن» (badgir, carnival, fortress, bigtree).
//   Mk         fast, Kit-compatible builder: cached template geometry is transformed straight into typed arrays
//              (no per-part geometry allocations), one merged mesh per material; works with the buildings.js
//              helpers that take a Kit (lanternGeo, barrelAt, crateAt, sack, awning...).
//   frame      local frame of an island (u = right, v = toward the sea front) <-> world
//   install    put a builder result into the island (deco group or always-visible group) + colliders + night mats
//   glowPoints additive soft halos (lanterns, bulbs, fireflies) in ONE Points draw call, faded in at night
//   ride       small skippable "ride" cutscene (player attached to a moving seat, scripted camera)
//   dock       register a jetty so the ship can moor and the player can step off / board directly
//   npc        register + place a named NPC (dialogue portrait) with a custom interaction
// No outdoor THREE lights are ever created here: night glow is emissive materials + additive points.
import * as THREE from 'three';
import { mat, shaderTime } from '../../core/materials.js';
import { rng, jitterColor, clamp } from '../../core/util.js';
import { buildingMaterials, ctex } from '../../models/buildings.js';
import { NPCS } from '../data.js';

const PI = Math.PI;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UVS = { doorwood: 0.9, plaster: 0.33, roof: 0.42, wood: 0.7, planks: 0.4, stone: 0.4, rock: 0.22, straw: 0.6, snow: 0.35, metal: 0.8 };
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n3 = new THREE.Matrix3();
const _c = new THREE.Color(), _base = new THREE.Color();

// ---------------------------------------------------------------- templates (non-indexed, cached)
const TPL = new Map();
export function tpl(key, make) {
  let g = TPL.get(key);
  if (!g) { g = make(); if (g.index) g = g.toNonIndexed(); if (!g.attributes.normal) g.computeVertexNormals(); g.userData.tpl = key; TPL.set(key, g); }
  return g;
}
const q3 = (v) => Math.round(v * 1000) / 1000;

class Buf { // growable float buffer
  constructor(n = 4096) { this.a = new Float32Array(n); this.n = 0; }
  need(k) { if (this.n + k > this.a.length) { let L = this.a.length * 2; while (L < this.n + k) L *= 2; const b = new Float32Array(L); b.set(this.a.subarray(0, this.n)); this.a = b; } }
  view() { return this.a.slice(0, this.n); }
}

// ---------------------------------------------------------------- Mk: fast Kit
export class Mk {
  // o.remap: { key: 'otherKey' | ['otherKey', defaultColour] } folds materials together (fewer draw calls)
  constructor(seed = 1, o = {}) {
    this.remap = o.remap || null; this.r = rng(seed); this.M = buildingMaterials(); this.B = new Map(); this.group = new THREE.Group();
    this.colliders = []; this.doors = []; this.spots = {}; this.lights = []; this.night = new Set(); this.noShadow = new Set();
    this.xf = new THREE.Matrix4(); this.yaw = 0; this.stack = [];
  }
  push(x = 0, y = 0, z = 0, ry = 0) { this.stack.push([this.xf.clone(), this.yaw]); this.xf.multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)); this.yaw += ry; return this; }
  pushM(m) { this.stack.push([this.xf.clone(), this.yaw]); this.xf.multiply(m); return this; }
  pop() { const s = this.stack.pop(); this.xf = s[0]; this.yaw = s[1]; return this; }
  pt(x, y, z) { return V3(x, y, z).applyMatrix4(this.xf); }
  bucket(material) {
    let b = this.B.get(material);
    if (!b) { b = { pos: new Buf(), nor: new Buf(), uv: new Buf(4096 * 2 / 3), col: new Buf() }; this.B.set(material, b); if (material.userData && material.userData.nightIntensity != null) this.night.add(material); }
    return b;
  }
  // geo: template (tpl) or any geometry; o: p, r (YXZ), s, color, jit, shade(x,y,z,i), cfn(x,y,z,i), uv (scale|false), uo, vo, wonk
  add(m, geo, o = {}) {
    let key = typeof m === 'string' ? m : null;
    if (key && this.remap && this.remap[key]) { const rm = this.remap[key]; if (Array.isArray(rm)) { key = rm[0]; if (o.color == null) o = { ...o, color: rm[1] }; } else key = rm; }
    const material = key ? this.M[key] : m;
    let g = geo; if (!g.userData.tpl) { if (g.index) g = g.toNonIndexed(); if (!g.attributes.normal) g.computeVertexNormals(); }
    const P = g.attributes.position.array, N = g.attributes.normal.array; const n = P.length / 3;
    let sx = 1, sy = 1, sz = 1; if (o.s != null) { if (typeof o.s === 'number') sx = sy = sz = o.s; else { sx = o.s[0]; sy = o.s[1]; sz = o.s[2]; } }
    if (o.sc) { sx *= o.sc[0]; sy *= o.sc[1]; sz *= o.sc[2]; }
    const p = o.p || [0, 0, 0], rr = o.r || [0, 0, 0], w = o.wonk || 0, R = this.r;
    _e.set(rr[0] + (w ? (R() - 0.5) * w : 0), rr[1] + (w ? (R() - 0.5) * w : 0), rr[2] + (w ? (R() - 0.5) * w : 0), 'YXZ');
    _m4.compose(_p.set(p[0], p[1], p[2]), _q.setFromEuler(_e), _s.set(sx, sy, sz)); _m4.premultiply(this.xf);
    _n3.getNormalMatrix(_m4); const e = _m4.elements, ne = _n3.elements;
    const b = this.bucket(material); b.pos.need(n * 3); b.nor.need(n * 3); b.uv.need(n * 2); b.col.need(n * 3);
    const PA = b.pos.a, NA = b.nor.a, UA = b.uv.a, CA = b.col.a; let pi = b.pos.n, ui = b.uv.n;
    const us = o.uv === false ? 0 : (o.uv || (key && UVS[key]) || material.userData.uvs || 0); const uo = us ? (o.uo ?? R() * 3) : 0, vo = us ? (o.vo ?? R() * 3) : 0;
    const vc = !!material.vertexColors; const GUV = !us && g.attributes.uv ? g.attributes.uv.array : null;
    if (vc) { _base.set(o.color ?? 0xffffff); if (o.jit) jitterColor(_base, R, o.jit, _base); }
    const inv = !!o.inv; const ns = inv ? -1 : 1;
    for (let j = 0; j < n; j++) {
      const i = inv ? (j % 3 === 1 ? j + 1 : j % 3 === 2 ? j - 1 : j) : j; // inv: flip winding + normals (seen from inside)
      const i3 = i * 3; const px = P[i3], py = P[i3 + 1], pz = P[i3 + 2]; const nx = N[i3] * ns, ny = N[i3 + 1] * ns, nz = N[i3 + 2] * ns;
      PA[pi] = e[0] * px + e[4] * py + e[8] * pz + e[12]; PA[pi + 1] = e[1] * px + e[5] * py + e[9] * pz + e[13]; PA[pi + 2] = e[2] * px + e[6] * py + e[10] * pz + e[14];
      let wx = ne[0] * nx + ne[3] * ny + ne[6] * nz, wy = ne[1] * nx + ne[4] * ny + ne[7] * nz, wz = ne[2] * nx + ne[5] * ny + ne[8] * nz; const l = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1;
      NA[pi] = wx / l; NA[pi + 1] = wy / l; NA[pi + 2] = wz / l;
      const lx = px * sx, ly = py * sy, lz = pz * sz;
      if (us) { const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz); let u, v; if (ay >= ax && ay >= az) { u = lx; v = lz; } else if (ax >= az) { u = lz; v = ly; } else { u = lx; v = ly; } UA[ui] = u * us + uo; UA[ui + 1] = v * us + vo; }
      else if (GUV) { UA[ui] = GUV[i * 2]; UA[ui + 1] = GUV[i * 2 + 1]; } else { UA[ui] = 0; UA[ui + 1] = 0; }
      if (vc) { let c = _base; if (o.cfn) c = o.cfn(lx, ly, lz, i); const k = o.shade ? o.shade(lx, ly, lz, i) : 1; CA[pi] = c.r * k; CA[pi + 1] = c.g * k; CA[pi + 2] = c.b * k; }
      pi += 3; ui += 2;
    }
    b.pos.n = pi; b.nor.n = pi; b.col.n = pi; b.uv.n = ui;
    return this;
  }
  box(m, w, h, d, x, y, z, o = {}) { return this.add(m, tpl('box', () => new THREE.BoxGeometry(1, 1, 1)), { ...o, p: [x, y, z], s: [w, h, d] }); }
  cyl(m, rt, rb, h, x, y, z, o = {}) {
    const R = Math.max(rt, rb, 1e-4); const a = q3(rt / R), b = q3(rb / R); const seg = o.seg || 10; const open = !!o.open;
    const g = tpl(`cyl:${a}:${b}:${seg}:${open}`, () => new THREE.CylinderGeometry(a, b, 1, seg, 1, open));
    return this.add(m, g, { ...o, p: [x, y, z], s: [R, h, R] });
  }
  cone(m, r, h, x, y, z, o = {}) { return this.cyl(m, 0, r, h, x, y, z, o); }
  sph(m, r, x, y, z, o = {}) { const ws = o.ws || 8, hs = o.hs || 6; return this.add(m, tpl(`sph:${ws}:${hs}`, () => new THREE.SphereGeometry(1, ws, hs)), { ...o, p: [x, y, z], s: [r, r, r] }); }
  dome(m, r, x, y, z, o = {}) { const ws = o.ws || 14, hs = o.hs || 6; return this.add(m, tpl(`dome:${ws}:${hs}`, () => new THREE.SphereGeometry(1, ws, hs, 0, PI * 2, 0, PI / 2)), { ...o, p: [x, y, z], s: [r, r * (o.k ?? 1), r] }); }
  ico(m, r, x, y, z, o = {}) { const d = o.detail ?? 0; return this.add(m, tpl('ico:' + d, () => new THREE.IcosahedronGeometry(1, d)), { ...o, p: [x, y, z], s: [r, r, r] }); }
  torus(m, R, t, x, y, z, o = {}) { const rs = o.rs || 6, ts = o.ts || 16, arc = o.arc ?? PI * 2; const k = q3(t / R); return this.add(m, tpl(`tor:${k}:${rs}:${ts}:${q3(arc)}`, () => new THREE.TorusGeometry(1, k, rs, ts, arc)), { ...o, p: [x, y, z], s: [R, R, R] }); }
  beam(m, a, b, w, h, o = {}) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; const L = Math.hypot(dx, dy, dz);
    return this.add(m, tpl('box', () => new THREE.BoxGeometry(1, 1, 1)), { ...o, p: [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2], r: [-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), o.roll || 0], s: [w, h, L + (o.ext || 0)] });
  }
  rod(m, a, b, r, o = {}) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; const L = Math.hypot(dx, dy, dz); const seg = o.seg || 6; const k = q3((o.r2 ?? r) / r);
    const g = tpl(`rod:${k}:${seg}`, () => new THREE.CylinderGeometry(k, 1, 1, seg, 1, true).rotateX(PI / 2));
    return this.add(m, g, { ...o, p: [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2], r: [-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0], s: [r, r, L] });
  }
  tube(m, curve, r, o = {}) { return this.add(m, new THREE.TubeGeometry(curve, o.seg || 10, r, o.rs || 4, false), { ...o, uv: false }); }
  // gameplay data (in the current frame), same as Kit
  colBox(x, y, z, w, h, d, o = {}) { const p = this.pt(x, y, z); const c = { type: 'box', x: q3(p.x), y: q3(p.y), z: q3(p.z), w: q3(w), h: q3(h), d: q3(d), rot: q3(wrapA(this.yaw + (o.rot || 0))) }; if (o.id) c.id = o.id; if (o.walk) c.walk = true; if (o.noShip) c.noShip = true; if (o.noCam) c.noCam = true; this.colliders.push(c); return c; }
  colCyl(x, y, z, r, h, o = {}) { const p = this.pt(x, y, z); const c = { type: 'cyl', x: q3(p.x), y: q3(p.y), z: q3(p.z), r: q3(r), h: q3(h) }; if (o.id) c.id = o.id; if (o.noShip) c.noShip = true; this.colliders.push(c); return c; }
  spot(name, x, y, z, rot = 0) { const p = this.pt(x, y, z); this.spots[name] = { x: q3(p.x), y: q3(p.y), z: q3(p.z), rot: q3(wrapA(this.yaw + rot)) }; return this.spots[name]; }
  door(x, y, z, rot, target, label) { const p = this.pt(x, y, z); this.doors.push({ x: q3(p.x), y: q3(p.y), z: q3(p.z), rot: q3(wrapA(this.yaw + rot)), target, label }); }
  light(x, y, z, color = 0xffb050, intensity = 1) { const p = this.pt(x, y, z); this.lights.push({ x: p.x, y: p.y, z: p.z, color, intensity }); }
  attach(obj, x = 0, y = 0, z = 0, ry = 0) { obj.position.copy(this.pt(x, y, z)); obj.rotation.y += this.yaw + ry; this.group.add(obj); return obj; }
  finish(extra = {}) {
    const meshes = [];
    for (const [material, b] of this.B) {
      if (!b.pos.n) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(b.pos.view(), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(b.nor.view(), 3)); geo.setAttribute('uv', new THREE.BufferAttribute(b.uv.view(), 2));
      if (material.vertexColors) geo.setAttribute('color', new THREE.BufferAttribute(b.col.view(), 3));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, material); mesh.receiveShadow = true;
      mesh.castShadow = !(material.transparent || material.userData.nightIntensity != null || material.isMeshBasicMaterial || this.noShadow.has(material) || extra.noShadow);
      this.group.add(mesh); meshes.push(mesh);
    }
    this.B.clear();
    this.group.userData.nightMats = [...this.night];
    return { group: this.group, colliders: this.colliders, doors: this.doors, spots: this.spots, lights: this.lights, meshes, ...extra };
  }
}
function wrapA(a) { a = (a + PI) % (PI * 2); if (a < 0) a += PI * 2; return a - PI; }

// ---------------------------------------------------------------- materials
// vertex-coloured material whose emissive glow is tinted by the vertex colour (coloured bulbs, stained glass); night material
export function glowVC(key, day = 0.25, night = 1.8, o = {}) {
  return mat('pa:glowvc:' + key, () => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, emissive: 0xffffff, emissiveIntensity: day, ...o });
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor.rgb;'); };
    m.customProgramCacheKey = () => 'paGlowVC';
    m.userData.dayIntensity = day; m.userData.nightIntensity = night; return m;
  });
}
// plain vertex-coloured (untextured) material variants
export const vcMat = (key, o = {}) => mat('pa:vc:' + key, () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, ...o }));

// ---------------------------------------------------------------- frames & placement
// yaw: local +z (v) points along (sin yaw, cos yaw); local +x (u) = (cos yaw, -sin yaw)
export function frame(isl, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return {
    yaw, x0: isl.x, z0: isl.z, c, s,
    w(u, v) { return { x: isl.x + u * c + v * s, z: isl.z - u * s + v * c }; },
    l(x, z) { const dx = x - isl.x, dz = z - isl.z; return { u: dx * c - dz * s, v: dx * s + dz * c }; },
    dir(u, v) { return { x: u * c + v * s, z: -u * s + v * c }; },
  };
}
export const yawToward = (isl, tx, tz) => Math.atan2(tx - isl.x, tz - isl.z);
// walk from the island centre along a local direction until the terrain drops below `level`
export function shoreDist(F, H, du, dv, level = 0.3, max = 400) { const L = Math.hypot(du, dv); du /= L; dv /= L; for (let d = 0; d < max; d += 1) { const p = F.w(du * d, dv * d); if (H(p.x, p.z) < level) return d; } return max; }

export function addNightMats(game, mats) { for (const m of mats || []) if (!game.nightMats.includes(m)) game.nightMats.push(m); game._nightPrev = -1; }
// put a builder result into the world. where: 'deco' (hidden when far) | 'group' (visible whenever the island is)
export function install(c, res, x, y, z, yaw = 0, where = 'deco') {
  const { game, isl } = c; const W = game.world;
  res.group.position.set(x, y, z); res.group.rotation.y = yaw; (where === 'group' ? isl.meshes.group : where === 'deco' ? isl.meshes.deco : where).add(res.group);
  if (res.colliders?.length) res.placed = W.colliders.addLocal(res.colliders, x, y, z, yaw, 'rg:' + isl.id);
  addNightMats(game, res.group.userData.nightMats);
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  res.wpt = (p) => ({ x: x + p.x * cs + p.z * sn, y: y + (p.y || 0), z: z - p.x * sn + p.z * cs, rot: (p.rot || 0) + yaw });
  return res;
}
// move hidden treasure sites of this island out of buildings / plazas (free(x,z) -> bool)
export function relocateSites(game, isl, free) {
  const T = game.sys?.treasure; if (!T) return; const r = rng(isl.seed * 13 + 5);
  for (const s of T.sites) {
    if (s.island !== isl.id || s.kind !== 'hidden' || free(s.x, s.z)) continue;
    for (let k = 0; k < 200; k++) { const a = r() * PI * 2, d = isl.r * (0.3 + r() * 0.6); const x = isl.x + Math.sin(a) * d, z = isl.z + Math.cos(a) * d; const h = game.terrain.heightAt(x, z); if (h < 0.9 || h > 14 || !free(x, z)) continue; if (game.terrain.normalAt(x, z).y < 0.85) continue; s.x = x; s.z = z; s.y = h; break; }
  }
}

// ---------------------------------------------------------------- shared animated uniforms (one updater for all regions)
export const RU = { uTime: shaderTime, uNight: { value: 0 }, uHalfH: { value: 400 } };
let _ruGame = null;
export function bindUniforms(game) {
  if (_ruGame === game) return; _ruGame = game; const v = new THREE.Vector2();
  game.world.onUpdate(() => { RU.uNight.value = game.sky.night; game.renderer.renderer.getDrawingBufferSize(v); RU.uHalfH.value = v.y * 0.5; });
}

// ---------------------------------------------------------------- additive glow points (halos, fireflies)
const GLOW_VS = /* glsl */`
uniform float uTime, uNight, uHalfH, uSize, uFly; attribute vec3 color; attribute float aPh; attribute float aS; varying vec3 vC; varying float vA;
void main(){
  vec3 p = position;
  if (uFly > 0.0) { p += vec3(sin(uTime * 0.7 + aPh * 3.1), sin(uTime * 0.9 + aPh * 5.3) * 0.6, cos(uTime * 0.6 + aPh * 2.3)) * uFly; }
  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
  float blink = uFly > 0.0 ? clamp(sin(uTime * 2.3 + aPh * 7.0) * 1.6 + 0.4, 0.0, 1.0) : 0.85 + 0.15 * sin(uTime * 3.0 + aPh * 9.0);
  vA = blink * smoothstep(0.25, 0.75, uNight) * (1.0 - smoothstep(260.0, 520.0, -mv.z));
  vC = color; gl_PointSize = min(110.0, uSize * aS * projectionMatrix[1][1] * uHalfH / max(0.5, -mv.z));
}`;
const GLOW_FS = /* glsl */`
varying vec3 vC; varying float vA;
void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d, d) * 4.0; float a = exp(-r * 4.0) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vC * a, a); }`;
// pts: flat [x,y,z,...] (local to the parent), cols: flat [r,g,b,...] (0..1) or one hex; size in metres
export function glowPoints(pts, cols, { size = 1.6, fly = 0, sizes = null } = {}) {
  const n = pts.length / 3; const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
  let C = cols; if (typeof cols === 'number') { _c.set(cols); C = []; for (let i = 0; i < n; i++) C.push(_c.r, _c.g, _c.b); }
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(C), 3));
  const ph = new Float32Array(n); for (let i = 0; i < n; i++) ph[i] = (i * 0.618) % 1 * 6.28; geo.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
  geo.setAttribute('aS', new THREE.BufferAttribute(sizes ? new Float32Array(sizes) : new Float32Array(n).fill(1), 1));
  geo.computeBoundingSphere();
  const m = new THREE.ShaderMaterial({ vertexShader: GLOW_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: RU.uTime, uNight: RU.uNight, uHalfH: RU.uHalfH, uSize: { value: size }, uFly: { value: fly } } });
  const p = new THREE.Points(geo, m); p.renderOrder = 6; p.name = 'glow'; return p;
}

// ---------------------------------------------------------------- string lights (catenary + coloured bulbs)
const BULBS = [0xff4d6d, 0xffd60a, 0x4cc9f0, 0x80ed99, 0xff9e00, 0xb388eb, 0xffffff];
export function stringLights(k, a, b, sag, n, o = {}) {
  const mid = a.clone().lerp(b, 0.5); mid.y -= sag * 2; const curve = new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone());
  k.tube(o.wire || 'paint', curve, 0.018, { color: 0x2a2a2a, seg: 8, rs: 3 });
  const bulb = glowVC('bulb', 0.35, 2.4); const cols = o.colors || BULBS; const glow = o.glow; const pt = new THREE.Vector3();
  for (let i = 1; i < n; i++) { curve.getPoint(i / n, pt); const c = cols[(i + (o.ofs || 0)) % cols.length]; k.sph(bulb, o.r || 0.09, pt.x, pt.y - 0.08, pt.z, { color: c, ws: 5, hs: 3 }); if (glow) glow.add(k.pt(pt.x, pt.y - 0.08, pt.z), c, o.gs ?? 0.7); }
  return curve;
}
// bunting: a sagging cord with little triangular pennants (cloth, double sided)
const tplPennant = () => tpl('pa:pennant', () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0, -1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0.5, 0], 2)); return g; });
export function pennant(k, x, y, z, w, h, ry, color, m = 'cloth') { k.add(m, tplPennant(), { p: [x, y, z], r: [0, ry, 0], sc: [w, h, 1], color, uv: false }); }
export function bunting(k, a, b, sag, n, colors = BULBS, o = {}) {
  const mid = a.clone().lerp(b, 0.5); mid.y -= sag * 2; const curve = new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone());
  k.tube('paint', curve, 0.014, { color: 0xf6f1e2, seg: 8, rs: 3 }); const pt = new THREE.Vector3();
  const ry = Math.atan2(-(b.z - a.z), b.x - a.x);
  for (let i = 1; i < n; i++) { curve.getPoint(i / n, pt); pennant(k, pt.x, pt.y, pt.z, o.w || 0.42, o.h || 0.55, ry, colors[(i + (o.ofs || 0)) % colors.length]); }
}
// stripes around a cylinder/cone template (seg radial segments): colour by the face's segment (cfn for Mk.add)
export function stripes(seg, a, b, every = 1) { const A = new THREE.Color(a), Bc = new THREE.Color(b); return (x, y, z, i) => { const t = (i / 3) | 0; const sg = t < seg * 2 ? t >> 1 : (t - seg * 2) % seg; return Math.floor(sg / every) % 2 ? A : Bc; }; }
// InstancedMesh per material of a Mk result (moving copies: gondolas, horses, coaster cars)
export function instFrom(res, n, shadow = false) {
  return res.meshes.map((m) => { const im = new THREE.InstancedMesh(m.geometry, m.material, n); im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return im; });
}

// ---------------------------------------------------------------- ride cutscene
// o: { seat: Object3D the player sits on, dur, pose, cam(t, u, outPos, outLook), exit:{x,y,z,heading}, onEnd(aborted), skippable }
// A load or a new game mid-ride calls game.abortRide (from cancelTransient): the ride resets, no reward, no teleport.
const SOFT_ACT = new Set(['spyglass', 'cheer', 'wave', 'dance', 'hit']);
export function ride(game, o) {
  const g = game; const p = g.player; if (p.action && SOFT_ACT.has(p.action) && !p.seq) { p.action = null; p.actionT = 0; if (!p.keepTool) p.char.setTool(null); } // a pose (spyglass, cheer...) never blocks a ride
  if (g.locks || g.mode !== 'foot' || p.busy()) return false;
  g.locks++; g.mode = 'cutscene'; g.touch.setMode('none');
  o.seat.add(p.group); p.group.position.set(0, 0, 0); p.group.rotation.set(0, 0, 0); p.char.play(o.pose || 'sit', true);
  let t = 0, done = false; const camPos = new THREE.Vector3(), look = new THREE.Vector3(), wp = new THREE.Vector3();
  const end = () => {
    if (done) return; done = true; g.abortRide = null; g.ui.dialog?.cutscene?.(false); const ex = o.exit; p.setPos(ex.x, ex.y, ex.z, ex.heading); g.detachPlayer();
    g.mode = 'foot'; g.touch.setMode('foot'); g.cutscene = null; g.cameraCtl.snapBehind(ex.heading, 0.3); g.locks--; o.onEnd?.(false);
  };
  g.abortRide = () => { if (done) return; done = true; g.abortRide = null; g.detachPlayer(); o.onEnd?.(true); };
  g.ui.dialog?.cutscene?.(true, () => { t = Math.max(t, o.dur); });
  g.cutscene = (dt) => {
    if (done) return; t += dt; const u = clamp(t / o.dur, 0, 1);
    o.tick?.(dt); o.seat.getWorldPosition(wp); p.pos.copy(wp); p.char.update(dt, 0);
    o.cam(t, u, camPos, look, wp); g.camera.position.copy(camPos); g.camera.lookAt(look);
    if (t >= o.dur) end();
  };
  return true;
}

// ---------------------------------------------------------------- moorings
// step: where the player stands when stepping off; ship moors within r of (x,z)
export function dock(game, o) {
  const W = game.world; const P = W.portInfo; if (!P) return;
  P.piers.push({ x: o.x, z: o.z, r: o.r || 24, step: o.step, end: o.step });
  W.addInteract({ id: 'board:' + o.id, x: o.step.x, y: o.step.y, z: o.step.z, r: 4.5, dy: 3, label: 'سوار شدن به کشتی', icon: '⛵', enabled: () => Math.hypot(game.ship.pos.x - o.x, game.ship.pos.z - o.z) < (o.r || 24), use: () => game.boardShip(true) });
}

// ---------------------------------------------------------------- named NPCs with custom interactions
// placed lazily when the camera comes within `near` m (Character models are not free to build)
export function npc(game, id, def, pos, use, label, near = 320) {
  if (!NPCS[id]) NPCS[id] = def;
  let done = false;
  game.world.onUpdate((dt, cam) => {
    if (done || Math.hypot(cam.x - pos.x, cam.z - pos.z) > near) return; done = true;
    const n = game.sys.npcs?.place(id, pos); if (!n) return;
    if (n.it) { n.it.label = label || `صحبت با ${def.name}`; n.it.use = () => { n.talkT = 6; use(n); }; }
  });
}
// townsfolk wrapper: walkable points from a predicate over a grid
export function folk(game, isl, count, test, spots, seed, step = 4) {
  const pts = []; const H = (x, z) => game.terrain.heightAt(x, z); const C = game.world.colliders;
  for (let x = isl.x - isl.r; x <= isl.x + isl.r; x += step) for (let z = isl.z - isl.r; z <= isl.z + isl.r; z += step) {
    if (!test(x, z)) continue; const h = H(x, z); if (h < 1.2) continue; if (C.query(x, z, 1.0).some((o) => o.y1 > h + 0.5 && o.y0 < h + 2)) continue; pts.push({ x, z });
  }
  const dens = game.quality?.density ?? 1;
  game.sys.npcs?.addTownsfolk(Math.max(2, Math.round(count * Math.max(0.5, dens))), pts, spots, seed);
  return pts;
}
export { PI, V3 };

// ---------------------------------------------------------------- glow collector: halos (Points) + soft light pools on the ground
const POOL_VS = /* glsl */`attribute vec3 color; varying vec3 vC; varying vec2 vUv; void main(){ vC = color; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const POOL_FS = /* glsl */`uniform float uNight, uK; varying vec3 vC; varying vec2 vUv;
void main(){ vec2 d = vUv - 0.5; float r = dot(d, d) * 4.0; float a = (1.0 - r) * (1.0 - r) * smoothstep(0.25, 0.8, uNight) * uK; if (a < 0.004) discard; gl_FragColor = vec4(vC * a, a); }`;
export class Glow {
  constructor() { this.p = []; this.c = []; this.s = []; this.pool = []; }
  add(v, hex, size = 1) { _c.set(hex); this.p.push(v.x, v.y, v.z); this.c.push(_c.r, _c.g, _c.b); this.s.push(size); return this; }
  // (x,y,z) ground point in the same frame as add(); r = radius of the light pool
  ground(v, r, hex) { this.pool.push(v.x, v.y, v.z, r, hex); return this; }
  build(o = {}) {
    const g = new THREE.Group(); g.name = 'glow';
    if (this.p.length) g.add(glowPoints(this.p, this.c, { size: o.size ?? 1.5, sizes: this.s }));
    if (this.pool.length) {
      const n = this.pool.length / 5; const pos = new Float32Array(n * 18), uv = new Float32Array(n * 12), col = new Float32Array(n * 18);
      const Q = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, -1, 0, 0], [1, 1, 1, 1], [-1, 1, 0, 1]];
      for (let i = 0; i < n; i++) { const [x, y, z, r, hex] = this.pool.slice(i * 5, i * 5 + 5); _c.set(hex); for (let k = 0; k < 6; k++) { const q = Q[k]; const j = i * 6 + k; pos[j * 3] = x + q[0] * r; pos[j * 3 + 1] = y + 0.06; pos[j * 3 + 2] = z + q[1] * r; uv[j * 2] = q[2]; uv[j * 2 + 1] = q[3]; col[j * 3] = _c.r; col[j * 3 + 1] = _c.g; col[j * 3 + 2] = _c.b; } }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeBoundingSphere();
      const m = new THREE.ShaderMaterial({ vertexShader: POOL_VS, fragmentShader: POOL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { uNight: RU.uNight, uK: { value: o.pool ?? 0.85 } } });
      const mesh = new THREE.Mesh(geo, m); mesh.renderOrder = 2; mesh.name = 'lightPools'; g.add(mesh);
    }
    return g;
  }
}

// ---------------------------------------------------------------- Persian architecture bits
// wall slab x∈[-w/2,w/2], y∈[0,h], z∈[-d/2,d/2] with a pointed arch opening (width aw, apex height ah)
export function archWallGeo(w, h, d, aw, ah) {
  return tpl(`aw:${q3(w)}:${q3(h)}:${q3(d)}:${q3(aw)}:${q3(ah)}`, () => {
    const s = new THREE.Shape(); const a = aw / 2; const sp = Math.max(0.05, ah - aw * 0.62);
    s.moveTo(-w / 2, 0); s.lineTo(-a, 0); s.lineTo(-a, sp);
    s.bezierCurveTo(-a, sp + (ah - sp) * 0.62, -a * 0.3, ah - (ah - sp) * 0.1, 0, ah);
    s.bezierCurveTo(a * 0.3, ah - (ah - sp) * 0.1, a, sp + (ah - sp) * 0.62, a, sp);
    s.lineTo(a, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.lineTo(-w / 2, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 5 }); g.translate(0, 0, -d / 2); return g;
  });
}
// solid pointed-arch plate (door leaves, blind arches, window panes): width aw, apex ah, thickness d, base at y=0
export function archPlateGeo(aw, ah, d) {
  return tpl(`ap:${q3(aw)}:${q3(ah)}:${q3(d)}`, () => {
    const s = new THREE.Shape(); const a = aw / 2; const sp = Math.max(0.05, ah - aw * 0.62);
    s.moveTo(-a, 0); s.lineTo(a, 0); s.lineTo(a, sp);
    s.bezierCurveTo(a, sp + (ah - sp) * 0.62, a * 0.3, ah - (ah - sp) * 0.1, 0, ah);
    s.bezierCurveTo(-a * 0.3, ah - (ah - sp) * 0.1, -a, sp + (ah - sp) * 0.62, -a, sp); s.lineTo(-a, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: aw < 2.5 ? 3 : 5 }); g.translate(0, 0, -d / 2); return g;
  });
}
// turquoise / cobalt girih tiles (white vertex colour = texture as is)
export function tileMat() {
  return mat('pa:tile', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.05, map: ctex('pa:tiles', 128, 128, (c, w, h) => {
    c.fillStyle = '#17a0b0'; c.fillRect(0, 0, w, h);
    const star = (cx, cy, r, col) => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; const rr = i % 2 ? r * 0.55 : r; c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } c.closePath(); c.fill(); };
    for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h], [w / 2, h / 2]]) { star(x, y, 30, '#1b3f8f'); star(x, y, 20, '#f6f1e2'); star(x, y, 9, '#f2b632'); }
    for (const [x, y] of [[w / 2, 0], [0, h / 2], [w, h / 2], [w / 2, h]]) { c.fillStyle = '#f6f1e2'; c.beginPath(); c.moveTo(x, y - 14); c.lineTo(x + 14, y); c.lineTo(x, y + 14); c.lineTo(x - 14, y); c.fill(); c.fillStyle = '#0f6f7d'; c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill(); }
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 2; c.strokeRect(1, 1, w - 2, h - 2);
  }) }));
}
// warm window pane: dark glass by day, glowing at night (night material)
export function winMat() { return mat('pa:win', () => { const m = new THREE.MeshStandardMaterial({ color: 0x3b3346, roughness: 0.3, emissive: 0xffb04a, emissiveIntensity: 0 }); m.userData.dayIntensity = 0; m.userData.nightIntensity = 1.7; return m; }); }
// coloured glass lantern (hook at x,y,z), adds a halo + optional ground light pool {y, r} to `glow`
export function lantern(k, x, y, z, s = 1, col = 0xffb347, glow = null, pool = 0) {
  const fr = { color: 0x2f2a24, seg: 6, open: true };
  k.cyl('metal', 0.04 * s, 0.2 * s, 0.2 * s, x, y - 0.15 * s, z, fr);
  k.cyl(glowVC('lantern', 0.55, 2.6), 0.15 * s, 0.11 * s, 0.32 * s, x, y - 0.41 * s, z, { color: col, seg: 6 });
  k.cyl('metal', 0.13 * s, 0.05 * s, 0.1 * s, x, y - 0.62 * s, z, fr);
  if (glow) { glow.add(k.pt(x, y - 0.4 * s, z), col, s); if (pool) glow.ground(k.pt(x, pool.y, z), pool.r, col); }
}

// townsfolk created lazily (one per frame) once the camera comes within `near` m: keeps decorate() fast
// mk() -> { pts:[{x,z}], spots:[{x,z,rot,y,kind}] } (world coordinates)
export function folkLazy(game, isl, count, mk, seed, near = 360) {
  const dens = game.quality?.density ?? 1; const n = Math.max(2, Math.round(count * Math.max(0.5, Math.min(1, dens))));
  let data = null, made = 0;
  game.world.onUpdate((dt, cam) => {
    if (made >= n || !game.sys.npcs) return;
    if (Math.hypot(cam.x - isl.x, cam.z - isl.z) > isl.r + near) return;
    if (!data) { data = mk(); if (!data.pts.length) { made = n; return; } return; }
    const P = data.pts; const j = Math.floor(Math.random() * P.length); const tmp = P[0]; P[0] = P[j]; P[j] = tmp; // spawn spread over the town
    game.sys.npcs.addTownsfolk(1, P, data.spots, seed + made * 17); made++;
  });
}
// walkable sample points over a local rectangle (frame F), skipping colliders and water
export function walkPts(game, F, u0, u1, v0, v1, step = 4, test = null) {
  const out = []; const C = game.world.colliders; const T = game.terrain;
  for (let u = u0; u <= u1; u += step) for (let v = v0; v <= v1; v += step) {
    if (test && !test(u, v)) continue; const p = F.w(u, v); const h = T.heightAt(p.x, p.z); if (h < 1.0) continue;
    if (C.query(p.x, p.z, 1.0).some((o) => o.y1 > h + 0.5 && o.y0 < h + 2.2)) continue; out.push({ x: p.x, z: p.z });
  }
  return out;
}

// smooth adobe / mud-plaster (tinted by vertex colours): soft blotches, straw flecks, hairline cracks
export function adobeMat() {
  return mat('pa:adobe', () => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, map: ctex('pa:adobeTex', 256, 256, (c, w, h) => {
    const r = rng(77); c.fillStyle = '#fbf5ea'; c.fillRect(0, 0, w, h);
    const wrap = (f) => { for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) f(ox, oy); };
    for (let i = 0; i < 260; i++) { const x = r() * w, y = r() * h, rad = 10 + r() * 34; const dark = r() < 0.55; const a = 0.05 + r() * 0.07;
      wrap((ox, oy) => { const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad); g.addColorStop(0, dark ? `rgba(200,170,130,${a * 0.8})` : `rgba(255,253,248,${a * 1.4})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2); }); }
    for (let i = 0; i < 70; i++) { const y = r() * h; c.fillStyle = `rgba(200,175,140,${0.04 + r() * 0.05})`; c.fillRect(0, y, w, 1 + r() * 3); }
    c.lineCap = 'round';
    for (let i = 0; i < 380; i++) { const x = r() * w, y = r() * h, a = r() * Math.PI, l = 2 + r() * 6; c.strokeStyle = r() < 0.7 ? `rgba(150,110,60,${0.25 + r() * 0.3})` : `rgba(255,240,200,${0.3 + r() * 0.3})`; c.lineWidth = 0.8 + r() * 0.6;
      wrap((ox, oy) => { c.beginPath(); c.moveTo(x + ox, y + oy); c.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); c.stroke(); }); }
    for (let i = 0; i < 6; i++) { let x = r() * w, y = r() * h; c.strokeStyle = 'rgba(120,90,60,0.22)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 14; y += 3 + r() * 8; c.lineTo(x, y); } c.stroke(); }
  }) }); m.userData.uvs = 0.22; return m; });
}

// Persian rugs atlas (4 designs side by side); rug(k, ...) places one as a plane facing +z (flat: lying on the floor)
const RUGS = [['#a8202a', '#f2c14e', '#1f3c78', '#fff3dc'], ['#1f3c78', '#f6e6c0', '#b8322a', '#f2c14e'], ['#1f7f86', '#ff8a6a', '#f6e6c0', '#7a2a3a'], ['#2f6a3a', '#f2c14e', '#a8202a', '#fff3dc']];
export function rugMat() {
  return mat('pa:rugs', () => new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide, map: ctex('pa:rugTex', 512, 256, (c) => {
    RUGS.forEach(([field, acc, deep, light], i) => {
      const W = 128, H = 256; c.save(); c.translate(i * W, 0);
      c.fillStyle = light; c.fillRect(0, 0, W, H); c.fillStyle = deep; c.fillRect(6, 10, W - 12, H - 20); c.fillStyle = acc; c.fillRect(12, 16, W - 24, H - 32);
      c.fillStyle = field; c.fillRect(20, 24, W - 40, H - 48);
      for (let k = 0; k < 9; k++) { const y = 30 + k * 24; c.fillStyle = k % 2 ? deep : field; for (const xx of [15, W - 15]) { c.beginPath(); c.moveTo(xx, y); c.lineTo(xx + 4, y + 8); c.lineTo(xx, y + 16); c.lineTo(xx - 4, y + 8); c.fill(); } }
      const cx = W / 2, cy = H / 2; const lob = (r, col) => { c.fillStyle = col; c.beginPath(); for (let a = 0; a <= 48; a++) { const t = a / 48 * Math.PI * 2; const rr = r * (1 + 0.15 * Math.cos(t * 8)); c.lineTo(cx + Math.sin(t) * rr * 0.7, cy + Math.cos(t) * rr * 1.3); } c.fill(); };
      lob(40, deep); lob(31, acc); lob(22, light); lob(13, field); lob(6, acc);
      c.fillStyle = deep; for (let yy = 36; yy < H - 30; yy += 18) for (let xx = 30; xx < W - 24; xx += 18) { if (Math.abs(xx - cx) < 30 && Math.abs(yy - cy) < 55) continue; c.beginPath(); c.arc(xx, yy, 2.5, 0, 7); c.fill(); }
      c.strokeStyle = light; c.lineWidth = 2; for (let xx = 4; xx < W; xx += 5) { c.beginPath(); c.moveTo(xx, 0); c.lineTo(xx, 7); c.moveTo(xx, H); c.lineTo(xx, H - 7); c.stroke(); }
      c.restore();
    });
  }, { repeat: false }) }));
}
export function rug(k, x, y, z, w, h, design = 0, o = {}) {
  const d = ((design % 4) + 4) % 4; const g = tpl('pa:rug' + d, () => { const p = new THREE.PlaneGeometry(1, 1); const uv = p.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (d + uv.getX(i)) / 4); return p; });
  k.add(rugMat(), g, { p: [x, y, z], r: [o.flat ? -PI / 2 : 0, o.ry || 0, 0], sc: [w, h, 1] });
}

// cheap shared pot / vase (lathe template, 8 sides): base at y, height h, belly radius r; optional band colour
export function pot(k, x, y, z, h, r, c1, c2 = null, m = 'gloss') {
  const g = tpl('pa:pot', () => new THREE.LatheGeometry([[0.001, 0], [0.7, 0.03], [1, 0.42], [0.66, 0.8], [0.42, 0.9], [0.55, 1]].map(([a, b]) => new THREE.Vector2(a, b)), 7));
  const ca = new THREE.Color(c1), cb = c2 != null ? new THREE.Color(c2) : null;
  k.add(m, g, { p: [x, y, z], sc: [r, h, r], color: c1, cfn: cb ? (px, py) => (py > h * 0.55 && py < h * 0.72 ? cb : ca) : null });
}
// pile of round fruit (low-poly)
export function pile(k, x, y, z, color, rad = 0.08, nx = 4, nz = 3, mixc = null) {
  const r = k.r; const d = rad * 2.05;
  for (let l = 0; nx - l > 0 && nz - l > 0 && l < 2; l++) for (let i = 0; i < nx - l; i++) for (let j = 0; j < nz - l; j++) k.ico('gloss', rad, x + (i - (nx - l - 1) / 2) * d, y + rad + l * rad * 1.45, z + (j - (nz - l - 1) / 2) * d, { color: mixc ? r.pick(mixc) : color, jit: 0.06 });
}
