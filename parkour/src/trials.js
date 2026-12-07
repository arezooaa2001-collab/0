// «⏱️ تایم تریل»: مسیرهای طراحی‌شده با مدال (برنز تا سازنده)، رکورد شخصی، روح بهترین اجرا،
// جدول امتیاز (محلی، مشترک در نسخهٔ Claude و «دوست: …» با کد روح OUJG) و رده‌هایی که با مدال باز می‌شوند.
// «📱 چالش‌های ترند» در trials-trend.js و کارت اشتراک در trials-card.js است.
// هر دو در صفحهٔ «🏁 حالت‌ها» کارت دارند. همه‌چیز با رویدادهای بازی کار می‌کند و به game.js دست نمی‌زند.
import { TRIAL_COURSES, TRIAL_TIERS, TRIAL_MEDALS, trialMedalTimes, trialMedalOf, compileCourse, friendCourseId, friendRunOk } from './trials-data.js';
import { docToLevel, validateLevel, levelAbilities } from './editor-doc.js';
import { packData, unpackData, shareText } from './codes.js';
import { MEDAL_COLORS } from './solver.js';
import { fa, faNum, formatTime, escapeHtml } from './util.js';
import { Trend } from './trials-trend.js';

const CSS = `
.tt-sec{display:flex;align-items:center;gap:8px;margin:14px 0 6px;font-size:15px;color:#ffd27a;flex-wrap:wrap}
.tt-sec small{color:#c9d2ea;font-size:12px}
.tt-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.tt-card{display:flex;flex-direction:column;gap:4px;align-items:stretch;text-align:right;padding:10px;border-radius:14px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);color:#fff;font:inherit;min-height:84px}
.tt-card b{font-size:14px}
.tt-card .ic{font-size:22px}
.tt-card small{font-size:12px;color:#c9d2ea}
.tt-card.lock{opacity:.5}
.tt-card .md{align-self:flex-start;font-size:11px;padding:1px 8px;border-radius:99px;color:#1a1300;font-weight:800}
.tt-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.tt-head .ic{font-size:34px}
.tt-head h3{margin:0;font-size:19px}
.tt-medals{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:10px 0}
.tt-medals div{padding:6px 4px;border-radius:12px;background:rgba(255,255,255,.06);text-align:center;font-size:12px;line-height:1.6;border:1px solid transparent}
.tt-medals div.got{border-color:var(--mc);background:rgba(255,255,255,.12)}
.tt-medals b{display:block;font-size:14px}
.tt-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}
.tt-row .btn{flex:1 1 auto}
.tt-tabs{display:flex;gap:6px;margin:12px 0 4px}
.tt-tabs .btn.sel{outline:2px solid #ffc93d}
.tt-board{display:flex;flex-direction:column;gap:4px}
.tt-board .r{display:grid;grid-template-columns:26px 1fr auto auto;gap:8px;align-items:center;padding:6px 10px;border-radius:10px;background:rgba(255,255,255,.05);font-size:13.5px;min-height:34px}
.tt-board .r.me{background:rgba(255,122,61,.18);outline:1px solid rgba(255,122,61,.5)}
.tt-board .r.fr{background:rgba(255,157,240,.12)}
.tt-board .r .m{font-size:11px;padding:1px 7px;border-radius:99px;color:#1a1300;font-weight:800}
.tt-board .r .btn{min-height:30px;padding:0 10px;font-size:12px}
.tt-board .r.tg{opacity:.75;font-size:12.5px}
.tt-in{width:100%;box-sizing:border-box;min-height:60px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);color:#fff;border-radius:12px;padding:8px;font:12px/1.4 ui-monospace,Menlo,monospace;direction:ltr;resize:vertical}
.tt-msg{min-height:1.4em;font-size:12.5px;color:#ffd27a;margin:4px 0}
.tt-res{display:flex;flex-direction:column;align-items:center;gap:6px}
.tt-res .medal-badge{--mc:#ffc93d}
.tt-res .tt-medals{width:100%;margin:4px 0}
.trials-hud{top:calc(env(safe-area-inset-top) + 34px + 62px * max(1,var(--a11y-ts,1)))}
body.tt-kit #medalTarget{display:none!important}
`;

