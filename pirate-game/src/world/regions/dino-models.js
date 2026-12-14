// Friendly cartoon dinosaurs (instanced + rigged with creatureMat: walking legs, wagging tails, nodding necks),
// prehistoric plants (cycads, tree ferns), eggs, the fossil dig site pieces. Low-poly, vertex coloured.
// Model space: +z forward, y up, feet at y = 0. Skin (aTint 1) takes the instance colour; eyes, horns, claws don't.
import * as THREE from 'three';
import { rng } from '../../core/util.js';
import { Geo, vcMat, glowMat, creatureMat, eye, PI, TAU } from './packb.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const skin = () => creatureMat('dino', 0.62);
export const DINO = { teal: 0x6cc4a1, mint: 0x9be3b8, orange: 0xf2a043, purple: 0xb07ad8, blue: 0x6aa8e8, lime: 0xb5e05a, yellow: 0xffd24a, pink: 0xff8fb1, coral: 0xff7a5a, bone: 0xf3ead2, horn: 0xfff1d0 };

// belly lighter, back spots darker (vertex colour multiplies the instance colour; >1 lightens)
function spots(seed, yMin, k = 0.78) { const r = rng(seed); const S = []; for (let i = 0; i < 9; i++) S.push([r() * 2 - 1, r(), r() * 2 - 1]); return (x, y, z, sx, sz) => { if (y < yMin) return 1.3; for (const s of S) if (Math.hypot(x / sx - s[0], z / sz - s[2]) < 0.22) return k; return 1; }; }

// ---------------------------------------------------------------- long-neck (sauropod), ~11 m long, head 9 m up
export function longneck() {
  const G = new Geo({ anim: true }); const M = skin(); const sp = spots(3, 3.0);
  G.add(M, new THREE.SphereGeometry(1, 16, 11), { p: [0, 3.9, 0], s: [2.3, 2.0, 3.6], shade: (x, y, z) => sp(x, 3.9 + y * 2, z, 1, 1) });
  // legs: front-left & back-right swing together
  for (const [x, z, sw] of [[-1.25, 2.1, 1], [1.25, 2.1, -1], [-1.3, -2.0, -1], [1.3, -2.0, 1]]) {
    G.add(M, new THREE.CylinderGeometry(0.62, 0.7, 3.4, 9), { p: [x, 1.7, z], swing: sw, pivot: [x, 3.4, z] });
    G.add(M, new THREE.CylinderGeometry(0.78, 0.8, 0.3, 9), { p: [x, 0.15, z + 0.05], color: 0xd8d8d8, swing: sw, pivot: [x, 3.4, z] });
    for (const t of [-0.35, 0, 0.35]) G.add(M, new THREE.SphereGeometry(0.17, 6, 4), { p: [x + t, 0.14, z + 0.72], color: DINO.horn, tint: 0, swing: sw, pivot: [x, 3.4, z] });
  }
  // neck + head (nods): pivot at the shoulders
  const piv = [0, 4.9, 2.6]; G.rig = { swing: 3, pivot: piv };
  G.taper(M, [V(0, 4.6, 2.4), V(0, 6.4, 4.2), V(0, 8.6, 5.4), V(0, 10.2, 6.0)], 1.05, 0.5, { seg: 14, rs: 10, caps: false, shade: (x, y) => (y < 5.6 ? 1.2 : 1) });
  G.add(M, new THREE.SphereGeometry(0.85, 14, 10), { p: [0, 10.35, 6.35], s: [1, 0.85, 1.35] });
  G.add(M, new THREE.SphereGeometry(0.62, 12, 8), { p: [0, 10.1, 7.25], s: [1, 0.7, 1], shade: () => 1.25 });
  eye(G, M, [0.55, 10.6, 6.75], [0.75, 0.15, 0.65], 0.3, { iris: 0x3a2414 }); eye(G, M, [-0.55, 10.6, 6.75], [-0.75, 0.15, 0.65], 0.3, { iris: 0x3a2414 });
  G.add(M, new THREE.TorusGeometry(0.35, 0.05, 4, 12, PI * 0.8), { p: [0, 9.95, 7.75], r: [0, 0, PI + 0.6], color: 0x6b2a2a, tint: 0 }); // smile
  for (const sd of [-1, 1]) G.add(M, new THREE.SphereGeometry(0.16, 6, 5), { p: [sd * 0.45, 9.95, 7.5], color: 0xff9aa8, tint: 0, s: [1, 0.6, 0.6] }); // blush
  G.rig = null;
  // tail (wags)
  G.taper(M, [V(0, 4.0, -3.0), V(0, 3.4, -5.5), V(0, 2.6, -8.0), V(0.6, 2.0, -10.5)], 1.1, 0.12, { seg: 12, rs: 9, swing: 2, pivot: [0, 3.9, -3.0] });
  // back plates (little rounded bumps)
  for (let i = 0; i < 6; i++) G.add(M, new THREE.SphereGeometry(0.32, 6, 4), { p: [0, 5.85 - Math.abs(i - 2) * 0.12, 1.8 - i * 0.9], s: [0.5, 1, 1], shade: () => 0.75 });
  return G.parts();
}

