import { THREE, G, PI, clamp } from './core.js';
import { M, paint, flat, nightEmissive } from './materials.js';
import { T } from './textures.js';
import { box, cyl, cone, sphere, pipe, pipeLine, railing, stairs, platform, crate, barrel, container, colBox, colCyl, GEO, addGlow, tree, lamp } from './build.js';
import { ownMat, road, pave, signBoard, baseZone, labelledTank, outerTrees, facadeBuilding, flagPole, HALF } from './zonekit.js';
import { addCone, addDome, terrainAt } from './terrain.js';
import { addEmitter, emit } from './particles.js';
import { isFree } from './physics.js';
import { cityAction } from './city.js';
import { PlayerCar } from './drive.js';
import { Audio } from './audio.js';
import { glow, additive, seg3, rideStart, liftTower, trampoline, speedPad, cannon, zipline, geyser, updraft, teleports, mushroom, icePatch, lavaPool, cableCar, ferris, slide, balloon, rocketPad, fireworks, vending, parkour, ringCourse, goldHelmets, coinTrails, chest, harvest, animals } from './fun.js';

// ================================================================================================
// One hundred new zones: twenty themes, five places each. Every place is built from its seed, so
// it comes out the same on every visit (the golden helmets and the chest stay where they were).
// ================================================================================================

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- ground and rock materials
const GM = new Map();
function gmat(kind, hex, rough = 1, tile = 6) {
  const key = kind + hex + rough;
  if (!GM.has(key)) {
    const m = new THREE.MeshStandardMaterial({ map: T[kind], normalMap: T[kind + 'N'], color: hex, roughness: rough });
    m.userData.tile = [tile, tile]; GM.set(key, m);
  }
  return GM.get(key);
}
const rockM = (hex) => { const k = 'r' + hex; if (!GM.has(k)) GM.set(k, new THREE.MeshStandardMaterial({ color: hex, roughness: 1, flatShading: true })); return GM.get(k); };

// ---------------------------------------------------------------- vegetation
const ico = () => GEO._ico || (GEO._ico = Object.assign(new THREE.IcosahedronGeometry(1, 1), { userData: { shared: true } }));
const cone6 = () => GEO._c8 || (GEO._c8 = Object.assign(new THREE.ConeGeometry(1, 1, 8, 1), { userData: { shared: true } }));
const VEG = {
  tree: (B, x, z, s) => tree(B, x, z, s),
  cactus: (B, x, z, s) => {
    const g = paint(0x4f8a3a, 0.8, 0); cyl(B, g, 0.32 * s, 3.4 * s, x, 0, z, 10); sphere(B, g, 0.32 * s, x, 3.4 * s, z);
    for (const k of [-1, 1]) { const h = (1.4 + (k > 0 ? 0.5 : 0)) * s; pipe(B, g, x, h, z, x + k * 0.8 * s, h, z, 0.2 * s, 8); pipe(B, g, x + k * 0.8 * s, h, z, x + k * 0.8 * s, h + 1.1 * s, z, 0.2 * s, 8); sphere(B, g, 0.2 * s, x + k * 0.8 * s, h + 1.1 * s, z); }
    colCyl(x, z, 0.36 * s, 0, 3.4 * s);
  },
  pine: (B, x, z, s, snow) => {
    cyl(B, M.bark, 0.2 * s, 2 * s, x, 0, z, 7);
    const leaf = paint(0x2e5a32, 0.9, 0);
    for (let i = 0; i < 3; i++) B.add(cone6(), leaf, x, (1.8 + i * 1.5) * s + 1.2 * s, z, 0, i, 0, (2.2 - i * 0.55) * s, 2.6 * s, (2.2 - i * 0.55) * s);
    if (snow) for (let i = 0; i < 3; i++) B.add(cone6(), flat(0xf4f8ff, 0.8), x, (2.2 + i * 1.5) * s + 1.2 * s, z, 0, i, 0, (1.4 - i * 0.35) * s, 1.4 * s, (1.4 - i * 0.35) * s);
    colCyl(x, z, 0.3 * s, 0, 4 * s);
  },
  snowPine: (B, x, z, s) => VEG.pine(B, x, z, s, true),
  palm: (B, x, z, s) => {
    const bark = paint(0x8a6a48, 0.9, 0); let px = x, py = 0, pz = z; const lean = Math.random() * 6;
    for (let i = 0; i < 6; i++) { const nx = px + Math.cos(lean) * 0.18 * s * i * 0.3, nz = pz + Math.sin(lean) * 0.18 * s * i * 0.3, ny = py + 1.05 * s; pipe(B, bark, px, py, pz, nx, ny, nz, (0.22 - i * 0.015) * s, 8); px = nx; py = ny; pz = nz; }
    const leaf = paint(0x3f8f3a, 0.8, 0);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * PI * 2; seg3(B, leaf, px, py, pz, px + Math.cos(a) * 2.6 * s, py - 1.0 * s, pz + Math.sin(a) * 2.6 * s, 0.9 * s, 0.06); }
    sphere(B, paint(0x5a3d22, 0.8, 0), 0.3 * s, px, py - 0.2, pz);
    colCyl(x, z, 0.25 * s, 0, 4);
  },
  dead: (B, x, z, s) => {
    const b = paint(0x3a2e26, 1, 0); pipe(B, b, x, 0, z, x + 0.2, 3.2 * s, z, 0.18 * s, 7);
    for (let i = 0; i < 4; i++) { const a = i * 1.7, h = (1.6 + i * 0.4) * s; pipe(B, b, x + 0.05 * i, h, z, x + Math.cos(a) * 1.3 * s, h + 0.9 * s, z + Math.sin(a) * 1.3 * s, 0.07 * s, 5); }
    colCyl(x, z, 0.22 * s, 0, 3);
  },
  bush: (B, x, z, s) => { B.add(ico(), M.leaf2, x, 0.5 * s, z, 0, Math.random() * 6, 0, 1.1 * s, 0.75 * s, 1.1 * s); B.add(ico(), M.leaf, x + 0.5 * s, 0.4 * s, z + 0.3 * s, 0, 0, 0, 0.7 * s, 0.6 * s, 0.7 * s); },
  crystal: (B, x, z, s) => crystalCluster(B, x, z, s * 0.8, 0x7af0ff),
  rocks: (B, x, z, s) => { for (let i = 0; i < 3; i++) B.add(ico(), M.rock, x + (i - 1) * 0.8 * s, 0.3 * s, z + (i % 2) * 0.5 * s, 0, i, 0, (0.9 - i * 0.2) * s, 0.6 * s, 0.8 * s); colCyl(x, z, 1.0 * s, 0, 0.8 * s); },
  lamp: (B, x, z) => { pipe(B, M.darkSteel, x, 0, z, x, 4.5, z, 0.08, 6); box(B, glow(0x38e1ff, 1.4), 0.4, 0.3, 0.4, x, 4.5, z); colCyl(x, z, 0.15, 0, 4.5); },
};
function crystalCluster(B, x, z, s, color, col = true) {
  const m = glow(color, 1.0, 0.15);
  for (let i = 0; i < 5; i++) { const a = i * 1.3, l = (1.4 + (i % 3) * 0.7) * s; B.add(GEO._oct || (GEO._oct = Object.assign(new THREE.OctahedronGeometry(1, 0), { userData: { shared: true } })), m, x + Math.cos(a) * 0.35 * s, l * 0.55, z + Math.sin(a) * 0.35 * s, Math.cos(a) * 0.35, a, Math.sin(a) * 0.35, 0.32 * s, l, 0.32 * s); }
  if (col) colCyl(x, z, 0.7 * s, 0, 2.2 * s);
}

// ---------------------------------------------------------------- work spots helper
const W = (K, tag, x, z, lx, lz, label, anim = 'wrench', dur = 3, y = 0) => K.slot(tag, x, z, lx, lz, { label, anim, dur, y });

