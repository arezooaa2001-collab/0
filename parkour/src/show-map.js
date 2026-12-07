// نقشهٔ سفر (صفحهٔ «🗺️ مراحل»): کلید «نقشه / فهرست» بالای صفحه؛ در حالت نقشه، جاده‌ای پیچان از مرحلهٔ ۱ (پایین)
// تا قلهٔ مرحلهٔ ۱۰۰۰ (بالا) از میان سرزمین‌هایی به نام محیط‌های بازی (هر ۸ مرحله یک سرزمین، با شهرهای ایرانی).
// - هر مرحله یک گره: ستاره‌ها و مدال از save.data.medals، رتبه از save.data.stats، قفل‌ها خاکستری، باس هر ۵۰ مرحله
//   با نشان ویژه، مرحلهٔ فعلی با نشانگر بازیکن؛ لمس گره همان مرحله را شروع می‌کند (فقط تا save.modeMaxLevel).
// - مجازی: فقط بخش دیده‌شدهٔ ۱۰۰۰ مرحله روی یک بوم چسبان کشیده می‌شود (اسکرول بومی مرورگر، رسم با هر اسکرول).
// - همهٔ نقش‌ها رویه‌ای و تازه‌اند (هیچ تصویر یا بنای واقعی کپی نشده).
import { MODES, MAX_LEVEL, themeForLevel, themeOverride } from './config.js';
import { MEDAL_COLORS } from './solver.js';
import { clamp, mulberry32, fa } from './util.js';
import { FONT, tr, num, isEn, mixCss, roundRect, showStore } from './show-util.js';

const STEP = 66; // فاصلهٔ عمودی گره‌ها
const PAD_T = 170, PAD_B = 96;
const REGION = 8;
const TOTAL = PAD_T + (MAX_LEVEL - 1) * STEP + PAD_B;
const TAU = Math.PI * 2;
const yOf = (i) => TOTAL - PAD_B - (i - 1) * STEP;

export const MAP_CSS = `
#levels .panel-head{flex-wrap:wrap;row-gap:8px}
#levels .panel-head .close{order:2}
.show-lvbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;order:1}
@media (max-width:640px){#levels .panel-head .show-lvbar{order:3;flex-basis:100%}}
.show-seg{display:inline-flex;gap:2px;padding:3px;border-radius:12px;background:rgba(255,255,255,.06);border:1px solid var(--line)}
.show-seg button{border:0;background:transparent;color:var(--ink-2);padding:6px 12px;border-radius:9px;font-weight:800;font-size:13.5px;min-height:34px;white-space:nowrap}
.show-seg button.on{background:linear-gradient(100deg,var(--peak-a),var(--peak-b));color:#fff;box-shadow:0 4px 14px rgba(255,61,139,.3)}
.show-mchips{display:flex;gap:4px}
.show-mchip{border:1px solid var(--line);background:rgba(255,255,255,.05);border-radius:99px;min-width:36px;min-height:34px;padding:0 9px;font-size:14px;font-weight:800;color:var(--ink)}
.show-mchip.on{border-color:var(--peak-a);box-shadow:inset 0 0 0 1px var(--peak-a);background:rgba(255,122,61,.16)}
.show-mchip.locked{opacity:.45}
@media (max-width:640px){.show-lvbar .show-here{margin-inline-start:auto}}
@media (max-width:440px){.show-lvbar .show-here span{display:none}.show-lvbar{gap:6px}.show-seg button{padding:6px 10px}.show-mchip{min-width:34px;padding:0 7px}}
#levels.show-mapview .panel{height:min(100%,880px)}
#levels.show-mapview .pager,#levels.show-mapview .level-grid{display:none}
.show-map{position:relative;flex:1;min-height:180px;margin:10px 12px 12px;border-radius:16px;overflow:hidden;border:1px solid var(--line);background:#0b0a1a}
.show-map-scroll{position:absolute;inset:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin;-webkit-overflow-scrolling:touch}
.show-map-cv{position:sticky;top:0;display:block;width:100%}
.show-map-me{position:absolute;left:0;top:0;width:40px;height:52px;margin:-62px 0 0 -20px;pointer-events:none;filter:drop-shadow(0 6px 10px rgba(0,0,0,.5))}
.show-map-me span{position:absolute;inset:0;animation:showPin 1.4s ease-in-out infinite}
.show-map-me i{position:absolute;left:4px;top:0;width:32px;height:32px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:linear-gradient(135deg,var(--peak-a),var(--peak-b));border:2px solid #fff}
.show-map-me b{position:absolute;left:11px;top:7px;width:18px;height:18px;border-radius:50%;background:var(--pc,#ff6a3d);border:2px solid #fff}
@keyframes showPin{50%{transform:translateY(-6px)}}
`;

// محیط پایهٔ چرخش (بدون محیط ویژهٔ فصل) برای نام سرزمین‌ها
function baseTheme(level, mode) {
  const fn = themeOverride.fn;
  themeOverride.fn = null;
  try { return themeForLevel(level, mode); } finally { themeOverride.fn = fn; }
}