// ---------------------------------------------------------------- three-horn (triceratops-ish), ~4.5 m
export function trike() {
  const G = new Geo({ anim: true }); const M = skin(); const sp = spots(8, 1.2, 0.8);
  G.add(M, new THREE.SphereGeometry(1, 14, 10), { p: [0, 1.75, -0.2], s: [1.25, 1.05, 1.9], shade: (x, y, z) => sp(x, 1.75 + y, z, 1, 1) });
  for (const [x, z, sw] of [[-0.75, 0.9, 1], [0.75, 0.9, -1], [-0.8, -1.2, -1], [0.8, -1.2, 1]]) {
    G.add(M, new THREE.CylinderGeometry(0.32, 0.36, 1.3, 8), { p: [x, 0.65, z], swing: sw, pivot: [x, 1.3, z] });
    for (const t of [-0.18, 0, 0.18]) G.add(M, new THREE.SphereGeometry(0.1, 5, 4), { p: [x + t, 0.08, z + 0.35], color: DINO.horn, tint: 0, swing: sw, pivot: [x, 1.3, z] });
  }
  // head (grazes): pivot at the neck
  G.rig = { swing: 3, pivot: [0, 1.9, 1.3] };
  G.add(M, new THREE.SphereGeometry(0.75, 12, 9), { p: [0, 1.85, 2.0], s: [1, 0.9, 1.15] });
  G.add(M, new THREE.SphereGeometry(0.5, 10, 8), { p: [0, 1.55, 2.75], s: [0.9, 0.8, 1.1], shade: () => 1.25 });
  G.add(M, new THREE.ConeGeometry(0.22, 0.5, 6), { p: [0, 1.5, 3.25], r: [PI / 2, 0, 0], color: 0x8a6a4a, tint: 0 }); // beak
  // frill: half disc behind the head with a scalloped rim
  const fr = new THREE.CircleGeometry(1.35, 14, 0, PI); G.add(M, fr, { p: [0, 2.05, 1.55], r: [-0.45, 0, 0], shade: (x, y) => (Math.hypot(x, y) > 1.05 ? 0.72 : 1.08) });
  G.add(M, fr.clone().rotateY(PI), { p: [0, 2.05, 1.52], r: [-0.45, 0, 0], shade: () => 0.9 });
  for (let i = 0; i < 7; i++) { const a = (i + 0.5) / 7 * PI; G.add(M, new THREE.SphereGeometry(0.16, 6, 4), { p: [Math.cos(a) * 1.35, 2.05 + Math.sin(a) * 1.35 * Math.cos(0.45), 1.55 - Math.sin(a) * 1.35 * Math.sin(0.45)], color: DINO.yellow, tint: 0 }); }
  // horns
  for (const sd of [-1, 1]) G.add(M, new THREE.ConeGeometry(0.13, 0.85, 7), { p: [sd * 0.38, 2.45, 2.35], r: [0.9, 0, -sd * 0.25], color: DINO.horn, tint: 0 });
  G.add(M, new THREE.ConeGeometry(0.1, 0.4, 6), { p: [0, 1.95, 3.05], r: [0.6, 0, 0], color: DINO.horn, tint: 0 });
  eye(G, M, [0.42, 2.05, 2.55], [0.8, 0.15, 0.6], 0.2); eye(G, M, [-0.42, 2.05, 2.55], [-0.8, 0.15, 0.6], 0.2);
  for (const sd of [-1, 1]) G.add(M, new THREE.SphereGeometry(0.11, 6, 4), { p: [sd * 0.4, 1.68, 2.85], color: 0xff9aa8, tint: 0, s: [1, 0.6, 0.6] });
  G.rig = null;
  G.taper(M, [V(0, 1.8, -1.9), V(0, 1.4, -3.0), V(0.2, 0.9, -4.0)], 0.6, 0.08, { seg: 8, rs: 8, swing: 2, pivot: [0, 1.75, -1.9] });
  return G.parts();
}