// ---------------------------------------------------------------- structures (fit a 24 x 30 m plot)
const S = {};
// a work hall with a roller door, sign and roof gear
S.hall = (K, x, z, T2, R) => {
  const B = K.B, w = 16, d = 12, h = 7;
  facadeBuilding(K, x, z + 3, w, d, h, Math.floor(R() * 1000), T2.wallHex || '#d9d2c4', { bay: 4, floor: 3.5, ac: 3, style: 1 });
  box(B, M.darkSteel, 5.2, 4.6, 0.2, x, 0, z + 3 - d / 2 - 0.05);
  box(B, M.hazard, 5.6, 0.4, 0.25, x, 4.6, z + 3 - d / 2 - 0.08);
  signBoard(K, [T2.hallName || 'کارگاه'], x + 5, z + 3 - d / 2 - 0.2, PI, 4, 1.2, { bg: T2.signBg, wall: true, y: 5.2 });
  W(K, 'fix', x - 4, z + 3 - d / 2 - 1.1, x - 4, z + 3 - d / 2, T2.fixL || 'تعمیر تابلو برق', 'panel', 3);
  box(B, M.sheetGrey, 1, 1.6, 0.4, x - 4, 0, z + 3 - d / 2 - 0.2, 0, { col: true });
  for (let i = 0; i < 4; i++) crate(B, x + 6 + (i % 2) * 0.8, 0, z - 5 - Math.floor(i / 2) * 0.8, 0.7);
  return [x, z - 6];
};
S.tanks = (K, x, z, T2, R) => {
  const B = K.B, col = T2.tank || 0xf2f2ee;
  for (let i = 0; i < 3; i++) {
    const tx = x - 7 + i * 7, tz = z + 4;
    labelledTank(K, tx, tz, 2.6, 8 + i, T2.tankLabel || 'مخزن', '#' + new THREE.Color(T2.accent || 0x2f7fd0).getHexString(), (i + 1) + '', paint(col, 0.45, 0.4));
    W(K, 'check', tx, tz - 4.0, tx, tz, T2.checkL || 'بازدید شیر مخزن', 'valve', 2.6);
    box(B, M.darkSteel, 0.5, 1.2, 0.5, tx, 0, tz - 3.0, 0, { col: true });
  }
  pipeLine(B, M.steel, [[x - 7, 1.2, z + 1], [x + 7, 1.2, z + 1], [x + 7, 1.2, z - 6]], 0.18, 10);
  return [x + 7, z - 8];
};
S.silos = (K, x, z, T2) => {
  const B = K.B, m = paint(T2.silo || 0xd8dcdc, 0.45, 0.5);
  for (let i = 0; i < 3; i++) { const sx = x - 6 + i * 6; cyl(B, m, 2.5, 13, sx, 0, z + 4, 24, { col: true }); cone(B, m, 2.6, 0.4, 2, sx, 13, z + 4, 24); W(K, 'check', sx, z + 0.6, sx, z + 4, T2.siloL || 'بازرسی سیلو', 'inspect', 2.5); }
  pipe(B, M.darkSteel, x - 9, 15.5, z + 4, x + 9, 15.5, z + 4, 0.35, 8);
  stairs(B, x + 9.5, z + 8, PI, 1.2, 4.4);
  return [x - 9, z - 4];
};
S.drill = (K, x, z, T2) => {
  const B = K.B, y = paint(0xf2b705, 0.45, 0.4);
  for (const [lx, lz] of [[-2.5, -2.5], [2.5, -2.5], [-2.5, 2.5], [2.5, 2.5]]) pipe(B, y, x + lx, 0, z + lz, x + lx * 0.25, 22, z + lz * 0.25, 0.14, 6);
  for (let h = 3; h < 21; h += 3) { const k = 1 - h / 26; box(B, y, 5 * k + 0.4, 0.14, 0.14, x, h, z - 2.5 * k); box(B, y, 5 * k + 0.4, 0.14, 0.14, x, h, z + 2.5 * k); }
  box(B, M.plate, 8, 0.4, 8, x, 0, z, 0, { col: true });
  const bit = K.mesh(new THREE.CylinderGeometry(0.22, 0.22, 14, 8), M.chrome, x, 7, z);
  K.anim.push((dt, t) => { bit.rotation.y += dt * 6; bit.position.y = 7 + Math.sin(t * 0.6) * 1.5; if (Math.random() < 0.08) emit.dust(x, 0.4, z, 2, 0.8); });
  box(B, M.sheetGrey, 3, 2.4, 2.4, x + 6, 0, z, 0, { col: true });
  W(K, 'fix', x + 3.6, z + 1.6, x, z, T2.drillL || 'تعمیر موتور دکل حفاری', 'wrench', 3.2);
  W(K, 'check', x - 3.5, z - 3.5, x, z, 'بازرسی مته', 'inspect', 2.4);
  return [x - 6, z + 6];
};
S.crusher = (K, x, z, T2) => {
  const B = K.B, y = paint(0xd8262a, 0.45, 0.4);
  const cx = x - 6;
  box(B, y, 6, 5, 6, cx, 0, z + 4, 0, { col: true }); cone(B, M.darkSteel, 3.6, 1.6, 3, cx, 5, z + 4, 4);
  seg3(B, M.rubber, cx + 3, 1, z + 4, cx + 11, 5.5, z + 4, 1.2, 0.2);
  for (let i = 0; i < 2; i++) pipe(B, M.darkSteel, cx + 5 + i * 3.3, 0, z + 4, cx + 5 + i * 3.3, 2 + i * 1.8, z + 4, 0.1, 6);
  B.add(cone6(), M.rock, cx + 13, 2.2, z + 4, 0, 0, 0, 3.2, 4.4, 3.2); colCyl(cx + 13, z + 4, 2.7, 0, 3.5);
  addEmitter((ex, ey, ez) => emit.dust(ex, ey, ez, 1, 1.2), 2, cx, 5.5, z + 4);
  W(K, 'fix', cx - 3.6, z + 2, cx, z + 4, T2.crushL || 'تعویض فک سنگ‌شکن', 'hammer', 3);
  return [x, z - 0.5];
};
S.genset = (K, x, z) => {
  const B = K.B;
  container(B, paint(0x3aa655, 0.5, 0.4), x, 0, z, 0); colBox(x, z, 3.05, 1.25, 0, 2.6);
  pipe(B, M.darkSteel, x + 2, 2.6, z, x + 2, 4.6, z, 0.18, 8);
  addEmitter((ex, ey, ez) => emit.smoke(ex, ey, ez, 0.5), 1.5, x + 2, 4.6, z);
  W(K, 'fix', x, z - 2.2, x, z, 'سرویس ژنراتور برق', 'wrench', 3);
  return [x - 5, z - 3];
};
S.office = (K, x, z, T2, R) => {
  facadeBuilding(K, x, z + 2, 10, 8, 4.4, Math.floor(R() * 1000) + 7, '#e6e1d6', { bay: 3, floor: 3.4, ac: 1 });
  box(K.B, M.sheetGrey, 1.2, 1.6, 0.6, x + 3, 0, z - 2.4, 0, { col: true });
  W(K, 'panel', x + 3, z - 3.4, x + 3, z - 2.4, T2.panelL || 'ثبت گزارش در کامپیوتر', 'type', 2.6);
  pipe(K.B, M.steel, x - 3, 4.4, z + 2, x - 3, 9, z + 2, 0.05, 6);
  return [x - 6, z - 3];
};
S.turbines = (K, x, z, T2, R, n = 2) => {
  for (let i = 0; i < n; i++) windTurbine(K, x - 6 + i * 12, z + 6 - i * 4, 22 + i * 3);
  return [x, z - 8];
};
S.solar = (K, x, z) => {
  const B = K.B;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
    const px = x - 7 + c * 7, pz = z - 6 + r * 5;
    box(B, M.solar, 6, 0.08, 2.6, px, 1.2, pz, 0); pipe(B, M.darkSteel, px - 2.5, 0, pz, px - 2.5, 1.2, pz, 0.06, 6); pipe(B, M.darkSteel, px + 2.5, 0, pz, px + 2.5, 1.2, pz, 0.06, 6);
    colBox(px, pz, 3, 1.3, 0, 1.3);
    if ((r + c) % 3 === 0) W(K, 'clean', px, pz - 2.1, px, pz, 'تمیز کردن پنل خورشیدی', 'clean', 2.4);
  }
  return [x + 11, z - 9];
};
S.dish = (K, x, z) => {
  const B = K.B;
  cyl(B, M.concreteDark, 1.6, 1, x, 0, z + 4, 16, { col: true }); pipe(B, M.steel, x, 1, z + 4, x, 6, z + 4, 0.4, 10);
  const g = new THREE.Group(); g.position.set(x, 7, z + 4); K.group.add(g);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(4, 24, 8, 0, PI * 2, 0, 0.7), ownMat(new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide })));
  dish.rotation.x = -PI / 2 - 0.6; dish.position.z = 1.4; dish.castShadow = true; g.add(dish);
  const feed = new THREE.Mesh(GEO.box, M.darkSteel); feed.scale.set(0.15, 0.15, 3); feed.position.set(0, 1.4, 2.6); feed.rotation.x = -0.6; g.add(feed);
  K.anim.push((dt) => { g.rotation.y += dt * 0.2; });
  W(K, 'panel', x + 2.5, z + 1.2, x, z + 4, 'کالیبره کردن آنتن', 'panel', 2.8);
  return [x - 6, z - 4];
};
S.dome = (K, x, z, T2, R, r = 7) => {
  const m = ownMat(new THREE.MeshStandardMaterial({ color: T2.domeHex || 0xeef2f5, roughness: 0.35, metalness: 0.2 }));
  const d = K.mesh(new THREE.SphereGeometry(r, 28, 12, 0, PI * 2, 0, PI / 2), m, x, 0, z + 3); d.receiveShadow = true;
  addDome(x, z + 3, 0, r, r, r, 0);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; box(K.B, glow(0x9fe8ff, 0.8), 0.6, 0.6, 0.1, x + Math.cos(a) * r * 0.72, r * 0.62, z + 3 + Math.sin(a) * r * 0.72, -a + PI / 2); }
  box(K.B, M.sheetGrey, 2.4, 2.6, 2, x, 0, z + 3 - r + 0.4, 0, { col: true });
  W(K, 'weld', x + 2.4, z + 3 - r - 0.4, x + 2.4, z + 3 - r + 1, T2.domeL || 'جوشکاری درز گنبد', 'weld', 3.2);
  for (let i = 0; i < 4; i++) box(K.B, M.plate, 1.6, 0.7 * (i + 1), 1, x - r - 2.6 + i * 0.9, 0, z + 3, 0, { col: true });
  (K.highSpots || (K.highSpots = [])).push([x, r + 0.1, z + 3]);
  return [x - r - 3, z - 3];
};
S.greenhouse = (K, x, z) => {
  const B = K.B, w = 14, d = 9;
  box(B, M.glass, w, 3.4, d, x, 0, z + 3);
  for (let i = 0; i <= 7; i++) pipe(B, M.white, x - w / 2 + i * 2, 0, z + 3 - d / 2, x - w / 2 + i * 2, 3.4, z + 3 - d / 2, 0.05, 6);
  seg3(B, M.glass, x - w / 2, 3.4, z + 3, x + w / 2, 3.4, z + 3, d * 0.55, 0.05);
  for (let i = 0; i < 6; i++) VEG.bush(B, x - 5 + i * 2, z + 3, 0.7);
  colBox(x, z + 3, w / 2, d / 2, 0, 3.4);
  W(K, 'clean', x - 3, z + 3 - d / 2 - 0.9, x - 3, z + 3, 'آبیاری گلخانه', 'spray', 2.6);
  return [x + 9, z - 3];
};
S.crane = (K, x, z, T2) => {
  const B = K.B, m = paint(T2.craneHex || 0xf2b705, 0.45, 0.45);
  for (const k of [-1, 1]) { pipe(B, m, x - 6, 0, z + k * 4, x - 6, 18, z + k * 4, 0.35, 8); pipe(B, m, x + 6, 0, z + k * 4, x + 6, 18, z + k * 4, 0.35, 8); }
  box(B, m, 14, 1.2, 1.2, x, 18, z - 4); box(B, m, 14, 1.2, 1.2, x, 18, z + 4); box(B, m, 1.2, 1.2, 22, x, 19.2, z + 4);
  const trol = new THREE.Group(); trol.position.set(x, 18.4, z); K.group.add(trol);
  const cab = new THREE.Mesh(GEO.box, M.sheetGrey); cab.scale.set(2.2, 1.6, 2.2); trol.add(cab);
  const cab2 = new THREE.Mesh(GEO.box, paint(0x2f7fd0, 0.5, 0.3)); cab2.scale.set(2.4, 2.6, 6); cab2.position.y = -12; trol.add(cab2);
  K.anim.push((dt, t) => { trol.position.z = z + 4 + Math.sin(t * 0.25) * 9; cab2.position.y = -10 - Math.max(0, Math.sin(t * 0.5)) * 4; });
  for (const k of [-1, 1]) colBox(x - 6, z + k * 4, 0.4, 0.4, 0, 18), colBox(x + 6, z + k * 4, 0.4, 0.4, 0, 18);
  W(K, 'check', x - 6.8, z - 4.8, x - 6, z - 4, 'بازرسی چرخ‌های جرثقیل', 'inspect', 2.4);
  return [x, z - 10];
};
S.flare = (K, x, z, T2) => {
  const B = K.B;
  pipe(B, M.steel, x, 0, z + 5, x, 24, z + 5, 0.5, 10);
  for (let h = 4; h < 24; h += 5) for (const a of [0, 2.1, 4.2]) pipe(B, M.darkSteel, x + Math.cos(a) * 3, 0, z + 5 + Math.sin(a) * 3, x, h, z + 5, 0.06, 5);
  addEmitter((ex, ey, ez) => emit.flare(ex, ey, ez), 26, x, 24.4, z + 5, { range: 260 });
  colCyl(x, z + 5, 0.6, 0, 24);
  box(B, M.sheetGrey, 1.6, 1.4, 1, x + 3, 0, z, 0, { col: true });
  W(K, 'check', x + 3, z - 1.1, x + 3, z, 'تنظیم فشار مشعل', 'valve', 2.6);
  return [x - 5, z - 4];
};
S.pumpjacks = (K, x, z) => {
  for (let i = 0; i < 3; i++) pumpjack(K, x - 8 + i * 8, z + (i % 2) * 6 - 2, i * 0.7);
  return [x + 10, z - 8];
};
S.pipes = (K, x, z) => {
  const B = K.B, cols = [0xd8262a, 0x3aa655, 0x2f7fd0, 0xf2b705];
  for (let i = 0; i < 6; i++) { const px = x - 10 + i * 4; box(B, M.darkSteel, 0.4, 4.2, 4, px, 0, z, 0); colBox(px, z, 0.2, 2, 0, 4.2); }
  cols.forEach((c, j) => pipe(B, paint(c, 0.45, 0.4), x - 11, 4.4 + (j % 2) * 0.6, z - 1.5 + j, x + 11, 4.4 + (j % 2) * 0.6, z - 1.5 + j, 0.25, 10));
  for (let i = 0; i < 3; i++) W(K, 'weld', x - 8 + i * 8, z - 2.6, x - 8 + i * 8, z, 'جوش لوله نشتی', 'weld', 3);
  return [x, z + 6];
};
S.belt = (K, x, z) => {
  const B = K.B;
  box(B, M.darkSteel, 22, 0.9, 1.6, x, 0, z, 0, { col: true }); box(B, M.rubber, 22, 0.08, 1.4, x, 0.9, z);
  const bx = [];
  for (let i = 0; i < 6; i++) { const m = K.mesh(GEO.box, M.cardboard, x - 10 + i * 4, 1.25, z); m.scale.set(0.8, 0.6, 0.8); bx.push(m); }
  K.anim.push((dt) => { for (const m of bx) { m.position.x += dt * 1.6; if (m.position.x > x + 10.5) m.position.x = x - 10.5; } });
  W(K, 'fix', x, z - 1.6, x, z, 'تعمیر موتور نوار نقاله', 'wrench', 3);
  return [x - 12, z + 3];
};
S.barn = (K, x, z) => {
  const B = K.B, red = paint(0xa8302a, 0.8, 0);
  box(B, red, 12, 6, 10, x, 0, z + 3, 0, { col: true });
  for (const k of [-1, 1]) seg3(B, M.darkSteel, x, 9, z + 3, x + k * 6.4, 5.6, z + 3, 10.6, 0.3);
  box(B, M.white, 4, 4.6, 0.1, x, 0, z + 3 - 5.05); box(B, M.wood, 3.6, 4.2, 0.1, x, 0, z + 3 - 5.1);
  for (let i = 0; i < 4; i++) box(B, paint(0xe6cf6a, 0.9, 0), 1.2, 1, 1.6, x + 7.5, i < 2 ? 0 : 1, z - 1 + (i % 2) * 1.7, 0, { col: true });
  W(K, 'clean', x - 4, z - 2.8, x - 4, z - 1.8, 'تمیز کردن آخور', 'clean', 2.4);
  return [x - 8, z - 4];
};
S.hangar = (K, x, z) => {
  const B = K.B, w = 20, d = 16;
  const g = new THREE.CylinderGeometry(w / 2, w / 2, d, 24, 1, true, -PI / 2, PI);
  const m = K.mesh(g, ownMat(new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide })), x, 0, z + 4, PI / 2, 0, 0); m.receiveShadow = true;
  colBox(x - w / 2 + 0.3, z + 4, 0.3, d / 2, 0, 6); colBox(x + w / 2 - 0.3, z + 4, 0.3, d / 2, 0, 6); colBox(x, z + 4 + d / 2, w / 2, 0.3, 0, 9);
  box(B, M.sheetGrey, w, 10, 0.3, x, 0, z + 4 + d / 2);
  plane(K, x, z + 5, PI, 0.55);
  W(K, 'fix', x + 4, z - 2.4, x + 2, z + 2, 'سرویس موتور هواپیما', 'wrench', 3.2);
  W(K, 'check', x - 4, z - 2.4, x - 2, z + 2, 'بازدید چرخ هواپیما', 'inspect', 2.4);
  return [x + 12, z - 6];
};
S.lighthouse = (K, x, z) => { lighthouse(K, x, z + 4); W(K, 'fix', x + 2.4, z + 1, x, z + 4, 'تعویض لامپ فانوس', 'panel', 2.8); return [x - 6, z - 4]; };
S.columns = (K, x, z, T2) => {
  const B = K.B;
  for (let i = 0; i < 3; i++) { const cx = x - 7 + i * 7, h = 16 + i * 4; cyl(B, paint(0xd8dcdc, 0.4, 0.6), 1.6, h, cx, 0, z + 4, 18, { col: true }); for (let y = 3; y < h; y += 3.2) cyl(B, M.darkSteel, 1.75, 0.18, cx, y, z + 4, 18); W(K, 'check', cx, z + 1.6, cx, z + 4, 'نمونه‌برداری از برج', 'sample', 2.6); }
  pipeLine(B, glow(T2.liquid || 0x3ddc84, 0.6), [[x - 7, 6, z + 2.4], [x - 7, 6, z - 2], [x + 7, 6, z - 2], [x + 7, 6, z + 2.4]], 0.22, 10);
  return [x + 10, z - 6];
};
S.spheres = (K, x, z) => {
  const B = K.B;
  for (let i = 0; i < 2; i++) { const cx = x - 6 + i * 12; sphere(B, paint(0xf2f2ee, 0.4, 0.3), 4.2, cx, 6.2, z + 4); for (let k = 0; k < 6; k++) { const a = (k / 6) * PI * 2; pipe(B, M.darkSteel, cx + Math.cos(a) * 3.4, 0, z + 4 + Math.sin(a) * 3.4, cx + Math.cos(a) * 3.4, 6, z + 4 + Math.sin(a) * 3.4, 0.16, 6); } colCyl(cx, z + 4, 3.8, 0, 10.4); W(K, 'check', cx, z - 0.6, cx, z + 4, 'بازرسی مخزن کروی', 'valve', 2.6); }
  return [x, z - 6];
};
S.sawmill = (K, x, z) => {
  const B = K.B;
  box(B, M.wood, 14, 5, 9, x, 0, z + 4, 0, { col: true });
  seg3(B, M.darkSteel, x - 7.5, 5, z + 4, x + 7.5, 5, z + 4, 9.6, 0.3);
  const saw = K.mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.05, 24), M.chrome, x - 8.5, 1.6, z + 1, PI / 2, 0, 0);
  K.anim.push((dt) => { saw.rotation.y += dt * 20; if (Math.random() < 0.2) emit.dust(x - 8.5, 1, z + 1, 1, 0.6); });
  for (let i = 0; i < 6; i++) pipe(B, M.bark, x + 8.5, 0.3 + (i % 3) * 0.6, z - 1 + Math.floor(i / 3) * 0.6, x + 8.5, 0.3 + (i % 3) * 0.6, z + 5 - Math.floor(i / 3) * 0.6, 0.3, 8);
  colBox(x + 8.5, z + 2, 1, 3, 0, 1.8);
  W(K, 'fix', x - 8.5, z - 0.8, x - 8.5, z + 1, 'تیز کردن اره', 'wrench', 3);
  return [x - 10, z - 4];
};
S.lab = (K, x, z, T2, R) => {
  facadeBuilding(K, x, z + 3, 14, 10, 8, Math.floor(R() * 999), '#dfe8ef', { bay: 3, floor: 4, ac: 2, glass: '#1d3550', style: 2 });
  box(K.B, glow(T2.neon || 0x38e1ff, 1.6), 14.2, 0.25, 10.2, x, 4, z + 3);
  box(K.B, M.sheetGrey, 1.2, 1.6, 0.6, x - 4, 0, z - 2.4, 0, { col: true });
  W(K, 'panel', x - 4, z - 3.4, x - 4, z - 2.4, 'نصب برنامه روی سرور', 'type', 2.6);
  return [x + 9, z - 4];
};
S.robots = (K, x, z) => {
  const B = K.B;
  box(B, M.plate, 18, 0.2, 10, x, 0, z + 2, 0, { cast: false });
  const arms = [];
  for (let i = 0; i < 3; i++) {
    const ax = x - 6 + i * 6; cyl(B, paint(0xf2b705, 0.4, 0.4), 0.7, 1, ax, 0.2, z + 2, 12, { col: true });
    const g = new THREE.Group(); g.position.set(ax, 1.2, z + 2); K.group.add(g);
    const a1 = new THREE.Mesh(GEO.box, paint(0xf2b705, 0.4, 0.4)); a1.scale.set(0.4, 2.4, 0.4); a1.position.y = 1.2; g.add(a1);
    const a2 = new THREE.Group(); a2.position.y = 2.4; g.add(a2);
    const a3 = new THREE.Mesh(GEO.box, paint(0xf2b705, 0.4, 0.4)); a3.scale.set(0.3, 0.3, 2); a3.position.z = 1; a2.add(a3);
    const tip = new THREE.Mesh(GEO.box, glow(0x38e1ff, 2)); tip.scale.setScalar(0.25); tip.position.z = 2.1; a2.add(tip);
    arms.push({ g, a2, ph: i * 2 });
    W(K, 'fix', ax + 1.4, z - 1.6, ax, z + 2, 'برنامه‌ریزی بازوی رباتیک', 'panel', 2.8);
  }
  K.anim.push((dt, t) => { for (const a of arms) { a.g.rotation.y = Math.sin(t * 0.8 + a.ph) * 1.2; a.a2.rotation.x = Math.sin(t * 1.3 + a.ph) * 0.6; } });
  return [x + 11, z - 5];
};

