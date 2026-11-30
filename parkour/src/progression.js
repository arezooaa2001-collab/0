// روزانه و دستاوردها: چالش روزانهٔ یکسان برای همه، زنجیرهٔ ورود ۷ روزه، ۳ مأموریت روزانه، گردونهٔ شانس رایگان،
// دستاوردها با نشان و جایزه، و ژتون‌های قدرتی که وسط مسابقه از چیپ HUD استفاده می‌شوند.
// API: game.progression = { dailyInfo(), startDaily(), open(tab), grantReward(reward) }
// رویدادهای تازه: 'achievement' (def) و 'dailyResult' ({date, code, level, mode, mutator, time, best, rank, first})
import { ACHIEVEMENTS, ACH_CATEGORIES, DAILY_CHALLENGE, LOGIN_REWARDS, WHEEL_SLICES, MODIFIERS, POWERUPS } from './progression-data.js';
import * as P from './progression-logic.js';
import { MODES } from './config.js';
import { copyText, shareText } from './codes.js';
import { fa, faNum, formatTime, TAU } from './util.js';

export { grantReward } from './progression-logic.js';

const $ = (id) => document.getElementById(id);
const TABS = [['challenge', 'چالش روزانه'], ['missions', 'مأموریت‌ها'], ['wheel', 'گردونه'], ['login', 'ورود روزانه'], ['ach', 'دستاوردها']];
const ACH_BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
const WHEEL_TOTAL = WHEEL_SLICES.reduce((s, x) => s + x.weight, 0);
const modeOf = (id) => MODES.find((m) => m.id === id) || MODES[0];
const tokenTotal = (d) => Object.values(d.tokens || {}).reduce((s, n) => s + (n > 0 ? n : 0), 0);

export function install(game) {
  const p = new Progression(game);
  game.progression = {
    dailyInfo: () => p.dailyInfo(),
    startDaily: () => p.startDaily(),
    open: (tab) => p.open(tab),
    grantReward: (reward) => p.grant(reward),
  };
}

class Progression {
  constructor(game) {
    this.g = game;
    this.tab = 'challenge';
    this.achFilter = 'all';
    this.day = ''; // روزی که مأموریت‌هایش الان شمرده می‌شود (در اولین منو تعیین می‌شود؛ تا آن موقع همهٔ ماژول‌ها نصب شده‌اند)
    this.granting = false; // سکهٔ جایزه‌ها در مأموریت «سکه به دست بیاور» حساب نشود
    this.achQueue = [];
    this.wheelAngle = 0;
    this.spinning = false;
    const d = this.data;
    // دستاوردهای پیشرفت قبلی، بی‌صدا؛ در اولین منو یک پیام جمعی
    P.seedLegacyStats(d);
    this.retro = P.unlockAchievements(d.achievements, d.stats2).length;
    game.save.onStat((k, v, n) => this.onStat(k, n));
    game.on('menu', () => this.onMenu());
    game.on('prepare', (L, extra) => this.onPrepare(extra));
    game.on('raceStart', () => this.showChip());
    game.on('finishing', (ctx) => this.onFinishing(ctx));
    game.on('results', (ctx, res) => this.onResults(ctx, res));
    game.on('leave', () => this.onLeave());
    // دکمهٔ «بازگشت» اندروید اول پنجره‌های این ماژول را می‌بندد
    const back = game.onBack.bind(game);
    game.onBack = () => {
      if (this.isOpen('progLogin')) { this.closeLogin(); return true; }
      if (this.isOpen('progTokPick')) { this.closePicker(); return true; }
      return back();
    };
    this.buildUI();
    this.resumeWheel();
  }
  get save() { return this.g.save; }
  // save.data با بازنشانی یا وارد کردن کد عوض می‌شود؛ پس هر بار با پیش‌فرض‌ها خوانده می‌شود
  get data() {
    const d = this.g.save.data;
    const dl = (d.daily = d.daily || {});
    if (!Array.isArray(dl.missions)) dl.missions = [];
    if (!dl.seed) dl.seed = (Math.random() * 4294967295) >>> 0 || 1;
    d.achievements = d.achievements || {};
    d.tokens = d.tokens || {};
    d.stats2 = d.stats2 || {};
    return d;
  }
  get daily() { return this.data.daily; }
  isOpen(id) { const el = $(id); return !!el && !el.hidden; }
  sound(name) { const a = this.g.audio; if (a && a[name]) a[name](); }
  toast(text, kind = '') { this.g.ui.toast(text, kind); }
  // سکهٔ مأموریت و چالش روزانه به نسبت مرحلهٔ بازیکن (REWARD_SCALE)
  scaled(reward) { return P.scaleReward(reward, this.data.maxLevel); }
  grant(reward) {
    this.granting = true;
    try { return P.grantReward(this.g, reward); } finally { this.granting = false; }
  }

  // ---------- روز تازه ----------
  refreshDay() {
    const key = P.dayKey(), dl = this.daily;
    P.rollDay(dl, key, () => P.pickMissions(key, dl.seed, (m) => this.missionOk(m, key)));
    this.day = key;
    if (P.advanceLogin(dl, key)) {
      this.loginShown = false;
      this.save.stat('loginStreak', dl.streak, true);
    }
    this.save.save();
    return key;
  }
  missionOk(m, key) {
    const d = this.data;
    if (m.minLevel && d.maxLevel < m.minLevel) return false;
    if (m.requires) return this.has(m.requires, key);
    // آمارهایی که هسته نمی‌سازد فقط وقتی انتخاب می‌شوند که ماژولشان دست‌کم یک بار ثبتشان کرده باشد
    return P.CORE_STATS.has(m.stat) || m.stat in d.stats2;
  }
  has(feature, key) {
    const g = this.g, s = g.save, d = s.data;
    switch (feature) {
      case 'boss': return s.lab('boss');
      case 'grapple': return !!d.owned.grapple;
      case 'focus': return !!d.owned.focus;
      case 'tricks': case 'flow': return s.lab(feature);
      case 'mutator': return !!P.dailyChallenge(key).mutator; // چالش امروز خودش قانون ویژه دارد
      case 'editor': return !!$('btnMyLevels');
      case 'photo': return !!$('pPhoto');
      default: return !!(g.modes && typeof g.modes.isUnlocked === 'function' && g.modes.isUnlocked(feature));
    }
  }

