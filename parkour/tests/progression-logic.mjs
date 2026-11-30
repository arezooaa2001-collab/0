// آزمون منطق «روزانه و دستاوردها» بدون مرورگر: قطعیت چالش روزانه، زنجیرهٔ ورود با تاریخ‌های ساختگی،
// شمارش مأموریت‌ها، دستاوردهای گذشته‌نگر و دادن جایزه با یک save ساختگی.
// اجرا: node tests/progression-logic.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as P from '../src/progression-logic.js';
import { ACHIEVEMENTS, DAILY_MISSIONS, STAT_KEYS, COSMETICS, WHEEL_SLICES, LOGIN_REWARDS, ACH_CATEGORIES, POWERUPS, MODIFIERS, DAILY_CHALLENGE } from '../src/progression-data.js';
import { decodeCourse } from '../src/codes.js';

let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('✗', msg); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`);

// ---------- تاریخ ----------
eq(P.addDays('2026-12-31', 1), '2027-01-01', 'addDays year');
eq(P.addDays('2026-03-01', -1), '2026-02-28', 'addDays month back');
eq(P.addDays('2028-02-28', 1), '2028-02-29', 'addDays leap');
eq(P.dayKey(new Date(2026, 10, 30, 23, 59)), '2026-11-30', 'dayKey local');
eq(P.persianWeekday('2026-11-28'), 0, 'Saturday = 0'); // ۲۰۲۶-۱۱-۲۸ شنبه است
eq(P.persianWeekday('2026-12-04'), 6, 'Friday = 6');
ok(/آذر/.test(P.persianDate('2026-11-30')) && /۱۴۰۵/.test(P.persianDate('2026-11-30')), 'Jalali label: ' + P.persianDate('2026-11-30'));

// ---------- چالش روزانه ----------
const keys = Array.from({ length: 364 }, (_, i) => P.addDays('2026-01-03', i)); // از شنبه
const ch = keys.map((k) => P.dailyChallenge(k));
eq(P.dailyChallenge('2026-11-30'), P.dailyChallenge('2026-11-30'), 'daily deterministic');
ok(ch.every((c) => c.level >= DAILY_CHALLENGE.levels[0] && c.level <= DAILY_CHALLENGE.levels[1]), 'level in range');
ok(ch.every((c) => ['forward', 'down', 'up'].includes(c.mode)), 'mode valid');
ok(ch.every((c) => Number.isInteger(c.salt) && c.salt >= 0 && c.salt <= 0xffffffff), 'salt uint32');
ok(new Set(ch.map((c) => c.salt)).size === ch.length, 'salt differs every day');
ok(ch.every((c) => !c.mutator || MODIFIERS.some((m) => m.id === c.mutator)), 'mutator ids valid');
const avg = (wd) => { const l = ch.filter((c) => c.weekday === wd).map((c) => c.level); return l.reduce((s, x) => s + x, 0) / l.length; };
ok(avg(0) < avg(3) && avg(3) < avg(6), `weekly ramp sat ${avg(0) | 0} < wed ${avg(3) | 0} < fri ${avg(6) | 0}`);
const modeShare = (m) => ch.filter((c) => c.mode === m).length / ch.length;
ok(modeShare('forward') > 0.4 && modeShare('down') > 0.15 && modeShare('up') > 0.15, 'mode weights roughly 2:1:1');
const mutShare = ch.filter((c) => c.mutator).length / ch.length;
ok(mutShare > 0.5 && mutShare < 0.7, 'mutator ~60% of days: ' + mutShare.toFixed(2));
// کد مسیر باید دقیقاً همان ورودی‌های سازنده را برگرداند
const c0 = P.dailyChallenge('2026-11-30');
const dec = decodeCourse(P.courseCode(c0.level, c0.mode, c0.salt));
ok(dec && dec.level === c0.level && dec.mode === c0.mode && dec.salt === c0.salt && dec.grapple === false && Object.values(dec.flags).every(Boolean), 'course code round-trip');
const ex = P.dailyExtra(c0, 'forward');
ok(ex.kind === 'daily' && ex.noProgress && ex.next === null && ex.salt === c0.salt && ex.abilities.grapple === false, 'dailyExtra shape');
eq(P.dailyReplayCoins(250, 12, 1), Math.round((10 + 12 * 1.25) * 2), 'replay coins use own level');
eq(P.dailyReplayCoins(20, 300, 4), Math.round(10 + 20 * 1.25), 'replay coins capped by daily level');
eq(P.scaleReward({ coins: 60, pass: 50 }, 30), { coins: 60, pass: 50 }, 'scale = 1 at refLevel');
eq(P.scaleReward({ coins: 60 }, 1).coins, 30, 'scale floor 0.5 for beginners');
eq(P.scaleReward({ coins: 60 }, 900).coins, 150, 'scale cap 2.5');
eq(P.scaleReward({ insight: 1 }, 900), { insight: 1 }, 'no coins untouched');

// ---------- زنجیرهٔ ورود (ساعت ساختگی) ----------
const daily = { date: '', missions: [], wheelDate: '', loginDate: '', streak: 0 };
ok(P.advanceLogin(daily, '2026-11-26') && daily.streak === 1, 'first login = day 1');
ok(P.loginClaimable(daily, '2026-11-26'), 'claimable day 1');
daily.loginClaimed = '2026-11-26';
ok(!P.loginClaimable(daily, '2026-11-26'), 'claimed once a day');
ok(!P.advanceLogin(daily, '2026-11-26') && daily.streak === 1, 'same day no change');
for (const [k, s] of [['2026-11-27', 2], ['2026-11-28', 3], ['2026-11-29', 4], ['2026-11-30', 5], ['2026-12-01', 6], ['2026-12-02', 7], ['2026-12-03', 8]]) {
  P.advanceLogin(daily, k);
  eq(daily.streak, s, 'streak on ' + k);
}
eq(P.loginIndex(7), 6, 'day 7 = chest');
ok(LOGIN_REWARDS[P.loginIndex(7)].chest, 'chest on day 7');
eq(P.loginIndex(8), 0, 'cycle restarts after 7');
P.advanceLogin(daily, '2026-12-05'); // ۴ دسامبر جا افتاد
eq(daily.streak, 1, 'missed day resets');
P.advanceLogin(daily, '2026-12-01'); // ساعت عقب رفت
eq(daily.streak, 1, 'clock back resets');
P.advanceLogin(daily, '2026-12-02');
eq(daily.streak, 2, 'continues after reset');

// ---------- مأموریت‌ها ----------
const all = () => true;
const m1 = P.pickMissions('2026-11-30', 12345, all);
eq(m1, P.pickMissions('2026-11-30', 12345, all), 'missions deterministic per (day, seed)');
eq(m1.length, 3, 'three missions');
ok(new Set(m1.map((m) => P.MISSION_BY_ID[m.id].stat)).size === 3, 'distinct stats');
ok(m1.every((m) => { const d = P.MISSION_BY_ID[m.id]; return m.n >= d.n[0] && m.n <= d.n[1] && m.p === 0 && !m.done && !m.claimed; }), 'n in range');
let differ = 0;
for (let i = 0; i < 20; i++) { const k = P.addDays('2026-11-01', i); if (JSON.stringify(P.pickMissions(k, 1, all)) !== JSON.stringify(P.pickMissions(k, 2, all))) differ++; }
ok(differ >= 18, 'different players get different missions: ' + differ + '/20');
const noReq = (d) => !d.requires;
ok(Array.from({ length: 60 }, (_, i) => P.pickMissions(P.addDays('2026-01-01', i), 7, noReq)).flat().every((m) => !P.MISSION_BY_ID[m.id].requires), 'requires filter respected');
const dm = { date: '', missions: [] };
P.rollDay(dm, '2026-11-30', () => [{ id: 'm_levels', n: 3, p: 0, done: false, claimed: false }, { id: 'm_pick', n: 50, p: 0, done: false, claimed: false }]);
eq(P.addMissionProgress(dm, 'levelsCompleted', 1).length, 0, 'progress 1/3');
eq(P.addMissionProgress(dm, 'wins', 1).length, 0, 'unrelated stat ignored');
eq(P.addMissionProgress(dm, 'coinsPicked', 0).length, 0, 'zero delta ignored');
P.addMissionProgress(dm, 'levelsCompleted', 1);
const fin = P.addMissionProgress(dm, 'levelsCompleted', 5);
ok(fin.length === 1 && fin[0].id === 'm_levels' && dm.missions[0].p === 3, 'completes once, capped');
eq(P.addMissionProgress(dm, 'levelsCompleted', 1).length, 0, 'no double completion');
ok(P.missionText(dm.missions[0]) === '۳ مرحله را تمام کن', 'mission text Persian digits');
dm.best = 33; dm.attempts = 4;
ok(!P.rollDay(dm, '2026-11-30', () => []) && dm.best === 33, 'same day keeps state');
ok(P.rollDay(dm, '2026-12-01', () => []) && dm.best === 0 && dm.attempts === 0 && !dm.missions.length, 'new day resets');

// ---------- داده‌ها ----------
const statSet = new Set(STAT_KEYS);
ok(ACHIEVEMENTS.length >= 50, 'at least 50 achievements: ' + ACHIEVEMENTS.length);
ok(new Set(ACHIEVEMENTS.map((a) => a.id)).size === ACHIEVEMENTS.length, 'achievement ids unique');
ok(ACHIEVEMENTS.every((a) => statSet.has(a.stat) && a.gte > 0 && a.icon && a.name && a.desc && a.reward), 'achievement fields + stats in STAT_KEYS');
ok(DAILY_MISSIONS.every((m) => statSet.has(m.stat)), 'mission stats in STAT_KEYS');
const cosIds = new Set(P.ALL_COSMETICS.map((c) => c.id));
ok([...ACHIEVEMENTS, ...LOGIN_REWARDS, ...WHEEL_SLICES].every((x) => !x.reward.cosmetic || cosIds.has(x.reward.cosmetic)), 'reward cosmetics exist');
ok(ACHIEVEMENTS.every((a) => ACH_CATEGORIES.some((c) => c.stats.includes(a.stat))), 'every achievement has a category');
// آمارهایی که کد بازی واقعاً تولید می‌کند (جست‌وجو در src)
const srcDir = fileURLToPath(new URL('../src/', import.meta.url));
const produced = new Set();
for (const f of readdirSync(srcDir).filter((f) => f.endsWith('.js') && f !== 'progression-data.js')) {
  for (const m of readFileSync(srcDir + f, 'utf8').matchAll(/\b(?:stat|st)\(\s*'(\w+)'/g)) produced.add(m[1]);
}
for (const k of ['Forward', 'Down', 'Up']) produced.add('maxLevel' + k); // save.completeLevel این را با نام ساخته‌شده ثبت می‌کند
ok([...P.CORE_STATS].every((s) => produced.has(s)), 'CORE_STATS all produced: missing ' + [...P.CORE_STATS].filter((s) => !produced.has(s)));
const achievable = ACHIEVEMENTS.filter((a) => produced.has(a.stat));
ok(achievable.length >= 50, `achievable with produced stats: ${achievable.length}`);
console.log(`  achievements: ${ACHIEVEMENTS.length} total, ${achievable.length} achievable now; not yet produced: ${[...new Set(ACHIEVEMENTS.map((a) => a.stat))].filter((s) => !produced.has(s)).join(', ')}`);

// ---------- دستاوردهای گذشته‌نگر ----------
const legacy = {
  wins: 12, totalFalls: 140, totalCoins: 1500, prestige: 0,
  stats: { 'forward:1': {}, 'forward:2': {}, 'forward:30': {}, 'down:11': {}, '5': {} },
  medals: { 'forward:1': { medal: 3, stars: [true, true, true] }, 'forward:2': { medal: 4, stars: [true, false, true] } },
  stats2: { tricks: 12 },
};
P.seedLegacyStats(legacy);
const s2 = legacy.stats2;
ok(s2.wins === 12 && s2.falls === 140 && s2.coinsEarned === 1500 && s2.levelsCompleted === 5 && s2.maxLevelForward === 30 && s2.maxLevelDown === 11 && s2.stars === 5 && s2.diamonds === 2 && s2.devMedals === 1 && s2.tricks === 12, 'legacy stats seeded: ' + JSON.stringify(s2));
const store = {};
const got = P.unlockAchievements(store, s2, null, 111).map((a) => a.id).sort();
const want = ['dev_1', 'dia_1', 'earn_1k', 'fall_10', 'fall_100', 'fwd_25', 'lvl_1', 'down_10', 'trick_10', 'win_1', 'win_10'].sort();
ok(want.every((id) => got.includes(id)), 'retroactive unlocks: ' + got.join(','));
ok(!got.includes('lvl_10') && !got.includes('star_10'), 'no over-unlock (5 stars < 10)');
ok(store.win_10.at === 111 && store.win_10.claimed === false, 'stored shape {at, claimed}');
eq(P.unlockAchievements(store, s2, null).length, 0, 'retroactive idempotent');
s2.wins = 50;
eq(P.unlockAchievements(store, s2, 'wins').map((a) => a.id), ['win_50'], 'unlock by stat');
s2.wins = 7; P.seedLegacyStats(legacy);
eq(s2.wins, 12, 'seed only raises');

// ---------- جایزه ----------
const fakeGame = () => {
  const data = { coins: 0, totalCoins: 0, insight: 0, owned: { cosmetics: ['back_sword'] }, season: { id: '', points: 0, claimed: [] }, stats2: {} };
  return { save: { data, addCoins(n) { data.coins += n; }, save() {} }, ui: { refreshCoins() { this.n = (this.n || 0) + 1; } } };
};
let g = fakeGame();
let txt = P.grantReward(g, { coins: 150, insight: 2, pass: 50 });
ok(g.save.data.coins === 150 && g.save.data.insight === 2 && g.save.data.season.points === 50 && g.ui.n === 1, 'coins/insight/pass');
ok(txt === '۱۵۰ سکه + ۲ بینش + ۵۰ امتیاز فصل', 'summary: ' + txt);
txt = P.grantReward(g, { cosmetic: 'back_sword', dupCoins: 400 });
ok(g.save.data.coins === 550 && g.save.data.owned.cosmetics.length === 1, 'duplicate cosmetic -> dupCoins: ' + txt);
txt = P.grantReward(g, { cosmetic: 'emote_bow' });
ok(g.save.data.owned.cosmetics.includes('emote_bow') && /تعظیم/.test(txt), 'new cosmetic: ' + txt);
txt = P.grantReward(g, { random: true, rarity: 'کمیاب', dupCoins: 300 }, () => 0);
const got1 = g.save.data.owned.cosmetics.at(-1);
ok(P.ALL_COSMETICS.find((c) => c.id === got1).rarity === 'کمیاب' && P.ALL_COSMETICS.find((c) => c.id === got1).source === 'shop', 'random respects rarity + shop only: ' + got1);
// وقتی همهٔ آیتم‌های کمیاب فروشگاه را دارد → سکهٔ جایگزین
g.save.data.owned.cosmetics.push(...P.ALL_COSMETICS.filter((c) => c.rarity === 'کمیاب').map((c) => c.id));
const before = g.save.data.coins;
P.grantReward(g, { random: true, rarity: 'کمیاب', dupCoins: 300 });
eq(g.save.data.coins - before, 300, 'random fallback dupCoins');
P.grantReward(g, { powerup: 'shield' });
P.grantReward(g, { powerup: 'random' }, () => 0.99);
eq(g.save.data.tokens, { shield: 1, [POWERUPS.at(-1).id]: 1 }, 'tokens');
eq(P.grantReward(g, null), '', 'null reward');
ok(P.describeReward(LOGIN_REWARDS[6].reward) === '۳۰۰ سکه + ۳ بینش + آیتم ظاهری تصادفی', 'describe: ' + P.describeReward(LOGIN_REWARDS[6].reward));

// ---------- گردونه و اقتصاد ----------
eq(P.pickSlice(WHEEL_SLICES, 0), 0, 'slice r=0');
eq(P.pickSlice(WHEEL_SLICES, 0.9999), WHEEL_SLICES.length - 1, 'slice r→1');
const hist = new Array(WHEEL_SLICES.length).fill(0);
for (let i = 0; i < 10000; i++) hist[P.pickSlice(WHEEL_SLICES, (i + 0.5) / 10000)]++;
const total = WHEEL_SLICES.reduce((s, x) => s + x.weight, 0);
ok(WHEEL_SLICES.every((s, i) => Math.abs(hist[i] / 10000 - s.weight / total) < 0.002), 'slice weights');
const ev = WHEEL_SLICES.reduce((s, x) => s + (x.weight / total) * (x.reward.coins || 0), 0);
const loginAvg = LOGIN_REWARDS.reduce((s, r) => s + r.reward.coins, 0) / 7;
const misAvg = DAILY_MISSIONS.reduce((s, m) => s + m.reward.coins, 0) / DAILY_MISSIONS.length;
// مسابقهٔ معمولی: پاداش مرحله × رتبهٔ میانگین ۱٫۶ + سکه‌های مسیر (حدود ۳۵ سکه × ارزش سکه) + حرکت نمایشی
const race = (lv) => Math.round((10 + 1.25 * lv) * 1.6 + 35 * (1 + Math.floor(lv / 40)) + 10);
for (const lv of [5, 20, 100, 300]) {
  const extra = ev + loginAvg + P.scaleReward({ coins: 3 * misAvg }, lv).coins + P.scaleReward(DAILY_CHALLENGE.reward, lv).coins;
  console.log(`  economy lv${lv}: daily extras ≈ ${extra.toFixed(0)} coins ≈ ${(extra / race(lv)).toFixed(1)} races (race ≈ ${race(lv)})`);
}

console.log(fails ? `✗ ${fails}/${checks} checks failed` : `✓ all ${checks} progression checks passed`);
process.exit(fails ? 1 : 0);
