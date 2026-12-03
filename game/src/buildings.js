// Buildings: towers with walk-in lobbies & sliding doors, apartments with shops, houses with interiors & hinged doors
import * as THREE from 'three';
import { G } from './ctx.js';
import { boxUV, mat, gableRoof, jitterColor, Batch, MULTI } from './geo.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addCollider } from './physics.js';
import { signTex } from './textures.js';
import { pick, range } from './noise.js';

// rotation k*PI/2 helpers
export function frame(cx, cy, cz, rot) {
  const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot));
  return {
    cx, cy, cz, rot,
    x: (lx, lz) => cx + lx * c + lz * s,
    z: (lx, lz) => cz - lx * s + lz * c,
    box(lx0, lx1, lz0, lz1) { // world AABB
      const xs = [this.x(lx0, lz0), this.x(lx1, lz1)], zs = [this.z(lx0, lz0), this.z(lx1, lz1)];
      return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
    },
  };
}

// place a local box (center lx,ly,lz size w,h,d) into batch + optional collider
export function lbox(ctx, f, key, lx, ly, lz, w, h, d, color, opts = {}) {
  const g = opts.geo || boxUV(w, h, d, opts.su || 1, opts.sv || 1, opts);
  ctx.bs.add(key, g, mat(f.x(lx, lz), f.cy + ly, f.z(lx, lz), f.rot + (opts.ry || 0), 1, 1, 1, opts.rx || 0), color);
  if (opts.col) {
    const b = f.box(lx - w / 2, lx + w / 2, lz - d / 2, lz + d / 2);
    const c = addCollider({ k: 'box', ...b, y0: f.cy + ly - h / 2, y1: f.cy + ly + h / 2, walk: opts.walk !== false, noCam: opts.noCam }, ctx.ch.key);
    return c;
  }
  return null;
}

// split wall rect (0..len, 0..height) minus openings into rectangles
function wallRects(len, height, openings) {
  const out = []; let x = 0;
  const ops = openings.slice().sort((a, b) => a.x0 - b.x0);
  for (const o of ops) {
    if (o.x0 > x) out.push([x, o.x0, 0, height]);
    if (o.y0 > 0) out.push([o.x0, o.x1, 0, o.y0]);
    if (o.y1 < height) out.push([o.x0, o.x1, o.y1, height]);
    x = o.x1;
  }
  if (x < len) out.push([x, len, 0, height]);
  return out;
}

// wall along local x (at lz) or along local z (at lx). openings in [0..len] along the wall
function wall(ctx, f, axis, at, from, len, height, thick, openings, color, key = 'paint', glassOps = true) {
  for (const [a0, a1, y0, y1] of wallRects(len, height, openings)) {
    const w = a1 - a0, h = y1 - y0; if (w < 0.01 || h < 0.01) continue;
    const mid = from + (a0 + a1) / 2;
    if (axis === 'x') lbox(ctx, f, key, mid, (y0 + y1) / 2, at, w, h, thick, color, { col: y0 < 2.0, walk: false });
    else lbox(ctx, f, key, at, (y0 + y1) / 2, mid, thick, h, w, color, { col: y0 < 2.0, walk: false });
  }
  if (glassOps) for (const o of openings) {
    if (o.door) continue;
    const mid = from + (o.x0 + o.x1) / 2, w = o.x1 - o.x0, h = o.y1 - o.y0;
    if (axis === 'x') { lbox(ctx, f, 'glass', mid, (o.y0 + o.y1) / 2, at, w, h, 0.03, 0xffffff, { col: true, walk: false, noCam: true }); lbox(ctx, f, 'paint', mid, o.y0 - 0.04, at, w + 0.1, 0.08, thick + 0.12, 0xf0ede6); }
    else { lbox(ctx, f, 'glass', at, (o.y0 + o.y1) / 2, mid, 0.03, h, w, 0xffffff, { col: true, walk: false, noCam: true }); lbox(ctx, f, 'paint', at, o.y0 - 0.04, mid, thick + 0.12, 0.08, w + 0.1, 0xf0ede6); }
  }
}

// ---------- doors ----------