  // ---------- آمار: دستاوردها و مأموریت‌ها ----------
  onStat(key, delta) {
    const d = this.data;
    const got = P.unlockAchievements(d.achievements, d.stats2, key);
    if (got.length) {
      this.achQueue.push(...got);
      clearTimeout(this._achT);
      this._achT = setTimeout(() => this.flushAch(), 80); // چند دستاورد هم‌زمان = یک پیام
      for (const a of got) this.g.emit('achievement', a);
    }
    if (this.granting || !this.day || this.daily.date !== this.day) return;
    const done = P.addMissionProgress(this.daily, key, delta);
    for (const m of done) {
      this.toast(`🎯 مأموریت انجام شد: ${P.missionText(m)}`, 'good');
      this.save.stat('missionsDone', 1);
    }
    if (done.length) { this.sound('levelUp'); this.badge(); }
  }
  flushAch() {
    const q = this.achQueue.splice(0);
    if (!q.length) return;
    this.toast(q.length === 1 ? `🏆 دستاورد تازه: ${q[0].icon} ${q[0].name}` : `🏆 ${fa(q.length)} دستاورد تازه! ${q.map((a) => a.icon).join(' ')}`, 'gold');
    this.sound('achievement');
    this.badge();
    this.render();
  }

  // ---------- چالش روزانه ----------
  dailyInfo() {
    const key = P.dayKey(), c = P.dailyChallenge(key), dl = this.daily, same = dl.date === key;
    const unlocked = this.save.modeUnlocked(c.mode);
    const mode = unlocked ? c.mode : 'forward';
    return {
      date: key, jalali: P.persianDate(key), level: c.level, mode, salt: c.salt, mutator: c.mutator,
      code: P.courseCode(c.level, mode, c.salt), officialMode: c.mode, officialCode: P.courseCode(c.level, c.mode, c.salt),
      fallback: !unlocked, best: same ? dl.best || 0 : 0, attempts: same ? dl.attempts || 0 : 0, done: dl.rewardDate === key,
    };
  }
  startDaily() {
    const key = this.refreshDay(), c = P.dailyChallenge(key), info = this.dailyInfo(), ex = this.g.extras;
    // اصلاح‌گرهای خریده‌شده برای مسابقهٔ عادی بعدی کنار گذاشته می‌شوند (در 'leave' برمی‌گردند)
    if (ex.pendingMods && ex.pendingMods.length) { this.stashMods = ex.pendingMods; ex.pendingMods = []; }
    this.g.startLevel(c.level, P.dailyExtra(c, info.mode));
    if (info.fallback) this.toast(`حالت امروز («${modeOf(c.mode).name}») هنوز برایت باز نیست؛ همین مرحله را رو به جلو می‌روی.`);
  }
  onPrepare(extra) {
    this.hideChip();
    if (!extra || extra.kind !== 'daily') return;
    const dl = this.daily;
    if (dl.date === extra.daily) { dl.attempts = (dl.attempts || 0) + 1; this.save.save(); }
    if (extra.mutator) {
      // قانون ویژهٔ امروز رایگان است. applyMods در state منو اصلاح‌گرها را نادیده می‌گیرد و startLevel
      // پیش از عوض کردن state آن را صدا زده؛ پس یک بار دیگر با state مسابقه اعمالش می‌کنیم.
      const ex = this.g.extras, st = this.g.state;
      ex.activeMods = [extra.mutator];
      this.g.state = 'intro';
      ex.applyMods();
      this.g.state = st;
    }
  }
  onFinishing(ctx) {
    this.hideChip();
    this.lastDaily = null;
    if (ctx.kind !== 'daily') return;
    const save = this.save, dl = this.daily;
    const c = P.dailyChallenge((this.g.levelExtra && this.g.levelExtra.daily) || P.dayKey());
    const today = dl.date === c.date;
    ctx.modeLabel = 'چالش روزانه';
    ctx.noNext = true;
    ctx.flatReward = P.dailyReplayCoins(ctx.level, save.modeMaxLevel(ctx.mode), ctx.rank, save.data.prestige || 0);
    if (c.mutator) save.stat('mutatorRaces', 1);
    let first = false;
    if (today) {
      const newBest = !dl.best || ctx.time < dl.best;
      if (newBest) dl.best = ctx.time;
      if (dl.rewardDate !== c.date) {
        first = true;
        dl.rewardDate = c.date;
        save.stat('dailyDone', 1);
        ctx.title = 'چالش امروز انجام شد!';
        ctx.lines.push(`🎁 جایزهٔ چالش امروز: ${this.grant(this.scaled(DAILY_CHALLENGE.reward))}`);
      }
      ctx.lines.push(`⏱️ بهترین زمان امروز: ${formatTime(dl.best)}${newBest && !first ? ' — رکورد تازه! 🎉' : ''}`);
    } else ctx.lines.push('📅 روز عوض شده؛ چالش تازهٔ امروز منتظرت است.');
    const code = P.courseCode(c.level, ctx.mode, c.salt);
    ctx.lines.push(`📋 کد مسیر: <b dir="ltr">${code}</b>`);
    save.save();
    this.lastDaily = { date: c.date, code, level: c.level, mode: ctx.mode, mutator: c.mutator, time: ctx.time, best: today ? dl.best : ctx.time };
    this.g.emit('dailyResult', { ...this.lastDaily, rank: ctx.rank, first });
  }
  onResults(ctx, res) {
    if (ctx.kind !== 'daily' || !this.lastDaily) return;
    const det = $('resCoinsDetail');
    if (det) det.textContent = `پاداش چالش به اندازهٔ مرحلهٔ خودت · رتبه ×${fa(res.mult)}`;
    this.g.ui.resultButton('📤 فرستادن زمان و کد', () => this.shareDaily());
    this.g.ui.resultButton('🎯 روزانه', () => { this.g.toMenu(); this.open('challenge'); });
  }
  onLeave() {
    this.hideChip();
    if (this.stashMods) { this.g.extras.pendingMods = this.stashMods; this.stashMods = null; }
  }
  async shareDaily() {
    const r = this.lastDaily;
    if (!r) return;
    const mut = r.mutator && MODIFIERS.find((m) => m.id === r.mutator);
    const text = `🎯 چالش روزانهٔ «پارکور اوج» — ${P.persianDate(r.date)}\nمرحلهٔ ${fa(r.level)} · ${modeOf(r.mode).name}${mut ? ` · ${mut.icon} ${mut.name}` : ''}\n⏱️ بهترین زمان من: ${formatTime(r.best)}\nکد مسیر: ${r.code}\nمی‌توانی سریع‌تر بروی؟`;
    const ok = await shareText(text);
    this.toast(ok ? 'آماده شد؛ برای دوستت بفرست!' : 'اشتراک‌گذاری نشد.');
  }

