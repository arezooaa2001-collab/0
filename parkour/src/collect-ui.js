// رابط «🎁 گنجینه»: زبانه‌های صندوقچه‌ها / آلبوم / لقب‌ها / تورنمنت، پویانمایی باز شدن صندوقچه
// (لرزش ← انفجار نور ← نمایش جایزه‌ها با رنگ کمیابی) و کارت برچسب. همهٔ متن‌ها فارسی و راست‌به‌چپ.
import * as L0 from './collect-logic.js';
import { CHESTS, CHEST_IDS, STICKERS, ALBUM_PAGES, RARITY, TITLES, TOURNEY, LEAGUES, KEYS } from './collect-data.js';
import { STORY_CHAPTERS } from './story-data.js';
import { POWERUPS } from './progression-data.js';
import { describeReward } from './progression-logic.js';
import { THEMES, EVENT_THEMES, MODES } from './config.js';
import { fa, faNum, formatTime, escapeHtml } from './util.js';

const $ = (id) => document.getElementById(id);
const TABS = [['chests', 'صندوقچه‌ها'], ['album', 'آلبوم'], ['titles', 'لقب‌ها'], ['tour', 'تورنمنت']];
const THEME_NAME = Object.fromEntries([...THEMES, ...EVENT_THEMES].map((t) => [t.id, t.name]));
const SEASON_NAME = { spring: 'بهار', summer: 'تابستان', autumn: 'پاییز', winter: 'زمستان' };
const PAGE_BY_ID = Object.fromEntries(ALBUM_PAGES.map((p) => [p.id, p]));
// راه گرفتن برچسب‌های ویژه (بدون صندوقچه)
const STAT_HOW = {
  wins: 'در یک مسابقه اول شو', duelWins: 'یک دوئل را ببر', wallruns: 'روی دیوار بدو', grapples: 'از قلاب استفاده کن', ziplines: 'با زیپ‌لاین برو',
  swings: 'از میلهٔ تاب بپر', hangs: 'از لبه آویزان شو', rolls: 'موقع فرود غلت بزن', vaults: 'از روی مانع بپر', tricks: 'یک حرکت نمایشی انجام بده',
  tricksPerfect: 'یک حرکت نمایشی را بی‌نقص فرود بیا', overdrives: 'نوار جریان را پر کن و فوق‌سرعت بگیر', bossWins: 'غول مرحلهٔ ۵۰ را شکست بده', chaseWins: 'در حالت تعقیب از پهپاد فرار کن',
};
// شرط لقب‌های آماری (متن مأموریت‌های روزانه هر جا یکی بود)
const TITLE_HOW = {
  wallruns: '{n} بار روی دیوار بدو', chaseWins: 'در حالت تعقیب {n} بار برنده شو', tricks: '{n} حرکت نمایشی انجام بده', tricksPerfect: '{n} حرکت نمایشی را بی‌نقص فرود بیا',
  grapples: '{n} بار از قلاب استفاده کن', swings: '{n} بار از میلهٔ تاب بپر', ziplines: '{n} بار با زیپ‌لاین برو', bossWins: '{n} غول را شکست بده', wins: 'در {n} مسابقه اول شو',
  falls: '{n} بار بیفت و باز بلند شو', levelsCompleted: '{n} مرحله را تمام کن', loginStreak: '{n} روز پشت سر هم بازی کن', dailyDone: '{n} چالش روزانه را تمام کن',
  keysFound: '{n} کلید گنج پیدا کن', keysGold: '{n} کلید طلایی پیدا کن', stickers: '{n} برچسب جمع کن', splitRecords: '{n} بار رکورد زمان‌های میانی را بشکن',
  tourWins: 'در تورنمنت هفتگی نفر اول شو', tourLeague: 'در تورنمنت به لیگ افسانه برس',
};
const SVG = {
  pomegranate: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M25 9h14l-2 7 6-5-1 9H22l-1-9 6 5z" fill="#8a1d2c"/><circle cx="32" cy="38" r="22" fill="#d81b47"/><circle cx="24" cy="30" r="7" fill="#ff7896" opacity=".5"/><path d="M19 45c7 6 19 6 26 0" stroke="#7a0c24" stroke-width="3" fill="none" stroke-linecap="round"/></svg>',
};
// «نفر ۳ از ۲۱ در لیگ طلا · ⬆️ صعود به لیگ الماس · 🎁 ۱ × کلید طلایی» (کارت و پیام پایان هفته)
export function weekResultText(r, head) {
  const parts = [head];
  if (r.move > 0) parts.push(`⬆️ صعود به ${LEAGUES[r.to].name}`);
  else if (r.move < 0) parts.push(`⬇️ برگشت به ${LEAGUES[r.to].name}`);
  if (r.tier) parts.push(`🎁 ${fa(r.count)} × ${CHESTS[r.tier].key}`);
  return parts.join(' · ');
}
const stkIcon = (s) => (s.svg ? SVG[s.svg] : escapeHtml(s.icon));
const chestHtml = (tier, cls = '') => `<div class="collect-chest t-${tier} ${cls}" aria-hidden="true"><i class="gl"></i><i class="bd"></i><i class="ld"></i><i class="lk"></i></div>`;
const rarityPill = (r) => `<span class="collect-rar r-${r}">${RARITY[r].name}</span>`;

