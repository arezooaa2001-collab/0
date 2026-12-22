import { THREE, G, PI, seeded } from './core.js';
import { M, flat, paint, nightEmissive } from './materials.js';
import { T, tex } from './textures.js';
import { worldUV } from './build.js';
import { enhance } from './surface.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// =============================================================================================
// Free building: the materials a player builds with and the pieces (blocks, walls, floors,
// stairs, windows, doors, roofs...) they come in. Pieces are made in their own space: centred on
// x/z, standing on y = 0, a staircase climbs towards +z. The main material's texture is mapped
// in metres, so walls of many pieces tile without seams.
// =============================================================================================

// ------------------------------------------------------------------ textures (made on first use)
const S = 256;
function cnv(n = S) { const c = document.createElement('canvas'); c.width = c.height = n; return c; }
function vnoise(period, seed) {
  const r = seeded(seed), g = new Float32Array(period * period);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const out = new Float32Array(S * S), cell = S / period, sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const gx = x / cell, gy = y / cell, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = sm(gx - x0), fy = sm(gy - y0);
    const a = g[(y0 % period) * period + (x0 % period)], b = g[(y0 % period) * period + ((x0 + 1) % period)];
    const c = g[((y0 + 1) % period) * period + (x0 % period)], d = g[((y0 + 1) % period) * period + ((x0 + 1) % period)];
    out[y * S + x] = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  }
  return out;
}
function fbm(period, oct, seed) {
  const out = new Float32Array(S * S); let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) { const n = vnoise(period << o, seed + o * 17); for (let i = 0; i < out.length; i++) out[i] += n[i] * amp; tot += amp; amp *= 0.5; }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function normalTex(H, str) {
  const c = cnv(), ctx = c.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = H[y * S + ((x + 1) % S)] - H[y * S + ((x + S - 1) % S)], dy = H[((y + 1) % S) * S + x] - H[((y + S - 1) % S) * S + x];
    let nx = -dx * str, ny = -dy * str, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * S + x) * 4; d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, false);
}
const cl = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
// fill a colour texture; fn(x, y, i, rgb) sets rgb
function colorTex(fn) {
  const c = cnv(), ctx = c.getContext('2d'), img = ctx.createImageData(S, S), d = img.data, rgb = [0, 0, 0];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x; fn(x, y, i, rgb); d[i * 4] = cl(rgb[0]); d[i * 4 + 1] = cl(rgb[1]); d[i * 4 + 2] = cl(rgb[2]); d[i * 4 + 3] = 255; }
  ctx.putImageData(img, 0, 0);
  return tex(c);
}