export class WorldMap {
  constructor(game) {
    this.g = game;
    this.view = showStore(game.save).levelView === 'list' ? 'list' : 'map';
    this.W = 0;
    this.H = 0;
    this.raf = 0;
    this.regions = {};
    const sec = (this.sec = document.getElementById('levels'));
    const panel = sec.querySelector('.panel');
    const bar = (this.bar = document.createElement('div'));
    bar.className = 'show-lvbar';
    bar.innerHTML = `<div class="show-seg" role="tablist"><button type="button" role="tab" data-v="map">🗺️ نقشه</button><button type="button" role="tab" data-v="list">▦ فهرست</button></div><div class="show-mchips"></div><button type="button" class="btn small show-here" title="مرحلهٔ من" aria-label="مرحلهٔ من">📍<span> مرحلهٔ من</span></button>`;
    // کلید نقشه/فهرست و حالت‌ها در سربرگ صفحه (در گوشی عمودی یک ردیف زیر عنوان)
    const head = panel.querySelector('.panel-head');
    head.insertBefore(bar, head.querySelector('.close'));
    bar.querySelector('.show-seg').onclick = (e) => {
      const b = e.target.closest('button');
      if (b) { game.ui.click(); this.setView(b.dataset.v); }
    };
    bar.querySelector('.show-here').onclick = () => { game.ui.click(); this.scrollTo(game.save.data.level, true); };
    this.chips = bar.querySelector('.show-mchips');
    const box = (this.box = document.createElement('div'));
    box.className = 'show-map';
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', 'نقشهٔ سفر مراحل'); // روی بوم ترجمه نمی‌شود (i18n بوم را نمی‌گردد)
    box.innerHTML = `<div class="show-map-scroll"><canvas class="show-map-cv"></canvas><div class="show-map-pad"></div><div class="show-map-me"><span><i></i><b></b></span></div></div>`;
    panel.appendChild(box);
    this.scroll = box.querySelector('.show-map-scroll');
    this.cv = box.querySelector('canvas');
    this.ctx = this.cv.getContext('2d');
    this.pad = box.querySelector('.show-map-pad');
    this.me = box.querySelector('.show-map-me');
    this.scroll.addEventListener('scroll', () => this.queue(), { passive: true });
    this.cv.addEventListener('click', (e) => this.tap(e));
    this.cv.addEventListener('mousemove', (e) => { this.cv.style.cursor = this.hit(e) ? 'pointer' : ''; });
    addEventListener('resize', () => { if (this.shown()) this.layout(true); });
    // صفحهٔ مراحل با ui.buildLevels ساخته می‌شود (باز شدن و ورق زدن)؛ نقشه هم همان لحظه تازه می‌شود
    const ui = game.ui, build = ui.buildLevels.bind(ui);
    ui.buildLevels = () => { build(); this.refresh(); };
    this.setView(this.view, true);
  }
  shown() {
    return this.view === 'map' && this.sec.classList.contains('show');
  }
  setView(v, quiet) {
    this.view = v === 'list' ? 'list' : 'map';
    const st = showStore(this.g.save);
    if (st.levelView !== this.view) { st.levelView = this.view; if (!quiet) this.g.save.save(); }
    this.sec.classList.toggle('show-mapview', this.view === 'map');
    this.box.hidden = this.view !== 'map';
    this.bar.querySelector('.show-here').hidden = this.view !== 'map';
    for (const b of this.bar.querySelectorAll('.show-seg button')) {
      b.classList.toggle('on', b.dataset.v === this.view);
      b.setAttribute('aria-selected', String(b.dataset.v === this.view));
    }
    if (!quiet) this.refresh();
  }
  refresh() {
    this.buildChips();
    if (this.view !== 'map' || !this.sec.classList.contains('show')) return;
    this.layout(false);
    this.scrollTo(this.g.save.data.level, false);
  }
  buildChips() {
    const g = this.g, save = g.save, cur = save.s.mode;
    this.chips.innerHTML = '';
    for (const m of MODES) {
      const open = save.modeUnlocked(m.id);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `show-mchip${m.id === cur ? ' on' : ''}${open ? '' : ' locked'}`;
      b.textContent = open ? m.icon : '🔒';
      b.title = m.name;
      b.setAttribute('aria-label', m.name);
      b.onclick = () => {
        if (!open) {
          g.audio.error();
          g.ui.toast(`حالت «${m.name}» بعد از رد کردن مرحلهٔ ${fa(m.unlock)} باز می‌شود.`);
          return;
        }
        if (m.id === save.s.mode) return;
        g.ui.click();
        save.s.mode = m.id;
        save.save();
        g.ui.refreshMenu();
        g.onModeChanged();
        g.ui.buildLevels();
      };
      this.chips.appendChild(b);
    }
  }

