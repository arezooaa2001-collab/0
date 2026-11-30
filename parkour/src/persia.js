// محیط «ایرانی»: شهرهای خیالی با الهام از معماری ایرانی (هیچ بنای واقعی کپی نشده)
// گنبد کاشی، مناره، ایوان، بادگیر، پل آجری چندطاقه، سرو، بازار سرپوشیده و فانوس — همه رویه‌ای و بدون فایل خارجی.
// همهٔ شیدرها از یونیفرم‌های مشترک world.shared استفاده می‌کنند تا مه و نور با بقیهٔ صحنه یکی باشد.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NOISE_GLSL } from './sky.js';
import { mulberry32 } from './util.js';

const V2 = (x, y) => new THREE.Vector2(x, y);
const V3 = THREE.Vector3;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ================= محیط‌ها (همان شکل THEMES در config.js) =================
export const PERSIA_THEMES = [
  {
    id: 'persia1', name: 'شهر فیروزه‌ای',
    sky: { top: '#2c4f9e', horizon: '#ffb36a', bottom: '#6e4a46' },
    sun: { color: '#ffcf96', intensity: 3.3, elev: 11, azim: 215, size: 1.15 },
    hemi: { sky: '#a8c2ff', ground: '#8f5e40', intensity: 0.85 },
    fog: 0.0025, exposure: 1.0, bloom: [0.55, 0.5, 0.88],
    ground: 'sand', groundColor: ['#b4835a', '#d6a97a'], scenery: 'persia', column: 'brick', weather: 'dust',
    clouds: 0.42, stars: 0, night: 0.2, palette: ['#2fb3ad', '#f1e6cf', '#2b86b0'], trim: '#ffc94a',
  },
  {
    id: 'persia2', name: 'شهر بادگیرها',
    sky: { top: '#5d93d2', horizon: '#f3dfbc', bottom: '#d9b98e' },
    sun: { color: '#fff3dc', intensity: 3.9, elev: 64, azim: 150, size: 0.9 },
    hemi: { sky: '#d2e2ff', ground: '#d6a56a', intensity: 1.0 },
    fog: 0.0029, exposure: 0.92, bloom: [0.3, 0.45, 0.92],
    ground: 'sand', groundColor: ['#d2a067', '#efce9a'], scenery: 'persia', column: 'brick', weather: 'dust',
    clouds: 0.12, stars: 0, night: 0, palette: ['#e6c89c', '#d7b07f', '#2fa9b8'], trim: '#33c3d0',
  },
  {
    id: 'persia3', name: 'بازار سرپوشیده',
    sky: { top: '#15153c', horizon: '#ff8a52', bottom: '#2b1626' },
    sun: { color: '#ff9e62', intensity: 1.6, elev: 4, azim: 255, size: 1.6 },
    hemi: { sky: '#7a6cd8', ground: '#6a3424', intensity: 0.62 },
    fog: 0.0031, exposure: 1.1, bloom: [0.85, 0.55, 0.85],
    ground: 'sand', groundColor: ['#4a2e24', '#76492f'], scenery: 'persia', column: 'brick', weather: 'dust',
    clouds: 0.32, stars: 0.55, night: 0.75, palette: ['#c0503a', '#e9c07a', '#2f7f8f'], trim: '#ffb347',
  },
  {
    id: 'persia4', name: 'پل‌های آجری',
    sky: { top: '#3a3f8f', horizon: '#ff7f5a', bottom: '#5a3346' },
    sun: { color: '#ffb27a', intensity: 2.9, elev: 6, azim: 240, size: 1.5 },
    hemi: { sky: '#a7a2ff', ground: '#7a4a3a', intensity: 0.75 },
    fog: 0.0029, exposure: 1.02, bloom: [0.62, 0.55, 0.87],
    ground: 'sand', groundColor: ['#6a5640', '#8c7354'], scenery: 'persia', column: 'brick', weather: 'dust',
    clouds: 0.5, stars: 0.1, night: 0.35, palette: ['#c4704a', '#e8d2a8', '#2f9ca0'], trim: '#ffbf5a',
  },
  {
    id: 'persia5', name: 'باغ ایرانی',
    sky: { top: '#5b80c8', horizon: '#ffd3b6', bottom: '#c6d6bc' },
    sun: { color: '#ffe0c0', intensity: 2.7, elev: 8, azim: 95, size: 1.0 },
    hemi: { sky: '#cfe2ff', ground: '#5f8a4a', intensity: 0.95 },
    fog: 0.0025, exposure: 1.0, bloom: [0.45, 0.5, 0.9],
    ground: 'sand', groundColor: ['#4b7638', '#679245'], scenery: 'persia', column: 'brick', weather: 'fireflies',
    clouds: 0.38, stars: 0.12, night: 0.15, palette: ['#f2ecd9', '#7fc6a4', '#e7a6a0'], trim: '#ffd36a',
  },
];

// ظاهر و ترکیب مناظر هر شهر
const CFG = {
  persia1: {
    look: { adobe: '#fff0dc', brick: '#fff1e4', stone: '#eee3cf', leaf: '#2c5a38', win: '#ffb257', recess: '#122a4c', gold: '#ffc552', tile: '#ffffff', water: '#1b6672', baz: '#f6e2c6', column: '#ffe4cf', lit: 0.2, lanterns: ['#ffb357', '#ffd36a', '#4fd6c8'] },
    complexes: 12, landmarks: 3, houses: 230, houseDome: 0.22, houseDomeStyle: 3, houseWind: 0.03, houseBrick: 0.4,
    bazaars: 2, bazaarBrick: 0, gardens: 1, abanbar: 0, minarets: 6, cypress: 44, river: 0, bridges: 0, garlands: 0,
    lanternRate: 0.35, domeStyles: [0, 0, 0, 0, 0, 1, 5, 4], onion: 0.25, complexStyle: 0, minaretStyle: 0,
  },
  persia2: {
    look: { adobe: '#fff2de', brick: '#ffeedd', stone: '#efe2c8', leaf: '#3c5e30', win: '#ffbe6a', recess: '#3a2a20', gold: '#ffcf63', tile: '#ffffff', water: '#2a7f86', baz: '#ffeed6', column: '#ffe0c6', lit: 0.12, lanterns: ['#ffb357', '#4fd6c8'] },
    complexes: 4, landmarks: 1, houses: 330, houseDome: 0.3, houseDomeStyle: 3, houseWind: 0.62, houseBrick: 0,
    bazaars: 2, bazaarBrick: 0, gardens: 1, abanbar: 5, minarets: 3, cypress: 16, river: 0, bridges: 0, garlands: 0,
    lanternRate: 0.15, domeStyles: [0, 0, 3, 5, 1], onion: 0, complexStyle: 5, minaretStyle: 3,
  },
  persia3: {
    look: { adobe: '#f4dcc2', brick: '#ffe6d6', stone: '#e3d3bb', leaf: '#294e34', win: '#ffa040', recess: '#1a1a3a', gold: '#ffbb4a', tile: '#f2f6ff', water: '#183a4e', baz: '#f2d2b0', column: '#f7cfb6', lit: 0.55, lanterns: ['#ffb040', '#ff7a3d', '#ffd36a', '#ff5a6a', '#4fd6c8'] },
    complexes: 6, landmarks: 2, houses: 160, houseDome: 0.2, houseDomeStyle: 2, houseWind: 0.08, houseBrick: 0.6,
    bazaars: 9, bazaarBrick: 0.5, gardens: 0, abanbar: 0, minarets: 4, cypress: 18, river: 46, bridges: 3, garlands: 7,
    lanternRate: 1, domeStyles: [0, 0, 1, 2, 5, 4], onion: 0.35, complexStyle: 0, minaretStyle: 0,
  },
  persia4: {
    look: { adobe: '#f8e6d0', brick: '#ffe8da', stone: '#eadcc4', leaf: '#2a5034', win: '#ffaa4e', recess: '#18244a', gold: '#ffc152', tile: '#ffffff', water: '#24536a', baz: '#f6dcc0', column: '#ffd9c2', lit: 0.3, lanterns: ['#ffb357', '#ffd36a', '#ff7a3d'] },
    complexes: 7, landmarks: 2, houses: 220, houseDome: 0.18, houseDomeStyle: 2, houseWind: 0.04, houseBrick: 0.7,
    bazaars: 2, bazaarBrick: 1, gardens: 0, abanbar: 0, minarets: 5, cypress: 26, river: 84, bridges: 6, garlands: 2,
    lanternRate: 0.6, domeStyles: [0, 0, 1, 2, 2, 5], onion: 0.2, complexStyle: 0, minaretStyle: 0,
  },
  persia5: {
    look: { adobe: '#fff6ea', brick: '#fff0e6', stone: '#f2ebdc', leaf: '#2f6a3c', win: '#ffc46a', recess: '#163052', gold: '#ffd060', tile: '#ffffff', water: '#2a7d84', baz: '#fff0de', column: '#ffe6d6', lit: 0.15, lanterns: ['#ffd36a', '#ffb357', '#ff8fa0'] },
    complexes: 3, landmarks: 1, houses: 80, houseDome: 0.25, houseDomeStyle: 3, houseWind: 0.05, houseBrick: 0.3,
    bazaars: 1, bazaarBrick: 0, gardens: 5, abanbar: 0, minarets: 3, cypress: 30, river: 0, bridges: 0, garlands: 0,
    lanternRate: 0.3, domeStyles: [0, 0, 5, 1, 0], onion: 0.3, complexStyle: 0, minaretStyle: 0,
  },
};

// کدهای جنس (aMat روی رأس‌ها) و سبک‌ها (aStyle روی نمونه‌ها) — با شیدر یکی باشد
const M = { ROOF: 0, BRICK: 1, TILE: 2, DOME: 3, GOLD: 4, RECESS: 5, GLASS: 6, LEAF: 7, WOOD: 8, FACADE: 9, VENT: 10, STONE: 11, MINARET: 12, IWAN: 13, IWANBACK: 14, BAZDOME: 15, SOFFIT: 16, DRUM: 17, ADOBE: 18, SHOP: 19, BRASS: 20 };
const S = { MONUMENT: 0, HOUSE: 1, STONE: 2, SHOPS: 3, LAWN: 4, ADOBE_MON: 5, WALL: 6, HOUSE_BRICK: 7 };
const D = { TURQ: 0, LAPIS: 1, BRICK: 2, PLASTER: 3, GOLD: 4, CREAM: 5 };
// ابعاد ایوان در واحد عرض (عرض = ۱)
const IW = { W: 0.56, HS: 0.62, R: 0.43, Y0: 0.015, H: 1.3, D: 0.62 };
IW.APEX = IW.HS + Math.sqrt(IW.R * IW.R - (IW.R - IW.W / 2) ** 2);

// ================= بافت‌های رویه‌ای =================
function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
function toTexture(c, { srgb = true, repeat = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}
function makeNoise(period, seed) {
  const rng = mulberry32(seed);
  const g = new Float32Array(period * period);
  for (let i = 0; i < g.length; i++) g[i] = rng();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % period) + period) % period, y0 = ((yi % period) + period) % period;
    const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
    const a = g[y0 * period + x0], b = g[y0 * period + x1], c = g[y1 * period + x0], d = g[y1 * period + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
function fbmField(size, basePeriod, octaves, seed) {
  const out = new Float32Array(size * size);
  const noises = [];
  for (let o = 0; o < octaves; o++) noises.push(makeNoise(basePeriod << o, seed + o * 101));
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let amp = 0.5, sum = 0, norm = 0;
      for (let o = 0; o < octaves; o++) {
        const p = basePeriod << o;
        sum += noises[o]((x / size) * p, (y / size) * p) * amp;
        norm += amp;
        amp *= 0.5;
      }
      out[y * size + x] = sum / norm;
    }
  return out;
}
function heightToNormal(height, size, strength) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const xl = (x - 1 + size) % size, xr = (x + 1) % size, yu = (y - 1 + size) % size, yd = (y + 1) % size;
      const dx = (height[y * size + xr] - height[y * size + xl]) * strength;
      const dy = (height[yd * size + x] - height[yu * size + x]) * strength;
      let nx = -dx, ny = dy, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      d[i] = (nx / l * 0.5 + 0.5) * 255;
      d[i + 1] = (ny / l * 0.5 + 0.5) * 255;
      d[i + 2] = (nz / l * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return c;
}

// ستارهٔ هشت‌پر (دو مربع روی هم)
function starPath(ctx, cx, cy, ro, rot = 0) {
  const ri = ro * 0.7654;
  ctx.beginPath();
  for (let k = 0; k < 16; k++) {
    const r = k % 2 ? ri : ro;
    const a = rot + (k * Math.PI) / 8;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (k) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.closePath();
}
function rosette(ctx, cx, cy, r, petals, fill) {
  ctx.fillStyle = fill;
  for (let k = 0; k < petals; k++) {
    const a = (k / petals) * TAU;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.55, r * 0.48, r * 0.2, a, 0, TAU);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.28, 0, TAU);
  ctx.fill();
}
// برگ اسلیمی کوچک: پیچک خمیده با سرِ برگ
function eslimiLeaf(ctx, cx, cy, a, len, w) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(a);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * 0.35, -w * 1.6, len * 0.75, w * 1.4, len, 0);
  ctx.bezierCurveTo(len * 0.75, w * 0.4, len * 0.35, -w * 0.5, 0, 0);
  ctx.fill();
  // پیچش کوچک
  ctx.beginPath();
  ctx.arc(len * 0.42, -w * 0.9, w * 0.55, 0, Math.PI * 1.4);
  ctx.stroke();
  ctx.restore();
}

