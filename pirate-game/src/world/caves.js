// Cave interiors: one continuous, noise-carved cavern per cave (an arch lofted along a path, so chambers and
// tunnels never intersect), a pebbly floor, wall colliders, warm/cool lights and themed props.
//   cave_skull     – the laughing skull's treasure grotto (gold heaps, candles, a fake-coin spring trap)
//   cave_rock      – smugglers' hideout under the volcano (crates, lanterns, lava cracks, a bat trap)
//   cave_waterfall – glowing pool behind the falls, ancient altar with a map, a giant drip trap
//   cave_crystal   – long crystal gallery; the beam puzzle (prisms + barrier) is added by the interior system
// Local coordinates: entrance at +Z (z≈2), the cave runs toward −Z, floor y = 0.
import * as THREE from 'three';
import { mat } from '../core/materials.js';
import { rockTexture } from '../core/textures.js';
import { rng, clamp, lerp, TAU, smoothstep } from '../core/util.js';
import { Kit, lumpGeo, barrelAt, crateAt, sack, coil, crystalCluster, vine, lanternGeo, flameGeo, n3 } from '../models/buildings.js';

const PI = Math.PI;

const STYLE = {
  skull: { rock: [0xb09c84, 0x7e6c5a], floor: 0x9a866e, bg: 0x120c08, fog: 0x1a120a, amb: { sky: 0xffd8a8, ground: 0x3a2818, intensity: 1.15 }, len: 34, label: 'خروج از غار جمجمه' },
  rock: { rock: [0x9a8074, 0x66504a], floor: 0x806a5e, bg: 0x140806, fog: 0x200c06, amb: { sky: 0xffb890, ground: 0x401810, intensity: 1.1 }, len: 32, label: 'خروج از غار قاچاقچی‌ها' },
  waterfall: { rock: [0x84a8a2, 0x557070], floor: 0x7a9284, bg: 0x061214, fog: 0x0a1c20, amb: { sky: 0xa8f0ff, ground: 0x1a3a30, intensity: 1.15 }, len: 30, label: 'خروج از پشت آبشار' },
  crystal: { rock: [0x8478a8, 0x52466e], floor: 0x6a5e88, bg: 0x0a0814, fog: 0x140f26, amb: { sky: 0xd8c8ff, ground: 0x241a40, intensity: 1.15 }, len: 30, label: 'خروج از غار بلورها' },
};
// width / height keyframes along −z (z, width, height); smooth in between
const PROFILES = {
  skull: [[2, 4.2, 4.2], [-3, 4.6, 4.6], [-7, 9, 6.5], [-14, 11, 7.5], [-19, 5, 4.6], [-23, 4.6, 4.4], [-27, 10, 7], [-32, 9, 6], [-34, 4, 4]],
  rock: [[2, 4.0, 4.0], [-4, 4.4, 4.4], [-9, 10, 6.2], [-16, 10.5, 6.5], [-20, 4.6, 4.4], [-24, 9, 6], [-30, 8, 5.5], [-32, 4, 4]],
  waterfall: [[2, 4.6, 4.6], [-3, 6, 5.5], [-9, 12, 8], [-17, 13, 8.5], [-23, 8, 6], [-28, 7, 5], [-30, 4, 4]],
  // crystal: wide hall for the prisms, a narrow neck at the barrier (chest z −22 → barrier z −19.8), chest chamber
  crystal: [[2, 4.4, 4.4], [-2, 5, 5], [-5, 9.5, 7], [-16, 9.5, 7.5], [-18.6, 3.3, 4.2], [-20.8, 3.3, 4.2], [-22.6, 8, 6], [-27, 7, 5], [-30, 4, 4]],
};
const CURVE = { skull: [1.6, 0.11], rock: [-1.8, 0.1], waterfall: [1.2, 0.13], crystal: [0, 0] };

function profileAt(P, z) {
  if (z >= P[0][0]) return { w: P[0][1], h: P[0][2] };
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1];
    if (z <= a[0] && z >= b[0]) { const t = smoothstep(0, 1, (a[0] - z) / (a[0] - b[0])); return { w: lerp(a[1], b[1], t), h: lerp(a[2], b[2], t) }; }
  }
  const l = P[P.length - 1]; return { w: l[1], h: l[2] };
}