  // ---------- چیدمان و اسکرول ----------
  layout(keep) {
    const sc = this.scroll, W = sc.clientWidth, H = sc.clientHeight;
    if (!W || !H) return;
    const mid = keep && this.H ? sc.scrollTop + this.H / 2 : -1;
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.W = W;
    this.H = H;
    this.dpr = dpr;
    this.amp = Math.min(W * 0.27, 150);
    this.cv.style.height = `${H}px`;
    this.cv.width = Math.round(W * dpr);
    this.cv.height = Math.round(H * dpr);
    this.pad.style.height = `${TOTAL - H}px`;
    // نشانگر بازیکن روی مرحلهٔ فعلی
    const lv = this.g.save.data.level;
    this.me.style.transform = `translate(${this.xOf(yOf(lv)).toFixed(1)}px, ${yOf(lv)}px)`;
    const g = this.g;
    this.me.style.setProperty('--pc', (g.player && g.player.char && g.player.char.look && g.player.char.look.shirt) || '#ff6a3d');
    if (mid >= 0) sc.scrollTop = mid - H / 2;
    this.draw();
  }
  xOf(y) {
    return this.W / 2 + this.amp * Math.sin(y / 190) * (0.75 + 0.25 * Math.sin(y / 1370));
  }
  scrollTo(level, smooth) {
    const top = clamp(yOf(level) - this.H * 0.55, 0, TOTAL - this.H);
    if (smooth && this.scroll.scrollTo) this.scroll.scrollTo({ top, behavior: 'smooth' });
    else this.scroll.scrollTop = top;
    this.draw();
  }
  queue() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); });
  }
  regionTheme(k, mode) {
    const key = `${mode}:${k}`;
    return this.regions[key] || (this.regions[key] = baseTheme(k * REGION + 1, mode));
  }

  // ---------- رسم بخش دیده‌شده ----------
  draw() {
    if (!this.shown() || !this.W) return;
    const g = this.g, c = this.ctx, W = this.W, H = this.H, dpr = this.dpr;
    const s = this.scroll.scrollTop, mode = g.save.s.mode;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    c.save();
    c.translate(0, -s);
    // سرزمین‌ها (هر ۸ مرحله)
    const lvTop = clamp(Math.floor((TOTAL - PAD_B - s) / STEP) + 2, 1, MAX_LEVEL);
    const lvBot = clamp(Math.floor((TOTAL - PAD_B - (s + H)) / STEP), 1, MAX_LEVEL);
    const k0 = Math.floor((lvBot - 1) / REGION), k1 = Math.floor((lvTop - 1) / REGION);
    for (let k = k0; k <= k1; k++) this.region(k, mode);
    if (s < PAD_T + 60) this.summit();
    this.road(s, H);
    const d = g.save.data, maxL = g.save.modeMaxLevel(mode);
    for (let i = Math.max(1, lvBot - 1); i <= Math.min(MAX_LEVEL, lvTop + 1); i++) this.node(i, mode, d, maxL);
    for (let k = k0; k <= k1; k++) this.regionLabel(k, mode);
    if (s + H > TOTAL - PAD_B - 30) this.startBanner();
    c.restore();
  }
  bandRect(k) {
    const a = k * REGION + 1, b = Math.min(MAX_LEVEL, a + REGION - 1);
    return [k === Math.floor((MAX_LEVEL - 1) / REGION) ? 0 : yOf(b) - STEP / 2, a === 1 ? TOTAL : yOf(a) + STEP / 2];
  }
  region(k, mode) {
    const c = this.ctx, W = this.W, th = this.regionTheme(k, mode);
    const [y0, y1] = this.bandRect(k);
    const sky = th.sky || { top: '#223', horizon: '#556', bottom: '#334' };
    const gr = c.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, mixCss(sky.top, '#0b0a1a', 0.42));
    gr.addColorStop(0.62, mixCss(sky.horizon, '#0b0a1a', 0.5));
    gr.addColorStop(1, mixCss((th.groundColor && th.groundColor[0]) || sky.bottom, '#0b0a1a', 0.35));
    c.fillStyle = gr;
    c.fillRect(0, y0, W, y1 - y0);
    const rng = mulberry32(k * 7919 + mode.length * 131);
    // ستاره‌ها برای محیط‌های شب
    if ((th.stars || 0) > 0.35 || (th.night || 0) > 0.6) {
      c.fillStyle = 'rgba(255,255,255,.75)';
      for (let i = 0; i < 26; i++) {
        const x = rng() * W, y = y0 + rng() * (y1 - y0) * 0.6, r = rng() * 1.3 + 0.3;
        c.fillRect(x, y, r, r);
      }
    }
    // خورشید/ماه و تپه‌های دور برای عمق
    if (th.scenery !== 'planet' && th.scenery !== 'planets' && th.sun) {
      const sy = y0 + (y1 - y0) * (0.22 + rng() * 0.25), sr = 14 + (th.sun.size || 1) * 9, rx = this.xOf(sy);
      // دور از جاده، در سمت بازتر
      const sx = rx > W / 2 ? Math.max(sr + 8, rx - W * (0.28 + rng() * 0.12)) : Math.min(W - sr - 8, rx + W * (0.28 + rng() * 0.12));
      const glow = c.createRadialGradient(sx, sy, sr * 0.4, sx, sy, sr * 3);
      glow.addColorStop(0, mixCss(th.sun.color, '#000000', 0.1));
      glow.addColorStop(0.3, 'rgba(255,255,255,0.08)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = glow;
      c.beginPath();
      c.arc(sx, sy, sr * 3, 0, TAU);
      c.fill();
      c.fillStyle = mixCss(th.sun.color, '#ffffff', 0.25);
      c.beginPath();
      c.arc(sx, sy, sr, 0, TAU);
      c.fill();
    }
    const hill = mixCss((th.groundColor && th.groundColor[1]) || sky.horizon, '#0b0a1a', 0.62);
    c.fillStyle = hill;
    c.globalAlpha = 0.55;
    c.beginPath();
    c.moveTo(0, y1);
    const ph = rng() * 6, hy = y1 - (y1 - y0) * 0.3;
    for (let x = 0; x <= W; x += 16) c.lineTo(x, hy + Math.sin(x / 70 + ph) * 14 + Math.sin(x / 23 + ph * 2) * 5);
    c.lineTo(W, y1);
    c.closePath();
    c.fill();
    c.globalAlpha = 1;
    const sc = SCENES[th.scenery] || SCENES.islands;
    sc(c, rng, W, y0, y1, th);
    // مرز نرم با سرزمین بالایی
    const fade = c.createLinearGradient(0, y0, 0, y0 + 26);
    fade.addColorStop(0, 'rgba(11,10,26,.55)');
    fade.addColorStop(1, 'rgba(11,10,26,0)');
    c.fillStyle = fade;
    c.fillRect(0, y0, W, 26);
  }
  regionLabel(k, mode) {
    const g = this.g, c = this.ctx, th = this.regionTheme(k, mode);
    const a = k * REGION + 1, b = Math.min(MAX_LEVEL, a + REGION - 1);
    const [y0] = this.bandRect(k);
    const name = tr(g, th.name || ''), range = `${num(g, a)}–${num(g, b)}`;
    const rtl = !isEn(g);
    c.direction = rtl ? 'rtl' : 'ltr';
    c.font = `900 14px ${FONT}`;
    const w1 = c.measureText(name).width;
    c.font = `700 11.5px ${FONT}`;
    const w2 = c.measureText(range).width;
    const w = w1 + w2 + 34, h = 28, y = y0 + 12;
    // سمتی که جاده نیست (تا روی گره‌ای نیفتد)
    const roadRight = this.xOf(y + h / 2) > this.W / 2;
    const x = roadRight ? 12 : this.W - 12 - w;
    roundRect(c, x, y, w, h, 14);
    c.fillStyle = 'rgba(10,8,24,.72)';
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = th.trim || '#ffc94a';
    c.stroke();
    c.textBaseline = 'middle';
    c.textAlign = rtl ? 'right' : 'left';
    c.fillStyle = '#fff';
    c.font = `900 14px ${FONT}`;
    c.fillText(name, rtl ? x + w - 12 : x + 12, y + h / 2 + 1);
    c.fillStyle = th.trim || '#ffc94a';
    c.font = `700 11.5px ${FONT}`;
    c.fillText(range, rtl ? x + 12 + w2 : x + w - 12 - w2, y + h / 2 + 1);
  }
  road(s, H) {
    const c = this.ctx, maxL = this.g.save.modeMaxLevel(this.g.save.s.mode);
    const yA = s - 30, yB = s + H + 30, yDone = yOf(maxL);
    const path = (from, to) => {
      c.beginPath();
      for (let y = from; ; y += 9) {
        const yy = Math.min(y, to);
        if (y === from) c.moveTo(this.xOf(yy), yy); else c.lineTo(this.xOf(yy), yy);
        if (yy >= to) break;
      }
    };
    c.lineCap = 'round';
    c.lineJoin = 'round';
    path(yA, yB);
    c.strokeStyle = 'rgba(6,5,16,.55)';
    c.lineWidth = 30;
    c.stroke();
    c.strokeStyle = 'rgba(214,200,176,.26)';
    c.lineWidth = 20;
    c.stroke();
    // بخش طی‌شده طلایی
    const dA = Math.max(yA, yDone);
    if (dA < yB) {
      path(dA, yB);
      c.strokeStyle = 'rgba(255,201,74,.42)';
      c.lineWidth = 20;
      c.stroke();
    }
    path(yA, yB);
    c.setLineDash([7, 9]);
    c.strokeStyle = 'rgba(255,255,255,.5)';
    c.lineWidth = 2;
    c.stroke();
    c.setLineDash([]);
  }
  node(i, mode, d, maxL) {
    const g = this.g, c = this.ctx, y = yOf(i), x = this.xOf(y);
    const locked = i > maxL, boss = i % 50 === 0 && g.save.lab('boss'), cur = i === d.level;
    const md = d.medals[`${mode}:${i}`];
    const st = d.stats[`${mode}:${i}`] || (mode === 'forward' ? d.stats[i] : null);
    const th = themeForLevel(i, mode), base = this.regionTheme(Math.floor((i - 1) / REGION), mode);
    const R = boss ? 23 : 17;
    // سایه
    c.fillStyle = 'rgba(0,0,0,.32)';
    c.beginPath();
    c.ellipse(x, y + R * 0.75, R * 0.95, R * 0.38, 0, 0, TAU);
    c.fill();
    // بدنه
    c.beginPath();
    if (boss) for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + Math.PI / 6; c[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * R, y + Math.sin(a) * R); }
    else c.arc(x, y, R, 0, TAU);
    c.closePath();
    if (locked) c.fillStyle = '#34324a';
    else {
      const gr = c.createRadialGradient(x - R * 0.35, y - R * 0.4, R * 0.1, x, y, R);
      const tint = boss ? '#ff4d6a' : base.trim || '#ffc94a';
      gr.addColorStop(0, mixCss(tint, '#ffffff', 0.45));
      gr.addColorStop(1, mixCss(tint, '#1a1230', 0.45));
      c.fillStyle = gr;
    }
    c.fill();
    c.lineWidth = cur ? 4 : 2.5;
    c.strokeStyle = locked ? '#57546f' : cur ? '#ff7a3d' : md && md.medal >= 0 ? MEDAL_COLORS[md.medal] : i === maxL ? '#7ef0ff' : 'rgba(255,255,255,.85)';
    c.stroke();
    if (!locked && i === maxL && !st) {
      c.beginPath();
      c.arc(x, y, R + 6, 0, TAU);
      c.strokeStyle = 'rgba(126,240,255,.45)';
      c.lineWidth = 2;
      c.stroke();
    }
    // نشان باس: صورت ربات
    if (boss) {
      c.fillStyle = locked ? '#57546f' : '#1a0f22';
      roundRect(c, x - 10, y - 13, 20, 14, 4);
      c.fill();
      c.fillStyle = locked ? '#77748f' : '#ff3d5a';
      c.fillRect(x - 6, y - 9, 4, 4);
      c.fillRect(x + 2, y - 9, 4, 4);
      c.fillRect(x - 1, y - 18, 2, 5);
    }
    // شماره
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 ${boss ? 12 : i >= 100 ? 12.5 : 14}px ${FONT}`;
    c.fillStyle = locked ? '#8c89a6' : '#ffffff';
    c.fillText(num(g, i), x, boss ? y + 9 : y + 1);
    if (locked) this.lock(x + R * 0.72, y - R * 0.72);
    else if (md) {
      // سه ستاره روی کمان بالای گره
      for (let k = 0; k < 3; k++) {
        const a = -Math.PI / 2 + (k - 1) * 0.62;
        this.star(x + Math.cos(a) * (R + 8), y + Math.sin(a) * (R + 8), 5.2, md.stars && md.stars[k]);
      }
    }
    // رتبهٔ سه نفر اول
    if (st && st.rank <= 3) {
      c.beginPath();
      c.arc(x + R * 0.78, y + R * 0.7, 5, 0, TAU);
      c.fillStyle = ['#ffc93d', '#d9e2ee', '#e0915a'][st.rank - 1];
      c.fill();
      c.lineWidth = 1.5;
      c.strokeStyle = '#120f22';
      c.stroke();
    }
    // محیط ویژهٔ فصل
    if (th !== base && !locked) {
      c.beginPath();
      c.arc(x - R * 0.8, y + R * 0.7, 4.5, 0, TAU);
      c.fillStyle = th.trim || '#ffd76a';
      c.fill();
    }
  }
  star(x, y, r, on) {
    const c = this.ctx;
    c.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.45 : r;
      c[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    c.closePath();
    c.fillStyle = on ? '#ffc93d' : 'rgba(255,255,255,.22)';
    c.fill();
    if (on) { c.lineWidth = 1; c.strokeStyle = '#7a4a00'; c.stroke(); }
  }
  lock(x, y) {
    const c = this.ctx;
    c.fillStyle = '#1a1830';
    c.beginPath();
    c.arc(x, y, 8, 0, TAU);
    c.fill();
    c.strokeStyle = '#a9a6c4';
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(x, y - 1.5, 2.6, Math.PI, 0);
    c.stroke();
    c.fillStyle = '#a9a6c4';
    c.fillRect(x - 3.6, y - 1.2, 7.2, 5.2);
  }
  summit() {
    const g = this.g, c = this.ctx, W = this.W, y = PAD_T - 40;
    c.fillStyle = 'rgba(255,255,255,.08)';
    c.beginPath();
    c.moveTo(W / 2 - 150, y + 60);
    c.lineTo(W / 2 - 30, y - 70);
    c.lineTo(W / 2, y - 92);
    c.lineTo(W / 2 + 34, y - 64);
    c.lineTo(W / 2 + 160, y + 60);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(255,255,255,.5)';
    c.beginPath();
    c.moveTo(W / 2 - 30, y - 70);
    c.lineTo(W / 2, y - 92);
    c.lineTo(W / 2 + 34, y - 64);
    c.lineTo(W / 2 + 12, y - 70);
    c.lineTo(W / 2 - 4, y - 60);
    c.closePath();
    c.fill();
    // جام
    c.fillStyle = '#ffc93d';
    c.beginPath();
    c.moveTo(W / 2 - 12, y - 128);
    c.lineTo(W / 2 + 12, y - 128);
    c.quadraticCurveTo(W / 2 + 12, y - 106, W / 2, y - 104);
    c.quadraticCurveTo(W / 2 - 12, y - 106, W / 2 - 12, y - 128);
    c.fill();
    c.fillRect(W / 2 - 2, y - 105, 4, 8);
    c.fillRect(W / 2 - 8, y - 98, 16, 4);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.direction = isEn(g) ? 'ltr' : 'rtl';
    c.font = `900 15px ${FONT}`;
    c.fillStyle = '#ffe08a';
    c.fillText(tr(g, 'قلهٔ اوج'), W / 2, y - 146);
  }
  startBanner() {
    const g = this.g, c = this.ctx, y = TOTAL - 34, x = this.xOf(TOTAL - PAD_B);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.direction = isEn(g) ? 'ltr' : 'rtl';
    c.font = `900 13px ${FONT}`;
    const t = tr(g, '🚩 شروع سفر'), w = c.measureText(t).width + 26;
    roundRect(c, x - w / 2, y - 14, w, 28, 14);
    c.fillStyle = 'rgba(10,8,24,.8)';
    c.fill();
    c.fillStyle = '#fff';
    c.fillText(t, x, y + 1);
  }

  // ---------- لمس ----------
  // جای گرهٔ مرحله روی صفحه (مختصات client) یا null اگر دیده نمی‌شود
  nodePoint(i) {
    if (!this.shown() || !this.W) return null;
    const r = this.cv.getBoundingClientRect(), y = yOf(i) - this.scroll.scrollTop;
    if (y < 0 || y > this.H) return null;
    return { x: r.left + this.xOf(yOf(i)), y: r.top + y };
  }
  hit(e) {
    if (!this.W) return 0;
    const r = this.cv.getBoundingClientRect();
    const y = this.scroll.scrollTop + (e.clientY - r.top), x = e.clientX - r.left;
    const i = Math.round((TOTAL - PAD_B - y) / STEP) + 1;
    if (i < 1 || i > MAX_LEVEL) return 0;
    const ny = yOf(i), nx = this.xOf(ny), R = i % 50 === 0 ? 33 : 27;
    return (x - nx) ** 2 + (y - ny) ** 2 <= R * R ? i : 0;
  }
  tap(e) {
    const i = this.hit(e);
    if (!i) return;
    const g = this.g, maxL = g.save.modeMaxLevel(g.save.s.mode);
    if (i > maxL) {
      g.audio.error();
      g.ui.toast(`مرحلهٔ ${fa(i)} قفل است`);
      return;
    }
    g.ui.click();
    g.save.data.level = i;
    g.save.save();
    g.startLevel(i);
  }
}

// ---------- نقش سرزمین‌ها (رویه‌ای) ----------
// هر تابع: (بوم، عدد تصادفی بذری، عرض، بالای سرزمین، پایین سرزمین، محیط)
const dark = (hex, t = 0.55) => mixCss(hex, '#0b0a1a', t);
const SCENES = {
  city(c, rng, W, y0, y1, th) {
    const base = y1 - 6, col = dark(th.palette ? th.palette[1] || th.palette[0] : '#445', 0.62), neon = th.id === 'neon';
    for (let x = -10; x < W; ) {
      const w = 16 + rng() * 34, h = 40 + rng() * (y1 - y0) * 0.42;
      c.fillStyle = col;
      c.fillRect(x, base - h, w, h);
      if (neon) { c.strokeStyle = rng() < 0.5 ? '#ff2ad4' : '#3de1ff'; c.lineWidth = 1.2; c.strokeRect(x + 0.5, base - h + 0.5, w - 1, h - 1); }
      c.fillStyle = neon ? 'rgba(255,90,230,.55)' : 'rgba(255,214,140,.5)';
      for (let wy = base - h + 6; wy < base - 6; wy += 9) for (let wx = x + 4; wx < x + w - 4; wx += 7) if (rng() < 0.35) c.fillRect(wx, wy, 3, 4);
      x += w + 2 + rng() * 8;
    }
  },
  islands(c, rng, W, y0, y1, th) {
    const tropic = th.id === 'tropic';
    for (let i = 0; i < 5; i++) {
      const x = rng() * W, y = y0 + 50 + rng() * (y1 - y0 - 110), w = 40 + rng() * 60;
      c.fillStyle = dark(th.groundColor ? th.groundColor[1] : '#cfe6ff', 0.35);
      c.beginPath();
      c.moveTo(x - w / 2, y);
      c.quadraticCurveTo(x, y - 14, x + w / 2, y);
      c.lineTo(x + w * 0.1, y + w * 0.55);
      c.closePath();
      c.fill();
      if (tropic) {
        c.strokeStyle = dark('#6b4a2a', 0.2);
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(x, y - 6);
        c.quadraticCurveTo(x + 6, y - 24, x + 3, y - 38);
        c.stroke();
        c.fillStyle = dark('#2fbf7a', 0.25);
        for (let k = 0; k < 5; k++) {
          const a = -Math.PI / 2 + (k - 2) * 0.62;
          c.beginPath();
          c.ellipse(x + 3 + Math.cos(a) * 11, y - 38 + Math.sin(a) * 6, 12, 3.5, a, 0, TAU);
          c.fill();
        }
      }
    }
    c.fillStyle = 'rgba(255,255,255,.16)';
    for (let i = 0; i < 4; i++) {
      const x = rng() * W, y = y0 + 30 + rng() * (y1 - y0 - 60);
      for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(x + k * 13, y - (k % 2) * 7, 11 + rng() * 6, 0, TAU); c.fill(); }
    }
  },
  mesas(c, rng, W, y0, y1, th) {
    const base = y1 - 4;
    c.fillStyle = dark(th.palette ? th.palette[2] || th.palette[0] : '#c97f4f', 0.45);
    for (let i = 0; i < 4; i++) {
      const x = rng() * W, w = 50 + rng() * 70, h = 40 + rng() * 70;
      c.beginPath();
      c.moveTo(x - w / 2 - 14, base);
      c.lineTo(x - w / 2, base - h);
      c.lineTo(x + w / 2, base - h);
      c.lineTo(x + w / 2 + 14, base);
      c.closePath();
      c.fill();
    }
    c.fillStyle = dark('#3a7a3a', 0.3);
    for (let i = 0; i < 5; i++) {
      const x = rng() * W, h = 14 + rng() * 12, y = base - 2;
      c.fillRect(x - 2, y - h, 4, h);
      c.fillRect(x - 7, y - h * 0.7, 4, 3);
      c.fillRect(x - 7, y - h * 0.7 - 6, 3, 7);
      c.fillRect(x + 3, y - h * 0.55, 4, 3);
      c.fillRect(x + 4, y - h * 0.55 - 5, 3, 6);
    }
  },
  mountains(c, rng, W, y0, y1, th) {
    const base = y1 - 2, lava = th.id === 'volcano';
    for (let i = 0; i < 6; i++) {
      const x = rng() * W, w = 70 + rng() * 90, h = 60 + rng() * (y1 - y0) * 0.45;
      c.fillStyle = lava ? '#24161a' : dark('#7a8fb0', 0.45);
      c.beginPath();
      c.moveTo(x - w / 2, base);
      c.lineTo(x, base - h);
      c.lineTo(x + w / 2, base);
      c.closePath();
      c.fill();
      c.fillStyle = lava ? 'rgba(255,90,26,.8)' : 'rgba(240,248,255,.75)';
      c.beginPath();
      c.moveTo(x - w * 0.13, base - h * 0.74);
      c.lineTo(x, base - h);
      c.lineTo(x + w * 0.13, base - h * 0.74);
      c.lineTo(x + w * 0.04, base - h * 0.8);
      c.lineTo(x - w * 0.04, base - h * 0.7);
      c.closePath();
      c.fill();
    }
  },
  planet(c, rng, W, y0, y1) {
    const x = W * (0.15 + rng() * 0.7), y = y0 + (y1 - y0) * (0.3 + rng() * 0.4), r = 30 + rng() * 26;
    const gr = c.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
    gr.addColorStop(0, '#9aa8ff');
    gr.addColorStop(1, '#2a2160');
    c.fillStyle = gr;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
    c.strokeStyle = 'rgba(200,210,255,.5)';
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(x, y, r * 1.7, r * 0.45, -0.35, 0, TAU);
    c.stroke();
    c.fillStyle = '#c9ced8';
    for (let i = 0; i < 3; i++) { const sx = rng() * W, sy = y0 + rng() * (y1 - y0); c.beginPath(); c.arc(sx, sy, 3 + rng() * 5, 0, TAU); c.fill(); }
  },
  trees(c, rng, W, y0, y1) {
    const base = y1 - 4;
    for (let i = 0; i < 12; i++) {
      const x = rng() * W, h = 30 + rng() * 50;
      c.fillStyle = '#2a1e14';
      c.fillRect(x - 2.5, base - h * 0.45, 5, h * 0.45);
      c.fillStyle = dark(rng() < 0.5 ? '#2f8a5a' : '#3cbf8a', 0.45);
      c.beginPath();
      c.arc(x, base - h * 0.62, h * 0.32, 0, TAU);
      c.fill();
    }
    c.fillStyle = 'rgba(160,255,190,.8)';
    for (let i = 0; i < 18; i++) { const x = rng() * W, y = y0 + 30 + rng() * (y1 - y0 - 40); c.beginPath(); c.arc(x, y, 1.6, 0, TAU); c.fill(); }
  },
  mountainsWire(c, rng, W, y0, y1) {
    const base = y1 - 4, sx = W * (0.2 + rng() * 0.6), sy = base - 70;
    const sun = c.createLinearGradient(0, sy - 46, 0, sy + 46);
    sun.addColorStop(0, '#ffd36b');
    sun.addColorStop(1, '#ff3d8b');
    c.fillStyle = sun;
    c.beginPath();
    c.arc(sx, sy, 46, Math.PI, 0);
    c.fill();
    c.fillStyle = 'rgba(18,2,43,.9)';
    for (let k = 0; k < 4; k++) c.fillRect(sx - 48, sy - 26 + k * 7, 96, 2 + k);
    c.strokeStyle = 'rgba(0,240,255,.55)';
    c.lineWidth = 1.2;
    for (let i = 0; i < 4; i++) {
      const x = rng() * W, w = 60 + rng() * 80, h = 30 + rng() * 40;
      c.beginPath();
      c.moveTo(x - w / 2, base);
      c.lineTo(x, base - h);
      c.lineTo(x + w / 2, base);
      c.moveTo(x - w / 4, base);
      c.lineTo(x, base - h);
      c.lineTo(x + w / 4, base);
      c.stroke();
    }
  },
  persia(c, rng, W, y0, y1, th) {
    const base = y1 - 4, pal = th.palette || ['#c4704a', '#e8d2a8', '#2f9ca0'];
    const wall = dark(pal[1] || '#e8d2a8', 0.5), tile = dark(pal[2] || pal[0], 0.3), gold = th.trim || '#ffc94a';
    const garden = th.id === 'persia5';
    for (let x = -10; x < W; ) {
      const kind = rng();
      if (garden && kind < 0.45) {
        // سرو
        const h = 34 + rng() * 26;
        c.fillStyle = dark('#2f7a4a', 0.35);
        c.beginPath();
        c.ellipse(x + 6, base - h / 2, 6, h / 2, 0, 0, TAU);
        c.fill();
        x += 16 + rng() * 10;
        continue;
      }
      if (kind < 0.42) {
        // خانه با گنبد
        const w = 30 + rng() * 26, h = 24 + rng() * 30;
        c.fillStyle = wall;
        c.fillRect(x, base - h, w, h);
        c.fillStyle = tile;
        c.beginPath();
        c.moveTo(x + 3, base - h);
        c.bezierCurveTo(x + 2, base - h - w * 0.55, x + w * 0.4, base - h - w * 0.62, x + w / 2, base - h - w * 0.82);
        c.bezierCurveTo(x + w * 0.6, base - h - w * 0.62, x + w - 2, base - h - w * 0.55, x + w - 3, base - h);
        c.closePath();
        c.fill();
        c.fillStyle = gold;
        c.fillRect(x + w / 2 - 1, base - h - w * 0.82 - 7, 2, 7);
        // در طاق‌دار
        c.fillStyle = 'rgba(12,10,26,.75)';
        const dw = w * 0.32;
        c.beginPath();
        c.moveTo(x + w / 2 - dw / 2, base);
        c.lineTo(x + w / 2 - dw / 2, base - h * 0.45);
        c.quadraticCurveTo(x + w / 2, base - h * 0.75, x + w / 2 + dw / 2, base - h * 0.45);
        c.lineTo(x + w / 2 + dw / 2, base);
        c.closePath();
        c.fill();
        x += w + 4 + rng() * 6;
      } else if (kind < 0.7) {
        // بادگیر
        const w = 14 + rng() * 8, h = 50 + rng() * 40;
        c.fillStyle = wall;
        c.fillRect(x, base - h, w, h);
        c.fillStyle = 'rgba(12,10,26,.7)';
        for (let k = 0; k < 3; k++) c.fillRect(x + 2 + k * ((w - 4) / 3), base - h + 5, (w - 4) / 3 - 2, 14);
        c.fillStyle = gold;
        c.fillRect(x - 1, base - h - 2, w + 2, 3);
        x += w + 6 + rng() * 10;
      } else if (kind < 0.85) {
        // مناره
        const h = 70 + rng() * 40;
        c.fillStyle = tile;
        c.fillRect(x, base - h, 9, h);
        c.fillStyle = wall;
        c.fillRect(x - 3, base - h * 0.78, 15, 5);
        c.fillStyle = gold;
        c.beginPath();
        c.moveTo(x - 1, base - h);
        c.lineTo(x + 4.5, base - h - 12);
        c.lineTo(x + 10, base - h);
        c.closePath();
        c.fill();
        x += 18 + rng() * 10;
      } else {
        // پل طاق‌دار
        const w = 50 + rng() * 30, h = 20;
        c.fillStyle = wall;
        c.fillRect(x, base - h, w, 8);
        c.fillStyle = 'rgba(12,10,26,.55)';
        for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x + w * (k + 0.5) / 3, base, w / 8, Math.PI, 0); c.fill(); }
        x += w + 8;
      }
    }
    if (garden) {
      c.fillStyle = 'rgba(120,200,255,.35)';
      c.fillRect(W * 0.3, base - 3, W * 0.4, 4);
    }
  },
  // زیست‌بوم‌های ۵.۰: برج‌های شکسته و ستون دود، جزیره‌های قلعه‌دار با آبشار، سیارک‌ها و حلقه
  ruins(c, rng, W, y0, y1) {
    const base = y1 - 4, sx = W * (0.15 + rng() * 0.7);
    // ستون دود دور
    for (let k = 0; k < 7; k++) {
      c.fillStyle = `rgba(40,34,32,${0.5 - k * 0.05})`;
      c.beginPath();
      c.arc(sx + k * k * 1.6, base - 30 - k * 16, 8 + k * 4, 0, TAU);
      c.fill();
    }
    for (let x = -10; x < W; ) {
      const w = 16 + rng() * 26, h = 30 + rng() * (y1 - y0) * 0.38, cut = 6 + rng() * 18;
      c.fillStyle = dark('#8b8681', 0.5);
      // بام شکستهٔ مورب
      c.beginPath();
      c.moveTo(x, base);
      c.lineTo(x, base - h + (rng() < 0.5 ? cut : 0));
      c.lineTo(x + w * 0.45, base - h);
      c.lineTo(x + w, base - h + cut);
      c.lineTo(x + w, base);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(90,50,34,.8)';
      c.lineWidth = 1;
      c.beginPath();
      for (let k = 0; k < 3; k++) { const rx = x + w * (0.3 + k * 0.15); c.moveTo(rx, base - h + 2); c.lineTo(rx + 1, base - h - 5); }
      c.stroke();
      c.fillStyle = 'rgba(15,12,12,.55)';
      for (let wy = base - h + 12; wy < base - 6; wy += 9) for (let wx = x + 4; wx < x + w - 4; wx += 7) c.fillRect(wx, wy, 3, 4);
      if (rng() < 0.4) { c.fillStyle = 'rgba(255,150,70,.8)'; c.fillRect(x + 4 + Math.floor(rng() * (w - 8) / 7) * 7, base - 10 - rng() * (h - 20), 3, 4); }
      if (rng() < 0.35) { c.fillStyle = dark('#4f6b33', 0.25); c.fillRect(x + w * 0.6, base - h + cut, 4, h * 0.35); }
      x += w + 4 + rng() * 12;
    }
  },
  skycastle(c, rng, W, y0, y1) {
    for (let i = 0; i < 4; i++) {
      const x = W * (0.12 + rng() * 0.76), y = y0 + 60 + rng() * (y1 - y0 - 120), w = 34 + rng() * 40;
      if (rng() < 0.6) {
        c.fillStyle = 'rgba(190,225,255,.45)';
        c.fillRect(x + w * 0.3, y + 4, 4, y1 - y - 10);
      }
      c.fillStyle = dark('#8c7b6c', 0.3);
      c.beginPath();
      c.moveTo(x - w / 2, y);
      c.lineTo(x + w / 2, y);
      c.lineTo(x + w * 0.08, y + w * 0.6);
      c.closePath();
      c.fill();
      c.fillStyle = dark('#7fd07a', 0.25);
      c.fillRect(x - w / 2, y - 3, w, 4);
      // قلعه: دیوار، دو برج با بام رنگی و پرچم
      c.fillStyle = dark('#efe6d4', 0.2);
      c.fillRect(x - w * 0.2, y - w * 0.32, w * 0.4, w * 0.32);
      for (const k of [-1, 1]) {
        const tx = x + k * w * 0.24;
        c.fillStyle = dark('#efe6d4', 0.2);
        c.fillRect(tx - 4, y - w * 0.5, 8, w * 0.5);
        c.fillStyle = k < 0 ? '#5a7fe0' : '#e05a7a';
        c.beginPath();
        c.moveTo(tx - 6, y - w * 0.5);
        c.lineTo(tx, y - w * 0.5 - 13);
        c.lineTo(tx + 6, y - w * 0.5);
        c.closePath();
        c.fill();
      }
      c.fillStyle = '#ffd36a';
      c.fillRect(x + w * 0.24, y - w * 0.5 - 22, 1.5, 10);
      c.fillRect(x + w * 0.24 + 1.5, y - w * 0.5 - 22, 7, 4);
    }
    c.fillStyle = 'rgba(160,240,255,.85)';
    for (let i = 0; i < 10; i++) { c.beginPath(); c.arc(rng() * W, y0 + 20 + rng() * (y1 - y0 - 30), 1.6, 0, TAU); c.fill(); }
  },
  planets(c, rng, W, y0, y1) {
    const cols = [['#ffb37a', '#7a3a20'], ['#9fd8ff', '#22426a'], ['#b9a593', '#4a3c34'], ['#7fe0c8', '#1a5a6a']];
    for (let i = 0; i < 3; i++) {
      const x = W * (0.12 + rng() * 0.76), y = y0 + (y1 - y0) * (0.2 + rng() * 0.6), r = 10 + rng() * (i ? 18 : 30);
      const [a, b] = cols[Math.floor(rng() * cols.length)];
      const gr = c.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
      gr.addColorStop(0, a);
      gr.addColorStop(1, b);
      c.fillStyle = gr;
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();
      if (!i) {
        c.strokeStyle = 'rgba(232,201,160,.55)';
        c.lineWidth = 3;
        c.beginPath();
        c.ellipse(x, y, r * 1.8, r * 0.42, 0.3, 0, TAU);
        c.stroke();
      }
    }
    c.fillStyle = dark('#857a6e', 0.25);
    for (let i = 0; i < 14; i++) {
      const x = rng() * W, y = y0 + 20 + rng() * (y1 - y0 - 30), s = 2 + rng() * 5;
      c.beginPath();
      c.moveTo(x - s, y);
      c.lineTo(x - s * 0.3, y - s * 0.8);
      c.lineTo(x + s, y - s * 0.3);
      c.lineTo(x + s * 0.5, y + s * 0.7);
      c.closePath();
      c.fill();
    }
  },
};
