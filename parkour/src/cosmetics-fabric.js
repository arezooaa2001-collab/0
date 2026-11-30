// بافت پارچهٔ لباس شخصیت‌ها: یک اطلس ۴×۴ رویه‌ای (بافت کشباف، جین، کفش، مو، پوست، …) با درز و آرم سینه
// همهٔ شخصیت‌ها همین سه بافت مشترک را به کار می‌برند (رنگ از رنگ رأس می‌آید؛ بافت فقط ضریب خاکستری است)
import * as THREE from 'three';

export const TILE = { plain: 0, skin: 1, knit: 2, sleeve: 3, denim: 4, shoe: 5, hair: 6, logo: 7, rib: 8, sole: 9, eye: 10, canvas: 11, metal: 12 };
const N = 4; // کاشی در هر ردیف
const PAD = 0.05; // حاشیهٔ هر کاشی (نسبت به اندازهٔ کاشی) تا رنگ کاشی‌های کناری نشت نکند

// uv محلی یک قطعه (۰..۱) → مختصات اطلس
export function tileUV(tile, u, v, out) {
  const col = tile % N, row = Math.floor(tile / N);
  const s = (1 - 2 * PAD) / N;
  out[0] = col / N + PAD / N + Math.min(1, Math.max(0, u)) * s;
  out[1] = 1 - (row + 1) / N + PAD / N + Math.min(1, Math.max(0, v)) * s;
  return out;
}

// نویز مقداری ساده و بذری
function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
const segD = (px, py, ax, ay, bx, by) => {
  const vx = bx - ax, vy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)));
  const dx = px - ax - vx * t, dy = py - ay - vy * t;
  return dx * dx + dy * dy;
};

// الگوی خاکستری هر کاشی؛ x و y پیکسل درون کاشی (y رو به پایین)، s = اندازهٔ کاشی
const PATTERN = {
  plain: () => 1,
  eye: () => 1,
  skin: (x, y) => 0.95 + 0.05 * vnoise(x * 0.35, y * 0.35),
  // کشباف (ژرسه): ردیف‌های V شکل
  knit(x, y) {
    const sx = 6, sy = 5, fx = x / sx - Math.floor(x / sx), fy = y / sy - Math.floor(y / sy);
    const legs = Math.max(Math.exp(-segD(fx, fy, 0.12, 0.08, 0.5, 0.92) / 0.022), Math.exp(-segD(fx, fy, 0.88, 0.08, 0.5, 0.92) / 0.022));
    return 0.76 + 0.2 * legs + 0.05 * vnoise(x * 0.08, y * 0.08);
  },
  // جین: بافت جناغی مورب با رگه‌های عمودی
  denim(x, y) {
    const tw = 0.5 + 0.5 * Math.sin((x + y) * Math.PI * 0.5);
    return 0.74 + 0.12 * tw + 0.1 * vnoise(x * 0.6, y * 0.02) + 0.04 * hash(x, y);
  },
  // کش یقه و مچ: ریب عمودی
  rib: (x) => 0.74 + 0.22 * Math.pow(0.5 + 0.5 * Math.cos((x * Math.PI * 2) / 5), 2),
  // رویهٔ توری کفش
  shoe(x, y) {
    const fx = (x % 7) - 3.5, fy = ((y + (Math.floor(x / 7) % 2) * 3.5) % 7) - 3.5;
    return 0.92 - 0.16 * Math.exp(-(fx * fx + fy * fy) / 3) + 0.04 * vnoise(x * 0.2, y * 0.2);
  },
  sole: (x, y) => 0.82 + 0.12 * vnoise(x * 0.5, y * 0.5) + 0.05 * hash(x, y),
  // رشته‌های مو در امتداد عمودی + نوار براق
  hair: (x, y, s) => 0.7 + 0.22 * vnoise(x * 0.7, y * 0.04) + 0.1 * Math.exp(-Math.pow((y / s - 0.35) * 6, 2)),
  // پارچهٔ کرباسی (کلاه و کوله)
  canvas: (x, y) => 0.84 + 0.1 * Math.abs(Math.sin(x * 2.1) * Math.sin(y * 2.1)) + 0.05 * vnoise(x * 0.3, y * 0.3),
  metal: (x, y) => 0.9 + 0.1 * vnoise(x * 0.05, y * 1.2),
};
PATTERN.sleeve = PATTERN.knit;
// آرم روی تکهٔ کوچکی است؛ بافت زمینه‌اش درشت‌تر کشیده می‌شود تا با سینه یکی باشد
PATTERN.logo = (x, y) => PATTERN.knit(x / 5, y / 5);
const ROUGH = { plain: 0.6, skin: 0.55, knit: 0.92, sleeve: 0.92, denim: 0.86, shoe: 0.5, hair: 0.66, logo: 0.9, rib: 0.94, sole: 0.78, eye: 0.08, canvas: 0.82, metal: 0.32 };