const cleanName = (s) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24);
const MAX_FRIEND_ROWS = 5; // ردیف دوست برای هر مسیر
const MAX_FRIEND_GHOSTS = 4; // روح‌های دوست با دادهٔ کامل (حجم ذخیره)
const MAX_GHOST_CHARS = 60000;

function h(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}
function btn(label, cls, fn) {
  const b = h('button', `btn small ${cls || ''}`, label);
  b.onclick = fn;
  return b;
}

// game.trials: openList · openCourse(id) · start(id, {ghost}) · points() · course(id) · friendCode(id) ·
// importCode(str) · importFriendObj(obj) · trend (چالش‌ها: open · start(id) · list · featured())
export function install(game) {
  game.trials = new Trials(game);
}

class Trials {
  constructor(g) {
    this.g = g;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    this.cache = new Map();
    this.cur = null; // مسابقهٔ تایم تریل در جریان
    this.view = 'list';
    this.body = g.ui.addScreen('trials', '⏱️ تایم تریل', { wide: true, coins: true, onClose: () => (this.view === 'detail' ? this.openList() : this.backToHub()) });
    this.hud = h('div', 'modes-hud trials-hud');
    this.hud.hidden = true;
    document.getElementById('ui').appendChild(this.hud);
    this.trend = new Trend(g, this);
    this.registerHub();
    g.on('prepare', (L, extra) => this.onPrepare(L, extra));
    g.on('raceStart', () => { if (this.kit) this.noPowers(); if (this.cur) this.updateHud(true); });
    g.on('levelLoaded', () => { if (this.kit) this.noPowers(); });
    // بازی تا ۱٫۴ ثانیه بعد از خط پایان هنوز زمان را می‌شمارد؛ در کیت استاندارد زمان روی لحظهٔ رسیدن می‌ماند
    // تا عدد صفحهٔ نتیجه با رکورد و مدال یکی باشد
    g.on('frame', (dt, realDt, st) => {
      if (g.finished) { if (this.stopT != null) g.raceTime = this.stopT; } else if (this.cur && st === 'play') this.updateHud(false);
    });
    g.on('finishing', (ctx) => { this.stopT = this.kit ? ctx.time : null; this.onFinishing(ctx); });
    g.on('results', (ctx, res) => this.onResults(ctx, res));
    g.on('leave', () => this.onLeave());
    g.on('menu', () => this.onLeave());
  }

  // ---------- کارت‌ها در صفحهٔ حالت‌ها ----------
  registerHub() {
    const g = this.g, m = g.modes;
    if (!m || !m.register) {
      // بدون صفحهٔ حالت‌ها: یک دکمه در منو
      g.ui.menuButton('btnTrials', '⏱️ چالش‌ها', () => this.openList());
      return;
    }
    const self = this;
    m.register('timetrial', {
      name: 'تایم تریل', icon: '⏱️', unlockStars: 0,
      get desc() {
        const n = self.medalCount();
        return `${fa(TRIAL_COURSES.length)} مسیر طراحی‌شده برای رکوردزنی؛ مدال برنز تا سازنده بگیر، با روح خودت مسابقه بده و زمانت را با دوستانت مقایسه کن.${n ? ` (${fa(n)} مسیر با مدال)` : ''}`;
      },
    }, () => ({}));
    m.register('trend', {
      name: 'چالش‌های ترند', icon: '📱', unlockStars: 0,
      get desc() { return `${fa(self.trend.list.length)} چالش کوتاه با یک قانون عجیب؛ هر روز یک «چالش امروز» با جایزهٔ ویژه و کارت اشتراک عمودی برای نشان دادن به دوستانت.`; },
    }, () => ({}));
    // اول فهرست
    m.order = ['timetrial', 'trend', ...m.order.filter((x) => x !== 'timetrial' && x !== 'trend')];
    const baseOpen = m.open.bind(m);
    m.open = (id) => (id === 'timetrial' ? this.openList() : id === 'trend' ? this.trend.open() : baseOpen(id));
  }
  backToHub() {
    const g = this.g;
    if (g.modes && g.modes.build) { g.ui.show('modes'); g.modes.build(); } else g.ui.show('menu');
  }

