// Procedural cartoon characters: per-segment merged meshes with vertex colours (few draw calls), a joint
// hierarchy with procedural animation (walk, run, jump, swim, climb, dig, push, sit, dance, cheer, sword...),
// animated faces (blink, brows, talking mouth) and hand-held tools.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, rng } from '../core/util.js';

let _mat = null, _matFace = null;
export function charMaterial() { return _mat || (_mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.02 })); }
function faceMaterial() { return _matFace || (_matFace = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 })); }

const C = (h) => new THREE.Color(h);
function colorize(geo, color, shade = null) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count; const arr = new Float32Array(n * 3); const c = C(color);
  for (let i = 0; i < n; i++) {
    let k = 1; if (shade) k = shade(g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i));
    arr[i * 3] = c.r * k; arr[i * 3 + 1] = c.g * k; arr[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
  return g;
}
class Seg {
  constructor() { this.list = []; }
  add(geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], shade = null } = {}) {
    const g = geo.clone(); g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...(Array.isArray(s) ? s : [s, s, s]))));
    this.list.push(colorize(g, color, shade)); return this;
  }
  mesh(mat = charMaterial()) { if (!this.list.length) return new THREE.Group(); const g = mergeGeometries(this.list, false); g.computeVertexNormals(); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.castShadow = true; return m; }
}
const SPH = (r, w = 12, h = 10) => new THREE.SphereGeometry(r, w, h);
const CAP = (r, l, cs = 4, rs = 10) => new THREE.CapsuleGeometry(r, l, cs, rs);
const CYL = (a, b, h, s = 10, open = false) => new THREE.CylinderGeometry(a, b, h, s, 1, open);

// Extra animation poses registered by other modules (e.g. game/crowdkit.js): POSES[name] = (T, t, animT, face, char, dt, speed) => face?
export const POSES = {};

export const SKINS = [0xf6d2b5, 0xeab38f, 0xd99a6c, 0xc98d62, 0xa86b45, 0x8a5636, 0x6b4128];
export const HAIRS = [0x2b1a0e, 0x5a2d16, 0x9a3b1e, 0xd9a441, 0x1e1e1e, 0x7a4a26, 0xeeeeee];
const CLOTH = [0xd1442f, 0x2f80c8, 0x3fae5a, 0xf2c14e, 0x8e44ad, 0x16a085, 0xe67e22, 0x34495e, 0xf06292, 0xffffff, 0x795548];

export function randomLook(seed, kind = 'adult') {
  const r = rng(seed);
  const hats = ['none', 'bandana', 'tricorn', 'straw', 'beanie', 'none', 'bandana', 'turban', 'flower'];
  const fem = r() < 0.45;
  return {
    skin: r.pick(SKINS), hair: r.pick(HAIRS), hairStyle: fem ? r.pick(['long', 'bun', 'braid', 'long']) : r.pick(['short', 'messy', 'bald', 'short']),
    beard: !fem && r() < 0.4 ? r.pick(HAIRS) : null, mustache: !fem && r() < 0.3,
    hat: r.pick(hats), bandana: r.pick(CLOTH), beanie: r.pick(CLOTH),
    shirt: r.pick(CLOTH), stripes: r() < 0.3 ? r.pick([0xffffff, 0x1e1e1e, 0x2f80c8]) : null, coat: r() < 0.45 ? r.pick(CLOTH) : null,
    pants: r.pick([0x3b3b3b, 0x5a4632, 0x2c3e50, 0x7a5a3a, 0x8a6d3b, 0x1d3557]), belt: r.pick([0x5a3820, 0x3a2414, 0x7a2e12]), scarf: r() < 0.5 ? r.pick(CLOTH) : null,
    skirt: fem && r() < 0.6, apron: r() < 0.12 ? 0xf3ead8 : null, size: kind === 'kid' ? 0.72 : lerp(0.92, 1.1, r()), fat: r() < 0.25, kid: kind === 'kid',
    eyepatch: r() < 0.08, glasses: r() < 0.08,
  };
}

