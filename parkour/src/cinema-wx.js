// 🌦️ آب‌وهوای اثرگذار — منطق خالص (بدون DOM، در Node هم اجرا می‌شود):
// - انتخاب قطعی هوا از بذر و محیط مرحله (کد مسیر = همان هوا)؛
// - ضریب‌های فیزیک که در Player.env می‌نشینند (player.js: شتاب و اصطکاک زمین، سقف سرعت، باد پهلو در هوا)؛
// - برنامهٔ تندبادها بر اساس زمان مسابقه؛
// - اعتبارسنجی: حل‌کننده همان مسیر را با بدترین حالت هوا می‌رود؛ اگر نشد، اثر نصف یا خاموش می‌شود.
// هوا هیچ‌وقت به ساخت مسیر دست نمی‌زند (چیدمان همان ۴.۰ می‌ماند).
import { hashInts, mulberry32, clamp } from './util.js';
import { Solver } from './solver.js';

// accel/friction: ضریب شتاب و ترمز روی زمین · topSpeed: سقف سرعت دویدن (پرش همان برد را دارد) ·
// gust: تندباد، m/s جابه‌جایی پهلو در سرعت کامل (حدود ۸ درجه کج شدن مسیر پرواز؛ زیر ۱.۵ تا قاعدهٔ «سرعت بیش از حد
// در هوا» در player.js فرمان را قفل نکند) · drift: باد ملایم پیوسته (یک جهت در کل مسیر) · bonus: پاداش سکه
export const WX = {
  clear: { icon: '☀️', name: 'صاف', fx: '', bonus: 0 },
  rain: { icon: '🌧️', name: 'باران', fx: 'زمین لغزنده', bonus: 0.1, accel: 0.62, friction: 0.45 },
  snow: { icon: '❄️', name: 'برف', fx: 'سرعت کمتر', bonus: 0.1, topSpeed: 0.95, drift: 0.55 },
  fog: { icon: '🌫️', name: 'مه', fx: 'دید کم', bonus: 0.15 },
  wind: { icon: '💨', name: 'باد', fx: 'تندباد در هوا', bonus: 0.15, gust: 1 },
  storm: { icon: '⛈️', name: 'طوفان', fx: 'لغزنده و تندباد', bonus: 0.25, accel: 0.62, friction: 0.45, gust: 0.9 },
};
export const WX_KINDS = Object.keys(WX);

// اقلیم هر محیط → احتمال هر هوا (بقیه صاف). فضا و سیاره‌ها هوا ندارند.
const CLIMATES = {
  snowy: [['snow', 0.55], ['wind', 0.12], ['fog', 0.1]],
  wet: [['rain', 0.2], ['storm', 0.07], ['fog', 0.1], ['wind', 0.1]],
  dry: [['wind', 0.3], ['fog', 0.08]],
  high: [['wind', 0.25], ['fog', 0.15], ['rain', 0.08]],
};
const NO_SKY = new Set(['space', 'planets']);
const DRY = new Set(['desert', 'summer', 'volcano']);
const HIGH = new Set(['morning', 'skycastle']);
export function climate(theme) {
  if (!theme || NO_SKY.has(theme.id)) return null;
  if (theme.weather === 'snow' || theme.snow) return 'snowy';
  if (DRY.has(theme.id)) return 'dry';
  if (HIGH.has(theme.id)) return 'high';
  return 'wet';
}
const strHash = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h >>> 0; };

// هوای قطعی مرحله: فقط از بذر، مرحله و محیط. مرحله‌های اول همیشه صاف، بعد کم‌کم بیشتر.
export function weatherFor(L) {
  if (!L || !L.theme || typeof L.seed !== 'number') return 'clear';
  const tab = CLIMATES[climate(L.theme)];
  const lv = L.level || 1;
  if (!tab || lv < 6) return 'clear';
  const ramp = clamp((lv - 5) / 15, 0, 1);
  const r = mulberry32(hashInts(L.seed >>> 0, 0x77e7, strHash(L.theme.id)))();
  let acc = 0;
  for (const [k, p] of tab) { acc += p * ramp; if (r < acc) return k; }
  return 'clear';
}

// ضریب‌های فیزیک؛ k = شدت (۱ کامل، ۰.۵ نیمه پس از شکست حل‌کننده، ۰ بی‌اثر)
export const calmEnv = () => ({ accel: 1, friction: 1, topSpeed: 1, windX: 0, windZ: 0 });
export function setEnv(env, kind, k = 1) {
  const W = WX[kind] || WX.clear, m = (v) => 1 - (1 - (v ?? 1)) * k;
  env.accel = m(W.accel);
  env.friction = m(W.friction);
  env.topSpeed = m(W.topSpeed);
  env.windX = env.windZ = 0;
  return env;
}

