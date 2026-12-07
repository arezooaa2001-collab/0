// داده‌های «آرش»: ظاهر، جمله‌ها، سطح دوستی و جایزه‌ها (منطق خالص؛ آزمون بدون مرورگر هم از این استفاده می‌کند)
import { clamp } from './util.js';

export const ARASH = { id: 'arash', name: 'آرش', skill: 0.72, color: '#2fae6a' };

// ظاهرها: «پایه» از اول، بقیه با دوستی باز می‌شوند. scarf = رنگ شال‌گردن بافتنی ثابت (نمی‌چرخد)
export const ARASH_LOOKS = [
  { id: 'base', name: 'شال‌سرخ', lvl: 1, look: { shirt: '#2fae6a', pants: '#f1e3c6', shoes: '#8b4a2b', accent: '#ff9f1c', skin: '#c8916a', hair: '#1d120b', hairStyle: 'messy', hat: 'none', backpack: true }, scarf: ['#c0283c', '#f6c344'] },
  { id: 'climber', name: 'کوهنورد', lvl: 3, look: { shirt: '#c23b22', pants: '#2c3e50', shoes: '#6d4c41', accent: '#f6c344', skin: '#c8916a', hair: '#1d120b', hairStyle: 'messy', hat: 'beanie', backpack: true }, scarf: ['#2b6cb0', '#f1e3c6'] },
  { id: 'night', name: 'شب‌گرد', lvl: 9, look: { shirt: '#1f2a44', pants: '#11151f', shoes: '#7af2ff', accent: '#7af2ff', skin: '#c8916a', hair: '#1d120b', hairStyle: 'messy', hat: 'headphones', backpack: true }, scarf: ['#7a3dff', '#7af2ff'] },
];

// امتیاز لازم برای هر سطح دوستی (سطح ۱ تا ۱۰)
export const FRIEND_XP = [0, 4, 10, 18, 28, 40, 55, 72, 92, 115];
export const FRIEND_MAX = FRIEND_XP.length;

// آیتم‌های تزئینی و لباس دوستی (در زمان نصب به فهرست‌های بازی افزوده می‌شوند)
export const BUDDY_COSMETICS = [
  { list: 'trails', it: { id: 'trail_buddy', type: 'trail', name: 'ردِ رفاقت', price: 0, rarity: 'کمیاب', source: 'buddy', color1: '#2fae6a', color2: '#ff9f1c', width: 0.32, style: 'ribbon' } },
  { list: 'emotes', it: { id: 'emote_buddy', type: 'emote', name: 'هورای دونفره', price: 0, rarity: 'کمیاب', source: 'buddy', anim: 'cheer', duration: 2 } },
  { list: 'backItems', it: { id: 'back_buddy', type: 'backItem', name: 'پرچم رفاقت', price: 0, rarity: 'حماسی', source: 'buddy', style: 'flag', colors: ['#2fae6a', '#ff9f1c'] } },
];
export const BUDDY_OUTFIT = { id: 'buddy_arash', name: 'هم‌تیمی آرش', price: 0, exclusive: 'buddy', colors: { shirt: '#ff9f1c', pants: '#2c3e50', shoes: '#f1e3c6', accent: '#2fae6a', skin: '#e0ac86', hair: '#2a1a12' } };

// جایزهٔ هر سطح
export const FRIEND_REWARDS = {
  2: { cosmetic: 'trail_buddy', text: 'دنبالهٔ «ردِ رفاقت»' },
  3: { arash: 'climber', text: 'لباس «کوهنورد» برای آرش' },
  4: { cosmetic: 'emote_buddy', text: 'شکلک «هورای دونفره»' },
  5: { cosmetic: 'back_buddy', text: 'پشتیِ «پرچم رفاقت»' },
  6: { coins: 400, text: '۴۰۰ سکه' },
  7: { outfit: 'buddy_arash', text: 'لباس «هم‌تیمی آرش» برای تو' },
  8: { coins: 800, text: '۸۰۰ سکه' },
  9: { arash: 'night', text: 'لباس «شب‌گرد» برای آرش' },
  10: { coins: 1500, text: '۱۵۰۰ سکه' },
};