// ---------------------------------------------------------------- props shared by structures and landmarks
function windTurbine(K, x, z, h = 24) {
  const B = K.B;
  cone(B, M.white, 0.9, 0.5, h, x, 0, z, 16); colCyl(x, z, 0.9, 0, h);
  box(B, M.white, 1.2, 1.2, 3, x, h, z + 0.3);
  const rot = new THREE.Group(); rot.position.set(x, h + 0.6, z - 1.3); K.group.add(rot);
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(GEO.box, M.white); b.scale.set(0.9, h * 0.45, 0.12); b.position.y = h * 0.225; const pv = new THREE.Group(); pv.rotation.z = (i / 3) * PI * 2; pv.add(b); rot.add(pv); b.castShadow = true; }
  const sp = 0.6 + Math.random() * 0.4;
  K.anim.push((dt) => { rot.rotation.z += dt * sp; });
  W(K, 'fix', x, z - 1.6, x, z, 'تعمیر توربین بادی', 'panel', 3);
}
function pumpjack(K, x, z, ph = 0) {
  const B = K.B, y = paint(0x2a2d33, 0.5, 0.5);
  box(B, M.concreteDark, 7, 0.4, 2.4, x, 0, z, 0, { col: true });
  for (const k of [-0.6, 0.6]) pipe(B, y, x - 1, 0.4, z + k, x, 4, z, 0.12, 6);
  const beam = new THREE.Group(); beam.position.set(x, 4.2, z); K.group.add(beam);
  const bm = new THREE.Mesh(GEO.box, paint(0xd8262a, 0.45, 0.4)); bm.scale.set(6.5, 0.5, 0.45); beam.add(bm);
  const head = new THREE.Mesh(GEO.box, paint(0xd8262a, 0.45, 0.4)); head.scale.set(0.6, 1.8, 0.6); head.position.set(-3.3, -0.4, 0); beam.add(head);
  box(B, M.darkSteel, 1.6, 1.6, 1, x + 2.6, 0.4, z, 0, { col: true });
  K.anim.push((dt, t) => { beam.rotation.z = Math.sin(t * 1.2 + ph) * 0.28; });
  W(K, 'fix', x + 2.6, z - 1.6, x + 2.6, z, 'روغن‌کاری تلمبه نفت', 'wrench', 2.8);
}
function plane(K, x, z, yaw, s = 1) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; g.scale.setScalar(s); K.group.add(g);
  const white = paint(0xf2f2ee, 0.35, 0.3), blue = paint(0x2f5fb0, 0.4, 0.3);
  const part = (geo, mat, px, py, pz, sx, sy, sz, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; };
  part(GEO.cyl(16), white, 0, 3.2, 0, 2.2, 26, 2.2, PI / 2);
  part(GEO.sph, white, 0, 3.2, 13, 2.2, 2.2, 3);
  part(GEO.box, white, 0, 2.8, 1, 30, 0.35, 5);
  part(GEO.box, blue, 0, 6.8, -11, 0.3, 6, 4);
  part(GEO.box, white, 0, 4, -11.5, 10, 0.3, 3);
  for (const k of [-1, 1]) part(GEO.cyl(14), M.darkSteel, k * 7, 2.1, 2, 1.1, 3.6, 1.1, PI / 2);
  for (const k of [-2.2, 2.2, 0]) part(GEO.cyl(10), M.rubberBlack, k, 0.6, k ? 0 : 10, 0.6, 0.5, 0.6, 0, 0, PI / 2);
  part(GEO.box, blue, 0, 3.4, 0, 2.26, 0.4, 24);
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  colBox(x, z, 2.3 * s, 14 * s, 1.0 * s, 5.4 * s, yaw); colBox(x + sn * s, z + c * s, 15 * s, 2.5 * s, 2.6 * s, 3.1 * s, yaw);
  return g;
}
function lighthouse(K, x, z) {
  const B = K.B;
  for (let i = 0; i < 6; i++) cone(B, i % 2 ? M.white : paint(0xd8262a, 0.5, 0.2), 2.4 - i * 0.22, 2.4 - (i + 1) * 0.22, 3, x, i * 3, z, 18);
  colCyl(x, z, 2.4, 0, 18);
  cyl(B, M.glass, 1.2, 2, x, 18, z, 16); cone(B, M.darkSteel, 1.5, 0.2, 1.4, x, 20, z, 16);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(3, 30, 16, 1, true), additive(0xfff2b0, 0.18)); beam.rotation.z = PI / 2; beam.position.x = 15;
  const pv = new THREE.Group(); pv.position.set(x, 19, z); pv.add(beam); K.group.add(pv);
  K.anim.push((dt) => { pv.rotation.y += dt * 0.8; beam.visible = (G.night || 0) > 0.3; });
  addGlow(K.group, x, 19, z, 6, 0xfff2b0);
}

