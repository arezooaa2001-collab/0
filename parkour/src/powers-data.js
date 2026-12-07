// داده‌ها و منطق خالص «جادهٔ ستاره»، تجهیزات و «ساخت شخصیت» (بدون DOM و three؛ در آزمون‌ها هم بارگذاری می‌شود)
import { SHOP_ITEMS } from './config.js';

// ---------- قدرت‌ها ----------
// هیچ مسیری به این‌ها نیاز ندارد؛ حل‌گر و رقبا بدونشان کار می‌کنند
export const POWERS = [
  { id: 'glide', icon: '🪽', name: 'بال‌پرواز', desc: 'وسط هوا پرش را دوباره بزن و نگه دار تا با بال نورانی آرام سُر بخوری.', how: 'لمسی: دکمهٔ پرش را نگه دار · صفحه‌کلید: Space · دسته: A' },
  { id: 'pound', icon: '💥', name: 'کوبش', desc: 'نزدیک اوج پرش سُر را بزن تا محکم به زمین بکوبی: روی فنر بلندتر می‌پری و سکوی ترک‌خورده فوری می‌شکند. (وسط سقوط تند، سُر همان غلت همیشگی است.)', how: 'لمسی: دکمهٔ سُر در هوا · صفحه‌کلید: Shift یا C · دسته: B' },
  { id: 'chain', icon: '⚡', name: 'جهش زنجیره‌ای', desc: 'درست لحظهٔ فرود دوباره بپر: هر جهش پشت سر هم (تا ۳ تا) کمی بلندتر و تندترت می‌کند.', how: 'پرش را درست پیش از رسیدن به زمین بزن' },
];
export const POWER_BY_ID = Object.fromEntries(POWERS.map((p) => [p.id, p]));

// کالاهای پولی که کوپن جاده رویشان تخفیف می‌دهد (قیمت‌ها همان فروشگاه)
export const COUPON_ITEMS = [
  { id: 'doubleJump', icon: '🌀', name: 'پرش دوبل', price: 900, has: (d) => !!(d.upgrades && d.upgrades.doubleJump), give: (d) => { d.upgrades.doubleJump = 1; } },
  { id: 'grapple', icon: '⚓', name: 'قلاب', price: 800, has: (d) => !!(d.owned && d.owned.grapple), give: (d) => { d.owned.grapple = true; } },
  { id: 'focus', icon: '◎', name: 'تمرکز و دش', price: 700, has: (d) => !!(d.owned && d.owned.focus), give: (d) => { d.owned.focus = true; } },
];
export const couponPrice = (item, pct) => Math.round(item.price * (1 - pct / 100));
// کوپنی که چیزی برای خریدن ندارد به سکه تبدیل می‌شود
export const couponCoins = (pct) => Math.round(pct * 8);

// ---------- جادهٔ ستاره ----------
// هر نشانه با رسیدن مجموع ستاره‌ها خودکار گرفته می‌شود. نوع جایزه: coins | power | coupon | part (تکهٔ سازندهٔ شخصیت)
export const ROAD = [
  { id: 'r1', stars: 8, coins: 120 },
  { id: 'r2', stars: 15, power: 'glide' },
  { id: 'r3', stars: 25, coupon: 40 },
  { id: 'r4', stars: 35, part: 'glasses:visor' },
  { id: 'r5', stars: 45, power: 'pound' },
  { id: 'r6', stars: 60, coins: 400 },
  { id: 'r7', stars: 75, part: 'hair:mohawk' },
  { id: 'r8', stars: 90, power: 'chain' },
  { id: 'r9', stars: 110, coupon: 50 },
  { id: 'r10', stars: 130, coins: 900 },
  { id: 'r11', stars: 155, part: 'hat:crown' },
  { id: 'r12', stars: 180, coins: 1500 },
  { id: 'r13', stars: 210, part: 'wing:gold' },
  { id: 'r14', stars: 250, coins: 2500 },
];