export class Character {
  constructor(look = {}, opts = {}) {
    this.look = { skin: 0xeab38f, hair: 0x3a2214, hairStyle: 'short', shirt: 0xf3ead8, pants: 0x3b3b3b, belt: 0x5a3820, size: 1, ...look };
    this.group = new THREE.Group(); this.group.name = opts.name || 'character';
    this.pose = {}; this.target = {}; this.t = Math.random() * 10; this.phase = 0;
    this.anim = 'idle'; this.animT = 0; this.speed = 0; this.face = { blink: 0, mouth: 0, smile: 0.4, brow: 0, talk: 0, look: 0 };
    this.nextBlink = 1 + Math.random() * 3; this.tool = null; this.tools = {}; this.lod = 0;
    this.build();
  }
  build() {
    const L = this.look; const s = L.size || 1; const kid = !!L.kid; const fat = !!L.fat;
    const headR = kid ? 0.29 : 0.27; const legLen = kid ? 0.48 : 0.78; const torsoLen = kid ? 0.34 : 0.5; const armLen = kid ? 0.42 : 0.6;
    const bodyW = (fat ? 0.27 : 0.21) * (kid ? 0.85 : 1);
    this.dims = { headR, legLen, torsoLen, armLen, bodyW };
    const root = this.group; const sc = new THREE.Group(); sc.scale.setScalar(s); root.add(sc); this.scaleGroup = sc;
    const J = (name, parent, x, y, z) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); this[name] = g; return g; };
    const hips = J('hips', sc, 0, legLen, 0);
    // pelvis + skirt
    const pel = new Seg(); pel.add(CAP(bodyW * 0.95, 0.1, 4, 12), L.pants, { p: [0, 0.02, 0], s: [1, 1, 0.8] });
    if (L.skirt) pel.add(CYL(bodyW * 1.0, bodyW * 1.9, 0.5, 14, true), L.coat || L.shirt, { p: [0, -0.18, 0] });
    if (L.apron) pel.add(new THREE.BoxGeometry(bodyW * 1.5, 0.55, 0.03), L.apron, { p: [0, -0.1, bodyW * 0.85] });
    hips.add(pel.mesh());
    // torso
    const spine = J('spine', hips, 0, 0.08, 0);
    const tor = new Seg();
    const stripeShade = L.stripes ? (x, y) => (Math.floor((y + 1) * 9) % 2 === 0 ? 1 : 0) : null;
    if (L.stripes) { const geo = CAP(bodyW, torsoLen * 0.7, 6, 14); tor.list.push(stripeColors(geo, L.shirt, L.stripes, torsoLen, [0, torsoLen * 0.5, 0], [1, 1, 0.78])); }
    else tor.add(CAP(bodyW, torsoLen * 0.7, 6, 14), L.shirt, { p: [0, torsoLen * 0.5, 0], s: [1, 1, 0.78] });
    void stripeShade;
    if (fat) tor.add(SPH(bodyW * 1.12, 14, 10), L.shirt, { p: [0, torsoLen * 0.28, bodyW * 0.18], s: [1, 0.95, 0.95] });
    if (L.coat) {
      tor.add(CYL(bodyW * 1.08, bodyW * 1.18, torsoLen * 1.05, 14, true), L.coat, { p: [0, torsoLen * 0.45, -0.01], s: [1, 1, 0.82] });
      // lapels
      for (const sd of [-1, 1]) tor.add(new THREE.BoxGeometry(0.07, torsoLen * 0.7, 0.03), shade(L.coat, 0.8), { p: [sd * bodyW * 0.42, torsoLen * 0.55, bodyW * 0.8], r: [0, 0, sd * 0.25] });
      // gold buttons
      for (let i = 0; i < 3; i++) tor.add(SPH(0.022, 6, 5), 0xf5c542, { p: [bodyW * 0.62, torsoLen * (0.25 + i * 0.2), bodyW * 0.78] });
      // coat tails
      tor.add(CYL(bodyW * 1.18, bodyW * 1.35, 0.32, 12, true), L.coat, { p: [0, -0.1, -0.02], s: [1, 1, 0.82] });
    }
    // belt & buckle
    tor.add(CYL(bodyW * 1.04, bodyW * 1.04, 0.08, 14), L.belt || 0x5a3820, { p: [0, 0.03, 0], s: [1, 1, 0.8] });
    tor.add(new THREE.BoxGeometry(0.09, 0.07, 0.03), 0xf5c542, { p: [0, 0.03, bodyW * 0.82] });
    if (L.scarf) { tor.add(new THREE.TorusGeometry(0.1, 0.045, 6, 12), L.scarf, { p: [0, torsoLen * 0.98, 0.02], r: [Math.PI / 2, 0, 0], s: [1.15, 1, 1] }); tor.add(new THREE.ConeGeometry(0.06, 0.16, 4), L.scarf, { p: [0.04, torsoLen * 0.85, 0.12], r: [0.3, 0, 0.3] }); }
    if (L.apron) tor.add(new THREE.BoxGeometry(bodyW * 1.5, torsoLen * 0.7, 0.03), L.apron, { p: [0, torsoLen * 0.35, bodyW * 0.8] });
    if (L.muscles) for (const sd of [-1, 1]) tor.add(SPH(0.08, 8, 6), L.shirt, { p: [sd * bodyW * 0.45, torsoLen * 0.72, bodyW * 0.55] });
    spine.add(tor.mesh());
    // neck & head
    const neck = J('neck', spine, 0, torsoLen * 0.98, 0);
    const hd = new Seg(); const hy = headR * 0.95;
    hd.add(CYL(0.07, 0.08, 0.14, 8), L.skin, { p: [0, 0.04, 0] });
    hd.add(SPH(headR, 18, 14), L.skin, { p: [0, hy, 0], s: [1, 1.02, 0.98] });
    hd.add(SPH(headR * 0.24, 10, 8), shade(L.skin, 0.93), { p: [0, hy - headR * 0.05, headR * 0.98], s: [1, 0.9, 1.0] }); // nose
    for (const sd of [-1, 1]) hd.add(SPH(headR * 0.2, 8, 6), shade(L.skin, 0.95), { p: [sd * headR * 0.98, hy, 0], s: [0.5, 1, 0.8] }); // ears
    // cheeks blush
    for (const sd of [-1, 1]) hd.add(SPH(headR * 0.16, 8, 6), 0xff9a9a, { p: [sd * headR * 0.55, hy - headR * 0.18, headR * 0.78], s: [1, 0.6, 0.4] });
    // eyes (whites + pupils + shine)
    const eyeY = hy + headR * 0.12, eyeX = headR * 0.36, eyeZ = headR * 0.86;
    for (const sd of [-1, 1]) {
      if (L.eyepatch && sd === -1) { hd.add(new THREE.CylinderGeometry(headR * 0.24, headR * 0.24, 0.03, 12), 0x111111, { p: [sd * eyeX, eyeY, eyeZ + 0.02], r: [Math.PI / 2, 0, 0] }); continue; }
      hd.add(SPH(headR * 0.24, 12, 10), 0xffffff, { p: [sd * eyeX, eyeY, eyeZ], s: [0.85, 1.1, 0.6] });
      hd.add(SPH(headR * 0.13, 10, 8), 0x2a1a0e, { p: [sd * eyeX, eyeY - headR * 0.01, eyeZ + headR * 0.12], s: [0.9, 1.1, 0.5] });
      hd.add(SPH(headR * 0.045, 6, 5), 0xffffff, { p: [sd * eyeX + headR * 0.05, eyeY + headR * 0.06, eyeZ + headR * 0.19] });
    }
    if (L.eyepatch) hd.add(new THREE.TorusGeometry(headR * 1.0, 0.012, 4, 24), 0x111111, { p: [0, hy + headR * 0.15, 0], r: [0.25, 0, -0.35] });
    if (L.glasses) { for (const sd of [-1, 1]) hd.add(new THREE.TorusGeometry(headR * 0.22, 0.012, 5, 14), 0x3a2a1a, { p: [sd * eyeX, eyeY, eyeZ + headR * 0.17] }); hd.add(new THREE.BoxGeometry(eyeX * 0.8, 0.012, 0.012), 0x3a2a1a, { p: [0, eyeY + 0.01, eyeZ + headR * 0.18] }); }
    // hair
    const hc = L.hair; const hs = L.hairStyle;
    if (hs !== 'bald') hd.add(SPH(headR * 1.04, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), hc, { p: [0, hy + headR * 0.08, -headR * 0.04], r: [-0.25, 0, 0] });
    if (hs === 'messy') for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; hd.add(new THREE.ConeGeometry(headR * 0.22, headR * 0.5, 5), hc, { p: [Math.cos(a) * headR * 0.5, hy + headR * 0.85, Math.sin(a) * headR * 0.5 - 0.03], r: [Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6] }); }
    if (hs === 'long' || hs === 'braid') hd.add(CAP(headR * 0.85, headR * 1.0, 4, 12), hc, { p: [0, hy - headR * 0.45, -headR * 0.45], s: [1.15, 1, 0.55] });
    if (hs === 'braid') for (let i = 0; i < 4; i++) hd.add(SPH(headR * 0.18, 8, 6), hc, { p: [headR * 0.55, hy - headR * (0.4 + i * 0.32), -headR * 0.2 + i * 0.03] });
    if (hs === 'bun') hd.add(SPH(headR * 0.38, 10, 8), hc, { p: [0, hy + headR * 0.9, -headR * 0.35] });
    if (L.beard) { hd.add(SPH(headR * 0.75, 12, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), L.beard, { p: [0, hy - headR * 0.18, headR * 0.12], s: [1.1, 1.3, 1] }); }
    if (L.mustache || L.beard) for (const sd of [-1, 1]) hd.add(CAP(headR * 0.08, headR * 0.3, 3, 6), L.beard || hc, { p: [sd * headR * 0.17, hy - headR * 0.27, headR * 0.93], r: [0, 0, sd * 1.2] });
    // hats
    const hat = L.hat || 'none'; const top = hy + headR * 0.82;
    if (hat === 'tricorn' || hat === 'captain') {
      const hcol = hat === 'captain' ? 0x1e2a44 : 0x2a1a10;
      hd.add(CYL(headR * 0.82, headR * 0.95, headR * 0.55, 14), hcol, { p: [0, top + headR * 0.12, 0] });
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + Math.PI / 2; hd.add(new THREE.BoxGeometry(headR * 1.6, headR * 0.45, 0.04), hcol, { p: [Math.cos(a) * headR * 0.85, top + headR * 0.2, Math.sin(a) * headR * 0.85], r: [0, -a + Math.PI / 2, 0.0] }); }
      hd.add(new THREE.TorusGeometry(headR * 0.95, 0.025, 4, 18), 0xf5c542, { p: [0, top - headR * 0.06, 0], r: [Math.PI / 2, 0, 0] });
      if (hat === 'captain') { hd.add(SPH(headR * 0.14, 8, 6), 0xffffff, { p: [0, top + headR * 0.25, headR * 0.98] }); hd.add(new THREE.ConeGeometry(headR * 0.12, headR * 0.7, 5), 0xd1442f, { p: [headR * 0.5, top + headR * 0.6, -headR * 0.3], r: [-0.6, 0, -0.5] }); }
      else hd.add(SPH(headR * 0.14, 8, 6), 0xffffff, { p: [0, top + headR * 0.2, headR * 0.98] });
    } else if (hat === 'bandana') {
      const bc = L.bandana || 0xd1442f;
      hd.add(SPH(headR * 1.07, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), bc, { p: [0, hy + headR * 0.07, 0], r: [-0.12, 0, 0], shade: (x, y, z) => (Math.floor((x + z + 1) * 14) % 3 === 0 ? 1.35 : 1) });
      hd.add(SPH(headR * 0.16, 8, 6), bc, { p: [0, hy + headR * 0.25, -headR * 1.0] });
      for (const sd of [-1, 1]) hd.add(new THREE.ConeGeometry(headR * 0.13, headR * 0.6, 4), bc, { p: [sd * headR * 0.12, hy, -headR * 1.08], r: [0.3, 0, sd * 0.4] });
    } else if (hat === 'straw') {
      hd.add(CYL(headR * 1.9, headR * 1.9, 0.03, 18), 0xe8c872, { p: [0, top - headR * 0.08, 0], shade: (x, y, z) => (Math.floor(Math.hypot(x, z) * 60) % 2 ? 0.9 : 1.05) });
      hd.add(CYL(headR * 0.75, headR * 0.9, headR * 0.45, 14), 0xe8c872, { p: [0, top + headR * 0.15, 0] });
      hd.add(CYL(headR * 0.91, headR * 0.91, 0.05, 14), 0xd1442f, { p: [0, top + 0.0, 0] });
    } else if (hat === 'turban') {
      for (let i = 0; i < 3; i++) hd.add(new THREE.TorusGeometry(headR * (0.82 - i * 0.16), headR * 0.22, 6, 14), i % 2 ? 0xf6e7c1 : 0xe74c3c, { p: [0, top - headR * 0.05 + i * headR * 0.22, 0], r: [Math.PI / 2, 0, 0] });
      hd.add(SPH(headR * 0.12, 8, 6), 0x2fbf71, { p: [0, top + headR * 0.15, headR * 0.92] });
    } else if (hat === 'beret') {
      hd.add(SPH(headR * 1.1, 14, 8), 0xc0392b, { p: [headR * 0.1, top - headR * 0.05, 0], s: [1, 0.32, 1] });
    } else if (hat === 'beanie') {
      hd.add(SPH(headR * 1.07, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), L.beanie || 0xd4442e, { p: [0, hy + headR * 0.05, 0], shade: (x, y) => (Math.floor(y * 40) % 2 ? 0.88 : 1) });
      hd.add(SPH(headR * 0.25, 8, 6), 0xffffff, { p: [0, top + headR * 0.25, 0] });
    } else if (hat === 'flower') {
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; hd.add(SPH(headR * 0.12, 6, 5), 0xff6fae, { p: [headR * 0.75 + Math.cos(a) * headR * 0.13, top - headR * 0.1 + Math.sin(a) * headR * 0.13, headR * 0.35] }); }
      hd.add(SPH(headR * 0.08, 6, 5), 0xffe14d, { p: [headR * 0.75, top - headR * 0.1, headR * 0.4] });
    }
    const head = new THREE.Group(); head.name = 'head'; neck.add(head); this.head = head;
    head.add(hd.mesh());
    // animated face parts: eyelids, brows, mouth
    this.faceParts = new THREE.Group(); head.add(this.faceParts);
    const lids = new Seg();
    for (const sd of [-1, 1]) { if (L.eyepatch && sd === -1) continue; lids.add(SPH(headR * 0.255, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), L.skin, { p: [0, 0, 0], s: [0.85, 1.1, 0.62] }); lids.list[lids.list.length - 1].translate(sd * eyeX, 0, eyeZ + 0.003); }
    this.lids = lids.mesh(faceMaterial()); this.lids.position.y = eyeY; this.lids.scale.y = 0.05; this.lids.castShadow = false; this.faceParts.add(this.lids);
    const brows = new Seg(); for (const sd of [-1, 1]) brows.add(CAP(headR * 0.045, headR * 0.28, 2, 6), L.beard || (L.hairStyle === 'bald' ? 0x3a2a1a : hc), { p: [sd * eyeX, 0, eyeZ + headR * 0.1], r: [0, 0, Math.PI / 2 + sd * 0.12] });
    this.brows = brows.mesh(faceMaterial()); this.brows.position.y = eyeY + headR * 0.3; this.brows.castShadow = false; this.faceParts.add(this.brows);
    const mouth = new Seg(); mouth.add(SPH(headR * 0.2, 12, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), 0x5a1414, { s: [1.1, 0.9, 0.5] }); mouth.add(SPH(headR * 0.1, 8, 6), 0xe86a6a, { p: [0, -headR * 0.1, 0.01], s: [1.2, 0.6, 0.5] });
    mouth.add(new THREE.BoxGeometry(headR * 0.3, headR * 0.05, 0.01), 0xffffff, { p: [0, -0.005, headR * 0.06] });
    this.mouth = mouth.mesh(faceMaterial()); this.mouth.position.set(0, hy - headR * 0.38, headR * 0.86); this.mouth.castShadow = false; this.faceParts.add(this.mouth);
    // arms
    const shY = torsoLen * 0.86; const upper = armLen * 0.48, lower = armLen * 0.46;
    for (const sd of [1, -1]) {
      const nm = sd > 0 ? 'L' : 'R';
      const sh = J('sh' + nm, spine, sd * (bodyW + 0.05), shY, 0);
      const ua = new Seg(); ua.add(CAP(0.065 * (fat ? 1.2 : 1), upper * 0.7, 3, 8), L.coat || L.shirt, { p: [0, -upper * 0.45, 0] });
      if (L.coat) ua.add(SPH(0.09, 8, 6), L.coat, { p: [0, -0.02, 0] });
      sh.add(ua.mesh());
      const el = J('el' + nm, sh, 0, -upper, 0);
      const fa = new Seg(); fa.add(CAP(0.055, lower * 0.65, 3, 8), L.coat ? L.coat : L.skin, { p: [0, -lower * 0.42, 0] });
      if (L.coat) fa.add(CYL(0.075, 0.075, 0.07, 8), shade(L.coat, 0.75), { p: [0, -lower * 0.72, 0] });
      fa.add(SPH(0.075, 10, 8), L.skin, { p: [0, -lower * 0.95, 0.01], s: [0.9, 1, 1] }); // hand
      fa.add(CAP(0.025, 0.05, 2, 5), L.skin, { p: [sd * 0.05, -lower * 0.92, 0.04], r: [0, 0, -sd * 0.6] }); // thumb
      el.add(fa.mesh());
      const hand = J('hand' + nm, el, 0, -lower * 0.98, 0.02);
      void hand;
    }
    // legs
    const thigh = legLen * 0.5, shin = legLen * 0.48;
    for (const sd of [1, -1]) {
      const nm = sd > 0 ? 'L' : 'R';
      const hp = J('hip' + nm, hips, sd * bodyW * 0.48, 0, 0);
      const th = new Seg(); th.add(CAP(0.085 * (fat ? 1.25 : 1), thigh * 0.6, 3, 8), L.pants, { p: [0, -thigh * 0.45, 0] });
      hp.add(th.mesh());
      const kn = J('knee' + nm, hp, 0, -thigh, 0);
      const sg = new Seg(); sg.add(CAP(0.07, shin * 0.5, 3, 8), L.pants, { p: [0, -shin * 0.3, 0] });
      const boot = L.boots ?? 0x3a2414;
      sg.add(CYL(0.09, 0.08, shin * 0.5, 10), boot, { p: [0, -shin * 0.68, 0] });
      sg.add(CYL(0.1, 0.1, 0.06, 10), shade(boot, 0.8), { p: [0, -shin * 0.45, 0] }); // cuff
      sg.add(CAP(0.085, 0.12, 3, 8), boot, { p: [0, -shin * 0.96, 0.06], r: [Math.PI / 2, 0, 0] }); // foot
      sg.add(new THREE.BoxGeometry(0.17, 0.035, 0.28), 0x1e140c, { p: [0, -shin - 0.04, 0.06] });
      kn.add(sg.mesh());
    }
    this.footY = 0;
    this.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  }

  // ---------- tools ----------
  setTool(name) {
    if (this.tool === name) return; this.tool = name;
    for (const k in this.tools) this.tools[k].visible = false;
    if (!name) return;
    if (!this.tools[name]) this.tools[name] = makeTool(name);
    const t = this.tools[name]; t.visible = true;
    if (!t.parent) (name === 'spyglass' ? this.handL : this.handR).add(t);
  }

  setLOD(far) { if (this.lod === far) return; this.lod = far; this.faceParts.visible = !far; }

  // ---------- animation ----------
  play(name, reset = false) { if (this.anim !== name || reset) { this.anim = name; this.animT = 0; } }

  update(dt, moveSpeed = 0) {
    this.t += dt; this.animT += dt; const t = this.t, a = this.animT; const T = {}; const s = clamp(moveSpeed, 0, 12);
    const anim = this.anim; let face = { smile: 0.4, mouth: 0, brow: 0 };
    const base = () => { T.hipsY = 0; T.hipsX = 0; T.hipsZ = 0; T.spineX = 0.02; T.spineY = 0; T.spineZ = 0; T.neckX = 0; T.neckY = 0; T.neckZ = 0; T.shLX = 0.05; T.shLZ = 0.12; T.shRX = 0.05; T.shRZ = 0.12; T.elLX = -0.15; T.elRX = -0.15; T.hipLX = 0; T.hipLZ = 0; T.hipRX = 0; T.hipRZ = 0; T.kneeLX = 0.05; T.kneeRX = 0.05; T.rootX = 0; };
    base();
    switch (anim) {
      case 'idle': {
        T.spineX = 0.03 + Math.sin(t * 1.6) * 0.015; T.shLZ = 0.12 + Math.sin(t * 1.6) * 0.02; T.shRZ = T.shLZ;
        T.neckY = Math.sin(t * 0.37) * 0.35 * Math.max(0, Math.sin(t * 0.21)); T.neckX = Math.sin(t * 0.5) * 0.05; T.hipsY = Math.sin(t * 1.6) * 0.005;
        break;
      }
      case 'walk': case 'run': case 'push': {
        const run = anim === 'run'; const push = anim === 'push';
        this.phase += dt * (run ? 2.6 + s * 0.9 : 3.2 + s * 1.9) * (push ? 0.6 : 1);
        const p = this.phase; const amp = run ? 0.95 : push ? 0.45 : 0.6;
        T.hipLX = -Math.sin(p) * amp; T.hipRX = Math.sin(p) * amp;
        T.kneeLX = Math.max(0, Math.sin(p + 1.4)) * (run ? 1.6 : 0.9) + 0.08; T.kneeRX = Math.max(0, Math.sin(p + 1.4 + Math.PI)) * (run ? 1.6 : 0.9) + 0.08;
        T.hipsY = Math.abs(Math.sin(p)) * (run ? 0.07 : 0.035) - (run ? 0.04 : 0.01);
        T.spineX = run ? 0.28 : push ? 0.45 : 0.06; T.spineY = Math.sin(p) * (run ? 0.18 : 0.1); T.hipsZ = Math.sin(p) * 0.03;
        if (push) { T.shLX = -1.45; T.shRX = -1.45; T.elLX = -0.25; T.elRX = -0.25; T.shLZ = 0.15; T.shRZ = 0.15; }
        else { T.shLX = Math.sin(p) * amp * 0.9; T.shRX = -Math.sin(p) * amp * 0.9; T.elLX = run ? -1.3 : -0.35; T.elRX = run ? -1.3 : -0.35; T.shLZ = 0.1; T.shRZ = 0.1; }
        T.neckX = run ? -0.2 : -0.03; face.smile = run ? 0.7 : 0.45; face.mouth = run ? 0.25 : 0;
        break;
      }
      case 'climb': {
        const p = t * 5;
        T.shLX = -2.5 + Math.sin(p) * 0.45; T.shRX = -2.5 - Math.sin(p) * 0.45; T.elLX = -0.6 - Math.cos(p) * 0.3; T.elRX = -0.6 + Math.cos(p) * 0.3; T.shLZ = 0.25; T.shRZ = 0.25;
        T.hipLX = -0.9 + Math.sin(p) * 0.5; T.hipRX = -0.9 - Math.sin(p) * 0.5; T.kneeLX = 1.3 - Math.sin(p) * 0.4; T.kneeRX = 1.3 + Math.sin(p) * 0.4; T.spineX = -0.1; T.neckX = -0.35;
        face.brow = 0.6; break;
      }
      case 'jump': {
        T.hipLX = -0.9; T.hipRX = -0.3; T.kneeLX = 1.4; T.kneeRX = 0.7; T.shLX = -2.6; T.shRX = -2.3; T.shLZ = 0.4; T.shRZ = 0.4; T.elLX = -0.3; T.elRX = -0.3; T.spineX = -0.1; face.mouth = 0.6; face.smile = 0.8; break;
      }
      case 'fall': {
        T.hipLX = -0.4; T.hipRX = 0.1; T.kneeLX = 0.6; T.kneeRX = 0.3; T.shLZ = 1.3 + Math.sin(t * 14) * 0.2; T.shRZ = 1.3 + Math.cos(t * 14) * 0.2; T.shLX = -0.3; T.shRX = -0.3; face.mouth = 0.8; face.brow = 0.8; break;
      }
      case 'swim': {
        const p = t * 3.6; T.rootX = 1.25;
        T.shLX = -Math.PI + Math.sin(p) * 2.2; T.shRX = -Math.PI - Math.sin(p) * 2.2; T.shLZ = 0.35; T.shRZ = 0.35; T.elLX = -0.3; T.elRX = -0.3;
        T.hipLX = Math.sin(p * 2) * 0.4; T.hipRX = -Math.sin(p * 2) * 0.4; T.kneeLX = 0.25; T.kneeRX = 0.25; T.neckX = -0.9; T.spineY = Math.sin(p) * 0.15; face.mouth = 0.2; break;
      }
      case 'tread': {
        const p = t * 2.4; T.hipsY = Math.sin(p) * 0.02;
        T.shLZ = 0.9 + Math.sin(p) * 0.35; T.shRZ = 0.9 + Math.sin(p) * 0.35; T.shLX = -0.4; T.shRX = -0.4; T.elLX = -0.3; T.elRX = -0.3;
        T.hipLX = -0.4 + Math.sin(p) * 0.35; T.hipRX = -0.4 - Math.sin(p) * 0.35; T.kneeLX = 0.6 + Math.cos(p) * 0.3; T.kneeRX = 0.6 - Math.cos(p) * 0.3; face.smile = 0.6; break;
      }
      case 'dive': { T.rootX = 2.3; T.shLX = -3.0; T.shRX = -3.0; T.shLZ = 0.1; T.shRZ = 0.1; T.hipLX = Math.sin(t * 8) * 0.3; T.hipRX = -Math.sin(t * 8) * 0.3; T.kneeLX = 0.2; T.kneeRX = 0.2; T.neckX = -0.6; break; }
      case 'dig': {
        const p = (a * 2.2) % 1; const k = Math.sin(p * Math.PI * 2);
        T.spineX = 0.45 + k * 0.2; T.spineY = -0.3 + k * 0.25; T.shRX = -0.9 - k * 0.6; T.shLX = -1.1 - k * 0.5; T.elRX = -0.4; T.elLX = -0.7; T.shRZ = 0.2; T.shLZ = -0.15;
        T.hipLX = -0.35; T.hipRX = 0.15; T.kneeLX = 0.6; T.kneeRX = 0.35; T.hipsY = -0.06; face.brow = 0.4; face.mouth = 0.15; break;
      }
      case 'sit': {
        T.hipsY = -this.dims.legLen * 0.5; T.hipLX = -1.5; T.hipRX = -1.5; T.kneeLX = 1.5; T.kneeRX = 1.5; T.shLX = -0.6; T.shRX = -0.6; T.elLX = -0.6; T.elRX = -0.6; T.spineX = 0.1 + Math.sin(t * 1.4) * 0.02; T.neckY = Math.sin(t * 0.3) * 0.4; break;
      }
      case 'row': {
        const p = t * 4; T.hipsY = -this.dims.legLen * 0.5; T.hipLX = -1.4; T.hipRX = -1.4; T.kneeLX = 1.3; T.kneeRX = 1.3;
        T.spineX = 0.2 + Math.sin(p) * 0.3; T.shLX = -1.2 + Math.sin(p) * 0.6; T.shRX = -1.2 + Math.sin(p) * 0.6; T.elLX = -0.6 - Math.cos(p) * 0.4; T.elRX = -0.6 - Math.cos(p) * 0.4; break;
      }
      case 'dance': {
        const p = t * 7; const hop = Math.max(0, Math.sin(p)) * 0.08;
        T.hipsY = hop; T.hipLX = Math.sin(p) > 0 ? -0.9 : 0.1; T.kneeLX = Math.sin(p) > 0 ? 1.3 : 0.1; T.hipRX = Math.sin(p) <= 0 ? -0.9 : 0.1; T.kneeRX = Math.sin(p) <= 0 ? 1.3 : 0.1;
        T.shLZ = 2.4 + Math.sin(p * 0.5) * 0.4; T.shRZ = 0.6 - Math.sin(p * 0.5) * 0.3; T.elLX = -0.8; T.elRX = -1.6; T.shRX = -0.6;
        T.spineY = Math.sin(p * 0.5) * 0.4; T.spineZ = Math.sin(p) * 0.1; T.neckZ = Math.sin(p * 0.5) * 0.25; face.smile = 1; face.mouth = 0.45; break;
      }
      case 'cheer': {
        const p = t * 9; const hop = Math.max(0, Math.sin(p * 0.6)) * 0.15;
        T.hipsY = hop; T.shLZ = 2.7 + Math.sin(p) * 0.25; T.shRZ = 2.7 + Math.cos(p) * 0.25; T.elLX = -0.3; T.elRX = -0.3; T.hipLX = -hop * 3; T.hipRX = -hop * 3; T.kneeLX = hop * 6; T.kneeRX = hop * 6;
        T.neckX = -0.25; face.smile = 1; face.mouth = 0.8; face.brow = -0.3; break;
      }
      case 'wave': {
        T.shRZ = 2.5; T.elRX = -0.6 + Math.sin(t * 10) * 0.4; T.shRX = -0.2; T.neckY = 0.1; face.smile = 0.9; face.mouth = 0.3; break;
      }
      case 'talk': {
        T.shRX = -0.5 + Math.sin(t * 2.3) * 0.25; T.elRX = -1.0 + Math.sin(t * 3.1) * 0.3; T.shLX = -0.2 + Math.sin(t * 1.7) * 0.15; T.elLX = -0.6; T.shLZ = 0.25; T.shRZ = 0.3 + Math.sin(t * 1.9) * 0.2;
        T.neckZ = Math.sin(t * 1.3) * 0.08; T.neckX = Math.sin(t * 2.1) * 0.06; face.mouth = 0.15 + Math.abs(Math.sin(t * 13)) * 0.5; face.smile = 0.6; face.brow = Math.sin(t * 1.1) * 0.4; break;
      }
      case 'laugh': { T.spineX = -0.15 + Math.sin(t * 18) * 0.04; T.neckX = -0.45; T.shLZ = 0.5; T.shRZ = 0.5; T.elLX = -1.6; T.elRX = -1.6; T.shLX = -0.6; T.shRX = -0.6; face.mouth = 0.6 + Math.sin(t * 18) * 0.3; face.smile = 1; face.brow = -0.4; break; }
      case 'sword': {
        const p = clamp(a / 0.45, 0, 1); const sw = p < 0.35 ? p / 0.35 : 1 - (p - 0.35) / 0.65 * 0.2;
        T.shRX = lerp(-2.6, -0.8, p < 0.35 ? 0 : clamp((p - 0.35) / 0.25, 0, 1)); T.shRZ = lerp(0.9, -0.2, clamp((p - 0.3) / 0.3, 0, 1)); T.elRX = -0.4;
        T.spineY = lerp(0.6, -0.5, clamp((p - 0.3) / 0.3, 0, 1)); T.shLZ = 0.6; T.shLX = -0.4; T.hipLX = -0.5; T.kneeLX = 0.5; T.hipRX = 0.3; T.spineX = 0.15;
        face.brow = 0.9; face.mouth = 0.4 * sw; break;
      }
      case 'hit': { T.spineX = -0.4; T.neckX = -0.5; T.shLZ = 1.6; T.shRZ = 1.6; T.elLX = -0.5; T.elRX = -0.5; T.hipLX = -0.3; T.kneeLX = 0.5; face.mouth = 0.9; face.brow = 1; break; }
      case 'fish': {
        const cast = a < 0.9; const p = clamp(a / 0.9, 0, 1);
        T.shRX = cast ? lerp(-2.8, -1.0, p) : -1.0 + Math.sin(t * 2) * 0.05; T.elRX = -0.5; T.shLX = -1.0; T.elLX = -0.9; T.shLZ = -0.1; T.shRZ = 0.05; T.spineX = 0.05; face.smile = 0.5; break;
      }
      case 'reel': { T.shRX = -1.2; T.elRX = -0.8 + Math.sin(t * 16) * 0.3; T.shLX = -1.1; T.elLX = -0.6; T.spineX = -0.1; T.neckX = 0.1; face.brow = 0.8; face.mouth = 0.3; break; }
      case 'steer': { T.shLX = -1.25; T.shRX = -1.25; T.elLX = -0.45; T.elRX = -0.45; T.shLZ = 0.1 + this.steerAmt * 0.25; T.shRZ = 0.1 - this.steerAmt * 0.25; T.spineY = this.steerAmt * 0.15; T.neckY = Math.sin(t * 0.4) * 0.2; face.smile = 0.6; break; }
      case 'rope': { const p = t * 2.8; T.shLX = -2.2 + Math.sin(p) * 0.6; T.shRX = -2.2 - Math.sin(p) * 0.6; T.elLX = -0.5; T.elRX = -0.5; T.spineX = -0.15 + Math.sin(p) * 0.1; T.hipLX = -0.3; T.kneeLX = 0.4; face.brow = 0.6; break; }
      case 'mop': { const p = t * 2.5; T.spineX = 0.35; T.spineY = Math.sin(p) * 0.35; T.shRX = -0.8; T.shLX = -1.0; T.elRX = -0.6; T.elLX = -0.8; T.shRZ = Math.sin(p) * 0.3; face.smile = 0.7; break; }
      case 'cannon': { const p = (t * 0.8) % 1; T.spineX = 0.4 + Math.sin(p * 6.28) * 0.15; T.shLX = -1.4 + Math.sin(p * 6.28) * 0.4; T.shRX = -1.4 + Math.sin(p * 6.28) * 0.4; T.elLX = -0.3; T.elRX = -0.3; T.hipLX = -0.5; T.kneeLX = 0.7; T.hipsY = -0.05; break; }
      case 'spyglass': { T.shLX = -1.5; T.shLZ = -0.5; T.elLX = -1.9; T.neckY = Math.sin(t * 0.5) * 0.6; T.shRZ = 0.2; face.brow = 0.3; break; }
      case 'shop': { T.shRX = -0.6 + Math.sin(t * 1.2) * 0.3; T.elRX = -1.1; T.shLX = -0.5; T.elLX = -1.2; T.neckY = Math.sin(t * 0.4) * 0.5; face.smile = 0.8; face.mouth = Math.max(0, Math.sin(t * 0.9)) * 0.3; break; }
      case 'knocked': { T.rootX = -1.2; T.shLZ = 2; T.shRZ = 2; T.hipLX = -0.8; T.hipRX = -0.2; face.mouth = 1; face.brow = 1; break; }
      case 'sleep': { T.hipsY = -this.dims.legLen * 0.5; T.hipLX = -1.5; T.hipRX = -1.5; T.kneeLX = 1.5; T.kneeRX = 1.5; T.neckX = 0.5; T.spineX = 0.3; face.blink = 1; break; }
      default: { const f = POSES[anim]; if (f) face = f(T, t, a, face, this, dt, s) || face; }
    }
    // blend toward target
    const k = 1 - Math.exp(-dt * (anim === 'sword' ? 30 : 13));
    for (const key in T) this.pose[key] = this.pose[key] === undefined ? T[key] : this.pose[key] + (T[key] - this.pose[key]) * k;
    const P = this.pose;
    this.hips.position.y = this.dims.legLen + P.hipsY; this.hips.rotation.set(P.hipsX, 0, P.hipsZ);
    this.scaleGroup.rotation.x = P.rootX;
    this.spine.rotation.set(P.spineX, P.spineY, P.spineZ); this.neck.rotation.set(P.neckX, P.neckY, P.neckZ);
    this.shL.rotation.set(P.shLX, 0, P.shLZ); this.shR.rotation.set(P.shRX, 0, -P.shRZ);
    this.elL.rotation.x = P.elLX; this.elR.rotation.x = P.elRX;
    this.hipL.rotation.set(P.hipLX, 0, P.hipLZ); this.hipR.rotation.set(P.hipRX, 0, -P.hipRZ);
    this.kneeL.rotation.x = P.kneeLX; this.kneeR.rotation.x = P.kneeRX;
    // face
    const F = this.face; F.smile += (face.smile - F.smile) * k; F.mouth += ((this.talking ? 0.2 + Math.abs(Math.sin(t * 14)) * 0.55 : face.mouth) - F.mouth) * k; F.brow += (face.brow - F.brow) * k;
    this.nextBlink -= dt; if (this.nextBlink < 0) { F.blink = 1; this.nextBlink = 2 + Math.random() * 3.5; }
    F.blink = Math.max(face.blink || 0, F.blink - dt * 7);
    if (!this.lod) {
      this.lids.scale.y = 0.05 + F.blink * 0.95; this.lids.visible = F.blink > 0.02;
      this.mouth.scale.set(1 + F.smile * 0.3 - F.mouth * 0.15, 0.25 + F.mouth * 1.25 + F.smile * 0.15, 1);
      this.brows.position.y = this.dims.headR * 0.95 + this.dims.headR * 0.12 + this.dims.headR * 0.3 + F.brow * 0.025; this.brows.rotation.z = 0;
    }
  }
}
function shade(c, k) { return C(c).multiplyScalar(k).getHex(); }
function stripeColors(geo, a, b, len, p, s) {
  const g = geo.clone(); g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion(), new THREE.Vector3(...s)));
  const ng = g.index ? g.toNonIndexed() : g; const n = ng.attributes.position.count; const arr = new Float32Array(n * 3); const ca = C(a), cb = C(b);
  for (let i = 0; i < n; i++) { const y = ng.attributes.position.getY(i); const c = Math.floor(y / (len * 0.16)) % 2 === 0 ? ca : cb; arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(arr, 3)); for (const name of Object.keys(ng.attributes)) if (!['position', 'normal', 'color'].includes(name)) ng.deleteAttribute(name);
  return ng;
}