const int = (v) => (Number.isFinite(+v) ? Math.max(0, Math.floor(+v)) : 0);
// خواندن امن save.data.buddy (ذخیره‌های قدیمی اصلاً این را ندارند)
export function buddyState(data) {
  const b = data.buddy && typeof data.buddy === 'object' && !Array.isArray(data.buddy) ? data.buddy : (data.buddy = {});
  for (const k of ['xp', 'races', 'coop', 'team', 'wins', 'boosts', 'passes', 'claimed']) b[k] = int(b[k]);
  if (typeof b.look !== 'string' || !ARASH_LOOKS.some((l) => l.id === b.look)) b.look = 'base';
  return b;
}
export function friendLevel(xp) {
  xp = int(xp);
  let lvl = 1;
  for (let i = 0; i < FRIEND_XP.length; i++) if (xp >= FRIEND_XP[i]) lvl = i + 1;
  const cur = FRIEND_XP[lvl - 1], next = FRIEND_XP[lvl] ?? null;
  return { lvl, xp, cur, next, frac: next === null ? 1 : clamp((xp - cur) / (next - cur), 0, 1) };
}
// امتیاز یک مسابقه: تیمی ۲ (+۱ برد)، همکاری ۳ (+۱ بدون کمک خودکار)
export function raceXp(kind, win, clean) {
  return kind === 'coop' ? 3 + (clean ? 1 : 0) : 2 + (win ? 1 : 0);
}
// افزودن امتیاز؛ خروجی = سطح‌های تازه‌ای که جایزه‌شان هنوز داده نشده
export function addFriendXp(b, n) {
  const before = friendLevel(b.xp).lvl;
  b.xp = int(b.xp) + int(n);
  const after = friendLevel(b.xp).lvl;
  const fresh = [];
  for (let l = Math.max(2, int(b.claimed) + 1); l <= after; l++) fresh.push(l);
  return { before, after, fresh };
}
export function lookUnlocked(b, id) {
  const L = ARASH_LOOKS.find((l) => l.id === id);
  return !!L && friendLevel(b.xp).lvl >= L.lvl;
}

