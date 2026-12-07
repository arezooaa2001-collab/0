// داده‌های «⏱️ تایم تریل» (مسیرهای طراحی‌شده برای رکوردزنی) و «📱 چالش‌های ترند»؛ بدون DOM و three
// تا آزمون‌های Node هم همین را بخوانند.
//
// مسیرها با یک زبان کوچک نوشته شده‌اند و به سند سازندهٔ مرحله (editor-doc.js) تبدیل می‌شوند؛ پس همان
// docToLevel، حل‌کننده، رقبا و روح‌ها رویشان کار می‌کنند. هر قطعه یک کلمه است: «کد:پارامتر:پارامتر…»
//   سکو:     b جعبه · c ستون گرد · m متحرک (چپ و راست) · M متحرک (جلو و عقب) · e آسانسور · k ریزان · l چشمک‌زن
//            o پرتاب‌گر · i یخ · f پرچم
//   پیوند:   w میلهٔ تاب · z طناب · h قلاب · r ریل · n فن هوا · p دروازه   (سکوی بعدی با قاعدهٔ همان پیوند می‌نشیند)
//   روی سکوی قبلی: L لیزر · H چکش · S میلهٔ سُر · V مانع کوتاه · P پد سرعت · C سکه
//   پارامترهای بزرگ: G فاصلهٔ اضافه (متر) · Y تغییر ارتفاع (متر) · T چرخش (گام ۱۵ درجه، مثبت = راست)
//                    X جابه‌جایی کناری (متر) · Z جای روی سکو در جهت مسیر (متر، برای موانع و سکه)
//   پارامترهای کوچک: اندیس گزینهٔ همان قطعه در KINDS (مثل s2 = اندازهٔ سوم، a1 = جهت دوم)
import { KINDS, ROT, sanitizeDoc, sanitizeItemPos, makePlat, halfAlong, connOfItem, placeAfterConn, snapYawSteps } from './editor-doc.js';
import { medalTimes } from './solver.js';
import { THEMES } from './config.js';
import { hashInts } from './util.js';

const CODES = {
  b: { k: 'box' }, c: { k: 'cyl' }, m: { k: 'mover' }, M: { k: 'mover', a: 1 }, e: { k: 'mover', a: 2 }, k: { k: 'crumble' },
  l: { k: 'blink' }, o: { k: 'bounce' }, i: { k: 'ice' }, f: { k: 'checkpoint' }, F: { k: 'finish' },
  w: { k: 'swing' }, z: { k: 'zip' }, h: { k: 'hook' }, r: { k: 'rail' }, n: { k: 'fan' }, p: { k: 'portal' },
  L: { k: 'laser' }, H: { k: 'hammer' }, S: { k: 'slide' }, V: { k: 'vault' }, P: { k: 'pad' }, C: { k: 'coins' },
};
const fwd = (yaw) => ({ x: Math.sin(yaw), z: Math.cos(yaw) });
const right = (yaw) => ({ x: Math.cos(yaw), z: -Math.sin(yaw) });
const along = (p, yaw, d) => { const f = fwd(yaw); return { x: p.x + f.x * d, z: p.z + f.z * d }; };
// جای پیوند نسبت به سکوی قبلی (همان قاعدهٔ جای‌گذاری هوشمند سازنده)
const CONN_AT = {
  swing: (h) => [h + 4, 3.2], zip: (h) => [h - 1.2, 3], hook: (h) => [h + 5, 6],
  rail: (h) => [h + 0.9, 0.4], fan: (h) => [h + 2.6, -3], portal: (h) => (h >= 3 ? [h - 1.5, 1.3] : [h + 2.4, 2.1]),
};