// ---------- tools ----------
export function makeTool(name) {
  const s = new Seg();
  if (name === 'shovel') { s.add(CYL(0.025, 0.025, 1.1, 6), 0x9a6a3a, { p: [0, -0.1, 0.0], r: [Math.PI / 2, 0, 0] }); s.add(new THREE.BoxGeometry(0.22, 0.03, 0.28), 0x8a9098, { p: [0, -0.1, 0.62] }); s.add(new THREE.BoxGeometry(0.16, 0.05, 0.04), 0x6b4020, { p: [0, -0.1, -0.5] }); }
  else if (name === 'sword') { s.add(new THREE.BoxGeometry(0.06, 0.02, 0.85), 0xc89a5a, { p: [0, 0, 0.5] }); s.add(new THREE.BoxGeometry(0.22, 0.04, 0.05), 0x7a4a24, { p: [0, 0, 0.08] }); s.add(CYL(0.025, 0.03, 0.16, 6), 0x5a3418, { p: [0, 0, 0], r: [Math.PI / 2, 0, 0] }); s.add(new THREE.ConeGeometry(0.035, 0.1, 4), 0xc89a5a, { p: [0, 0, 0.97], r: [Math.PI / 2, 0, 0] }); }
  else if (name === 'rod') { s.add(CYL(0.012, 0.022, 1.9, 6), 0x8a5a2b, { p: [0, 0, 0.85], r: [Math.PI / 2 - 0.5, 0, 0] }); s.add(CYL(0.05, 0.05, 0.05, 8), 0x555555, { p: [0, -0.05, 0.1], r: [0, 0, Math.PI / 2] }); }
  else if (name === 'spyglass') { s.add(CYL(0.04, 0.05, 0.4, 8), 0xc9a24a, { p: [0, 0.0, 0.1], r: [Math.PI / 2, 0, 0] }); s.add(CYL(0.035, 0.035, 0.25, 8), 0x6b3f1f, { p: [0, 0, 0.35], r: [Math.PI / 2, 0, 0] }); }
  else if (name === 'mop') { s.add(CYL(0.02, 0.02, 1.4, 6), 0x9a6a3a, { p: [0, -0.3, 0.1], r: [0.3, 0, 0] }); s.add(SPH(0.12, 6, 5), 0xe8e0c8, { p: [0, -0.95, 0.3], s: [1.4, 0.6, 1] }); }
  else if (name === 'torch') { s.add(CYL(0.03, 0.035, 0.6, 6), 0x6b3f1f, { p: [0, 0.1, 0.1], r: [0.3, 0, 0] }); }
  else if (name === 'banana') { s.add(CAP(0.03, 0.15, 3, 6), 0xffd93b, { r: [0, 0, 0.6] }); }
  else if (name === 'map') { s.add(new THREE.BoxGeometry(0.3, 0.01, 0.22), 0xf1deb0, { p: [0, 0, 0.15] }); }
  else if (name === 'crown') { s.add(CYL(0.12, 0.1, 0.1, 10, true), 0xffc83a, { p: [0, 0.15, 0.05] }); }
  const m = s.mesh(); m.name = 'tool:' + name; return m;
}