// ---------------------------------------------------------------- little runner (bipedal), ~1.5 m tall
export function runner() {
  const G = new Geo({ anim: true }); const M = skin();
  G.add(M, new THREE.SphereGeometry(1, 12, 9), { p: [0, 1.0, 0], r: [-0.35, 0, 0], s: [0.42, 0.45, 0.7], shade: (x, y) => (y < -0.2 ? 1.35 : 1) });
  for (const [x, sw] of [[-0.22, 1], [0.22, -1]]) {
    G.add(M, new THREE.CylinderGeometry(0.11, 0.08, 0.85, 6), { p: [x, 0.45, 0.02], swing: sw, pivot: [x, 0.85, 0] });
    G.add(M, new THREE.SphereGeometry(0.14, 6, 4), { p: [x, 0.06, 0.12], s: [1, 0.5, 1.6], color: 0xffcf7a, tint: 0, swing: sw, pivot: [x, 0.85, 0] });
  }
  for (const sd of [-1, 1]) G.add(M, new THREE.CylinderGeometry(0.05, 0.04, 0.35, 5), { p: [sd * 0.25, 1.05, 0.45], r: [1.0, 0, 0] });
  G.rig = { swing: 3, pivot: [0, 1.25, 0.45] };
  G.taper(M, [V(0, 1.15, 0.4), V(0, 1.45, 0.62), V(0, 1.6, 0.7)], 0.22, 0.17, { seg: 4, rs: 7, caps: false });
  G.add(M, new THREE.SphereGeometry(0.33, 12, 9), { p: [0, 1.72, 0.82], s: [1, 0.9, 1.1] });
  G.add(M, new THREE.SphereGeometry(0.22, 8, 6), { p: [0, 1.62, 1.08], s: [0.95, 0.75, 1], shade: () => 1.3 });
  eye(G, M, [0.17, 1.83, 1.0], [0.55, 0.2, 0.8], 0.13); eye(G, M, [-0.17, 1.83, 1.0], [-0.55, 0.2, 0.8], 0.13);
  G.add(M, new THREE.ConeGeometry(0.08, 0.25, 5), { p: [0, 2.05, 0.75], r: [-0.4, 0, 0], color: DINO.coral, tint: 0 }); // little crest
  G.add(M, new THREE.ConeGeometry(0.07, 0.2, 5), { p: [0, 2.0, 0.6], r: [-0.7, 0, 0], color: DINO.coral, tint: 0 });
  G.rig = null;
  G.taper(M, [V(0, 1.0, -0.55), V(0, 1.05, -1.2), V(0, 1.2, -1.8)], 0.22, 0.04, { seg: 6, rs: 6, swing: 2, pivot: [0, 1.0, -0.5] });
  return G.parts();
}

// ---------------------------------------------------------------- pterosaur, wingspan ~5 m (flaps about the body axis)
export function ptero() {
  const G = new Geo({ anim: true }); const M = skin();
  G.add(M, new THREE.SphereGeometry(1, 10, 7), { p: [0, 0, 0], s: [0.32, 0.3, 0.95] });
  G.add(M, new THREE.SphereGeometry(0.28, 9, 7), { p: [0, 0.2, 0.95] });
  G.add(M, new THREE.ConeGeometry(0.12, 0.9, 6), { p: [0, 0.12, 1.55], r: [PI / 2, 0, 0], color: 0xffc04a, tint: 0 });
  G.add(M, new THREE.ConeGeometry(0.12, 0.7, 5), { p: [0, 0.42, 0.55], r: [-1.1, 0, 0] });
  eye(G, M, [0.16, 0.3, 1.08], [0.7, 0.2, 0.6], 0.1); eye(G, M, [-0.16, 0.3, 1.08], [-0.7, 0.2, 0.6], 0.1);
  for (const sd of [-1, 1]) {
    const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute([sd * 0.2, 0, 0.45, sd * 2.6, 0.1, -0.1, sd * 0.2, 0, -0.55, sd * 0.2, 0.02, 0.45, sd * 0.2, 0.02, -0.55, sd * 2.6, 0.12, -0.1], 3)); w.computeVertexNormals();
    G.add(M, w, { swing: 4, pivot: [0, 0, 0], shade: (x) => 1 - Math.abs(x) * 0.08 });
  }
  G.add(M, new THREE.ConeGeometry(0.1, 0.8, 5), { p: [0, 0, -1.2], r: [-PI / 2, 0, 0] });
  return G.parts();
}

