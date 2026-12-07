// حالت‌های بازی: تعقیب، شکارچی، حذفی، دوئل با شرط، برج زمان‌دار، دونفره روی یک دستگاه و رتبه‌ای
// هر حالت با رویدادهای بازی (prepare / raceStart / frame / finishing / results / fall / leave) کار می‌کند.
import * as THREE from 'three';
import { MODES_EXTRA, RANKS } from './progression-data.js';
import { totalStars } from './extras.js';
import { Boss } from './boss.js';
import { Player } from './player.js';
import { CameraRig } from './camera.js';
import { anchorWorld } from './level.js';
import { OUTFITS } from './config.js';
import { fa, faNum, formatTime, clamp, escapeHtml } from './util.js';

const CSS = `
.modes-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}
.modes-card{display:flex;flex-direction:column;gap:6px;padding:12px;border-radius:16px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);text-align:right}
.modes-card h3{margin:0;font-size:16px;display:flex;align-items:center;gap:8px}
.modes-card h3 .ic{font-size:22px}
.modes-card p{margin:0;font-size:12.5px;line-height:1.7;color:#c9d2ea}
.modes-card .meta{font-size:12px;color:#ffd27a}
.modes-card.locked{opacity:.62}
.modes-card .btn{margin-top:auto}
.modes-rank{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.07);margin-bottom:10px}
.modes-rank b{font-size:18px}
.modes-rank .bar{flex:1;height:8px;border-radius:6px;background:rgba(255,255,255,.12);overflow:hidden}
.modes-rank .bar i{display:block;height:100%;background:var(--rc,#ffc93d)}
.modes-hud{position:absolute;top:calc(env(safe-area-inset-top) + 62px);left:50%;transform:translateX(-50%);padding:5px 14px;border-radius:999px;background:rgba(10,8,24,.72);color:#fff;font-size:14px;font-weight:700;pointer-events:none;white-space:nowrap;z-index:3;border:1px solid rgba(255,255,255,.14)}
@media (orientation:landscape){.modes-hud{top:calc(env(safe-area-inset-top) + 20px + 62px * max(1,var(--a11y-ts,1)))}}
.modes-hud.warn{background:rgba(160,20,40,.8)}
.modes-p2{position:absolute;bottom:calc(env(safe-area-inset-bottom) + 12px);right:12px;padding:5px 12px;border-radius:12px;background:rgba(10,8,24,.7);color:#7fe9ff;font-size:13px;font-weight:700;pointer-events:none}
.modes-pick{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin:8px 0}
.modes-pick .btn.sel{outline:2px solid #ffc93d}
.modes-help{font-size:12.5px;line-height:1.9;color:#c9d2ea;text-align:right}
.modes-help kbd{background:rgba(255,255,255,.12);border-radius:5px;padding:0 5px}
`;

const SURVIVAL = { name: 'بقا', desc: 'مرحله‌های کوتاه پشت سر هم که هر بار سخت‌تر می‌شوند، با ۳ جان. هر سقوط یک جان می‌برد؛ ببین تا کجا دوام می‌آوری!', icon: '🔥', unlockStars: 12 };
const RANKED = { name: 'رتبه‌ای', desc: 'مسابقه برای امتیاز رتبه: از برنز تا افسانه‌ای. سختی مسیر با رتبه‌ات بالا می‌رود.', icon: '🏆', unlockStars: 20 };
const RANK_LEVEL = { bronze: 40, silver: 120, gold: 240, diamond: 420, legend: 650 };
const RANK_DELTA = [40, 26, 14, -4, -10, -16, -22];

