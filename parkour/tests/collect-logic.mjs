// آزمون منطق «گنجینه» (بدون مرورگر): جای کلید و یکسان بودنش، جدول جایزهٔ صندوقچه‌ها و اقتصاد، آلبوم و گرد،
// لقب‌ها، مسیر و حریف‌های تورنمنت هفتگی، لیگ‌ها و زمان‌های میانی.
// اجرا: node tests/collect-logic.mjs
import * as C from '../src/collect-logic.js';
import { STICKERS, ALBUM_PAGES, CHESTS, CHEST_IDS, KEYS, TITLES, TOURNEY, LEAGUES, RARITY } from '../src/collect-data.js';
import { STAT_KEYS, POWERUPS } from '../src/progression-data.js';
import { THEMES, EVENT_THEMES } from '../src/config.js';
import { STORY_CHAPTERS } from '../src/story-data.js';
import { generateLevel } from '../src/level.js';
import { generateValidLevel } from '../src/solver.js';
import { mulberry32 } from '../src/util.js';

let fails = 0, checks = 0;
const ok = (c, msg) => { checks++; if (!c) { fails++; console.log('  ✗', msg); } else if (process.env.VERBOSE) console.log('  ✓', msg); };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
const F = { moves: true, shortcuts: true, powerups: true, boss: true };

// ---------- کلید ----------
const levels = [];
for (let i = 0; i < 600; i++) levels.push(generateLevel(1 + ((i * 7) % 320), ['forward', 'down', 'up'][i % 3], i * 7919 + 3, { abilities: { grapple: false }, flags: F }));
const spots = levels.map((L) => C.keySpot(L));
const rate = spots.filter(Boolean).length / levels.length;
ok(rate > 0.25 && rate < 0.42, `key in about 1 of 3 courses: ${rate.toFixed(3)}`);
const tiers = { wood: 0, silver: 0, gold: 0 };
for (const s of spots) if (s) tiers[s.tier]++;
ok(tiers.wood > tiers.silver && tiers.silver > tiers.gold && tiers.gold > 0, `tier mix ${JSON.stringify(tiers)}`);
// همان مسیر (همان بذر) = همان کلید؛ مسیر را دوباره می‌سازیم
const again = levels.slice(0, 60).map((L) => C.keySpot(generateLevel(L.level, L.mode, L.salt, { abilities: { grapple: false }, flags: F })));
eq(again, spots.slice(0, 60), 'key spot deterministic from the course');
// جای کلید: بالای سکوی ثابت و در دسترس یک پرش کامل (اوج ≈ ۱٫۸۶ متر + ۰٫۹ مرکز بدن)
// (کلید کنار زیپ‌لاین روی همان خط سکه‌های زیر طناب است که بازیکنِ آویزان از آن می‌گذرد)
let reach = true;
for (const [i, s] of spots.entries()) {
  if (!s) continue;
  const L = levels[i];
  if (s.where === 'zip') {
    if (!L.grabs.some((g) => g.type === 'zip' && Math.abs(g.a.y + (g.b.y - g.a.y) * 0.6 - 2 - s.y) < 1e-6)) reach = false;
    continue;
  }
  const near = L.platforms.filter((p) => Math.hypot(p.x - s.x, p.z - s.z) < 14);
  if (!near.some((p) => s.y - p.top <= 2.0 && s.y - p.top >= 0.8)) reach = false;
}
ok(reach, 'every key sits within one full jump above a nearby platform (or on the zipline coin line)');
ok(spots.filter(Boolean).every((s) => ['shortcut', 'jump', 'zip'].includes(s.where) && Number.isFinite(s.x + s.y + s.z)), 'spot kinds and coordinates');
// هرگز در آموزش، ویرایشگر، مسیر متنی و بازهٔ زمانی
const L0 = levels[5];
ok(C.keyEligible(L0, 'normal') && C.keyEligible(L0, 'daily') && C.keyEligible(L0, 'tournament'), 'eligible in normal/daily/tournament');
ok(!C.keyEligible(L0, 'tutorial') && !C.keyEligible(L0, 'custom') && !C.keyEligible(L0, 'text') && !C.keyEligible(L0, 'trial'), 'never in tutorial/editor/text/trial kinds');
ok(!C.keyEligible({ ...L0, opts: { tutorial: true } }, 'normal') && !C.keyEligible({ ...L0, opts: { sequence: ['hop'] } }, 'normal') && !C.keyEligible({ ...L0, custom: true }, 'normal'), 'never in tutorial/editor courses');
// سقف روزانه و «این مسیر را قبلاً برداشتی»
const st = C.collectState({});
for (let i = 0; i < KEYS.perDay; i++) { ok(C.keyAllowed(st, 100 + i, '2026-12-01'), `key ${i + 1} allowed`); C.takeKey(st, 'wood', 100 + i, '2026-12-01'); }
ok(!C.keyAllowed(st, 999, '2026-12-01'), 'daily cap reached');
ok(C.keyAllowed(st, 999, '2026-12-02'), 'next day allowed again');
ok(!C.keyAllowed(st, 101, '2026-12-02'), 'same course key never twice');
eq(st.keys, { wood: KEYS.perDay, silver: 0, gold: 0 }, 'keys counted');
for (let i = 0; i < KEYS.seenCap + 20; i++) C.takeKey(st, 'silver', 5000 + i, `2027-01-${String(1 + (i % 28)).padStart(2, '0')}`);
ok(st.seen.length === KEYS.seenCap, 'seen list capped');

