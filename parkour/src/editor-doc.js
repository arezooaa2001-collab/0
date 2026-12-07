// مدل دادهٔ «سازندهٔ مرحله»: سند فشردهٔ ویرایشگر ← مرحلهٔ کامل بازی (سکوها، موانع، دستگیره‌ها و مسیر رقبا)
// بدون وابستگی به DOM و three؛ هم ویرایشگر و هم آزمون‌های Node از همین استفاده می‌کنند.
import { THEMES, MAX_LEVEL, PHYS } from './config.js';
import { POWERUPS } from './progression-data.js';
import { Solver } from './solver.js';
import { MECH, railCurve, prepRail, railEndSpeed } from './mech-phys.js';
import { clamp, fa } from './util.js';

export const DOC_VERSION = 1;
export const GRID = 0.5; // شبکهٔ جای‌گذاری (متر)
export const ROT = Math.PI / 12; // گام چرخش ۱۵ درجه
export const MAX_ITEMS = 300;
export const NAME_MAX = 24;
const LIM = { xz: 400, yMin: -60, yMax: 160 };
const TAU = Math.PI * 2;

const PU_TYPES = ['shield', 'coin2', 'magnet', 'spring', 'jetpack'];
const puLabel = (id) => { const p = POWERUPS.find((x) => x.id === id); return p ? `${p.icon} ${p.name}` : id; };
const meters = (arr) => arr.map((v) => `${fa(v)} متر`);
const secs = (arr) => arr.map((v) => `${fa(v)} ثانیه`);

// گونه‌های قطعه. cat: plat = سکوی مسیر، grab = دستگیرهٔ مسیر، haz = مانع روی یک سکو، free = آزاد (قدرت، سکه)
// opts: گزینه‌های چرخشی؛ در سند فقط اندیس گزینه (k) ذخیره می‌شود.
export const KINDS = {
  start: { cat: 'plat', icon: '🚦', name: 'شروع', fixed: true, opts: [] },
  finish: { cat: 'plat', icon: '🏁', name: 'پایان', fixed: true, noRot: true, opts: [] },
  box: { cat: 'plat', icon: '⬜', name: 'سکو', opts: [{ k: 's', label: 'اندازه', vals: [[3, 3], [2, 2], [4.5, 4.5], [3, 7], [4, 12], [7, 7]], names: ['کوچک', 'ریز', 'متوسط', 'باریک', 'راهرو', 'بزرگ'] }] },
  cyl: { cat: 'plat', icon: '⚪', name: 'ستون گرد', noRot: true, opts: [{ k: 's', label: 'اندازه', vals: [1.3, 0.9, 1.8, 2.6], names: ['کوچک', 'ریز', 'متوسط', 'بزرگ'] }] },
  mover: {
    cat: 'plat', icon: '↔️', name: 'متحرک', opts: [
      { k: 'a', label: 'جهت', vals: ['side', 'fwd', 'up'], names: ['چپ و راست', 'جلو و عقب', 'بالا و پایین'] },
      { k: 'm', label: 'دامنه', vals: [2.5, 1.5, 4], names: meters([2.5, 1.5, 4]) },
      { k: 'p', label: 'دوره', vals: [4.5, 3, 6], names: secs([4.5, 3, 6]) },
      { k: 's', label: 'اندازه', vals: [3, 2.2], names: ['بزرگ', 'کوچک'] },
    ],
  },
  crumble: { cat: 'plat', icon: '🧱', name: 'ریزان', opts: [{ k: 's', label: 'اندازه', vals: [3, 2, 4], names: ['متوسط', 'کوچک', 'بزرگ'] }] },
  blink: { cat: 'plat', icon: '💡', name: 'چشمک‌زن', opts: [{ k: 'p', label: 'دوره', vals: [3.4, 2.4], names: ['آرام', 'تند'] }, { k: 's', label: 'اندازه', vals: [3, 2.2], names: ['بزرگ', 'کوچک'] }] },
  bounce: { cat: 'plat', icon: '🟢', name: 'پرتاب‌گر', noRot: true, opts: [] },
  ice: { cat: 'plat', icon: '🧊', name: 'یخ', opts: [{ k: 's', label: 'طول', vals: [[3, 6], [3, 9], [4, 13]], names: ['کوتاه', 'متوسط', 'بلند'] }] },
  checkpoint: { cat: 'plat', icon: '🚩', name: 'پرچم', opts: [] },
  laser: { cat: 'haz', icon: '⚡', name: 'لیزر', noRot: true, opts: [{ k: 't', label: 'نوع', vals: ['full', 'low'], names: ['دیوار کامل', 'پایین (بپر)'] }, { k: 'p', label: 'ریتم', vals: [3.2, 2.4], names: ['آرام', 'تند'] }] },
  hammer: { cat: 'haz', icon: '🔨', name: 'چکش', noRot: true, opts: [{ k: 'p', label: 'سرعت', vals: [1.8, 2.4, 1.4], names: ['متوسط', 'تند', 'آرام'] }] },
  slide: { cat: 'haz', icon: '⛔', name: 'میلهٔ سُر', noRot: true, opts: [] },
  vault: { cat: 'haz', icon: '🚧', name: 'مانع کوتاه', noRot: true, opts: [{ k: 's', label: 'ارتفاع', vals: [0.85, 1.05], names: ['کوتاه', 'بلند'] }] },
  swing: { cat: 'grab', icon: '🤸', name: 'میلهٔ تاب', opts: [] },
  zip: { cat: 'grab', icon: '🚡', name: 'طناب', opts: [{ k: 's', label: 'طول', vals: [18, 12, 24], names: meters([18, 12, 24]) }] },
  hook: { cat: 'grab', icon: '⚓', name: 'قلاب', noRot: true, opts: [{ k: 't', label: 'نوع', vals: ['swing', 'pull'], names: ['تاب‌خوردن', 'کشیدن'] }] },
  // سازوکارهای ۴.۰ (mech-phys.js). mech = پیوند مسیر بین دو سکو مثل دستگیره‌ها؛ lift = ارتفاع نسبت به سکوی قبلی هنگام گذاشتن
  // ریل: نقطهٔ قطعه = ابتدای ریل · فن: نقطهٔ قطعه = دهانهٔ فن (پایین ستون) · دروازه: نقطهٔ قطعه = مرکز حلقهٔ ورود؛
  // حلقهٔ خروج خودکار پشت سکوی بعدی است و رو به جهت همان سکو (با چرخاندن آن سکو جهت خروج عوض می‌شود).
  rail: {
    cat: 'grab', mech: 'rail', icon: '🛤️', name: 'ریل', lift: 0.4, opts: [
      { k: 'l', label: 'طول', vals: [14, 10, 18], names: meters([14, 10, 18]) },
      { k: 'd', label: 'شیب', vals: [1.5, 0, 3, -1], names: ['کمی پایین', 'صاف', 'تند', 'رو به بالا'] },
      { k: 'b', label: 'خم', vals: [0, 1, -1], names: ['صاف', 'به چپ', 'به راست'] },
    ],
  },
  pad: { cat: 'haz', icon: '⏩', name: 'پد سرعت', noRot: true, opts: [] },
  fan: {
    cat: 'grab', mech: 'fan', icon: '💨', name: 'فن هوا', noRot: true, lift: -3, opts: [
      { k: 'h', label: 'ارتفاع ستون', vals: [9, 6, 13], names: meters([9, 6, 13]) },
      { k: 's', label: 'پهنا', vals: [1.8, 1.5, 2.2], names: ['متوسط', 'باریک', 'پهن'] },
    ],
  },
  portal: { cat: 'grab', mech: 'portal', icon: '🌀', name: 'دروازه', lift: 1.3, opts: [] },
  pu: { cat: 'free', icon: '🎁', name: 'قدرت', noRot: true, opts: [{ k: 't', label: 'نوع', vals: PU_TYPES, names: PU_TYPES.map(puLabel) }] },
  coins: { cat: 'free', icon: '🪙', name: 'سکه', opts: [{ k: 's', label: 'تعداد', vals: [5, 3, 8], names: [fa(5), fa(3), fa(8)] }] },
};
// ترتیب دکمه‌های نوار قطعه‌ها
export const PALETTE = ['box', 'cyl', 'mover', 'crumble', 'blink', 'bounce', 'ice', 'checkpoint', 'laser', 'hammer', 'slide', 'vault', 'swing', 'zip', 'hook', 'rail', 'pad', 'fan', 'portal', 'pu', 'coins'];
export const isRoute = (k) => KINDS[k] && (KINDS[k].cat === 'plat' || KINDS[k].cat === 'grab');
const HOST_KINDS = new Set(['static', 'ice', 'start', 'finish', 'checkpoint', 'mover', 'elevator']);
const PAD_HOSTS = new Set(['static', 'ice', 'start', 'checkpoint']); // پد ثابت است؛ روی سکوی متحرک نه
const NO_RUN = new Set(['bounce', 'mover', 'elevator']);
const CENTER_ENTRY = new Set(['bounce', 'mover', 'elevator', 'blink']);

