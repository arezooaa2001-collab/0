// پاس فصل: هر فصل ۳۰ روز (از روی تاریخ، برای همه یکسان و آفلاین) و ۵۰ طبقه با جایزهٔ رایگان،
// امتیاز از پایان مرحله، برد، حرکت نمایشی (تا سقف هر مسابقه) و مأموریت‌ها (progression خودش به save.data.season.points می‌افزاید)،
// محیط ویژهٔ فصل (نوروز، تابستان، یلدا، زمستان) روی بعضی مراحل، و رویداد آخر هفته (پنجشنبه و جمعه).
// پایان فصل: طبقه‌های رسیده‌ای که گرفته نشده‌اند، اولین بار در فصل تازه خودکار به حساب بازیکن می‌آیند.
// API: game.season = { info(), open(), claim(tier), addPoints(n), startEvent(), setClock(fn) }
import { themeOverride, OUTFITS, LIGHTINGS } from './config.js';
import { MODIFIERS, SEASON_SOURCES } from './progression-data.js';
import { grantReward } from './progression-logic.js';
import * as S from './season-logic.js';
import { fa, faNum, escapeHtml } from './util.js';

const SRC_NAMES = { level: 'پایان مرحله', win: 'اول شدن', trick: 'حرکت نمایشی' };

export function install(game) {
  const s = new Season(game);
  game.season = {
    info: () => s.state(),
    open: () => s.open(),
    claim: (tier) => s.claim(tier),
    addPoints: (n) => s.add(n),
    startEvent: () => s.startEvent(),
    setClock: (fn) => { s.clock = fn || (() => new Date()); s.sync(); s.badge(); },
  };
}

class Season {
  constructor(game) {
    this.g = game;
    this.clock = () => new Date();
    const st = document.createElement('style');
    st.id = 'season-style';
    st.textContent = CSS;
    document.head.appendChild(st);
    this.body = game.ui.addScreen('season', '🎟️ فصل', { wide: true, coins: true, onClose: () => { this.stopTimer(); game.ui.back(); } });
    this.btn = game.ui.menuButton('btnSeason', '🎟️ فصل<i class="season-dot" aria-hidden="true"></i>', () => this.open());
    // محیط ویژهٔ فصل روی حدود یک‌چهارم مراحل عادی (در روزهای جشن نیمی)؛ مراحلی که محیط خودشان را دارند دست نمی‌خورند
    themeOverride.fn = (level) => {
      const info = this.info;
      if (!info) return null;
      return S.isSeasonLevel(level, info.index, !!this.festival) ? S.envTheme(this.festival ? this.festival.envHint : info.env) : null;
    };
    this.sync();
    game.on('menu', () => this.onMenu());
    game.on('prepare', (L, extra) => this.onPrepare(extra));
    game.on('finishing', (ctx) => this.onFinishing(ctx));
    game.on('results', (ctx) => this.onResults(ctx));
    game.on('leave', () => this.onLeave());
  }
  get save() { return this.g.save; }
  // save.data.season را هر بار با پیش‌فرض‌ها می‌خوانیم (بازنشانی یا وارد کردن کد)
  get data() {
    const d = this.save.data;
    const s = d.season && typeof d.season === 'object' ? d.season : (d.season = {});
    if (typeof s.id !== 'string') s.id = '';
    if (!Number.isFinite(s.points)) s.points = 0;
    if (!Array.isArray(s.claimed)) s.claimed = [];
    return s;
  }
  // فصل جاری از روی ساعت؛ تغییر فصل = جایزه‌های گرفته‌نشدهٔ فصل قبل خودکار داده می‌شود
  sync() {
    const now = this.clock();
    this.info = S.seasonAt(now);
    this.festival = S.festivalAt(now);
    this.week = S.weekendAt(now);
    this.track = S.seasonTrack(this.info.index);
    const s = this.data;
    if (s.id === this.info.id) return;
    if (s.id) {
      const old = Number(s.id.slice(1));
      if (Number.isFinite(old)) {
        const tr = S.seasonTrack(old), left = S.claimable(s.points, s.claimed, tr);
        const parts = left.map((t) => this.grant(tr[t - 1].reward)).filter(Boolean);
        if (left.length) s.summary = `🎟️ فصل ${fa(old + 1)} تمام شد؛ ${fa(left.length)} جایزهٔ گرفته‌نشده به حسابت آمد: ${parts.slice(0, 3).join('، ')}${parts.length > 3 ? '، …' : ''}`;
      }
      s.points = 0;
      s.claimed = [];
    }
    s.id = this.info.id;
    this.save.save();
  }
  state() {
    this.sync();
    const s = this.data;
    return { ...this.info, points: s.points, tier: S.tierFor(s.points, this.track), claimable: S.claimable(s.points, s.claimed, this.track), weekend: this.week, festival: this.festival, track: this.track };
  }
  tier() { return S.tierFor(this.data.points, this.track); }
  add(n) {
    this.sync();
    const s = this.data, before = this.tier();
    s.points += Math.max(0, Math.round(n));
    this.save.save();
    const after = this.tier();
    if (after > before) this.g.ui.toast(`🎟️ طبقهٔ ${fa(after)} فصل باز شد! جایزه‌ات را در «فصل» بگیر.`, 'gold');
    this.badge();
    return after - before;
  }

