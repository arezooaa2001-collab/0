// منطق خالص «گنجینه» (بدون DOM و three تا در Node آزموده شود):
// جای کلید در مسیر، باز کردن صندوقچه، آلبوم و گرد برچسب، لقب‌ها، تورنمنت هفتگی و زمان‌های میانی
import { KEYS, CHESTS, CHEST_IDS, STICKERS, RARITY, COSMETIC_RARITY, TITLES, TOURNEY, LEAGUES, OPPONENT_NAMES, PAGE_REWARD, ALBUM_REWARD } from './collect-data.js';
import { POWERUPS } from './progression-data.js';
import { ALL_COSMETICS } from './progression-logic.js';
import { BOT_PERSONAS } from './chat-data.js';
import { anchorWorld } from './level.js';
import { mulberry32, hashInts, clamp, lerp, shuffle, fa } from './util.js';

export const STICKER_BY_ID = Object.fromEntries(STICKERS.map((s) => [s.id, s]));
export const TITLE_BY_ID = Object.fromEntries(TITLES.map((t) => [t.id, t]));
export const CHEST_POOL = STICKERS.filter((s) => !s.how);
export const pageStickers = (page) => STICKERS.filter((s) => s.page === page);
const int = (v) => (Number.isFinite(+v) && +v > 0 ? Math.floor(+v) : 0);

// ---------- ذخیره: save.data.collect با پیش‌فرض‌ها (هر بار خوانده می‌شود؛ بازنشانی یا وارد کردن کد عوضش می‌کند) ----------
export function collectState(d) {
  const c = d.collect && typeof d.collect === 'object' ? d.collect : (d.collect = {});
  const k = (c.keys = c.keys && typeof c.keys === 'object' ? c.keys : {});
  for (const t of CHEST_IDS) k[t] = int(k[t]);
  if (!Array.isArray(c.seen)) c.seen = [];
  if (!c.stickers || typeof c.stickers !== 'object') c.stickers = {};
  c.dust = int(c.dust);
  if (!Array.isArray(c.pages)) c.pages = [];
  if (!Array.isArray(c.titles)) c.titles = [];
  if (!Array.isArray(c.newStk)) c.newStk = [];
  if (typeof c.title !== 'string') c.title = '';
  if (!c.splits || typeof c.splits !== 'object') c.splits = {};
  if (!c.tour || typeof c.tour !== 'object') c.tour = {};
  c.opened = int(c.opened);
  return c;
}
// پاداش پایهٔ یک مسابقه برای «بالاترین مرحلهٔ باز» بازیکن (همان فرمول هسته، بدون ضریب رتبه)
export const raceBase = (maxLevel) => 10 + 1.25 * clamp(maxLevel | 0, 1, 1000);
const coinRound = (n) => Math.max(5, Math.round(n / 5) * 5);