function optOf(it, key) {
  const o = KINDS[it.k].opts.find((x) => x.k === key);
  return o ? o.vals[it[key] | 0] : undefined;
}
const snap = (v, g = GRID) => Math.round(v / g) * g;
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const snapYawSteps = (yaw) => ((Math.round(yaw / ROT) % 24) + 24) % 24;

// ---------- پاک‌سازی سند (کدهای دیگران قابل اعتماد نیستند) ----------
export function cleanName(v) {
  return String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f<>‪-‮⁦-⁩]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}
function cleanItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const k = typeof raw.k === 'string' && Object.prototype.hasOwnProperty.call(KINDS, raw.k) ? raw.k : null;
  if (!k) return null;
  const it = {
    k,
    x: snap(clamp(num(raw.x), -LIM.xz, LIM.xz)),
    y: snap(clamp(num(raw.y), LIM.yMin, LIM.yMax)),
    z: snap(clamp(num(raw.z), -LIM.xz, LIM.xz)),
  };
  const r = Math.round(num(raw.r));
  if (!KINDS[k].noRot && r) it.r = ((r % 24) + 24) % 24;
  for (const o of KINDS[k].opts) {
    const v = clamp(Math.round(num(raw[o.k])), 0, o.vals.length - 1);
    if (v) it[o.k] = v;
  }
  return it;
}
// سند معتبر یا null. همیشه دقیقاً یک «شروع» اول و یک «پایان» آخر دارد.
export function sanitizeDoc(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return null;
  let items = [];
  for (const r of raw.items.slice(0, MAX_ITEMS + 2)) { const it = cleanItem(r); if (it) items.push(it); }
  let start = items.find((it) => it.k === 'start');
  let finish = null;
  for (const it of items) if (it.k === 'finish') finish = it;
  items = items.filter((it) => it.k !== 'start' && it.k !== 'finish').slice(0, MAX_ITEMS - 2);
  if (!start) start = { k: 'start', x: 0, y: 0, z: 0 };
  if (!finish) {
    const last = items.filter((it) => isRoute(it.k)).pop() || start;
    finish = { k: 'finish', x: last.x, y: last.y, z: last.z + 14 };
  }
  const theme = THEMES.some((t) => t.id === raw.theme) ? raw.theme : THEMES[0].id;
  return { v: DOC_VERSION, name: cleanName(raw.name) || 'مرحلهٔ بی‌نام', theme, d: Math.round(clamp(num(raw.d, 0.3), 0, 1) * 100) / 100, items: [start, ...items, finish] };
}

// ---------- ابعاد و هندسه ----------
// سختی ۰…۱ ← شمارهٔ مرحلهٔ هم‌ارز (عکس difficulty() در level.js)
export function levelForD(d) {
  return clamp(Math.round(8 * (Math.pow(1 + MAX_LEVEL / 8, clamp(d, 0, 1)) - 1)), 1, MAX_LEVEL);
}
function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h >>> 0;
}
// فاز ثابت بر اساس جای قطعه (با جابه‌جایی ترتیب عوض نمی‌شود)
const phase8 = (it) => (((Math.round(it.x * 2) * 7 + Math.round(it.z * 2) * 13) % 8) + 8) % 8 / 8;
const fwd = (yaw) => ({ x: Math.sin(yaw), z: Math.cos(yaw) });
const right = (yaw) => ({ x: Math.cos(yaw), z: -Math.sin(yaw) });
export function localOf(p, x, z) {
  const dx = x - p.x, dz = z - p.z, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return [c * dx - s * dz, s * dx + c * dz];
}
export function worldOf(p, lx, lz) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return { x: p.x + c * lx + s * lz, z: p.z - s * lx + c * lz };
}
// نیم‌طول سکو در یک جهت جهانی (برای فاصله‌گذاری)
export function halfAlong(p, yaw) {
  if (p.shape === 'cyl') return p.r;
  const d = fwd(yaw), [lx, lz] = [Math.cos(p.yaw) * d.x - Math.sin(p.yaw) * d.z, Math.sin(p.yaw) * d.x + Math.cos(p.yaw) * d.z];
  return Math.abs(lx) * p.sx / 2 + Math.abs(lz) * p.sz / 2;
}

