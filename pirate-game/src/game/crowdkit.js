// Crowd toolkit shared by town life, named people and sea traffic:
// - pooled characters: one Character is built per distinct look (a template that never enters the scene); every
//   person is a cheap clone sharing the template's geometry (a Character is ~17k vertices / ~11 ms to build),
//   and identical body segments are de-duplicated across looks
// - far impostors: everyone beyond ~34 m is drawn as a 5-part silhouette in a handful of instanced draw calls
// - hand props / world props (instruments, broom, crate, lantern, easel, kite...) as vertex-coloured merged meshes
//   on the shared character material (no new shader programs), a cartoon dog, an instanced pigeon flock
// - pooled speech bubbles (canvas textures created once) and the extra animation poses (registered in POSES)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Character, charMaterial, POSES } from '../models/character.js';
import { clamp, lerp } from '../core/util.js';

const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

// ---------------------------------------------------------------- merged vertex-coloured parts
export class Parts {
  constructor() { this.list = []; }
  add(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); geo.dispose();
    _m.compose(_p.set(p[0], p[1], p[2]), _q.setFromEuler(_e.set(r[0], r[1], r[2])), Array.isArray(s) ? _s.set(s[0], s[1], s[2]) : _s.set(s, s, s)); g.applyMatrix4(_m);
    const n = g.attributes.position.count; const arr = new Float32Array(n * 3); _c.set(color);
    for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
    this.list.push(g); return this;
  }
  geometry() { const g = mergeGeometries(this.list, false); g.computeVertexNormals(); g.computeBoundingSphere(); for (const x of this.list) x.dispose(); this.list = []; return g; }
}
const SPH = (r, w = 10, h = 8, ...a) => new THREE.SphereGeometry(r, w, h, ...a);
const CYL = (a, b, h, s = 8, open = false) => new THREE.CylinderGeometry(a, b, h, s, 1, open);
const BOX = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const CAP = (r, l, cs = 3, rs = 8) => new THREE.CapsuleGeometry(r, l, cs, rs);
const CONE = (r, h, s = 8) => new THREE.ConeGeometry(r, h, s);
const TOR = (r, t, rs = 6, ts = 12) => new THREE.TorusGeometry(r, t, rs, ts);

// ---------------------------------------------------------------- pooled characters
const TEMPLATES = new Map(); const GEO_BY_HASH = new Map();
const lookKey = (L) => JSON.stringify(Object.keys(L).sort().map((k) => [k, L[k]]));
function geoHash(g) {
  const a = g.attributes.position.array, c = g.attributes.color?.array; let h = 2166136261 ^ a.length;
  for (let i = 0; i < a.length; i += 3) { h = Math.imul(h ^ Math.round(a[i] * 4096), 16777619); h = Math.imul(h ^ Math.round(a[i + 1] * 4096), 16777619); }
  if (c) for (let i = 0; i < c.length; i += 7) h = Math.imul(h ^ Math.round(c[i] * 1024), 16777619);
  return a.length + ':' + (h >>> 0);
}
function dedupe(group) {
  group.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const k = geoHash(o.geometry); const prev = GEO_BY_HASH.get(k);
    if (prev && prev !== o.geometry) { o.geometry.dispose(); o.geometry = prev; } else GEO_BY_HASH.set(k, o.geometry);
  });
}
function cloneChar(tpl) {
  const src = [], dst = []; tpl.group.traverse((o) => src.push(o)); const group = tpl.group.clone(true); group.traverse((o) => dst.push(o));
  const map = new Map(); for (let i = 0; i < src.length; i++) map.set(src[i], dst[i]);
  const c = Object.create(Character.prototype);
  for (const k of Object.keys(tpl)) {
    const v = tpl[k];
    if (v && v.isObject3D) c[k] = map.get(v) || v;
    else if (Array.isArray(v)) c[k] = v.map((x) => (x && x.isObject3D ? map.get(x) || x : x));
    else if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) c[k] = { ...v };
    else if (v && typeof v === 'object' && typeof v.clone === 'function' && !v.isMaterial && !v.isBufferGeometry && !v.isTexture) c[k] = v.clone();
    else if (ArrayBuffer.isView(v)) c[k] = v.slice(); // per-person state (e.g. the hat/hair/coat spring values)
    else c[k] = v;
  }
  // a skinned body must follow the clone's own bones (Object3D.clone keeps the template's skeleton)
  for (let i = 0; i < src.length; i++) {
    const a = src[i], b = dst[i]; if (!a.isSkinnedMesh) continue;
    b.bind(new THREE.Skeleton(a.skeleton.bones.map((x) => map.get(x) || x), a.skeleton.boneInverses), a.bindMatrix);
  }
  c.group = group; c.tools = {}; c.tool = null; c.pose = {}; c.target = {}; c.t = Math.random() * 10; c.phase = Math.random() * 6; c.anim = 'idle'; c.animT = 0; c.speed = 0; c.lod = 0;
  c.face = { ...tpl.face, blink: 0, mouth: 0, talk: 0 }; c.nextBlink = 1 + Math.random() * 3; // every face field the model reads (eye, pupil, look...)
  c.fidT = 2 + Math.random() * 10; c.shiftT = 1 + Math.random() * 6; c.saccT = Math.random() * 2; // desynchronised idles (fidgets, weight shifts, glances)
  return c;
}
/** A Character sharing geometry with every other person of the same look (build once per look, at load time). */
export function makeChar(look, name = 'folk') {
  const key = lookKey(look); let tpl = TEMPLATES.get(key);
  if (!tpl) { tpl = new Character(look, { name }); dedupe(tpl.group); TEMPLATES.set(key, tpl); }
  const c = cloneChar(tpl); c.group.name = name; return c;
}

// wardrobe: a fixed set of looks so the crowd shares geometry (variety comes from props, tools and activities)
const SK = [0xf6d2b5, 0xeab38f, 0xd99a6c, 0xc98d62, 0xa86b45, 0x8a5636, 0x6b4128];
const HR = [0x2b1a0e, 0x5a2d16, 0x9a3b1e, 0xd9a441, 0x1e1e1e, 0x7a4a26, 0xeeeeee];
export const WARDROBE = {
  man: [
    { skin: SK[2], hair: HR[0], hairStyle: 'short', hat: 'bandana', bandana: 0xd1442f, shirt: 0xffffff, stripes: 0x2f80c8, pants: 0x2c3e50, mustache: true },
    { skin: SK[4], hair: HR[4], hairStyle: 'short', hat: 'none', beard: HR[4], shirt: 0xf2c14e, coat: 0x795548, pants: 0x3b3b3b },
    { skin: SK[1], hair: HR[1], hairStyle: 'messy', hat: 'straw', shirt: 0x3fae5a, pants: 0x8a6d3b },
    { skin: SK[5], hair: HR[0], hairStyle: 'bald', hat: 'turban', shirt: 0xf6e7c1, coat: 0x16a085, pants: 0x5a4632, beard: HR[0], fat: true },
    { skin: SK[0], hair: HR[3], hairStyle: 'short', hat: 'beanie', beanie: 0x2f80c8, shirt: 0xd1442f, pants: 0x1d3557 },
    { skin: SK[3], hair: HR[5], hairStyle: 'short', hat: 'tricorn', shirt: 0xf3ead8, coat: 0x34495e, pants: 0x3b3b3b, beard: HR[5] },
    { skin: SK[6], hair: HR[4], hairStyle: 'short', hat: 'none', shirt: 0xe67e22, pants: 0x2c3e50, mustache: true },
    { skin: SK[2], hair: HR[6], hairStyle: 'bald', hat: 'none', beard: HR[6], shirt: 0x8e44ad, coat: 0x5a4632, pants: 0x3b3b3b, glasses: true },
  ],
  woman: [
    { skin: SK[1], hair: HR[1], hairStyle: 'long', hat: 'flower', shirt: 0xffffff, coat: 0xf06292, skirt: true, pants: 0x5a4632 },
    { skin: SK[3], hair: HR[0], hairStyle: 'bun', hat: 'none', shirt: 0x2f80c8, skirt: true, pants: 0x3b3b3b, scarf: 0xf2c14e },
    { skin: SK[0], hair: HR[3], hairStyle: 'braid', hat: 'straw', shirt: 0x3fae5a, pants: 0x7a5a3a, skirt: true },
    { skin: SK[5], hair: HR[4], hairStyle: 'long', hat: 'bandana', bandana: 0x8e44ad, shirt: 0xf2c14e, pants: 0x2c3e50 },
    { skin: SK[2], hair: HR[2], hairStyle: 'bun', hat: 'none', shirt: 0xf3ead8, coat: 0x16a085, skirt: true, pants: 0x3b3b3b, apron: 0xf3ead8 },
    { skin: SK[4], hair: HR[6], hairStyle: 'bun', hat: 'none', shirt: 0xdcc6f0, coat: 0x6a3d9a, skirt: true, pants: 0x3b3b3b, glasses: true },
    { skin: SK[1], hair: HR[5], hairStyle: 'long', hat: 'beret', shirt: 0xd1442f, pants: 0x1d3557 },
  ],
  sailor: [
    { skin: SK[3], hair: HR[0], hairStyle: 'short', hat: 'bandana', bandana: 0x2f80c8, shirt: 0xffffff, stripes: 0x1d3557, pants: 0x1d3557, muscles: true },
    { skin: SK[5], hair: HR[4], hairStyle: 'bald', hat: 'beanie', beanie: 0xd1442f, shirt: 0xffffff, stripes: 0xd1442f, pants: 0x3b3b3b, beard: HR[4], muscles: true },
    { skin: SK[1], hair: HR[2], hairStyle: 'messy', hat: 'none', shirt: 0xf2c14e, pants: 0x5a4632, scarf: 0xd1442f },
  ],
  kid: [
    { skin: SK[1], hair: HR[0], hairStyle: 'messy', hat: 'none', shirt: 0xd1442f, pants: 0x2c3e50, kid: true, size: 0.72 },
    { skin: SK[3], hair: HR[1], hairStyle: 'braid', hat: 'none', shirt: 0xf06292, pants: 0x5a4632, skirt: true, kid: true, size: 0.7 },
    { skin: SK[4], hair: HR[4], hairStyle: 'short', hat: 'straw', shirt: 0x3fae5a, pants: 0x8a6d3b, kid: true, size: 0.74 },
    { skin: SK[0], hair: HR[3], hairStyle: 'long', hat: 'flower', shirt: 0x4cc9f0, pants: 0x3b3b3b, skirt: true, kid: true, size: 0.68 },
    { skin: SK[2], hair: HR[5], hairStyle: 'messy', hat: 'bandana', bandana: 0xf2c14e, shirt: 0xffffff, stripes: 0x2f80c8, pants: 0x1d3557, kid: true, size: 0.72 },
    { skin: SK[5], hair: HR[0], hairStyle: 'bun', hat: 'none', shirt: 0xf2c14e, pants: 0x2c3e50, kid: true, size: 0.7 },
  ],
  elder: [
    { skin: SK[1], hair: HR[6], hairStyle: 'bun', hat: 'none', shirt: 0xf3ead8, coat: 0x8a5a7a, skirt: true, pants: 0x3b3b3b, glasses: true, scarf: 0xb22a2a },
    { skin: SK[3], hair: HR[6], hairStyle: 'bald', hat: 'beret', shirt: 0xf3ead8, coat: 0x5a6a4a, pants: 0x3b3b3b, beard: HR[6] },
    { skin: SK[5], hair: HR[6], hairStyle: 'short', hat: 'turban', shirt: 0xffffff, coat: 0x34495e, pants: 0x5a4632, beard: HR[6], fat: true },
  ],
  swim: [
    { skin: SK[2], hair: HR[0], hairStyle: 'short', hat: 'none', shirt: SK[2], pants: 0x2f80c8, boots: SK[2] },
    { skin: SK[0], hair: HR[3], hairStyle: 'long', hat: 'none', shirt: 0xf06292, pants: 0xf06292, boots: SK[0] },
    { skin: SK[4], hair: HR[4], hairStyle: 'messy', hat: 'none', shirt: SK[4], pants: 0xd1442f, boots: SK[4], kid: true, size: 0.72 },
  ],
  watch: [{ skin: SK[2], hair: HR[5], hairStyle: 'short', hat: 'tricorn', shirt: 0xf3ead8, coat: 0x1f3c78, pants: 0x2a2a35, beard: HR[5], scarf: 0xf2c230 }],
};
/** pick a look from a wardrobe group with a stable index */
export function wardrobe(kind, i) { const W = WARDROBE[kind] || WARDROBE.man; return W[((i % W.length) + W.length) % W.length]; }
export function adultLook(i) { return i % 2 ? wardrobe('woman', i >> 1) : wardrobe('man', i >> 1); }