let _rockMat = null, _floorMat = null;
function rockMat() { return _rockMat || (_rockMat = mat('cave:rock', () => new THREE.MeshStandardMaterial({ vertexColors: true, map: rockTexture(0xeeeae4, 47), roughness: 0.95, side: THREE.DoubleSide }))); }
function floorMat() { return _floorMat || (_floorMat = mat('cave:floor', () => new THREE.MeshStandardMaterial({ vertexColors: true, map: rockTexture(0xf2eee8, 53), roughness: 1 }))); }

// ---------------------------------------------------------------- the carved shell
function buildShell(style, seed) {
  const S = STYLE[style], P = PROFILES[style], [amp, freq] = CURVE[style];
  const z0 = 2.2, z1 = -S.len, step = 0.7, M = 26;
  const cx = (z) => amp * Math.sin((z - z0) * freq) * smoothstep(0, 1, (z0 - z) / 6);
  const rings = []; for (let z = z0; z >= z1 - 1e-6; z -= step) rings.push(z);
  const N = rings.length;
  const pos = [], col = [], uv = [], floorPos = [], floorCol = [], floorUv = [];
  const c1 = new THREE.Color(S.rock[0]), c2 = new THREE.Color(S.rock[1]), cf = new THREE.Color(S.floor), tmp = new THREE.Color();
  const frames = [];
  for (let i = 0; i < N; i++) {
    const z = rings[i]; const x = cx(z); const dz = -step, dx = cx(z - 0.01) - cx(z + 0.01);
    const yaw = Math.atan2(dx * (step / 0.02), dz); // path direction
    const rx = Math.cos(yaw), rz = -Math.sin(yaw); // right vector (perpendicular in XZ)
    let { w, h } = profileAt(P, z); if (i === N - 1) { w *= 0.5; h *= 0.6; }
    frames.push({ x, z, yaw, rx, rz, w, h });
    for (let j = 0; j <= M; j++) {
      const th = j / M * PI; // 0 = right floor, PI = left floor
      const ct = Math.cos(th), st = Math.sin(th);
      let lx = Math.sign(ct) * Math.pow(Math.abs(ct), 0.75) * w / 2; let ly = Math.pow(st, 0.7) * h;
      if (j === 0 || j === M) ly = -0.35;
      const nx = (Math.cos(th) * 0.9), ny = Math.sin(th) * 0.9; // outward-ish direction for displacement
      const wx = x + rx * lx, wz = z + rz * lx;
      const n = n3(wx * 0.35 + seed, ly * 0.45, wz * 0.35) + 0.5 * n3(wx * 0.9, ly * 1.1 + seed, wz * 0.9);
      const d = n * Math.min(1.1, Math.min(w, h) * 0.12) * (j === 0 || j === M ? 0.3 : 1);
      const px = wx + rx * nx * d, py = Math.max(-0.35, ly + ny * d), pz = wz + rz * nx * d;
      pos.push(px, py, pz); uv.push(j / M * (w + h) * 0.35, -z * 0.35);
      const k = clamp(0.5 + n * 0.9, 0, 1); tmp.copy(c2).lerp(c1, k);
      const ao = clamp(0.55 + py * 0.18, 0.55, 1.08) * (0.85 + 0.15 * Math.abs(ct));
      tmp.multiplyScalar(ao); col.push(tmp.r, tmp.g, tmp.b);
    }
    // floor strip (9 points across, tiny pebbly bumps)
    for (let j = 0; j <= 8; j++) {
      const lx = (j / 8 - 0.5) * (w + 0.4); const wx = x + rx * lx, wz = z + rz * lx;
      const b = n3(wx * 1.3, seed, wz * 1.3);
      floorPos.push(wx, 0.015 + Math.max(0, b) * 0.05, wz); floorUv.push(wx * 0.5, wz * 0.5);
      tmp.copy(cf).multiplyScalar(0.8 + b * 0.35 - Math.abs(j / 8 - 0.5) * 0.25); floorCol.push(tmp.r, tmp.g, tmp.b);
    }
  }
  const idx = [];
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + 1, c = a + M + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  // close the far end with a fan to a recessed centre point
  { const last = frames[N - 1]; const ci = pos.length / 3; pos.push(last.x, last.h * 0.45, last.z - 1.2); uv.push(0, 0); tmp.copy(c2).multiplyScalar(0.6); col.push(tmp.r, tmp.g, tmp.b); const base = (N - 1) * (M + 1); for (let j = 0; j < M; j++) idx.push(base + j, ci, base + j + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // make the faces point into the cave (camera inside sees them; outside, they cull away)
  { const n = g.attributes.normal; const top = 1 * (M + 1) + M / 2; if (n.getY(top) > 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); } }
  const shell = new THREE.Mesh(g, rockMat()); shell.receiveShadow = true;
  const fidx = []; for (let i = 0; i < N - 1; i++) for (let j = 0; j < 8; j++) { const a = i * 9 + j, b = a + 1, c = a + 9, d = c + 1; fidx.push(a, b, c, b, d, c); }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(floorPos, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(floorCol, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(floorUv, 2)); fg.setIndex(fidx); fg.computeVertexNormals();
  if (fg.attributes.normal.getY(0) < 0) { for (let i = 0; i < fidx.length; i += 3) { const t = fidx[i + 1]; fidx[i + 1] = fidx[i + 2]; fidx[i + 2] = t; } fg.setIndex(fidx); fg.computeVertexNormals(); }
  const floor = new THREE.Mesh(fg, floorMat()); floor.receiveShadow = true;
  // wall colliders along both sides + end caps
  const colliders = [];
  for (let i = 0; i < N - 1; i++) {
    const a = frames[i], b = frames[i + 1]; const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2; const w = Math.min(a.w, b.w) / 2 - 0.25;
    const yaw = Math.atan2(b.x - a.x, b.z - a.z); const rx = Math.cos(yaw), rz = -Math.sin(yaw); const L = Math.hypot(b.x - a.x, b.z - a.z) + 0.25;
    for (const s of [-1, 1]) colliders.push({ type: 'box', x: mx + rx * s * (w + 0.4), y: 3, z: mz + rz * s * (w + 0.4), w: 0.8, h: 10, d: L, rot: yaw });
  }
  colliders.push({ type: 'box', x: frames[0].x, y: 3, z: z0 + 0.6, w: 8, h: 10, d: 0.8, rot: 0 });
  colliders.push({ type: 'box', x: frames[N - 1].x, y: 3, z: z1 - 0.2, w: 8, h: 10, d: 0.8, rot: 0 });
  colliders.push({ type: 'box', x: 0, y: -0.25, z: (z0 + z1) / 2, w: 40, h: 0.5, d: S.len + 6, rot: 0 });
  // daylight at the mouth
  const day = new THREE.Mesh(new THREE.CircleGeometry(3.2, 20), mat('cave:day:' + style, () => new THREE.MeshBasicMaterial({ color: style === 'waterfall' ? 0xcff6ff : 0xfff1cf, fog: false })));
  day.position.set(frames[0].x, 1.8, z0 + 0.25); day.rotation.y = PI; day.scale.set(1, 0.85, 1);
  const minH = Math.min(...frames.slice(0, N - 1).map((f) => f.h));
  return { shell, floor, colliders, frames, cx, day, ceiling: Math.max(3.4, minH - 0.4), at: (z) => { const p = profileAt(P, z); return { x: cx(z), w: p.w, h: p.h }; } };
}

function plight(color, intensity, dist, x, y, z) { intensity *= 2.2; dist *= 1.45; const l = new THREE.PointLight(color, intensity, dist, 1.3); l.position.set(x, y, z); l.castShadow = false; l.userData.base = intensity; return l; }
const flick = (l, t, a = 0.15) => { l.intensity = l.userData.base * (1 - a + a * (0.6 * Math.sin(t * 13) * Math.sin(t * 7.3) + 0.4 * Math.sin(t * 3.1 + 1))); };

// rock lumps along the walls so the floor/wall seam reads as boulders
function wallBoulders(k, sh, n, colA, colB, out) {
  const r = k.r;
  for (let i = 0; i < n; i++) {
    const z = 1 - r() * (sh.frames.length * 0.7 - 2); const p = sh.at(z); const s = r() < 0.5 ? -1 : 1; const ss = 0.35 + r() * 0.6;
    k.add('rock', lumpGeo(ss, 900 + i, 1, 0.3), { p: [p.x + s * (p.w / 2 - 0.35), ss * 0.35, z], s: [1, 0.75, 1], color: r() < 0.5 ? colA : colB, jit: 0.06 });
    if (ss > 0.5) out.col.push({ type: 'cyl', x: p.x + s * (p.w / 2 - 0.35), y: 0, z, r: ss * 0.8, h: ss * 1.2 });
  }
}
function stalactites(k, sh, n, col, glow = null) {
  const r = k.r;
  for (let i = 0; i < n; i++) {
    const z = 0 - r() * (sh.frames.length * 0.7 - 3); const p = sh.at(z); const x = p.x + (r() - 0.5) * p.w * 0.55; const L = 0.4 + r() * 1.1;
    k.add(glow && r() < 0.35 ? glow : 'rock', new THREE.ConeGeometry(0.12 + r() * 0.16, L, 6), { p: [x, p.h * 0.93 - L / 2, z], r: [PI, 0, 0], color: col, jit: 0.05 });
    if (r() < 0.4) k.add('rock', new THREE.ConeGeometry(0.16 + r() * 0.12, 0.3 + r() * 0.5, 6), { p: [x + 0.2, 0.2, z + 0.15], color: col, jit: 0.05 });
  }
}
function candle(k, x, y, z, h = 0.22) { k.cyl('paint', 0.04, 0.045, h, x, y + h / 2, z, { color: 0xfff3dc, seg: 7 }); flameGeo(k, x, y + h, z, 0.09); }
function goldHeap(k, x, z, s, seed) {
  const r = rng(seed);
  k.add('gold', new THREE.SphereGeometry(s, 12, 6, 0, TAU, 0, PI / 2), { p: [x, 0, z], s: [1.25, 0.55, 1] });
  for (let i = 0; i < 18; i++) { const a = r() * TAU, d = r() * s * 1.2; k.add('gold', new THREE.CylinderGeometry(0.07, 0.07, 0.02, 10), { p: [x + Math.cos(a) * d, 0.02 + r() * 0.03 + Math.max(0, (s - d) * 0.5), z + Math.sin(a) * d], r: [(r() - 0.5) * 0.8, 0, (r() - 0.5) * 0.8] }); }
  for (let i = 0; i < 3; i++) k.add(k.M.crystal([0xe63946, 0x2ec4b6, 0x4361ee][i]), new THREE.OctahedronGeometry(0.1 + r() * 0.05, 0), { p: [x + (r() - 0.5) * s, s * 0.45, z + (r() - 0.5) * s * 0.6], r: [r(), r(), r()] });
}

// ---------------------------------------------------------------- per-cave dressing
function dressSkull(k, sh, out) {
  const r = k.r;
  wallBoulders(k, sh, 26, 0x8a7a68, 0x6a5a4a, out); stalactites(k, sh, 30, 0x9a8a76);
  // first chamber: pirate camp with barrels, a table with candles and a map, a funny skull throne
  const a = sh.at(-12);
  barrelAt(k, a.x - a.w / 2 + 1.3, 0, -9.5); barrelAt(k, a.x - a.w / 2 + 1.5, 0, -11, { ry: 0.6 }); crateAt(k, a.x + a.w / 2 - 1.4, 0, -10.5, 0.9, 0.3); crateAt(k, a.x + a.w / 2 - 1.5, 0.9, -10.4, 0.7, 0.9);
  out.col.push({ type: 'cyl', x: a.x - a.w / 2 + 1.4, y: 0, z: -10.2, r: 1.0, h: 1.2 }, { type: 'box', x: a.x + a.w / 2 - 1.45, y: 0.8, z: -10.5, w: 1.1, h: 1.6, d: 1.1, rot: 0.3 });
  k.box('wood', 2.2, 0.12, 1.2, a.x + 1.2, 0.85, -13.5, { color: 0x8a5a33 }); for (const [dx, dz] of [[-0.95, -0.5], [0.95, -0.5], [-0.95, 0.5], [0.95, 0.5]]) k.box('wood', 0.12, 0.85, 0.12, a.x + 1.2 + dx, 0.42, -13.5 + dz, { color: 0x6b4226 });
  out.col.push({ type: 'box', x: a.x + 1.2, y: 0.45, z: -13.5, w: 2.3, h: 0.9, d: 1.3, rot: 0 });
  for (const dx of [-0.7, 0.1, 0.8]) candle(k, a.x + 1.2 + dx, 0.91, -13.3 + dx * 0.2, 0.15 + r() * 0.12);
  k.add('paint', new THREE.PlaneGeometry(0.9, 0.6), { p: [a.x + 1.3, 0.92, -13.7], r: [-PI / 2, 0, 0.2], color: 0xe8d4a0 });
  // the skull throne (big carved skull you can sit next to)
  { const tx = a.x - 2.4, tz = -16.4; k.add('stone', new THREE.SphereGeometry(1.05, 14, 10), { p: [tx, 1.35, tz], s: [1, 0.95, 0.9], color: 0xf2e8d4 }); k.box('stone', 1.2, 0.5, 0.9, tx, 0.45, tz + 0.3, { color: 0xe8dcc4 });
    for (const s of [-1, 1]) k.add('black', new THREE.SphereGeometry(0.26, 10, 8), { p: [tx + s * 0.38, 1.5, tz + 0.78], s: [1, 1.2, 0.4] });
    k.add('black', new THREE.SphereGeometry(0.42, 12, 6, 0, TAU, PI / 2, PI / 2), { p: [tx, 0.95, tz + 0.66], s: [1, 0.6, 0.4] }); for (let i = -2; i <= 2; i++) k.box('stone', 0.12, 0.14, 0.06, tx + i * 0.15, 0.98, tz + 0.82, { color: 0xffffff });
    k.add('paint', new THREE.ConeGeometry(0.5, 0.8, 12), { p: [tx + 0.2, 2.55, tz], r: [0, 0, -0.3], color: 0xff5ca8 }); k.sph('paint', 0.1, tx + 0.42, 2.9, tz, { color: 0xffe066 });
    out.col.push({ type: 'cyl', x: tx, y: 0, z: tz, r: 1.1, h: 2.4 }); }
  // treasure room at the end: gold heaps + the chest
  const b = sh.at(-29); goldHeap(k, b.x - 2.6, -30.2, 1.1, 5); goldHeap(k, b.x + 2.8, -29.4, 0.9, 6); goldHeap(k, b.x + 0.4, -31.6, 0.8, 7);
  out.col.push({ type: 'cyl', x: b.x - 2.6, y: 0, z: -30.2, r: 1.2, h: 0.6 }, { type: 'cyl', x: b.x + 2.8, y: 0, z: -29.4, r: 1.0, h: 0.5 });
  out.spots.chest = { x: b.x, y: 0, z: -28.6, rot: 0 };
  for (const [x, z] of [[b.x - 3.4, -27.5], [b.x + 3.6, -27.8], [b.x - 1.2, -31.8]]) { candle(k, x, 0, z, 0.3); candle(k, x + 0.2, 0, z + 0.1, 0.18); }
  // fake coin pile (spring trap) in the narrow tunnel
  const t = sh.at(-21.5); goldHeap(k, t.x, -21.5, 0.45, 8); out.zones.push({ type: 'trap', kind: 'spring', x: t.x, y: 0, z: -21.5, w: 1.6, d: 1.6, rot: 0 });
  // lights
  out.lights.push(plight(0xffa050, 9, 14, a.x + 1, 2.6, -13), plight(0xffb060, 6, 11, 0, 2.4, -3), plight(0xffd070, 11, 14, b.x, 3, -29), plight(0xff9a40, 4, 9, t.x, 2.2, -21));
  out.flicker = true;
}

function dressRock(k, sh, out) {
  const r = k.r;
  wallBoulders(k, sh, 30, 0x6e5a52, 0x4a3a34, out); stalactites(k, sh, 24, 0x7a665c);
  // glowing lava cracks along the floor edges
  const lava = mat('cave:lava', () => new THREE.MeshBasicMaterial({ color: 0xff6a1a }));
  for (let i = 0; i < 9; i++) { const z = -6 - i * 2.6; const p = sh.at(z); const s = i % 2 ? 1 : -1; k.add(lava, new THREE.PlaneGeometry(0.22, 1.8 + r() * 1.2), { p: [p.x + s * (p.w / 2 - 0.9), 0.04, z], r: [-PI / 2, 0, (r() - 0.5) * 0.8], uv: false }); }
  // smugglers' stash
  const a = sh.at(-12.5);
  for (let i = 0; i < 4; i++) crateAt(k, a.x - a.w / 2 + 1.3 + (i % 2) * 1.0, 0, -9.5 - Math.floor(i / 2) * 1.1, 0.9, r() * 0.4);
  crateAt(k, a.x - a.w / 2 + 1.8, 0.9, -10.0, 0.75, 0.5);
  out.col.push({ type: 'box', x: a.x - a.w / 2 + 1.8, y: 0.9, z: -10.1, w: 2.2, h: 1.8, d: 2.4, rot: 0 });
  for (let i = 0; i < 3; i++) barrelAt(k, a.x + a.w / 2 - 1.3, 0, -11 - i * 1.0, { ry: r() }); out.col.push({ type: 'box', x: a.x + a.w / 2 - 1.3, y: 0.6, z: -12, w: 1.1, h: 1.2, d: 3.2, rot: 0 });
  for (let i = 0; i < 4; i++) sack(k, a.x - 0.8 + i * 0.5, 0, -15.5 - (i % 2) * 0.4, [0xd8c08a, 0xc8b07a, 0xb89a6a][i % 3]);
  coil(k, a.x + 1.6, 0, -14.2); coil(k, a.x + 2.1, 0, -14.6, 0.28);
  // old rowboat upside down
  k.add('wood', new THREE.SphereGeometry(1, 14, 8, 0, TAU, 0, PI / 2), { p: [a.x - 1.5, 0.05, -18.2 + 0.5], s: [0.9, 0.5, 2.1], r: [PI, 0.3, 0], color: 0x7a4a2a }); out.col.push({ type: 'box', x: a.x - 1.5, y: 0.25, z: -17.7, w: 1.8, h: 0.55, d: 4, rot: 0.3 });
  // lanterns on posts
  for (const [x, z] of [[a.x + 3.2, -8.5], [a.x - 3.0, -14], [sh.at(-27).x + 2.6, -27]]) { k.box('wood', 0.12, 2.2, 0.12, x, 1.1, z, { color: 0x5a3a22 }); k.box('wood', 0.5, 0.08, 0.08, x - 0.2, 2.15, z, { color: 0x5a3a22 }); lanternGeo(k, x - 0.42, 2.12, z, 0.8); }
  // treasure nook
  const b = sh.at(-28); out.spots.chest = { x: b.x, y: 0, z: -27.8, rot: 0 }; goldHeap(k, b.x - 2, -29.4, 0.7, 11); barrelAt(k, b.x + 2.4, 0, -29, { rz: PI / 2, ry: 0.4 });
  // bat trap: a low tunnel full of sleeping bats
  const t = sh.at(-20); out.zones.push({ type: 'trap', kind: 'bats', x: t.x, y: 0, z: -20, w: 3.6, d: 1.4, rot: 0 });
  for (let i = 0; i < 7; i++) { const x = t.x + (r() - 0.5) * 2.4, z = -20 + (r() - 0.5) * 1.6; k.add('black', new THREE.SphereGeometry(0.12, 8, 6), { p: [x, t.h - 0.45, z], s: [1, 1.3, 0.8] }); for (const s of [-1, 1]) k.add('black', new THREE.ConeGeometry(0.11, 0.3, 3), { p: [x + s * 0.12, t.h - 0.42, z], r: [0, 0, s * 2.5] }); }
  out.lights.push(plight(0xff7a30, 8, 14, a.x, 2.4, -12), plight(0xff5a20, 5, 12, 0, 1.0, -22), plight(0xffb060, 8, 12, b.x, 2.6, -27.5), plight(0xffa050, 4, 9, 0, 2.4, -3));
  out.flicker = true;
}

function dressWaterfall(k, sh, out) {
  const r = k.r;
  wallBoulders(k, sh, 22, 0x5f7a78, 0x4a6462, out); stalactites(k, sh, 26, 0x7a9692, k.M.crystal(0x7fe8ff));
  // glowing pool in the big chamber
  const a = sh.at(-14); const glow = mat('cave:pool', () => new THREE.MeshStandardMaterial({ color: 0x5fe0ff, emissive: 0x1fb0d8, emissiveIntensity: 1.2, roughness: 0.05, transparent: true, opacity: 0.85 }));
  const pool = new THREE.Mesh(new THREE.CircleGeometry(2.6, 28), glow); pool.rotation.x = -PI / 2; pool.position.set(a.x - 2.2, 0.06, -15); pool.scale.set(1.3, 1, 1); out.anim.push((t) => { glow.emissiveIntensity = 1.0 + 0.25 * Math.sin(t * 1.7); });
  k.group.add(pool); for (let i = 0; i < 14; i++) { const ang = i / 14 * TAU; k.add('rock', lumpGeo(0.3 + r() * 0.2, 700 + i, 0, 0.3), { p: [a.x - 2.2 + Math.cos(ang) * 3.4, 0.1, -15 + Math.sin(ang) * 2.6], s: [1, 0.5, 1], color: 0x6a8482 }); }
  out.zones.push({ type: 'slippery', x: a.x - 2.2, y: 0, z: -15, w: 6.6, d: 5.4, rot: 0 });
  // glowing mushrooms and ferns
  const shroom = (x, z, s, c) => { k.cyl('paint', 0.05 * s, 0.07 * s, 0.4 * s, x, 0.2 * s, z, { color: 0xf0ead8 }); k.add(k.M.crystal(c), new THREE.SphereGeometry(0.22 * s, 10, 6, 0, TAU, 0, PI / 2), { p: [x, 0.38 * s, z], s: [1, 0.7, 1] }); };
  for (let i = 0; i < 16; i++) { const z = -4 - r() * 24; const p = sh.at(z); const s = r() < 0.5 ? -1 : 1; shroom(p.x + s * (p.w / 2 - 0.7 - r() * 0.6), z, 0.7 + r() * 1.1, r() < 0.5 ? 0x7fffd4 : 0x9fd8ff); }
  for (let i = 0; i < 10; i++) { const z = -2 - r() * 26; const p = sh.at(z); const s = r() < 0.5 ? -1 : 1; vine(k, p.x + s * (p.w / 2 - 0.5), p.h * 0.85, z, 1.6 + r() * 2, s < 0 ? PI / 2 : -PI / 2, 0.3); }
  // ancient altar with the map
  const b = sh.at(-25); { const x = b.x + 1.8, z = -25.5; k.box('stone', 1.6, 0.9, 0.9, x, 0.45, z, { color: 0xb8b0a0 }); k.box('stone', 1.8, 0.12, 1.1, x, 0.95, z, { color: 0xd8d0c0 }); k.add('paint', new THREE.CylinderGeometry(0.08, 0.08, 0.7, 10), { p: [x, 1.08, z], r: [0, 0, PI / 2], color: 0xe8d4a0 }); for (const s of [-1, 1]) candle(k, x + s * 0.7, 1.01, z - 0.2, 0.2);
    out.col.push({ type: 'box', x, y: 0.5, z, w: 1.8, h: 1.0, d: 1.1, rot: 0 }); out.inter.push({ id: 'altar', x, y: 0, z: z + 1.1, r: 1.6, label: 'برداشتن نقشه‌ی باستانی', icon: '📜' }); }
  out.spots.chest = { x: b.x - 1.6, y: 0, z: -26.4, rot: 0.3 };
  // drip trap under a big stalactite
  const t = sh.at(-6.5); k.add(k.M.crystal(0x9fe8ff), new THREE.ConeGeometry(0.4, 1.8, 7), { p: [t.x + 1.0, t.h * 0.9 - 0.9, -6.5], r: [PI, 0, 0] });
  out.zones.push({ type: 'trap', kind: 'drip', x: t.x + 1.0, y: 0, z: -6.5, w: 1.6, d: 1.6, rot: 0 });
  // shimmering curtain of the falls at the mouth
  const fallMat = new THREE.MeshBasicMaterial({ color: 0xbff0ff, transparent: true, opacity: 0.55, depthWrite: false, fog: false });
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6, 1, 1), fallMat); curtain.position.set(0, 2.1, 2.0); curtain.rotation.y = PI; k.group.add(curtain); out.anim.push((t2) => { fallMat.opacity = 0.45 + 0.12 * Math.sin(t2 * 7); });
  out.lights.push(plight(0x6fe8ff, 10, 16, a.x - 2.2, 1.6, -15), plight(0x9ff0ff, 5, 11, 0, 2.6, -2), plight(0xffc080, 7, 11, b.x, 2.6, -25), plight(0x7fffd4, 4, 10, 0, 2.6, -21));
}