// یک مسیر ← سند سازنده (پاک‌سازی‌شده؛ مختصات روی شبکهٔ نیم‌متری)
export function compileCourse(c) {
  const items = [{ k: 'start', x: 0, y: 0, z: 0 }];
  let prev = makePlat(items[0]), yaw = 0, conn = null;
  const toks = c.s.trim().split(/\s+/);
  if (toks[toks.length - 1].split(':')[0] !== 'F') toks.push('F');
  for (const tok of toks) {
    const [code, ...ps] = tok.split(':');
    const def = CODES[code];
    if (!def) throw new Error(`trials: unknown piece «${code}» in ${c.id}`);
    const P = {}, it = { ...def };
    for (const p of ps) { const v = parseFloat(p.slice(1)); if (p[0] >= 'A' && p[0] <= 'Z') P[p[0]] = v; else it[p[0]] = v; }
    const K = KINDS[it.k], G = P.G || 0, Y = P.Y || 0, X = P.X || 0;
    if (K.cat === 'haz' || K.cat === 'free') {
      // روی سکوی قبلی، Z متر جلوتر از مرکزش
      const a = along(prev, prev.yaw, P.Z || 0), r = right(prev.yaw);
      Object.assign(it, { x: a.x + r.x * X, y: prev.top + (K.cat === 'free' ? 1 + Y : 0), z: a.z + r.z * X });
      if (it.k === 'coins' && prev.yaw) it.r = snapYawSteps(prev.yaw);
      items.push(sanitizeItemPos(it));
      continue;
    }
    yaw += (P.T || 0) * ROT;
    if (!K.noRot) it.r = snapYawSteps(yaw);
    const r = right(yaw);
    if (K.cat === 'grab') {
      const [d, up] = CONN_AT[it.k](halfAlong(prev, yaw));
      const a = along(prev, yaw, d + G);
      Object.assign(it, { x: a.x + r.x * X, y: prev.top + up + Y, z: a.z + r.z * X });
      items.push(sanitizeItemPos(it));
      conn = connOfItem(it);
      if (it.k === 'rail') yaw = conn.yaw; // ریل خم‌دار جهت را عوض می‌کند
      continue;
    }
    const np = makePlat({ ...it, x: 0, y: 0, z: 0 });
    const hN = halfAlong(np, yaw);
    let at;
    if (conn) at = placeAfterConn(conn, yaw, hN + G);
    else {
      const bounce = prev.kind === 'bounce';
      const gap = bounce ? 4 : Y > 0 ? 3 - Y * 0.5 : 3 - Y * 0.3;
      at = { ...along(prev, yaw, halfAlong(prev, yaw) + gap + G + hN), y: prev.top + (bounce ? 4 : 0) };
    }
    Object.assign(it, { x: at.x + r.x * X, y: at.y + Y, z: at.z + r.z * X });
    items.push(sanitizeItemPos(it));
    prev = makePlat(it);
    conn = null;
  }
  return sanitizeDoc({ name: c.name, theme: themeId(c.theme, c.alt), d: c.d ?? 0.3, items });
}

// پوسته‌های تازهٔ ۵٫۰ شاید در همه‌ی ساخت‌ها نباشند؛ پوستهٔ جایگزین (پوسته روی چیدمان اثری ندارد)
export const themeId = (id, alt = 'sunset') => (THEMES.some((t) => t.id === id) ? id : alt);
export const themeObj = (id, alt) => THEMES.find((t) => t.id === themeId(id, alt)) || THEMES[0];

// ---------- تایم تریل ----------
// رده‌ها با «امتیاز مدال» باز می‌شوند (برنز ۱، نقره ۲، طلا ۳، سازنده ۴ برای بهترین مدال هر مسیر)
export const TRIAL_TIERS = [
  { name: 'گرم کردن', icon: '🌱', need: 0, mul: 1 },
  { name: 'پشت‌بام‌ها', icon: '🏙️', need: 10, mul: 1.25 },
  { name: 'ماشین‌های مسیر', icon: '⚙️', need: 30, mul: 1.5 },
  { name: 'اوج', icon: '🏔️', need: 55, mul: 2 },
];
// مدال‌های تایم تریل از زمان ایده‌آل حل‌کننده، مثل مدال‌های مرحله‌ها (solver.js medalTimes):
// برنز = آستانهٔ نقرهٔ عادی، نقره = طلا، طلا = الماس، سازنده = سازنده. idx = اندیس در MEDAL_NAMES/MEDAL_COLORS
export const TRIAL_MEDALS = [
  { name: 'برنز', icon: '🥉', key: 'silver', idx: 0, pts: 1, coins: 15 },
  { name: 'نقره', icon: '🥈', key: 'gold', idx: 1, pts: 2, coins: 25 },
  { name: 'طلا', icon: '🥇', key: 'diamond', idx: 2, pts: 3, coins: 40 },
  { name: 'سازنده', icon: '🏅', key: 'dev', idx: 4, pts: 4, coins: 60 },
];
// زمان هر مدال (ثانیه، یک رقم اعشار) از زمان ایده‌آل
export function trialMedalTimes(dev) {
  const m = medalTimes(dev);
  return TRIAL_MEDALS.map((x) => Math.round(m[x.key] * 10) / 10);
}
// بهترین مدال برای یک زمان: -1 = بدون مدال، ۰…۳
export function trialMedalOf(time, times) {
  let k = -1;
  times.forEach((t, i) => { if (time <= t + 1e-6) k = i; });
  return k;
}