// ---------- صندوقچه و اقتصاد ----------
const rng = mulberry32(42);
const POW = new Set(POWERUPS.map((p) => p.id));
let shapeOk = true;
const avg = {};
for (const t of CHEST_IDS) {
  const Cc = CHESTS[t];
  let coins = 0, stk = 0, tok = 0, cos = 0;
  for (let i = 0; i < 2000; i++) {
    const items = C.rollChest(t, { maxLevel: 40, owned: [], stickers: {} }, rng);
    const c = items.find((x) => x.k === 'coins');
    const base = C.raceBase(40);
    if (!c || c.n < Math.floor(base * Cc.coins[0] / 5) * 5 - 5 || c.n > Math.ceil(base * Cc.coins[1] / 5) * 5 + 5) shapeOk = false;
    coins += c ? c.n : 0;
    const s = items.filter((x) => x.k === 'sticker');
    if (s.length < Cc.stickers || s.length > Cc.stickers + 1 || s.some((x) => !C.STICKER_BY_ID[x.id] || C.STICKER_BY_ID[x.id].how) || new Set(s.map((x) => x.id)).size !== s.length) shapeOk = false;
    if (Cc.rarePlus && s[0].rarity === 'common') shapeOk = false;
    stk += s.length;
    if (items.some((x) => x.k === 'token' && !POW.has(x.id))) shapeOk = false;
    tok += items.filter((x) => x.k === 'token').length;
    cos += items.filter((x) => x.k === 'cosmetic').length;
    if (items.some((x) => !RARITY[x.rarity])) shapeOk = false;
  }
  avg[t] = { coins: coins / 2000, stickers: stk / 2000, tokens: tok / 2000, cosmetics: cos / 2000 };
}
ok(shapeOk, 'chest items: coins in range, distinct chest-pool stickers, rare+ first gold sticker, valid tokens/rarities');
ok(avg.wood.coins < avg.silver.coins && avg.silver.coins < avg.gold.coins && avg.wood.stickers < avg.gold.stickers, `chest tiers ordered ${JSON.stringify(avg)}`);
ok(avg.gold.cosmetics > 0.15 && avg.wood.cosmetics === 0, 'only golden chests drop cosmetics');
// اقتصاد: کلید در ~۳۵٪ مسیرها، فرض ۷۰٪ پیدا کردن؛ سکهٔ صندوقچه به ازای هر مسابقه در برابر پاداش یک مسابقه
const race = (lv) => Math.round((10 + 1.25 * lv) * 1.6 + 35 * (1 + Math.floor(lv / 40)) + 10); // همان فرمول tests/progression-logic.mjs
const mix = { wood: tiers.wood / (tiers.wood + tiers.silver + tiers.gold), silver: tiers.silver / (tiers.wood + tiers.silver + tiers.gold), gold: tiers.gold / (tiers.wood + tiers.silver + tiers.gold) };
for (const lv of [5, 20, 100, 300]) {
  const perChest = CHEST_IDS.reduce((s, t) => s + mix[t] * C.chestCoinsEV(t, lv), 0);
  const perRace = rate * 0.7 * perChest;
  const perDayCap = KEYS.perDay * perChest;
  console.log(`  economy lv${lv}: chest ≈ ${perChest.toFixed(0)} coins, +${perRace.toFixed(1)}/race (${((100 * perRace) / race(lv)).toFixed(1)}% of a race ≈ ${race(lv)}), daily cap ≈ ${(perDayCap / race(lv)).toFixed(1)} races`);
  ok(perRace / race(lv) < 0.12, `lv${lv}: chests add < 12% coins per race`);
  ok(perDayCap / race(lv) < 4, `lv${lv}: even 5 keys/day < 4 races of coins`);
}