// ---------------------------------------------------------------- landmarks (fill a 54 x 40 m quadrant)
const LM = {};
LM.oreMount = (K, R, T2) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, B = K.B;
  // a terraced mound of ore you can walk up, a giant excavator on top
  for (let i = 0; i < 4; i++) { const w = 46 - i * 10, d = 32 - i * 7; box(B, gmat('gravel', 0xb08a5a), w, 2.4, d, cx, i * 2.4, cz, 0, { col: true }); }
  for (let i = 0; i < 4; i++) { const face = cz - (16 - 3.5 * i), sx = cx - 6 + i * 4; for (let k = 0; k < 8; k++) { const top = i * 2.4 + (k + 1) * 0.3, y0 = i ? (i - 1) * 2.4 + 2.4 : 0; box(B, gmat('gravel', 0x8a6a40), 2.4, top - y0, 0.42, sx, y0, face - 3.36 + k * 0.42 + 0.21, 0, { col: true }); } }
  excavator(K, cx + 3, 9.6, cz, 0.4);
  (K.highSpots || (K.highSpots = [])).push([cx - 2, 9.8, cz + 2], [cx + 18, 2.6, cz - 12]);
  signBoard(K, ['کوه سنگ طلا'], cx - 24, z0 + 1, PI, 4, 1.3, { bg: '#7a4a00', y: 1.4 });
};
LM.polar = (K, R, T2, Rn) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  S.dome(K, cx - 10, cz + 4, T2, Rn, 9); S.dish(K, cx + 14, cz + 6);
  icePatch(K, cx - 6, z0 + 2, x1 - 4, cz - 2);
  for (let i = 0; i < 4; i++) flagPole(K, x0 + 3 + i * 3, z1 - 3, [0xd8262a, 0x2f7fd0, 0xf2c200, 0x3aa655][i]);
};
LM.volcano = (K, R) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2 + 4, r = 22, h = 22, B = K.B;
  B.add(new THREE.ConeGeometry(1, 1, 6, 1), rockM(0x3a3330), cx, h / 2, cz, 0, 0.3, 0, r, h, r * 0.9, { cast: false });
  addCone(cx, cz, 0.3, r, h, r * 0.9, 0);
  const crater = K.mesh(new THREE.ConeGeometry(1, 1, 6, 1), ownMat(new THREE.MeshStandardMaterial({ color: 0x3a1a0a, emissive: 0xff5a10, emissiveIntensity: 2.2, roughness: 0.5 })), cx, h - 1.75, cz, 0, 0.3, 0, false); crater.scale.set(3.55, 3.55, 3.2);
  addEmitter((ex, ey, ez) => emit.smoke(ex, ey, ez, 2.2), 4, cx, h, cz, { range: 400 });
  addEmitter((ex, ey, ez) => emit.fire(ex, ey, ez, 1.4), 6, cx, h - 2.2, cz, { range: 200 });
  // lava rivers down the slope
  for (const a of [0.6, 2.4, 4.4]) for (let i = 0; i < 6; i++) { const k0 = 0.16 + i * 0.13, k1 = k0 + 0.13; const ax = cx + Math.cos(a) * r * k0, az = cz + Math.sin(a) * r * 0.85 * k0, bx = cx + Math.cos(a) * r * k1, bz = cz + Math.sin(a) * r * 0.85 * k1; seg3(B, glow(0xff4a00, 1.8), ax, Math.max(0, terrainAt(ax, az)) + 0.12, az, bx, Math.max(0, terrainAt(bx, bz)) + 0.12, bz, 1.3 - i * 0.1, 0.2, { cast: false }); }
  K.volcano = { x: cx, y: h, z: cz, crater };
  K.light.color.setHex(0xff6a20); K.light.intensity = 40; K.light.distance = 60; K.light.position.set(cx, h + 3, cz);
  (K.highSpots || (K.highSpots = [])).push([cx + 7, Math.max(0, terrainAt(cx + 7, cz)), cz]);
};
LM.launch = (K, R) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  rocketPad(K, cx - 8, cz + 4, cx + 14, z0 + 4);
  facadeBuilding(K, cx + 16, cz + 10, 12, 12, 22, 333, '#e9edf0', { bay: 6, floor: 6, ac: 0 });
  signBoard(K, ['سکوی پرتاب', 'پایگاه فضایی صنعت‌شهر'], cx + 16, cz + 3.8, PI, 6, 2.4, { bg: '#1d3550', wall: true, y: 14 });
};
LM.moonBase = (K, R, T2, Rn) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, B = K.B;
  S.dome(K, cx - 14, cz, T2, Rn, 7); S.dome(K, cx + 12, cz + 6, T2, Rn, 6);
  seg3(B, paint(0xdfe4e8, 0.4, 0.4), cx - 14, 1.6, cz + 3, cx + 12, 1.6, cz + 9, 3, 3); colBox(cx - 1, cz + 6, 13, 1.5, 0, 3, Math.atan2(26, 6) - PI / 2);
  // lander
  const lx = cx + 2, lz = z0 + 8;
  box(B, paint(0xd9a441, 0.3, 0.9), 4, 2.6, 4, lx, 2, lz, PI / 4, { col: true });
  for (let i = 0; i < 4; i++) { const a = PI / 4 + (i * PI) / 2; pipe(B, M.chrome, lx + Math.cos(a) * 1.6, 2.4, lz + Math.sin(a) * 1.6, lx + Math.cos(a) * 3.4, 0, lz + Math.sin(a) * 3.4, 0.12, 6); cyl(B, M.chrome, 0.5, 0.1, lx + Math.cos(a) * 3.4, 0, lz + Math.sin(a) * 3.4, 10); }
  cone(B, M.sheetGrey, 1.8, 0.9, 1.6, lx, 4.6, lz, 8);
  flagPole(K, lx + 5, lz - 2, 0x2f7fd0);
  (K.highSpots || (K.highSpots = [])).push([lx, 6.3, lz]);
};
LM.harbor = (K, R, T2, Rn) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, B = K.B;
  water(K, x0 + 2, z0 + 14, x1 - 2, z1 - 1);
  // pier into the water with fishing spots
  const px = cx - 6;
  box(B, M.wood, 4, 0.5, 22, px, 0.5, z0 + 24, 0, { col: true }); for (let i = 0; i < 6; i++) for (const k of [-1, 1]) pipe(B, M.bark, px + k * 1.8, 0, z0 + 14 + i * 4, px + k * 1.8, 1, z0 + 14 + i * 4, 0.15, 6);
  railing(B, px + 2, z0 + 14, px + 2, z0 + 35, 1);
  ship(K, cx + 14, z0 + 28);
  lighthouse(K, x0 + 6, z1 - 6);
  K.fishSpots = [[px - 2.6, z0 + 20], [px - 2.6, z0 + 27], [px - 2.6, z0 + 33]]; K.fishStall = [px - 8, z0 + 6];
  K.boatDeck = [cx + 14, z0 + 28];
};
LM.turbines = (K, R) => {
  const [x0, z0, x1, z1] = R;
  windTurbine(K, x0 + 10, z0 + 10, 36); windTurbine(K, x1 - 10, z0 + 14, 40); windTurbine(K, (x0 + x1) / 2, z1 - 8, 44);
  updraft(K, (x0 + x1) / 2, z0 + 14, 50);
};
LM.solarTower = (K, R) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, B = K.B;
  cyl(B, M.concreteDark, 2.4, 34, cx, 0, cz, 20, { col: true });
  const rec = K.mesh(new THREE.CylinderGeometry(2.8, 2.8, 5, 20), glow(0xfff2b0, 2.4), cx, 36, cz);
  K.anim.push((dt, t) => { rec.material.emissiveIntensity = 2 + Math.sin(t * 3) * 0.4; });
  for (let i = 0; i < 70; i++) {
    const a = (i / 70) * PI * 2 * 3.3, r = 9 + (i / 70) * 16, mx = cx + Math.cos(a) * r, mz = cz + Math.sin(a) * r * 0.7;
    if (mx < x0 + 1 || mx > x1 - 1 || mz < z0 + 1 || mz > z1 - 1) continue;
    pipe(B, M.darkSteel, mx, 0, mz, mx, 1.4, mz, 0.06, 5);
    seg3(B, M.chrome, mx - Math.sin(a) * 1, 1.4 + 0.5, mz + Math.cos(a) * 1, mx + Math.sin(a) * 1, 1.4 - 0.5, mz - Math.cos(a) * 1, 1.6, 0.05);
  }
  liftTower(K, cx + 6, cz, 30, { color: 0xf2c200, w: 3, d: 3 });
};
LM.giantTree = (K, R) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, B = K.B;
  cyl(B, M.bark, 3, 20, cx, 0, cz, 14, { col: true });
  for (let i = 0; i < 6; i++) B.add(ico(), i % 2 ? M.leaf : M.leaf2, cx + Math.cos(i) * 5, 22 + (i % 3) * 2, cz + Math.sin(i) * 5, 0, i, 0, 7, 5, 7, { cast: true });
  // a spiral of planks up the trunk to a tree house
  for (let i = 0; i < 44; i++) { const a = i * 0.36, y = 0.4 + i * 0.4; const px = cx + Math.cos(a) * 4.1, pz = cz + Math.sin(a) * 4.1; box(B, M.wood, 1.6, 0.14, 1.0, px, y - 0.14, pz, -a, { cast: false }); colBox(px, pz, 0.8, 0.5, y - 0.3, y, -a); }
  box(B, M.wood, 9, 0.3, 9, cx, 18, cz, 0, { col: true }); railing(B, cx - 4.5, cz - 4.5, cx + 4.5, cz - 4.5, 18.3, 1, M.wood); railing(B, cx - 4.5, cz + 4.5, cx + 4.5, cz + 4.5, 18.3, 1, M.wood);
  box(B, M.wood, 4, 3, 4, cx + 2, 18.3, cz + 2, 0, { col: true }); seg3(B, paint(0xa8302a, 0.8, 0), cx + 2, 22.4, cz + 2, cx + 2, 22.4, cz + 2.01, 4.6, 0.3);
  (K.highSpots || (K.highSpots = [])).push([cx - 2, 18.3, cz - 2], [cx + 2, 21.4, cz + 2]);
  zipline(K, x0 + 5, z0 + 5, x1 - 5, z1 - 6, 15);
};
LM.crystalCave = (K, R) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2 + 3, B = K.B;
  const dm = K.mesh(new THREE.SphereGeometry(1, 28, 12, 0, PI * 2, 0, PI / 2), rockM(0x5a5068), cx, 0, cz, 0, 0, 0, false); dm.scale.set(20, 12, 13); dm.receiveShadow = true;
  addDome(cx, cz, 0, 20, 12, 13, 0);
  const cols = [0x7af0ff, 0xff5fa2, 0xb388ff, 0x3ddc84];
  for (let i = 0; i < 16; i++) { const a = (i / 16) * PI * 2, rx = 20 * 0.9, rz = 13 * 0.9; crystalCluster(B, cx + Math.cos(a) * rx * (0.6 + (i % 3) * 0.15), cz + Math.sin(a) * rz * (0.6 + (i % 3) * 0.15), 1.4 + (i % 3) * 0.6, cols[i % 4], false); }
  crystalCluster(B, cx, cz, 4, 0xb388ff, false);
  K.light.color.setHex(0xb388ff); K.light.intensity = 25; K.light.distance = 45; K.light.position.set(cx, 16, cz);
  (K.highSpots || (K.highSpots = [])).push([cx + 3, 11.6, cz]);
};
LM.funFair = (K, R) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  ferris(K, cx - 12, cz + 2, 0, 12);
  carousel(K, cx + 14, cz + 4);
  for (let i = 0; i < 3; i++) tent(K, x0 + 6 + i * 8, z0 + 4, [0xd8262a, 0x2f7fd0, 0xf2c200][i]);
  fireworks(K, [[x1 - 4, z1 - 4], [x1 - 10, z1 - 4], [x1 - 4, z1 - 10]], true, [x1 - 8, z0 + 4]);
};
LM.derrick = (K, R) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, B = K.B;
  const red = paint(0xd8262a, 0.45, 0.45);
  for (const [lx, lz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) pipe(B, red, cx + lx, 1.2, cz + lz, cx + lx * 0.2, 38, cz + lz * 0.2, 0.2, 6);
  for (let h = 4; h < 36; h += 4) { const k = 1 - h / 47; for (const s of [-1, 1]) { box(B, red, 8 * k, 0.2, 0.2, cx, h, cz + s * 4 * k); box(B, red, 0.2, 0.2, 8 * k, cx + s * 4 * k, h, cz); } }
  box(B, M.plate, 12, 1.2, 12, cx, 0, cz, 0, { col: true });
  S.flare(K, x1 - 8, z1 - 12, {});
  for (let i = 0; i < 2; i++) pumpjack(K, x0 + 8, z0 + 8 + i * 12, i);
  liftTower(K, cx - 9, cz, 20, { color: 0xd8262a, w: 3, d: 3 });
};
LM.dam = (K, R) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, B = K.B, zz = z1 - 8;
  box(B, M.concrete, x1 - x0 - 2, 18, 6, cx, 0, zz, 0, { col: true });
  railing(B, x0 + 1, zz - 3, x1 - 1, zz - 3, 18); railing(B, x0 + 1, zz + 3, x1 - 1, zz + 3, 18);
  water(K, x0 + 2, z0 + 2, x1 - 2, zz - 3.2);
  // the spillway: a sheet of falling water and spray
  const fall = K.mesh(new THREE.PlaneGeometry(8, 17.6), ownMat(new THREE.MeshStandardMaterial({ color: 0xdff2fa, roughness: 0.1, transparent: true, opacity: 0.75, depthWrite: false })), cx, 9, zz - 3.05, 0, PI, 0, false);
  K.anim.push((dt, t) => { fall.material.opacity = 0.62 + Math.sin(t * 9) * 0.06 + Math.random() * 0.06; if (Math.random() < 0.5) emit.water(cx + (Math.random() - 0.5) * 7, 17, zz - 3.3, 0, -1, 0.2); });
  addEmitter((ex, ey, ez) => emit.steam(ex, ey, ez, 0.8), 6, cx, 0.5, zz - 4);
  liftTower(K, x0 + 5, zz - 5, 18, { color: 0x2f7fd0, w: 3, d: 3 });
  (K.highSpots || (K.highSpots = [])).push([cx + 10, 18.2, zz], [x1 - 4, 18.2, zz]);
  K.fishSpots = [[x0 + 8, z0 + 1], [cx, z0 + 1], [x1 - 8, z0 + 1]];
  K.fishStall = [x1 - 6, z0 - 1.5];
};
LM.neonTower = (K, R, T2, Rn) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, B = K.B;
  facadeBuilding(K, cx, cz + 6, 14, 14, 46, Math.floor(Rn() * 900), '#2c3540', { bay: 3.5, floor: 3.6, glass: '#1a3a5a', style: 2 });
  for (let y = 6; y < 46; y += 8) box(B, glow([0xff5fa2, 0x38e1ff, 0xb388ff][(y / 8) % 3 | 0], 2), 14.3, 0.3, 14.3, cx, y, cz + 6);
  pipe(B, M.steel, cx, 46.4, cz + 6, cx, 58, cz + 6, 0.2, 8); addGlow(K.group, cx, 58, cz + 6, 4, 0xff3030);
  const scr = K.mesh(new THREE.PlaneGeometry(12, 6.5), glow(0x38e1ff, 1.4), cx + 18, 7, z1 - 4, 0, PI, 0, false);
  K.anim.push((dt, t) => { scr.material.color.setHSL((t * 0.05) % 1, 0.8, 0.5); scr.material.emissive.copy(scr.material.color); });
  box(B, M.darkSteel, 12.6, 0.4, 0.6, cx + 18, 3.6, z1 - 3.7); pipe(B, M.darkSteel, cx + 13, 0, z1 - 3.6, cx + 13, 3.8, z1 - 3.6, 0.15, 6); pipe(B, M.darkSteel, cx + 23, 0, z1 - 3.6, cx + 23, 3.8, z1 - 3.6, 0.15, 6);
  liftTower(K, cx - 12, cz, 24, { color: 0xb388ff, w: 3, d: 3 });
};
LM.chem = (K, R, T2) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  S.columns(K, cx - 10, cz + 4, T2); S.spheres(K, cx + 14, cz - 6, T2); S.pipes(K, cx, z1 - 6, T2);
};
LM.airfield = (K, R) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, B = K.B;
  pave(K, M.asphalt, x0 + 1, cz - 6, x1 - 1, cz + 6, 0.02);
  for (let x = x0 + 4; x < x1 - 4; x += 6) box(B, M.lineWhite, 3, 0.02, 0.3, x, 0.03, cz, 0, { cast: false });
  for (let x = x0 + 2; x < x1; x += 5) for (const k of [-1, 1]) { box(B, glow(0x38e1ff, 1.2), 0.3, 0.2, 0.3, x, 0, cz + k * 6.4, 0, { cast: false }); }
  plane(K, cx + 6, cz + 2, PI / 2, 0.75);
  liftTower(K, x0 + 6, z1 - 6, 16, { color: 0xf2f2ee, w: 4, d: 4 });
  windsock(K, x1 - 4, z1 - 4);
};
LM.farm = (K, R, T2) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  S.barn(K, cx - 12, cz + 4); S.silos(K, cx + 12, cz + 6, T2);
  windmill(K, x1 - 5, z0 + 5);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) { const fx = x0 + 3 + i * 1.5, fz = z0 + 3 + k * 6; K.B.add(GEO.box, M.wood, fx, 0.5, fz, 0, 0, 0, 0.1, 1, 6); }
};
LM.salt = (K, R) => {
  const [x0, z0, x1, z1] = R, B = K.B;
  for (let i = 0; i < 4; i++) { const px = x0 + 8 + i * 12, pz = z1 - 10 - (i % 2) * 5, h = 7 + (i % 3) * 3; B.add(new THREE.ConeGeometry(1, 1, 6, 1), flat(0xf8f6f0, 0.95), px, h / 2, pz, 0, i, 0, h * 1.4, h, h * 1.4); addCone(px, pz, i, h * 1.4, h, h * 1.4, 0); }
  for (let i = 0; i < 3; i++) { pave(K, flat([0xf5c6d6, 0xf0f2f5, 0xdcecf2][i], 0.2), x0 + 2 + i * 17, z0 + 2, x0 + 16 + i * 17, z0 + 14, 0.03); }
  (K.highSpots || (K.highSpots = [])).push([x0 + 20, 13, z1 - 15]);
};
LM.mesas = (K, R) => {
  const [x0, z0, x1, z1] = R, B = K.B, red = rockM(0xb8613a);
  const tops = [];
  for (let i = 0; i < 5; i++) {
    const px = x0 + 7 + i * 10, pz = z0 + 10 + (i % 2) * 16, h = 6 + i * 2.5, r = 3.2;
    B.add(new THREE.CylinderGeometry(r, r * 1.25, h, 7), red, px, h / 2, pz, 0, i, 0, 1, 1, 1); colCyl(px, pz, r * 1.1, 0, h);
    tops.push([px, h, pz]);
  }
  for (let i = 0; i < 4; i++) { const a = tops[i], b = tops[i + 1]; seg3(B, M.wood, a[0], a[1] - 0.1, a[2], b[0], b[1] - 0.1, b[2], 1.4, 0.15); const L = Math.hypot(b[0] - a[0], b[2] - a[2]), yaw = Math.atan2(b[0] - a[0], b[2] - a[2]); for (let k = 1; k < 8; k++) { const t = k / 8; colBox(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t, 0.7, L / 16 + 0.1, 0, a[1] + (b[1] - a[1]) * t, yaw); } }
  // steps up to the first pillar
  for (let k = 0; k < 6; k++) box(B, red, 2, (k + 1), 1.4, tops[0][0] - 4.5 + k * 0.2, 0, tops[0][2] - 4 - k * 1.2 + 6, 0, { col: true });
  for (const t of tops) (K.highSpots || (K.highSpots = [])).push(t);
};
LM.island = (K, R) => {
  const [x0, z0, x1, z1] = R, cx = (x0 + x1) / 2, B = K.B;
  water(K, x0 + 2, z0 + 16, x1 - 2, z1 - 1);
  pave(K, gmat('gravel', 0xf0dca8), x0, z0, x1, z0 + 17, 0.02);
  for (let i = 0; i < 7; i++) VEG.palm(B, x0 + 4 + i * 7.5, z0 + 3 + (i % 2) * 4, 1.1);
  hut(K, cx, z0 + 10); lighthouse(K, x1 - 6, z1 - 6);
  box(B, M.wood, 3.4, 0.5, 16, cx - 14, 0.4, z0 + 24, 0, { col: true });
  K.fishSpots = [[cx - 16, z0 + 22], [cx - 16, z0 + 29], [cx - 12, z0 + 31]]; K.fishStall = [x0 + 5, z0 + 12];
};

