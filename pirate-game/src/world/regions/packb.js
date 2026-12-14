// Shared helpers for regions pack B (candy, dino, sunken, lantern, windmill).
// - Geo: tiny vertex-coloured primitive builder, merged per material (one draw call per material)
// - instancing + scatter of custom low-poly models (with colliders, keep-out zones and a near/far switch)
// - wave-riding instanced/points materials (same Gerstner waves as the ocean shader, so floating things bob in sync)
// - terrain vertex painting (gumdrop hills, tulip stripes...) without extra draw calls
// - emissive "glow" materials that brighten at night (no real lights: the lead's perf rule)
// - small save-state helper (game.state.regions[id], defaulted in game/state.js)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, shaderTime } from '../../core/materials.js';
import { clamp, rng } from '../../core/util.js';
import { signTexture } from '../../core/textures.js';

const PRIM = new Map();
const _c = new THREE.Color(), _c2 = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _n = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
export const PI = Math.PI, TAU = Math.PI * 2;

// ---------------------------------------------------------------- shared uniforms
// night 0..1 (driven by trackNight), used by every pack-B material that fades with the day
export const NIGHT = { value: 0 };
let _tracked = null;
export function trackNight(game) {
  if (_tracked === game) return; _tracked = game;
  game.world.onUpdate(() => { NIGHT.value = game.sky?.night ?? 0; });
}

// ---------------------------------------------------------------- materials
// vertex-coloured, matte / glossy / double-sided
export const vcMat = (rough = 0.75, o = {}) => mat(`pb:vc:${rough}:${JSON.stringify(o)}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0, ...o }));
// vertex-coloured emissive glow: emissive = vertex colour * intensity; brightens at night (game.nightMats)
export function glowMat(key, day = 0.5, night = 2.2, o = {}) {
  return mat('pb:glow:' + key, () => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: day, roughness: 0.4, ...o });
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
    m.customProgramCacheKey = () => 'pbglow' + (o.transparent ? 't' : '');
    m.userData.dayIntensity = day; m.userData.nightIntensity = night;
    return m;
  });
}
export function registerNight(game, ...mats) { for (const m of mats) if (m && m.userData.nightIntensity != null && !game.nightMats.includes(m)) { game.nightMats.push(m); m.emissiveIntensity = m.userData.dayIntensity + (m.userData.nightIntensity - m.userData.dayIntensity) * (game.sky?.night ?? 0); } }
// Kit-style sign board material (Persian text)
export const signMat = (text, bg = 0x6b4226, fg = '#ffe9b0', icon = '') => mat(`pb:sign:${text}:${bg}:${fg}:${icon}`, () => new THREE.MeshStandardMaterial({ map: signTexture(text, { bg, fg, icon }), roughness: 0.7 }));

// Material whose vertex colours are tinted by instanceColor only where the `aTint` attribute is 1 (skin), so eyes,
// teeth, claws keep their colour. Used for the dinosaur / sheep herds (one draw call per body part for a whole herd).
export function tintMat(key = 'tint', rough = 0.6) {
  return mat('pb:tintvc:' + key + rough, () => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aTint;')
        .replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.rgb *= instanceColor.rgb;', 'vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aTint);'));
    };
    m.customProgramCacheKey = () => 'pbtint';
    return m;
  });
}

// Instanced creature material: tint like tintMat + a tiny per-vertex rig driven by the instanced attribute iAnim
// (x walk phase, y leg amplitude, z neck pitch). aSwing part codes: +-1 legs (pitch about the hip, opposite phases),
// 2 tail (idle yaw wag), 3 neck + head (pitch by iAnim.z), 4 wings (flap about the body axis), 0 rigid,
// >= 5 sway (kelp, reeds, tulips: bends with height above the pivot, strength aSwing - 4).
// Whole herds animate in one draw call per material, no skinning, no per-frame geometry work.
// glow: [day, night] emissive intensity (emissive = vertex colour, brightens at night via registerNight)
export function creatureMat(key = 'creature', rough = 0.6, o = {}, glow = null) {
  return mat('pb:creature:' + key + rough, () => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0, ...o, ...(glow ? { emissive: 0xffffff, emissiveIntensity: glow[0] } : {}) });
    if (glow) { m.userData.dayIntensity = glow[0]; m.userData.nightIntensity = glow[1]; }
    m.onBeforeCompile = (sh) => {
      if (glow) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;');
      sh.uniforms.uT = shaderTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute float aTint; attribute float aSwing; attribute vec3 aPivot; attribute vec3 iAnim; uniform float uT;
mat3 pbRig() {
  float s = aSwing; float ph = iAnim.x; float a = 0.0;
  if (abs(s) > 0.5 && abs(s) < 1.5) { a = sin(ph + (s < 0.0 ? 3.14159 : 0.0)) * 0.6 * iAnim.y; float c = cos(a), n = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, n, 0.0, -n, c); }
  if (s > 1.5 && s < 2.5) { a = sin(uT * 2.2 + float(gl_InstanceID) * 1.7 + ph * 0.5) * 0.2; float c = cos(a), n = sin(a); return mat3(c, 0.0, -n, 0.0, 1.0, 0.0, n, 0.0, c); }
  if (s > 2.5 && s < 3.5) { a = iAnim.z; float c = cos(a), n = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, n, 0.0, -n, c); }
  if (s > 3.5 && s < 4.5) { a = sin(ph) * 0.75 * iAnim.y * sign(position.x - aPivot.x); float c = cos(a), n = sin(a); return mat3(c, n, 0.0, -n, c, 0.0, 0.0, 0.0, 1.0); }
  return mat3(1.0);
}`).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  mat3 pbR = pbRig(); objectNormal = pbR * objectNormal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = aPivot + pbR * (transformed - aPivot);\n  if (aSwing > 4.5) { float h = max(transformed.y - aPivot.y, 0.0); float w = sin(uT * 1.4 + float(gl_InstanceID) * 2.1 + h * 0.5) * 0.08 * h * (aSwing - 4.0); transformed.x += w; transformed.z += w * 0.6; }')
        .replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.rgb *= instanceColor.rgb;', 'vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aTint);'));
    };
    m.customProgramCacheKey = () => 'pbcreature' + (glow ? 'g' : '');
    return m;
  });
}