// ---------- کلید: کجای مسیر و چه رنگی (فقط از L.seed؛ همان مسیر = همان کلید) ----------
const SAFE_KINDS = new Set(['static', 'checkpoint', 'start']);
const NO_KEY_KINDS = new Set(['tutorial', 'custom', 'text', 'trial']);
export function keyEligible(L, kind) {
  if (!L || !L.opts || NO_KEY_KINDS.has(kind)) return false;
  const o = L.opts;
  return !(L.custom || o.custom || o.tutorial || o.sequence);
}
// { x, y, z, tier, where } یا null. where: shortcut (روی پلهٔ میانبر مخفی) · jump (بالای پرش بلند) · zip (کنار طناب)
export function keySpot(L) {
  const rng = mulberry32(hashInts(L.seed >>> 0, 0x6b6579));
  if (rng() >= KEYS.rate) return null;
  const cand = [];
  for (const ch of L.shortcutChains || []) {
    const p = L.platforms[ch.steps[Math.floor(ch.steps.length / 2)]];
    if (p) cand.push({ x: p.x, y: p.top + 1.2, z: p.z, where: 'shortcut', w: 4 });
  }
  // پرش بین دو سکوی ثابت با فاصلهٔ زیاد: کلید بالای وسط پرش، فقط با پرش کامل و خط درست گرفته می‌شود
  let last = null;
  const jumps = [];
  for (const e of L.route) {
    if (e.type === 'jump' && last && e.b) {
      const pa = L.platforms[last.p], pb = L.platforms[e.b.p];
      if (pa && pb && SAFE_KINDS.has(pa.kind) && SAFE_KINDS.has(pb.kind) && !pa.hidden && !pb.hidden && !pa.blink && !pb.blink) {
        const a = anchorWorld(L, last, 0), b = anchorWorld(L, e.b, 0);
        const gap = Math.hypot(b.x - a.x, b.z - a.z), dy = b.y - a.y;
        if (gap > 3.2 && gap < 11 && Math.abs(dy) < 1.2) jumps.push({ x: (a.x + b.x) / 2, y: Math.max(a.y, b.y) + 1.9, z: (a.z + b.z) / 2, where: 'jump', w: 1 + gap / 6 + (e.hard || 0), gap });
      }
    }
    last = e.type === 'ride' ? null : e.b || last;
  }
  jumps.sort((p, q) => q.gap - p.gap);
  cand.push(...jumps.slice(0, 6));
  for (const gr of L.grabs || []) {
    if (gr.type !== 'zip') continue;
    cand.push({ x: lerp(gr.a.x, gr.b.x, 0.6), y: lerp(gr.a.y, gr.b.y, 0.6) - 2, z: lerp(gr.a.z, gr.b.z, 0.6), where: 'zip', w: 0.6 });
  }
  if (!cand.length) return null;
  const total = cand.reduce((s, c) => s + c.w, 0);
  let x = rng() * total, pick = cand[cand.length - 1];
  for (const c of cand) { if ((x -= c.w) < 0) { pick = c; break; } }
  const bonus = pick.where === 'shortcut' ? 0.12 : pick.where === 'jump' ? 0.03 : 0;
  const r = rng();
  const tier = r < 0.07 + bonus ? 'gold' : r < 0.36 + bonus * 1.5 ? 'silver' : 'wood';
  return { x: pick.x, y: pick.y, z: pick.z, tier, where: pick.where };
}
// کلید این مسیر پیدا شد: شمارش روزانه، فهرست مسیرهایی که کلیدشان برداشته شده (LRU) و خود کلید
export function keyAllowed(c, seed, today) {
  if (c.seen.includes(seed >>> 0)) return false;
  return c.day !== today || int(c.dayKeys) < KEYS.perDay;
}
export function takeKey(c, tier, seed, today) {
  if (c.day !== today) { c.day = today; c.dayKeys = 0; }
  c.dayKeys = int(c.dayKeys) + 1;
  c.keys[tier] = int(c.keys[tier]) + 1;
  c.seen = c.seen.filter((s) => s !== seed >>> 0);
  c.seen.push(seed >>> 0);
  if (c.seen.length > KEYS.seenCap) c.seen.splice(0, c.seen.length - KEYS.seenCap);
}
export const keyTotal = (c) => CHEST_IDS.reduce((s, t) => s + int(c.keys[t]), 0);

