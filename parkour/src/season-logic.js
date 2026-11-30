// منطق خالص پاس فصل (بدون DOM تا در Node هم آزمون شود):
// فصل‌های ۳۰ روزه از روی تاریخ (برای همه یکسان و آفلاین)، ۵۰ طبقه، امتیاز مسابقه، رویداد آخر هفته و محیط ویژهٔ فصل.
import { SEASON, SEASON_THEMES, SEASON_SOURCES, COSMETICS, POWERUPS } from './progression-data.js';
import { EVENT_THEMES, LIGHTINGS, OUTFITS } from './config.js';
import { hashInts, fa, faNum } from './util.js';

const DAY = 864e5;
// شمارهٔ روز تقویمی محلی (ساعت تابستانی روز را جابه‌جا نمی‌کند)
export const dayIndex = (d) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
const dateOfDay = (n) => { const u = new Date(n * DAY); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate()); };
// آغاز شمارش: نوروز ۱۴۰۵ (۱ فروردین = شنبه ۲۱ مارس ۲۰۲۶)
export const EPOCH = Math.round(Date.UTC(2026, 2, 21) / DAY);

// ---------- تاریخ شمسی (الگوریتم حسابی؛ مستقل از Intl) ----------
export function toJalali(gy, gm, gd) {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days = 355666 + 365 * gy + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) + gd + gdm[gm - 1];
  let jy = -1595 + 33 * Math.floor(days / 12053);
  days %= 12053;
  jy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) { jy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return [jy, jm, jd];
}
export const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const jalaliOf = (d) => toJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
// «۹ آذر» یا «۹ آذر ۱۴۰۵»؛ اگر Intl تقویم شمسی داشته باشد از آن، وگرنه از همین الگوریتم
export function jalaliLabel(d, withYear = false) {
  try {
    const s = new Intl.DateTimeFormat('fa-IR-u-ca-persian', withYear ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long' }).format(d);
    if (/[۰-۹]/.test(s) && MONTHS.some((m) => s.includes(m))) return s;
  } catch (e) { /* بدون Intl */ }
  const [y, m, dd] = jalaliOf(d);
  return `${fa(dd)} ${MONTHS[m - 1]}${withYear ? ` ${fa(y)}` : ''}`;
}

// ---------- فصل ----------
const ENV_ORDER = ['nowruz', 'summer', 'yalda', 'winter'];
// محیط هر ماه شمسی: بهار نوروزی، تابستان کویر، پاییزِ یلدا، زمستان برفی
const ENV_OF_MONTH = [0, 'nowruz', 'nowruz', 'nowruz', 'summer', 'summer', 'summer', 'yalda', 'yalda', 'yalda', 'winter', 'winter', 'winter'];
const ENV_NAMES = { nowruz: 'بهار نوروزی', summer: 'تابستان کویر', yalda: 'شب‌های یلدا', winter: 'زمستان برفی' };
const ENV_ICONS = { nowruz: '🌸', summer: '☀️', yalda: '🍉', winter: '❄️' };
export const ENV_LIGHT = { nowruz: 'shokufe', summer: 'firuze', yalda: 'anar', winter: 'barf' };
export const ENV_OUTFIT = { nowruz: 'season_nowruz', summer: 'season_summer', yalda: 'season_yalda', winter: 'season_winter' };
const THEME_BY_ID = Object.fromEntries(EVENT_THEMES.map((t) => [t.id, t]));

// محیط فصل از ماه شمسیِ میانهٔ فصل
export function envForSeason(index) {
  const mid = dateOfDay(EPOCH + index * SEASON.days + Math.floor(SEASON.days / 2));
  return ENV_OF_MONTH[jalaliOf(mid)[1]];
}
export const envTheme = (env) => THEME_BY_ID[env] || null;
// جشن‌های تقویمی (بازه‌های from/to در SEASON_THEMES، مثل نوروز و یلدا): در این روزها محیط جشن بیشتر دیده می‌شود
const jkey = (m, d) => m * 100 + d;
export function festivalAt(now) {
  const [, m, d] = jalaliOf(now), k = jkey(m, d);
  return SEASON_THEMES.find((t) => {
    if (!t.from || !t.to || !THEME_BY_ID[t.envHint]) return false;
    const a = jkey(...t.from), b = jkey(...t.to);
    return a <= b ? k >= a && k <= b : k >= a || k <= b;
  }) || null;
}

// اطلاعات فصلِ یک تاریخ؛ هر فصل ۳۰ روز از نیمه‌شب محلی
export function seasonAt(now) {
  const day = dayIndex(now);
  const index = Math.floor((day - EPOCH) / SEASON.days);
  const startDay = EPOCH + index * SEASON.days, endDay = startDay + SEASON.days;
  const env = envForSeason(index);
  const st = SEASON_THEMES.find((t) => t.envHint === env);
  const end = dateOfDay(endDay);
  return {
    index, id: `s${index}`, number: index + 1, env, envName: ENV_NAMES[env], icon: ENV_ICONS[env],
    name: `فصل ${fa(index + 1)} · ${ENV_NAMES[env]}`, desc: st ? st.desc : '',
    day: day - startDay + 1, start: dateOfDay(startDay), end, last: dateOfDay(endDay - 1), msLeft: Math.max(0, end - now),
  };
}

// ---------- جایزه‌های ۵۰ طبقه ----------
// پایهٔ SEASON.tiers + جایزه‌های انحصاری همین فصل روی طبقه‌هایی که فقط سکه دارند
const EXCLUSIVE_TIERS = [6, 16, 23, 31, 38, 46];
export function seasonTrack(index) {
  const env = envForSeason(index);
  const next = ENV_ORDER[(ENV_ORDER.indexOf(env) + 1) % ENV_ORDER.length];
  const cos = (SEASON_THEMES.find((t) => t.envHint === env) || { exclusiveCosmetics: [] }).exclusiveCosmetics;
  const extra = [
    { lighting: ENV_LIGHT[env], dupCoins: 300 },
    cos[0] ? { cosmetic: cos[0], dupCoins: 300 } : { powerup: 'random' },
    { outfit: ENV_OUTFIT[env], dupCoins: 400 },
    cos[1] ? { cosmetic: cos[1], dupCoins: 400 } : { insight: 2 },
    { lighting: ENV_LIGHT[next], dupCoins: 400 },
    cos[2] ? { cosmetic: cos[2], dupCoins: 500 } : { outfit: ENV_OUTFIT[next], dupCoins: 500 },
  ];
  return SEASON.tiers.map((t) => {
    const k = EXCLUSIVE_TIERS.indexOf(t.tier);
    return k < 0 ? t : { ...t, reward: { ...t.reward, ...extra[k] } };
  });
}
// چند طبقه با این امتیاز باز است (طبقهٔ ۱ با امتیاز ۰)
export const tierFor = (points, track) => track.filter((t) => points >= t.pass).length;
export function nextTier(points, track) {
  const n = tierFor(points, track);
  if (n >= track.length) return null;
  const prev = n ? track[n - 1].pass : 0, t = track[n];
  return { tier: t.tier, need: t.pass - points, frac: (points - prev) / Math.max(1, t.pass - prev) };
}
export const claimable = (points, claimed, track) => track.filter((t) => points >= t.pass && !claimed.includes(t.tier)).map((t) => t.tier);

// ---------- امتیاز مسابقه ----------
// پایان مرحله + برد + حرکت نمایشی (تا سقف هر مسابقه)؛ mult = ضریب آخر هفته
export function racePoints({ win = false, tricks = 0 }, mult = 1) {
  const S = SEASON_SOURCES;
  const parts = [['level', S.level], ['win', win ? S.win : 0], ['trick', Math.min(S.trickCapPerRace, Math.max(0, tricks | 0)) * S.trick]];
  const base = parts.reduce((s, p) => s + p[1], 0);
  return { base, total: Math.round(base * mult), parts };
}

// ---------- رویداد آخر هفته (پنجشنبه و جمعه) ----------
export const WEEKEND_EVENTS = [
  { id: 'double', icon: '✨', name: 'آخر هفتهٔ امتیاز دوبرابر', desc: 'پنجشنبه و جمعه هر مسابقه‌ای که تمام کنی دو برابر امتیاز فصل می‌دهد.', mult: 2 },
  { id: 'race', icon: '🪶', name: 'مسابقهٔ پَر', desc: 'مسیر ویژهٔ آخر هفته با جاذبهٔ کم، در محیط فصل.', mutator: 'lowGravity', bonus: 200 },
  { id: 'double', icon: '✨', name: 'آخر هفتهٔ امتیاز دوبرابر', desc: 'پنجشنبه و جمعه هر مسابقه‌ای که تمام کنی دو برابر امتیاز فصل می‌دهد.', mult: 2 },
  { id: 'race', icon: '🌑', name: 'مسابقهٔ شب تار', desc: 'مسیر ویژهٔ آخر هفته در تاریکی؛ فقط نورهای مسیر راه را نشانت می‌دهند.', mutator: 'night', bonus: 220 },
  { id: 'double', icon: '✨', name: 'آخر هفتهٔ امتیاز دوبرابر', desc: 'پنجشنبه و جمعه هر مسابقه‌ای که تمام کنی دو برابر امتیاز فصل می‌دهد.', mult: 2 },
  { id: 'race', icon: '⏩', name: 'مسابقهٔ دور تند', desc: 'مسیر ویژهٔ آخر هفته که همه‌چیزش تندتر می‌چرخد.', mutator: 'speed', bonus: 250 },
];
const THU0 = EPOCH - 2; // پنجشنبه ۱۹ مارس ۲۰۲۶
export function weekendAt(now) {
  const day = dayIndex(now);
  const week = Math.floor((day - THU0) / 7);
  const dow = day - THU0 - week * 7; // ۰ = پنجشنبه، ۱ = جمعه، … ۶ = چهارشنبه
  const active = dow <= 1;
  const ev = WEEKEND_EVENTS[((week % WEEKEND_EVENTS.length) + WEEKEND_EVENTS.length) % WEEKEND_EVENTS.length];
  // رویداد بعدی اگر الان فعال نیست
  const nextWeek = active ? week : week + 1;
  const evNext = WEEKEND_EVENTS[((nextWeek % WEEKEND_EVENTS.length) + WEEKEND_EVENTS.length) % WEEKEND_EVENTS.length];
  const edge = dateOfDay(active ? THU0 + week * 7 + 2 : THU0 + nextWeek * 7);
  return { active, week: nextWeek, id: `w${nextWeek}`, event: active ? ev : evNext, ms: Math.max(0, edge - now), mult: active && ev.mult ? ev.mult : 1 };
}
// مسیر مسابقهٔ رویداد: برای همه یکسان (از شمارهٔ هفته)
export function eventCourse(week) {
  const h = hashInts(week, 0x5ea5);
  return { level: 20 + (h % 5) * 6, mode: 'forward', salt: hashInts(week, 0xe7e7) };
}

// محیط فصل روی حدود یک‌چهارم مراحل عادی (در روزهای جشن نیمی از مراحل)
export const isSeasonLevel = (level, index, festival = false) => hashInts(level, index, 0x5e) % (festival ? 2 : 4) === 0;

// مدت باقی‌مانده به فارسی: «۳ روز و ۴ ساعت» / «۵ ساعت و ۱۲ دقیقه»
export function durationFa(ms) {
  const m = Math.floor(ms / 6e4), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d) return `${fa(d)} روز${h % 24 ? ` و ${fa(h % 24)} ساعت` : ''}`;
  if (h) return `${fa(h)} ساعت${m % 60 ? ` و ${fa(m % 60)} دقیقه` : ''}`;
  return `${fa(Math.max(1, m))} دقیقه`;
}

