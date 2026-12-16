// Procedural character models: humanoids (smooth & blocky), the Pot, dog, ghost, talking furniture, UFO, blobs
import * as THREE from 'three';
import { mat, stdMat, geo } from '../world/textures.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, lerp, TAU } from '../core/util.js';
import { G } from '../core/ctx.js';

const capsule = (r, l) => geo('cap' + r + '_' + l, () => new THREE.CapsuleGeometry(r, l, 4, 10).translate(0, -l / 2 - r, 0));
const boxDown = (w, h, d) => geo('bd' + w + h + d, () => new THREE.BoxGeometry(w, h, d).translate(0, -h / 2, 0));
const sph = (r, ws = 16, hs = 12) => geo('s' + r + ws, () => new THREE.SphereGeometry(r, ws, hs));
const box = (w, h, d) => geo('b' + w + '_' + h + '_' + d, () => new THREE.BoxGeometry(w, h, d));
const cyl = (a, b, h, n = 16) => geo('c' + a + '_' + b + '_' + h + '_' + n, () => new THREE.CylinderGeometry(a, b, h, n));
const M = (g, m, x = 0, y = 0, z = 0, p) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; if (p) p.add(o); return o; };
const grp = (x = 0, y = 0, z = 0, p) => { const g = new THREE.Group(); g.position.set(x, y, z); if (p) p.add(g); return g; };
const latheG = (key, pts, seg, sz = 1) => geo('L' + key, () => { const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg); g.scale(1, 1, sz); g.computeVertexNormals(); return g; });
const taperG = (r0, r1, len, seg = 12) => geo('T' + r0 + '_' + r1 + '_' + len, () => new THREE.CylinderGeometry(r1, r0, len, seg, 3).translate(0, -len / 2, 0));
const handG = () => geo('hand2', () => { const parts = [new THREE.BoxGeometry(0.075, 0.085, 0.03).translate(0, -0.045, 0)]; for (let i = 0; i < 4; i++) parts.push(new THREE.CapsuleGeometry(0.0085, 0.05 - Math.abs(i - 1.5) * 0.008, 3, 6).translate(-0.027 + i * 0.018, -0.115 + Math.abs(i - 1.5) * 0.004, 0.004)); parts.push(new THREE.CapsuleGeometry(0.01, 0.035, 3, 6).rotateZ(0.7).translate(0.045, -0.055, 0.012)); return mergeGeometries(parts.map(g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; })); });
const shoeG = () => [geo('shoeTop2', () => new THREE.CapsuleGeometry(0.052, 0.15, 4, 12).rotateX(Math.PI / 2).scale(1.05, 0.72, 1).translate(0, 0.035, 0.045)), geo('shoeSole2', () => new THREE.BoxGeometry(0.108, 0.025, 0.27).translate(0, -0.005, 0.045))];

const hlMat = () => (hlMat.m ||= new THREE.MeshBasicMaterial({ color: 0xffffff }));
export function addEyes(parent, y, z, sep, r, o = {}) {
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = grp(s * sep, y, z, parent);
    M(sph(r, 14, 10), o.white || mat('eyeW'), 0, 0, 0, e).castShadow = false;
    const ir = M(sph(r * 0.58, 12, 8), o.iris || stdMat(o.irisColor ?? 0x5a3a1e, { r: 0.25 }), 0, 0, r * 0.5, e); ir.scale.z = 0.55; ir.castShadow = false;
    M(sph(r * 0.32, 10, 6), o.pupil || mat('eyeB'), 0, 0, r * 0.74, e).castShadow = false;
    const hl = M(sph(r * 0.12, 8, 6), mat('white'), r * 0.22, r * 0.25, r * 0.86, e); hl.material = hlMat(); hl.castShadow = false;
    eyes.push(e);
  }
  return eyes;
}
function addMouth(parent, y, z, w, m) {
  const g = new THREE.TorusGeometry(w, w * 0.18, 6, 12, Math.PI); const o = M(g, m || mat('eyeB'), 0, y, z, parent); o.rotation.z = Math.PI; o.castShadow = false; return o;
}

/**
 * opts: skin, shirt, pants, shoes, hair, hairStyle, hat, hatColor, glasses, mustache, beard, belly, blocky, type, robe, suit, cape, chain, apron, cane, wings, halo, headScale
 */
