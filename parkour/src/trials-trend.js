// «📱 چالش‌های ترند»: چالش‌های کوتاه با یک قانون روشن (گدازه، بی‌ترمز، پرش کور، کنترل برعکس، …)،
// «چالش امروز» با جایزهٔ کوچک و کارت اشتراک عمودی ۹:۱۶. مسیرها در trials-data.js هستند.
// قانون‌ها فقط با رویدادهای بازی (prepare/frame/player/fall/finishing) و اصلاح‌گرهای موجود کار می‌کنند.
import * as THREE from 'three';
import { TREND_CHALLENGES, featuredIndex, compileCourse, themeObj } from './trials-data.js';
import { docToLevel, validateLevel } from './editor-doc.js';
import { fa, faNum, formatTime } from './util.js';
import { openShareCard } from './trials-card.js';

const CSS = `
.tr-feat{display:flex;gap:12px;align-items:center;padding:12px;border-radius:16px;background:linear-gradient(135deg,rgba(255,122,61,.28),rgba(160,80,255,.22));border:1px solid rgba(255,210,122,.45);margin-bottom:10px;flex-wrap:wrap}
.tr-feat .ic{font-size:40px}
.tr-feat div{flex:1 1 180px}
.tr-feat b{font-size:16px}
.tr-feat small{display:block;color:#ffd27a;font-size:12px}
.tr-feat p{margin:4px 0 0;font-size:12.5px;line-height:1.7;color:#e6e9f5}
.tr-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}
.tr-card{display:flex;flex-direction:column;gap:4px;padding:10px;border-radius:14px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1)}
.tr-card h4{margin:0;font-size:14.5px;display:flex;gap:6px;align-items:center}
.tr-card h4 .ic{font-size:20px}
.tr-card p{margin:0;font-size:12px;line-height:1.65;color:#c9d2ea}
.tr-card .st{font-size:11.5px;color:#ffd27a}
.tr-card .btn{margin-top:auto}
.tr-card.won{border-color:rgba(120,230,140,.45)}
.trend-blind{position:absolute;inset:0;background:#05040c;opacity:.95;pointer-events:none;display:grid;place-items:center;color:#fff;font-size:42px}
.trend-res{display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center}
.trend-res .big{font-size:22px;font-weight:900}
.trend-res p{margin:0;font-size:12.5px;color:#c9d2ea}
`;
// جایزه‌ها: برد اول، برد تکراری، چالش امروز (یک بار در روز)، تلاش ناموفق
export const TREND_REWARD = { first: 50, again: 10, featured: 60, lose: 3 };
// چه چیزی در کارت و HUD نشان داده شود
const GOALS = { tricks: 1, landing: 1, wallrun: 1, fans: 1, style: 1, rails: 1, coins: 1 };
const MOD_OF = { giant: 'giant', night: 'night', jumps: 'lowGravity' };

function h(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}
export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const sec = (t) => fa(t.toFixed(1).replace('.', '٫'));

export class Trend {
  constructor(g, host) {
    this.g = g;
    this.host = host;
    this.list = TREND_CHALLENGES;
    this.cache = new Map();
    this.r = null; // چالش در جریان
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    this.body = g.ui.addScreen('trend', '📱 چالش‌های ترند', { wide: true, coins: true, onClose: () => host.backToHub() });
    this.blind = h('div', 'trend-blind', '🙈');
    this.blind.hidden = true;
    document.getElementById('ui').prepend(this.blind); // زیر HUD و دکمه‌های لمسی
    // قانون‌های «فقط پرش» و «آهسته» از ابتدا بسته‌بندی می‌شوند و فقط در همان چالش کاری می‌کنند
    const inp = g.input, baseRead = inp.read.bind(inp);
    inp.read = (yaw) => { const o = baseRead(yaw); if (this.auto && this.r) this.autoRun(o); return o; };
    const ex = g.extras, baseTs = ex.timeScale.bind(ex);
    ex.timeScale = () => { const s = baseTs(); return this.slow ? Math.min(s, 0.55) : s; };
    g.on('prepare', (L, extra) => this.onPrepare(L, extra));
    g.on('raceStart', () => { if (this.r) { this.r.hudT = 0; this.hud(true); } });
    g.on('frame', (dt, realDt, st) => { if (this.r && st === 'play' && !g.finished) this.onFrame(dt); });
    g.on('fall', () => this.r && this.onFall());
    g.on('player', (name, a, b) => this.r && this.onPlayer(name, a, b));
    g.on('finishing', (ctx) => this.onFinishing(ctx));
    g.on('results', (ctx, res) => this.onResults(ctx, res));
    g.on('leave', () => this.cleanup());
    g.on('menu', () => this.cleanup());
  }