// ---------- آلبوم ----------
ok(STICKERS.length >= 60 && new Set(STICKERS.map((s) => s.id)).size === STICKERS.length, `~60 unique stickers: ${STICKERS.length}`);
ok(STICKERS.every((s) => (s.icon || s.svg) && s.name && s.cap && s.cap.length > 8 && RARITY[s.rarity] && ALBUM_PAGES.some((p) => p.id === s.page)), 'sticker fields (icon, name, caption, rarity, page)');
ok(ALBUM_PAGES.every((p) => C.pageStickers(p.id).length >= 7 && C.TITLE_BY_ID[p.title]), 'every page has 7+ stickers and a title');
const statSet = new Set(STAT_KEYS), themeIds = new Set([...THEMES, ...EVENT_THEMES].map((t) => t.id)), chIds = new Set(STORY_CHAPTERS.map((c) => c.id));
ok(STICKERS.filter((s) => s.how).every((s) => (s.how.stat ? statSet.has(s.how.stat) && s.how.gte > 0 : s.how.theme ? themeIds.has(s.how.theme) : s.how.story ? chIds.has(s.how.story) : ['spring', 'summer', 'autumn', 'winter'].includes(s.how.season))), 'sticker triggers point to real stats/themes/chapters/seasons');
ok(C.CHEST_POOL.length >= 15 && ['common', 'rare', 'epic', 'legendary'].every((r) => C.CHEST_POOL.some((s) => s.rarity === r)), `chest pool ${C.CHEST_POOL.length} covers every rarity`);
const al = C.collectState({});
const fresh = C.applyStickers(al, [{ k: 'sticker', id: 'rv_nika', rarity: 'common' }, { k: 'sticker', id: 'rv_nika', rarity: 'common' }, { k: 'dust', n: 7, rarity: 'common' }]);
eq(fresh, ['rv_nika'], 'first copy is new');
ok(al.stickers.rv_nika === 2 && al.dust === RARITY.common.dust + 7, `duplicate → dust (${al.dust})`);
ok(!C.craft(al, 'rv_nika'), 'cannot craft an owned sticker');
ok(!C.craft(al, 'rv_arsham'), 'not enough dust');
al.dust = 1000;
ok(C.craft(al, 'rv_arsham') && al.stickers.rv_arsham === 1 && al.dust === 1000 - RARITY.rare.craft, 'craft rare sticker');
eq(C.stickersForStat(al, 'wallruns', 1), ['mv_wall'], 'first wallrun sticker');
eq(C.stickersForStat(al, 'wallruns', 0), [], 'no wallrun yet');
eq(C.stickersForFinish(al, { theme: 'neon', season: 'autumn' }).sort(), ['sn_autumn', 'wd_neon'], 'theme + season stickers');
eq(C.stickersForStory(al, ['ch1']), ['bs_ch1'], 'story boss sticker');
ok(['spring', 'summer', 'autumn', 'winter'].includes(C.persianSeason(new Date(2026, 11, 1))) && C.persianSeason(new Date(2026, 11, 1)) === 'autumn', 'Azar is autumn');
ok(C.persianSeason(new Date(2026, 3, 1)) === 'spring' && C.persianSeason(new Date(2026, 7, 1)) === 'summer' && C.persianSeason(new Date(2026, 0, 15)) === 'winter', 'Persian seasons');
for (const s of C.pageStickers('rivals')) al.stickers[s.id] = al.stickers[s.id] || 1;
ok(C.pageProgress(al, 'rivals').done && !C.pageProgress(al, 'worlds').done, 'page completion');
const pr = C.pageReward('rivals', 40), ar = C.pageReward('album', 40);
ok(pr.coins > 0 && pr.coins < race(40) * 4 && pr.insight > 0 && ar.random && ar.dupCoins > 0, `page/album rewards ${JSON.stringify(pr)} ${JSON.stringify(ar)}`);
ok(!C.albumDone(al), 'album not done yet');
for (const s of STICKERS) al.stickers[s.id] = 1;
ok(C.albumDone(al) && C.ownedCount(al) === STICKERS.length, 'album done');