export class CollectUI {
  constructor(ctl) {
    this.ctl = ctl;
    this.g = ctl.g;
    this.tab = 'chests';
    this.page = 0;
    this.timers = [];
    const css = document.createElement('style');
    css.id = 'collect-style';
    css.textContent = CSS;
    document.head.appendChild(css);
    const ui = this.g.ui;
    this.body = ui.addScreen('treasure', '🎁 گنجینه', { wide: true, coins: true, tabs: true });
    this.tabsEl = $('treasureTabs');
    this.tabsEl.onclick = (e) => {
      const t = e.target.closest('.tab');
      if (!t) return;
      ui.click();
      this.tab = t.dataset.tab;
      this.render();
    };
    this.body.onclick = (e) => this.onAct(e);
    this.body.addEventListener('pointerdown', (e) => this.swipeStart(e));
    this.body.addEventListener('pointerup', (e) => this.swipeEnd(e));
    ui.menuButton('btnTreasure', '🎁 گنجینه<i class="collect-dot" aria-hidden="true"></i>', () => this.open());
    // دکمهٔ «بازگشت» اندروید و Esc اول پنجره‌های این ماژول را می‌بندند
    const back = this.g.onBack.bind(this.g);
    this.g.onBack = () => (this.closeTop() ? true : back());
    addEventListener('keydown', (e) => { if (e.code === 'Escape' && this.closeTop()) e.stopPropagation(); });
  }
  get c() { return this.ctl.c; }
  open(tab) {
    if (tab) this.tab = tab;
    this.lastWeek = null;
    this.g.ui.show('treasure');
    this.g.ui.refreshCoins();
    this.render();
  }
  // بستن بالاترین پنجرهٔ باز این ماژول؛ true اگر چیزی بسته شد
  closeTop() {
    if ($('collectStk')) { $('collectStk').remove(); return true; }
    if ($('collectOpen')) { this.finishOpen(true); return true; }
    return false;
  }
  render() {
    // نشان منو هم render را صدا می‌زند؛ ساختن صفحه (مثلاً حساب نتیجهٔ هفته) نباید وسط خودش دوباره ساخته شود
    if (this.g.ui.screen !== 'treasure' || this.busy) return;
    this.busy = true;
    try { this.draw(); } finally { this.busy = false; }
    if (this.tab === 'tour') this.fillTour();
  }
  draw() {
    const k = this.ctl.claimable();
    const dot = { chests: k.keys > 0, album: k.pages.length > 0 || k.stickers > 0, titles: k.titles, tour: k.tour };
    this.tabsEl.innerHTML = TABS.map(([id, name]) => `<button class="tab${id === this.tab ? ' active' : ''}" data-tab="${id}">${name}${dot[id] ? '<i class="collect-dot on"></i>' : ''}</button>`).join('');
    const html = { chests: () => this.htmlChests(), album: () => this.htmlAlbum(), titles: () => this.htmlTitles(), tour: () => this.htmlTour() };
    this.body.innerHTML = (html[this.tab] || html.chests)();
    if (this.tab === 'titles' && this.c.titleNew) { this.c.titleNew = false; this.g.save.save(); this.ctl.badge(); }
  }
  onAct(e) {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = b.dataset.act, ui = this.g.ui;
    if (act !== 'open') ui.click();
    if (act === 'open') this.openChest(b.dataset.tier);
    else if (act === 'pg') this.flip(+b.dataset.d);
    else if (act === 'page') this.goPage(+b.dataset.i);
    else if (act === 'stk') this.showSticker(b.dataset.id);
    else if (act === 'claim') this.claim(b.dataset.page);
    else if (act === 'title') this.pickTitle(b.dataset.id);
    else if (act === 'tour') this.ctl.startTournament();
  }