// door geometry is merged into one mesh per moving part and cached by size/colour (shared between chunks)
const doorGeoCache = new Map();
function cachedGeo(key, make) { let g = doorGeoCache.get(key); if (!g) { g = make(); g.userData.shared = true; doorGeoCache.set(key, g); } return g; }
let slideMat = null;
function getSlideMat() {
  if (!slideMat) slideMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.45, transparent: true, depthWrite: false });
  return slideMat;
}
const sensorMats = {};
function sensorMat(hex) { return sensorMats[hex] || (sensorMats[hex] = new THREE.MeshBasicMaterial({ color: hex })); }
// geometry with an RGBA colour attribute (alpha drives transparency)
function rgbaGeo(parts) {
  const geos = [];
  for (const [g0, m, hex, a] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0; g.applyMatrix4(m); g.deleteAttribute('uv');
    const n = g.attributes.position.count; const c = new THREE.Color(hex); const arr = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { arr[i * 4] = c.r; arr[i * 4 + 1] = c.g; arr[i * 4 + 2] = c.b; arr[i * 4 + 3] = a; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 4)); geos.push(g);
  }
  const out = mergeGeometries(geos, false); for (const g of geos) g.dispose(); return out;
}

// hinged door at local (lx, lz) on a wall along local x, width dw; opens inward (-z)
export function hingedDoor(ctx, f, lx, lz, dw, dh, color, interiorBox) {
  const pivot = new THREE.Group();
  const hx = lx - dw / 2;
  pivot.position.set(f.x(hx, lz), f.cy, f.z(hx, lz));
  pivot.rotation.y = f.rot;
  // panel + raised insets + brass knobs on both sides: one mesh
  const geo = cachedGeo('h|' + dw.toFixed(2) + '|' + dh.toFixed(2) + '|' + color, () => {
    const b = new Batch(); const pc = new THREE.Color(color);
    b.add(boxUV(dw - 0.04, dh - 0.02, 0.06), mat(dw / 2, dh / 2, 0), pc, MULTI.rough);
    for (const yy of [0.7, 0.32]) b.add(boxUV(dw * 0.6, dh * 0.3, 0.08), mat(dw / 2, dh * yy, 0), pc.clone().multiplyScalar(0.92), MULTI.rough);
    const ks = new THREE.SphereGeometry(0.045, 10, 8);
    for (const kz of [0.07, -0.07]) b.add(ks, mat(dw - 0.12, 1.0, kz), 0xd4b04a, MULTI.chrome);
    ks.dispose(); return b.build();
  });
  const panel = new THREE.Mesh(geo, G.mats.multi); panel.castShadow = true; panel.receiveShadow = true;
  pivot.add(panel);
  ctx.ch.group.add(pivot);
  const b = f.box(lx - dw / 2, lx + dw / 2, lz - 0.05, lz + 0.05);
  const col = addCollider({ k: 'box', ...b, y0: f.cy, y1: f.cy + dh, walk: false }, ctx.ch.key);
  const d = { kind: 'hinge', pivot, open: 0, rot0: f.rot, x: f.x(lx, lz), z: f.z(lx, lz), y: f.cy, col, chunk: ctx.ch.key, interior: interiorBox, sound: 'door' };
  G.doors.push(d); ctx.ch.doorList.push(d);
  return d;
}

export function slidingDoor(ctx, f, lx, lz, dw, dh, interiorBox) {
  const grp = new THREE.Group(); grp.position.set(f.x(lx, lz), f.cy, f.z(lx, lz)); grp.rotation.y = f.rot;
  const panels = [];
  for (const s of [-1, 1]) {
    // glass pane + aluminium frame of one leaf: one transparent mesh with per-vertex alpha
    const geo = cachedGeo('s|' + dw.toFixed(2) + '|' + dh.toFixed(2) + '|' + s, () => rgbaGeo([
      [new THREE.BoxGeometry(dw / 2 - 0.02, dh - 0.06, 0.03), new THREE.Matrix4(), 0xa8d0e6, 0.32],
      [new THREE.BoxGeometry(dw / 2, 0.06, 0.06), mat(0, dh / 2 - 0.03, 0), 0x8c9399, 1],
      [new THREE.BoxGeometry(dw / 2, 0.06, 0.06), mat(0, -dh / 2 + 0.03, 0), 0x8c9399, 1],
      [new THREE.BoxGeometry(0.05, dh, 0.06), mat(-s * (dw / 4 - 0.02), 0, 0), 0x8c9399, 1],
    ]));
    const p = new THREE.Mesh(geo, getSlideMat()); p.renderOrder = 1;
    p.position.set(s * dw / 4, dh / 2, 0);
    grp.add(p); panels.push({ p, s });
  }
  const sensor = new THREE.Mesh(cachedGeo('sensor', () => new THREE.BoxGeometry(0.3, 0.08, 0.1)), sensorMat(0x40ff60)); sensor.position.set(0, dh + 0.1, 0.05); grp.add(sensor);
  ctx.ch.group.add(grp);
  const b = f.box(lx - dw / 2, lx + dw / 2, lz - 0.06, lz + 0.06);
  const col = addCollider({ k: 'box', ...b, y0: f.cy, y1: f.cy + dh, walk: false, noCam: true }, ctx.ch.key);
  const d = { kind: 'slide', panels, dw, open: 0, x: f.x(lx, lz), z: f.z(lx, lz), y: f.cy, col, chunk: ctx.ch.key, interior: interiorBox, sensor, sound: 'slide' };
  G.doors.push(d); ctx.ch.doorList.push(d);
  return d;
}

