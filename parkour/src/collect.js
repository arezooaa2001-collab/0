// «گنجینه»: انگیزهٔ بلندمدت «یک مسابقهٔ دیگر»
// - کلید گنج روی جای سخت یا مخفی حدود یک‌سوم مسیرها (فقط از L.seed؛ آزمایشگاه: keys) → صندوقچهٔ چوبی/نقره‌ای/طلایی
// - آلبوم برچسب با صفحه‌های موضوعی؛ برچسب از صندوقچه و کارهای ویژه، تکراری‌ها ← گرد برای ساختن برچسب‌های جاافتاده
// - لقب‌ها (از آمار، آلبوم، داستان و تولد دوباره) کنار نام بازیکن در نتایج و پلاک شروع مسابقه
// - تورنمنت هفتگی: یک مسیر برای همه در هر هفتهٔ ISO، سه تلاش رسمی در روز، ۲۰ حریف مجازی و لیگ‌ها
// - زمان‌های میانی هر پرچم در برابر بهترین اجرای خودت روی همان کد مسیر
// API: game.collect = { open(tab), state(), addKey(tier, n), giveStickers(ids), tournament(), startTournament(), race() }
//      game.displayTitle() → «🧱 سلطان دیواردوی» یا ''
// رویدادهای تازه: 'keyFound' ({tier, where}) · 'chestOpened' ({tier, items}) · 'stickers' (ids) · 'titles' (ids) · 'tournamentWeek' (result)
import * as L0 from './collect-logic.js';
import { KeyPickup } from './collect-key.js';
import { CollectUI, weekResultText } from './collect-ui.js';
import { CHESTS, STICKERS, TITLES, TOURNEY, LEAGUES } from './collect-data.js';
import { STORY_CHAPTERS } from './story-data.js';
import { BOSS } from './story-levels.js';
import { dayKey, DAILY_FLAGS, courseCode, dailyReplayCoins, grantReward } from './progression-logic.js';
import { generateValidLevel } from './solver.js';
import { fa, formatTime, escapeHtml } from './util.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const TOUR_LABEL = '🏆 تورنمنت هفتگی';
// آمارهایی که لقبی به آن‌ها بسته است (بقیهٔ آمارها، مثل هر سکهٔ برداشته‌شده، لقب‌ها را دوباره نمی‌سنجند)
const TITLE_STATS = new Set(TITLES.filter((t) => t.cond.stat).map((t) => t.cond.stat));

export function install(game) {
  const c = new Collect(game);
  game.collect = {
    open: (tab) => c.ui.open(tab),
    state: () => c.c,
    addKey: (tier, n = 1) => c.addKey(tier, n),
    giveStickers: (ids) => c.giveStickers(ids),
    tournament: () => c.tourInfo(),
    startTournament: () => c.startTournament(),
    race: () => c.race,
  };
  game.displayTitle = () => c.displayTitle();
}

class Collect {
  constructor(g) {
    this.g = g;
    this.key = null; // کلید سه‌بعدی همین مسابقه
    this.race = null; // { spot, got }
    this.split = null; // { code, best, cur[] }
    this.tourRun = null; // { official, n, week }
    this.ui = new CollectUI(this);
    this.buildHud();
    g.save.onStat((k, v) => this.onStat(k, v));
    g.on('levelLoaded', () => this.dropKey());
    g.on('prepare', (L, extra) => this.onPrepare(L, extra));
    g.on('raceStart', () => this.onRaceStart());
    g.on('frame', (dt, realDt, st) => this.onFrame(dt, st));
    g.on('checkpoint', (p) => this.onCheckpoint(p));
    g.on('finishing', (ctx) => this.onFinishing(ctx));
    g.on('finish', (ctx) => this.onFinish(ctx));
    g.on('results', (ctx, res) => this.onResults(ctx, res));
    g.on('menu', () => this.onMenu());
    g.on('leave', () => this.onLeave());
  }
  get c() { return L0.collectState(this.g.save.data); }
  get save() { return this.g.save; }
  toast(text, kind = '') { this.g.ui.toast(text, kind); }
  sound(name) { const a = this.g.audio; if (a && a[name]) a[name](); }
  grant(reward) { return this.g.progression ? this.g.progression.grantReward(reward) : grantReward(this.g, reward); }
  maxLevel() { return this.save.data.maxLevel || 1; }