// وضعیت ذخیره (همیشه دفاعی خوانده می‌شود)
export function powersState(data) {
  const p = (data.powers = data.powers && typeof data.powers === 'object' ? data.powers : {});
  if (!Array.isArray(p.claimed)) p.claimed = [];
  if (!Array.isArray(p.coupons)) p.coupons = [];
  p.coupons = p.coupons.filter((x) => Number.isFinite(x) && x > 0 && x < 100);
  if (!p.off || typeof p.off !== 'object') p.off = {};
  if (typeof p.wing !== 'string') p.wing = '';
  return p;
}
export const claimedSet = (data) => new Set(powersState(data).claimed);
// نشانه‌هایی که ستاره‌شان رسیده ولی هنوز گرفته نشده‌اند
export const pendingRoad = (stars, data) => { const c = claimedSet(data); return ROAD.filter((m) => m.stars <= stars && !c.has(m.id)); };
export const nextRoad = (stars) => ROAD.find((m) => m.stars > stars) || null;
export const powerUnlocked = (data, id) => { const c = claimedSet(data); return ROAD.some((m) => m.power === id && c.has(m.id)); };
export const partUnlocked = (data, key) => { const c = claimedSet(data); return ROAD.some((m) => m.part === key && c.has(m.id)); };
export const powerOn = (data, id) => powerUnlocked(data, id) && !powersState(data).off[id];

// گرفتن یک نشانه؛ addCoins = تابع سکه (save.addCoins). خروجی: شرح کوتاه جایزه برای پیام
export function claimRoad(data, m, addCoins) {
  const p = powersState(data);
  if (p.claimed.includes(m.id)) return null;
  p.claimed.push(m.id);
  if (m.coins) { addCoins(m.coins); return { kind: 'coins', n: m.coins }; }
  if (m.coupon) {
    if (COUPON_ITEMS.every((it) => it.has(data))) { const n = couponCoins(m.coupon); addCoins(n); return { kind: 'coins', n }; }
    p.coupons.push(m.coupon);
    return { kind: 'coupon', pct: m.coupon };
  }
  if (m.power) return { kind: 'power', id: m.power };
  return { kind: 'part', key: m.part };
}

// ---------- تجهیزات ----------
export const GEAR = SHOP_ITEMS.filter((it) => it.gear);
// ردهٔ درخشش کفش از سطح ارتقای سرعت (۰ تا ۵)
export const shoeTier = (lv) => (lv >= 10 ? 5 : lv >= 8 ? 4 : lv >= 6 ? 3 : lv >= 4 ? 2 : lv >= 2 ? 1 : 0);
export const SHOE_TIERS = [
  { name: 'ساده', color: '' },
  { name: 'برنزی', color: '#e08a4a' },
  { name: 'نقره‌ای', color: '#d6e6ff' },
  { name: 'طلایی', color: '#ffcf3a' },
  { name: 'برقی', color: '#3df2ff' },
  { name: 'شعلهٔ ارغوانی', color: '#ff4ad8' },
];
// اثر تجهیزات روی ضریب‌ها (همان فرمول Player.setAbilities)
export const gearEffect = (u) => ({ armorK: 1 - 0.08 * (u.armor || 0), hookMul: 1 + 0.1 * (u.hookRange || 0), gripMul: 1 + 0.08 * (u.grip || 0) });
// قفل خرید (مثلاً قلاب بلندتر بدون قلاب)
export const gearLocked = (it, data) => !!(it.needs && !(data.owned && data.owned[it.needs]));