// ---------------------------------------------------------------- Geo: primitive builder
// add(material, geometry, { p:[x,y,z], r:[x,y,z] (YXZ), s:number|[x,y,z], m: Matrix4, color, paint(x,y,z)->hex|Color (local), shade(x,y,z)->k, tint:0|1 })
export class Geo {
  // anim: add rig attributes (aSwing part code + aPivot) for creatureMat; set G.rig = { swing, pivot:[x,y,z] } as default
  constructor({ anim = false } = {}) { this.groups = new Map(); this.xf = new THREE.Matrix4(); this.yaw = 0; this.stack = []; this.cols = []; this.anim = anim; this.rig = null; }
  // local frames (like Kit.push): position + yaw; colliders follow the frame
  push(x = 0, y = 0, z = 0, yaw = 0) { this.stack.push([this.xf.clone(), this.yaw]); this.xf.multiply(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z)); this.yaw += yaw; return this; }
  pop() { const s = this.stack.pop(); this.xf = s[0]; this.yaw = s[1]; return this; }
  pt(x, y, z) { return new THREE.Vector3(x, y, z).applyMatrix4(this.xf); }
  colBox(x, y, z, w, h, d, o = {}) { const p = this.pt(x, y, z); const c = { type: 'box', x: p.x, y: p.y, z: p.z, w, h, d, rot: this.yaw + (o.rot || 0), ...o }; delete c.rot0; this.cols.push(c); return c; }
  colCyl(x, y, z, r, h, o = {}) { const p = this.pt(x, y, z); const c = { type: 'cyl', x: p.x, y: p.y, z: p.z, r, h, ...o }; this.cols.push(c); return c; }
  add(material, geo, o = {}) {
    // indexed geometry is kept indexed (3-6x fewer vertices than toNonIndexed); non-indexed ones get a trivial index
    const g = new THREE.BufferGeometry(); const src = geo.attributes;
    g.setAttribute('position', src.position.clone());
    if (src.normal) g.setAttribute('normal', src.normal.clone());
    const n = src.position.count;
    g.setAttribute('uv', src.uv ? src.uv.clone() : new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (geo.index) g.setIndex(geo.index.clone()); else { const ix = new (n > 65535 ? Uint32Array : Uint16Array)(n); for (let i = 0; i < n; i++) ix[i] = i; g.setIndex(new THREE.BufferAttribute(ix, 1)); }
    if (!g.attributes.normal) g.computeVertexNormals();
    const pa = g.attributes.position.array; const col = new Float32Array(n * 3); const base = _c2.set(o.color ?? 0xffffff); const br = base.r, bg = base.g, bb = base.b;
    if (!o.paint && !o.shade) for (let i = 0; i < n * 3; i += 3) { col[i] = br; col[i + 1] = bg; col[i + 2] = bb; }
    else for (let i = 0; i < n; i++) {
      const x = pa[i * 3], y = pa[i * 3 + 1], z = pa[i * 3 + 2]; let r = br, gg = bg, b = bb;
      if (o.paint) { const v = o.paint(x, y, z); const c = v && v.isColor ? v : _c.set(v); r = c.r; gg = c.g; b = c.b; }
      const k = o.shade ? o.shade(x, y, z) : 1;
      col[i * 3] = r * k; col[i * 3 + 1] = gg * k; col[i * 3 + 2] = b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(n).fill(o.tint ?? 1), 1));
    if (this.anim) {
      const rig = o.swing != null ? { swing: o.swing, pivot: o.pivot || [0, 0, 0] } : this.rig || { swing: 0, pivot: [0, 0, 0] };
      const pv = _n.set(rig.pivot[0], rig.pivot[1], rig.pivot[2]); if (this.stack.length) pv.applyMatrix4(this.xf);
      const piv = new Float32Array(n * 3); for (let i = 0; i < n * 3; i += 3) { piv[i] = pv.x; piv[i + 1] = pv.y; piv[i + 2] = pv.z; }
      g.setAttribute('aSwing', new THREE.BufferAttribute(new Float32Array(n).fill(rig.swing), 1)); g.setAttribute('aPivot', new THREE.BufferAttribute(piv, 3));
    }
    if (o.m) _m.copy(o.m);
    else {
      const s = o.s ?? 1; const r = o.r; const p = o.p;
      if (!r && s === 1 && !this.stack.length && !o.pre) { if (p) { g.attributes.position.applyMatrix4(_m.makeTranslation(p[0], p[1], p[2])); g.attributes.position.needsUpdate = true; } return this._push(material, g); }
      const sv = Array.isArray(s) ? s : [s, s, s];
      _m.compose(_p.set(p ? p[0] : 0, p ? p[1] : 0, p ? p[2] : 0), r ? _q.setFromEuler(_e.set(r[0], r[1], r[2], 'YXZ')) : _q.identity(), _s.set(sv[0], sv[1], sv[2]));
    }
    if (o.pre) _m.premultiply(o.pre);
    if (this.stack.length) _m.premultiply(this.xf);
    g.applyMatrix4(_m);
    return this._push(material, g);
  }
  _push(material, g) { let l = this.groups.get(material); if (!l) this.groups.set(material, (l = [])); l.push(g); return this; }
  // cached primitive geometries (building them is the slow part of adding many small pieces)
  static prim(key, make) { let g = PRIM.get(key); if (!g) PRIM.set(key, (g = make())); return g; }
  box(m, w, h, d, x, y, z, o = {}) { return this.add(m, Geo.prim(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), { ...o, p: [x, y, z] }); }
  cyl(m, rt, rb, h, x, y, z, o = {}) { const sg = o.seg || 10, hs = o.hseg || 1, op = !!o.open; return this.add(m, Geo.prim(`c${rt},${rb},${h},${sg},${hs},${op}`, () => new THREE.CylinderGeometry(rt, rb, h, sg, hs, op)), { ...o, p: [x, y, z] }); }
  sph(m, r, x, y, z, o = {}) { const ws = o.ws || 12, hs = o.hs || 8; return this.add(m, Geo.prim(`s${r},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs)), { ...o, p: [x, y, z] }); }
  cone(m, r, h, x, y, z, o = {}) { const sg = o.seg || 10; return this.add(m, Geo.prim(`k${r},${h},${sg}`, () => new THREE.ConeGeometry(r, h, sg)), { ...o, p: [x, y, z] }); }
  tube(m, pts, r, o = {}) { return this.add(m, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), o.seg || 16, r, o.rs || 6, false), o); }
  // tapered tube along points (radius from r0 to r1), closed ends with spheres
  taper(m, pts, r0, r1, o = {}) {
    const curve = new THREE.CatmullRomCurve3(pts); const seg = o.seg || 16, rs = o.rs || 8;
    const g = new THREE.TubeGeometry(curve, seg, 1, rs, false); const p = g.attributes.position;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg; const rr = r0 + (r1 - r0) * (o.ease ? o.ease(t) : t); const c = curve.getPointAt(t);
      for (let j = 0; j <= rs; j++) { const k = i * (rs + 1) + j; _p.set(p.getX(k), p.getY(k), p.getZ(k)).sub(c).multiplyScalar(rr); p.setXYZ(k, c.x + _p.x, c.y + _p.y, c.z + _p.z); }
    }
    g.computeVertexNormals();
    this.add(m, g, o);
    if (o.caps !== false) { const a = curve.getPointAt(0), b = curve.getPointAt(1); this.sph(m, r0, a.x, a.y, a.z, { ...o, ws: rs, hs: 6 }); if (r1 > 0.02) this.sph(m, r1, b.x, b.y, b.z, { ...o, ws: rs, hs: 6 }); }
    return this;
  }
  parts() {
    const out = [];
    for (const [material, list] of this.groups) { const g = list.length === 1 ? list[0] : mergeGeometries(list, false); g.computeBoundingSphere(); g.computeBoundingBox(); out.push({ geometry: g, material }); }
    this.groups.clear(); return out;
  }
  // merged meshes in a group
  group(shadow = true, receive = true) { const g = new THREE.Group(); for (const p of this.parts()) { const mm = new THREE.Mesh(p.geometry, p.material); mm.castShadow = shadow && !p.material.transparent; mm.receiveShadow = receive; g.add(mm); } return g; }
}
// big cartoon eye into a Geo (white, iris, pupil, highlight), facing dir (unit [x,y,z]) at p
export function eye(G, m, p, dir, r, { iris = 0x3a2414, white = 0xffffff, flat = 0.75 } = {}) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...dir).normalize());
  const M = (lx, ly, lz, sx, sy, sz) => new THREE.Matrix4().compose(new THREE.Vector3(lx, ly, lz).applyQuaternion(q).add(new THREE.Vector3(...p)), q, new THREE.Vector3(sx, sy, sz));
  G.add(m, new THREE.SphereGeometry(r, 12, 9), { m: M(0, 0, 0, 1, 1.1, flat), color: white, tint: 0 });
  G.add(m, new THREE.SphereGeometry(r * 0.62, 10, 8), { m: M(0, -r * 0.05, r * flat * 0.62, 1, 1.12, 0.5), color: iris, tint: 0 });
  G.add(m, new THREE.SphereGeometry(r * 0.38, 8, 6), { m: M(0, -r * 0.05, r * flat * 0.8, 1, 1.12, 0.5), color: 0x120c08, tint: 0 });
  G.add(m, new THREE.SphereGeometry(r * 0.18, 6, 5), { m: M(r * 0.22, r * 0.28, r * flat * 0.92, 1, 1, 0.5), color: 0xffffff, tint: 0 });
}

// ---------------------------------------------------------------- instancing
export function instanced(parts, mats, { shadow = false, receive = true, colors = null, dynamic = false, anim = false } = {}) {
  const g = new THREE.Group();
  // creature rigs: one shared per-instance attribute iAnim = (walk phase, leg amplitude, neck pitch)
  const ia = anim ? new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, mats.length) * 3), 3) : null; if (ia) { ia.setUsage(THREE.DynamicDrawUsage); g.userData.iAnim = ia; }
  for (const p of parts) {
    if (ia) p.geometry.setAttribute('iAnim', ia);
    const im = new THREE.InstancedMesh(p.geometry, p.material, Math.max(1, mats.length)); im.count = mats.length;
    for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
    if (colors) for (let i = 0; i < mats.length; i++) im.setColorAt(i, _c.set(colors[i % colors.length]));
    if (dynamic) im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.instanceMatrix.needsUpdate = true; im.castShadow = shadow && !p.material.transparent; im.receiveShadow = receive; im.computeBoundingSphere();
    g.add(im);
  }
  return g;
}
// keep-out test (towns, paths, landmarks reserved during plan)
export function kept(isl, x, z, pad = 0) {
  for (const k of isl.keep || []) {
    if (k.seg) { const [x1, z1, x2, z2] = k.seg; const vx = x2 - x1, vz = z2 - z1, wx = x - x1, wz = z - z1; const t = clamp((wx * vx + wz * vz) / (vx * vx + vz * vz || 1), 0, 1); if (Math.hypot(wx - vx * t, wz - vz * t) < k.r + pad) return true; }
    else if (Math.hypot(x - k.x, z - k.z) < k.r + pad) return true;
  }
  return false;
}
// Scatter a custom model over an island. o: count, seed, minH, maxH, minNy, rad:[a,b] (fraction of r), scale:[a,b],
// filter(x,z,h)->bool, tilt (follow ground normal), sink, collider {r,h}, shadow, pad, near (hide beyond this many m), avoid [{x,z,r}]
export function scatter(c, parts, o = {}) {
  const { game, isl } = c; const T = game.terrain; const W = game.world; const r = rng(o.seed ?? isl.seed * 13 + 5);
  const dens = game.quality?.density ?? 1; const count = Math.round((o.count || 10) * (o.small ? dens : Math.max(0.6, dens)));
  const mats = []; const sc = o.scale || [0.8, 1.2]; const rad = o.rad || [0, 1.05];
  for (let i = 0, tries = 0; i < count && tries < count * 10; tries++) {
    const a = r() * TAU, d = Math.sqrt(rad[0] * rad[0] + r() * (rad[1] * rad[1] - rad[0] * rad[0])) * isl.r;
    const x = (o.cx ?? isl.x) + Math.sin(a) * d * (o.spread ?? 1), z = (o.cz ?? isl.z) + Math.cos(a) * d * (o.spread ?? 1); const h = T.heightAt(x, z);
    if (h < (o.minH ?? 1.2) || h > (o.maxH ?? 999)) continue;
    if (o.keep !== false && kept(isl, x, z, o.pad ?? 1)) continue;
    if (o.avoid && o.avoid.some((k) => Math.hypot(x - k.x, z - k.z) < k.r)) continue;
    if (o.filter && !o.filter(x, z, h)) continue;
    const nrm = T.normalAt(x, z, _n); if (nrm.y < (o.minNy ?? 0.8)) continue;
    const s = sc[0] + r() * (sc[1] - sc[0]); _q.setFromEuler(_e.set(0, r() * TAU, 0));
    if (o.tilt) _q.premultiply(new THREE.Quaternion().setFromUnitVectors(UP, nrm));
    mats.push(new THREE.Matrix4().compose(_p.set(x, h - (o.sink ?? 0.05) * s, z), _q, _s.set(s, s * (o.sy ? o.sy[0] + r() * (o.sy[1] - o.sy[0]) : 1), s)));
    if (o.collider) W.colliders.add({ type: 'cyl', x, y: h - 1, z, r: o.collider.r * s, h: o.collider.h * s + 1, noShip: h > 0.3 }, 'veg:' + isl.id);
    i++;
  }
  const g = instanced(parts, mats, { shadow: !!o.shadow && (game.quality?.shadows || 0) > 0, colors: o.colors || null });
  g.name = o.name || 'pb-scatter'; isl.meshes.deco.add(g);
  if (o.near) nearSwitch(c, g, o.near);
  return { group: g, mats };
}
// hide a group when the camera is far from the island (small detail)
export function nearSwitch(c, obj, dist) {
  const { isl } = c; const list = (c._nearList = c._nearList || []); list.push([obj, dist]);
  if (list.length === 1) { const prev = isl.onLod; isl.onLod = (d) => { prev?.(d); for (const [o, k] of list) o.visible = d - isl.r < k; }; }
}

// ---------------------------------------------------------------- terrain painting
// fn(x, z, y, color) -> true if changed. Repaints near + far terrain meshes (no extra draw calls).
// areas: optional [{x, z, r}] (world) - only vertices inside one of these circles' boxes are visited (fast).
export function paintTerrain(isl, fn, areas = null) {
  for (const mesh of [isl.meshes.near, isl.meshes.far]) {
    const g = mesh.geometry; const p = g.attributes.position.array, c = g.attributes.color.array; let any = false; const n = p.length / 3;
    for (let i = 0; i < n; i++) {
      const x = p[i * 3], z = p[i * 3 + 2];
      if (areas) { let inside = false; for (const a of areas) if (Math.abs(x - a.x) < a.r && Math.abs(z - a.z) < a.r) { inside = true; break; } if (!inside) continue; }
      _c.setRGB(c[i * 3], c[i * 3 + 1], c[i * 3 + 2]);
      if (fn(x, z, p[i * 3 + 1], _c)) { c[i * 3] = _c.r; c[i * 3 + 1] = _c.g; c[i * 3 + 2] = _c.b; any = true; }
    }
    if (any) g.attributes.color.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- waves (match the ocean shader)
export const WAVE_GLSL = /* glsl */`
uniform float uTime, uWaveScale, uWorldSize; uniform sampler2D uDepthTex; uniform vec4 uWaves[5];
vec3 pbWave(vec2 p) {
  vec2 duv = (p + uWorldSize) / (2.0 * uWorldSize);
  float depth = -(texture2D(uDepthTex, duv).r * 40.0 - 30.0);
  float shoreFade = 0.15 + 0.85 * smoothstep(0.0, 8.0, depth);
  float dist = length(p - cameraPosition.xz);
  vec3 disp = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    vec4 w = uWaves[i];
    float fade = i >= 3 ? 1.0 - smoothstep(70.0, 240.0, dist) : 1.0;
    float steep = w.z * uWaveScale * shoreFade * fade; float k = 6.2831853 / w.w; float c = sqrt(9.8 / k);
    float f = k * (dot(w.xy, p) - c * uTime); float a = steep / k; float cf = cos(f);
    disp += vec3(w.x * a * cf, a * sin(f), w.y * a * cf);
  }
  return disp;
}`;
export function waveUniforms(sh, game) {
  const U = game.ocean.uniforms; for (const k of ['uTime', 'uWaveScale', 'uWorldSize', 'uDepthTex', 'uWaves']) sh.uniforms[k] = U[k];
}
// Make an instanced material ride the ocean waves (instance origin sampled). extra: { night: fade by NIGHT (opacity) }
export function waveFloat(m, game, key, { nightOnly = false } = {}) {
  m.onBeforeCompile = (sh) => {
    waveUniforms(sh, game); sh.uniforms.uNightK = NIGHT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + WAVE_GLSL)
      .replace('#include <project_vertex>', `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  mvPosition.xyz += pbWave(vec2(instanceMatrix[3][0], instanceMatrix[3][2]));
#endif
  mvPosition = modelViewMatrix * mvPosition;
  gl_Position = projectionMatrix * mvPosition;`);
    if (nightOnly) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNightK;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.a *= smoothstep(0.15, 0.7, uNightK);');
  };
  m.customProgramCacheKey = () => 'pbwave:' + key;
  return m;
}

// ---------------------------------------------------------------- glowing points (bioluminescence, fireflies, sparkles)
let _dotTex = null;
export function dotTexture() {
  if (_dotTex) return _dotTex;
  const s = 64; const cv = document.createElement('canvas'); cv.width = cv.height = s; const x = cv.getContext('2d');
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s); _dotTex = new THREE.CanvasTexture(cv); return _dotTex;
}
// points: [{x,y,z}] world, colors: hex list; o: size (m), wave (ride waves), night (visible only at night: 0..1 day alpha),
// drift (m of wander), twinkle speed
export function glowPoints(game, pts, o = {}) {
  const n = pts.length; const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), ph = new Float32Array(n); const r = rng(o.seed || 7);
  const cols = (o.colors || [0x7ff6ff]).map((h) => new THREE.Color(h));
  for (let i = 0; i < n; i++) { pos[i * 3] = pts[i].x; pos[i * 3 + 1] = pts[i].y; pos[i * 3 + 2] = pts[i].z; const cc = cols[i % cols.length]; col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b; ph[i] = r() * 100; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
  const U = { uT: shaderTime, uNightK: NIGHT, uTex: { value: dotTexture() }, uSize: { value: (o.size || 0.5) * 380 }, uDay: { value: o.day ?? 0 }, uDrift: { value: o.drift || 0 }, uTw: { value: o.twinkle || 1.5 } };
  if (o.wave) waveUniforms({ uniforms: U }, game);
  const m = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `${o.wave ? WAVE_GLSL : ''}
uniform float uT, uNightK, uSize, uDay, uDrift, uTw; attribute float aPh; attribute vec3 color; varying vec3 vC; varying float vA;
void main(){
  vec3 p = position;
  p.x += sin(uT * 0.31 + aPh) * uDrift; p.z += cos(uT * 0.27 + aPh * 1.3) * uDrift; p.y += sin(uT * 0.6 + aPh * 2.1) * uDrift * 0.3;
  ${o.wave ? 'p += pbWave(p.xz);' : ''}
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float tw = 0.5 + 0.5 * sin(uT * uTw + aPh * 6.0); tw = tw * tw;
  vA = mix(uDay, 1.0, smoothstep(0.2, 0.75, uNightK)) * (0.35 + 0.65 * tw);
  vC = color;
  gl_PointSize = uSize * (0.6 + 0.4 * tw) / max(1.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `uniform sampler2D uTex; varying vec3 vC; varying float vA;
void main(){ float a = texture2D(uTex, gl_PointCoord).a * vA; if (a < 0.01) discard; gl_FragColor = vec4(vC * a * 1.6, a); }`,
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 3; p.name = o.name || 'pb-glow';
  return p;
}

// ---------------------------------------------------------------- save state + misc
export function regionState(game, id) { const S = game.state; S.regions = S.regions || {}; return (S.regions[id] = S.regions[id] || {}); }
export const day = (game) => game.state.world?.day || 1;
// dusk/night for wish lanterns etc.
export const isEvening = (game) => { const h = game.sky?.hour ?? 12; return h >= 18 || h < 5.5; };
// say through a dialog box with an optional named speaker (raw Persian name -> generic portrait)
export function talk(game, lines, opts) { game.ui.dialog?.show?.(lines.map((l) => (Array.isArray(l) ? { who: l[0], text: l[1] } : l)), opts || {}); }
// a ring of points on the shore of an island at angle a (radians) -> {x,z,y,dx,dz}
export function shoreAt(game, isl, a) { return game.world.shorePoint(isl, isl.x + Math.sin(a) * isl.r * 2.2, isl.z + Math.cos(a) * isl.r * 2.2); }
// local-to-world helper for an island-centred frame rotated by yaw
export function frame(isl, yaw = 0) { const c = Math.cos(yaw), s = Math.sin(yaw); return (lx, lz) => ({ x: isl.x + lx * c + lz * s, z: isl.z - lx * s + lz * c }); }
// positional one-shot: distance attenuation from the listener (camera) + both option spellings used in the codebase
export function sfx(game, name, pos = null, vol = 1) {
  const o = { volume: vol, vol }; if (pos) { const c = game.camera.position; o.distance = Math.hypot(pos.x - c.x, pos.y - c.y, pos.z - c.z); o.pos = pos; }
  game.audio.play(name, o);
}