export function updateDoors(dt, actors) {
  for (const d of G.doors) {
    let near = false;
    for (const a of actors) { const dx = a.x - d.x, dz = a.z - d.z; if (dx * dx + dz * dz < 2.7 * 2.7 && Math.abs(a.y - d.y) < 2.5) { near = true; break; } }
    const tgt = near ? 1 : 0;
    const prev = d.open;
    d.open += Math.sign(tgt - d.open) * Math.min(Math.abs(tgt - d.open), dt * (d.kind === 'slide' ? 2.2 : 1.6));
    if (prev === 0 && d.open > 0 && G.audio) G.audio.door(d.sound, d.x, d.z);
    if (d.open === prev) continue;
    const e = d.open * d.open * (3 - 2 * d.open);
    if (d.kind === 'hinge') d.pivot.rotation.y = d.rot0 + e * 1.75;
    else { for (const { p, s } of d.panels) p.position.x = s * (d.dw / 4 + e * d.dw * 0.46); d.sensor.material = sensorMat(near ? 0xffa020 : 0x40ff60); }
    d.col.off = d.open > 0.45;
  }
}
export function removeDoorsOf(chunkKey) { G.doors = G.doors.filter((d) => d.chunk !== chunkKey); }

// ---------- furniture ----------
function sofa(ctx, f, lx, lz, ry, color) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const L = (x, z) => [x * c + z * s, -x * s + z * c];
  let [a, b] = L(0, 0); lbox(ctx, f, 'fabric', lx + a, 0.25, lz + b, 2.0, 0.42, 0.85, color, { ry, col: true });
  [a, b] = L(0, -0.38); lbox(ctx, f, 'fabric', lx + a, 0.65, lz + b, 2.0, 0.6, 0.2, color, { ry });
  for (const e of [-1, 1]) { [a, b] = L(e * 0.95, 0); lbox(ctx, f, 'fabric', lx + a, 0.5, lz + b, 0.16, 0.36, 0.85, color, { ry }); }
  for (const e of [-0.48, 0.48]) { [a, b] = L(e, 0.05); lbox(ctx, f, 'fabric', lx + a, 0.5, lz + b, 0.9, 0.1, 0.65, new THREE.Color(color).multiplyScalar(1.12), { ry }); }
}
function furnishLiving(ctx, f, x0, x1, z0, z1, r) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const rug = new THREE.PlaneGeometry(2.6, 1.8); rug.rotateX(-Math.PI / 2);
  ctx.bs.add('fabric', rug, mat(f.x(cx, cz), f.cy + 0.02, f.z(cx, cz), f.rot), pick(r, [0x8b2f3a, 0x2f4f8b, 0x7a5a2a, 0x3a6b4a]));
  sofa(ctx, f, cx, z0 + 0.9, 0, pick(r, [0x5a6e8c, 0x8c5a4a, 0x6b6b6b, 0x4a7a5e, 0xc0a080]));
  lbox(ctx, f, 'wood', cx, 0.22, cz, 1.1, 0.06, 0.6, 0xffffff, { col: true });
  for (const [ex, ez] of [[-0.48, -0.25], [0.48, -0.25], [-0.48, 0.25], [0.48, 0.25]]) lbox(ctx, f, 'wood', cx + ex, 0.1, cz + ez, 0.05, 0.2, 0.05, 0xffffff);
  lbox(ctx, f, 'plastic', cx + (r() - 0.5) * 0.4, 0.3, cz, 0.18, 0.1, 0.12, pick(r, [0xffffff, 0xd04040, 0x4060d0]));
  // TV
  lbox(ctx, f, 'wood', cx, 0.28, z1 - 0.35, 1.6, 0.55, 0.45, 0xffffff, { col: true });
  lbox(ctx, f, 'plastic', cx, 1.0, z1 - 0.3, 1.3, 0.75, 0.06, 0x111111);
  lbox(ctx, f, 'emissive', cx, 1.0, z1 - 0.34, 1.22, 0.68, 0.01, pick(r, [0x4a8ad0, 0x50a070, 0xc08040]));
  // lamp + plant
  lbox(ctx, f, 'metal', x0 + 0.4, 0.75, z0 + 0.4, 0.05, 1.5, 0.05, 0x333333);
  lbox(ctx, f, 'lamp', x0 + 0.4, 1.55, z0 + 0.4, 0.38, 0.3, 0.38, 0xfff0d0);
  lbox(ctx, f, 'paint', x1 - 0.4, 0.2, z0 + 0.4, 0.38, 0.4, 0.38, 0xb06040);
  ctx.bs.add('paint', new THREE.IcosahedronGeometry(0.4, 1), mat(f.x(x1 - 0.4, z0 + 0.4), f.cy + 0.75, f.z(x1 - 0.4, z0 + 0.4)), 0x3a7a30);
  // picture
  lbox(ctx, f, 'emissive', x0 + 0.03, 1.6, cz, 0.02, 0.6, 0.9, pick(r, [0xd09060, 0x6090c0, 0x90c070]));
}
function furnishBedroomKitchen(ctx, f, x0, x1, z0, z1, r) {
  // bed
  const bx = x0 + 1.2, bz = (z0 + z1) / 2;
  lbox(ctx, f, 'wood', bx, 0.2, bz, 1.6, 0.35, 2.1, 0xffffff, { col: true });
  lbox(ctx, f, 'fabric', bx, 0.47, bz, 1.5, 0.2, 2.0, 0xf0f0f0);
  lbox(ctx, f, 'fabric', bx, 0.6, bz + 0.25, 1.52, 0.08, 1.3, pick(r, [0x4a6fb0, 0xb04a6f, 0x6fb04a, 0xd0b060]));
  lbox(ctx, f, 'fabric', bx, 0.65, bz - 0.8, 1.2, 0.14, 0.35, 0xffffff);
  lbox(ctx, f, 'wood', bx, 0.7, bz - 1.05, 1.6, 1.0, 0.08, 0xffffff);
  // kitchen counter + fridge
  const kx = x1 - 0.35;
  lbox(ctx, f, 'paint', kx, 0.45, bz, 0.65, 0.9, 2.4, 0xe8e4dc, { col: true });
  lbox(ctx, f, 'stone', kx, 0.92, bz, 0.7, 0.05, 2.45, 0x403c3a);
  lbox(ctx, f, 'metal', kx, 0.95, bz - 0.4, 0.4, 0.02, 0.5, 0xc0c0c0);
  lbox(ctx, f, 'metal', kx, 0.95, bz - 0.8, 0.02, 0.35, 0.02, 0xc0c0c0);
  lbox(ctx, f, 'paint', kx, 0.95, z0 + 0.45, 0.7, 1.9, 0.7, 0xf4f4f4, { col: true });
  // dining table + chairs
  const tx = (x0 + x1) / 2 + 0.6;
  lbox(ctx, f, 'wood', tx, 0.75, bz, 0.9, 0.05, 1.2, 0xffffff, { col: true });
  lbox(ctx, f, 'wood', tx, 0.37, bz, 0.08, 0.74, 0.08, 0xffffff);
  for (const e of [-0.4, 0.4]) { lbox(ctx, f, 'wood', tx - 0.6, 0.45, bz + e, 0.4, 0.05, 0.4, 0xffffff); lbox(ctx, f, 'wood', tx - 0.78, 0.7, bz + e, 0.04, 0.5, 0.4, 0xffffff); }
  ctx.bs.add('plastic', new THREE.CylinderGeometry(0.12, 0.1, 0.12, 12), mat(f.x(tx, bz), f.cy + 0.84, f.z(tx, bz)), 0xd8d8d8);
}