// ---------- کد روح دوست (OUJG): { course: 'T:شناسه', name, time, data } ----------
// شناسهٔ مسیر کد یا null؛ دادهٔ روح جداگانه با unpackRun باز و با friendRunOk سنجیده می‌شود
export function friendCourseId(obj) {
  if (!obj || typeof obj !== 'object' || typeof obj.course !== 'string' || !obj.course.startsWith('T:') || typeof obj.data !== 'string') return null;
  const id = obj.course.slice(2);
  return TRIAL_COURSES.some((c) => c.id === id) ? id : null;
}
// روح همین مسیر (همان بذر) با زمانی باورپذیر: نه سریع‌تر از ۶۰٪ زمان ایده‌آل حل‌کننده
export const friendRunOk = (run, seed, dev) => !!run && run.seed === seed >>> 0 && run.time >= dev * 0.6 && run.time <= 3600;

export const TRIAL_COURSES = [
  // رده ۱: گرم کردن
  { id: 'first', tier: 0, icon: '🏁', name: 'اولین رکورد', theme: 'morning', d: 0.1, s: 'b b:Y0.5 b:s2 b:T1 b:T-1 f b:Y-1 b:s3 b:Y0.5' },
  { id: 'steps', tier: 0, icon: '🪜', name: 'پله‌های طلایی', theme: 'sunset', d: 0.15, s: 'b:Y1 b:Y1 b:Y1:T1 b:s2:Y1 f b:Y1:T-1 b:Y1 c:Y1 b:s5:Y-2' },
  { id: 'alley', tier: 0, icon: '↪️', name: 'پیچ کوچه', theme: 'persia1', d: 0.15, s: 'b:s3 b:T3 b:s3 b:T-3 b:s3:T-3 f:T3 b:T3 b:s3 b:T-3 b' },
  { id: 'pillars', tier: 0, icon: '🗿', name: 'ستون‌های نمکی', theme: 'desert', d: 0.2, s: 'c c:Y0.5 c:s2 c:Y-0.5 b:s2 f c:s3 c:Y0.5 c c:s2:Y0.5 b' },
  { id: 'hurdles', tier: 0, icon: '🚧', name: 'پرچم‌به‌پرچم', theme: 'forest', d: 0.2, s: 'b:s4 V:Z-2 V:Z3 b f V:Z0 b:s4:Y0.5 V:Z1 b:Y0.5 f b:s3' },
  { id: 'slide', tier: 0, icon: '🛝', name: 'سرسرهٔ پشت‌بام', theme: 'tropic', d: 0.2, s: 'b:s4 S:Z1 b:Y-1.5 b:s4:Y-0.5 S:Z-2 S:Z3 f b:Y-1.5 b:s3 S b:Y-1' },
  { id: 'spring', tier: 0, icon: '🟢', name: 'جهش فنری', theme: 'morning', d: 0.2, s: 'b o b:s2 b o b:s2 f b:Y1 o b:s5' },
  // رده ۲: پشت‌بام‌ها
  { id: 'ropes', tier: 1, icon: '🚡', name: 'طناب‌باز', theme: 'synth', d: 0.35, s: 'b:s4 z b b:Y1 z b f b z:s1 b:s3' },
  { id: 'swing', tier: 1, icon: '🤸', name: 'تاب شبانه', theme: 'neon', d: 0.35, s: 'b w b w b:s2 f b w b:T1 w:T-1 b:s2' },
  { id: 'dance', tier: 1, icon: '💃', name: 'سکوهای رقصان', theme: 'persia2', d: 0.4, s: 'b m b:s2 M:G0.5 b f e:Y-1 b:Y2 m:p1 b' },
  { id: 'shaky', tier: 1, icon: '🧱', name: 'زمین لرزان', theme: 'volcano', d: 0.4, s: 'k k:Y0.5 k:s1 b f k:s2 k:T2 k:T-2 k:Y-1 b' },
  { id: 'lights', tier: 1, icon: '🚦', name: 'چراغ راهنما', theme: 'neon', d: 0.4, s: 'b l b l:p1 b:s2 f l l:s1 b:Y0.5 l b' },
  { id: 'lasers', tier: 1, icon: '⚡', name: 'لیزر و لبخند', theme: 'space', d: 0.45, s: 'b:s4 L:Z-1 b b:s4 L:Z-2 L:Z2:p1 f b:s4 L:t1:Z0 b:Y0.5 b:s4 L:p1' },
  { id: 'hammers', tier: 1, icon: '🔨', name: 'پتک‌های بازار', theme: 'persia3', d: 0.45, s: 'b:s4 H b b:s4 H:Z-2 H:Z3:p1 f b b:s4 H:p2 b' },
  // رده ۳: ماشین‌های مسیر (سازوکارهای ۴.۰)
  { id: 'rails', tier: 2, icon: '🛤️', name: 'ریل‌سوار', theme: 'synth', d: 0.45, s: 'b r b:s4 r:b1 b:s4 f r:d2 b:s4 r:l1:d1 b:s4' },
  { id: 'kite', tier: 2, icon: '🪁', name: 'بادبادک', theme: 'tropic', d: 0.45, s: 'b n b n:h1 b f n:h2 b:s2 n b' },
  { id: 'gates', tier: 2, icon: '🌀', name: 'دروازهٔ بی‌انتها', theme: 'space', d: 0.5, s: 'b:s4 p b:s4:T2 p b:s4:T-2 f p b:s4:T-4 p b:s4:T2 b' },
  { id: 'rocket', tier: 2, icon: '🚀', name: 'موشک پایی', theme: 'sunset', d: 0.5, s: 'b:s4 P:Z2 b:s4:G2 P:Z2 b:s4:G2 f P:Z0 b:s4:G2:Y-1 P:Z2 b:s4:G2' },
  { id: 'iceglide', tier: 2, icon: '🧊', name: 'یخ‌سُره', theme: 'frozen', d: 0.5, s: 'i r b:s4 i:s1 f r:d2 i:s2 b i r b:s4' },
  { id: 'windrail', tier: 2, icon: '🌬️', name: 'باد و ریل', theme: 'skycastle', alt: 'tropic', d: 0.55, s: 'b r b:s4 n b:s2 f r:b1 b:s4 n:h2 b' },
  { id: 'hooks', tier: 2, icon: '⚓', name: 'قلاب‌انداز', theme: 'forest', d: 0.55, s: 'b h b f h b:s2 h b' },
  // رده ۴: اوج
  { id: 'seven', tier: 3, icon: '7️⃣', name: 'هفت‌خوان', theme: 'persia4', d: 0.7, s: 'b:s1 c:s1:Y0.5 k:s1 l:p1:s1 f m:s1 z b:s4 H:p1 r b:s4 f w b c:s1 b' },
  { id: 'tower', tier: 3, icon: '🏢', name: 'آسمان‌خراش', theme: 'neon', d: 0.7, s: 'b:Y1 n:h2 b:s1 e b:Y2 f n:h2 b c:Y1:s1 n:h1 b:s2' },
  { id: 'freefall', tier: 3, icon: '🪂', name: 'سقوط آزاد', theme: 'volcano', d: 0.7, s: 'b:Y-3 r:d2 b:s4 b:Y-4 f r:d2:b2 b:s4 b:Y-4 k:Y-2 b:s4' },
  { id: 'mirrorhall', tier: 3, icon: '🪞', name: 'دالان آینه', theme: 'space', d: 0.75, s: 'b:s4 p l:s1 l:p1 f b:s4 p:T4 l:s1 b:s4 L:p1:Z0 p b' },
  { id: 'hammerdance', tier: 3, icon: '🎪', name: 'رقص با پتک', theme: 'persia5', d: 0.75, s: 'b:s4 H:p1 m:s1 b:s4 H:Z-2 H:Z3 f M:s1 b:s4 L:p1 m:p1:s1 b' },
  { id: 'marathon', tier: 3, icon: '🏃', name: 'ماراتن اوج', theme: 'sunset', d: 0.7, s: 'b b:Y1 c b:T2 f z b:T-2 o b:s2 f r b:s4 P:Z2 b:s4:G2 f w b n b f p b:s4 k b' },
  { id: 'master', tier: 3, icon: '👑', name: 'استاد پارکور', theme: 'synth', d: 0.85, s: 'c:s1 l:s1:p1 k:s1 r:d2 b:s4 H:p1 f w b:s1 n:h2 c:s1 f p b:s4 L:p1 m:s1:p1 b:s1' },
];