function excavator(K, x, y, z, yaw) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; K.group.add(g);
  const yel = paint(0xf2b705, 0.4, 0.4), part = (w, h, d, px, py, pz, m = yel, rx = 0) => { const o = new THREE.Mesh(GEO.box, m); o.scale.set(w, h, d); o.position.set(px, py, pz); o.rotation.x = rx; o.castShadow = true; g.add(o); return o; };
  for (const k of [-1, 1]) part(1.2, 1.2, 6, k * 1.8, 0.6, 0, M.rubberBlack);
  const top = new THREE.Group(); top.position.y = 1.3; g.add(top);
  const tp = (w, h, d, px, py, pz, m = yel, rx = 0) => { const o = new THREE.Mesh(GEO.box, m); o.scale.set(w, h, d); o.position.set(px, py, pz); o.rotation.x = rx; o.castShadow = true; top.add(o); return o; };
  tp(4, 1.6, 4.6, 0, 0.8, -0.4); tp(1.8, 1.8, 1.8, -1.0, 2.5, 1.0, M.carGlass); tp(0.6, 0.6, 6, 0.8, 3.2, 3.6, yel, -0.6); tp(0.5, 0.5, 4, 0.8, 3.4, 7.4, yel, 0.9); tp(1.6, 1.2, 1.2, 0.8, 1.6, 8.6, M.darkSteel);
  K.anim.push((dt, t) => { top.rotation.y = Math.sin(t * 0.25) * 0.9; });
  colBox(x, z, 3, 3, y, y + 4, yaw);
}
function ship(K, x, z) {
  const B = K.B, hull = paint(0x23394d, 0.5, 0.3);
  box(B, hull, 8, 3.4, 26, x, 0, z, 0, { col: true }); cone(B, hull, 4, 0.5, 4, x, 0, z + 13, 4);
  box(B, M.white, 6, 4, 6, x, 3.4, z - 8, 0, { col: true }); box(B, M.glassDark, 6.1, 0.9, 5, x, 6.2, z - 8);
  for (let i = 0; i < 2; i++) container(B, paint([0xd8262a, 0x3aa655][i], 0.5, 0.4), x, 3.4 + i * 2.6, z + 3, PI / 2);
  colBox(x, z + 3, 1.25, 3.05, 3.4, 8.6);
  (K.highSpots || (K.highSpots = [])).push([x, 8.8, z + 3]);
}
function water(K, x0, z0, x1, z1) {
  const m = ownMat(M.water.clone()); m.color.setHex(0x2a7f9a);
  K.mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), m, (x0 + x1) / 2, 0.07, (z0 + z1) / 2, -PI / 2, 0, 0, false).receiveShadow = true;
  K.anim.push((dt) => { if (m.normalMap) m.normalMap.offset.x += dt * 0.01; });
  (K.waters || (K.waters = [])).push([x0, z0, x1, z1]);
}
function carousel(K, x, z) {
  const B = K.B;
  cyl(B, M.concreteDark, 6, 0.4, x, 0, z, 24, { col: true });
  const g = new THREE.Group(); g.position.set(x, 0.4, z); K.group.add(g);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(6.4, 2.4, 24), ownMat(new THREE.MeshStandardMaterial({ map: stripes(), roughness: 0.6 }))); roof.position.y = 5.6; roof.castShadow = true; g.add(roof);
  const pole = new THREE.Mesh(GEO.cyl(12), paint(0xd9a441, 0.3, 0.8)); pole.scale.set(0.5, 5, 0.5); pole.position.y = 2.5; g.add(pole);
  const horses = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2, hx = Math.cos(a) * 4.3, hz = Math.sin(a) * 4.3;
    const rod = new THREE.Mesh(GEO.cyl(8), paint(0xd9a441, 0.3, 0.8)); rod.scale.set(0.05, 4.4, 0.05); rod.position.set(hx, 2.3, hz); g.add(rod);
    const h = new THREE.Mesh(GEO.box, paint([0xf2f2ee, 0x9b5cff, 0xff5fa2, 0x38e1ff][i % 4], 0.4, 0.1)); h.scale.set(0.4, 0.6, 1.4); h.position.set(hx, 1.2, hz); h.rotation.y = -a; g.add(h); horses.push(h);
  }
  const bulbs = glow(0xffd28a, 1.5);
  for (let i = 0; i < 24; i++) { const a = (i / 24) * PI * 2, b = new THREE.Mesh(GEO.sph, bulbs); b.scale.setScalar(0.1); b.position.set(Math.cos(a) * 6.3, 4.5, Math.sin(a) * 6.3); g.add(b); }
  const rides = [];
  K.uses.push({
    x: x + 6.8, z, y: 0, r: 2, label: () => (rides.length ? null : 'سوار چرخ‌وفلک اسبی شو'), go: (p) => {
      const P = rideStart(p, { x: x + 4.3, y: 1.2, z, yaw: 0, stand: false }); if (P) { rides.push({ p, P, t: 0, h: horses[0] }); Audio.play('ding'); G.game && G.game.prog && G.game.prog.bump('carousel'); }
    },
  });
  K.anim.push((dt, t) => {
    g.rotation.y += dt * 0.6; horses.forEach((h, i) => { h.position.y = 1.3 + Math.sin(t * 2.4 + i) * 0.35; });
    for (let i = rides.length - 1; i >= 0; i--) {
      const r = rides[i]; r.t += dt; const a = -g.rotation.y, hp = r.h.position;
      const wx = x + hp.x * Math.cos(-a) + hp.z * Math.sin(-a), wz = z - hp.x * Math.sin(-a) + hp.z * Math.cos(-a);
      r.P.x = wx; r.P.y = hp.y + 0.55; r.P.z = wz; r.P.oy = r.P.y; r.P.yaw = g.rotation.y + PI;
      if (r.t > 20 || r.p.perch !== r.P) { rides.splice(i, 1); if (r.p.perch === r.P) { r.P.out = { x: x + 7, y: 0, z, yaw: PI / 2 }; r.p.unperch(); } }
    }
  });
}
function stripes() { const c = document.createElement('canvas'); c.width = 256; c.height = 32; const x = c.getContext('2d'); for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#f4f4ef' : '#d8262a'; x.fillRect(i * 16, 0, 16, 32); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function tent(K, x, z, col) {
  const B = K.B; box(B, paint(col, 0.7, 0), 5, 2.4, 4, x, 0, z, 0, { col: true }); B.add(new THREE.ConeGeometry(3.6, 2.4, 4), paint(0xf4f4ef, 0.7, 0), x, 3.6, z, 0, PI / 4, 0);
  box(B, glow(0xffd28a, 1), 4.6, 0.1, 0.1, x, 2.4, z - 2.05);
}
function hut(K, x, z) {
  const B = K.B; box(B, M.wood, 6, 3, 5, x, 0, z, 0, { col: true }); B.add(new THREE.ConeGeometry(4.6, 2.6, 4), paint(0xc9a96a, 0.95, 0), x, 4.3, z, 0, PI / 4, 0);
  (K.highSpots || (K.highSpots = [])).push([x, 5.8, z]);
}
function windmill(K, x, z) {
  const B = K.B; cone(B, M.white, 2.6, 1.6, 9, x, 0, z, 10); colCyl(x, z, 2.4, 0, 9); cone(B, paint(0xa8302a, 0.8, 0), 2, 0.2, 2.4, x, 9, z, 10);
  const r = new THREE.Group(); r.position.set(x, 8.4, z - 2); K.group.add(r);
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(GEO.box, M.wood); b.scale.set(1.2, 7, 0.1); b.position.y = 3.6; const pv = new THREE.Group(); pv.rotation.z = (i * PI) / 2; pv.add(b); r.add(pv); }
  K.anim.push((dt) => { r.rotation.z += dt * 0.7; });
}
function windsock(K, x, z) { const B = K.B; pipe(B, M.steel, x, 0, z, x, 6, z, 0.07, 6); const s = new THREE.Mesh(new THREE.ConeGeometry(0.4, 2, 10, 1, true), paint(0xff7a00, 0.8, 0)); s.rotation.z = PI / 2; s.position.set(x + 1, 5.8, z); K.group.add(s); K.anim.push((dt, t) => { s.rotation.y = Math.sin(t * 0.5) * 0.4; }); }

// ---------------------------------------------------------------- big attractions (fill the other back quadrant)
const BIG = {
  cable: (K, R) => cableCar(K, R[0] + 6, R[1] + 6, R[2] - 6, R[3] - 6, 24),
  zip: (K, R) => zipline(K, R[0] + 5, R[3] - 5, R[2] - 6, R[1] + 6, 18),
  rings: (K, R) => { const cx = (R[0] + R[2]) / 2, cz = (R[1] + R[3]) / 2; ringCourse(K, cx, cz, 10, 16); trampoline(K, cx - 8, cz + 6, 2.2, 21); trampoline(K, cx + 8, cz - 6, 2.2, 21); },
  balloon: (K, R, T2) => { const cx = (R[0] + R[2]) / 2, cz = (R[1] + R[3]) / 2; balloon(K, cx, cz, T2.balloon || 0xd8262a); trampoline(K, R[0] + 6, R[3] - 6); },
  parkour: (K, R) => parkour(K, R[0] + 4, (R[1] + R[3]) / 2 - 6, PI / 2, 9, 0x9b5cff),
  ferris: (K, R) => ferris(K, (R[0] + R[2]) / 2, (R[1] + R[3]) / 2, 0, 12),
  slide: (K, R) => { const x = R[0] + 5, z = R[1] + 6; slide(K, x, z, Math.atan2(R[2] - 6 - x, R[3] - 6 - z), 13); },
  lake: (K, R) => { water(K, R[0] + 4, R[1] + 6, R[2] - 4, R[3] - 3); const px = (R[0] + R[2]) / 2; K.B && box(K.B, M.wood, 3, 0.5, 14, px, 0.4, R[1] + 10, 0, { col: true }); K.fishSpots = [[px - 2.2, R[1] + 12], [px + 2.2, R[1] + 14], [px - 2.2, R[1] + 16]]; K.fishStall = [px + 8, R[1] + 3]; },
  lava: (K, R) => { const cx = (R[0] + R[2]) / 2, cz = (R[1] + R[3]) / 2; lavaPool(K, cx, cz, 16, 11); for (let i = 0; i < 6; i++) { const sx = cx - 13 + i * 5.2, sz = cz + Math.sin(i * 1.7) * 4, h = 0.8 + i * 0.35; cyl(K.B, rockM(0x2a2522), 1.1, h, sx, 0, sz, 7, { col: true }); } (K.highSpots || (K.highSpots = [])).push([cx + 13, 2.8, cz]); },
  geysers: (K, R) => { for (let i = 0; i < 5; i++) geyser(K, R[0] + 8 + i * 10, R[1] + 8 + (i % 2) * 20, true); },
  icerink: (K, R) => { icePatch(K, R[0] + 3, R[1] + 3, R[2] - 3, R[3] - 3); speedPad(K, R[0] + 8, (R[1] + R[3]) / 2, PI / 2, 22); speedPad(K, R[2] - 8, (R[1] + R[3]) / 2, -PI / 2, 22); },
  mushrooms: (K, R) => { for (let i = 0; i < 7; i++) mushroom(K, R[0] + 6 + i * 7, R[1] + 8 + (i % 3) * 10, 0.8 + i * 0.22, [0xd8262a, 0xff7a00, 0x9b5cff][i % 3]); },
  tele: (K, R) => { teleports(K, [R[0] + 6, R[1] + 6, 0], [R[2] - 6, R[3] - 8, PI]); teleports(K, [R[2] - 6, R[1] + 6, 0], [R[0] + 6, R[3] - 8, PI], 0x3ddc84); },
  fireworks: (K, R) => { const cx = (R[0] + R[2]) / 2, cz = (R[1] + R[3]) / 2; pave(K, M.concrete, cx - 14, cz - 10, cx + 14, cz + 10, 0.03); fireworks(K, [[cx - 10, cz + 6], [cx, cz + 8], [cx + 10, cz + 6], [cx - 6, cz - 6], [cx + 6, cz - 6]], true, [cx, cz - 9]); for (let i = 0; i < 4; i++) flagPole(K, cx - 12 + i * 8, cz + 10, [0xd8262a, 0x2f7fd0, 0xf2c200, 0x3aa655][i]); },
  cannonRange: (K, R) => { const cx = (R[0] + R[2]) / 2, cz = (R[1] + R[3]) / 2; cannon(K, R[0] + 6, R[1] + 6, Math.atan2(R[2] - R[0], R[3] - R[1]), 0.7, 24); for (let i = 0; i < 3; i++) K.mesh(new THREE.RingGeometry(2 + i * 2.4, 3 + i * 2.4, 32), flat(i % 2 ? 0xf4f4ef : 0xd8262a, 0.8), R[2] - 14, 0.05 + i * 0.002, R[3] - 12, -PI / 2, 0, 0, false); trampoline(K, R[2] - 14, R[3] - 12, 2.2, 15); },
  updrafts: (K, R) => { for (let i = 0; i < 3; i++) updraft(K, R[0] + 10 + i * 17, R[1] + 10 + (i % 2) * 18, 46); },
  trampField: (K, R) => { for (let i = 0; i < 6; i++) trampoline(K, R[0] + 8 + (i % 3) * 16, R[1] + 10 + Math.floor(i / 3) * 18, 2.4, 18 + i); },
  speedTrack: (K, R) => { const [x0, z0, x1, z1] = R; speedPad(K, x0 + 8, (z0 + z1) / 2, 0); speedPad(K, (x0 + x1) / 2, z1 - 6, PI / 2); speedPad(K, x1 - 8, (z0 + z1) / 2, PI); speedPad(K, (x0 + x1) / 2, z0 + 6, -PI / 2); },
};
const BIG_FA = { cable: 'تله‌کابین', zip: 'زیپ‌لاین', rings: 'مسابقه حلقه‌های هوایی', balloon: 'بالن', parkour: 'پارکور', ferris: 'چرخ و فلک', slide: 'سرسره غول‌پیکر', lake: 'دریاچه ماهیگیری', lava: 'دریاچه گدازه', geysers: 'آبفشان‌ها', icerink: 'پیست یخ', mushrooms: 'قارچ‌های فنری', tele: 'دروازه‌های تله‌پورت', fireworks: 'میدان آتش‌بازی', cannonRange: 'توپ انسانی', updrafts: 'جریان هوای بالارو', trampField: 'میدان ترامپولین', speedTrack: 'پیست سرعت' };

// small attractions (front strips and spare spots)
const SMALL = {
  speed: (K, x, z, R) => speedPad(K, x, z, R() < 0.5 ? 0 : PI / 2),
  tramp: (K, x, z) => trampoline(K, x, z),
  cannon: (K, x, z) => cannon(K, x, z, PI * 0.15, 0.8, 22),
  vending: (K, x, z) => vending(K, x, z, PI),
  geyser: (K, x, z) => geyser(K, x, z),
  updraft: (K, x, z) => updraft(K, x, z, 40),
  mush: (K, x, z) => mushroom(K, x, z, 1.1),
  tele: (K, x, z) => teleports(K, [x, z, PI], [-58, 18, PI / 2], 0x38e1ff),
};