export function buildHumanoid(o = {}) {
  const blocky = !!o.blocky || o.type === 'zombie';
  const skin = stdMat(o.skin ?? 0xf1c27d, { r: 0.7 }), shirt = stdMat(o.shirt ?? 0x3366cc, { r: 0.8 }), pants = stdMat(o.pants ?? 0x222244, { r: 0.85 }), shoes = stdMat(o.shoes ?? 0x222222, { r: 0.6 }), hairM = stdMat(o.hair ?? 0x2b1b10, { r: 0.9 });
  if (o.type === 'robot') { skin.metalness = 0.9; skin.roughness = 0.3; shirt.metalness = 0.8; shirt.roughness = 0.35; pants.metalness = 0.8; }
  const root = new THREE.Group(); const flip = grp(0, 1, 0, root); const body = grp(0, -1, 0, flip);
  const hips = grp(0, 0.95, 0, body); const spine = grp(0, 0, 0, hips);
  const J = { root, flip, body, hips, spine };
  const belly = o.belly || 1;
  // torso
  if (blocky) M(box(0.5, 0.62, 0.26), shirt, 0, 0.31, 0, spine);
  else {
    const t = M(latheG('torso', [[0, 0.0], [0.16, 0.0], [0.172, 0.09], [0.158, 0.22], [0.168, 0.34], [0.2, 0.46], [0.212, 0.52], [0.182, 0.59], [0.11, 0.635], [0.07, 0.65], [0, 0.65]], 24, 0.62), shirt, 0, 0.02, 0, spine); t.scale.set(belly, 1, belly);
    for (const sx of [-1, 1]) M(sph(0.078, 14, 10), shirt, sx * 0.205 * belly, 0.545, 0, spine);
    M(new THREE.TorusGeometry(0.07, 0.016, 8, 18), shirt, 0, 0.64, 0.004, spine).rotation.x = Math.PI / 2;
    if (belly > 1.2) M(sph(0.22), shirt, 0, 0.28, 0.08, spine).scale.set(1.1, 0.9, 1);
    const pel = M(latheG('pelvis', [[0, -0.12], [0.158, -0.12], [0.17, -0.04], [0.163, 0.04], [0.158, 0.06], [0, 0.06]], 20, 0.7), pants, 0, 0.0, 0, spine); pel.scale.set(Math.min(belly, 1.3), 1, Math.min(belly, 1.3));
    M(cyl(0.162, 0.162, 0.035, 20), stdMat(0x2b1d14, { r: 0.5 }), 0, 0.045, 0, spine).scale.set(Math.min(belly, 1.3), 1, 0.7 * Math.min(belly, 1.3));
  }
  if (o.suit) { M(box(0.07, 0.38, 0.02), stdMat(o.tie ?? 0xc0102a), 0, 0.36, 0.14 * belly, spine); M(box(0.2, 0.06, 0.03), stdMat(0xffffff), 0, 0.55, 0.12 * belly, spine); }
  if (o.robe) { const r = M(cyl(0.22, 0.42, 1.0, 14), shirt, 0, -0.08, 0, spine); r.castShadow = true; }
  if (o.apron) M(box(0.36, 0.55, 0.02), stdMat(0xffffff), 0, 0.15, 0.15, spine);
  if (o.chain) { const c = M(new THREE.TorusGeometry(0.16, 0.025, 6, 16), mat('gold'), 0, 0.42, 0.09, spine); c.rotation.x = 1.2; }
  if (o.cape) { const c = M(box(0.5, 0.9, 0.03), stdMat(o.cape, { side: THREE.DoubleSide }), 0, 0.02, -0.16, spine); c.geometry = geo('cape', () => new THREE.BoxGeometry(0.5, 0.9, 0.03).translate(0, -0.35, 0)); c.position.y = 0.6; c.userData.keep = true; J.cape = c; }
  if (o.wings) for (const s of [-1, 1]) { const w = M(new THREE.SphereGeometry(0.35, 10, 8), stdMat(0xffffff, { r: 0.4, e: 0xffffee, ei: 0.3 }), s * 0.28, 0.45, -0.2, spine); w.scale.set(0.35, 1, 0.15); w.rotation.z = s * -0.6; }
  // neck/head
  const neck = grp(0, blocky ? 0.62 : 0.66, 0, spine); J.neck = neck;
  const head = grp(0, 0, 0, neck); J.head = head; const hs = o.headScale || 1; head.scale.setScalar(hs);
  let hy;
  if (o.type === 'robot') {
    hy = 0.2; M(box(0.3, 0.3, 0.28), skin, 0, hy, 0, head); M(box(0.24, 0.08, 0.02), stdMat(0x00e5ff, { e: 0x00e5ff, ei: 2 }), 0, hy + 0.03, 0.145, head);
    M(cyl(0.01, 0.01, 0.2), mat('chrome'), 0, hy + 0.25, 0, head); M(sph(0.035), stdMat(0xff3333, { e: 0xff0000, ei: 2 }), 0, hy + 0.36, 0, head);
    J.eyes = [];
  } else if (blocky) {
    hy = 0.2; M(box(0.36, 0.36, 0.36), skin, 0, hy, 0, head);
    for (const s of [-1, 1]) { M(box(0.08, 0.06, 0.02), mat('eyeW'), s * 0.08, hy + 0.04, 0.181, head); M(box(0.04, 0.06, 0.021), mat('eyeB'), s * 0.08 + s * 0.02, hy + 0.04, 0.183, head); }
    M(box(0.14, 0.03, 0.02), mat('eyeB'), 0, hy - 0.07, 0.181, head);
    if (o.hairStyle !== 'bald') M(box(0.38, 0.1, 0.38), hairM, 0, hy + 0.17, 0, head);
    J.eyes = [];
  } else {
    const big = o.type === 'alien' ? 1.45 : o.type === 'martian' ? 1.2 : 1;
    hy = 0.17 * big; const hd = M(sph(0.17, 24, 18), skin, 0, hy, 0, head); hd.scale.set(big * (o.type ? 1 : 0.92), big * (o.type === 'alien' ? 1.15 : 1.08), big);
    if (o.type === 'alien') {
      J.eyes = [];
      for (const s of [-1, 1]) { const e = M(sph(0.06), mat('eyeB'), s * 0.09, hy + 0.02, 0.19, head); e.scale.set(1, 1.6, 0.6); e.rotation.z = s * 0.4; J.eyes.push(e); }
      for (const s of [-1, 1]) { const a = M(cyl(0.008, 0.008, 0.22), skin, s * 0.08, hy + 0.32, 0, head); a.rotation.z = s * -0.3; M(sph(0.035), stdMat(0xaaff55, { e: 0x88ff22, ei: 1.5 }), s * 0.115, hy + 0.43, 0, head); }
    } else if (o.type === 'martian') {
      J.eyes = addEyes(head, hy + 0.05, 0.16, 0.08, 0.045);
      const e3 = addEyes(head, hy + 0.13, 0.15, 0, 0.04); J.eyes.push(...e3.slice(0, 1)); e3[1].visible = false;
      M(cyl(0.01, 0.01, 0.25), skin, 0, hy + 0.3, 0, head); M(sph(0.04), stdMat(0xffee00, { e: 0xffaa00, ei: 2 }), 0, hy + 0.43, 0, head);
    } else {
      M(cyl(0.055, 0.062, 0.12, 12), skin, 0, -0.02, -0.005, head);
      M(sph(0.085, 16, 12), skin, 0, hy - 0.06, 0.035, head).scale.set(1, 0.85, 1);
      for (const sx of [-1, 1]) { const ear = M(sph(0.026, 10, 8), skin, sx * 0.158, hy - 0.005, -0.01, head); ear.scale.set(0.5, 1, 0.75); }
      J.eyes = addEyes(head, hy + 0.025, 0.125, 0.058, 0.034, { irisColor: o.eyeColor });
      for (const [sx, e] of [[-1, J.eyes[0]], [1, J.eyes[1]]]) { const lid = M(new THREE.SphereGeometry(0.037, 14, 8, 0, TAU, 0, Math.PI * 0.5), skin, sx * 0.058, hy + 0.025, 0.125, head); lid.rotation.x = -0.35; lid.castShadow = false; lid.userData.keep = true; e.userData.lid = lid; }
      for (const sx of [-1, 1]) { const b = M(box(0.06, 0.012, 0.018), stdMat(o.hair ?? 0x2b1b10, { r: 0.9 }), sx * 0.058, hy + 0.075, 0.148, head); b.rotation.z = -sx * 0.12; }
      const nose = M(new THREE.ConeGeometry(0.022, 0.06, 10), skin, 0, hy - 0.02, 0.168, head); nose.rotation.x = Math.PI / 2 + 0.3;
      J.mouth = addMouth(head, hy - 0.072, 0.148, 0.032, stdMat(0xb5544e, { r: 0.4 })); J.mouth.userData.keep = true;
      if (o.mustache) M(box(0.12, 0.025, 0.03), hairM.color.getHex() === 0xffffff ? hairM : stdMat(o.mustacheColor ?? 0x222222), 0, hy - 0.045, 0.16, head);
      if (o.beard) { const b = M(sph(0.13), stdMat(o.beardColor ?? 0xdddddd), 0, hy - 0.12, 0.06, head); b.scale.set(1, 1.2, 0.8); }
      const hsy = o.hairStyle || 'short';
      if (hsy !== 'bald') {
        const cap = M(new THREE.SphereGeometry(0.178, 16, 10, 0, TAU, 0, Math.PI * 0.55), hairM, 0, hy + 0.005, -0.01, head);
        if (hsy === 'long') M(box(0.3, 0.35, 0.08), hairM, 0, hy - 0.12, -0.12, head);
        if (hsy === 'spiky') for (let i = 0; i < 6; i++) { const c = M(new THREE.ConeGeometry(0.04, 0.12, 5), hairM, Math.cos(i) * 0.08, hy + 0.17, Math.sin(i * 2) * 0.08 - 0.02, head); c.rotation.set(Math.sin(i * 2) * 0.5, 0, -Math.cos(i) * 0.5); }
        if (hsy === 'bun') M(sph(0.07), hairM, 0, hy + 0.15, -0.12, head);
        if (hsy === 'curly') for (let i = 0; i < 8; i++) M(sph(0.06), hairM, Math.cos(i / 8 * TAU) * 0.14, hy + 0.1, Math.sin(i / 8 * TAU) * 0.14 - 0.02, head);
        if (hsy === 'pony') { const p = M(capsule(0.04, 0.18), hairM, 0, hy + 0.06, -0.17, head); p.rotation.x = 0.5; }
      }
    }
    if (o.glasses === 'sun') { M(box(0.25, 0.05, 0.02), mat('black'), 0, hy + 0.035, 0.17, head); }
    if (o.glasses === 'round') for (const s of [-1, 1]) { const g = M(new THREE.TorusGeometry(0.035, 0.007, 6, 16), mat('black'), s * 0.06, hy + 0.03, 0.17, head); }
    if (o.earpiece) M(sph(0.02), mat('black'), 0.17, hy, 0, head);
  }
  // hat
  addHat(head, o.hat, o.hatColor, hy, blocky);
  if (o.halo) { const h = M(new THREE.TorusGeometry(0.15, 0.02, 8, 24), stdMat(0xffe680, { e: 0xffd040, ei: 2 }), 0, hy + 0.32, 0, head); h.rotation.x = Math.PI / 2; }
  // arms
  for (const s of [-1, 1]) {
    const side = s > 0 ? 'L' : 'R';
    const sh = grp(s * (blocky ? 0.33 : 0.25 * belly), blocky ? 0.58 : 0.56, 0, spine); J['sh' + side] = sh;
    if (blocky) { M(boxDown(0.16, 0.32, 0.16), shirt, 0, 0, 0, sh); }
    else { M(taperG(0.062, 0.05, 0.29), shirt, 0, 0, 0, sh); M(sph(0.062, 12, 8), shirt, 0, 0, 0, sh); }
    const el = grp(0, blocky ? -0.32 : -0.28, 0, sh); J['el' + side] = el;
    if (blocky) M(boxDown(0.15, 0.3, 0.15), o.type === 'zombie' ? skin : shirt, 0, 0, 0, el);
    else { const fm = o.longSleeve === false ? skin : shirt; M(taperG(0.048, 0.037, 0.27), fm, 0, 0, 0, el); M(sph(0.049, 10, 8), fm, 0, 0, 0, el); if (o.longSleeve !== false) M(taperG(0.04, 0.036, 0.03), skin, 0, -0.255, 0, el); }
    const hand = grp(0, blocky ? -0.3 : -0.28, 0, el); J['hand' + side] = hand;
    if (!blocky) { const hm = M(handG(), o.gloves ? stdMat(o.gloves) : skin, 0, 0.01, 0, hand); hm.scale.x = s; }
  }
  // legs
  for (const s of [-1, 1]) {
    const side = s > 0 ? 'L' : 'R';
    const hp = grp(s * (blocky ? 0.12 : 0.1), blocky ? 0 : 0.02, 0, hips); J['hip' + side] = hp;
    if (blocky) M(boxDown(0.2, 0.46, 0.2), pants, 0, 0, 0, hp); else { M(taperG(0.088, 0.064, 0.44), pants, 0, 0, 0, hp); M(sph(0.085, 12, 8), pants, 0, 0, 0, hp).scale.y = 0.7; }
    const kn = grp(0, blocky ? -0.46 : -0.44, 0, hp); J['kn' + side] = kn;
    if (blocky) M(boxDown(0.19, 0.46, 0.19), pants, 0, 0, 0, kn); else { M(taperG(0.064, 0.048, 0.41), pants, 0, 0, 0, kn); M(sph(0.064, 12, 8), pants, 0, 0, 0, kn); }
    if (!blocky) { const [tg, sg] = shoeG(); M(tg, shoes, 0, -0.475, 0, kn); M(sg, stdMat(0xf2f2f2, { r: 0.7 }), 0, -0.475, 0, kn); } else M(box(0.2, 0.06, 0.24), shoes, 0, -0.46, 0.03, kn);
  }
  // props in right hand
  const props = {};
  props.phone = M(box(0.07, 0.13, 0.015), stdMat(0x111111, { m: 0.5, r: 0.2 }), 0, -0.08, 0.05, J.handR); props.phone.visible = false;
  M(box(0.06, 0.11, 0.002), stdMat(0x66ccff, { e: 0x3399ff, ei: 1.5 }), 0, 0, 0.009, props.phone);
  const kat = grp(0, -0.05, 0.03, J.handR); kat.rotation.x = Math.PI / 2; props.katana = kat;
  M(box(0.03, 0.9, 0.008), mat('chrome'), 0, 0.55, 0, kat); M(box(0.12, 0.02, 0.05), mat('gold'), 0, 0.09, 0, kat); M(cyl(0.02, 0.02, 0.2, 8), stdMat(0x1a1a1a), 0, 0, 0, kat);
  kat.visible = false;
  if (o.cane) { const c = M(cyl(0.015, 0.015, 0.9, 8), mat('wood'), 0, -0.45, 0.05, J.handL); }
  if (o.lollipop) { const l = grp(0, -0.05, 0.05, J.handR); M(cyl(0.02, 0.02, 0.8, 6), mat('white'), 0, 0.4, 0, l); M(new THREE.CylinderGeometry(0.25, 0.25, 0.05, 20), stdMat(0xff4fa0, { e: 0x401020 }), 0, 0.85, 0, l).rotation.x = Math.PI / 2; }
  J.props = props; J.mats = { skin, shirt, pants, shoes, hair: hairM };
  if (o.scale) root.scale.setScalar(o.scale);
  root.traverse(c => { if (c.isMesh) c.receiveShadow = false; });
  mergeStatic(root);
  return J;
}