  // ---------- ذخیره ----------
  get sv() {
    const d = this.g.save.data;
    let t = d.trend;
    if (!t || typeof t !== 'object' || Array.isArray(t)) t = d.trend = {};
    for (const k of ['w', 'best']) if (!t[k] || typeof t[k] !== 'object' || Array.isArray(t[k])) t[k] = {};
    return t;
  }
  wins(id) { return Math.max(0, this.sv.w[id] | 0); }
  featured() { return this.list[featuredIndex(dayKey())]; }
  featuredDone() { return this.sv.day === dayKey(); }

  // ---------- مسیر هر چالش ----------
  docOf(c) {
    let k = this.cache.get(c.id);
    if (!k) {
      const doc = compileCourse(c);
      const L0 = docToLevel(doc);
      k = { doc, dev: validateLevel(L0).devTime, level: L0.level };
      this.cache.set(c.id, k);
    }
    return k;
  }
  start(id) {
    const g = this.g, c = this.list.find((x) => x.id === id);
    if (!c) return false;
    g.extras.pendingMods = [];
    const base = { kind: 'trend', trendId: id, noProgress: true, noBoss: true, standardKit: true, modeLabel: `📱 ${c.name}`, hudLabel: `📱 ${c.name}` };
    if (c.s) {
      const k = this.docOf(c);
      g.startLevel(k.level, { ...base, mode: 'forward', makeL: () => { const L = docToLevel(k.doc); L.devTime = k.dev; return L; } });
    } else {
      const q = c.gen;
      g.startLevel(q.level, {
        ...base, mode: q.mode, salt: q.salt, lengthMul: q.lengthMul, sequence: q.sequence, theme: themeObj(c.theme, c.alt),
        abilities: { grapple: false }, flags: { moves: true, shortcuts: false, powerups: false, boss: false, mechanics: true },
        custom: 'trend', noPowerups: true, noShortcuts: true,
      });
    }
    return true;
  }

  // ---------- صفحهٔ چالش‌ها ----------
  open() {
    const g = this.g, body = this.body, sv = this.sv;
    g.ui.show('trend');
    g.ui.refreshCoins();
    body.innerHTML = '';
    const f = this.featured(), done = this.featuredDone();
    const feat = h('div', 'tr-feat', `<span class="ic">${f.icon}</span><div><small>⭐ چالش امروز ${done ? '· ✅ جایزهٔ امروز گرفته شد' : `· +${faNum(TREND_REWARD.featured)} سکهٔ ویژه`}</small><b>${f.name}</b><p>${f.desc}</p></div>`);
    const fb = h('button', 'btn primary', '▶️ شروع چالش امروز');
    fb.dataset.id = f.id;
    fb.onclick = () => { g.ui.click(); this.start(f.id); };
    feat.appendChild(fb);
    body.appendChild(feat);
    const won = this.list.filter((c) => this.wins(c.id) > 0).length;
    body.appendChild(h('p', 'note', `هر چالش یک قانون دارد. برد اول ${faNum(TREND_REWARD.first)} سکه، برد دوباره ${faNum(TREND_REWARD.again)} سکه. بعد از هر چالش کارت عمودی نتیجه‌ات را بساز و برای دوستانت بفرست.`));
    body.appendChild(h('p', 'tt-sec', `✅ ${fa(won)} از ${fa(this.list.length)} چالش انجام شده`));
    const grid = h('div', 'tr-grid');
    for (const c of this.list) {
      const w = this.wins(c.id);
      const card = h('div', `tr-card${w ? ' won' : ''}`, `<h4><span class="ic">${c.icon}</span>${c.name}</h4><p>${c.desc}</p><span class="st">${w ? `✅ برد: ${fa(w)}` : '✨ تازه'}</span>`);
      const b = h('button', `btn small${w ? '' : ' primary'}`, 'شروع');
      b.dataset.id = c.id;
      b.onclick = () => { g.ui.click(); this.start(c.id); };
      card.appendChild(b);
      grid.appendChild(card);
    }
    body.appendChild(grid);
    sv.seen = dayKey();
  }