// ---------- لقب‌ها ----------
ok(new Set(TITLES.map((t) => t.id)).size === TITLES.length && TITLES.length >= 25, `titles unique: ${TITLES.length}`);
ok(TITLES.every((t) => t.icon && t.name && t.cond), 'title fields');
ok(TITLES.filter((t) => t.cond.stat).every((t) => t.cond.stat === 'tourLeague' || t.cond.stat === 'keysGold' || statSet.has(t.cond.stat)), 'title stats are real');
const ts = { stats: { wallruns: 300, chaseWins: 2 }, prestige: 1, story: ['ch1'], c: C.collectState({}) };
const un = C.unlockedTitles(ts);
ok(un.includes('rookie') && un.includes('wallking') && un.includes('phoenix') && un.includes('story_ch1'), 'unlocked: default, stat, prestige, story');
ok(!un.includes('dronehunter') && !un.includes('starborn') && !un.includes('friends'), 'locked: chaseWins 2/5, prestige 1/5, page');
eq(C.titleProgress(C.TITLE_BY_ID.dronehunter, ts), [2, 5], 'title progress');
for (const s of C.pageStickers('rivals')) ts.c.stickers[s.id] = 1;
ok(C.unlockedTitles(ts).includes('friends'), 'page title unlocks with the page');