// ---------- صندوقچه ----------
function weighted(list, wt, rng) {
  const total = list.reduce((s, x) => s + wt(x), 0);
  let r = rng() * total;
  for (const x of list) { if ((r -= wt(x)) < 0) return x; }
  return list[list.length - 1];
}
// برچسب تصادفی از صندوقچه؛ برچسبی که هنوز نداری کمی شانس بیشتری دارد
// (skip = برچسب‌هایی که همین صندوقچه داده؛ یک صندوقچه دو برچسب یکسان نمی‌دهد)
export function pickSticker(tier, owned, rng, rarePlus = false, skip = null) {
  const W = CHESTS[tier].weights;
  let pool = rarePlus ? CHEST_POOL.filter((s) => s.rarity !== 'common') : CHEST_POOL;
  if (skip && skip.size) pool = pool.filter((s) => !skip.has(s.id));
  return weighted(pool, (s) => W[s.rarity] * (owned[s.id] ? 1 : 1.5), rng).id;
}
// اقلام یک صندوقچه: [{ k: 'coins'|'sticker'|'token'|'insight'|'cosmetic'|'dust', n?, id?, rarity }]
// ctx: { maxLevel, owned (آیتم‌های ظاهری)، stickers (برچسب‌های داشته) }
export function rollChest(tier, ctx, rng = Math.random) {
  const C = CHESTS[tier], out = [];
  out.push({ k: 'coins', n: coinRound(raceBase(ctx.maxLevel) * lerp(C.coins[0], C.coins[1], rng())), rarity: 'common' });
  const have = ctx.stickers || {}, taken = new Set();
  const n = C.stickers + (rng() < C.extraSticker ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const id = pickSticker(tier, have, rng, C.rarePlus && i === 0, taken);
    taken.add(id);
    out.push({ k: 'sticker', id, rarity: STICKER_BY_ID[id].rarity });
  }
  if (rng() < C.token) out.push({ k: 'token', id: POWERUPS[Math.floor(rng() * POWERUPS.length)].id, rarity: 'rare' });
  if (rng() < C.insight) out.push({ k: 'insight', n: Math.round(lerp(C.insightN[0], C.insightN[1], rng())), rarity: 'rare' });
  if (C.cosmetic && rng() < C.cosmetic) {
    const owned = ctx.owned || [];
    const pool = ALL_COSMETICS.filter((c) => c.source === 'shop' && !owned.includes(c.id) && (c.rarity === 'کمیاب' || c.rarity === 'حماسی'));
    if (pool.length) { const c = pool[Math.floor(rng() * pool.length)]; out.push({ k: 'cosmetic', id: c.id, rarity: COSMETIC_RARITY[c.rarity] || 'epic' }); }
    else out.push({ k: 'dust', n: 60, rarity: 'epic' });
  }
  if (C.dust[1]) out.push({ k: 'dust', n: Math.round(lerp(C.dust[0], C.dust[1], rng())), rarity: 'common' });
  return out;
}
// برچسب‌ها و گرد را در وضعیت گنجینه می‌گذارد (تکراری ← گرد)؛ سکه و بقیه را بازی با grantReward می‌دهد
export function applyStickers(c, items) {
  const fresh = [];
  for (const it of items) {
    if (it.k === 'sticker') {
      const s = STICKER_BY_ID[it.id];
      if (c.stickers[it.id]) { it.dup = true; it.dust = RARITY[s.rarity].dust; c.dust += it.dust; }
      else { fresh.push(it.id); if (!c.newStk.includes(it.id)) c.newStk.push(it.id); }
      c.stickers[it.id] = int(c.stickers[it.id]) + 1;
    } else if (it.k === 'dust') c.dust += it.n;
  }
  return fresh;
}
// امید ریاضی سکهٔ یک صندوقچه (برای آزمون اقتصاد)
export const chestCoinsEV = (tier, maxLevel) => raceBase(maxLevel) * (CHESTS[tier].coins[0] + CHESTS[tier].coins[1]) / 2;

