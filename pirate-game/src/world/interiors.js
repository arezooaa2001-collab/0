// Enterable interiors. Each is its own small scene, lit only by its own (<=4) point lights plus a hemisphere
// light the game creates from `ambient`.
//   buildInterior(id) -> { id, group, colliders, spawn, exit, spots, lights, ambient, background, fog, interactables, update(dt, ctx), ... }
// Walls/ceilings are single-sided (facing into the room) so a third-person camera that slips outside still
// sees in. Coordinates are local to `group` (floor at y=0 unless stated), the entrance is on the +Z wall.
import * as THREE from 'three';
import { mat, goldMat } from '../core/materials.js';
import { makeCanvas, parchmentCanvas, rockTexture, drawEmblem } from '../core/textures.js';
import { rng, clamp, lerp, TAU, fa, smoothstep } from '../core/util.js';
import {
  Kit, lumpGeo, chairGeo, stoolGeo, mugGeo, roundTableGeo, anchorGeo, shipWheelGeo, sunFace, flameGeo, potGeo,
  lanternGeo, flowerPot, flowerCluster, barrelAt, crateAt, sack, coil, signBoard, crystalCluster, vine, cannonGeo, cannonballs, fishGeo, vase,
  bunting, hangingCloth, ctex, railing, brazier, telescopeGeo, lifeRing, displacedSphere, ropeCurve, triPrism, roundWindow, fruitPile, n3, FLOWER, LEAF,
} from '../models/buildings.js';
import { buildCave } from './caves.js';
import { REGION_TYPES } from './regions/index.js';

const PI = Math.PI;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _c = new THREE.Color();

// ---------------------------------------------------------------- interior materials
let _IM = null;
function IM() {
  if (_IM) return _IM;
  _IM = {
    daylight: mat('int:daylight', () => new THREE.MeshBasicMaterial({ color: 0xfff2d0, fog: false })),
    sky: mat('int:sky', () => new THREE.MeshBasicMaterial({ color: 0xbfe8ff, fog: false })),
    caveRock: mat('int:caveRock', () => new THREE.MeshStandardMaterial({ vertexColors: true, map: rockTexture(0xeeeae4, 47), roughness: 0.95, side: THREE.BackSide })),
    glass: mat('int:glass', () => new THREE.MeshStandardMaterial({ color: 0xdff4ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false })),
    shiny: mat('int:shiny', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0.25, envMapIntensity: 1 })),
    candle: mat('int:candle', () => new THREE.MeshBasicMaterial({ vertexColors: true })),
    glowWater: mat('int:glowWater', () => { const m = new THREE.MeshStandardMaterial({ color: 0x6ff0ff, emissive: 0x1fb8d8, emissiveIntensity: 1.3, roughness: 0.05, transparent: true, opacity: 0.85 }); return m; }),
    gem: (c) => mat('int:gem:' + c, () => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.25, roughness: 0.1, metalness: 0.2 })),
    socket: mat('int:socket', () => new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.9 })),
  };
  return _IM;
}
function canvasMat(key, w, h, draw, o = {}) { return mat('intc:' + key, () => new THREE.MeshStandardMaterial({ map: ctex('intc:' + key, w, h, draw, { repeat: !!o.repeat }), roughness: o.rough ?? 0.85, transparent: !!o.transparent, alphaTest: o.alphaTest || 0, side: o.side || THREE.FrontSide, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 0, emissiveMap: o.emissive ? ctex('intc:' + key, w, h, draw, { repeat: !!o.repeat }) : null })); }

// ---------------------------------------------------------------- room helpers
// Wall plane facing local +z (into the room) at (cx,cz) with yaw. openings: [{c, w, y0, y1, kind:'door'|'window'|'open'}]
function wallFace(k, m, cx, cz, yaw, len, h, o = {}) {
  const ops = (o.openings || []).slice().sort((a, b) => a.c - b.c); const t = o.thick ?? 0.5; const y0 = o.y0 || 0; const color = o.color ?? 0xffffff;
  k.push(cx, y0, cz, yaw);
  const piece = (xa, xb, ya, yb) => { if (xb - xa < 0.01 || yb - ya < 0.01) return; const my = (ya + yb) / 2; k.add(m, new THREE.PlaneGeometry(xb - xa, yb - ya), { p: [(xa + xb) / 2, my, 0], color, uv: o.uv, uo: 0, vo: 0, shade: (px, py) => { const yy = py + my; return 0.82 + 0.18 * clamp(yy / 1.6, 0, 1) - 0.1 * clamp((yy - h + 1.2) / 1.2, 0, 1); } }); };
  const col = (xa, xb, ya, yb) => { if (xb - xa < 0.01 || yb - ya < 0.01 || o.noCollide) return; k.colBox((xa + xb) / 2, (ya + yb) / 2, -t / 2, xb - xa, yb - ya, t); };
  let x = -len / 2;
  for (const op of ops) {
    const a = op.c - op.w / 2, b = op.c + op.w / 2; const oy0 = op.y0 || 0, oy1 = op.y1 ?? h;
    piece(x, a, 0, h); col(x, a, 0, h); piece(a, b, oy1, h); col(a, b, oy1, h); if (oy0 > 0) { piece(a, b, 0, oy0); col(a, b, 0, oy0); }
    if (op.kind !== 'open') {
      const fc = { color: op.frame ?? 0x6b4226 };
      for (const s of [-1, 1]) k.box('wood', 0.2, oy1 - oy0 + 0.2, 0.25, op.c + s * (op.w / 2 + 0.08), (oy0 + oy1) / 2, 0.05, fc);
      k.box('wood', op.w + 0.5, 0.25, 0.3, op.c, oy1 + 0.1, 0.05, fc); if (oy0 > 0) k.box('wood', op.w + 0.4, 0.12, 0.35, op.c, oy0 - 0.04, 0.1, fc);
      for (const s of [-1, 1]) k.add('plaster', new THREE.PlaneGeometry(0.7, oy1 - oy0), { p: [op.c + s * op.w / 2, (oy0 + oy1) / 2, -0.35], r: [0, -s * PI / 2, 0], color: 0xd8c8a8 });
      k.add('plaster', new THREE.PlaneGeometry(op.w, 0.7), { p: [op.c, oy1, -0.35], r: [PI / 2, 0, 0], color: 0xd8c8a8 });
    }
    if (op.kind === 'window') {
      k.add(IM().sky, new THREE.PlaneGeometry(op.w, oy1 - oy0), { p: [op.c, (oy0 + oy1) / 2, -0.7] });
      k.box('wood', 0.08, oy1 - oy0, 0.08, op.c, (oy0 + oy1) / 2, -0.2, { color: 0x4a3220 }); k.box('wood', op.w, 0.08, 0.08, op.c, (oy0 + oy1) / 2, -0.2, { color: 0x4a3220 });
      if (op.curtain) for (const s of [-1, 1]) k.add('cloth', new THREE.PlaneGeometry(0.45, oy1 - oy0 + 0.3, 1, 5), { p: [op.c + s * (op.w / 2 + 0.05), (oy0 + oy1) / 2 - 0.05, 0.18], color: op.curtain, shade: (px, py) => 0.85 + 0.15 * Math.sin(px * 30) });
    } else if (op.kind === 'door') {
      k.add(IM().daylight, new THREE.PlaneGeometry(op.w + 0.2, oy1 + 0.2), { p: [op.c, oy1 / 2, -0.72] });
      k.box('stone', op.w + 0.3, 0.06, 0.8, op.c, 0.02, -0.3, { color: 0xd9d0c0 });
      if (!o.noCollide) k.colBox(op.c, oy1 / 2, -0.85, op.w + 0.3, oy1, 0.2); // the bright doorway itself stops the player
    }
    x = b;
  }
  piece(x, len / 2, 0, h); col(x, len / 2, 0, h);
  if (o.wainscot) { const wh = o.wainscot; let xx = -len / 2; const segs = []; for (const op of ops) { if ((op.y0 || 0) < wh) { segs.push([xx, op.c - op.w / 2 - 0.15]); xx = op.c + op.w / 2 + 0.15; } } segs.push([xx, len / 2]);
    for (const [a, b] of segs) if (b - a > 0.05) { k.add('planks', new THREE.BoxGeometry(wh, b - a, 0.06), { p: [(a + b) / 2, wh / 2, 0.03], r: [0, 0, PI / 2], color: o.wainColor ?? 0x9a6234, uv: 0.8 }); k.box('wood', b - a, 0.1, 0.12, (a + b) / 2, wh, 0.06, { color: o.wainTrim ?? 0x6b4226 }); k.box('wood', b - a, 0.14, 0.1, (a + b) / 2, 0.07, 0.05, { color: 0x5a3820 }); } }
  k.pop();
}
// rectangular room x∈[-W/2,W/2], z∈[-D/2,D/2]; openings per wall {back, front, left, right} in WORLD coordinates (x for back/front, z for left/right)
function room(k, W, D, H, o = {}) {
  const wm = o.wallMat || 'plaster'; const y0 = o.y0 || 0; k.push(o.cx || 0, 0, o.cz || 0, 0);
  const toLocal = (ops, f) => (ops || []).map((op) => ({ ...op, c: f(op.c) }));
  wallFace(k, wm, 0, -D / 2, 0, W, H, { ...o, openings: toLocal(o.back, (c) => c) });
  wallFace(k, wm, 0, D / 2, PI, W, H, { ...o, openings: toLocal(o.front, (c) => -c) });
  wallFace(k, wm, -W / 2, 0, PI / 2, D, H, { ...o, openings: toLocal(o.left, (c) => -c) });
  wallFace(k, wm, W / 2, 0, -PI / 2, D, H, { ...o, openings: toLocal(o.right, (c) => c) });
  if (o.floor !== false) { k.box(o.floorMat || 'planks', W, 0.2, D, 0, y0 - 0.1, 0, { color: o.floorColor ?? 0xc89058, uv: o.floorUV }); k.colBox(0, y0 - 0.25, 0, W + 1, 0.5, D + 1, { walk: true }); }
  if (o.ceiling !== false) k.add(o.ceilMat || 'planks', new THREE.PlaneGeometry(W, D), { p: [0, y0 + H, 0], r: [PI / 2, 0, 0], color: o.ceilColor ?? 0x8a5a33 });
  k.pop();
}
function pointLight(color, intensity, dist, x, y, z) { const l = new THREE.PointLight(color, intensity, dist, 1.4); l.position.set(x, y, z); l.castShadow = false; l.userData.base = intensity; return l; }
function finishInterior(k, id, o) {
  const res = k.finish();
  const group = res.group; group.name = 'interior:' + id;
  for (const l of o.lights || []) group.add(l);
  const out = { id, group, colliders: res.colliders, spawn: o.spawn, exit: o.exit, spots: { ...res.spots, ...(o.spots || {}) }, lights: o.lights || [], ambient: o.ambient, background: o.background, fog: o.fog ?? null, interactables: o.interactables || [], update: o.update || (() => {}), nightMats: group.userData.nightMats };
  return Object.assign(out, o.extra || {});
}
const flicker = (l, t, amt = 0.15, sp = 1) => { l.intensity = l.userData.base * (1 - amt + amt * (0.6 * Math.sin(t * 13 * sp) * Math.sin(t * 7.3 * sp) + 0.4 * Math.sin(t * 3.1 * sp + 1))); };
function candleGeo(k, x, y, z, h = 0.25, c = 0xfff6e0) {
  k.cyl('paint', 0.045, 0.05, h, x, y + h / 2, z, { color: c, seg: 8 });
  k.add(IM().candle, new THREE.ConeGeometry(0.04, 0.12, 6), { p: [x, y + h + 0.07, z], cfn: (px, py) => _c.setRGB(1.6, 1.0, 0.3).lerp(new THREE.Color(1.8, 0.6, 0.1), clamp(py * 6 + 0.5, 0, 1)) });
}
function bottle(k, x, y, z, c, h = 0.32) { k.add('gloss', new THREE.LatheGeometry([[0.001, 0], [0.07, 0], [0.075, h * 0.55], [0.03, h * 0.75], [0.025, h], [0.001, h]].map(([a, b]) => new THREE.Vector2(a, b)), 8), { p: [x, y, z], color: c }); k.cyl('wood', 0.028, 0.028, 0.05, x, y + h + 0.02, z, { color: 0xb08050, seg: 6 }); k.box('paint', 0.09, 0.07, 0.01, x, y + h * 0.3, z + 0.072, { color: 0xfff6e0 }); }
// Persian rugs from one atlas (4 designs). design: 0 red/gold, 1 blue/cream, 2 teal/coral, 3 green/gold
const RUGS = [['#a8202a', '#f2c14e', '#1f3c78', '#fff3dc'], ['#1f3c78', '#f6e6c0', '#b8322a', '#f2c14e'], ['#1f7f86', '#ff8a6a', '#f6e6c0', '#7a2a3a'], ['#2f6a3a', '#f2c14e', '#a8202a', '#fff3dc']];
const rugMat = () => mat('int:rugs', () => new THREE.MeshStandardMaterial({ roughness: 1, map: ctex('int:rugTex', 1024, 512, (c) => {
  RUGS.forEach(([field, acc, deep, light], i) => {
    const x0 = i * 256, W = 256, H = 512; c.save(); c.translate(x0, 0);
    c.fillStyle = light; c.fillRect(0, 0, W, H); c.fillStyle = deep; c.fillRect(10, 18, W - 20, H - 36); c.fillStyle = acc; c.fillRect(22, 30, W - 44, H - 60);
    for (let k = 0; k < 14; k++) { const y = 40 + k * 31; for (const xx of [30, W - 30]) { c.fillStyle = k % 2 ? deep : field; c.beginPath(); c.moveTo(xx, y); c.lineTo(xx + 6, y + 12); c.lineTo(xx, y + 24); c.lineTo(xx - 6, y + 12); c.fill(); } }
    for (let k = 0; k < 6; k++) { const xx = 50 + k * 31; for (const y of [40, H - 40]) { c.fillStyle = k % 2 ? deep : field; c.beginPath(); c.moveTo(xx - 10, y); c.lineTo(xx, y - 6); c.lineTo(xx + 10, y); c.lineTo(xx, y + 6); c.fill(); } }
    c.fillStyle = field; c.fillRect(42, 52, W - 84, H - 104);
    c.fillStyle = deep; for (let yy = 70; yy < H - 70; yy += 34) for (let xx = 62; xx < W - 50; xx += 34) { c.beginPath(); c.arc(xx, yy, 3.5, 0, TAU); c.fill(); }
    const cx = W / 2, cy = H / 2; const lob = (r, col) => { c.fillStyle = col; c.beginPath(); for (let a = 0; a <= 64; a++) { const t = a / 64 * TAU; const rr = r * (1 + 0.15 * Math.cos(t * 8)); c.lineTo(cx + Math.sin(t) * rr * 0.75, cy + Math.cos(t) * rr * 1.25); } c.fill(); };
    lob(86, deep); lob(70, acc); lob(52, light); lob(34, field); lob(16, acc);
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { c.fillStyle = deep; c.beginPath(); c.moveTo(cx + sx * (W / 2 - 42), cy + sy * (H / 2 - 52)); c.lineTo(cx + sx * (W / 2 - 100), cy + sy * (H / 2 - 52)); c.quadraticCurveTo(cx + sx * (W / 2 - 60), cy + sy * (H / 2 - 80), cx + sx * (W / 2 - 42), cy + sy * (H / 2 - 120)); c.fill(); }
    c.strokeStyle = light; c.lineWidth = 2; for (let xx = 6; xx < W; xx += 7) { c.beginPath(); c.moveTo(xx, 0); c.lineTo(xx, 14); c.moveTo(xx, H); c.lineTo(xx, H - 14); c.stroke(); }
    c.restore();
  });
}, { repeat: false }) }));
function atlasUV(g, cols, rows, idx) { const uv = g.attributes.uv; const cx = idx % cols, cy = Math.floor(idx / cols); for (let i = 0; i < uv.count; i++) uv.setXY(i, (cx + uv.getX(i)) / cols, 1 - (cy + 1 - uv.getY(i)) / rows); return g; }
function rug(k, x, z, w, d, design = 0, ry = 0, oval = false) {
  const g = oval ? new THREE.CircleGeometry(0.5, 32) : new THREE.PlaneGeometry(1, 1); atlasUV(g, 4, 1, design);
  const long = d >= w; k.add(rugMat(), g, { p: [x, 0.014, z], r: [-PI / 2, 0, ry + (long ? 0 : PI / 2)], s: long ? [w, d, 1] : [d, w, 1], uv: false });
}
function bookshelf(k, x, z, ry, w = 2.4, h = 3.4, seed = 1) {
  const r = rng(seed); k.push(x, 0, z, ry);
  k.box('wood', w, h, 0.5, 0, h / 2, -0.25, { color: 0x7a4a26 }); k.box('wood', w - 0.12, h - 0.15, 0.05, 0, h / 2, -0.47, { color: 0x4a2c18 });
  const rows = Math.floor((h - 0.3) / 0.62);
  for (let i = 0; i <= rows; i++) k.box('wood', w - 0.1, 0.06, 0.48, 0, 0.12 + i * 0.62, -0.24, { color: 0x8a5a33 });
  for (let i = 0; i < rows; i++) { let bx = -w / 2 + 0.12; while (bx < w / 2 - 0.2) { const bw = 0.06 + r() * 0.06, bh = 0.38 + r() * 0.16; if (r() < 0.08) { bx += 0.25; continue; } const lean = r() < 0.1 ? 0.25 : 0; k.box('paint', bw, bh, 0.32, bx + bw / 2, 0.15 + i * 0.62 + bh / 2, -0.24, { color: r.pick([0xb8322a, 0x2f6f8f, 0x3c8a4a, 0xd9a82b, 0x6a3d9a, 0x8a4a24, 0x1f3c78, 0xe07a45]), r: [0, 0, lean] }); bx += bw + 0.01; } }
  k.colBox(0, h / 2, -0.25, w, h, 0.5); k.pop();
}
function pictureFrame(k, matl, x, y, z, ry, w, h, frame = 0xc9a14a) { k.push(x, 0, z, ry); k.box('gold', w + 0.2, h + 0.2, 0.08, 0, y, 0.04); k.add(matl, new THREE.PlaneGeometry(w, h), { p: [0, y, 0.09], uv: false }); k.pop(); void frame; }
function torchGeo(k, x, y, z, ry) { k.push(x, 0, z, ry); k.box('metal', 0.12, 0.3, 0.12, 0, y, 0.05, { color: 0x3a3028 }); k.add('wood', new THREE.CylinderGeometry(0.06, 0.04, 0.6, 6), { p: [0, y + 0.2, 0.22], r: [0.35, 0, 0], color: 0x6b4226 }); flameGeo(k, 0, y + 0.45, 0.32, 0.32); k.pop(); }