function dressCrystal(k, sh, out) {
  const r = k.r;
  wallBoulders(k, sh, 18, 0x5e5478, 0x463e60, out); stalactites(k, sh, 20, 0x6a6088, k.M.crystal(0xc8a8ff));
  const cols = [0xb07fff, 0x7fd8ff, 0xff7fd8, 0x9dff7f];
  for (let i = 0; i < 26; i++) { const z = -1 - r() * 27; const p = sh.at(z); const s = r() < 0.5 ? -1 : 1; const sz = 0.9 + r() * 1.6; const x = p.x + s * (p.w / 2 - 0.55 - r() * 0.5); crystalCluster(k, x, 0, z, sz, cols[i % 4], 4 + Math.floor(r() * 3)); out.col.push({ type: 'cyl', x, y: 0, z, r: 0.3 * sz, h: sz * 1.4 }); }
  for (let i = 0; i < 8; i++) { const z = -3 - r() * 24; const p = sh.at(z); k.pushM(new THREE.Matrix4().makeRotationX(PI).setPosition(p.x + (r() - 0.5) * p.w * 0.4, p.h * 0.9, z)); crystalCluster(k, 0, 0, 0, 0.6 + r() * 0.5, cols[(i + 1) % 4], 3); k.pop(); }
  // the pedestal hall gets a mural explaining the beam ("turn the crystals so light flows to the wall")
  const mural = new THREE.MeshStandardMaterial({ map: muralTex(), roughness: 0.9 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.8), mural); m.position.set(-sh.at(-5.5).w / 2 + 0.55, 2.2, -5.5); m.rotation.y = PI / 2; k.group.add(m);
  out.spots.chest = { x: 0, y: 0, z: -22, rot: 0 };
  out.lights.push(plight(0xb08cff, 8, 15, -2, 3.0, -8), plight(0x7fd8ff, 6, 13, 2, 3.0, -14), plight(0xff9ad8, 6, 11, 0, 2.6, -24), plight(0xd8c8ff, 3, 8, 0, 2.4, -1));
  // the chest chamber glitters
  for (let i = 0; i < 8; i++) crystalCluster(k, (r() - 0.5) * 5.5, 0, -24.5 - r() * 2.5, 0.5 + r() * 0.6, cols[i % 4], 3);
}
function muralTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 288; const x = c.getContext('2d');
  x.fillStyle = '#3a3150'; x.fillRect(0, 0, 512, 288); x.strokeStyle = '#8f7fc0'; x.lineWidth = 8; x.strokeRect(6, 6, 500, 276);
  const pts = [[60, 200], [180, 110], [300, 190], [420, 100]];
  x.strokeStyle = '#fff3a0'; x.lineWidth = 6; x.setLineDash([14, 10]); x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); x.setLineDash([]);
  x.fillStyle = '#fff3a0'; x.beginPath(); x.arc(60, 200, 20, 0, TAU); x.fill();
  [[180, 110, '#7fd8ff'], [300, 190, '#ff7fd8'], [420, 100, '#9dff7f']].forEach(([a, b, col]) => { x.fillStyle = col; x.beginPath(); x.moveTo(a, b - 26); x.lineTo(a + 20, b + 14); x.lineTo(a - 20, b + 14); x.closePath(); x.fill(); });
  x.fillStyle = '#c8a8ff'; x.fillRect(460, 60, 26, 150);
  x.font = '700 28px Vazirmatn, sans-serif'; x.direction = 'rtl'; x.textAlign = 'center'; x.fillStyle = '#f3e8ff'; x.fillText('نور را تا دیوار بلوری برسان', 256, 262);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const DRESS = { skull: dressSkull, rock: dressRock, waterfall: dressWaterfall, crystal: dressCrystal };