  // ---------- منو و نشانِ قرمز ----------
  onMenu() {
    this.hideChip();
    this.refreshDay();
    this.badge();
    if (this.retro) {
      this.toast(`🏆 ${fa(this.retro)} دستاورد با پیشرفت قبلی‌ات باز شد! جایزه‌ها در «🎯 روزانه» منتظرند.`, 'gold');
      this.sound('achievement');
      this.retro = 0;
    }
    if (!this.loginShown && P.loginClaimable(this.daily, this.day)) {
      this.loginShown = true;
      setTimeout(() => this.maybeShowLogin(), 900);
    }
  }
  claimable() {
    const key = this.day || P.dayKey(), dl = this.daily, st = this.data.achievements;
    return {
      wheel: dl.wheelDate !== key && !this.spinning,
      login: P.loginClaimable(dl, key),
      missions: dl.date === key && dl.missions.some((m) => m.done && !m.claimed),
      ach: ACHIEVEMENTS.some((a) => st[a.id] && !st[a.id].claimed),
    };
  }
  badge() {
    const c = this.claimable(), b = $('btnDaily');
    if (b) b.classList.toggle('prog-has', c.wheel || c.login || c.missions || c.ach);
  }

  // ---------- رابط کاربری ----------
  buildUI() {
    const css = document.createElement('style');
    css.id = 'progression-style';
    css.textContent = CSS;
    document.head.appendChild(css);
    const ui = this.g.ui;
    this.body = ui.addScreen('daily', '🎯 روزانه و دستاوردها', { wide: true, coins: true, tabs: true });
    this.tabsEl = $('dailyTabs');
    this.tabsEl.onclick = (e) => {
      const t = e.target.closest('.tab');
      if (!t) return;
      ui.click();
      this.tab = t.dataset.tab;
      this.render();
    };
    this.body.onclick = (e) => this.onAct(e);
    ui.menuButton('btnDaily', '🎯 روزانه<i class="prog-dot" aria-hidden="true"></i>', () => this.open());
    this.buildChip();
    addEventListener('keydown', (e) => this.onKey(e));
  }
  open(tab) {
    this.refreshDay();
    if (tab) this.tab = tab;
    this.g.ui.show('daily');
    this.g.ui.refreshCoins();
    this.render();
  }
  render() {
    if (this.g.ui.screen !== 'daily') return;
    const c = this.claimable();
    const dot = { missions: c.missions, wheel: c.wheel, login: c.login, ach: c.ach };
    this.tabsEl.innerHTML = TABS.map(([id, name]) => `<button class="tab${id === this.tab ? ' active' : ''}" data-tab="${id}">${name}${dot[id] ? '<i class="prog-dot on"></i>' : ''}</button>`).join('');
    const html = { challenge: () => this.htmlChallenge(), missions: () => this.htmlMissions(), wheel: () => this.htmlWheel(), login: () => this.htmlLogin(), ach: () => this.htmlAch() };
    this.body.innerHTML = (html[this.tab] || html.challenge)();
    if (this.tab === 'wheel') this.drawWheel();
  }
  onAct(e) {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act !== 'spin') this.g.ui.click();
    if (act === 'startDaily') this.startDaily();
    else if (act === 'copyCode') copyText(this.dailyInfo().code).then((ok) => this.toast(ok ? '📋 کد مسیر کپی شد' : 'کپی نشد.'));
    else if (act === 'claimMission') this.claimMission(+b.dataset.i);
    else if (act === 'spin') this.spin();
    else if (act === 'claimLogin') this.claimLogin();
    else if (act === 'closeLogin') this.closeLogin();
    else if (act === 'claimAch') this.claimAch([b.dataset.id]);
    else if (act === 'claimAll') this.claimAch(ACHIEVEMENTS.map((a) => a.id));
    else if (act === 'filter') { this.achFilter = b.dataset.f; this.render(); }
  }

  htmlChallenge() {
    const i = this.dailyInfo(), mode = modeOf(i.mode), wd = P.persianWeekday(i.date);
    const mut = i.mutator && MODIFIERS.find((m) => m.id === i.mutator);
    const pips = P.WEEKDAYS.map((n, k) => `<i class="${k <= wd ? 'on' : ''}" title="${n}"></i>`).join('');
    return `<div class="prog-hero">
      <div class="prog-row"><span class="pill">📅 ${i.jalali}</span><span class="pill"><small>چالش بعدی تا</small> ${P.untilMidnight()}</span></div>
      <div class="prog-row prog-title"><h3 class="prog-h">مرحلهٔ ${fa(i.level)}</h3><span class="pill">${mode.icon} ${mode.name}</span></div>
      <div class="prog-facts">
        <div><small>قانون ویژهٔ امروز</small><b>${mut ? `${mut.icon} ${mut.name}` : 'ندارد'}</b></div>
        <div><small>بهترین زمان امروز</small><b>${i.best ? formatTime(i.best) : '—'}</b></div>
        <div><small>تلاش‌های امروز</small><b>${fa(i.attempts)}</b></div>
      </div>
      ${mut ? `<p class="note">${mut.icon} ${mut.desc}</p>` : ''}
      <div class="prog-week"><small>سختی هفته: شنبه آسان‌ترین، جمعه سخت‌ترین — امروز ${P.WEEKDAYS[wd]}</small><div class="pips">${pips}</div></div>
      ${i.fallback ? `<p class="note prog-warn">⚠️ حالت امروز «${modeOf(i.officialMode).name}» است ولی هنوز برایت باز نشده؛ همین مرحله را رو به جلو می‌روی و کد مسیرت فرق دارد.</p>` : ''}
      <p class="note">امروز همهٔ بازیکن‌ها دقیقاً همین مسیر را می‌روند. کد مسیر را برای دوستت بفرست و زمان‌هایتان را مقایسه کنید.</p>
      <div class="prog-code"><code dir="ltr">${i.code}</code><button class="btn small" data-act="copyCode">📋 کپی کد</button></div>
      <p class="note">🎁 جایزهٔ اولین پایان امروز: <b>${P.describeReward(this.scaled(DAILY_CHALLENGE.reward))}</b>${i.done ? ' — گرفتی ✓' : ''}<br>پایان‌های بعدی به اندازهٔ مرحلهٔ خودت سکه می‌دهند.</p>
      <button class="btn primary big prog-start" data-act="startDaily"><span class="play-ic">▶</span><span><b>${i.done ? 'دوباره، برای رکورد بهتر' : 'شروع چالش امروز'}</b><small>بدون اثر روی پیشرفت مراحل</small></span></button>
    </div>`;
  }
  htmlMissions() {
    const dl = this.daily;
    const cards = dl.missions.map((m, k) => {
      const def = P.MISSION_BY_ID[m.id];
      if (!def) return '';
      const pct = Math.round((100 * Math.min(m.n, m.p || 0)) / m.n);
      const foot = m.claimed ? '<span class="prog-ok">✓ گرفتی</span>'
        : m.done ? `<button class="btn small primary" data-act="claimMission" data-i="${k}">دریافت جایزه</button>`
          : `<span class="prog-muted">${fa(m.p || 0)} از ${fa(m.n)}</span>`;
      return `<div class="item${m.done && !m.claimed ? ' prog-ready' : ''}${m.claimed ? ' prog-claimed' : ''}"><h4><span class="ico">🎯</span>${P.missionText(m)}</h4><div class="prog-bar"><i style="width:${pct}%"></i></div><div class="prog-row"><span class="prog-rew">🎁 ${P.describeReward(this.scaled(def.reward))}</span>${foot}</div></div>`;
    }).join('');
    return `<p class="note">هر روز ۳ مأموریت تازه، مخصوص خودت؛ پیشرفت در هر مسابقه‌ای شمرده می‌شود. مأموریت‌های تازه تا ${P.untilMidnight()} دیگر.</p>${cards || '<p class="note">امروز مأموریتی نداری.</p>'}`;
  }
  htmlWheel() {
    const ready = this.daily.wheelDate !== this.day;
    const odds = WHEEL_SLICES.map((s) => `<span class="prog-odd"><i style="background:${s.color}"></i>${s.label} <small>${fa(Math.round((s.weight * 100) / WHEEL_TOTAL))}٪</small></span>`).join('');
    const label = this.spinning ? 'در حال چرخیدن…' : ready ? '🎡 بچرخان! (رایگان)' : `چرخش بعدی تا ${P.untilMidnight()} دیگر`;
    return `<div class="prog-wheel-wrap">
      <div class="prog-wheel"><canvas id="progWheel" aria-label="گردونهٔ شانس"></canvas><i class="prog-pointer" id="progPointer"></i></div>
      <button class="btn primary prog-spin" data-act="spin"${ready && !this.spinning ? '' : ' disabled'}>${label}</button>
      <p class="note">روزی یک چرخش رایگان. شانس هر خانه:</p><div class="prog-odds">${odds}</div>
    </div>`;
  }
  loginCards() {
    const dl = this.daily, cur = P.loginIndex(dl.streak || 1), claimed = dl.loginClaimed === this.day;
    return `<div class="prog-days">${LOGIN_REWARDS.map((r, k) => {
      const st = k < cur || (k === cur && claimed) ? 'done' : k === cur ? 'today' : '';
      const rw = r.reward;
      const extra = `${rw.insight ? ' +💡' : ''}${rw.powerup ? ' +🎟️' : ''}${rw.random ? ' +✨' : ''}`;
      return `<div class="prog-day ${st}${r.chest ? ' chest' : ''}" title="${P.describeReward(rw)}"><small>${r.label}</small><b>${st === 'done' ? '✅' : r.chest ? '🧰' : '🎁'}</b><span><i class="coin-ic"></i>${faNum(rw.coins || 0)}${extra}</span></div>`;
    }).join('')}</div>`;
  }
  htmlLogin() {
    const dl = this.daily, can = P.loginClaimable(dl, this.day), r = LOGIN_REWARDS[P.loginIndex(dl.streak || 1)];
    return `<div class="prog-hero">
      <h3 class="prog-h">🔥 زنجیرهٔ ${fa(dl.streak || 1)} روزه</h3>
      <p class="note">هر روز سر بزن تا جایزه‌ها بزرگ‌تر شوند؛ روز هفتم صندوقچهٔ ویژه! اگر یک روز نیایی، زنجیره از روز ۱ شروع می‌شود.</p>
      ${this.loginCards()}
      <p class="note">جایزهٔ امروز (${r.label}): <b>${P.describeReward(r.reward)}</b></p>
      <button class="btn primary" data-act="claimLogin"${can ? '' : ' disabled'}>${can ? 'دریافت جایزهٔ امروز' : '✓ جایزهٔ امروز را گرفتی؛ فردا برگرد!'}</button>
    </div>`;
  }
  htmlAch() {
    const d = this.data, st = d.achievements, stats = d.stats2;
    const ready = ACHIEVEMENTS.filter((a) => st[a.id] && !st[a.id].claimed).length;
    const unlocked = ACHIEVEMENTS.filter((a) => st[a.id]).length;
    const cat = ACH_CATEGORIES.find((c) => c.id === this.achFilter);
    const show = (a) => this.achFilter === 'all' || (this.achFilter === 'ready' ? st[a.id] && !st[a.id].claimed : !!cat && cat.stats.includes(a.stat));
    // آمادهٔ دریافت ← قفل (به ترتیب داده) ← گرفته‌شده
    const order = (a) => (st[a.id] ? (st[a.id].claimed ? 2 : 0) : 1);
    const list = ACHIEVEMENTS.map((a, i) => [a, i]).filter(([a]) => show(a)).sort((x, y) => order(x[0]) - order(y[0]) || x[1] - y[1]);
    const chips = [['all', 'همه'], ['ready', `آمادهٔ دریافت (${fa(ready)})`], ...ACH_CATEGORIES.map((c) => [c.id, `${c.icon} ${c.name}`])];
    return `<div class="prog-row"><b>🏆 ${fa(unlocked)} از ${fa(ACHIEVEMENTS.length)} دستاورد</b>${ready ? `<button class="btn small primary" data-act="claimAll">دریافت همه (${fa(ready)})</button>` : ''}</div>
      <div class="prog-chips">${chips.map(([id, n]) => `<button class="prog-chip${id === this.achFilter ? ' on' : ''}" data-act="filter" data-f="${id}">${n}</button>`).join('')}</div>
      <div class="prog-ach-grid">${list.map(([a]) => this.achCard(a, st[a.id], stats[a.stat] || 0)).join('') || '<p class="note">چیزی برای نمایش نیست.</p>'}</div>`;
  }
  achCard(a, s, v) {
    const state = s ? (s.claimed ? 'claimed' : 'ready') : 'locked';
    const pct = s ? 100 : Math.round((100 * Math.min(v, a.gte)) / a.gte);
    const foot = state === 'ready' ? `<button class="btn small primary" data-act="claimAch" data-id="${a.id}">دریافت</button>`
      : state === 'claimed' ? '<span class="prog-ok">✓ گرفتی</span>'
        : `<span class="prog-muted">${faNum(Math.min(v, a.gte))} از ${faNum(a.gte)}</span>`;
    return `<div class="prog-ach ${state}"><div class="prog-badge">${a.icon}</div><div class="prog-ach-txt"><b>${a.name}</b><small>${a.desc}</small><div class="prog-bar"><i style="width:${pct}%"></i></div><div class="prog-row"><span class="prog-rew">🎁 ${P.describeReward(a.reward)}</span>${foot}</div></div></div>`;
  }

  // ---------- گرفتن جایزه‌ها ----------
  claimMission(i) {
    const m = this.daily.missions[i], def = m && P.MISSION_BY_ID[m.id];
    if (!def || !m.done || m.claimed || this.daily.date !== P.dayKey()) return;
    m.claimed = true;
    this.toast(`🎯 ${this.grant(this.scaled(def.reward))}`, 'gold');
    this.sound('buy');
    this.render();
    this.badge();
  }
  claimLogin() {
    const key = this.refreshDay(), dl = this.daily;
    if (!P.loginClaimable(dl, key)) return;
    const r = LOGIN_REWARDS[P.loginIndex(dl.streak)];
    dl.loginClaimed = key;
    this.toast(`🎁 ${r.label}: ${this.grant(r.reward)}`, 'gold');
    this.sound(r.chest ? 'levelUp' : 'buy');
    this.closeLogin();
    this.render();
    this.badge();
  }
  claimAch(ids) {
    const d = this.data, st = d.achievements;
    const before = { coins: d.coins, insight: d.insight || 0, items: (d.owned.cosmetics || []).length, tokens: tokenTotal(d) };
    let n = 0, last = '';
    for (const id of ids) {
      const a = ACH_BY_ID[id], s = st[id];
      if (!a || !s || s.claimed) continue;
      s.claimed = true;
      last = this.grant(a.reward);
      n++;
    }
    if (!n) return;
    let msg = last;
    if (n > 1) {
      // خلاصهٔ جمعی به‌جای ده‌ها پیام
      const parts = [];
      const dc = d.coins - before.coins, di = (d.insight || 0) - before.insight, dt = (d.owned.cosmetics || []).length - before.items, dk = tokenTotal(d) - before.tokens;
      if (dc) parts.push(`${faNum(dc)} سکه`);
      if (di) parts.push(`${fa(di)} بینش`);
      if (dt) parts.push(`${fa(dt)} آیتم ظاهری`);
      if (dk) parts.push(`${fa(dk)} ژتون قدرتی`);
      msg = parts.join(' + ');
    }
    this.toast(`🏆 ${n === 1 ? 'جایزهٔ دستاورد' : `جایزهٔ ${fa(n)} دستاورد`}: ${msg}`, 'gold');
    this.sound('buy');
    this.render();
    this.badge();
  }

  // ---------- پنجرهٔ جایزهٔ ورود ----------
  maybeShowLogin() {
    const g = this.g;
    // اگر بازیکن جای دیگری است یا پنجرهٔ دیگری باز است، در منوی بعدی دوباره امتحان می‌شود
    if (g.state !== 'menu' || g.ui.screen !== 'menu' || document.querySelector('#ui > .overlay:not([hidden])')) { this.loginShown = false; return; }
    this.showLogin();
  }
  showLogin() {
    let ov = $('progLogin');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'progLogin';
      ov.className = 'overlay';
      ov.onclick = (e) => { if (e.target === ov) this.closeLogin(); else this.onAct(e); };
      $('ui').appendChild(ov);
    }
    const dl = this.daily, r = LOGIN_REWARDS[P.loginIndex(dl.streak || 1)];
    ov.innerHTML = `<div class="card prog-login-card" role="dialog" aria-label="جایزهٔ ورود روزانه">
      <h2>🎁 جایزهٔ ورود روزانه</h2>
      <p>${dl.streak > 1 ? `🔥 ${fa(dl.streak)} روز پشت سر هم آمدی!` : 'خوش آمدی! هر روز سر بزن تا جایزه‌ها بزرگ‌تر شوند.'}</p>
      ${this.loginCards()}
      <p>امروز: <b>${P.describeReward(r.reward)}</b></p>
      <div class="res-buttons"><button class="btn primary" data-act="claimLogin">دریافت جایزهٔ ${r.label}</button><button class="btn ghost" data-act="closeLogin">بعداً</button></div>
    </div>`;
    ov.hidden = false;
  }
  closeLogin() { const ov = $('progLogin'); if (ov) ov.hidden = true; }

  // ---------- گردونه ----------
  drawWheel() {
    const cv = $('progWheel');
    if (!cv) return;
    const S = 280, dpr = Math.min(2, window.devicePixelRatio || 1), R = S / 2, N = WHEEL_SLICES.length, a = TAU / N;
    cv.width = cv.height = Math.round(S * dpr);
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, R * dpr, R * dpr);
    c.beginPath(); c.arc(0, 0, R - 2, 0, TAU); c.fillStyle = '#17132e'; c.fill();
    c.lineWidth = 3; c.strokeStyle = 'rgba(255, 201, 61, 0.85)'; c.stroke();
    WHEEL_SLICES.forEach((s, i) => {
      const a0 = -Math.PI / 2 + i * a;
      c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R - 16, a0, a0 + a); c.closePath();
      c.fillStyle = s.color; c.fill();
      c.lineWidth = 2; c.strokeStyle = 'rgba(10, 8, 24, 0.55)'; c.stroke();
      c.save();
      c.rotate(a0 + a / 2);
      c.fillStyle = '#1a1030'; c.font = '800 14px Vazirmatn, Tahoma, sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle';
      c.fillText(s.label, R - 28, 0);
      c.restore();
    });
    const sh = c.createRadialGradient(0, -R * 0.35, 8, 0, 0, R);
    sh.addColorStop(0, 'rgba(255, 255, 255, 0.3)'); sh.addColorStop(1, 'rgba(255, 255, 255, 0)');
    c.beginPath(); c.arc(0, 0, R - 16, 0, TAU); c.fillStyle = sh; c.fill();
    for (let k = 0; k < N * 2; k++) {
      const t = -Math.PI / 2 + (k * a) / 2;
      c.beginPath(); c.arc(Math.cos(t) * (R - 9), Math.sin(t) * (R - 9), 3, 0, TAU);
      c.fillStyle = k % 2 ? '#ffc93d' : '#fff6d8'; c.fill();
    }
    const hub = c.createLinearGradient(-28, -28, 28, 28);
    hub.addColorStop(0, '#ff7a3d'); hub.addColorStop(1, '#ff3d8b');
    c.beginPath(); c.arc(0, 0, 28, 0, TAU); c.fillStyle = hub; c.fill();
    c.lineWidth = 3; c.strokeStyle = '#fff'; c.stroke();
    c.fillStyle = '#fff'; c.font = '900 15px Vazirmatn, Tahoma, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('اوج', 0, 1);
    cv.style.transform = `rotate(${this.wheelAngle}deg)`;
  }
  spin() {
    const key = this.refreshDay(), dl = this.daily;
    if (this.spinning || dl.wheelDate === key) return;
    const idx = P.pickSlice(WHEEL_SLICES, Math.random());
    // روز و نتیجه همین الان ذخیره می‌شود؛ اگر وسط چرخش بازی بسته شد، جایزه در اجرای بعد داده می‌شود
    dl.wheelDate = key;
    dl.wheelPending = WHEEL_SLICES[idx].id;
    this.save.flush();
    this.save.stat('wheelSpins', 1);
    this.spinning = true;
    this.render();
    const n = WHEEL_SLICES.length, seg = 360 / n;
    const target = -(idx + 0.5) * seg + (Math.random() - 0.5) * 0.6 * seg; // مرکز خانه زیر نشانگر بالا
    const from = this.wheelAngle;
    const quick = this.save.s.reduceMotion;
    const to = from + 360 * (quick ? 1 : 5) + ((((target - from) % 360) + 360) % 360);
    const dur = quick ? 1200 : 4200, t0 = performance.now();
    let lastTick = Math.floor(from / seg);
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      this.wheelAngle = from + (to - from) * (1 - Math.pow(1 - t, 4)); // کند شدن نرم
      const cv = $('progWheel');
      if (cv) cv.style.transform = `rotate(${this.wheelAngle}deg)`;
      const tick = Math.floor(this.wheelAngle / seg);
      if (tick !== lastTick) {
        lastTick = tick;
        this.sound('wheelTick');
        const pt = $('progPointer');
        if (pt && pt.animate) pt.animate([{ transform: 'rotate(-24deg)' }, { transform: 'rotate(0deg)' }], { duration: 130, easing: 'ease-out' });
      }
      if (t < 1) requestAnimationFrame(step);
      else this.finishSpin();
    };
    requestAnimationFrame(step);
  }
  finishSpin() {
    this.spinning = false;
    this.wheelAngle %= 360;
    const s = this.payWheel();
    if (s) { this.toast(s, 'gold'); this.sound('wheelWin'); }
    this.render();
    this.badge();
  }
  payWheel() {
    const dl = this.daily, slice = WHEEL_SLICES.find((x) => x.id === dl.wheelPending);
    dl.wheelPending = null;
    if (!slice) return '';
    return `🎡 ${slice.label} — ${this.grant(slice.reward)}`;
  }
  resumeWheel() {
    if (!this.daily.wheelPending) return;
    const s = this.payWheel();
    if (s) this.toast(s, 'gold');
  }

  // ---------- چیپ ژتون قدرتی در HUD ----------
  buildChip() {
    const w = document.createElement('div');
    w.id = 'progTok';
    w.className = 'prog-tok';
    w.hidden = true;
    w.innerHTML = '<button type="button" class="prog-tok-btn" id="progTokBtn" aria-label="ژتون‌های قدرتی"></button><div class="prog-tok-pick" id="progTokPick" hidden></div>';
    $('hud').appendChild(w);
    $('progTokBtn').onclick = (e) => { e.currentTarget.blur(); this.togglePicker(); };
    $('progTokPick').onclick = (e) => { const b = e.target.closest('[data-pu]'); if (b) { b.blur(); this.useToken(b.dataset.pu); } };
  }
  tokenIds() {
    const tk = this.data.tokens;
    return POWERUPS.filter((p) => tk[p.id] > 0).map((p) => p.id);
  }
  showChip() {
    const g = this.g;
    if (!g.save.lab('powerups') || g.tutorial || !tokenTotal(this.data)) return this.hideChip();
    $('progTok').hidden = false;
    this.updateChip();
  }
  updateChip() {
    const n = tokenTotal(this.data);
    if (!n) return this.hideChip();
    $('progTokBtn').innerHTML = `🎟️ قدرتی <b>×${fa(n)}</b>${this.g.isTouch ? '' : '<kbd>B</kbd>'}`;
    if (this.isOpen('progTokPick')) this.fillPicker();
  }
  hideChip() {
    const w = $('progTok');
    if (w) w.hidden = true;
    this.closePicker();
  }
  fillPicker() {
    const tk = this.data.tokens;
    $('progTokPick').innerHTML = this.tokenIds().map((id, i) => {
      const p = POWERUPS.find((x) => x.id === id);
      return `<button type="button" data-pu="${id}" title="${p.name}: ${p.desc}" aria-label="${p.name}"><span>${p.icon}</span><small>${this.g.isTouch ? '' : `${fa(i + 1)}·`}×${fa(tk[id])}</small></button>`;
    }).join('');
  }
  togglePicker() {
    if (this.isOpen('progTokPick')) return this.closePicker();
    if (this.g.state !== 'play') return;
    this.fillPicker();
    $('progTokPick').hidden = false;
    clearTimeout(this._pickT);
    this._pickT = setTimeout(() => this.closePicker(), 6000);
  }
  closePicker() {
    const p = $('progTokPick');
    if (p) p.hidden = true;
    clearTimeout(this._pickT);
  }
  useToken(id) {
    const g = this.g, tk = this.data.tokens;
    if (g.state !== 'play' || !(tk[id] > 0)) return;
    tk[id]--;
    if (!tk[id]) delete tk[id];
    this.save.save();
    g.extras.applyPowerup(id);
    this.closePicker();
    this.updateChip();
  }
  onKey(e) {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.code === 'Escape' && this.isOpen('progLogin')) { this.closeLogin(); return; }
    if (!this.isOpen('progTok') || this.g.state !== 'play') return;
    if (e.code === 'KeyB') { this.togglePicker(); return; }
    const m = /^Digit([1-5])$/.exec(e.code);
    if (m && this.isOpen('progTokPick')) {
      const id = this.tokenIds()[+m[1] - 1];
      if (id) this.useToken(id);
    }
  }
}