export function makePlat(it, id = 0) {
  const p = { id, order: id, seg: id, shape: 'box', kind: 'static', x: it.x, z: it.z, top: it.y, yaw: (it.r || 0) * ROT, sx: 3, sy: 0.9, sz: 3 };
  switch (it.k) {
    case 'start': Object.assign(p, { kind: 'start', sx: 16, sz: 14, sy: 2 }); break;
    case 'finish': Object.assign(p, { kind: 'finish', sx: 16, sz: 16, sy: 2 }); break;
    case 'checkpoint': Object.assign(p, { kind: 'checkpoint', sx: 6.5, sz: 6, sy: 1.4 }); break;
    case 'box': case 'ice': {
      const [w, l] = optOf(it, 's');
      Object.assign(p, { kind: it.k === 'ice' ? 'ice' : 'static', sx: w, sz: l, sy: l > 6 ? 1.2 : 0.9 });
      break;
    }
    case 'crumble': p.kind = 'crumble'; p.sx = p.sz = optOf(it, 's'); break;
    case 'blink': Object.assign(p, { kind: 'blink', period: optOf(it, 'p'), phase: phase8(it), onFrac: 0.62 }); p.sx = p.sz = optOf(it, 's'); break;
    case 'bounce': Object.assign(p, { kind: 'bounce', sx: 2.6, sz: 2.6 }); break;
    case 'cyl': Object.assign(p, { shape: 'cyl', r: optOf(it, 's'), sy: 1.2 }); delete p.sx; delete p.sz; break;
    case 'mover': {
      const ax = optOf(it, 'a');
      p.sx = p.sz = optOf(it, 's');
      p.amp = optOf(it, 'm');
      p.period = optOf(it, 'p');
      p.phase = phase8(it) * TAU;
      if (ax === 'up') { p.kind = 'elevator'; p.axis = { x: 0, y: 1, z: 0 }; }
      else { p.kind = 'mover'; const a = ax === 'side' ? right(p.yaw) : fwd(p.yaw); p.axis = { x: a.x, y: 0, z: a.z }; }
      break;
    }
  }
  p.y = p.top - p.sy / 2;
  return p;
}
function makeGrab(it) {
  const yaw = (it.r || 0) * ROT;
  if (it.k === 'swing') return { type: 'bar', x: it.x, y: it.y, z: it.z, yaw, len: 3.4 };
  if (it.k === 'zip') {
    const len = optOf(it, 's'), f = fwd(yaw), drop = Math.round(len * 0.17 * 2) / 2;
    return { type: 'zip', a: { x: it.x, y: it.y, z: it.z }, b: { x: it.x + f.x * len, y: it.y - drop, z: it.z + f.z * len } };
  }
  return { type: 'hook', x: it.x, y: it.y, z: it.z, pull: optOf(it, 't') === 'pull' };
}
// سازوکار مسیر ← { data: دادهٔ L.rails/fans/portals، conn: توصیف پیوند برای مسیر و جای‌گذاری }
// conn مثل دستگیره‌هاست: a/b = نقطهٔ ورود/خروج (یا خودش یک نقطه است)، yaw = جهت خروج
function makeMech(it) {
  const kind = KINDS[it.k].mech, yaw = (it.r || 0) * ROT;
  if (kind === 'rail') {
    const len = optOf(it, 'l'), drop = optOf(it, 'd'), f = fwd(yaw), rt = right(yaw);
    const bend = optOf(it, 'b') * len * 0.12;
    const S = { x: it.x, y: it.y, z: it.z };
    const E = { x: S.x + f.x * len, y: S.y - drop, z: S.z + f.z * len };
    const C = { x: (S.x + E.x) / 2 + rt.x * bend, y: (S.y + E.y) / 2 + (drop > 0 ? 0.25 : 0), z: (S.z + E.z) / 2 + rt.z * bend };
    const data = { pts: railCurve(S, C, E, Math.max(6, Math.ceil(len / 1.4))) };
    // طول پرواز بعد از پرتاب انتهای ریل تا سکویی ۰٫۴۵ متر پایین‌تر (مثل سازندهٔ رویه‌ای)؛ برای جای سکوی فرود
    const up = MECH.railLaunchUp, G = PHYS.gravity;
    const fly = railEndSpeed(prepRail(data, 0), 3.5) * (up / G + Math.sqrt((2 * (up * up / (2 * G) + 0.45)) / (G * PHYS.fallMult))) * 0.92;
    return { data, conn: { type: 'rail', a: S, b: E, yaw: Math.atan2(E.x - C.x, E.z - C.z), fly } };
  }
  if (kind === 'fan') {
    const r = optOf(it, 's'), y1 = it.y + optOf(it, 'h');
    const data = { x: it.x, z: it.z, y0: it.y, y1, r };
    return { data, conn: { type: 'fan', x: it.x, y: y1, z: it.z, y0: it.y, r, yaw } };
  }
  const a = { x: it.x, y: it.y, z: it.z, yaw };
  const data = { a, b: null, r: MECH.portalR };
  return { data, conn: { type: 'portal', a, b: null, yaw } };
}
const MECH_LIST = { rail: 'rails', fan: 'fans', portal: 'portals' };
// پیوند مسیر یک قطعهٔ دستگیره/سازوکار (همان چیزی که docToLevel می‌سازد)
export const connOfItem = (it) => (KINDS[it.k].mech ? makeMech(it).conn : makeGrab(it));
// حلقهٔ خروج دروازه: پشت سکوی بعد از آن، رو به جهت سکو (ستون گرد: جهت خود دروازه)
function portalExit(conn, p) {
  const yaw = p.shape === 'box' ? p.yaw : conn.yaw, f = fwd(yaw);
  const back = Math.max(0, halfAlong(p, yaw) - 1.2);
  return { x: p.x - f.x * back, y: p.top + 1.3, z: p.z - f.z * back, yaw };
}
// ارتفاع کف قطعهٔ بعد از یک پیوند (برای جای‌گذاری و صفحهٔ کار ویرایشگر)
export function connFloorY(g) {
  if (g.type === 'bar') return g.y - 3.2;
  if (g.type === 'zip') return g.b.y - 3;
  if (g.type === 'rail') return g.b.y - 0.45;
  if (g.type === 'fan') return g.y - 2.4;
  if (g.type === 'portal') return g.a.y - 1.3;
  return g.y - 6;
}
// نقطه‌ای که دونده برای گرفتن دستگیره به سمتش می‌رود / بعد از رها کردن از آن می‌آید
const grabIn = (g) => g.a || g;
const grabOut = (g) => (g.type === 'portal' ? g.b || g.a : g.b || g);
const ROUTE_OF = { bar: 'swing', zip: 'zip', hook: 'grapple' };