  // ---------- جایزه ----------
  // لباس و نور انحصاری به owned؛ بقیه (سکه، آیتم، ژتون، بینش) با grantReward؛ تکراری = سکه
  grant(r) {
    const own = this.save.data.owned, parts = [];
    if (!Array.isArray(own.outfits)) own.outfits = ['default'];
    if (!Array.isArray(own.lightings)) own.lightings = ['theme'];
    let coins = r.coins || 0;
    if (r.outfit) {
      const o = OUTFITS.find((x) => x.id === r.outfit);
      if (o && !own.outfits.includes(o.id)) { own.outfits.push(o.id); parts.push(`لباس «${o.name}»`); } else coins += r.dupCoins || 0;
    }
    if (r.lighting) {
      const l = LIGHTINGS.find((x) => x.id === r.lighting);
      if (l && !own.lightings.includes(l.id)) { own.lightings.push(l.id); parts.push(`نور «${l.name}»`); } else coins += r.dupCoins || 0;
    }
    const rest = { coins, cosmetic: r.cosmetic, random: r.random, powerup: r.powerup, insight: r.insight, dupCoins: r.cosmetic || r.random ? r.dupCoins : 0 };
    const text = grantReward(this.g, rest);
    if (this.g.cosmetics && this.g.cosmetics.refresh && (r.cosmetic || r.random)) this.g.cosmetics.refresh();
    return [text, ...parts].filter(Boolean).join(' + ');
  }
  claim(tier) {
    this.sync();
    const s = this.data, t = this.track[tier - 1];
    if (!t || s.points < t.pass || s.claimed.includes(tier)) return '';
    s.claimed.push(tier);
    const text = this.grant(t.reward);
    this.save.save();
    this.g.audio.buy && this.g.audio.buy();
    this.g.ui.toast(`🎁 طبقهٔ ${fa(tier)}: ${text}`, 'gold');
    this.badge();
    if (this.g.ui.screen === 'season') this.render();
    return text;
  }
  claimAll() {
    const list = S.claimable(this.data.points, this.data.claimed, this.track);
    for (const t of list) this.claim(t);
  }