const BT = {};
let texMade = false;
function makeTextures() {
  if (texMade) return; texMade = true;
  const N = fbm(8, 4, 3), N2 = fbm(32, 2, 9), R = seeded(77), RN = new Float32Array(S * S);
  for (let i = 0; i < RN.length; i++) RN[i] = R();
  // ---- bricks: 4 per course, 16 courses per metre, half bond
  {
    const rows = 16, cols = 4, rh = S / rows, cw = S / cols, H = new Float32Array(S * S), tone = [], info = new Int32Array(S * S);
    const r = seeded(5); for (let i = 0; i < rows * cols; i++) tone.push(r());
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const row = Math.floor(y / rh), yy = y - row * rh, xs = (x + (row % 2 ? cw / 2 : 0)) % S, col = Math.floor(xs / cw), xx = xs - col * cw, i = y * S + x;
      const m = yy >= rh - 2 || xx >= cw - 2;
      if (m) { H[i] = 0; info[i] = -1; } else { const e = Math.min(yy, rh - 3 - yy, xx, cw - 3 - xx); H[i] = Math.min(1, (e + 1) / 2.5) * 0.75 + N2[i] * 0.25; info[i] = row * cols + col; }
    }
    BT.brickN = normalTex(H, 3.2);
    const brick = (base, var_, mortar) => colorTex((x, y, i, c) => {
      const k = info[i];
      if (k < 0) { const v = (N[i] - 0.5) * 26; c[0] = mortar[0] + v; c[1] = mortar[1] + v; c[2] = mortar[2] + v; return; }
      const t = tone[k] - 0.5, sp = RN[i] > 0.97 ? -28 : RN[i] < 0.02 ? 18 : 0, v = t * var_ + (N[i] - 0.5) * 34 + (N2[i] - 0.5) * 16 + sp;
      c[0] = base[0] + v; c[1] = base[1] + v * 0.8; c[2] = base[2] + v * 0.65;
    });
    BT.brickRed = brick([168, 74, 52], 46, [168, 160, 150]);
    BT.brickYel = brick([222, 182, 126], 34, [196, 188, 172]);
    BT.brickWhite = brick([232, 226, 214], 22, [176, 172, 166]);
    BT.brickDark = brick([98, 58, 44], 30, [120, 116, 110]);
  }
  // ---- cement blocks 0.4 x 0.2 (texture covers 0.8 m)
  {
    const rows = 4, cols = 2, rh = S / rows, cw = S / cols, H = new Float32Array(S * S);
    BT.block = colorTex((x, y, i, c) => {
      const row = Math.floor(y / rh), yy = y - row * rh, xs = (x + (row % 2 ? cw / 2 : 0)) % S, xx = xs % cw;
      const m = yy >= rh - 3 || xx >= cw - 3, pore = RN[i] > 0.9 ? -22 : 0;
      H[i] = m ? 0 : 0.7 + N2[i] * 0.3 + (pore ? -0.2 : 0);
      const v = m ? 150 + (N[i] - 0.5) * 20 : 178 + (N[i] - 0.5) * 30 + (N2[i] - 0.5) * 30 + pore;
      c[0] = v; c[1] = v; c[2] = v - 4;
    });
    BT.blockN = normalTex(H, 3);
  }
  // ---- rough stone (ashlar courses of uneven stones)
  {
    const H = new Float32Array(S * S), id = new Int32Array(S * S), r = seeded(21);
    let y0 = 0, k = 0; const rowsY = [];
    while (y0 < S) { const h = Math.min(S - y0, 36 + Math.floor(r() * 30)); rowsY.push([y0, h]); y0 += h; }
    const stones = [];
    for (const [ry, rh] of rowsY) { let x0 = Math.floor(r() * 40); const start = x0; while (x0 < start + S) { const w = 46 + Math.floor(r() * 60); stones.push({ ry, rh, x0, w, t: r(), hue: r() }); x0 += w; } }
    for (const s of stones) for (let y = s.ry; y < s.ry + s.rh; y++) for (let xx = 0; xx < s.w; xx++) {
      const x = (s.x0 + xx) % S, i = y * S + x, e = Math.min(y - s.ry, s.ry + s.rh - 1 - y, xx, s.w - 1 - xx);
      id[i] = e < 3 ? -1 : k; H[i] = e < 3 ? 0 : Math.min(1, e / 7) * 0.7 + N[i] * 0.3;
      s.k = k;
    }
    for (const s of stones) s.k = s.k;
    const st = stones;
    BT.stone = colorTex((x, y, i, c) => {
      const kk = id[i];
      if (kk < 0) { const v = 92 + (N[i] - 0.5) * 20; c[0] = v; c[1] = v - 2; c[2] = v - 6; return; }
      let s = null; for (const q of st) if (y >= q.ry && y < q.ry + q.rh && ((x - q.x0 + S) % S) < q.w) { s = q; break; }
      const t = s ? s.t - 0.5 : 0, h = s ? s.hue : 0.5, v = 168 + t * 50 + (N[i] - 0.5) * 40 + (N2[i] - 0.5) * 24;
      c[0] = v + (h - 0.5) * 24; c[1] = v - 6; c[2] = v - 16 - (h - 0.5) * 16;
    });
    BT.stoneN = normalTex(H, 4);
  }
  // ---- marble with veins
  {
    const V = fbm(4, 5, 41);
    const marble = (base, vein) => colorTex((x, y, i, c) => {
      const w = Math.abs(Math.sin((x + y * 0.6) * 0.022 + V[i] * 11));
      const v = Math.pow(1 - w, 9) * 1.0 + Math.pow(1 - Math.abs(Math.sin(x * 0.05 + V[i] * 20)), 30) * 0.4;
      const n = (N2[i] - 0.5) * 8;
      for (let k = 0; k < 3; k++) c[k] = base[k] + (vein[k] - base[k]) * Math.min(1, v) + n;
    });
    BT.marble = marble([238, 236, 232], [120, 118, 122]);
    BT.marbleBlack = marble([40, 40, 44], [200, 196, 190]);
  }
  // ---- ceramic tiles 0.3 m (texture covers 0.6 m)
  {
    const H = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const xx = x % 128, yy = y % 128, e = Math.min(xx, 127 - xx, yy, 127 - yy); H[y * S + x] = e < 2 ? 0 : Math.min(1, (e - 1) / 3); }
    BT.tileN = normalTex(H, 2.5);
    const tile = (base, grout) => colorTex((x, y, i, c) => {
      const xx = x % 128, yy = y % 128, e = Math.min(xx, 127 - xx, yy, 127 - yy), t = ((x >> 7) + (y >> 7) * 3) % 4;
      if (e < 2) { c[0] = grout[0]; c[1] = grout[1]; c[2] = grout[2]; return; }
      const v = (N2[i] - 0.5) * 10 + (t - 1.5) * 3;
      c[0] = base[0] + v; c[1] = base[1] + v; c[2] = base[2] + v;
    });
    BT.tileWhite = tile([238, 238, 234], [186, 186, 180]);
    BT.tileBlue = tile([92, 168, 214], [222, 226, 228]);
    BT.tileGreen = tile([120, 182, 140], [214, 220, 214]);
    BT.tileBlack = tile([42, 44, 48], [120, 120, 120]);
  }
  // ---- clay roof tiles (texture covers 0.6 m)
  {
    const H = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const xx = (x + ((y >> 6) % 2) * 32) % 64, yy = y % 64; H[y * S + x] = Math.sin((xx / 64) * PI) * 0.8 + (yy / 64) * 0.2; }
    BT.roofN = normalTex(H, 5);
    const roof = (base) => colorTex((x, y, i, c) => {
      const xx = (x + ((y >> 6) % 2) * 32) % 64, yy = y % 64, sh = 0.62 + 0.38 * Math.sin((xx / 64) * PI) - (yy > 56 ? 0.3 : 0) + (yy < 4 ? 0.1 : 0);
      const t = ((Math.floor((x + ((y >> 6) % 2) * 32) / 64) * 7 + (y >> 6) * 3) % 5) / 5 - 0.5, n = (N2[i] - 0.5) * 0.12;
      for (let k = 0; k < 3; k++) c[k] = base[k] * (sh + t * 0.16 + n);
    });
    BT.roofClay = roof([196, 92, 56]);
    BT.roofSlate = roof([96, 104, 114]);
    BT.roofGreen = roof([84, 128, 92]);
  }
  // ---- parquet: staggered planks with grain (texture covers 1 m)
  {
    const H = new Float32Array(S * S), r = seeded(9), off = [], tone = [];
    for (let i = 0; i < 8; i++) { off.push(Math.floor(r() * 160)); tone.push([r(), r(), r()]); }
    const G2 = fbm(16, 3, 51);
    const parquet = (base) => colorTex((x, y, i, c) => {
      const row = y >> 5, yy = y & 31, xs = (x + off[row]) % S, seg = Math.floor(xs / 128), xx = xs % 128;
      const gap = yy < 1 || xx < 1;
      H[i] = gap ? 0 : 0.85 + G2[i] * 0.15;
      if (gap) { c[0] = base[0] * 0.45; c[1] = base[1] * 0.45; c[2] = base[2] * 0.45; return; }
      const t = tone[row][seg % 3] - 0.5, g = Math.sin((xx * 0.06 + G2[i] * 9 + row * 3)) * 0.08 + (N2[i] - 0.5) * 0.08;
      for (let k = 0; k < 3; k++) c[k] = base[k] * (1 + t * 0.22 + g);
    });
    BT.parquetOak = parquet([186, 138, 88]);
    BT.parquetWalnut = parquet([110, 72, 46]);
    BT.parquetN = normalTex(H, 2);
  }
  // ---- plaster: smooth, faint trowel marks (tinted by the material colour)
  {
    const P = fbm(4, 5, 61);
    const H = new Float32Array(S * S);
    BT.plaster = colorTex((x, y, i, c) => { const v = 236 + (P[i] - 0.5) * 22 + (N2[i] - 0.5) * 8 + (RN[i] > 0.995 ? -16 : 0); H[i] = P[i]; c[0] = v; c[1] = v; c[2] = v; });
    BT.plasterN = normalTex(H, 1.2);
  }
  // ---- a Persian rug, for the furniture
  BT.rug = rugTexture();
}

function rugTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 384;
  const x = c.getContext('2d');
  x.fillStyle = '#7a1a1e'; x.fillRect(0, 0, 256, 384);
  const border = (m, col, w) => { x.strokeStyle = col; x.lineWidth = w; x.strokeRect(m, m, 256 - 2 * m, 384 - 2 * m); };
  border(6, '#1b2a4a', 10); border(16, '#e8c98a', 3); border(24, '#1b2a4a', 12); border(34, '#e8c98a', 2);
  // little motifs along the border
  x.fillStyle = '#e8c98a';
  for (let i = 0; i < 12; i++) { x.beginPath(); x.arc(30, 40 + i * 28, 3, 0, 7); x.fill(); x.beginPath(); x.arc(226, 40 + i * 28, 3, 0, 7); x.fill(); }
  for (let i = 0; i < 8; i++) { x.beginPath(); x.arc(40 + i * 25, 30, 3, 0, 7); x.fill(); x.beginPath(); x.arc(40 + i * 25, 354, 3, 0, 7); x.fill(); }
  // central medallion
  const med = (r, col) => { x.fillStyle = col; x.beginPath(); for (let a = 0; a < 16; a++) { const ang = (a / 16) * PI * 2, rr = a % 2 ? r * 0.72 : r; x.lineTo(128 + Math.cos(ang) * rr * 0.9, 192 + Math.sin(ang) * rr * 1.25); } x.closePath(); x.fill(); };
  med(78, '#1b2a4a'); med(62, '#e8c98a'); med(48, '#a8282c'); med(26, '#1b2a4a'); med(12, '#e8c98a');
  // corner pieces and scattered flowers
  x.fillStyle = '#1b2a4a';
  for (const [cx, cy] of [[48, 52], [208, 52], [48, 332], [208, 332]]) { x.beginPath(); x.arc(cx, cy, 20, 0, 7); x.fill(); }
  const r = seeded(3);
  for (let i = 0; i < 60; i++) { const fx = 50 + r() * 156, fy = 60 + r() * 264; if (Math.hypot((fx - 128) / 0.9, (fy - 192) / 1.25) < 85) continue; x.fillStyle = r() < 0.5 ? '#e8c98a' : '#2e6b5a'; x.beginPath(); x.arc(fx, fy, 2 + r() * 2.5, 0, 7); x.fill(); }
  // pile noise
  const img = x.getImageData(0, 0, 256, 384), d = img.data, rr = seeded(8);
  for (let i = 0; i < d.length; i += 4) { const n = (rr() - 0.5) * 26; d[i] = cl(d[i] + n); d[i + 1] = cl(d[i + 1] + n); d[i + 2] = cl(d[i + 2] + n); }
  x.putImageData(img, 0, 0);
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
export function buildTex() { makeTextures(); return BT; }