  // ---------- ذخیره ----------
  get sv() {
    const d = this.g.save.data;
    let t = d.trials;
    if (!t || typeof t !== 'object' || Array.isArray(t)) t = d.trials = {};
    for (const k of ['pb', 'fr']) if (!t[k] || typeof t[k] !== 'object' || Array.isArray(t[k])) t[k] = {};
    return t;
  }
  pb(id) {
    const p = this.sv.pb[id];
    return p && typeof p === 'object' && Number.isFinite(p.t) && p.t > 0 ? p : null;
  }
  bestMedal(id) {
    const p = this.pb(id);
    return p ? Math.max(-1, Math.min(3, p.m | 0)) : -1;
  }
  friends(id) {
    const l = this.sv.fr[id];
    return Array.isArray(l) ? l.filter((r) => r && typeof r === 'object' && Number.isFinite(r.t) && r.t > 0) : [];
  }
  points() {
    let n = 0;
    for (const c of TRIAL_COURSES) { const m = this.bestMedal(c.id); if (m >= 0) n += TRIAL_MEDALS[m].pts; }
    return n;
  }
  medalCount(min = 0) {
    return TRIAL_COURSES.filter((c) => this.bestMedal(c.id) >= min).length;
  }
  tierOpen(i) {
    return this.g.save.infinite || this.points() >= TRIAL_TIERS[i].need;
  }

  // ---------- مسیرها ----------
  // سند، زمان ایده‌آل (حل‌کننده) و مدال‌ها؛ یک بار برای هر مسیر
  course(id) {
    let c = this.cache.get(id);
    if (c) return c;
    const def = TRIAL_COURSES.find((x) => x.id === id);
    if (!def) return null;
    const doc = compileCourse(def);
    const L0 = docToLevel(doc);
    const res = validateLevel(L0);
    c = { id, def, doc, dev: res.devTime, ok: res.ok, level: L0.level, seed: L0.seed >>> 0, np: L0.platforms.length, grapple: levelAbilities(L0).grapple, times: trialMedalTimes(res.devTime), tier: TRIAL_TIERS[def.tier] };
    c.key = `S${c.seed.toString(36)}-${c.np}`; // همان کلید روح در replay.js (courseKey)
    this.cache.set(id, c);
    return c;
  }
  // مسیر بعدی (همان رده یا رده‌ی بعدی اگر باز است)
  nextOf(id) {
    const i = TRIAL_COURSES.findIndex((x) => x.id === id), n = TRIAL_COURSES[i + 1];
    return n && this.tierOpen(n.tier) ? n.id : null;
  }
  // مسابقه با کیت یکسان برای همه (بدون ارتقا) تا رکوردها قابل مقایسه باشند
  start(id, opts = {}) {
    const g = this.g, c = this.course(id);
    if (!c) return false;
    if (!this.tierOpen(c.def.tier)) { g.ui.toast(`🔒 این رده با ${fa(c.tier.need)} امتیاز مدال باز می‌شود.`); return false; }
    g.extras.pendingMods = [];
    if (opts.ghost && g.replay && g.replay.primeGhost) g.replay.primeGhost(opts.ghost.run, opts.ghost.label, opts.ghost.friend !== false);
    g.startLevel(c.level, {
      kind: 'timetrial', trialId: id, noProgress: true, mode: 'forward', noBoss: true, standardKit: true,
      makeL: () => { const L = docToLevel(c.doc); L.devTime = c.dev; return L; },
      modeLabel: '⏱️ تایم تریل', hudLabel: c.def.name,
    });
    return true;
  }
  // کیت استاندارد: سرعت و پرش پایه، پرش دوبل برای همه، بدون تمرکز (زمان را کند می‌کند) و آهنربا
  applyKit(L) {
    const g = this.g, own = g.save.data.owned || {};
    g.player.setAbilities({ speed: 0, jump: 0, doubleJump: 1, magnet: 0 }, { ...own, grapple: levelAbilities(L).grapple, focus: false });
    g.player.flags = { tricks: true, flow: true, moves: true, powerups: true };
    for (const b of g.bots.bots) g.bots.setOut(b, true);
    this.kit = true;
    this.noPowers();
    // هدف مدال مرحلهٔ عادی (الماس/طلا) جای خودش را به هدف مدال تایم تریل یا قانون چالش می‌دهد
    document.body.classList.add('tt-kit');
  }
  // قدرت‌های جادهٔ ستاره (بال، کوبش، پرش زنجیره‌ای) در کیت استاندارد خاموش‌اند تا زمان‌ها برای همه برابر باشد
  noPowers() {
    if (this.g.player) this.g.player.powers = null;
  }