/** merge sibling meshes that share a material (per joint group) so a character costs a handful of draw calls */
export function mergeStatic(node) {
  const by = new Map();
  for (const c of node.children) if (c.isMesh && !c.userData.keep && !c.children.length && c.visible) { const k = c.material.uuid; if (!by.has(k)) by.set(k, []); by.get(k).push(c); }
  for (const list of by.values()) {
    if (list.length < 2) continue;
    const allUv = list.every(m => m.geometry.attributes.uv);
    const geos = list.map(m => { m.updateMatrix(); let g = m.geometry.clone(); g.applyMatrix4(m.matrix); if (g.index) g = g.toNonIndexed(); for (const k of Object.keys(g.attributes)) if (!(k === 'position' || k === 'normal' || (k === 'uv' && allUv))) g.deleteAttribute(k); g.morphAttributes = {}; return g; });
    const merged = mergeGeometries(geos); if (!merged) continue;
    const mesh = new THREE.Mesh(merged, list[0].material); mesh.castShadow = list.some(m => m.castShadow); mesh.receiveShadow = list.some(m => m.receiveShadow);
    node.add(mesh); for (const m of list) node.remove(m);
  }
  for (const c of node.children) if (!c.isMesh || c.children.length) mergeStatic(c);
  return node;
}