// کاشی گره‌چینی ستاره و چلیپا + اسلیمی؛ نسخهٔ رنگی و نسخهٔ درخشان (برای شب و ماسک خطوط)
function makeGirih(size = 512) {
  const c = canvas(size), e = canvas(size);
  const ctx = c.getContext('2d'), ex = e.getContext('2d');
  const s = size / 2; // ۲×۲ ستاره در هر کاشی
  const rng = mulberry32(404);
  // زمینهٔ فیروزه‌ای لعابی با تغییرات ملایم
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#1d9ea5');
  bg.addColorStop(0.5, '#23a9ad');
  bg.addColorStop(1, '#1b98a1');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,30,40,0.05)';
    ctx.beginPath();
    ctx.arc(rng() * size, rng() * size, 2 + rng() * 9, 0, TAU);
    ctx.fill();
  }
  ex.fillStyle = '#000';
  ex.fillRect(0, 0, size, size);

  // چلیپاها: گل چهارپر + برگ‌های اسلیمی در مرکز هر خانه
  for (let i = -1; i <= 2; i++)
    for (let j = -1; j <= 2; j++) {
      const cx = (i + 0.5) * s, cy = (j + 0.5) * s;
      ctx.fillStyle = '#f2ead6';
      ctx.strokeStyle = '#f2ead6';
      ctx.lineWidth = s * 0.012;
      for (let k = 0; k < 4; k++) eslimiLeaf(ctx, cx, cy, (k * Math.PI) / 2 + Math.PI / 4, s * 0.3, s * 0.04);
      rosette(ctx, cx, cy, s * 0.1, 4, '#f6c955');
      ex.fillStyle = '#7a5a20';
      ex.beginPath();
      ex.arc(cx, cy, s * 0.04, 0, TAU);
      ex.fill();
    }
  // ستاره‌ها
  for (let i = -1; i <= 2; i++)
    for (let j = -1; j <= 2; j++) {
      const cx = i * s, cy = j * s, ro = s * 0.5;
      starPath(ctx, cx, cy, ro);
      const sg = ctx.createRadialGradient(cx, cy, ro * 0.1, cx, cy, ro);
      sg.addColorStop(0, '#2c5cb8');
      sg.addColorStop(1, '#17398a');
      ctx.fillStyle = sg;
      ctx.fill();
      // ستارهٔ درونی و گل مرکزی
      starPath(ctx, cx, cy, ro * 0.52, Math.PI / 8);
      ctx.fillStyle = '#3fc0c0';
      ctx.fill();
      ctx.lineWidth = s * 0.014;
      ctx.strokeStyle = '#f2ead6';
      ctx.stroke();
      rosette(ctx, cx, cy, ro * 0.3, 8, '#f6c955');
      ctx.fillStyle = '#17398a';
      ctx.beginPath();
      ctx.arc(cx, cy, ro * 0.06, 0, TAU);
      ctx.fill();
      // نوار گره (سفید با لبهٔ تیره)
      starPath(ctx, cx, cy, ro);
      ctx.lineJoin = 'miter';
      ctx.strokeStyle = '#0c2a38';
      ctx.lineWidth = s * 0.07;
      ctx.stroke();
      ctx.strokeStyle = '#f4ecd8';
      ctx.lineWidth = s * 0.042;
      ctx.stroke();
      // درخشش شبانه: خطوط و گل‌ها
      starPath(ex, cx, cy, ro);
      ex.lineJoin = 'miter';
      ex.strokeStyle = '#ffd88a';
      ex.lineWidth = s * 0.036;
      ex.stroke();
      rosette(ex, cx, cy, ro * 0.3, 8, '#ffc54a');
    }
  return { map: toTexture(c), emissiveMap: toTexture(e) };
}

// آجر با بافت هزارباف (لوزی‌های فرورفته) + چند آجر لعاب‌دار
function makeBrick(size = 512) {
  const rows = 32, perRow = 16;
  const bh = size / rows, bw = size / perRow, mortar = Math.max(2, Math.round(size / 200));
  const n = fbmField(size, 16, 4, 77);
  const rng = mulberry32(91);
  const tone = new Float32Array(rows * perRow * 2);
  for (let i = 0; i < tone.length; i++) tone[i] = rng();
  const h = new Float32Array(size * size), rough = new Float32Array(size * size);
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const r = Math.floor(y / bh);
    const off = (r % 2) * bw * 0.5;
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const xx = (x + off) % size;
      const col = Math.floor(xx / bw);
      const fx = xx - col * bw, fy = y - r * bh;
      const edge = Math.min(fx, fy, bw - fx, bh - fy);
      const isMortar = edge < mortar * 0.5;
      // هزارباف: لوزی روی شبکهٔ نیم‌آجری
      const hx = col * 2 + (r % 2);
      const dd = Math.abs((((hx % 8) + 8) % 8) - 4) + Math.abs((r % 8) - 4);
      const recess = dd === 4;
      const glaze = dd === 0 && tone[(r * perRow + col) % tone.length] < 0.7;
      const t = tone[(r * perRow + col) % tone.length];
      const nn = n[i];
      let R, G, B, H, RO;
      if (isMortar) {
        R = 196; G = 178; B = 150;
        H = 0.05 + nn * 0.05; RO = 0.95;
      } else if (glaze) {
        R = 38 + nn * 30; G = 150 + nn * 40; B = 158 + nn * 40;
        H = 0.92; RO = 0.3;
      } else {
        const k = (0.8 + t * 0.32) * (0.86 + nn * 0.28) * (recess ? 0.72 : 1);
        R = 200 * k; G = 142 * k; B = 98 * k;
        if (t > 0.92) { R *= 0.82; G *= 0.75; B *= 0.72; } // آجر سوخته
        const soft = Math.min(1, edge / (mortar * 1.6));
        H = (recess ? 0.5 : 0.9) * (0.75 + 0.25 * soft) + nn * 0.08;
        RO = 0.82 + nn * 0.15;
      }
      d[i * 4] = Math.min(255, R);
      d[i * 4 + 1] = Math.min(255, G);
      d[i * 4 + 2] = Math.min(255, B);
      d[i * 4 + 3] = 255;
      h[i] = H;
      rough[i] = RO;
    }
  }
  ctx.putImageData(img, 0, 0);
  const rc = canvas(size);
  const rctx = rc.getContext('2d');
  const rimg = rctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = rough[i] * 255;
    rimg.data[i * 4] = v; rimg.data[i * 4 + 1] = v; rimg.data[i * 4 + 2] = v; rimg.data[i * 4 + 3] = 255;
  }
  rctx.putImageData(rimg, 0, 0);
  return { map: toTexture(c), normalMap: toTexture(heightToNormal(h, size, 3.2), { srgb: false }), roughnessMap: toTexture(rc, { srgb: false }) };
}

// کاه‌گل: نویز نرم + رشته‌های کاه
function makeAdobe(size = 512) {
  const n = fbmField(size, 6, 5, 131);
  const n2 = fbmField(size, 32, 2, 177);
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const h = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const k = 0.82 + n[i] * 0.3 - (n2[i] > 0.7 ? 0.06 : 0);
    img.data[i * 4] = Math.min(255, 214 * k);
    img.data[i * 4 + 1] = Math.min(255, 178 * k);
    img.data[i * 4 + 2] = Math.min(255, 134 * k);
    img.data[i * 4 + 3] = 255;
    h[i] = n[i] * 0.7 + n2[i] * 0.3;
  }
  ctx.putImageData(img, 0, 0);
  const rng = mulberry32(5150);
  ctx.lineCap = 'round';
  for (let i = 0; i < 1400; i++) {
    const x = rng() * size, y = rng() * size, a = rng() * TAU, l = 3 + rng() * 9;
    ctx.strokeStyle = rng() < 0.6 ? `rgba(240,212,150,${0.25 + rng() * 0.3})` : `rgba(120,90,55,${0.15 + rng() * 0.2})`;
    ctx.lineWidth = 0.8 + rng() * 0.8;
    for (const [ox, oy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) {
      ctx.beginPath();
      ctx.moveTo(x + ox, y + oy);
      ctx.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
      ctx.stroke();
    }
  }
  return { map: toTexture(c), normalMap: toTexture(heightToNormal(h, size, 2.2), { srgb: false }) };
}

export function makePersiaAssets() {
  return { tile: makeGirih(512), brick: makeBrick(512), adobe: makeAdobe(512) };
}
let defaultAssetsCache = null;
const defaultAssets = () => defaultAssetsCache || (defaultAssetsCache = makePersiaAssets());

// ================= متریال ستون و سکو =================
// ستون آجری برای زیر سکوها؛ UV جهانی: هر ۸ متر یک تکرار (همان columnUV در course.js برای سبک‌های غیر building)
export function persiaColumnMaterial(theme, assets) {
  const A = assets && assets.brick ? assets : defaultAssets();
  const look = (CFG[theme && theme.id] || CFG.persia1).look;
  return new THREE.MeshStandardMaterial({
    map: A.brick.map, normalMap: A.brick.normalMap, roughnessMap: A.brick.roughnessMap,
    color: look.column, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1.1, 1.1), envMapIntensity: 0.6,
  });
}
export function persiaColumnUV(geo, tile = 8) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const horiz = Math.abs(nor.getX(i)) > Math.abs(nor.getZ(i)) ? pos.getZ(i) : pos.getX(i);
    uv.setXY(i, horiz / tile, pos.getY(i) / tile);
  }
  uv.needsUpdate = true;
}

const PLATFORM_LOOKS = {
  persia1: { colors: ['#2fb3ad', '#f1e6cf', '#2b86b0', '#e8d2a4'], trim: '#ffc94a', rough: 0.38, metal: 0.08, trimBoost: 1.8 },
  persia2: { colors: ['#e6c89c', '#d9b27e', '#3aaabb', '#efdcb8'], trim: '#ffd36a', rough: 0.62, metal: 0.02, trimBoost: 1.5 },
  persia3: { colors: ['#b8563c', '#e8c27c', '#2f8a96', '#7a3a52'], trim: '#ffb347', rough: 0.45, metal: 0.1, trimBoost: 2.2 },
  persia4: { colors: ['#c87850', '#e9d5ad', '#2f9ea2', '#b0603e'], trim: '#ffc35a', rough: 0.55, metal: 0.05, trimBoost: 1.8 },
  persia5: { colors: ['#f3eedb', '#86c9a6', '#e9aaa2', '#d9e7b8'], trim: '#ffd76a', rough: 0.4, metal: 0.05, trimBoost: 1.6 },
};
// ظاهر پیشنهادی سکوها: کاشی‌رنگ با لبهٔ طلایی (هم‌شکل PALETTES)
export function persiaPlatformLook(theme) {
  const p = PLATFORM_LOOKS[theme && theme.id];
  return p ? { ...p, colors: [...p.colors] } : null;
}

// ================= هندسه‌ها =================
function setMat(geo, f) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const a = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++)
    a[i] = typeof f === 'number' ? f : f(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i));
  geo.setAttribute('aMat', new THREE.BufferAttribute(a, 1));
  return geo;
}
const KEEP = ['position', 'normal', 'uv', 'aMat'];
function mergeAll(list) {
  const indexed = list.every((g) => g.index);
  const parts = list.map((g) => {
    const x = indexed ? g : g.index ? g.toNonIndexed() : g;
    if (x !== g) g.dispose();
    for (const k of Object.keys(x.attributes)) if (!KEEP.includes(k)) x.deleteAttribute(k);
    if (!x.attributes.uv) x.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(x.attributes.position.count * 2), 2));
    x.clearGroups();
    return x;
  });
  const out = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  out.computeBoundingSphere();
  return out;
}
// لِیث با UV طول‌قوس؛ uMul: تکرار دور، vMul: ضریب طول قوس (null = کسری ۰..۱)
function lathe(points, segs, mat, uMul = 1, vMul = null) {
  const g = new THREE.LatheGeometry(points, segs);
  const n = points.length;
  const acc = [0];
  for (let j = 1; j < n; j++) acc.push(acc[j - 1] + points[j].distanceTo(points[j - 1]));
  const total = acc[n - 1] || 1;
  const uv = g.attributes.uv;
  for (let i = 0; i <= segs; i++)
    for (let j = 0; j < n; j++) uv.setXY(i * n + j, (i / segs) * uMul, vMul === null ? acc[j] / total : acc[j] * vMul);
  return setMat(g, mat);
}
function cylUV(g, r, uScale, vScale) {
  // تبدیل UV استوانه به متر محلی (طول قوس، ارتفاع)
  const uv = g.attributes.uv, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * TAU * r * uScale, pos.getY(i) * vScale);
  return g;
}
function archPoints(w, hs, R, y0, n = 14) {
  const hw = w / 2;
  const hA = Math.sqrt(R * R - (R - hw) * (R - hw));
  const pts = [V2(-hw, y0), V2(-hw, hs)];
  const cxL = -hw + R, thA = Math.atan2(hA, -cxL);
  for (let i = 1; i <= n; i++) {
    const t = Math.PI + (thA - Math.PI) * (i / n);
    pts.push(V2(cxL + R * Math.cos(t), hs + R * Math.sin(t)));
  }
  const cxR = hw - R, thB = Math.atan2(hA, -cxR);
  for (let i = 1; i <= n; i++) {
    const t = thB * (1 - i / n);
    pts.push(V2(cxR + R * Math.cos(t), hs + R * Math.sin(t)));
  }
  pts.push(V2(hw, y0));
  return pts;
}
function pointedProfile(r = 1, hMul = 1, y0 = 0, n = 22, R = 1.62) {
  const tmax = Math.acos((R - 1) / R);
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * tmax;
    let x = R * Math.cos(t) - (R - 1);
    x *= 1 + 0.05 * Math.sin((i / n) * Math.PI);
    pts.push(V2(Math.max(0, x) * r, y0 + R * Math.sin(t) * r * hMul));
  }
  pts[n].x = 0;
  return pts;
}
function onionProfile(y0 = 0) {
  const ctrl = [[1.0, 0], [1.1, 0.12], [1.2, 0.36], [1.16, 0.62], [0.98, 0.9], [0.66, 1.2], [0.36, 1.48], [0.15, 1.72], [0.05, 1.88], [0.0, 1.98]];
  const curve = new THREE.SplineCurve(ctrl.map(([x, y]) => V2(x, y)));
  const pts = curve.getPoints(18).map((p) => V2(Math.max(0, p.x), p.y + y0));
  pts[pts.length - 1].x = 0;
  return pts;
}
function finial(top, scale, segs = 8) {
  const pr = [[0, -0.02], [0.07, 0], [0.075, 0.05], [0.03, 0.075], [0.085, 0.13], [0.095, 0.18], [0.085, 0.23], [0.03, 0.27], [0.055, 0.31], [0.06, 0.34], [0.025, 0.37], [0.012, 0.46], [0, 0.6]];
  return lathe(pr.map(([x, y]) => V2(x * scale, top + y * scale)), segs, M.GOLD);
}
const FINIAL_H = 0.6;

