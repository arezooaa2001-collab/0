import { THREE, G, clamp, lerp, damp, smooth, PI } from './core.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M, paint } from './materials.js';
import { T } from './textures.js';

// ---------------- procedural humanoid ----------------
// Parts are modelled per bone, then merged into one skinned mesh per material (vertex coloured,
// each vertex bound fully to its bone) so a whole worker costs two draw calls.
const matMatte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.02 });
const matGloss = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.1 });

export const L1 = 0.43, L2 = 0.43, ANKLE = 0.08, HIPOFF = 0.06, PIVOT_Y = ANKLE + HIPOFF + L1 + L2; // 1.0

const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'uArmL', 'fArmL', 'handL', 'uArmR', 'fArmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const BI = {}; BONES.forEach((b, i) => (BI[b] = i));
const NB = BONES.length;

const gc = {};
const rbox = (w, h, d, r = 0.02, s = 2) => gc[`b${w}_${h}_${d}_${r}`] || (gc[`b${w}_${h}_${d}_${r}`] = new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)));
const caps = (r, l) => gc[`c${r}_${l}`] || (gc[`c${r}_${l}`] = new THREE.CapsuleGeometry(r, l, 4, 12));
const sph = (r, w = 16, h = 12) => gc[`s${r}_${w}`] || (gc[`s${r}_${w}`] = new THREE.SphereGeometry(r, w, h));
const cylg = (r0, r1, h, s = 12) => gc[`y${r0}_${r1}_${h}_${s}`] || (gc[`y${r0}_${r1}_${h}_${s}`] = new THREE.CylinderGeometry(r0, r1, h, s));
const helmetGeo = new THREE.SphereGeometry(0.138, 22, 12, 0, PI * 2, 0, PI / 2);

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

let COLLECT = null; // while a humanoid is built, parts gather here with their bone
class Parts {
  constructor() { this.m = []; this.g = []; }
  add(geo, hex, x, y, z, o = {}) {
    const g = geo.clone();
    _e.set(o.rx || 0, o.ry || 0, o.rz || 0); _q.setFromEuler(_e);
    _v.set(x, y, z); _s.set(o.sx || 1, o.sy || 1, o.sz || 1);
    _m.compose(_v, _q, _s); g.applyMatrix4(_m);
    _c.set(hex);
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    (o.gloss ? this.g : this.m).push(g);
  }
  build(bone) {
    if (COLLECT) { for (const g of this.m) COLLECT.m.push([g, bone]); for (const g of this.g) COLLECT.g.push([g, bone]); return; }
    const fix = (list) => (list.some((g) => !g.index) ? list.map((g) => (g.index ? g.toNonIndexed() : g)) : list);
    this.m = fix(this.m); this.g = fix(this.g);
    if (this.m.length) { const me = new THREE.Mesh(mergeGeometries(this.m), matMatte); me.castShadow = true; me.receiveShadow = true; bone.add(me); }
    if (this.g.length) { const me = new THREE.Mesh(mergeGeometries(this.g), matGloss); me.castShadow = true; bone.add(me); }
    this.m.forEach((g) => g.dispose()); this.g.forEach((g) => g.dispose());
  }
}