// لنگر روی سکو رو به یک نقطهٔ جهانی؛ entry = جای فرود، exit = جای پرش
function anchorToward(p, wx, wz, mode) {
  if (mode === 'entry' && CENTER_ENTRY.has(p.kind)) return { p: p.id, lx: 0, lz: 0 };
  let [lx, lz] = localOf(p, wx, wz);
  const l = Math.hypot(lx, lz);
  if (l < 1e-6) return { p: p.id, lx: 0, lz: 0 };
  lx /= l; lz /= l;
  if (p.shape === 'cyl') { const k = p.r * 0.35; return { p: p.id, lx: lx * k, lz: lz * k }; }
  const minDim = Math.min(p.sx, p.sz);
  const m = mode === 'entry' ? (p.kind === 'finish' ? 2 : Math.min(1.1, minDim * 0.3)) : Math.min(0.5, minDim * 0.15);
  const hx = Math.max(0, p.sx / 2 - m), hz = Math.max(0, p.sz / 2 - m);
  const t = Math.min(Math.abs(lx) > 1e-6 ? hx / Math.abs(lx) : Infinity, Math.abs(lz) > 1e-6 ? hz / Math.abs(lz) : Infinity);
  return { p: p.id, lx: lx * t, lz: lz * t };
}
// سکوی میزبان یک مانع: سکوی چهارگوشی که نقطه رویش است و بالایش به ارتفاع نزدیک‌تر است
export function findHost(L, x, y, z, tolY = 1.2, kinds = HOST_KINDS) {
  let best = null, bestD = Infinity;
  for (const p of L.platforms) {
    if (p.shape !== 'box' || !kinds.has(p.kind)) continue;
    const [lx, lz] = localOf(p, x, z);
    if (Math.abs(lx) > p.sx / 2 + 0.3 || Math.abs(lz) > p.sz / 2 + 0.3) continue;
    const dy = Math.abs(p.top - y);
    if (dy <= tolY && dy < bestD) { best = p; bestD = dy; }
  }
  return best;
}

// پایان دویدن پیش از حلقهٔ دروازه‌ای که روی سکو ایستاده (null = حلقه بیرون از سکوست)
function ringRunEnd(p, a, ring) {
  const [lx, lz] = localOf(p, ring.x, ring.z);
  const hx = p.shape === 'cyl' ? p.r : p.sx / 2, hz = p.shape === 'cyl' ? p.r : p.sz / 2;
  if (Math.abs(lx) > hx || Math.abs(lz) > hz || ring.y - p.top > 2.6) return null;
  const dx = lx - a.lx, dz = lz - a.lz, d = Math.hypot(dx, dz);
  if (d < 1) return null;
  const k = Math.min(2.6, d * 0.6) / d;
  return { p: p.id, lx: lx - dx * k, lz: lz - dz * k };
}