// ---------- building types ----------
const SHOPS = ['کافه', 'نانوایی', 'سوپرمارکت', 'داروخانه', 'کتاب‌فروشی', 'گل‌فروشی', 'پیتزا', 'رستوران', 'بانک', 'کفش', 'پوشاک', 'شیرینی', 'آبمیوه', 'موبایل'];
const SHOP_COL = ['#7a3b1c', '#b8860b', '#1f7a3a', '#1b8f6a', '#3b3b8a', '#c2407a', '#c0392b', '#8a2a2a', '#1b4f72', '#4a4a4a', '#6a2a7a', '#d0609a', '#e07a1a', '#2a6aa0'];
const signMatCache = new Map();
function signMat(text, bg) {
  const k = text + bg; let m = signMatCache.get(k);
  if (!m) { const t = signTex(text, bg, '#ffffff', 512, 128, true); m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.5 }); signMatCache.set(k, m); }
  return m;
}
export function shopSign(ctx, f, lx, ly, lz, w, text, bg) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), signMat(text, bg));
  m.position.set(f.x(lx, lz), f.cy + ly, f.z(lx, lz)); m.rotation.y = f.rot;
  m.updateMatrix(); m.matrixAutoUpdate = false; ctx.ch.group.add(m);
  ctx.ch.signs.push(m);
}