  // ---------- مسابقه‌ها ----------
  onMenu() {
    this.sync();
    const s = this.data;
    if (s.summary) { this.g.ui.toast(s.summary, 'gold'); s.summary = ''; this.save.save(); }
    this.badge();
  }
  onPrepare(extra) {
    this.sync();
    if (!extra || extra.kind !== 'seasonEvent' || !extra.mutator) return;
    // قانون ویژهٔ رویداد رایگان است؛ مثل چالش روزانه در state مسابقه دوباره اعمال می‌شود
    const ex = this.g.extras, st = this.g.state;
    ex.activeMods = [extra.mutator];
    this.g.state = 'intro';
    ex.applyMods();
    this.g.state = st;
  }
  onFinishing(ctx) {
    if (ctx.lose || ctx.kind === 'tutorial') return;
    this.sync();
    const w = this.week, s = this.data;
    const pts = S.racePoints({ win: ctx.win, tricks: this.g.extras.tricksDone }, w.mult);
    let total = pts.total, bonus = 0;
    if (ctx.kind === 'seasonEvent') {
      ctx.noNext = true;
      ctx.modeLabel = `🎟️ ${w.event.name}`;
      if (w.active && s.event !== w.id) {
        s.event = w.id;
        bonus = Math.round(w.event.bonus * (ctx.win ? 1.5 : 1));
        total += bonus;
        ctx.title = '🎟️ مسابقهٔ ویژهٔ آخر هفته انجام شد!';
      }
    }
    const gained = this.add(total);
    ctx.lines.push(`🎟️ +${fa(total)} امتیاز فصل${w.mult > 1 ? ` (×${fa(w.mult)} آخر هفته)` : ''}${bonus ? ` · جایزهٔ رویداد +${fa(bonus)}` : ''}${gained > 0 ? ` · طبقهٔ ${fa(this.tier())}!` : ''}`);
  }
  onResults(ctx) {
    if (S.claimable(this.data.points, this.data.claimed, this.track).length && !ctx.lose) this.g.ui.resultButton('🎟️ جایزهٔ فصل', () => { this.g.toMenu(); this.open(); });
  }
  onLeave() {
    if (this.stash) { this.g.extras.pendingMods = this.stash; this.stash = null; }
  }
  startEvent() {
    this.sync();
    const w = this.week;
    if (!w.active || w.event.id !== 'race') return false;
    const c = S.eventCourse(w.week), ex = this.g.extras;
    // اصلاح‌گرهای خریده‌شده برای مسابقهٔ عادی بعدی کنار گذاشته می‌شوند (در 'leave' برمی‌گردند)
    if (ex.pendingMods && ex.pendingMods.length) { this.stash = ex.pendingMods; ex.pendingMods = []; }
    this.stopTimer();
    this.g.startLevel(c.level, {
      kind: 'seasonEvent', noProgress: true, salt: c.salt, mode: c.mode, mutator: w.event.mutator,
      theme: S.envTheme(this.info.env), modeLabel: `🎟️ ${w.event.name}`, hudLabel: '🎟️ رویداد آخر هفته', next: null,
    });
    return true;
  }