// ---------- تورنمنت ----------
eq(C.isoWeek('2026-12-01').key, '2026-W49', 'ISO week 2026-12-01');
eq(C.isoWeek('2027-01-03').key, '2026-W53', 'ISO week 2027-01-03 belongs to 2026-W53');
eq(C.isoWeek('2021-01-03').key, '2020-W53', 'ISO week 2021-01-03');
eq(C.isoWeek('2024-12-30').key, '2025-W01', 'ISO week 2024-12-30');
eq([C.isoWeek('2026-11-30').start, C.isoWeek('2026-12-06').end], ['2026-11-30', '2026-12-06'], 'Monday..Sunday');
ok(C.isoWeek('2026-11-30').idx === C.isoWeek('2026-12-06').idx && C.isoWeek('2026-12-07').idx === C.isoWeek('2026-12-06').idx + 1, 'week index constant within a week, +1 next week');
ok(['2026-W49', '2026-W53', '2020-W53', '2025-W01', '2027-W10'].every((k) => C.isoWeekFromKey(k) === C.isoWeek(k === '2027-W10' ? '2027-03-08' : k === '2026-W49' ? '2026-12-02' : k === '2026-W53' ? '2026-12-31' : k === '2020-W53' ? '2021-01-01' : '2024-12-31').idx), 'week key → index round trip');
const wk = C.isoWeek('2026-12-01');
eq(C.weekCourse(wk.idx), C.weekCourse(wk.idx), 'weekly course deterministic');
const courses = Array.from({ length: 60 }, (_, i) => C.weekCourse(wk.idx + i));
ok(courses.every((c) => c.level >= TOURNEY.levels[0] && c.level <= TOURNEY.levels[1] + 1 && c.level % 50 !== 0 && ['forward', 'down', 'up'].includes(c.mode)), 'weekly levels in range, never a boss level');
ok(new Set(courses.map((c) => c.salt)).size === 60, 'every week a different course');
const wc = C.weekCourse(wk.idx), opts = { abilities: { grapple: false }, flags: F };
const A1 = generateValidLevel(wc.level, wc.mode, wc.salt, opts), A2 = generateValidLevel(wc.level, wc.mode, wc.salt, opts);
ok(A1.devTime === A2.devTime && A1.seed === A2.seed && A1.platforms.length === A2.platforms.length, `same weekly course for everyone (dev ${A1.devTime.toFixed(1)}s)`);
const dev = A1.devTime;
eq(C.opponents(wk.idx, 2, dev), C.opponents(wk.idx, 2, dev), 'opponents deterministic');
let paceOk = true, monoOk = true;
for (let lg = 0; lg < LEAGUES.length; lg++) {
  const ops = C.opponents(wk.idx, lg, dev);
  if (ops.length !== TOURNEY.opponents || new Set(ops.map((o) => o.name)).size !== ops.length) paceOk = false;
  for (const o of ops) {
    if (o.final < dev * LEAGUES[lg].pace[0] - 1e-6 || o.final > dev * LEAGUES[lg].pace[1] + 1e-6) paceOk = false;
    let prev = Infinity;
    for (let p = o.join; p <= 1.0001; p += 0.05) { const t = C.timeAt(o, Math.min(1, p)); if (t > prev + 1e-9 || t < o.final - 1e-9) monoOk = false; prev = t; }
    if (Math.abs(C.timeAt(o, 1) - o.final) > 1e-9) monoOk = false;
  }
}
ok(paceOk, '20 unique opponents per league with times inside the league pace');
ok(monoOk, 'opponent times only improve during the week and reach their final best');
const avgF = LEAGUES.map((_, lg) => C.opponents(wk.idx, lg, dev).reduce((s, o) => s + o.final, 0) / 20);
ok(avgF.every((v, i) => !i || v < avgF[i - 1]), `higher leagues are faster ${avgF.map((v) => v.toFixed(0)).join(' > ')}`);
const ops = C.opponents(wk.idx, 2, dev);
const fast = C.leagueTable(ops, dev, 1), slow = C.leagueTable(ops, dev * 3, 1), none = C.leagueTable(ops, 0, 1);
ok(fast.rank === 1 && slow.rank === 21 && none.rank === 21 && fast.rows.length === 21, `league ranks fast ${fast.rank} slow ${slow.rank} none ${none.rank}`);
const early = C.leagueTable(ops, 0, 0).rows.filter((r) => !r.me && r.t > 0).length, late = C.leagueTable(ops, 0, 0.9).rows.filter((r) => !r.me && r.t > 0).length;
ok(early < late && late === 20 - ops.filter((o) => o.join > 0.9).length, `opponents join during the week (${early} → ${late})`);
eq(C.weekOutcome(1, 21, 2, true), { league: 3, move: 1, tier: 'gold', count: 2 }, 'winner promoted with 2 gold keys');
eq(C.weekOutcome(5, 21, 0, true), { league: 1, move: 1, tier: 'wood', count: 1 }, 'top 5 promote');
eq(C.weekOutcome(10, 21, 3, true), { league: 3, move: 0, tier: 'silver', count: 1 }, 'mid table stays');
eq(C.weekOutcome(18, 21, 3, true), { league: 2, move: -1, tier: 'silver', count: 1 }, 'bottom 5 demote');
eq(C.weekOutcome(21, 21, 0, true).move, 0, 'bronze cannot demote');
eq(C.weekOutcome(1, 21, 4, true), { league: 4, move: 0, tier: 'gold', count: 2 }, 'legend cannot promote');
eq(C.weekOutcome(1, 21, 2, false).tier, null, 'no official finish → no reward');
// تغییر هفته: نتیجه با زمان‌های پایانی حریف‌ها
const tour = {};
eq(C.rollWeek(tour, wk, 'تو'), null, 'first week: nothing to settle');
ok(tour.week === '2026-W49' && tour.league === 0 && tour.runs === 0, 'fresh tournament state');
ok(C.officialRun(tour, '2026-12-01') && C.officialRun(tour, '2026-12-01') && C.officialRun(tour, '2026-12-01') && !C.officialRun(tour, '2026-12-01'), '3 official runs per day');
eq(C.runsLeft(tour, '2026-12-01'), 0, 'no runs left today');
ok(C.officialRun(tour, '2026-12-02') && C.runsLeft(tour, '2026-12-02') === 2, 'new day: runs reset');
tour.best = dev * 1.2; tour.dev = dev;
const res = C.rollWeek(tour, C.isoWeek('2026-12-08'), 'تو');
ok(res && res.week === '2026-W49' && res.rank === C.leagueTable(C.opponents(wk.idx, 0, dev), dev * 1.2, 1).rank && res.tier, `week settled: ${JSON.stringify(res)}`);
ok(tour.week === '2026-W50' && tour.best === 0 && tour.dev === 0 && tour.league === res.to && res.to === res.from + res.move && tour.hist.length === 1 && tour.pending === res, 'new week state + history');
eq(C.rollWeek(tour, C.isoWeek('2026-12-09'), 'تو'), null, 'same week: no settle');