  // ---------- قانون‌ها ----------
  onPrepare(L, extra) {
    this.cleanup();
    if (!extra || extra.kind !== 'trend') return;
    const c = this.list.find((x) => x.id === extra.trendId);
    if (!c) return;
    const g = this.g, dev = L.devTime || 20;
    const r = (this.r = {
      c, L, rule: c.rule, n: c.n || 0, lim: c.lim ? Math.ceil(c.lim * dev) : c.rule === 'timer' ? c.n : c.rule === 'coins' ? c.t : 0,
      count: 0, streak: 0, best: 0, set: new Set(), below: 0, air: 0, hard: false, ok: false, fail: null, hudT: 0, hudS: '',
    });
    const mod = MOD_OF[c.rule];
    if (mod) { g.extras.activeMods = [mod]; g.extras.applyMods(); }
    if (c.rule === 'mirror') g.input.mirror = true;
    if (c.rule === 'upside') g.canvas.style.transform = 'rotate(180deg)';
    if (c.rule === 'tiny') { g.player.char.root.scale.setScalar(0.6); g.camDistMul = 0.82; }
    if (c.rule === 'auto') this.auto = true;
    if (c.rule === 'style') this.slow = true;
    if (c.rule === 'rails') r.n = L.rails.length;
    if (c.rule === 'jumps') r.n = L.route.filter((e) => e.type === 'jump' || e.type === 'bounce').length + 3;
    if (c.rule === 'lava') this.makeLava(L);
    // «فقط پرش»: جهت مسیر از سکوی شروع
    if (c.rule === 'auto') {
      const s = L.platforms[L.start.plat];
      r.ax = s.x; r.az = s.z; r.yaw = L.start.yaw;
    }
  }
  cleanup() {
    const g = this.g;
    if (this.lava) { g.scene.remove(this.lava); this.lava.geometry.dispose(); this.lava.material.dispose(); this.lava = null; }
    if (this.r) {
      const rule = this.r.rule;
      if (rule === 'mirror') g.input.mirror = false;
      if (rule === 'upside') g.canvas.style.transform = '';
      if (rule === 'tiny') { g.player.char.root.scale.setScalar(1); g.camDistMul = 1; }
    }
    this.blind.hidden = true;
    this.auto = false;
    this.slow = false;
    this.r = null;
  }
  makeLava(L) {
    const g = this.g, R = Math.max(70, (L.bounds.radius || 40) * 1.8 + 40);
    const geo = new THREE.PlaneGeometry(R * 2, R * 2);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.86, depthWrite: false });
    const m = (this.lava = new THREE.Mesh(geo, mat));
    const s = L.platforms[L.start.plat];
    const y0 = s.top - 5, y1 = L.finish.y - 0.6;
    // گدازه در ۱٫۵ برابر زمان ایده‌آل به خط پایان می‌رسد
    this.r.lava = { y0, rate: Math.max(0.2, (y1 - y0) / ((L.devTime || 20) * 1.5)) };
    m.position.set(L.bounds.center.x, y0, L.bounds.center.z);
    m.renderOrder = 2;
    g.scene.add(m);
  }
  autoRun(o) {
    const r = this.r, pl = this.g.player;
    // جلو در جهت مسیر و کمی به سمت خط وسط؛ بازیکن فقط پرش (و سُر) دارد
    const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw);
    const e = (pl.pos.x - r.ax) * fz - (pl.pos.z - r.az) * fx; // فاصلهٔ کناری از خط وسط
    const k = Math.max(-0.5, Math.min(0.5, e * 0.6));
    let x = fx - fz * k, z = fz + fx * k;
    const m = Math.hypot(x, z);
    o.x = x / m; o.z = z / m; o.mag = 1;
  }
  fail(title) {
    const r = this.r;
    if (!r || r.fail || this.g.finished) return;
    r.fail = title;
    this.g.finishRace({ lose: true, title });
  }
  goalReached() {
    const r = this.r;
    if (r.ok) return;
    r.ok = true;
    if (r.rule === 'coins') { this.g.finishRace({ title: 'باران سکه تمام شد!' }); return; }
    this.g.ui.toast('✅ هدف چالش انجام شد! حالا تا خط پایان برو.', 'gold');
  }
  progress() {
    const r = this.r, g = this.g;
    switch (r.rule) {
      case 'tricks': case 'landing': return r.best;
      case 'wallrun': return r.count;
      case 'fans': case 'rails': return r.set.size;
      case 'style': return g.extras.trickScore || 0;
      case 'coins': return g.pickedCount || 0;
      default: return 0;
    }
  }
  onFrame(dt) {
    const r = this.r, g = this.g, pl = g.player, t = g.raceTime;
    if (r.lim && t > r.lim && !r.ok) return this.fail('وقت تمام شد!');
    switch (r.rule) {
      case 'lava': {
        const y = r.lava.y0 + r.lava.rate * Math.max(0, t - 2);
        this.lava.position.y = y;
        this.lava.material.color.setHSL(0.04 + 0.02 * Math.sin(t * 3), 1, 0.52);
        r.gap = pl.pos.y - y;
        if (r.gap < 0.1) return this.fail('گدازه گرفتت!');
        break;
      }
      case 'speed': {
        const hs = Math.hypot(pl.vel.x, pl.vel.z);
        r.speed = hs;
        if (t > 2.5 && hs < r.n) { r.below += dt; if (r.below > 0.7) return this.fail('ترمز کردی!'); } else r.below = 0;
        break;
      }
      case 'blind': {
        r.air = pl.grounded ? 0 : r.air + dt;
        this.blind.hidden = !(r.air > 0.18);
        break;
      }
      default:
        break;
    }
    if (GOALS[r.rule] && !r.ok && this.progress() >= r.n) this.goalReached();
    r.hudT -= dt;
    if (r.hudT <= 0) { r.hudT = 0.15; this.hud(false); }
  }
  hud() {
    const r = this.r, g = this.g, left = r.lim ? Math.max(0, r.lim - g.raceTime) : 0;
    const tm = r.lim ? ` · ⏰ ${sec(left)}` : '';
    let s, warn = r.lim && left < 5;
    switch (r.rule) {
      case 'lava': s = `🌋 ${fa(Math.max(0, Math.round(r.gap || 0)))} متر بالای گدازه`; warn = (r.gap || 9) < 3; break;
      case 'speed': s = `💨 سرعت ${sec(r.speed || 0)} از ${sec(r.n)}`; warn = r.below > 0; break;
      case 'auto': s = '👆 فقط پرش!'; break;
      case 'tricks': s = `✨ زنجیره ${fa(r.streak)} · بهترین ${fa(r.best)} از ${fa(r.n)}`; break;
      case 'landing': s = `🪶 فرود نرم ${fa(r.streak)} · بهترین ${fa(r.best)} از ${fa(r.n)}`; break;
      case 'onelife': s = '💀 فقط یک جان'; break;
      case 'wallrun': s = `🧱 دیوار ${fa(r.count)} از ${fa(r.n)}`; break;
      case 'fans': s = `💨 فن ${fa(r.set.size)} از ${fa(r.n)}`; break;
      case 'coins': s = `🪙 ${fa(g.pickedCount || 0)} از ${fa(r.n)}`; break;
      case 'style': s = `🎬 ${faNum(g.extras.trickScore || 0)} از ${faNum(r.n)}`; break;
      case 'jumps': s = `🌙 پرش ${fa(r.count)} از ${fa(r.n)}`; warn = r.count >= r.n - 1; break;
      case 'rails': s = `🛤️ ریل ${fa(r.set.size)} از ${fa(r.n)}`; break;
      default: s = `${r.c.icon} ${r.c.name}`;
    }
    if (r.ok) s = `✅ ${s}`;
    s += tm;
    if (s !== r.hudS) { r.hudS = s; this.host.setHud(s, warn); } else this.host.hud.classList.toggle('warn', !!warn);
  }
  onFall() {
    const r = this.r;
    r.streak = 0;
    if (r.rule === 'onelife') this.fail('افتادی!');
    else if (r.rule === 'rails') this.fail('افتادی! این چالش بی‌خطاست.');
  }
  onPlayer(name, a, b) {
    const r = this.r;
    if (this.g.state !== 'play') return;
    switch (name) {
      case 'onTrickLand':
        if (r.rule === 'tricks') { r.streak = a ? r.streak + 1 : 0; r.best = Math.max(r.best, r.streak); }
        else if (r.rule === 'landing' && !a) r.streak = 0;
        break;
      case 'onHardLand': if (r.rule === 'landing') r.hard = true; break;
      case 'onLand':
        if (r.rule !== 'landing') break;
        if (r.hard) { r.hard = false; r.streak = 0; } else if (a > 5) { r.streak++; r.best = Math.max(r.best, r.streak); }
        break;
      case 'onWallrun': if (r.rule === 'wallrun') r.count++; break;
      case 'onFan': if (r.rule === 'fans' && a) r.set.add(b); break;
      case 'onGrind': if (r.rule === 'rails' && a) r.set.add(b); break;
      case 'onJump':
        if (r.rule === 'jumps' && a !== 'rail') { r.count++; if (r.count > r.n) this.fail('پرش‌هایت تمام شد!'); }
        break;
      default:
        break;
    }
  }

  // ---------- پایان و جایزه ----------
  onFinishing(ctx) {
    const r = this.r;
    if (ctx.kind !== 'trend' || !r) return;
    const g = this.g, c = r.c, sv = this.sv;
    this.host.hideHud();
    this.blind.hidden = true;
    ctx.noNext = true;
    ctx.modeLabel = `📱 ${c.name}`;
    // رسیدن به خط پایان بدون انجام هدف = باخت
    if (!ctx.lose && GOALS[c.rule] && !r.ok && this.progress() < r.n) {
      ctx.lose = true;
      ctx.win = false;
      r.fail = 'به خط پایان رسیدی ولی هدف چالش انجام نشد!';
    }
    const win = !ctx.lose;
    ctx.win = win;
    let coins = 0;
    const lines = [];
    if (win) {
      const first = !this.wins(c.id);
      coins = first ? TREND_REWARD.first : TREND_REWARD.again;
      sv.w[c.id] = this.wins(c.id) + 1;
      if (!sv.best[c.id] || ctx.time < sv.best[c.id]) sv.best[c.id] = Math.round(ctx.time * 100) / 100;
      const feat = this.featured().id === c.id && !this.featuredDone();
      if (feat) { sv.day = dayKey(); coins += TREND_REWARD.featured; lines.push(`⭐ جایزهٔ چالش امروز: +${faNum(TREND_REWARD.featured)} سکه`); }
      g.save.stat('trendWins', 1);
      g.save.stat('trendDistinct', this.list.filter((x) => this.wins(x.id) > 0).length, true);
      ctx.title = `چالش «${c.name}» انجام شد!`;
      lines.unshift(first ? `🎉 اولین برد این چالش: +${faNum(TREND_REWARD.first)} سکه` : `💰 برد دوباره: +${faNum(TREND_REWARD.again)} سکه`);
    } else {
      coins = TREND_REWARD.lose;
      ctx.title = r.fail || ctx.title || 'این بار نشد!';
      lines.push(`💪 برای تلاش: +${faNum(coins)} سکه. دوباره امتحان کن!`);
    }
    const res = this.resultText(ctx, win);
    if (res) lines.unshift(res);
    ctx.flatReward = coins;
    ctx.lines.push(...lines);
    g.save.save();
    this.last = { id: c.id, c, win, time: ctx.time, coins, title: ctx.title, line: res, feat: this.featured().id === c.id };
  }
  // خلاصهٔ نتیجه برای کارت و نتایج
  resultText(ctx, win) {
    const r = this.r, g = this.g;
    const p = this.progress();
    switch (r.rule) {
      case 'tricks': case 'landing': return `بهترین زنجیره: ${fa(p)} از ${fa(r.n)}`;
      case 'wallrun': case 'fans': case 'rails': return `${fa(p)} از ${fa(r.n)}`;
      case 'coins': return `🪙 ${fa(p)} سکه در ${sec(ctx.time)} ثانیه`;
      case 'style': return `🎬 امتیاز نمایش: ${faNum(p)}`;
      case 'jumps': return `🌙 ${fa(r.count)} پرش`;
      case 'lava': return win ? `🌋 ${sec(ctx.time)} ثانیه بالاتر از گدازه` : '';
      default: return win ? `⏱️ ${formatTime(ctx.time)}${r.lim ? ` از ${formatTime(r.lim)}` : ''}` : '';
    }
  }
  onResults(ctx) {
    if (ctx.kind !== 'trend' || !this.last) return;
    const g = this.g, last = this.last, c = last.c;
    document.getElementById('resLevel').textContent = `📱 چالش ترند · ${c.name}`;
    const md = document.getElementById('resMedal');
    md.innerHTML = '';
    const w = h('div', 'trend-res');
    w.appendChild(h('div', 'big', last.win ? `✅ ${c.icon} انجام شد!` : `❌ ${c.icon} نشد!`));
    w.appendChild(h('p', '', c.desc));
    md.appendChild(w);
    document.getElementById('resCoinsDetail').textContent = last.win ? `پاداش چالش ${faNum(last.coins)}` : `پاداش تلاش ${faNum(last.coins)}`;
    g.ui.resultButton('🖼️ کارت اشتراک', () => this.shareCard(), 'primary');
    g.ui.resultButton('📱 چالش‌ها', () => { g.toMenu(); this.open(); });
  }
  // کارت ۹:۱۶ با عکس همین لحظه از دونده
  shareCard() {
    const last = this.last, g = this.g;
    if (!last) return null;
    return openShareCard(g, {
      kicker: last.feat ? '⭐ چالش امروز' : '📱 چالش ترند',
      icon: last.c.icon, title: last.c.name, ok: last.win,
      result: last.win ? '✅ انجام شد!' : '❌ نزدیک بود!',
      sub: last.line || formatTime(last.time),
      fileName: `parkour-ouj-${last.c.id}.png`,
      share: [`${last.c.icon} چالش «${last.c.name}» در پارکور اوج: ${last.win ? 'انجامش دادم!' : 'نزدیک بود!'}`, last.line || '', 'تو هم امتحان کن!'],
    });
  }
}