// ---------------------------------------------------------------- far impostors (instanced silhouettes)
export class Impostors {
  constructor(scene, max = 240) {
    this.max = max; this.n = 0; this.prevN = -1;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0 });
    const legs = new Parts().add(CYL(0.085, 0.075, 0.74, 6), 0xffffff, [0.1, 0.4, 0]).add(CYL(0.085, 0.075, 0.74, 6), 0xffffff, [-0.1, 0.4, 0]).add(BOX(0.16, 0.08, 0.28), 0x777777, [0.1, 0.04, 0.05]).add(BOX(0.16, 0.08, 0.28), 0x777777, [-0.1, 0.04, 0.05]).geometry();
    const skirt = new Parts().add(CYL(0.22, 0.38, 0.55, 8, true), 0xffffff, [0, 0.56, 0]).geometry();
    const torso = new Parts().add(CAP(0.21, 0.36, 2, 8), 0xffffff, [0, 1.1, 0], [0, 0, 0], [1, 1, 0.8]).add(CAP(0.065, 0.42, 2, 6), 0xffffff, [0.28, 1.06, 0], [0, 0, 0.14]).add(CAP(0.065, 0.42, 2, 6), 0xffffff, [-0.28, 1.06, 0], [0, 0, -0.14]).geometry();
    const head = new Parts().add(SPH(0.27, 10, 8), 0xffffff, [0, 1.6, 0]).add(CYL(0.07, 0.08, 0.14, 6), 0xffffff, [0, 1.38, 0]).geometry();
    const hat = new Parts().add(SPH(0.29, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5), 0xffffff, [0, 0, 0]).geometry(); // centred: placed per instance
    const mk = (geo) => { const im = new THREE.InstancedMesh(geo, mat, max); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; im.count = 0; im.visible = false; im.name = 'crowd-impostor'; scene.add(im); return im; };
    this.legs = mk(legs); this.skirt = mk(skirt); this.torso = mk(torso); this.head = mk(head); this.hat = mk(hat);
    this.parts = [this.legs, this.skirt, this.torso, this.head, this.hat];
    const z = new THREE.Color(0xffffff); for (const im of this.parts) for (let i = 0; i < max; i++) im.setColorAt(i, z);
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
  }
  info(look) {
    const L = look; const hatCol = { tricorn: 0x2a1a10, captain: 0x1e2a44, bandana: L.bandana ?? 0xd1442f, straw: 0xe8c872, turban: 0xe74c3c, beret: 0xc0392b, beanie: L.beanie ?? 0xd4442e, flower: L.hair }[L.hat];
    const hc = hatCol ?? (L.hairStyle === 'bald' ? null : L.hair ?? 0x3a2214);
    const s = (L.size || 1) * (L.kid ? 0.6 : 1);
    return { s, sx: s * (L.fat ? 1.22 : 1), legs: new THREE.Color(L.pants ?? 0x3b3b3b), torso: new THREE.Color(L.coat ?? L.shirt ?? 0xf3ead8), head: new THREE.Color(L.skin ?? 0xeab38f), hat: hc != null ? new THREE.Color(hc) : null, skirt: L.skirt ? new THREE.Color(L.coat ?? L.shirt) : null, wide: L.hat === 'straw', tall: L.hat === 'turban' || L.hat === 'tricorn' || L.hat === 'captain' };
  }
  begin() { this.n = 0; }
  /** add one silhouette; ch = Character (look cached on it). mode: 0 standing, 1 seated, 2 lying, 3 swimming */
  push(ch, x, y, z, yaw, bob = 0, mode = 0) {
    if (this.n >= this.max) return false; const i = this.n++;
    const I = ch._imp || (ch._imp = this.info(ch.look));
    if (mode === 2) { _q.setFromEuler(_e.set(-Math.PI / 2, yaw, 0, 'YXZ')); y += 0.25 * I.s; }
    else { _q.setFromAxisAngle(UP, yaw); if (mode === 1) y -= 0.42 * I.s; else if (mode === 3) y -= 1.15 * I.s; }
    _m.compose(_p.set(x, y + bob, z), _q, _s.set(I.sx, I.s, I.sx));
    this.legs.setMatrixAt(i, _m); this.legs.setColorAt(i, I.legs);
    this.torso.setMatrixAt(i, _m); this.torso.setColorAt(i, I.torso);
    this.head.setMatrixAt(i, _m); this.head.setColorAt(i, I.head);
    if (I.skirt) { this.skirt.setMatrixAt(i, _m); this.skirt.setColorAt(i, I.skirt); } else this.skirt.setMatrixAt(i, this.zero);
    if (I.hat) { const k = I.wide ? 1.7 : 1; _m2.makeTranslation(0, 1.63, 0).premultiply(_m); _m2.multiply(_m.makeScale(k, I.wide ? 0.45 : I.tall ? 1.15 : 1, k)); this.hat.setMatrixAt(i, _m2); this.hat.setColorAt(i, I.hat); } else this.hat.setMatrixAt(i, this.zero);
    return true;
  }
  end() {
    const n = this.n; if (n === 0 && this.prevN === 0) return; this.prevN = n;
    for (const im of this.parts) { im.count = n; im.visible = n > 0; if (n) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; } }
  }
}

// ---------------------------------------------------------------- level of detail for one character
// returns 0 = full model, 1 = impostor, 2 = hidden. Hidden / impostor characters are detached from the scene graph
// (three.js still walks invisible subtrees in updateMatrixWorld, so `visible = false` alone saves little).
// full: radius for full models (shrinks between minFull and maxFull to keep at most `cap` full models — nearest first —
// since each full character is ~16 draw calls; impostors are one instanced call for the whole crowd)
export const LOD = { full: 34, maxFull: 34, minFull: 12, hide: 140, face: 20, cap: 12, count: 0 };
/** once per outdoor frame, before any lodChar(): adapt the full-model radius to last frame's count */
export function lodBegin(density = 1) {
  LOD.cap = Math.max(4, Math.round(14 * density)); const n = LOD.count; LOD.count = 0;
  if (n > LOD.cap) LOD.full = Math.max(LOD.minFull, LOD.full - (n - LOD.cap > 4 ? 3 : 1));
  else if (n < LOD.cap - 2) LOD.full = Math.min(LOD.maxFull, LOD.full + 0.5);
}
export function setShown(obj, on, parent) { const g = obj.group || obj; if (on) { if (g.parent !== parent) parent.add(g); } else if (g.parent) g.parent.remove(g); }
/** compile the shader programs of pooled (possibly detached) objects during loading, with the outdoor scene's lights and
 *  the render target the scene is really drawn into, so nothing compiles (and hitches) the first time it comes into view */