// ---------- سند ← مرحلهٔ کامل ----------
// خروجی با Course، PhysicsWorld، BotManager، Solver، Extras و نوار پیشرفت سازگار است.
// L.editor نگاشت قطعه‌های سند به سکو/دستگیره/مانع و فهرست مشکلات ساختاری را نگه می‌دارد.
export function docToLevel(doc) {
  const items = doc.items;
  const d = clamp(num(doc.d, 0.3), 0, 1);
  const theme = THEMES.find((t) => t.id === doc.theme) || THEMES[0];
  const L = {
    level: levelForD(d), mode: 'forward', seed: hashStr(JSON.stringify(items)), salt: 0, d, theme, opts: { custom: true },
    custom: true, name: doc.name,
    platforms: [], hazards: [], coins: [], route: [], checkpoints: [], segments: [], grabs: [], powerups: [], shortcuts: [],
    rails: [], pads: [], fans: [], portals: [],
    start: null, finish: null, tower: null, boss: null, killY: [], bounds: null,
  };
  const E = (L.editor = { platItem: [], grabItem: [], hazItem: [], itemRef: [], seq: [], routeTo: [], routeFrom: [], routeGrab: [], issues: [] });

  // ۱) قطعه‌های مسیر به ترتیب
  const seq = [];
  items.forEach((it, i) => {
    const cat = KINDS[it.k].cat;
    if (cat === 'plat') {
      const p = makePlat(it, L.platforms.length);
      L.platforms.push(p);
      E.platItem.push(i);
      E.itemRef[i] = { plat: p.id };
      seq.push({ i, p });
    } else if (cat === 'grab') {
      let g;
      if (KINDS[it.k].mech) {
        const m = makeMech(it), list = L[MECH_LIST[m.conn.type]];
        list.push(m.data);
        g = m.conn;
        g.m = list.length - 1;
        E.itemRef[i] = { conn: g };
      } else {
        g = makeGrab(it);
        L.grabs.push(g);
        E.itemRef[i] = { grab: L.grabs.length - 1, conn: g };
      }
      E.grabItem.push(i);
      if (seq.length && seq[seq.length - 1].g) {
        E.issues.push({ items: [i], msg: 'بین دو دستگیره باید یک سکو باشد؛ رقبا از این یکی رد نمی‌شوند.' });
        E.itemRef[i].skip = true;
      } else seq.push({ i, g });
    }
  });
  E.seq = seq.map((s) => s.i);
  const pointOf = (s, out) => (s.g ? (out ? grabOut(s.g) : grabIn(s.g)) : s.p);
  // سکوی بعد از دروازه جهت خودش را نگه می‌دارد (حلقهٔ خروج رو به همان جهت است)
  const afterPortal = (q) => q > 0 && seq[q - 1].g && seq[q - 1].g.type === 'portal';
  for (let q = 0; q < seq.length - 1; q++) {
    const g = seq[q].g;
    if (g && g.type === 'portal' && seq[q + 1].p) g.b = L.portals[g.m].b = portalExit(g, seq[q + 1].p);
  }
  // دروازهٔ بیرون از مسیر (دو پیوند پشت سر هم): خروج جلوی خودش تا فیزیک سالم بماند
  for (const q of L.portals) if (!q.b) { const f = fwd(q.a.yaw); q.b = { x: q.a.x + f.x * 4, y: q.a.y, z: q.a.z + f.z * 4, yaw: q.a.yaw }; }

  // ۲) جهت خودکار پایان و برگرداندن سکوهای قرینه تا مسیر در جهت +z محلی باشد (برای انتظار رقبا پشت موانع)
  for (let q = 1; q < seq.length; q++) {
    const p = seq[q].p;
    if (!p || afterPortal(q)) continue;
    const from = pointOf(seq[q - 1], true);
    if (p.kind === 'finish') {
      if (Math.hypot(p.x - from.x, p.z - from.z) > 0.5) p.yaw = snapYawSteps(Math.atan2(p.x - from.x, p.z - from.z)) * ROT;
      continue;
    }
    if (p.shape !== 'box' || p.kind === 'start' || p.kind === 'bounce' || q === seq.length - 1) continue;
    const to = pointOf(seq[q + 1], false);
    const a = anchorToward(p, from.x, from.z, 'entry'), b = anchorToward(p, to.x, to.z, 'exit');
    if (b.lz < a.lz - 0.01) p.yaw = (p.yaw + Math.PI) % TAU;
  }

  // ۳) موانع روی سکوی میزبان، پدهای سرعت، قدرت‌ها و سکه‌ها
  const hazOn = {}, padOn = {};
  items.forEach((it, i) => {
    const cat = KINDS[it.k].cat;
    if (it.k === 'pad') {
      const host = findHost(L, it.x, it.y, it.z, 1.2, PAD_HOSTS);
      if (!host) {
        E.itemRef[i] = { pad: -1 };
        E.issues.push({ items: [i], msg: `«${KINDS.pad.name}» باید روی یک سکوی چهارگوش ثابت باشد.` });
        return;
      }
      const w = Math.min(2, host.sx - 0.4), [lx, lz] = localOf(host, it.x, it.z);
      const hw = Math.max(0, host.sx / 2 - w / 2 - 0.1), hl = Math.max(0, host.sz / 2 - 1);
      E.itemRef[i] = { pad: L.pads.length };
      padOn[host.id] = L.pads.length;
      L.pads.push({ p: host.id, lx: clamp(lx, -hw, hw), lz: clamp(lz, -hl, hl), ry: 0, w, l: 1.8 });
    } else if (cat === 'haz') {
      const host = findHost(L, it.x, it.y, it.z);
      if (!host) {
        E.itemRef[i] = { haz: -1 };
        E.issues.push({ items: [i], msg: `«${KINDS[it.k].name}» باید روی یک سکوی چهارگوش باشد.` });
        return;
      }
      const lz = clamp(localOf(host, it.x, it.z)[1], -host.sz / 2 + 0.6, host.sz / 2 - 0.6);
      const list = (hazOn[host.id] = hazOn[host.id] || []);
      const nSame = list.filter((h) => h.type === it.k).length;
      let h;
      if (it.k === 'laser') h = { type: 'laser', p: host.id, lz, w: host.sx, period: optOf(it, 'p'), phase: (nSame * 0.35) % 1, onFrac: 0.5, low: optOf(it, 't') === 'low' };
      else if (it.k === 'hammer') h = { type: 'hammer', p: host.id, lz, arm: 5.2, amp: 1.15, speed: optOf(it, 'p'), phase: nSame * 1.7 + 0.4 };
      else if (it.k === 'slide') h = { type: 'bar', p: host.id, lz, w: host.sx + 0.6, y0: 1.05, y1: 3.4 };
      else h = { type: 'vault', p: host.id, lz, w: host.sx * 0.86, y0: 0, y1: optOf(it, 's'), depth: 0.5 };
      list.push(h);
      E.itemRef[i] = { haz: L.hazards.length };
      E.hazItem.push(i);
      L.hazards.push(h);
    } else if (it.k === 'pu') {
      let near = 0, nd = Infinity;
      for (const p of L.platforms) { const dd = Math.hypot(p.x - it.x, p.z - it.z); if (dd < nd) { nd = dd; near = p.id; } }
      E.itemRef[i] = { pu: L.powerups.length };
      L.powerups.push({ type: optOf(it, 't'), p: near, x: it.x, y: it.y, z: it.z });
    } else if (it.k === 'coins') {
      const n = optOf(it, 's'), f = fwd((it.r || 0) * ROT);
      E.itemRef[i] = { coins: L.coins.length, n };
      for (let k = 0; k < n; k++) {
        const o = (k - (n - 1) / 2) * 1.3;
        L.coins.push({ x: it.x + f.x * o, y: it.y, z: it.z + f.z * o });
      }
    }
  });

  // ۴) مسیر رقبا و حل‌کننده: پرش ← (پرچم/سوار شدن/پایان) ← دویدن روی سکو، تکه‌تکه پشت هر مانع
  const R = L.route;
  const push = (e, to = -1, from = -1, grab = -1) => { R.push(e); E.routeTo.push(to); E.routeFrom.push(from); E.routeGrab.push(grab); };
  const addRuns = (p, a, b, item) => {
    const dz = b.lz - a.lz, len = Math.hypot(b.lx - a.lx, dz) || 0.1;
    const cross = [];
    if (Math.abs(dz) > 1e-3) for (const h of hazOn[p.id] || []) { const s = (h.lz - a.lz) / dz; if (s > 0.02 && s < 0.98) cross.push({ s, h }); }
    cross.sort((u, v) => u.s - v.s);
    let prev = a;
    for (const { s, h } of cross) {
      const s2 = Math.min(0.99, s + 0.7 / len);
      const pt = { p: p.id, lx: a.lx + (b.lx - a.lx) * s2, lz: a.lz + dz * s2 };
      push({ type: h.type === 'bar' ? 'slide' : 'run', a: prev, b: pt, wait: h.type === 'laser' || h.type === 'hammer' ? h.type : undefined, hop: h.type === 'vault' || undefined, hard: h.type === 'hammer' ? 0.12 : 0.08 }, item, item);
      prev = pt;
    }
    push({ type: 'run', a: prev, b, hard: p.kind === 'crumble' ? 0.02 : 0.05 }, item, item);
  };
  const st = seq[0].p;
  {
    const f0 = fwd(st.yaw);
    L.start = { x: st.x - f0.x * 3, y: st.top, z: st.z - f0.z * 3, yaw: st.yaw, plat: st.id };
  }
  let cur = st, curA = { p: st.id, lx: 0, lz: -3 }, curItem = seq[0].i, pend = null;
  for (let q = 1; q < seq.length; q++) {
    const s = seq[q];
    if (s.g) { pend = s; continue; }
    const p = s.p;
    const tgt = pend ? grabIn(pend.g) : p;
    const mech = pend && pend.g.m !== undefined ? pend.g : null;
    let from = cur, padI;
    if (!NO_RUN.has(cur.kind)) {
      let ex = anchorToward(cur, tgt.x, tgt.z, 'exit');
      // حلقهٔ دروازه روی همین سکو: دویدن تا کمی قبل از حلقه (عبور از حلقه بخشی از پیوند است، نه دویدن)
      if (mech && mech.type === 'portal') ex = ringRunEnd(cur, curA, mech.a) || ex;
      // پد سرعت جلوتر روی همین سکو: دویدن تا کمی بعد از پد، بعد پرش با دورخیز از رویش (مثل سازندهٔ رویه‌ای)
      const pi = padOn[cur.id];
      if (!pend && pi !== undefined && L.pads[pi].lz > curA.lz + 0.3) {
        const pd = L.pads[pi];
        padI = pi;
        if (pd.lz + 1.1 < ex.lz) ex = { p: cur.id, lx: pd.lx, lz: pd.lz + 1.1 };
      }
      addRuns(cur, curA, ex, curItem);
      from = worldOf(cur, ex.lx, ex.lz);
    }
    if (pend) from = grabOut(pend.g);
    let b = anchorToward(p, from.x, from.z, 'entry');
    // بعد از دروازه: کمی جلوتر از حلقهٔ خروج، در جهت سکو
    if (mech && mech.type === 'portal' && p.shape === 'box' && p.kind !== 'bounce') b = { p: p.id, lx: 0, lz: Math.min(p.sz / 2 - 0.5, -p.sz / 2 + 2.4) };
    if (mech) push({ type: mech.type, [mech.type]: mech.m, b, hard: mech.type === 'portal' ? 0.05 : mech.type === 'rail' ? 0.12 : 0.15 }, s.i, curItem, pend.i);
    else if (pend) push({ type: ROUTE_OF[pend.g.type], grab: L.grabs.indexOf(pend.g), b, hard: pend.g.type === 'zip' ? 0.08 : 0.2 }, s.i, curItem, pend.i);
    else if (cur.kind === 'bounce') push({ type: 'bounce', b, hard: 0.1 }, s.i, curItem);
    else {
      const e = { type: 'jump', b, h: 1, hard: p.kind === 'mover' || p.kind === 'elevator' ? 0.4 : 0.3, waitBlink: p.kind === 'blink' || undefined };
      if (padI !== undefined) e.pad = padI;
      push(e, s.i, curItem);
    }
    if (p.kind === 'checkpoint') { push({ type: 'checkpoint', p: p.id }); L.checkpoints.push(p.id); }
    if (p.kind === 'mover' || p.kind === 'elevator') push({ type: 'ride', p: p.id, until: 'top', hard: 0.05 });
    if (p.kind === 'finish') {
      push({ type: 'finish', p: p.id });
      L.finish = { x: p.x, y: p.top, z: p.z, yaw: p.yaw, plat: p.id };
    }
    cur = p; curA = b; curItem = s.i; pend = null;
  }

  // ۵) ستون زیر سکوها (مثل سازندهٔ رویه‌ای)، ارتفاع مرگ، مرزها
  for (const p of L.platforms) {
    if (p.kind !== 'static' && p.kind !== 'start' && p.kind !== 'finish' && p.kind !== 'checkpoint') continue;
    if (p.shape === 'cyl') { p.column = true; continue; }
    if (p.sx * p.sz < 4) continue;
    let blocked = false;
    for (const q of L.platforms) {
      if (q === p || q.top >= p.top - 0.5) continue;
      const qr = q.shape === 'cyl' ? q.r : Math.max(q.sx, q.sz) / 2, pr = Math.max(p.sx, p.sz) / 2;
      if (Math.abs(q.x - p.x) < pr + qr + 1.5 && Math.abs(q.z - p.z) < pr + qr + 1.5) { blocked = true; break; }
    }
    if (!blocked) p.column = true;
  }
  const segMin = L.platforms.map((p) => p.top - (p.kind === 'elevator' ? p.amp * 2 : 0));
  for (let i = 0; i < segMin.length; i++) {
    let m = Infinity;
    for (let j = Math.max(0, i - 1); j <= Math.min(segMin.length - 1, i + 3); j++) m = Math.min(m, segMin[j]);
    L.killY[i] = m - 9;
  }
  L.segments = L.platforms.map((p) => p.kind);
  let minY = Infinity, maxY = -Infinity, sx = 0, sz = 0;
  const points = [];
  for (const p of L.platforms) {
    minY = Math.min(minY, p.top); maxY = Math.max(maxY, p.top);
    sx += p.x; sz += p.z;
    points.push({ x: p.x, y: p.top, z: p.z });
  }
  for (const g of L.grabs) { const a = grabIn(g), b = grabOut(g); points.push({ x: a.x, y: a.y, z: a.z }); if (b !== a) points.push({ x: b.x, y: b.y, z: b.z }); }
  for (const r of L.rails) for (const q of [r.pts[0], r.pts[r.pts.length - 1]]) points.push({ x: q[0], y: q[1], z: q[2] });
  for (const f of L.fans) points.push({ x: f.x, y: f.y0, z: f.z }, { x: f.x, y: f.y1, z: f.z });
  for (const q of L.portals) points.push({ x: q.a.x, y: q.a.y, z: q.a.z }, { x: q.b.x, y: q.b.y, z: q.b.z });
  const center = { x: sx / L.platforms.length, z: sz / L.platforms.length };
  let radius = 0;
  for (const p of points) radius = Math.max(radius, Math.hypot(p.x - center.x, p.z - center.z));
  L.bounds = { minY, maxY, center, radius, points };
  return L;
}