// ---------- توضیح جایزه برای کارت‌ها ----------
const COS = Object.fromEntries(Object.values(COSMETICS).flat().map((c) => [c.id, c]));
const COS_ICON = { emote: '😀', trail: '✨', aura: '💫', landFx: '💥', jumpFx: '⚡', backItem: '🎒', drone: '🛸' };
const COS_TYPE = { emote: 'شکلک', trail: 'دنباله', aura: 'هاله', landFx: 'افکت فرود', jumpFx: 'افکت پرش', backItem: 'آیتم پشتی', drone: 'پهپاد' };
export const lightingOf = (id) => LIGHTINGS.find((l) => l.id === id);
export const outfitOf = (id) => OUTFITS.find((o) => o.id === id);
// مهم‌ترین بخش جایزه برای آیکون و عنوان کارت
export function rewardHead(r) {
  if (r.outfit && outfitOf(r.outfit)) return { icon: '👕', text: `لباس «${outfitOf(r.outfit).name}»`, rare: true };
  if (r.lighting && lightingOf(r.lighting)) return { icon: '🌅', text: `نور «${lightingOf(r.lighting).name}»`, rare: true };
  if (r.cosmetic && COS[r.cosmetic]) return { icon: COS_ICON[COS[r.cosmetic].type] || '🎁', text: `${COS_TYPE[COS[r.cosmetic].type]} «${COS[r.cosmetic].name}»`, rare: true };
  if (r.random) return { icon: '🎁', text: 'آیتم تصادفی', rare: true };
  if (r.powerup) {
    const p = POWERUPS.find((x) => x.id === r.powerup);
    return { icon: p ? p.icon : '🎲', text: p ? `ژتون ${p.name}` : 'ژتون قدرتی' };
  }
  if (r.insight && !r.coins) return { icon: '💡', text: `${fa(r.insight)} بینش` };
  return { icon: '🪙', text: `${faNum(r.coins || 0)} سکه` };
}