  // ---------- رویدادهای مسابقه ----------
  onPrepare(L, extra) {
    const kind = extra && extra.kind;
    this.cur = null;
    this.stopT = null;
    this.hud.hidden = true;
    if (kind !== 'timetrial' && kind !== 'trend') {
      if (this.kit) { this.kit = false; this.g.applyUpgrades(); }
      document.body.classList.remove('tt-kit');
      return;
    }
    this.applyKit(L);
    if (kind !== 'timetrial') return;
    const c = this.course(extra.trialId);
    if (!c) return;
    this.cur = { c, times: c.times, pb: this.pb(c.id), hudK: -9 };
    if (c.grapple) this.g.ui.toast('⚓ این مسیر قلاب دارد؛ قلاب برای همین مسیر فعال است.', 'good');
  }
  setHud(text, warn) {
    this.hud.hidden = false;
    if (this.hud.textContent !== text) this.hud.textContent = text;
    this.hud.classList.toggle('warn', !!warn);
  }
  hideHud() { this.hud.hidden = true; }
  // هدف بعدی: بهترین مدالی که هنوز با این زمان ممکن است (فقط وقتی عوض شود متن ساخته می‌شود)
  updateHud(force) {
    const r = this.cur, t = this.g.raceTime;
    let k = -1;
    for (let i = 3; i >= 0; i--) if (t <= r.times[i]) { k = i; break; }
    if (!force && k === r.hudK) return;
    r.hudK = k;
    const pb = r.pb ? ` · رکورد ${formatTime(r.pb.t)}` : '';
    if (k < 0) this.setHud(`⏱️ بدون مدال${pb}`, true);
    else this.setHud(`${TRIAL_MEDALS[k].icon} ${TRIAL_MEDALS[k].name}: ${formatTime(r.times[k])}${pb}`, false);
  }
  onFinishing(ctx) {
    if (ctx.kind !== 'timetrial' || !this.cur) return;
    const g = this.g, r = this.cur, c = r.c, sv = this.sv;
    this.hideHud();
    ctx.noNext = true;
    ctx.modeLabel = `⏱️ تایم تریل · ${c.def.name}`;
    if (ctx.lose) { ctx.flatReward = 0; this.last = null; return; }
    const t = Math.round(ctx.time * 1000) / 1000;
    const k = trialMedalOf(t, r.times), prevM = this.bestMedal(c.id), prev = this.pb(c.id);
    const newPb = !prev || t < prev.t - 1e-4;
    let coins = 0;
    for (let j = prevM + 1; j <= k; j++) coins += TRIAL_MEDALS[j].coins;
    coins = Math.round(coins * c.tier.mul);
    ctx.flatReward = coins;
    if (newPb || k > prevM) sv.pb[c.id] = { t: newPb ? t : prev.t, m: Math.max(k, prevM), at: Date.now() };
    const save = g.save;
    // آمار و دستاوردها
    save.stat('timetrialWins', this.medalCount(0), true);
    save.stat('trialGolds', this.medalCount(2), true);
    save.stat('trialAuthors', this.medalCount(3), true);
    // عنوان نتیجه با رنگ گرادیان نوشته می‌شود؛ ایموجی در آن یک لکهٔ رنگی می‌شود، پس بدون ایموجی
    ctx.title = k >= 0 ? `مدال ${TRIAL_MEDALS[k].name}!` : 'بدون مدال؛ دوباره تلاش کن!';
    if (newPb && prev) ctx.lines.push(`🎉 رکورد شخصی تازه! (${formatTime(prev.t)} ← ${formatTime(t)})`);
    else if (newPb) ctx.lines.push('🎉 اولین رکورد تو روی این مسیر!');
    else ctx.lines.push(`⏱️ رکورد تو: ${formatTime(prev.t)}`);
    const nx = k < 3 ? k + 1 : -1;
    if (nx >= 0) ctx.lines.push(`🎯 مدال ${TRIAL_MEDALS[nx].name}: ${formatTime(r.times[nx])} (${fa((t - r.times[nx]).toFixed(2).replace('.', '٫'))} ثانیه کمتر)`);
    if (coins > 0) ctx.lines.push(`💰 پاداش مدال تازه: ${faNum(coins)} سکه`);
    else if (k >= 0) ctx.lines.push('پاداش این مدال قبلاً گرفته شده؛ مدال بالاتر جایزهٔ تازه دارد.');
    // مقایسه با دوستان
    const fr = sv.fr[c.id];
    if (Array.isArray(fr)) for (const row of fr) {
      if (!row || !(t < row.t) || row.beat) continue;
      row.beat = 1;
      save.stat('trialFriendWins', 1);
      ctx.lines.push(`🤝 از ${escapeHtml(cleanName(row.n))} جلو زدی!`);
    }
    save.save();
    // جدول مشترک (فقط نسخهٔ Claude)
    const name = cleanName(save.s.playerName) || 'تو';
    if (g.records && g.records.submitShared) g.records.submitShared([`tt:${c.id}`], { n: name, t: +t.toFixed(2), m: k >= 0 ? TRIAL_MEDALS[k].idx : 0 });
    this.last = { id: c.id, t, k, coins, newPb };
  }
  onResults(ctx, res) {
    if (ctx.kind !== 'timetrial' || !this.cur) return;
    const g = this.g, c = this.cur.c, last = this.last;
    document.getElementById('resLevel').textContent = `⏱️ تایم تریل · ${c.def.name}`;
    const md = document.getElementById('resMedal');
    md.innerHTML = '';
    const wrap = h('div', 'tt-res');
    if (last) {
      const k = last.k;
      wrap.appendChild(h('div', 'medal-badge', k >= 0 ? `${TRIAL_MEDALS[k].icon} ${TRIAL_MEDALS[k].name}` : 'بدون مدال'));
      wrap.firstChild.style.setProperty('--mc', k >= 0 ? MEDAL_COLORS[TRIAL_MEDALS[k].idx] : '#7a8399');
    }
    wrap.appendChild(this.medalRow(c, last ? last.k : -1));
    md.appendChild(wrap);
    document.getElementById('resCoinsDetail').textContent = last && last.coins ? `پاداش مدال ${faNum(last.coins)} · ضریب رده ×${fa(c.tier.mul)}` : 'پاداش هر مدال فقط یک بار داده می‌شود';
    g.ui.resultButton('📋 جدول این مسیر', () => { g.toMenu(); this.openCourse(c.id); });
    g.ui.resultButton('🤝 کد روح برای دوست', (b) => this.shareFriendCode(c.id, b));
    const nx = this.nextOf(c.id);
    if (nx) g.ui.resultButton(`▶️ ${TRIAL_COURSES.find((x) => x.id === nx).name}`, () => this.start(nx), 'primary');
  }
  onLeave() {
    this.cur = null;
    this.hideHud();
  }