  // ---------- صندوقچه‌ها ----------
  htmlChests() {
    const c = this.c, st = this.g.save.data.stats2 || {};
    if (!this.g.save.lab('keys')) return '<p class="note collect-off">🧪 «کلید و صندوقچهٔ گنج» در تنظیمات ← آزمایشگاه خاموش است. کلیدهایی که داری سر جایشان می‌مانند.</p>';
    const cards = CHEST_IDS.map((t) => {
      const C = CHESTS[t], n = c.keys[t];
      const odds = [C.extraSticker ? `${fa(C.stickers)} تا ${fa(C.stickers + 1)} برچسب` : `${fa(C.stickers)} برچسب`, 'سکه', C.token >= 0.5 ? 'ژتون قدرتی' : C.token ? 'شانس ژتون' : '', C.insight >= 1 ? 'بینش' : C.insight ? 'شانس بینش' : '', C.cosmetic ? 'شانس آیتم ظاهری' : ''].filter(Boolean).join(' · ');
      return `<div class="collect-ccard t-${t}${n ? ' ready' : ''}">
        ${chestHtml(t, n ? 'idle' : '')}
        <b>${C.name}</b>
        <span class="collect-keys">🗝️ ×${fa(n)} <small>${C.key}</small></span>
        <small class="collect-odds">${odds}</small>
        <button class="btn small${n ? ' primary' : ''}" data-act="open" data-tier="${t}"${n ? '' : ' disabled'}>${n ? 'باز کن!' : 'کلید نداری'}</button>
      </div>`;
    }).join('');
    return `<div class="collect-chests">${cards}</div>
      <p class="note">🗝️ حدود یک‌سوم مسیرها یک کلید پنهان دارند: بالای پرش‌های بلند، کنار طناب‌ها یا روی پله‌های میانبر مخفی. وقتی کلیدی در مسیر هست، چیپ «🗝️ کلید پنهان» بالای صفحه روشن می‌شود. روزی تا ${fa(KEYS.perDay)} کلید.</p>
      <div class="collect-stats"><span class="pill"><small>کلیدهای پیدا شده</small><b>${faNum(st.keysFound || 0)}</b></span><span class="pill"><small>صندوقچه‌های باز شده</small><b>${faNum(c.opened)}</b></span><span class="pill"><small>گرد برچسب</small><b>✨ ${faNum(c.dust)}</b></span></div>`;
  }
  openChest(tier) {
    if ($('collectOpen')) return;
    const items = this.ctl.openChest(tier);
    if (!items) return;
    this.g.ui.refreshCoins();
    const ov = document.createElement('div');
    ov.id = 'collectOpen';
    ov.className = `overlay collect-open t-${tier}`;
    const parts = Array.from({ length: 26 }, (_, i) => {
      const a = (i / 26) * Math.PI * 2 + Math.random() * 0.3, d = 110 + Math.random() * 120;
      return `<i style="--x:${(Math.cos(a) * d).toFixed(0)}px;--y:${(Math.sin(a) * d - 30).toFixed(0)}px;--d:${(Math.random() * 0.15).toFixed(2)}s"></i>`;
    }).join('');
    ov.innerHTML = `<div class="collect-stage" role="dialog" aria-label="${CHESTS[tier].name}">
      <h2 class="collect-otitle">${CHESTS[tier].name}</h2>
      <div class="collect-cwrap"><i class="collect-rays"></i><i class="collect-flash"></i><div class="collect-scale">${chestHtml(tier, 'shake')}</div><div class="collect-burst">${parts}</div></div>
      <div class="collect-loot"></div>
      <div class="collect-actions" hidden><button class="btn primary" data-act="done">عالی!</button>${this.c.keys[tier] > 0 ? `<button class="btn" data-act="again">یکی دیگر (${fa(this.c.keys[tier])} 🗝️)</button>` : ''}</div>
      <small class="collect-skip">برای دیدن سریع جایزه‌ها لمس کن</small>
    </div>`;
    ov.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (b) { this.g.ui.click(); this.finishOpen(true); if (b.dataset.act === 'again') this.openChest(tier); return; }
      this.finishOpen(false);
    };
    $('ui').appendChild(ov);
    this.opening = { ov, tier, items, shown: 0 };
    const quick = this.g.save.s.reduceMotion;
    const A = this.g.audio;
    if (!quick) for (let i = 0; i < 6; i++) this.later(i * 140, () => this.sound('wheelTick'));
    this.later(quick ? 50 : 950, () => this.burst());
    items.forEach((_, i) => this.later((quick ? 150 : 1350) + i * (quick ? 60 : 380), () => this.reveal()));
    this.later((quick ? 200 : 1400) + items.length * (quick ? 60 : 380), () => this.revealed());
    if (A && A.tone && !quick) [196, 247, 294].forEach((f, i) => A.tone(f, 0.12, 'q', 0.05, 0, i * 0.28));
  }
  later(ms, fn) { this.timers.push(setTimeout(fn, ms)); }
  sound(n) { const a = this.g.audio; if (a && a[n]) a[n](); }
  burst() {
    const o = this.opening;
    if (!o || o.burst) return;
    o.burst = true;
    o.ov.classList.add('open');
    o.ov.querySelector('.collect-chest').classList.replace('shake', 'open');
    this.sound('wheelWin');
    if (this.g.a11y && this.g.a11y.haptics) this.g.a11y.haptics.play('win');
  }
  reveal() {
    const o = this.opening;
    if (!o || o.shown >= o.items.length) return;
    const it = o.items[o.shown++];
    const card = document.createElement('div');
    card.className = `collect-card r-${it.rarity}`;
    card.innerHTML = this.lootHtml(it);
    o.ov.querySelector('.collect-loot').appendChild(card);
    this.sound(it.rarity === 'epic' || it.rarity === 'legendary' ? 'achievement' : it.k === 'coins' ? 'buy' : 'coin');
  }
  revealed() {
    const o = this.opening;
    if (!o) return;
    while (o.shown < o.items.length) this.reveal();
    o.ov.classList.add('revealed');
    o.ov.querySelector('.collect-actions').hidden = false;
  }
  // close=false: لمس وسط پویانمایی فقط آن را تمام می‌کند (همهٔ جایزه‌ها دیده می‌شوند)؛ close=true پنجره را می‌بندد
  finishOpen(close) {
    const o = this.opening;
    if (!o) return;
    if (!close && !o.ov.classList.contains('revealed')) {
      this.timers.forEach(clearTimeout);
      this.timers = [];
      this.burst();
      this.revealed();
      return;
    }
    if (!close) return;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    o.ov.remove();
    this.opening = null;
    this.g.ui.refreshCoins();
    this.render();
  }
  lootHtml(it) {
    const R = RARITY[it.rarity] || RARITY.common;
    if (it.k === 'coins') return `<span class="ic"><i class="coin-ic big"></i></span><b>+${faNum(it.n)} سکه</b><small>${R.name}</small>`;
    if (it.k === 'sticker') {
      const s = L0.STICKER_BY_ID[it.id];
      return `<span class="ic collect-stk">${stkIcon(s)}</span><b>${s.name}</b><small>${it.dup ? `تکراری ← +${fa(it.dust)} گرد` : `برچسب تازه! · ${R.name}`}</small>`;
    }
    if (it.k === 'token') { const p = POWERUPS.find((x) => x.id === it.id) || {}; return `<span class="ic">${p.icon || '🎟️'}</span><b>ژتون ${p.name || ''}</b><small>${R.name}</small>`; }
    if (it.k === 'insight') return `<span class="ic">💡</span><b>+${fa(it.n)} بینش</b><small>${R.name}</small>`;
    if (it.k === 'cosmetic') return `<span class="ic">👕</span><b>${escapeHtml(it.text || '')}</b><small>آیتم ظاهری · ${R.name}</small>`;
    return `<span class="ic">✨</span><b>+${fa(it.n)} گرد برچسب</b><small>${R.name}</small>`;
  }

  // ---------- آلبوم ----------
  htmlAlbum() {
    const c = this.c, pg = ALBUM_PAGES[this.page], pr = L0.pageProgress(c, pg.id);
    const chips = ALBUM_PAGES.map((p, i) => {
      const q = L0.pageProgress(c, p.id);
      return `<button class="collect-pchip${i === this.page ? ' on' : ''}${q.done ? ' done' : ''}" data-act="page" data-i="${i}">${p.icon} ${p.name} <small>${fa(q.have)}/${fa(q.total)}</small>${q.done && !q.claimed ? '<i class="collect-dot on"></i>' : ''}</button>`;
    }).join('');
    const slots = L0.pageStickers(pg.id).map((s, i) => {
      const got = !!c.stickers[s.id], fresh = c.newStk.includes(s.id);
      return `<button class="collect-slot r-${s.rarity} ${got ? 'got' : 'miss'}" data-act="stk" data-id="${s.id}" style="--rot:${((i * 37) % 11) - 5}deg" aria-label="${s.name}"><span class="collect-stk">${stkIcon(s)}</span><small>${s.name}</small>${fresh ? '<em>تازه</em>' : ''}${got && c.stickers[s.id] > 1 ? `<i class="n">×${fa(c.stickers[s.id])}</i>` : ''}</button>`;
    }).join('');
    const rw = describeReward(L0.pageReward(pg.id, this.g.save.data.maxLevel));
    const t = L0.TITLE_BY_ID[pg.title];
    const foot = pr.claimed ? '<span class="collect-ok">✓ جایزهٔ این صفحه را گرفتی</span>'
      : pr.done ? `<button class="btn small primary" data-act="claim" data-page="${pg.id}">🎁 دریافت جایزهٔ صفحه</button>`
        : `<small class="collect-muted">کامل کردن صفحه: ${rw} + لقب «${t.icon} ${t.name}»</small>`;
    const all = L0.albumDone(c), allClaimed = c.pages.includes('album');
    const album = allClaimed ? '' : all ? `<button class="btn primary" data-act="claim" data-page="album">🏆 دریافت جایزهٔ آلبوم کامل</button>`
      : `<p class="note">📚 کل آلبوم را کامل کن: ${describeReward(L0.pageReward('album', this.g.save.data.maxLevel))} + لقب «📚 افسانهٔ آلبوم»</p>`;
    const anim = this.flipDir ? ` in-${this.flipDir > 0 ? 'next' : 'prev'}` : '';
    this.flipDir = 0;
    return `<div class="collect-ahead"><b>📒 ${fa(L0.ownedCount(c))} از ${fa(STICKERS.length)} برچسب</b><span class="pill"><small>گرد برچسب</small><b>✨ ${faNum(c.dust)}</b></span></div>
      <div class="collect-pchips">${chips}</div>
      <div class="collect-page${anim}">
        <h3 class="collect-ph">${pg.icon} ${pg.name} <small>${fa(pr.have)} از ${fa(pr.total)}</small></h3>
        <div class="collect-grid">${slots}</div>
        <div class="collect-pfoot">${foot}</div>
      </div>
      <div class="collect-pnav"><button class="btn small" data-act="pg" data-d="-1"${this.page ? '' : ' disabled'}>› صفحهٔ قبل</button><span>${fa(this.page + 1)} / ${fa(ALBUM_PAGES.length)}</span><button class="btn small" data-act="pg" data-d="1"${this.page < ALBUM_PAGES.length - 1 ? '' : ' disabled'}>صفحهٔ بعد ‹</button></div>
      ${album}
      <p class="note">تکراری‌های صندوقچه خودکار گرد برچسب می‌شوند؛ با گرد هر برچسبی را که نداری بساز. برچسب‌های ویژه را با کارهای خاص هم می‌گیری (برچسب را لمس کن).</p>`;
  }
  flip(d) { this.goPage(this.page + d); }
  goPage(i) {
    i = Math.max(0, Math.min(ALBUM_PAGES.length - 1, i));
    if (i === this.page) return;
    this.flipDir = i > this.page ? 1 : -1;
    this.page = i;
    this.render();
  }
  // ورق زدن با کشیدن انگشت روی صفحهٔ آلبوم (راست‌به‌چپ: کشیدن به راست = صفحهٔ بعد)
  swipeStart(e) { this.sw = this.tab === 'album' && e.target.closest('.collect-page') ? { x: e.clientX, y: e.clientY } : null; }
  swipeEnd(e) {
    const s = this.sw;
    this.sw = null;
    if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) this.flip(dx > 0 ? 1 : -1);
  }
  showSticker(id) {
    const s = L0.STICKER_BY_ID[id], c = this.c;
    if (!s) return;
    const n = c.stickers[id] || 0, cost = L0.craftCost(id), R = RARITY[s.rarity];
    const i = c.newStk.indexOf(id);
    if (i >= 0) { c.newStk.splice(i, 1); this.g.save.save(); this.ctl.badge(); }
    const ov = document.createElement('div');
    ov.id = 'collectStk';
    ov.className = 'overlay';
    ov.innerHTML = `<div class="card collect-scard r-${s.rarity}" role="dialog" aria-label="${s.name}">
      <div class="collect-big ${n ? 'got' : 'miss'}"><span class="collect-stk">${stkIcon(s)}</span></div>
      <h3>${s.name}</h3>
      <div class="collect-row">${rarityPill(s.rarity)}<span class="pill"><small>${PAGE_BY_ID[s.page].icon} ${PAGE_BY_ID[s.page].name}</small></span></div>
      ${n ? `<p class="collect-cap">«<span>${s.cap}</span>»</p><p class="note">${n > 1 ? `<span>${fa(n)} تا داری</span> · ` : ''}<span>هر تکراری = ${fa(R.dust)} گرد برچسب</span></p>` : `<p class="note">🔍 ${this.howText(s)}</p>`}
      <div class="res-buttons">${n ? '' : `<button class="btn primary" data-act="craft"${c.dust >= cost ? '' : ' disabled'}>✨ ساختن با ${faNum(cost)} گرد</button>`}<button class="btn ghost" data-act="close">بستن</button></div>
      ${n || c.dust >= cost ? '' : `<small class="collect-muted">گرد تو: ${faNum(c.dust)} از ${faNum(cost)}</small>`}
    </div>`;
    ov.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (e.target === ov || (b && b.dataset.act === 'close')) { this.g.ui.click(); ov.remove(); return; }
      if (b && b.dataset.act === 'craft' && !b.disabled) {
        if (this.ctl.craft(id)) { this.sound('buy'); this.g.ui.toast(`✨ برچسب «${s.name}» ساخته شد!`, 'gold'); ov.remove(); this.showSticker(id); this.render(); }
      }
    };
    $('ui').appendChild(ov);
  }
  howText(s) {
    const h = s.how;
    if (!h) return 'از صندوقچه‌ها می‌آید (صندوقچهٔ طلایی شانس برچسب کمیاب بیشتری دارد).';
    if (h.stat) return STAT_HOW[h.stat] || 'یک کار ویژه انجام بده';
    if (h.theme) return `یک مسابقه را در «${THEME_NAME[h.theme] || h.theme}» تمام کن.`;
    if (h.season) return `در فصل ${SEASON_NAME[h.season]} یک مسابقه را تمام کن.`;
    if (h.story) { const ch = STORY_CHAPTERS.find((x) => x.id === h.story); return `رویارویی پایانی «${ch ? ch.title : ''}» را در داستان ببر.`; }
    return '';
  }
  claim(page) {
    const text = this.ctl.claimPage(page);
    if (!text) return;
    this.sound('levelUp');
    this.g.ui.toast(page === 'album' ? `🎁 جایزهٔ آلبوم کامل: ${text}` : `🎁 جایزهٔ صفحهٔ «${PAGE_BY_ID[page].name}»: ${text}`, 'gold');
    this.g.ui.refreshCoins();
    this.render();
  }

  // ---------- لقب‌ها ----------
  htmlTitles() {
    const c = this.c, st = this.ctl.titleState();
    const name = escapeHtml(this.g.displayName ? this.g.displayName() : this.g.save.s.playerName || 'تو');
    const cur = this.ctl.displayTitle();
    const list = TITLES.map((t, i) => [t, i, L0.titleUnlocked(t, st)]).sort((a, b) => (b[2] - a[2]) || a[1] - b[1]);
    const cards = list.map(([t, , ok]) => {
      const p = ok ? null : L0.titleProgress(t, st);
      return `<button class="collect-tcard${ok ? '' : ' lock'}${c.title === t.id && ok ? ' sel' : ''}" data-act="title" data-id="${t.id}"><span class="ic">${ok ? t.icon : '🔒'}</span><b>${t.name}</b><small>${ok ? (c.title === t.id ? '✓ انتخاب شده' : 'انتخاب کن') : this.titleHow(t)}</small>${p ? `<span class="collect-bar"><i style="width:${Math.round((100 * p[0]) / p[1])}%"></i></span>` : ''}</button>`;
    }).join('');
    return `<div class="collect-tnow"><small>نام تو در نتایج و شروع مسابقه</small><div><b>${name}</b>${cur ? `<span class="collect-ttl">${escapeHtml(cur)}</span>` : '<span class="collect-muted">بدون لقب</span>'}</div>${cur ? '<button class="btn small ghost" data-act="title" data-id="">بدون لقب</button>' : ''}</div>
      <p class="note">🏅 ${fa(st ? L0.unlockedTitles(st).length : 0)} از ${fa(TITLES.length)} لقب باز است. لقب‌ها از آمار، صفحه‌های آلبوم، داستان، تورنمنت و تولد دوباره باز می‌شوند.</p>
      <div class="collect-tgrid">${cards}</div>`;
  }
  titleHow(t) {
    const k = t.cond;
    if (k.stat) return (TITLE_HOW[k.stat] || '{n}').replace('{n}', faNum(k.gte));
    if (k.prestige) return `${fa(k.prestige)} بار تولد دوباره`;
    if (k.page) return `صفحهٔ «${PAGE_BY_ID[k.page].name}» آلبوم را کامل کن`;
    if (k.album) return 'همهٔ برچسب‌های آلبوم را جمع کن';
    if (k.story) { const ch = STORY_CHAPTERS.find((x) => x.id === k.story); return `«${ch ? ch.title : ''}» را در داستان تمام کن`; }
    return '';
  }
  pickTitle(id) {
    const t = L0.TITLE_BY_ID[id];
    if (id && (!t || !L0.titleUnlocked(t, this.ctl.titleState()))) { this.g.ui.toast(`🔒 ${t ? this.titleHow(t) : ''}`); return; }
    this.ctl.setTitle(id);
    if (id) this.g.ui.toast(`🏅 لقب تو: ${t.icon} ${t.name}`, 'good');
    this.render();
  }

  // ---------- تورنمنت ----------
  htmlTour() {
    const i = this.ctl.tourInfo(), T = TOURNEY, lg = i.leagueDef;
    if (i.locked) return `<div class="collect-hero"><h3 class="collect-h">🏆 تورنمنت هفتگی</h3><p class="note">🔒 تورنمنت بعد از رد کردن مرحلهٔ ${fa(T.unlockLevel)} باز می‌شود. هر هفته یک مسیر برای همه، سه تلاش رسمی در روز و لیگ‌هایی از برنز تا افسانه!</p></div>`;
    const mode = MODES.find((m) => m.id === i.mode) || MODES[0];
    const pips = Array.from({ length: T.runsPerDay }, (_, k) => `<i class="${k < T.runsPerDay - i.runsLeft ? 'used' : ''}"></i>`).join('');
    // نتیجهٔ هفتهٔ قبل: تا وقتی این صفحه باز است دیده می‌شود (در ذخیره یک بار «دیده شد» ثبت می‌شود)
    const p = (this.lastWeek = i.pending || this.lastWeek);
    const last = p ? `<div class="collect-last"><b>🗓️ نتیجهٔ هفتهٔ گذشته</b><span>${weekResultText(p, `نفر ${fa(p.rank)} از ${fa(p.n)} در ${LEAGUES[p.from].name}`)}</span></div>` : '';
    const hist = i.hist.length ? `<div class="collect-hist">${i.hist.slice(0, 6).map((h) => `<span class="pill"><small>${fa(h.w.split('-W')[1] || '')}</small>${LEAGUES[h.l] ? LEAGUES[h.l].icon : ''} ${fa(h.r)}${h.m > 0 ? '⬆️' : h.m < 0 ? '⬇️' : ''}</span>`).join('')}</div>` : '';
    const lbl = i.runsLeft ? `شروع تلاش رسمی (${fa(i.runsLeft)} از ${fa(T.runsPerDay)} مانده)` : 'تمرین روی مسیر هفته';
    return `<div class="collect-hero" style="--lc:${lg.color}">
        <div class="collect-row"><span class="pill"><span>📅 هفتهٔ ${fa(i.week.week)}</span><small>${this.weekRange(i.week)}</small></span><span class="pill"><small>پایان تا</small> ${L0.untilWeekEnd()}</span></div>
        <div class="collect-league"><span class="ic">${lg.icon}</span><div><b>${lg.name}</b><small>${i.league > 0 ? `${fa(T.promote)} نفر اول صعود می‌کنند و ${fa(T.demote)} نفر آخر سقوط` : `${fa(T.promote)} نفر اول صعود می‌کنند`}</small></div></div>
        <div class="collect-facts">
          <div><small>مسیر این هفته</small><b>مرحلهٔ ${fa(i.level)} · ${mode.icon} ${mode.name}</b></div>
          <div><small>بهترین زمان تو</small><b dir="ltr">${i.best ? formatTime(i.best) : '—'}</b></div>
          <div><small>تلاش‌های رسمی امروز</small><b class="collect-pips">${pips}</b></div>
        </div>
        ${i.fallback ? `<p class="note collect-warn">⚠️ حالت مسیر این هفته («${(MODES.find((m) => m.id === i.officialMode) || mode).name}») هنوز برایت باز نیست؛ رو به جلو می‌روی.</p>` : ''}
        <button class="btn primary big collect-go" data-act="tour"><span class="play-ic">▶</span><span><b>${lbl}</b><small>بدون اثر روی پیشرفت مراحل</small></span></button>
        <p class="note"><span>همهٔ بازیکن‌ها این هفته دقیقاً همین مسیر را می‌روند. هر روز ${fa(T.runsPerDay)} شروع رسمی داری و هر شروع یک تلاش حساب می‌شود؛ بهترین زمانت در جدول می‌نشیند.</span> <span>📋 کد مسیر:</span> <b dir="ltr">${i.code}</b></p>
      </div>
      ${last}
      <h3 class="collect-sub">📊 جدول ${lg.name}</h3>
      <div class="collect-lg" id="collectLg"><p class="note">در حال آماده‌سازی جدول…</p></div>
      <p class="note">🎁 جایزهٔ پایان هفته: ${CHESTS[CHEST_IDS[lg.chest]].key} برای هر شرکت‌کننده، سه نفر اول یک درجه بهتر و نفر اول دو کلید.</p>
      ${hist}`;
  }
  // بازهٔ هفته به تقویم شمسی (در حالت انگلیسی، میلادی)
  weekRange(wk) {
    try {
      const en = this.g.i18n && this.g.i18n.lang === 'en';
      const f = new Intl.DateTimeFormat(en ? 'en' : 'fa-IR-u-ca-persian', { day: 'numeric', month: en ? 'short' : 'long' });
      const d = (k) => { const [y, m, dd] = k.split('-').map(Number); return new Date(y, m - 1, dd, 12); };
      return en ? `${f.format(d(wk.start))} – ${f.format(d(wk.end))}` : `${f.format(d(wk.start))} تا ${f.format(d(wk.end))}`;
    } catch (e) { return `${fa(wk.start)} تا ${fa(wk.end)}`; }
  }
  // جدول بعد از نمایش صفحه پر می‌شود: ساختن مسیر هفته (برای زمان سازنده) یک بار در هفته کمی طول می‌کشد
  fillTour() {
    const info = this.ctl.tourInfo();
    if (info.locked) return;
    const t = this.c.tour;
    // نتیجهٔ هفتهٔ قبل همین حالا دیده شد؛ کارت تا رفتن از این زبانه می‌ماند
    if (t.pending) { t.pending = null; this.g.save.save(); this.ctl.badge(false); }
    const run = () => {
      const box = $('collectLg');
      if (!box || this.tab !== 'tour') return;
      const { rows, rank } = this.ctl.tourTable(info);
      const n = rows.length, top = info.league < LEAGUES.length - 1, bottom = info.league > 0;
      box.innerHTML = rows.map((r, k) => {
        const zone = k < TOURNEY.promote && top ? ' up' : k >= n - TOURNEY.demote && bottom ? ' down' : '';
        return `<div class="r${zone}${r.me ? ' me' : ''}"><span class="rk${k < 3 ? ` r${k + 1}` : ''}">${fa(k + 1)}</span><span class="nm">${escapeHtml(r.name)}${r.me ? ' <small>(تو)</small>' : ''}</span><span class="tm">${r.t ? formatTime(r.t) : r.me ? 'هنوز نه' : 'در راه…'}</span></div>`;
      }).join('') + (info.best ? '' : '<p class="note">هنوز زمان رسمی نداری؛ یک تلاش رسمی بدو تا وارد جدول شوی.</p>');
      if (info.best) box.dataset.rank = rank;
    };
    if (t.dev > 0) run();
    else setTimeout(run, 30);
  }
}