  // ---------- رابط ----------
  badge() {
    const s = this.data, w = this.week;
    const on = S.claimable(s.points, s.claimed, this.track).length > 0 || (w.active && w.event.id === 'race' && s.event !== w.id);
    if (this.btn) this.btn.classList.toggle('season-has', on);
  }
  open() {
    this.sync();
    this.render();
    this.g.ui.show('season');
    this.g.ui.refreshCoins();
    const cur = this.body.querySelector('.season-tier.next') || this.body.querySelector('.season-tier.claim');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
    this.stopTimer();
    // شمارش معکوس‌ها هر دقیقه (فقط وقتی صفحه باز است)
    this.timer = setInterval(() => {
      if (this.g.ui.screen !== 'season') return this.stopTimer();
      const old = this.info.id, oldW = this.week.active;
      this.sync();
      if (old !== this.info.id || oldW !== this.week.active) this.render();
      else this.countdowns();
    }, 30000);
  }
  stopTimer() { clearInterval(this.timer); this.timer = 0; }
  countdowns() {
    const q = (k) => this.body.querySelector(k);
    if (q('.season-cd-end')) q('.season-cd-end').textContent = S.durationFa(this.info.msLeft);
    if (q('.season-cd-week')) q('.season-cd-week').textContent = S.durationFa(this.week.ms);
  }
  render() {
    const info = this.info, s = this.data, tr = this.track, w = this.week, th = S.envTheme(info.env);
    const tier = S.tierFor(s.points, tr), nx = S.nextTier(s.points, tr);
    const claim = S.claimable(s.points, s.claimed, tr);
    const raceDone = s.event === w.id;
    const ev = w.event;
    const weekBody = w.active
      ? `<b class="season-live">● همین حالا</b> · <span>تا پایان: <b class="season-cd-week">${S.durationFa(w.ms)}</b></span>`
      : `<span>پنجشنبه شروع می‌شود · <b class="season-cd-week">${S.durationFa(w.ms)}</b> دیگر</span>`;
    const mut = ev.mutator && MODIFIERS.find((m) => m.id === ev.mutator);
    const b = this.body;
    b.innerHTML = `
      <section class="season-hero" style="--s1:${th.sky.top};--s2:${th.sky.horizon}">
        <span class="season-hero-ico" aria-hidden="true">${info.icon}</span>
        <div><h3>${escapeHtml(info.name)}</h3><p>${escapeHtml(info.desc)}</p>
        <small>${S.jalaliLabel(info.start)} تا ${S.jalaliLabel(info.last, true)} · ⏳ <b class="season-cd-end">${S.durationFa(info.msLeft)}</b> تا پایان فصل</small></div>
      </section>
      <section class="season-prog">
        <div class="season-prog-top"><b>طبقهٔ ${fa(tier)} از ${fa(tr.length)}</b><span>${faNum(s.points)} امتیاز</span></div>
        <div class="season-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round((nx ? nx.frac : 1) * 100)}"><i style="width:${((nx ? nx.frac : 1) * 100).toFixed(1)}%"></i></div>
        <small>${nx ? `${faNum(nx.need)} امتیاز تا طبقهٔ ${fa(nx.tier)}` : 'همهٔ طبقه‌ها باز شد! 🎉'}</small>
      </section>
      <section class="season-week${w.active ? ' on' : ''}">
        <span class="season-week-ico" aria-hidden="true">${ev.icon}</span>
        <div><h4>${escapeHtml(ev.name)}${mut ? ` <small>${mut.icon} ${escapeHtml(mut.name)}</small>` : ''}</h4><p>${escapeHtml(ev.desc)}${ev.bonus ? ` جایزهٔ اولین پایان: ${fa(ev.bonus)} امتیاز (اول شوی ×۱٫۵).` : ''}</p><p class="season-week-t">${weekBody}</p></div>
        <span class="season-week-act"></span>
      </section>
      ${this.festival ? `<p class="note season-fest">🎉 <b>${escapeHtml(this.festival.name)}</b>: ${escapeHtml(this.festival.desc)} محیط جشن در نیمی از مراحل عادی می‌آید.</p>` : ''}
      <p class="note">🌆 محیط ویژهٔ این فصل، «${escapeHtml(th.name)}»، روی حدود یک‌چهارم مراحل عادی می‌نشیند. امتیاز: ${SRC_LINE} · مأموریت‌های روزانه هم امتیاز فصل می‌دهند.</p>
      <div class="season-claimall"></div>
      <div class="season-tiers"></div>`;
    const act = b.querySelector('.season-week-act');
    if (w.active && ev.id === 'race') {
      const go = document.createElement('button');
      go.type = 'button';
      go.className = `btn small${raceDone ? '' : ' primary'}`;
      go.textContent = raceDone ? '✔ دوباره بدو' : '🏁 شروع مسابقه';
      go.onclick = () => { this.g.ui.click(); this.startEvent(); };
      act.appendChild(go);
    } else if (w.active && ev.mult > 1) act.innerHTML = `<span class="season-x2">×${fa(ev.mult)}</span>`;
    if (claim.length > 1) {
      const all = document.createElement('button');
      all.type = 'button';
      all.className = 'btn primary';
      all.textContent = `🎁 دریافت همه (${fa(claim.length)})`;
      all.onclick = () => { this.g.ui.click(); this.claimAll(); };
      b.querySelector('.season-claimall').appendChild(all);
    }
    const grid = b.querySelector('.season-tiers');
    for (const t of tr) grid.appendChild(this.tierEl(t, s, tier, nx));
  }
  tierEl(t, s, tier, nx) {
    const r = t.reward, head = S.rewardHead(r), got = s.claimed.includes(t.tier), open = s.points >= t.pass;
    const own = this.save.data.owned;
    const dup = (r.outfit && own.outfits.includes(r.outfit)) || (r.lighting && own.lightings.includes(r.lighting));
    const extra = [head.icon !== '🪙' && r.coins ? `+ ${faNum(r.coins)} سکه` : '', r.insight && head.icon !== '💡' ? `+ ${fa(r.insight)} بینش` : '', dup && !got ? '(داری؛ سکه می‌گیری)' : ''].filter(Boolean).join(' ');
    const el = document.createElement('div');
    el.className = `season-tier${got ? ' got' : open ? ' claim' : ''}${head.rare ? ' rare' : ''}${nx && nx.tier === t.tier ? ' next' : ''}`;
    el.innerHTML = `<span class="season-tn">${fa(t.tier)}</span><span class="season-ti" aria-hidden="true">${head.icon}</span><b>${escapeHtml(head.text)}</b>${extra ? `<small>${escapeHtml(extra)}</small>` : ''}`;
    const foot = document.createElement('span');
    foot.className = 'season-tf';
    if (got) foot.textContent = '✔ گرفتی';
    else if (open) {
      const bt = document.createElement('button');
      bt.type = 'button';
      bt.className = 'btn small primary';
      bt.textContent = 'دریافت';
      bt.setAttribute('aria-label', `دریافت جایزهٔ طبقهٔ ${fa(t.tier)}`);
      bt.onclick = () => { this.g.ui.click(); this.claim(t.tier); };
      foot.appendChild(bt);
    } else foot.textContent = `🔒 ${faNum(t.pass)}`;
    el.appendChild(foot);
    return el;
  }
}