// ---------------------------------------------------------------- plants
export function cycad(seed) {
  const G = new Geo(); const r = rng(seed); const M = vcMat(0.8); const h = 1.6 + r() * 0.6;
  const bark = new THREE.Color(0x7a5a3a), bark2 = new THREE.Color(0x5e4428);
  G.add(M, new THREE.CylinderGeometry(0.35, 0.5, h, 8, 6), { p: [0, h / 2, 0], paint: (x, y) => (Math.sin(y * 14) > 0 ? bark : bark2) });
  const fr = new THREE.PlaneGeometry(0.7, 2.6, 1, 4).translate(0, 1.3, 0); const fp = fr.attributes.position;
  for (let i = 0; i < fp.count; i++) { const y = fp.getY(i); const w = 1 - Math.pow(y / 2.6, 2) * 0.85; fp.setXYZ(i, fp.getX(i) * w, y, -Math.pow(y / 2.6, 2) * 1.2 + Math.abs(fp.getX(i)) * 0.5); }
  fr.computeVertexNormals();
  for (let i = 0; i < 11; i++) { const a = i / 11 * TAU + r() * 0.3; G.add(vcMat(0.75, { side: THREE.DoubleSide }), fr, { p: [0, h - 0.05, 0], r: [0.75 + r() * 0.35, a, 0], paint: (x, y) => new THREE.Color(0x3f8f2e).lerp(new THREE.Color(0x8ccf4a), y / 2.6) }); }
  G.add(M, new THREE.SphereGeometry(0.3, 8, 6), { p: [0, h + 0.15, 0], color: 0xd9822b });
  return G.parts();
}
export function treeFern(seed) {
  const G = new Geo(); const r = rng(seed); const h = 4 + r() * 2.5; const M = vcMat(0.85);
  const pts = [V(0, 0, 0), V(0.3, h * 0.5, 0.1), V(0.1, h, -0.2)];
  G.tube(M, pts, 0.22, { seg: 8, rs: 6, color: 0x5a4030 });
  const fr = new THREE.PlaneGeometry(1.0, 3.6, 1, 5).translate(0, 1.8, 0); const fp = fr.attributes.position;
  for (let i = 0; i < fp.count; i++) { const y = fp.getY(i); const w = Math.sin((y / 3.6) * PI) * 0.9 + 0.1; fp.setXYZ(i, fp.getX(i) * w, y * 0.8, -Math.pow(y / 3.6, 2) * 2.2); }
  fr.computeVertexNormals();
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + r() * 0.4; G.add(vcMat(0.8, { side: THREE.DoubleSide }), fr, { p: [0.1, h, -0.2], r: [0.35 + r() * 0.3, a, 0], paint: (x, y) => new THREE.Color(0x2f7a2a).lerp(new THREE.Color(0x7cc443), y / 3.0) }); }
  return G.parts();
}

// ---------------------------------------------------------------- eggs, nest, bones
// spotted egg (1 m tall) into a Geo
export function egg(G, x, y, z, s = 1, col = 0xfff4dc, spot = 0x7ac0a8, seed = 1) {
  const r = rng(seed); const S = []; for (let i = 0; i < 12; i++) S.push(new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize());
  const cA = new THREE.Color(col), cB = new THREE.Color(spot); const g = new THREE.SphereGeometry(0.5, 12, 10); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const yy = p.getY(i); p.setY(i, yy * (yy > 0 ? 1.35 : 1.1)); }
  g.computeVertexNormals();
  G.add(vcMat(0.45), g, { p: [x, y + 0.55 * s, z], s, paint: (px, py, pz) => { _v.set(px, py, pz).normalize(); for (const d of S) if (_v.dot(d) > 0.93) return cB; return cA; } });
}
const _v = new THREE.Vector3();
// bone (dog-bone shape) along a -> b, radius r
export function bone(G, m, a, b, r, col = 0xf1e6c8) {
  G.tube(m, [a, a.clone().lerp(b, 0.5), b], r, { seg: 4, rs: 6, color: col });
  const d = b.clone().sub(a).normalize(); const sd = new THREE.Vector3(-d.z, 0, d.x).normalize().multiplyScalar(r * 0.9);
  for (const e of [a, b]) for (const k of [-1, 1]) G.sph(m, r * 1.35, e.x + sd.x * k, e.y + sd.y * k, e.z + sd.z * k, { color: col, ws: 7, hs: 5 });
}
export const lavaMat = () => glowMat('lava', 1.6, 2.6, { roughness: 0.6 });