// fireplace in a wall frame (wall surface at z=0, room towards +z). Returns local fire position.
function fireplace(k, x, z, ry, o = {}) {
  const H = o.H ?? 5, W = o.w ?? 3.4, OW = 1.7, OH = 1.35, P = 1.0, col = o.color ?? 0xc8b8a0;
  k.push(x, 0, z, ry);
  for (const s of [-1, 1]) k.box('stone', (W - OW) / 2, 2.8, P, s * (OW + W) / 4, 1.4, P / 2, { color: col, uv: 0.6 });
  k.box('stone', OW, 2.8 - OH, P, 0, OH + (2.8 - OH) / 2, P / 2, { color: col, uv: 0.6 });
  k.box('stone', 2.2, H - 2.8, 0.7, 0, 2.8 + (H - 2.8) / 2, 0.35, { color: col, uv: 0.6 });
  k.add('black', new THREE.PlaneGeometry(OW, OH), { p: [0, OH / 2, 0.12] });
  for (const s of [-1, 1]) k.add('black', new THREE.PlaneGeometry(P - 0.1, OH), { p: [s * OW / 2 * 0.999, OH / 2, P / 2], r: [0, -s * PI / 2, 0] });
  k.add('black', new THREE.PlaneGeometry(OW, P), { p: [0, OH - 0.01, P / 2], r: [PI / 2, 0, 0] });
  k.box('wood', W + 0.3, 0.16, P + 0.35, 0, 2.88, P / 2 + 0.1, { color: 0x6b3a1a }); k.box('stone', W + 0.4, 0.12, P + 0.6, 0, 0.06, P / 2 + 0.2, { color: 0xa89880 });
  k.box('metal', OW - 0.2, 0.05, 0.05, 0, 0.3, P - 0.2, { color: 0x2a2a2a }); for (let i = 0; i < 6; i++) k.box('metal', 0.04, 0.35, 0.04, -0.6 + i * 0.24, 0.18, P - 0.2, { color: 0x2a2a2a });
  for (let i = 0; i < 3; i++) k.add('wood', new THREE.CylinderGeometry(0.1, 0.11, 1.1, 7), { p: [0, 0.2 + (i === 2 ? 0.17 : 0), P * 0.45 - 0.18 + i * 0.18 - (i === 2 ? 0.18 : 0)], r: [0, 0, PI / 2], color: 0x6b4226 });
  flameGeo(k, 0, 0.22, P * 0.45, 0.7);
  for (let i = 0; i < 3; i++) candleGeo(k, -W / 2 + 0.25 + i * 0.22, 2.96, P / 2 + 0.1, 0.16 + i * 0.05);
  if (o.decor !== false) { k.add(IM().glass, new THREE.SphereGeometry(0.2, 10, 8), { p: [W / 2 - 0.4, 3.2, P / 2], s: [1, 1.4, 1] }); k.box('paint', 0.06, 0.25, 0.06, W / 2 - 0.4, 3.08, P / 2, { color: 0xfff6e0 }); }
  k.colBox(0, 1.45, P / 2 + 0.05, W + 0.4, 2.9, P + 0.4);
  const fp = k.pt(0, 0.6, P * 0.45); k.pop(); return fp;
}
// ================================================================ TAVERN «کافه‌ی لنگر طلایی»
function buildTavern() {
  const k = new Kit(101); const W = 18, D = 14, H = 5.2; const r = k.r;
  room(k, W, D, H, { color: 0xf6e3c0, wainscot: 1.3, floorColor: 0xc89058, floorUV: 0.42, ceilColor: 0x7a4a26,
    front: [{ c: 0, w: 2.2, y1: 3.0, kind: 'door' }, { c: -5.5, w: 1.8, y0: 1.3, y1: 3.0, kind: 'window', curtain: 0xd1442f }, { c: 5.5, w: 1.8, y0: 1.3, y1: 3.0, kind: 'window', curtain: 0xd1442f }],
    left: [{ c: -1.5, w: 1.8, y0: 1.3, y1: 3.0, kind: 'window', curtain: 0x2f80c8 }] });
  for (let x = -7.5; x <= 7.5; x += 2.5) k.box('wood', 0.32, 0.4, D, x, H - 0.2, 0, { color: 0x5a3820 });
  k.box('wood', W, 0.35, 0.35, 0, H - 0.5, 0, { color: 0x5a3820 });
  for (const x of [-7.5, 7.5]) { k.box('wood', 0.35, H, 0.35, x, H / 2, 0, { color: 0x6b4226 }); k.colBox(x, H / 2, 0, 0.4, H, 0.4); }
  // ---- bar counter (back-left) + keeper area
  const BZ = -3.4, BX0 = -8.6, BX1 = -1.6; const BL = BX1 - BX0, BC = (BX0 + BX1) / 2;
  k.box('planks', BL, 1.1, 0.75, BC, 0.55, BZ, { color: 0x9a5a2a, uv: 0.6 });
  k.box('wood', BL + 0.25, 0.1, 1.0, BC, 1.15, BZ, { color: 0x6b3a1a }); k.box('metal', BL, 0.06, 0.06, BC, 0.2, BZ + 0.45, { color: 0xc9a14a });
  for (let i = 0; i < 6; i++) k.box('wood', 0.08, 1.0, 0.05, BX0 + 0.6 + i * 1.15, 0.55, BZ + 0.39, { color: 0x6b3a1a });
  k.colBox(BC, 0.6, BZ, BL, 1.2, 0.9);
  for (let i = 0; i < 5; i++) stoolGeo(k, BX0 + 1.0 + i * 1.35, 0, BZ + 0.95, 0.75, 0xb06a3a);
  // beer-tap barrel on the bar, mugs, a jar of cookies
  barrelAt(k, BX1 - 0.8, 1.2, BZ, { rz: PI / 2, color: 0xc88a52, s: 0.6 }); k.box('gold', 0.06, 0.2, 0.06, BX1 - 0.8 + 0.32, 1.55, BZ + 0.25);
  for (let i = 0; i < 4; i++) mugGeo(k, BX0 + 1.2 + i * 0.5, 1.2, BZ + 0.1, i % 2 ? 0xc8843e : 0x8aa8c8);
  k.add(IM().glass, new THREE.CylinderGeometry(0.2, 0.2, 0.4, 10), { p: [BX0 + 3.8, 1.4, BZ] }); for (let i = 0; i < 6; i++) k.cyl('paint', 0.07, 0.07, 0.03, BX0 + 3.75 + (i % 3) * 0.04, 1.23 + i * 0.05, BZ, { color: 0xc8843e, seg: 8 });
  // back shelves with colourful juice bottles
  const SZ = -D / 2 + 0.3;
  for (let i = 0; i < 3; i++) { k.box('wood', 6.8, 0.08, 0.45, BC, 1.6 + i * 0.75, SZ, { color: 0x7a4a26 }); for (let j = 0; j < 14; j++) { const bx = BX0 + 0.55 + j * 0.47; if (r() < 0.12) continue; if (j % 4 === 3) mugGeo(k, bx, 1.64 + i * 0.75, SZ); else bottle(k, bx, 1.64 + i * 0.75, SZ, r.pick([0xff9f1c, 0xe63946, 0x8bd346, 0x9b59b6, 0xff8fb1, 0xffe14d, 0x4fc3dc])); } }
  k.colBox(BC, 1.5, SZ, 7.0, 3.0, 0.6);
  // kegs rack in the corner
  for (let i = 0; i < 3; i++) barrelAt(k, -8.3, 0.55 + (i === 2 ? 0.85 : 0), -4.6 + (i % 2) * 0.95 + (i === 2 ? 0.45 : 0), { rx: PI / 2, ry: PI / 2, color: 0xb87a48, s: 0.9 });
  k.box('wood', 1.0, 0.12, 2.2, -8.3, 0.08, -4.2, { color: 0x6b4226 });
  // ---- fireplace on the right wall
  const FX = W / 2, FZ = -0.8; fireplace(k, FX, FZ, -PI / 2, { H });
  // ---- stage (back-right corner)
  const SX0 = 4.4, SX1 = W / 2, SZ0 = -D / 2, SZ1 = -3.6, SY = 0.4;
  k.box('planks', SX1 - SX0, SY, SZ1 - SZ0, (SX0 + SX1) / 2, SY / 2, (SZ0 + SZ1) / 2, { color: 0xb07a40 }); k.colBox((SX0 + SX1) / 2, SY / 2, (SZ0 + SZ1) / 2, SX1 - SX0, SY, SZ1 - SZ0, { walk: true });
  k.box('planks', 2.0, 0.2, 0.5, (SX0 + SX1) / 2, 0.1, SZ1 + 0.25, { color: 0xa06a38 }); k.colBox((SX0 + SX1) / 2, 0.1, SZ1 + 0.25, 2.0, 0.2, 0.5, { walk: true });
  k.box('gold', SX1 - SX0, 0.08, 0.08, (SX0 + SX1) / 2, SY, SZ1 + 0.02);
  k.add('cloth', new THREE.PlaneGeometry(SX1 - SX0, 3.6, 40, 1), { p: [(SX0 + SX1) / 2, SY + 1.8, SZ0 + 0.08], color: 0xb8222a, shade: (px) => 0.7 + 0.3 * Math.cos(px * 9) });
  for (const s of [-1, 1]) k.add('cloth', new THREE.CylinderGeometry(0.35, 0.5, 3.6, 10, 1, true, 0, PI), { p: [(SX0 + SX1) / 2 + s * 1.9, SY + 1.8, SZ0 + 0.1], r: [0, PI / 2, 0], color: 0xa81c24, shade: (px, py, pz) => 0.75 + 0.25 * Math.cos(Math.atan2(pz, px) * 8) });
  for (let i = 0; i < 18; i++) k.add('cloth', new THREE.ConeGeometry(0.14, 0.28, 4), { p: [SX0 + 0.12 + i * 0.25, SY + 3.42, SZ0 + 0.16], r: [PI, 0, 0], s: [1, 1, 0.3], color: i % 2 ? 0xf2c14e : 0xb8222a });
  k.box('gold', SX1 - SX0, 0.15, 0.1, (SX0 + SX1) / 2, SY + 3.65, SZ0 + 0.1);
  stoolGeo(k, 6.6, SY, -5.5, 0.55, 0x8a4a24);
  k.add('paint', new THREE.CylinderGeometry(0.3, 0.3, 0.45, 12), { p: [7.6, SY + 0.23, -5.9], color: 0xd1442f, cfn: (px, py) => (Math.abs(py) > 0.18 ? _c.set(0xf2c14e) : _c.set(0xd1442f)) }); k.add('paint', new THREE.CircleGeometry(0.29, 12), { p: [7.6, SY + 0.46, -5.9], r: [-PI / 2, 0, 0], color: 0xfff6e0 });
  for (let i = 0; i < 5; i++) k.sph('paint', 0.07, SX0 + 0.4 + i * 1.0, SY + 0.06, SZ1 - 0.05, { color: 0xfff0a0 });
  // ---- tables & chairs
  const tables = [[-6.0, 1.8], [2.6, -1.0], [5.4, 3.2], [-2.6, 4.8], [-3.6, -0.6]]; const patrons = [];
  tables.forEach(([x, z], ti) => {
    roundTableGeo(k, x, 0, z, 0.7, 0xb87a48); k.colCyl(x, 0, z, 0.72, 0.85);
    mugGeo(k, x + 0.2, 0.8, z + 0.1); if (ti % 2) mugGeo(k, x - 0.25, 0.8, z - 0.15, 0x8aa8c8); candleGeo(k, x, 0.8, z, 0.15);
    if (ti === 1) fruitPile(k, x - 0.1, 0.8, z + 0.25, 0, 0.07, 2, 2, [0xff9f1c, 0xe63946]);
    const nC = ti === 4 ? 3 : 4;
    for (let c = 0; c < nC; c++) { const a = c / nC * TAU + 0.4 + ti; const cx = x + Math.cos(a) * 1.05, cz = z + Math.sin(a) * 1.05; const ry = Math.atan2(x - cx, z - cz); chairGeo(k, cx, 0, cz, ry, 0x9a6234); k.colCyl(cx, 0, cz, 0.28, 0.5); if (c === 0 && patrons.length < 4) patrons.push({ x: cx, y: 0, z: cz, rot: ry, seatY: 0.5 }); }
  });
  // ---- ship-wheel chandelier with candles (separate group, pivots at the ceiling, gently sways)
  const CH = H - 3.9; const ck = new Kit(103);
  ck.pushM(new THREE.Matrix4().makeRotationX(-PI / 2).setPosition(0, -CH, 0)); shipWheelGeo(ck, 0, 0, 0, 1.1, 0, 0x6b3a1a); ck.pop();
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + PI / 8; candleGeo(ck, Math.cos(a) * 1.1, -CH + 0.08, Math.sin(a) * 1.1, 0.22); }
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + PI / 8; ck.rod('metal', V3(Math.cos(a) * 1.1, -CH + 0.05, Math.sin(a) * 1.1), V3(0, -0.02, 0), 0.015, { color: 0x3a3028 }); }
  ck.add('gold', new THREE.ConeGeometry(0.15, 0.25, 8), { p: [0, -0.1, 0], r: [PI, 0, 0] });
  const chandG = ck.finish().group; chandG.position.set(0, H, 0.6); k.group.add(chandG);
  // ---- stuffed swordfish + notice board on the left wall
  k.push(-W / 2 + 0.05, 0, 3.2, PI / 2);
  k.add('wood', new THREE.CylinderGeometry(0.55, 0.55, 0.08, 6), { p: [0, 3.3, 0.04], r: [PI / 2, 0, 0], s: [2.6, 1, 1], color: 0x6b3a1a });
  fishGeo(k, 0, 3.3, 0.25, 0, 2.2, 0x3a7fc8); k.add('paint', new THREE.ConeGeometry(0.06, 1.2, 6), { p: [1.75, 3.33, 0.25], r: [0, 0, -PI / 2], color: 0x2a5f98 }); k.add('paint', new THREE.ConeGeometry(0.35, 0.6, 3), { p: [-0.1, 3.75, 0.25], s: [1, 1, 0.2], color: 0x2a5f98 });
  k.pop();
  const boardTex = ctex('int:board', 512, 320, (c, w, h) => {
    c.fillStyle = '#b8864a'; c.fillRect(0, 0, w, h); const rr = rng(8); for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(90,50,20,${rr() * 0.25})`; c.fillRect(rr() * w, rr() * h, 2, 2); }
    const notes = [[30, 30, 140, 110, '#fff6dc', -0.05], [190, 24, 120, 130, '#ffe9a8', 0.04], [330, 40, 150, 100, '#dff0ff', -0.03], [40, 170, 150, 120, '#ffe0e8', 0.05], [215, 180, 120, 110, '#fff6dc', -0.06]];
    for (const [x, y, nw, nh, col, a] of notes) { c.save(); c.translate(x + nw / 2, y + nh / 2); c.rotate(a); c.fillStyle = col; c.fillRect(-nw / 2, -nh / 2, nw, nh); c.fillStyle = 'rgba(60,40,20,0.55)'; for (let l = 0; l < 4; l++) c.fillRect(-nw / 2 + 12, -nh / 2 + 22 + l * 20, nw - 24 - (l % 2) * 20, 5); c.fillStyle = '#d1442f'; c.beginPath(); c.arc(0, -nh / 2 + 8, 6, 0, TAU); c.fill(); c.restore(); }
    const p = parchmentCanvas(140, 110, 3).canvas; c.save(); c.translate(360, 170); c.rotate(0.06); c.drawImage(p, 0, 0); c.strokeStyle = '#6a4a20'; c.lineWidth = 3; c.beginPath(); c.ellipse(45, 50, 25, 18, 0, 0, TAU); c.stroke(); c.beginPath(); c.ellipse(100, 70, 18, 12, 0, 0, TAU); c.stroke(); c.strokeStyle = '#d1442f'; c.lineWidth = 4; c.beginPath(); c.moveTo(92, 62); c.lineTo(108, 78); c.moveTo(108, 62); c.lineTo(92, 78); c.stroke(); c.restore();
  });
  const boardMat = mat('int:boardMat', () => new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.9 }));
  k.push(-W / 2 + 0.05, 0, 5.4, PI / 2); k.box('wood', 2.3, 1.55, 0.1, 0, 2.0, 0.05, { color: 0x5a3820 }); k.add(boardMat, new THREE.PlaneGeometry(2.1, 1.35), { p: [0, 2.0, 0.11] }); signBoard(k, 'تابلوی اعلانات', 0, 2.98, 0.08, 0.3, { thick: 0.05 }); k.pop();
  // ---- decor: barrels, plants, fishing net with shells, lanterns, bunting, rugs
  for (const [x, z] of [[8.2, 5.8], [7.4, 6.2]]) { barrelAt(k, x, 0, z, { color: 0xb87a48 }); k.colCyl(x, 0, z, 0.45, 1); }
  for (const [x, z] of [[-8.3, 6.3], [2.0, 6.4], [-1.7, -6.3]]) { flowerPot(k, x, 0, z, 1.4, 2); k.colCyl(x, 0, z, 0.35, 1.2); }
  k.add('cloth', new THREE.PlaneGeometry(3.0, 2.2, 8, 6), { p: [-6.5, H - 0.9, D / 2 - 0.15], r: [0.25, PI, 0], color: 0xc8b890, cfn: (px, py) => (Math.abs(Math.sin(px * 9)) < 0.2 || Math.abs(Math.sin(py * 9)) < 0.2 ? _c.set(0x6a5a40) : _c.set(0xd8c8a0)), uv: false });
  for (let i = 0; i < 5; i++) k.add('paint', new THREE.ConeGeometry(0.12, 0.05, 5), { p: [-7.5 + i * 0.5, H - 1.3 + Math.sin(i) * 0.4, D / 2 - 0.28], r: [PI / 2, 0, 0], color: [0xff7043, 0xffb74d, 0xf06292][i % 3] });
  for (const [x, z, ry] of [[-W / 2 + 0.1, -2.0, PI / 2], [W / 2 - 0.1, 3.5, -PI / 2], [-3.0, D / 2 - 0.1, PI], [3.0, D / 2 - 0.1, PI]]) { k.push(x, 0, z, ry); k.box('metal', 0.05, 0.05, 0.45, 0, 2.9, 0.22, { color: 0x2f2a24 }); lanternGeo(k, 0, 2.9, 0.42, 0.9, false); k.pop(); }
  bunting(k, V3(-W / 2 + 0.3, H - 0.4, -D / 2 + 0.3), V3(W / 2 - 0.3, H - 0.4, D / 2 - 0.3), 0.8); bunting(k, V3(-W / 2 + 0.3, H - 0.4, D / 2 - 0.3), V3(W / 2 - 0.3, H - 0.4, -D / 2 + 0.3), 0.8);
  rug(k, 0, 2.3, 4.5, 3.0, 0, 0, true);
  // ---- lights
  const L = [pointLight(0xff9a40, 9, 11, FX - 1.6, 1.2, FZ), pointLight(0xffd090, 14, 16, 0, 3.4, 0.6), pointLight(0xffc070, 7, 10, BC, 2.6, BZ - 0.8), pointLight(0xff90c0, 6, 9, 6.6, 3.0, -4.6)];
  const spots = { keeper: { x: -5.0, y: 0, z: -4.4, rot: 0 }, musician: { x: 6.6, y: SY, z: -5.2, rot: -0.75 }, board: { x: -W / 2 + 1.3, y: 0, z: 5.4, rot: -PI / 2 } };
  patrons.forEach((p, i) => { spots['patron' + (i + 1)] = { x: +p.x.toFixed(3), y: 0, z: +p.z.toFixed(3), rot: +p.rot.toFixed(3), seatY: 0.5 }; });
  let tt = 0;
  return finishInterior(k, 'tavern', {
    spawn: { x: 0, y: 0, z: D / 2 - 2.0, rot: PI }, exit: { x: 0, y: 0, z: D / 2 - 0.5, r: 1.3, label: 'خروج از کافه' }, spots, lights: L,
    ambient: { sky: 0xffe2c0, ground: 0x5a3a28, intensity: 0.75 }, background: 0x1a120c, fog: null,
    interactables: [{ id: 'counter', x: -5.0, y: 0, z: BZ + 1.1, r: 1.4, label: 'گفتگو با خاله گلی', kind: 'talk' }, { id: 'board', x: -W / 2 + 1.3, y: 0, z: 5.4, r: 1.4, label: 'تابلوی اعلانات', kind: 'read' }],
    update(dt) { tt += dt; flicker(L[0], tt, 0.25); flicker(L[1], tt, 0.06, 0.5); chandG.rotation.y = Math.sin(tt * 0.4) * 0.05; chandG.rotation.z = Math.sin(tt * 0.7) * 0.015; },
  });
}

// ---------------------------------------------------------------- canvas art (cached)
function blob(c, cx, cy, r, seed, n = 14) { const rr = rng(seed); c.beginPath(); for (let i = 0; i <= n; i++) { const a = i / n * TAU; const k = r * (0.7 + rr() * 0.45); const x = cx + Math.cos(a) * k * 1.2, y = cy + Math.sin(a) * k; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.closePath(); }
function faText(c, text, x, y, size, color = '#4a2a10', weight = 800) { c.save(); c.direction = 'rtl'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `${weight} ${size}px Vazirmatn, sans-serif`; c.fillStyle = color; c.fillText(text, x, y); c.restore(); }
function compassRose(c, x, y, r) {
  c.save(); c.translate(x, y);
  for (let i = 0; i < 8; i++) { c.rotate(PI / 4); c.fillStyle = i % 2 ? '#d1442f' : '#3a2a1a'; c.beginPath(); c.moveTo(0, -r * (i % 2 ? 0.6 : 1)); c.lineTo(r * 0.14, 0); c.lineTo(-r * 0.14, 0); c.closePath(); c.fill(); }
  c.strokeStyle = '#3a2a1a'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r * 0.35, 0, TAU); c.stroke(); c.restore();
}
function mapArt(c, w, h, o = {}) {
  c.drawImage(parchmentCanvas(w, h, o.seed || 9).canvas, 0, 0);
  c.fillStyle = 'rgba(80,160,190,0.22)'; c.fillRect(w * 0.03, h * 0.04, w * 0.94, h * 0.92);
  c.strokeStyle = 'rgba(60,120,150,0.35)'; c.lineWidth = 2; for (let i = 0; i < 26; i++) { const x = (i * 97) % w, y = (i * 61) % h; c.beginPath(); c.arc(x, y, 10, PI * 1.1, PI * 1.9); c.stroke(); }
  const isl = o.islands || [[0.22, 0.62, 0.14, 'بندر'], [0.55, 0.3, 0.09, 'جزیره‌ی جمجمه'], [0.78, 0.66, 0.11, 'معبد خورشید'], [0.42, 0.78, 0.06, ''], [0.86, 0.22, 0.06, 'غار بلور']];
  isl.forEach(([x, y, r, name], i) => {
    blob(c, x * w, y * h, r * w * 0.6, i + 3); c.fillStyle = '#e8d29a'; c.fill(); c.lineWidth = 4; c.strokeStyle = '#7a5a30'; c.stroke();
    blob(c, x * w, y * h, r * w * 0.38, i + 13); c.fillStyle = '#8fbf6a'; c.fill();
    for (let t = 0; t < 3; t++) { c.fillStyle = '#4f8f3a'; c.beginPath(); c.arc(x * w + (t - 1) * r * w * 0.18, y * h - r * w * 0.05, r * w * 0.08, 0, TAU); c.fill(); }
    if (name) faText(c, name, x * w, y * h + r * w * 0.62 + 16, Math.round(w * 0.035), '#4a2a10');
  });
  c.strokeStyle = '#c0392b'; c.lineWidth = 5; c.setLineDash([14, 12]); c.beginPath(); c.moveTo(0.22 * w, 0.62 * h); c.bezierCurveTo(0.35 * w, 0.4 * h, 0.5 * w, 0.5 * h, 0.55 * w, 0.32 * h); c.bezierCurveTo(0.65 * w, 0.45 * h, 0.7 * w, 0.7 * h, 0.78 * w, 0.62 * h); c.stroke(); c.setLineDash([]);
  c.strokeStyle = '#c0392b'; c.lineWidth = 9; c.beginPath(); c.moveTo(0.765 * w, 0.585 * h); c.lineTo(0.795 * w, 0.625 * h); c.moveTo(0.795 * w, 0.585 * h); c.lineTo(0.765 * w, 0.625 * h); c.stroke();
  compassRose(c, w * 0.1, h * 0.2, h * 0.11);
  // sea serpent doodle (friendly)
  c.strokeStyle = '#2f7f8f'; c.lineWidth = 7; c.beginPath(); c.moveTo(w * 0.6, h * 0.88); c.bezierCurveTo(w * 0.63, h * 0.8, w * 0.66, h * 0.96, w * 0.69, h * 0.88); c.stroke(); c.fillStyle = '#2f7f8f'; c.beginPath(); c.arc(w * 0.595, h * 0.875, 10, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(w * 0.592, h * 0.87, 3, 0, TAU); c.fill();
  c.strokeStyle = '#7a5a30'; c.lineWidth = 6; c.strokeRect(w * 0.02, h * 0.03, w * 0.96, h * 0.94);
}
const mapMat = () => mat('int:map', () => new THREE.MeshStandardMaterial({ map: ctex('int:mapTex', 1024, 640, (c, w, h) => mapArt(c, w, h), { repeat: false }), roughness: 0.9 }));
const globeMat = () => mat('int:globe', () => new THREE.MeshStandardMaterial({ map: ctex('int:globeTex', 512, 256, (c, w, h) => {
  c.fillStyle = '#3f8fc8'; c.fillRect(0, 0, w, h); const r = rng(21);
  for (let i = 0; i < 9; i++) { blob(c, r() * w, 40 + r() * (h - 80), 20 + r() * 40, i + 30); c.fillStyle = r() < 0.5 ? '#8fbf6a' : '#d8c07a'; c.fill(); c.strokeStyle = '#5a7a3a'; c.lineWidth = 2; c.stroke(); }
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1.5; for (let i = 1; i < 8; i++) { c.beginPath(); c.moveTo(0, i * h / 8); c.lineTo(w, i * h / 8); c.stroke(); } for (let i = 0; i < 16; i++) { c.beginPath(); c.moveTo(i * w / 16, 0); c.lineTo(i * w / 16, h); c.stroke(); }
}, { repeat: false }), roughness: 0.35 }));
const portraitMat = () => mat('int:portrait', () => new THREE.MeshStandardMaterial({ map: ctex('int:portraitTex', 256, 320, (c, w, h) => {
  const g = c.createRadialGradient(w / 2, h * 0.45, 20, w / 2, h / 2, h * 0.7); g.addColorStop(0, '#5fa8a0'); g.addColorStop(1, '#1f4a4a'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.fillStyle = '#1f3c78'; c.beginPath(); c.ellipse(w / 2, h * 1.02, w * 0.48, h * 0.32, 0, 0, TAU); c.fill(); // coat
  c.fillStyle = '#f2c14e'; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(w / 2 - 16, h * 0.8 + i * 22, 5, 0, TAU); c.fill(); c.beginPath(); c.arc(w / 2 + 16, h * 0.8 + i * 22, 5, 0, TAU); c.fill(); }
  c.fillStyle = '#f0b98a'; c.beginPath(); c.ellipse(w / 2, h * 0.47, 62, 72, 0, 0, TAU); c.fill(); // face
  c.fillStyle = '#e9e9ef'; c.beginPath(); c.ellipse(w / 2, h * 0.6, 66, 52, 0, 0, PI); c.fill(); c.beginPath(); c.ellipse(w / 2, h * 0.6, 66, 20, 0, PI, TAU); c.fill(); // white beard
  c.fillStyle = '#f0b98a'; c.beginPath(); c.ellipse(w / 2, h * 0.58, 20, 10, 0, 0, TAU); c.fill(); c.fillStyle = '#b8322a'; c.beginPath(); c.ellipse(w / 2, h * 0.6, 14, 7, 0, 0, PI); c.fill(); // smile
  c.fillStyle = '#d9d9e0'; c.beginPath(); c.ellipse(w / 2 - 26, h * 0.53, 30, 10, -0.25, 0, TAU); c.fill(); c.beginPath(); c.ellipse(w / 2 + 26, h * 0.53, 30, 10, 0.25, 0, TAU); c.fill(); // moustache
  c.fillStyle = '#e8907a'; c.beginPath(); c.ellipse(w / 2, h * 0.49, 12, 14, 0, 0, TAU); c.fill(); // nose
  c.fillStyle = '#fff'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(w / 2 + s * 24, h * 0.43, 11, 12, 0, 0, TAU); c.fill(); } c.fillStyle = '#2a1a10'; for (const s of [-1, 1]) { c.beginPath(); c.arc(w / 2 + s * 23, h * 0.435, 6, 0, TAU); c.fill(); }
  c.fillStyle = '#f0f0f4'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(w / 2 + s * 25, h * 0.39, 16, 5, s * 0.2, 0, TAU); c.fill(); } // eyebrows
  c.fillStyle = '#1a1a2a'; c.beginPath(); c.moveTo(w * 0.1, h * 0.33); c.quadraticCurveTo(w / 2, h * 0.08, w * 0.9, h * 0.33); c.quadraticCurveTo(w / 2, h * 0.25, w * 0.1, h * 0.33); c.fill(); // hat
  c.strokeStyle = '#f2c14e'; c.lineWidth = 5; c.beginPath(); c.moveTo(w * 0.12, h * 0.325); c.quadraticCurveTo(w / 2, h * 0.24, w * 0.88, h * 0.325); c.stroke();
  drawEmblem(c, 'anchor', w / 2, h * 0.2, 34, '#f2c14e', '#1a1a2a');
}, { repeat: false }), roughness: 0.8 }));
// one atlas with cells; uv-mapped plane helper
function atlasPlane(w, h, cols, rows, idx) { const g = new THREE.PlaneGeometry(w, h); const uv = g.attributes.uv; const cx = idx % cols, cy = Math.floor(idx / cols); for (let i = 0; i < uv.count; i++) uv.setXY(i, (cx + uv.getX(i)) / cols, 1 - (cy + 1 - uv.getY(i)) / rows); return g; }
const plaqueMat = () => mat('int:plaques', () => new THREE.MeshStandardMaterial({ map: ctex('int:plaqueTex', 1024, 256, (c, w, h) => {
  for (let i = 0; i < 16; i++) { const x = (i % 8) * 128, y = Math.floor(i / 8) * 128; c.fillStyle = '#c9a14a'; c.fillRect(x, y, 128, 128); c.fillStyle = '#1f3c78'; c.fillRect(x + 10, y + 10, 108, 108); c.strokeStyle = '#f2d27a'; c.lineWidth = 4; c.strokeRect(x + 18, y + 18, 92, 92); faText(c, fa(i + 1), x + 64, y + 68, 64, '#fff3c8', 900); }
}, { repeat: false }), roughness: 0.4, metalness: 0.2 }));
const BANNERS = [['#1f6f8b', '#f2c14e', 'anchor'], ['#b8322a', '#fff3c8', 'sun'], ['#3c8a4a', '#fff3c8', 'star'], ['#6a3d9a', '#f2c14e', 'wave']];
const bannerAtlasMat = () => mat('int:banners', () => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9, map: ctex('int:bannerTex', 512, 512, (c, w, h) => {
  BANNERS.forEach(([bg, fg, em], i) => { const x = i * 128; c.fillStyle = bg; c.fillRect(x, 0, 128, 512); c.fillStyle = fg; c.fillRect(x + 8, 0, 6, 512); c.fillRect(x + 114, 0, 6, 512); for (let k = 0; k < 6; k++) { c.beginPath(); c.moveTo(x + 20 + k * 16, 430); c.lineTo(x + 28 + k * 16, 445); c.lineTo(x + 36 + k * 16, 430); c.fill(); } drawEmblem(c, em, x + 64, 180, 50, fg, bg); c.fillStyle = 'rgba(0,0,0,0.15)'; for (let k = 0; k < 6; k++) c.fillRect(x + k * 22, 0, 6, 512); });
  c.clearRect(0, 470, w, 42); for (let i = 0; i < 4; i++) { c.fillStyle = BANNERS[i][0]; c.beginPath(); c.moveTo(i * 128, 470); c.lineTo(i * 128 + 64, 505); c.lineTo(i * 128 + 128, 470); c.fill(); }
}, { repeat: false }), transparent: true, alphaTest: 0.5 }));

const wallpaperMat = () => mat('int:wallpaper', () => new THREE.MeshStandardMaterial({ roughness: 0.85, map: ctex('int:wallpaperTex', 256, 256, (c, w, h) => {
  c.fillStyle = '#bfe0da'; c.fillRect(0, 0, w, h); c.fillStyle = '#d4ece6'; for (let i = 0; i < 4; i++) c.fillRect(i * 64 + 26, 0, 12, h);
  const motif = (x, y, s) => { c.fillStyle = '#e8c870'; c.beginPath(); for (let a = 0; a <= 40; a++) { const t = a / 40 * TAU; const r = s * (0.55 + 0.45 * Math.abs(Math.cos(t * 2))); c.lineTo(x + Math.sin(t) * r * 0.7, y + Math.cos(t) * r); } c.fill(); c.fillStyle = '#bfe0da'; c.beginPath(); c.arc(x, y, s * 0.25, 0, TAU); c.fill(); };
  motif(64, 64, 34); motif(192, 192, 34); motif(192, 64, 14); motif(64, 192, 14); motif(0, 128, 14); motif(256, 128, 14); motif(128, 0, 14); motif(128, 256, 14);
}) }));
const marbleMat = () => mat('int:marble', () => new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.05, map: ctex('int:marbleTex', 256, 256, (c, w, h) => {
  const r = rng(77);
  for (let i = 0; i < 4; i++) { const x = (i % 2) * 128, y = Math.floor(i / 2) * 128; const dark = (i === 1 || i === 2); c.fillStyle = dark ? '#5f8796' : '#f4efe6'; c.fillRect(x, y, 128, 128);
    c.strokeStyle = dark ? 'rgba(220,240,245,0.35)' : 'rgba(120,120,130,0.25)'; for (let v = 0; v < 5; v++) { c.lineWidth = 0.6 + r() * 1.6; c.beginPath(); let px = x + r() * 128, py = y; c.moveTo(px, py); for (let s2 = 0; s2 < 8; s2++) { px += (r() - 0.5) * 30; py += 16; c.lineTo(Math.min(x + 128, Math.max(x, px)), py); } c.stroke(); }
    c.strokeStyle = 'rgba(60,60,60,0.35)'; c.lineWidth = 2; c.strokeRect(x + 1, y + 1, 126, 126); }
}) }));
// small furniture
function armchair(k, x, z, ry, col = 0xb8322a) {
  k.push(x, 0, z, ry);
  k.box('wood', 1.0, 0.25, 0.95, 0, 0.2, 0, { color: 0x5a3418 }); for (const [lx, lz] of [[-0.42, -0.38], [0.42, -0.38], [-0.42, 0.38], [0.42, 0.38]]) k.add('wood', new THREE.CylinderGeometry(0.05, 0.035, 0.12, 6), { p: [lx, 0.06, lz], color: 0x4a2c18 });
  k.add('paint', new THREE.BoxGeometry(0.8, 0.2, 0.8, 3, 1, 3), { p: [0, 0.42, 0.05], color: col, shade: (px, py) => 0.85 + 0.15 * (py > 0 ? 1 : 0) });
  k.add('paint', new THREE.BoxGeometry(1.0, 1.0, 0.25, 4, 4, 1), { p: [0, 0.82, -0.38], r: [-0.12, 0, 0], color: col, shade: (px, py) => 0.88 + 0.12 * Math.cos(px * 8) * Math.cos(py * 6) });
  k.add('paint', new THREE.SphereGeometry(0.5, 12, 6, 0, TAU, 0, PI / 2), { p: [0, 1.28, -0.42], s: [1, 0.45, 0.28], color: col });
  for (const s of [-1, 1]) { k.box('paint', 0.18, 0.32, 0.95, s * 0.46, 0.5, 0, { color: col }); k.add('paint', new THREE.CylinderGeometry(0.12, 0.12, 0.95, 10), { p: [s * 0.46, 0.68, 0], r: [PI / 2, 0, 0], color: col }); }
  for (let i = 0; i < 5; i++) k.sph('gold', 0.025, -0.3 + i * 0.15, 1.05, -0.24, { ws: 5, hs: 4 });
  k.colBox(0, 0.6, -0.05, 1.15, 1.2, 1.05); k.pop();
}
function deskTable(k, x, z, ry, w, d, h = 0.85, col = 0x8a4a24, o = {}) {
  k.push(x, 0, z, ry);
  k.box('wood', w + 0.12, 0.08, d + 0.12, 0, h, 0, { color: col }); k.box('wood', w, 0.14, d, 0, h - 0.11, 0, { color: 0x6b3a1a });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.add('wood', new THREE.LatheGeometry([[0.06, 0], [0.09, 0.08], [0.05, 0.2], [0.08, h * 0.5], [0.05, h * 0.8], [0.07, h - 0.17]].map(([a, b]) => new THREE.Vector2(a, b)), 8), { p: [sx * (w / 2 - 0.12), 0, sz * (d / 2 - 0.12)], color: col });
  if (o.panel) k.box('wood', w - 0.2, h - 0.25, 0.05, 0, (h - 0.2) / 2, d / 2 - 0.1, { color: 0x7a4a26 });
  k.colBox(0, h / 2, 0, w + 0.12, h + 0.05, d + 0.12); k.pop();
}
function shipInBottle(k, x, y, z, ry, s = 1) {
  k.push(x, y, z, ry);
  k.box('wood', 0.5 * s, 0.06 * s, 0.22 * s, 0, 0.03 * s, 0, { color: 0x6b3a1a }); for (const sx of [-1, 1]) k.box('wood', 0.05 * s, 0.1 * s, 0.2 * s, sx * 0.15 * s, 0.09 * s, 0, { color: 0x6b3a1a });
  k.add('paint', new THREE.CylinderGeometry(0.06 * s, 0.035 * s, 0.32 * s, 8).rotateZ(PI / 2).scale(1, 0.5, 1), { p: [-0.02 * s, 0.19 * s, 0], color: 0x8a4a24 });
  k.box('wood', 0.008 * s, 0.24 * s, 0.008 * s, -0.02 * s, 0.31 * s, 0, { color: 0x4a2c18 });
  for (const [sy, sw] of [[0.29, 0.12], [0.38, 0.09]]) k.add('cloth', new THREE.PlaneGeometry(0.02 * s, sw * s), { p: [-0.02 * s, sy * s, 0], r: [0, 0, 0], s: [1, 1, 1], color: 0xfff6e0 }), k.box('cloth', 0.005 * s, sw * 0.75 * s, sw * s, -0.015 * s, sy * s, 0, { color: 0xfff6e0 });
  k.add(IM().glass, new THREE.LatheGeometry([[0.001, -0.25], [0.14, -0.24], [0.15, -0.2], [0.15, 0.15], [0.07, 0.24], [0.045, 0.27], [0.045, 0.36], [0.001, 0.36]].map(([a, b]) => new THREE.Vector2(a * s, b * s)), 12), { p: [0, 0.22 * s, 0], r: [0, 0, PI / 2] });
  k.cyl('wood', 0.05 * s, 0.045 * s, 0.07 * s, -0.33 * s, 0.22 * s, 0, { r: [0, 0, PI / 2], color: 0xb08050 });
  k.pop();
}
function globeStand(k, x, z, s = 1) {
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; k.beam('wood', V3(x, 0.55 * s, z), V3(x + Math.cos(a) * 0.35 * s, 0, z + Math.sin(a) * 0.35 * s), 0.05, 0.05, { color: 0x6b3a1a }); }
  k.cyl('wood', 0.05, 0.07, 0.45 * s, x, 0.72 * s, z, { color: 0x6b3a1a, seg: 8 });
  k.add('gold', new THREE.TorusGeometry(0.47 * s, 0.035, 5, 24), { p: [x, 1.38 * s, z], r: [PI / 2, 0, 0] });
  k.add('gold', new THREE.TorusGeometry(0.44 * s, 0.02, 4, 24), { p: [x, 1.38 * s, z], r: [0, 0, 0.41] });
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; k.beam('gold', V3(x + Math.cos(a) * 0.47 * s, 1.38 * s, z + Math.sin(a) * 0.47 * s), V3(x, 0.95 * s, z), 0.03, 0.03); }
  k.add(globeMat(), new THREE.SphereGeometry(0.42 * s, 20, 14), { p: [x, 1.38 * s, z], r: [0, 0.8, 0.41], uv: false });
  k.colCyl(x, 0, z, 0.45 * s, 1.85 * s);
}
function paintingMat(key, draw) { return mat('int:paint:' + key, () => new THREE.MeshStandardMaterial({ map: ctex('int:paintTex:' + key, 256, 192, draw, { repeat: false }), roughness: 0.8 })); }
const seascape = () => paintingMat('sea', (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ffc98a'); g.addColorStop(0.55, '#ff9f7a'); g.addColorStop(0.56, '#2f80a8'); g.addColorStop(1, '#1f4a6a'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#ffe08a'; c.beginPath(); c.arc(w * 0.7, h * 0.5, 26, PI, TAU); c.fill(); c.fillStyle = '#3a2a1a'; c.beginPath(); c.moveTo(70, 120); c.lineTo(150, 120); c.lineTo(140, 135); c.lineTo(80, 135); c.fill(); c.fillRect(108, 60, 4, 60); c.fillStyle = '#fff6e0'; c.beginPath(); c.moveTo(112, 62); c.lineTo(140, 110); c.lineTo(112, 110); c.fill(); c.beginPath(); c.moveTo(106, 70); c.lineTo(84, 110); c.lineTo(106, 110); c.fill(); });

// ================================================================ CAPTAIN'S HOUSE «خانه‌ی ناخدا بهرام»
function buildCaptain() {
  const k = new Kit(201); const W = 14, D = 12, H = 5; const r = k.r;
  room(k, W, D, H, { color: 0xf3ead6, wainscot: 1.2, wainColor: 0x2f5f8f, wainTrim: 0xf4efe4, floorColor: 0xb87a48, ceilColor: 0xe8dcc4, ceilMat: 'plaster',
    front: [{ c: 0, w: 2.0, y1: 2.9, kind: 'door' }, { c: -4.3, w: 1.8, y0: 1.2, y1: 3.0, kind: 'window', curtain: 0x2f6f8f }, { c: 4.3, w: 1.8, y0: 1.2, y1: 3.0, kind: 'window', curtain: 0x2f6f8f }],
    right: [{ c: -2.0, w: 2.0, y0: 1.0, y1: 3.2, kind: 'window', curtain: 0xb8322a }], back: [{ c: -2.0, w: 1.3, y0: 1.6, y1: 2.9, kind: 'window' }] });
  for (let z = -4.5; z <= 4.5; z += 3) k.box('wood', W, 0.3, 0.3, 0, H - 0.15, z, { color: 0x6b3a1a });
  k.box('wood', 0.3, 0.3, D, 0, H - 0.45, 0, { color: 0x5a3418 });
  // fireplace on the back wall, portrait above it, armchair beside
  const FX = 3.2; const fp = fireplace(k, FX, -D / 2, 0, { H, color: 0xd8c8b0, w: 3.0 });
  k.push(FX, 0, -D / 2 + 0.7, 0); k.box('gold', 1.55, 1.85, 0.08, 0, 3.85, 0.05); k.add(portraitMat(), new THREE.PlaneGeometry(1.3, 1.6), { p: [0, 3.85, 0.1], uv: false }); k.pop();
  for (const s of [-1, 1]) { k.push(FX + s * 1.15, 0, -D / 2 + 1.15, 0); k.add('metal', new THREE.CylinderGeometry(0.02, 0.02, 0.5, 5), { p: [0, 0.25, 0], color: 0x2a2a2a }); k.pop(); }
  anchorGeo(k, FX + 2.4, 2.5, -D / 2 + 0.12, 0.8, 0, 0.0, 0x3a3d44);
  armchair(k, FX + 1.7, -3.7, -0.55); rug(k, FX, -3.3, 3.6, 2.6, 2, 0, true);
  k.add('paint', new THREE.CylinderGeometry(0.35, 0.35, 0.4, 10), { p: [FX - 1.2, 0.2, -3.0], color: 0x8a4a24 }); k.colCyl(FX - 1.2, 0, -3.0, 0.38, 0.45); // footstool
  k.add('wood', new THREE.CylinderGeometry(0.3, 0.3, 0.05, 12), { p: [FX + 2.6, 0.62, -2.6], color: 0x8a4a24 }); k.cyl('wood', 0.04, 0.06, 0.6, FX + 2.6, 0.3, -2.6, { color: 0x6b3a1a }); mugGeo(k, FX + 2.55, 0.65, -2.55, 0xfff6e0); k.colCyl(FX + 2.6, 0, -2.6, 0.32, 0.7);
  // parrot perch by the window
  k.cyl('wood', 0.03, 0.05, 1.6, 5.8, 0.8, -4.2, { color: 0x6b3a1a }); k.cyl('wood', 0.25, 0.3, 0.06, 5.8, 0.03, -4.2, { color: 0x6b3a1a }); k.add('wood', new THREE.CylinderGeometry(0.025, 0.025, 0.6, 5), { p: [5.8, 1.6, -4.2], r: [0, 0, PI / 2], color: 0x6b3a1a });
  k.colCyl(5.8, 0, -4.2, 0.3, 1.7);
  k.add('paint', new THREE.SphereGeometry(0.12, 8, 6), { p: [5.75, 1.78, -4.2], s: [1, 1.5, 1], color: 0x2fae4a }); k.sph('paint', 0.08, 5.75, 1.98, -4.17, { color: 0x2fae4a }); k.add('paint', new THREE.ConeGeometry(0.035, 0.08, 5), { p: [5.75, 1.97, -4.08], r: [PI / 2 + 0.4, 0, 0], color: 0xffb000 }); k.add('paint', new THREE.ConeGeometry(0.06, 0.3, 4), { p: [5.77, 1.6, -4.28], r: [-0.3, 0, 0], color: 0xd1442f }); for (const s of [-1, 1]) k.sph('paint', 0.02, 5.75 + s * 0.05, 2.0, -4.11, { color: 0x111111, ws: 4, hs: 3 });
  // big map table (center)
  const MX = -0.6, MZ = -0.3;
  deskTable(k, MX, MZ, 0, 3.2, 1.9, 0.9, 0x9a5a2a);
  k.add(mapMat(), new THREE.PlaneGeometry(2.9, 1.8), { p: [MX, 0.952, MZ], r: [-PI / 2, 0, 0.04], uv: false });
  for (const [x, z] of [[-1.35, -0.8], [1.35, 0.8]]) { k.cyl('metal', 0.07, 0.07, 0.06, MX + x, 0.98, MZ + z, { color: 0x6a6a72 }); }
  candleGeo(k, MX + 1.3, 0.95, MZ - 0.75, 0.18); k.cyl('paint', 0.06, 0.07, 0.1, MX - 1.25, 1.0, MZ + 0.7, { color: 0x1a1a2a }); k.add('paint', new THREE.ConeGeometry(0.03, 0.5, 4), { p: [MX - 1.22, 1.2, MZ + 0.7], r: [0.2, 0, -0.35], s: [1, 1, 0.3], color: 0xfff6e0 });
  k.beam('gold', V3(MX + 0.2, 0.96, MZ), V3(MX + 0.5, 0.96, MZ + 0.25), 0.02, 0.02); k.beam('gold', V3(MX + 0.2, 0.96, MZ), V3(MX + 0.55, 0.96, MZ - 0.12), 0.02, 0.02);
  k.add('paint', new THREE.CylinderGeometry(0.04, 0.12, 0.18, 6).scale(1, 1, 0.5), { p: [MX - 0.6, 1.04, MZ - 0.3], color: 0x8a4a24 }); k.box('paint', 0.01, 0.16, 0.12, MX - 0.6, 1.17, MZ - 0.3, { color: 0xfff6e0 }); // tiny ship marker
  for (const s of [-1, 1]) { chairGeo(k, MX + s * 2.05, 0, MZ, -s * PI / 2, 0x7a4a26); k.colCyl(MX + s * 2.05, 0, MZ, 0.3, 0.5); }
  rug(k, MX, MZ, 5.0, 3.4, 1);
  // globe
  globeStand(k, -4.2, 3.6);
  // bookshelves on the left wall + ladder
  bookshelf(k, -W / 2 + 0.02, -3.4, PI / 2, 2.6, 3.6, 7); bookshelf(k, -W / 2 + 0.02, -0.6, PI / 2, 2.6, 3.6, 8);
  k.beam('wood', V3(-W / 2 + 0.75, 0, -1.6), V3(-W / 2 + 0.55, 3.4, -1.6), 0.07, 0.07, { color: 0x6b3a1a, ext: 0 }); k.beam('wood', V3(-W / 2 + 0.75, 0, -2.3), V3(-W / 2 + 0.55, 3.4, -2.3), 0.07, 0.07, { color: 0x6b3a1a });
  for (let i = 1; i < 9; i++) { const t = i / 9; k.box('wood', 0.05, 0.05, 0.7, -W / 2 + 0.75 - t * 0.2, t * 3.4, -1.95, { color: 0x6b3a1a }); }
  // cabinet with ship in a bottle + compass + shells (back wall, left)
  k.push(-4.2, 0, -D / 2 + 0.35, 0);
  k.box('wood', 2.2, 1.05, 0.65, 0, 0.525, 0, { color: 0x8a4a24 }); k.box('wood', 2.3, 0.07, 0.72, 0, 1.08, 0, { color: 0x6b3a1a });
  for (const s of [-1, 1]) { k.box('wood', 1.0, 0.85, 0.03, s * 0.53, 0.52, 0.33, { color: 0x9a5a2a }); k.sph('gold', 0.03, s * 0.12, 0.6, 0.36, { ws: 5, hs: 4 }); }
  k.colBox(0, 0.55, 0, 2.3, 1.1, 0.75);
  shipInBottle(k, -0.25, 1.12, 0.02, 0, 1.6);
  k.add('paint', new THREE.ConeGeometry(0.09, 0.16, 7), { p: [0.6, 1.2, 0.05], r: [0, 0, 0.6], color: 0xffb7a0 }); k.add('paint', new THREE.SphereGeometry(0.1, 8, 6, 0, TAU, 0, PI / 2), { p: [0.85, 1.12, 0.0], s: [1, 0.5, 1.2], color: 0xffe0c8 });
  k.pop();
  k.push(-4.2, 0, -D / 2 + 0.05, 0); pictureFrame(k, seascape(), 0, 3.2, 0.0, 0, 1.4, 1.05); k.pop();
  // telescope at the right-wall window, sea chest, hammock-ish coil of rope, ship wheel on the wall
  telescopeGeo(k, 5.9, 0, -2.0, PI / 2, 0.25); k.colCyl(5.9, 0, -2.0, 0.45, 1.6);
  k.push(5.6, 0, 3.2, -PI / 2); k.box('wood', 1.3, 0.7, 0.8, 0, 0.35, 0, { color: 0x8a4a24 }); k.add('wood', new THREE.CylinderGeometry(0.4, 0.4, 1.3, 12, 1, false, 0, PI), { p: [0, 0.7, 0], r: [0, 0, PI / 2], s: [1, 0.6, 1], color: 0x9a5a2a }); for (const x of [-0.45, 0.45]) k.box('gold', 0.08, 0.75, 0.84, x, 0.48, 0); k.box('gold', 0.18, 0.2, 0.05, 0, 0.62, 0.41); k.colBox(0, 0.48, 0, 1.35, 0.96, 0.85); k.pop();
  coil(k, 6.2, 0, 4.8, 0.4); k.colCyl(6.2, 0, 4.8, 0.45, 0.4);
  shipWheelGeo(k, W / 2 - 0.1, 3.0, 2.6, 0.75, -PI / 2, 0x8a4a24);
  lifeRing(k, -W / 2 + 0.1, 2.9, 3.4, PI / 2);
  // potted plants, lantern, hanging banner
  for (const [x, z, kind] of [[-6.2, 5.2, 1], [6.3, -5.3, 2], [-2.0, 5.3, 2]]) { flowerPot(k, x, 0, z, 1.4, kind); k.colCyl(x, 0, z, 0.35, 1.2); }
  k.push(0, 0, 0, 0); lanternGeo(k, MX, H - 0.3, MZ, 1.2, false); k.rod('metal', V3(MX, H - 0.3, MZ), V3(MX, H, MZ), 0.015, { color: 0x2f2a24 }); k.pop();
  for (const [x, z, ry] of [[-W / 2 + 0.1, 2.0, PI / 2], [W / 2 - 0.1, 0.8, -PI / 2]]) { k.push(x, 0, z, ry); k.box('metal', 0.05, 0.05, 0.45, 0, 2.7, 0.22, { color: 0x2f2a24 }); lanternGeo(k, 0, 2.7, 0.42, 0.85, false); k.pop(); }
  const L = [pointLight(0xff9a40, 8, 10, fp.x, 1.0, fp.z + 0.8), pointLight(0xffd8a0, 10, 14, MX, 3.6, MZ), pointLight(0xcfe8ff, 6, 10, 5.2, 2.6, -2.0)];
  const spots = { captain: { x: FX + 1.75, y: 0, z: -3.62, rot: -0.55, seatY: 0.5 }, mapTable: { x: MX, y: 0, z: MZ + 1.5, rot: PI }, globe: { x: -4.2, y: 0, z: 2.6, rot: 0 }, telescope: { x: 5.1, y: 0, z: -2.0, rot: PI / 2 }, fireplace: { x: FX, y: 0, z: -3.0, rot: PI } };
  let tt = 0;
  return finishInterior(k, 'captain', {
    spawn: { x: 0, y: 0, z: D / 2 - 2.0, rot: PI }, exit: { x: 0, y: 0, z: D / 2 - 0.5, r: 1.3, label: 'خروج از خانه' }, spots, lights: L,
    ambient: { sky: 0xfff0dc, ground: 0x5a4030, intensity: 0.85 }, background: 0x1a140f, fog: null,
    interactables: [{ id: 'captain', x: FX + 1.2, y: 0, z: -2.9, r: 1.6, label: 'گفتگو با ناخدا بهرام', kind: 'talk' }, { id: 'mapTable', x: MX, y: 0, z: MZ + 1.25, r: 1.6, label: 'نگاه به نقشه‌ی بزرگ', kind: 'read' }],
    update(dt) { tt += dt; flicker(L[0], tt, 0.25); },
  });
}

// ================================================================ MUSEUM «موزه‌ی گنج‌ها»
function pedestal(k, x, z, ry, idx) {
  k.push(x, 0, z, ry);
  k.box('stone', 1.0, 0.16, 1.0, 0, 0.08, 0, { color: 0xe8e0d0 }); k.box('stone', 0.86, 0.1, 0.86, 0, 0.21, 0, { color: 0xf2ece0 });
  k.add('stone', new THREE.CylinderGeometry(0.32, 0.36, 0.72, 8), { p: [0, 0.62, 0], color: 0xf6f0e6, shade: (px, py, pz) => 0.88 + 0.12 * Math.abs(Math.cos(Math.atan2(pz, px) * 4)) });
  k.add('gold', new THREE.TorusGeometry(0.34, 0.025, 4, 16), { p: [0, 0.34, 0], r: [PI / 2, 0, 0] }); k.add('gold', new THREE.TorusGeometry(0.33, 0.025, 4, 16), { p: [0, 0.92, 0], r: [PI / 2, 0, 0] });
  k.box('stone', 0.9, 0.14, 0.9, 0, 1.05, 0, { color: 0xf2ece0 }); k.add('paint', new THREE.BoxGeometry(0.7, 0.01, 0.7), { p: [0, 1.125, 0], color: 0x8a1c2a });
  k.box('stone', 0.5, 0.42, 0.05, 0, 0.62, 0.36, { color: 0xf6f0e6 }); k.add(plaqueMat(), atlasPlane(0.34, 0.34, 8, 2, idx), { p: [0, 0.62, 0.39], uv: false });
  k.colBox(0, 0.56, 0, 1.0, 1.12, 1.0); const top = k.pt(0, 1.13, 0); k.pop();
  return { x: +top.x.toFixed(3), y: +top.y.toFixed(3), z: +top.z.toFixed(3), rot: +ry.toFixed(3) };
}
function glassCase(k, x, z, ry, w, d, fill) {
  k.push(x, 0, z, ry);
  k.box('wood', w, 0.9, d, 0, 0.45, 0, { color: 0x6b3a1a }); k.box('gold', w + 0.06, 0.05, d + 0.06, 0, 0.92, 0); k.box('paint', w - 0.1, 0.02, d - 0.1, 0, 0.95, 0, { color: 0x1f3c78 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('gold', 0.04, 0.6, 0.04, sx * (w / 2 - 0.02), 1.25, sz * (d / 2 - 0.02));
  k.box('gold', w + 0.04, 0.04, d + 0.04, 0, 1.56, 0);
  k.add(IM().glass, new THREE.BoxGeometry(w - 0.02, 0.6, d - 0.02), { p: [0, 1.25, 0] });
  fill(k, w, d);
  k.colBox(0, 0.8, 0, w + 0.06, 1.6, d + 0.06); k.pop();
}
function coins(k, x, y, z, n, spread) { const r = k.r; for (let i = 0; i < n; i++) k.add('gold', new THREE.CylinderGeometry(0.045, 0.045, 0.012, 10), { p: [x + (r() - 0.5) * spread, y + 0.006 + r() * 0.02, z + (r() - 0.5) * spread * 0.6], r: [(r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5] }); }
function chandelier(k, x, y, z, R = 1.2, n = 8, top = 99) {
  k.add('gold', new THREE.TorusGeometry(R, 0.05, 5, 24), { p: [x, y, z], r: [PI / 2, 0, 0] }); k.add('gold', new THREE.TorusGeometry(R * 0.55, 0.04, 5, 18), { p: [x, y + 0.35, z], r: [PI / 2, 0, 0] });
  k.add('gold', new THREE.SphereGeometry(0.18, 10, 8), { p: [x, y + 0.1, z], s: [1, 1.4, 1] });
  for (let i = 0; i < n; i++) { const a = i / n * TAU; k.rod('gold', V3(x, y + 0.1, z), V3(x + Math.cos(a) * R, y, z + Math.sin(a) * R), 0.02); candleGeo(k, x + Math.cos(a) * R, y + 0.02, z + Math.sin(a) * R, 0.2); k.add('lamp', new THREE.SphereGeometry(0.07, 6, 5), { p: [x + Math.cos(a) * R * 0.55, y + 0.42, z + Math.sin(a) * R * 0.55] }); }
  k.rod('metal', V3(x, y + 0.25, z), V3(x, top, z), 0.02, { color: 0x3a3028 });
}
function modelShip(k, x, y, z, ry, s = 1) {
  k.push(x, y, z, ry);
  const hull = new THREE.LatheGeometry([[0.001, 0], [0.18, 0.02], [0.26, 0.12], [0.28, 0.25], [0.27, 0.3]].map(([a, b]) => new THREE.Vector2(a * s, b * s)), 12); hull.scale(1, 1, 3.2);
  k.add('wood', hull, { color: 0x8a4a24, uv: 2 });
  k.add('paint', new THREE.CylinderGeometry(0.28 * s, 0.28 * s, 0.03 * s, 12).scale(1, 1, 3.2), { p: [0, 0.3 * s, 0], color: 0xd8b080 });
  k.box('wood', 0.5 * s, 0.14 * s, 0.35 * s, 0, 0.38 * s, -0.7 * s, { color: 0x6b3a1a });
  for (const [mz, mh] of [[0.45, 1.2], [-0.1, 1.45], [-0.6, 1.05]]) {
    k.cyl('wood', 0.02 * s, 0.03 * s, mh * s, 0, (0.3 + mh / 2) * s, mz * s, { color: 0x5a3418, seg: 6 });
    for (const [sy, sw, sh] of [[0.55, 0.65, 0.38], [0.95, 0.5, 0.32]]) { if (sy > mh - 0.1) continue; k.add('cloth', new THREE.PlaneGeometry(sw * s, sh * s, 4, 1), { p: [0, (0.3 + sy) * s, mz * s + 0.03 * s], r: [0, PI / 2, 0], color: 0xfff3dc, shade: (px) => 0.9 + 0.1 * Math.cos(px * 8) }); k.box('wood', sw * s + 0.04, 0.015 * s, 0.015 * s, 0, (0.3 + sy + sh / 2) * s, mz * s, { color: 0x5a3418, r: [0, PI / 2, 0] }); }
  }
  k.add('cloth', new THREE.PlaneGeometry(0.22 * s, 0.14 * s), { p: [0, (0.3 + 1.55) * s, -0.1 * s - 0.1 * s], r: [0, PI / 2, 0], color: 0xd1442f });
  k.box('wood', 0.04 * s, 0.04 * s, 0.6 * s, 0, 0.42 * s, 1.05 * s, { r: [-0.35, 0, 0], color: 0x5a3418 });
  k.pop();
}
function buildMuseum() {
  const k = new Kit(301); const W = 24, D = 20, H = 7.5;
  room(k, W, D, H, { color: 0xffffff, wallMat: wallpaperMat(), uv: 0.6, wainscot: 1.4, wainColor: 0xe8dcc0, wainTrim: 0xc9a14a, floorMat: 'stone', floor: false, ceilMat: 'stone', ceilColor: 0xf6efe0,
    front: [{ c: 0, w: 2.6, y1: 3.4, kind: 'door', frame: 0xc9a14a }, { c: -7, w: 2.0, y0: 2.2, y1: 4.6, kind: 'window', curtain: 0x8a1c2a }, { c: 7, w: 2.0, y0: 2.2, y1: 4.6, kind: 'window', curtain: 0x8a1c2a }] });
  // checkered marble floor (separate planes so the checker can be vertex coloured)
  k.add(marbleMat(), new THREE.PlaneGeometry(W, D).rotateX(-PI / 2), { p: [0, 0, 0], uv: 1 / 3, uo: 0, vo: 0 }); k.colBox(0, -0.25, 0, W + 1, 0.5, D + 1, { walk: true });
  rug(k, 0, 5.2, 3.0, 7.0, 0); rug(k, 0, -2.0, 6.0, 3.6, 3);
  // skylight + coffered ceiling beams
  k.add(IM().sky, new THREE.PlaneGeometry(6, 4), { p: [0, H - 0.02, -1], r: [PI / 2, 0, 0] });
  for (const s of [-1, 1]) { k.box('gold', 6.3, 0.2, 0.2, 0, H - 0.1, -1 + s * 2.1); k.box('gold', 0.2, 0.2, 4.4, s * 3.1, H - 0.1, -1); }
  for (let x = -9; x <= 9; x += 4.5) k.box('plaster', 0.35, 0.35, D, x, H - 0.18, 0, { color: 0xeee4d0 });
  // pilasters along the walls with banners between
  const bannerM = bannerAtlasMat(); let bi = 0;
  for (const side of [-1, 1]) for (const z of [-7.5, -2.5, 2.5, 7.5]) { k.box('stone', 0.6, H, 0.35, side * (W / 2 - 0.17), H / 2, z, { color: 0xf2ece0, uv: 0.6 }); k.box('gold', 0.75, 0.25, 0.45, side * (W / 2 - 0.2), H - 0.6, z); }
  for (const x of [-8, -4, 4, 8]) { k.box('stone', 0.6, H, 0.35, x, H / 2, -D / 2 + 0.17, { color: 0xf2ece0, uv: 0.6 }); k.box('gold', 0.75, 0.25, 0.45, x, H - 0.6, -D / 2 + 0.2); }
  const banner = (x, z, ry) => { k.push(x, 0, z, ry); k.add('wood', new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6), { p: [0, 6.4, 0.12], r: [0, 0, PI / 2], color: 0x6b3a1a }); for (const s of [-1, 1]) k.sph('gold', 0.06, s * 0.72, 6.4, 0.12, { ws: 6, hs: 4 }); k.add(bannerM, atlasPlane(1.2, 3.2, 4, 1, bi++ % 4), { p: [0, 4.8, 0.14], uv: false }); k.pop(); };
  for (const side of [-1, 1]) for (const z of [-5, 5]) banner(side * (W / 2 - 0.05), z, -side * PI / 2);
  for (const x of [-6, 6]) banner(x, -D / 2 + 0.05, 0);
  // museum sign over the back wall
  k.push(0, 0, -D / 2 + 0.06, 0); signBoard(k, 'موزه‌ی گنج‌ها', 0, 5.6, 0.0, 0.9, { bg: 0x1f3c78, fg: '#ffe9b0', frame: 0xc9a14a }); sunFace(k, 0, 6.65, 0.05, 0.38, { mat: 'gold' }); k.pop();
  // 15 numbered pedestals in a U (left wall 4, back wall 7, right wall 4), numbered clockwise from the front-left
  const peds = []; let idx = 0;
  for (const z of [5.5, 2.0, -1.5, -5.0]) peds.push(pedestal(k, -W / 2 + 2.0, z, PI / 2, idx++));
  for (let i = 0; i < 7; i++) peds.push(pedestal(k, -7.2 + i * 2.4, -D / 2 + 2.0, 0, idx++));
  for (const z of [-5.0, -1.5, 2.0, 5.5]) peds.push(pedestal(k, W / 2 - 2.0, z, -PI / 2, idx++));
  // central model ship in a big case + two glass cases with small treasures
  glassCase(k, 0, -2.0, 0, 3.4, 1.5, (kk) => { modelShip(kk, 0, 0.97, 0, PI / 2, 0.95); });
  k.push(0, 0, -2.0, 0); k.box('gold', 1.2, 0.2, 0.02, 0, 0.6, 0.76); k.pop();
  glassCase(k, -4.6, 2.4, 0, 2.4, 1.1, (kk, w, d) => { coins(kk, -0.5, 0.95, 0, 30, 0.8); for (let i = 0; i < 4; i++) kk.sph('gloss', 0.05, 0.3 + i * 0.12, 1.0, 0.1 - (i % 2) * 0.2, { color: 0xfff6f0 }); kk.add('paint', new THREE.ConeGeometry(0.12, 0.2, 7), { p: [0.7, 1.05, 0], r: [0, 0, 1.2], color: 0xffb7a0 }); kk.add('gloss', new THREE.TorusGeometry(0.1, 0.03, 6, 12), { p: [0.1, 0.99, -0.25], r: [PI / 2, 0, 0], color: 0xd0e8ff }); });
  glassCase(k, 4.6, 2.4, 0, 2.4, 1.1, (kk) => { kk.add('paint', new THREE.CylinderGeometry(0.06, 0.06, 0.7, 10), { p: [-0.4, 1.02, 0], r: [0, 0, PI / 2], color: 0xf0e0b8 }); for (const s of [-1, 1]) kk.cyl('wood', 0.075, 0.075, 0.05, -0.4 + s * 0.36, 1.02, 0, { r: [0, 0, PI / 2], color: 0x6b3a1a }); kk.add('gold', new THREE.CylinderGeometry(0.16, 0.16, 0.05, 16), { p: [0.4, 0.99, 0.05], color: 0xffffff }); kk.box('paint', 0.02, 0.01, 0.22, 0.4, 1.02, 0.05, { color: 0xd1442f, r: [0, 0.6, 0] }); kk.add('gloss', new THREE.SphereGeometry(0.09, 10, 8), { p: [0.75, 1.05, -0.2], color: 0x3fc8a0 }); });
  // giant anchor exhibit + cannon by the entrance
  anchorGeo(k, -8.4, 0.25, 7.6, 1.3, 0.6, 0, 0x3a3d44); k.box('stone', 2.2, 0.25, 1.2, -8.4, 0.125, 7.6, { color: 0xe8e0d0 }); k.colBox(-8.4, 1.1, 7.6, 2.2, 2.2, 1.2);
  // curator desk (front-right, near the entrance)
  const CX = 7.6, CZ = 6.6;
  k.push(CX, 0, CZ, -PI / 2);
  k.box('wood', 2.6, 1.0, 0.8, 0, 0.5, 0, { color: 0x8a4a24 }); k.box('wood', 2.8, 0.08, 1.0, 0, 1.04, 0, { color: 0x6b3a1a }); k.box('gold', 2.6, 0.06, 0.02, 0, 0.85, 0.41);
  k.box('paint', 0.5, 0.06, 0.35, -0.6, 1.11, 0.05, { color: 0x1f3c78 }); k.box('paint', 0.48, 0.02, 0.33, -0.6, 1.15, 0.05, { color: 0xfff6e0 });
  k.add('gold', new THREE.SphereGeometry(0.1, 10, 6, 0, TAU, 0, PI / 2), { p: [0.6, 1.08, 0.1] }); k.sph('gold', 0.025, 0.6, 1.2, 0.1, { ws: 5, hs: 4 });
  candleGeo(k, 1.0, 1.08, -0.2, 0.18); flowerPot(k, -1.1, 1.08, -0.15, 0.6, 0);
  k.colBox(0, 0.55, 0, 2.8, 1.1, 1.0); k.pop();
  chairGeo(k, CX + 1.1, 0, CZ, -PI / 2, 0x6b3a1a);
  k.push(CX, 0, CZ - 1.9, -PI / 2); signBoard(k, 'اطلاعات', 0, 2.2, 0, 0.35, { bg: 0x1f3c78, back: true }); k.pop(); k.box('metal', 0.04, 2.0, 0.04, CX, 1.0, CZ - 1.9, { color: 0xc9a14a });
  // urns & palms in corners
  for (const [x, z] of [[-10.8, -8.8], [10.8, -8.8], [-10.8, 8.8], [10.8, 8.8]]) { vase(k, x, 0, z, 1.3, 0.42, 0x1f6f8b, 0xf2c14e); k.colCyl(x, 0, z, 0.45, 1.3); }
  for (const [x, z] of [[-3.0, 8.6], [3.0, 8.6]]) { flowerPot(k, x, 0, z, 1.6, 1); k.colCyl(x, 0, z, 0.4, 1.4); }
  // two chandeliers
  chandelier(k, 0, 5.4, 4.5, 1.3, 10, H); chandelier(k, 0, 5.6, -6.5, 1.1, 8, H);
  const L = [pointLight(0xffe0b0, 16, 18, 0, 5.0, 4.5), pointLight(0xffe0b0, 14, 16, 0, 5.0, -6.5), pointLight(0xe0f0ff, 10, 16, 0, 6.5, -1), pointLight(0xffd090, 5, 8, CX - 0.8, 2.4, CZ)];
  let tt = 0;
  return finishInterior(k, 'museum', {
    spawn: { x: 0, y: 0, z: D / 2 - 2.0, rot: PI }, exit: { x: 0, y: 0, z: D / 2 - 0.5, r: 1.4, label: 'خروج از موزه' }, lights: L,
    spots: { curator: { x: CX + 1.05, y: 0, z: CZ, rot: -PI / 2 }, pedestals: peds, center: { x: 0, y: 0, z: 1.5, rot: PI }, ship: { x: 0, y: 0, z: -0.3, rot: PI } },
    ambient: { sky: 0xf4f8ff, ground: 0x8a7a68, intensity: 1.0 }, background: 0x1c1a20, fog: null,
    interactables: [{ id: 'curator', x: CX - 0.75, y: 0, z: CZ, r: 1.6, label: 'گفتگو با مسئول موزه', kind: 'talk' }],
    update(dt) { tt += dt; },
  });
}

// ================================================================ TEMPLE OF THE SUN (puzzle dungeon)
// Layout (group-local, entrance on +Z):
//   Room A  x∈[-9,9]  z∈[-8,8]    floor y=0   – 3 rotatable sun statues + hint mural, stone door A (back wall)
//   Corridor B x∈[-2.2,2.2] z∈[-8,-42] – flat to z=-12, then ramps up 0.1/m to y=3; slippery band, rolling boulder, 3 alcoves
//   Room C  x∈[-8,8]  z∈[-42,-56] floor y=3   – 4 pressure plates + order mural, torch lever, secret door (back wall)
//   Room D  x∈[-6,6]  z∈[-56,-68] floor y=3   – altar with 3 gem sockets, chest spot, vault door (back wall) → gold vault z∈[-68,-73]
export const TEMPLE_SOLUTION = { statues: [1, 0, 3], plates: ['moon', 'star', 'sun', 'wave'] };
const PLATE_IDS = ['sun', 'moon', 'star', 'wave'];
const SAND = 0xead1a0, SAND2 = 0xd8b67a;
const corrY = (z) => clamp((-12 - z) * 0.1, 0, 3); // corridor floor height
function quad(k, m, a, b, c, d, o = {}) { // a,b,c,d counter-clockwise seen from the front
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z], 3)); g.computeVertexNormals();
  k.add(m, g, o);
}
const symbolMat = (key, glow) => mat('int:sym:' + key, () => new THREE.MeshStandardMaterial({ roughness: 0.7, emissive: glow ? 0xffb040 : 0x000000, emissiveIntensity: glow ? 0 : 0, emissiveMap: null, map: ctex('int:symTex', 1024, 256, (c) => {
  PLATE_IDS.forEach((id, i) => { const x = i * 256 + 128, y = 128; c.fillStyle = '#c9a46a'; c.fillRect(i * 256, 0, 256, 256); c.fillStyle = '#e8cf9a'; c.beginPath(); c.arc(x, y, 118, 0, TAU); c.fill(); c.strokeStyle = '#8a6a3a'; c.lineWidth = 8; c.beginPath(); c.arc(x, y, 104, 0, TAU); c.stroke(); drawSymbol(c, id, x, y, 70); });
}, { repeat: false }) }));
function drawSymbol(c, id, x, y, s, col = '#b8642a') {
  c.save(); c.fillStyle = col; c.strokeStyle = col; c.lineWidth = s * 0.14; c.lineCap = 'round';
  if (id === 'sun') { c.beginPath(); c.arc(x, y, s * 0.45, 0, TAU); c.fill(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; c.beginPath(); c.moveTo(x + Math.cos(a) * s * 0.62, y + Math.sin(a) * s * 0.62); c.lineTo(x + Math.cos(a) * s * 0.95, y + Math.sin(a) * s * 0.95); c.stroke(); } }
  else if (id === 'moon') { c.beginPath(); c.arc(x, y, s * 0.8, 0, TAU); c.fill(); c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(x + s * 0.4, y - s * 0.2, s * 0.7, 0, TAU); c.fill(); c.globalCompositeOperation = 'source-over'; }
  else if (id === 'star') { c.beginPath(); for (let i = 0; i <= 10; i++) { const a = i / 10 * TAU - PI / 2; const r = i % 2 ? s * 0.38 : s * 0.9; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.fill(); }
  else if (id === 'wave') { for (let j = -1; j <= 1; j++) { c.beginPath(); for (let i = 0; i <= 20; i++) { const t = i / 20; c.lineTo(x - s * 0.85 + t * s * 1.7, y + j * s * 0.45 + Math.sin(t * TAU * 1.5) * s * 0.15); } c.stroke(); } }
  c.restore();
}
const statueMuralMat = () => mat('int:mural1', () => new THREE.MeshStandardMaterial({ roughness: 0.95, map: ctex('int:mural1Tex', 512, 320, (c, w, h) => {
  c.fillStyle = '#d9b47a'; c.fillRect(0, 0, w, h); const r = rng(5); for (let i = 0; i < 300; i++) { c.fillStyle = `rgba(120,80,40,${r() * 0.12})`; c.fillRect(r() * w, r() * h, 3, 3); }
  c.strokeStyle = '#8a5a2a'; c.lineWidth = 8; c.strokeRect(10, 10, w - 20, h - 20);
  // three sun-headed figures, each looking a direction: → , ↓(at you) , ←
  const dirs = [1, 0, -1]; dirs.forEach((dx, i) => {
    const x = 100 + i * 156, y = 150;
    c.fillStyle = '#c0662a'; c.fillRect(x - 26, y + 40, 52, 80); c.fillStyle = '#f2b84a'; for (let k2 = 0; k2 < 10; k2++) { const a = k2 / 10 * TAU; c.beginPath(); c.moveTo(x + Math.cos(a) * 44, y + Math.sin(a) * 44); c.lineTo(x + Math.cos(a + 0.2) * 64, y + Math.sin(a + 0.2) * 64); c.lineTo(x + Math.cos(a + 0.4) * 44, y + Math.sin(a + 0.4) * 44); c.fill(); }
    c.beginPath(); c.arc(x, y, 46, 0, TAU); c.fill(); c.fillStyle = '#fff'; for (const s2 of [-1, 1]) { c.beginPath(); c.arc(x + s2 * 16, y - 6, 11, 0, TAU); c.fill(); } c.fillStyle = '#3a2010'; for (const s2 of [-1, 1]) { c.beginPath(); c.arc(x + s2 * 16 + dx * 6, y - 6 + (dx === 0 ? 5 : 0), 6, 0, TAU); c.fill(); }
    c.strokeStyle = '#3a2010'; c.lineWidth = 4; c.beginPath(); c.arc(x + dx * 4, y + 14, 14, 0.2, PI - 0.2); c.stroke();
    c.fillStyle = '#7a3a1a'; c.beginPath(); if (dx) { c.moveTo(x + dx * 50, y + 130); c.lineTo(x + dx * 10, y + 120); c.lineTo(x + dx * 10, y + 140); } else { c.moveTo(x, y + 150); c.lineTo(x - 12, y + 128); c.lineTo(x + 12, y + 128); } c.fill();
  });
  faText(c, 'خورشیدها به هم لبخند می‌زنند و خورشید میانی به تو', w / 2, 34, 22, '#5a3010');
}, { repeat: false }) }));
const orderMuralMat = () => mat('int:mural2', () => new THREE.MeshStandardMaterial({ roughness: 0.95, map: ctex('int:mural2Tex', 640, 256, (c, w, h) => {
  c.fillStyle = '#d9b47a'; c.fillRect(0, 0, w, h); const r = rng(6); for (let i = 0; i < 300; i++) { c.fillStyle = `rgba(120,80,40,${r() * 0.12})`; c.fillRect(r() * w, r() * h, 3, 3); }
  c.strokeStyle = '#8a5a2a'; c.lineWidth = 8; c.strokeRect(10, 10, w - 20, h - 20);
  // read right-to-left (Persian): first symbol on the right
  TEMPLE_SOLUTION.plates.forEach((id, i) => { const x = w - 90 - i * 150, y = 130; c.fillStyle = '#e8cf9a'; c.beginPath(); c.arc(x, y, 56, 0, TAU); c.fill(); drawSymbol(c, id, x, y, 42, '#8a3a1a'); faText(c, fa(i + 1), x, y + 88, 34, '#5a3010', 900);
    if (i < 3) { c.fillStyle = '#8a3a1a'; c.beginPath(); c.moveTo(x - 72, y); c.lineTo(x - 92, y - 12); c.lineTo(x - 92, y + 12); c.fill(); } });
  faText(c, 'به ترتیب پا بگذار', w / 2, 34, 24, '#5a3010');
}, { repeat: false }) }));
function sunStatue(seed) {
  const k = new Kit(seed);
  k.add('stone', new THREE.CylinderGeometry(0.45, 0.6, 1.2, 10), { p: [0, 0.6, 0], color: SAND2, shade: (px, py) => 0.85 + 0.15 * (py + 0.6) });
  k.add('stone', new THREE.SphereGeometry(0.5, 10, 8), { p: [0, 1.25, 0], s: [1, 0.7, 0.85], color: SAND2 });
  for (const s of [-1, 1]) { k.beam('stone', V3(s * 0.45, 1.3, 0), V3(s * 0.55, 1.75, 0.35), 0.2, 0.2, { color: SAND2 }); k.sph('stone', 0.13, s * 0.55, 1.78, 0.4, { color: SAND2 }); }
  sunFace(k, 0, 2.05, 0.12, 0.52, { mat: 'stone', color: 0xf2c14e, ray: 0xe8a83a, rim: 0xc98a2a, dark: 0x5a3010 });
  k.box('stone', 0.6, 0.05, 0.05, 0, 0.9, 0.6, { color: 0xc98a2a }); // belt buckle hint of the front
  k.add('stone', new THREE.ConeGeometry(0.16, 0.35, 4), { p: [0, 0.5, 0.62], r: [PI / 2, 0, 0], s: [1, 1, 0.4], color: 0xc98a2a }); // little arrow on the robe = facing
  return k.finish().group;
}
function boulderModel(R) {
  const g = new THREE.Group(); const k = new Kit(77);
  k.add('rock', lumpGeo(R, 9, 2, 0.12), { color: 0xb8a48a, shade: (px, py, pz) => 0.8 + 0.25 * n3(px, py, pz) }); for (let i = 0; i < 9; i++) { const a = i * 2.4, b = i * 1.3; k.add('rock', lumpGeo(R * 0.18, i + 30, 0, 0.3), { p: [Math.cos(a) * Math.sin(b) * R, Math.cos(b) * R, Math.sin(a) * Math.sin(b) * R], color: 0x9a8a70 }); }
  for (let i = 0; i < 6; i++) { const a = i * 1.1; k.add('paint', new THREE.SphereGeometry(R * 0.2, 6, 4), { p: [Math.cos(a) * R * 0.75, Math.sin(a * 1.7) * R * 0.6, Math.sin(a) * R * 0.75], s: [1, 0.35, 1], color: 0x5f9a3a }); }
  const rock = k.finish().group; g.add(rock);
  const f = new Kit(78); const fz = R * 0.93;
  for (const s of [-1, 1]) { f.add('paint', new THREE.SphereGeometry(R * 0.26, 12, 10), { p: [s * R * 0.32, R * 0.3, fz - 0.05], s: [1, 1.15, 0.6], color: 0xffffff }); f.sph('paint', R * 0.11, s * R * 0.3 + s * 0.05, R * 0.26, fz + R * 0.12, { color: 0x151515 }); f.sph('paint', R * 0.035, s * R * 0.3 + s * 0.08, R * 0.32, fz + R * 0.2, { color: 0xffffff, ws: 5, hs: 4 });
    f.add('paint', new THREE.BoxGeometry(R * 0.4, R * 0.09, R * 0.12), { p: [s * R * 0.33, R * 0.62, fz - 0.1], r: [0, 0, -s * 0.35], color: 0x4a3a2a }); }
  f.add('dark', new THREE.SphereGeometry(R * 0.42, 14, 8, 0, TAU, PI / 2, PI / 2), { p: [0, -R * 0.12, fz - R * 0.18], s: [1.1, 0.75, 0.6], r: [-0.25, 0, 0] });
  f.add('paint', new THREE.BoxGeometry(R * 0.5, R * 0.14, R * 0.12), { p: [0, -R * 0.15, fz + R * 0.05], color: 0xffffff });
  f.add('paint', new THREE.SphereGeometry(R * 0.18, 10, 6), { p: [0, -R * 0.42, fz], s: [1.1, 0.5, 0.7], color: 0xff7a8a });
  const face = f.finish().group; g.add(face);
  g.userData.rock = rock; return g;
}
function buildTemple() {
  const k = new Kit(401); const r = k.r; const IMs = IM();
  const stoneOpt = { color: SAND, wallMat: 'stone', uv: 0.35, ceilMat: 'stone', ceilColor: 0xc8a878, floorMat: 'stone', floorColor: 0xdcc08a };
  // ---------------- Room A
  room(k, 18, 16, 7, { ...stoneOpt, front: [{ c: 0, w: 3.0, y1: 4.0, kind: 'door', frame: 0x8a6a3a }], back: [{ c: 0, w: 3.2, y1: 4.4, kind: 'open' }] });
  for (const [x, z] of [[-7.4, -5.6], [7.4, -5.6], [-7.4, 4.2], [7.4, 4.2]]) { k.add('stone', new THREE.CylinderGeometry(0.62, 0.7, 7, 12), { p: [x, 3.5, z], color: 0xf0dcb0, shade: (px, py, pz) => 0.85 + 0.15 * Math.abs(Math.cos(Math.atan2(pz, px) * 6)) }); k.box('stone', 1.7, 0.4, 1.7, x, 0.2, z, { color: SAND2 }); k.box('stone', 1.7, 0.45, 1.7, x, 6.75, z, { color: SAND2 }); k.colCyl(x, 0, z, 0.8, 7); vine(k, x + 0.3, 6.6, z + 0.6, 2.6 + r() * 1.5, 0, 0.3); }
  // sun relief over door A, carved band, braziers
  sunFace(k, 0, 5.7, -7.85, 0.85, { mat: 'stone', color: 0xf2c14e, ray: 0xe8a83a, dark: 0x6a3a10 });
  for (const s of [-1, 1]) { k.box('stone', 0.5, 4.6, 0.5, s * 1.85, 2.3, -7.75, { color: SAND2 }); k.add('stone', new THREE.ConeGeometry(0.35, 0.5, 4), { p: [s * 1.85, 4.85, -7.75], color: 0xc98a2a }); }
  k.box('stone', 4.2, 0.5, 0.6, 0, 4.65, -7.75, { color: SAND2 });
  for (const zz of [-7.85, 7.85]) for (let i = 0; i < 18; i++) k.box('stone', 0.5, 0.25, 0.1, -8.5 + i + 0.5, 6.4, zz * 0.999, { color: i % 2 ? 0xc98a2a : 0x6fa8a0 });
  for (const [x, z] of [[-7.8, 6.8], [7.8, 6.8], [-3, -7.0], [3, -7.0]]) { brazier(k, x, 0, z); k.colCyl(x, 0, z, 0.5, 1.6); }
  k.push(-5.2, 0, -7.93, 0); k.box('stone', 3.4, 2.3, 0.1, 0, 3.2, 0, { color: 0x8a6a3a }); k.add(statueMuralMat(), new THREE.PlaneGeometry(3.2, 2.0), { p: [0, 3.2, 0.06], uv: false }); k.pop();
  k.push(5.2, 0, -7.93, 0); sunFace(k, 0, 3.2, 0.1, 0.9, { mat: 'stone', color: 0xe8c890, ray: 0xd8b070, dark: 0x8a6a3a, cheek: 0xe8a080 }); k.pop();
  // statues on pedestals
  const statuePos = [[-5, -2], [0, -3.5], [5, -2]]; const statues = [];
  statuePos.forEach(([x, z], i) => {
    k.box('stone', 1.5, 0.6, 1.5, x, 0.3, z, { color: SAND2 }); k.box('stone', 1.7, 0.12, 1.7, x, 0.06, z, { color: 0xc09060 });
    for (let j = 0; j < 4; j++) { const a = j * PI / 2; k.add('paint', new THREE.ConeGeometry(0.1, 0.22, 3), { p: [x + Math.sin(a) * 0.62, 0.61, z + Math.cos(a) * 0.62], r: [PI / 2, a, 0], s: [1, 1, 0.2], color: j === 0 ? 0xc0662a : 0x8a6a3a }); }
    k.colCyl(x, 0, z, 0.85, 2.7);
    const g = sunStatue(410 + i); g.position.set(x, 0.6, z); k.group.add(g); statues.push({ g, k: 0, target: 0 });
  });
  // sand, moss, pots, rubble
  for (let i = 0; i < 14; i++) { const x = (r() - 0.5) * 16, z = (r() - 0.5) * 14; if (Math.abs(x) < 2 || Math.hypot(x - 5, z + 2) < 1.5 || Math.hypot(x + 5, z + 2) < 1.5 || Math.hypot(x, z + 3.5) < 1.5) continue; k.add('paint', new THREE.SphereGeometry(0.6 + r() * 0.6, 8, 5, 0, TAU, 0, PI / 2), { p: [x, 0, z], s: [1, 0.15, 1], color: r() < 0.5 ? 0x7aa84a : 0xe8d0a0 }); }
  for (const [x, z] of [[-8.2, -1.0], [8.2, 0.8], [-6.6, 6.9]]) { vase(k, x, 0, z, 0.9, 0.35, 0xc0662a, 0x6fa8a0); k.colCyl(x, 0, z, 0.38, 0.9); }
  k.add('stone', new THREE.CylinderGeometry(0.55, 0.6, 1.4, 10), { p: [6.6, 0.55, 6.2], r: [0, 0, PI / 2 - 0.1], color: 0xf0dcb0 }); k.colBox(6.6, 0.55, 6.2, 1.6, 1.1, 1.2);
  rug(k, 0, 3.2, 2.8, 5.0, 2);
  // stone door A (slides down into the floor)
  const doorA = (() => { const dk = new Kit(420); dk.box('stone', 3.3, 4.5, 0.5, 0, 2.25, 0, { color: 0xd8b67a }); for (const s of [-1, 1]) dk.box('stone', 0.15, 4.3, 0.55, s * 0.9, 2.25, 0, { color: 0xc09060 }); sunFace(dk, 0, 2.4, 0.3, 0.75, { mat: 'stone', color: 0xf2c14e, ray: 0xe8a83a, dark: 0x6a3a10 }); return dk.finish().group; })();
  doorA.position.set(0, 0, -8.0); k.group.add(doorA);
  const colDoorA = k.colBox(0, 2.25, -8.0, 3.3, 4.5, 0.6, { id: 'doorA' });
  // ---------------- Corridor B
  const ZA = -8.5, Z0 = -12, Z1 = -42, CW = 2.2;
  const alcoves = [{ z: -20, side: -1 }, { z: -30, side: 1 }, { z: -37, side: -1 }]; const AW = 2.6, AD = 1.8, AH = 3.2;
  for (const side of [-1, 1]) {
    const yaw = side < 0 ? PI / 2 : -PI / 2; const U = (z) => (side < 0 ? -z : z);
    const sh = new THREE.Shape(); const pts = [[ZA, -0.3], [Z1 - 0.5, -0.3], [Z1 - 0.5, corrY(Z1) + 5.1], [Z1, corrY(Z1) + 5.1], [Z0, corrY(Z0) + 5.1], [ZA, 5.1]];
    pts.forEach(([z, y], i) => (i ? sh.lineTo(U(z), y) : sh.moveTo(U(z), y)));
    const mine = alcoves.filter((a) => a.side === side);
    for (const a of mine) { const hp = new THREE.Path(); const y0 = corrY(a.z) - 0.2, y1 = corrY(a.z) + AH; hp.moveTo(U(a.z - AW / 2), y0); hp.lineTo(U(a.z + AW / 2), y0); hp.lineTo(U(a.z + AW / 2), y1); hp.lineTo(U(a.z - AW / 2), y1); hp.closePath(); sh.holes.push(hp); }
    k.push(side * CW, 0, 0, yaw); k.add('stone', new THREE.ShapeGeometry(sh), { color: SAND, uv: 0.35, shade: (px, py) => 0.85 + 0.15 * clamp((py - corrY(side < 0 ? -px : px)) / 1.5, 0, 1) }); k.pop();
    // colliders between alcove gaps
    const cuts = mine.map((a) => [a.z + AW / 2, a.z - AW / 2]).sort((p, q) => q[0] - p[0]); let zs = ZA;
    for (const [za, zb] of [...cuts, [Z1 - 0.5, Z1 - 0.5]]) { if (zs - za > 0.05) k.colBox(side * (CW + 0.25), 4, (zs + za) / 2, 0.5, 9.5, zs - za); zs = zb; }
    for (const a of mine) {
      const ya = corrY(a.z); k.push(side * CW, 0, a.z, yaw);
      k.add('stone', new THREE.PlaneGeometry(AW, AH + 0.4), { p: [0, ya + AH / 2 - 0.2, -AD], color: 0xd8b67a, uv: 0.35 });
      for (const s of [-1, 1]) k.add('stone', new THREE.PlaneGeometry(AD, AH + 0.4), { p: [s * AW / 2, ya + AH / 2 - 0.2, -AD / 2], r: [0, -s * PI / 2, 0], color: 0xd8b67a, uv: 0.35 });
      k.add('stone', new THREE.PlaneGeometry(AW, AD), { p: [0, ya + AH, -AD / 2], r: [PI / 2, 0, 0], color: 0xb89a68, uv: 0.35 });
      k.box('stone', AW, 0.3, AD + 0.2, 0, ya - 0.15, -AD / 2 + 0.1, { color: 0xdcc08a }); k.colBox(0, ya - 0.25, -AD / 2, AW, 0.5, AD + 0.4, { walk: true });
      k.colBox(0, ya + 2, -AD - 0.25, AW + 1, 5, 0.5); for (const s of [-1, 1]) k.colBox(s * (AW / 2 + 0.25), ya + 2, -AD / 2, 0.5, 5, AD + 0.2);
      sunFace(k, 0, ya + AH - 0.6, -AD + 0.05, 0.3, { mat: 'stone', color: 0xf2c14e, dark: 0x6a3a10 });
      k.add('paint', new THREE.SphereGeometry(0.5, 8, 4, 0, TAU, 0, PI / 2), { p: [0.6, ya, -AD + 0.4], s: [1, 0.2, 0.8], color: 0x7aa84a });
      k.pop();
    }
  }
  // floor: flat part + ramp (visual) and 1 m step colliders (rise 0.1)
  quad(k, 'stone', V3(-CW, 0, ZA), V3(CW, 0, ZA), V3(CW, 0, Z0), V3(-CW, 0, Z0), { color: 0xdcc08a, uv: 0.35 });
  quad(k, 'stone', V3(-CW, 0, Z0), V3(CW, 0, Z0), V3(CW, 3, Z1), V3(-CW, 3, Z1), { color: 0xdcc08a, uv: 0.35 });
  k.colBox(0, -0.25, (ZA + Z0) / 2, CW * 2 + 0.4, 0.5, ZA - Z0 + 0.2, { walk: true });
  for (let i = 0; i < 30; i++) { const top = 0.1 * (i + 0.5); k.colBox(0, (top - 0.6) / 2, Z0 - i - 0.5, CW * 2 + 0.4, top + 0.6, 1.0, { walk: true }); }
  for (let i = 0; i < 30; i += 1) k.box('stone', CW * 2, 0.04, 0.08, 0, 0.1 * (i + 1) + 0.0, Z0 - i - 1, { color: 0xb89a68 }); // groove lines
  // ceiling (sloped) + hatch
  quad(k, 'stone', V3(-CW, 5, ZA), V3(-CW, 5, Z0), V3(CW, 5, Z0), V3(CW, 5, ZA), { color: 0xb89a68, uv: 0.35 });
  quad(k, 'stone', V3(-CW, 5, Z0), V3(-CW, 8, Z1), V3(CW, 8, Z1), V3(CW, 5, Z0), { color: 0xb89a68, uv: 0.35 });
  const HZ = -39.5; k.add('black', new THREE.PlaneGeometry(3.8, 3.8), { p: [0, corrY(HZ) + 4.97, HZ], r: [PI / 2 - Math.atan(0.1), 0, 0] });
  // slippery band (wet, glossy tiles + puddles) and the trigger tile
  const SL0 = -12.6, SL1 = -17.0;
  for (let i = 0; i < 8; i++) { const z = SL0 - (i + 0.5) * (SL0 - SL1) / 8 * -1; void z; }
  quad(k, IMs.shiny, V3(-CW, corrY(SL0) + 0.02, SL0), V3(CW, corrY(SL0) + 0.02, SL0), V3(CW, corrY(SL1) + 0.02, SL1), V3(-CW, corrY(SL1) + 0.02, SL1), { color: 0x7ab8c8 });
  for (let i = 0; i < 6; i++) { const z = SL0 - 0.5 - r() * 3.5, x = (r() - 0.5) * 3; k.add(IMs.shiny, new THREE.CircleGeometry(0.3 + r() * 0.4, 12), { p: [x, corrY(z) + 0.035, z], r: [-PI / 2 + Math.atan(0.1), 0, 0], s: [1.4, 1, 1], color: 0xb8e8f8 }); }
  for (let i = 0; i < 5; i++) k.add('fall', new THREE.PlaneGeometry(0.3, 4.2), { p: [(i - 2) * 0.9, corrY(-14) + 2.6, -14 - (i % 2) * 1.2 + 0.4], r: [0, 0, 0] }); // drips
  const TZ = -26; quad(k, 'stone', V3(-CW, corrY(TZ + 0.8) + 0.03, TZ + 0.8), V3(CW, corrY(TZ + 0.8) + 0.03, TZ + 0.8), V3(CW, corrY(TZ - 0.8) + 0.03, TZ - 0.8), V3(-CW, corrY(TZ - 0.8) + 0.03, TZ - 0.8), { color: 0xc89a6a, uv: 0.5 });
  // torches along the corridor
  for (const [z, side] of [[-15, 1], [-24, -1], [-24, 1], [-34, -1], [-34, 1], [-41, -1], [-41, 1], [-10, -1], [-10, 1]]) torchGeo(k, side * (CW - 0.02), corrY(z) + 2.4, z, side < 0 ? PI / 2 : -PI / 2);
  // trapdoor pit at the bottom (z -9.2 .. -11.8): leaves swing open when the boulder arrives (the walk collider stays)
  const TD0 = -9.2, TD1 = -11.8, TDL = TD0 - TD1;
  k.add('black', new THREE.PlaneGeometry(CW * 2, TDL), { p: [0, -0.6, (TD0 + TD1) / 2], r: [-PI / 2, 0, 0] });
  for (const z of [TD0, TD1]) k.box('metal', CW * 2, 0.05, 0.12, 0, 0.02, z, { color: 0x6a5a40 });
  const leaves = [-1, 1].map((s) => { const lk = new Kit(430 + s); lk.add('planks', new THREE.BoxGeometry(CW, 0.1, TDL - 0.1), { p: [-s * CW / 2, -0.05, 0], color: 0x9a6a3a, uv: 0.6 }); for (const z of [-0.8, 0.8]) lk.box('metal', CW - 0.2, 0.02, 0.12, -s * CW / 2, 0.005, z, { color: 0x4a4a4a }); sunFace(lk, -s * CW / 2, 0.01, 0, 0.35, { mat: 'paint', color: 0xf2c14e, dark: 0x6a3a10, ry: 0 }); const g = lk.finish().group; g.children.forEach((m) => { if (m.geometry) { /* lay the sun flat */ } }); g.position.set(s * CW, 0, (TD0 + TD1) / 2); k.group.add(g); return g; });
  // the boulder (separate group, hidden until startBoulder)
  const BR = 1.75; const boulder = boulderModel(BR); boulder.visible = false; k.group.add(boulder);
  const B = { state: 'idle', t: 0, z: HZ, y: 0, v: 0, pos: new THREE.Vector3(0, 0, HZ), trap: 0 };
  // ---------------- Room C
  room(k, 16, 14, 6.5, { ...stoneOpt, cz: -49, y0: 3, front: [{ c: 0, w: 4.4, y1: 5.0, kind: 'open' }], back: [{ c: 0, w: 2.6, y1: 3.6, kind: 'open' }] });
  const plates = []; const plateMeshes = {};
  PLATE_IDS.forEach((id, i) => {
    const x = -4.5 + i * 3, z = -49; k.add('stone', new THREE.CylinderGeometry(0.85, 0.9, 0.06, 20), { p: [x, 3.03, z], color: 0x8a6a3a });
    const m = symbolMat('plate' + i, true).clone(); m.emissive = new THREE.Color(0xffa030); m.emissiveIntensity = 0; m.emissiveMap = m.map;
    const g = new THREE.CylinderGeometry(0.7, 0.72, 0.12, 24); const uv = g.attributes.uv; const pos = g.attributes.position;
    for (let j = 0; j < uv.count; j++) { const u = (pos.getX(j) / 0.72) * 0.5 + 0.5, v = (-pos.getZ(j) / 0.72) * 0.5 + 0.5; uv.setXY(j, (i + clamp(u, 0, 1)) / 4, clamp(v, 0, 1)); }
    const mesh = new THREE.Mesh(g, m); mesh.position.set(x, 3.09, z); mesh.receiveShadow = true; k.group.add(mesh);
    plates.push({ id, x, y: 3, z, r: 0.75 }); plateMeshes[id] = { mesh, down: false, t: 0, mat: m };
  });
  k.push(-7.93, 0, -49, PI / 2); k.box('stone', 4.4, 1.9, 0.1, 0, 3 + 2.6, 0, { color: 0x8a6a3a }); k.add(orderMuralMat(), new THREE.PlaneGeometry(4.2, 1.7), { p: [0, 3 + 2.6, 0.06], uv: false }); k.pop();
  k.push(7.93, 0, -49, -PI / 2); sunFace(k, 0, 3 + 3.0, 0.1, 1.0, { mat: 'stone', color: 0xe8c890, ray: 0xd8b070, dark: 0x8a6a3a, cheek: 0xe8a080 }); k.pop();
  for (const [x, z] of [[-6.6, -43.6], [6.6, -43.6], [-6.6, -54.6], [6.6, -54.6]]) { brazier(k, x, 3, z); k.colCyl(x, 3, z, 0.5, 1.6); }
  for (const [x, z] of [[-7.5, -52], [7.5, -46]]) { vine(k, x, 9.4, z, 3.5, x < 0 ? PI / 2 : -PI / 2, 0.4); }
  for (const s of [-1, 1]) { k.box('stone', 0.5, 4.2, 0.5, s * 1.65, 3 + 2.1, -55.75, { color: SAND2 }); } k.box('stone', 3.8, 0.5, 0.6, 0, 3 + 4.0, -55.75, { color: SAND2 });
  // torch holder (lever) right of the secret door
  const torchG = (() => { const tk = new Kit(440); tk.add('wood', new THREE.CylinderGeometry(0.07, 0.05, 0.8, 7), { p: [0, 0.3, 0], color: 0x6b4226 }); tk.add('metal', new THREE.CylinderGeometry(0.11, 0.08, 0.2, 8), { p: [0, 0.65, 0], color: 0x3a3028 }); return tk.finish().group; })();
  const torchFlame = (() => { const fk = new Kit(441); flameGeo(fk, 0, 0.7, 0, 0.35); return fk.finish().group; })(); torchFlame.visible = false; torchG.add(torchFlame);
  k.push(2.6, 0, -55.95, 0); k.box('metal', 0.3, 0.4, 0.2, 0, 3 + 1.6, 0.1, { color: 0x3a3028 }); k.add('gold', new THREE.TorusGeometry(0.13, 0.03, 5, 10), { p: [0, 3 + 1.85, 0.25], r: [PI / 2, 0, 0] }); k.pop();
  const torchPivot = new THREE.Group(); torchPivot.position.set(2.6, 3 + 1.75, -55.7); torchPivot.add(torchG); k.group.add(torchPivot);
  // secret door (slides sideways into the wall)
  const doorS = (() => { const dk = new Kit(450); dk.box('stone', 2.7, 3.7, 0.5, 0, 1.85, 0, { color: SAND, uv: 0.35 }); sunFace(dk, 0, 2.2, 0.26, 0.4, { mat: 'stone', color: 0xe0c08a, ray: 0xd8b070, dark: 0x9a7a4a, cheek: 0xe0b080 }); return dk.finish().group; })();
  doorS.position.set(0, 3, -56); k.group.add(doorS); const colDoorS = k.colBox(0, 3 + 1.85, -56, 2.7, 3.7, 0.6, { id: 'doorSecret' });
  // ---------------- Room D (treasure)
  room(k, 12, 12, 6.5, { ...stoneOpt, cz: -62, y0: 3, floorColor: 0xe8c890, front: [{ c: 0, w: 2.6, y1: 3.6, kind: 'open' }], back: [{ c: 0, w: 3.4, y1: 4.2, kind: 'open' }] });
  const AZ = -61.2;
  k.box('stone', 3.2, 0.3, 2.0, 0, 3.15, AZ, { color: SAND2 }); k.box('stone', 2.6, 1.0, 1.4, 0, 3.8, AZ, { color: 0xf0dcb0 }); k.box('gold', 2.8, 0.12, 1.6, 0, 4.36, AZ);
  for (let i = 0; i < 3; i++) { k.add(IMs.socket, new THREE.CylinderGeometry(0.2, 0.16, 0.05, 12), { p: [-0.8 + i * 0.8, 4.43, AZ] }); k.add('gold', new THREE.TorusGeometry(0.21, 0.04, 6, 14), { p: [-0.8 + i * 0.8, 4.44, AZ], r: [PI / 2, 0, 0] }); }
  sunFace(k, 0, 3.8, AZ + 0.72, 0.38, { mat: 'gold' }); k.colBox(0, 3.6, AZ, 3.2, 1.3, 2.0);
  const gemCols = [0xff3050, 0x30e070, 0x3080ff]; const gems = gemCols.map((c, i) => { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), IM().gem(c)); m.scale.set(1, 1.4, 1); m.position.set(-0.8 + i * 0.8, 4.68, AZ); m.visible = false; k.group.add(m); return m; });
  k.box('stone', 2.4, 0.2, 1.4, -3.8, 3.1, -61, { color: SAND2 }); // chest dais (low, walkable lip)
  for (const [x, z] of [[-5.0, -57.0], [5.0, -57.0], [-5.0, -67.0], [5.0, -67.0]]) { brazier(k, x, 3, z); k.colCyl(x, 3, z, 0.5, 1.6); }
  for (const s of [-1, 1]) { k.add('stone', new THREE.CylinderGeometry(0.5, 0.55, 6.5, 12), { p: [s * 2.4, 3 + 3.25, -67.5], color: 0xf0dcb0 }); k.colCyl(s * 2.4, 3, -67.5, 0.6, 6.5); }
  sunFace(k, 0, 3 + 5.4, -67.9, 0.7, { mat: 'gold' });
  // vault door (rises into the ceiling) and the glittering gold behind it
  const doorV = (() => { const dk = new Kit(460); dk.box('metal', 3.5, 4.3, 0.45, 0, 2.15, 0, { color: 0xc9a14a }); dk.add('gold', new THREE.TorusGeometry(1.2, 0.12, 8, 28), { p: [0, 2.15, 0.25] }); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; dk.sph('gold', 0.1, Math.cos(a) * 1.55, 2.15 + Math.sin(a) * 1.55, 0.25, { ws: 6, hs: 5 }); } sunFace(dk, 0, 2.15, 0.25, 0.6, { mat: 'gold' }); return dk.finish().group; })();
  doorV.position.set(0, 3, -68.3); k.group.add(doorV); const colDoorV = k.colBox(0, 3 + 2.15, -68.3, 3.5, 4.3, 0.6, { id: 'doorVault' });
  // vault room (x∈[-3.5,3.5], z∈[-68.5,-73])
  room(k, 7, 4.5, 4.8, { ...stoneOpt, cz: -70.75, y0: 3, color: 0xf2d27a, front: [{ c: 0, w: 3.4, y1: 4.2, kind: 'open' }], floorColor: 0xe8c070 });
  const vr = rng(9);
  for (let i = 0; i < 7; i++) { const x = -2.6 + i * 0.87, z = -72.2 + vr() * 0.6, s = 0.7 + vr() * 0.6; k.add('gold', new THREE.SphereGeometry(s, 10, 6, 0, TAU, 0, PI / 2), { p: [x, 3, z], s: [1.2, 0.8, 1] }); coins(k, x, 3 + s * 0.6, z + s * 0.3, 10, s); }
  k.colBox(0, 3.6, -72.2, 7, 1.2, 1.6);
  for (const [x, z] of [[-2.6, -69.8], [2.6, -69.6]]) { k.add('gold', new THREE.SphereGeometry(0.55, 10, 6, 0, TAU, 0, PI / 2), { p: [x, 3, z], s: [1, 0.7, 1] }); k.colCyl(x, 3, z, 0.55, 0.4); }
  for (let i = 0; i < 4; i++) { const x = -1.8 + i * 1.2; k.add('gold', new THREE.LatheGeometry([[0.001, 0], [0.12, 0], [0.04, 0.05], [0.03, 0.22], [0.13, 0.32], [0.15, 0.45], [0.001, 0.42]].map(([a, b]) => new THREE.Vector2(a, b)), 10), { p: [x, 3 + 1.2, -71.4 + (i % 2) * 0.3] }); }
  k.add('gold', new THREE.CylinderGeometry(0.32, 0.28, 0.3, 10, 1, true), { p: [0.4, 3 + 1.55, -72.0] }); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; k.add('gold', new THREE.ConeGeometry(0.06, 0.18, 4), { p: [0.4 + Math.cos(a) * 0.3, 3 + 1.78, -72.0 + Math.sin(a) * 0.3] }); k.sph('gloss', 0.045, 0.4 + Math.cos(a) * 0.31, 3 + 1.55, -72.0 + Math.sin(a) * 0.31, { color: gemCols[i % 3], ws: 5, hs: 4 }); }
  for (let i = 0; i < 14; i++) k.add(IM().gem(gemCols[i % 3]), new THREE.OctahedronGeometry(0.08 + vr() * 0.06, 0), { p: [-3 + vr() * 6, 3 + 0.9 + vr() * 0.8, -72.4 + vr() * 1.2], r: [vr(), vr(), vr()] });
  // sparkles (one small additive mesh, twinkles in update)
  const sparkMat = new THREE.MeshBasicMaterial({ map: ctex('int:spark', 64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,230,1)'); g.addColorStop(0.2, 'rgba(255,230,140,0.8)'); g.addColorStop(1, 'rgba(255,200,80,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); c.fillStyle = 'rgba(255,255,240,0.9)'; c.fillRect(30, 0, 4, 64); c.fillRect(0, 30, 64, 4); }, { repeat: false }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe8a0 });
  const sparkG = new THREE.BufferGeometry(); { const pos = [], uvs = []; for (let i = 0; i < 26; i++) { const x = -3 + vr() * 6, y = 3 + 0.6 + vr() * 1.6, z = -73 + vr() * 3.2, s = 0.12 + vr() * 0.12; pos.push(x - s, y - s, z, x + s, y - s, z, x + s, y + s, z, x - s, y - s, z, x + s, y + s, z, x - s, y + s, z); uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1); } sparkG.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sparkG.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); }
  const sparks = new THREE.Mesh(sparkG, sparkMat); sparks.visible = false; sparks.renderOrder = 5; k.group.add(sparks);
  // ---------------- lights (4)
  const L = [pointLight(0xffa050, 14, 20, 0, 3.5, 1), pointLight(0xff9a40, 9, 16, 0, corrY(-27) + 3.5, -27), pointLight(0xffb060, 12, 18, 0, 3 + 3.5, -49), pointLight(0xffd070, 10, 16, 0, 3 + 3.5, -63)];
  // ---------------- puzzle state
  const doors = { a: { g: doorA, col: colDoorA, t: 0, open: false, apply: (t) => { doorA.position.y = -4.6 * t; } },
    secret: { g: doorS, col: colDoorS, t: 0, open: false, apply: (t) => { doorS.position.x = -2.85 * t; torchG.rotation.x = 0.9 * Math.min(1, t * 3); } },
    vault: { g: doorV, col: colDoorV, t: 0, open: false, apply: (t) => { doorV.position.y = 3 + 4.4 * t; sparks.visible = t > 0.05; } } };
  const res = finishInterior(k, 'temple', {
    spawn: { x: 0, y: 0, z: 5.8, rot: PI }, exit: { x: 0, y: 0, z: 7.4, r: 1.3, label: 'خروج از معبد' }, lights: L,
    spots: { chest: { x: -3.8, y: 3.2, z: -61, rot: PI / 2 }, roomA: { x: 0, y: 0, z: 2, rot: PI }, roomC: { x: 0, y: 3, z: -44, rot: PI }, roomD: { x: 0, y: 3, z: -58, rot: PI }, vault: { x: 0, y: 3, z: -70, rot: PI }, altar: { x: 0, y: 3, z: -59.6, rot: PI }, boulderStart: { x: 0, y: corrY(HZ), z: HZ, rot: 0 },
      alcoves: alcoves.map((a) => ({ x: a.side * (CW + AD / 2), y: corrY(a.z), z: a.z, rot: -a.side * PI / 2 })) },
    ambient: { sky: 0xffd8a8, ground: 0x4a3020, intensity: 0.7 }, background: 0x140d08, fog: { color: 0x1a120a, near: 22, far: 75 },
    interactables: [
      ...statuePos.map(([x, z], i) => ({ id: 'statue' + i, x, y: 0, z: z + 1.3, r: 1.5, label: 'چرخاندن مجسمه‌ی خورشید', kind: 'rotate' })),
      { id: 'torch', x: 2.6, y: 3, z: -55.0, r: 1.4, label: 'کشیدن مشعل', kind: 'use' },
      { id: 'altar', x: 0, y: 3, z: AZ + 1.6, r: 1.6, label: 'گذاشتن جواهر', kind: 'use' },
    ],
    extra: {
      zones: [{ type: 'slippery', x: 0, y: corrY((SL0 + SL1) / 2), z: (SL0 + SL1) / 2, w: CW * 2, d: SL0 - SL1, rot: 0 }, { type: 'boulderTrigger', x: 0, y: corrY(TZ), z: TZ, w: CW * 2, d: 1.6, rot: 0 }],
      plates, puzzle: TEMPLE_SOLUTION, onColliderToggle: null, onBoulderEvent: null, floorHeightAt: (x, z) => (z > -42 && z < -8 && Math.abs(x) < CW + AD ? corrY(z) : z <= -42 ? 3 : 0),
    },
    update(dt, ctx) {
      tt += dt;
      L.forEach((l, i) => flicker(l, tt + i * 1.7, 0.18));
      for (const st of statues) { const cur = st.g.rotation.y; st.g.rotation.y = cur + clamp(st.target - cur, -dt * 2.2, dt * 2.2); }
      for (const d of Object.values(doors)) { const goal = d.open ? 1 : 0; if (d.t !== goal) { d.t = clamp(d.t + Math.sign(goal - d.t) * dt / 2.2, 0, 1); d.apply(smoothstep(0, 1, d.t)); setCol(d.col, d.t <= 0.9); } }
      for (const pm of Object.values(plateMeshes)) { const goal = pm.down ? 1 : 0; pm.t = clamp(pm.t + Math.sign(goal - pm.t) * dt * 6, 0, 1); pm.mesh.position.y = 3.09 - 0.07 * pm.t; pm.mat.emissiveIntensity = 0.9 * pm.t; }
      gems.forEach((g, i) => { if (g.visible) { g.rotation.y += dt * 1.2; g.position.y = 4.68 + Math.sin(tt * 2 + i) * 0.04; } });
      if (sparks.visible) { sparkMat.opacity = 0.6 + 0.4 * Math.sin(tt * 5.3) * Math.sin(tt * 3.1); }
      if (torchFlame.visible) torchFlame.scale.y = 1 + 0.15 * Math.sin(tt * 17);
      stepBoulder(dt);
    },
  });
  let tt = 0;
  function setCol(c, enabled) { const was = !c.disabled; if (was === enabled) return; c.disabled = !enabled; if (res.onColliderToggle) res.onColliderToggle(c.id, enabled); }
  const emit = (e) => { if (res.onBoulderEvent) res.onBoulderEvent(e, B.pos.clone()); };
  function stepBoulder(dt) {
    // trapdoor leaves
    const trapGoal = B.state === 'falling' ? 1 : 0; B.trap = clamp(B.trap + Math.sign(trapGoal - B.trap) * dt * 4, 0, 1); leaves[0].rotation.z = -B.trap * 1.35; leaves[1].rotation.z = B.trap * 1.35;
    if (B.state === 'idle') return;
    B.t += dt; const rock = boulder.userData.rock;
    if (B.state === 'drop') { const top = corrY(HZ) + 5 + BR + 0.3, bottom = corrY(HZ) + BR; B.y = Math.max(bottom, top - 0.5 * 18 * B.t * B.t); if (B.y === bottom) { B.state = 'roll'; B.v = 1.5; emit('land'); } }
    else if (B.state === 'roll') {
      B.v = Math.min(7.5, B.v + dt * 3.2); const dz = B.v * dt; B.z += dz; rock.rotation.x += dz / BR; B.y = corrY(B.z) + BR;
      boulder.rotation.z = Math.sin(B.t * 9) * 0.04; if (B.z >= -10.5) { B.state = 'falling'; B.t = 0; emit('fall'); }
    } else if (B.state === 'falling') { B.z = Math.min(-10.5 + B.t * 1.2, -10.2); B.y = BR - 0.5 * 14 * B.t * B.t; rock.rotation.x += dt * 2; if (B.y < -BR - 1) { B.state = 'idle'; boulder.visible = false; emit('gone'); } }
    B.pos.set(0, B.y, B.z); boulder.position.copy(B.pos);
  }
  Object.assign(res, {
    setStatueRot(i, kk, instant = false) { const st = statues[i]; if (!st) return; kk = ((kk % 4) + 4) % 4; const cur = st.k; let delta = kk - cur; if (delta < 0) delta += 4; st.k = kk; st.target += delta * PI / 2; if (instant) st.g.rotation.y = st.target; },
    getStatueRot(i) { return statues[i] ? statues[i].k : 0; },
    statuesSolved() { return statues.every((st, i) => st.k === TEMPLE_SOLUTION.statues[i]); },
    openDoor(name, instant = false) { const d = doors[name]; if (!d) return; d.open = true; if (instant) { d.t = 1; d.apply(1); setCol(d.col, false); } },
    closeDoor(name, instant = false) { const d = doors[name]; if (!d) return; d.open = false; if (instant) { d.t = 0; d.apply(0); setCol(d.col, true); } },
    isDoorOpen(name) { return !!(doors[name] && doors[name].open); },
    startBoulder() { if (B.state !== 'idle') return false; B.state = 'drop'; B.t = 0; B.z = HZ; B.v = 0; boulder.visible = true; boulder.userData.rock.rotation.set(0, 0, 0); stepBoulder(0); emit('start'); return true; },
    resetBoulder() { B.state = 'idle'; boulder.visible = false; B.pos.set(0, -10, HZ); },
    boulderState() { return { active: B.state !== 'idle', state: B.state, pos: B.pos, radius: BR }; },
    pressPlate(id, down = true) { const pm = plateMeshes[id]; if (pm) pm.down = !!down; },
    resetPlates() { for (const pm of Object.values(plateMeshes)) pm.down = false; },
    setGem(i, on = true) { if (gems[i]) gems[i].visible = !!on; },
    setTorchLit(on = true) { torchFlame.visible = !!on; },
  });
  B.pos.set(0, -10, HZ);
  return res;
}

// ================================================================ registry
const BUILDERS = { tavern: () => buildTavern(), captain: () => buildCaptain(), museum: () => buildMuseum(), temple: () => buildTemple(),
  cave_skull: () => buildCave('skull'), cave_rock: () => buildCave('rock'), cave_waterfall: () => buildCave('waterfall'), cave_crystal: () => buildCave('crystal') };
for (const R of Object.values(REGION_TYPES)) Object.assign(BUILDERS, R.interiors || {}); // add-on regions
export const INTERIOR_IDS = Object.keys(BUILDERS);
export function buildInterior(id) { const f = BUILDERS[id]; if (!f) throw new Error('unknown interior ' + id); return f(); }