// ---------- ساخت شخصیت ----------
export const SKINS = ['#f7dcc8', '#f0c7a6', '#e8b896', '#e0ac86', '#d9a27c', '#c48c69', '#a8704e', '#8a5a3c', '#6b432b', '#4a2d1d'];
export const HAIR_COLORS = ['#0d0d0d', '#2a1a12', '#4a3020', '#7a4a22', '#b8742e', '#e2b860', '#f3e3b0', '#c23d3d', '#8a8f9a', '#eef0f6', '#3d7bff', '#ff5ca8'];
export const CLOTH_COLORS = ['#ff6a3d', '#ff3d5a', '#ffb13d', '#ffd23d', '#4dff6a', '#2fd0a0', '#3de1ff', '#3d7bff', '#7a3dff', '#ff5ca8', '#f4f4f4', '#9aa3b5', '#7a5230', '#3b3b3b', '#1d2338', '#16161d'];
export const ACCENT_COLORS = ['#3de1ff', '#ff2a4d', '#fff07a', '#7af2ff', '#c6ff3d', '#ff3dd9', '#ffb347', '#ffffff', '#5fd16a', '#b388ff'];
// key = کلید در look؛ part = کلید قفل در جادهٔ ستاره
export const HAIR_STYLES = [
  { id: 'short', name: 'کوتاه' }, { id: 'spiky', name: 'سیخ‌سیخی' }, { id: 'ponytail', name: 'دم‌اسبی' }, { id: 'bun', name: 'گوجه‌ای' },
  { id: 'messy', name: 'ژولیده' }, { id: 'curly', name: 'فرفری' }, { id: 'long', name: 'بلند' }, { id: 'mohawk', name: 'کاکلی', part: 'hair:mohawk' },
];
export const HATS = [
  { id: 'none', name: 'بدون کلاه' }, { id: 'cap', name: 'نقاب‌دار' }, { id: 'beanie', name: 'بافتنی' }, { id: 'headphones', name: 'هدفون' },
  { id: 'band', name: 'هدبند' }, { id: 'crown', name: 'تاج ستاره', part: 'hat:crown' },
];
export const GLASSES = [
  { id: 'none', name: 'بدون عینک' }, { id: 'round', name: 'گرد' }, { id: 'shades', name: 'آفتابی' }, { id: 'visor', name: 'نقاب نئونی', part: 'glasses:visor' },
];
export const LOOK_COLORS = ['skin', 'hair', 'shirt', 'pants', 'shoes', 'accent'];
const HEX = /^#[0-9a-f]{6}$/i;
const pickId = (list, v, def) => (list.some((x) => x.id === v) ? v : def);
// ظاهر سالم از هر ورودی (ذخیرهٔ خراب، نسخهٔ قدیمی)؛ base = ظاهر پیش‌فرض برای کلیدهای نامعتبر
export function cleanLook(o, base) {
  const src = o && typeof o === 'object' ? o : {};
  const out = { on: !!src.on };
  for (const k of LOOK_COLORS) out[k] = typeof src[k] === 'string' && HEX.test(src[k]) ? src[k].toLowerCase() : base[k];
  out.hairStyle = pickId(HAIR_STYLES, src.hairStyle, 'short');
  out.hat = pickId(HATS, src.hat, 'none');
  out.glasses = pickId(GLASSES, src.glasses, 'none');
  return out;
}
// گزینه‌ای که قفل جاده دارد و هنوز باز نشده
export const optionLocked = (opt, data) => !!(opt.part && !partUnlocked(data, opt.part));
// ظاهر تصادفی هماهنگ (rng = تابع ۰..۱)؛ فقط گزینه‌های باز
export function randomLook(rng, data) {
  const pick = (a) => a[Math.floor(rng() * a.length)];
  const open = (list) => list.filter((x) => !optionLocked(x, data));
  const shirt = pick(CLOTH_COLORS);
  let pants = pick(CLOTH_COLORS);
  for (let i = 0; i < 4 && pants === shirt; i++) pants = pick(CLOTH_COLORS);
  return {
    on: true, skin: pick(SKINS), hair: pick(HAIR_COLORS), shirt, pants, shoes: pick(CLOTH_COLORS), accent: pick(ACCENT_COLORS),
    hairStyle: pick(open(HAIR_STYLES)).id, hat: rng() < 0.55 ? 'none' : pick(open(HATS)).id, glasses: rng() < 0.6 ? 'none' : pick(open(GLASSES)).id,
  };
}