// ---------- آلبوم ----------
export const ownedCount = (c) => STICKERS.filter((s) => c.stickers[s.id]).length;
export function pageProgress(c, page) {
  const list = pageStickers(page), have = list.filter((s) => c.stickers[s.id]).length;
  return { have, total: list.length, done: have === list.length, claimed: c.pages.includes(page) };
}
export const albumDone = (c) => ownedCount(c) === STICKERS.length;
export const craftCost = (id) => RARITY[STICKER_BY_ID[id].rarity].craft;
// ساختن برچسبی که نداری با گرد؛ true اگر ساخته شد
export function craft(c, id) {
  const s = STICKER_BY_ID[id];
  if (!s || c.stickers[id] || c.dust < craftCost(id)) return false;
  c.dust -= craftCost(id);
  c.stickers[id] = 1;
  if (!c.newStk.includes(id)) c.newStk.push(id);
  return true;
}
// جایزهٔ صفحه (یا کل آلبوم با page = 'album') به شکل reward برای grantReward
export function pageReward(page, maxLevel) {
  const R = page === 'album' ? ALBUM_REWARD : PAGE_REWARD;
  const r = { coins: coinRound(raceBase(maxLevel) * R.coins), insight: R.insight };
  if (R.cosmetic) { r.random = true; r.rarity = 'حماسی'; r.dupCoins = coinRound(raceBase(maxLevel) * 2); }
  return r;
}
// برچسب‌هایی که با این آمار باز می‌شوند (هنوز گرفته‌نشده)
export const stickersForStat = (c, key, value) => STICKERS.filter((s) => s.how && s.how.stat === key && value >= s.how.gte && !c.stickers[s.id]).map((s) => s.id);
// پایان یک مسابقه: محیط و فصل سال
export const stickersForFinish = (c, { theme, season }) => STICKERS.filter((s) => s.how && !c.stickers[s.id] && ((theme && s.how.theme === theme) || (season && s.how.season === season))).map((s) => s.id);
export const stickersForStory = (c, doneChapters) => STICKERS.filter((s) => s.how && s.how.story && doneChapters.includes(s.how.story) && !c.stickers[s.id]).map((s) => s.id);
// فصل سال در تقویم شمسی: فروردین تا خرداد بهار و …؛ بدون Intl تقریب میلادی
export function persianSeason(date = new Date()) {
  let m = 0;
  try { m = +new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { month: 'numeric' }).format(date); } catch (e) { /* بدون تقویم شمسی */ }
  if (!(m >= 1 && m <= 12)) {
    const md = (date.getMonth() + 1) * 100 + date.getDate();
    m = md >= 321 && md < 622 ? 1 : md >= 622 && md < 923 ? 4 : md >= 923 && md < 1222 ? 7 : 10;
  }
  return ['spring', 'summer', 'autumn', 'winter'][Math.floor((m - 1) / 3)];
}

// ---------- لقب‌ها ----------
// st: { stats (stats2), prestige, story (فصل‌های تمام‌شده)، c (وضعیت گنجینه) }
export function titleUnlocked(t, st) {
  const k = t.cond || {};
  if (k.def) return true;
  if (k.stat) return (st.stats[k.stat] || 0) >= k.gte;
  if (k.prestige) return (st.prestige || 0) >= k.prestige;
  if (k.page) return pageProgress(st.c, k.page).done;
  if (k.album) return albumDone(st.c);
  if (k.story) return (st.story || []).includes(k.story);
  return false;
}
export const unlockedTitles = (st) => TITLES.filter((t) => titleUnlocked(t, st)).map((t) => t.id);
// پیشرفت لقب قفل‌شده برای نوار پیشرفت: [فعلی، هدف] یا null
export function titleProgress(t, st) {
  const k = t.cond || {};
  if (k.stat) return [Math.min(k.gte, st.stats[k.stat] || 0), k.gte];
  if (k.prestige) return [Math.min(k.prestige, st.prestige || 0), k.prestige];
  if (k.page) { const p = pageProgress(st.c, k.page); return [p.have, p.total]; }
  if (k.album) return [ownedCount(st.c), STICKERS.length];
  return null;
}