// Tower / office: walk-in glass lobby + upper facade volume
export function tower(ctx, cx, cz, w, d, floors, rot, style) {
  const r = ctx.r; const y0 = ctx.y;
  const f = frame(cx, y0, cz, rot);
  const fh = 4.2, t = 0.3, lobbyD = Math.min(10, d - 4);
  const upperH = Math.max(3.5, (floors - 1) * 3.5);
  const col = jitterColor(style === 0 ? 0xc8d4de : pick(r, [0xe6e0d6, 0xd4c8b4, 0xc4ccd4, 0xe8dcc8, 0xb8b0a4]), r, 0.06);
  const fkey = 'facade' + style;
  // upper volume (solid)
  lbox(ctx, f, fkey, 0, fh + upperH / 2, 0, w, upperH, d, col, { su: 1 / 24, sv: 1 / 28, col: true, skip: 'ny' });
  // ground floor: back solid core
  const coreD = d - lobbyD;
  lbox(ctx, f, 'paint', 0, fh / 2, -d / 2 + coreD / 2, w, fh, coreD, col, { col: true, skip: 'py' });
  // lobby walls: front glass storefront with door gap, side walls
  const fz = d / 2 - t / 2;
  const dw = 2.6;
  const openings = [{ x0: w / 2 - dw / 2, x1: w / 2 + dw / 2, y0: 0, y1: 3.0, door: true }];
  // big glass panels flanking
  if (w > 8) { openings.push({ x0: 0.6, x1: w / 2 - dw / 2 - 0.6, y0: 0.4, y1: 3.6 }); openings.push({ x0: w / 2 + dw / 2 + 0.6, x1: w - 0.6, y0: 0.4, y1: 3.6 }); }
  wall(ctx, f, 'x', fz, -w / 2, w, fh, t, openings, 0x50565c, 'metal');
  for (const s of [-1, 1]) wall(ctx, f, 'z', s * (w / 2 - t / 2), d / 2 - lobbyD, lobbyD, fh, t, [], col, 'paint', false);
  // floor + ceiling
  lbox(ctx, f, 'floor', 0, 0.03, d / 2 - lobbyD / 2, w - 2 * t, 0.06, lobbyD - t, 0xffffff, { su: 0.5, sv: 0.5 });
  lbox(ctx, f, 'rough', 0, fh - 0.05, d / 2 - lobbyD / 2, w, 0.1, lobbyD, 0xe8e8e8);
  // ceiling lights
  for (let x = -w / 2 + 2; x < w / 2 - 1; x += 3) lbox(ctx, f, 'emissive', x, fh - 0.11, d / 2 - lobbyD / 2, 1.2, 0.02, 0.3, 0xfff4e0);
  // reception desk, elevators, plants, sofa
  lbox(ctx, f, 'wood', -w / 4, 0.55, d / 2 - lobbyD + 2.4, 3.0, 1.1, 0.7, 0xffffff, { col: true });
  lbox(ctx, f, 'stone', -w / 4, 1.12, d / 2 - lobbyD + 2.4, 3.1, 0.05, 0.8, 0x2a2a2a);
  for (let k = 0; k < 2; k++) { lbox(ctx, f, 'metal', w / 4 - 1 + k * 2, 1.3, d / 2 - lobbyD + 0.06, 1.3, 2.4, 0.04, 0xb8c0c8); lbox(ctx, f, 'emissive', w / 4 - 1 + k * 2, 2.75, d / 2 - lobbyD + 0.08, 0.3, 0.12, 0.02, 0xff9040); }
  lbox(ctx, f, 'paint', w / 2 - 1.2, 0.3, d / 2 - 1.5, 0.5, 0.6, 0.5, 0x444444);
  ctx.bs.add('paint', new THREE.IcosahedronGeometry(0.55, 1), mat(f.x(w / 2 - 1.2, d / 2 - 1.5), y0 + 1.1, f.z(w / 2 - 1.2, d / 2 - 1.5)), 0x2f6a2a);
  sofa(ctx, f, w / 4 + 0.5, d / 2 - lobbyD + 4.5, Math.PI, 0x30343a);
  // canopy over entrance
  lbox(ctx, f, 'metal', 0, fh + 0.1, d / 2 + 0.9, dw + 2, 0.15, 1.8, 0x3a4048);
  const interior = f.box(-w / 2, w / 2, d / 2 - lobbyD, d / 2);
  slidingDoor(ctx, f, 0, fz, dw, 3.0, interior);
  // roof
  const top = fh + upperH;
  for (const [sx, sz, ww, dd] of [[0, d / 2, w, 0.4], [0, -d / 2, w, 0.4], [w / 2, 0, 0.4, d], [-w / 2, 0, 0.4, d]]) lbox(ctx, f, 'paint', sx * (1 - 0.4 / w), top + 0.5, sz * (1 - 0.4 / d), ww, 1.0, dd, col);
  lbox(ctx, f, 'rough', 0, top + 0.02, 0, w - 0.4, 0.05, d - 0.4, 0x6a6a6a);
  const nUnits = 2 + Math.floor(r() * 4);
  for (let k = 0; k < nUnits; k++) lbox(ctx, f, 'metal', (r() - 0.5) * (w - 4), top + 0.7, (r() - 0.5) * (d - 4), 1.6, 1.4, 1.2, 0x9aa0a6, { col: true });
  if (floors > 14 && r() < 0.5) { // antenna with blinking light
    lbox(ctx, f, 'metal', 0, top + 6, 0, 0.25, 12, 0.25, 0x777777);
    ctx.ch.beacons.push({ x: f.x(0, 0), y: top + y0 + 12.2, z: f.z(0, 0) });
  } else if (r() < 0.4) { // water tank
    ctx.bs.add('wood', new THREE.CylinderGeometry(1.4, 1.4, 2.4, 14), mat(f.x(w / 4, -d / 4), y0 + top + 2.6, f.z(w / 4, -d / 4)), 0xffffff);
    ctx.bs.add('metal', new THREE.ConeGeometry(1.55, 0.8, 14), mat(f.x(w / 4, -d / 4), y0 + top + 4.2, f.z(w / 4, -d / 4)), 0x5a5a5a);
  } else if (r() < 0.3) { // helipad
    const hp = new THREE.CircleGeometry(Math.min(w, d) * 0.35, 24); hp.rotateX(-Math.PI / 2);
    ctx.bs.add('paint', hp, mat(f.x(0, 0), y0 + top + 0.06, f.z(0, 0)), 0x2a6a3a);
    lbox(ctx, f, 'paint', 0, top + 0.08, 0, 0.6, 0.02, 4, 0xffffff); lbox(ctx, f, 'paint', -1.2, top + 0.08, 0, 0.6, 0.02, 4.0, 0xffffff, {}); lbox(ctx, f, 'paint', 1.2, top + 0.08, 0, 0.6, 0.02, 4.0, 0xffffff);
  }
  // company sign on top
  if (r() < 0.5) shopSign(ctx, f, 0, top - 1.5, d / 2 + 0.05, Math.min(10, w * 0.7), pick(r, ['برج آسمان', 'شرکت نوین', 'هتل پارس', 'مرکز تجاری', 'بیمارستان', 'بانک ملی', 'برج نور']), pick(r, ['#103a5a', '#5a1030', '#1a5a30', '#202020']));
  ctx.ch.buildings.push({ ...f.box(-w / 2, w / 2, -d / 2, d / 2), h: top, interior });
}