export function addHat(head, hat, color, hy = 0.17, blocky) {
  if (!hat || hat === 'none') return null;
  const c = stdMat(color ?? 0x222222, { r: 0.5 }); const y = hy + (blocky ? 0.2 : 0.13); const g = grp(0, y, 0, head); g.name = 'hat';
  switch (hat) {
    case 'crown': { const m = mat('gold'); M(cyl(0.14, 0.14, 0.08, 12), m, 0, 0.04, 0, g); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; M(new THREE.ConeGeometry(0.03, 0.08, 4), m, Math.cos(a) * 0.13, 0.12, Math.sin(a) * 0.13, g); } M(sph(0.025), stdMat(0xff1155, { e: 0x550011 }), 0, 0.05, 0.14, g); break; }
    case 'chef': M(cyl(0.12, 0.12, 0.12), mat('white'), 0, 0.05, 0, g); M(sph(0.15), mat('white'), 0, 0.17, 0, g).scale.set(1, 0.7, 1); break;
    case 'cap': M(new THREE.SphereGeometry(0.18, 14, 8, 0, TAU, 0, Math.PI / 2), c, 0, -0.04, 0, g); M(box(0.2, 0.015, 0.14), c, 0, -0.03, 0.16, g); break;
    case 'capBack': M(new THREE.SphereGeometry(0.18, 14, 8, 0, TAU, 0, Math.PI / 2), c, 0, -0.04, 0, g); M(box(0.2, 0.015, 0.14), c, 0, -0.03, -0.16, g); break;
    case 'wizard': { const w = M(new THREE.ConeGeometry(0.2, 0.5, 14), c, 0, 0.2, 0, g); w.rotation.z = 0.15; M(cyl(0.28, 0.28, 0.02, 18), c, 0, -0.03, 0, g); M(sph(0.03), stdMat(0xffee88, { e: 0xffdd44, ei: 2 }), -0.04, 0.42, 0, g); break; }
    case 'samurai': { M(new THREE.SphereGeometry(0.2, 14, 8, 0, TAU, 0, Math.PI / 2), stdMat(0x7a1010, { m: 0.6, r: 0.3 }), 0, -0.05, 0, g); for (const s of [-1, 1]) { const h = M(box(0.03, 0.22, 0.02), mat('gold'), s * 0.08, 0.12, 0.14, g); h.rotation.z = s * -0.5; } break; }
    case 'top': M(cyl(0.12, 0.12, 0.26), c, 0, 0.12, 0, g); M(cyl(0.2, 0.2, 0.02), c, 0, -0.01, 0, g); M(cyl(0.122, 0.122, 0.04), stdMat(0xaa1122), 0, 0.03, 0, g); break;
    case 'pot': { const p = M(cyl(0.15, 0.13, 0.13, 18), mat('steel'), 0, 0.04, 0, g); M(new THREE.TorusGeometry(0.15, 0.012, 6, 18), mat('steel'), 0, 0.105, 0, g).rotation.x = Math.PI / 2; for (const s of [-1, 1]) { const h = M(new THREE.TorusGeometry(0.035, 0.01, 6, 10, Math.PI), mat('black'), s * 0.17, 0.06, 0, g); h.rotation.z = s * Math.PI / 2; } M(sph(0.025), mat('black'), 0, 0.13, 0, g); break; }
    case 'beanie': M(new THREE.SphereGeometry(0.19, 14, 8, 0, TAU, 0, Math.PI / 2), c, 0, -0.05, 0, g); M(sph(0.04), mat('white'), 0, 0.14, 0, g); break;
    case 'headphones': { const t = M(new THREE.TorusGeometry(0.18, 0.02, 6, 16, Math.PI), c, 0, -0.06, 0, g); for (const s of [-1, 1]) M(cyl(0.05, 0.05, 0.05), c, s * 0.18, -0.08, 0, g).rotation.z = Math.PI / 2; break; }
    case 'helmet': M(new THREE.SphereGeometry(0.2, 14, 10), stdMat(0xffffff, { m: 0.3, r: 0.2, t: true, o: 0.35 }), 0, -0.1, 0, g); break;
  }
  return g;
}