// ---------------------------------------------------------------- the twenty themes
const TH = [
  { k: 'desert', fa: 'معدن صحرا', color: '#e0a84a', desc: 'معدن سنگ طلا در دل کویر، کاکتوس و شتر', places: ['تپه‌های طلایی', 'دره خشک', 'واحه نخل‌ها', 'شن‌زار بادی', 'کویر سنگی'],
    ground: ['gravel', 0xe6c690], outer: ['gravel', 0xdcb97c], hill: 0xc9a06a, mount: 0xc28c58, rock: 0xa8744a, atmo: { top: 0x3f86d8, hor: 0xf2dcae, fog: 0xead6a8, k: 0.7 }, fall: 'sand', amb: 'desert',
    veg: 'cactus', vegN: 26, animal: ['camel', 5], wallHex: '#e2cfa2', signBg: '#7a4a00', accent: 0xd8262a,
    item: 'ore', h: { title: 'استخراج سنگ طلا', pick: 'کندن سنگ طلا', drop: 'تحویل به سنگ‌شکن', pay: 24, node: 'ore', stat: 'ore', anim: 'hammer' },
    structs: ['drill', 'crusher', 'genset', 'office', 'tanks'], lm: 'oreMount', bigs: ['cable', 'zip', 'rings', 'balloon', 'parkour'], smalls: ['speed', 'cannon', 'tramp', 'vending', 'updraft'],
    jobs: { fix: 'تعمیر ماشین‌آلات معدن', check: 'بازرسی تجهیزات معدن', panel: 'گزارش تولید معدن' } },
  { k: 'snow', fa: 'پایگاه قطبی', color: '#bfe8ff', desc: 'برف، یخ لغزنده، پنگوئن و شفق قطبی', places: ['قله یخی', 'دریاچه یخ‌زده', 'دره برفی', 'کوه سپید', 'شفق شمالی'],
    ground: ['concrete', 0xf4f8ff, 0.7], outer: ['concrete', 0xeef4fb, 0.7], hill: 0xeef4fb, mount: 0xdfe8f2, rock: 0x9aa6b4, snowCaps: 1, atmo: { top: 0x5a8fd0, hor: 0xe4eef8, fog: 0xe8f0f8, k: 0.6 }, fall: 'snow', aurora: 1, noRain: 1, amb: 'snow',
    veg: 'snowPine', vegN: 30, animal: ['penguin', 8], wallHex: '#cfd8e2', signBg: '#1d4ea8', accent: 0x2f7fd0, domeHex: 0xeef2f5,
    item: 'ice', h: { title: 'برش یخ', pick: 'بریدن قالب یخ', drop: 'تحویل به سردخانه', pay: 20, node: 'ice', stat: 'ice', anim: 'drill' },
    structs: ['dome', 'dish', 'genset', 'tanks', 'office'], lm: 'polar', bigs: ['cable', 'icerink', 'slide', 'rings', 'zip'], smalls: ['tramp', 'vending', 'speed', 'tele', 'geyser'],
    jobs: { fix: 'گرم نگه داشتن پایگاه', check: 'بازرسی مخازن سوخت', weld: 'جوشکاری گنبدها', panel: 'تنظیم آنتن‌ها' } },
  { k: 'volcano', fa: 'نیروگاه آتشفشان', color: '#ff5a1f', desc: 'گدازه، آبفشان داغ و فوران آتشفشان', places: ['دهانه سرخ', 'رود گدازه', 'دشت خاکستر', 'چشمه‌های داغ', 'کوه آتش'],
    ground: ['gravel', 0x4a403a], outer: ['gravel', 0x3a3330], hill: 0x3a3330, mount: 0x2e2826, rock: 0x4a3a30, atmo: { top: 0x4a3a48, hor: 0xc8785a, fog: 0x7a5a50, k: 0.6 }, fall: 'ash', amb: 'volcano',
    veg: 'dead', vegN: 18, animal: ['goat', 4], wallHex: '#8a7f74', signBg: '#8a1a1a', accent: 0xff5a1f,
    item: 'ore', h: { title: 'جمع کردن سنگ آتشفشانی', pick: 'کندن سنگ گوگرد', drop: 'تحویل به آزمایشگاه', pay: 26, node: 'sulfur', stat: 'ore', anim: 'hammer' },
    structs: ['pipes', 'tanks', 'flare', 'genset', 'hall'], lm: 'volcano', bigs: ['lava', 'geysers', 'zip', 'parkour', 'cable'], smalls: ['geyser', 'tramp', 'cannon', 'vending', 'updraft'],
    jobs: { fix: 'تعمیر نیروگاه زمین‌گرمایی', check: 'کنترل فشار بخار', weld: 'جوش لوله‌های بخار' } },
  { k: 'space', fa: 'پایگاه فضایی', color: '#9fb6ff', desc: 'پرتاب موشک، برج کنترل و بارش شهاب', places: ['سکوی آلفا', 'سکوی بتا', 'برج کنترل', 'آشیانه مریخ', 'سکوی ستاره'],
    ground: ['concrete', 0xc9ced4], outer: ['gravel', 0xb8b0a0], hill: 0x8a8a80, mount: 0x9a9080, rock: 0x7a7468, atmo: { top: 0x1f4a9a, hor: 0xa8c4e8, fog: 0xb4c8e0, k: 0.4 }, meteors: 1, amb: 'space',
    veg: 'lamp', vegN: 10, animal: ['robot', 4], wallHex: '#e9edf0', signBg: '#1d3550', accent: 0x2f7fd0,
    item: 'crate', structs: ['dish', 'lab', 'tanks', 'robots', 'hall'], lm: 'launch', bigs: ['rings', 'parkour', 'tele', 'balloon', 'slide'], smalls: ['speed', 'tramp', 'tele', 'vending', 'updraft'],
    jobs: { fix: 'آماده‌سازی موشک', check: 'بازرسی مخازن سوخت موشک', panel: 'محاسبه مسیر پرتاب' } },
  { k: 'moon', fa: 'پایگاه ماه', color: '#d0d0d8', desc: 'جاذبه کم، آسمان سیاه، زمین در آسمان', places: ['دهانه آرام', 'دریای آرامش', 'دره قمری', 'کوه نیم‌ماه', 'سمت تاریک'],
    ground: ['gravel', 0xa4a4a8], outer: ['gravel', 0x96969a], hill: 0x8a8a90, mount: 0x7a7a80, rock: 0x6a6a70, atmo: { top: 0x000000, hor: 0x0a0a14, fog: 0x14141c, k: 1, space: 1 }, gravity: 0.38, noRain: 1, meteors: 1, amb: 'space',
    veg: 'rocks', vegN: 26, animal: ['robot', 3], wallHex: '#dfe4e8', signBg: '#2a2a3a', accent: 0xd9a441, domeHex: 0xdfe4e8,
    item: 'crystal', h: { title: 'استخراج هلیوم-۳', pick: 'برداشت سنگ ماه', drop: 'تحویل به پایگاه', pay: 30, node: 'moonrock', stat: 'ore', anim: 'drill' },
    structs: ['dome', 'dish', 'lab', 'genset', 'solar'], lm: 'moonBase', bigs: ['parkour', 'trampField', 'rings', 'tele', 'cannonRange'], smalls: ['tramp', 'speed', 'cannon', 'vending', 'tramp'],
    jobs: { fix: 'تعمیر پایگاه ماه', weld: 'جوشکاری گنبد', panel: 'ارتباط با زمین', clean: 'تمیز کردن پنل‌های غبارگرفته' } },
  { k: 'harbor', fa: 'بندر صیادی', color: '#38a3ff', desc: 'آب، جرثقیل بندری، ماهیگیری و کشتی', places: ['اسکله آبی', 'خلیج مرجان', 'فانوس دریایی', 'لنگرگاه', 'ساحل صدف'],
    ground: ['concrete', 0xc4c0b8], outer: ['grass', 0x9fc07a], hill: 0x6a8a4a, mount: 0x8a8a7a, rock: 0x7a7468, atmo: { top: 0x2f78d8, hor: 0xbfe0f0, fog: 0xc4dcec, k: 0.35 }, amb: 'harbor',
    veg: 'palm', vegN: 14, animal: ['crab', 6], wallHex: '#d8d2c6', signBg: '#0b3d6b', accent: 0x2f7fd0,
    item: 'fish', h: { title: 'ماهیگیری', pick: 'ماهیگیری از اسکله', drop: 'فروش به بازار ماهی', pay: 22, node: 'fish', stat: 'fish', anim: 'crouch', dur: 3 },
    structs: ['crane', 'tanks', 'hall', 'lighthouse', 'genset'], lm: 'harbor', bigs: ['ferris', 'zip', 'slide', 'fireworks', 'balloon'], smalls: ['tramp', 'vending', 'speed', 'cannon'],
    jobs: { fix: 'تعمیر تجهیزات بندر', check: 'بازرسی جرثقیل‌ها', panel: 'تنظیم فانوس' } },
  { k: 'wind', fa: 'مزرعه بادی', color: '#a8e0ff', desc: 'توربین‌های غول‌پیکر و جریان هوای بالارونده', places: ['تپه باد', 'دشت توربین', 'گردنه طوفان', 'دامنه نسیم', 'بلندی‌های آبی'],
    ground: ['grass', 0xa8c880], outer: ['grass', 0x9cc070], hill: 0x6a9a4a, mount: 0x8a9a7a, rock: 0x7a7a6a, atmo: { top: 0x3a88e0, hor: 0xcfe8f8, fog: 0xc8e0f0, k: 0.3 }, amb: 'wind',
    veg: 'tree', vegN: 22, animal: ['sheep', 7], wallHex: '#e0e6ea', signBg: '#1d6a8a', accent: 0x38a3ff,
    item: 'crate', structs: ['turbines', 'genset', 'office', 'solar', 'hall'], lm: 'turbines', bigs: ['updrafts', 'balloon', 'rings', 'zip', 'parkour'], smalls: ['updraft', 'tramp', 'speed', 'vending'],
    jobs: { fix: 'تعمیر توربین‌ها', clean: 'تمیز کردن پنل‌ها', panel: 'ثبت تولید برق' } },
  { k: 'solar', fa: 'دره خورشیدی', color: '#ffd21a', desc: 'میدان آینه‌ها، برج خورشیدی و سکوی سرعت', places: ['آینه‌های طلایی', 'برج خورشید', 'دشت پنل', 'دره نور', 'تپه آفتاب'],
    ground: ['gravel', 0xd8c49a], outer: ['gravel', 0xccb88a], hill: 0xb89a6a, mount: 0xb08a5a, rock: 0x9a7a5a, atmo: { top: 0x2f78e0, hor: 0xf8e8c0, fog: 0xf0e0b8, k: 0.5 }, amb: 'desert',
    veg: 'bush', vegN: 20, animal: ['fox', 3], wallHex: '#ece4d0', signBg: '#8a6a00', accent: 0xf2c200,
    item: 'crate', structs: ['solar', 'genset', 'office', 'lab', 'tanks'], lm: 'solarTower', bigs: ['rings', 'parkour', 'speedTrack', 'balloon', 'slide'], smalls: ['speed', 'tramp', 'vending', 'tele'],
    jobs: { clean: 'شستشوی آینه‌ها و پنل‌ها', fix: 'تعمیر مبدل برق', panel: 'تنظیم ردیاب خورشید' } },
  { k: 'forest', fa: 'جنگل چوب‌بری', color: '#3aa655', desc: 'درختان بلند، چوب‌بری، قارچ فنری و گوزن', places: ['کاج‌های بلند', 'دره مه‌آلود', 'رود جنگلی', 'تپه بلوط', 'کلبه چوبی'],
    ground: ['grass', 0x7aa060], outer: ['grass', 0x6a9450], hill: 0x3f6a32, mount: 0x5a7a4a, rock: 0x6a6a5a, atmo: { top: 0x3a80c8, hor: 0xc8e0c8, fog: 0xb8d0b8, k: 0.35 }, fall: 'leaves', amb: 'forest',
    veg: 'pine', vegN: 40, animal: ['deer', 5], wallHex: '#b89a74', signBg: '#2a5a1a', accent: 0x3aa655,
    item: 'log', h: { title: 'چوب‌بری', pick: 'بریدن کنده درخت', drop: 'تحویل به کارگاه اره', pay: 20, node: 'log', stat: 'wood', anim: 'hammer' },
    structs: ['sawmill', 'belt', 'office', 'genset', 'greenhouse'], lm: 'giantTree', bigs: ['mushrooms', 'zip', 'lake', 'slide', 'balloon'], smalls: ['mush', 'tramp', 'vending', 'geyser'],
    jobs: { fix: 'تعمیر ماشین‌های چوب‌بری', clean: 'آبیاری نهال‌ها', panel: 'ثبت درخت‌های کاشته‌شده' } },
  { k: 'crystal', fa: 'معدن کریستال', color: '#b388ff', desc: 'کریستال‌های درخشان و دروازه تله‌پورت', places: ['غار نور', 'دره بلور', 'کوه یاقوت', 'چشمه آبی', 'تالار فیروزه'],
    ground: ['gravel', 0x8f86a8], outer: ['gravel', 0x7a7294], hill: 0x5a5068, mount: 0x6a5a7a, rock: 0x4a4058, atmo: { top: 0x3a3a8a, hor: 0xc8b0e8, fog: 0xa898c8, k: 0.5 }, amb: 'crystal',
    veg: 'crystal', vegN: 18, animal: ['fox', 3], wallHex: '#cfc6e0', signBg: '#4a2a7a', accent: 0xb388ff,
    item: 'crystal', h: { title: 'استخراج کریستال', pick: 'جدا کردن کریستال', drop: 'تحویل به آزمایشگاه', pay: 30, node: 'crystal', stat: 'crystal', anim: 'drill' },
    structs: ['lab', 'drill', 'genset', 'tanks', 'office'], lm: 'crystalCave', bigs: ['tele', 'parkour', 'mushrooms', 'rings', 'zip'], smalls: ['tele', 'tramp', 'mush', 'vending', 'updraft'],
    jobs: { fix: 'تعمیر دستگاه برش', check: 'اندازه‌گیری انرژی کریستال‌ها', panel: 'تحلیل داده کریستال' } },
  { k: 'fun', fa: 'شهربازی صنعتی', color: '#ff5fa2', desc: 'چرخ و فلک، ترامپولین، سرسره و آتش‌بازی', places: ['پارک شادی', 'میدان چرخ و فلک', 'سرزمین ترامپولین', 'پارک سرسره', 'شهر آتش‌بازی'],
    ground: ['concrete', 0xd8d0c8], outer: ['grass', 0x9cc070], hill: 0x6a9a4a, mount: 0x8a9a7a, rock: 0x7a7a6a, atmo: { top: 0x3a80e0, hor: 0xf0d8e8, fog: 0xe0d0e0, k: 0.3 }, amb: 'fun',
    veg: 'tree', vegN: 24, animal: ['chicken', 0], wallHex: '#f0e0f0', signBg: '#8a1a5a', accent: 0xff5fa2, balloon: 0x9b5cff,
    item: 'crate', structs: ['hall', 'genset', 'office', 'belt', 'tanks'], lm: 'funFair', bigs: ['slide', 'balloon', 'trampField', 'fireworks', 'cannonRange'], smalls: ['tramp', 'cannon', 'speed', 'vending', 'mush'],
    jobs: { fix: 'تعمیر وسایل بازی', check: 'بازرسی ایمنی وسایل', panel: 'تنظیم نورپردازی' } },
  { k: 'oil', fa: 'میدان نفتی', color: '#ffc21a', desc: 'دکل حفاری، تلمبه‌های نفتی و مشعل', places: ['چاه‌های سیاه', 'دشت مشعل', 'تپه پمپ', 'دره قیر', 'بیابان نفت'],
    ground: ['gravel', 0xb8a080], outer: ['gravel', 0xb09a78], hill: 0x9a8058, mount: 0xa08860, rock: 0x7a6a50, atmo: { top: 0x3a7ad0, hor: 0xe8d4b0, fog: 0xd8c8a8, k: 0.4 }, amb: 'gas',
    veg: 'dead', vegN: 14, animal: ['goat', 3], wallHex: '#d8ccb8', signBg: '#5a3a00', accent: 0xd8262a,
    item: 'barrel', structs: ['pumpjacks', 'tanks', 'flare', 'genset', 'pipes'], lm: 'derrick', bigs: ['cannonRange', 'zip', 'rings', 'parkour', 'balloon'], smalls: ['cannon', 'speed', 'tramp', 'vending'],
    jobs: { fix: 'سرویس تلمبه‌های نفت', check: 'بازرسی شیرهای خط لوله', weld: 'جوش لوله‌های نفت' } },
  { k: 'dam', fa: 'سد برق‌آبی', color: '#38e1ff', desc: 'سد بلند، آبشار، دریاچه و زیپ‌لاین', places: ['سد بزرگ', 'آبشار نقره', 'دریاچه پشت سد', 'دره رود', 'تونل آب'],
    ground: ['concrete', 0xc8c8c0], outer: ['grass', 0x8ab070], hill: 0x5a8a42, mount: 0x7a8a6a, rock: 0x6a6a5a, atmo: { top: 0x3a82d8, hor: 0xc8e0f0, fog: 0xc0d8e8, k: 0.3 }, amb: 'water',
    veg: 'pine', vegN: 26, animal: ['deer', 3], wallHex: '#d0d4d8', signBg: '#0b4d6b', accent: 0x38a3ff,
    item: 'fish', h: { title: 'ماهیگیری در دریاچه', pick: 'ماهیگیری', drop: 'فروش ماهی', pay: 22, node: 'fish', stat: 'fish', anim: 'crouch', dur: 3 },
    structs: ['hall', 'tanks', 'genset', 'office', 'belt'], lm: 'dam', bigs: ['zip', 'slide', 'cable', 'rings', 'balloon'], smalls: ['tramp', 'vending', 'geyser', 'speed'],
    jobs: { fix: 'تعمیر توربین آبی', check: 'بازرسی دریچه‌های سد', panel: 'تنظیم خروجی برق' } },
  { k: 'tech', fa: 'پارک فناوری', color: '#38e1ff', desc: 'برج نئون، ربات، سکوی سرعت و تله‌پورت', places: ['دره سیلیکون', 'برج نئون', 'مرکز داده', 'آزمایشگاه رباتیک', 'شهرک هوشمند'],
    ground: ['concrete', 0xb9c4d0], outer: ['grass', 0x8ab070], hill: 0x5a8a42, mount: 0x7a8a8a, rock: 0x6a6a6a, atmo: { top: 0x2a5ab8, hor: 0xb8d0f0, fog: 0xa8c0e0, k: 0.35 }, amb: 'tech',
    veg: 'lamp', vegN: 18, animal: ['robot', 5], wallHex: '#dfe8ef', signBg: '#1a2a4a', accent: 0x38e1ff, neon: 0xff5fa2,
    item: 'crate', structs: ['lab', 'robots', 'dish', 'office', 'solar'], lm: 'neonTower', bigs: ['tele', 'parkour', 'rings', 'ferris', 'slide'], smalls: ['speed', 'tele', 'tramp', 'vending', 'updraft'],
    jobs: { fix: 'تعمیر ربات‌ها', panel: 'برنامه‌نویسی سرورها', clean: 'تمیز کردن پنل‌ها' } },
  { k: 'chem', fa: 'مجتمع شیمیایی', color: '#3ddc84', desc: 'برج‌های تقطیر، مخازن رنگی و لوله‌کشی', places: ['برج‌های تقطیر', 'مخازن رنگی', 'واحد سبز', 'آزمایشگاه رنگ', 'لوله‌های پیچ‌درپیچ'],
    ground: ['concrete', 0xc4c8c0], outer: ['grass', 0x94b478], hill: 0x5a8a42, mount: 0x8a8a7a, rock: 0x6a6a5a, atmo: { top: 0x3a80d0, hor: 0xd0e4d0, fog: 0xc8dcc8, k: 0.3 }, amb: 'gas',
    veg: 'bush', vegN: 18, animal: ['fox', 2], wallHex: '#dce4dc', signBg: '#0b4d2c', accent: 0x3ddc84, liquid: 0x3ddc84, tank: 0xdff0e0,
    item: 'barrel', structs: ['columns', 'spheres', 'pipes', 'lab', 'tanks'], lm: 'chem', bigs: ['parkour', 'zip', 'cable', 'rings', 'balloon'], smalls: ['geyser', 'speed', 'tramp', 'vending'],
    jobs: { check: 'نمونه‌برداری شیمیایی', weld: 'جوش لوله‌ها', panel: 'کنترل واکنشگاه' } },
  { k: 'air', fa: 'فرودگاه باری', color: '#f2f2ee', desc: 'هواپیمای باری، باند پرواز و حلقه‌های هوایی', places: ['باند شمالی', 'آشیانه بزرگ', 'برج مراقبت', 'باند شرقی', 'پایگاه هوایی'],
    ground: ['concrete', 0xc8ccd0], outer: ['grass', 0x9cbc78], hill: 0x6a9a4a, mount: 0x8a9a8a, rock: 0x7a7a7a, atmo: { top: 0x3a88e0, hor: 0xd0e4f4, fog: 0xc8dcec, k: 0.3 }, planes: 1, amb: 'air',
    veg: 'bush', vegN: 14, animal: ['chicken', 0], wallHex: '#e6eaee', signBg: '#1d3a6a', accent: 0xff7a00,
    item: 'freight', structs: ['hangar', 'tanks', 'office', 'genset', 'belt'], lm: 'airfield', bigs: ['rings', 'balloon', 'parkour', 'cannonRange', 'zip'], smalls: ['speed', 'tramp', 'vending', 'updraft'],
    jobs: { fix: 'سرویس هواپیما', check: 'بازرسی چرخ‌ها و باند', panel: 'برنامه پرواز' } },
  { k: 'farm', fa: 'مزرعه کشت و صنعت', color: '#b8f000', desc: 'سیلو، باغ میوه، گاو و گوسفند', places: ['سیلوهای طلایی', 'باغ سیب', 'گندم‌زار', 'دامداری', 'گلخانه‌ها'],
    ground: ['grass', 0xa8c070], outer: ['grass', 0x9cbc68], hill: 0x6a9a42, mount: 0x8a9a6a, rock: 0x7a7a6a, atmo: { top: 0x3a88e0, hor: 0xe0ecd0, fog: 0xd0e0c8, k: 0.3 }, fall: 'leaves', amb: 'farm',
    veg: 'tree', vegN: 26, animal: ['cow', 4], animal2: ['sheep', 4], animal3: ['chicken', 5], wallHex: '#e8dcc0', signBg: '#5a6a00', accent: 0xa8302a,
    item: 'fruit', h: { title: 'برداشت میوه', pick: 'چیدن میوه', drop: 'تحویل به انبار', pay: 18, node: 'fruit', stat: 'fruit', anim: 'crouch', dur: 1.8 },
    structs: ['greenhouse', 'silos', 'barn', 'belt', 'genset'], lm: 'farm', bigs: ['balloon', 'slide', 'lake', 'ferris', 'trampField'], smalls: ['tramp', 'vending', 'speed', 'cannon'],
    jobs: { clean: 'آبیاری و تمیزکاری', check: 'بازرسی سیلوها', fix: 'تعمیر نوار بسته‌بندی' } },
  { k: 'salt', fa: 'دریاچه نمک', color: '#ffd6e4', desc: 'دشت سفید نمک، فلامینگو و پیست سرعت', places: ['سفید بی‌کران', 'ساحل صورتی', 'جزیره نمک', 'دشت آینه', 'برکه فلامینگو'],
    ground: ['concrete', 0xfaf8f4, 0.6], outer: ['concrete', 0xf4f0ea, 0.6], hill: 0xe8e0d8, mount: 0xd8ccc0, rock: 0xb8aca0, atmo: { top: 0x3a8ae8, hor: 0xf8eef2, fog: 0xf4e8ee, k: 0.5 }, amb: 'desert',
    veg: 'rocks', vegN: 10, animal: ['flamingo', 8], wallHex: '#f0eae4', signBg: '#8a3a5a', accent: 0xff5fa2,
    item: 'salt', h: { title: 'برداشت نمک', pick: 'جمع کردن نمک', drop: 'تحویل به کارخانه نمک', pay: 18, node: 'salt', stat: 'salt', anim: 'crouch', dur: 2 },
    structs: ['belt', 'silos', 'office', 'genset', 'tanks'], lm: 'salt', bigs: ['rings', 'cannonRange', 'speedTrack', 'balloon', 'parkour'], smalls: ['speed', 'tramp', 'vending', 'cannon'],
    jobs: { fix: 'تعمیر نوار نمک', check: 'بازرسی سیلوها', panel: 'ثبت تولید نمک' } },
  { k: 'canyon', fa: 'دره سرخ', color: '#d8613a', desc: 'ستون‌های سنگی، پل معلق و پارکور', places: ['ستون‌های سنگی', 'پل معلق', 'دره عقاب', 'صخره‌های بلند', 'گذرگاه باد'],
    ground: ['gravel', 0xc8805a], outer: ['gravel', 0xbc7450], hill: 0xa85a3a, mount: 0xb8613a, rock: 0x8a4a2a, atmo: { top: 0x3a80d8, hor: 0xf0c8a8, fog: 0xe0b898, k: 0.5 }, amb: 'desert',
    veg: 'cactus', vegN: 16, animal: ['goat', 5], wallHex: '#e0c0a8', signBg: '#7a2a0a', accent: 0xd8613a,
    item: 'ore', h: { title: 'استخراج مس', pick: 'کندن سنگ مس', drop: 'تحویل به سنگ‌شکن', pay: 22, node: 'copper', stat: 'ore', anim: 'hammer' },
    structs: ['drill', 'crusher', 'office', 'genset', 'belt'], lm: 'mesas', bigs: ['zip', 'parkour', 'cable', 'rings', 'balloon'], smalls: ['tramp', 'cannon', 'speed', 'updraft', 'vending'],
    jobs: { fix: 'تعمیر ماشین‌آلات', check: 'بازرسی صخره‌ها', panel: 'گزارش معدن' } },
  { k: 'island', fa: 'جزیره گرمسیری', color: '#3ddcc8', desc: 'نخل، آب فیروزه‌ای، سرسره و ماهیگیری', places: ['ساحل نارگیل', 'خلیج آبی', 'تپه سبز', 'جنگل نخل', 'اسکله مرجان'],
    ground: ['grass', 0xb4e08a], outer: ['gravel', 0xf0dca8], hill: 0x4f9a3a, mount: 0x5a8a4a, rock: 0x6a6a5a, atmo: { top: 0x2a8ae8, hor: 0xc8f0f0, fog: 0xc0e8ec, k: 0.4 }, amb: 'harbor',
    veg: 'palm', vegN: 30, animal: ['crab', 8], wallHex: '#f0e6d0', signBg: '#0b6b5a', accent: 0x3ddcc8,
    item: 'fish', h: { title: 'ماهیگیری گرمسیری', pick: 'ماهیگیری', drop: 'فروش به رستوران ساحلی', pay: 22, node: 'fish', stat: 'fish', anim: 'crouch', dur: 3 },
    structs: ['hall', 'lighthouse', 'genset', 'greenhouse', 'office'], lm: 'island', bigs: ['slide', 'zip', 'fireworks', 'balloon', 'mushrooms'], smalls: ['tramp', 'vending', 'mush', 'speed'],
    jobs: { fix: 'تعمیر ژنراتور جزیره', clean: 'آبیاری باغ', panel: 'تنظیم فانوس' } },
];
export const THEMES = TH;
const ITEM_FA = { ore: 'سنگ معدن', ice: 'قالب یخ', crystal: 'کریستال', fish: 'ماهی', log: 'کنده چوب', fruit: 'سبد میوه', salt: 'کیسه نمک', crate: 'جعبه قطعات', barrel: 'بشکه', freight: 'بسته بار' };