const CSS = `
#btnTreasure{position:relative}
.collect-dot{position:absolute;top:5px;left:6px;width:9px;height:9px;border-radius:50%;background:#ff3b4e;box-shadow:0 0 8px #ff3b4e;display:none;pointer-events:none}
.collect-has .collect-dot,.collect-dot.on{display:block}
.tab .collect-dot,.collect-pchip .collect-dot{position:relative;display:inline-block;top:-7px;left:auto;margin-inline-start:4px;width:7px;height:7px}
#treasure .tabs{flex:none}
.collect-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.collect-muted{color:var(--ink-3);font-size:12.5px;line-height:1.7}
.collect-ok{color:var(--ok);font-weight:800;font-size:13px}
.collect-warn{color:#ffd28a}
.collect-off{padding:14px;border-radius:var(--r);border:1px dashed var(--line)}
.collect-stats{display:flex;gap:8px;flex-wrap:wrap}
.collect-bar{display:block;height:6px;border-radius:6px;background:rgba(255,255,255,.1);overflow:hidden;grid-column:2}
.collect-bar i{display:block;height:100%;background:linear-gradient(90deg,var(--peak-a),var(--peak-b))}
/* صندوقچهٔ CSS: بدنه، در، تسمه‌ها و قفل؛ رنگ هر درجه با متغیرها */
.collect-chest{--c1:#c58447;--c2:#8a4f22;--c3:#5a3012;--band:#4a2c14;--metal:#e8bf6a;--gem:#3de1ff;--glow:#ffd9a0;--pat:repeating-linear-gradient(180deg,transparent 0 9px,rgba(0,0,0,.16) 9px 10px);position:relative;width:96px;height:82px;perspective:420px;flex:none}
.collect-chest.t-silver{--c1:#f4f8fd;--c2:#aebbcd;--c3:#6f7c90;--band:#7d899d;--metal:#fff;--gem:#4da3ff;--glow:#bfe6ff;--pat:linear-gradient(transparent,transparent)}
.collect-chest.t-gold{--c1:#ffe98f;--c2:#eaa91c;--c3:#9c6606;--band:#b5780a;--metal:#fff6c0;--gem:#ff3d6a;--glow:#fff3a0;--pat:linear-gradient(transparent,transparent)}
.collect-chest i{position:absolute;display:block}
.collect-chest .bd{left:4%;right:4%;bottom:0;height:56%;border-radius:4px 4px 10px 10px;background:var(--pat),linear-gradient(180deg,var(--c1),var(--c2) 70%,var(--c3));box-shadow:inset 0 -6px 0 rgba(0,0,0,.22),inset 0 2px 0 rgba(255,255,255,.25),0 8px 18px rgba(0,0,0,.45)}
.collect-chest .bd::before,.collect-chest .ld::before{content:'';position:absolute;top:0;bottom:0;left:18%;right:18%;border-left:6px solid var(--band);border-right:6px solid var(--band)}
.collect-chest .ld{left:0;right:0;top:5%;height:42%;border-radius:48% 48% 5px 5px/70% 70% 5px 5px;background:linear-gradient(180deg,var(--c1),var(--c2));transform-origin:50% 100%;box-shadow:inset 0 3px 0 rgba(255,255,255,.4),inset 0 -4px 0 rgba(0,0,0,.2);transition:transform .5s cubic-bezier(.3,1.6,.5,1);z-index:2;overflow:hidden}
.collect-chest .ld::before{border-radius:0}
.collect-chest .lk{left:50%;top:40%;width:18px;height:22px;margin-left:-9px;border-radius:4px 4px 8px 8px;background:linear-gradient(180deg,var(--metal),var(--band));box-shadow:0 2px 4px rgba(0,0,0,.45);z-index:3;transition:opacity .2s}
.collect-chest .lk::after{content:'';position:absolute;left:50%;top:7px;width:6px;height:9px;margin-left:-3px;border-radius:3px 3px 1px 1px;background:var(--gem);box-shadow:0 0 6px var(--gem)}
.collect-chest .gl{left:6%;right:6%;top:18%;height:46%;border-radius:50%;background:radial-gradient(closest-side,#fff,var(--glow) 45%,transparent);opacity:0;z-index:1;transition:opacity .3s}
.collect-chest.open .ld{transform:translateY(-38%) rotateX(56deg) rotate(-7deg)}
.collect-chest.open .gl{opacity:1}
.collect-chest.open .lk{opacity:0}
.collect-chest.idle{animation:collect-bob 2.6s ease-in-out infinite}
.collect-chest.shake{animation:collect-shake .95s ease-in both}
@keyframes collect-bob{50%{transform:translateY(-4px)}}
@keyframes collect-shake{0%{transform:none}15%{transform:rotate(-3deg)}30%{transform:rotate(3deg)}45%{transform:rotate(-5deg) translateY(-2px)}60%{transform:rotate(6deg) translateY(-3px)}75%{transform:rotate(-8deg) scale(1.05)}90%{transform:rotate(8deg) scale(1.08)}100%{transform:scale(1.1)}}
.collect-chests{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
.collect-ccard{display:grid;justify-items:center;gap:6px;padding:14px 10px;border-radius:var(--r);border:1px solid var(--line);background:rgba(255,255,255,.035);text-align:center;min-width:0}
.collect-ccard .collect-chest{margin:4px 0 6px}
.collect-ccard.ready{border-color:rgba(255,201,61,.55);box-shadow:0 0 22px rgba(255,201,61,.12)}
.collect-ccard b{font-size:15px}
.collect-keys{font-weight:800;font-variant-numeric:tabular-nums}
.collect-keys small{color:var(--ink-2);font-weight:600}
.collect-odds{color:var(--ink-3);font-size:12px;line-height:1.6}
.collect-ccard .btn{min-width:120px;min-height:40px}
/* پنجرهٔ باز شدن */
.collect-open{z-index:30;overflow-y:auto}
.collect-stage{display:grid;justify-items:center;gap:10px;width:min(620px,100%);text-align:center}
.collect-otitle{margin:0;font-size:22px;font-weight:900;text-shadow:0 4px 20px rgba(0,0,0,.6)}
.collect-cwrap{position:relative;width:240px;height:190px;display:grid;place-items:center;transition:height .4s}
.collect-scale{transform:scale(1.9);transition:transform .45s}
.collect-rays{position:absolute;left:50%;top:50%;width:460px;height:460px;margin:-230px 0 0 -230px;border-radius:50%;background:repeating-conic-gradient(from 0deg,var(--rayc,rgba(255,230,150,.32)) 0 8deg,transparent 8deg 24deg);-webkit-mask:radial-gradient(closest-side,#000 25%,transparent);mask:radial-gradient(closest-side,#000 25%,transparent);opacity:0;transition:opacity .5s;pointer-events:none}
.collect-open.t-silver .collect-rays{--rayc:rgba(170,220,255,.32)}
.collect-open.t-gold .collect-rays{--rayc:rgba(255,236,120,.42)}
.collect-open.open .collect-rays{opacity:1;animation:collect-spin 12s linear infinite}
@keyframes collect-spin{to{transform:rotate(360deg)}}
.collect-flash{position:absolute;inset:-60px;border-radius:50%;background:radial-gradient(closest-side,rgba(255,255,255,.95),rgba(255,240,190,.4) 40%,transparent);opacity:0;pointer-events:none}
.collect-open.open .collect-flash{animation:collect-flash .7s ease-out}
@keyframes collect-flash{0%{opacity:1;transform:scale(.4)}100%{opacity:0;transform:scale(1.4)}}
.collect-burst{position:absolute;left:50%;top:50%;width:0;height:0;pointer-events:none}
.collect-burst i{position:absolute;width:10px;height:10px;margin:-5px;border-radius:3px;background:var(--gold);opacity:0;box-shadow:0 0 8px currentColor}
.collect-burst i:nth-child(3n){background:#fff;border-radius:50%}
.collect-burst i:nth-child(3n+1){background:var(--peak-b)}
.collect-open.t-silver .collect-burst i:nth-child(3n+1){background:var(--sky)}
.collect-open.open .collect-burst i{animation:collect-pop .95s cubic-bezier(.15,.8,.3,1) var(--d) forwards}
@keyframes collect-pop{0%{opacity:1;transform:translate(0,0) scale(1.2) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) scale(.3) rotate(260deg)}}
.collect-open.revealed .collect-cwrap{height:130px}
.collect-open.revealed .collect-scale{transform:scale(1.25)}
.collect-loot{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;min-height:0}
.collect-card{--rc:#cfd6e6;--rg:rgba(207,214,230,.18);width:116px;min-height:116px;display:grid;justify-items:center;align-content:center;gap:4px;padding:10px 6px;border-radius:16px;background:var(--glass-2);border:2px solid var(--rc);box-shadow:0 0 22px var(--rg),inset 0 0 18px var(--rg);animation:collect-card .5s cubic-bezier(.2,1.5,.4,1) both}
.collect-card .ic{font-size:34px;line-height:1.1;height:40px;display:grid;place-items:center}
.collect-card .ic svg{width:40px;height:40px}
.collect-card .coin-ic.big{width:34px;height:34px}
.collect-card b{font-size:13.5px;line-height:1.5}
.collect-card small{font-size:11.5px;color:var(--rc);font-weight:700;line-height:1.5}
@keyframes collect-card{0%{opacity:0;transform:perspective(500px) rotateY(90deg) scale(.5)}100%{opacity:1;transform:none}}
.r-rare{--rc:#4da3ff;--rg:rgba(77,163,255,.25)}
.r-epic{--rc:#b36bff;--rg:rgba(179,107,255,.3)}
.r-legendary{--rc:#ffc93d;--rg:rgba(255,201,61,.35)}
.collect-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.collect-actions .btn{min-width:130px}
.collect-skip{color:var(--ink-3);font-size:12px}
.collect-open.revealed .collect-skip{display:none}
@media (max-height:520px){.collect-cwrap{height:130px}.collect-scale{transform:scale(1.3)}.collect-open.revealed .collect-cwrap{height:70px}.collect-open.revealed .collect-scale{transform:scale(.8)}.collect-card{width:100px;min-height:96px;padding:6px}.collect-card .ic{font-size:26px;height:30px}.collect-otitle{font-size:18px}}
/* آلبوم */
.collect-ahead{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.collect-ahead>b{font-size:16px}
/* رشتهٔ اسکرول‌دار درون شبکهٔ بدنه بدون min-height جمع می‌شود (مثل .prog-chips) */
.collect-pchips{display:flex;gap:6px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;padding-bottom:2px;min-height:42px}
.collect-pchips::-webkit-scrollbar{display:none}
.collect-pchip{flex:none;border:1px solid var(--line);background:rgba(255,255,255,.05);border-radius:99px;padding:6px 12px;font-size:13px;font-weight:700;white-space:nowrap;min-height:38px;color:var(--ink)}
.collect-pchip small{color:var(--ink-3);font-variant-numeric:tabular-nums}
.collect-pchip.on{background:rgba(255,122,61,.25);border-color:var(--peak-a)}
.collect-pchip.done small{color:var(--ok)}
.collect-page{position:relative;padding:14px 14px 12px 24px;border-radius:18px;background:linear-gradient(135deg,#2c2350,#1a1532);border:1px solid var(--line);box-shadow:inset 0 0 0 6px rgba(255,255,255,.025),0 14px 34px rgba(0,0,0,.35);touch-action:pan-y}
.collect-page::before{content:'';position:absolute;top:0;bottom:0;right:0;width:16px;border-radius:0 18px 18px 0;background:linear-gradient(90deg,transparent,rgba(0,0,0,.35));pointer-events:none}
html[dir=ltr] .collect-page{padding:14px 24px 12px 14px}
html[dir=ltr] .collect-page::before{right:auto;left:0;transform:scaleX(-1)}
.collect-page.in-next{animation:collect-flipn .45s ease-out both;transform-origin:100% 50%}
.collect-page.in-prev{animation:collect-flipp .45s ease-out both;transform-origin:0 50%}
@keyframes collect-flipn{0%{opacity:.2;transform:perspective(1000px) rotateY(-70deg)}100%{opacity:1;transform:none}}
@keyframes collect-flipp{0%{opacity:.2;transform:perspective(1000px) rotateY(70deg)}100%{opacity:1;transform:none}}
.collect-ph{margin:0 0 10px;font-size:17px;font-weight:900}
.collect-ph small{font-size:12.5px;color:var(--ink-2);font-weight:700;margin-inline-start:6px}
.collect-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(82px,1fr));gap:8px}
.collect-slot{position:relative;display:grid;justify-items:center;align-content:center;gap:4px;min-height:98px;padding:8px 4px;border-radius:14px;border:1px dashed rgba(255,255,255,.16);background:rgba(255,255,255,.03);color:var(--ink);touch-action:manipulation}
.collect-slot small{font-size:11.5px;line-height:1.4;font-weight:700;color:var(--ink-2);text-align:center}
.collect-slot.got{border:1px solid var(--rc,rgba(255,255,255,.2));background:radial-gradient(circle at 50% 35%,var(--rg,rgba(255,255,255,.08)),transparent 70%)}
.collect-slot.got small{color:var(--ink)}
.collect-slot em{position:absolute;top:4px;inset-inline-start:4px;font-style:normal;font-size:10px;font-weight:900;padding:0 6px;border-radius:99px;background:var(--peak-b);color:#fff}
.collect-slot .n{position:absolute;top:4px;inset-inline-end:6px;font-style:normal;font-size:11px;font-weight:900;color:var(--gold)}
.collect-stk{font-size:34px;line-height:1.15;display:inline-grid;place-items:center;filter:drop-shadow(2px 0 0 #fff) drop-shadow(-2px 0 0 #fff) drop-shadow(0 2px 0 #fff) drop-shadow(0 -2px 0 #fff) drop-shadow(0 4px 5px rgba(0,0,0,.45))}
.collect-stk svg{width:38px;height:38px}
.collect-slot.got .collect-stk{transform:rotate(var(--rot,0deg))}
.collect-slot.miss .collect-stk,.collect-big.miss .collect-stk{filter:grayscale(1) brightness(.18);opacity:.75}
.collect-pfoot{margin-top:10px;display:flex;justify-content:center;text-align:center}
.collect-pnav{display:flex;align-items:center;justify-content:space-between;gap:8px}
.collect-pnav span{color:var(--ink-2);font-weight:800;font-variant-numeric:tabular-nums}
.collect-pnav .btn{min-width:110px;min-height:40px}
.collect-scard{text-align:center;justify-items:center}
.collect-scard h3{margin:0;font-size:20px}
.collect-big{width:120px;height:120px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle,var(--rg,rgba(255,255,255,.1)),transparent 70%)}
.collect-big .collect-stk{font-size:64px}
.collect-big .collect-stk svg{width:72px;height:72px}
.collect-cap{margin:0;font-size:15px;line-height:1.9;font-weight:700;color:var(--ink)}
.collect-rar{display:inline-flex;padding:3px 10px;border-radius:99px;font-size:12px;font-weight:800;color:#120d24;background:var(--rc,#cfd6e6)}
.collect-scard .res-buttons{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;width:100%}
.collect-scard .res-buttons .btn{flex:1;min-width:120px}
/* لقب‌ها */
.collect-ttl{display:inline-block;font-size:11px;font-weight:800;color:var(--gold);background:rgba(255,201,61,.12);border:1px solid rgba(255,201,61,.38);border-radius:99px;padding:1px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:55%;vertical-align:middle;line-height:1.6}
.collect-tnow{display:grid;gap:6px;padding:12px 14px;border-radius:var(--r);border:1px solid rgba(255,201,61,.35);background:linear-gradient(135deg,rgba(255,201,61,.12),rgba(255,61,139,.08))}
.collect-tnow small{color:var(--ink-2);font-size:12px}
.collect-tnow>div{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:17px}
.collect-tnow .collect-ttl{font-size:13px;max-width:100%}
.collect-tnow .btn{justify-self:start}
.collect-tgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}
.collect-tcard{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;align-items:center;text-align:start;padding:10px 12px;border-radius:14px;border:1px solid var(--line);background:rgba(255,255,255,.04);color:var(--ink);min-height:60px;touch-action:manipulation}
.collect-tcard .ic{grid-row:span 3;font-size:26px}
.collect-tcard b{font-size:14px}
.collect-tcard small{font-size:12px;color:var(--ink-2);line-height:1.6}
.collect-tcard.sel{border-color:var(--gold);box-shadow:inset 0 0 0 1px var(--gold),0 0 18px rgba(255,201,61,.2)}
.collect-tcard.lock{opacity:.6}
.collect-tcard.lock .ic{filter:grayscale(1)}
.pod .nm .collect-ttl{margin-inline-start:2px}
/* تورنمنت */
.collect-hero{display:grid;gap:12px;padding:16px;border-radius:var(--r);border:1px solid var(--line);background:linear-gradient(135deg,rgba(255,122,61,.14),rgba(61,225,255,.07))}
.collect-h{margin:0;font-size:20px;font-weight:900}
.collect-league{display:flex;align-items:center;gap:12px}
.collect-league .ic{font-size:36px;filter:drop-shadow(0 0 12px var(--lc))}
.collect-league b{display:block;font-size:20px;font-weight:900;color:var(--lc)}
.collect-league small{color:var(--ink-2);font-size:12.5px}
.collect-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px}
.collect-facts div{background:rgba(255,255,255,.05);border-radius:12px;padding:8px 10px}
.collect-facts small{display:block;color:var(--ink-3);font-size:12px}
.collect-facts b{font-size:15px;font-variant-numeric:tabular-nums}
.collect-pips{display:flex;gap:6px;padding-top:4px}
.collect-pips i{width:14px;height:14px;border-radius:50%;background:var(--ok);box-shadow:0 0 8px rgba(77,255,138,.5)}
.collect-pips i.used{background:rgba(255,255,255,.15);box-shadow:none}
.collect-go{justify-content:center}
.collect-last{display:grid;gap:4px;padding:12px 14px;border-radius:var(--r);border:1px solid rgba(255,201,61,.55);background:rgba(255,201,61,.08);font-size:13.5px;line-height:1.8}
.collect-sub{margin:4px 0 0;font-size:16px}
.collect-lg{display:grid;gap:4px}
.collect-lg .r{display:grid;grid-template-columns:28px 1fr auto;gap:8px;align-items:center;padding:6px 10px;border-radius:10px;background:rgba(255,255,255,.04);font-size:13.5px;border-inline-start:3px solid transparent;min-height:34px}
.collect-lg .r.up{border-inline-start-color:var(--ok)}
.collect-lg .r.down{border-inline-start-color:var(--bad)}
.collect-lg .r.me{background:linear-gradient(90deg,rgba(255,122,61,.25),rgba(255,61,139,.2));outline:1px solid rgba(255,122,61,.55)}
.collect-lg .rk{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;font-weight:900;background:rgba(255,255,255,.1);font-size:12.5px}
.collect-lg .rk.r1{background:var(--gold);color:#3a2600}
.collect-lg .rk.r2{background:#d9e2ee;color:#222}
.collect-lg .rk.r3{background:#e0915a;color:#2a1200}
.collect-lg .nm{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.collect-lg .nm small{color:var(--peak-a)}
.collect-lg .tm{color:var(--ink-2);font-variant-numeric:tabular-nums;direction:ltr}
.collect-hist{display:flex;gap:6px;flex-wrap:wrap}
/* HUD */
.collect-hudrow{display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.collect-hudrow:empty{display:none}
@media (max-height:520px){.collect-hudrow{flex-direction:row;align-items:center}}
.collect-chip{opacity:.8}
.collect-chip.got{opacity:1;border-color:rgba(255,201,61,.7);box-shadow:0 0 14px rgba(255,201,61,.35)}
.collect-split{display:flex;align-items:center;gap:8px;padding:4px 10px;border-radius:12px;background:var(--glass);border:1px solid var(--line);font-size:14px;font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}
.collect-split.pop{animation:pop .35s}
.collect-split i,.res-line .collect-neg,.res-line .collect-pos{font-style:normal;font-weight:900}
.collect-split .neg,.collect-neg{color:var(--ok)}
.collect-split .pos,.collect-pos{color:var(--bad)}
.collect-plate{position:absolute;left:50%;top:66%;transform:translateX(-50%);display:grid;justify-items:center;gap:2px;padding:8px 20px;border-radius:16px;background:var(--glass);border:1px solid rgba(255,201,61,.45);pointer-events:none;animation:collect-plate .5s ease-out both;max-width:90vw;text-align:center}
.collect-plate b{font-size:17px}
.collect-plate small{font-size:13px;font-weight:800;color:var(--gold)}
@keyframes collect-plate{from{opacity:0;transform:translate(-50%,10px)}}
/* دور از عدد شمارش معکوس، دونده و دکمه‌های لمسی (گوشی عمودی: بالای عدد؛ افقی: یک خط، زیر عدد) */
@media (max-width:560px){.collect-plate{top:36%}}
@media (max-height:520px){.collect-plate{top:72%;grid-auto-flow:column;align-items:baseline;gap:10px;padding:5px 16px}.collect-plate b{font-size:15px}}
`;