// ---------- اعتبارسنجی با فیزیک واقعی بازیکن ----------
const JUMPS = new Set(['jump', 'bounce', 'wallrun', 'swing', 'zip', 'grapple']);
export const levelAbilities = (L) => ({ grapple: L.grabs.some((g) => g.type === 'hook') });
// اجرای کامل و هم‌زمان (پیش از تست و اشتراک)؛ زمان سازنده را هم برای مدال‌ها می‌گذارد
export function validateLevel(L) {
  const res = new Solver(L, levelAbilities(L)).run();
  L.validation = res;
  L.devTime = res.devTime;
  return res;
}
// همان بررسی، پرش‌به‌پرش تا ویرایشگر بین فریم‌ها تقسیمش کند (همان منطق Solver.run)
export function* solveSteps(L) {
  const solver = new Solver(L, levelAbilities(L));
  let cur = L.start.plat;
  const fails = [];
  for (let i = 0; i < L.route.length; i++) {
    const e = L.route[i];
    if (e.type === 'run') cur = e.b.p;
    else if (JUMPS.has(e.type)) {
      if (!solver.trial(i, cur).ok) fails.push(i);
      cur = e.b.p;
      yield i;
    }
  }
  return { ok: !fails.length, fails };
}
// همهٔ مشکلات (ساختاری + پرش‌های ردنشدنی) به زبان قطعه‌های ویرایشگر
export function levelIssues(L, fails) {
  const E = L.editor, out = E.issues.slice();
  for (const i of fails || []) {
    const to = E.routeTo[i], from = E.routeFrom[i], grab = E.routeGrab[i];
    const e = L.route[i];
    const what = { swing: 'تاب با میله', zip: 'سُر خوردن با طناب', grapple: 'قلاب انداختن', bounce: 'پرتاب', rail: 'سُر خوردن روی ریل', fan: 'پرواز با فن هوا', portal: 'عبور از دروازه' }[e.type] || 'پرش';
    const ids = [to, grab, from].filter((x) => x >= 0);
    const fix = e.pad !== undefined ? 'باید هم با پد سرعت و هم بدون آن شدنی باشد؛ سکوی فرود را بلندتر کن یا پد را جابه‌جا کن.' : 'نزدیک‌ترش کن یا ارتفاع را کم کن.';
    out.push({ items: ids, jump: true, msg: `${what} از ${pieceLabel(L, from)} به ${pieceLabel(L, to)} با فیزیک واقعی ممکن نیست؛ ${fix}` });
  }
  return out;
}
// نام قطعه در پیام‌ها: همان برچسب شماره‌دار روی صحنه
function pieceLabel(L, i) {
  if (i < 0) return '؟';
  const q = L.editor.seq.indexOf(i);
  if (q === 0) return '«شروع»';
  if (q === L.editor.seq.length - 1) return '«پایان»';
  return q > 0 ? `«${fa(q)}»` : '«؟»';
}