// ---------------------------------------------------------------- the hundred zone definitions
export const REGIONS = [];
TH.forEach((t, ti) => t.places.forEach((pl, v) => {
  const big = t.bigs[v % t.bigs.length];
  REGIONS.push({ id: 'r' + (ti * 5 + v), region: true, theme: t.k, ti, v, seed: 1000 + ti * 97 + v * 13, name: t.fa + ' · ' + pl, short: pl, color: t.color, desc: t.desc + ' · ویژه: ' + BIG_FA[big], amb: t.amb, big });
}));

// harvest node meshes
function node(kind) {
  return (K, x, z, i) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); K.group.add(g);
    const add = (geo, mat, px, py, pz, sx, sy, sz, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.scale.set(sx, sy, sz); m.rotation.y = ry; m.castShadow = true; g.add(m); return m; };
    const dd = GEO._dd || (GEO._dd = Object.assign(new THREE.DodecahedronGeometry(1, 0), { userData: { shared: true } }));
    if (kind === 'ore' || kind === 'copper' || kind === 'sulfur' || kind === 'moonrock') {
      add(dd, rockM(kind === 'moonrock' ? 0x8a8a90 : kind === 'sulfur' ? 0x4a403a : 0x7a6a58), 0, 0.6, 0, 1.1, 0.8, 1.0, i);
      const vein = kind === 'copper' ? 0x3ac0a0 : kind === 'sulfur' ? 0xf2e040 : kind === 'moonrock' ? 0x9fe8ff : 0xffcc33;
      for (let k = 0; k < 4; k++) add(GEO.box, glow(vein, 0.6, 0.3), Math.cos(k * 1.6) * 0.75, 0.6 + (k % 2) * 0.35, Math.sin(k * 1.6) * 0.75, 0.22, 0.18, 0.22, k);
    } else if (kind === 'ice') {
      for (let k = 0; k < 3; k++) add(GEO.box, ownMat(new THREE.MeshStandardMaterial({ color: 0xcfefff, roughness: 0.05, transparent: true, opacity: 0.8 })), (k - 1) * 0.6, 0.5 + (k % 2) * 0.3, 0, 0.8, 1 + (k % 2) * 0.6, 0.8, k);
    } else if (kind === 'crystal') {
      crystalClusterMesh(g, 0xb388ff);
    } else if (kind === 'log') {
      add(GEO.cyl(10), M.bark, 0, 1.6, 0, 0.45, 3.2, 0.45); add(GEO._ico || ico(), M.leaf, 0, 4.2, 0, 2, 2, 2);
    } else if (kind === 'fruit') {
      add(GEO.cyl(8), M.bark, 0, 0.8, 0, 0.18, 1.6, 0.18); add(ico(), M.leaf2, 0, 2.2, 0, 1.5, 1.2, 1.5);
      for (let k = 0; k < 6; k++) add(GEO.sph, paint(0xe8332a, 0.5, 0), Math.cos(k) * 1.2, 2 + (k % 2) * 0.4, Math.sin(k) * 1.2, 0.16, 0.16, 0.16);
    } else if (kind === 'salt') {
      add(new THREE.ConeGeometry(1, 1, 7), flat(0xfbfaf6, 0.9), 0, 0.5, 0, 1.2, 1, 1.2, i);
    } else if (kind === 'fish') {
      add(GEO.box, M.wood, 0, 0.5, 0, 0.5, 1, 0.5); add(GEO.cyl(6), M.bark, 0.6, 1.2, 0, 0.03, 2.4, 0.03).rotation.z = -0.5;
    }
    colCyl(x, z, kind === 'log' || kind === 'fruit' ? 0.5 : 0.9, 0, kind === 'fish' ? 1 : 1.2);
    return g;
  };
}
function crystalClusterMesh(g, color) {
  const oct = GEO._oct || (GEO._oct = Object.assign(new THREE.OctahedronGeometry(1, 0), { userData: { shared: true } }));
  for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(oct, glow(color, 1.2, 0.15)); const a = i * 1.3, l = 1 + (i % 3) * 0.5; m.position.set(Math.cos(a) * 0.3, l * 0.55, Math.sin(a) * 0.3); m.scale.set(0.28, l, 0.28); m.rotation.set(Math.cos(a) * 0.3, a, Math.sin(a) * 0.3); g.add(m); }
}