// گنبد روی گریو (ساقه)؛ شعاع گریو ۱
function domeGeometry(kind, seg = 20) {
  const drum = new THREE.CylinderGeometry(1, 1, 1.1, seg, 1, true);
  drum.translate(0, 0.55, 0);
  setMat(drum, M.DRUM);
  const ledge = lathe([V2(0.98, 1.1), V2(1.09, 1.12), V2(1.09, 1.19), V2(1.0, 1.22)], seg, M.STONE);
  const prof = kind === 'onion' ? onionProfile(1.2) : pointedProfile(1, 1, 1.2, 16);
  const shell = lathe(prof, seg, M.DOME);
  const top = prof[prof.length - 1].y;
  return { geo: mergeAll([drum, ledge, shell, finial(top, 1)]), top: top + FINIAL_H };
}

// مناره: پاشنه، بدنهٔ آجری با کمربند کاشی، گلدسته (بالکن مقرنس)، کلاهک و تیرک طلایی
function minaretGeometry() {
  const plinth = new THREE.CylinderGeometry(1.42, 1.52, 4, 8);
  plinth.translate(0, 2, 0);
  setMat(plinth, M.STONE);
  const shaft = new THREE.CylinderGeometry(0.86, 1.06, 28, 16, 1, true);
  shaft.translate(0, 18, 0);
  cylUV(shaft, 0.96, 1, 1);
  setMat(shaft, M.MINARET);
  const balc = lathe([V2(0.86, 31.8), V2(0.98, 32.3), V2(0.98, 32.7), V2(1.18, 33.1), V2(1.18, 33.5), V2(1.42, 34.0), V2(1.5, 34.25), V2(1.5, 35.25), V2(1.38, 35.3), V2(0.72, 35.32)], 16, M.TILE, 3, 1 / 2.6);
  const rail = new THREE.CylinderGeometry(1.5, 1.5, 0.95, 16, 1, true);
  rail.translate(0, 35.75, 0);
  cylUV(rail, 1.5, 1 / 2.6, 1 / 2.6);
  setMat(rail, M.TILE);
  const upper = new THREE.CylinderGeometry(0.72, 0.72, 5.4, 14, 1, true);
  upper.translate(0, 38.0, 0);
  cylUV(upper, 0.72, 1 / 2.4, 1 / 2.4);
  setMat(upper, M.TILE);
  const capRing = lathe([V2(0.72, 40.6), V2(0.92, 40.75), V2(0.92, 40.95), V2(0.8, 41.0)], 14, M.STONE);
  const capProf = pointedProfile(0.8, 1.15, 41.0, 14);
  const cap = lathe(capProf, 14, M.DOME);
  const top = capProf[capProf.length - 1].y;
  return { geo: mergeAll([plinth, shaft, balc, rail, upper, capRing, cap, finial(top, 1.6)]), top: top + FINIAL_H * 1.6, balcony: 35.3 };
}

// ایوان: پیشطاق با طاق جناغی و رواق عمیق؛ عرض ۱، جلو رو به +Z، پایه در y=0
function iwanGeometry() {
  const outer = new THREE.Shape([V2(-0.5, 0), V2(0.5, 0), V2(0.5, IW.H), V2(-0.5, IW.H)]);
  outer.holes.push(new THREE.Path(archPoints(IW.W, IW.HS, IW.R, IW.Y0, 18)));
  const frame = new THREE.ExtrudeGeometry(outer, { depth: IW.D, bevelEnabled: false, steps: 1, curveSegments: 1 });
  frame.translate(0, 0, -IW.D);
  setMat(frame, (x, y, z, nx, ny, nz) => {
    if (nz > 0.9) return M.IWAN;
    if (nz < -0.9) return M.BRICK;
    if (Math.abs(x) > 0.499 || y > IW.H - 0.001 || y < 0.001) return M.BRICK;
    return ny > 0.9 ? M.STONE : M.RECESS;
  });
  const back = new THREE.ShapeGeometry(new THREE.Shape(archPoints(IW.W, IW.HS, IW.R, IW.Y0, 18)));
  back.translate(0, 0, -IW.D + 0.012);
  setMat(back, M.IWANBACK);
  return mergeAll([frame, back]);
}

// پل آجری دو طبقه با ۹ دهانه، آبشکن، جان‌پناه و کوشک میانی (واحد: متر)
const BRIDGE = { L: 120, H: 15, W: 12 };
function bridgeGeometry() {
  const { L, H, W } = BRIDGE;
  const shape = new THREE.Shape([V2(-L / 2, 0), V2(L / 2, 0), V2(L / 2, H), V2(-L / 2, H)]);
  const lower = [], upper = [];
  for (let k = 0; k < 9; k++) {
    const cx = -48 + k * 12;
    lower.push(cx);
    shape.holes.push(new THREE.Path(archPoints(8.2, 3.8, 8.2 * 0.74, 0.25, 12).map((p) => V2(p.x + cx, p.y))));
  }
  const gp = 108 / 34;
  for (let k = 0; k < 34; k++) {
    const cx = -54 + gp * (k + 0.5);
    upper.push(cx);
    shape.holes.push(new THREE.Path(archPoints(1.9, 11.4, 1.4, 10.3, 6).map((p) => V2(p.x + cx, p.y))));
  }
  const body = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false, steps: 1, curveSegments: 1 });
  body.translate(0, 0, -W / 2);
  setMat(body, (x, y, z, nx, ny, nz) => {
    if (Math.abs(nz) > 0.9) return M.BRICK;
    const outerWall = Math.abs(x) > L / 2 - 0.01 || y < 0.01 || y > H - 0.01;
    if (outerWall) return y > H - 0.01 && ny > 0.9 ? M.STONE : M.BRICK;
    return M.SOFFIT;
  });
  const parts = [body];
  for (let k = 0; k < 8; k++) {
    const x = -42 + k * 12;
    for (const sz of [-1, 1]) {
      const cw = new THREE.CylinderGeometry(1.7, 1.7, 7, 4);
      cw.translate(x, 3.5, sz * W / 2);
      parts.push(setMat(cw, M.BRICK));
      const cap = new THREE.ConeGeometry(1.7, 2.2, 4);
      cap.translate(x, 8.1, sz * W / 2);
      parts.push(setMat(cap, M.BRICK));
    }
  }
  for (const sz of [-1, 1]) {
    const par = new THREE.BoxGeometry(L, 0.8, 0.5);
    par.translate(0, H + 0.4, sz * (W / 2 - 0.25));
    parts.push(setMat(par, M.BRICK));
    for (let x = -L / 2 + 1.2; x < L / 2 - 1; x += 2.4) {
      const mer = new THREE.BoxGeometry(1.0, 0.7, 0.5);
      mer.translate(x, H + 1.15, sz * (W / 2 - 0.25));
      parts.push(setMat(mer, M.BRICK));
    }
  }
  for (const sx of [-1, 1]) {
    const tw = new THREE.BoxGeometry(7, H + 5, W + 2.4);
    tw.translate(sx * (L / 2 + 3.5), (H + 5) / 2, 0);
    parts.push(setMat(tw, (x, y, z, nx, ny) => (ny > 0.9 ? M.STONE : M.BRICK)));
  }
  const pav = new THREE.BoxGeometry(9, 5, 9);
  pav.translate(0, H + 2.5, 0);
  parts.push(setMat(pav, (x, y, z, nx, ny) => (ny > 0.9 ? M.STONE : M.BRICK)));
  const dp = pointedProfile(3.6, 1, H + 5, 14);
  parts.push(lathe(dp, 16, M.DOME));
  parts.push(finial(dp[dp.length - 1].y, 3));
  return { geo: mergeAll(parts), upper, lower };
}

// بادگیر: بدنه، کلاهک دریچه‌دار و تیغه‌های گوشه (پایه ۱×۱، ارتفاع ۱)
function windGeometry() {
  const shaft = new THREE.BoxGeometry(1, 0.72, 1);
  shaft.translate(0, 0.36, 0);
  setMat(shaft, M.ADOBE);
  const head = new THREE.BoxGeometry(1.12, 0.28, 1.12);
  head.translate(0, 0.86, 0);
  setMat(head, (x, y, z, nx, ny) => (Math.abs(ny) > 0.5 ? M.ADOBE : M.VENT));
  const cap = new THREE.BoxGeometry(1.24, 0.035, 1.24);
  cap.translate(0, 1.0175, 0);
  setMat(cap, M.ADOBE);
  const parts = [shaft, head, cap];
  for (const [x, z] of [[-0.52, -0.52], [0.52, -0.52], [-0.52, 0.52], [0.52, 0.52], [0, -0.55], [0, 0.55], [-0.55, 0], [0.55, 0]]) {
    const corner = x !== 0 && z !== 0;
    const b = new THREE.BoxGeometry(corner ? 0.16 : 0.1, corner ? 0.14 : 0.08, corner ? 0.16 : 0.1);
    b.translate(x, 1.035 + (corner ? 0.07 : 0.04), z);
    parts.push(setMat(b, M.ADOBE));
  }
  return mergeAll(parts);
}

// چشمهٔ بازار: یک دهانهٔ مکعبی با گنبد کوچک و روزن نورانی (پایه ۱×۱)
function bayGeometry() {
  const body = new THREE.BoxGeometry(1, 0.72, 1);
  body.translate(0, 0.36, 0);
  setMat(body, (x, y, z, nx, ny) => (ny > 0.5 ? M.ROOF : M.SHOP));
  const dp = pointedProfile(0.38, 0.62, 0.72, 7);
  const dome = lathe(dp, 11, M.BAZDOME);
  const top = dp[dp.length - 1].y;
  const ocu = new THREE.CylinderGeometry(0.055, 0.07, 0.07, 6, 1, true);
  ocu.translate(0, top - 0.005, 0);
  setMat(ocu, M.GLASS);
  return { geo: mergeAll([body, dome, ocu]), top: top + 0.03 };
}

// فانوس آویز؛ مبدأ = قلاب بالایی
function lanternGeometry() {
  const chain = new THREE.CylinderGeometry(0.014, 0.014, 0.55, 3, 1, true);
  chain.translate(0, -0.275, 0);
  const knob = new THREE.OctahedronGeometry(0.055, 0);
  knob.translate(0, -0.55, 0);
  const cap = new THREE.ConeGeometry(0.31, 0.26, 8);
  cap.translate(0, -0.68, 0);
  const body = new THREE.CylinderGeometry(0.25, 0.2, 0.5, 8, 1, true);
  body.translate(0, -1.06, 0);
  const bottom = new THREE.ConeGeometry(0.2, 0.22, 8);
  bottom.rotateX(Math.PI);
  bottom.translate(0, -1.42, 0);
  const drip = new THREE.OctahedronGeometry(0.04, 0);
  drip.translate(0, -1.56, 0);
  [chain, knob, cap, bottom, drip].forEach((g) => setMat(g, M.BRASS));
  setMat(body, M.GLASS);
  return mergeAll([chain, knob, cap, body, bottom, drip]);
}
const LANTERN_GLOW_Y = -1.06;

// سرو: شعلهٔ کشیده با نویز رأسی؛ ارتفاع ۱
function cypressGeometry() {
  const segs = 7;
  const trunk = lathe([V2(0.035, 0), V2(0.035, 0.07)], segs, M.WOOD);
  const pts = [V2(0.0, 0.05)];
  for (let i = 0; i <= 9; i++) {
    const u = i / 9;
    const r = 0.17 * Math.pow(1 - u, 0.85) * Math.min(1, 0.55 + u * 3.2);
    pts.push(V2(Math.max(0, r), 0.06 + u * 0.94));
  }
  const leaf = new THREE.LatheGeometry(pts, segs);
  const pos = leaf.attributes.position;
  const vr = mulberry32(808);
  const jit = [];
  for (let i = 0; i < segs * pts.length; i++) jit.push(1 + (vr() - 0.5) * 0.28);
  for (let i = 0; i <= segs; i++)
    for (let j = 0; j < pts.length; j++) {
      const k = i * pts.length + j;
      const f = jit[(i % segs) * pts.length + j];
      pos.setXYZ(k, pos.getX(k) * f, pos.getY(k), pos.getZ(k) * f);
    }
  leaf.computeVertexNormals();
  setMat(leaf, M.LEAF);
  return mergeAll([trunk, leaf]);
}