// hand tools shared by every worker
let toolGeos = null;
// a little street map on the phone screen
let phoneTex = null;
function phoneMapTexture() {
  if (phoneTex) return phoneTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#e9efe6'; x.fillRect(0, 0, 64, 128);
  x.fillStyle = '#ffffff'; x.fillRect(26, 0, 12, 128); x.fillRect(0, 54, 64, 10);
  x.fillStyle = '#c7d8b9'; x.fillRect(4, 8, 18, 40); x.fillRect(42, 70, 18, 50);
  x.strokeStyle = '#1a73e8'; x.lineWidth = 3; x.beginPath(); x.moveTo(32, 120); x.lineTo(32, 60); x.lineTo(58, 59); x.stroke();
  x.fillStyle = '#e8453c'; x.beginPath(); x.arc(32, 92, 5, 0, 7); x.fill();
  x.fillStyle = '#202124'; x.fillRect(0, 0, 64, 9);
  phoneTex = new THREE.CanvasTexture(c); phoneTex.colorSpace = THREE.SRGBColorSpace;
  return phoneTex;
}
function toolMeshes() {
  if (!toolGeos) {
    toolGeos = {
      wrench: (() => { const g = new THREE.Group();
        const h = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.26, 0.015), M.chrome); h.position.y = -0.1; g.add(h);
        const hd = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.014, 6, 12, PI * 1.5), M.chrome); hd.position.y = -0.25; hd.rotation.z = PI * 0.75; g.add(hd); return g; })(),
      hammer: (() => { const g = new THREE.Group();
        const h = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.32, 8), paint(0x8a5a2b, 0.7, 0)); h.position.y = -0.12; g.add(h);
        const hd = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.14), M.darkSteel); hd.position.set(0, -0.27, 0.02); g.add(hd); return g; })(),
      clip: (() => { const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.012), paint(0x7a4f2a, 0.8, 0)); g.add(b);
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.2, 0.004), M.white); p.position.set(0, -0.02, 0.008); g.add(p);
        g.position.set(0, -0.05, 0.08); g.rotation.x = -1.0; return g; })(),
      ext: (() => { const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.42, 12), paint(0xd21f1f, 0.35, 0.2)); b.position.y = -0.2; g.add(b);
        const n = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.03, 0.16, 8), M.black); n.position.set(0, 0.04, 0.05); n.rotation.x = 0.8; g.add(n); return g; })(),
      drill: (() => { const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.2), paint(0xffc21a, 0.4, 0.1)); b.position.set(0, -0.05, 0.08); g.add(b);
        const hnd = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.05), M.black); hnd.position.set(0, -0.12, 0.02); g.add(hnd);
        const bit = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.1, 6), M.chrome); bit.rotation.x = PI / 2; bit.position.set(0, -0.05, 0.22); g.add(bit); return g; })(),
      bottle: (() => { const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.7, roughness: 0.1 })); b.position.y = -0.08; g.add(b); return g; })(),
      rag: (() => { const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.1), new THREE.MeshStandardMaterial({ color: 0x3a8de0, roughness: 1 })); b.position.y = -0.06; g.add(b); return g; })(),
      phone: (() => { const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.012, 0.15), paint(0x1c1f24, 0.3, 0.4)); g.add(b);
        const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.135), new THREE.MeshBasicMaterial({ map: phoneMapTexture() })); sc.rotation.x = -PI / 2; sc.position.y = 0.0065; g.add(sc);
        g.position.set(0, -0.07, 0.05); g.rotation.set(-0.35, 0, 0); return g; })(),
      torch: (() => { const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.22, 8), M.darkSteel); b.rotation.x = PI / 2; b.position.set(0, -0.06, 0.08); g.add(b); return g; })(),
    };
  }
  return toolGeos;
}
export const ANIM_TOOL = { phone: 'phone', wrench: 'wrench', valve: null, hammer: 'hammer', panel: null, inspect: 'clip', spray: 'ext', drill: 'drill', sample: 'bottle', clean: 'rag', weld: 'torch', crouch: 'wrench', type: null };

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
export function carryItemMesh(kind) {
  let m;
  if (kind === 'cyl') { m = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.62, 14), paint(0x2f7fd0, 0.35, 0.3)); m.rotation.z = PI / 2; }
  else if (kind === 'barrel') { m = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 14), paint(0x1f5fa8, 0.4, 0.4)); }
  else if (kind === 'jerry') { m = new THREE.Mesh(boxGeo, paint(0xf2f2f2, 0.5, 0)); m.scale.set(0.3, 0.38, 0.16); }
  else if (kind === 'insul') { m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.42, 10), M.glassDark); }
  else if (kind === 'sheet') { m = new THREE.Mesh(boxGeo, M.cardboard); m.scale.set(0.62, 0.09, 0.5); }
  else if (kind === 'crate') { m = new THREE.Mesh(boxGeo, M.crateBlue); m.scale.set(0.44, 0.3, 0.36); }
  else if (kind === 'bag') {
    // paper shopping bag with groceries poking out
    m = new THREE.Mesh(boxGeo, paint(0xc9a26a, 0.85, 0)); m.scale.set(0.36, 0.4, 0.22);
    const top = new THREE.Mesh(boxGeo, paint(0x3aa655, 0.7, 0)); top.scale.set(0.5, 0.25, 0.6); top.position.set(-0.12, 0.55, 0.05); m.add(top);
    const loaf = new THREE.Mesh(boxGeo, paint(0xb5743a, 0.8, 0)); loaf.scale.set(0.35, 0.3, 0.5); loaf.position.set(0.2, 0.5, -0.1); m.add(loaf);
  }
  else if (kind === 'tools') { m = new THREE.Mesh(boxGeo, paint(0xd2261f, 0.4, 0.3)); m.scale.set(0.46, 0.22, 0.22); }
  else if (kind === 'scrap') {
    // a bundle of rusty scrap: bent bars and a plate
    m = new THREE.Mesh(boxGeo, paint(0x7a4a2a, 0.85, 0.5)); m.scale.set(0.5, 0.06, 0.34); m.rotation.z = 0.12;
    for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(boxGeo, paint(0x5c3b25, 0.8, 0.6)); r.scale.set(1.3, 0.9, 0.12); r.position.set(0.05, 0.9 + i * 0.6, -0.3 + i * 0.3); r.rotation.y = -0.3 + i * 0.35; m.add(r); }
  }
  else if (kind === 'plank') {
    m = new THREE.Mesh(boxGeo, M.wood); m.scale.set(0.24, 0.07, 1.1);
    for (let i = 1; i < 3; i++) { const q = new THREE.Mesh(boxGeo, M.wood); q.scale.set(1, 1, 1); q.position.set(0, i * 1.05, (i - 1) * 0.04); m.add(q); }
  }
  else if (kind === 'sack') { m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), paint(0xd8cdb2, 0.95, 0)); m.scale.set(0.42, 0.18, 0.3); }
  else if (kind === 'ingot') {
    m = new THREE.Mesh(boxGeo, paint(0x8a9198, 0.35, 0.85)); m.scale.set(0.44, 0.1, 0.16);
    const b2 = new THREE.Mesh(boxGeo, paint(0x8a9198, 0.35, 0.85)); b2.position.set(0, 1.0, 0); b2.scale.set(0.9, 1, 1); m.add(b2);
  }
  else if (kind === 'freight') {
    m = new THREE.Mesh(boxGeo, paint(0xa87a4a, 0.85, 0)); m.scale.set(0.5, 0.4, 0.42);
    for (const y of [-0.3, 0.3]) { const st = new THREE.Mesh(boxGeo, paint(0x5c3b25, 0.8, 0)); st.scale.set(1.02, 0.12, 1.02); st.position.y = y; m.add(st); }
  }
  else if (kind === 'bale') { m = new THREE.Mesh(boxGeo, paint(0x4f7a9a, 0.8, 0.1)); m.scale.set(0.46, 0.34, 0.34); }
  else if (kind === 'ore') {
    // a lump of ore with glinting metal veins
    m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), paint(0x6b5a4c, 0.9, 0.1)); m.scale.set(1.1, 0.8, 0.95);
    for (let i = 0; i < 3; i++) { const g = new THREE.Mesh(boxGeo, paint(0xd9a441, 0.3, 0.9)); g.scale.set(0.12, 0.1, 0.12); g.position.set(-0.6 + i * 0.6, 0.6 - i * 0.3, 0.7); g.rotation.set(i, i * 2, 0); m.add(g); }
  }
  else if (kind === 'log') {
    m = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.95, 10), M.bark || M.wood); m.rotation.z = PI / 2;
    for (const s of [-1, 1]) { const e = new THREE.Mesh(boxGeo, paint(0xd8b27a, 0.8, 0)); e.scale.set(0.2, 0.012, 0.2); e.position.y = s * 0.48; m.add(e); }
  }
  else if (kind === 'crystal') {
    m = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshStandardMaterial({ color: 0x7af0ff, emissive: 0x2aa8ff, emissiveIntensity: 1.2, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88 }));
    m.material.userData.carryOwn = true; m.scale.set(0.8, 1.5, 0.8);
  }
  else if (kind === 'fish') {
    m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), paint(0x6f9fb8, 0.3, 0.5)); m.scale.set(0.5, 0.42, 1.25);
    const tail = new THREE.Mesh(boxGeo, paint(0x55819a, 0.4, 0.4)); tail.scale.set(0.05, 0.7, 0.45); tail.position.z = -1.1; m.add(tail);
  }
  else if (kind === 'ice') {
    m = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0xcfefff, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.78 }));
    m.material.userData.carryOwn = true; m.scale.set(0.42, 0.32, 0.36);
  }
  else if (kind === 'fruit') {
    m = new THREE.Mesh(boxGeo, M.wood); m.scale.set(0.46, 0.2, 0.34);
    for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(boxGeo, paint([0xe8332a, 0xf2a71b, 0x8bc34a][i % 3], 0.5, 0)); f.scale.set(0.3, 0.6, 0.38); f.position.set(-0.32 + (i % 3) * 0.32, 0.75, i < 3 ? -0.22 : 0.22); m.add(f); }
  }
  else if (kind === 'salt') { m = new THREE.Mesh(boxGeo, paint(0xf4f1ea, 0.9, 0)); m.scale.set(0.44, 0.28, 0.34); }
  else if (kind === 'trash') { m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.5 })); m.material.userData.carryOwn = true; m.scale.y = 0.85; }
  else { m = new THREE.Mesh(boxGeo, M.cardboard); m.scale.set(0.42, 0.32, 0.34); }
  m.castShadow = true;
  return m;
}