  // ---------- صفحه‌ها ----------
  openList() {
    const g = this.g;
    this.view = 'list';
    g.ui.show('trials');
    g.ui.refreshCoins();
    const body = this.body;
    body.innerHTML = '';
    const pts = this.points();
    body.appendChild(h('p', 'note', `هر مسیر را تا جای ممکن سریع برو و مدال بگیر: 🥉 برنز ۱، 🥈 نقره ۲، 🥇 طلا ۳ و 🏅 سازنده ۴ امتیاز. رده‌های بعدی با امتیاز مدال باز می‌شوند. همه با کیت یکسان (بدون ارتقا) می‌دوند تا رکوردها قابل مقایسه باشند.`));
    body.appendChild(h('p', 'tt-sec', `🏅 امتیاز مدال تو: ${fa(pts)}`));
    TRIAL_TIERS.forEach((tier, ti) => {
      const open = this.tierOpen(ti);
      const sec = h('div', 'tt-sec', `<span>${tier.icon} ${tier.name}</span><small>${open ? `جایزه ×${fa(tier.mul)}` : `🔒 ${fa(tier.need)} امتیاز مدال لازم است`}</small>`);
      body.appendChild(sec);
      const grid = h('div', 'tt-grid');
      for (const def of TRIAL_COURSES.filter((x) => x.tier === ti)) {
        const p = this.pb(def.id), m = this.bestMedal(def.id);
        const card = h('button', `tt-card${open ? '' : ' lock'}`);
        card.dataset.id = def.id;
        card.innerHTML = `<span class="ic">${def.icon}</span><b>${def.name}</b><small>${p ? `⏱️ ${formatTime(p.t)}` : 'هنوز نرفته‌ای'}</small>${m >= 0 ? `<span class="md" style="background:${MEDAL_COLORS[TRIAL_MEDALS[m].idx]}">${TRIAL_MEDALS[m].icon} ${TRIAL_MEDALS[m].name}</span>` : ''}`;
        card.onclick = () => {
          g.ui.click();
          if (!open) return g.ui.toast(`🔒 «${tier.name}» با ${fa(tier.need)} امتیاز مدال باز می‌شود (الان ${fa(pts)}).`);
          this.openCourse(def.id);
        };
        grid.appendChild(card);
      }
      body.appendChild(grid);
    });
    body.appendChild(h('div', 'tt-sec', '<span>🤝 کد روح دوست</span>'));
    body.appendChild(this.importBox());
  }
  importBox() {
    const g = this.g, box = h('div', '');
    const ta = h('textarea', 'tt-in');
    ta.placeholder = 'OUJGZ:…';
    ta.setAttribute('aria-label', 'کد روح دوست');
    ta.spellcheck = false;
    const msg = h('p', 'tt-msg');
    msg.setAttribute('aria-live', 'polite');
    const go = btn('📥 افزودن به جدول', 'primary', async () => {
      g.ui.click();
      go.disabled = true;
      try {
        const r = await this.importCode(ta.value);
        msg.textContent = r.msg;
        if (r.ok) this.openCourse(r.id);
      } finally { go.disabled = false; }
    });
    const row = h('div', 'tt-row');
    row.appendChild(go);
    box.append(ta, row, msg);
    box.appendChild(h('p', 'note', 'دوستت در نتیجهٔ مسابقه «🤝 کد روح برای دوست» را می‌زند و کد را برایت می‌فرستد؛ اینجا واردش کن تا زمانش با نام «دوست: …» در جدول بیاید و با روحش مسابقه بدهی.'));
    return box;
  }
  medalRow(c, got = -1, showDev = false) {
    const row = h('div', 'tt-medals');
    const best = Math.max(got, this.bestMedal(c.id));
    TRIAL_MEDALS.forEach((m, i) => {
      const hide = i === 3 && !showDev && best < 2;
      const d = h('div', i <= got ? 'got' : '', `${m.icon} ${m.name}<b>${hide ? '؟؟؟' : formatTime(c.times[i])}</b>`);
      d.style.setProperty('--mc', MEDAL_COLORS[m.idx]);
      row.appendChild(d);
    });
    return row;
  }
  openCourse(id) {
    const g = this.g, c = this.course(id);
    if (!c) return this.openList();
    this.view = 'detail';
    this.detailId = id;
    g.ui.show('trials');
    g.ui.refreshCoins();
    const body = this.body, p = this.pb(id), m = this.bestMedal(id);
    body.innerHTML = '';
    body.appendChild(h('div', 'tt-head', `<span class="ic">${c.def.icon}</span><div><h3>${c.def.name}</h3><small class="note">${c.tier.icon} ${c.tier.name} · ${fa(c.np)} سکو${c.grapple ? ' · ⚓ قلاب' : ''}</small></div>`));
    body.appendChild(h('p', 'note', p ? `⏱️ رکورد تو: ${formatTime(p.t)}${m >= 0 ? ` · ${TRIAL_MEDALS[m].icon} ${TRIAL_MEDALS[m].name}` : ''}` : 'هنوز این مسیر را نرفته‌ای.'));
    body.appendChild(this.medalRow(c, m, m >= 2));
    const row = h('div', 'tt-row');
    row.appendChild(btn('▶️ شروع', 'primary', () => { g.ui.click(); this.start(id); }));
    const own = this.ownGhost(c);
    if (own) {
      row.appendChild(btn('👻 مسابقه با روح خودم', '', async () => {
        g.ui.click();
        const run = await g.replay.unpackRun(own.data);
        if (run && run.seed === c.seed) this.start(id, { ghost: { run, label: 'روح تو', friend: false } });
        else g.ui.toast('روح این مسیر خراب است؛ دوباره رکورد بزن.');
      }));
      row.appendChild(btn('🤝 کد روح برای دوست', '', (e) => { g.ui.click(); this.shareFriendCode(id, e.currentTarget); }));
    }
    row.appendChild(btn('‹ همهٔ مسیرها', 'ghost', () => { g.ui.click(); this.openList(); }));
    body.appendChild(row);
    // جدول: محلی (تو و دوستان) و مشترک
    const tabs = h('div', 'tt-tabs');
    const boardEl = h('div', 'tt-board');
    const tLocal = btn('📒 تو و دوستان', 'sel', () => { g.ui.click(); sel(tLocal); this.renderLocal(c, boardEl); });
    const tShared = btn('🌍 جدول همه', '', () => { g.ui.click(); sel(tShared); this.renderShared(c, boardEl); });
    const sel = (b) => { for (const x of tabs.children) x.classList.toggle('sel', x === b); };
    tabs.append(tLocal, tShared);
    body.append(tabs, boardEl);
    this.renderLocal(c, boardEl);
    body.appendChild(h('div', 'tt-sec', '<span>🤝 کد روح دوست</span>'));
    body.appendChild(this.importBox());
  }
  ownGhost(c) {
    const G = this.g.save.data.ghosts, e = G && G[c.key];
    return e && typeof e.data === 'string' && Number.isFinite(e.time) && e.seed === c.seed ? e : null;
  }
  boardRow(i, name, t, medal, cls, action) {
    const r = h('div', `r ${cls || ''}`);
    r.appendChild(h('b', '', i ? fa(i) : '🎯'));
    r.appendChild(h('span', '', escapeHtml(name)));
    if (medal >= 0) { const m = h('span', 'm', `${TRIAL_MEDALS[medal].icon} ${TRIAL_MEDALS[medal].name}`); m.style.background = MEDAL_COLORS[TRIAL_MEDALS[medal].idx]; r.appendChild(m); } else r.appendChild(h('span', ''));
    const last = h('span', '', formatTime(t));
    if (action) { last.appendChild(document.createTextNode(' ')); last.appendChild(action); }
    r.appendChild(last);
    return r;
  }
  renderLocal(c, el) {
    const g = this.g;
    el.innerHTML = '';
    const rows = [];
    const p = this.pb(c.id);
    if (p) rows.push({ n: cleanName(g.save.s.playerName) || 'تو', t: p.t, cls: 'me' });
    this.friends(c.id).forEach((f) => rows.push({ n: `دوست: ${cleanName(f.n) || 'دوست'}`, t: f.t, cls: 'fr', f }));
    rows.sort((a, b) => a.t - b.t);
    rows.forEach((r, i) => {
      let act = null;
      if (r.f && typeof r.f.d === 'string') {
        act = btn('🏁', '', async () => {
          g.ui.click();
          const run = await g.replay.unpackRun(r.f.d);
          if (run && run.seed === c.seed) this.start(c.id, { ghost: { run, label: `👻 ${cleanName(r.f.n) || 'دوست'}` } });
          else g.ui.toast('روح این دوست خراب است.');
        });
        act.setAttribute('aria-label', 'مسابقه با روح دوست');
      }
      el.appendChild(this.boardRow(i + 1, r.n, r.t, trialMedalOf(r.t, c.times), r.cls, act));
    });
    if (!rows.length) el.appendChild(h('p', 'note', 'هنوز رکوردی نیست؛ اولین نفر باش!'));
    // هدف‌ها
    el.appendChild(this.boardRow(0, `مدال ${TRIAL_MEDALS[2].name}`, c.times[2], 2, 'tg'));
  }
  async renderShared(c, el) {
    const g = this.g;
    el.innerHTML = '';
    el.appendChild(h('p', 'note', '⏳ در حال خواندن…'));
    const list = g.records && g.records.sharedTop ? await g.records.sharedTop(`tt:${c.id}`) : null;
    if (!el.isConnected) return;
    el.innerHTML = '';
    if (!list) { el.appendChild(h('p', 'note', 'جدول مشترک فقط در نسخهٔ Claude هست؛ اینجا با «کد روح دوست» زمان‌ها را مقایسه کن.')); return; }
    if (!list.length) { el.appendChild(h('p', 'note', 'هنوز رکوردی ثبت نشده.')); return; }
    list.forEach((r, i) => el.appendChild(this.boardRow(i + 1, r.n, r.t, trialMedalOf(r.t, c.times), r.me ? 'me' : '')));
  }