/** The Pot (قابلمه) model with cartoon face and hopping feet */
export function buildPot(o = {}) {
  const root = new THREE.Group(); const body = grp(0, 0, 0, root);
  const color = o.color ?? 0xc9ced6; const hq = (G.Q?.level ?? 3) >= 2;
  const m = o.enamel ? new THREE.MeshPhysicalMaterial({ color, roughness: 0.18, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05 })
    : hq ? new THREE.MeshPhysicalMaterial({ color, roughness: 0.26, metalness: 1, anisotropy: 0.75, anisotropyRotation: Math.PI / 2, clearcoat: 0.3, clearcoatRoughness: 0.15 }) : stdMat(color, { r: 0.24, m: 1 });
  const inner = stdMat(o.enamel ? color : 0x8d939b, { r: 0.35, m: o.enamel ? 0.05 : 0.9 });
  // body: flat base with rounded heel, straight-ish walls, rolled rim
  const pts = [[0, 0], [0.38, 0], [0.47, 0.03], [0.515, 0.1], [0.53, 0.25], [0.535, 0.6], [0.54, 0.78], [0.565, 0.8], [0.578, 0.825], [0.565, 0.845], [0.535, 0.84]].map(([x, y]) => new THREE.Vector2(x, y));
  const pot = M(geo('potBody2', () => new THREE.LatheGeometry(pts, 48)), m, 0, 0.18, 0, body);
  M(geo('potIn2', () => new THREE.LatheGeometry([[0.525, 0.83], [0.52, 0.1], [0.0, 0.06]].map(([x, y]) => new THREE.Vector2(x, y)), 40)), inner, 0, 0.18, 0, body).castShadow = false;
  // base ring (encapsulated base)
  M(geo('potBase', () => new THREE.CylinderGeometry(0.4, 0.4, 0.02, 40)), stdMat(0x9aa0a8, { m: 1, r: 0.45 }), 0, 0.19, 0, body);
  // lid: domed steel with rim + bakelite knob on a steel collar
  const lid = grp(0, 1.02, 0, body);
  const lp = []; for (let i = 0; i <= 14; i++) { const t = i / 14; lp.push(new THREE.Vector2(0.585 * Math.cos(t * Math.PI / 2.25), 0.17 * Math.sin(t * Math.PI / 2) + (i === 0 ? -0.015 : 0))); }
  M(geo('potLid2', () => new THREE.LatheGeometry(lp.reverse(), 48)), m, 0, 0, 0, lid);
  M(geo('potLidRim', () => new THREE.TorusGeometry(0.575, 0.016, 8, 48).rotateX(Math.PI / 2)), m, 0, -0.005, 0, lid);
  M(cyl(0.06, 0.075, 0.04, 20), m, 0, 0.185, 0, lid);
  const knob = mat('black').clone(); knob.roughness = 0.35; knob.userData.shared = false;
  M(geo('potKnob', () => new THREE.LatheGeometry([[0, 0], [0.05, 0], [0.085, 0.03], [0.09, 0.06], [0.07, 0.09], [0, 0.1]].map(([x, y]) => new THREE.Vector2(x, y)), 24)), knob, 0, 0.2, 0, lid);
  // riveted steel loop handles
  for (const s of [-1, 1]) {
    const h = M(geo('potHandle', () => new THREE.TorusGeometry(0.12, 0.025, 10, 20, Math.PI)), m, s * 0.6, 0.86, 0, body); h.rotation.set(0, s > 0 ? 0 : Math.PI, -Math.PI / 2);
    for (const dz of [-1, 1]) { M(geo('potPlate', () => new THREE.BoxGeometry(0.03, 0.06, 0.05)), m, s * 0.545, 0.86, dz * 0.12, body); M(sph(0.011, 8, 6), m, s * 0.56, 0.86, dz * 0.12, body); }
  }
  if (o.dots) for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; M(sph(0.045), mat('white'), Math.cos(a) * 0.54, 0.45 + (i % 2) * 0.22, Math.sin(a) * 0.54, body).scale.set(1, 1, 0.3); }
  // face: glossy eyes with lids & brows, mouth
  const eyes = addEyes(body, 0.68, 0.47, 0.16, 0.1, { irisColor: o.eyeColor ?? 0x3d6fb6 });
  for (const [sx, e] of [[-1, eyes[0]], [1, eyes[1]]]) {
    const lid2 = M(new THREE.SphereGeometry(0.106, 18, 10, 0, TAU, 0, Math.PI * 0.5), m, sx * 0.16, 0.68, 0.47, body); lid2.rotation.x = -0.55; lid2.castShadow = false; lid2.userData.keep = true; e.userData.lid = lid2;
    const brow = M(geo('potBrow', () => new THREE.CapsuleGeometry(0.016, 0.1, 4, 8).rotateZ(Math.PI / 2)), mat('black'), sx * 0.16, 0.83, 0.5, body); brow.rotation.z = -sx * 0.15; brow.castShadow = false; brow.userData.keep = true; e.userData.brow = brow;
  }
  const mouth = addMouth(body, 0.48, 0.535, 0.09, stdMat(0x2a1010, { r: 0.4 }));
  // limbs: slim black arms with white cartoon gloves, legs with sneakers
  const feet = [];
  const limb = stdMat(0x1c1c1e, { r: 0.45 });
  for (const s of [-1, 1]) {
    const f = grp(s * 0.22, 0.2, 0, body); M(taperG(0.045, 0.04, 0.17, 10), limb, 0, 0.02, 0, f);
    const [tg, sg] = shoeG(); const sh = M(tg, stdMat(o.shoe ?? 0xd62828, { r: 0.45 }), 0, -0.17, 0.02, f); sh.scale.set(1.25, 1.25, 1.1); const so = M(sg, stdMat(0xf5f5f5, { r: 0.6 }), 0, -0.17, 0.02, f); so.scale.set(1.25, 1.25, 1.1);
    feet.push(f);
  }
  const arms = [], glove = stdMat(0xffffff, { r: 0.55 });
  for (const s of [-1, 1]) {
    const a = grp(s * 0.53, 0.55, 0, body); M(taperG(0.032, 0.028, 0.27, 10), limb, 0, 0, 0, a);
    const hnd = grp(0, -0.3, 0, a); M(sph(0.065, 14, 10), glove, 0, -0.02, 0, hnd).scale.set(1.1, 0.9, 0.75); M(cyl(0.05, 0.055, 0.045, 14), glove, 0, 0.035, 0, hnd);
    for (let k = 0; k < 3; k++) M(geo('gf', () => new THREE.CapsuleGeometry(0.018, 0.045, 3, 8)), glove, -0.03 + k * 0.03, -0.085, 0.01, hnd);
    M(geo('gt', () => new THREE.CapsuleGeometry(0.018, 0.035, 3, 8)), glove, s * 0.055, -0.03, 0.02, hnd).rotation.z = s * 0.8;
    a.rotation.z = s * 0.5; arms.push(a);
  }
  if (o.hat) addHat(lid, o.hat, o.hatColor, 0.05);
  if (o.beard) { const b = M(sph(0.2), stdMat(0xeeeeee), 0, 0.33, 0.42, body); b.scale.set(1, 1.3, 0.5); }
  if (o.halo) { const h = M(new THREE.TorusGeometry(0.35, 0.04, 8, 24), stdMat(0xffe680, { e: 0xffd040, ei: 2 }), 0, 1.55, 0, body); h.rotation.x = Math.PI / 2; }
  if (o.wings) for (const s of [-1, 1]) { const w = M(sph(0.5), stdMat(0xffffff, { e: 0xffffee, ei: 0.3 }), s * 0.75, 0.8, -0.2, body); w.scale.set(0.5, 0.9, 0.15); w.rotation.z = s * -0.5; }
  root.traverse(c => c.isMesh && c.castShadow !== false && (c.castShadow = true));
  mouth.userData.keep = true; mergeStatic(root);
  return { root, body, lid, eyes, mouth, feet, arms, mat: m, isPot: true };
}

export function animatePot(P, dt, t, moving, speed = 1, state = 'idle') {
  const hop = moving ? Math.abs(Math.sin(t * 9 * speed)) : 0;
  P.body.position.y = hop * 0.25 + (state === 'dance' ? Math.abs(Math.sin(t * 6)) * 0.3 : 0);
  P.body.rotation.z = moving ? Math.sin(t * 9 * speed) * 0.08 : state === 'dance' ? Math.sin(t * 3) * 0.25 : 0;
  P.body.rotation.y = state === 'dance' ? Math.sin(t * 2) * 0.6 : 0;
  P.lid.position.y = 1.02 + (moving ? Math.max(0, Math.sin(t * 18)) * 0.06 : 0) + (state === 'cast' ? 0.25 + Math.sin(t * 20) * 0.05 : 0);
  P.lid.rotation.z = state === 'cast' ? Math.sin(t * 12) * 0.2 : 0;
  P.feet.forEach((f, i) => { f.rotation.x = moving ? Math.sin(t * 9 * speed + i * Math.PI) * 0.7 : 0; });
  P.arms.forEach((a, i) => { const s = i ? 1 : -1; a.rotation.z = s * (state === 'cast' || state === 'dance' || state === 'cheer' ? 2.4 + Math.sin(t * 8 + i) * 0.3 : 0.5 + (moving ? Math.sin(t * 9 + i * 3) * 0.3 : Math.sin(t * 2) * 0.05)); });
  blink(P.eyes, t);
}
export function blink(eyes, t) { if (!eyes) return; const closed = (t % 3.7) < 0.12; eyes.forEach(e => { if (e.userData.lid) { e.userData.lid.rotation.x = closed ? 0.95 : -0.35; } else e.scale.y = closed ? 0.1 : 1; }); }