// ---------- جمله‌ها (بیش از چند ده جملهٔ گرم و شوخ) ----------
export const LINES = {
  coopStart: ['آماده‌ای رفیق؟ این مسیر دونفره‌ست! 🤝', 'من آرشم! با هم از پسش برمی‌آییم 💪', 'قول می‌دم این دفعه زیر پات رو خالی نکنم 😄', 'هر جا گیر کردی، من پشتتم!'],
  teamStart: ['تیم ما بهترینه! بزن بریم! 🏁', 'من جلو می‌رم، تو هم کم نیار 😎', 'امروز سکوی اول مال ماست!', 'هرچی جعبه دیدم برات نگه می‌دارم!'],
  playerFell: ['اوه! حالت خوبه؟ 😅', 'زمین هم دلش برات تنگ شده بود!', 'پاشو قهرمان، چیزی نشده!', 'اون پرش تمرینی بود دیگه، نه؟', 'نگران نباش، منم دیروز همون‌جا افتادم!'],
  buddyFell: ['آخ! پام لیز خورد 🙈', 'اینو ندیدی، باشه؟', 'یه لحظه… الان برمی‌گردم!', 'کفشام تقصیر داشتن!'],
  cheer: ['عالی بود! 🔥', 'ایول! همین‌جوری ادامه بده!', 'این پرش رو قاب می‌گیرم!', 'تو دیگه کی هستی! 😮'],
  boostReady: ['بیا روی دایرهٔ نارنجی و بپر، پرتت می‌کنم بالا!', 'دستام آماده‌ست، بپر! 🙌'],
  boosted: ['هوووپ! بفرما بالا 🚀', 'پرواز رو حال کن!', 'سلام منو به ابرها برسون!'],
  climb: ['حالا نوبت منه… هوپ!', 'من از راهِ میون‌بُرِ دیوار میام 😎'],
  gateHold: ['من صفحه رو نگه داشتم، برو تو!', 'زود باش، پام خسته شد! 😄'],
  gateFar: ['از این طرف نگه داشتم، بیا!', 'در بازه، بدو! 🏃'],
  gateNeed: ['منو جا نذار! صفحهٔ اون طرف رو نگه دار 🙏', 'آهای! من هنوز پشت درم!'],
  gateYou: ['تو صفحهٔ سبز رو نگه دار، من رد شم!', 'پاتو بذار روی صفحه، در باز می‌شه!'],
  queue: ['روی نشانهٔ آبی وایسا تا از روی دستت بپرم!', 'حالا نوبت توئه که منو پرت کنی!'],
  launch: ['یک… دو… پریدم! 🤸', 'مواظب کفشام باش!'],
  bridgeDown: ['پل پایینه، بیا این طرف!', 'بدو! پل رو برات نگه داشتم 🌉'],
  team: ['با هم روی صفحه‌ها! سه، دو، یک…', 'این در فقط با هم باز می‌شه!'],
  teamOpen: ['با هم بازش کردیم! 🤝', 'همینه! تیم یعنی این!'],
  failsafe: ['اوه، ببخشید دیر کردم! خودش باز شد 😅', 'انگار دروازه هم دلش برامون سوخت!', 'اینم از شانس ما! خودکار درست شد'],
  autoBoost: ['فنر خودکار روشن شد! بپر، من بعداً میام!'],
  waiting: ['صبر می‌کنم تا برسی! 🐢', 'بدو بدو! منتظرتم', 'آهای! تیم یعنی با هم 😜'],
  passGive: ['بگیر! به درد تو بیشتر می‌خوره 🎁', 'مال تو! خرجش کن'],
  passTake: ['مرسی رفیق! 🙏', 'وای، دمت گرم!'],
  bagGot: ['یه {} برداشتم! خواستی بگو پاس بدم'],
  bagUse: ['خب، خودم استفاده‌ش کردم 😁'],
  catchUp: ['رسیدم، رسیدم! 🌀', 'جا نموندم که!'],
  teamWin: ['تیم ما اول شد! 🏆 دست بزن!', 'گفتم که! تیم ما بهترینه'],
  teamLose: ['اشکالی نداره، دفعهٔ بعد جبران می‌کنیم!', 'خوش گذشت، دوباره بریم؟'],
  coopDone: ['با هم ترکوندیم! 🤝', 'بهترین هم‌تیمی دنیا!'],
  friendUp: ['حالا دیگه رفیق صمیمی‌تری شدیم! 🎉'],
};
// جمله‌ای که با قبلی‌ها تکراری نشود
export function pickLine(cat, rnd = Math.random, recent = null) {
  const arr = LINES[cat];
  if (!arr || !arr.length) return '';
  for (let k = 0; k < 4; k++) {
    const s = arr[Math.floor(rnd() * arr.length)];
    if (!recent || !recent.includes(s) || k === 3) return s;
  }
  return arr[0];
}
// تیم‌ها: امتیاز بر اساس رتبه (۶ نفر)
export const TEAM_POINTS = [10, 7, 5, 3, 2, 1];
export function teamScores(order, teams) {
  // order = شناسه‌ها به ترتیب رسیدن؛ teams = [{ id, members: [...] }]
  const pts = new Map();
  order.forEach((id, i) => pts.set(id, TEAM_POINTS[i] || 0));
  const best = (m) => Math.min(...m.map((id) => { const i = order.indexOf(id); return i < 0 ? 99 : i; }));
  return teams.map((t) => ({ ...t, score: t.members.reduce((a, id) => a + (pts.get(id) || 0), 0), best: best(t.members) }))
    .sort((a, b) => b.score - a.score || a.best - b.best);
}