  // ---------- HUD: چیپ کلید، زمان میانی و پلاک نام و لقب ----------
  buildHud() {
    // زیر ستون نوارهای HUD؛ روی گوشی افقی کنار هم (تا به دکمه‌های لمسی پایین نرسند)
    const bars = document.querySelector('#hud .hud-bars') || $('hud');
    const row = el('div', 'collect-hudrow');
    this.chip = el('span', 'pu-chip collect-chip');
    this.chip.hidden = true;
    this.splitEl = el('div', 'collect-split');
    this.splitEl.hidden = true;
    row.append(this.chip, this.splitEl);
    bars.appendChild(row);
    this.plate = el('div', 'collect-plate');
    this.plate.hidden = true;
    $('hud').appendChild(this.plate);
  }
  updateChip() {
    const r = this.race, ch = this.chip;
    ch.hidden = !r || !r.spot;
    if (ch.hidden) return;
    ch.classList.toggle('got', r.got);
    ch.innerHTML = r.got ? `🗝️ ${CHESTS[r.spot.tier].key} ✓` : '🗝️ کلید پنهان';
  }
  showSplit(i, t, d) {
    const e = this.splitEl;
    e.innerHTML = `<span>🚩${fa(i + 1)}</span><b dir="ltr">${formatTime(t)}</b>${d === null ? '' : `<i class="${d <= 0 ? 'neg' : 'pos'}" dir="ltr">${L0.fmtDelta(d)}</i>`}`;
    e.hidden = false;
    e.classList.remove('pop');
    void e.offsetWidth;
    e.classList.add('pop');
    clearTimeout(this._splitT);
    this._splitT = setTimeout(() => (e.hidden = true), 3600);
  }
  hideHud() {
    clearTimeout(this._splitT);
    this.platePending = false;
    this.splitEl.hidden = true;
    this.plate.hidden = true;
    this.chip.hidden = true;
  }

  // ---------- لقب ----------
  titleState() {
    const d = this.save.data, story = (d.story && Array.isArray(d.story.rewarded)) ? d.story.rewarded : [];
    return { stats: d.stats2 || {}, prestige: d.prestige | 0, story, c: this.c };
  }
  displayTitle() {
    const c = this.c, t = L0.TITLE_BY_ID[c.title];
    return t && L0.titleUnlocked(t, this.titleState()) ? `${t.icon} ${t.name}` : '';
  }
  setTitle(id) {
    const c = this.c;
    c.title = id && L0.TITLE_BY_ID[id] && L0.titleUnlocked(L0.TITLE_BY_ID[id], this.titleState()) ? id : '';
    this.save.save();
  }
  // لقب‌های تازه‌باز: یک پیام جمعی؛ quiet = اولین اجرا (پیام را منو می‌دهد)
  checkTitles(quiet = false) {
    const c = this.c, now = L0.unlockedTitles(this.titleState());
    const fresh = now.filter((id) => !c.titles.includes(id));
    if (!fresh.length) return 0;
    c.titles.push(...fresh);
    c.titleNew = true;
    this.save.save();
    if (!quiet) {
      const t = L0.TITLE_BY_ID[fresh[0]];
      this.toast(fresh.length === 1 ? `🏅 لقب تازه: «${t.icon} ${t.name}» — در «🎁 گنجینه» انتخابش کن` : `🏅 ${fa(fresh.length)} لقب تازه باز شد!`, 'gold');
      this.sound('achievement');
    }
    this.g.emit('titles', fresh);
    this.badge();
    return fresh.length;
  }