export function warmCompile(g, objs) {
  const R = g.renderer?.renderer; if (!R?.compile || !g.scene || !g.camera) return;
  const prev = R.getRenderTarget(); const rt = g.renderer.composer?.renderTarget1 || null;
  try { R.setRenderTarget(rt); for (const o of objs) if (o) R.compile(o, g.camera, g.scene); } catch (e) { console.warn('warmCompile', e); }
  R.setRenderTarget(prev);
}
export function lodChar(imp, ch, d2, x, y, z, yaw, parent, bob = 0, mode = 0) {
  const prev = ch._lod ?? 2; const full = LOD.full + (prev === 0 ? 3 : 0);
  if (d2 > LOD.hide * LOD.hide) { setShown(ch, false); ch._lod = 2; return 2; }
  if (d2 > full * full && imp) { setShown(ch, false); imp.push(ch, x, y, z, yaw, bob, mode); ch._lod = 1; return 1; }
  setShown(ch, true, parent); ch.setLOD(d2 > LOD.face * LOD.face); ch._lod = 0; LOD.count++; return 0;
}

// ---------------------------------------------------------------- props
const W = 0x8a5a2b, DW = 0x5a3418, GOLD = 0xd9a83a, IRON = 0x3a3d44;
const PROPS = {
  tar: (P) => { P.add(SPH(0.11, 10, 8), 0x8a4a22, [0, 0, 0], [0, 0, 0], [1.25, 1, 0.62]).add(SPH(0.08, 10, 8), 0x8a4a22, [0.16, 0, 0], [0, 0, 0], [1, 1, 0.6]).add(CYL(0.1, 0.1, 0.012, 12), 0xf2e2c0, [0, 0, 0.066], [Math.PI / 2, 0, 0]).add(BOX(0.44, 0.045, 0.03), 0x4a2a12, [0.42, 0, 0.01]).add(BOX(0.1, 0.06, 0.05), 0x4a2a12, [0.68, 0.01, 0]); for (let i = 0; i < 3; i++) P.add(CYL(0.008, 0.008, 0.08, 4), GOLD, [0.66 + i * 0.03, 0.05, 0]); },
  ney: (P) => { P.add(CYL(0.017, 0.017, 0.62, 6), 0xd9b77a, [0, 0, 0.31], [Math.PI / 2, 0, 0]); for (let i = 0; i < 4; i++) P.add(CYL(0.02, 0.02, 0.015, 6), 0x8a5a2b, [0, 0, 0.08 + i * 0.15], [Math.PI / 2, 0, 0]); },
  daf: (P) => { P.add(CYL(0.22, 0.22, 0.06, 16, true), W, [0, 0, 0], [Math.PI / 2, 0, 0]).add(CYL(0.215, 0.215, 0.008, 16), 0xf3e3c3, [0, 0, 0.026], [Math.PI / 2, 0, 0]); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; P.add(TOR(0.025, 0.006, 4, 8), GOLD, [Math.cos(a) * 0.2, Math.sin(a) * 0.2, -0.02]); } },
  tombak: (P) => { P.add(CYL(0.15, 0.07, 0.24, 12), 0x9a4a22, [0, 0.1, 0]).add(CYL(0.07, 0.1, 0.16, 10), 0x9a4a22, [0, -0.1, 0]).add(CYL(0.148, 0.148, 0.01, 12), 0xf3e3c3, [0, 0.225, 0]).add(TOR(0.15, 0.012, 4, 14), GOLD, [0, 0.215, 0], [Math.PI / 2, 0, 0]); },
  broom: (P) => { P.add(CYL(0.02, 0.02, 1.35, 6), 0x9a6a3a, [0, -0.25, 0.1], [0.25, 0, 0]).add(CONE(0.13, 0.32, 8), 0xd9b25a, [0, -0.98, 0.29], [0.25, 0, 0]); },
  brush: (P) => { P.add(CYL(0.01, 0.012, 0.32, 5), 0xd9a441, [0, 0, 0.12], [Math.PI / 2, 0, 0]).add(CONE(0.018, 0.06, 5), 0x2f80c8, [0, 0, 0.3], [Math.PI / 2, 0, 0]); },
  palette: (P) => { P.add(CYL(0.16, 0.16, 0.015, 12), 0xd9b77a, [0.08, 0, 0.05], [0, 0, 0], [1, 1, 0.75]); const cs = [0xd1442f, 0x2f80c8, 0xf2c14e, 0x3fae5a, 0xffffff]; cs.forEach((c, i) => P.add(SPH(0.025, 6, 4), c, [0.02 + Math.cos(i) * 0.09, 0.012, 0.05 + Math.sin(i) * 0.07])); },
  easel: (P) => {
    for (const [x, z, rx, rz] of [[-0.35, 0.1, -0.12, -0.18], [0.35, 0.1, -0.12, 0.18], [0, -0.35, 0.28, 0]]) P.add(CYL(0.025, 0.03, 1.75, 5), W, [x * 0.6, 0.85, z * 0.6], [rx, 0, rz]);
    P.add(BOX(0.82, 0.05, 0.08), DW, [0, 0.72, 0.13]).add(BOX(0.86, 0.66, 0.04), 0xfbf6ea, [0, 1.08, 0.13], [-0.12, 0, 0]);
    const cs = [[0x6fc3ff, 0, 1.22, 0.7, 0.3], [0x2f74b5, 0, 0.96, 0.7, 0.2], [0xf2c14e, 0.22, 1.3, 0.12, 0.12], [0x8a5a2b, -0.12, 0.95, 0.3, 0.06], [0xffffff, -0.12, 1.08, 0.05, 0.22], [0xd1442f, -0.05, 1.12, 0.2, 0.08]];
    for (const [c, x, y, w, h] of cs) P.add(BOX(w, h, 0.01), c, [x, y, 0.16 - (y - 1.08) * 0.12], [-0.12, 0, 0]);
  },
  lantern: (P) => { P.add(BOX(0.16, 0.03, 0.16), IRON, [0, 0.0, 0]).add(BOX(0.18, 0.04, 0.18), IRON, [0, 0.24, 0]).add(CONE(0.12, 0.1, 4), IRON, [0, 0.31, 0], [0, Math.PI / 4, 0]).add(TOR(0.05, 0.01, 4, 8), IRON, [0, 0.39, 0]); for (const [x, z] of [[-0.07, -0.07], [0.07, -0.07], [-0.07, 0.07], [0.07, 0.07]]) P.add(BOX(0.02, 0.22, 0.02), IRON, [x, 0.12, z]); },
  lanternGlass: (P) => { P.add(BOX(0.12, 0.2, 0.12), 0xffd27a, [0, 0.12, 0]); },
  crate: (P) => { P.add(BOX(0.52, 0.42, 0.42), 0xb07a45); for (const y of [-0.15, 0.15]) P.add(BOX(0.54, 0.06, 0.44), 0x7a4a24, [0, y, 0]); P.add(BOX(0.06, 0.44, 0.44), 0x7a4a24, [0, 0, 0]); },
  barrel: (P) => { P.add(CYL(0.22, 0.22, 0.56, 10), 0x9a6234).add(CYL(0.24, 0.24, 0.6, 10), 0x9a6234, [0, 0, 0], [0, 0, 0], [0.96, 0.82, 0.96]); for (const y of [-0.19, 0.19]) P.add(TOR(0.235, 0.02, 4, 12), IRON, [0, y, 0], [Math.PI / 2, 0, 0]); },
  sack: (P) => { P.add(SPH(0.22, 8, 6), 0xd8c08a, [0, 0, 0], [0, 0, 0], [1.1, 1.3, 0.85]).add(CYL(0.06, 0.09, 0.1, 6), 0xb89a6a, [0, 0.3, 0]); },
  basket: (P) => { P.add(CYL(0.16, 0.12, 0.16, 10, true), 0xc8954a, [0, -0.12, 0.08]).add(CYL(0.12, 0.12, 0.01, 10), 0xa87a3a, [0, -0.2, 0.08]).add(TOR(0.13, 0.012, 4, 10, Math.PI), 0xa87a3a, [0, -0.05, 0.08]).add(SPH(0.05, 6, 4), 0xe0452a, [0.05, -0.04, 0.1]).add(SPH(0.05, 6, 4), 0xf2c14e, [-0.05, -0.04, 0.06]); },
  book: (P) => { P.add(BOX(0.26, 0.03, 0.2), 0x8e2a3a, [0, 0, 0.12]).add(BOX(0.25, 0.035, 0.19), 0xfbf6ea, [0, 0.005, 0.12]); },
  ball: (P) => { P.add(SPH(0.11, 10, 8, 0, Math.PI), 0xd1442f).add(SPH(0.11, 10, 8, Math.PI, Math.PI), 0xf2c14e); },
  beachBall: (P) => { const cs = [0xd1442f, 0xffffff, 0x2f80c8, 0xffffff, 0xf2c14e, 0xffffff]; cs.forEach((c, i) => P.add(SPH(0.24, 4, 8, (i / 6) * Math.PI * 2, Math.PI / 3), c)); },
  jball0: (P) => { P.add(SPH(0.07, 8, 6), 0xd1442f); }, jball1: (P) => { P.add(SPH(0.07, 8, 6), 0x2f80c8); }, jball2: (P) => { P.add(SPH(0.07, 8, 6), 0xf2c14e); },
  bobber: (P) => { P.add(SPH(0.06, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0xe0302a).add(SPH(0.06, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0xffffff); },
  line: (P) => { P.add(CYL(0.006, 0.006, 1, 3), 0xeeeeee, [0, 0.5, 0]); },
  towel: (P) => { const cs = [0x2f80c8, 0xffffff, 0x2f80c8, 0xffffff, 0x2f80c8, 0xffffff, 0x2f80c8]; cs.forEach((c, i) => P.add(BOX(0.9, 0.02, 0.28), c, [0, 0.01, -0.84 + i * 0.28])); },
  blanket: (P) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) P.add(BOX(0.5, 0.02, 0.5), (i + j) % 2 ? 0xffffff : 0xd1442f, [-0.75 + i * 0.5, 0.01, -0.75 + j * 0.5]); P.add(CYL(0.18, 0.15, 0.2, 8), 0xc8954a, [0.6, 0.11, 0.55]).add(SPH(0.06, 6, 4), 0xe0452a, [0.55, 0.24, 0.55]).add(CYL(0.05, 0.05, 0.22, 6), 0x3fae5a, [0.2, 0.12, 0.7]); },
  snowman: (P) => { P.add(SPH(0.55, 12, 9), 0xf6fbff, [0, 0.45, 0]).add(SPH(0.4, 12, 9), 0xf6fbff, [0, 1.1, 0]).add(SPH(0.28, 12, 9), 0xf6fbff, [0, 1.6, 0]).add(CONE(0.05, 0.3, 6), 0xff8a2a, [0, 1.6, 0.36], [Math.PI / 2, 0, 0]); for (const x of [-0.1, 0.1]) P.add(SPH(0.035, 6, 4), 0x1e1e1e, [x, 1.68, 0.25]); for (let i = 0; i < 3; i++) P.add(SPH(0.04, 6, 4), 0x1e1e1e, [0, 0.95 + i * 0.15, 0.38]); P.add(TOR(0.27, 0.06, 6, 12), 0xd1442f, [0, 1.38, 0], [Math.PI / 2, 0, 0]).add(CYL(0.2, 0.2, 0.04, 10), 0x2a2a2e, [0, 1.84, 0]).add(CYL(0.14, 0.14, 0.26, 10), 0x2a2a2e, [0, 1.98, 0]); for (const sd of [-1, 1]) P.add(CYL(0.02, 0.02, 0.6, 4), 0x6b4428, [sd * 0.55, 1.2, 0], [0, 0, sd * 1.0]); },
  sandcastle: (P) => { const S = 0xe6c98a; P.add(BOX(1.0, 0.35, 1.0), S, [0, 0.17, 0]); for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) { P.add(CYL(0.17, 0.2, 0.6, 8), S, [x, 0.3, z]).add(CONE(0.2, 0.22, 8), 0xd9b77a, [x, 0.71, z]); } P.add(CYL(0.22, 0.25, 0.75, 8), S, [0, 0.55, 0]).add(CYL(0.01, 0.01, 0.4, 4), 0x5a3418, [0, 1.1, 0]).add(BOX(0.16, 0.1, 0.01), 0xd1442f, [0.08, 1.24, 0]); },
  stick: (P) => { P.add(CYL(0.02, 0.025, 0.55, 5), 0x7a4a24, [0, 0, 0.18], [Math.PI / 2, 0, 0.2]); },
  ladle: (P) => { P.add(CYL(0.012, 0.012, 0.7, 5), 0x9a9aa2, [0, -0.25, 0.08], [0.3, 0, 0]).add(SPH(0.06, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0x9a9aa2, [0, -0.58, 0.18]); },
  pot: (P) => { P.add(SPH(0.6, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0x2e3036, [0, 0.65, 0]).add(TOR(0.6, 0.05, 6, 18), 0x3a3d44, [0, 0.65, 0], [Math.PI / 2, 0, 0]).add(CYL(0.55, 0.55, 0.02, 16), 0xe0a040, [0, 0.58, 0]); for (let i = 0; i < 3; i++) { const a = i * 2.1; P.add(CYL(0.04, 0.04, 0.7, 4), IRON, [Math.cos(a) * 0.5, 0.25, Math.sin(a) * 0.5]); } for (let i = 0; i < 5; i++) { const a = i * 1.26; P.add(SPH(0.14, 6, 4), 0x8a8a8a, [Math.cos(a) * 0.38, 0.06, Math.sin(a) * 0.38]); } P.add(CONE(0.22, 0.4, 6), 0xff8a2a, [0, 0.22, 0]).add(CONE(0.12, 0.3, 5), 0xffd23a, [0, 0.2, 0]); },
  telescope: (P) => { for (let i = 0; i < 3; i++) { const a = i * 2.094; P.add(CYL(0.025, 0.03, 1.4, 5), W, [Math.sin(a) * 0.28, 0.68, Math.cos(a) * 0.28], [Math.cos(a) * 0.22, 0, -Math.sin(a) * 0.22]); } P.add(CYL(0.08, 0.11, 1.3, 10), 0xc9a24a, [0, 1.6, 0.25], [-0.95, 0, 0]).add(CYL(0.12, 0.12, 0.08, 10), 0x6b3f1f, [0, 1.95, 0.75], [-0.95, 0, 0]).add(CYL(0.05, 0.05, 0.12, 8), 0x2a2a2e, [0, 1.25, -0.25], [-0.95, 0, 0]); },
  chefHat: (P) => { P.add(CYL(0.21, 0.21, 0.2, 12), 0xffffff, [0, 0.1, 0]).add(SPH(0.27, 10, 6), 0xffffff, [0, 0.27, 0], [0, 0, 0], [1, 0.75, 1]); for (let i = 0; i < 5; i++) { const a = i * 1.256; P.add(SPH(0.13, 6, 4), 0xffffff, [Math.cos(a) * 0.17, 0.3, Math.sin(a) * 0.17]); } },
  starHat: (P) => { P.add(CONE(0.24, 0.6, 10), 0x26306e, [0, 0.3, 0]).add(CYL(0.36, 0.36, 0.03, 14), 0x26306e, [0, 0.01, 0]); for (const [y, a] of [[0.25, 0.4], [0.42, 2.4], [0.16, 4.2]]) P.add(new THREE.OctahedronGeometry(0.05, 0), 0xffd23a, [Math.cos(a) * (0.26 - y * 0.35), y, Math.sin(a) * (0.26 - y * 0.35)]); },
  kite: (P) => { P.add(new THREE.OctahedronGeometry(0.5, 0), 0xd1442f, [0, 0, 0], [0, 0, 0], [0.8, 1.15, 0.06]).add(BOX(0.05, 1.1, 0.07), 0xf2c14e, [0, 0, 0.03]).add(BOX(0.8, 0.05, 0.07), 0xf2c14e, [0, 0.12, 0.03]); for (let i = 0; i < 5; i++) P.add(BOX(0.16, 0.08, 0.02), [0x2f80c8, 0xf2c14e, 0x3fae5a, 0xf06292, 0xffffff][i], [Math.sin(i * 1.3) * 0.12, -0.7 - i * 0.24, 0], [0, 0, 0.4 * (i % 2 ? 1 : -1)]); },
  knit: (P) => { P.add(CYL(0.006, 0.006, 0.35, 4), 0xc9a24a, [-0.04, 0, 0.1], [0.4, 0, 0.6]).add(CYL(0.006, 0.006, 0.35, 4), 0xc9a24a, [0.04, 0, 0.1], [0.4, 0, -0.6]).add(BOX(0.22, 0.12, 0.03), 0xd1442f, [0, -0.08, 0.08]); },
  yarn: (P) => { P.add(SPH(0.09, 8, 6), 0xf06292).add(TOR(0.09, 0.012, 4, 10), 0xd9487a, [0, 0, 0], [0.5, 0.3, 0]); },
  wateringCan: (P) => { P.add(CYL(0.12, 0.13, 0.22, 10), 0x3fae5a, [0, -0.15, 0.12]).add(CYL(0.015, 0.025, 0.3, 5), 0x3fae5a, [0, -0.1, 0.32], [1.0, 0, 0]).add(TOR(0.08, 0.015, 4, 8, Math.PI), 0x2e8a48, [0, -0.02, 0.06], [0, Math.PI / 2, 0]); },
  bag: (P) => { P.add(BOX(0.26, 0.24, 0.09), 0x8a5a2b, [0.24, -0.05, 0.04]).add(BOX(0.27, 0.08, 0.1), 0x6b4428, [0.24, 0.05, 0.05]).add(TOR(0.27, 0.012, 4, 16), 0x6b4428, [0.02, 0.25, 0.0], [0, 0, 0.9], [1, 1.3, 1]).add(BOX(0.16, 0.08, 0.01), 0xfbf6ea, [0.24, 0.12, 0.09]); },
  windvane: (P) => { P.add(CYL(0.04, 0.05, 2.6, 6), 0x6b6f76, [0, 1.3, 0]).add(SPH(0.08, 6, 4), GOLD, [0, 2.62, 0]); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; P.add(BOX(0.5, 0.02, 0.02), 0x6b6f76, [Math.cos(a) * 0.25, 2.0, Math.sin(a) * 0.25], [0, -a, 0]); } },
  vaneArrow: (P) => { P.add(BOX(0.04, 0.04, 0.9), GOLD).add(CONE(0.08, 0.2, 4), GOLD, [0, 0, 0.5], [Math.PI / 2, 0, 0]).add(BOX(0.02, 0.22, 0.2), GOLD, [0, 0, -0.42]); },
  fish: (P) => { P.add(SPH(0.1, 8, 6), 0x9ec8e8, [0, 0, 0], [0, 0, 0], [0.55, 0.8, 1.7]).add(CONE(0.09, 0.14, 4), 0x6a9ac0, [0, 0, -0.22], [-Math.PI / 2, 0, 0], [0.4, 1, 1.2]); },
  boot: (P) => { P.add(CYL(0.07, 0.07, 0.22, 8), 0x5a3a24, [0, 0.11, 0]).add(BOX(0.13, 0.07, 0.22), 0x5a3a24, [0, 0.03, 0.06]); },
  iceHole: (P) => { P.add(CYL(0.45, 0.5, 0.04, 14), 0x1d4f73, [0, 0, 0]).add(TOR(0.48, 0.07, 5, 14), 0xeaf6ff, [0, 0.02, 0], [Math.PI / 2, 0, 0]); },
  flowerBed: (P) => { P.add(SPH(0.6, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0x6b4428, [0, -0.25, 0], [0, 0, 0], [1, 0.5, 1]); },
  flowers: (P) => { P.add(SPH(0.6, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0x6b4428, [0, -0.25, 0], [0, 0, 0], [1, 0.5, 1]); const cs = [0xff5c8a, 0xffd23a, 0xb388eb, 0xff8a3d, 0xffffff, 0x4cc9f0]; for (let i = 0; i < 9; i++) { const a = i * 2.39, r = 0.15 + (i % 3) * 0.15; P.add(CYL(0.012, 0.012, 0.35, 4), 0x3f9a2f, [Math.cos(a) * r, 0.17, Math.sin(a) * r]); for (let k = 0; k < 5; k++) P.add(SPH(0.045, 5, 4), cs[i % cs.length], [Math.cos(a) * r + Math.cos(k * 1.26) * 0.05, 0.36, Math.sin(a) * r + Math.sin(k * 1.26) * 0.05]); P.add(SPH(0.03, 5, 4), 0xffe14d, [Math.cos(a) * r, 0.37, Math.sin(a) * r]); } },
  orchid: (P) => { P.add(CYL(0.015, 0.02, 0.6, 4), 0x3f9a2f, [0, 0.3, 0]); for (let k = 0; k < 5; k++) { const a = k * 1.256; P.add(SPH(0.09, 6, 4), k % 2 ? 0xe28cff : 0xffffff, [Math.cos(a) * 0.1, 0.65, Math.sin(a) * 0.1], [0, 0, 0], [1, 0.4, 1.4]); } P.add(SPH(0.04, 5, 4), 0xffd23a, [0, 0.68, 0]); for (const sd of [-1, 1]) P.add(SPH(0.12, 6, 4), 0x3f9a2f, [sd * 0.1, 0.08, 0], [0, 0, 0], [1.2, 0.2, 0.5]); },
  meteor: (P) => { P.add(new THREE.IcosahedronGeometry(0.35, 0), 0x4a4a58).add(new THREE.OctahedronGeometry(0.16, 0), 0x9fe6ff, [0.2, 0.25, 0.1]).add(new THREE.OctahedronGeometry(0.12, 0), 0xfff27a, [-0.2, 0.2, -0.1]); },
  anchor: (P) => { const G = 0xffc83a; P.add(CYL(0.06, 0.06, 1.4, 8), G, [0, 0.7, 0]).add(TOR(0.13, 0.04, 6, 12), G, [0, 1.5, 0]).add(BOX(0.7, 0.08, 0.08), G, [0, 1.15, 0]).add(TOR(0.48, 0.06, 6, 16, Math.PI), G, [0, 0.45, 0], [0, 0, Math.PI]); for (const sd of [-1, 1]) P.add(CONE(0.12, 0.25, 4), G, [sd * 0.48, 0.5, 0], [0, 0, sd * 0.6]); },
  pole: (P) => { P.add(CYL(0.05, 0.07, 2.4, 6), 0x5a3418, [0, 1.2, 0]).add(BOX(0.5, 0.06, 0.06), 0x5a3418, [0.2, 2.35, 0]); },
  postSign: (P) => { P.add(CYL(0.05, 0.06, 1.6, 6), DW, [0, 0.8, 0]).add(BOX(0.7, 0.4, 0.06), 0xf2c14e, [0, 1.5, 0]).add(BOX(0.5, 0.06, 0.07), 0xd1442f, [0, 1.5, 0]); },
  lanternPost: (P) => { P.add(CYL(0.07, 0.09, 2.2, 6), DW, [0, 1.1, 0]).add(BOX(0.5, 0.06, 0.06), DW, [0.2, 2.1, 0]).add(CYL(0.16, 0.2, 0.12, 6), DW, [0, 0.06, 0]).add(CONE(0.15, 0.12, 4), IRON, [0.42, 1.92, 0], [0, Math.PI / 4, 0]).add(BOX(0.18, 0.03, 0.18), IRON, [0.42, 1.6, 0]); for (const [x, z] of [[-0.07, -0.07], [0.07, -0.07], [-0.07, 0.07], [0.07, 0.07]]) P.add(BOX(0.02, 0.26, 0.02), IRON, [0.42 + x, 1.74, z]); P.add(CYL(0.006, 0.006, 0.1, 3), IRON, [0.42, 2.03, 0]); },
  lanternPostGlass: (P) => { P.add(BOX(0.13, 0.22, 0.13), 0x8a7a55, [0.42, 1.74, 0]); },
  babyTurtle: (P) => { P.add(SPH(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0x3f8f4a, [0, 0.04, 0], [0, 0, 0], [1, 0.62, 1.2]).add(CYL(0.17, 0.17, 0.03, 10), 0xc9d98a, [0, 0.04, 0], [0, 0, 0], [1, 1, 1.2]); for (let i = 0; i < 5; i++) { const a = i * 1.256; P.add(CYL(0.045, 0.045, 0.01, 6), 0x7cc36a, [Math.sin(a) * 0.08, 0.135, Math.cos(a) * 0.1]); } P.add(SPH(0.065, 8, 6), 0x8fd08a, [0, 0.07, 0.25]).add(SPH(0.016, 5, 4), 0x1e1e1e, [0.04, 0.09, 0.3]).add(SPH(0.016, 5, 4), 0x1e1e1e, [-0.04, 0.09, 0.3]); for (const [x, z, r] of [[0.15, 0.12, 0.5], [-0.15, 0.12, -0.5], [0.13, -0.14, -0.4], [-0.13, -0.14, 0.4]]) P.add(SPH(0.06, 6, 4), 0x8fd08a, [x, 0.03, z], [0, r, 0], [1.4, 0.35, 0.7]); },
  stool: (P) => { P.add(CYL(0.22, 0.2, 0.06, 10), W, [0, 0.45, 0]); for (let i = 0; i < 3; i++) { const a = i * 2.094; P.add(CYL(0.025, 0.03, 0.45, 4), DW, [Math.cos(a) * 0.14, 0.22, Math.sin(a) * 0.14]); } },
  netBundle: (P) => { P.add(SPH(0.5, 8, 5), 0x8a7a5a, [0, 0.12, 0], [0, 0, 0], [1.4, 0.35, 1]); for (let i = 0; i < 4; i++) P.add(SPH(0.07, 6, 4), 0xe0602a, [Math.cos(i * 1.6) * 0.55, 0.2, Math.sin(i * 1.6) * 0.4]); },
  netCatch: (P) => { P.add(SPH(0.6, 8, 6), 0x8a7a5a, [0, 0, 0], [0, 0, 0], [1, 1.1, 1]); for (let i = 0; i < 6; i++) P.add(SPH(0.12, 6, 4), 0x9ec8e8, [Math.cos(i) * 0.4, -0.2 + (i % 3) * 0.2, Math.sin(i) * 0.4], [0, 0, 0], [0.6, 0.6, 1.5]); },
  shellPile: (P) => { const cs = [0xffd6e0, 0xfff2d6, 0xffc8a0, 0xe8e0ff]; for (let i = 0; i < 8; i++) P.add(SPH(0.07, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2), cs[i % 4], [Math.cos(i * 2.4) * 0.25, 0, Math.sin(i * 2.4) * 0.2], [0, i, 0], [1, 0.6, 1.3]); },
  mushroomBasket: (P) => { P.add(CYL(0.2, 0.15, 0.18, 10, true), 0xc8954a, [0, 0.09, 0]); for (let i = 0; i < 4; i++) P.add(SPH(0.07, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0xe0302a, [Math.cos(i * 1.6) * 0.09, 0.18, Math.sin(i * 1.6) * 0.09]); },
  scroll: (P) => { P.add(CYL(0.03, 0.03, 0.26, 6), 0xf1deb0, [0, 0, 0.1], [0, 0, Math.PI / 2]).add(BOX(0.22, 0.005, 0.16), 0xf1deb0, [0, -0.03, 0.18]); },
  camera: (P) => { P.add(BOX(0.18, 0.11, 0.08), 0x2a2a2e, [0, 0.0, 0.08]).add(CYL(0.035, 0.035, 0.07, 8), 0x6b6f76, [0, 0, 0.14], [Math.PI / 2, 0, 0]); },
  map: (P) => { P.add(BOX(0.32, 0.01, 0.24), 0xf1deb0, [0, 0, 0.15]).add(BOX(0.06, 0.012, 0.06), 0xd1442f, [0.05, 0.002, 0.15]); },
  butterflyNet: (P) => { P.add(CYL(0.015, 0.015, 1.1, 5), W, [0, 0.0, 0.45], [Math.PI / 2 - 0.6, 0, 0]).add(CONE(0.16, 0.35, 8, true), 0xffffff, [0, 0.55, 0.95], [-0.6 - Math.PI, 0, 0]); },
  spyglassBig: (P) => { P.add(CYL(0.04, 0.05, 0.4, 8), 0xc9a24a, [0, 0, 0.1], [Math.PI / 2, 0, 0]); },
  top: (P) => { P.add(CONE(0.12, 0.18, 10), 0xd1442f, [0, 0.09, 0], [Math.PI, 0, 0]).add(CYL(0.12, 0.12, 0.04, 10), 0xf2c14e, [0, 0.2, 0]).add(CYL(0.015, 0.015, 0.1, 4), 0x7a4a24, [0, 0.27, 0]); },
  toyBoat: (P) => { P.add(BOX(0.18, 0.08, 0.4), 0xd1442f, [0, 0.04, 0]).add(CYL(0.01, 0.01, 0.35, 4), 0x7a4a24, [0, 0.25, 0]).add(BOX(0.01, 0.2, 0.18), 0xffffff, [0, 0.27, 0.02]); },
};
const PROP_GEO = {};
export function propGeometry(name) { if (!PROP_GEO[name]) { const P = new Parts(); (PROPS[name] || PROPS.crate)(P); PROP_GEO[name] = P.geometry(); } return PROP_GEO[name]; }
/** a vertex-coloured prop mesh (shared geometry + shared character material) */
export function makeProp(name, { shadow = false, scale = 1 } = {}) {
  const m = new THREE.Mesh(propGeometry(name), charMaterial()); m.castShadow = shadow; m.receiveShadow = false; m.name = 'prop:' + name; if (scale !== 1) m.scale.setScalar(scale); return m;
}
let _glassMat = null, _glowMat = null;
export function glassMaterial() { return _glassMat || (_glassMat = new THREE.MeshBasicMaterial({ color: 0xffd27a })); }
export function glowMaterial() {
  if (_glowMat) return _glowMat;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,240,190,1)'); g.addColorStop(0.35, 'rgba(255,200,110,0.55)'); g.addColorStop(1, 'rgba(255,170,60,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (_glowMat = new THREE.SpriteMaterial({ map: t, color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
}
/** lantern (frame + glowing glass + soft additive halo); returns { group, glow, glass } */
export function makeLantern(halo = 1.4) {
  const group = new THREE.Group(); group.add(makeProp('lantern'));
  const glass = new THREE.Mesh(propGeometry('lanternGlass'), glassMaterial()); group.add(glass);
  const glow = new THREE.Sprite(glowMaterial()); glow.scale.setScalar(halo); glow.position.y = 0.13; glow.renderOrder = 4; group.add(glow);
  return { group, glow, glass };
}

// ---------------------------------------------------------------- cartoon dog
export class Dog {
  constructor({ coat = 0xb07a45, patch = 0xfdf3e0, ear = 0x6b4428 } = {}) {
    this.group = new THREE.Group(); this.group.name = 'dog'; this.ph = Math.random() * 6; this.t = 0; this.state = 'walk'; this.wag = 0;
    const body = new Parts();
    body.add(CAP(0.17, 0.42, 3, 8), coat, [0, 0.42, 0], [Math.PI / 2, 0, 0]).add(SPH(0.15, 8, 6), patch, [0, 0.38, 0.22], [0, 0, 0], [0.9, 0.9, 0.7]);
    body.add(SPH(0.17, 10, 8), coat, [0, 0.66, 0.38]).add(SPH(0.09, 8, 6), patch, [0, 0.61, 0.53], [0, 0, 0], [1, 0.8, 1.1]).add(SPH(0.035, 6, 4), 0x1e1e1e, [0, 0.64, 0.62]);
    for (const sd of [-1, 1]) { body.add(SPH(0.04, 6, 4), 0xffffff, [sd * 0.07, 0.71, 0.52]).add(SPH(0.022, 6, 4), 0x1e1e1e, [sd * 0.07, 0.71, 0.555]).add(SPH(0.08, 6, 4), ear, [sd * 0.15, 0.66, 0.34], [0, 0, sd * 0.4], [0.5, 1.3, 0.7]); }
    body.add(TOR(0.12, 0.025, 4, 10), 0xd1442f, [0, 0.56, 0.32], [Math.PI / 2.4, 0, 0]);
    this.body = new THREE.Mesh(body.geometry(), charMaterial()); this.body.castShadow = true; this.group.add(this.body);
    this.tail = new THREE.Mesh(new Parts().add(CAP(0.035, 0.2, 2, 5), coat, [0, 0.1, 0]).geometry(), charMaterial()); this.tail.position.set(0, 0.48, -0.33); this.tail.rotation.x = -0.7; this.group.add(this.tail);
    const legGeo = new Parts().add(CAP(0.045, 0.22, 2, 5), coat, [0, -0.13, 0]).add(SPH(0.05, 6, 4), patch, [0, -0.27, 0.02]).geometry();
    this.legs = [];
    for (const [x, z] of [[0.1, 0.2], [-0.1, 0.2], [0.1, -0.2], [-0.1, -0.2]]) { const l = new THREE.Mesh(legGeo, charMaterial()); l.position.set(x, 0.3, z); this.group.add(l); this.legs.push(l); }
  }
  update(dt, speed = 0, near = true) {
    this.t += dt; const run = speed > 2.2; this.ph += dt * (speed > 0.2 ? 6 + speed * 2.4 : 0); const p = this.ph;
    const amp = speed > 0.2 ? (run ? 0.8 : 0.5) : 0; const sit = this.state === 'sit';
    this.body.position.y = speed > 0.2 ? Math.abs(Math.sin(p)) * (run ? 0.06 : 0.025) : 0; this.body.rotation.x = sit ? -0.35 : 0;
    if (!near) return;
    this.wag += dt * (this.state === 'happy' ? 22 : 12); this.tail.rotation.z = Math.sin(this.wag) * (this.state === 'happy' ? 0.7 : 0.4); this.tail.rotation.x = sit ? -0.1 : -0.7;
    this.tail.position.y = sit ? 0.3 : 0.48;
    for (let i = 0; i < 4; i++) { const l = this.legs[i]; const fr = i < 2; const sd = i % 2 ? 1 : -1; l.rotation.x = sit && !fr ? -1.3 : Math.sin(p + (fr ? 0 : Math.PI) + (sd > 0 ? (run ? 0.6 : Math.PI) : 0)) * amp; l.position.y = sit && !fr ? 0.2 : 0.3; }
  }
}

// ---------------------------------------------------------------- pigeons (one instanced draw call per flock)
export class Pigeons {
  constructor(count = 6, color = 0x9aa0aa) {
    const g = new Parts().add(SPH(0.09, 8, 6), color, [0, 0.11, 0], [0, 0, 0], [0.8, 0.8, 1.25]).add(SPH(0.055, 8, 6), 0x6a7a8a, [0, 0.2, 0.08]).add(SPH(0.045, 6, 4), 0x5f9a8a, [0, 0.16, 0.06]).add(CONE(0.018, 0.05, 4), 0xe0a040, [0, 0.2, 0.14], [Math.PI / 2, 0, 0]).add(BOX(0.08, 0.02, 0.1), 0x7a808a, [0, 0.11, -0.13], [0.3, 0, 0]);
    for (const sd of [-1, 1]) g.add(SPH(0.05, 6, 4), 0x8a909a, [sd * 0.06, 0.13, -0.01], [0, 0, 0], [0.4, 0.6, 1.3]).add(CYL(0.008, 0.008, 0.07, 3), 0xe07a6a, [sd * 0.03, 0.035, 0]);
    this.mesh = new THREE.InstancedMesh(g.geometry(), charMaterial(), count); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.castShadow = false; this.mesh.frustumCulled = false; this.mesh.name = 'pigeons';
    this.birds = []; for (let i = 0; i < count; i++) this.birds.push({ x: 0, z: 0, y: 0, h: Math.random() * 6, st: 'walk', t: Math.random() * 3, tx: 0, tz: 0, fly: 0, vy: 0, peck: 0 });
    this.cx = 0; this.cz = 0; this.cy = 0; this.r = 2.5; this.flee = 0; this.ground = null;
  }
  place(x, y, z, r = 2.5, ground = null) { this.cx = x; this.cy = y; this.cz = z; this.r = r; this.ground = ground; for (const b of this.birds) { b.x = x + (Math.random() - 0.5) * r * 2; b.z = z + (Math.random() - 0.5) * r * 2; b.y = y; b.tx = b.x; b.tz = b.z; } }
  scatter() { if (this.flee > 0) return; this.flee = 7; for (const b of this.birds) { b.st = 'fly'; b.vy = 3 + Math.random() * 2; b.h = Math.random() * 6.28; } }
  // food thrown at (x,z): birds hurry there
  feed(x, z) { for (const b of this.birds) if (b.st !== 'fly' && Math.random() < 0.7) { b.tx = x + (Math.random() - 0.5) * 0.8; b.tz = z + (Math.random() - 0.5) * 0.8; b.st = 'walk'; } }
  update(dt) {
    this.flee = Math.max(0, this.flee - dt);
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i]; b.t -= dt; let pitch = 0; const gy = this.ground ? this.ground(b.x, b.z) : this.cy;
      if (b.st === 'fly') {
        if (this.flee > 2) { b.x += Math.sin(b.h) * 4 * dt; b.z += Math.cos(b.h) * 4 * dt; b.y += b.vy * dt; b.vy = Math.max(0.5, b.vy - dt); }
        else { const dx = this.cx + (Math.random() - 0.5) - b.x, dz = this.cz - b.z; const d = Math.hypot(dx, dz) || 1; b.h = Math.atan2(dx, dz); b.x += dx / d * Math.min(d, 5 * dt); b.z += dz / d * Math.min(d, 5 * dt); b.y = Math.max(gy, b.y - 2.5 * dt); if (b.y <= gy + 0.01 && d < 1.5) { b.st = 'walk'; b.y = gy; b.t = 1; } }
        pitch = -0.2;
      } else {
        if (b.t <= 0) { b.t = 0.8 + Math.random() * 2.5; if (Math.random() < 0.5) { b.st = 'peck'; } else { b.st = 'walk'; const a = Math.random() * 6.28, r = Math.random() * this.r; b.tx = this.cx + Math.sin(a) * r; b.tz = this.cz + Math.cos(a) * r; } }
        if (b.st === 'walk') { const dx = b.tx - b.x, dz = b.tz - b.z; const d = Math.hypot(dx, dz); if (d > 0.05) { b.h = Math.atan2(dx, dz); const sp = Math.min(d, 0.9 * dt); b.x += dx / d * sp; b.z += dz / d * sp; } }
        b.peck += dt * (b.st === 'peck' ? 9 : 0); pitch = b.st === 'peck' ? Math.max(0, Math.sin(b.peck)) * 0.6 : 0;
        b.y = gy + (b.st === 'walk' ? Math.abs(Math.sin(b.t * 18)) * 0.02 : 0);
      }
      _q.setFromEuler(_e.set(pitch, b.h, 0, 'YXZ')); _m.compose(_p.set(b.x, b.y, b.z), _q, _s.set(1, 1, 1)); this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- pooled speech bubbles
export class Bubbles {
  constructor(n = 10) {
    this.list = [];
    for (let i = 0; i < n; i++) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 72; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true })); sp.renderOrder = 5; sp.center.set(0.5, 0);
      this.list.push({ c, ctx: c.getContext('2d'), tex, sp, t: 0, owner: null });
    }
  }
  show(group, text, dur = 3.2, y = 2.3) {
    let b = this.list.find((x) => x.owner === group) || this.list.find((x) => x.t <= 0); if (!b) { b = this.list[0]; for (const x of this.list) if (x.t < b.t) b = x; }
    const { ctx, c } = b; ctx.clearRect(0, 0, c.width, c.height); ctx.font = '600 32px Vazirmatn, sans-serif';
    const w = Math.min(508, Math.ceil(ctx.measureText(text).width) + 40);
    ctx.fillStyle = 'rgba(255,250,235,0.96)'; ctx.strokeStyle = 'rgba(90,60,30,0.75)'; ctx.lineWidth = 3;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(2, 2, w - 4, 56, 24); else ctx.rect(2, 2, w - 4, 56); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w / 2 - 9, 57); ctx.lineTo(w / 2, 70); ctx.lineTo(w / 2 + 9, 57); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3a2614'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'rtl'; ctx.fillText(text, w / 2, 31);
    b.tex.repeat.set(w / 512, 1); b.tex.offset.set(0, 0); b.tex.needsUpdate = true;
    const h = 0.62; b.sp.scale.set((w / 72) * h, h, 1); b.sp.position.set(0, y, 0);
    if (b.sp.parent !== group) { b.sp.parent?.remove(b.sp); group.add(b.sp); }
    b.owner = group; b.t = dur; return b;
  }
  hide(group) { for (const b of this.list) if (b.owner === group) { b.t = 0; b.sp.parent?.remove(b.sp); b.owner = null; } }
  update(dt) { for (const b of this.list) { if (b.t <= 0) continue; b.t -= dt; if (b.t <= 0) { b.sp.parent?.remove(b.sp); b.owner = null; } } }
}

// ---------------------------------------------------------------- extra poses (see Character.update default case)
function walkLegs(T, ch, dt, s, amp = 0.6) {
  ch.phase += dt * (3.2 + s * 1.9); const p = ch.phase;
  T.hipLX = -Math.sin(p) * amp; T.hipRX = Math.sin(p) * amp;
  T.kneeLX = Math.max(0, Math.sin(p + 1.4)) * 0.9 + 0.08; T.kneeRX = Math.max(0, Math.sin(p + 1.4 + Math.PI)) * 0.9 + 0.08;
  T.hipsY = Math.abs(Math.sin(p)) * 0.035 - 0.01; T.spineY = Math.sin(p) * 0.06; return p;
}
function sitLegs(T, ch) { T.hipsY = -ch.dims.legLen * 0.5; T.hipLX = -1.5; T.hipRX = -1.5; T.kneeLX = 1.5; T.kneeRX = 1.5; }
const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
Object.assign(POSES, {
  tar: (T, t, a, f, ch) => { if (ch.seated) sitLegs(T, ch); T.shLX = -0.95; T.shLZ = 0.55; T.elLX = -0.85; T.shRX = -0.45; T.shRZ = -0.05; T.elRX = -1.45 + Math.sin(t * 15) * 0.16; T.neckX = 0.12 + Math.sin(t * 4) * 0.07; T.neckZ = 0.15; T.spineZ = Math.sin(t * 2) * 0.04; return { smile: 0.9, mouth: Math.max(0, Math.sin(t * 3.1)) * 0.4, brow: 0.2 }; },
  ney: (T, t, a, f, ch) => { if (ch.seated) sitLegs(T, ch); T.shLX = -1.15; T.shLZ = 0.12; T.elLX = -1.35 + Math.sin(t * 9) * 0.03; T.shRX = -0.95; T.shRZ = 0.05; T.elRX = -1.2 + Math.sin(t * 7) * 0.03; T.spineZ = Math.sin(t * 1.4) * 0.07; T.spineX = -0.04; T.neckX = 0.15; T.neckZ = 0.12; return { smile: 0.5, mouth: 0.1, brow: 0.5 }; },
  daf: (T, t) => { const beat = Math.abs(Math.sin(t * 6.3)); T.shLX = -1.35; T.shLZ = 0.5; T.elLX = -1.05; T.shRX = -0.95; T.shRZ = 0.25; T.elRX = -1.1 - beat * 0.45; T.neckZ = Math.sin(t * 3.15) * 0.1; T.hipsY = beat * 0.02; return { smile: 1, mouth: 0.3 + beat * 0.2 }; },
  tombak: (T, t, a, f, ch) => { sitLegs(T, ch); const b1 = Math.abs(Math.sin(t * 6.3)), b2 = Math.abs(Math.sin(t * 6.3 + 1.2)); T.shLX = -0.75; T.elLX = -0.85 - b1 * 0.35; T.shRX = -0.75; T.elRX = -0.85 - b2 * 0.35; T.shLZ = -0.05; T.shRZ = -0.05; T.spineX = 0.18; T.neckX = 0.2 + Math.sin(t * 3.15) * 0.08; return { smile: 0.9, mouth: 0.15 }; },
  juggle: (T, t) => { T.shLX = -0.55; T.shRX = -0.55; T.shLZ = 0.22; T.shRZ = 0.22; T.elLX = -1.25 + Math.sin(t * 7.5) * 0.3; T.elRX = -1.25 + Math.sin(t * 7.5 + Math.PI) * 0.3; T.neckX = -0.32; T.hipsY = Math.abs(Math.sin(t * 3.75)) * 0.015; return { smile: 1, mouth: 0.35, brow: 0.3 }; },
  paint: (T, t) => { T.shRX = -1.3 + Math.sin(t * 1.7) * 0.1; T.shRZ = 0.12 + Math.sin(t * 2.3) * 0.12; T.elRX = -0.35 + Math.sin(t * 5) * 0.08; T.shLX = -0.55; T.shLZ = 0.35; T.elLX = -1.2; T.neckX = 0.05; T.neckY = Math.sin(t * 0.4) * 0.15; T.spineX = 0.08; return { smile: 0.6, brow: 0.4 }; },
  admire: (T, t) => { T.shRX = -0.8; T.elRX = -2.1; T.shRZ = 0.2; T.shLX = -0.5; T.shLZ = 0.35; T.elLX = -1.2; T.neckZ = Math.sin(t * 0.8) * 0.2; T.spineX = -0.08; return { smile: 0.8, brow: 0.6 }; },
  carry: (T, t, a, f, ch, dt, s) => { walkLegs(T, ch, dt, s); T.shLX = -1.0; T.shRX = -1.0; T.elLX = -0.95; T.elRX = -0.95; T.shLZ = 0.06; T.shRZ = 0.06; T.spineX = -0.06; return { smile: 0.5, brow: 0.5, mouth: 0.1 }; },
  carryIdle: (T) => { T.shLX = -1.0; T.shRX = -1.0; T.elLX = -0.95; T.elRX = -0.95; T.shLZ = 0.06; T.shRZ = 0.06; T.spineX = -0.06; return { smile: 0.4, brow: 0.4 }; },
  shoulder: (T, t, a, f, ch, dt, s) => { const p = walkLegs(T, ch, dt, s); T.shRX = -2.7; T.shRZ = 0.25; T.elRX = -1.6; T.shLX = Math.sin(p) * 0.5; T.elLX = -0.35; T.neckZ = -0.15; return { smile: 0.5, brow: 0.5 }; },
  bend: (T) => { T.spineX = 0.85; T.neckX = -0.35; T.shLX = -1.2; T.shRX = -1.2; T.elLX = -0.3; T.elRX = -0.3; T.hipLX = -0.45; T.hipRX = -0.45; T.kneeLX = 0.85; T.kneeRX = 0.85; T.hipsY = -0.13; return { brow: 0.5, mouth: 0.2 }; },
  throw: (T, t, a) => { const p = clamp(a / 0.55, 0, 1); const k = sm(0.3, 0.6, p); T.shRX = lerp(-2.7, -0.5, k); T.shRZ = lerp(0.45, 0.1, k); T.elRX = lerp(-0.9, -0.2, k); T.spineY = lerp(0.45, -0.3, k); T.hipLX = -0.35 * k; T.kneeRX = 0.3 * k; T.shLX = -0.6; T.shLZ = 0.4; return { smile: 0.9, mouth: 0.3 + k * 0.3 }; },
  ready: (T, t) => { T.shLX = -0.95; T.shRX = -0.95; T.elLX = -0.45; T.elRX = -0.45; T.shLZ = 0.12; T.shRZ = 0.12; T.kneeLX = 0.28; T.kneeRX = 0.28; T.hipLX = -0.18; T.hipRX = -0.18; T.hipsY = -0.04 + Math.abs(Math.sin(t * 5)) * 0.02; T.spineX = 0.18; T.neckX = -0.2; return { smile: 0.9, mouth: 0.2 }; },
  kick: (T, t, a) => { const p = clamp(a / 0.5, 0, 1); T.hipRX = -Math.sin(p * Math.PI) * 1.25 + 0.25 * (1 - p); T.kneeRX = 0.25; T.shLZ = 0.6; T.shRZ = 0.5; T.shLX = -0.3; T.spineX = -0.1; return { smile: 1, mouth: 0.4 }; },
  turnRope: (T, t, a, f, ch) => { const ph = ch.ropePh ?? t * 6; const sd = ch.ropeSide || 1; T.shRX = -0.85 + Math.sin(ph) * 0.5 * sd; T.shRZ = 0.3 + Math.cos(ph) * 0.3; T.elRX = -0.4; T.shLZ = 0.2; T.elLX = -0.3; T.kneeLX = 0.12; T.kneeRX = 0.12; return { smile: 1, mouth: 0.25 + Math.abs(Math.sin(ph)) * 0.2 }; },
  hop: (T, t, a, f, ch) => { const ph = ch.ropePh ?? t * 6; const up = Math.max(0, -Math.cos(ph)); T.hipsY = up * 0.2; T.kneeLX = 0.25 + (1 - up) * 0.25; T.kneeRX = T.kneeLX; T.hipLX = -0.15 - up * 0.2; T.hipRX = T.hipLX; T.shLZ = 0.5; T.shRZ = 0.5; T.elLX = -0.4; T.elRX = -0.4; T.shLX = Math.sin(ph) * 0.25; T.shRX = Math.sin(ph) * 0.25; return { smile: 1, mouth: 0.5 }; },
  feed: (T, t, a, f, ch) => { sitLegs(T, ch); const c = (t % 2.4) / 2.4; const k = c < 0.2 ? c / 0.2 : 0; T.shRX = lerp(-0.6, -1.3, Math.sin(k * Math.PI)); T.shRZ = 0.35; T.elRX = -0.6; T.shLX = -0.55; T.elLX = -0.95; T.neckX = 0.3; T.spineX = 0.12; return { smile: 0.9 }; },
  lie: (T, t) => { T.rootX = -1.52; T.shLZ = 2.5; T.shRZ = 2.5; T.elLX = -1.9; T.elRX = -1.9; T.shLX = -0.3; T.shRX = -0.3; T.hipRX = -0.6; T.kneeRX = 1.2; T.hipLX = 0; T.kneeLX = 0.05; T.neckX = -0.15 + Math.sin(t * 0.3) * 0.05; return { smile: 0.8, blink: 1 }; },
  sitGround: (T, t, a, f, ch) => { T.hipsY = -ch.dims.legLen + 0.1; T.hipLX = -1.45; T.hipRX = -1.45; T.kneeLX = 0.15; T.kneeRX = 0.35; T.shLX = 0.55; T.shRX = 0.55; T.elLX = -0.15; T.elRX = -0.15; T.shLZ = 0.15; T.shRZ = 0.15; T.spineX = -0.18; T.neckY = Math.sin(t * 0.3) * 0.4; return { smile: 0.7 }; },
  clap: (T, t) => { const c = Math.abs(Math.sin(t * 9)); T.shLX = -1.05; T.shRX = -1.05; T.shLZ = -0.32 + c * 0.32; T.shRZ = -0.32 + c * 0.32; T.elLX = -0.5; T.elRX = -0.5; T.hipsY = c * 0.015; return { smile: 1, mouth: 0.45 }; },
  lanternWalk: (T, t, a, f, ch, dt, s) => { const p = walkLegs(T, ch, dt, s, 0.5); T.shLX = -0.85; T.elLX = -0.55; T.shLZ = 0.12; T.shRX = Math.sin(p) * 0.45; T.elRX = -0.3; return { smile: 0.5, brow: 0.3 }; },
  lanternUp: (T, t) => { T.shLX = -1.75; T.elLX = -0.45; T.shLZ = 0.25; T.shRX = 0.1; T.shRZ = 0.15; T.neckX = -0.15; T.neckY = Math.sin(t * 0.6) * 0.4; return { smile: 0.6, mouth: 0.3 }; },
  knit: (T, t, a, f, ch) => { if (ch.seated !== false) sitLegs(T, ch); T.shLX = -0.75; T.shRX = -0.75; T.elLX = -1.3 + Math.sin(t * 6) * 0.12; T.elRX = -1.3 + Math.sin(t * 6 + 1.6) * 0.12; T.shLZ = -0.06; T.shRZ = -0.06; T.neckX = 0.38; T.spineX = 0.08; return { smile: 0.8 }; },
  read: (T, t, a, f, ch) => { if (ch.seated) sitLegs(T, ch); T.shLX = -0.85; T.shRX = -0.85; T.elLX = -1.35; T.elRX = -1.35; T.shLZ = -0.12; T.shRZ = -0.12; T.neckX = 0.38; T.neckY = Math.sin(t * 0.7) * 0.12; return { smile: 0.6, mouth: Math.max(0, Math.sin(t * 2.7)) * 0.15 }; },
  write: (T, t, a, f, ch) => { if (ch.seated) sitLegs(T, ch); T.shLX = -0.8; T.elLX = -1.4; T.shLZ = -0.1; T.shRX = -0.75 + Math.sin(t * 3) * 0.05; T.elRX = -1.3 + Math.sin(t * 11) * 0.06; T.shRZ = -0.1 + Math.sin(t * 2.2) * 0.08; T.neckX = 0.42; return { smile: 0.5, brow: 0.4 }; },
  stir: (T, t) => { T.shRX = -0.95 + Math.sin(t * 3) * 0.25; T.shRZ = 0.15 + Math.cos(t * 3) * 0.2; T.elRX = -0.75; T.shLZ = 0.65; T.shLX = 0.2; T.elLX = -1.7; T.spineX = 0.12; T.neckX = 0.25; return { smile: 1, mouth: Math.max(0, Math.sin(t * 4)) * 0.3 }; },
  water: (T, t) => { T.shRX = -0.95; T.elRX = -0.3; T.shRZ = 0.1 + Math.sin(t * 0.9) * 0.1; T.shLZ = 0.3; T.spineX = 0.12; T.neckX = 0.3; return { smile: 0.9 }; },
  kite: (T, t) => { T.shRX = -2.25 + Math.sin(t * 1.3) * 0.15; T.elRX = -0.3; T.shRZ = 0.2; T.shLX = -0.8; T.elLX = -0.45; T.neckX = -0.5; T.spineX = -0.1; T.hipsY = Math.abs(Math.sin(t * 2.6)) * 0.02; return { smile: 1, mouth: 0.4 }; },
  peer: (T, t) => { T.spineX = 0.42; T.neckX = -0.15; T.shLX = -1.35; T.elLX = -1.5; T.shRX = -1.2; T.elRX = -1.6; T.shLZ = 0.05; T.shRZ = 0.05; T.hipLX = -0.1; T.hipRX = 0.1; return { brow: 0.6 }; },
  sad: (T, t) => { T.neckX = 0.5 + Math.sin(t * 0.5) * 0.05; T.spineX = 0.14; T.shLZ = 0.05; T.shRZ = 0.05; T.shLX = 0.08; T.shRX = 0.08; T.elLX = -0.2; T.elRX = -0.2; return { smile: 0, brow: 0.8 }; },
  call: (T, t) => { T.shRX = -1.4; T.shRZ = 0.55; T.elRX = -2.25; T.shLZ = 0.35; T.shLX = -0.2; T.neckX = -0.12; T.neckY = Math.sin(t * 0.8) * 0.3; return { smile: 0.9, mouth: 0.4 + Math.abs(Math.sin(t * 9)) * 0.35 }; },
  sweep: (T, t, a, f, ch, dt, s) => { walkLegs(T, ch, dt, s * 0.6, 0.35); const p = t * 2.6; T.spineX = 0.32; T.spineY = Math.sin(p) * 0.32; T.shRX = -0.8; T.shLX = -1.0; T.elRX = -0.6; T.elLX = -0.8; T.shRZ = Math.sin(p) * 0.3; return { smile: 0.7, mouth: Math.max(0, Math.sin(t * 1.7)) * 0.2 }; },
  photo: (T, t) => { T.shLX = -1.45; T.shRX = -1.45; T.elLX = -1.85; T.elRX = -1.85; T.shLZ = -0.12; T.shRZ = -0.12; T.neckY = Math.sin(t * 0.5) * 0.15; return { smile: 0.8, brow: 0.3 }; },
  point: (T, t) => { T.shRX = -1.55; T.shRZ = 0.25; T.elRX = -0.05; T.shLZ = 0.15; T.neckX = -0.05; return { smile: 0.9, mouth: Math.abs(Math.sin(t * 7)) * 0.35 }; },
  scold: (T, t) => { T.shLZ = 0.6; T.elLX = -1.8; T.shLX = 0.2; T.shRX = -1.3; T.elRX = -0.9 + Math.sin(t * 8) * 0.15; T.neckZ = Math.sin(t * 2) * 0.1; return { smile: 0.2, mouth: Math.abs(Math.sin(t * 9)) * 0.4, brow: 0.9 }; },
  pet: (T, t) => { T.spineX = 0.6; T.neckX = 0.1; T.shRX = -1.0; T.elRX = -0.4 + Math.sin(t * 4) * 0.15; T.shLZ = 0.2; T.hipLX = -0.3; T.hipRX = -0.3; T.kneeLX = 0.6; T.kneeRX = 0.6; T.hipsY = -0.1; return { smile: 1, mouth: 0.3 }; },
  swimLoop: (T, t) => { const p = t * 3.2; T.rootX = 1.2; T.shLX = -Math.PI + Math.sin(p) * 2.1; T.shRX = -Math.PI - Math.sin(p) * 2.1; T.shLZ = 0.35; T.shRZ = 0.35; T.elLX = -0.3; T.elRX = -0.3; T.hipLX = Math.sin(p * 2) * 0.4; T.hipRX = -Math.sin(p * 2) * 0.4; T.kneeLX = 0.25; T.kneeRX = 0.25; T.neckX = -0.9; return { smile: 0.8, mouth: 0.2 }; },
  float: (T, t) => { T.rootX = -1.35; T.shLZ = 1.5 + Math.sin(t) * 0.1; T.shRZ = 1.5 + Math.sin(t) * 0.1; T.hipLZ = 0.3; T.hipRZ = 0.3; T.neckX = -0.3; return { smile: 1, blink: 1 }; },
});

export { walkLegs, sitLegs };