// Mid-rise apartment with ground-floor shop (walk-in) and side entrance
export function apartment(ctx, cx, cz, w, d, floors, rot) {
  const r = ctx.r; const y0 = ctx.y; const f = frame(cx, y0, cz, rot);
  const fh = 3.8, t = 0.25, shopD = Math.min(7, d - 3);
  const col = jitterColor(pick(r, [0xd9c9a8, 0xc9a98a, 0xe8d8c0, 0xb89a80, 0xd8b8a0, 0xc0c8c0, 0xe0c8b0]), r, 0.08);
  const style = pick(r, [1, 2, 3, 4]);
  const upperH = (floors - 1) * 3.4;
  lbox(ctx, f, 'facade' + style, 0, fh + upperH / 2, 0, w, upperH, d, col, { su: 1 / 24, sv: 1 / 27.2, col: true, skip: 'ny' });
  lbox(ctx, f, 'paint', 0, fh / 2, -d / 2 + (d - shopD) / 2, w, fh, d - shopD, col, { col: true, skip: 'py' });
  const dw = 1.8, dx = -w / 4;
  const ops = [{ x0: w / 2 + dx - dw / 2, x1: w / 2 + dx + dw / 2, y0: 0, y1: 2.6, door: true }, { x0: w / 2 + dx + dw / 2 + 0.5, x1: w - 0.5, y0: 0.5, y1: 3.1 }];
  if (w / 2 + dx - dw / 2 - 0.5 > 1.2) ops.push({ x0: 0.5, x1: w / 2 + dx - dw / 2 - 0.5, y0: 0.5, y1: 3.1 });
  wall(ctx, f, 'x', d / 2 - t / 2, -w / 2, w, fh, t, ops, 0x3a3a3e, 'metal');
  for (const s of [-1, 1]) wall(ctx, f, 'z', s * (w / 2 - t / 2), d / 2 - shopD, shopD, fh, t, [], col, 'paint', false);
  lbox(ctx, f, 'floor', 0, 0.03, d / 2 - shopD / 2, w - 2 * t, 0.06, shopD - t, 0xffffff);
  lbox(ctx, f, 'rough', 0, fh - 0.05, d / 2 - shopD / 2, w, 0.1, shopD, 0xf0f0f0);
  for (let x = -w / 2 + 1.5; x < w / 2 - 1; x += 2.5) lbox(ctx, f, 'emissive', x, fh - 0.11, d / 2 - shopD / 2, 0.9, 0.02, 0.25, 0xfff4e0);
  // shelves with goods
  for (let k = 0; k < 3; k++) {
    const sx = -w / 2 + 1.5 + k * ((w - 3) / 2);
    lbox(ctx, f, 'wood', sx, 0.9, d / 2 - shopD + 0.5, 1.8, 1.8, 0.5, 0xffffff, { col: true });
    for (let s = 0; s < 3; s++) for (let g = 0; g < 5; g++) lbox(ctx, f, 'plastic', sx - 0.7 + g * 0.35, 0.35 + s * 0.6, d / 2 - shopD + 0.75, 0.22, 0.3, 0.18, new THREE.Color().setHSL(r(), 0.6, 0.5));
  }
  lbox(ctx, f, 'wood', w / 4, 0.5, d / 2 - 2.5, 2.2, 1.0, 0.7, 0xffffff, { col: true });
  lbox(ctx, f, 'plastic', w / 4 + 0.5, 1.12, d / 2 - 2.5, 0.4, 0.25, 0.3, 0x222222);
  const si = Math.floor(r() * SHOPS.length);
  shopSign(ctx, f, 0, fh + 0.55, d / 2 + 0.08, Math.min(7, w - 1), SHOPS[si], SHOP_COL[si]);
  // awning
  lbox(ctx, f, 'fabric', 0, fh - 0.2, d / 2 + 0.75, w - 0.6, 0.06, 1.5, pick(r, [0xb03030, 0x307a40, 0x2a4a8a, 0xd08a20]), { rx: 0.25 });
  // balconies
  for (let fl = 1; fl < floors; fl++) for (let b = -1; b <= 1; b += 2) {
    if (r() < 0.35) continue;
    const by = fh + (fl - 1) * 3.4 + 0.1;
    lbox(ctx, f, 'paint', b * w / 4, by, d / 2 + 0.6, 2.6, 0.15, 1.2, 0xe0dcd4);
    lbox(ctx, f, 'metal', b * w / 4, by + 0.55, d / 2 + 1.18, 2.6, 0.9, 0.04, 0x33373c);
  }
  const top = fh + upperH;
  lbox(ctx, f, 'paint', 0, top + 0.4, 0, w + 0.3, 0.8, d + 0.3, new THREE.Color(col).multiplyScalar(0.85), { skip: 'ny' });
  const interior = f.box(-w / 2, w / 2, d / 2 - shopD, d / 2);
  hingedDoorGlass(ctx, f, dx, d / 2 - t / 2, dw, 2.6, interior);
  ctx.ch.buildings.push({ ...f.box(-w / 2, w / 2, -d / 2, d / 2), h: top, interior });
}