export function buildDog(o = {}) {
  const root = new THREE.Group(); const b = grp(0, 0.55, 0, root); const fur = stdMat(o.fur ?? 0xc68642, { r: 0.9 }); const arm = stdMat(o.armor ?? 0x4fc3ff, { m: 0.9, r: 0.25, e: o.armor ?? 0x1a66ff, ei: 0.4 });
  const torso = M(capsule(0.22, 0.45), fur, 0, 0, 0.35, b); torso.rotation.x = Math.PI / 2;
  const plate = M(capsule(0.25, 0.4), arm, 0, 0.05, 0.33, b); plate.rotation.x = Math.PI / 2; plate.scale.set(1.05, 1, 0.8);
  const head = grp(0, 0.25, 0.45, b); M(sph(0.2), fur, 0, 0, 0, head); M(box(0.16, 0.12, 0.2), fur, 0, -0.05, 0.17, head); M(sph(0.04), mat('black'), 0, -0.02, 0.28, head);
  M(sph(0.21, 12, 8), arm, 0, 0.06, -0.02, head).scale.set(1, 0.7, 1);
  const eyes = addEyes(head, 0.06, 0.15, 0.08, 0.045);
  for (const s of [-1, 1]) { const e = M(box(0.08, 0.16, 0.04), fur, s * 0.15, 0.1, -0.02, head); e.rotation.z = s * 0.5; }
  const legs = []; for (const [x, z] of [[-0.13, 0.15], [0.13, 0.15], [-0.13, -0.18], [0.13, -0.18]]) { const l = grp(x, -0.1, z + 0.18, b); M(capsule(0.06, 0.22), fur, 0, 0, 0, l); M(box(0.1, 0.06, 0.14), arm, 0, -0.33, 0.02, l); legs.push(l); }
  const tail = grp(0, 0.1, -0.15, b); M(capsule(0.04, 0.25), fur, 0, 0, 0, tail); tail.rotation.x = -2.3;
  root.traverse(c => c.isMesh && (c.castShadow = true));
  return { root, body: b, head, legs, tail, eyes };
}
export function animateDog(D, t, moving) {
  D.legs.forEach((l, i) => l.rotation.x = moving ? Math.sin(t * 12 + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * 0.7 : 0);
  D.tail.rotation.z = Math.sin(t * 14) * 0.6; D.body.position.y = 0.55 + (moving ? Math.abs(Math.sin(t * 12)) * 0.05 : 0); D.head.rotation.y = moving ? 0 : Math.sin(t * 0.8) * 0.4; blink(D.eyes, t);
}

export function buildGhost(color = 0xf6f6ff) {
  const root = new THREE.Group(); const b = grp(0, 1.2, 0, root); const m = stdMat(color, { t: true, o: 0.85, e: 0x6666aa, ei: 0.3 });
  const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(new THREE.Vector2(Math.sin(t * Math.PI * 0.55 + 0.05) * 0.5 * (t < 0.9 ? 1 : 1 + (t - 0.9) * 2), 1 - t * 1.4)); }
  const sheet = M(new THREE.LatheGeometry(pts, 20), m, 0, 0, 0, b); sheet.material.side = THREE.DoubleSide;
  for (const s of [-1, 1]) { const e = M(sph(0.08), mat('eyeB'), s * 0.15, 0.75, 0.38, b); e.scale.set(1, 1.5, 0.5); }
  const mouth = M(sph(0.08), mat('eyeB'), 0, 0.5, 0.43, b); mouth.scale.set(1, 1.3, 0.4);
  const arms = []; for (const s of [-1, 1]) { const a = M(capsule(0.08, 0.25), m, s * 0.48, 0.45, 0.1, b); a.rotation.z = s * 1.2; arms.push(a); }
  return { root, body: b, arms, mouth };
}

export function buildItem(kind) {
  const root = new THREE.Group(); let face = 0.6, fz = 0.3, w = 0.6;
  const add = (g, m, x, y, z) => M(g, m, x, y, z, root);
  switch (kind) {
    case 'fridge': add(box(0.8, 1.9, 0.7), stdMat(0xeef3f7, { r: 0.3, m: 0.3 }), 0, 0.95, 0); add(box(0.04, 0.5, 0.05), mat('chrome'), 0.3, 1.3, 0.37); add(box(0.78, 0.02, 0.02), mat('dark'), 0, 1.2, 0.36); face = 1.55; fz = 0.36; w = 0.12; break;
    case 'tv': add(box(1.3, 0.8, 0.1), mat('black'), 0, 1.2, 0); add(box(1.2, 0.7, 0.01), stdMat(0x2255aa, { e: 0x1133aa, ei: 0.8 }), 0, 1.2, 0.055); add(box(0.6, 0.6, 0.4), mat('wood'), 0, 0.3, 0); face = 1.25; fz = 0.07; w = 0.2; break;
    case 'sofa': add(box(1.8, 0.4, 0.8), stdMat(0x8b2e4a), 0, 0.3, 0); add(box(1.8, 0.6, 0.2), stdMat(0x8b2e4a), 0, 0.7, -0.3); add(box(0.2, 0.5, 0.8), stdMat(0x7a2540), -0.9, 0.45, 0); add(box(0.2, 0.5, 0.8), stdMat(0x7a2540), 0.9, 0.45, 0); face = 0.8; fz = -0.19; w = 0.25; break;
    case 'lamp': add(cyl(0.2, 0.25, 0.05), mat('dark'), 0, 0.03, 0); add(cyl(0.025, 0.025, 1.4), mat('chrome'), 0, 0.72, 0); add(cyl(0.2, 0.35, 0.4, 16), stdMat(0xffe9a8, { e: 0xffd27a, ei: 0.8, side: THREE.DoubleSide }), 0, 1.5, 0); face = 1.5; fz = 0.3; w = 0.1; break;
    case 'kettle': add(sph(0.28), mat('steel'), 0, 0.3, 0).scale.set(1, 0.9, 1); add(cyl(0.04, 0.06, 0.3), mat('steel'), 0.3, 0.38, 0).rotation.z = -0.9; add(new THREE.TorusGeometry(0.15, 0.03, 6, 12, Math.PI), mat('black'), 0, 0.55, 0); face = 0.32; fz = 0.27; w = 0.08; break;
    case 'clock': add(cyl(0.4, 0.4, 0.08, 24), mat('gold'), 0, 1.8, 0).rotation.x = Math.PI / 2; add(cyl(0.35, 0.35, 0.09, 24), mat('white'), 0, 1.8, 0).rotation.x = Math.PI / 2; face = 1.82; fz = 0.05; w = 0.1; break;
  }
  const eyes = addEyes(root, face, fz + 0.03, w, 0.07); const mouth = addMouth(root, face - 0.14, fz + 0.03, 0.06);
  return { root, eyes, mouth };
}