// محور باد: عمود بر جهت کلی مسیر (شروع ← پایان) تا بیشتر مسیر باد پهلو بخورد
export function courseAxis(L) {
  const a = L.platforms[L.start.plat];
  let last = a;
  for (let i = L.route.length - 1; i >= 0; i--) if (L.route[i].b) { last = L.platforms[L.route[i].b.p]; break; }
  let dx = last.x - a.x, dz = last.z - a.z, d = Math.hypot(dx, dz);
  if (d < 25) { dx = Math.sin(L.start.yaw || 0); dz = Math.cos(L.start.yaw || 0); d = 1; }
  return { x: dz / d, z: -dx / d };
}

// تندبادها: هشدار ۱ ثانیه قبل، بالا رفتن، نگه داشتن، فروکش
export const GUST = { warn: 1, up: 0.35, hold: 1.3, down: 0.45 };
const GUST_T = GUST.up + GUST.hold + GUST.down;
// برنامهٔ باد مرحله (null = بی‌باد): زمان‌ها از آغاز مسابقه، قطعی از بذر
export function windPlan(L, kind) {
  const W = WX[kind];
  if (!W || (!W.gust && !W.drift)) return null;
  const rng = mulberry32(hashInts(L.seed >>> 0, 0x6057));
  const list = [];
  if (W.gust) for (let t = 4 + rng() * 3; t < 900; t += 5.5 + rng() * 3.5) list.push({ t, s: rng() < 0.5 ? -1 : 1 });
  return { axis: courseAxis(L), list, i: 0, dsign: rng() < 0.5 ? -1 : 1 };
}
// اندیس تندبادی که t در آن یا پس از آن است (حافظهٔ plan.i برای زمان پیوسته)
function gustIndex(plan, t) {
  const L = plan.list;
  let i = Math.min(plan.i || 0, L.length - 1);
  while (i > 0 && L[i - 1].t + GUST_T >= t) i--;
  while (i < L.length - 1 && L[i].t + GUST_T < t) i++;
  plan.i = i;
  return i;
}
// قدرت تندباد −۱…۱ در زمان t
export function gustAt(plan, t) {
  if (!plan || !plan.list.length) return 0;
  const g = plan.list[gustIndex(plan, t)], x = t - g.t;
  if (x < 0 || x > GUST_T) return 0;
  const a = x < GUST.up ? x / GUST.up : x < GUST.up + GUST.hold ? 1 : 1 - (x - GUST.up - GUST.hold) / GUST.down;
  return g.s * a * a * (3 - 2 * a);
}
// تندباد بعدی که در کمتر از GUST.warn ثانیه می‌رسد (برای هشدار و صدا) یا null
export function gustSoon(plan, t) {
  if (!plan || !plan.list.length) return null;
  const L = plan.list;
  for (let i = gustIndex(plan, t); i < L.length && L[i].t <= t + GUST.warn; i++) if (L[i].t > t) return L[i];
  return null;
}
// باد لحظه‌ای در env (m/s، جهت جهانی)؛ player.js فقط مؤلفهٔ پهلوی آن را در هوا اعمال می‌کند
export function windAt(env, kind, k, plan, t) {
  const W = WX[kind] || WX.clear;
  let s = 0;
  if (plan) {
    if (W.gust) s += gustAt(plan, t) * W.gust;
    if (W.drift) s += W.drift * plan.dsign * (0.75 + 0.25 * Math.sin(t * 0.41));
  }
  s *= k;
  env.windX = plan ? plan.axis.x * s : 0;
  env.windZ = plan ? plan.axis.z * s : 0;
  return s;
}
// بدترین حالت برای حل‌کننده: باد کامل و پیوسته در جهت sign
export function worstEnv(L, kind, k, sign = 1) {
  const env = setEnv(calmEnv(), kind, k), W = WX[kind] || WX.clear;
  const s = ((W.gust || 0) + (W.drift || 0)) * k * sign;
  if (s) { const ax = courseAxis(L); env.windX = ax.x * s; env.windZ = ax.z * s; }
  return env;
}
// آیا حل‌کننده (فیزیک واقعی بازیکن بدون ارتقا) مسیر را با این env می‌رود؟
export function solverPasses(L, env) {
  const s = new Solver(L, (L.opts && L.opts.abilities) || {});
  s.pl.env = env;
  return s.run().ok;
}
// قوی‌ترین شدتی که مسیر با آن قابل رد است: ۱، ۰.۵ یا ۰ (مه و هوای صاف فقط ظاهری‌اند).
// تندباد از هر دو طرف می‌آید پس هر دو جهت امتحان می‌شود؛ باد ملایم برف فقط جهت ثابت خودش را دارد.
export function validateWeather(L, kind, plan = windPlan(L, kind)) {
  const W = WX[kind];
  if (!W || (!W.accel && !W.topSpeed && !W.gust && !W.drift)) return 1;
  const signs = W.gust ? [1, -1] : [plan ? plan.dsign : 1];
  for (const k of [1, 0.5]) if (signs.every((sg) => solverPasses(L, worstEnv(L, kind, k, sg)))) return k;
  return 0;
}
// پاداش سکه (کسری از ۱) با توجه به شدت واقعی
export const weatherBonus = (kind, k) => (WX[kind] ? WX[kind].bonus : 0) * (k >= 1 ? 1 : k > 0 ? 0.5 : 0);