const CSS = `
#btnDaily{position:relative}
#daily .tabs{flex:none}
.prog-dot{position:absolute;top:5px;left:6px;width:9px;height:9px;border-radius:50%;background:#ff3b4e;box-shadow:0 0 8px #ff3b4e;display:none;pointer-events:none}
.prog-has .prog-dot,.prog-dot.on{display:block}
.tab .prog-dot{position:relative;display:inline-block;top:-7px;left:auto;margin-inline-start:4px;width:7px;height:7px}
.prog-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.prog-hero{display:grid;gap:12px;padding:16px;border-radius:var(--r);border:1px solid var(--line);background:linear-gradient(135deg,rgba(255,122,61,.14),rgba(61,225,255,.07))}
.prog-h{margin:0;font-size:21px;font-weight:900}
.prog-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}
.prog-facts div{background:rgba(255,255,255,.05);border-radius:12px;padding:8px 10px}
.prog-facts small{display:block;color:var(--ink-3);font-size:12px}
.prog-facts b{font-size:16px;font-variant-numeric:tabular-nums}
.prog-week{display:grid;gap:6px}
.prog-week small{color:var(--ink-2);font-size:12.5px}
.prog-warn{color:#ffd28a}
.prog-code{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.prog-code code{font:800 18px/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:2px;padding:10px 14px;border-radius:12px;background:rgba(0,0,0,.35);border:1px dashed rgba(61,225,255,.5);user-select:all;-webkit-user-select:all}
.prog-start{justify-content:center}
.prog-bar{height:8px;border-radius:6px;background:rgba(255,255,255,.1);overflow:hidden}
.prog-bar i{display:block;height:100%;background:linear-gradient(90deg,var(--peak-a),var(--peak-b));border-radius:inherit}
.prog-rew{font-size:12.5px;color:var(--ink-2)}
.prog-ok{color:var(--ok);font-weight:800;font-size:13px}
.prog-muted{color:var(--ink-3);font-size:13px;font-variant-numeric:tabular-nums}
.prog-ready{border-color:rgba(255,201,61,.65);box-shadow:inset 0 0 0 1px rgba(255,201,61,.35),0 0 22px rgba(255,201,61,.12)}
.prog-claimed{opacity:.6}
.prog-wheel-wrap{display:grid;justify-items:center;gap:12px;padding-top:12px}
.prog-wheel{position:relative;width:min(280px,72vw);aspect-ratio:1}
.prog-wheel canvas{width:100%;height:100%;display:block;border-radius:50%;box-shadow:0 18px 50px rgba(0,0,0,.5),0 0 40px rgba(255,201,61,.18)}
.prog-pointer{position:absolute;top:-12px;left:calc(50% - 13px);width:26px;height:34px;background:linear-gradient(180deg,#fff,#ffc93d);clip-path:polygon(0 0,100% 0,50% 100%);filter:drop-shadow(0 3px 4px rgba(0,0,0,.6));transform-origin:50% 0}
.prog-spin{min-width:220px}
.prog-odds{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
.prog-odd{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;padding:3px 9px;border-radius:99px;background:rgba(255,255,255,.05);border:1px solid var(--line)}
.prog-odd i{width:10px;height:10px;border-radius:3px}
.prog-odd small{color:var(--ink-3)}
.prog-days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
.prog-day{display:grid;justify-items:center;gap:4px;padding:10px 4px;border-radius:14px;border:1px solid var(--line);background:rgba(255,255,255,.04);text-align:center}
.prog-day small{color:var(--ink-3);font-size:11.5px;font-weight:700}
.prog-day b{font-size:22px;line-height:1.2}
.prog-day span{font-size:12px;font-weight:800;display:flex;align-items:center;gap:3px;flex-wrap:wrap;justify-content:center;font-variant-numeric:tabular-nums}
.prog-day .coin-ic{width:13px;height:13px}
.prog-day.done{opacity:.55}
.prog-day.today{border-color:var(--gold);box-shadow:0 0 0 1px var(--gold) inset,0 0 22px rgba(255,201,61,.25);animation:pop .8s}
.prog-day.chest{background:linear-gradient(160deg,rgba(255,201,61,.18),rgba(255,61,139,.12))}
.prog-login-card{width:min(640px,100%);text-align:center}
.prog-title{justify-content:flex-start}
@media (max-width:560px){.prog-days{grid-template-columns:repeat(4,minmax(0,1fr))}.prog-day.chest{grid-column:span 2}}
.prog-chips{display:flex;gap:6px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;padding-bottom:2px;min-height:40px}
.prog-chips::-webkit-scrollbar{display:none}
.prog-chip{border:1px solid var(--line);background:rgba(255,255,255,.05);border-radius:99px;padding:6px 12px;font-size:13px;font-weight:700;white-space:nowrap;min-height:36px;color:var(--ink);flex:none}
.prog-chip.on{background:rgba(255,122,61,.25);border-color:var(--peak-a)}
.prog-ach-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}
.prog-ach{display:flex;gap:12px;align-items:flex-start;padding:12px;border-radius:var(--r);border:1px solid var(--line);background:rgba(255,255,255,.035);min-width:0}
.prog-badge{flex:none;width:50px;height:50px;border-radius:50%;display:grid;place-items:center;font-size:25px;background:radial-gradient(circle at 35% 30%,#fff6c8 0 8%,#ffc93d 42%,#b86d00 100%);box-shadow:0 0 16px rgba(255,201,61,.45),inset 0 -3px 0 rgba(0,0,0,.25)}
.prog-ach.locked .prog-badge{background:rgba(255,255,255,.08);box-shadow:none;filter:grayscale(1);opacity:.55}
.prog-ach.ready{border-color:rgba(255,201,61,.65);box-shadow:0 0 22px rgba(255,201,61,.12)}
.prog-ach.claimed{opacity:.72}
.prog-ach-txt{flex:1;min-width:0;display:grid;gap:5px}
.prog-ach-txt b{font-size:14.5px}
.prog-ach-txt small{color:var(--ink-2);font-size:12.5px;line-height:1.6}
.prog-tok{position:absolute;z-index:3;top:calc(max(12px, env(safe-area-inset-top)) + 58px);left:max(16px, env(safe-area-inset-left));display:grid;gap:6px;justify-items:start;pointer-events:none}
.prog-tok-btn{display:flex;align-items:center;gap:6px;min-height:38px;padding:6px 12px;border-radius:12px;border:1px solid rgba(255,201,61,.55);background:var(--glass);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);font-size:13.5px;font-weight:800;color:var(--ink);touch-action:manipulation}
.prog-tok-btn kbd{font-family:var(--font);font-size:11px;background:rgba(255,255,255,.12);border-radius:6px;padding:0 6px}
.prog-tok-pick{display:flex;gap:6px}
.prog-tok-pick button{width:52px;min-height:52px;border-radius:14px;border:1px solid var(--line);background:var(--glass-2);display:grid;place-items:center;align-content:center;gap:1px;font-size:22px;color:var(--ink);touch-action:manipulation}
.prog-tok-pick small{font-size:10.5px;font-weight:800}
`;
