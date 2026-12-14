// Parchment world map: a cached painted render of the whole sea (shared with the HUD minimap)
// and the full-screen map view with pan / pinch / wheel zoom and tap-to-set waypoint.
import { ISLANDS, WORLD_SIZE } from '../world/data.js';
import { fa, faNum, clamp, rng } from '../core/util.js';

const WS = WORLD_SIZE;
export const MAP_RES = 1024;

// ---------------------------------------------------------------------------------------------
// World canvas
// ---------------------------------------------------------------------------------------------
const FALLBACK = { sand: 0xf0dca5, wet: 0xcdb27a, grass: 0x78c04e, grass2: 0x4f9d3a, rock: 0x9a938a };
const TYPE_TINT = {
  ice: { sand: 0xe9f1f8, wet: 0xc6d6e3, grass: 0xf6faff, grass2: 0xe3eef9, rock: 0x9fb4c6, snow: true },
  volcano: { sand: 0x6b5d57, wet: 0x4d4440, grass: 0x6e8a3a, grass2: 0x55702f, rock: 0x4a3f3c, ash: 0x3a3230 },
  cactus: { sand: 0xe8bd7a, wet: 0xc99a5c, grass: 0xc9b062, grass2: 0xb39a4e, rock: 0xb5684a },
  crystal: { sand: 0xe7dcc4, wet: 0xc4b79a, grass: 0x4fb89a, grass2: 0x3a9a86, rock: 0x857aa8 },
  mushroom: { sand: 0xead7b4, wet: 0xc9b28c, grass: 0x6dbb7c, grass2: 0x9a7bc4, rock: 0x8a8298 },
  jungle: { sand: 0xead39c, wet: 0xc8ad74, grass: 0x3f9e3a, grass2: 0x2a7a2e, rock: 0x7f7a70 },
};
const rgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const PAPER = [238, 222, 182];
const INK = [78, 48, 22];
const SEA = [[150, 216, 204], [110, 188, 194], [80, 152, 178], [60, 122, 158]]; // lagoon, shallow, mid, deep

function islandList(terrain) { return (terrain && terrain.islands) || ISLANDS; }

const wcCache = new WeakMap();
const noTerrainKey = {};
/** Cached parchment-style render of the whole world (north up, -Z at top, +X right). */
export function worldCanvas(terrain, size = MAP_RES) {
  const key = terrain || noTerrainKey;
  let m = wcCache.get(key); if (!m) { m = new Map(); wcCache.set(key, m); }
  if (m.has(size)) return m.get(size);
  const c = renderWorld(terrain, size); m.set(size, c); return c;
}