// ---------- تورنمنت هفتگی ----------
const DAY = 864e5;
const pad = (n) => String(n).padStart(2, '0');
const utcKey = (t) => { const d = new Date(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
// هفتهٔ ISO (دوشنبه تا یکشنبه) برای روز محلی YYYY-MM-DD
export function isoWeek(key) {
  const [y, m, d] = key.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // دوشنبه = ۰
  const mon = t - dow * DAY, thu = mon + 3 * DAY;
  const yr = new Date(thu).getUTCFullYear();
  const week = 1 + Math.floor((thu - Date.UTC(yr, 0, 1)) / (7 * DAY));
  return { key: `${yr}-W${pad(week)}`, year: yr, week, idx: Math.round((mon + 3 * DAY) / (7 * DAY)), start: utcKey(mon), end: utcKey(mon + 6 * DAY), dow };
}
// پیشرفت هفته از ۰ (دوشنبه ساعت ۰) تا ۱ (پایان یکشنبه) به وقت محلی
export function weekProgress(now = new Date()) {
  const dow = (now.getDay() + 6) % 7;
  return clamp((dow + (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86400) / 7, 0, 1);
}
export function untilWeekEnd(now = new Date()) {
  const dow = (now.getDay() + 6) % 7;
  const ms = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7 - dow) - now;
  const d = Math.floor(ms / DAY), h = Math.floor((ms % DAY) / 36e5), m = Math.floor((ms % 36e5) / 6e4);
  return d ? `${fa(d)} روز و ${fa(h)} ساعت` : h ? `${fa(h)} ساعت و ${fa(m)} دقیقه` : `${fa(Math.max(1, m))} دقیقه`;
}
// مسیر هفته فقط از شمارهٔ هفته: مرحله، حالت و بذر
export function weekCourse(idx) {
  const T = TOURNEY, rng = mulberry32(hashInts(idx, 0x7a11ee));
  let level = Math.round(lerp(T.levels[0], T.levels[1], Math.pow(rng(), 1.2)));
  if (level % 50 === 0) level++;
  const total = T.modes.reduce((s, m) => s + m[1], 0);
  let x = rng() * total, mode = T.modes[0][0];
  for (const [id, w] of T.modes) { if ((x -= w) < 0) { mode = id; break; } }
  return { level, mode, salt: Math.floor(rng() * 4294967296) >>> 0 };
}
// ۲۰ حریف مجازی یک هفته و یک لیگ؛ final = بهترین زمان آخر هفته، join = از چه زمانی از هفته بازی می‌کند
export function opponents(idx, league, dev) {
  const Lg = LEAGUES[clamp(league | 0, 0, LEAGUES.length - 1)], N = TOURNEY.opponents;
  const rng = mulberry32(hashInts(idx, league | 0, 0x0bb0));
  const rivals = BOT_PERSONAS.map((p) => ({ name: p.name, skill: p.skill }));
  const others = shuffle(OPPONENT_NAMES, rng).slice(0, N - rivals.length).map((name) => ({ name, skill: rng() }));
  return [...rivals, ...others].map((o, i) => {
    // مهارت → ضریب زمان در بازهٔ لیگ (کمی تصادف تا جدول هر هفته فرق کند)
    const u = clamp(1 - o.skill * 0.85 + (rng() - 0.5) * 0.3, 0, 1);
    const f = lerp(Lg.pace[0], Lg.pace[1], Math.pow(u, 1.15));
    return { name: o.name, final: Math.max(8, dev) * f, join: rng() < 0.3 ? 0 : rng() * 0.6, slow: 0.05 + rng() * 0.15, i };
  });
}
// زمانی که حریف تا این لحظهٔ هفته ثبت کرده (۰ = هنوز بازی نکرده)
export function timeAt(o, p) {
  if (p < o.join) return 0;
  const k = clamp((p - o.join) / Math.max(0.05, 1 - o.join), 0, 1);
  return o.final * (1 + o.slow * Math.pow(1 - k, 1.4));
}
// جدول لیگ: [{ name, t, me }] به ترتیب (بدون زمان آخر)، و رتبهٔ من
export function leagueTable(ops, myBest, p, myName = 'تو') {
  const rows = ops.map((o) => ({ name: o.name, t: timeAt(o, p), me: false }));
  rows.push({ name: myName, t: myBest > 0 ? myBest : 0, me: true });
  rows.sort((a, b) => (a.t > 0 ? a.t : 1e9) - (b.t > 0 ? b.t : 1e9) || (a.me ? 1 : 0) - (b.me ? 1 : 0));
  return { rows, rank: rows.findIndex((r) => r.me) + 1 };
}
// نتیجهٔ پایان هفته: صعود/سقوط و کلید جایزه (بدون پایان رسمی = بدون جایزه و بدون تغییر لیگ)
export function weekOutcome(rank, n, league, played) {
  if (!played) return { league, move: 0, tier: null, count: 0 };
  const T = TOURNEY, top = LEAGUES.length - 1;
  const move = rank <= T.promote && league < top ? 1 : rank > n - T.demote && league > 0 ? -1 : 0;
  const tier = CHEST_IDS[Math.min(2, LEAGUES[league].chest + (rank <= 3 ? 1 : 0))];
  return { league: league + move, move, tier, count: rank === 1 ? 2 : 1 };
}
// وضعیت تورنمنت با هفتهٔ تازه: اگر هفته عوض شده، نتیجهٔ هفتهٔ قبل حساب و برگردانده می‌شود
export function rollWeek(tour, wk, name) {
  if (tour.week === wk.key) return null;
  let result = null;
  if (tour.week && tour.best > 0 && tour.dev > 0) {
    const prev = tour.idx || isoWeekFromKey(tour.week);
    const ops = opponents(prev, tour.league | 0, tour.dev);
    const { rank, rows } = leagueTable(ops, tour.best, 1, name);
    const out = weekOutcome(rank, rows.length, tour.league | 0, true);
    result = { week: tour.week, rank, n: rows.length, from: tour.league | 0, to: out.league, move: out.move, tier: out.tier, count: out.count, best: tour.best };
  }
  const hist = Array.isArray(tour.hist) ? tour.hist : [];
  if (result) { hist.unshift({ w: result.week, r: result.rank, l: result.from, m: result.move, t: result.tier }); hist.length = Math.min(hist.length, TOURNEY.histCap); }
  const league = result ? result.to : clamp(tour.league | 0, 0, LEAGUES.length - 1);
  for (const k of Object.keys(tour)) delete tour[k];
  Object.assign(tour, { week: wk.key, idx: wk.idx, league, best: 0, runs: 0, day: '', dev: 0, hist, pending: result });
  return result;
}
// شمارهٔ هفته از کلید «YYYY-Www» (برای حساب کردن هفتهٔ گذشته)
export function isoWeekFromKey(k) {
  const m = /^(\d{4})-W(\d{2})$/.exec(k || '');
  if (!m) return 0;
  // دوشنبهٔ هفتهٔ اول = دوشنبهٔ هفته‌ای که ۴ ژانویه در آن است
  const jan4 = Date.UTC(+m[1], 0, 4), dow = (new Date(jan4).getUTCDay() + 6) % 7;
  const mon = jan4 - dow * DAY + (+m[2] - 1) * 7 * DAY;
  return Math.round((mon + 3 * DAY) / (7 * DAY));
}
// شمارش تلاش‌های رسمی امروز
export function officialRun(tour, today) {
  if (tour.day !== today) { tour.day = today; tour.runs = 0; }
  if ((tour.runs | 0) >= TOURNEY.runsPerDay) return false;
  tour.runs = (tour.runs | 0) + 1;
  return true;
}
export const runsLeft = (tour, today) => (tour.day === today ? Math.max(0, TOURNEY.runsPerDay - (tour.runs | 0)) : TOURNEY.runsPerDay);

// ---------- زمان‌های میانی (بهترین اجرای هر کد مسیر؛ صدم ثانیه، LRU) ----------
// store[code] = [زمان کل، پرچم ۱، پرچم ۲، …]؛ ترتیب کلیدها = ترتیب استفاده (قدیمی‌ترین اول)
export const SPLITS_CAP = 80;
const cs = (t) => Math.round(t * 100);
export function splitsGet(store, code) {
  const v = store[code];
  if (!Array.isArray(v)) return null;
  delete store[code];
  store[code] = v; // تازه‌ترین
  return v;
}
// اجرای کامل: اگر رکورد شخصی تازه بود ذخیره می‌شود و true برمی‌گردد
export function splitsPut(store, code, total, cps, cap = SPLITS_CAP) {
  const old = store[code];
  if (Array.isArray(old) && old[0] > 0 && old[0] <= cs(total)) { splitsGet(store, code); return false; }
  delete store[code];
  store[code] = [cs(total), ...cps.map((t) => (t > 0 ? cs(t) : 0))];
  const ks = Object.keys(store);
  for (let i = 0; i < ks.length - cap; i++) delete store[ks[i]];
  return true;
}
// اختلاف با رکورد شخصی در پرچم i (ثانیه؛ منفی = جلوتر) یا null
export function splitDelta(best, i, t) {
  const b = best && best[i + 1];
  return b > 0 ? t - b / 100 : null;
}
export function fmtDelta(d) {
  const v = Math.abs(d);
  return `${d < 0 ? '−' : '+'}${fa(v >= 10 ? v.toFixed(1) : v.toFixed(2))}`;
}