// ---------- جای‌گذاری هوشمند: قطعهٔ تازه کنار قطعهٔ انتخابی، با فاصلهٔ پرش راحت ----------
function headingAt(L, i) {
  const E = L.editor, q = E.seq.indexOf(i);
  const ref = E.itemRef[i];
  if (ref && ref.conn) {
    const g = ref.conn;
    if (g.type === 'bar' || g.type === 'rail' || g.type === 'fan') return g.yaw;
    if (g.type === 'portal') return g.a.yaw;
    if (g.type === 'zip') return Math.atan2(g.b.x - g.a.x, g.b.z - g.a.z);
  }
  const P = pointOfItem(L, i, false);
  if (q > 0) {
    const prev = pointOfItem(L, E.seq[q - 1], true);
    if (Math.hypot(P.x - prev.x, P.z - prev.z) > 0.5) return Math.atan2(P.x - prev.x, P.z - prev.z);
  }
  if (ref && ref.plat !== undefined) return L.platforms[ref.plat].yaw;
  return 0;
}
function pointOfItem(L, i, out) {
  const ref = L.editor.itemRef[i];
  if (ref.plat !== undefined) return L.platforms[ref.plat];
  return out ? grabOut(ref.conn) : grabIn(ref.conn);
}
const along = (pt, yaw, dist) => { const f = fwd(yaw); return { x: pt.x + f.x * dist, z: pt.z + f.z * dist }; };