// ---------- چالش‌های ترند ----------
// course: یا s (زبان مسیر بالا) یا gen (گزینه‌های سازندهٔ رویه‌ای با بذر ثابت تا مسیر برای همه یکی باشد)
// rule: نوع قانون در trials-trend.js · n: عدد قانون · lim: ضریب سقف زمان نسبت به زمان ایده‌آل (اختیاری)
const GEN = (level, mode, salt, lengthMul, extra = {}) => ({ level, mode, salt, lengthMul, ...extra });
export const TREND_CHALLENGES = [
  { id: 'lava', icon: '🌋', name: 'کف زمین گدازه‌ست!', rule: 'lava', theme: 'volcano', desc: 'گدازه از پایین بالا می‌آید؛ یک لحظه هم نایست و خودت را به نوک برج برسان.', gen: GEN(14, 'up', 4101, 0.45) },
  { id: 'nonstop', icon: '💨', name: '۱۰ پشت‌بام، بی‌ترمز', rule: 'speed', n: 4.2, theme: 'sunset', desc: 'ده پشت‌بام پشت سر هم؛ سرعتت نباید زیر خط قرمز بیاید، حتی یک لحظه!', s: 'b:s3 b:s3 b:s3:Y0.5 b:s3 b:s3:Y-0.5 b:s3 b:s3:Y0.5 b:s3 b:s3 b:s3:Y-0.5' },
  { id: 'blind', icon: '🙈', name: 'پرش کور', rule: 'blind', lim: 1.8, theme: 'morning', desc: 'وسط هر پرش صفحه سیاه می‌شود؛ مسیر را حفظ کن و به حافظه‌ات اعتماد کن.', gen: GEN(10, 'forward', 4103, 0.4) },
  { id: 'mirror', icon: '🪞', name: 'دست چپ، راست!', rule: 'mirror', lim: 1.9, theme: 'tropic', desc: 'کنترل‌ها برعکس شده‌اند: چپ می‌روی راست، راست می‌روی چپ!', gen: GEN(9, 'forward', 4104, 0.4) },
  { id: 'giant', icon: '🦍', name: 'غول پشت‌بام‌ها', rule: 'giant', lim: 1.6, theme: 'desert', desc: 'غول‌پیکر شده‌ای و سکوها کوچک به نظر می‌رسند؛ قبل از تمام شدن وقت برس.', gen: GEN(12, 'forward', 4105, 0.45) },
  { id: 'tiny', icon: '🐜', name: 'فسقلی', rule: 'tiny', lim: 1.6, theme: 'forest', desc: 'اندازهٔ یک مورچه شده‌ای و دنیا غول‌آسا! زیر سقف زمان به خط پایان برس.', gen: GEN(12, 'forward', 4106, 0.45) },
  { id: 'onebutton', icon: '👆', name: 'یک‌دکمه‌ای', rule: 'auto', theme: 'neon', desc: 'دونده خودش می‌دود؛ تو فقط یک دکمه داری: پرش. زمان‌بندی همه‌چیز است.', s: 'b b:s3 b:G0.5 b:s1 b:Y1 b:s3 b:G1 b b:Y-1 b:s3 o b:s3 b:G0.5' },
  { id: 'tricks5', icon: '✨', name: 'پنج‌تایی طلایی', rule: 'tricks', n: 5, theme: 'synth', desc: 'پنج حرکت نمایشی با فرود عالی، پشت سر هم! یک فرود بد و شمارش از صفر.', gen: GEN(12, 'down', 4108, 0.9) },
  { id: 'landing', icon: '🪶', name: 'فرود پَر', rule: 'landing', n: 8, theme: 'frozen', desc: 'هشت فرود نرم پشت سر هم؛ فرود سخت یا افتادن شمارش را صفر می‌کند. قبل از فرود بلند سُر بزن تا غلت بزنی.', gen: GEN(15, 'down', 4109, 0.7) },
  { id: 'speedrun', icon: '⏱️', name: 'اسپیدران ۲۰ ثانیه‌ای', rule: 'timer', n: 20, theme: 'space', desc: 'فقط ۲۰ ثانیه وقت داری تا خط پایان. بی‌وقفه بدو!', s: 'b:s3 b b:s2:T1 b:T-1 b:s3 b:Y0.5 b:s3 b' },
  { id: 'onelife', icon: '💀', name: 'یک جان', rule: 'onelife', theme: 'persia2', desc: 'بدون پرچم، بدون شانس دوباره: یک سقوط یعنی پایان.', gen: GEN(16, 'forward', 4111, 0.5) },
  { id: 'upside', icon: '🙃', name: 'دنیای وارونه', rule: 'upside', lim: 2, theme: 'skycastle', alt: 'tropic', desc: 'تصویر سر و ته شده! با دنیای وارونه کنار بیا و برس.', gen: GEN(8, 'forward', 4112, 0.4) },
  { id: 'walls', icon: '🧱', name: 'دیوارنورد', rule: 'wallrun', n: 4, theme: 'persia1', desc: 'دست‌کم چهار بار روی دیوار بدو و بعد به خط پایان برس.', gen: GEN(14, 'forward', 4113, 1, { sequence: ['hop', 'wallrun', 'hop', 'wallrun', 'wallrun', 'hop', 'wallrun', 'wallrun', 'hop'] }) },
  { id: 'trustfall', icon: '🪂', name: 'سقوط اعتماد', rule: 'fans', n: 3, theme: 'skycastle', alt: 'tropic', desc: 'از لبه به دل خالی بپر؛ باد زیر پایت هست. سه بار به ستون باد اعتماد کن.', s: 'b:s2 n:Y-2:h2 b:s2 b n:Y-2:h2 b:s2 f n:Y-2:h2 b:s4' },
  { id: 'coinrain', icon: '🪙', name: 'باران سکه', rule: 'coins', n: 50, t: 30, theme: 'tropic', desc: 'در ۳۰ ثانیه ۵۰ سکه جمع کن. سکه‌ها همه‌جای مسیرند!', s: 'b:s4 C:s2:Z-3 C:s2:Z3 b:s4 C:s2:Z-3 C:s2:Z3 b:s4:T2 C:s2:Z-2 C:s2:Z3 b:s4:T2 C:s2:Z-3 C:s2:Z3 b:s4:T-2 C:s2:Z-3 C:s2:Z3 b:s4:T-2 C:s2:Z-3 C:s2:Z3 b:s4 C:s2 b:s4 C:s2' },
  { id: 'slowmo', icon: '🎬', name: 'اسلوموشن شیک', rule: 'style', n: 1500, theme: 'neon', desc: 'دنیا آهسته شده؛ با حرکت‌های نمایشی و فرودهای عالی دست‌کم ۱٬۵۰۰ امتیاز نمایش بگیر.', gen: GEN(10, 'down', 4116, 0.6) },
  { id: 'crumble', icon: '🫨', name: 'زمین می‌ریزه!', rule: 'finish', lim: 1.7, theme: 'volcano', desc: 'همهٔ سکوها زیر پایت فرو می‌ریزند؛ مکث نکن!', s: 'k k:s2 k k:Y0.5 k:s2 k:T1 k:T-1 k k:s2 k:Y-0.5 k' },
  { id: 'moon', icon: '🌙', name: 'پرش ماه', rule: 'jumps', theme: 'space', desc: 'جاذبه کم است و پرش‌ها بلند؛ با کمترین تعداد پرش به خط پایان برس.', gen: GEN(11, 'forward', 4118, 0.45) },
  { id: 'dark', icon: '🌑', name: 'شب بی‌ماه', rule: 'night', lim: 1.7, theme: 'persia3', desc: 'همه‌جا تاریک است و فقط چراغ‌قوه‌ات روشن؛ زیر سقف زمان برس.', gen: GEN(12, 'forward', 4119, 0.45) },
  { id: 'railride', icon: '🛤️', name: 'ریل‌سوار بی‌خطا', rule: 'rails', theme: 'synth', desc: 'روی همهٔ ریل‌ها سُر بخور و حتی یک بار نیفت.', s: 'b r b:s4 r:b1 b:s4 r:b2:d2 b:s4 r b:s4' },
];

// چالش امروز: از تاریخ (برای همه یکسان)
export function featuredIndex(dateKey) {
  const [y, m, d] = String(dateKey).split('-').map((x) => parseInt(x, 10) || 0);
  return hashInts(y, m, d, 0x7e4d) % TREND_CHALLENGES.length;
}