  // ---------- برچسب ----------
  giveStickers(ids, quiet = false) {
    const c = this.c, fresh = ids.filter((id) => L0.STICKER_BY_ID[id] && !c.stickers[id]);
    if (!fresh.length) return 0;
    for (const id of fresh) { c.stickers[id] = 1; if (!c.newStk.includes(id)) c.newStk.push(id); }
    this.save.save();
    this.save.stat('stickers', L0.ownedCount(c), true);
    if (!quiet) {
      const s = L0.STICKER_BY_ID[fresh[0]];
      this.toast(fresh.length === 1 ? `📒 برچسب تازه: ${s.icon || '✨'} ${s.name}` : `📒 ${fa(fresh.length)} برچسب تازه به آلبوم اضافه شد!`, 'gold');
    }
    this.g.emit('stickers', fresh);
    this.checkTitles(quiet);
    this.badge();
    return fresh.length;
  }
  onStat(key, value) {
    if (key === 'stickers') return;
    const ids = L0.stickersForStat(this.c, key, value);
    if (ids.length) this.giveStickers(ids);
    else if (TITLE_STATS.has(key) && this.c.titles.length) this.checkTitles();
  }
  storyDone() {
    const st = this.save.data.story, done = st && Array.isArray(st.done) ? st.done : [];
    return STORY_CHAPTERS.filter((ch) => done.includes(`${ch.id}:${BOSS}`)).map((ch) => ch.id);
  }
  // اولین اجرا با این نسخه: برچسب‌ها و لقب‌های پیشرفت قبلی، با یک پیام
  retro() {
    const c = this.c;
    if (c.init) return;
    c.init = 1;
    const st = this.save.data.stats2 || {};
    const ids = [...new Set([...STICKERS.filter((s) => s.how && s.how.stat && (st[s.how.stat] || 0) >= s.how.gte).map((s) => s.id), ...L0.stickersForStory(c, this.storyDone())])];
    const before = c.titles.length;
    const n = this.giveStickers(ids, true);
    this.checkTitles(true);
    const t = c.titles.length - before;
    c.titleNew = t > 1; // فقط لقب پیش‌فرض نباشد
    this.save.save();
    if (n || t > 1) setTimeout(() => this.toast(`🎁 با پیشرفت قبلی‌ات ${fa(n)} برچسب و ${fa(t)} لقب در «🎁 گنجینه» منتظرت است!`, 'gold'), 1400);
  }