function renderWorld(terrain, S) {
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const step = (WS * 2) / S; const isl = islandList(terrain);
  const hAt = terrain && terrain.heightAt ? (x, z) => terrain.heightAt(x, z) : (x, z) => circleHeight(x, z);
  const near = terrain && terrain.nearbyIslands ? (x, z) => terrain.nearbyIslands(x, z) : null;
  // 1) heights
  const H = new Float32Array(S * S);
  let memoK = NaN, memoV = true;
  for (let j = 0; j < S; j++) {
    const z = -WS + (j + 0.5) * step; const zk = Math.floor(z / 50);
    for (let i = 0; i < S; i++) {
      const x = -WS + (i + 0.5) * step;
      if (near) { const k = Math.floor(x / 50) * 4096 + zk; if (k !== memoK) { memoK = k; memoV = !!near(x, z); } if (!memoV) { H[j * S + i] = -30; continue; } }
      H[j * S + i] = hAt(x, z);
    }
  }
  // 2) island owner for land/shallow pixels (biome colours)
  const owner = new Int8Array(S * S).fill(-1);
  const pals = isl.map((d) => {
    const b = (terrain && terrain.biomeOf && terrain.biomeOf(d)) || TYPE_TINT[d.type] || FALLBACK;
    return { sand: rgb(b.sand), wet: rgb(b.wet || b.sand), grass: rgb(b.grass), grass2: rgb(b.grass2 || b.grass), rock: rgb(b.rock), snow: !!b.snow, ash: b.ash ? rgb(b.ash) : null, volcano: d.type === 'volcano', H: d.h || 20 };
  });
  for (let p = 0; p < S * S; p++) {
    if (H[p] <= 0.15) continue;
    const x = -WS + ((p % S) + 0.5) * step, z = -WS + (((p / S) | 0) + 0.5) * step;
    let best = -1, bd = 1e9;
    for (let k = 0; k < isl.length; k++) { const d = isl[k]; const dd = Math.hypot(x - d.x, z - d.z) / d.r; if (dd < bd) { bd = dd; best = k; } }
    owner[p] = best;
  }
  // 3) colour
  const img = ctx.createImageData(S, S); const D = img.data; const r = rng(99);
  const at = (i, j) => H[clamp(j, 0, S - 1) * S + clamp(i, 0, S - 1)];
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const p = j * S + i; const h = H[p]; let c;
    if (h <= 0.15) {
      const d = clamp(-h, 0, 30);
      if (d < 3) c = mix(SEA[0], SEA[1], d / 3); else if (d < 12) c = mix(SEA[1], SEA[2], (d - 3) / 9); else c = mix(SEA[2], SEA[3], (d - 12) / 18);
      if (h > -12) {
        // surf ring close to land
        let surf = 0;
        for (let k = 1; k <= 3; k++) if (at(i + k, j) > 0.15 || at(i - k, j) > 0.15 || at(i, j + k) > 0.15 || at(i, j - k) > 0.15) { surf = 1 - (k - 1) / 3; break; }
        if (surf > 0) c = mix(c, [236, 250, 244], surf * 0.55);
        // depth contours (dotted)
        for (const t of [-4, -10]) {
          const a = h > t, b = at(i + 1, j) > t, e = at(i, j + 1) > t;
          if ((a !== b || a !== e) && ((i + j) % 3 !== 0)) c = mix(c, [40, 90, 110], 0.28);
        }
      }
    } else {
      const pal = pals[owner[p] >= 0 ? owner[p] : 0] || pals[0];
      const t = clamp(h / pal.H, 0, 1.2);
      if (h < 0.7) c = pal.wet; else if (h < 1.7) c = mix(pal.wet, pal.sand, sstep(0.7, 1.3, h));
      else {
        c = mix(pal.grass, pal.grass2, sstep(0.12, 0.55, t));
        c = mix(c, pal.rock, sstep(0.55, 0.92, t) * 0.85);
        if (pal.snow) c = mix(c, [250, 253, 255], sstep(0.2, 0.45, t));
        if (pal.ash) c = mix(c, pal.ash, sstep(0.55, 0.8, t));
        if (pal.volcano && t > 0.86) c = mix(c, [255, 120, 40], sstep(0.86, 0.97, t));
      }
      // hill shading (light from north-west)
      const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * step), gz = (at(i, j + 1) - at(i, j - 1)) / (2 * step);
      const sh = 1 + clamp((gx + gz) * 1.1, -0.32, 0.32);
      c = [c[0] * sh, c[1] * sh, c[2] * sh];
      // coastline ink
      if (at(i + 1, j) <= 0.15 || at(i - 1, j) <= 0.15 || at(i, j + 1) <= 0.15 || at(i, j - 1) <= 0.15) c = mix(c, INK, 0.85);
    }
    c = mix(c, PAPER, h <= 0.15 ? 0.2 : 0.1);
    const n = (r() - 0.5) * 7;
    const o = p * 4; D[o] = clamp(c[0] + n, 0, 255); D[o + 1] = clamp(c[1] + n, 0, 255); D[o + 2] = clamp(c[2] + n, 0, 255); D[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const px = (x) => ((x + WS) / (WS * 2)) * S;
  const k = S / 1024;
  // 4) trees dotted on green land
  for (let q = 0; q < isl.length; q++) {
    const d = isl[q]; if (['ice', 'volcano', 'stack', 'cactus', 'whalerock', 'lonely'].includes(d.type)) continue;
    const rr = rng(d.seed || q + 3); const N = Math.round(d.r * d.r / 900);
    for (let n2 = 0; n2 < N; n2++) {
      const a = rr() * 6.283, dist = Math.sqrt(rr()) * d.r; const x = d.x + Math.cos(a) * dist, z = d.z + Math.sin(a) * dist;
      const i = Math.round(px(x)), j = Math.round(px(z)); if (i < 1 || j < 1 || i >= S - 1 || j >= S - 1) continue;
      const h = H[j * S + i]; if (h < 2.2 || h > (d.h || 20) * 0.6) continue;
      const s = (1.3 + rr() * 1.1) * k;
      ctx.fillStyle = 'rgba(30,80,30,.55)'; ctx.beginPath(); ctx.arc(i + s * 0.3, j + s * 0.35, s, 0, 7); ctx.fill();
      ctx.fillStyle = `rgba(${60 + rr() * 30 | 0},${130 + rr() * 40 | 0},${50 + rr() * 20 | 0},.9)`; ctx.beginPath(); ctx.arc(i, j, s, 0, 7); ctx.fill();
    }
  }
  // 5) wave hatching in deep water
  const wr = rng(7); let waves = Math.round(380 * k * k);
  ctx.lineCap = 'round';
  for (let n2 = 0; n2 < waves * 3 && n2 < 20000; n2++) {
    const i = wr() * S, j = wr() * S; const h = H[(j | 0) * S + (i | 0)];
    if (h > -24) continue;
    const ws = (5 + wr() * 4) * k; let ok = true;
    for (const [di, dj] of [[ws * 3, 0], [-ws * 3, 0], [0, ws * 3], [0, -ws * 3]]) if (at((i + di) | 0, (j + dj) | 0) > -14) { ok = false; break; }
    if (!ok) continue;
    ctx.strokeStyle = 'rgba(30,70,100,.32)'; ctx.lineWidth = 1.1 * k;
    ctx.beginPath(); ctx.arc(i - ws * 0.5, j, ws * 0.5, Math.PI * 1.1, Math.PI * 1.9); ctx.arc(i + ws * 0.5, j, ws * 0.5, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(i - ws * 0.5, j + 1.2 * k, ws * 0.5, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke();
    if (--waves <= 0) break;
  }
  // 6) graticule
  ctx.save(); ctx.strokeStyle = 'rgba(90,55,25,.16)'; ctx.lineWidth = 1 * k; ctx.setLineDash([6 * k, 6 * k]);
  for (let g = 1; g < 8; g++) { const v = (g / 8) * S; ctx.beginPath(); ctx.moveTo(v, 0); ctx.lineTo(v, S); ctx.moveTo(0, v); ctx.lineTo(S, v); ctx.stroke(); }
  ctx.restore();
  // 7) doodles: compass rose, whale, little ship
  drawRose(ctx, px(-1760), px(1820), 100 * k);
  ctx.save(); ctx.globalAlpha = 0.42; ctx.filter = 'sepia(0.85) saturate(1.4)';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `${Math.round(46 * k)}px "Noto Color Emoji",sans-serif`; ctx.fillText('🐋', px(1900), px(-2050));
  ctx.font = `${Math.round(34 * k)}px "Noto Color Emoji",sans-serif`; ctx.fillText('⛵', px(-1100), px(-560));
  ctx.font = `${Math.round(36 * k)}px "Noto Color Emoji",sans-serif`; ctx.fillText('🐙', px(1150), px(2150));
  ctx.restore();
  // 8) paper stains + burnt vignette
  const sr = rng(31);
  ctx.save(); ctx.globalCompositeOperation = 'multiply';
  for (let n2 = 0; n2 < 46; n2++) {
    const x = sr() * S, y = sr() * S, rad = (30 + sr() * 120) * k;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, `rgba(180,130,70,${0.05 + sr() * 0.09})`); g.addColorStop(1, 'rgba(180,130,70,0)');
    ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  const vg = ctx.createRadialGradient(S / 2, S / 2, S * 0.36, S / 2, S / 2, S * 0.74);
  vg.addColorStop(0, 'rgba(255,255,255,0)'); vg.addColorStop(0.6, 'rgba(214,170,110,.32)'); vg.addColorStop(0.85, 'rgba(160,105,50,.7)'); vg.addColorStop(1, 'rgba(100,55,20,.95)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, S, S);
  ctx.restore();
  // 9) rope border
  drawRope(ctx, S, 13 * k);
  return cv;
}

// fallback height (no terrain): island circles
function circleHeight(x, z) {
  let y = -30;
  for (const d of ISLANDS) {
    const t = Math.hypot(x - d.x, z - d.z) / d.r;
    if (t < 2.2) { const h = t < 1 ? 0.3 + (d.h || 10) * Math.pow(1 - t, 1.3) : -30 * sstep(1, 2.2, t) - 0.2; if (h > y) y = h; }
  }
  return y;
}

function drawRose(ctx, cx, cy, R) {
  ctx.save(); ctx.translate(cx, cy);
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = 'rgba(90,55,25,.7)'; ctx.lineWidth = R * 0.02;
  ctx.beginPath(); ctx.arc(0, 0, R * 0.92, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, R * 0.8, 0, 7); ctx.stroke();
  for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; const l = i % 4 === 0 ? 0.7 : 0.76; ctx.beginPath(); ctx.moveTo(Math.cos(a) * R * l, Math.sin(a) * R * l); ctx.lineTo(Math.cos(a) * R * 0.8, Math.sin(a) * R * 0.8); ctx.stroke(); }
  const point = (a, len, w, c1, c2) => {
    ctx.save(); ctx.rotate(a);
    ctx.fillStyle = c1; ctx.beginPath(); ctx.moveTo(0, -len); ctx.lineTo(w, 0); ctx.lineTo(0, 0); ctx.fill();
    ctx.fillStyle = c2; ctx.beginPath(); ctx.moveTo(0, -len); ctx.lineTo(-w, 0); ctx.lineTo(0, 0); ctx.fill();
    ctx.restore();
  };
  for (let i = 0; i < 4; i++) point(i * Math.PI / 2 + Math.PI / 4, R * 0.5, R * 0.09, '#c9a36a', '#7a5228');
  for (let i = 0; i < 4; i++) point(i * Math.PI / 2, R * 0.78, R * 0.13, i === 0 ? '#d1442f' : '#e9d3a4', i === 0 ? '#8f2414' : '#8a6230');
  ctx.fillStyle = '#f5c542'; ctx.strokeStyle = '#5a3412'; ctx.lineWidth = R * 0.025; ctx.beginPath(); ctx.arc(0, 0, R * 0.08, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5a2a0a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `900 ${Math.round(R * 0.2)}px Vazirmatn,Tahoma,sans-serif`;
  ctx.fillText('ش', 0, -R * 1.07);
  ctx.font = `800 ${Math.round(R * 0.15)}px Vazirmatn,Tahoma,sans-serif`;
  ctx.fillText('ج', 0, R * 1.06); ctx.fillText('شرق', R * 1.16, 0); ctx.fillText('غرب', -R * 1.16, 0);
  ctx.restore();
}

function drawRope(ctx, S, b) {
  ctx.save();
  ctx.strokeStyle = '#5a3a18'; ctx.lineWidth = b + 4; ctx.strokeRect(b / 2, b / 2, S - b, S - b);
  ctx.strokeStyle = '#c99a55'; ctx.lineWidth = b; ctx.strokeRect(b / 2, b / 2, S - b, S - b);
  ctx.strokeStyle = 'rgba(110,70,30,.85)'; ctx.lineWidth = b * 0.22; ctx.lineCap = 'round';
  const seg = b * 0.75;
  for (let t = 0; t < S; t += seg) {
    for (const [x0, y0, dx, dy] of [[t, 0, 1, 0], [t, S - b, 1, 0], [0, t, 0, 1], [S - b, t, 0, 1]]) {
      ctx.beginPath();
      if (dx) { ctx.moveTo(x0, y0 + b * 0.9); ctx.lineTo(x0 + seg * 0.8, y0 + b * 0.1); } else { ctx.moveTo(x0 + b * 0.1, y0); ctx.lineTo(x0 + b * 0.9, y0 + seg * 0.8); }
      ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(255,240,200,.35)'; ctx.lineWidth = b * 0.12;
  ctx.strokeRect(b * 0.3, b * 0.3, S - b * 0.6, S - b * 0.6);
  for (const [x, y] of [[b / 2, b / 2], [S - b / 2, b / 2], [b / 2, S - b / 2], [S - b / 2, S - b / 2]]) {
    ctx.fillStyle = '#8a5a2b'; ctx.beginPath(); ctx.arc(x, y, b * 0.95, 0, 7); ctx.fill();
    ctx.fillStyle = '#d8b06a'; ctx.beginPath(); ctx.arc(x, y, b * 0.6, 0, 7); ctx.fill();
    ctx.strokeStyle = '#6b4520'; ctx.lineWidth = b * 0.15; ctx.beginPath(); ctx.arc(x, y, b * 0.35, 0, 7); ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// Shared drawing helpers (also used by the HUD minimap)
// ---------------------------------------------------------------------------------------------
/** Player ship arrow. yaw: forward = (sin yaw, cos yaw) in (x,z); north-up map → screen angle = π − yaw. */
export function drawPlayerArrow(ctx, x, y, yaw, s) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI - yaw);
  ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = s * 0.4; ctx.shadowOffsetY = s * 0.12;
  ctx.fillStyle = '#ffd34d'; ctx.strokeStyle = '#4a2a05'; ctx.lineWidth = Math.max(1.5, s * 0.14); ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.68, s * 0.72); ctx.lineTo(0, s * 0.36); ctx.lineTo(-s * 0.68, s * 0.72); ctx.closePath();
  ctx.fill(); ctx.shadowColor = 'transparent'; ctx.stroke();
  ctx.fillStyle = '#e8432a'; ctx.beginPath(); ctx.moveTo(0, -s * 0.55); ctx.lineTo(s * 0.26, s * 0.2); ctx.lineTo(0, s * 0.08); ctx.lineTo(-s * 0.26, s * 0.2); ctx.closePath(); ctx.fill();
  ctx.restore();
}
export function drawShipDot(ctx, x, y, kind, s) {
  const col = kind === 'enemy' ? ['#ff6b55', '#7a1a0c'] : kind === 'boss' ? ['#b45cff', '#3a0d5e'] : kind === 'merchant' ? ['#ffd23a', '#7a520c'] : kind === 'fisher' ? ['#7fd3ff', '#16506f'] : ['#5fe07a', '#14501f'];
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = col[0]; ctx.strokeStyle = col[1]; ctx.lineWidth = Math.max(1.2, s * 0.2);
  const r = kind === 'boss' ? s * 1.3 : s;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-r * 0.1, -r * 0.62); ctx.lineTo(-r * 0.1, r * 0.45); ctx.lineTo(r * 0.55, r * 0.3); ctx.closePath(); ctx.fill();
  if (kind === 'boss') { ctx.font = `${Math.round(r * 1.3)}px "Noto Color Emoji",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('👑', 0, -r * 1.55); }
  ctx.restore();
}
export function drawQuestX(ctx, x, y, s, t = 0) {
  ctx.save(); ctx.translate(x, y);
  const p = 1 + Math.sin(t * 5) * 0.08;
  ctx.strokeStyle = 'rgba(255,220,80,.55)'; ctx.lineWidth = s * 0.18; ctx.beginPath(); ctx.arc(0, 0, s * (1.15 + (t * 0.8 % 1) * 0.9), 0, 7); ctx.globalAlpha = 1 - (t * 0.8 % 1); ctx.stroke(); ctx.globalAlpha = 1;
  ctx.scale(p, p); ctx.lineCap = 'round';
  ctx.strokeStyle = '#5a1206'; ctx.lineWidth = s * 0.5; ctx.beginPath(); ctx.moveTo(-s * 0.6, -s * 0.6); ctx.lineTo(s * 0.6, s * 0.6); ctx.moveTo(s * 0.6, -s * 0.6); ctx.lineTo(-s * 0.6, s * 0.6); ctx.stroke();
  ctx.strokeStyle = '#e8321e'; ctx.lineWidth = s * 0.3; ctx.stroke();
  ctx.restore();
}
export function emojiFont(px) { return `${Math.round(px)}px "Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif`; }

// Soft cloud sprite for undiscovered islands
let cloudSprite = null, stormSprite = null;
function makeCloud(storm) {
  const S = 256; const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); const r = rng(storm ? 17 : 5);
  const puffs = [];
  for (let i = 0; i < 13; i++) { const a = r() * 6.28, d = r() * 0.42; puffs.push([0.5 + Math.cos(a) * d * 0.95, 0.5 + Math.sin(a) * d * 0.7, 0.16 + r() * 0.14]); }
  g.shadowColor = storm ? 'rgba(20,20,40,.5)' : 'rgba(90,70,40,.35)'; g.shadowBlur = 18; g.shadowOffsetY = 8;
  for (const [x, y, rr] of puffs) {
    const gr = g.createRadialGradient(x * S - rr * S * 0.3, y * S - rr * S * 0.35, rr * S * 0.1, x * S, y * S, rr * S);
    if (storm) { gr.addColorStop(0, '#c9c9dc'); gr.addColorStop(0.7, '#8b8ba6'); gr.addColorStop(1, '#6c6c88'); } else { gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.7, '#f5f1e6'); gr.addColorStop(1, '#d9d0bd'); }
    g.fillStyle = gr; g.beginPath(); g.arc(x * S, y * S, rr * S, 0, 7); g.fill();
  }
  return c;
}

// ---------------------------------------------------------------------------------------------
// Full-screen map view
// ---------------------------------------------------------------------------------------------
export class MapView {
  constructor(root, game) {
    this.root = root; this.game = game; this.isOpen = false;
    this.info = null; this.ptrs = new Map(); this.t = 0;
    const el = this.el = document.createElement('div');
    el.className = 'mapview hidden';
    el.innerHTML = `
      <canvas class="map-cv"></canvas>
      <div class="map-title">🗺️ نقشه‌ی دریاها</div>
      <button class="map-close" data-a="close" aria-label="بستن">✖</button>
      <div class="map-tools">
        <button class="mtool" data-a="in" aria-label="بزرگ‌نمایی">➕</button>
        <button class="mtool" data-a="out" aria-label="کوچک‌نمایی">➖</button>
        <button class="mtool" data-a="me" aria-label="مکان من">🎯</button>
        <button class="mtool wp-clear hidden" data-a="clear" aria-label="حذف مقصد">🚩<s>✖</s></button>
        <button class="mtool" data-a="legend" aria-label="راهنما">ℹ️</button>
      </div>
      <div class="map-legend paper">
        <div><i class="lg-me"></i> کشتی تو</div>
        <div><i class="lg-x">✖</i> مأموریت</div>
        <div><i>🚩</i> مقصد تو</div>
        <div><i class="lg-dot e"></i> دزدان رقیب</div>
        <div><i class="lg-dot b"></i> غول دریا</div>
        <div><i class="lg-dot f"></i> کشتی دوست</div>
        <div><i class="lg-dot m"></i> کشتی تجاری</div>
        <div><i class="lg-dot fi"></i> قایق ماهیگیری</div>
        <div><i>☁️</i> کشف‌نشده</div>
      </div>
      <div class="map-hint">👆 روی نقشه بزن تا مقصد بگذاری</div>
      <div class="map-scale"><i></i><span></span></div>
`;
    root.appendChild(el);
    this.cv = el.querySelector('canvas'); this.ctx = this.cv.getContext('2d');
    this.legend = el.querySelector('.map-legend'); this.clearBtn = el.querySelector('.wp-clear');
    this.scaleEl = el.querySelector('.map-scale');
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return; e.stopPropagation();
      const a = b.dataset.a; this.sfx('click');
      if (a === 'close') this.close();
      else if (a === 'in') this.zoomAt(this.W / 2, this.H / 2, 1.5);
      else if (a === 'out') this.zoomAt(this.W / 2, this.H / 2, 1 / 1.5);
      else if (a === 'me' && this.info) { this.cx = this.info.player.x; this.cz = this.info.player.z; this.s = Math.max(this.s, this.fit * 3); this.clampView(); }
      else if (a === 'clear') this.setWaypoint(null);
      else if (a === 'legend') this.legend.classList.toggle('hidden');
    });
    this.bindPointers();
    this.onKey = (e) => {
      if (!this.isOpen) return;
      if (e.code === 'Escape' || e.code === 'KeyM' || e.code === 'Tab') { e.preventDefault(); e.stopPropagation(); this.close(); }
    };
    document.addEventListener('keydown', this.onKey, true);
    this.onResize = () => { if (this.isOpen) this.resize(); };
    addEventListener('resize', this.onResize);
    this.loop = this.loop.bind(this);
  }
  sfx(n) { try { this.game.audio && this.game.audio.play(n); } catch (e) { /* ignore */ } }

  /** opts.onClose: called after the map closes (e.g. return to the pause menu). */
  open(opts = {}) {
    if (this.isOpen) return; this.isOpen = true; this.opts = opts;
    this.wasPaused = !!this.game.paused; this.game.pause && this.game.pause(true);
    this.el.classList.remove('hidden');
    this.base = worldCanvas(this.game.terrain, MAP_RES);
    this.refresh(); this.resize();
    this.legend.classList.toggle('hidden', innerHeight < 520);
    const p = this.info.player; this.cx = p.x * 0.35; this.cz = p.z * 0.35; this.s = this.fit * 1.25; this.clampView();
    this.sfx('open'); this.last = performance.now(); this.lastInfo = 0;
    requestAnimationFrame(this.loop);
  }
  close() {
    if (!this.isOpen) return; this.isOpen = false; this.ptrs.clear();
    this.el.classList.add('hidden'); this.sfx('close');
    const menusOpen = this.game.ui && this.game.ui.menus && this.game.ui.menus.isOpen && this.game.ui.menus.isOpen();
    if (!menusOpen && this.game.pause) this.game.pause(this.wasPaused);
    const cb = this.opts && this.opts.onClose; this.opts = null; cb && cb();
  }
  refresh() {
    this.info = (this.game.mapInfo && this.game.mapInfo()) || { player: { x: 0, z: 0, heading: 0 }, ships: [], markers: [], quest: null, waypoint: null };
    this.clearBtn.classList.toggle('hidden', !this.info.waypoint);
  }
  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1); this.dpr = dpr;
    this.W = this.el.clientWidth || innerWidth; this.H = this.el.clientHeight || innerHeight;
    this.cv.width = Math.round(this.W * dpr); this.cv.height = Math.round(this.H * dpr);
    const old = this.fit; this.fit = Math.min(this.W, this.H) * 0.94 / (WS * 2);
    if (old && this.s) this.s *= this.fit / old;
    this.clampView();
  }
  clampView() {
    if (!this.fit) return;
    this.s = clamp(this.s || this.fit, this.fit * 0.85, this.fit * 10);
    const mx = Math.max(0, WS - this.W / 2 / this.s * 0.6), mz = Math.max(0, WS - this.H / 2 / this.s * 0.6);
    this.cx = clamp(this.cx || 0, -mx - 1, mx + 1); this.cz = clamp(this.cz || 0, -mz - 1, mz + 1);
  }
  toScreen(x, z) { return [this.W / 2 + (x - this.cx) * this.s, this.H / 2 + (z - this.cz) * this.s]; }
  toWorld(sx, sy) { return [this.cx + (sx - this.W / 2) / this.s, this.cz + (sy - this.H / 2) / this.s]; }
  zoomAt(sx, sy, f) {
    const [wx, wz] = this.toWorld(sx, sy);
    this.s = clamp(this.s * f, this.fit * 0.85, this.fit * 10);
    this.cx = wx - (sx - this.W / 2) / this.s; this.cz = wz - (sy - this.H / 2) / this.s; this.clampView();
  }
  setWaypoint(p) {
    const A = this.game.actions || {};
    if (p) { A.setWaypoint && A.setWaypoint(p[0], p[1]); this.info.waypoint = { x: p[0], z: p[1] }; this.wpPop = 1; }
    else { A.setWaypoint && A.setWaypoint(null, null); this.info.waypoint = null; }
    this.clearBtn.classList.toggle('hidden', !this.info.waypoint);
  }
  bindPointers() {
    const cv = this.cv;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault(); cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
      const p = pos(e); this.ptrs.set(e.pointerId, { x: p[0], y: p[1], sx: p[0], sy: p[1], t: performance.now() });
      if (this.ptrs.size === 1) this.moved = false; else this.moved = true;
      this.pinch = null;
    });
    cv.addEventListener('pointermove', (e) => {
      const q = this.ptrs.get(e.pointerId); if (!q) return; e.preventDefault();
      const p = pos(e);
      if (this.ptrs.size >= 2) {
        q.x = p[0]; q.y = p[1];
        const [a, b] = [...this.ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        if (this.pinch) { this.cx -= (mx - this.pinch.mx) / this.s; this.cz -= (my - this.pinch.my) / this.s; this.zoomAt(mx, my, d / Math.max(1, this.pinch.d)); }
        this.pinch = { d, mx, my }; return;
      }
      const dx = p[0] - q.x, dy = p[1] - q.y; q.x = p[0]; q.y = p[1];
      if (Math.hypot(p[0] - q.sx, p[1] - q.sy) > 8) this.moved = true;
      if (this.moved) { this.cx -= dx / this.s; this.cz -= dy / this.s; this.clampView(); }
    });
    const up = (e) => {
      const q = this.ptrs.get(e.pointerId); if (!q) return; this.ptrs.delete(e.pointerId);
      if (this.ptrs.size < 2) this.pinch = null;
      if (e.type === 'pointerup' && !this.moved && this.ptrs.size === 0 && performance.now() - q.t < 600) this.tap(q.x, q.y);
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const p = pos(e); this.zoomAt(p[0], p[1], e.deltaY < 0 ? 1.18 : 1 / 1.18); }, { passive: false });
  }
  tap(sx, sy) {
    const wp = this.info && this.info.waypoint;
    if (wp) { const [x, y] = this.toScreen(wp.x, wp.z); if (Math.hypot(x - sx, y - sy) < 30) { this.sfx('close'); this.setWaypoint(null); return; } }
    const [wx, wz] = this.toWorld(sx, sy);
    if (Math.abs(wx) > WS || Math.abs(wz) > WS) return;
    this.sfx('click'); this.setWaypoint([wx, wz]);
  }
  loop(now) {
    if (!this.isOpen) return;
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; this.t += dt;
    this.lastInfo += dt; if (this.lastInfo > 0.3) { this.lastInfo = 0; const wp = this.info.waypoint; this.refresh(); if (!this.info.waypoint && wp && this.wpPop > 0) this.info.waypoint = wp; }
    if (this.wpPop > 0) this.wpPop = Math.max(0, this.wpPop - dt * 3);
    this.draw();
    requestAnimationFrame(this.loop);
  }
  draw() {
    const g = this.ctx, d = this.dpr, W = this.W, H = this.H, s = this.s, t = this.t;
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
    // parchment sheet
    const [x0, y0] = this.toScreen(-WS, -WS); const size = WS * 2 * s;
    g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 24; g.shadowOffsetY = 8; g.fillStyle = '#d9c08a'; g.fillRect(x0, y0, size, size); g.restore();
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(this.base, x0, y0, size, size);
    const info = this.info; const st = this.game.state || {}; const found = st.found || {};
    const isl = islandList(this.game.terrain);
    // clouds over undiscovered islands
    if (!cloudSprite) { cloudSprite = makeCloud(false); stormSprite = makeCloud(true); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const d0 of isl) {
      if (found[d0.id]) continue;
      const [x, y] = this.toScreen(d0.x, d0.z); const r = d0.r * s * 2.1 + 14;
      if (x < -r || y < -r || x > W + r || y > H + r) continue;
      const bob = Math.sin(t * 0.8 + d0.x) * 2;
      g.drawImage(d0.hidden ? stormSprite : cloudSprite, x - r, y - r * 0.8 + bob, r * 2, r * 1.6);
      const fs = clamp(r * 0.32, 14, 40);
      g.font = `900 ${fs}px Vazirmatn,Tahoma,sans-serif`; g.lineWidth = fs * 0.18; g.strokeStyle = d0.hidden ? '#2a2a44' : '#8a6a3a'; g.fillStyle = d0.hidden ? '#ffe680' : '#fff';
      const lbl = d0.hidden ? '⚡؟' : '؟'; g.strokeText(lbl, x, y + bob); g.fillText(lbl, x, y + bob);
    }
    // discovered island names (greedy de-cluttering: quest label + player reserved, ports/big islands first)
    const P = info.player; const [px, py] = this.toScreen(P.x, P.z);
    const placed = [[px - 18, py - 18, px + 18, py + 18]];
    const hit = (b) => placed.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
    if (info.quest) {
      const [qx, qy] = this.toScreen(info.quest.x, info.quest.z); placed.push([qx - 16, qy - 16, qx + 16, qy + 16]);
      if (info.quest.label) { g.font = '800 14px Vazirmatn,Tahoma,sans-serif'; const w = g.measureText(info.quest.label).width / 2 + 4; placed.push([qx - w, qy + 16, qx + w, qy + 36]); }
    }
    g.direction = 'rtl';
    const named = isl.filter((d0) => found[d0.id]).sort((a, b) => (b.type === 'port') - (a.type === 'port') || b.r - a.r);
    for (const d0 of named) {
      const [x, y] = this.toScreen(d0.x, d0.z + d0.r * 1.12);
      if (x < -200 || y < -50 || x > W + 200 || y > H + 50) continue;
      const fs = clamp(d0.r * s * 0.36, 11, 22);
      g.font = `800 ${fs}px Vazirmatn,Tahoma,sans-serif`; g.lineJoin = 'round';
      const hw = g.measureText(d0.name).width / 2 + 3; const ly = y + fs * 0.3;
      const box = [x - hw, ly - fs * 0.62, x + hw, ly + fs * 0.62];
      if (hit(box)) continue; placed.push(box);
      g.lineWidth = fs * 0.32; g.strokeStyle = 'rgba(250,238,205,.92)'; g.strokeText(d0.name, x, ly);
      g.fillStyle = '#4a2a0e'; g.fillText(d0.name, x, ly);
    }
    g.direction = 'ltr';
    // dashed routes
    const route = (tx, tz, col) => { const [x, y] = this.toScreen(tx, tz); g.save(); g.setLineDash([8, 7]); g.lineDashOffset = -t * 20; g.strokeStyle = col; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke(); g.restore(); };
    if (info.quest) route(info.quest.x, info.quest.z, 'rgba(200,40,20,.65)');
    if (info.waypoint) route(info.waypoint.x, info.waypoint.z, 'rgba(40,40,40,.55)');
    // markers
    const ms = clamp(10 + s / this.fit * 2.2, 14, 30);
    g.font = emojiFont(ms);
    for (const m of info.markers || []) {
      const [x, y] = this.toScreen(m.x, m.z); if (x < -30 || y < -30 || x > W + 30 || y > H + 30) continue;
      g.fillStyle = 'rgba(255,248,225,.85)'; g.strokeStyle = 'rgba(90,55,25,.8)'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, ms * 0.72, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#000'; g.font = emojiFont(ms); g.fillText(m.icon || '📍', x, y + ms * 0.06);
      if (m.label && s / this.fit > 2.2) {
        const lf = Math.round(ms * 0.62); g.direction = 'rtl'; g.font = `700 ${lf}px Vazirmatn,Tahoma,sans-serif`;
        const hw = g.measureText(m.label).width / 2 + 2, ly = y + ms * 1.25, box = [x - hw, ly - lf * 0.6, x + hw, ly + lf * 0.6];
        if (!hit(box)) {
          placed.push(box); g.lineWidth = 3; g.strokeStyle = 'rgba(250,238,205,.9)';
          g.strokeText(m.label, x, ly); g.fillStyle = '#4a2a0e'; g.fillText(m.label, x, ly);
        }
        g.direction = 'ltr'; g.font = emojiFont(ms);
      }
    }
    for (const sh of info.ships || []) { const [x, y] = this.toScreen(sh.x, sh.z); drawShipDot(g, x, y, sh.kind, clamp(5 + s / this.fit, 6, 11)); }
    if (info.quest) {
      const [x, y] = this.toScreen(info.quest.x, info.quest.z); drawQuestX(g, x, y, 13, t);
      if (info.quest.label) {
        g.direction = 'rtl'; g.font = '800 14px Vazirmatn,Tahoma,sans-serif'; g.lineWidth = 4; g.strokeStyle = 'rgba(255,245,215,.95)';
        g.strokeText(info.quest.label, x, y + 26); g.fillStyle = '#8f1d0c'; g.fillText(info.quest.label, x, y + 26); g.direction = 'ltr';
      }
    }
    if (info.waypoint) {
      const [x, y] = this.toScreen(info.waypoint.x, info.waypoint.z); const pop = 1 + (this.wpPop || 0) * 0.6;
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x, y + 2, 9, 4, 0, 0, 7); g.fill();
      g.font = emojiFont(26 * pop); g.textBaseline = 'bottom'; g.fillText('🚩', x + 6 * pop, y + 4); g.textBaseline = 'middle';
    }
    // player
    const pr = 14 + Math.sin(t * 4) * 1.5;
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2; g.beginPath(); g.arc(px, py, pr + 8 + (t * 1.2 % 1) * 10, 0, 7); g.globalAlpha = 1 - (t * 1.2 % 1); g.stroke(); g.globalAlpha = 1;
    drawPlayerArrow(g, px, py, P.heading || 0, 13);
    // scale bar
    const target = 110 / s; const nice = [50, 100, 200, 250, 500, 1000, 2000].find((v) => v >= target * 0.7) || 2000;
    const w = nice * s;
    if (this._scaleW !== Math.round(w)) { this._scaleW = Math.round(w); this.scaleEl.querySelector('i').style.width = this._scaleW + 'px'; this.scaleEl.querySelector('span').textContent = `${faNum(nice)} متر`; }
  }
}