export function buildUFO(scale = 1) {
  const root = new THREE.Group(); const m = stdMat(0xbfc7d5, { m: 0.9, r: 0.25 });
  const disc = M(new THREE.SphereGeometry(4, 32, 12), m, 0, 0, 0, root); disc.scale.set(1, 0.25, 1);
  M(new THREE.SphereGeometry(1.8, 24, 12, 0, TAU, 0, Math.PI / 2), stdMat(0x88ffcc, { t: true, o: 0.6, e: 0x22ff99, ei: 0.4 }), 0, 0.5, 0, root);
  const lights = []; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; lights.push(M(sph(0.22), stdMat(0xffffff, { e: [0xff3355, 0x33ff99, 0x3399ff][i % 3], ei: 2.5 }), Math.cos(a) * 3.6, -0.1, Math.sin(a) * 3.6, root)); }
  const beam = M(new THREE.CylinderGeometry(1.2, 3.5, 12, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x88ffcc, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }), 0, -6.5, 0, root); beam.castShadow = false;
  root.scale.setScalar(scale); return { root, lights, beam };
}

export function buildBlob(color = 0x8a5cff) {
  const root = new THREE.Group(); const b = M(sph(0.6), stdMat(color, { r: 0.3, e: color, ei: 0.15 }), 0, 0.6, 0, root);
  const eyes = addEyes(root, 0.85, 0.45, 0.18, 0.12); const third = addEyes(root, 1.15, 0.32, 0, 0.08); third[1].visible = false;
  return { root, body: b, eyes };
}