  // ---------- کلید در مسابقه ----------
  dropKey() {
    if (this.key) { this.key.dispose(); this.key = null; }
  }
  onPrepare(L, extra) {
    const g = this.g, c = this.c;
    this.dropKey();
    this.race = null;
    if (g.save.lab('keys') && L0.keyEligible(L, g.kind)) {
      const spot = L0.keySpot(L);
      if (spot && L0.keyAllowed(c, L.seed, dayKey())) {
        this.race = { spot, got: false, seed: L.seed >>> 0 };
        this.key = new KeyPickup(g, spot);
      }
    }
    this.updateChip();
    // زمان‌های میانی
    const code = this.splitCode(L, g.kind);
    this.split = code ? { code, best: (L0.splitsGet(c.splits, code) || []).slice(), cur: [] } : null;
    // تورنمنت
    this.tourRun = extra && extra.kind === 'tournament' ? { official: false, n: 0, week: extra.week } : null;
    if (this.tourRun) {
      const t = c.tour;
      if (t.week === extra.week && !(t.dev > 0)) { t.dev = L.devTime || 0; t.devMode = L.mode; }
    }
    // پلاک نام و لقب در شمارش معکوس (در پرواز معرفی دکمهٔ «رد کردن» پایین صفحه است)
    this.plate.hidden = true;
    this.platePending = true;
  }
  // کد مسیر برای زمان‌های میانی؛ فقط مسیرهای تکرارشدنی (بذر ثابت: روزانه، تورنمنت، کد مسیر، روح و «دوباره همین مسیر»).
  // مسیر تصادفی (مسابقهٔ عادی، رتبه‌ای و …) هیچ‌وقت تکرار نمی‌شود، پس جای رکوردهای دیگر را نمی‌گیرد
  splitCode(L, kind) {
    const R = this.g.records, ex = this.g.levelExtra;
    if (kind === 'trial' || !R || !R.codeOf) return null;
    if (!ex || (ex.salt === undefined && !ex.fixedL && !ex.makeL)) return null;
    return R.codeOf(L, kind) || (kind === 'tournament' ? R.codeOf(L, 'code') : null);
  }
  showPlate() {
    const t = this.displayTitle(), p = this.plate;
    this.platePending = false;
    if (!t || this.g.tutorial) { p.hidden = true; return; }
    const name = this.g.displayName ? this.g.displayName() : this.save.s.playerName || 'تو';
    p.innerHTML = `<b>${escapeHtml(name)}</b><small>${escapeHtml(t)}</small>`;
    p.hidden = false;
  }
  onRaceStart() {
    const g = this.g;
    this.platePending = false;
    g.after(1.4, () => (this.plate.hidden = true));
    const tr = this.tourRun;
    if (!tr || g.kind !== 'tournament') return;
    const t = this.c.tour;
    if (t.week !== tr.week) return;
    tr.official = L0.officialRun(t, dayKey());
    tr.n = t.runs | 0;
    this.save.save();
    this.toast(tr.official ? `🏆 تلاش رسمی ${fa(tr.n)} از ${fa(TOURNEY.runsPerDay)} — برو!` : '🏋️ تمرین: تلاش‌های رسمی امروز تمام شده', tr.official ? 'gold' : '');
  }
  onFrame(dt, st) {
    const k = this.key, g = this.g;
    if (this.platePending && st === 'countdown') this.showPlate();
    if (!k) return;
    k.update(dt);
    if (st === 'play' && !g.finished && !g.respawning && k.touches(g.player.pos)) this.pickKey();
  }
  pickKey() {
    const g = this.g, c = this.c, r = this.race, tier = r.spot.tier, C = CHESTS[tier];
    const p = this.key.root.position, at = { x: p.x, y: p.y, z: p.z };
    L0.takeKey(c, tier, r.seed, dayKey());
    r.got = true;
    this.dropKey();
    this.save.stat('keysFound', 1);
    if (tier === 'gold') this.save.stat('keysGold', 1);
    this.save.save();
    // جشن کوچک: جرقه، حلقه، زنگ کلید و لرزش
    const col = C.color, rgb = [parseInt(col.slice(1, 3), 16) / 255, parseInt(col.slice(3, 5), 16) / 255, parseInt(col.slice(5, 7), 16) / 255];
    g.particles.burst(at, rgb, 60, 7);
    g.particles.ring(at, rgb, 36, 6);
    g.particles.sparkle(at, [1, 1, 1], 18);
    const A = g.audio;
    if (A.tone) [1568, 1975.5, 2349.3, 3136].forEach((f, i) => A.tone(f, 0.4, 't', 0.12, 0, i * 0.07));
    this.sound('achievement');
    if (g.a11y && g.a11y.haptics) g.a11y.haptics.play('checkpoint');
    else g.haptic([20, 40, 20, 40, 50]);
    this.toast(`🗝️ ${C.key} پیدا شد! ${C.name} در «🎁 گنجینه» منتظرت است.`, 'gold');
    this.updateChip();
    this.badge();
    g.emit('keyFound', { tier, where: r.spot.where });
  }
  addKey(tier, n = 1) {
    if (!CHESTS[tier]) return;
    const c = this.c;
    c.keys[tier] += n;
    this.save.save();
    this.badge();
  }