// ================= شیدرها =================
const ARCH_VERT = /* glsl */ `
  attribute float aMat;
  attribute float aStyle;
  varying vec3 vWorld; varying vec3 vN; varying vec3 vObjN; varying vec3 vLocal; varying vec3 vScale; varying vec3 vTint;
  varying vec2 vUv; varying float vMat; varying float vStyle; varying float vRnd;
  void main(){
    mat4 im = instanceMatrix;
    vec4 w = modelMatrix * im * vec4(position, 1.0);
    vWorld = w.xyz;
    vScale = vec3(length(im[0].xyz), length(im[1].xyz), length(im[2].xyz));
    vec3 n = normal / (vScale * vScale);
    vN = normalize(mat3(modelMatrix) * (mat3(im) * n));
    vObjN = normal; vLocal = position; vUv = uv;
    vMat = aMat; vStyle = aStyle;
    #ifdef USE_INSTANCING_COLOR
      vTint = instanceColor;
    #else
      vTint = vec3(1.0);
    #endif
    // عدد تصادفی هر نمونه، کوانتیده تا نویز درون‌یابی در هش‌های پشت‌سرهم بزرگ نشود
    vRnd = floor(fract(sin(dot(floor(im[3].xyz * 4.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 255.0) / 255.0;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const ARCH_FRAG = /* glsl */ `
  uniform vec3 uFogColor, uSunDir, uSunColor, uHemiSky, uHemiGround;
  uniform float uFogDensity, uTime, uNight;
  uniform sampler2D uTile, uTileE, uBrick, uBrickN, uAdobe;
  uniform vec3 uAdobeC, uBrickC, uStoneC, uLeafC, uWinC, uRecessC, uGoldC, uSkyTop, uSkyHor, uTileC, uBazC;
  uniform float uLit, uGround;
  varying vec3 vWorld; varying vec3 vN; varying vec3 vObjN; varying vec3 vLocal; varying vec3 vScale; varying vec3 vTint;
  varying vec2 vUv; varying float vMat; varying float vStyle; varying float vRnd;
  ${NOISE_GLSL}
  const vec3 LAPIS = vec3(0.035, 0.085, 0.33);
  const vec3 TURQ = vec3(0.05, 0.42, 0.47);
  const vec3 CREAM = vec3(0.86, 0.80, 0.66);
  const float IW_W = ${IW.W.toFixed(4)}, IW_HS = ${IW.HS.toFixed(4)}, IW_R = ${IW.R.toFixed(4)}, IW_Y0 = ${IW.Y0.toFixed(4)}, IW_H = ${IW.H.toFixed(4)};

  // فاصلهٔ علامت‌دار تا دهانهٔ طاق جناغی (منفی = داخل)
  float archSD(vec2 p, float w, float hs, float R){
    float hw = 0.5 * w;
    float side = max(abs(p.x) - hw, -p.y);
    if (p.y < hs) return side;
    float d1 = length(p - vec2(-hw + R, hs)) - R;
    float d2 = length(p - vec2(hw - R, hs)) - R;
    return max(max(d1, d2), -p.y);
  }
  vec2 planeUV(vec3 p, vec3 n){
    vec3 a = abs(n);
    if (a.y > a.x && a.y > a.z) return p.xz;
    if (a.x > a.z) return vec2(p.z, p.y);
    return vec2(p.x, p.y);
  }
  vec3 perturb(vec3 N, vec3 pos, vec2 uv, vec3 mapN){
    vec3 q0 = dFdx(pos), q1 = dFdy(pos);
    vec2 st0 = dFdx(uv), st1 = dFdy(uv);
    vec3 q1p = cross(q1, N), q0p = cross(N, q0);
    vec3 T = q1p * st0.x + q0p * st1.x;
    vec3 B = q1p * st0.y + q0p * st1.y;
    float det = max(dot(T, T), dot(B, B));
    float sc = det == 0.0 ? 0.0 : inversesqrt(det);
    return normalize(T * (mapN.x * sc) + B * (mapN.y * sc) + N * mapN.z);
  }
  // نوار کتیبه‌مانند انتزاعی (خط واقعی نیست): p.x در امتداد نوار، p.y بین ۰ و ۱
  float script(vec2 p){
    // خط بنایی انتزاعی: کرسی پیوسته، ساقه‌های بلند و کوتاه، سرکش و حلقه‌های چهارگوش
    float cw = 0.46, sw = 0.12, sx = sw / cw;
    float x = p.x / cw;
    float cell = floor(x), fx = fract(x), y = p.y;
    float h = hash12(vec2(cell, 7.0)), h2 = hash12(vec2(cell, 19.0));
    float gap = step(0.9, hash12(vec2(floor(cell / 3.0), 3.0))) * step(0.5, fract(cell / 3.0));
    float base = step(0.12, y) * step(y, 0.12 + sw) * (1.0 - gap);
    float top = h > 0.5 ? 0.88 : (h > 0.22 ? 0.5 : 0.12);
    float stem = step(0.12, fx) * step(fx, 0.12 + sx) * step(0.12, y) * step(y, top);
    float flag = step(0.5, h) * step(0.12, fx) * step(fx, 0.12 + sx * 2.4) * step(top - sw, y) * step(y, top);
    float outer = step(0.5, fx) * step(fx, 0.9) * step(0.12, y) * step(y, 0.44);
    float inner = step(0.5 + sx, fx) * step(fx, 0.9 - sx) * step(0.12 + sw, y) * step(y, 0.44 - sw);
    float loop = step(0.72, h2) * outer * (1.0 - inner);
    float dt = step(0.86, h2) * step(abs(fx - 0.7), sx * 0.7) * step(abs(y - 0.7), sw * 0.6);
    return clamp(base + stem + flag + loop + dt, 0.0, 1.0) * (1.0 - gap * (1.0 - step(0.12 + sw, y)));
  }
  vec3 tileTex(vec2 uv, out float ln){
    ln = texture2D(uTileE, uv).r;
    return texture2D(uTile, uv).rgb * uTileC;
  }
  vec3 lapisBand(float u, float v){
    return mix(LAPIS, CREAM * 1.08, script(vec2(u, v)));
  }

  void main(){
    vec3 N = normalize(vN);
    vec3 V = normalize(cameraPosition - vWorld);
    float dist = length(cameraPosition - vWorld);
    int mi = int(vMat + 0.5);
    float rid = floor(vRnd * 255.0 + 0.5);
    int si = int(vStyle + 0.5);
    float night = uNight;
    float glowK = 0.2 + night * 2.2;
    vec3 alb = vec3(0.6);
    vec3 emis = vec3(0.0);
    float spec = 0.04, shin = 12.0, refl = 0.0, ao = 1.0, metal = 0.0;
    vec2 pw = planeUV(vWorld, N);

    if (mi == 0) {
      // بام: کاه‌گل / چمن باغ / سنگفرش
      if (si == 4) {
        float n = fbm(vWorld.xz * 0.12);
        alb = uLeafC * vec3(1.25, 1.45, 1.0) * (0.62 + n * 0.7);
        vec2 cell = floor(vWorld.xz * 0.45);
        float fl = step(0.86, hash12(cell)) * step(length(fract(vWorld.xz * 0.45) - 0.5), 0.32);
        vec3 fc = mix(vec3(0.95, 0.38, 0.5), vec3(0.98, 0.86, 0.36), hash12(cell + 3.0));
        alb = mix(alb, fc, fl);
      } else if (si == 2) {
        vec2 gg = vWorld.xz / 1.6;
        vec2 f = abs(fract(gg) - 0.5);
        float joint = smoothstep(0.45, 0.5, max(f.x, f.y));
        alb = uStoneC * (0.86 + 0.14 * hash12(floor(gg))) * (1.0 - joint * 0.35);
        // نقش لوزی کف حیاط
        vec2 dg = vWorld.xz / 6.4;
        float dd = abs(fract(dg.x + dg.y) - 0.5) + abs(fract(dg.x - dg.y) - 0.5);
        alb *= 1.0 - smoothstep(0.08, 0.02, abs(dd - 0.5)) * 0.25;
      } else {
        alb = texture2D(uAdobe, vWorld.xz / 7.0).rgb * uAdobeC * vTint * 1.04;
      }
    } else if (mi == 1 || mi == 16) {
      vec2 buv = pw / 8.0;
      alb = texture2D(uBrick, buv).rgb * uBrickC;
      N = perturb(N, vWorld, buv, texture2D(uBrickN, buv).xyz * 2.0 - 1.0);
      if (mi == 16) { alb *= 0.62; ao = 0.6; emis += uWinC * night * 0.04; }
    } else if (mi == 2) {
      float ln; vec3 t = tileTex(vUv, ln);
      alb = t;
      spec = 0.5; shin = 70.0; refl = 0.3;
      emis += uGoldC * ln * night * 0.35;
    } else if (mi == 3) {
      // گنبد: کاشی فیروزه / لاجورد / آجر / کاه‌گل / طلا / شیری
      vec2 tuv = vec2(vUv.x * 14.0, vUv.y * 4.6);
      float ln; vec3 t = tileTex(tuv, ln);
      float lum = dot(t, vec3(0.3, 0.55, 0.15));
      bool tiled = (si == 0 || si == 1 || si == 5);
      float pat = dot(t, vec3(0.333));
      if (si == 0) alb = mix(mix(TURQ * 1.25 * (0.55 + pat * 0.95), t, 0.3) * vTint, CREAM * 1.1, ln * 0.85);
      else if (si == 1) alb = mix(mix(LAPIS * 1.5 * (0.6 + pat * 1.1), t * vec3(0.42, 0.46, 1.05), 0.3) * vTint, CREAM * 1.1, ln * 0.85);
      else if (si == 5) alb = mix(mix(LAPIS * 1.6, CREAM, smoothstep(0.25, 0.5, lum)), vec3(0.95, 0.92, 0.85), ln * 0.7);
      else if (si == 2) {
        vec2 b = vec2(vUv.x * 10.0, vUv.y * 3.2);
        alb = texture2D(uBrick, b).rgb * uBrickC;
      } else if (si == 3) {
        alb = texture2D(uAdobe, vec2(vUv.x * 6.0, vUv.y * 2.5)).rgb * uAdobeC * 1.05;
      } else {
        alb = uGoldC * (0.7 + 0.3 * ln);
        metal = 1.0; spec = 1.3; shin = 110.0; refl = 0.9;
        emis += uGoldC * (0.08 + ln * (0.15 + night * 0.6));
      }
      if (tiled) { spec = 0.65; shin = 85.0; refl = 0.38; emis += uGoldC * ln * night * 0.3; }
      float v = vUv.y;
      if (tiled && v < 0.085) {
        if (v < 0.012 || v > 0.072) { alb = uGoldC * 0.9; metal = 1.0; }
        else alb = lapisBand(vUv.x * 70.0, (v - 0.012) / 0.06);
      } else if (si == 2 && v < 0.06) alb = TURQ * 1.2;
      // رگه‌های طلایی گنبد طلا
      if (si == 4) alb *= 0.85 + 0.15 * step(0.08, abs(fract(vUv.x * 24.0) - 0.5));
    } else if (mi == 4) {
      alb = uGoldC; metal = 1.0; spec = 1.6; shin = 90.0; refl = 1.0;
      if (si == 2 || si == 3) { alb = uGoldC * 0.45; spec = 0.6; refl = 0.4; }
      else emis += uGoldC * (0.35 + night * 1.6);
    } else if (mi == 5) {
      // درون رواق ایوان
      float ln; vec3 t = tileTex(pw / 2.4, ln);
      alb = mix(uRecessC, t * 0.5, 0.45);
      ao = 0.5; spec = 0.3; shin = 40.0;
      emis += uWinC * night * 0.05 + uGoldC * ln * night * 0.12;
    } else if (mi == 6) {
      // شیشهٔ فانوس / روزن
      vec2 gg = vec2(vUv.x * 8.0, vUv.y * 4.0);
      vec2 f = abs(fract(gg) - 0.5);
      float lattice = smoothstep(0.36, 0.46, max(f.x, f.y));
      float flick = 0.86 + 0.14 * sin(uTime * 6.3 + vRnd * 40.0) * sin(uTime * 2.1 + vRnd * 9.0);
      // فانوس‌ها (سبک ۹) رنگ خودشان را دارند؛ روزن‌ها نور گرم پنجره
      bool lamp = si == 9;
      vec3 gcol = lamp ? vTint : uWinC;
      alb = gcol * 0.35;
      emis += gcol * (lamp ? (0.3 + night * 3.0) : (0.08 + night * 1.1)) * flick * (1.0 - lattice * 0.8);
      spec = 0.4; shin = 30.0;
    } else if (mi == 7) {
      // برگ سرو
      float n = fbm(vWorld.xz * 0.9 + vWorld.y * 0.55);
      float n2 = vnoise(vec2(vWorld.x + vWorld.z, vWorld.y) * 3.1);
      alb = uLeafC * vTint * (0.55 + n * 0.75) * (0.8 + 0.4 * n2);
      ao = mix(0.55, 1.05, clamp(vLocal.y * 1.2, 0.0, 1.0));
      spec = 0.03;
    } else if (mi == 8) {
      alb = vec3(0.2, 0.12, 0.07);
    } else if (mi == 9 || mi == 19) {
      // نمای جعبه‌ها (ساختمان، خانه، دیوار، سنگ، بازار)
      vec3 on = vObjN;
      float fu, fw;
      if (abs(on.x) > 0.5) { fu = vLocal.z * vScale.z; fw = vScale.z; } else { fu = vLocal.x * vScale.x; fw = vScale.x; }
      float fv = vLocal.y * vScale.y, fh = vScale.y;
      vec2 fp = vec2(fu, fv);
      bool brick = (si == 0 || si == 3 || si == 7);
      vec3 wall;
      if (mi == 19) {
        // دیوار بازار با حجره‌های طاق‌دار رو به خیابان
        wall = si == 1 ? texture2D(uBrick, pw / 8.0).rgb * uBrickC : texture2D(uAdobe, pw / 6.0).rgb * uAdobeC;
        wall *= vTint;
        alb = wall;
        if (abs(on.z) > 0.5) {
          vec2 p = vec2(vLocal.x, vLocal.y);
          float d = archSD(p, 0.66, 0.34, 0.38);
          float h = hash12(vec2(rid, 17.0));
          if (d < 0.0) {
            // حجره: فضای تاریک گرم، کالاهای رنگی پایین و نور چراغ از بالا
            float gx = floor(p.x * 9.0 + h * 7.0);
            float gh = hash12(vec2(gx, rid + 3.0));
            vec3 goods = 0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + gh));
            goods = mix(vec3(0.42, 0.26, 0.14), goods, 0.5);
            float pile = step(p.y, 0.07 + 0.1 * gh) * step(0.3, gh);
            float lit = step(0.15, h);
            float lamp = (0.03 + night * 0.75) * lit * (0.25 + 0.75 * smoothstep(0.04, 0.45, p.y));
            alb = mix(vec3(0.07, 0.045, 0.03), goods * 0.5, pile);
            emis += mix(uWinC * lamp, goods * lamp * 0.6, pile);
            ao = 0.75;
          } else if (d < 0.035) alb = vec3(0.9, 0.85, 0.74);
          if (p.y > 0.64) {
            float ln; vec3 t = tileTex(vec2(vLocal.x * 2.0, p.y * 2.0), ln);
            alb = p.y > 0.7 ? wall * 0.85 : t;
          }
        }
      } else if (si == 2 || si == 4) {
        vec2 gg = fp / vec2(1.4, 0.7);
        gg.x += floor(gg.y) * 0.5;
        vec2 f = abs(fract(gg) - 0.5);
        float joint = smoothstep(0.44, 0.5, max(f.x * 0.98, f.y));
        alb = uStoneC * (0.84 + 0.16 * hash12(floor(gg))) * (1.0 - joint * 0.3);
      } else {
        if (brick) {
          vec2 buv = fp / 8.0;
          wall = texture2D(uBrick, buv).rgb * uBrickC;
          N = perturb(N, vWorld, buv, texture2D(uBrickN, buv).xyz * 2.0 - 1.0);
        } else {
          wall = texture2D(uAdobe, fp / 6.0).rgb * uAdobeC;
        }
        wall *= vTint;
        alb = wall;
        bool house = (si == 1 || si == 7);
        float plinth = house ? 0.45 : 1.1;
        if (fv < plinth) alb = uStoneC * 0.82 * (0.9 + 0.1 * hash12(floor(fp / vec2(1.2, 0.6))));
        float bayW = house ? 3.4 : (si == 6 ? 4.0 : 5.2);
        float nb = max(1.0, floor(fw / bayW + 0.5));
        float bw = fw / nb;
        float bx = fu + fw * 0.5;
        float bay = floor(bx / bw);
        float cx = (fract(bx / bw) - 0.5) * bw;
        float topBand = si == 0 ? 1.7 : (si == 5 ? 1.1 : 0.55);
        float top = fh - topBand;
        float rowH = house ? 3.3 : 6.4;
        float tiers = max(1.0, floor((top - plinth) / rowH + 0.3));
        float rh = (top - plinth) / tiers;
        float vy = fv - plinth;
        float row = floor(vy / rh);
        float cy = vy - row * rh;
        if (vy > 0.0 && fv < top) {
          if (house || si == 6) {
            float ww = min(1.15, bw * 0.38);
            float d = archSD(vec2(cx, cy - rh * 0.26), ww, rh * 0.36, ww * 0.62);
            float h = hash12(vec2(bay, row) + vec2(rid * 0.731, rid * 0.377));
            bool has = si == 6 || h > 0.28;
            if (has && d < 0.0) {
              if (si == 6) { alb = wall * 0.62; ao = 0.8; }
              else {
                float lit = step(1.0 - uLit, fract(h * 13.7));
                // شبکهٔ چوبی پنجره
                vec2 lg = abs(fract(vec2(cx, cy) * 3.0) - 0.5);
                float lat = step(0.38, max(lg.x, lg.y));
                alb = mix(vec3(0.06, 0.05, 0.05), vec3(0.22, 0.13, 0.07), lat);
                emis += uWinC * lit * glowK * 0.85 * (1.0 - lat * 0.7);
              }
            } else if (has && d < 0.14) alb = wall * 0.72;
            // در چوبی طبقهٔ همکف
            if (house && row < 0.5 && bay < 0.5 && abs(cx) < 0.6 && cy < 2.0) { alb = vec3(0.24, 0.13, 0.06) * (0.85 + 0.15 * step(0.5, fract(fu * 4.0))); ao = 0.8; }
          } else {
            // طاق‌نماهای دو طبقه (بنای یادمانی)
            float nw = bw * 0.64, hs = rh * 0.5;
            float d = archSD(vec2(cx, cy - rh * 0.06), nw, hs, nw * 0.8);
            float h = hash12(vec2(bay, row) + vec2(rid * 0.513, rid * 0.291));
            if (d < 0.0) {
              float depthShade = mix(0.62, 0.3, smoothstep(hs * 0.5, rh * 0.95, cy));
              vec3 rc = si == 5 ? wall * 0.6 : mix(uRecessC * 1.6, wall * 0.45, 0.35);
              alb = rc * depthShade * 1.7;
              float win = step(abs(cx), nw * 0.24) * step(rh * 0.14, cy) * step(cy, hs * 0.92);
              float lit = step(1.0 - uLit * 1.4, h);
              alb = mix(alb, vec3(0.05, 0.05, 0.06), win * 0.85);
              emis += uWinC * win * lit * glowK;
              if (si == 0 && cy > hs + rh * 0.08) {
                float ln; vec3 t = tileTex(fp / 2.6, ln);
                alb = t * 0.6; spec = 0.35; shin = 50.0;
              }
              if (si == 3 && row < 0.5) {
                alb = vec3(0.075, 0.05, 0.035);
                emis += uWinC * step(0.2, h) * (0.05 + night * 1.3) * smoothstep(0.0, hs, cy);
              }
              ao *= 0.8;
            } else if (d < 0.22 && si == 0) {
              alb = mix(TURQ * 1.3, vec3(0.93, 0.9, 0.82), smoothstep(0.15, 0.19, d));
              spec = 0.5; shin = 60.0;
            } else if (d < 0.16) alb = wall * 0.78;
          }
        }
        if (fv >= top) {
          float bandY = (fv - top) / topBand;
          if (si == 0) {
            if (bandY < 0.1 || bandY > 0.9) alb = vec3(0.9, 0.86, 0.76);
            else { alb = lapisBand(fu / (topBand * 0.8), (bandY - 0.1) / 0.8); spec = 0.5; shin = 60.0; emis += uGoldC * script(vec2(fu / (topBand * 0.8), (bandY - 0.1) / 0.8)) * night * 0.25; }
          } else if (si == 5) {
            float ln; vec3 t = tileTex(vec2(fu, fv) / 1.4, ln);
            alb = bandY > 0.78 ? wall * 1.05 : (bandY < 0.12 ? vec3(0.9, 0.86, 0.76) : t);
          } else alb = wall * 0.86;
        }
      }
    } else if (mi == 10) {
      // کلاهک بادگیر با دریچه‌های عمودی
      vec3 wall = texture2D(uAdobe, pw / 5.0).rgb * uAdobeC * vTint;
      alb = wall;
      float fu, fw;
      if (abs(vObjN.x) > 0.5) { fu = vLocal.z * vScale.z; fw = 1.12 * vScale.z; } else { fu = vLocal.x * vScale.x; fw = 1.12 * vScale.x; }
      float hm = (vLocal.y - 0.72) * vScale.y, H = 0.28 * vScale.y;
      float n = max(3.0, floor(fw / 0.85));
      float P = fw / n;
      float cx = (fract((fu + fw * 0.5) / P) - 0.5) * P;
      float d = archSD(vec2(cx, hm - H * 0.1), P * 0.46, H * 0.6, P * 0.3);
      if (d < 0.0) { alb = vec3(0.04, 0.035, 0.03); ao = 0.5; }
      else if (d < 0.08) alb = wall * 0.72;
      if (hm < H * 0.05 || hm > H * 0.95) alb = wall * 1.08;
    } else if (mi == 11) {
      vec2 gg = pw / vec2(1.3, 0.65);
      gg.x += floor(gg.y) * 0.5;
      vec2 f = abs(fract(gg) - 0.5);
      alb = uStoneC * (0.86 + 0.14 * hash12(floor(gg))) * (1.0 - smoothstep(0.45, 0.5, max(f.x, f.y)) * 0.25);
    } else if (mi == 12) {
      // بدنهٔ مناره
      float y = vLocal.y;
      vec2 mu = vUv * vScale.x;
      vec2 buv = mu / 8.0;
      if (si == 3) alb = texture2D(uAdobe, mu / 6.0).rgb * uAdobeC;
      else {
        alb = texture2D(uBrick, buv).rgb * uBrickC;
        N = perturb(N, vWorld, buv, texture2D(uBrickN, buv).xyz * 2.0 - 1.0);
        float l1 = abs(fract((vUv.x + y) / 2.6) - 0.5), l2 = abs(fract((vUv.x - y) / 2.6) - 0.5);
        float dia = step(0.44, max(l1, l2));
        alb = mix(alb, TURQ * 1.4, dia * 0.9);
      }
      if ((y > 12.0 && y < 13.6) || (y > 22.0 && y < 23.6)) {
        float ln; vec3 t = tileTex(vec2(vUv.x, y) / 1.6, ln);
        alb = t; spec = 0.5; shin = 60.0;
      }
      if (y > 28.4 && y < 31.6) {
        float bv = (y - 28.4) / 3.2;
        alb = (bv < 0.08 || bv > 0.92) ? CREAM : lapisBand(vUv.x / 2.4, (bv - 0.08) / 0.84);
        spec = 0.5; shin = 60.0;
      }
    } else if (mi == 13) {
      // نمای پیشطاق ایوان
      vec2 p = vLocal.xy;
      float s = vScale.x;
      float d = archSD(p - vec2(0.0, IW_Y0), IW_W, IW_HS - IW_Y0, IW_R);
      float bx = 0.5 - abs(p.x), by = IW_H - p.y;
      float edge = min(bx, by);
      float ln; vec3 t = tileTex(p * s / 3.0, ln);
      alb = t; spec = 0.5; shin = 70.0; refl = 0.3;
      emis += uGoldC * ln * night * 0.3;
      if (edge < 0.055) {
        float along = bx < by ? p.y : p.x;
        alb = lapisBand(along * s / (0.055 * s * 1.25), 1.0 - edge / 0.055);
        if (edge < 0.009) alb = CREAM;
      } else if (p.y > IW_H - 0.21 && abs(p.x) < 0.445) {
        float bv = (p.y - (IW_H - 0.21)) / 0.155;
        alb = (bv < 0.06 || bv > 0.94) ? CREAM : lapisBand(p.x * s / (0.155 * s * 0.9), (bv - 0.06) / 0.88);
        emis += uGoldC * night * 0.15 * step(0.5, dot(alb, vec3(0.33)));
      } else if (d < 0.032) {
        float rope = step(0.5, fract((p.x + p.y) * 90.0));
        alb = mix(TURQ * 1.3, CREAM, rope);
      } else if (d < 0.044) alb = CREAM;
      if (p.y < 0.1 && d > 0.0) { alb = uStoneC * 0.95; spec = 0.1; refl = 0.0; }
    } else if (mi == 14) {
      // دیوار ته ایوان: مقرنس، در و پنجره‌های مشبک
      vec2 p = vLocal.xy;
      float s = vScale.x;
      if (p.y > IW_HS - 0.03) {
        float rowH = 0.052;
        float r = floor((p.y - IW_HS) / rowH);
        float fy = fract((p.y - IW_HS) / rowH);
        float cw = 0.066;
        float fx = fract(p.x / cw + mod(r, 2.0) * 0.5) - 0.5;
        float dc = archSD(vec2(fx * cw, fy * rowH), cw * 0.86, rowH * 0.42, cw * 0.52);
        float k = mod(r, 3.0);
        vec3 c1 = k < 1.0 ? TURQ * 1.3 : (k < 2.0 ? CREAM : LAPIS * 1.6);
        alb = dc < 0.0 ? c1 * (0.55 + fy * 0.65) : uGoldC * 0.55;
        metal = dc < 0.0 ? 0.0 : 0.6;
        ao = 0.7 + fy * 0.3;
        spec = 0.4; shin = 40.0;
        emis += uGoldC * step(0.0, dc) * night * 0.35;
      } else {
        float ln; vec3 t = tileTex(p * s / 2.6, ln);
        alb = t * 0.8;
        float door = archSD(p - vec2(0.0, IW_Y0), 0.17, 0.27, 0.12);
        if (door < 0.0) {
          alb = vec3(0.22, 0.12, 0.05) * (0.8 + 0.2 * step(0.5, fract(p.x * 40.0)));
          float stud = step(length(fract(p * 30.0) - 0.5), 0.15);
          alb = mix(alb, uGoldC * 0.7, stud);
        } else if (door < 0.012) alb = CREAM;
        float w = archSD(vec2(abs(p.x) - 0.175, p.y - 0.3), 0.08, 0.12, 0.05);
        if (w < 0.0) {
          vec2 lg = abs(fract(p * 90.0) - 0.5);
          float lat = step(0.34, max(lg.x, lg.y));
          alb = mix(vec3(0.05), vec3(0.18, 0.11, 0.06), lat);
          emis += uWinC * glowK * (1.0 - lat * 0.75);
        } else if (w < 0.01) alb = CREAM;
      }
      ao *= 0.78;
    } else if (mi == 15) {
      // گنبدهای کوچک بازار
      vec2 b = vec2(vUv.x * 4.0, vUv.y * 1.6);
      alb = (si == 1 ? texture2D(uBrick, b).rgb * uBrickC : texture2D(uAdobe, b).rgb * uAdobeC) * uBazC * vTint;
      if (vUv.y > 0.84) alb = mix(alb, TURQ * 1.2, 0.8);
    } else if (mi == 17) {
      // گریو گنبد با پنجره‌های طاق‌دار
      float y = vLocal.y;
      float n = 12.0;
      float cx = (fract(vUv.x * n) - 0.5) * (6.2832 / n);
      float d = archSD(vec2(cx, y - 0.24), 0.22, 0.36, 0.16);
      float ln; vec3 t = tileTex(vec2(vUv.x * 14.0, y * 2.2), ln);
      if (si == 2) alb = texture2D(uBrick, vec2(vUv.x * 10.0, y * 1.1)).rgb * uBrickC;
      else if (si == 3) alb = texture2D(uAdobe, vec2(vUv.x * 6.0, y)).rgb * uAdobeC;
      else {
        float pat = dot(t, vec3(0.333));
        vec3 gl = si == 1 ? LAPIS * 1.5 : TURQ * 1.2;
        alb = mix(mix(gl * (0.55 + pat), t, 0.35), CREAM * 1.05, ln * 0.8);
        spec = 0.5; shin = 70.0; refl = 0.25;
      }
      if (d < 0.0) {
        vec2 lg = abs(fract(vec2(cx, y) * 28.0) - 0.5);
        float lat = step(0.32, max(lg.x, lg.y));
        alb = mix(vec3(0.04), vec3(0.16, 0.1, 0.06), lat);
        emis += uWinC * glowK * 0.7 * (1.0 - lat * 0.8);
        spec = 0.0; refl = 0.0;
      } else if (d < 0.028) alb = CREAM;
      if (y > 0.93 && si != 3) alb = lapisBand(vUv.x * 60.0, (y - 0.93) / 0.17);
    } else if (mi == 18) {
      alb = texture2D(uAdobe, pw / 5.0).rgb * uAdobeC * vTint;
    } else if (mi == 20) {
      alb = vec3(0.6, 0.42, 0.16); metal = 1.0; spec = 1.0; shin = 50.0; refl = 0.6;
      emis += alb * night * 0.25;
    }

    // نورپردازی
    float ndl = dot(N, uSunDir);
    float diff = mi == 7 ? pow(clamp(ndl * 0.5 + 0.5, 0.0, 1.0), 2.0) * 0.85 : max(ndl, 0.0);
    vec3 amb = mix(uHemiGround, uHemiSky, N.y * 0.5 + 0.5);
    ao *= mix(0.6, 1.0, smoothstep(0.0, 10.0, vWorld.y - uGround));
    vec3 col = alb * (amb * ao + uSunColor * diff * mix(0.65, 1.0, ao));
    vec3 sc = mix(vec3(1.0), alb * 1.4, metal);
    vec3 H = normalize(uSunDir + V);
    col += uSunColor * sc * pow(max(dot(N, H), 0.0), shin) * spec * step(0.0, ndl);
    if (refl > 0.0) {
      vec3 R = reflect(-V, N);
      float fres = pow(1.0 - max(dot(N, V), 0.0), 5.0);
      vec3 sky = mix(uSkyHor, uSkyTop, pow(clamp(R.y, 0.0, 1.0), 0.6));
      sky = mix(sky, uHemiGround * 1.6, step(R.y, 0.0));
      col += sky * sc * refl * (0.05 + fres * 0.6) * ao;
    }
    col += emis;
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist * 0.85);
    col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const WATER_VERT = /* glsl */ `
  varying vec3 vWorld;
  void main(){
    vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const WATER_FRAG = /* glsl */ `
  uniform vec3 uFogColor, uSunDir, uSunColor, uHemiSky, uSkyTop, uSkyHor, uDeep, uWinC;
  uniform float uFogDensity, uTime, uNight;
  varying vec3 vWorld;
  ${NOISE_GLSL}
  float wv(vec2 p){
    return sin(p.x * 0.16 + uTime * 0.9) * 0.3 + sin(p.y * 0.12 - uTime * 0.7 + p.x * 0.05) * 0.3
      + (vnoise(p * 0.22 + uTime * 0.15) - 0.5) * 0.9 + (vnoise(p * 0.8 - uTime * 0.35) - 0.5) * 0.25;
  }
  void main(){
    vec3 V = normalize(cameraPosition - vWorld);
    float dist = length(cameraPosition - vWorld);
    vec2 p = vWorld.xz;
    float e = 0.5;
    float h0 = wv(p), hx = wv(p + vec2(e, 0.0)), hz = wv(p + vec2(0.0, e));
    vec3 N = normalize(vec3(h0 - hx, e * 3.2, h0 - hz));
    N = normalize(mix(N, vec3(0.0, 1.0, 0.0), smoothstep(30.0, 320.0, dist) * 0.85));
    float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    vec3 R = reflect(-V, N);
    vec3 skyR = mix(uSkyHor, uSkyTop, pow(clamp(R.y, 0.0, 1.0), 0.6));
    vec3 deep = uDeep * (uHemiSky * 0.9 + 0.22);
    vec3 col = mix(deep, skyR, 0.14 + fres * 0.66);
    float sd = max(dot(R, uSunDir), 0.0);
    col += uSunColor * (pow(sd, 320.0) * 3.0 + pow(sd, 24.0) * 0.14);
    // بازتاب گرم و ملایم شهر در شب
    col += uWinC * uNight * uNight * 0.05 * (0.6 + 0.4 * vnoise(p * 0.05));
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist * 0.85);
    col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const GLOW_VERT = /* glsl */ `
  attribute vec3 aColor; attribute float aSize; attribute float aKind;
  uniform float uNight, uTime, uFogDensity, uViewH;
  varying vec3 vCol;
  void main(){
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = max(1.0, -mv.z);
    float k;
    if (aKind < 0.5) k = 0.18 + uNight * 0.9;                     // تیرک طلایی
    else k = (0.04 + uNight * uNight * 1.25) * (0.88 + 0.12 * sin(uTime * 7.0 + position.x * 3.1 + position.z)); // فانوس
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * d * d * 0.85);
    vCol = aColor * k * (1.0 - fog);
    gl_PointSize = clamp(aSize * projectionMatrix[1][1] * uViewH * 0.5 / d, 0.0, 256.0);
  }`;