const BLOB = {};
export class Humanoid {
  constructor(look = {}) {
    this.look = Object.assign({ skin: '#d9a77c', shirt: '#2f4a6d', pants: '#2c3440', vest: '#ff7a00', helmet: '#ffc21a', hair: '#2a1d14', boots: '#3b2a1f', gloves: '#e6c15a', beard: false, female: false, glasses: true }, look);
    this.root = new THREE.Group();
    this.pivot = new THREE.Group(); this.pivot.position.y = PIVOT_Y; this.root.add(this.pivot);
    this.bones = []; this.T = new Float32Array(NB * 3); this.C = new Float32Array(NB * 3);
    this.build();
    this.phase = 0; this.t = Math.random() * 10;
    this.air = 0; this.land = 0; this.carryW = 0; this.workW = 0; this.emoteW = 0; this.chatW = 0;
    this.pv = { y: PIVOT_Y, z: 0 };
    this.tool = null; this.carried = [];
    // a soft contact shadow under the feet for the level without shadow maps
    if (!BLOB.geo) { BLOB.geo = new THREE.CircleGeometry(0.42, 18).rotateX(-PI / 2); BLOB.geo.userData.shared = true; BLOB.mat = new THREE.MeshBasicMaterial({ map: T.soft, color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); }
    this.blob = new THREE.Mesh(BLOB.geo, BLOB.mat); this.blob.position.y = 0.02; this.blob.renderOrder = 2; this.blob.visible = false; this.root.add(this.blob);
  }

  build() {
    COLLECT = { m: [], g: [] };
    try { this.buildParts(); } finally { var parts = COLLECT; COLLECT = null; }
    this.skin(parts);
  }
  // one skinned mesh per material: every part keeps its shape, its vertices follow its bone
  skin(parts) {
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);
    const inv = _m.copy(this.root.matrixWorld).invert().clone();
    const make = (list, mat, receive) => {
      if (!list.length) return;
      let geos = list.map(([g, bone]) => {
        g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, bone.matrixWorld));
        const n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), bi = this.bones.indexOf(bone);
        for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
        g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
        g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
        return g;
      });
      if (geos.some((g) => !g.index)) geos = geos.map((g) => (g.index ? g.toNonIndexed() : g));
      const mesh = new THREE.SkinnedMesh(mergeGeometries(geos), mat);
      geos.forEach((g) => g.dispose());
      mesh.castShadow = true; mesh.receiveShadow = receive;
      this.root.add(mesh); this.root.updateMatrixWorld(true);
      mesh.bind(this.skeleton);
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35); // any pose fits in it
    };
    make(parts.m, matMatte, true); make(parts.g, matGloss, false);
  }

  buildParts() {
    const k = this.look, B = {};
    const mk = (name, parent, x, y, z) => { const g = new THREE.Bone(); g.position.set(x, y, z); parent.add(g); B[name] = g; this.bones[BI[name]] = g; return g; };
    const hips = mk('hips', this.pivot, 0, 0, 0);
    const spine = mk('spine', hips, 0, 0.06, 0);
    const chest = mk('chest', spine, 0, 0.16, 0);
    const neck = mk('neck', chest, 0, 0.33, 0);
    const head = mk('head', neck, 0, 0.065, 0);
    const uArmL = mk('uArmL', chest, 0.205, 0.27, 0), fArmL = mk('fArmL', uArmL, 0, -0.28, 0), handL = mk('handL', fArmL, 0, -0.25, 0);
    const uArmR = mk('uArmR', chest, -0.205, 0.27, 0), fArmR = mk('fArmR', uArmR, 0, -0.28, 0), handR = mk('handR', fArmR, 0, -0.25, 0);
    const thighL = mk('thighL', hips, 0.095, -HIPOFF, 0), shinL = mk('shinL', thighL, 0, -L1, 0), footL = mk('footL', shinL, 0, -L2, 0);
    const thighR = mk('thighR', hips, -0.095, -HIPOFF, 0), shinR = mk('shinR', thighR, 0, -L1, 0), footR = mk('footR', shinR, 0, -L2, 0);
    this.B = B;
    let P;
    // pelvis + belt with tool pouches
    P = new Parts();
    P.add(rbox(0.33, 0.17, 0.2, 0.06), k.pants, 0, -0.01, 0);
    P.add(rbox(0.345, 0.05, 0.215, 0.02), '#1c1c1e', 0, 0.065, 0);
    P.add(rbox(0.05, 0.04, 0.02, 0.008), '#c9b26b', 0, 0.065, 0.11, { gloss: true });
    P.add(rbox(0.07, 0.1, 0.05, 0.015), '#4a3a28', 0.175, 0.02, 0.03);
    P.add(rbox(0.06, 0.08, 0.05, 0.015), '#4a3a28', -0.175, 0.03, -0.02);
    P.add(rbox(0.012, 0.12, 0.012, 0.004), '#9aa1a8', 0.18, 0.08, 0.04, { gloss: true });
    P.build(hips);
    // abdomen
    P = new Parts();
    P.add(rbox(0.31, 0.2, 0.19, 0.07), k.shirt, 0, 0.09, 0);
    P.add(rbox(0.325, 0.18, 0.205, 0.06), k.vest, 0, 0.1, 0);
    P.build(spine);
    // chest + vest + reflective stripes + shoulders
    P = new Parts();
    P.add(rbox(0.37, 0.32, 0.215, 0.08), k.shirt, 0, 0.16, 0);
    P.add(rbox(0.385, 0.27, 0.232, 0.07), k.vest, 0, 0.13, 0);
    P.add(rbox(0.39, 0.035, 0.236, 0.01), '#e9eef2', 0, 0.06, 0, { gloss: true });
    P.add(rbox(0.39, 0.035, 0.236, 0.01), '#e9eef2', 0, 0.2, 0, { gloss: true });
    P.add(rbox(0.035, 0.27, 0.236, 0.01), '#e9eef2', 0.09, 0.13, 0.002, { gloss: true });
    P.add(rbox(0.035, 0.27, 0.236, 0.01), '#e9eef2', -0.09, 0.13, 0.002, { gloss: true });
    P.add(rbox(0.07, 0.05, 0.01, 0.005), '#ffffff', -0.11, 0.24, 0.118);
    P.add(rbox(0.015, 0.06, 0.01, 0.004), '#1d1d1d', 0.12, 0.24, 0.118);
    P.add(sph(0.075), k.shirt, 0.19, 0.27, 0);
    P.add(sph(0.075), k.shirt, -0.19, 0.27, 0);
    P.add(cylg(0.085, 0.1, 0.06), k.shirt, 0, 0.32, 0);
    if (k.female) P.add(rbox(0.3, 0.1, 0.08, 0.04), k.vest, 0, 0.16, 0.1);
    P.build(chest);
    // neck
    P = new Parts(); P.add(cylg(0.048, 0.055, 0.1), k.skin, 0, 0.02, 0); P.build(neck);
    // head + face + helmet
    P = new Parts();
    P.add(sph(0.108, 20, 16), k.skin, 0, 0.115, 0, { sx: 0.92, sy: 1.08, sz: 1.0 });
    P.add(rbox(0.15, 0.08, 0.15, 0.05), k.skin, 0, 0.055, 0.012);
    P.add(sph(0.026, 8, 6), k.skin, 0.1, 0.11, -0.005, { sz: 0.6 });
    P.add(sph(0.026, 8, 6), k.skin, -0.1, 0.11, -0.005, { sz: 0.6 });
    P.add(rbox(0.028, 0.045, 0.04, 0.012), k.skin, 0, 0.1, 0.11);
    P.add(sph(0.019, 10, 8), '#f8f8f4', 0.038, 0.128, 0.093, { sz: 0.55 });
    P.add(sph(0.019, 10, 8), '#f8f8f4', -0.038, 0.128, 0.093, { sz: 0.55 });
    P.add(sph(0.0105, 8, 6), '#2b1a10', 0.038, 0.128, 0.103, { sz: 0.5 });
    P.add(sph(0.0105, 8, 6), '#2b1a10', -0.038, 0.128, 0.103, { sz: 0.5 });
    P.add(rbox(0.045, 0.011, 0.012, 0.004), k.hair, 0.04, 0.156, 0.1, { rz: -0.08 });
    P.add(rbox(0.045, 0.011, 0.012, 0.004), k.hair, -0.04, 0.156, 0.1, { rz: 0.08 });
    P.add(rbox(0.05, 0.009, 0.01, 0.004), '#9b4a40', 0, 0.06, 0.104);
    P.add(sph(0.111, 18, 12), k.hair, 0, 0.125, -0.018, { sy: 0.95, sz: 0.95 });
    if (k.female) P.add(sph(0.06, 10, 8), k.hair, 0, 0.08, -0.12, { sy: 1.4 });
    if (k.beard) P.add(rbox(0.152, 0.07, 0.12, 0.04), k.hair, 0, 0.04, 0.03);
    if (k.glasses) P.add(rbox(0.165, 0.032, 0.02, 0.01), '#2a3540', 0, 0.13, 0.108, { gloss: true });
    if (k.helmet) {
      P.add(helmetGeo, k.helmet, 0, 0.16, 0.0, { gloss: true, sy: 0.86, sz: 1.08 });
      P.add(cylg(0.15, 0.155, 0.014, 24), k.helmet, 0, 0.162, 0.012, { gloss: true, sz: 1.12 });
      P.add(rbox(0.13, 0.016, 0.07, 0.006), k.helmet, 0, 0.16, 0.15, { gloss: true });
      P.add(rbox(0.035, 0.03, 0.25, 0.012), k.helmet, 0, 0.268, 0, { gloss: true });
      P.add(rbox(0.05, 0.03, 0.005, 0.003), '#ffffff', 0, 0.23, 0.13, { rx: -0.6 });
    } else P.add(sph(0.114, 16, 10), k.hair, 0, 0.15, -0.02, { sy: 0.7, sz: 0.98 }); // hair on top
    P.build(head);
    // arms
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1;
      P = new Parts(); P.add(caps(0.056, 0.17), k.shirt, 0, -0.13, 0); P.build(B['uArm' + side]);
      P = new Parts();
      P.add(caps(0.047, 0.16), k.shirt, 0, -0.1, 0);
      P.add(cylg(0.05, 0.052, 0.05, 10), k.gloves, 0, -0.2, 0);
      P.add(rbox(0.075, 0.1, 0.05, 0.022), k.gloves, 0, -0.27, 0.004);
      P.add(rbox(0.03, 0.06, 0.03, 0.012), k.gloves, sx * 0.04, -0.25, 0.022, { rz: sx * 0.5 });
      P.build(B['fArm' + side]);
      // legs
      P = new Parts();
      P.add(caps(0.078, 0.29), k.pants, 0, -0.205, 0);
      P.add(rbox(0.04, 0.06, 0.01, 0.005), '#e9eef2', sx * 0.07, -0.3, 0.02, { gloss: true });
      P.build(B['thigh' + side]);
      P = new Parts();
      P.add(caps(0.064, 0.3), k.pants, 0, -0.2, 0);
      P.add(rbox(0.105, 0.11, 0.045, 0.02), '#2a2a2c', 0, -0.03, 0.06);
      P.add(rbox(0.14, 0.03, 0.15, 0.01), '#e9eef2', 0, -0.25, 0, { gloss: true, sx: 0.95 });
      P.build(B['shin' + side]);
      P = new Parts();
      P.add(cylg(0.068, 0.072, 0.14, 12), k.boots, 0, 0.02, -0.005);
      P.add(rbox(0.118, 0.1, 0.26, 0.04), k.boots, 0, -0.025, 0.045);
      P.add(rbox(0.124, 0.028, 0.272, 0.012), '#151515', 0, -0.07, 0.045);
      P.add(rbox(0.11, 0.06, 0.07, 0.03), '#5b4434', 0, -0.03, 0.15, { gloss: true });
      P.build(B['foot' + side]);
    }
  }

  setTool(name) {
    if (this.toolName === name) return;
    if (this.tool) { this.B.handR.remove(this.tool); this.tool = null; }
    this.toolName = name;
    if (name) { const src = toolMeshes()[name]; if (src) { this.tool = src.clone(); this.tool.traverse((o) => (o.castShadow = true)); this.B.handR.add(this.tool); } }
  }
  setCarry(kind, n) {
    for (const m of this.carried) { this.pivot.remove(m); if (m.geometry !== boxGeo) m.geometry.dispose(); if (m.material && m.material.userData.carryOwn) m.material.dispose(); }
    this.carried = [];
    for (let i = 0; i < n; i++) {
      const m = carryItemMesh(kind);
      m.position.set(0, 0.32 + i * 0.3, 0.33);
      this.pivot.add(m); this.carried.push(m);
    }
  }

  // ---- pose helpers ----
  set(b, x, y, z) { const i = BI[b] * 3, T = this.T; T[i] = x; T[i + 1] = y; T[i + 2] = z; }
  mix(b, x, y, z, w) { if (w <= 0) return; const i = BI[b] * 3, T = this.T; T[i] += (x - T[i]) * w; T[i + 1] += (y - T[i + 1]) * w; T[i + 2] += (z - T[i + 2]) * w; }
  addR(b, x, y, z) { const i = BI[b] * 3, T = this.T; T[i] += x; T[i + 1] += y; T[i + 2] += z; }
  rx(b) { return this.T[BI[b] * 3]; }

  // a = {speed, run, grounded, vy, flip:{dir,rot,tuck,crouch}, sit, work, carry, emote, lookYaw, sway, drive}
  update(dt, a) {
    this.t += dt;
    this.blob.visible = G.quality === 'low' && !(a.sit > 0.01) && this.air < 0.4;
    const t = this.t, T = this.T;
    T.fill(0);
    const speed = a.speed || 0, run = clamp(a.run || 0, 0, 1);
    let py = PIVOT_Y, pz = 0, prx = 0, prz = 0;
    // ---------- locomotion ----------
    const stride = lerp(1.45, 2.6, run);
    this.phase += (speed / stride) * PI * 2 * dt;
    const w = clamp(speed / 1.1, 0, 1), ph = this.phase, s = Math.sin(ph), c = Math.cos(ph);
    const A = lerp(0.44, 0.82, run) * w;
    this.set('thighL', -A * s - 0.05 * run, 0, 0.02);
    this.set('thighR', A * s - 0.05 * run, 0, -0.02);
    const kb = lerp(0.62, 1.45, run);
    this.set('shinL', w * (0.1 + kb * Math.max(0, c) + 0.18 * run), 0, 0);
    this.set('shinR', w * (0.1 + kb * Math.max(0, -c) + 0.18 * run), 0, 0);
    const AA = lerp(0.32, 0.95, run) * w;
    const idle = 1 - w;
    const br = Math.sin(t * 1.7);
    this.set('uArmL', AA * s + idle * 0.03 * br, 0, 0.07 + 0.12 * run * w + idle * 0.02);
    this.set('uArmR', -AA * s - idle * 0.03 * br, 0, -0.07 - 0.12 * run * w - idle * 0.02);
    this.set('fArmL', -(0.18 + 0.95 * run * w + 0.25 * w * Math.max(0, -s)), 0, 0);
    this.set('fArmR', -(0.18 + 0.95 * run * w + 0.25 * w * Math.max(0, s)), 0, 0);
    this.set('hips', 0, 0.11 * s * w, 0.035 * s * w * (1 - run) + idle * Math.sin(t * 0.6) * 0.02);
    this.set('spine', 0.04 + 0.12 * run * w, -0.06 * s * w, 0);
    this.set('chest', 0.02 + 0.1 * run * w + idle * 0.018 * br, -0.12 * s * w, 0);
    this.set('neck', -0.05 - 0.15 * run * w, idle * Math.sin(t * 0.37) * 0.25 + (a.lookYaw || 0), 0);
    this.set('head', 0.02, 0, 0);
    const bob = lerp(0.03 * Math.abs(s), 0.07 * (1 - Math.abs(s)), run) * w;
    py -= bob + 0.03 * run * w;
    if (a.turn) prz = clamp(-a.turn * speed * 0.012, -0.22, 0.22);
    // ---------- airborne ----------
    this.air = damp(this.air, a.grounded ? 0 : 1, a.grounded ? 18 : 10, dt);
    if (this.air > 0.01) {
      const fall = clamp(-(a.vy || 0) / 6, 0, 1), wA = this.air;
      this.mix('thighL', lerp(-0.85, -0.4, fall), 0, 0.05, wA);
      this.mix('shinL', lerp(1.3, 0.5, fall), 0, 0, wA);
      this.mix('thighR', lerp(-0.2, -0.15, fall), 0, -0.05, wA);
      this.mix('shinR', lerp(0.55, 0.35, fall), 0, 0, wA);
      this.mix('uArmL', lerp(-0.6, -0.3, fall), 0, lerp(0.5, 0.75, fall), wA);
      this.mix('uArmR', lerp(-0.6, -0.3, fall), 0, -lerp(0.5, 0.75, fall), wA);
      this.mix('fArmL', -0.5, 0, 0, wA); this.mix('fArmR', -0.5, 0, 0, wA);
      this.mix('spine', 0.08, 0, 0, wA);
    }
    // ---------- landing squash ----------
    if (a.landed) this.land = Math.min(1, a.landed);
    this.land = Math.max(0, this.land - dt * 4.5);
    if (this.land > 0) {
      const k = smooth(this.land);
      this.crouch(0.22 * k, k);
      py = this.cpy;
      this.addR('spine', 0.25 * k, 0, 0);
      this.addR('uArmL', -0.4 * k, 0, 0.2 * k); this.addR('uArmR', -0.4 * k, 0, -0.2 * k);
    }
    // ---------- carry ----------
    this.carryW = damp(this.carryW, a.carry ? 1 : 0, 10, dt);
    if (this.carryW > 0.01) {
      const wc = this.carryW, h = Math.min(this.carried.length, 3);
      this.mix('uArmL', -0.75 - h * 0.12, -0.25, 0.12, wc); this.mix('uArmR', -0.75 - h * 0.12, 0.25, -0.12, wc);
      this.mix('fArmL', -0.95, 0, 0, wc); this.mix('fArmR', -0.95, 0, 0, wc);
      this.addR('spine', -0.06 * wc, 0, 0);
    }
    // ---------- work ----------
    this.workW = damp(this.workW, a.work ? 1 : 0, 8, dt);
    if (this.workW > 0.01 && (a.work || this.lastWork)) {
      if (a.work) this.lastWork = a.work;
      py = this.workPose(this.lastWork, this.workW, py);
    }
    // walking with the phone out (surveyors): forearm up, eyes on the screen now and then
    this.phoneW = damp(this.phoneW || 0, a.phone && !a.work ? 1 : 0, 6, dt);
    if (this.phoneW > 0.01) {
      const pw = this.phoneW, look = 0.5 + 0.5 * Math.sin(this.t * 0.7);
      this.mix('uArmR', -0.45, 0.1, -0.12, pw); this.mix('fArmR', -1.45, 0.2, 0, pw);
      this.mix('neck', 0.15 + 0.3 * look, 0, 0, pw);
    }
    this.setTool(a.work && this.workW > 0.3 ? ANIM_TOOL[a.work] || null : a.phone && this.phoneW > 0.3 ? 'phone' : null);
    // ---------- emotes ----------
    this.emoteW = damp(this.emoteW, a.emote ? 1 : 0, 9, dt);
    if (this.emoteW > 0.01 && (a.emote || this.lastEmote)) {
      if (a.emote) this.lastEmote = a.emote;
      py = this.emotePose(this.lastEmote, this.emoteW, py, a.emoteT || 0);
    }
    // ---------- talking gestures ----------
    this.chatW = damp(this.chatW, a.chat ? 1 : 0, 6, dt);
    if (this.chatW > 0.01) {
      const wch = this.chatW;
      this.mix('uArmR', -0.5 + 0.25 * Math.sin(t * 3.1), 0.2, -0.25, wch);
      this.mix('fArmR', -1.1 + 0.3 * Math.sin(t * 4.3), 0, 0, wch);
      this.addR('neck', 0.06 * Math.sin(t * 5) * wch, 0, 0);
    }
    // ---------- sitting (driven externally, no damping on hips) ----------
    let sitOverride = false;
    if (a.sit > 0.001) {
      sitOverride = true;
      const sv = a.sit;
      const ang = sv * (PI / 2) * 0.98;
      const knee = ang * 1.0 + Math.sin(PI * sv) * 0.25; // knees bend a touch more mid-way
      const ay = ANKLE + HIPOFF + L1 * Math.cos(ang) + L2 * Math.cos(ang - knee);
      const az = -(L1 * Math.sin(ang) + L2 * Math.sin(ang - knee));
      const sw = 1;
      for (const sd of ['L', 'R']) {
        this.mix('thigh' + sd, -ang, 0, sd === 'L' ? 0.07 * sv : -0.07 * sv, sw);
        this.mix('shin' + sd, knee, 0, 0, sw);
      }
      const lean = Math.sin(PI * Math.min(1, sv * 1.1)) * 0.55 + sv * 0.04;
      this.mix('spine', lean * 0.6 + (a.sway ? a.sway * 0.03 : 0), 0, (a.sway || 0) * 0.05, sw);
      this.mix('chest', lean * 0.4, 0, (a.sway || 0) * 0.04, sw);
      this.mix('neck', -lean * 0.5, (a.lookYaw || 0) + Math.sin(t * 0.4) * 0.25 * sv, 0, sw);
      const reach = Math.sin(PI * sv);
      if (!a.drive) {
        this.mix('uArmL', -0.35 * sv + 0.35 * reach, 0, 0.12 + 0.15 * reach, sw);
        this.mix('uArmR', -0.35 * sv + 0.35 * reach, 0, -0.12 - 0.15 * reach, sw);
        this.mix('fArmL', -0.95 * sv - 0.2 * reach, 0, 0, sw);
        this.mix('fArmR', -0.95 * sv - 0.2 * reach, 0, 0, sw);
      } else {
        this.mix('uArmL', -1.05, 0, 0.18, 1); this.mix('uArmR', -1.05, 0, -0.18, 1);
        this.mix('fArmL', -0.55 + 0.05 * Math.sin(t * 0.7), 0, 0, 1); this.mix('fArmR', -0.55 - 0.05 * Math.sin(t * 0.7), 0, 0, 1);
      }
      py = ay; pz = az;
    }
    // ---------- flips ----------
    let flipping = false;
    if (a.flip) {
      flipping = true;
      const f = a.flip, tu = f.tuck, cr = f.crouch;
      if (cr > 0) {
        this.crouch(0.28 * cr, cr); py = this.cpy;
        if (f.dir < 0) { this.mix('uArmL', 0.9, 0, 0.2, cr); this.mix('uArmR', 0.9, 0, -0.2, cr); } // arms back before the backflip swing
        else { this.mix('uArmL', 0.8, 0, 0.15, cr); this.mix('uArmR', 0.8, 0, -0.15, cr); }
        this.addR('spine', 0.35 * cr, 0, 0);
      }
      if (f.reach > 0) { // explosive arm swing at take-off
        const r = f.reach;
        this.mix('uArmL', -2.85, 0, 0.25, r); this.mix('uArmR', -2.85, 0, -0.25, r);
        this.mix('fArmL', -0.2, 0, 0, r); this.mix('fArmR', -0.2, 0, 0, r);
        this.mix('spine', f.dir < 0 ? -0.35 : 0.1, 0, 0, r);
        this.mix('neck', f.dir < 0 ? -0.45 : 0.1, 0, 0, r);
      }
      if (tu > 0) {
        for (const sd of ['L', 'R']) {
          const zz = sd === 'L' ? 0.12 : -0.12;
          this.mix('thigh' + sd, -2.25, 0, zz, tu);
          this.mix('shin' + sd, 2.35, 0, 0, tu);
          this.mix('foot' + sd, 0.4, 0, 0, tu);
          this.mix('uArm' + sd, -1.35, sd === 'L' ? -0.2 : 0.2, zz * 1.6, tu);
          this.mix('fArm' + sd, -1.25, 0, 0, tu);
        }
        this.mix('spine', 0.55, 0, 0, tu);
        this.mix('chest', 0.35, 0, 0, tu);
        this.mix('neck', 0.45, 0, 0, tu);
        py = lerp(py, PIVOT_Y - 0.05, tu);
      }
      prx = f.dir * f.rot * PI * 2;
    }
    // ---------- feet stay level with the ground ----------
    for (const sd of ['L', 'R']) {
      const i = BI['foot' + sd] * 3;
      if (!flipping || a.flip.tuck < 0.5) {
        const sum = T[BI['hips'] * 3] + T[BI['thigh' + sd] * 3] + T[BI['shin' + sd] * 3];
        let toe = 0;
        if (!sitOverride && w > 0.05 && this.air < 0.5) {
          const sg = sd === 'L' ? s : -s;
          toe = w * (0.42 * Math.max(0, -sg) * Math.max(0, sd === 'L' ? -c : c) - 0.2 * Math.max(0, sg) * (1 - run * 0.5));
        }
        T[i] = -sum * 0.92 + toe + (this.air > 0.3 ? 0.25 * this.air : 0);
      }
    }
    // ---------- damp current pose toward target ----------
    const lam = flipping ? 30 : (sitOverride ? 22 : 15), k = 1 - Math.exp(-lam * dt), C = this.C;
    for (let i = 0; i < NB * 3; i++) C[i] += (T[i] - C[i]) * k;
    for (let b = 0; b < NB; b++) this.bones[b].rotation.set(C[b * 3], C[b * 3 + 1], C[b * 3 + 2]);
    if (sitOverride) { this.pv.y = py; this.pv.z = pz; }
    else { this.pv.y = damp(this.pv.y, py, flipping ? 30 : 16, dt); this.pv.z = damp(this.pv.z, pz, 14, dt); }
    this.pivot.position.set(0, this.pv.y, this.pv.z);
    if (flipping) this.pivot.rotation.x = prx;
    else { const r0 = this.pivot.rotation.x, rn = ((r0 + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI; this.pivot.rotation.x = damp(rn, 0, 20, dt); }
    this.pivot.rotation.z = damp(this.pivot.rotation.z, prz, 6, dt);
    for (let i = 0; i < this.carried.length; i++) this.carried[i].position.y = 0.32 + i * 0.3 + Math.sin(this.phase * 2) * 0.01 * w;
  }

  // bend both legs keeping the feet planted; depth in metres
  crouch(depth, w) {
    const d = clamp(depth, 0, 0.6);
    const a = Math.acos(clamp(1 - d / (L1 + L2), -1, 1));
    for (const sd of ['L', 'R']) { this.mix('thigh' + sd, -a, 0, sd === 'L' ? 0.05 : -0.05, w); this.mix('shin' + sd, 2 * a, 0, 0, w); }
    this.cpy = PIVOT_Y - d * w;
  }

  workPose(kind, w, py) {
    const t = this.t;
    switch (kind) {
      case 'valve': {
        const r = t * 2.2;
        this.mix('uArmL', -1.35 + 0.2 * Math.sin(r), 0, 0.25 + 0.2 * Math.cos(r), w);
        this.mix('uArmR', -1.35 - 0.2 * Math.sin(r), 0, -0.25 + 0.2 * Math.cos(r), w);
        this.mix('fArmL', -0.55, 0, 0, w); this.mix('fArmR', -0.55, 0, 0, w);
        this.mix('spine', 0.18, 0.12 * Math.sin(r), 0, w);
        this.mix('neck', 0.1, 0, 0, w);
        break;
      }
      case 'hammer': {
        const ph = (t * 1.8) % 1, sw = ph < 0.7 ? smooth(ph / 0.7) : 1 - smooth((ph - 0.7) / 0.3);
        this.mix('uArmR', -0.9 - sw * 1.6, 0, -0.15, w);
        this.mix('fArmR', -0.4 - sw * 0.9, 0, 0, w);
        this.mix('uArmL', -0.9, 0, 0.15, w); this.mix('fArmL', -0.9, 0, 0, w);
        this.mix('spine', 0.3 - sw * 0.15, -0.15, 0, w);
        this.crouch(0.12, w); py = lerp(py, this.cpy, w);
        break;
      }
      case 'panel': case 'type': {
        this.mix('uArmL', -1.05, 0, 0.12, w); this.mix('uArmR', -1.05 + 0.12 * Math.sin(t * 9), 0, -0.12, w);
        this.mix('fArmL', -0.75 + 0.1 * Math.sin(t * 7), 0, 0, w); this.mix('fArmR', -0.75, 0, 0, w);
        this.mix('spine', 0.1, 0, 0, w); this.mix('neck', 0.15 + 0.05 * Math.sin(t * 1.3), 0.15 * Math.sin(t * 0.8), 0, w);
        break;
      }
      case 'inspect': {
        this.mix('uArmL', -0.75, 0.2, 0.1, w); this.mix('fArmL', -1.35, 0, 0, w);
        this.mix('uArmR', -0.7, -0.2, -0.05, w); this.mix('fArmR', -1.2 + 0.08 * Math.sin(t * 11), 0, 0, w);
        this.mix('neck', 0.35 + 0.15 * Math.sin(t * 0.9), 0.25 * Math.sin(t * 0.6), 0, w);
        break;
      }
      case 'spray': {
        const sw = Math.sin(t * 2.4) * 0.45;
        this.mix('uArmL', -1.0, 0, 0.2, w); this.mix('uArmR', -0.9, 0, -0.18, w);
        this.mix('fArmL', -0.7, 0, 0, w); this.mix('fArmR', -0.6, 0, 0, w);
        this.mix('chest', 0.1, sw, 0, w); this.mix('spine', 0.12, sw * 0.5, 0, w);
        this.crouch(0.1, w); py = lerp(py, this.cpy, w);
        break;
      }
      case 'clean': {
        const r = t * 7;
        this.mix('uArmR', -1.2 + 0.25 * Math.sin(r), 0, -0.3 + 0.25 * Math.cos(r), w);
        this.mix('fArmR', -0.55, 0, 0, w);
        this.mix('uArmL', -0.5, 0, 0.2, w); this.mix('fArmL', -0.6, 0, 0, w);
        this.mix('spine', 0.35, 0.1 * Math.sin(r), 0, w);
        this.crouch(0.08, w); py = lerp(py, this.cpy, w);
        break;
      }
      case 'drill': case 'wrench': {
        const r = t * (kind === 'drill' ? 2 : 6);
        this.mix('uArmR', -1.25, 0, -0.18 + 0.22 * Math.sin(r), w);
        this.mix('fArmR', -0.6 + 0.15 * Math.cos(r), 0, 0, w);
        this.mix('uArmL', -1.1, 0, 0.2, w); this.mix('fArmL', -0.85, 0, 0, w);
        this.mix('spine', 0.22, 0, 0, w); this.mix('neck', 0.12, 0, 0, w);
        break;
      }
      case 'phone': {
        // surveying with a phone: look at the map, look up at the street, hold it out to take a point
        const ph = (t * 0.32) % 1, up = smooth(clamp((ph - 0.55) / 0.1, 0, 1)) * (1 - smooth(clamp((ph - 0.85) / 0.1, 0, 1)));
        this.mix('uArmR', -0.5 - 0.7 * up, 0.1, -0.12, w); this.mix('fArmR', -1.45 + 0.6 * up, 0.2, 0, w);
        this.mix('uArmL', -0.55, -0.15, 0.1, w); this.mix('fArmL', -1.35 + 0.12 * Math.sin(t * 8) * (1 - up), -0.3, 0, w);
        this.mix('neck', 0.5 - 0.55 * up, 0.35 * Math.sin(t * 0.5) * up, 0, w);
        this.mix('spine', 0.06, 0.2 * Math.sin(t * 0.4), 0, w);
        break;
      }
      case 'sample': case 'crouch': case 'weld': {
        this.crouch(0.5, w); py = lerp(py, this.cpy, w);
        const r = t * (kind === 'weld' ? 1.5 : 4);
        this.mix('spine', 0.5, 0, 0, w); this.mix('chest', 0.2, 0, 0, w);
        this.mix('uArmR', -1.1 + 0.15 * Math.sin(r), 0, -0.2, w); this.mix('fArmR', -0.4, 0, 0, w);
        this.mix('uArmL', -0.9, 0, 0.25, w); this.mix('fArmL', -0.7, 0, 0, w);
        this.mix('neck', 0.25, 0, 0, w);
        break;
      }
    }
    return py;
  }

  emotePose(kind, w, py, et) {
    const t = this.t;
    if (kind === 'wave') {
      this.mix('uArmR', -0.2, 0, -2.6, w);
      this.mix('fArmR', 0, 0, -0.5 + 0.5 * Math.sin(t * 9), w);
      this.mix('neck', -0.05, 0, 0.1, w);
      this.mix('hips', 0, 0, 0.04, w);
    } else if (kind === 'dance') {
      const b = t * 7.5, s = Math.sin(b), c = Math.cos(b * 0.5);
      this.mix('hips', 0, 0.35 * c, 0.12 * s, w);
      this.mix('spine', 0.05, -0.2 * c, -0.1 * s, w);
      this.mix('uArmL', -1.2 + 0.9 * s, 0, 0.9 + 0.5 * c, w); this.mix('uArmR', -1.2 - 0.9 * s, 0, -0.9 + 0.5 * c, w);
      this.mix('fArmL', -1.2, 0, 0, w); this.mix('fArmR', -1.2, 0, 0, w);
      this.mix('neck', 0.1 * s, 0.3 * c, 0, w);
      this.crouch(0.07 + 0.07 * Math.abs(s), w); py = lerp(py, this.cpy, w);
    } else if (kind === 'cheer') {
      const j = Math.abs(Math.sin(t * 6));
      this.mix('uArmL', -2.9, 0, 0.35, w); this.mix('uArmR', -2.9, 0, -0.35, w);
      this.mix('fArmL', -0.3 * j, 0, 0, w); this.mix('fArmR', -0.3 * j, 0, 0, w);
      this.mix('neck', -0.25, 0, 0, w);
      py += 0.04 * j * w;
    } else if (kind === 'hang') {
      // hanging from a trolley or a rope: both hands up on the grip, legs swinging a little
      const sw = Math.sin(t * 2.2) * 0.18;
      this.mix('uArmL', -2.95, 0, 0.12, w); this.mix('uArmR', -2.95, 0, -0.12, w);
      this.mix('fArmL', -0.25, 0, 0, w); this.mix('fArmR', -0.25, 0, 0, w);
      this.mix('thighL', -0.3 + sw, 0, 0, w); this.mix('thighR', -0.12 - sw, 0, 0, w);
      this.mix('shinL', 0.5, 0, 0, w); this.mix('shinR', 0.35, 0, 0, w);
      this.mix('neck', -0.2, 0, 0, w);
    } else if (kind === 'glide') {
      // under a glider: arms up and out to the bar, body leaning forward, legs trailing
      const fl = Math.sin(t * 3) * 0.05;
      this.mix('spine', 0.35, 0, 0, w); this.mix('chest', 0.1, 0, 0, w);
      this.mix('uArmL', -2.3, 0, 0.75 + fl, w); this.mix('uArmR', -2.3, 0, -0.75 - fl, w);
      this.mix('fArmL', -0.2, 0, 0, w); this.mix('fArmR', -0.2, 0, 0, w);
      this.mix('thighL', 0.32, 0, 0, w); this.mix('thighR', 0.22, 0, 0, w);
      this.mix('shinL', 0.4, 0, 0, w); this.mix('shinR', 0.3, 0, 0, w);
      this.mix('neck', -0.45, 0, 0, w);
    } else if (kind === 'surf') {
      // on the hoverboard: sideways stance, knees bent, arms out for balance
      const b = Math.sin(t * 2.6) * 0.06;
      this.mix('hips', 0, 0.9, 0, w); this.mix('spine', 0.12, -0.7, 0, w); this.mix('neck', 0, -0.25, 0, w);
      this.mix('uArmL', -0.3, 0, 1.25 + b, w); this.mix('uArmR', -0.3, 0, -1.25 + b, w);
      this.mix('fArmL', -0.35, 0, 0, w); this.mix('fArmR', -0.35, 0, 0, w);
      this.crouch(0.16, w); py = lerp(py, this.cpy, w);
    } else if (kind === 'spin') {
      // an air spin: arms thrown wide, knees tucked
      this.mix('uArmL', -0.2, 0, 1.45, w); this.mix('uArmR', -0.2, 0, -1.45, w);
      this.mix('fArmL', -0.2, 0, 0, w); this.mix('fArmR', -0.2, 0, 0, w);
      this.mix('thighL', -0.75, 0, 0.08, w); this.mix('thighR', -0.6, 0, -0.08, w);
      this.mix('shinL', 1.2, 0, 0, w); this.mix('shinR', 1.0, 0, 0, w);
      this.mix('spine', 0.1, 0, 0, w); this.mix('neck', -0.15, 0, 0, w);
    } else if (kind === 'slide') {
      // a power slide: leaning back, the front leg out straight, one hand down
      this.crouch(0.5, w); py = lerp(py, this.cpy, w);
      this.mix('hips', -0.55, 0.25, 0, w); this.mix('spine', -0.15, -0.2, 0, w); this.mix('neck', 0.45, 0.15, 0, w);
      this.mix('thighL', -1.25, 0, 0.05, w); this.mix('shinL', 0.15, 0, 0, w);
      this.mix('thighR', -0.35, 0, -0.1, w); this.mix('shinR', 1.65, 0, 0, w);
      this.mix('uArmL', 0.5, 0, 0.55, w); this.mix('fArmL', -0.2, 0, 0, w);
      this.mix('uArmR', -1.3, 0, -0.45, w); this.mix('fArmR', -0.6, 0, 0, w);
    } else if (kind === 'dash') {
      // a dash: flat out forward like a superhero, arms swept back
      this.mix('spine', 0.75, 0, 0, w); this.mix('chest', 0.2, 0, 0, w); this.mix('neck', -0.6, 0, 0, w);
      this.mix('uArmL', 1.0, 0, 0.35, w); this.mix('uArmR', 1.0, 0, -0.35, w);
      this.mix('fArmL', -0.1, 0, 0, w); this.mix('fArmR', -0.1, 0, 0, w);
      this.mix('thighL', 0.5, 0, 0, w); this.mix('thighR', 0.25, 0, 0, w);
      this.mix('shinL', 0.6, 0, 0, w); this.mix('shinR', 0.5, 0, 0, w);
    } else if (kind === 'kick') {
      // a football kick: the right leg swung through, arms out for balance
      this.mix('thighR', -1.35, 0, -0.05, w); this.mix('shinR', 0.15, 0, 0, w);
      this.mix('thighL', 0.15, 0, 0.05, w); this.mix('shinL', 0.35, 0, 0, w);
      this.mix('spine', -0.2, 0.25, 0, w);
      this.mix('uArmL', -0.4, 0, 1.0, w); this.mix('uArmR', 0.3, 0, -0.7, w);
    } else if (kind === 'flail') {
      // caught by a whirlwind or a beam: arms and legs going everywhere
      const a = Math.sin(t * 11), b = Math.cos(t * 9);
      this.mix('uArmL', -2.2 + a, 0, 0.9 + b * 0.4, w); this.mix('uArmR', -2.2 - a, 0, -0.9 + b * 0.4, w);
      this.mix('fArmL', -0.6, 0, 0, w); this.mix('fArmR', -0.6, 0, 0, w);
      this.mix('thighL', -0.6 + a * 0.5, 0, 0.2, w); this.mix('thighR', -0.6 - a * 0.5, 0, -0.2, w);
      this.mix('shinL', 0.8, 0, 0, w); this.mix('shinR', 0.8, 0, 0, w);
      this.mix('neck', 0.2 * b, 0.3 * a, 0, w);
    }
    return py;
  }

  dispose() {
    this.root.traverse((o) => { if (o.isMesh && (o.material === matMatte || o.material === matGloss)) o.geometry.dispose(); });
    if (this.skeleton) { this.skeleton.dispose(); this.skeleton = null; }
    if (this.root.parent) this.root.parent.remove(this.root);
  }
}

export function randomLook(rnd = Math.random) {
  const helmets = ['#ffc21a', '#f4f4f0', '#ff7a00', '#2f7fd0', '#d8262a', '#3aa655'];
  const vests = ['#ff7a00', '#d8ff1a', '#ffd21a', '#ff5a1f', '#b8f000'];
  const skins = ['#f1c7a0', '#d9a77c', '#c08a5e', '#9a6a45', '#7a4f33'];
  const shirts = ['#2f4a6d', '#3a3f47', '#5a6e3a', '#6d2f2f', '#2d5f73', '#4a4a6d', '#1f3550'];
  const pants = ['#2c3440', '#1f2a38', '#3c3a33', '#24303d', '#4a4436'];
  const hair = ['#1a120c', '#2a1d14', '#4a3020', '#6b4a2a', '#8a8a8a'];
  const female = rnd() < 0.25;
  const p = (a) => a[Math.floor(rnd() * a.length)];
  return { helmet: p(helmets), vest: p(vests), skin: p(skins), shirt: p(shirts), pants: p(pants), hair: p(hair), female, beard: !female && rnd() < 0.4, glasses: rnd() < 0.6, gloves: rnd() < 0.5 ? '#e6c15a' : '#3a3d42', boots: rnd() < 0.5 ? '#3b2a1f' : '#1d1d1f' };
}