  // ---------- زمان‌های میانی ----------
  onCheckpoint(p) {
    const sp = this.split, g = this.g;
    if (!sp || g.state !== 'play') return;
    const i = g.L.checkpoints.indexOf(p.id);
    if (i < 0) return;
    const t = g.raceTime;
    sp.cur[i] = t;
    this.showSplit(i, t, L0.splitDelta(sp.best, i, t));
  }
  splitLines(ctx) {
    const sp = this.split, g = this.g;
    if (!sp || ctx.lose) return;
    const n = g.L.checkpoints.length;
    const tag = (d) => (d === null ? '' : ` <i class="${d <= 0 ? 'collect-neg' : 'collect-pos'}" dir="ltr">${L0.fmtDelta(d)}</i>`);
    const parts = [];
    for (let i = 0; i < n; i++) if (sp.cur[i] > 0) parts.push(`🚩${fa(i + 1)} <span dir="ltr">${formatTime(sp.cur[i])}</span>${tag(L0.splitDelta(sp.best, i, sp.cur[i]))}`);
    const had = sp.best[0] > 0;
    if (!parts.length && !had) { this.savePB(ctx, n); return; } // نه پرچمی، نه رکوردی برای مقایسه
    parts.push(`🏁 <span dir="ltr">${formatTime(ctx.time)}</span>${tag(had ? ctx.time - sp.best[0] / 100 : null)}`);
    ctx.lines.push(`⏱️ زمان‌های میانی: ${parts.join(' · ')}`);
    if (this.savePB(ctx, n) && had) {
      ctx.lines.push('⏱️ رکورد شخصی تازه روی همین مسیر! زمان‌های میانی‌اش ذخیره شد.');
      this.save.stat('splitRecords', 1);
    }
  }
  // فقط اجرای کامل (بدون رد کردن بخش) رکورد زمان‌های میانی می‌شود؛ true = رکورد شخصی تازه
  savePB(ctx, n) {
    const sp = this.split, g = this.g;
    const full = !g.extras.skipped && sp.cur.filter((t) => t > 0).length === n;
    const pb = full && L0.splitsPut(this.c.splits, sp.code, ctx.time, Array.from({ length: n }, (_, i) => sp.cur[i] || 0));
    this.save.save();
    return pb;
  }

  // ---------- پایان مسابقه ----------
  onFinishing(ctx) {
    const r = this.race;
    this.plate.hidden = true;
    if (ctx.kind === 'tournament') this.tourFinishing(ctx);
    this.splitLines(ctx);
    if (r && r.got) ctx.lines.push(`🗝️ ${CHESTS[r.spot.tier].key} این مسیر را برداشتی! ${CHESTS[r.spot.tier].name} در «🎁 گنجینه» باز می‌شود.`);
    else if (r) ctx.lines.push(`🗝️ یک ${CHESTS[r.spot.tier].key} جایی در این مسیر پنهان بود… دفعهٔ بعد چشمت را باز کن!`);
    if (this.key) this.dropKey();
  }
  onFinish(ctx) {
    if (ctx.lose) return;
    const c = this.c, theme = ctx.L && ctx.L.theme ? ctx.L.theme.id : '';
    const ids = [...L0.stickersForFinish(c, { theme, season: L0.persianSeason(new Date()) }), ...(ctx.kind === 'story' ? L0.stickersForStory(c, this.storyDone()) : [])];
    if (ids.length) this.giveStickers(ids);
    else this.checkTitles();
  }
  onResults(ctx, res) {
    const g = this.g, c = this.c;
    // لقب کنار نام خودت در جدول نتایج
    const t = this.displayTitle(), me = document.querySelector('#resPodium .pod.me .nm');
    if (t && me) me.appendChild(el('small', 'collect-ttl', escapeHtml(t)));
    if (ctx.kind === 'tournament') g.ui.resultButton('📊 جدول لیگ', () => { g.toMenu(); this.ui.open('tour'); });
    if (g.save.lab('keys') && L0.keyTotal(c) > 0) g.ui.resultButton(`🎁 گنجینه (${fa(L0.keyTotal(c))} 🗝️)`, () => { g.toMenu(); this.ui.open('chests'); });
  }
  onMenu() {
    this.hideHud();
    this.dropKey();
    this.race = null;
    this.retro();
    this.tourInfo();
    this.checkTitles();
    this.badge();
  }
  onLeave() {
    this.hideHud();
    if (this.stashMods) { this.g.extras.pendingMods = this.stashMods; this.stashMods = null; }
  }