const GLOW_FRAG = /* glsl */ `
  varying vec3 vCol;
  void main(){
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = exp(-r * r * 5.0) * (1.0 - smoothstep(0.7, 1.0, r));
    gl_FragColor = vec4(vCol, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// یونیفرم‌های مشترک؛ اگر world.shared نبود، از روی خود محیط ساخته می‌شوند
function sharedUniforms(world, theme) {
  if (world && world.shared && world.shared.uFogColor) return world.shared;
  const c = (h) => new THREE.Color(h);
  const az = THREE.MathUtils.degToRad(theme.sun.azim), el = THREE.MathUtils.degToRad(theme.sun.elev);
  const hor = c(theme.sky.horizon);
  return {
    uFogColor: { value: hor.clone().lerp(c(theme.sky.bottom), 0.15) },
    uFogDensity: { value: theme.fog },
    uSunDir: { value: new V3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize() },
    uSunColor: { value: c(theme.sun.color).multiplyScalar(theme.sun.intensity * 0.32) },
    uHemiSky: { value: c(theme.hemi.sky).multiplyScalar(theme.hemi.intensity * 0.55) },
    uHemiGround: { value: c(theme.hemi.ground).multiplyScalar(theme.hemi.intensity * 0.4) },
    uTime: { value: 0 },
    uNight: { value: theme.night },
  };
}

class Grid {
  constructor(cell) {
    this.c = cell;
    this.m = new Map();
    this.maxR = 0;
  }
  add(x, z, r = 0) {
    const k = `${Math.floor(x / this.c)},${Math.floor(z / this.c)}`;
    let a = this.m.get(k);
    if (!a) this.m.set(k, (a = []));
    a.push(x, z, r);
    if (r > this.maxR) this.maxR = r;
  }
  hit(x, z, r) {
    const reach = r + this.maxR;
    const i0 = Math.floor((x - reach) / this.c), i1 = Math.floor((x + reach) / this.c);
    const j0 = Math.floor((z - reach) / this.c), j1 = Math.floor((z + reach) / this.c);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const a = this.m.get(`${i},${j}`);
        if (!a) continue;
        for (let k = 0; k < a.length; k += 3) {
          const dx = a[k] - x, dz = a[k + 1] - z, rr = r + a[k + 2];
          if (dx * dx + dz * dz < rr * rr) return true;
        }
      }
    return false;
  }
}

// ================= ساخت مناظر =================
export function buildPersiaScenery(world, theme, bounds, rng, quality, assets) {
  const group = new THREE.Group();
  group.name = 'persia-scenery';
  if (!bounds || !bounds.points || !bounds.points.length) return group;
  const cfg = CFG[theme && theme.id] || CFG.persia1;
  const look = cfg.look;
  const A = assets && assets.tile && assets.brick && assets.adobe ? assets : defaultAssets();
  const R = typeof rng === 'function' ? rng : mulberry32(((bounds.center.x * 131) ^ (bounds.points.length * 977)) >>> 0);
  const rnd = (a = 0, b = 1) => a + (b - a) * R();
  const pick = (arr) => arr[Math.min(arr.length - 1, Math.floor(R() * arr.length))];
  const q = clamp((quality && quality.scenery) ?? 1, 0.3, 1.5);
  const cnt = (n, min = 0) => (n > 0 ? Math.max(min, Math.round(n * q)) : 0);
  const g = world && Number.isFinite(world.groundY) ? world.groundY : bounds.minY - 48;
  const shared = sharedUniforms(world, theme);
  const path = bounds.points;
  const skyC = world && world.skyColors;
  const skyTop = skyC ? skyC.top.clone() : new THREE.Color(theme.sky.top);
  const skyHor = skyC ? skyC.hor.clone() : new THREE.Color(theme.sky.horizon);

  const pathGrid = new Grid(24);
  for (const p of path) pathGrid.add(p.x, p.z, 0);
  const occ = new Grid(32);
  const clearPath = (x, z, r) => !pathGrid.hit(x, z, 20 + r);
  let river = null;
  const inRiver = (x, z, r) => {
    if (!river) return false;
    const dx = x - river.x, dz = z - river.z;
    const lx = dx * Math.cos(river.yaw) - dz * Math.sin(river.yaw);
    return Math.abs(lx) < river.w / 2 + r + 4;
  };
  const free = (x, z, r) => clearPath(x, z, r) && !occ.hit(x, z, r) && !inRiver(x, z, r);
  const nearest = (x, z) => {
    let best = path[0], bd = Infinity;
    for (const p of path) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };
  const faceYaw = (x, z) => {
    const p = nearest(x, z);
    return Math.atan2(p.x - x, p.z - z);
  };
  function spot(r, dMin, dMax, tries = 24) {
    for (let t = 0; t < tries; t++) {
      const p = path[Math.floor(R() * path.length)];
      const a = R() * TAU;
      const d = dMin + (dMax - dMin) * Math.pow(R(), 0.85);
      const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
      if (free(x, z, r)) return { x, z };
    }
    return null;
  }
  const cityYaw = R() * Math.PI;

  // سطل‌های نمونه
  const B = { box: [], domeP: [], domeO: [], minaret: [], iwan: [], wind: [], bay: [], bridge: [], cypress: [], lantern: [], water: [] };
  const glow = { pos: [], col: [], size: [], kind: [] };
  const lines = [];
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new V3(), tmpP = new V3(), UP = new V3(0, 1, 0);
  const white = new THREE.Color(1, 1, 1);
  function put(list, x, y, z, yaw, sx, sy, sz, color = white, style = 0) {
    tmpQ.setFromAxisAngle(UP, yaw);
    list.push({ m: new THREE.Matrix4().compose(tmpP.set(x, y, z), tmpQ, tmpS.set(sx, sy, sz)), c: color, s: style });
  }
  const tone = (hex = '#ffffff', v = 0.1) => new THREE.Color(hex).multiplyScalar(1 - v / 2 + R() * v);
  const addGlow = (x, y, z, color, size, kind) => {
    glow.pos.push(x, y, z);
    glow.col.push(color.r, color.g, color.b);
    glow.size.push(size);
    glow.kind.push(kind);
  };
  const local = (x, z, yaw) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  };
  const goldGlow = new THREE.Color(look.gold).multiplyScalar(1.6);
  const lanternCols = look.lanterns.map((h) => new THREE.Color(h));

  const domeGeoP = domeGeometry('pointed');
  const domeGeoO = domeGeometry('onion');
  const minGeo = minaretGeometry();
  const bayG = bayGeometry();
  const domeColor = (st) => (st === D.TURQ ? tone('#ffffff', 0.12) : st === D.LAPIS ? tone('#ffffff', 0.1) : tone('#ffffff', 0.08));

  function dome(x, y, z, yaw, r, st = pick(cfg.domeStyles), onion = R() < cfg.onion) {
    put(onion ? B.domeO : B.domeP, x, y, z, yaw, r, r, r, domeColor(st), st);
    const top = (onion ? domeGeoO : domeGeoP).top;
    addGlow(x, y + (top - 0.25) * r, z, goldGlow, Math.max(1.5, r * 0.55), 0);
    return y + top * r;
  }
  function minaret(x, y, z, s, st = cfg.minaretStyle) {
    put(B.minaret, x, y, z, R() * TAU, s, s, s, tone('#ffffff', 0.08), st);
    addGlow(x, y + (minGeo.top - 0.5) * s, z, goldGlow, Math.max(1.2, s * 1.6), 0);
  }
  function lantern(x, y, z, s, color = pick(lanternCols)) {
    put(B.lantern, x, y, z, R() * TAU, s, s, s, color, 9);
    addGlow(x, y + LANTERN_GLOW_Y * s, z, color.clone().multiplyScalar(1.4), s * 3.2, 1);
  }
  function cypress(x, y, z, h, round = false) {
    // سرو باریک؛ درخت گرد = همان هندسه با پهنای بیشتر
    const w = round ? h * rnd(2.4, 3.2) : h * rnd(0.85, 1.15);
    const tint = round ? tone(R() < 0.15 ? '#ffd0d8' : '#b8e0a0', 0.15) : tone('#ffffff', 0.18);
    put(B.cypress, x, y, z, R() * TAU, w, h, w, tint, 0);
  }

  // مجموعهٔ یادمانی: تالار + گنبد بر گریو + ایوان رو به مسیر + مناره‌ها + میدان، حوض و سرو
  function complex(x, z, yaw, s, big = false) {
    const W = 34 * s * rnd(0.9, 1.15), Dd = 30 * s * rnd(0.9, 1.1), H = 12 * s * rnd(0.9, 1.2);
    const at = local(x, z, yaw);
    put(B.box, x, g, z, yaw, W, H, Dd, tone('#ffffff', 0.1), cfg.complexStyle);
    const dr = Math.min(W, Dd) * rnd(0.34, 0.4) * (big ? 1.08 : 1);
    const [dx, dz] = at(0, -Dd * 0.12);
    const st = big && R() < 0.5 ? D.TURQ : pick(cfg.domeStyles);
    dome(dx, g + H, dz, yaw, dr, st);
    if (R() < 0.6) for (const sx of [-1, 1]) {
      const [sx2, sz2] = at(sx * W * 0.33, -Dd * 0.3);
      dome(sx2, g + H - dr * 0.25, sz2, yaw, dr * 0.36, st === D.GOLD ? D.TURQ : st, false);
    }
    const Wi = W * rnd(0.6, 0.7);
    const front = Dd / 2 + 0.4 * s;
    const [ix, iz] = at(0, front);
    put(B.iwan, ix, g, iz, yaw, Wi, Wi, Wi, white, 0);
    if (R() < 0.5) {
      const ms = Wi * 0.017;
      for (const sx of [-1, 1]) {
        const [mx, mz] = at(sx * (Wi / 2 - 0.045 * Wi), front - 0.06 * Wi);
        minaret(mx, g + IW.H * Wi - 0.5, mz, ms);
      }
    } else {
      const ms = s * rnd(1.0, 1.25) * (big ? 1.2 : 1);
      for (const sx of [-1, 1]) {
        const [mx, mz] = at(sx * (W / 2 + 3.5 * s), Dd / 2 - 2 * s);
        minaret(mx, g, mz, ms);
      }
    }
    if (R() < cfg.lanternRate + 0.3) {
      const [lx, lz] = at(0, front - 0.14 * Wi);
      lantern(lx, g + (IW.APEX - 0.05) * Wi, lz, 0.075 * Wi);
    }
    const PL = 26 * s;
    const [px, pz] = at(0, front + PL / 2);
    put(B.box, px, g, pz, yaw, Wi + 12 * s, 0.5, PL, tone('#ffffff', 0.05), S.STONE);
    put(B.water, px, g + 0.56, pz, yaw, 7 * s, 1, PL * 0.72);
    for (let k = 0; k < 4; k++)
      for (const sx of [-1, 1]) {
        const [cx, cz] = at(sx * 6.2 * s, front + 3 * s + k * 6 * s);
        cypress(cx, g + 0.5, cz, rnd(10, 14) * s);
      }
    if (cfg.lanternRate > 0.5)
      for (const sx of [-1, 1]) {
        const [lx, lz] = at(sx * (Wi / 2 + 1.6 * s), front + 0.9);
        lantern(lx, g + 5.5 * s, lz, 0.9 * s);
      }
    occ.add(x, z, Math.hypot(W / 2 + 4 * s, Dd / 2 + PL) * 0.8);
  }

  function house(x, z, yaw, s = 1) {
    const w = rnd(8, 15) * s, d = rnd(8, 15) * s, h = rnd(5, 9) * s * (R() < 0.25 ? 1.5 : 1);
    const st = R() < cfg.houseBrick ? S.HOUSE_BRICK : S.HOUSE;
    put(B.box, x, g, z, yaw, w, h, d, tone('#ffffff', 0.16), st);
    const at = local(x, z, yaw);
    if (R() < cfg.houseDome) {
      const dr = Math.min(w, d) * rnd(0.24, 0.32);
      const [dx, dz] = at(rnd(-0.15, 0.15) * w, rnd(-0.15, 0.15) * d);
      put(B.domeP, dx, g + h - 1.1 * dr * 0.92, dz, yaw, dr, dr * 0.85, dr, tone('#ffffff', 0.1), cfg.houseDomeStyle);
    }
    let nw = R() < cfg.houseWind ? (R() < 0.3 ? 2 : 1) : 0;
    for (let k = 0; k < nw; k++) {
      const sx = R() < 0.5 ? -1 : 1, sz = k ? -1 : 1;
      const ws = rnd(2.6, 3.6) * s;
      const [wx, wz] = at(sx * (w / 2 - ws * 0.6), sz * (d / 2 - ws * 0.6));
      put(B.wind, wx, g + h - 0.6, wz, yaw, ws, rnd(7, 14) * s * (theme.id === 'persia2' ? 1.2 : 1), ws, tone('#ffffff', 0.1), 0);
    }
    occ.add(x, z, Math.hypot(w, d) * 0.36);
  }

  function abAnbar(x, z, yaw, s) {
    const r = 11 * s;
    put(B.domeP, x, g - 1.1 * r * 0.88, z, yaw, r, r, r, tone('#ffffff', 0.06), D.PLASTER);
    const at = local(x, z, yaw);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + Math.PI / 4;
      const [wx, wz] = at(Math.sin(a) * r * 1.45, Math.cos(a) * r * 1.45);
      put(B.wind, wx, g, wz, yaw + a, 3.8 * s, 21 * s, 3.8 * s, tone('#ffffff', 0.06), 0);
    }
    const [ix, iz] = at(0, r * 1.02);
    put(B.iwan, ix, g, iz, yaw, 9 * s, 9 * s, 9 * s, white, 0);
    occ.add(x, z, r * 1.8);
  }

  // راستهٔ بازار: ردیف دهانه‌ها با گنبدچه، چهارسو، سردر و فانوس‌های آویز
  function bazaar(x, z, yaw, n, double) {
    const bs = rnd(6.5, 8);
    const street = 7;
    const at = local(x, z, yaw);
    const rows = double ? [-(bs + street) / 2, (bs + street) / 2] : [0];
    const st = R() < cfg.bazaarBrick ? 1 : 0;
    // نگه‌داشتن بلندترین بخش آزاد پیوسته
    const ok = [];
    for (let i = 0; i < n; i++) {
      const lx = (i - (n - 1) / 2) * bs;
      let good = true;
      for (const lz of rows) {
        const [bx, bz] = at(lx, lz);
        if (!free(bx, bz, bs * 0.72)) good = false;
      }
      ok.push(good);
    }
    let best = [0, -1], cur = 0;
    for (let i = 0; i <= n; i++) {
      if (i < n && ok[i]) cur++;
      else {
        if (cur > best[1] - best[0] + 1) best = [i - cur, i - 1];
        cur = 0;
      }
    }
    if (best[1] - best[0] < 3) return false;
    const mid = Math.floor((best[0] + best[1]) / 2);
    for (let i = best[0]; i <= best[1]; i++) {
      const lx = (i - (n - 1) / 2) * bs;
      for (const lz of rows) {
        const [bx, bz] = at(lx, lz);
        const hMul = i === mid ? 1.25 : 1;
        put(B.bay, bx, g, bz, yaw, bs, bs * hMul, bs, tone('#ffffff', 0.08), st);
        if (R() < 0.6) addGlow(bx, g + bayG.top * bs * hMul, bz, new THREE.Color(look.win).multiplyScalar(0.7), bs * 0.22, 1);
        if (i === mid) dome(bx, g + 0.72 * bs * hMul - 1.1 * bs * 0.44 * 0.8, bz, yaw, bs * 0.44, pick(cfg.domeStyles), false);
        if (cfg.lanternRate > 0.2 && R() < cfg.lanternRate) {
          const side = double ? (lz < 0 ? 1 : -1) : R() < 0.5 ? 1 : -1;
          const [lx2, lz2] = at(lx, lz + side * (bs / 2 + 0.7));
          lantern(lx2, g + bs * 0.72, lz2, 0.8);
        }
        occ.add(bx, bz, bs * 0.7);
      }
      // ریسهٔ فانوس روی خیابان میان دو راسته
      if (double && cfg.lanternRate > 0.5 && (i - best[0]) % 2 === 0 && i < best[1]) {
        const y = g + bs * 0.7;
        const [ax, az] = at(lx, -street / 2);
        const [bx2, bz2] = at(lx + bs, street / 2);
        garland(new V3(ax, y, az), new V3(bx2, y, bz2), 0.8, 3, 0.7);
      }
    }
    // سردر ورودی در دو سر راسته
    for (const end of [best[0] - 0.5, best[1] + 0.5]) {
      const lx = (end - (n - 1) / 2) * bs;
      const [ex, ez] = at(lx + Math.sign(lx || 1) * 0.3, 0);
      const ew = double ? bs * 2 + street : bs * 1.3;
      if (clearPath(ex, ez, ew * 0.5)) put(B.iwan, ex, g, ez, yaw + (end < mid ? -Math.PI / 2 : Math.PI / 2), ew, ew * 0.85, ew * 0.5, white, 0);
    }
    return true;
  }

  // ریسه: زنجیره‌ای خمیده از a تا b با فانوس‌های آویز
  function garland(a, b, sag, n, ls = 0.9) {
    const segs = 12;
    let prev = a;
    const at = (t) => new V3().lerpVectors(a, b, t).add(new V3(0, -sag * 4 * t * (1 - t), 0));
    for (let i = 1; i <= segs; i++) {
      const p = at(i / segs);
      lines.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
      prev = p;
    }
    for (let i = 1; i <= n; i++) {
      const p = at(i / (n + 1));
      lantern(p.x, p.y, p.z, ls);
    }
  }

  // باغ ایرانی (چهارباغ): چمن، جوی‌های صلیبی، حوض، کوشک، ردیف سروها، باغچه‌ها و دیوار با سردر
  function garden(x, z, yaw, S0) {
    const at = local(x, z, yaw);
    put(B.box, x, g, z, yaw, S0, 0.6, S0, tone('#ffffff', 0.05), S.LAWN);
    const cw = 4.5;
    put(B.water, x, g + 0.64, z, yaw, S0 * 0.94, 1, cw);
    put(B.water, x, g + 0.64, z, yaw, cw, 1, S0 * 0.94);
    for (const o of [-1, 1]) {
      const [ax, az] = at(0, o * (cw / 2 + 0.45));
      put(B.box, ax, g, az, yaw, S0 * 0.94, 0.78, 0.9, white, S.STONE);
      const [bx, bz] = at(o * (cw / 2 + 0.45), 0);
      put(B.box, bx, g, bz, yaw, 0.9, 0.78, S0 * 0.94, white, S.STONE);
    }
    put(B.box, x, g, z, yaw, 22, 0.85, 22, white, S.STONE);
    put(B.water, x, g + 0.88, z, yaw, 19, 1, 19);
    // کوشک
    const kz = -S0 * 0.36;
    const [kx, kzz] = at(0, kz);
    put(B.box, kx, g, kzz, yaw, 22, 10, 15, tone('#ffffff', 0.06), S.MONUMENT);
    dome(kx, g + 10, kzz, yaw, 5.6);
    const [ix, iz] = at(0, kz + 7.8);
    put(B.iwan, ix, g, iz, yaw, 13, 13, 13, white, 0);
    if (cfg.lanternRate > 0) {
      const [lx, lz] = at(0, kz + 7.8 - 0.14 * 13);
      lantern(lx, g + (IW.APEX - 0.05) * 13, lz, 1.0);
    }
    // سروها در امتداد جوی‌ها
    for (let d = 16; d < S0 * 0.46; d += 7)
      for (const o of [-1, 1])
        for (const sgn of [-1, 1]) {
          const [ax, az] = at(o * 5.6, sgn * d);
          if (!(sgn < 0 && d > S0 * 0.28)) cypress(ax, g + 0.6, az, rnd(11, 15));
          const [bx, bz] = at(sgn * d, o * 5.6);
          cypress(bx, g + 0.6, bz, rnd(11, 15));
        }
    // ردیف سرو کنار دیوار
    for (let d = -S0 / 2 + 6; d <= S0 / 2 - 6; d += 9)
      for (const [ux, uz] of [[d, S0 / 2 - 5], [d, -S0 / 2 + 5], [S0 / 2 - 5, d], [-S0 / 2 + 5, d]]) {
        const [cx, cz] = at(ux, uz);
        cypress(cx, g + 0.6, cz, rnd(12, 17));
      }
    // باغچه‌ها: درختان گرد میوه
    for (const qx of [-1, 1])
      for (const qz of [-1, 1])
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 3; j++) {
            if (qz < 0 && i > 0 && j > 0 && Math.abs(qx) > 0 && R() < 0.4) continue;
            const ux = qx * (14 + i * (S0 * 0.4 - 14) / 2.5), uz = qz * (14 + j * (S0 * 0.4 - 14) / 2.5);
            const [cx, cz] = at(ux + rnd(-1.5, 1.5), uz + rnd(-1.5, 1.5));
            cypress(cx, g + 0.6, cz, rnd(6, 8.5), true);
          }
    // دیوار و سردر
    for (const [ux, uz, sx, sz] of [[0, S0 / 2, S0, 1.2], [0, -S0 / 2, S0, 1.2], [S0 / 2, 0, 1.2, S0], [-S0 / 2, 0, 1.2, S0]]) {
      const [wx, wz] = at(ux, uz);
      put(B.box, wx, g, wz, yaw, sx, 4.5, sz, tone('#ffffff', 0.05), S.WALL);
    }
    const [gx, gz] = at(0, S0 / 2 + 0.7);
    put(B.iwan, gx, g, gz, yaw, 12, 12, 12, white, 0);
    occ.add(x, z, S0 * 0.72);
  }

  // ---------- رودخانه و پل‌ها ----------
  if (cfg.river > 0 && path.length > 4) {
    const mi = Math.floor(path.length / 2);
    const a0 = path[Math.max(0, mi - 3)], a1 = path[Math.min(path.length - 1, mi + 3)];
    const cdir = Math.atan2(a1.x - a0.x, a1.z - a0.z);
    const ryaw = cdir + Math.PI / 2 + rnd(-0.3, 0.3);
    const P = path[mi];
    river = { x: P.x, z: P.z, yaw: ryaw, w: cfg.river };
    const len = 3200;
    put(B.water, P.x, g + 0.6, P.z, ryaw, cfg.river, 1, len);
    const rat = local(P.x, P.z, ryaw);
    for (const o of [-1, 1]) {
      const [ex, ez] = rat(o * (cfg.river / 2 + 1.5), 0);
      put(B.box, ex, g, ez, ryaw, 3, 2.4, len, white, S.STONE);
    }
    const bsc = (cfg.river + 26) / 118;
    const offs = [];
    for (let t = 80 + rnd(0, 30); t < 950; t += rnd(140, 210)) offs.push(t, -t - rnd(0, 40));
    let nb = 0;
    const maxB = cnt(cfg.bridges, 1);
    for (const t of offs) {
      if (nb >= maxB) break;
      const [bx, bz] = rat(0, t);
      const rad = (BRIDGE.L / 2 + 8) * bsc;
      if (!clearPath(bx, bz, rad * 0.75) || occ.hit(bx, bz, rad * 0.75)) continue;
      put(B.bridge, bx, g, bz, ryaw, bsc, bsc, bsc, tone('#ffffff', 0.06), D.BRICK);
      const bat = local(bx, bz, ryaw);
      const [px, pz] = bat(0, 0);
      addGlow(px, g + (BRIDGE.H + 5 + 3.6 * 1.48 + 1.4) * bsc, pz, goldGlow, 3 * bsc, 0);
      if (cfg.lanternRate > 0.3)
        for (let k = 1; k < 34; k += 3)
          for (const sz of [-1, 1]) {
            const ux = -54 + (108 / 34) * (k + 0.5);
            const [lx, lz] = bat(ux * bsc, sz * (BRIDGE.W / 2 - 0.4) * bsc);
            lantern(lx, g + 12.6 * bsc, lz, 0.85 * bsc);
          }
      occ.add(bx, bz, rad * 0.7);
      nb++;
    }
    // سروهای کنار رود
    for (let t = -700; t < 700; t += rnd(9, 14))
      for (const o of [-1, 1]) {
        const [cx, cz] = rat(o * (cfg.river / 2 + 7 + rnd(0, 3)), t);
        if (R() < 0.75 && clearPath(cx, cz, 2) && !occ.hit(cx, cz, 2)) cypress(cx, g, cz, rnd(10, 16));
      }
  }

  // ---------- ترکیب شهر ----------
  const nLand = cnt(cfg.landmarks, 1);
  for (let i = 0; i < nLand; i++) {
    const s = rnd(1.6, 2.1);
    const p = spot(48 * s, 150, 380);
    if (p) complex(p.x, p.z, faceYaw(p.x, p.z), s, true);
  }
  for (let i = 0; i < cnt(cfg.gardens, cfg.gardens >= 3 ? 2 : 0); i++) {
    const S0 = rnd(110, 150);
    const p = spot(S0 * 0.72, 90, 360, 40);
    if (p) garden(p.x, p.z, faceYaw(p.x, p.z), S0);
  }
  for (let i = 0; i < cnt(cfg.complexes, 1); i++) {
    const s = rnd(0.8, 1.25);
    const p = spot(40 * s, 50, 320);
    if (p) complex(p.x, p.z, faceYaw(p.x, p.z), s);
  }
  for (let i = 0; i < cnt(cfg.abanbar); i++) {
    const s = rnd(0.9, 1.3);
    const p = spot(20 * s, 40, 300);
    if (p) abAnbar(p.x, p.z, faceYaw(p.x, p.z), s);
  }
  for (let i = 0; i < cnt(cfg.bazaars); i++) {
    const p = spot(20, 40, 260);
    if (!p) continue;
    const yaw = faceYaw(p.x, p.z) + Math.PI / 2 + rnd(-0.2, 0.2);
    bazaar(p.x, p.z, yaw, Math.floor(rnd(10, 22)), cfg.lanternRate > 0.5 || R() < 0.4);
  }
  // ریسه‌های فانوس میان دو منارهٔ بلند در ارتفاع مسیر
  for (let i = 0; i < cnt(cfg.garlands); i++) {
    const k = 1 + Math.floor(R() * Math.max(1, path.length - 2));
    const p = path[k], pa = path[Math.max(0, k - 1)], pb = path[Math.min(path.length - 1, k + 1)];
    let tx = pb.x - pa.x, tz = pb.z - pa.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const side = R() < 0.5 ? -1 : 1;
    const d = rnd(27, 36), L = rnd(26, 40);
    const cx = p.x + tz * d * side, cz = p.z - tx * d * side;
    const m1 = [cx - tx * L / 2, cz - tz * L / 2], m2 = [cx + tx * L / 2, cz + tz * L / 2];
    if (!free(m1[0], m1[1], 3) || !free(m2[0], m2[1], 3)) continue;
    const hy = p.y + rnd(1.5, 5);
    const ms = (hy - g) / minGeo.balcony;
    if (ms < 0.7 || ms > 2.4) continue;
    const a = new V3(m1[0] + tx * 1.5 * ms, g + (minGeo.balcony + 0.4) * ms, m1[1] + tz * 1.5 * ms);
    const b = new V3(m2[0] - tx * 1.5 * ms, g + (minGeo.balcony + 0.4) * ms, m2[1] - tz * 1.5 * ms);
    const nL = Math.max(3, Math.floor(L / 4.5));
    let okL = true;
    for (let j = 1; j <= nL; j++) {
      const t = j / (nL + 1);
      if (!clearPath(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, 1)) okL = false;
    }
    if (!okL) continue;
    minaret(m1[0], g, m1[1], ms);
    minaret(m2[0], g, m2[1], ms);
    garland(a, b, L * 0.1, nL, 1.1);
    occ.add(m1[0], m1[1], 3 * ms);
    occ.add(m2[0], m2[1], 3 * ms);
  }
  for (let i = 0; i < cnt(cfg.minarets); i++) {
    const p = spot(4, 30, 260);
    if (!p) continue;
    const s = rnd(0.9, 1.4);
    minaret(p.x, g, p.z, s);
    occ.add(p.x, p.z, 4 * s);
  }
  // خانه‌ها: محله‌های فشرده (شبکهٔ کج و نامنظم) نزدیک مسیر
  const nHouse = cnt(cfg.houses, 10);
  let made = 0;
  for (let t = 0; t < nHouse && made < nHouse; t++) {
    const c0 = spot(10, 26, 330, 8);
    if (!c0) continue;
    const yaw = cityYaw + rnd(-0.25, 0.25);
    const at = local(c0.x, c0.z, yaw);
    const cell = rnd(13, 17), n = 2 + Math.floor(R() * 3);
    for (let i = -n; i <= n && made < nHouse; i++)
      for (let j = -n; j <= n && made < nHouse; j++) {
        if (R() < 0.22) continue;
        const s = rnd(0.8, 1.15);
        const [x, z] = at(i * cell + rnd(-1.5, 1.5), j * cell + rnd(-1.5, 1.5));
        if (!free(x, z, 5.5 * s)) continue;
        house(x, z, yaw + (R() < 0.15 ? rnd(-0.2, 0.2) : 0), s);
        made++;
      }
  }
  // سروهای پراکنده (خوشه‌ای)
  for (let i = 0; i < cnt(cfg.cypress); i++) {
    const p = spot(3, 22, 300, 8);
    if (!p) continue;
    const n = 2 + Math.floor(R() * 4);
    for (let k = 0; k < n; k++) {
      const x = p.x + rnd(-6, 6), z = p.z + rnd(-6, 6);
      if (clearPath(x, z, 2)) cypress(x, g, z, rnd(9, 16));
    }
    occ.add(p.x, p.z, 6);
  }

  // ---------- ساخت مش‌های نمونه‌ای ----------
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uTile: { value: A.tile.map }, uTileE: { value: A.tile.emissiveMap },
      uBrick: { value: A.brick.map }, uBrickN: { value: A.brick.normalMap }, uAdobe: { value: A.adobe.map },
      uAdobeC: { value: new THREE.Color(look.adobe) }, uBrickC: { value: new THREE.Color(look.brick) },
      uStoneC: { value: new THREE.Color(look.stone) }, uLeafC: { value: new THREE.Color(look.leaf) },
      uWinC: { value: new THREE.Color(look.win) }, uRecessC: { value: new THREE.Color(look.recess) },
      uGoldC: { value: new THREE.Color(look.gold) }, uTileC: { value: new THREE.Color(look.tile) }, uBazC: { value: new THREE.Color(look.baz) },
      uSkyTop: { value: skyTop }, uSkyHor: { value: skyHor },
      uLit: { value: look.lit }, uGround: { value: g },
    },
    vertexShader: ARCH_VERT,
    fragmentShader: ARCH_FRAG,
  });
  const geos = {
    box: () => {
      const b = new THREE.BoxGeometry(1, 1, 1);
      b.translate(0, 0.5, 0);
      return mergeAll([setMat(b, (x, y, z, nx, ny) => (Math.abs(ny) > 0.5 ? M.ROOF : M.FACADE))]);
    },
    domeP: () => domeGeoP.geo,
    domeO: () => domeGeoO.geo,
    minaret: () => minGeo.geo,
    iwan: iwanGeometry,
    wind: windGeometry,
    bay: () => bayG.geo,
    bridge: () => bridgeGeometry().geo,
    cypress: cypressGeometry,
    lantern: lanternGeometry,
  };
  const used = new Set();
  for (const key of Object.keys(geos)) {
    const list = B[key];
    if (!list.length) continue;
    const geo = geos[key]();
    used.add(geo);
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const style = new Float32Array(list.length);
    list.forEach((it, i) => {
      mesh.setMatrixAt(i, it.m);
      mesh.setColorAt(i, it.c);
      style[i] = it.s;
    });
    geo.setAttribute('aStyle', new THREE.InstancedBufferAttribute(style, 1));
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.name = `persia-${key}`;
    group.add(mesh);
  }
  for (const gg of [domeGeoP.geo, domeGeoO.geo, minGeo.geo, bayG.geo]) if (!used.has(gg)) gg.dispose();

  // آب: رود، جوی و حوض‌ها
  if (B.water.length) {
    const wg = new THREE.PlaneGeometry(1, 1);
    wg.rotateX(-Math.PI / 2);
    const wm = new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        uSkyTop: { value: skyTop }, uSkyHor: { value: skyHor },
        uDeep: { value: new THREE.Color(look.water) }, uWinC: { value: new THREE.Color(look.win) },
      },
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
    });
    const mesh = new THREE.InstancedMesh(wg, wm, B.water.length);
    B.water.forEach((it, i) => mesh.setMatrixAt(i, it.m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.name = 'persia-water';
    group.add(mesh);
  }

  // درخشش تیرک‌ها و فانوس‌ها (سازگار با bloom)
  if (glow.pos.length) {
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(glow.pos, 3));
    gg.setAttribute('aColor', new THREE.Float32BufferAttribute(glow.col, 3));
    gg.setAttribute('aSize', new THREE.Float32BufferAttribute(glow.size, 1));
    gg.setAttribute('aKind', new THREE.Float32BufferAttribute(glow.kind, 1));
    const gm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uNight: shared.uNight, uTime: shared.uTime, uFogDensity: shared.uFogDensity, uViewH: { value: 900 } },
      vertexShader: GLOW_VERT,
      fragmentShader: GLOW_FRAG,
    });
    const pts = new THREE.Points(gg, gm);
    const vs = new THREE.Vector2();
    pts.onBeforeRender = (renderer) => {
      renderer.getDrawingBufferSize(vs);
      gm.uniforms.uViewH.value = vs.y;
    };
    pts.frustumCulled = false;
    pts.renderOrder = 5;
    pts.name = 'persia-glow';
    group.add(pts);
  }
  if (lines.length) {
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    const ls = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#2a1a10', transparent: true, opacity: 0.75, fog: true }));
    ls.name = 'persia-strings';
    group.add(ls);
  }
  group.userData.counts = Object.fromEntries(Object.entries(B).map(([k, v]) => [k, v.length]));
  group.userData.counts.glow = glow.kind.length;
  return group;
}