/** compact pose animator for humanoids */
const KEYS = ['hipsY', 'spX', 'spY', 'spZ', 'nkX', 'nkY', 'shLX', 'shLZ', 'shRX', 'shRZ', 'elLX', 'elRX', 'hpLX', 'hpLZ', 'hpRX', 'hpRZ', 'knLX', 'knRX', 'rX', 'rY', 'rZ'];
export class Animator {
  constructor(J) { this.J = J; this.c = {}; this.t = {}; KEYS.forEach(k => { this.c[k] = 0; this.t[k] = 0; }); this.phase = 0; this.time = Math.random() * 10; this.acro = null; this.danceStyle = 0; }
  pose(state, speed = 0, dt = 0.016) {
    const t = this.t; KEYS.forEach(k => t[k] = 0); const T = this.time, s = Math.sin, c = Math.cos;
    switch (state) {
      case 'walk': case 'run': case 'stomp': case 'zombie': {
        const run = state === 'run'; this.phase += dt * (run ? 11 : 7) * Math.max(0.5, speed);
        const p = this.phase, A = run ? 1.0 : state === 'stomp' ? 0.7 : 0.55;
        t.hpLX = -s(p) * A; t.hpRX = s(p) * A; t.knLX = 0.08 + Math.max(0, c(p)) * A * 2.0; t.knRX = 0.08 + Math.max(0, -c(p)) * A * 2.0;
        t.shLX = s(p) * A * 0.95; t.shRX = -s(p) * A * 0.95; t.elLX = (run ? -1.35 : -0.25) - Math.max(0, -s(p)) * 0.45; t.elRX = (run ? -1.35 : -0.25) - Math.max(0, s(p)) * 0.45; t.shLZ = 0.1; t.shRZ = -0.1;
        t.hipsY = Math.abs(c(p)) * (run ? 0.07 : 0.035) - (run ? 0.05 : 0.012); t.spX = run ? 0.2 : 0.04; t.spY = s(p) * 0.09; t.nkY = -s(p) * 0.07; t.nkX = run ? -0.12 : 0;
        if (state === 'zombie') { t.shLX = t.shRX = -1.5; t.elLX = t.elRX = 0; t.spX = 0.1; t.nkX = 0.2; }
        if (state === 'stomp') { t.spX = 0.08; t.shLZ = 0.4; t.shRZ = -0.4; }
        break; }
      case 'jump': t.hpLX = -0.6; t.hpRX = 0.2; t.knLX = 1.0; t.knRX = 0.4; t.shLX = -2.4; t.shRX = -2.2; t.shLZ = 0.4; t.shRZ = -0.4; break;
      case 'fall': t.hpLX = -0.3; t.hpRX = -0.1; t.knLX = 0.6; t.knRX = 0.5; t.shLZ = 1.6 + s(T * 10) * 0.2; t.shRZ = -1.6 - s(T * 10) * 0.2; break;
      case 'fly': t.rX = 1.25; t.shRX = -2.9; t.shLX = -0.2; t.shLZ = 0.15; t.hpLX = 0.05; t.hpRX = 0.15; t.knRX = 0.3; t.nkX = -0.9; t.spX = -0.05 + s(T * 3) * 0.03; break;
      case 'hover': t.shLZ = 0.5 + s(T * 2) * 0.1; t.shRZ = -0.5 - s(T * 2) * 0.1; t.hpLX = -0.2; t.knLX = 0.4; t.knRX = 0.2; t.hipsY = s(T * 2) * 0.05; break;
      case 'swim': t.rX = 1.3; this.phase += dt * 5; t.shLX = s(this.phase) * 2.5 - 1.5; t.shRX = -s(this.phase) * 2.5 - 1.5; t.hpLX = s(this.phase * 2) * 0.4; t.hpRX = -s(this.phase * 2) * 0.4; t.nkX = -0.8; break;
      case 'sit': t.hipsY = -0.45; t.hpLX = t.hpRX = -1.5; t.knLX = t.knRX = 1.5; t.shLX = t.shRX = -0.3; t.elLX = t.elRX = -0.6; break;
      case 'drive': t.hipsY = -0.45; t.hpLX = t.hpRX = -1.4; t.knLX = t.knRX = 1.2; t.shLX = t.shRX = -1.1; t.elLX = t.elRX = -0.4; t.shLZ = 0.2; t.shRZ = -0.2; break;
      case 'cast': t.shLX = t.shRX = -1.7 + s(T * 25) * 0.05; t.shLZ = 0.35; t.shRZ = -0.35; t.spX = -0.12; t.nkX = -0.2; t.hpLX = -0.3; t.hpRX = 0.3; t.knRX = 0.3; break;
      case 'film': t.shRX = -1.45; t.elRX = -0.7; t.shRZ = 0.25; t.shLX = -0.2; t.nkX = -0.05; t.hipsY = s(T * 2) * 0.01; break;
      case 'surprised': t.shLX = t.shRX = -2.7; t.elLX = t.elRX = -1.9; t.shLZ = 0.6; t.shRZ = -0.6; t.spX = -0.15; t.hipsY = Math.abs(s(T * 8)) * 0.05; break;
      case 'wave': t.shRZ = -2.6; t.elRX = 0; t.shRX = 0; t.shLZ = 0.1; t.spZ = s(T * 6) * 0.04; t.elRX = -0.2 + s(T * 10) * 0.4; break;
      case 'cheer': t.shLZ = 2.6 + s(T * 12) * 0.3; t.shRZ = -2.6 - s(T * 12) * 0.3; t.hipsY = Math.abs(s(T * 7)) * 0.12; break;
      case 'talk': t.shRX = -0.5 + s(T * 3) * 0.3; t.elRX = -0.9; t.shLX = -0.3 + s(T * 2.3) * 0.2; t.elLX = -0.7; t.nkY = s(T * 1.3) * 0.2; t.spY = s(T * 1.1) * 0.05; break;
      case 'dance': this.dance(t, T); break;
      case 'float': t.rX = s(T) * 0.4; t.rZ = c(T * 0.8) * 0.3; t.shLZ = 1.2; t.shRZ = -1.2; t.hpLZ = 0.3; t.hpRZ = -0.3; break;
      case 'poofed': break;
      default: t.spX = s(T * 1.8) * 0.015; t.shLZ = 0.07 + s(T * 1.8) * 0.02; t.shRZ = -0.07 - s(T * 1.8) * 0.02; t.nkY = s(T * 0.4) * 0.25; t.elLX = t.elRX = -0.1;
    }
  }
  dance(t, T) {
    const s = Math.sin, b = T * 7.5;
    switch (this.danceStyle % 6) {
      case 0: t.hipsY = Math.abs(s(b)) * 0.12 - 0.05; t.shLX = -2.2 - s(b) * 0.8; t.shRX = -2.2 + s(b) * 0.8; t.knLX = t.knRX = Math.abs(s(b)) * 0.5; t.hpLX = t.hpRX = -Math.abs(s(b)) * 0.3; t.nkX = s(b * 2) * 0.15; break;
      case 1: t.shLZ = 1.4 + s(b) * 0.5; t.shRZ = -1.4 + s(b) * 0.5; t.elLX = s(b + 1) * 0.6; t.elRX = s(b + 2) * 0.6; t.spZ = s(b / 2) * 0.15; t.hpLZ = s(b / 2) * 0.1; t.hpRZ = s(b / 2) * 0.1; break;
      case 2: { const up = s(b / 2) > 0; t.shRX = up ? -2.8 : -0.3; t.shRZ = up ? -0.5 : 0.6; t.shLZ = 0.4; t.elLX = -1.5; t.spY = up ? 0.3 : -0.3; t.hpLZ = s(b) * 0.1; t.hipsY = Math.abs(s(b)) * 0.05; break; }
      case 3: { const q = Math.round(s(b / 2) * 2) / 2; t.shLZ = 1.57; t.shRZ = -1.57; t.elLX = q * -1.5; t.elRX = -q * 1.5 - 1.5; t.nkY = q * 0.6; t.spY = q * 0.2; break; }
      case 4: t.shLX = -2.5; t.shRX = -2.5; t.shLZ = 0.7 + s(b / 2) * 0.2; t.shRZ = -0.7 + s(b / 2) * 0.2; t.elLX = t.elRX = -0.5 + s(b) * 0.3; t.spZ = s(b / 2) * 0.12; t.hipsY = Math.abs(s(b / 2)) * 0.04; t.rY = (T * 1.2) % (Math.PI * 2); break;
      case 5: t.rY = (T * 6) % (Math.PI * 2); t.shLZ = 1.5; t.shRZ = -1.5; t.hipsY = 0.05; break;
    }
  }
  update(dt, state, speed) {
    this.time += dt; this.pose(state, speed, dt);
    const c = this.c, t = this.t, k = 1 - Math.exp(-dt * 14);
    for (const key of KEYS) {
      if (key === 'rY' || key === 'rX' || key === 'rZ') { let d = t[key] - c[key]; d = Math.atan2(Math.sin(d), Math.cos(d)); c[key] += d * (key === 'rY' && state === 'dance' ? 1 : k); }
      else c[key] += (t[key] - c[key]) * k;
    }
    if (this.acro) this.acroUpdate(dt);
    this.apply();
  }
  acroUpdate(dt) {
    const a = this.acro; a.t += dt; const u = clamp(a.t / a.dur, 0, 1), c = this.c, e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2, s = Math.sin;
    switch (a.name) {
      case 'backflip': c.rX = -TAU * e; c.hipsY = s(u * Math.PI) * 1.6; c.knLX = c.knRX = s(u * Math.PI) * 2; c.hpLX = c.hpRX = -s(u * Math.PI) * 1.6; c.shLX = c.shRX = -1.5; break;
      case 'frontflip': c.rX = TAU * e; c.hipsY = s(u * Math.PI) * 1.6; c.knLX = c.knRX = s(u * Math.PI) * 2; c.hpLX = c.hpRX = -s(u * Math.PI) * 1.6; break;
      case 'spin': c.rY = TAU * 2 * e; c.shLZ = 1.5; c.shRZ = -1.5; c.hipsY = s(u * Math.PI) * 0.6; break;
      case 'cartwheel': c.rZ = TAU * e; c.shLZ = 2.8; c.shRZ = -2.8; c.hpLZ = 0.6; c.hpRZ = -0.6; c.hipsY = s(u * Math.PI) * 0.6; break;
      case 'slash': { const ph = (u * 3) % 1, n = Math.floor(u * 3); c.shRX = -2.6 + ph * 2.4; c.shRZ = (n % 2 ? 0.8 : -1.2) * (1 - ph) + (n % 2 ? -0.6 : 0.6) * ph; c.elRX = -0.2; c.spY = (n % 2 ? 0.6 : -0.6) * (1 - ph * 2); c.hpLX = -0.5; c.knRX = 0.4; c.hipsY = -0.1; break; }
      case 'iai': c.hipsY = u < 0.4 ? -0.25 : -0.05; c.hpLX = -0.9; c.knLX = 0.8; c.hpRX = 0.6; c.knRX = 0.3; c.shRX = u < 0.4 ? 0.3 : -1.6; c.shRZ = u < 0.4 ? 0.6 : -1.4 + u; c.spY = u < 0.4 ? 0.5 : -0.4; break;
      case 'tornado': c.rY = TAU * 3 * e; c.hipsY = s(u * Math.PI) * 2.2; c.shRZ = -1.6; c.shLZ = 1.6; c.shRX = -0.2; c.knLX = 1; c.hpLX = -0.8; break;
      case 'kata': { const k = Math.floor(u * 4); c.hipsY = -0.2; c.hpLX = -0.8; c.knLX = 0.9; c.hpRX = 0.5; c.shRX = [-2.8, -1.6, -0.5, -1.6][k]; c.shLX = [-2.8, -1.4, -0.4, -1.4][k]; c.spY = [0, 0.5, -0.5, 0][k]; break; }
    }
    if (u >= 1) { this.acro = null; this.c.rX = this.c.rY = this.c.rZ = 0; }
  }
  play(name, dur) { this.acro = { name, t: 0, dur }; }
  apply() {
    const J = this.J, c = this.c;
    J.hips.position.y = 0.95 + c.hipsY; J.spine.rotation.set(c.spX, c.spY, c.spZ);
    if (J.neck) J.neck.rotation.set(c.nkX, c.nkY, 0);
    J.shL.rotation.set(c.shLX, 0, c.shLZ); J.shR.rotation.set(c.shRX, 0, c.shRZ); J.elL.rotation.x = c.elLX; J.elR.rotation.x = c.elRX;
    J.hipL.rotation.set(c.hpLX, 0, c.hpLZ); J.hipR.rotation.set(c.hpRX, 0, c.hpRZ); J.knL.rotation.x = c.knLX; J.knR.rotation.x = c.knRX;
    J.flip.rotation.set(c.rX, c.rY, c.rZ);
    if (J.cape) J.cape.rotation.x = 0.15 + Math.abs(c.hpLX) * 0.5;
    blink(J.eyes, this.time);
  }
}