  // ---------- تورنمنت هفتگی ----------
  playerName() { return this.g.displayName ? this.g.displayName() : this.save.s.playerName || 'تو'; }
  // وضعیت این هفته؛ اگر هفته عوض شده، نتیجهٔ هفتهٔ قبل حساب و جایزه‌اش داده می‌شود
  tourInfo() {
    const c = this.c, t = c.tour, today = dayKey(), wk = L0.isoWeek(today);
    const res = L0.rollWeek(t, wk, this.playerName());
    if (res) this.settleWeek(res);
    const course = L0.weekCourse(wk.idx), unlocked = this.save.modeUnlocked(course.mode) || course.mode === 'forward';
    const mode = unlocked ? course.mode : 'forward';
    if (t.devMode && t.devMode !== mode) { t.dev = 0; t.devMode = ''; }
    const lg = LEAGUES[t.league | 0] || LEAGUES[0];
    return {
      week: wk, level: course.level, mode, salt: course.salt, officialMode: course.mode, fallback: !unlocked,
      code: courseCode(course.level, mode, course.salt), league: t.league | 0, leagueDef: lg, best: t.best || 0, dev: t.dev || 0,
      runsLeft: L0.runsLeft(t, today), locked: this.maxLevel() < TOURNEY.unlockLevel && !this.save.infinite, pending: t.pending || null, hist: t.hist || [],
    };
  }
  settleWeek(res) {
    const c = this.c;
    if (res.tier) c.keys[res.tier] += res.count;
    if (res.rank === 1) this.save.stat('tourWins', 1);
    this.save.stat('tourLeague', res.to, true);
    this.save.save();
    this.toast(weekResultText(res, `🏆 تورنمنت هفتهٔ قبل: نفر ${fa(res.rank)} از ${fa(res.n)}`), 'gold');
    this.g.emit('tournamentWeek', res);
    this.badge();
  }
  tourExtra(info) {
    return { kind: 'tournament', week: info.week.key, salt: info.salt, mode: info.mode, noProgress: true, next: null, abilities: { grapple: false }, flags: { ...DAILY_FLAGS }, modeLabel: TOUR_LABEL, hudLabel: TOUR_LABEL };
  }
  // زمان سازندهٔ مسیر هفته (یک بار در هفته حساب و ذخیره می‌شود)؛ پایهٔ زمان حریف‌ها
  tourDev(info) {
    const t = this.c.tour;
    if (t.dev > 0) return t.dev;
    const L = generateValidLevel(info.level, info.mode, info.salt, this.g.levelOpts(this.tourExtra(info)));
    t.dev = L.devTime || 60;
    t.devMode = info.mode;
    this.save.save();
    return t.dev;
  }
  tourTable(info, dev = this.tourDev(info)) {
    const ops = L0.opponents(info.week.idx, info.league, dev);
    return L0.leagueTable(ops, info.best, L0.weekProgress(new Date()), this.playerName());
  }
  startTournament() {
    const g = this.g, info = this.tourInfo(), ex = g.extras;
    if (info.locked) { this.toast(`🔒 تورنمنت بعد از رد کردن مرحلهٔ ${fa(TOURNEY.unlockLevel)} باز می‌شود.`); return false; }
    // اصلاح‌گرهای خریده‌شده برای مسابقهٔ عادی بعدی کنار گذاشته می‌شوند (در 'leave' برمی‌گردند)
    if (ex.pendingMods && ex.pendingMods.length) { this.stashMods = ex.pendingMods; ex.pendingMods = []; }
    g.startLevel(info.level, this.tourExtra(info));
    if (info.fallback) this.toast('حالت مسیر این هفته هنوز برایت باز نیست؛ همین مرحله را رو به جلو می‌روی.');
    return true;
  }
  tourFinishing(ctx) {
    const save = this.save, c = this.c, t = c.tour, tr = this.tourRun;
    ctx.modeLabel = TOUR_LABEL;
    ctx.noNext = true;
    // پاداش به اندازهٔ مرحلهٔ خود بازیکن (مثل تکرار چالش روزانه) تا مسیر سخت هفته مزرعهٔ سکه نشود
    ctx.flatReward = dailyReplayCoins(ctx.level, save.modeMaxLevel(ctx.mode), ctx.rank, save.data.prestige || 0);
    if (!tr || ctx.lose) return;
    if (!tr.official || t.week !== tr.week) { ctx.lines.push('🏋️ اجرای تمرینی بود؛ فردا سه تلاش رسمی تازه داری.'); return; }
    const newBest = !(t.best > 0) || ctx.time < t.best;
    if (newBest) t.best = +ctx.time.toFixed(2);
    save.save();
    ctx.title = newBest ? '🏆 رکورد تازهٔ تورنمنت!' : ctx.title;
    ctx.lines.push(`🏆 تلاش رسمی ${fa(tr.n)} از ${fa(TOURNEY.runsPerDay)} · بهترین زمان هفته: <span dir="ltr">${formatTime(t.best)}</span>${newBest ? ' — رکورد تازه! 🎉' : ''}`);
    const info = this.tourInfo();
    if (t.dev > 0) {
      const { rank, rows } = this.tourTable(info, t.dev), n = rows.length;
      const parts = [`📊 رتبهٔ فعلی تو در ${info.leagueDef.name}: ${fa(rank)} از ${fa(n)}`];
      if (rank <= TOURNEY.promote && info.league < LEAGUES.length - 1) parts.push('منطقهٔ صعود ⬆️');
      else if (rank > n - TOURNEY.demote && info.league > 0) parts.push('منطقهٔ سقوط ⬇️');
      ctx.lines.push(parts.join(' · '));
    }
  }