// ------------------------------------------------------------------ materials
// [id, name, price per unit, make]
function std(map, rep, normal, o = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: o.r ?? 0.85, metalness: o.m ?? 0, color: o.c ?? 0xffffff });
  if (map === T.sheet) m.defines = Object.assign(m.defines || {}, { SRF_WAVES: '' });
  if (map) { m.map = map.clone(); m.map.repeat.set(rep, rep); m.map.needsUpdate = true; }
  if (normal) { m.normalMap = normal.clone(); m.normalMap.repeat.set(rep, rep); m.normalMap.needsUpdate = true; m.normalScale = new THREE.Vector2(o.n ?? 0.8, o.n ?? 0.8); }
  return m;
}
function neon(hex) {
  const m = new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1, roughness: 0.35 });
  m.userData.base = 0.7; m.userData.night = 1.8; nightEmissive.add(m);
  return m;
}
const PL = (hex) => () => std(BT.plaster, 0.5, BT.plasterN, { c: hex, r: 0.92, n: 0.5 });
export const BMATS = [
  ['brick', 'آجر قرمز', 2, () => std(BT.brickRed, 1, BT.brickN, { r: 0.9 }), '#a84a34'],
  ['brickY', 'آجر زرد نما', 3, () => std(BT.brickYel, 1, BT.brickN, { r: 0.88 }), '#dcb47e'],
  ['brickW', 'آجر سفید', 3, () => std(BT.brickWhite, 1, BT.brickN, { r: 0.86 }), '#e6e0d4'],
  ['brickD', 'آجر سوخته', 3, () => std(BT.brickDark, 1, BT.brickN, { r: 0.9 }), '#62392c'],
  ['block', 'بلوک سیمانی', 1, () => std(BT.block, 1.25, BT.blockN, { r: 0.95 }), '#b2b2ae'],
  ['concrete', 'بتن', 1, () => std(T.concrete, 0.25, T.concreteN, { c: 0xe2ded6, r: 0.9, n: 0.5 }), '#c9c5bd'],
  ['concreteD', 'بتن تیره', 1, () => std(T.concrete, 0.25, T.concreteN, { c: 0x8a8781, r: 0.92, n: 0.5 }), '#7a7772'],
  ['stone', 'سنگ لاشه', 4, () => std(BT.stone, 1, BT.stoneN, { r: 0.95 }), '#a69c8c'],
  ['marble', 'سنگ مرمر', 8, () => std(BT.marble, 0.7, null, { r: 0.22, m: 0.05 }), '#ecebe7'],
  ['marbleB', 'مرمر مشکی', 10, () => std(BT.marbleBlack, 0.7, null, { r: 0.2, m: 0.08 }), '#2c2c30'],
  ['tile', 'کاشی سفید', 3, () => std(BT.tileWhite, 1 / 0.6, BT.tileN, { r: 0.28 }), '#ececea'],
  ['tileB', 'کاشی آبی', 3, () => std(BT.tileBlue, 1 / 0.6, BT.tileN, { r: 0.28 }), '#5ca8d6'],
  ['tileG', 'کاشی سبز', 3, () => std(BT.tileGreen, 1 / 0.6, BT.tileN, { r: 0.3 }), '#78b68c'],
  ['tileK', 'کاشی مشکی', 3, () => std(BT.tileBlack, 1 / 0.6, BT.tileN, { r: 0.25 }), '#2a2c30'],
  ['wood', 'چوب', 3, () => std(T.wood, 1 / 1.6, T.woodN, { r: 0.75 }), '#a7794c'],
  ['woodD', 'چوب گردو', 4, () => std(T.wood, 1 / 1.6, T.woodN, { c: 0x7a5a42, r: 0.7 }), '#6b4a33'],
  ['parquet', 'پارکت روشن', 4, () => std(BT.parquetOak, 1, BT.parquetN, { r: 0.5, n: 0.5 }), '#ba8a58'],
  ['parquetD', 'پارکت تیره', 4, () => std(BT.parquetWalnut, 1, BT.parquetN, { r: 0.5, n: 0.5 }), '#6e482e'],
  ['roof', 'سفال بام', 3, () => std(BT.roofClay, 1 / 0.6, BT.roofN, { r: 0.8 }), '#c45c38'],
  ['roofS', 'شیروانی طوسی', 3, () => std(BT.roofSlate, 1 / 0.6, BT.roofN, { r: 0.6, m: 0.2 }), '#606872'],
  ['roofG', 'شیروانی سبز', 3, () => std(BT.roofGreen, 1 / 0.6, BT.roofN, { r: 0.6, m: 0.2 }), '#54805c'],
  ['sheet', 'ورق گالوانیزه', 2, () => std(T.sheet, 1 / 3, T.sheetN, { c: 0xc9ccd0, r: 0.45, m: 0.6 }), '#c9ccd0'],
  ['sheetB', 'ورق آبی', 2, () => std(T.sheet, 1 / 3, T.sheetN, { c: 0x3f6f9e, r: 0.5, m: 0.45 }), '#3f6f9e'],
  ['sheetR', 'ورق قرمز', 2, () => std(T.sheet, 1 / 3, T.sheetN, { c: 0xa8402f, r: 0.55, m: 0.4 }), '#a8402f'],
  ['steel', 'فولاد', 5, () => std(T.plate, 1 / 1.2, T.plateN, { c: 0xb8bcc2, r: 0.42, m: 0.75 }), '#a9adb3'],
  ['glass', 'شیشه', 4, () => new THREE.MeshStandardMaterial({ color: 0xcfe8f4, roughness: 0.04, metalness: 0.25, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }), 'linear-gradient(135deg,#d8f0ff,#8fc3e0)'],
  ['glassT', 'شیشه دودی', 5, () => new THREE.MeshStandardMaterial({ color: 0x3d5a66, roughness: 0.04, metalness: 0.5, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }), 'linear-gradient(135deg,#5b7a86,#22343c)'],
  ['gold', 'طلا', 30, () => new THREE.MeshStandardMaterial({ color: 0xe0b84a, roughness: 0.22, metalness: 1 }), 'linear-gradient(135deg,#fff1a8,#c8962a)'],
  ['chrome', 'استیل براق', 12, () => new THREE.MeshStandardMaterial({ color: 0xe8ecf0, roughness: 0.1, metalness: 1 }), 'linear-gradient(135deg,#ffffff,#8d96a0)'],
  ['asphalt', 'آسفالت', 1, () => std(T.asphalt, 1 / 6, T.asphaltN, { r: 0.93, n: 0.6 }), '#3b3c3e'],
  ['grass', 'چمن', 1, () => std(T.grass, 1 / 5, T.grassN, { r: 1 }), '#5c8a3c'],
  ['gravel', 'شن و ماسه', 1, () => std(T.gravel, 1 / 4, T.gravelN, { r: 1 }), '#8f826f'],
  ['hazard', 'راه‌راه ایمنی', 2, () => std(T.hazard, 1, null, { r: 0.6 }), 'repeating-linear-gradient(-45deg,#ffc21a 0 8px,#1a1a1a 8px 16px)'],
  ['pW', 'رنگ سفید', 1, PL(0xf4f2ec), '#f4f2ec'],
  ['pCream', 'رنگ کرم', 1, PL(0xe9dcc0), '#e9dcc0'],
  ['pGrey', 'رنگ طوسی', 1, PL(0x9a9ea4), '#9a9ea4'],
  ['pBlack', 'رنگ مشکی', 1, PL(0x2a2c30), '#2a2c30'],
  ['pRed', 'رنگ قرمز', 1, PL(0xc8322e), '#c8322e'],
  ['pOrange', 'رنگ نارنجی', 1, PL(0xf08a24), '#f08a24'],
  ['pYellow', 'رنگ زرد', 1, PL(0xf2cf3a), '#f2cf3a'],
  ['pGreen', 'رنگ سبز', 1, PL(0x3f9a4e), '#3f9a4e'],
  ['pMint', 'رنگ نعنایی', 1, PL(0x9fe0c4), '#9fe0c4'],
  ['pSky', 'رنگ آبی آسمانی', 1, PL(0x8cc8f0), '#8cc8f0'],
  ['pBlue', 'رنگ آبی', 1, PL(0x2f62c0), '#2f62c0'],
  ['pPurple', 'رنگ بنفش', 1, PL(0x7a4ac0), '#7a4ac0'],
  ['pPink', 'رنگ صورتی', 1, PL(0xf29cc0), '#f29cc0'],
  ['pBrown', 'رنگ قهوه‌ای', 1, PL(0x7a5236), '#7a5236'],
  ['neonW', 'بلوک نورانی سفید', 6, () => neon(0xfff2d0), 'radial-gradient(#fff,#ffe9b0)'],
  ['neonY', 'بلوک نورانی زرد', 6, () => neon(0xffc21a), 'radial-gradient(#fff3b0,#ffc21a)'],
  ['neonR', 'بلوک نورانی قرمز', 6, () => neon(0xff3040), 'radial-gradient(#ffb0b8,#ff3040)'],
  ['neonG', 'بلوک نورانی سبز', 6, () => neon(0x30ff70), 'radial-gradient(#c0ffd4,#30ff70)'],
  ['neonB', 'بلوک نورانی آبی', 6, () => neon(0x30a0ff), 'radial-gradient(#c0e4ff,#30a0ff)'],
  ['neonP', 'بلوک نورانی بنفش', 6, () => neon(0xc040ff), 'radial-gradient(#ecc0ff,#c040ff)'],
].map(([id, name, price, make, sw]) => ({ id, name, price, make, sw }));
export const BMAT = Object.fromEntries(BMATS.map((m) => [m.id, m]));
const matCache = new Map();
export function bmat(id) {
  if (!matCache.has(id)) {
    makeTextures();
    const d = matInfo(id), m = d.make(); if (m.map || m.normalMap) worldMapped(m); matCache.set(id, m);
  }
  return matCache.get(id);
}
// any colour the player picks: 'c:rrggbb' (smooth paint) or 'c:rrggbb:g' (glowing)
export function customMat(hex, glowing) { return 'c:' + hex.replace('#', '').toLowerCase().slice(0, 6) + (glowing ? ':g' : ''); }
const custom = new Map();
export function matInfo(id) {
  if (BMAT[id]) return BMAT[id];
  if (typeof id === 'string' && /^c:[0-9a-f]{6}(:g)?$/.test(id)) {
    if (!custom.has(id)) {
      const hex = parseInt(id.slice(2, 8), 16), g = id.endsWith(':g'), sw = '#' + id.slice(2, 8);
      custom.set(id, { id, name: g ? 'رنگ نورانی دلخواه' : 'رنگ دلخواه', price: 1, custom: true, glow: g, sw: g ? 'radial-gradient(#fff,' + sw + ')' : sw,
        make: () => (g ? neon(hex) : std(BT.plaster, 0.5, BT.plasterN, { c: hex, r: 0.6, n: 0.35 })) });
    }
    return custom.get(id);
  }
  return BMAT.brick;
}
// textures follow world space (after the instance and model transforms), so walls of many pieces,
// turned any way, tile without a seam: each face takes the two axes across it
function worldMapped(m) {
  m.onBeforeCompile = (sh) => {
    enhance.call(m, sh);
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      {
        vec4 bwp = vec4(position, 1.0);
        vec3 bwn = normal;
        #ifdef USE_INSTANCING
          bwp = instanceMatrix * bwp; bwn = mat3(instanceMatrix) * bwn;
        #endif
        bwp = modelMatrix * bwp; bwn = abs(mat3(modelMatrix) * bwn);
        vec2 buv = (bwn.y >= bwn.x && bwn.y >= bwn.z) ? bwp.xz : (bwn.x >= bwn.z ? vec2(bwp.z, bwp.y) : bwp.xy);
        #ifdef USE_MAP
          vMapUv = (mapTransform * vec3(buv, 1.0)).xy;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = (normalMapTransform * vec3(buv, 1.0)).xy;
        #endif
      }`);
  };
  m.customProgramCacheKey = () => 'bworld' + G.quality;
  m.userData.worldMapped = true;
}
// fixed materials some pieces have besides the main one
export function fixedMat(key) {
  switch (key) {
    case 'glass': return bmat('glass');
    case 'trim': return flat(0xf0eee8, 0.5);
    case 'frame': return paint(0x2c3036, 0.4, 0.6);
    case 'wood': return M.wood;
    case 'metal': return M.steel;
    case 'water': return M.water;
    case 'soil': return M.dirt;
    case 'leaf': return M.leaf2;
    case 'flowerR': return flat(0xe83a5a, 0.6);
    case 'flowerY': return flat(0xffd43a, 0.6);
    case 'sill': return bmat('marble');
    default: return M.white;
  }
}

// ------------------------------------------------------------------ pieces
const parts = [];
const cols = [];
function bx(w, h, d, x, y, z, mat = 'main') { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z); parts.push({ g, mat }); }
function geo(g, mat = 'main') { parts.push({ g, mat }); }
function col(x, z, hx, hz, y0, y1) { cols.push([x, z, hx, hz, y0, y1]); }
function full(w, h, d) { col(0, 0, w / 2, d / 2, 0, h); }
function wedge(w, h, d) {
  const sh = new THREE.Shape(); sh.moveTo(-d / 2, 0); sh.lineTo(d / 2, 0); sh.lineTo(d / 2, h); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false });
  g.rotateY(-PI / 2); g.translate(w / 2, 0, 0);
  return g;
}
function stairsParts(w, h, d, n, rails) {
  for (let k = 0; k < n; k++) {
    const sh = (h * (k + 1)) / n, sd = d / n, z = -d / 2 + sd * (k + 0.5);
    bx(w, sh, sd, 0, 0, z);
    col(0, z, w / 2, sd / 2, 0, sh);
    bx(w + 0.002, 0.025, sd * 0.25, 0, sh - 0.025, z + sd * 0.38, 'frame');   // nosing strip
  }
  if (rails) for (const sx of [-w / 2 + 0.04, w / 2 - 0.04]) {
    for (let k = 0; k <= n; k += Math.max(1, Math.round(n / 3))) { const z = -d / 2 + (d / n) * Math.min(n - 0.5, k + 0.5), y = (h * Math.min(n, k + 1)) / n; bx(0.04, 0.95, 0.04, sx, y, z, 'metal'); }
    const g = new THREE.CylinderGeometry(0.025, 0.025, 1, 8); const len = Math.hypot(d, h); g.rotateX(Math.atan2(d, h)); g.scale(1, 1, 1);
    const m = new THREE.Matrix4().makeRotationX(Math.atan2(d, h)).scale(new THREE.Vector3(1, len, 1));
    const g2 = new THREE.CylinderGeometry(0.025, 0.025, 1, 8).applyMatrix4(m); g2.translate(sx, h / 2 + h / n + 0.95, 0); g.dispose();
    geo(g2, 'metal');
  }
}
function windowFrame(w, h, d, sill0, top0, side) {
  // wall around an opening from sill0 to top0, `side` wide jambs
  bx(w, sill0, d, 0, 0, 0); bx(w, h - top0, d, 0, top0, 0);
  bx(side, top0 - sill0, d, -w / 2 + side / 2, sill0, 0); bx(side, top0 - sill0, d, w / 2 - side / 2, sill0, 0);
  const ow = w - 2 * side, oh = top0 - sill0, f = 0.045;
  // white frame, glass, sill
  bx(ow, f, 0.08, 0, sill0, 0, 'trim'); bx(ow, f, 0.08, 0, top0 - f, 0, 'trim');
  bx(f, oh, 0.08, -ow / 2 + f / 2, sill0, 0, 'trim'); bx(f, oh, 0.08, ow / 2 - f / 2, sill0, 0, 'trim');
  bx(ow - 2 * f, oh - 2 * f, 0.02, 0, sill0 + f, 0, 'glass');
  bx(ow + 0.1, 0.04, d + 0.1, 0, sill0 - 0.04, 0, 'sill');
  return { ow, oh };
}

const DEFS = {};
function P(id, name, size, cost, build, opt = {}) {
  parts.length = 0; cols.length = 0;
  build(size);
  if (!cols.length && opt.col !== false) full(size[0], size[1], size[2]);
  // merge the parts of one material; map the main material in metres
  const by = new Map();
  for (const p of parts) { const g = p.g.index ? p.g.toNonIndexed() : p.g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k); (by.get(p.mat) || by.set(p.mat, []).get(p.mat)).push(g); }
  const out = [];
  for (const [mat, list] of by) { const g = mergeGeometries(list, false); g.userData.shared = true; if (mat === 'main') worldUV(g, [1, 1]); g.computeBoundingSphere(); out.push({ geo: g, mat }); }
  DEFS[id] = { id, name, size, cost, parts: out, cols: cols.map((c) => c.slice()), cyl: opt.cyl || null, live: opt.live || null, kind: 'piece', thumbMat: opt.thumbMat || 'brick', ramp: opt.ramp || 0 };
}

let piecesMade = false;
export function pieceDefs() {
  if (piecesMade) return DEFS;
  piecesMade = true;
  P('block', 'بلوک ۱×۱', [1, 1, 1], 1, ([w, h, d]) => bx(w, h, d, 0, 0, 0));
  P('half', 'نیم‌بلوک', [1, 0.5, 1], 1, ([w, h, d]) => bx(w, h, d, 0, 0, 0));
  P('cube', 'مکعب کوچک', [0.5, 0.5, 0.5], 1, ([w, h, d]) => bx(w, h, d, 0, 0, 0));
  P('big', 'بلوک بزرگ ۲×۲', [2, 2, 2], 8, ([w, h, d]) => bx(w, h, d, 0, 0, 0));
  P('slab', 'کف و سقف', [1, 0.15, 1], 1, ([w, h, d]) => bx(w, h, d, 0, 0, 0), { thumbMat: 'parquet' });
  P('slab2', 'کف ۲×۲', [2, 0.15, 2], 4, ([w, h, d]) => bx(w, h, d, 0, 0, 0), { thumbMat: 'tile' });
  P('slab4', 'کف بزرگ ۴×۴', [4, 0.15, 4], 16, ([w, h, d]) => bx(w, h, d, 0, 0, 0), { thumbMat: 'concrete' });
  P('wall', 'دیوار کوتاه', [1, 1, 0.2], 1, ([w, h, d]) => bx(w, h, d, 0, 0, 0));
  P('wall3', 'دیوار یک طبقه', [1, 3, 0.2], 3, ([w, h, d]) => bx(w, h, d, 0, 0, 0));
  P('wall3w', 'دیوار پهن ۲ متری', [2, 3, 0.2], 6, ([w, h, d]) => bx(w, h, d, 0, 0, 0));
  P('window', 'پنجره کوچک', [1, 1, 0.2], 1, ([w, h, d]) => windowFrame(w, h, d, 0.16, 0.84, 0.15), { thumbMat: 'pCream' });
  P('window3', 'دیوار پنجره‌دار', [1, 3, 0.2], 3, ([w, h, d]) => { windowFrame(w, h, d, 0.9, 2.3, 0.12); bx(0.76, 0.04, 0.06, 0, 1.86, 0, 'trim'); }, { thumbMat: 'pCream' });
  P('winBig', 'پنجره بزرگ', [2, 3, 0.2], 5, ([w, h, d]) => { const { ow } = windowFrame(w, h, d, 0.5, 2.5, 0.12); for (const x of [-ow / 6, ow / 6]) bx(0.05, 2.0, 0.07, x, 0.5, 0, 'frame'); bx(ow, 0.05, 0.07, 0, 2.0, 0, 'frame'); }, { thumbMat: 'brickW' });
  P('door3', 'دیوار با در', [1, 3, 0.2], 3, ([w, h, d]) => {
    bx(w, h - 2.2, d, 0, 2.2, 0); bx(0.07, 2.2, d, -w / 2 + 0.035, 0, 0); bx(0.07, 2.2, d, w / 2 - 0.035, 0, 0);
    bx(0.86, 0.06, d + 0.04, 0, 2.14, 0, 'wood'); bx(0.05, 2.14, d + 0.04, -0.43, 0, 0, 'wood'); bx(0.05, 2.14, d + 0.04, 0.43, 0, 0, 'wood');
    bx(0.86, 0.02, d, 0, 0, 0, 'sill');
    col(0, 0, w / 2, d / 2, 2.2, h); col(-w / 2 + 0.035, 0, 0.035, d / 2, 0, 2.2); col(w / 2 - 0.035, 0, 0.035, d / 2, 0, 2.2);
  }, { live: 'door', thumbMat: 'pCream' });
  P('glassWall', 'دیوار شیشه‌ای', [1, 3, 0.12], 2, ([w, h, d]) => {
    bx(0.05, h, d, -w / 2 + 0.025, 0, 0, 'frame'); bx(0.05, h, d, w / 2 - 0.025, 0, 0, 'frame');
    bx(w - 0.1, 0.06, d, 0, 0, 0, 'frame'); bx(w - 0.1, 0.06, d, 0, h - 0.06, 0, 'frame');
    bx(w - 0.1, h - 0.12, 0.02, 0, 0.06, 0, 'glass');
  }, { thumbMat: 'glass' });
  P('column', 'ستون', [0.3, 1, 0.3], 1, ([w, h, d]) => bx(w, h, d, 0, 0, 0));
  P('column3', 'ستون بلند', [0.3, 3, 0.3], 2, ([w, h, d]) => bx(w, h, d, 0, 0, 0), { thumbMat: 'concrete' });
  P('colRound', 'ستون گرد', [0.5, 3, 0.5], 3, () => {
    bx(0.5, 0.12, 0.5, 0, 0, 0); bx(0.5, 0.12, 0.5, 0, 2.88, 0); bx(0.42, 0.06, 0.42, 0, 0.12, 0); bx(0.42, 0.06, 0.42, 0, 2.82, 0);
    const g = new THREE.CylinderGeometry(0.17, 0.19, 2.64, 20); g.translate(0, 0.18 + 1.32, 0); geo(g);
  }, { cyl: 0.25, thumbMat: 'marble' });
  P('beam', 'تیر', [1, 0.3, 0.3], 1, ([w, h, d]) => bx(w, h, d, 0, 0, 0), { thumbMat: 'steel' });
  P('beam3', 'تیر ۳ متری', [3, 0.3, 0.3], 2, ([w, h, d]) => bx(w, h, d, 0, 0, 0), { thumbMat: 'wood' });
  P('stairs', 'پله کوتاه', [1, 1, 1], 2, ([w, h, d]) => stairsParts(w, h, d, 4, false), { thumbMat: 'stone' });
  P('stairsW', 'پله پهن', [2, 1, 1], 4, ([w, h, d]) => stairsParts(w, h, d, 4, false), { thumbMat: 'marble' });
  P('stairs3', 'راه‌پله یک طبقه', [1, 3, 3], 6, ([w, h, d]) => stairsParts(w, h, d, 12, true), { thumbMat: 'concrete' });
  P('ramp', 'شیب', [1, 1, 1], 1, ([w, h, d]) => { geo(wedge(w, h, d)); for (let k = 0; k < 4; k++) { const z0 = -d / 2 + (k * d) / 4; col(0, (z0 + d / 2) / 2, w / 2, (d / 2 - z0) / 2, (h * k) / 4, (h * (k + 1)) / 4); } }, { thumbMat: 'roof', ramp: 1 });
  P('rampH', 'شیب ملایم', [1, 0.5, 1], 1, ([w, h, d]) => { geo(wedge(w, h, d)); for (let k = 0; k < 2; k++) { const z0 = -d / 2 + (k * d) / 2; col(0, (z0 + d / 2) / 2, w / 2, (d / 2 - z0) / 2, (h * k) / 2, (h * (k + 1)) / 2); } }, { thumbMat: 'roofS', ramp: 1 });
  P('ramp2', 'شیب پهن ۲ متری', [2, 1, 1], 2, ([w, h, d]) => { geo(wedge(w, h, d)); for (let k = 0; k < 4; k++) { const z0 = -d / 2 + (k * d) / 4; col(0, (z0 + d / 2) / 2, w / 2, (d / 2 - z0) / 2, (h * k) / 4, (h * (k + 1)) / 4); } }, { thumbMat: 'roof', ramp: 1 });
  P('gable', 'دیوار سه‌گوش شیروانی', [2, 1, 0.2], 1, ([w, h, d]) => {
    const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, h); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); geo(g);
    col(0, 0, w / 2, d / 2, 0, h / 2); col(0, 0, w / 4, d / 2, h / 2, h);
  }, { thumbMat: 'brick' });
  P('fence', 'نرده', [1, 1, 0.08], 1, ([w, h]) => {
    bx(0.06, h, 0.06, -w / 2 + 0.03, 0, 0); bx(0.06, h, 0.06, w / 2 - 0.03, 0, 0);
    bx(w, 0.05, 0.07, 0, h - 0.05, 0); bx(w, 0.04, 0.05, 0, 0.1, 0);
    for (let i = 1; i < 8; i++) { const g = new THREE.CylinderGeometry(0.013, 0.013, h - 0.19, 6); g.translate(-w / 2 + (w * i) / 8, 0.14 + (h - 0.19) / 2, 0); geo(g); }
    col(0, 0, w / 2, 0.06, 0, h);
  }, { thumbMat: 'steel' });
  P('planter', 'باغچه', [1, 0.5, 1], 2, ([w, h, d]) => {
    bx(w, h, 0.1, 0, 0, -d / 2 + 0.05); bx(w, h, 0.1, 0, 0, d / 2 - 0.05); bx(0.1, h, d - 0.2, -w / 2 + 0.05, 0, 0); bx(0.1, h, d - 0.2, w / 2 - 0.05, 0, 0);
    bx(w - 0.2, h - 0.08, d - 0.2, 0, 0, 0, 'soil');
    const r = seeded(4), ico = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 5; i++) { const g = ico.clone(); const s = 0.14 + r() * 0.1; g.scale(s, s * 0.8, s); g.translate(-0.28 + r() * 0.56, h - 0.02, -0.28 + r() * 0.56); geo(g, 'leaf'); }
    for (let i = 0; i < 7; i++) { const g = new THREE.SphereGeometry(0.045, 8, 6); g.translate(-0.3 + r() * 0.6, h + 0.12 + r() * 0.06, -0.3 + r() * 0.6); geo(g, i % 2 ? 'flowerR' : 'flowerY'); }
    ico.dispose();
  }, { thumbMat: 'brick' });
  P('pool', 'استخر ۳×۳', [3, 1, 3], 9, ([w, h, d]) => {
    bx(w, h, 0.2, 0, 0, -d / 2 + 0.1); bx(w, h, 0.2, 0, 0, d / 2 - 0.1); bx(0.2, h, d - 0.4, -w / 2 + 0.1, 0, 0); bx(0.2, h, d - 0.4, w / 2 - 0.1, 0, 0);
    bx(w - 0.4, 0.1, d - 0.4, 0, 0, 0); bx(w - 0.4, 0.02, d - 0.4, 0, 0.82, 0, 'water');
    col(0, -d / 2 + 0.1, w / 2, 0.1, 0, h); col(0, d / 2 - 0.1, w / 2, 0.1, 0, h); col(-w / 2 + 0.1, 0, 0.1, d / 2, 0, h); col(w / 2 - 0.1, 0, 0.1, d / 2, 0, h); col(0, 0, w / 2, d / 2, 0, 0.1);
  }, { thumbMat: 'tileB' });
  P('cyl', 'استوانه', [1, 1, 1], 1, () => { const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 28); g.translate(0, 0.5, 0); geo(g); }, { cyl: 0.5, thumbMat: 'pOrange' });
  P('sphere', 'کره', [1, 1, 1], 1, () => { const g = new THREE.SphereGeometry(0.5, 28, 18); g.translate(0, 0.5, 0); geo(g); }, { cyl: 0.42, thumbMat: 'pSky' });
  P('cone', 'مخروط', [1, 1, 1], 1, () => { const g = new THREE.ConeGeometry(0.5, 1, 28); g.translate(0, 0.5, 0); geo(g); }, { cyl: 0.3, thumbMat: 'pRed' });
  P('arch', 'طاق قوسی', [2, 2, 0.3], 4, ([w, h, d]) => {
    const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(-w / 2, h); sh.lineTo(w / 2, h); sh.lineTo(w / 2, 0); sh.lineTo(w / 2 - 0.3, 0);
    sh.lineTo(w / 2 - 0.3, h - 1.1); sh.absarc(0, h - 1.1, w / 2 - 0.3, 0, PI, false); sh.lineTo(-w / 2 + 0.3, 0); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 16 }); g.translate(0, 0, -d / 2); geo(g);
    col(-w / 2 + 0.15, 0, 0.15, d / 2, 0, h); col(w / 2 - 0.15, 0, 0.15, d / 2, 0, h); col(0, 0, w / 2, d / 2, h - 0.35, h);
  }, { thumbMat: 'stone' });
  return DEFS;
}