// ---------------------------------------------------------------- build one region
const QUAD = { WB: [-64, 25, -10, 64], EB: [10, 25, 64, 64], WF: [-64, -22, -10, 12], EF: [10, -22, 64, 12] };
export function buildRegion(K, def) {
  const t = TH[def.ti], v = def.v, R = rng(def.seed);
  K.uses = []; K.findUse = (p) => cityAction(K, p);
  K.theme = t; K.highSpots = [];
  K.hillMat = rockM(t.hill); K.mountMat = rockM(t.mount); K.rockMat = rockM(t.rock);
  if (t.snowCaps) K.snowCaps = flat(0xf8fbff, 0.8);
  baseZone(K, { title: def.name, sub: t.desc.split('،')[0], ground: gmat(t.ground[0], t.ground[1], t.ground[2] || 1), outer: gmat(t.outer[0], t.outer[1], t.outer[2] || 1, 8), signBg: t.signBg, backdrop: 'mountains' });
  road(K, -66, 18, 66, 18, 7, { yellow: true });
  K.noSpots = [];
  // the landmark in one back quadrant, the big attraction in the other
  const [qL, qB] = v % 2 ? ['WB', 'EB'] : ['EB', 'WB'];
  LM[t.lm](K, QUAD[qL], t, R);
  BIG[def.big](K, QUAD[qB], t);
  // the work in the front quadrants: three structures and the harvest field
  const halves = [[-51, -5], [-23, -5], [23, -5], [51, -5]];
  const order = [0, 1, 2, 3].sort(() => R() - 0.5);
  const hv = order[3];
  let dropAt = null;
  for (let i = 0; i < 3; i++) {
    const key = t.structs[(v + i) % t.structs.length], [hx, hz] = halves[order[i]];
    const d = S[key](K, hx, hz, t, R);
    if (!dropAt && d) dropAt = d;
  }
  // harvest: nodes in a loose grid in the free half, the buyer beside it; fishing by the water
  const [hx, hz] = halves[hv];
  const H = t.h;
  if (H && H.node !== 'fish') {
    const nodes = [];
    for (let i = 0; i < 6; i++) nodes.push([hx - 8 + (i % 3) * 8, hz - 8 + Math.floor(i / 3) * 10]);
    const bx = hx + (hx < 0 ? 9 : -9), bz = hz + 10;
    buyer(K, bx, bz, t, H.drop);
    harvest(K, { id: 'h' + def.id, title: H.title, desc: H.pick + ' و ' + H.drop + '؛ هر تکه پول دارد و دوباره رشد می‌کند.', item: t.item, nodes, make: node(H.node), pickLabel: H.pick, dropLabel: H.drop + ' (' + ITEM_FA[t.item] + ')', drop: [bx, bz - 2.6], pay: H.pay, anim: H.anim, dur: H.dur || 2.4, stat: H.stat, hint: H.pick + '! بار را به ' + H.drop.replace('تحویل به ', '').replace('فروش به ', '') + ' ببر.', max: 2, regrow: 45 });
  } else S[t.structs[(v + 3) % t.structs.length]](K, hx, hz, t, R);
  if (K.fishSpots) {
    const F = H && H.node === 'fish' ? H : { title: 'ماهیگیری', pick: 'ماهیگیری', drop: 'فروش ماهی', pay: 22, stat: 'fish' };
    const [fx, fz] = K.fishStall || [K.fishSpots[0][0] + 6, K.fishSpots[0][1] - 6];
    buyer(K, fx, fz, t, F.drop);
    harvest(K, { id: 'f' + def.id, title: F.title, desc: 'از کنار آب ماهی بگیر و به غرفه ماهی بفروش.', item: 'fish', nodes: K.fishSpots, make: node('fish'), pickLabel: F.pick, dropLabel: F.drop + ' (ماهی)', drop: [fx, fz - 2.6], pay: F.pay, anim: 'crouch', dur: 3, stat: 'fish', hint: 'ماهی گرفتی! به غرفه ماهی ببر.', max: 2, regrow: 30, per: 4 });
  }
  // the carry mission: a store near the gate, a site by a structure
  const item = t.item;
  K.slot('store', 30, -36, 30, -34.5, { kind: 'pickup', item, label: 'برداشتن ' + ITEM_FA[item], anim: 'crouch' });
  stackProps(K, 30, -33.6, item);
  const [dx, dz] = dropAt || [-30, 8];
  K.slot('site', dx, dz, dx, dz + 1.5, { kind: 'drop', label: 'تحویل ' + ITEM_FA[item], anim: 'crouch' });
  box(K.B, paint(t.accent, 0.5, 0.3), 2, 0.12, 2, dx, 0, dz + 0.6, 0, { cast: false });
  // small attractions along the front strips
  const strip = [[-38, -36], [-22, -38], [44, -36], [56, -30], [40, -28]];
  for (let i = 0; i < 3; i++) { const [sx, sz] = strip[(v + i) % strip.length]; SMALL[t.smalls[(v + i) % t.smalls.length]](K, sx, sz, R); }
  // a car to drive (with nitro) by the gate
  new PlayerCar(K, 26, -42.5, PI / 2, [0xd21f2b, 0x2f7fd0, 0xf2c200, 0x3aa655, 0x9b5cff][v]);
  // vegetation round the edges
  const veg = VEG[t.veg];
  for (let i = 0; i < t.vegN; i++) {
    const side = R(); let x, z;
    if (side < 0.35) { x = -67 + R() * 4; z = -40 + R() * 106; } else if (side < 0.7) { x = 63 + R() * 4; z = -40 + R() * 106; } else { x = -60 + R() * 120; z = 66 + R() * 2.5; }
    if (Math.abs(x) < 8 || !isFree(x, z, 1.4)) continue;
    veg(K.B, x, z, 0.8 + R() * 0.6);
  }
  outerTrees(K, 30, (B, x, z, s) => veg(B, x, z, s));
  // animals
  for (const a of [t.animal, t.animal2, t.animal3]) if (a && a[1]) { const q = QUAD[R() < 0.5 ? 'WF' : 'EF']; animals(K, a[0], a[1], [q[0] + 2, q[1] + 2, q[2] - 2, q[3] - 2]); }
  // collectibles: five golden helmets (high places first), coin trails, a chest
  const spots = [];
  const hs = K.highSpots.slice();
  while (spots.length < 3 && hs.length) spots.push(hs.splice(Math.floor(R() * hs.length), 1)[0]);
  const hidden = [[-66, -44], [66, -44], [-66, 64], [66, 64], [0, 66], [-40, 20.5], [40, 20.5], [-8, -12], [8, 40]];
  while (spots.length < 5) { const h = hidden.splice(Math.floor(R() * hidden.length), 1)[0]; spots.push([h[0], 0, h[1]]); }
  goldHelmets(K, spots);
  const trails = [];
  trails.push(Array.from({ length: 10 }, (_, i) => [2.6, 0, -36 + i * 3]));
  trails.push(Array.from({ length: 12 }, (_, i) => [-44 + i * 4, 0, 18.5 + Math.sin(i * 0.8) * 1.5]));
  trails.push(Array.from({ length: 8 }, (_, i) => [-2.6, Math.sin((i / 7) * PI) * 3, 30 + i * 3]));
  coinTrails(K, trails);
  const cs = [[-60, 60], [60, 60], [-60, -18], [60, -18], [-30, 62], [30, 62]], c = cs[Math.floor(R() * cs.length)];
  chest(K, c[0], 0, c[1], c[0] < 0 ? PI / 2 : -PI / 2);
  // missions from the work spots there are
  const J = t.jobs, place = def.short, M2 = [];
  const add = (tag, title, desc, n, reward) => { if ((K.slots[tag] || []).length) M2.push({ title, desc, kind: 'work', tag, count: Math.min(n, K.slots[tag].length), reward }); };
  add('fix', J.fix || 'تعمیرات', place + ': ' + (J.fix || 'تعمیرات') + '. نشانگرها را دنبال کن و هر کدام را درست کن.', 3, 220);
  add('check', J.check || 'بازرسی', place + ': ' + (J.check || 'بازرسی تجهیزات') + ' را انجام بده.', 3, 190);
  add('weld', J.weld || 'جوشکاری', place + ': ' + (J.weld || 'جوشکاری') + '؛ ماسک را بزن و جوش بده.', 3, 240);
  add('panel', J.panel || 'کار کنترلی', place + ': ' + (J.panel || 'کار کنترلی') + '.', 2, 180);
  add('clean', J.clean || 'تمیزکاری', place + ': ' + (J.clean || 'تمیزکاری') + '.', 3, 170);
  M2.push({ title: 'جابجایی ' + ITEM_FA[item], desc: ITEM_FA[item] + ' را از انبار کنار دروازه بردار و به محل کار ببر.', kind: 'carry', src: 'store', dst: 'site', count: 4, reward: 210 });
  K.missions = M2;
  for (const tag of Object.keys(K.slots)) {
    const list = K.slots[tag].filter((s) => s.kind === 'work');
    if (list.length) K.npcJobs.push({ title: (J[tag] || 'کار'), spots: list.map((s) => [s.pos.x + (s.pos.x - s.look.x) * 0.4, s.pos.z + (s.pos.z - s.look.z) * 0.4 + 0.5, s.anim]) });
  }
  K.npcJobs.push({ title: 'نگهبانی', spots: [[10, -40, 'inspect'], [-12, 14, 'phone'], [12, 22, 'inspect']] });
  K.workerN = [4, 6];
  K.atmo = t;
  K.camInside = null;
}

function buyer(K, x, z, t, label) {
  const B = K.B;
  box(B, paint(t.accent, 0.5, 0.3), 5, 2.6, 3, x, 0, z, 0, { col: true });
  box(B, M.wood, 5.4, 0.2, 3.4, x, 2.6, z);
  box(B, M.wood, 4, 1, 0.6, x, 0, z - 2, 0, { col: true });
  signBoard(K, [label.replace('تحویل به ', '').replace('فروش به ', '')], x, z - 1.6, PI, 3.6, 1, { bg: t.signBg, wall: true, y: 2.8 });
}
function stackProps(K, x, z, item) {
  const B = K.B;
  if (item === 'barrel') for (let i = 0; i < 4; i++) barrel(B, x - 0.8 + (i % 2) * 0.7, 0, z + Math.floor(i / 2) * 0.7, M.sheetBlue);
  else if (item === 'log') for (let i = 0; i < 5; i++) pipe(B, M.bark, x - 1.2, 0.3 + (i % 3) * 0.5, z + Math.floor(i / 3) * 0.5, x + 1.2, 0.3 + (i % 3) * 0.5, z + Math.floor(i / 3) * 0.5, 0.25, 8);
  else for (let i = 0; i < 6; i++) box(B, item === 'ice' ? M.glass : item === 'salt' ? M.white : M.cardboard, 0.6, 0.5, 0.6, x - 0.7 + (i % 3) * 0.7, Math.floor(i / 3) * 0.5, z, 0);
  colBox(x, z + 0.2, 1.2, 0.5, 0, 1);
}
