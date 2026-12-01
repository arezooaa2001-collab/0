// منطق خالص «روزانه و دستاوردها» (بدون DOM تا در Node هم آزمون شود):
// تاریخ محلی، چالش روزانهٔ یکسان برای همه، زنجیرهٔ ورود، مأموریت‌ها، گردونه، دستاوردها و دادن جایزه
import { ACHIEVEMENTS, DAILY_MISSIONS, DAILY_CHALLENGE, LOGIN_REWARDS, COSMETICS, POWERUPS, REWARD_SCALE } from './progression-data.js';
import { MAX_LEVEL } from './config.js';
import { encodeCourse } from './codes.js';
import { mulberry32, hashInts, shuffle, clamp, fa, faNum } from './util.js';

// ---------- تاریخ (روز تقویمی محلی به شکل YYYY-MM-DD) ----------
const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// ظهرِ همان روز تا تغییر ساعت تابستانی روز را جابه‌جا نکند
const keyDate = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const dayIndex = (key) => { const [y, m, d] = key.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
export function addDays(key, n) {
  const d = keyDate(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}
// شنبه = ۰ … جمعه = ۶
export const persianWeekday = (key) => (keyDate(key).getDay() + 1) % 7;
export const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
// «دوشنبه ۹ آذر ۱۴۰۵»؛ اگر تقویم شمسی در دسترس نباشد همان تاریخ میلادی با ارقام فارسی
export function persianDate(key) {
  try {
    const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(keyDate(key));
    const v = (t) => (parts.find((p) => p.type === t) || {}).value || '';
    if (v('month') && v('day')) return `${v('weekday')} ${v('day')} ${v('month')} ${v('year')}`.trim();
  } catch (e) { /* بدون Intl */ }
  return `${WEEKDAYS[persianWeekday(key)]} ${fa(key)}`;
}
// زمان باقی‌مانده تا نیمه‌شب محلی
export function untilMidnight(now = new Date()) {
  const ms = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now;
  const h = Math.floor(ms / 36e5), m = Math.floor((ms % 36e5) / 6e4);
  return h ? `${fa(h)} ساعت و ${fa(m)} دقیقه` : `${fa(Math.max(1, m))} دقیقه`;
}

// ---------- چالش روزانه: فقط از تاریخ ساخته می‌شود ----------
// پرچم‌ها و توانایی‌ها ثابت‌اند تا مسیر به تنظیمات آزمایشگاه یا خریدهای بازیکن وابسته نباشد
export const DAILY_FLAGS = { moves: true, shortcuts: true, powerups: true, boss: true };
export function dailyChallenge(key) {
  const C = DAILY_CHALLENGE;
  const rng = mulberry32(hashInts(dayIndex(key), 0x0da11e));
  const weekday = persianWeekday(key);
  const t = (weekday + rng()) / 7; // سختی هفتگی: شنبه آسان، جمعه سخت
  const level = Math.min(C.levels[1], Math.round(C.levels[0] + Math.pow(t, 1.15) * (C.levels[1] - C.levels[0])));
  const total = C.modes.reduce((s, m) => s + m[1], 0);
  let x = rng() * total, mode = C.modes[0][0];
  for (const [id, w] of C.modes) { if ((x -= w) < 0) { mode = id; break; } }
  const salt = Math.floor(rng() * 4294967296) >>> 0;
  const mutator = rng() < C.mutatorChance ? C.mutators[Math.floor(rng() * C.mutators.length)] : null;
  return { date: key, level, mode, salt, mutator, weekday };
}
export const courseCode = (level, mode, salt) => encodeCourse({ level, mode, salt, grapple: false, flags: DAILY_FLAGS });
// گزینه‌های startLevel برای چالش روزانه
export const dailyExtra = (c, mode) => ({ kind: 'daily', daily: c.date, salt: c.salt, mode, mutator: c.mutator, noProgress: true, next: null, abilities: { grapple: false }, flags: { ...DAILY_FLAGS } });
// پاداش پایان‌های تکراری: به اندازهٔ مرحلهٔ خود بازیکن (نه مرحلهٔ سخت امروز) تا مزرعهٔ سکه نشود
export function dailyReplayCoins(level, ownMax, rank, prestige = 0) {
  const lv = Math.max(1, Math.min(level, ownMax));
  const mult = rank === 1 ? 2 : rank === 2 ? 1.6 : rank === 3 ? 1.3 : 1;
  return Math.round((10 + lv * 1.25) * mult * (1 + 0.2 * prestige));
}
// سکهٔ جایزهٔ مأموریت و چالش به نسبت مرحلهٔ بازیکن (گرد به ۵)
export function scaleReward(reward, maxLevel) {
  const S = REWARD_SCALE;
  const f = clamp((10 + 1.25 * maxLevel) / (10 + 1.25 * S.refLevel), S.min, S.max);
  return reward.coins ? { ...reward, coins: Math.max(5, Math.round((reward.coins * f) / 5) * 5) } : reward;
}

// ---------- تغییر روز و زنجیرهٔ ورود ----------
// اگر روز عوض شده باشد، وضعیت روزانه (مأموریت‌ها، بهترین زمان و تلاش‌ها) تازه می‌شود
export function rollDay(daily, key, pickMissions) {
  if (daily.date === key) return false;
  daily.date = key;
  daily.missions = pickMissions();
  daily.best = 0;
  daily.attempts = 0;
  return true;
}
// ورود در روز بعد = زنجیره +۱؛ روز جاافتاده (یا عقب رفتن ساعت) = از روز ۱
export function advanceLogin(daily, key) {
  if (daily.loginDate === key) return false;
  daily.streak = daily.loginDate && addDays(daily.loginDate, 1) === key ? (daily.streak || 0) + 1 : 1;
  daily.loginDate = key;
  return true;
}
export const loginIndex = (streak) => (Math.max(1, streak) - 1) % LOGIN_REWARDS.length;
export const loginClaimable = (daily, key) => daily.loginDate === key && daily.loginClaimed !== key;

// ---------- مأموریت‌ها ----------
export const MISSION_BY_ID = Object.fromEntries(DAILY_MISSIONS.map((m) => [m.id, m]));
// آمارهایی که هستهٔ بازی و همین ماژول همین حالا تولید می‌کنند (بقیه را حالت‌ها و ماژول‌های دیگر می‌سازند)
export const CORE_STATS = new Set(['levelsCompleted', 'wins', 'falls', 'tricks', 'tricksPerfect', 'maxCombo', 'coinsEarned', 'coinsPicked',
  'wallruns', 'grapples', 'ziplines', 'swings', 'hangs', 'rolls', 'vaults', 'shortcutsFound', 'bossWins', 'noFallLevels', 'stars',
  'diamonds', 'devMedals', 'powerups', 'overdrives', 'focusUses', 'mutatorRaces', 'maxLevelForward', 'maxLevelDown', 'maxLevelUp',
  'chatMessages', 'dailyDone', 'loginStreak', 'missionsDone', 'wheelSpins']);
// ok(def) شرط‌های requires/minLevel را می‌سنجد؛ بذر هر بازیکن جداست تا مأموریت‌های دوستان فرق کند
export function pickMissions(key, seed, ok, count = 3) {
  const rng = mulberry32(hashInts(dayIndex(key), seed >>> 0, 0x6d15));
  const out = [], stats = new Set();
  for (const m of shuffle(DAILY_MISSIONS.filter(ok), rng)) {
    if (stats.has(m.stat)) continue; // دو مأموریت با یک آمار (مثلاً مرحله و ماراتن) نه
    stats.add(m.stat);
    out.push({ id: m.id, n: rng.int(m.n[0], m.n[1]), p: 0, done: false, claimed: false });
    if (out.length >= count) break;
  }
  return out;
}
export const missionText = (m) => (MISSION_BY_ID[m.id] ? MISSION_BY_ID[m.id].text.replace('{n}', fa(m.n)) : '');
// افزودن تغییر یک آمار به مأموریت‌های امروز؛ مأموریت‌هایی که همین الان کامل شدند برگردانده می‌شوند
export function addMissionProgress(daily, stat, delta) {
  const done = [];
  if (!(delta > 0)) return done;
  for (const m of daily.missions || []) {
    const def = MISSION_BY_ID[m.id];
    if (!def || def.stat !== stat || m.done) continue;
    m.p = Math.min(m.n, (m.p || 0) + delta);
    if (m.p >= m.n) { m.done = true; done.push(m); }
  }
  return done;
}

// ---------- دستاوردها ----------
export const ACH_BY_STAT = ACHIEVEMENTS.reduce((o, a) => ((o[a.stat] = o[a.stat] || []).push(a), o), {});
// store = save.data.achievements؛ اگر stat داده شود فقط همان آمار بررسی می‌شود
export function unlockAchievements(store, stats, stat = null, now = Date.now()) {
  const list = stat ? ACH_BY_STAT[stat] || [] : ACHIEVEMENTS;
  const out = [];
  for (const a of list) {
    if (store[a.id] || (stats[a.stat] || 0) < a.gte) continue;
    store[a.id] = { at: now, claimed: false };
    out.push(a);
  }
  return out;
}
// آمار نسخه‌های قدیمی که پیش از stats2 ثبت می‌شد (فقط بزرگ‌تر جایگزین می‌شود، بدون رویداد)
export function seedLegacyStats(data) {
  const st = (data.stats2 = data.stats2 || {});
  const best = { forward: 0, down: 0, up: 0 };
  const keys = Object.keys(data.stats || {});
  for (const k of keys) {
    const [m, l] = k.includes(':') ? k.split(':') : ['forward', k];
    if (m in best) best[m] = Math.max(best[m], Math.min(MAX_LEVEL, +l || 0));
  }
  let stars = 0, diamonds = 0, dev = 0;
  for (const v of Object.values(data.medals || {})) {
    stars += (v.stars || []).filter(Boolean).length;
    if (v.medal >= 3) diamonds++;
    if (v.medal >= 4) dev++;
  }
  const legacy = { wins: data.wins, falls: data.totalFalls, coinsEarned: data.totalCoins, levelsCompleted: keys.length, prestige: data.prestige,
    maxLevelForward: best.forward, maxLevelDown: best.down, maxLevelUp: best.up, stars, diamonds, devMedals: dev };
  for (const [k, v] of Object.entries(legacy)) if ((v || 0) > (st[k] || 0)) st[k] = v;
}

// ---------- گردونه ----------
export function pickSlice(slices, r) {
  const total = slices.reduce((s, x) => s + x.weight, 0);
  let x = r * total;
  for (let i = 0; i < slices.length; i++) if ((x -= slices[i].weight) < 0) return i;
  return slices.length - 1;
}

// ---------- جایزه ----------
export const ALL_COSMETICS = Object.values(COSMETICS).flat();
const COSMETIC_BY_ID = Object.fromEntries(ALL_COSMETICS.map((c) => [c.id, c]));
const TYPE_NAMES = { emote: 'ژست', trail: 'دنباله', aura: 'هاله', landFx: 'افکت فرود', jumpFx: 'افکت پرش', backItem: 'آیتم پشتی', drone: 'پهپاد' };
const itemName = (c) => `${TYPE_NAMES[c.type] || ''} «${c.name}»`.trim();
const powerName = (id) => { const p = POWERUPS.find((x) => x.id === id); return p ? `ژتون ${p.icon} ${p.name}` : 'ژتون قدرتی'; };
// پیش‌نمایش جایزه برای کارت‌ها (بدون دادن)
export function describeReward(r) {
  if (!r) return '';
  const parts = [];
  if (r.coins) parts.push(`${faNum(r.coins)} سکه`);
  if (r.insight) parts.push(`${fa(r.insight)} بینش`);
  if (r.cosmetic && COSMETIC_BY_ID[r.cosmetic]) parts.push(itemName(COSMETIC_BY_ID[r.cosmetic]));
  if (r.random) parts.push(r.rarity ? `آیتم ${r.rarity} تصادفی` : 'آیتم ظاهری تصادفی');
  if (r.powerup) parts.push(r.powerup === 'random' ? 'ژتون قدرتی' : powerName(r.powerup));
  if (r.pass) parts.push(`${fa(r.pass)} امتیاز فصل`);
  return parts.join(' + ');
}
// آیتم تصادفی فقط از آیتم‌های خریدنی فروشگاه (آیتم‌های فصل، رویداد و غول انحصاری می‌مانند)
const randomPool = (owned, rarity) => ALL_COSMETICS.filter((c) => c.source === 'shop' && !owned.includes(c.id) && (!rarity || c.rarity === rarity));
// جایزه را می‌دهد و خلاصهٔ فارسی برای پیام برمی‌گرداند
export function grantReward(game, reward, rng = Math.random) {
  if (!reward) return '';
  const save = game.save, d = save.data;
  const owned = (d.owned.cosmetics = d.owned.cosmetics || []);
  const parts = [];
  let coins = reward.coins || 0;
  const give = (c) => { owned.push(c.id); parts.push(itemName(c)); };
  if (reward.cosmetic) {
    const c = COSMETIC_BY_ID[reward.cosmetic];
    if (c && !owned.includes(c.id)) give(c);
    else coins += reward.dupCoins || 0;
  }
  if (reward.random) {
    const pool = randomPool(owned, reward.rarity);
    if (pool.length) give(pool[Math.floor(rng() * pool.length)]);
    else coins += reward.dupCoins || 0;
  }
  if (coins) { save.addCoins(coins); parts.unshift(`${faNum(coins)} سکه`); }
  if (reward.insight) { d.insight = (d.insight || 0) + reward.insight; parts.push(`${fa(reward.insight)} بینش`); }
  if (reward.powerup) {
    const id = reward.powerup === 'random' ? POWERUPS[Math.floor(rng() * POWERUPS.length)].id : reward.powerup;
    const tk = (d.tokens = d.tokens || {});
    tk[id] = (tk[id] || 0) + 1;
    parts.push(powerName(id));
  }
  if (reward.pass) {
    const s = (d.season = d.season || { id: '', points: 0, claimed: [] });
    s.points = (s.points || 0) + reward.pass;
    parts.push(`${fa(reward.pass)} امتیاز فصل`);
  }
  save.save();
  if (game.ui && game.ui.refreshCoins) game.ui.refreshCoins();
  return parts.join(' + ');
}