export function buildCave(style) {
  const S = STYLE[style]; const seed = { skull: 3, rock: 7, waterfall: 11, crystal: 13 }[style] || 1;
  const k = new Kit(1300 + seed); const sh = buildShell(style, seed);
  const out = { col: [], zones: [], lights: [], spots: {}, inter: [], anim: [], flicker: false };
  DRESS[style](k, sh, out);
  const res = k.finish(); const group = res.group; group.name = 'interior:cave_' + style;
  group.add(sh.shell, sh.floor, sh.day); for (const l of out.lights) group.add(l);
  let t = 0;
  return {
    id: 'cave_' + style, group, colliders: [...sh.colliders, ...res.colliders, ...out.col],
    spawn: { x: sh.cx(-0.6), y: 0, z: -0.6, rot: PI }, exit: { x: sh.cx(1.4), y: 0, z: 1.4, r: 1.3, label: S.label },
    spots: { ...res.spots, ...out.spots, corridorStart: { x: sh.cx(-0.6), y: 0, z: -0.6, rot: PI } }, lights: out.lights, ambient: S.amb, background: S.bg, fog: { color: S.fog, near: 14, far: 58 },
    interactables: out.inter, zones: out.zones, ceiling: sh.ceiling, floor: 0, nightMats: group.userData.nightMats,
    update(dt) { t += dt; if (out.flicker) out.lights.forEach((l, i) => flick(l, t + i * 1.9, 0.16)); for (const f of out.anim) f(t); },
  };
}