// قطعهٔ تازه بعد از قطعهٔ مرجع i (اندیس سند). خروجی: { item, at, finish? } — finish جای تازهٔ «پایان» اگر باید جلو برود.
export function suggestPlacement(doc, L, i, k) {
  const items = doc.items, E = L.editor, cat = KINDS[k].cat;
  const finIdx = items.length - 1;
  // مرجع: قطعهٔ مسیر (برای پایان، قطعهٔ قبل از آن)
  let ref = i;
  if (ref === undefined || ref < 0 || ref >= items.length) ref = E.seq[E.seq.length - 2];
  if (!isRoute(items[ref].k) || E.itemRef[ref].skip) {
    // مانع/قدرت انتخاب شده: نزدیک‌ترین قطعهٔ مسیر قبل از آن
    let r = ref;
    while (r > 0 && (!isRoute(items[r].k) || E.itemRef[r].skip)) r--;
    ref = r;
  }
  if (items[ref].k === 'finish') ref = E.seq[E.seq.length - 2];
  const refIt = items[ref], rr = E.itemRef[ref];
  const yaw = headingAt(L, ref);
  const r = KINDS[k].noRot ? 0 : snapYawSteps(yaw);
  const item = { k, x: 0, y: refIt.y, z: 0 };
  if (r) item.r = r;
  const refP = rr.plat !== undefined ? L.platforms[rr.plat] : null;
  const refG = rr.conn || null;

  if (cat === 'plat') {
    // فرود بعد از طناب، ریل یا پد سرعت سرعت زیادی دارد: سکوی چهارگوش بلند پیش‌فرض
    const fast = (refG && (refG.type === 'zip' || refG.type === 'rail')) || (refP && L.pads.some((d) => d.p === refP.id));
    if (fast && (k === 'box' || k === 'ice')) item.s = k === 'box' ? 4 : 2;
    const nP = makePlat(item, 0);
    nP.yaw = (item.r || 0) * ROT;
    Object.assign(item, placeAfterPiece(L, rr, yaw, halfAlong(nP, yaw)));
  }
  else if (cat === 'grab') {
    if (refG) Object.assign(item, along(grabOut(refG), yaw, 8), { y: grabOut(refG).y });
    else {
      const h = halfAlong(refP, yaw);
      if (k === 'rail') Object.assign(item, along(refP, yaw, h + 0.9), { y: refP.top + 0.4 });
      else if (k === 'fan') Object.assign(item, along(refP, yaw, h + 2.6), { y: refP.top - 3 });
      // حلقه روی سکوهای بلند (دویدن از وسطش)، وگرنه معلق بعد از لبه (پریدن از وسطش)
      else if (k === 'portal') Object.assign(item, h >= 3 ? along(refP, yaw, h - 1.5) : along(refP, yaw, h + 2.4), { y: refP.top + (h >= 3 ? 1.3 : 2.1) });
      else if (k === 'swing') Object.assign(item, along(refP, yaw, h + 4), { y: refP.top + 3.2 });
      else if (k === 'zip') Object.assign(item, along(refP, yaw, h - 1.2), { y: refP.top + 3 });
      else Object.assign(item, along(refP, yaw, h + 5), { y: refP.top + 6 });
    }
  } else if (cat === 'haz') {
    // روی سکوی مرجع (یا آخرین سکوی چهارگوش قبل از آن)، دور از موانع دیگرِ همان سکو
    const kinds = k === 'pad' ? PAD_HOSTS : HOST_KINDS;
    let host = refP && refP.shape === 'box' && kinds.has(refP.kind) ? refP : null;
    for (let q = E.seq.indexOf(ref); !host && q >= 0; q--) {
      const rf = E.itemRef[E.seq[q]];
      const P = rf.plat !== undefined ? L.platforms[rf.plat] : null;
      if (P && P.shape === 'box' && kinds.has(P.kind) && P.sz >= 2.5) host = P;
    }
    if (host) {
      const used = L.hazards.filter((h) => h.p === host.id).map((h) => h.lz);
      let bestLz = 0, bestD = -1;
      for (let lz = -host.sz / 2 + 1.5; lz <= host.sz / 2 - 1.5 + 1e-6; lz += 0.5) {
        const dd = used.length ? Math.min(...used.map((u) => Math.abs(u - lz))) : 10 - Math.abs(lz);
        if (dd > bestD + 1e-6) { bestD = dd; bestLz = lz; }
      }
      Object.assign(item, worldOf(host, 0, bestLz), { y: host.top });
    } else Object.assign(item, along(refP || grabOut(refG), yaw, 2));
  } else {
    const at = refP ? { x: refP.x, z: refP.z, y: refP.top } : grabOut(refG);
    Object.assign(item, { x: at.x, z: at.z, y: at.y + (k === 'pu' ? 1.2 : 1) });
  }
  const out = { item: sanitizeItemPos(item), at: Math.min(finIdx, ref + 1) };
  // اگر بعد از مرجع مستقیم «پایان» بود، پایان را جلوتر ببر تا مسیر پیوسته بماند
  if (isRoute(k) && E.seq[E.seq.indexOf(ref) + 1] === finIdx) {
    const tmp = docToLevel({ ...doc, items: [...items.slice(0, out.at), out.item, ...items.slice(out.at)] });
    const fin = placeAfterPiece(tmp, tmp.editor.itemRef[out.at], headingAt(tmp, out.at), 8);
    out.finish = sanitizeItemPos({ k: 'finish', x: fin.x, y: fin.y, z: fin.z });
  }
  return out;
}
// مرکز و ارتفاع سکوی بعدی (با نیم‌طول hN در جهت yaw) بعد از قطعهٔ مسیر rr
function placeAfterPiece(L, rr, yaw, hN) {
  if (rr.conn) return placeAfterConn(rr.conn, yaw, hN);
  const P = L.platforms[rr.plat];
  if (P.kind === 'bounce') return { ...along(P, yaw, halfAlong(P, yaw) + 4 + hN), y: P.top + 4 };
  return { ...along(P, yaw, halfAlong(P, yaw) + 3 + hN), y: P.top };
}
// مرکز و ارتفاع سکوی بعد از یک پیوند (دستگیره یا سازوکار). مسیرهای تایم تریل (trials-data.js) هم از همین استفاده می‌کنند.
export function placeAfterConn(G, yaw, hN) {
  if (G.type === 'bar') return { ...along(G, yaw, 4.2 + hN), y: G.y - 3.2 };
  // ریل: لبهٔ سکوی فرود کمی قبل از انتهای ریل (پرتاب انتهای ریل رویش می‌نشاندت)
  if (G.type === 'rail') return { ...along(G.b, G.yaw, Math.max(hN - 0.8, G.fly)), y: G.b.y - 0.45 };
  if (G.type === 'fan') return { ...along(G, yaw, G.r + 0.6 + hN), y: connFloorY(G) };
  // دروازه: سکوی خروج دور و بالاتر (حلقهٔ خروج خودش پشت این سکو می‌نشیند)
  if (G.type === 'portal') return { ...along(G.a, G.a.yaw, 12 + hN), y: G.a.y - 1.3 + 2 };
  // دونده درست زیر انتهای طناب رها می‌شود و حداکثر ۲–۳ متر جلوتر فرود می‌آید
  if (G.type === 'zip') return { ...along(G.b, yaw, Math.max(2, hN - 1)), y: G.b.y - 3 };
  return { ...along(G, yaw, Math.max(4, hN + 2.5)), y: G.y - 6 };
}
export function sanitizeItemPos(it) {
  it.x = snap(clamp(it.x, -LIM.xz, LIM.xz));
  it.y = snap(clamp(it.y, LIM.yMin, LIM.yMax));
  it.z = snap(clamp(it.z, -LIM.xz, LIM.xz));
  return it;
}

// مرحلهٔ تازه: شروع، دو سکو و پایان
export function newDoc(name, theme = THEMES[0].id) {
  let doc = { v: DOC_VERSION, name: cleanName(name) || 'مرحلهٔ من', theme, d: 0.3, items: [{ k: 'start', x: 0, y: 0, z: 0 }, { k: 'finish', x: 0, y: 0, z: 22 }] };
  for (const step of [{ k: 'box' }, { k: 'box', up: 0.5 }]) {
    const L = docToLevel(doc);
    const s = suggestPlacement(doc, L, doc.items.length - 2, step.k);
    if (step.up) s.item.y += step.up;
    doc.items.splice(s.at, 0, s.item);
    if (s.finish) doc.items[doc.items.length - 1] = s.finish;
  }
  return sanitizeDoc(doc);
}