const SRC_LINE = Object.entries(SRC_NAMES).map(([k, n]) => `${n} ${fa(SEASON_SOURCES[k])}${k === 'trick' ? ` (تا ${fa(SEASON_SOURCES.trickCapPerRace)} در هر مسابقه)` : ''}`).join('، ');

const CSS = `
.season-dot{position:absolute;top:5px;left:6px;width:9px;height:9px;border-radius:50%;background:#ff3b4e;box-shadow:0 0 8px #ff3b4e;display:none;pointer-events:none}
.season-has .season-dot{display:block}
.season-hero{display:flex;gap:14px;align-items:center;padding:16px;border-radius:18px;background:linear-gradient(135deg,var(--s1),var(--s2));text-shadow:0 2px 10px rgba(0,0,0,.55)}
.season-hero-ico{font-size:42px;flex:none}
.season-hero h3{margin:0 0 4px;font-size:20px;font-weight:900}
.season-hero p{margin:0 0 6px;font-size:13.5px;line-height:1.7}
.season-hero small{font-size:12.5px;line-height:1.7;display:block}
.season-prog{display:grid;gap:6px;padding:12px 14px;border:1px solid var(--line);border-radius:16px;background:rgba(255,255,255,.035)}
.season-prog-top{display:flex;justify-content:space-between;gap:8px;font-size:15px;flex-wrap:wrap}
.season-prog small{color:var(--ink-2);font-size:12.5px}
.season-bar{height:12px;border-radius:999px;background:rgba(255,255,255,.08);overflow:hidden}
.season-bar i{display:block;height:100%;background:linear-gradient(90deg,var(--gold),var(--peak-a));border-radius:inherit}
.season-week{display:flex;gap:12px;align-items:center;padding:12px 14px;border:1px dashed var(--line);border-radius:16px;flex-wrap:wrap}
.season-week.on{border:1px solid rgba(255,201,61,.55);background:rgba(255,201,61,.07)}
.season-week-ico{font-size:30px;flex:none}
.season-week>div{flex:1;min-width:180px}
.season-week h4{margin:0 0 3px;font-size:15.5px}.season-week h4 small{font-size:12px;color:var(--ink-2);font-weight:700}
.season-week p{margin:0;color:var(--ink-2);font-size:13px;line-height:1.7}
.season-week-t{margin-top:4px!important;color:var(--ink)!important}
.season-live{color:#ff5a6a}
.season-week-act .btn{min-height:42px}
.season-x2{font-size:22px;font-weight:900;color:var(--gold)}
.season-fest{border-right:3px solid var(--gold);padding-right:10px}
.season-claimall:empty{display:none}
.season-claimall .btn{width:100%}
.season-tiers{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:8px}
.season-tier{position:relative;display:grid;gap:4px;align-content:start;justify-items:center;text-align:center;padding:12px 8px 10px;border:1px solid var(--line);border-radius:14px;background:rgba(255,255,255,.03);min-height:132px}
.season-tier b{font-size:12.5px;line-height:1.5}
.season-tier small{font-size:11px;color:var(--ink-2);line-height:1.5}
.season-tier.rare{border-color:rgba(179,136,255,.45);background:linear-gradient(180deg,rgba(179,136,255,.1),rgba(255,255,255,.02))}
.season-tier.claim{border-color:var(--gold);box-shadow:inset 0 0 0 1px var(--gold),0 0 16px rgba(255,201,61,.2)}
.season-tier.got{opacity:.55}
.season-tier.next{border-style:dashed;border-color:var(--peak-a)}
.season-tn{position:absolute;top:6px;right:8px;font-size:11px;font-weight:900;color:var(--ink-3)}
.season-ti{font-size:28px;line-height:1.2}
.season-tf{margin-top:auto;font-size:12px;color:var(--ink-2);font-weight:700}
.season-tf .btn{min-height:38px;padding:6px 16px}
`;