// ---------- زمان‌های میانی ----------
const sp = {};
ok(C.splitsPut(sp, 'AAA', 40.5, [12.3, 25.01]) && C.splitsGet(sp, 'AAA')[0] === 4050, 'first run stored (centiseconds)');
ok(!C.splitsPut(sp, 'AAA', 41, [12, 26]) && C.splitsGet(sp, 'AAA')[1] === 1230, 'slower run keeps PB splits');
ok(C.splitsPut(sp, 'AAA', 39.9, [12.6, 24.5]), 'faster run replaces PB');
const best = C.splitsGet(sp, 'AAA');
ok(Math.abs(C.splitDelta(best, 0, 12.0) + 0.6) < 1e-9 && Math.abs(C.splitDelta(best, 1, 25.0) - 0.5) < 1e-9 && C.splitDelta(best, 2, 30) === null && C.splitDelta(null, 0, 5) === null, 'split deltas');
eq([C.fmtDelta(-0.6), C.fmtDelta(1.234), C.fmtDelta(12.34)], ['−۰.۶۰', '+۱.۲۳', '+۱۲.۳'], 'delta format');
for (let i = 0; i < C.SPLITS_CAP + 10; i++) C.splitsPut(sp, `K${i}`, 30 + i, []);
ok(Object.keys(sp).length === C.SPLITS_CAP && !sp.AAA && sp[`K${C.SPLITS_CAP + 9}`], 'LRU cap drops the oldest');
C.splitsGet(sp, 'K10');
C.splitsPut(sp, 'NEW', 10, []);
ok(sp.K10 && !sp.K11, 'reading a course keeps it fresh');
ok(JSON.stringify(sp).length < C.SPLITS_CAP * 40, `compact storage (${JSON.stringify(sp).length} bytes)`);

// ---------- ذخیرهٔ خراب یا قدیمی ----------
const bad = { collect: { keys: { wood: -3, gold: 'x' }, seen: 5, stickers: null, dust: 'NaN', tour: 7 } };
const s2 = C.collectState(bad);
ok(s2.keys.wood === 0 && s2.keys.gold === 0 && s2.keys.silver === 0 && Array.isArray(s2.seen) && s2.dust === 0 && typeof s2.tour === 'object', 'defensive read of broken save');

console.log(fails ? `✗ ${fails}/${checks} checks failed` : `✓ all ${checks} collect checks passed`);
process.exit(fails ? 1 : 0);