// خط دوخت نقطه‌چین
function stitch(g, x0, y0, x1, y1) {
  g.save();
  g.setLineDash([3, 2]);
  g.lineWidth = 1.2;
  g.strokeStyle = 'rgba(0,0,0,0.32)';
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.beginPath(); g.moveTo(x0 + 1, y0 + 1); g.lineTo(x1 + 1, y1 + 1); g.stroke();
  g.restore();
}
// آرم سینه: قلهٔ دوتایی «اوج» با خورشید
function logoPath(g, cx, cy, r) {
  g.beginPath();
  g.moveTo(cx - r, cy + r * 0.55);
  g.lineTo(cx - r * 0.35, cy - r * 0.45);
  g.lineTo(cx, cy + r * 0.1);
  g.lineTo(cx + r * 0.38, cy - r * 0.75);
  g.lineTo(cx + r, cy + r * 0.55);
  g.closePath();
}

let MAPS = null;
// سه بافت مشترک: map (ضریب رنگ)، roughnessMap و emissiveMap (فقط آرم)؛ بدون DOM (آزمون‌های node) هیچ
export function fabricMaps() {
  if (MAPS !== null) return MAPS;
  if (typeof document === 'undefined') return (MAPS = false);
  const S = 512, T = S / N;
  const mk = (w) => { const c = document.createElement('canvas'); c.width = c.height = w; return c; };
  const alb = mk(S), rgh = mk(128), emi = mk(256);
  const g = alb.getContext('2d'), gr = rgh.getContext('2d'), ge = emi.getContext('2d');
  const img = g.createImageData(S, S), d = img.data;
  gr.fillStyle = '#000'; gr.fillRect(0, 0, 128, 128);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, 256, 256);
  for (const [name, idx] of Object.entries(TILE)) {
    const col = idx % N, row = Math.floor(idx / N), f = PATTERN[name];
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const v = Math.max(0, Math.min(1, f(x, y, T)));
      const o = ((row * T + y) * S + col * T + x) * 4;
      d[o] = d[o + 1] = d[o + 2] = v * 255;
      d[o + 3] = 255;
    }
    const rv = Math.round(ROUGH[name] * 255);
    gr.fillStyle = `rgb(${rv},${rv},${rv})`;
    gr.fillRect(col * 32, row * 32, 32, 32);
  }
  g.putImageData(img, 0, 0);
  const at = (idx, u, v) => [((idx % N) + PAD + u * (1 - 2 * PAD)) * T, (Math.floor(idx / N) + 1 - PAD - v * (1 - 2 * PAD)) * T];
  // درزها: تنه در لبهٔ هر وجه، آستین و شلوار در دو پهلو (u=۰ و ۰٫۵ در کپسول)
  {
    const [x0, y0] = at(TILE.knit, 0.04, 1), [x1, y1] = at(TILE.knit, 0.96, 0.06);
    stitch(g, x0, y0, x0, y1); stitch(g, x1, y0, x1, y1);
    stitch(g, x0, y1, x1, y1);
  }
  for (const idx of [TILE.sleeve, TILE.denim]) {
    for (const u of [0.02, 0.5]) {
      const [x, ya] = at(idx, u, 0), [, yb] = at(idx, u, 1);
      stitch(g, x, ya, x, yb);
      if (idx === TILE.denim) stitch(g, x + 4, ya, x + 4, yb);
    }
  }
  // سرآستین کش‌باف
  {
    const [xa, ya] = at(TILE.sleeve, 0, 0.16), [xb, yb] = at(TILE.sleeve, 1, 0);
    for (let x = xa; x < xb; x += 5) { g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x, ya, 2, yb - ya); }
    stitch(g, xa, ya, xb, ya);
  }
  // دوخت دور کفش
  { const [xa, y] = at(TILE.shoe, 0, 0.22), [xb] = at(TILE.shoe, 1, 0.22); stitch(g, xa, y, xb, y); }
  // آرم: روشن با دورگیر تیره روی پارچه، و همان شکل در بافت درخشان
  {
    const [cx, cy] = at(TILE.logo, 0.5, 0.5);
    g.lineJoin = 'round';
    logoPath(g, cx, cy, T * 0.3);
    g.fillStyle = '#fff'; g.fill();
    g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.stroke();
    g.beginPath(); g.arc(cx - T * 0.2, cy - T * 0.3, T * 0.07, 0, Math.PI * 2); g.fill();
    const k = 256 / S;
    ge.fillStyle = '#fff';
    logoPath(ge, cx * k, cy * k, T * 0.3 * k);
    ge.fill();
    ge.beginPath(); ge.arc((cx - T * 0.2) * k, (cy - T * 0.3) * k, T * 0.07 * k, 0, Math.PI * 2); ge.fill();
    gr.fillStyle = 'rgb(120,120,120)';
    gr.fillRect(Math.floor(cx / 4) - 6, Math.floor(cy / 4) - 6, 12, 12);
  }
  const tex = (c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace; // ضریب خطی روی رنگ رأس
    t.anisotropy = 4;
    return t;
  };
  return (MAPS = { map: tex(alb), roughnessMap: tex(rgh), emissiveMap: tex(emi) });
}