function hingedDoorGlass(ctx, f, lx, lz, dw, dh, interior) {
  const d = hingedDoor(ctx, f, lx, lz, dw, dh, 0x2a2f36, interior);
  return d;
}

// Suburban house with full interior
export function house(ctx, cx, cz, w, d, rot) {
  const r = ctx.r; const y0 = ctx.y; const f = frame(cx, y0, cz, rot);
  const fh = 3.0, t = 0.22;
  const col = jitterColor(pick(r, [0xf2e6d0, 0xe8d0b0, 0xd8e2e8, 0xf0d8d0, 0xe0e8d0, 0xfff4e0, 0xd8c8b8, 0xc8d8e8]), r, 0.05);
  const two = r() < 0.55;
  // foundation
  lbox(ctx, f, 'stone', 0, -0.1, 0, w + 0.3, 0.5, d + 0.3, 0x8a847c, { col: true });
  const doorX = (r() - 0.5) * (w * 0.3), dw = 1.0;
  const front = [{ x0: w / 2 + doorX - dw / 2, x1: w / 2 + doorX + dw / 2, y0: 0.15, y1: 2.25, door: true }];
  const win = (a, b) => ({ x0: a, x1: b, y0: 0.95, y1: 2.15 });
  if (w / 2 + doorX - dw / 2 > 2.2) front.push(win(0.8, w / 2 + doorX - dw / 2 - 0.6));
  if (w - (w / 2 + doorX + dw / 2) > 2.2) front.push(win(w / 2 + doorX + dw / 2 + 0.6, w - 0.8));
  wall(ctx, f, 'x', d / 2 - t / 2, -w / 2, w, fh, t, front, col);
  wall(ctx, f, 'x', -d / 2 + t / 2, -w / 2, w, fh, t, [win(w * 0.2, w * 0.45), win(w * 0.6, w * 0.85)], col);
  for (const s of [-1, 1]) wall(ctx, f, 'z', s * (w / 2 - t / 2), -d / 2 + t, d - 2 * t, fh, t, [win(d * 0.3, d * 0.6)], col);
  // interior partition
  wall(ctx, f, 'x', -0.4, -w / 2 + t, w - 2 * t, fh, 0.12, [{ x0: w * 0.45, x1: w * 0.45 + 1.0, y0: 0, y1: 2.2, door: true }], 0xf4f0e8, 'paint', false);
  lbox(ctx, f, 'wood', 0, 0.12, 0, w - 2 * t, 0.04, d - 2 * t, 0xffffff, { su: 0.5, sv: 0.5, col: true, walk: true });
  lbox(ctx, f, 'rough', 0, fh - 0.03, 0, w, 0.06, d, 0xf4f4f0);
  lbox(ctx, f, 'emissive', 0, fh - 0.08, d / 4, 0.5, 0.03, 0.5, 0xfff0d0);
  lbox(ctx, f, 'emissive', 0, fh - 0.08, -d / 4, 0.5, 0.03, 0.5, 0xfff0d0);
  furnishLiving(ctx, f, -w / 2 + t + 0.2, w / 2 - t - 0.2, -0.3, d / 2 - t - 0.15, r);
  furnishBedroomKitchen(ctx, f, -w / 2 + t + 0.1, w / 2 - t - 0.1, -d / 2 + t + 0.1, -0.5, r);
  let top = fh;
  if (two) {
    lbox(ctx, f, 'facade3', 0, fh + 1.5, 0, w, 3.0, d, col, { su: 1 / 24, sv: 1 / 28, col: true, skip: 'ny' });
    top = fh + 3.0;
  }
  const roofCol = pick(r, [0x8a3a2a, 0x5a4a40, 0x3a4a5a, 0x6a2a2a, 0x4a4a4a, 0x7a5a3a]);
  const roofH = 1.6 + r() * 0.8;
  ctx.bs.add('rough', gableRoof(w, d, roofH, 0.45), mat(f.x(0, 0), y0 + top, f.z(0, 0), f.rot), roofCol);
  // chimney
  if (r() < 0.6) lbox(ctx, f, 'stone', w / 3, top + roofH * 0.6, -d / 5, 0.6, roofH * 1.3, 0.6, 0x8a5a4a);
  // porch & steps
  lbox(ctx, f, 'wood', doorX, 0.08, d / 2 + 0.7, 2.2, 0.14, 1.2, 0xffffff, { col: true });
  lbox(ctx, f, 'paint', doorX, 2.5, d / 2 + 0.75, 2.4, 0.08, 1.4, roofCol);
  for (const e of [-1.05, 1.05]) lbox(ctx, f, 'paint', doorX + e, 1.25, d / 2 + 1.3, 0.1, 2.5, 0.1, 0xf4f4f4);
  lbox(ctx, f, 'lamp', doorX + 0.75, 2.1, d / 2 + 0.05, 0.14, 0.22, 0.1, 0xffe0a0);
  const interior = f.box(-w / 2, w / 2, -d / 2, d / 2);
  hingedDoor(ctx, f, doorX, d / 2 - t / 2, dw, 2.1, pick(r, [0x6a3a20, 0x2a4a6a, 0x8a2a2a, 0x2a5a3a, 0xf0f0f0]), interior);
  ctx.ch.buildings.push({ ...f.box(-w / 2, w / 2, -d / 2, d / 2), h: top + roofH, interior, house: true });
  return f;
}

// Generic solid building (warehouses, barns, etc.)
export function solid(ctx, cx, cz, w, h, d, rot, key, color, opts = {}) {
  const f = frame(cx, ctx.y, cz, rot);
  lbox(ctx, f, key, 0, h / 2, 0, w, h, d, color, { su: opts.su || 1, sv: opts.sv || 1, col: true });
  ctx.ch.buildings.push({ ...f.box(-w / 2, w / 2, -d / 2, d / 2), h });
  return f;
}