function h(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

export function install(game) {
  game.modes = new Modes(game);
}

class Modes {
  constructor(g) {
    this.g = g;
    this.cur = null; // حالت در جریان
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    this.defs = { ...MODES_EXTRA, ranked: RANKED, survival: SURVIVAL };
    this.order = ['duel', 'split', 'chase', 'survival', 'ranked', 'hunter', 'elimination', 'tower'];
    this.plugins = {};
    this.body = g.ui.addScreen('modes', '🏁 حالت‌های بازی', { wide: true, coins: true });
    g.ui.menuButton('btnModes', '🏁 حالت‌ها', () => { g.ui.show('modes'); this.build(); });
    this.hud = h('div', 'modes-hud');
    this.hud.hidden = true;
    document.getElementById('ui').appendChild(this.hud);
    this.p2hud = h('div', 'modes-p2');
    this.p2hud.hidden = true;
    document.getElementById('ui').appendChild(this.p2hud);
    g.on('prepare', (L, extra) => this.onPrepare(L, extra));
    g.on('raceStart', () => this.cur && this.cur.start && this.cur.start());
    g.on('frame', (dt, realDt, st) => this.cur && st === 'play' && this.cur.frame && this.cur.frame(dt));
    g.on('fall', () => this.cur && this.cur.fall && this.cur.fall());
    g.on('finishing', (ctx) => {
      const M = this.cur;
      if (!M || ctx.kind !== M.id) return;
      M.finishing && M.finishing(ctx);
      if (M.id !== 'elimination' && M.id !== 'survival') ctx.noNext = true;
      this.hud.hidden = true;
      this.p2hud.hidden = true;
    });
    g.on('results', (ctx, res) => this.cur && this.cur.results && this.cur.results(ctx, res));
    g.on('leave', () => this.stop());
    g.on('menu', () => this.stop());
  }

  // ---------- افزودن حالت تازه از ماژول دیگر ----------
  // def: { name, desc, icon, unlockStars, lengthMul?, mode?, level?(modes) } ؛ factory(game, opts, modes) → شیء حالت با همان قلاب‌ها
  register(id, def, factory) {
    this.defs[id] = def;
    if (!this.order.includes(id)) this.order.push(id);
    this.plugins[id] = factory;
  }
  // ---------- باز شدن حالت‌ها با ستاره ----------
  stars() {
    return totalStars(this.g.save);
  }
  isUnlocked(id) {
    const d = this.defs[id];
    if (!d) return false;
    if (this.g.save.infinite) return true;
    return this.stars() >= (d.unlockStars || 0);
  }
  baseLevel() {
    const s = this.g.save;
    return clamp(Math.max(s.modeMaxLevel('forward'), s.data.level || 1), 3, 600);
  }
  rankInfo() {
    const pts = (this.g.save.data.rank && this.g.save.data.rank.points) || 0;
    let i = 0;
    for (let k = 0; k < RANKS.length; k++) if (pts >= RANKS[k].min) i = k;
    const r = RANKS[i], nx = RANKS[i + 1];
    return { ...r, idx: i, points: pts, next: nx, frac: nx ? (pts - r.min) / (nx.min - r.min) : 1 };
  }

  // ---------- صفحهٔ انتخاب حالت ----------
  build() {
    const g = this.g, body = this.body;
    g.ui.refreshCoins();
    body.innerHTML = '';
    const rk = this.rankInfo();
    const rb = h('div', 'modes-rank', `<span style="font-size:26px">${rk.icon}</span><div><small>رتبهٔ رقابتی</small><br><b style="color:${rk.color}">${rk.name}</b> · ${faNum(rk.points)} امتیاز</div><div class="bar" style="--rc:${rk.color}"><i style="width:${Math.round(rk.frac * 100)}%"></i></div><small>${rk.next ? `تا ${rk.next.name}: ${faNum(rk.next.min - rk.points)}` : 'بالاترین رتبه!'}</small>`);
    body.appendChild(rb);
    body.appendChild(h('p', 'note', `⭐ ستاره‌های تو: ${fa(this.stars())} — هر حالت با تعداد مشخصی ستاره باز می‌شود. ستاره را از مدال طلا، جمع کردن همهٔ سکه‌ها و رد کردن مرحله بدون افتادن بگیر.`));
    const grid = h('div', 'modes-grid');
    const st2 = g.save.data.stats2 || {};
    for (const id of this.order) {
      const d = this.defs[id];
      const ok = this.isUnlocked(id);
      const wins = st2[`${id}Wins`] || 0;
      const card = h('div', `modes-card${ok ? '' : ' locked'}`);
      card.innerHTML = `<h3><span class="ic">${d.icon}</span>${d.name}</h3><p>${d.desc}</p><span class="meta">${ok ? `🏅 برد: ${fa(wins)}` : `🔒 ${fa(d.unlockStars)} ستاره لازم است`}</span>`;
      const b = h('button', `btn small${ok ? ' primary' : ''}`, ok ? 'شروع' : `🔒 ${fa(d.unlockStars)} ⭐`);
      b.onclick = () => {
        g.ui.click();
        if (!ok) return g.ui.toast(`برای باز شدن «${d.name}» به ${fa(d.unlockStars)} ستاره نیاز داری (الان ${fa(this.stars())}).`);
        this.open(id);
      };
      card.appendChild(b);
      grid.appendChild(card);
    }
    body.appendChild(grid);
  }
  open(id) {
    if (id === 'duel') return this.duelSetup();
    if (id === 'split') return this.splitSetup();
    this.begin(id);
  }

  // پنجرهٔ کوچک برای تنظیمات قبل از شروع
  dialog(title, contentEl, okLabel, onOk) {
    const ov = h('div', 'overlay');
    const card = h('div', 'card small');
    card.appendChild(h('h3', '', title));
    card.appendChild(contentEl);
    const row = h('div', 'res-buttons');
    const ok = h('button', 'btn primary', okLabel);
    const no = h('button', 'btn ghost', 'بی‌خیال');
    row.append(ok, no);
    card.appendChild(row);
    ov.appendChild(card);
    document.getElementById('ui').appendChild(ov);
    const close = () => ov.remove();
    no.onclick = () => { this.g.ui.click(); close(); };
    ok.onclick = () => { this.g.ui.click(); if (onOk() !== false) close(); };
    return close;
  }
  duelSetup() {
    const g = this.g;
    const wrap = h('div');
    wrap.appendChild(h('p', 'modes-help', 'یک رقیب انتخاب کن و اگر خواستی سکه شرط ببند. اگر ببری، دو برابر شرط را می‌گیری.'));
    const rivals = h('div', 'modes-pick');
    const personas = g.bots.bots.map((b) => b.persona);
    let pick = personas[0].id, bet = 0;
    for (const p of personas) {
      const b = h('button', `btn small${p.id === pick ? ' sel' : ''}`, `${escapeHtml(p.name)} ${'★'.repeat(Math.max(1, Math.round(p.skill * 5)))}`);
      b.onclick = () => { pick = p.id; rivals.querySelectorAll('.btn').forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); };
      rivals.appendChild(b);
    }
    wrap.appendChild(rivals);
    const bets = h('div', 'modes-pick');
    for (const v of [0, 50, 100, 250, 500, 1000]) {
      const b = h('button', `btn small${v === bet ? ' sel' : ''}`, v ? `${faNum(v)} سکه` : 'بدون شرط');
      b.onclick = () => { bet = v; bets.querySelectorAll('.btn').forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); };
      bets.appendChild(b);
    }
    wrap.appendChild(bets);
    this.dialog('⚔️ دوئل ۱ به ۱', wrap, 'شروع دوئل', () => {
      if (bet && !g.save.canAfford(bet)) { g.ui.toast('سکه‌ات برای این شرط کافی نیست.'); return false; }
      if (bet) g.save.spend(bet);
      g.ui.refreshCoins();
      this.begin('duel', { rival: pick, bet });
    });
  }
  splitSetup() {
    const g = this.g;
    if (Math.min(innerWidth, innerHeight) < 480 && g.isTouch) return g.ui.toast('حالت دونفره برای صفحهٔ بزرگ‌تر است (کامپیوتر یا تبلت).');
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
    const wrap = h('div', 'modes-help', `<b>بازیکن ۱ (نارنجی):</b> ${g.isTouch ? 'کنترل‌های لمسی' : '<kbd>W A S D</kbd> حرکت · <kbd>Space</kbd> پرش · <kbd>Shift</kbd> چپ سُر · <kbd>F</kbd> نمایش · <kbd>Q</kbd> قلاب'}<br>
      <b>بازیکن ۲ (آبی):</b> ${pads.length ? '🎮 دستهٔ بازی وصل است: استیک چپ حرکت، A پرش، B سُر، Y نمایش، X قلاب' : 'دستهٔ بازی وصل کن، یا کلیدهای <kbd>جهت</kbd> حرکت · <kbd>Enter</kbd> پرش · <kbd>Shift</kbd> راست سُر · <kbd>.</kbd> نمایش · <kbd>,</kbd> قلاب'}<br>
      هر کس زودتر به خط پایان برسد برنده است.`);
    this.dialog('👥 دونفره روی یک دستگاه', wrap, 'شروع', () => this.begin('split'));
  }

  // ---------- شروع یک حالت ----------
  begin(id, opts = {}) {
    const g = this.g;
    this.stop();
    const def = this.defs[id];
    const level = def.level ? def.level(this) : id === 'ranked' ? this.rankLevel() : id === 'survival' ? clamp(Math.round(this.baseLevel() * 0.5), 5, 400) : this.baseLevel();
    const mode = def.mode || (id === 'tower' ? 'up' : 'forward');
    const lengthMul = def.lengthMul || (id === 'elimination' ? 0.55 : id === 'tower' ? 2.2 : id === 'chase' ? 0.9 : id === 'duel' ? 0.8 : id === 'survival' ? 0.45 : 1);
    const M = (this.cur = this.makeMode(id, opts));
    M.id = id;
    M.level = level;
    const extra = { kind: id, noProgress: true, mode, lengthMul, modeLabel: `${this.defs[id].icon} ${this.defs[id].name}`, next: M.next ? () => M.next() : null, noBoss: true };
    M.extra = extra;
    g.startLevel(level, extra);
  }
  rankLevel() {
    const rk = this.rankInfo();
    return clamp(RANK_LEVEL[rk.id] + Math.floor(Math.random() * 40), 5, 1000);
  }
  stop() {
    const M = this.cur;
    if (!M) return;
    M.cleanup && M.cleanup();
    this.cur = null;
    this.hud.hidden = true;
    this.p2hud.hidden = true;
  }
  onPrepare(L, extra) {
    if (!this.cur) return;
    // شروع یک مسابقهٔ معمولی (یا حالت دیگر): حالت قبلی را رها کن
    if (!extra || extra.kind !== this.cur.id) { this.cur.cleanup && this.cur.cleanup(); this.cur = null; this.hud.hidden = true; this.p2hud.hidden = true; return; }
    this.cur.prepare && this.cur.prepare(L);
  }
  setHud(text, warn = false) {
    this.hud.hidden = false;
    this.hud.textContent = text;
    this.hud.classList.toggle('warn', warn);
  }
  winStat(id) {
    const st2 = this.g.save.data.stats2 || (this.g.save.data.stats2 = {});
    const key = { chase: 'chaseWins', hunter: 'hunterWins', elimination: 'eliminationWins', duel: 'duelWins', tower: 'towerWins' }[id];
    // save.stat همان stats2[key] را زیاد می‌کند؛ دو بار نشمار
    if (key) this.g.save.stat(key, 1);
    else st2[`${id}Wins`] = (st2[`${id}Wins`] || 0) + 1;
  }

  makeMode(id, opts) {
    const g = this.g, self = this;
    if (this.plugins[id]) return this.plugins[id](g, opts, this) || {};
    // ---------- فرار از پهپاد شکارچی ----------
    if (id === 'chase') {
      return {
        prepare() { for (const b of g.bots.bots) g.bots.setOut(b, true); },
        start() {
          this.drone = new Boss(g, g.L);
          this.drone.group.scale.setScalar(0.55);
          this.drone.speed = g.player.baseSpeed * 0.86;
          this.drone.onCatch = () => {
            if (g.finished) return;
            g.audio.bossRoar && g.audio.bossRoar();
            g.finishRace({ lose: true, title: '🚁 پهپاد گرفتت!' });
          };
          this.drone.start();
          this.drone.delay = 3;
          g.extras.boss = this.drone;
          this.t = 0;
          g.ui.toast('🚁 پهپاد شکارچی دنبالته! قبل از این‌که بگیردت به خط پایان برس.', 'gold');
        },
        frame(dt) {
          this.t += dt;
          if (!this.drone) return;
          // کم‌کم تندتر
          this.drone.speed = g.player.baseSpeed * Math.min(1.0, 0.86 + this.t * 0.0022);
          const gap = this.drone.playerS() - this.drone.s;
          self.setHud(`🚁 فاصلهٔ پهپاد: ${faNum(Math.max(0, Math.round(gap)))} متر`, gap < 14);
        },
        fall() { if (this.drone) this.drone.pushBack(this.drone.platS.get(g.checkpoint.plat) ?? 0); },
        finishing(ctx) {
          if (ctx.lose) { ctx.flatReward = Math.round(10 + this.level * 0.3); return; }
          ctx.win = true; ctx.title = '🏃 از دست پهپاد فرار کردی!'; ctx.rewardMul = 1.5;
          self.winStat('chase');
        },
        cleanup() { if (this.drone) { this.drone.dispose(); if (g.extras.boss === this.drone) g.extras.boss = null; this.drone = null; } },
      };
    }
    // ---------- شکارچی: یک رقیب را قبل از خط پایان بگیر ----------
    if (id === 'hunter') {
      return {
        prepare() {
          const bots = g.bots.bots;
          this.target = bots.slice().sort((a, b) => b.skill - a.skill)[Math.floor(Math.random() * 3)];
          for (const b of bots) if (b !== this.target) g.bots.setOut(b, true);
          const tag = g.ui.tags && g.ui.tags.get(this.target.persona.id);
          const nm = tag && tag.nm;
          if (nm && nm.lastChild) nm.lastChild.textContent = `🎯 ${this.target.persona.name}`;
        },
        start() {
          g.bots.placeAt(this.target, Math.round(g.L.route.length * 0.07));
          g.ui.toast(`🎯 ${this.target.persona.name} را قبل از رسیدن به خط پایان بگیر!`, 'gold');
        },
        frame() {
          const d = this.target.pos.distanceTo(g.player.pos);
          self.setHud(`🎯 ${this.target.persona.name}: ${faNum(Math.round(d))} متر`, false);
          if (!g.finished && !g.respawning && d < 1.7 && this.target.char.root.visible) {
            g.particles.burst(this.target.pos, [1, 0.3, 0.3], 60, 7);
            g.haptic([20, 30, 60]);
            this.caught = true;
            g.finishRace({ title: '🎯 شکارش کردی!' });
          } else if (!g.finished && this.target.finished) {
            g.finishRace({ lose: true, title: `😅 ${this.target.persona.name} زودتر رسید!` });
          }
        },
        finishing(ctx) {
          if (ctx.lose) { ctx.flatReward = Math.round(10 + this.level * 0.3); return; }
          ctx.win = true; ctx.rank = 1;
          if (!this.caught) ctx.title = 'رسیدی، ولی شکار نکردی!';
          else { ctx.rewardMul = 1.6; self.winStat('hunter'); }
          if (!this.caught) { ctx.win = false; ctx.rewardMul = 0.6; }
        },
      };
    }
    // ---------- حذفی: ۳ دور ----------
    if (id === 'elimination') {
      const M = {
        round: 1,
        out: new Set(),
        quota: [5, 3, 1],
        prepare() {
          // بعد از حذف یا قهرمانی، «دوباره» از دور اول شروع می‌شود
          if (this.over) { this.over = false; this.round = 1; this.out.clear(); }
          for (const b of g.bots.bots) if (this.out.has(b.persona.id)) g.bots.setOut(b, true);
          g.ui.toast(`🔻 دور ${fa(this.round)} از ۳ — ${this.round < 3 ? `${fa(this.quota[this.round - 1])} نفر اول به دور بعد می‌روند` : 'فینال! فقط نفر اول برنده است'}`, 'gold');
        },
        frame() {
          const q = this.quota[this.round - 1];
          const fin = g.bots.active.filter((b) => b.finished).length;
          self.setHud(`🔻 دور ${fa(this.round)}/۳ · ${fa(Math.min(fin, q))} از ${fa(q)} جا پر شده`, fin >= q - 1);
          if (!g.finished && fin >= q) g.finishRace({ lose: true, title: '🔻 حذف شدی!' });
        },
        finishing(ctx) {
          if (ctx.lose) { ctx.flatReward = Math.round((8 + this.level * 0.25) * this.round); this.over = true; return; }
          const q = this.quota[this.round - 1];
          if (this.round < 3) {
            // بقیه بعد از پر شدن جاها حذف می‌شوند
            const fin = g.bots.active.filter((b) => b.finished).map((b) => b.persona.id);
            const stay = new Set(fin.slice(0, q - 1));
            const left = g.bots.active.filter((b) => !b.finished).sort((a, b) => b.progress - a.progress);
            for (const b of left) { if (stay.size < q - 1) stay.add(b.persona.id); }
            for (const b of g.bots.bots) if (!stay.has(b.persona.id)) this.out.add(b.persona.id);
            ctx.title = `✅ دور ${fa(this.round)} را رد کردی!`;
            ctx.win = true;
            ctx.rewardMul = 0.5;
            ctx.lines.push(`به دور ${fa(this.round + 1)} رفتی. حریف‌های باقی‌مانده: ${fa(stay.size)}`);
          } else {
            ctx.title = ctx.rank === 1 ? '👑 قهرمان حذفی شدی!' : '🥈 در فینال جا ماندی';
            ctx.rewardMul = ctx.rank === 1 ? 2.2 : 0.8;
            if (ctx.rank === 1) self.winStat('elimination');
            this.over = true;
          }
        },
        results(ctx, res) {
          if (this.over || this.round >= 3) { document.getElementById('rNext').hidden = true; return; }
          const btn = document.getElementById('rNext');
          btn.hidden = false;
          btn.textContent = `دور ${fa(this.round + 1)} ›`;
        },
        next() {
          this.round++;
          document.getElementById('rNext').textContent = 'مرحلهٔ بعد ›';
          self.cur = M;
          g.startLevel(M.level, { ...M.extra, salt: undefined });
        },
        cleanup() { document.getElementById('rNext').textContent = 'مرحلهٔ بعد ›'; },
      };
      return M;
    }
    // ---------- دوئل ۱ به ۱ با شرط ----------
    if (id === 'duel') {
      return {
        prepare() {
          this.rival = g.bots.bots.find((b) => b.persona.id === opts.rival) || g.bots.bots[0];
          for (const b of g.bots.bots) if (b !== this.rival) g.bots.setOut(b, true);
        },
        frame() {
          const me = g.bots.playerProgress(g.player.lastGround ? g.player.lastGround.p : null);
          const lead = me - this.rival.progress;
          self.setHud(`⚔️ ${lead >= 0 ? 'جلویی' : 'عقبی'} از ${this.rival.persona.name}${opts.bet ? ` · شرط ${faNum(opts.bet)}` : ''}`, lead < -3);
        },
        finishing(ctx) {
          if (ctx.rank === 1) {
            ctx.title = `⚔️ ${this.rival.persona.name} را بردی!`;
            ctx.rewardMul = 0.7;
            if (opts.bet) { g.save.addCoins(opts.bet * 2); ctx.lines.push(`💰 شرط بردی: +${faNum(opts.bet * 2)} سکه`); }
            self.winStat('duel');
          } else {
            ctx.title = `${this.rival.persona.name} برد!`;
            ctx.rewardMul = 0.35;
            if (opts.bet) ctx.lines.push(`💸 شرط را باختی (${faNum(opts.bet)} سکه)`);
          }
        },
      };
    }
    // ---------- برج زمان‌دار ----------
    if (id === 'tower') {
      return {
        prepare() { this.left = 480; this.rate = 1; this.seen = 0; },
        frame(dt) {
          const fin = g.bots.active.filter((b) => b.finished).length;
          if (fin > this.seen) {
            this.seen = fin;
            this.rate = Math.pow(2, fin);
            g.ui.toast(`⏩ یک رقیب به بالا رسید! زمان ${fa(this.rate)} برابر سریع‌تر می‌گذرد.`);
            g.audio.alarm && g.audio.alarm();
          }
          this.left -= dt * this.rate;
          self.setHud(`🗼 ${formatTime(Math.max(0, this.left))} ${this.rate > 1 ? `· ×${fa(this.rate)}` : ''}`, this.left < 45);
          if (this.left <= 0 && !g.finished) g.finishRace({ lose: true, title: '⌛ وقت تمام شد!' });
        },
        finishing(ctx) {
          if (ctx.lose) { ctx.flatReward = Math.round(12 + this.level * 0.4); return; }
          ctx.win = true;
          ctx.title = '🗼 قبل از تمام شدن وقت به بالای برج رسیدی!';
          ctx.rewardMul = 1.8;
          ctx.lines.push(`⏱️ زمان باقی‌مانده: ${formatTime(Math.max(0, this.left))}`);
          self.winStat('tower');
        },
      };
    }
    // ---------- بقا: مرحله‌های کوتاه پشت سر هم با ۳ جان ----------
    if (id === 'survival') {
      const M = {
        stage: 1,
        lives: 3,
        prepare() {
          if (this.over) { this.over = false; this.stage = 1; this.lives = 3; this.level = this.startLevel; }
          this.startLevel = this.startLevel || this.level;
          this.dead = false;
          this.hud();
          g.ui.toast(`🔥 مرحلهٔ ${fa(this.stage)} بقا · ${'❤️'.repeat(this.lives)}`, 'gold');
        },
        best() { return ((g.save.data.stats2 || {}).survivalBest) || 0; },
        hud() { self.setHud(`${'❤️'.repeat(Math.max(0, this.lives))}${'🖤'.repeat(Math.max(0, 3 - this.lives))} · مرحلهٔ ${fa(this.stage)} · رکورد ${fa(this.best())}`, this.lives <= 1); },
        fall() {
          if (g.finished || this.dead) return;
          this.lives--;
          g.haptic([40, 60, 40]);
          if (this.lives <= 0) {
            this.dead = true;
            g.after(0.6, () => g.finishRace({ lose: true, title: '💀 جان‌هایت تمام شد!' }));
          } else g.ui.toast(`💔 یک جان رفت! ${fa(this.lives)} جان مانده`);
          this.hud();
        },
        frame() { if (!this.dead) this.hud(); },
        finishing(ctx) {
          const st2 = g.save.data.stats2 || (g.save.data.stats2 = {});
          if (ctx.lose) {
            const cleared = this.stage - 1;
            const rec = cleared > (st2.survivalBest || 0);
            if (rec) st2.survivalBest = cleared;
            ctx.title = rec && cleared ? `🏆 رکورد تازهٔ بقا: ${fa(cleared)} مرحله!` : `💀 بقا تمام شد: ${fa(cleared)} مرحله`;
            ctx.flatReward = Math.round(cleared * (12 + this.startLevel * 0.35));
            ctx.lines.push(`🔥 مرحله‌های ردشده: ${fa(cleared)} · بهترین: ${fa(Math.max(cleared, st2.survivalBest || 0))}`);
            this.over = true;
            return;
          }
          ctx.win = true;
          ctx.rank = 1;
          ctx.rewardMul = 0.45;
          ctx.title = `✅ مرحلهٔ ${fa(this.stage)} بقا رد شد!`;
          if (this.stage % 5 === 0 && this.lives < 3) { this.lives++; ctx.lines.push('❤️ یک جان جایزه گرفتی!'); }
          ctx.lines.push(`جان‌ها: ${'❤️'.repeat(this.lives)} · مرحلهٔ بعد سخت‌تر است`);
          if (this.stage > (st2.survivalBest || 0)) st2.survivalBest = this.stage;
        },
        results() {
          const btn = document.getElementById('rNext');
          // «دوباره» بعد از مرگ، بقا را از مرحلهٔ اول شروع می‌کند
          if (this.over) { btn.hidden = true; g.level = this.startLevel; return; }
          btn.hidden = false;
          btn.textContent = `ادامهٔ بقا: مرحلهٔ ${fa(this.stage + 1)} ›`;
        },
        next() {
          this.stage++;
          this.level = clamp(this.level + 6 + Math.floor(this.stage / 3) * 2, 5, 1000);
          document.getElementById('rNext').textContent = 'مرحلهٔ بعد ›';
          self.cur = M;
          g.startLevel(M.level, { ...M.extra, salt: undefined });
        },
        cleanup() { document.getElementById('rNext').textContent = 'مرحلهٔ بعد ›'; },
      };
      return M;
    }
    // ---------- رتبه‌ای ----------
    if (id === 'ranked') {
      return {
        finishing(ctx) {
          const before = self.rankInfo();
          const tierMul = 1 + before.idx * 0.15;
          let d = RANK_DELTA[Math.min(RANK_DELTA.length - 1, ctx.rank - 1)];
          if (d < 0) d = Math.round(d * tierMul);
          if (ctx.falls === 0 && d > 0) d += 6;
          const R = g.save.data.rank || (g.save.data.rank = { points: 0 });
          R.points = Math.max(0, (R.points || 0) + d);
          const after = self.rankInfo();
          ctx.lines.push(`🏆 امتیاز رتبه: ${d >= 0 ? '+' : '−'}${faNum(Math.abs(d))} → ${faNum(R.points)} (${after.icon} ${after.name})`);
          if (after.idx > before.idx) { ctx.lines.push(`⬆️ ترفیع گرفتی: ${after.name}!`); g.after(1.6, () => g.ui.toast(`${after.icon} رتبهٔ تازه: ${after.name}!`, 'gold')); }
          else if (after.idx < before.idx) ctx.lines.push(`⬇️ به ${after.name} برگشتی.`);
          ctx.rewardMul = 1.15;
          if (ctx.rank === 1) { const st2 = g.save.data.stats2 || (g.save.data.stats2 = {}); st2.rankedWins = (st2.rankedWins || 0) + 1; }
        },
      };
    }
    // ---------- دونفره روی یک دستگاه ----------
    if (id === 'split') {
      return {
        prepare() {
          for (const b of g.bots.bots) g.bots.setOut(b, true);
          this.setupP2();
        },
        setupP2() {
          this.cleanupP2();
          const look = OUTFITS.find((o) => o.id !== g.save.s.outfit && /blue|آبی|ice|sky/i.test(o.id + o.name)) || OUTFITS[1] || OUTFITS[0];
          const p2 = new Player({ ...look.colors, hairStyle: 'short', hat: 'none' }, {
            onJump: () => g.audio.jump('ground'),
            onLand: (imp) => g.audio.land(clamp((imp - 4) / 20, 0, 1)),
            onBounce: (p) => { g.audio.bounce(); g.course.bouncePlat(p); },
            onCrumbleTouch: (c) => g.course.touchCrumble(c),
            onZap: () => this.respawnP2(),
          });
          p2.setAbilities(g.save.data.upgrades, g.save.data.owned);
          p2.flags = { ...g.player.flags };
          p2.noJumpCut = false;
          g.scene.add(p2.char.root);
          const cam = new THREE.PerspectiveCamera(62, 1, 0.1, 6000);
          const rig = new CameraRig(cam);
          this.cp = g.L.start.plat;
          g.split = { player: p2, camera: cam, rig, inp: null, done: false };
          g.input.split = true;
          this.spawnP2(this.cp, true);
          g.onResize();
        },
        spawnP2(pid, start) {
          const L = g.L, sp = g.split;
          const p = L.platforms[pid];
          const w = anchorWorld(L, start ? { p: pid, lx: -1.4, lz: -3 } : { p: pid, lx: 0.6, lz: -1 }, g.t);
          sp.player.spawn(w, start ? L.start.yaw : p.yaw);
          sp.player.groundCol = g.course.colliders[pid];
          sp.player.lastGround = sp.player.groundCol;
          sp.player.grounded = true;
          sp.player.frozen = g.state !== 'play';
          sp.rig.snap(sp.player.pos, start ? L.start.yaw : p.yaw);
        },
        respawnP2() {
          const sp = g.split;
          if (!sp || this.resp) return;
          this.resp = true;
          sp.player.frozen = true;
          g.audio.fall();
          g.after(0.55, () => { this.resp = false; if (g.split) { this.spawnP2(this.cp, this.cp === g.L.start.plat); sp.player.frozen = false; } });
        },
        start() { if (g.split) g.split.player.frozen = false; this.t0 = g.raceTime; },
        frame() {
          const sp = g.split;
          if (!sp || sp.done) return;
          const pl = sp.player;
          if (pl.grounded && pl.groundCol && pl.groundCol.p) {
            const p = pl.groundCol.p;
            if (p.kind === 'checkpoint' && p.order > (g.L.platforms[this.cp].order ?? -1)) { this.cp = p.id; g.ui.toast('🚩 بازیکن ۲: پرچم'); }
            if (p.kind === 'finish') {
              sp.done = true;
              pl.frozen = true;
              pl.cele = true;
              this.p2time = g.raceTime;
              if (!g.finished) g.finishRace({ lose: true, title: '🔵 بازیکن ۲ برد!' });
            }
          }
          const seg = pl.lastGround && pl.lastGround.p ? pl.lastGround.p.seg : 0;
          const killY = g.L.killY[Math.min(g.L.killY.length - 1, seg)] ?? -40;
          if (pl.pos.y < killY || pl.pos.y < g.world.groundY + 3) this.respawnP2();
          const pr = g.bots.playerProgress(pl.lastGround ? pl.lastGround.p : null) / g.L.route.length;
          self.p2hud.hidden = false;
          self.p2hud.textContent = `🔵 بازیکن ۲ · ${fa(Math.round(pr * 100))}٪`;
        },
        finishing(ctx) {
          const sp = g.split;
          const p2won = sp && sp.done && (!this.p2time || this.p2time <= g.raceTime);
          ctx.extraStandings = [{ name: 'بازیکن ۲', color: '#3de1ff', time: sp && sp.done ? this.p2time : 0, sort: sp && sp.done ? this.p2time : 1e8 }];
          if (p2won) { ctx.title = '🔵 بازیکن ۲ برد!'; ctx.flatReward = 20; }
          else { ctx.title = '🟠 بازیکن ۱ برد!'; ctx.win = true; ctx.rank = 1; ctx.rewardMul = 0.6; }
          ctx.lose = false;
        },
        cleanupP2() {
          if (!g.split) return;
          g.scene.remove(g.split.player.char.root);
          g.split.player.char.dispose && g.split.player.char.dispose();
          g.split = null;
          g.input.split = false;
          g.onResize();
        },
        cleanup() { this.cleanupP2(); },
      };
    }
    return {};
  }
}