  // ---------- صندوقچه، آلبوم و نشان منو ----------
  // صندوقچه را باز می‌کند (جایزه همین حالا داده و ذخیره می‌شود؛ پویانمایی فقط نمایش است)
  openChest(tier) {
    const c = this.c, d = this.save.data;
    if (!CHESTS[tier] || !(c.keys[tier] > 0) || !this.save.lab('keys')) return null;
    c.keys[tier]--;
    const items = L0.rollChest(tier, { maxLevel: this.maxLevel(), owned: (d.owned && d.owned.cosmetics) || [], stickers: c.stickers });
    const fresh = L0.applyStickers(c, items);
    for (const it of items) {
      if (it.k === 'coins') it.text = this.grant({ coins: it.n });
      else if (it.k === 'insight') it.text = this.grant({ insight: it.n });
      else if (it.k === 'token') it.text = this.grant({ powerup: it.id });
      else if (it.k === 'cosmetic') { it.text = this.grant({ cosmetic: it.id, dupCoins: 100 }); if (this.g.cosmetics && this.g.cosmetics.refresh) this.g.cosmetics.refresh(); }
    }
    c.opened++;
    this.save.save();
    this.save.stat('chestsOpened', 1);
    if (fresh.length) { this.save.stat('stickers', L0.ownedCount(c), true); this.g.emit('stickers', fresh); }
    this.checkTitles(true);
    this.g.emit('chestOpened', { tier, items });
    this.badge();
    return items;
  }
  craft(id) {
    const c = this.c;
    if (!L0.craft(c, id)) return false;
    this.save.save();
    this.save.stat('stickers', L0.ownedCount(c), true);
    this.g.emit('stickers', [id]);
    this.checkTitles();
    this.badge();
    return true;
  }
  // جایزهٔ صفحهٔ کامل (یا کل آلبوم با 'album')
  claimPage(page) {
    const c = this.c;
    const ok = page === 'album' ? L0.albumDone(c) : L0.pageProgress(c, page).done;
    if (!ok || c.pages.includes(page)) return '';
    c.pages.push(page);
    const text = this.grant(L0.pageReward(page, this.maxLevel()));
    if (this.g.cosmetics && this.g.cosmetics.refresh) this.g.cosmetics.refresh();
    this.save.save();
    this.checkTitles();
    this.badge();
    return text;
  }
  claimable() {
    const c = this.c;
    const pages = ['album', ...new Set(STICKERS.map((s) => s.page))].filter((p) => !c.pages.includes(p) && (p === 'album' ? L0.albumDone(c) : L0.pageProgress(c, p).done));
    return { keys: this.save.lab('keys') ? L0.keyTotal(c) : 0, pages, stickers: c.newStk.length, titles: !!c.titleNew, tour: !!c.tour.pending };
  }
  // نقطهٔ قرمز دکمهٔ منو؛ redraw=false فقط نقطه (بدون ساختن دوبارهٔ صفحهٔ باز)
  badge(redraw = true) {
    const b = $('btnTreasure');
    if (!b) return;
    const k = this.claimable();
    b.classList.toggle('collect-has', !!(k.keys || k.pages.length || k.stickers || k.titles || k.tour));
    if (redraw) this.ui.render();
  }
}