  // ---------- کد روح دوست (OUJG با مسیر «T:شناسه») ----------
  async friendCode(id) {
    const g = this.g, c = this.course(id);
    if (!c) return null;
    let e = this.ownGhost(c);
    // روح تازه شاید هنوز ذخیره نشده باشد (فشرده‌سازی ناهمگام است)
    if (!e && g.replay && g.replay.lastRun && g.replay.lastRun.seed === c.seed && this.pb(id) && Math.abs(g.replay.lastRun.time - this.pb(id).t) < 0.05) {
      const data = await g.replay.packRun(g.replay.lastRun, { rivals: false });
      e = { data, time: g.replay.lastRun.time };
    }
    if (!e || e.data.length > MAX_GHOST_CHARS) return null;
    return packData('OUJG', { course: `T:${id}`, name: cleanName(g.save.s.playerName) || 'دوست', time: Math.round(e.time * 1000) / 1000, data: e.data });
  }
  async shareFriendCode(id, b) {
    const g = this.g;
    if (b) b.disabled = true;
    try {
      const code = await this.friendCode(id);
      if (!code) return g.ui.toast('روحی برای این مسیر نیست؛ اول یک بار تا خط پایان برو.');
      const def = TRIAL_COURSES.find((x) => x.id === id);
      const msg = `⏱️ رکورد من در «${def.name}» (پارکور اوج): ${formatTime(this.pb(id) ? this.pb(id).t : 0)} — بیا رکوردم را بشکن! (حالت‌ها ← تایم تریل ← کد روح دوست)`;
      const ok = await shareText(`${g.i18n ? g.i18n.t(msg) : msg}\n${code}`);
      g.ui.toast(ok ? '📤 کد روح آماده شد؛ برای دوستت بفرست.' : 'کپی نشد؛ دوباره امتحان کن.', ok ? 'good' : '');
    } finally {
      if (b) b.disabled = false;
    }
  }
  async importCode(str) {
    const m = /OUJG[ZJ]:[A-Za-z0-9_-]+/.exec(String(str || '').replace(/\s+/g, ''));
    const obj = m && m[0].length < 400000 ? await unpackData('OUJG', m[0]) : null;
    if (!obj || typeof obj !== 'object' || typeof obj.course !== 'string') return { ok: false, msg: 'کد روح معتبر نیست.' };
    if (!obj.course.startsWith('T:')) {
      // کد روح مسیرهای عادی: همان ورود صفحهٔ روح‌ها
      return this.g.replay ? this.g.replay.importGhostCode(m[0]) : { ok: false, msg: 'کد روح معتبر نیست.' };
    }
    return this.importFriendObj(obj);
  }
  // obj = { course: 'T:id', name, time, data }؛ همه‌چیز اعتبارسنجی می‌شود
  async importFriendObj(obj, race = false) {
    const g = this.g, bad = { ok: false, msg: 'کد روح معتبر نیست.' };
    const id = friendCourseId(obj), c = id && this.course(id);
    if (!c) return { ok: false, msg: 'این کد مال مسیری است که در نسخهٔ تو نیست.' };
    if (obj.data.length > MAX_GHOST_CHARS || !g.replay) return bad;
    const run = await g.replay.unpackRun(obj.data);
    if (!run || run.seed !== c.seed) return { ok: false, msg: 'این روح مال نسخهٔ دیگری از این مسیر است.' };
    if (!friendRunOk(run, c.seed, c.dev)) return bad;
    const n = cleanName(obj.name) || 'دوست';
    const list = this.friends(id).filter((r) => r.n !== n);
    list.push({ n, t: Math.round(run.time * 1000) / 1000, at: Date.now(), d: obj.data });
    list.sort((a, b) => a.t - b.t);
    this.sv.fr[id] = list.slice(0, MAX_FRIEND_ROWS);
    // فقط چند روح دوست دادهٔ کامل دارند (تازه‌ترها)
    const all = [];
    for (const k of Object.keys(this.sv.fr)) for (const r of this.friends(k)) if (typeof r.d === 'string') all.push(r);
    all.sort((a, b) => (b.at || 0) - (a.at || 0)).slice(MAX_FRIEND_GHOSTS).forEach((r) => delete r.d);
    g.save.save();
    if (race) this.start(id, { ghost: { run, label: `👻 ${n}` } });
    else if (g.ui.screen !== 'trials') this.openCourse(id);
    return { ok: true, id, msg: `✅ زمان ${n} در «${c.def.name}» به جدول اضافه شد.` };
  }
}
