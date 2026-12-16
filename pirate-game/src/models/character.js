// Procedural cartoon characters. Every body part is authored as rigid vertex-coloured pieces on a joint hierarchy
// and the whole character is merged into ONE skinned mesh (one draw call + one shadow call per character; joints
// are THREE.Bone objects, so props, tools and the pet can still be parented to them). Procedural animation (walk,
// run, jump, swim, climb, dig, push, sit, dance, cheer, sword...), a bone-driven face (blinks, squints, pupils,
// brows, talking mouth, expressions), head turning toward the player, idle breathing / weight shift, and spring
// driven secondary motion for hats, hair, beards, scarves, coat tails and skirts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, rng, wrapAngle, smoothstep } from '../core/util.js';
import { windUniform } from '../core/materials.js';

let _mat = null, _skinMat = null;
export function charMaterial() { return _mat || (_mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.02 })); }
// Shared light level for the cartoon rim on characters (the game lowers it at night so nobody glows in the dark).
export const charRim = { value: 0.3 };
// Skinned character material: smooth vinyl-toy shading plus a soft sky-coloured rim that lifts characters off busy backgrounds.
export function charSkinMaterial() {
  if (_skinMat) return _skinMat;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = charRim;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRim;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float rimK = (1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0)) * (1.0 - 0.8 * abs(dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)))); totalEmissiveRadiance += (diffuseColor.rgb * 0.6 + vec3(0.25, 0.28, 0.32)) * (rimK * rimK * rimK) * uRim; }`)
      // dark felt and leather (hats, boots, belts) stay matte: no lamp glare on wide hat brims at grazing angles
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n      float feltK = smoothstep(0.03, 0.2, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)));\n      roughnessFactor = mix(0.95, roughnessFactor, feltK);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n      material.specularF90 = mix(0.12, 1.0, feltK);');
  };
  m.customProgramCacheKey = () => 'charSkinRim';
  m.name = 'character';
  return (_skinMat = m);
}

const C = (h) => new THREE.Color(h);
// keeps the geometry indexed (smooth authored normals, ~4x fewer vertices than a flat-shaded copy)
function colorize(g, color, shade = null) {
  const n = g.attributes.position.count; const arr = new Float32Array(n * 3); const c = C(color);
  for (let i = 0; i < n; i++) {
    let k = 1; if (shade) k = shade(g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i));
    arr[i * 3] = c.r * k; arr[i * 3 + 1] = c.g * k; arr[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
  if (!g.index) { const ix = new Uint32Array(n); for (let i = 0; i < n; i++) ix[i] = i; g.setIndex(new THREE.BufferAttribute(ix, 1)); }
  return g;
}
class Seg {
  constructor() { this.list = []; }
  // o.b routes the piece to another bone (secondary motion parts: 'hat', 'hairB', 'beard', 'scarf', 'coatT', 'skirt')
  add(geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], shade = null, b = null } = {}) {
    const g = geo.clone(); g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...(Array.isArray(s) ? s : [s, s, s]))));
    const cg = colorize(g, color, shade); if (b) cg.userData.bone = b;
    this.list.push(cg); return this;
  }
  mesh(mat = charMaterial()) { if (!this.list.length) return new THREE.Group(); const g = mergeGeometries(this.list, false); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.castShadow = true; return m; }
}
// partial spheres pass their phi/theta ranges through (hair caps, beards, bandanas, mouths)
const SPH = (r, w = 12, h = 10, p0, pl, t0, tl) => new THREE.SphereGeometry(r, w, h, p0, pl, t0, tl);
const CAP = (r, l, cs = 4, rs = 10) => new THREE.CapsuleGeometry(r, l, cs, rs);
const CYL = (a, b, h, s = 10, open = false) => new THREE.CylinderGeometry(a, b, h, s, 1, open);
// inside-out copy (lining of open shapes seen from within)
function flipGeo(g) { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } return g; }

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

// face expression presets: eye openness, smile, mouth open, brow raise, brow tilt (+ = worried, - = cross), pupil size
const EXPR = {
  neutral: { eye: 1, smile: 0.4, mouth: 0, brow: 0, tilt: 0, pupil: 1 },
  happy: { eye: 0.45, smile: 1, mouth: 0.35, brow: 0.25, tilt: 0.1, pupil: 1 },
  surprised: { eye: 1.3, smile: 0.1, mouth: 0.75, brow: 1, tilt: 0.15, pupil: 0.72 },
  sad: { eye: 0.8, smile: 0, mouth: 0.05, brow: 0.35, tilt: 0.55, pupil: 1.05 },
  determined: { eye: 0.78, smile: 0.25, mouth: 0.15, brow: -0.35, tilt: -0.45, pupil: 1 },
  sleepy: { eye: 0.08, smile: 0.5, mouth: 0.05, brow: -0.1, tilt: 0.1, pupil: 1 },
};
const ANIM_EXPR = { dance: 'happy', cheer: 'happy', laugh: 'happy', wave: 'happy', hit: 'surprised', fall: 'surprised', knocked: 'surprised', sword: 'determined', dig: 'determined', push: 'determined', rope: 'determined', reel: 'determined', cannon: 'determined', climb: 'determined', sleep: 'sleepy' };
// animations that can turn the head toward the player
const LOOK_ANIMS = new Set(['idle', 'talk', 'shop', 'sit', 'wave', 'laugh', 'mop', 'steer', 'fish', 'cheer']);
// standing animations that shuffle the feet when the character turns on the spot
const STEP_ANIMS = new Set(['idle', 'talk', 'shop', 'wave', 'laugh', 'point', 'scold', 'call', 'admire', 'clap', 'photo', 'carryIdle', 'ready', 'spyglass']);
// secondary-motion springs: [bone key, stiffness, damping]
const FLEX = [['hat', 140, 9], ['hairB', 55, 5], ['beard', 120, 8], ['scarf', 40, 3.5], ['coatT', 70, 6], ['skirt', 80, 7]];
const _wp = new THREE.Vector3();

export class Character {
  constructor(look = {}, opts = {}) {
    this.look = { skin: 0xeab38f, hair: 0x3a2214, hairStyle: 'short', shirt: 0xf3ead8, pants: 0x3b3b3b, belt: 0x5a3820, size: 1, ...look };
    this.group = new THREE.Group(); this.group.name = opts.name || 'character';
    this.pose = {}; this.target = {}; this.t = Math.random() * 10; this.phase = 0; this._T = {};
    this.anim = 'idle'; this.animT = 0; this.speed = 0; this.face = { blink: 0, mouth: 0, smile: 0.4, brow: 0, talk: 0, look: 0, eye: 1, tilt: 0, pupil: 1, lookX: 0, lookY: 0 };
    this.nextBlink = 1 + Math.random() * 3; this.tool = null; this.tools = {}; this.lod = 0;
    this.expression = null; this.exprT = 0; this.steerAmt = 0;
    this.lookW = 0; this.lookYaw = 0; this.lookPitch = 0; this.saccT = Math.random() * 2; this.sacc = { x: 0, y: 0 };
    this.shiftT = 3 + Math.random() * 4; this.shift = Math.random() < 0.5 ? -1 : 1; this.shiftK = 0;
    this.lean = 0; this._yaw = null; this._prev = null; this._vel = new THREE.Vector2(); this._acc = new THREE.Vector2(); this._bobV = 0; this._bobP = 0;
    this.flex = new Float32Array(FLEX.length * 4); this.flexBones = [];
    // motion layers: walk/run gait blend, vertical speed (jump arcs), landing squash, acceleration lean,
    // turn-in-place steps, idle fidgets, swim roll; optional inputs set by the owner: lookAt (a world point the
    // head turns to), ik ({ l, r, w }: ground height under each foot, hero only), deck ({ roll, pitch }: ship tilt)
    this.gait = 0; this.vy = 0; this.landK = 0; this.landT = 0; this.leanF = 0; this.turnK = 0; this.turnPh = 0; this.squash = 0;
    this.fid = 0; this.fidK = 0; this.fidU = 0; this.fidD = 2; this.fidT = 2 + Math.random() * 8;
    this.lookAt = null; this.ik = null; this.deck = null; this.swimP = 0; this.brakeK = 0; this.brakeT = 0; this.puff = 0;
    this.build();
  }
  build() {
    const L = this.look; const s = L.size || 1; const kid = !!L.kid; const fat = !!L.fat;
    const headR = kid ? 0.29 : 0.27; const legLen = kid ? 0.48 : 0.78; const torsoLen = kid ? 0.34 : 0.5; const armLen = kid ? 0.42 : 0.6;
    const bodyW = (fat ? 0.27 : 0.21) * (kid ? 0.85 : 1);
    this.dims = { headR, legLen, torsoLen, armLen, bodyW };
    const bones = []; const pieces = [];
    const J = (name, parent, x, y, z) => { const g = new THREE.Bone(); g.name = name; g.position.set(x, y, z); parent.add(g); this[name] = g; bones.push(g); return g; };
    const skin = (seg, joint) => { for (const g of seg.list) pieces.push({ g, joint }); };
    const root = this.group; const sc = new THREE.Bone(); sc.name = 'root'; sc.scale.setScalar(s); root.add(sc); this.scaleGroup = sc; bones.push(sc);
    const hips = J('hips', sc, 0, legLen, 0);
    // pelvis + skirt
    const skirt = J('skirt', hips, 0, 0.07, 0);
    const pel = new Seg(); pel.add(CAP(bodyW * 0.95, 0.1, 4, 12), L.pants, { p: [0, 0.02, 0], s: [1, 1, 0.8] });
    if (L.skirt) pel.add(CYL(bodyW * 1.0, bodyW * 1.9, 0.5, 14, true), L.coat || L.shirt, { p: [0, -0.18, 0], b: 'skirt', shade: (x, y) => 0.92 + Math.min(0.08, (y + 0.43) * 0.3) });
    if (L.apron) pel.add(new THREE.BoxGeometry(bodyW * 1.5, 0.55, 0.03), L.apron, { p: [0, -0.1, bodyW * 0.85], b: 'skirt' });
    skin(pel, hips);
    // torso
    const spine = J('spine', hips, 0, 0.08, 0);
    J('coatT', spine, 0, 0.05, -0.01); J('scarf', spine, 0.04, torsoLen * 0.9, bodyW * 0.55);
    const tor = new Seg();
    if (L.stripes) { const geo = CAP(bodyW, torsoLen * 0.7, 6, 14); tor.list.push(stripeColors(geo, L.shirt, L.stripes, torsoLen, [0, torsoLen * 0.5, 0], [1, 1, 0.78])); }
    else tor.add(CAP(bodyW, torsoLen * 0.7, 6, 14), L.shirt, { p: [0, torsoLen * 0.5, 0], s: [1, 1, 0.78] });
    if (fat) tor.add(SPH(bodyW * 1.12, 14, 10), L.shirt, { p: [0, torsoLen * 0.28, bodyW * 0.18], s: [1, 0.95, 0.95] });
    if (L.coat) {
      tor.add(CYL(bodyW * 1.08, bodyW * 1.18, torsoLen * 1.05, 14, true), L.coat, { p: [0, torsoLen * 0.45, -0.01], s: [1, 1, 0.82] });
      // lapels
      for (const sd of [-1, 1]) tor.add(new THREE.BoxGeometry(0.07, torsoLen * 0.7, 0.03), shade(L.coat, 0.8), { p: [sd * bodyW * 0.42, torsoLen * 0.55, bodyW * 0.8], r: [0, 0, sd * 0.25] });
      // gold buttons
      for (let i = 0; i < 3; i++) tor.add(SPH(0.022, 6, 5), 0xf5c542, { p: [bodyW * 0.62, torsoLen * (0.25 + i * 0.2), bodyW * 0.78] });
      // coat tails (flap with the stride)
      tor.add(CYL(bodyW * 1.18, bodyW * 1.38, 0.34, 14, true), L.coat, { p: [0, -0.11, -0.02], s: [1, 1, 0.82], b: 'coatT', shade: (x, y) => 0.88 + (y + 0.28) * 0.4 });
    }
    // belt & buckle
    tor.add(CYL(bodyW * 1.04, bodyW * 1.04, 0.08, 14), L.belt || 0x5a3820, { p: [0, 0.03, 0], s: [1, 1, 0.8] });
    tor.add(new THREE.BoxGeometry(0.09, 0.07, 0.03), 0xf5c542, { p: [0, 0.03, bodyW * 0.82] });
    if (L.scarf) { tor.add(new THREE.TorusGeometry(0.1, 0.045, 6, 12), L.scarf, { p: [0, torsoLen * 0.98, 0.02], r: [Math.PI / 2, 0, 0], s: [1.15, 1, 1] }); tor.add(new THREE.ConeGeometry(0.06, 0.18, 5), L.scarf, { p: [0.04, torsoLen * 0.82, bodyW * 0.62], r: [0.3, 0, 0.3], b: 'scarf' }); }
    if (L.apron) tor.add(new THREE.BoxGeometry(bodyW * 1.5, torsoLen * 0.7, 0.03), L.apron, { p: [0, torsoLen * 0.35, bodyW * 0.8] });
    if (L.muscles) for (const sd of [-1, 1]) tor.add(SPH(0.08, 8, 6), L.shirt, { p: [sd * bodyW * 0.45, torsoLen * 0.72, bodyW * 0.55] });
    skin(tor, spine);
    // neck & head
    const neck = J('neck', spine, 0, torsoLen * 0.98, 0);
    const head = J('head', neck, 0, 0, 0);
    const hd = new Seg(); const hy = headR * 0.95;
    const eyeY = hy + headR * 0.12, eyeX = headR * 0.36, eyeZ = headR * 0.86;
    const hat = L.hat || 'none'; const top = hy + headR * 0.82;
    J('hat', head, 0, top - headR * 0.1, 0); J('hairB', head, 0, hy + headR * 0.35, -headR * 0.45); J('beard', head, 0, hy - headR * 0.1, headR * 0.45);
    hd.add(CYL(0.07, 0.08, 0.14, 8), L.skin, { p: [0, 0.04, 0] });
    hd.add(SPH(headR, 20, 16), L.skin, { p: [0, hy, 0], s: [1, 1.02, 0.98] });
    hd.add(SPH(headR * 0.24, 10, 8), shade(L.skin, 0.93), { p: [0, hy - headR * 0.05, headR * 0.98], s: [1, 0.9, 1.0] }); // nose
    for (const sd of [-1, 1]) hd.add(SPH(headR * 0.2, 8, 6), shade(L.skin, 0.95), { p: [sd * headR * 0.98, hy, 0], s: [0.5, 1, 0.8] }); // ears
    // cheeks blush
    for (const sd of [-1, 1]) hd.add(SPH(headR * 0.16, 8, 6), 0xff9a9a, { p: [sd * headR * 0.55, hy - headR * 0.18, headR * 0.78], s: [1, 0.6, 0.4] });
    // eyes: white + pupil + shine on their own bones (blink / squint by squashing, pupils look around)
    const eyes = [];
    for (const sd of [-1, 1]) {
      if (L.eyepatch && sd === -1) { hd.add(new THREE.CylinderGeometry(headR * 0.24, headR * 0.24, 0.03, 12), 0x111111, { p: [sd * eyeX, eyeY, eyeZ + 0.02], r: [Math.PI / 2, 0, 0] }); continue; }
      const nm = sd > 0 ? 'L' : 'R';
      const eye = J('eye' + nm, head, sd * eyeX, eyeY, eyeZ); const pupil = J('pupil' + nm, eye, 0, 0, 0);
      const ew = new Seg(); ew.add(SPH(headR * 0.24, 14, 10), 0xffffff, { s: [0.85, 1.1, 0.6] }); skin(ew, eye);
      // lid line: a thin skin-coloured cap that sits on top of the eye (reads as an eyelid when the eye squints)
      const lid = new Seg(); lid.add(SPH(headR * 0.26, 14, 5, 0, Math.PI * 2, 0, Math.PI * 0.2), shade(L.skin, 0.9), { p: [0, headR * 0.035, -headR * 0.01], s: [0.88, 1.12, 0.66] }); skin(lid, eye);
      const pp = new Seg(); pp.add(SPH(headR * 0.13, 12, 8), 0x2a1a0e, { p: [0, -headR * 0.01, headR * 0.12], s: [0.9, 1.1, 0.5] });
      pp.add(SPH(headR * 0.045, 6, 5), 0xffffff, { p: [headR * 0.05, headR * 0.06, headR * 0.19] }); skin(pp, pupil);
      eyes.push(eye);
    }
    this.eyes = eyes;
    if (L.eyepatch) hd.add(new THREE.TorusGeometry(headR * 1.0, 0.012, 4, 24), 0x111111, { p: [0, hy + headR * 0.15, 0], r: [0.25, 0, -0.35] });
    if (L.glasses) { for (const sd of [-1, 1]) hd.add(new THREE.TorusGeometry(headR * 0.22, 0.012, 5, 14), 0x3a2a1a, { p: [sd * eyeX, eyeY, eyeZ + headR * 0.17] }); hd.add(new THREE.BoxGeometry(eyeX * 0.8, 0.012, 0.012), 0x3a2a1a, { p: [0, eyeY + 0.01, eyeZ + headR * 0.18] }); }
    // hair
    const hc = L.hair; const hs = L.hairStyle;
    const hairShade = (x, y) => 0.88 + clamp((y - hy) / headR, 0, 1) * 0.2;
    if (hs !== 'bald') hd.add(SPH(headR * 1.05, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hc, { p: [0, hy + headR * 0.06, -headR * 0.05], r: [-0.3, 0, 0], shade: hairShade });
    if (hs === 'messy') for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; hd.add(new THREE.ConeGeometry(headR * 0.22, headR * 0.5, 5), hc, { p: [Math.cos(a) * headR * 0.5, hy + headR * 0.85, Math.sin(a) * headR * 0.5 - 0.03], r: [Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6], b: 'hat' }); }
    if (hs === 'short') hd.add(SPH(headR * 0.5, 10, 6), hc, { p: [headR * 0.15, hy + headR * 0.78, headR * 0.35], s: [1.3, 0.45, 0.8], r: [0.3, 0, -0.2] }); // fringe tuft
    if (hs === 'long' || hs === 'braid') hd.add(CAP(headR * 0.85, headR * 1.0, 4, 12), hc, { p: [0, hy - headR * 0.45, -headR * 0.45], s: [1.15, 1, 0.55], b: 'hairB' });
    if (hs === 'braid') for (let i = 0; i < 4; i++) hd.add(SPH(headR * 0.18, 8, 6), hc, { p: [headR * 0.55, hy - headR * (0.4 + i * 0.32), -headR * 0.2 + i * 0.03], b: 'hairB' });
    if (hs === 'bun') hd.add(SPH(headR * 0.38, 10, 8), hc, { p: [0, hy + headR * 0.9, -headR * 0.35], b: 'hairB' });
    if (L.beard) { hd.add(SPH(headR * 0.78, 14, 10, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58), L.beard, { p: [0, hy - headR * 0.12, headR * 0.14], s: [1.08, 1.3, 1], b: 'beard' }); }
    if (L.mustache || L.beard) for (const sd of [-1, 1]) hd.add(CAP(headR * 0.08, headR * 0.3, 3, 6), L.beard || hc, { p: [sd * headR * 0.17, hy - headR * 0.27, headR * 0.95], r: [0, 0, sd * 1.2], b: 'beard' });
    // hats (on the wobbly hat bone)
    const H = { b: 'hat' };
    if (hat === 'tricorn' || hat === 'captain') {
      const hcol = hat === 'captain' ? 0x1e2a44 : 0x2a1a10;
      hd.add(CYL(headR * 0.8, headR * 0.95, headR * 0.62, 16), hcol, { p: [0, top + headR * 0.18, 0], ...H, shade: (x, y) => 0.9 + clamp((y - top) / headR, 0, 0.5) * 0.4 });
      // three-cornered brim: a flared triangular band (one corner points forward), lined inside, with a gold edge
      hd.add(CYL(headR * 1.62, headR * 1.02, headR * 0.42, 3, true), hcol, { p: [0, top + headR * 0.1, 0], ...H, shade: (x, y) => 0.82 + clamp((y - top) / headR + 0.1, 0, 0.4) * 0.6 });
      hd.add(flipGeo(CYL(headR * 1.58, headR * 0.99, headR * 0.4, 3, true)), shade(hcol, 0.75), { p: [0, top + headR * 0.1, 0], ...H });
      hd.add(new THREE.TorusGeometry(headR * 1.62, 0.014, 4, 3), 0xe0b040, { p: [0, top + headR * 0.31, 0], r: [Math.PI / 2, 0, Math.PI / 2], ...H });
      if (hat === 'captain') { hd.add(SPH(headR * 0.14, 8, 6), 0xffffff, { p: [0, top + headR * 0.25, headR * 0.98], ...H }); hd.add(new THREE.ConeGeometry(headR * 0.12, headR * 0.7, 5), 0xd1442f, { p: [headR * 0.5, top + headR * 0.6, -headR * 0.3], r: [-0.6, 0, -0.5], ...H }); }
      else hd.add(SPH(headR * 0.14, 8, 6), 0xffffff, { p: [0, top + headR * 0.2, headR * 0.98], ...H });
    } else if (hat === 'bandana') {
      const bc = L.bandana || 0xd1442f;
      hd.add(SPH(headR * 1.08, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), bc, { p: [0, hy + headR * 0.05, -headR * 0.02], r: [-0.18, 0, 0], shade: (x, y, z) => (Math.floor((x + z + 1) * 14) % 3 === 0 ? 1.35 : 1) });
      hd.add(SPH(headR * 0.16, 8, 6), bc, { p: [0, hy + headR * 0.25, -headR * 1.0] });
      for (const sd of [-1, 1]) hd.add(new THREE.ConeGeometry(headR * 0.13, headR * 0.6, 4), bc, { p: [sd * headR * 0.12, hy, -headR * 1.08], r: [0.3, 0, sd * 0.4], b: 'hairB' });
    } else if (hat === 'straw') {
      hd.add(CYL(headR * 1.9, headR * 1.9, 0.03, 20), 0xe8c872, { p: [0, top - headR * 0.08, 0], shade: (x, y, z) => (Math.floor(Math.hypot(x, z) * 60) % 2 ? 0.9 : 1.05), ...H });
      hd.add(CYL(headR * 0.75, headR * 0.9, headR * 0.45, 14), 0xe8c872, { p: [0, top + headR * 0.15, 0], ...H });
      hd.add(CYL(headR * 0.91, headR * 0.91, 0.05, 14), 0xd1442f, { p: [0, top + 0.0, 0], ...H });
    } else if (hat === 'turban') {
      for (let i = 0; i < 3; i++) hd.add(new THREE.TorusGeometry(headR * (0.82 - i * 0.16), headR * 0.22, 6, 14), i % 2 ? 0xf6e7c1 : 0xe74c3c, { p: [0, top - headR * 0.05 + i * headR * 0.22, 0], r: [Math.PI / 2, 0, 0], ...H });
      hd.add(SPH(headR * 0.12, 8, 6), 0x2fbf71, { p: [0, top + headR * 0.15, headR * 0.92], ...H });
    } else if (hat === 'beret') {
      hd.add(SPH(headR * 1.1, 14, 8), 0xc0392b, { p: [headR * 0.1, top - headR * 0.05, 0], s: [1, 0.32, 1], ...H });
    } else if (hat === 'beanie') {
      hd.add(SPH(headR * 1.08, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.48), L.beanie || 0xd4442e, { p: [0, hy + headR * 0.04, -headR * 0.02], r: [-0.15, 0, 0], shade: (x, y) => (Math.floor(y * 40) % 2 ? 0.88 : 1) });
      hd.add(SPH(headR * 0.25, 8, 6), 0xffffff, { p: [0, top + headR * 0.25, 0], ...H });
    } else if (hat === 'flower') {
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; hd.add(SPH(headR * 0.12, 6, 5), 0xff6fae, { p: [headR * 0.75 + Math.cos(a) * headR * 0.13, top - headR * 0.1 + Math.sin(a) * headR * 0.13, headR * 0.35] }); }
      hd.add(SPH(headR * 0.08, 6, 5), 0xffe14d, { p: [headR * 0.75, top - headR * 0.1, headR * 0.4] });
    }
    skin(hd, head);
    // animated face parts: brows, mouth (bones); faceParts kept as an (empty) group for API compatibility
    this.faceParts = new THREE.Group(); head.add(this.faceParts);
    const browC = L.beard || (L.hairStyle === 'bald' ? 0x3a2a1a : hc);
    for (const sd of [-1, 1]) { const nm = sd > 0 ? 'L' : 'R'; const b = J('brow' + nm, head, sd * eyeX, eyeY + headR * 0.3, eyeZ + headR * 0.1); const bs = new Seg(); bs.add(CAP(headR * 0.05, headR * 0.28, 2, 6), browC, { r: [0, 0, Math.PI / 2 + sd * 0.12] }); skin(bs, b); }
    this.brows = this.browL;
    const mouth = J('mouth', head, 0, hy - headR * 0.38, headR * 0.86);
    const ms = new Seg(); ms.add(SPH(headR * 0.2, 14, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), 0x5a1414, { s: [1.1, 0.9, 0.5] }); ms.add(SPH(headR * 0.1, 8, 6), 0xe86a6a, { p: [0, -headR * 0.1, 0.01], s: [1.2, 0.6, 0.5] });
    ms.add(new THREE.BoxGeometry(headR * 0.3, headR * 0.05, 0.01), 0xffffff, { p: [0, -0.005, headR * 0.06] });
    skin(ms, mouth); this.lids = null;
    // arms
    const shY = torsoLen * 0.86; const upper = armLen * 0.48, lower = armLen * 0.46;
    for (const sd of [1, -1]) {
      const nm = sd > 0 ? 'L' : 'R';
      const sh = J('sh' + nm, spine, sd * (bodyW + 0.05), shY, 0);
      const ua = new Seg(); ua.add(CAP(0.065 * (fat ? 1.2 : 1), upper * 0.7, 3, 8), L.coat || L.shirt, { p: [0, -upper * 0.45, 0] });
      if (L.coat) ua.add(SPH(0.09, 8, 6), L.coat, { p: [0, -0.02, 0] });
      skin(ua, sh);
      const el = J('el' + nm, sh, 0, -upper, 0);
      const fa = new Seg(); fa.add(CAP(0.055, lower * 0.65, 3, 8), L.coat ? L.coat : L.skin, { p: [0, -lower * 0.42, 0] });
      if (L.coat) fa.add(CYL(0.075, 0.075, 0.07, 8), shade(L.coat, 0.75), { p: [0, -lower * 0.72, 0] });
      fa.add(SPH(0.075, 10, 8), L.skin, { p: [0, -lower * 0.95, 0.01], s: [0.9, 1, 1] }); // hand
      fa.add(CAP(0.025, 0.05, 2, 5), L.skin, { p: [sd * 0.05, -lower * 0.92, 0.04], r: [0, 0, -sd * 0.6] }); // thumb
      skin(fa, el);
      J('hand' + nm, el, 0, -lower * 0.98, 0.02);
    }
    // legs
    const thigh = legLen * 0.5, shin = legLen * 0.48;
    for (const sd of [1, -1]) {
      const nm = sd > 0 ? 'L' : 'R';
      const hp = J('hip' + nm, hips, sd * bodyW * 0.48, 0, 0);
      const th = new Seg(); th.add(CAP(0.085 * (fat ? 1.25 : 1), thigh * 0.6, 3, 8), L.pants, { p: [0, -thigh * 0.45, 0] });
      skin(th, hp);
      const kn = J('knee' + nm, hp, 0, -thigh, 0);
      const sg = new Seg(); sg.add(CAP(0.07, shin * 0.5, 3, 8), L.pants, { p: [0, -shin * 0.3, 0] });
      const boot = L.boots ?? 0x3a2414;
      sg.add(CYL(0.09, 0.08, shin * 0.5, 10), boot, { p: [0, -shin * 0.68, 0] });
      sg.add(CYL(0.1, 0.1, 0.06, 10), shade(boot, 0.8), { p: [0, -shin * 0.45, 0] }); // cuff
      sg.add(CAP(0.085, 0.12, 3, 8), boot, { p: [0, -shin * 0.96, 0.06], r: [Math.PI / 2, 0, 0] }); // foot
      sg.add(new THREE.BoxGeometry(0.17, 0.035, 0.28), 0x1e140c, { p: [0, -shin - 0.04, 0.06] });
      skin(sg, kn);
    }
    // ---- merge everything into one skinned mesh
    root.updateMatrixWorld(true);
    const list = [];
    for (const { g, joint } of pieces) {
      const bone = g.userData.bone ? this[g.userData.bone] : joint; const bi = bones.indexOf(bone);
      g.applyMatrix4(joint.matrixWorld);
      const n = g.attributes.position.count; const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      list.push(g);
    }
    const merged = mergeGeometries(list, false); for (const g of list) g.dispose();
    merged.computeBoundingBox(); const bb = merged.boundingBox;
    const mesh = new THREE.SkinnedMesh(merged, charSkinMaterial()); mesh.name = 'body'; mesh.castShadow = true; mesh.receiveShadow = false;
    root.add(mesh); mesh.bind(new THREE.Skeleton(bones));
    // generous bind-pose bounds (poses stay inside; skips the per-vertex skinned bounds computation)
    mesh.boundingBox = bb.clone();
    mesh.boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); mesh.boundingSphere.radius += 0.4;
    this.body = mesh;
    for (const [k] of FLEX) this.flexBones.push(this[k]);
    this.footY = 0;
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
  // short-lived facial expression: 'happy' | 'surprised' | 'sad' | 'determined' | 'sleepy' | null
  setExpression(name, dur = 2) { this.expression = name; this.exprT = dur; }

  // ---------- animation ----------
  play(name, reset = false) { if (this.anim !== name || reset) { this.anim = name; this.animT = 0; } }

  resetPose(T) { T.hipsY = 0; T.hipsX = 0; T.hipsZ = 0; T.hipsYaw = 0; T.spineX = 0.02; T.spineY = 0; T.spineZ = 0; T.neckX = 0; T.neckY = 0; T.neckZ = 0; T.shLX = 0.05; T.shLZ = 0.12; T.shRX = 0.05; T.shRZ = 0.12; T.elLX = -0.15; T.elRX = -0.15; T.hipLX = 0; T.hipLZ = 0; T.hipRX = 0; T.hipRZ = 0; T.kneeLX = 0.05; T.kneeRX = 0.05; T.rootX = 0; T.rootY = 0; }

  // landing impact 0..1: a quick squash (knees give, hips dip, arms drop) that springs back
  land(k) { if (k > this.landK * 0.6 || this.landT > 0.25) { this.landK = clamp(k, 0, 1); this.landT = 0; } }
  // pulling up from a sprint (0..1): lean back over a braced front leg for a moment
  brake(k) { this.brakeK = clamp(k, 0, 1); this.brakeT = 0; }

  update(dt, moveSpeed = 0) {
    this.t += dt; this.animT += dt; const t = this.t, a = this.animT; const T = this._T; const s = clamp(moveSpeed, 0, 12);
    const anim = this.anim; const face = this._face || (this._face = { smile: 0.4, mouth: 0, brow: 0, blink: 0 }); face.smile = 0.4; face.mouth = 0; face.brow = 0; face.blink = 0;
    const near = !this.lod;
    // yaw rate: leaning into turns and the little steps of a turn on the spot
    const yawNow = this.group.rotation.y; let turn = 0;
    if (this._yaw !== null && dt > 0) turn = clamp(wrapAngle(yawNow - this._yaw) / dt, -6, 6);
    this._yaw = yawNow;
    // out of breath after a sprint: deeper, quicker breathing for a while
    this.puff = clamp((this.puff || 0) + (anim === 'run' ? dt * 0.12 : -dt * 0.07), 0, 1);
    this.resetPose(T);
    switch (anim) {
      case 'idle': {
        // breathing + slow weight shift from one leg to the other
        this.shiftT -= dt; if (this.shiftT < 0) { this.shiftT = 3.5 + Math.random() * 5; this.shift = -this.shift; }
        this.shiftK += (this.shift - this.shiftK) * Math.min(1, dt * 1.6); const w = this.shiftK; const pf = this.puff;
        const br = Math.sin(t * (1.7 + pf * 1.8)) * (1 + pf * 1.6);
        T.spineX = 0.03 + br * 0.018 + pf * 0.12; T.shLZ = 0.12 + br * 0.025; T.shRZ = T.shLZ; T.shLX = 0.05 + br * 0.02; T.shRX = T.shLX;
        T.hipsZ = w * 0.045; T.spineZ = -w * 0.06; T.hipLZ = -w * 0.045; T.hipRZ = w * 0.045; T.kneeLX = 0.05 + Math.max(0, -w) * 0.18 + pf * 0.12; T.kneeRX = 0.05 + Math.max(0, w) * 0.18 + pf * 0.12;
        T.hipsY = br * 0.006 - Math.abs(w) * 0.012 - pf * 0.02; T.hipLX = -pf * 0.06; T.hipRX = -pf * 0.06;
        T.neckY = Math.sin(t * 0.37) * 0.35 * Math.max(0, Math.sin(t * 0.21)); T.neckX = Math.sin(t * 0.5) * 0.05 - pf * 0.08; T.neckZ = w * 0.04;
        if (pf > 0.05) face.mouth = pf * (0.25 + 0.2 * Math.max(0, br));
        if (near && a > 2.5) this.fidget(T, face, dt, t); else if (this.fidK > 0) { this.fidK = 0; this.fidT = 3 + Math.random() * 6; }
        break;
      }
      case 'walk': case 'run': case 'push': {
        // one locomotion cycle; walk and run parameters blend by `gait` so a change of pace never pops
        const push = anim === 'push';
        this.gait += ((anim === 'run' ? 1 : 0) - this.gait) * Math.min(1, dt * 5); const rk = push ? 0 : this.gait;
        this.phase += dt * lerp(3.2 + s * 1.9, 3.6 + s * 1.05, rk) * (push ? 0.6 : 1);
        const p = this.phase; const amp = push ? 0.45 : lerp(0.62, 0.98, rk); const sp = Math.sin(p), cp = Math.cos(p);
        T.hipLX = -sp * amp; T.hipRX = sp * amp;
        // knees fold on the forward swing and stay soft at heel strike
        const kf = lerp(0.95, 1.75, rk); T.kneeLX = Math.max(0, Math.sin(p + 1.4)) * kf + 0.1 + rk * 0.08; T.kneeRX = Math.max(0, Math.sin(p + 1.4 + Math.PI)) * kf + 0.1 + rk * 0.08;
        // walking: highest when the legs pass (vaulting over the stance leg); running: lowest at mid-stance, highest in flight
        const c2 = Math.cos(2 * p) * 0.5 + 0.5; T.hipsY = lerp(c2 * 0.04 - 0.025, (1 - c2) * 0.085 - 0.07, rk);
        T.hipsYaw = sp * lerp(0.12, 0.16, rk); T.hipsZ = -cp * lerp(0.045, 0.03, rk);
        T.spineX = push ? 0.45 : lerp(0.07 + s * 0.012, 0.26 + s * 0.012, rk); T.spineY = -sp * lerp(0.16, 0.26, rk); T.spineZ = cp * 0.03;
        if (push) { T.shLX = -1.45; T.shRX = -1.45; T.elLX = -0.25; T.elRX = -0.25; T.shLZ = 0.15; T.shRZ = 0.15; }
        else {
          T.shLX = sp * amp * 0.95; T.shRX = -sp * amp * 0.95;
          // elbows bend more as the arm swings forward
          T.elLX = lerp(-0.3, -1.4, rk) - Math.max(0, -sp) * lerp(0.4, 0.25, rk); T.elRX = lerp(-0.3, -1.4, rk) - Math.max(0, sp) * lerp(0.4, 0.25, rk);
          T.shLZ = 0.1 + rk * 0.08; T.shRZ = T.shLZ;
        }
        // head stays steady: counter the torso twist and bounce
        T.neckY = -T.spineY * 0.75 - T.hipsYaw * 0.5; T.neckX = lerp(-0.05, -0.22, rk) + Math.cos(2 * p) * 0.02; face.smile = lerp(0.45, 0.7, rk); face.mouth = rk * 0.25 + this.puff * 0.15;
        break;
      }
      case 'climb': {
        const p = t * 5;
        T.shLX = -2.5 + Math.sin(p) * 0.45; T.shRX = -2.5 - Math.sin(p) * 0.45; T.elLX = -0.6 - Math.cos(p) * 0.3; T.elRX = -0.6 + Math.cos(p) * 0.3; T.shLZ = 0.25; T.shRZ = 0.25;
        T.hipLX = -0.9 + Math.sin(p) * 0.5; T.hipRX = -0.9 - Math.sin(p) * 0.5; T.kneeLX = 1.3 - Math.sin(p) * 0.4; T.kneeRX = 1.3 + Math.sin(p) * 0.4; T.spineX = -0.1; T.neckX = -0.35;
        face.brow = 0.6; break;
      }
      case 'jump': { this.jumpPose(T, face, a, s); break; }
      case 'fall': {
        T.hipLX = -0.4; T.hipRX = 0.1; T.kneeLX = 0.6; T.kneeRX = 0.3; T.shLZ = 1.3 + Math.sin(t * 14) * 0.2; T.shRZ = 1.3 + Math.cos(t * 14) * 0.2; T.shLX = -0.3; T.shRX = -0.3; face.mouth = 0.8; face.brow = 0.8; break;
      }
      case 'swim': {
        // crawl: the body rolls toward the pulling arm, the head turns with the roll to breathe, a 6-beat flutter kick
        this.swimP += dt * (3.1 + s * 0.35); const p = this.swimP; const sp = Math.sin(p); T.rootX = 1.22; T.rootY = Math.sin(p - 0.5) * 0.42;
        T.shLX = -Math.PI + sp * 2.2; T.shRX = -Math.PI - sp * 2.2; T.shLZ = 0.35 + Math.max(0, Math.cos(p)) * 0.3; T.shRZ = 0.35 + Math.max(0, -Math.cos(p)) * 0.3;
        T.elLX = -0.25 - Math.max(0, Math.cos(p)) * 0.7; T.elRX = -0.25 - Math.max(0, -Math.cos(p)) * 0.7;
        T.hipLX = Math.sin(p * 3) * 0.3 - 0.05; T.hipRX = -Math.sin(p * 3) * 0.3 - 0.05; T.kneeLX = 0.18 + Math.max(0, Math.sin(p * 3 + 1)) * 0.35; T.kneeRX = 0.18 + Math.max(0, -Math.sin(p * 3 + 1)) * 0.35;
        T.neckX = -0.85; T.neckY = Math.sin(p - 0.5) * 0.45 * (0.4 + 0.6 * Math.max(0, Math.sin(p * 0.5))); T.spineY = sp * 0.14; face.mouth = 0.2 + Math.max(0, Math.sin(p - 0.5)) * 0.4; break;
      }
      case 'tread': {
        // treading water: hands scull in small circles, legs egg-beat, the head bobs just above the surface
        const p = t * 2.4; T.hipsY = Math.sin(p * 2) * 0.02; T.rootX = 0.12;
        T.shLZ = 0.9 + Math.sin(p) * 0.3; T.shRZ = 0.9 + Math.sin(p + 0.6) * 0.3; T.shLX = -0.45 + Math.cos(p) * 0.25; T.shRX = -0.45 + Math.cos(p + 0.6) * 0.25; T.elLX = -0.35 - Math.sin(p) * 0.15; T.elRX = -0.35 - Math.sin(p + 0.6) * 0.15;
        T.hipLX = -0.45 + Math.sin(p) * 0.35; T.hipRX = -0.45 - Math.sin(p) * 0.35; T.hipLZ = 0.18 + Math.cos(p) * 0.1; T.hipRZ = 0.18 - Math.cos(p) * 0.1; T.kneeLX = 0.7 + Math.cos(p) * 0.35; T.kneeRX = 0.7 - Math.cos(p) * 0.35;
        T.neckX = -0.1 + Math.sin(p * 2) * 0.04; T.neckY = Math.sin(t * 0.45) * 0.4; face.smile = 0.6; break;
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
        T.shRZ = 2.5; T.elRX = -0.6 + Math.sin(t * 10) * 0.4; T.shRX = -0.2; T.neckY = 0.1; T.spineZ = -0.05; T.neckZ = Math.sin(t * 3) * 0.08; face.smile = 0.9; face.mouth = 0.3; break;
      }
      case 'talk': {
        T.shRX = -0.5 + Math.sin(t * 2.3) * 0.25; T.elRX = -1.0 + Math.sin(t * 3.1) * 0.3; T.shLX = -0.2 + Math.sin(t * 1.7) * 0.15; T.elLX = -0.6; T.shLZ = 0.25; T.shRZ = 0.3 + Math.sin(t * 1.9) * 0.2;
        T.neckZ = Math.sin(t * 1.3) * 0.08; T.neckX = Math.sin(t * 2.1) * 0.06 + Math.max(0, Math.sin(t * 4.3)) * 0.05; T.spineX = 0.04 + Math.sin(t * 1.5) * 0.02; face.mouth = 0.15 + Math.abs(Math.sin(t * 13)) * 0.5; face.smile = 0.6; face.brow = Math.max(0, Math.sin(t * 1.1)) * 0.6;
        if (near) this.gesture(T, face, dt); break;
      }
      case 'laugh': { T.spineX = -0.15 + Math.sin(t * 18) * 0.04; T.neckX = -0.45; T.shLZ = 0.5; T.shRZ = 0.5; T.elLX = -1.6; T.elRX = -1.6; T.shLX = -0.6; T.shRX = -0.6; T.hipsY = Math.abs(Math.sin(t * 9)) * 0.015; face.mouth = 0.6 + Math.sin(t * 18) * 0.3; face.smile = 1; face.brow = -0.4; break; }
      case 'sword': {
        const p = clamp(a / 0.45, 0, 1); const sw = p < 0.35 ? p / 0.35 : 1 - (p - 0.35) / 0.65 * 0.2;
        T.shRX = lerp(-2.6, -0.8, p < 0.35 ? 0 : clamp((p - 0.35) / 0.25, 0, 1)); T.shRZ = lerp(0.9, -0.2, clamp((p - 0.3) / 0.3, 0, 1)); T.elRX = -0.4;
        T.spineY = lerp(0.6, -0.5, clamp((p - 0.3) / 0.3, 0, 1)); T.shLZ = 0.6; T.shLX = -0.4; T.hipLX = -0.5; T.kneeLX = 0.5; T.hipRX = 0.3; T.spineX = 0.15;
        face.brow = 0.9; face.mouth = 0.4 * sw; break;
      }
      case 'hit': { T.spineX = -0.4; T.neckX = -0.5; T.shLZ = 1.6; T.shRZ = 1.6; T.elLX = -0.5; T.elRX = -0.5; T.hipLX = -0.3; T.kneeLX = 0.5; face.mouth = 0.9; face.brow = 1; break; }
      case 'fish': {
        const cast = a < 0.9; const p = clamp(a / 0.9, 0, 1);
        T.shRX = cast ? lerp(-2.8, -1.0, p) : -1.0 + Math.sin(t * 2) * 0.05; T.elRX = -0.5; T.shLX = -1.0; T.elLX = -0.9; T.shLZ = -0.1; T.shRZ = 0.05; T.spineX = 0.05 + Math.sin(t * 1.6) * 0.012; face.smile = 0.5; break;
      }
      case 'reel': { T.shRX = -1.2; T.elRX = -0.8 + Math.sin(t * 16) * 0.3; T.shLX = -1.1; T.elLX = -0.6; T.spineX = -0.1; T.neckX = 0.1; face.brow = 0.8; face.mouth = 0.3; break; }
      case 'steer': { T.shLX = -1.25; T.shRX = -1.25; T.elLX = -0.45; T.elRX = -0.45; T.shLZ = 0.1 + this.steerAmt * 0.25; T.shRZ = 0.1 - this.steerAmt * 0.25; T.spineY = this.steerAmt * 0.15; T.spineZ = -this.steerAmt * 0.06; T.neckY = Math.sin(t * 0.4) * 0.2; T.spineX = 0.03 + Math.sin(t * 1.7) * 0.015; face.smile = 0.6; break; }
      case 'rope': { const p = t * 2.8; T.shLX = -2.2 + Math.sin(p) * 0.6; T.shRX = -2.2 - Math.sin(p) * 0.6; T.elLX = -0.5; T.elRX = -0.5; T.spineX = -0.15 + Math.sin(p) * 0.1; T.hipLX = -0.3; T.kneeLX = 0.4; face.brow = 0.6; break; }
      case 'mop': { const p = t * 2.5; T.spineX = 0.35; T.spineY = Math.sin(p) * 0.35; T.shRX = -0.8; T.shLX = -1.0; T.elRX = -0.6; T.elLX = -0.8; T.shRZ = Math.sin(p) * 0.3; T.hipsYaw = -Math.sin(p) * 0.1; face.smile = 0.7; break; }
      case 'cannon': { const p = (t * 0.8) % 1; T.spineX = 0.4 + Math.sin(p * 6.28) * 0.15; T.shLX = -1.4 + Math.sin(p * 6.28) * 0.4; T.shRX = -1.4 + Math.sin(p * 6.28) * 0.4; T.elLX = -0.3; T.elRX = -0.3; T.hipLX = -0.5; T.kneeLX = 0.7; T.hipsY = -0.05; break; }
      case 'spyglass': { T.shLX = -1.5; T.shLZ = -0.5; T.elLX = -1.9; T.neckY = Math.sin(t * 0.5) * 0.6; T.shRZ = 0.2; face.brow = 0.3; break; }
      case 'shop': { T.shRX = -0.6 + Math.sin(t * 1.2) * 0.3; T.elRX = -1.1; T.shLX = -0.5; T.elLX = -1.2; T.neckY = Math.sin(t * 0.4) * 0.5; T.spineX = 0.04 + Math.sin(t * 1.7) * 0.015; face.smile = 0.8; face.mouth = Math.max(0, Math.sin(t * 0.9)) * 0.3; break; }
      case 'knocked': { T.rootX = -1.2; T.shLZ = 2; T.shRZ = 2; T.hipLX = -0.8; T.hipRX = -0.2; face.mouth = 1; face.brow = 1; break; }
      case 'sleep': { T.hipsY = -this.dims.legLen * 0.5; T.hipLX = -1.5; T.hipRX = -1.5; T.kneeLX = 1.5; T.kneeRX = 1.5; T.neckX = 0.5; T.spineX = 0.3 + Math.sin(t * 1.2) * 0.02; face.blink = 1; break; }
      default: { const f = POSES[anim]; if (f) { const r = f(T, t, a, face, this, dt, s); if (r && r !== face) Object.assign(face, r); } }
    }
    if (anim !== 'walk' && anim !== 'run') this.gait *= Math.max(0, 1 - dt * 4);
    // a turn on the spot: little alternating steps, the upper body and head lead into the turn
    const tw = STEP_ANIMS.has(anim) && s < 0.4 ? clamp((Math.abs(turn) - 0.6) * 0.9, 0, 1) : 0;
    this.turnK += (tw - this.turnK) * Math.min(1, dt * 8);
    if (this.turnK > 0.01) {
      const k = this.turnK; this.turnPh += dt * 10; const sl = Math.max(0, Math.sin(this.turnPh)), sr = Math.max(0, -Math.sin(this.turnPh)); const tc = clamp(turn, -3, 3);
      T.hipLX -= sl * 0.32 * k; T.kneeLX += sl * 0.65 * k; T.hipRX -= sr * 0.32 * k; T.kneeRX += sr * 0.65 * k; T.hipsY -= 0.012 * k;
      T.hipsYaw -= tc * 0.05 * k; T.spineY += tc * 0.06 * k; T.neckY += tc * 0.08 * k;
    }
    // head turns: townsfolk toward the hero standing nearby; the hero toward its own lookAt point (people,
    // things to use, where the camera looks); eyes lead the head
    let look = 0; if (!near) this.lookAt = null;
    if (near) {
      let f = null; const own = this.lookAt; this.lookAt = null; // consumed: the owner sets it again before every update
      if (own) f = own; else if (Character.focus && Character.focusOwner !== this && LOOK_ANIMS.has(anim)) f = Character.focus;
      if (f) {
        const m = this.group.matrixWorld.elements; const r = own ? 12 : 7;
        const dx = f.x - m[12], dz = f.z - m[14]; const d2 = dx * dx + dz * dz;
        if (d2 < r * r && d2 > 0.04) {
          const yaw = Math.atan2(m[8], m[10]); const rel = wrapAngle(Math.atan2(dx, dz) - yaw); const d = Math.sqrt(d2);
          const lim = own ? (s > 0.5 ? 0.75 : 1.1) : 1.05;
          if (Math.abs(rel) < (own ? 1.75 : 2.0)) {
            look = own ? clamp((r - d) / 3, 0, 1) * (s > 4 ? 0.35 : s > 0.5 ? 0.7 : 1) * (this.lookAtW ?? 1) : clamp((7 - d) / 1.5, 0, 1);
            // people not turned toward the hero only glance at a passer-by now and then (no constant staring)
            if (!own && Math.abs(rel) > 0.6 && d > 2.5) look *= smoothstep(0.05, 0.5, Math.sin(t * 0.33 + (this._gph ?? (this._gph = Math.random() * 6.28))));
            this.lookYaw = clamp(rel, -lim, lim);
            const eyeY = m[13] + (this.dims.legLen + this.dims.torsoLen + 0.3) * (this.look.size || 1);
            this.lookPitch = clamp(-Math.atan2((f.y ?? m[13]) + (own ? 0 : 1.5) - eyeY, d) * 0.6, -0.35, 0.3);
          }
        }
      }
    }
    this.lookW += (look - this.lookW) * Math.min(1, dt * 3);
    if (this.lookW > 0.001) { const w = this.lookW; T.neckY = lerp(T.neckY, this.lookYaw - T.spineY, w); T.neckX = lerp(T.neckX, this.lookPitch, w * 0.8); if (this === Character.focusOwner) T.spineY += (this.lookYaw - T.spineY) * w * 0.2; }
    // blend toward target
    const k = 1 - Math.exp(-dt * (anim === 'sword' ? 30 : 13));
    for (const key in T) this.pose[key] = this.pose[key] === undefined ? T[key] : this.pose[key] + (T[key] - this.pose[key]) * k;
    const P = this.pose;
    // lean into turns while moving, and with the acceleration (forward when setting off, back when braking); pivots at the feet
    const leanT = (anim === 'walk' || anim === 'run') ? clamp(-turn * s * 0.024, -0.24, 0.24) : 0;
    this.lean += (leanT - this.lean) * Math.min(1, dt * 6);
    let leanFT = 0; // (hero only: the crowd walks at a steady pace)
    if (this === Character.focusOwner && this._prev && (anim === 'walk' || anim === 'run' || anim === 'idle')) { const m = this.group.matrixWorld.elements; const yaw = Math.atan2(m[8], m[10]); leanFT = clamp((this._acc.x * Math.sin(yaw) + this._acc.y * Math.cos(yaw)) * 0.012, -0.2, 0.15); }
    this.leanF += (leanFT - this.leanF) * Math.min(1, dt * 7);
    // landing squash (springs back) and take-off / fall stretch
    let sq = 0, st = 0;
    if (this.landK > 0) { this.landT += dt; const u = this.landT; sq = this.landK * (u < 0.05 ? u / 0.05 : Math.exp(-(u - 0.05) * 7)); if (u > 0.9) this.landK = 0; }
    if (anim === 'jump') st = a < 0.2 ? (1 - a / 0.2) * 0.07 : clamp(-this.vy * 0.004, 0, 0.035);
    const L = this.dims.legLen;
    let hipL = P.hipLX - sq * 0.55, kneeL = P.kneeLX + sq * 1.0, hipR = P.hipRX - sq * 0.55, kneeR = P.kneeRX + sq * 1.0, hipsY = P.hipsY - sq * L * 0.13;
    let hipsZ = P.hipsZ, spineX = P.spineX + sq * 0.32, spineZ = P.spineZ, hipLZ = P.hipLZ, hipRZ = P.hipRZ, rootX = P.rootX + this.leanF, shX = -sq * 0.3, shZ = sq * 0.3;
    if (this.brakeK > 0) {
      this.brakeT = (this.brakeT || 0) + dt; const u = this.brakeT; const bk = this.brakeK * (u < 0.07 ? u / 0.07 : Math.max(0, 1 - (u - 0.07) / 0.38)); if (u > 0.5) this.brakeK = 0;
      rootX -= bk * 0.2; spineX -= bk * 0.12; hipsY -= bk * L * 0.07; shX -= bk * 0.7; shZ += bk * 0.25;
      hipL = lerp(hipL, -0.6, bk); kneeL = lerp(kneeL, 0.12, bk); hipR = lerp(hipR, 0.3, bk); kneeR = lerp(kneeR, 0.75, bk);
    }
    // feet on uneven ground (hero): drop the hips to the lower foot, fold the other leg (2-bone IK)
    const ik = this.ik;
    if (ik && ik.on && ik.w > 0.01) {
      ik.on = false; // consumed: refreshed by the owner every frame
      const inv = 1 / (this.look.size || 1); const ol = clamp(ik.l * inv, -L * 0.4, L * 0.4), or = clamp(ik.r * inv, -L * 0.4, L * 0.4);
      const drop = Math.min(0, ol, or); hipsY += drop * ik.w;
      const A = L * 0.5, B = L * 0.5;
      for (let i = 0; i < 2; i++) {
        const need = ((i ? or : ol) - drop) * ik.w; if (need < 0.003) continue;
        const k0 = i ? kneeR : kneeL; const D0 = Math.sqrt(A * A + B * B + 2 * A * B * Math.cos(k0)); const D = Math.max(D0 - need, (A + B) * 0.35);
        const k1 = Math.acos(clamp((D * D - A * A - B * B) / (2 * A * B), -1, 1));
        const dh = Math.asin(clamp(B * Math.sin(k1) / D, -1, 1)) - Math.asin(clamp(B * Math.sin(k0) / D0, -1, 1));
        if (i) { kneeR = k1; hipR -= dh; } else { kneeL = k1; hipL -= dh; }
      }
    }
    // standing on a rolling deck: the pelvis and spine counter the tilt (lagging a little), the uphill knee gives
    const dk = this.deck; this.deck = null; // consumed: the ship / crew hand it over every frame
    if (dk) {
      const ry = this.group.rotation.y, cy = Math.cos(ry), sy = Math.sin(ry);
      const pc = dk.pitch * cy - dk.roll * sy, rc = dk.pitch * sy + dk.roll * cy;
      const kk = Math.min(1, dt * 4); this._dp = (this._dp || 0) + (pc - (this._dp || 0)) * kk; this._dr = (this._dr || 0) + (rc - (this._dr || 0)) * kk;
      const dr = this._dr, dp = this._dp;
      hipsZ -= dr * 0.55; hipLZ += dr * 0.55; hipRZ -= dr * 0.55; spineZ -= dr * 0.3; spineX -= dp * 0.7;
      kneeL += Math.max(0, dr) * 0.6; kneeR += Math.max(0, -dr) * 0.6; hipL -= Math.max(0, dr) * 0.3; hipR -= Math.max(0, -dr) * 0.3; hipsY -= Math.abs(dr) * L * 0.08;
    }
    this.hips.position.y = L + hipsY; this.hips.rotation.set(P.hipsX, P.hipsYaw, hipsZ);
    this.scaleGroup.rotation.set(rootX, P.rootY, this.lean);
    if (sq > 0.002 || st > 0.002 || this.squash) {
      const sc = this.look.size || 1; const y = 1 - sq * 0.08 + st, xz = 1 + sq * 0.05 - st * 0.5;
      this.squash = sq > 0.002 || st > 0.002 ? 1 : 0; if (this.squash) this.scaleGroup.scale.set(sc * xz, sc * y, sc * xz); else this.scaleGroup.scale.setScalar(sc);
    }
    this.spine.rotation.set(spineX, P.spineY, spineZ); this.neck.rotation.set(P.neckX - sq * 0.22, P.neckY, P.neckZ);
    this.shL.rotation.set(P.shLX + shX, 0, P.shLZ + shZ); this.shR.rotation.set(P.shRX + shX, 0, -P.shRZ - shZ);
    this.elL.rotation.x = P.elLX; this.elR.rotation.x = P.elRX;
    this.hipL.rotation.set(hipL, 0, hipLZ); this.hipR.rotation.set(hipR, 0, -hipRZ);
    this.kneeL.rotation.x = kneeL; this.kneeR.rotation.x = kneeR;
    if (!near) return;
    this._hyF = hipsY; // the final hip height (landing dips included) drives the hat / hair / coat-tail bounce
    this.updateFace(dt, face, anim, t);
    this.updateFlex(dt, s, anim);
  }

  // airborne: push-off stretch, then the lead knee tucks and the arms reach up while rising; at the top the legs
  // reach down and the arms open out for balance (vy is set by the owner; 0 = a generic hop)
  jumpPose(T, face, a, s) {
    const f = smoothstep(2, -3.5, this.vy); const run = clamp((s - 2.5) / 4, 0, 1);
    T.hipLX = lerp(-1.05, -0.4, f) - run * 0.45; T.kneeLX = lerp(1.45, 0.5, f) - run * 0.25;
    T.hipRX = lerp(0.12, -0.2, f) + run * 0.45; T.kneeRX = lerp(0.6, 0.3, f) + run * 0.5;
    T.shLX = lerp(-2.3, -0.75, f) + run * 0.6; T.shRX = lerp(-1.7, -0.55, f) - run * 0.4; T.shLZ = lerp(0.35, 1.05, f); T.shRZ = lerp(0.5, 1.15, f);
    T.elLX = -0.35; T.elRX = -0.5; T.spineX = lerp(-0.1, 0.14, f) + run * 0.12; T.neckX = lerp(-0.18, 0.08, f); T.hipsY = lerp(0.02, -0.01, f);
    if (a < 0.16) { const k = (1 - a / 0.16) * 0.75; T.hipLX = lerp(T.hipLX, 0.15, k); T.kneeLX = lerp(T.kneeLX, 0.08, k); T.hipRX = lerp(T.hipRX, 0.25, k); T.kneeRX = lerp(T.kneeRX, 0.1, k); T.spineX = lerp(T.spineX, -0.05, k); }
    face.mouth = lerp(0.6, 0.4, f); face.smile = 0.8; face.brow = 0.15 + f * 0.35;
  }

  // conversation beats on top of the talk pose: open palms, a point, hand on the chest, a shrug, stroking the chin
  gesture(T, face, dt) {
    if (this.fidK <= 0 || this.fid < 11) { this.fidT -= dt * 2.5; if (this.fidT > 0 && this.fidK <= 0) return; this.fid = 11 + Math.floor(Math.random() * 5); this.fidU = 0; this.fidD = 1.3 + Math.random() * 1.3; this.fidK = 1e-4; }
    this.fidU += dt / this.fidD; if (this.fidU >= 1) { this.fidK = 0; this.fidT = 1 + Math.random() * 3; return; }
    const u = this.fidU; const w = smoothstep(0, 0.25, u) * (1 - smoothstep(0.7, 1, u)); this.fidK = Math.max(1e-4, w);
    switch (this.fid) {
      case 11: T.shLX = lerp(T.shLX, -0.75, w); T.shRX = lerp(T.shRX, -0.75, w); T.shLZ = lerp(T.shLZ, 0.6, w); T.shRZ = lerp(T.shRZ, 0.6, w); T.elLX = lerp(T.elLX, -0.55, w); T.elRX = lerp(T.elRX, -0.55, w); T.spineX -= 0.04 * w; face.brow = Math.max(face.brow, 0.6 * w); break;
      case 12: T.shRX = lerp(T.shRX, -1.45, w); T.shRZ = lerp(T.shRZ, 0.15, w); T.elRX = lerp(T.elRX, -0.12, w); T.spineY -= 0.12 * w; T.neckX += 0.05 * w; break;
      case 13: T.shRX = lerp(T.shRX, -0.6, w); T.shRZ = lerp(T.shRZ, -0.3, w); T.elRX = lerp(T.elRX, -2.0, w); T.neckZ += 0.12 * w; T.spineX -= 0.05 * w; face.smile = Math.max(face.smile, 0.8 * w); break;
      case 14: { const k = Math.sin(u * Math.PI); T.shLZ += 0.35 * k; T.shRZ += 0.35 * k; T.shLX = lerp(T.shLX, -0.45, w); T.shRX = lerp(T.shRX, -0.45, w); T.elLX = lerp(T.elLX, -1.4, w); T.elRX = lerp(T.elRX, -1.4, w); T.neckZ += 0.18 * k; T.hipsY += 0.01 * k; face.brow = 0.5 * k; break; }
      case 15: T.shRX = lerp(T.shRX, -0.95, w); T.shRZ = lerp(T.shRZ, -0.28, w); T.elRX = lerp(T.elRX, -2.35, w); T.shLX = lerp(T.shLX, -0.5, w); T.elLX = lerp(T.elLX, -1.5, w); T.neckX -= 0.1 * w; face.brow = 0.4 * w; break;
    }
  }

  // idle fidgets (near characters, after a few seconds of standing): look around, stretch and yawn, scratch the
  // head, shade the eyes to look far, cross the arms, glance down at the boots. Added on top of the idle pose.
  fidget(T, face, dt, t) {
    if (this.fidK <= 0) { this.fidT -= dt; if (this.fidT > 0) return; this.fid = 1 + Math.floor(Math.random() * 6); this.fidU = 0; this.fidD = this.fid === 5 ? 4 + Math.random() * 3 : 2.4 + Math.random() * 1.4; this.fidK = 1e-4; }
    this.fidU += dt / this.fidD; if (this.fidU >= 1) { this.fidK = 0; this.fidT = 4 + Math.random() * 9; return; }
    const u = this.fidU; const w = smoothstep(0, 0.22, u) * (1 - smoothstep(0.78, 1, u)); this.fidK = Math.max(1e-4, w);
    switch (this.fid) {
      case 1: { // look around: left, then right
        const y = Math.sin(u * Math.PI * 2) * 0.95; T.neckY = lerp(T.neckY, y, w); T.spineY += y * 0.22 * w; T.neckX -= 0.06 * w; break; }
      case 2: { // stretch & yawn
        const k = w * w; T.shLZ = lerp(T.shLZ, 2.65, k); T.shRZ = lerp(T.shRZ, 2.65, k); T.shLX = lerp(T.shLX, -0.25, k); T.shRX = lerp(T.shRX, -0.25, k); T.elLX = lerp(T.elLX, -0.7, k); T.elRX = lerp(T.elRX, -0.7, k);
        T.spineX -= 0.2 * k; T.neckX -= 0.3 * k; T.hipsY += 0.012 * k; face.mouth = Math.max(face.mouth, 0.85 * k); face.blink = Math.max(face.blink, k * 0.85); face.brow = 0.5 * k; break; }
      case 3: { // scratch the head (right hand)
        T.shRX = lerp(T.shRX, -2.35, w); T.shRZ = lerp(T.shRZ, 0.75, w); T.elRX = lerp(T.elRX, -1.75 + Math.sin(t * 14) * 0.12 * w, w); T.neckZ += 0.16 * w; T.neckX += 0.06 * w; face.brow = 0.5 * w; face.smile = 0.3; break; }
      case 4: { // shade the eyes and look into the distance
        T.shRX = lerp(T.shRX, -2.05, w); T.shRZ = lerp(T.shRZ, 0.2, w); T.elRX = lerp(T.elRX, -1.95, w); const y = Math.sin(u * Math.PI * 1.5) * 0.4; T.neckY = lerp(T.neckY, y, w); T.neckX -= 0.12 * w; T.spineY += y * 0.15 * w; face.brow = -0.2; break; }
      case 5: { // arms crossed, weight on one leg
        T.shLX = lerp(T.shLX, -0.62, w); T.shRX = lerp(T.shRX, -0.62, w); T.shLZ = lerp(T.shLZ, -0.22, w); T.shRZ = lerp(T.shRZ, -0.12, w); T.elLX = lerp(T.elLX, -2.05, w); T.elRX = lerp(T.elRX, -1.85, w);
        T.hipsZ += 0.04 * w; T.kneeRX += 0.15 * w; T.spineX -= 0.04 * w; T.neckZ -= 0.08 * w; break; }
      case 6: { // glance down at the boots, nudge the ground with one foot
        T.neckX = lerp(T.neckX, 0.55, w); T.spineX += 0.08 * w; const k = Math.max(0, Math.sin(u * Math.PI * 6)) * w; T.hipRX -= 0.25 * k; T.kneeRX += 0.25 * k; face.smile = 0.3; break; }
    }
  }

  updateFace(dt, face, anim, t) {
    const F = this.face; const k = 1 - Math.exp(-dt * 12);
    if (this.exprT > 0) { this.exprT -= dt; if (this.exprT <= 0) this.expression = null; }
    const ex = EXPR[this.expression || ANIM_EXPR[anim] || 'neutral'] || EXPR.neutral; const custom = !!(this.expression || ANIM_EXPR[anim]);
    const smile = custom ? Math.max(ex.smile, face.smile * 0.5) : face.smile;
    const mouthBase = custom ? Math.max(ex.mouth * 0.6, face.mouth) : face.mouth;
    const talk = this.talking ? 0.12 + Math.abs(Math.sin(t * 14)) * 0.45 * (0.55 + 0.45 * Math.abs(Math.sin(t * 4.7))) : -1;
    F.smile += (smile - F.smile) * k; F.mouth += ((talk >= 0 ? talk : mouthBase) - F.mouth) * Math.min(1, k * 1.6);
    F.brow += ((custom ? ex.brow : face.brow) + (talk >= 0 ? Math.max(0, Math.sin(t * 2.3)) * 0.35 : 0) - F.brow) * k;
    F.tilt += (ex.tilt - F.tilt) * k; F.eye += (ex.eye - F.eye) * k; F.pupil += (ex.pupil - F.pupil) * k;
    this.nextBlink -= dt; if (this.nextBlink < 0) { F.blink = 1; this.nextBlink = 2 + Math.random() * 3.5; if (Math.random() < 0.15) this.nextBlink = 0.25; }
    F.blink = Math.max(face.blink || 0, F.blink - dt * 7);
    // eyes: tiny saccades, or toward the player while looking at them
    this.saccT -= dt; if (this.saccT < 0) { this.saccT = 0.6 + Math.random() * 2.2; this.sacc.x = (Math.random() - 0.5) * 2; this.sacc.y = (Math.random() - 0.5) * 1.2; }
    const lw = this.lookW; const lx = lerp(this.sacc.x * 0.5, clamp((this.lookYaw - this.neck.rotation.y) * 2.5, -1, 1), lw), ly = lerp(this.sacc.y * 0.4, clamp(this.lookPitch * -2, -1, 1), lw);
    F.lookX += (lx - F.lookX) * Math.min(1, dt * 14); F.lookY += (ly - F.lookY) * Math.min(1, dt * 14);
    const hR = this.dims.headR; const open = Math.max(0.06, F.eye * (1 - F.blink * 0.94));
    for (let i = 0; i < this.eyes.length; i++) {
      const e = this.eyes[i]; e.scale.set(1 + (F.eye - 1) * 0.25, open, 1);
      const pu = e.children[0]; if (pu) { pu.position.set(F.lookX * hR * 0.055, F.lookY * hR * 0.04, 0); pu.scale.setScalar(F.pupil); }
    }
    const bY = this.dims.headR * 0.95 + this.dims.headR * 0.12 + this.dims.headR * 0.3 + F.brow * 0.028 - (1 - Math.min(1, F.eye)) * 0.012;
    this.browL.position.y = bY; this.browR.position.y = bY; this.browL.rotation.z = -F.tilt * 0.35; this.browR.rotation.z = F.tilt * 0.35;
    this.mouth.scale.set(1.05 + F.smile * 0.35 - F.mouth * 0.25, 0.26 + F.mouth * 1.2 + F.smile * 0.3, 1);
  }

  // springs for hat / hair / beard / scarf / coat tails / skirt, driven by the body's acceleration, stride and wind
  updateFlex(dt, speed, anim) {
    if (dt <= 0) return;
    const m = this.group.matrixWorld.elements; _wp.set(m[12], m[13], m[14]);
    let ax = 0, az = 0;
    if (this._prev) {
      const vx = (_wp.x - this._prev.x) / dt, vz = (_wp.z - this._prev.z) / dt;
      if (Math.abs(vx) + Math.abs(vz) < 40) { ax = (vx - this._vel.x) / dt; az = (vz - this._vel.y) / dt; this._vel.set(vx, vz); } else this._vel.set(0, 0);
    } else this._prev = new THREE.Vector3();
    this._prev.copy(_wp);
    this._acc.x += (clamp(ax, -30, 30) - this._acc.x) * Math.min(1, dt * 10); this._acc.y += (clamp(az, -30, 30) - this._acc.y) * Math.min(1, dt * 10);
    const yaw = Math.atan2(m[8], m[10]); const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const aF = this._acc.x * fx + this._acc.y * fz, aS = this._acc.x * fz - this._acc.y * fx;
    const vF = this._vel.x * fx + this._vel.y * fz;
    // vertical bounce from the hips
    const hy = this._hyF ?? (this.pose.hipsY || 0); const bv = (hy - this._bobP) / dt; this._bobP = hy; const bounce = clamp((bv - this._bobV) / dt, -40, 40) * 0.004; this._bobV = bv;
    const wd = windUniform.value; const wF = (wd.x * fx + wd.z * fz), wS = (wd.x * fz - wd.z * fx); const gust = Math.sin(this.t * 7.3) * 0.5 + Math.sin(this.t * 11.1) * 0.3;
    const run = Math.min(1, Math.abs(vF) / 7); const stride = anim === 'walk' || anim === 'run' ? Math.sin(this.phase) : 0;
    const F = this.flex;
    for (let i = 0; i < FLEX.length; i++) {
      const b = this.flexBones[i]; const j = i * 4; let tx = 0, tz = 0;
      switch (i) {
        case 0: tx = aF * 0.006 + bounce * 0.5; tz = -aS * 0.006; break; // hat
        case 1: tx = vF * 0.06 + aF * 0.015 - bounce - wF * 0.05; tz = -aS * 0.012 + stride * 0.05 + wS * 0.05; break; // hair
        case 2: tx = -bounce * 1.2 + (this.talking ? Math.sin(this.t * 14) * 0.05 : 0); break; // beard
        case 3: tx = vF * 0.12 + aF * 0.02 - bounce * 2 + (0.2 + gust * 0.15) * Math.min(1, Math.hypot(wd.x, wd.z) * 0.6) * (1 - run * 0.5); tz = -aS * 0.02 + Math.sin(this.t * 9) * 0.06 * run; break; // scarf
        case 4: tx = vF * 0.045 + aF * 0.012 - bounce * 0.8 + run * 0.15; tz = stride * 0.06; break; // coat tails
        case 5: tx = vF * 0.02 + aF * 0.008; tz = stride * 0.08 - aS * 0.008; break; // skirt
      }
      tx = clamp(tx, -0.5, 0.8); tz = clamp(tz, -0.5, 0.5);
      const kk = FLEX[i][1], c = FLEX[i][2];
      F[j + 2] += ((tx - F[j]) * kk - F[j + 2] * c) * dt; F[j] += F[j + 2] * dt;
      F[j + 3] += ((tz - F[j + 1]) * kk - F[j + 3] * c) * dt; F[j + 1] += F[j + 3] * dt;
      b.rotation.set(clamp(F[j], -0.6, 0.9), 0, clamp(F[j + 1], -0.6, 0.6));
    }
  }
}
// The world point characters turn their heads toward (the hero on foot) and the character that never does.
Character.focus = null; Character.focusOwner = null;

function shade(c, k) { return C(c).multiplyScalar(k).getHex(); }
function stripeColors(geo, a, b, len, p, s) {
  const ng = geo.clone(); ng.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion(), new THREE.Vector3(...s)));
  const n = ng.attributes.position.count; const arr = new Float32Array(n * 3); const ca = C(a), cb = C(b);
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
