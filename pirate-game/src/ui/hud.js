// In-game HUD: top bar (gold, ship health, level, time, weather, menu/map/photo buttons), compass strip,
// minimap, quest tracker, toasts, banners, prompts, parrot speech, progress bars, speedometer and tutorial hints.
// DOM is built once; update() only touches nodes whose value changed. The minimap redraws at ~10 Hz.
import { fa, faNum, clamp } from '../core/util.js';
import { worldCanvas, MAP_RES, drawPlayerArrow, drawShipDot, drawQuestX, emojiFont } from './map.js';
import { WORLD_SIZE } from '../world/data.js';

const WEATHER_ICON = { sunny: '☀️', cloudy: '⛅', fog: '🌫️', foggy: '🌫️', rain: '🌧️', rainy: '🌧️', storm: '⛈️' };
const WEATHER_NAME = { sunny: 'آفتابی', cloudy: 'ابری', fog: 'مه‌آلود', foggy: 'مه‌آلود', rain: 'بارانی', rainy: 'بارانی', storm: 'طوفانی' };
const AMMO = { normal: { i: '⚫', n: 'معمولی' }, chain: { i: '⛓️', n: 'زنجیری' }, color: { i: '🎨', n: 'رنگی' } };
const TAU = Math.PI * 2;
const DEG = 180 / Math.PI;
const MINI_RANGE = 520; // metres from centre to rim

function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function timeIcon(h) { if (h == null) return '☀️'; h = ((h % 24) + 24) % 24; return h >= 5 && h < 7.5 ? '🌅' : h >= 7.5 && h < 17 ? '☀️' : h >= 17 && h < 19.5 ? '🌇' : '🌙'; }
function wrapDeg(a) { a = (a + 180) % 360; if (a < 0) a += 360; return a - 180; }
function fmtDist(m) { return m >= 1000 ? `${fa((m / 1000).toFixed(1)).replace('.', '٫')} کیلومتر` : `${faNum(Math.round(m / 10) * 10)} متر`; }

export class HUD {
  constructor(root, game) {
    this.root = root; this.game = game; this.visible = true;
    this.v = {}; // last written values
    this.goldShown = null; this.goldTarget = 0; this.miniT = 0; this.hintT = 0; this.compassC = null;
    const L = this.layer = el('div', 'hud-layer noev');
    L.innerHTML = `
      <div class="hud-top">
        <div class="hud-row">
          <button class="menu-btn wood tap" data-a="menu" aria-label="منو">☰</button>
          <div class="chip gold-chip"><span class="coin"></span><b class="gv">۰</b></div>
          <div class="lvl tap" data-a="quests"><b>۱</b></div>
        </div>
        <div class="hud-row">
          <div class="chip hp-chip"><span class="ico">⛵</span><div class="hpbar"><i></i></div></div>
          <div class="chip title-chip"></div>
        </div>
        <div class="quest paper tap hidden" data-a="quests"><h4><span class="qi">📜</span><span class="qt"></span></h4><p class="qd"></p></div>
      </div>
      <div class="hud-left">
        <div class="hud-mini-row">
          <div class="minimap tap" data-a="map"><canvas></canvas><div class="north">ش</div></div>
          <div class="hud-side">
            <button class="rbtn wood tap" data-a="map" aria-label="نقشه">🗺️</button>
            <button class="rbtn wood tap" data-a="photo" aria-label="عکاسی">📸</button>
          </div>
        </div>
        <div class="time-row"><div class="chip time-chip"><span class="ti">☀️</span><span class="tl"></span><span class="wx"></span></div><div class="chip fps-chip hidden"></div></div>
      </div>
      <div class="compass"><div class="cwin"><div class="strip"></div><div class="center"></div><div class="mark hidden">❌</div></div><div class="dist hidden"></div></div>
      <div class="hud-mid"><div class="boss-bar hidden"><div class="name"></div><div class="bar"><i></i></div></div><div class="toasts"></div></div>
      <div class="island-name hidden"></div>
      <div class="prompt hidden"><span class="pi"></span> <span class="pt"></span></div>
      <div class="dig-bar hidden"><i></i><span>⛏️ در حال کندن...</span></div>
      <div class="underwater-air hidden"><i></i><span>🫧 هوا</span></div>
      <div class="speedo hidden">
        <div class="reload l"><i></i><span>💣</span></div>
        <div class="spd-core">
          <div class="kn"><b>۰</b><small>گره</small></div>
          <div class="sails"><i></i><i></i><i></i></div>
          <div class="anc">⚓</div>
        </div>
        <div class="reload r"><i></i><span>💣</span></div>
        <div class="ammo-chip"><span class="ai">⚫</span><span class="an">∞</span></div>
      </div>
      <div class="parrot hidden"><div class="av">🦜</div><div class="bubble"><b></b><span></span></div></div>
      <div class="hud-flash"></div>
      <div class="hint-ring hidden"></div>
      <div class="hint-text hidden"><span class="hi">👆</span><span class="ht"></span></div>`;
    root.appendChild(L);
    const q = (s) => L.querySelector(s);
    this.e = {
      gold: q('.gv'), goldChip: q('.gold-chip'), coin: q('.coin'), hp: q('.hpbar i'), hpbar: q('.hpbar'), lvl: q('.lvl'), lvlB: q('.lvl b'), title: q('.title-chip'),
      timeI: q('.ti'), timeL: q('.tl'), wx: q('.wx'), compass: q('.compass'), strip: q('.compass .strip'), mark: q('.compass .mark'), dist: q('.compass .dist'),
      quest: q('.quest'), questT: q('.qt'), questD: q('.qd'), toasts: q('.toasts'), boss: q('.boss-bar'), bossN: q('.boss-bar .name'), bossI: q('.boss-bar i'),
      isl: q('.island-name'), prompt: q('.prompt'), promptI: q('.pi'), promptT: q('.pt'), dig: q('.dig-bar'), digI: q('.dig-bar i'), air: q('.underwater-air'), airI: q('.underwater-air i'),
      speedo: q('.speedo'), kn: q('.kn b'), sails: [...L.querySelectorAll('.sails i')], anc: q('.anc'), relL: q('.reload.l'), relR: q('.reload.r'), ammoI: q('.ai'), ammoN: q('.an'), ammo: q('.ammo-chip'),
      parrot: q('.parrot'), parrotN: q('.parrot b'), parrotT: q('.parrot .bubble span'), flash: q('.hud-flash'), ring: q('.hint-ring'), hintT: q('.hint-text'), hintTx: q('.hint-text .ht'),
      mini: q('.minimap canvas'), miniWrap: q('.minimap'), fps: q('.fps-chip'),
    };
    // compass ticks on a 720° strip (bearing -180..540)
    const strip = this.e.strip; const names = { 0: 'شمال', 90: 'شرق', 180: 'جنوب', 270: 'غرب' };
    for (let b = -180; b <= 540; b += 15) {
      const n = ((b % 360) + 360) % 360; const t = el('div', 'tick' + (names[n] ? '' : n % 45 === 0 ? ' mid' : ' minor'), names[n] || (n % 45 === 0 ? '◆' : '•'));
      t.style.left = `${((b + 180) / 720) * 100}%`; if (n === 0) t.classList.add('n'); strip.appendChild(t);
    }
    L.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-a]'); if (!b || !L.contains(b)) return;
      const a = b.dataset.a; const ui = this.game.ui || {};
      this.sfx('click');
      if (a === 'menu') ui.menus && ui.menus.open('pause');
      else if (a === 'map') ui.map && ui.map.open();
      else if (a === 'photo') ui.menus && ui.menus.open('photo');
      else if (a === 'quests') ui.menus && ui.menus.open('quests');
    });
    this.mctx = this.e.mini.getContext('2d');
  }
  sfx(n) { try { this.game.audio && this.game.audio.play(n); } catch (e) { /* ignore */ } }
  set(key, val, fn) { if (this.v[key] !== val) { this.v[key] = val; fn(val); } }

  update(dt, info) {
    if (!info) return;
    const e = this.e;
    // ---- gold count-up ----
    this.goldTarget = info.gold | 0;
    if (this.goldShown === null) this.goldShown = this.goldTarget;
    if (this.goldShown !== this.goldTarget) {
      const diff = this.goldTarget - this.goldShown;
      const stepv = Math.sign(diff) * Math.max(1, Math.abs(diff) * Math.min(1, dt * 6));
      this.goldShown = Math.abs(stepv) >= Math.abs(diff) ? this.goldTarget : this.goldShown + stepv;
      if (diff > 0 && !this.v.goldUp) { this.v.goldUp = 1; e.goldChip.classList.remove('down'); e.goldChip.classList.add('up'); }
      if (diff < 0 && !this.v.goldDown) { this.v.goldDown = 1; e.goldChip.classList.remove('up'); e.goldChip.classList.add('down'); }
    } else if (this.v.goldUp || this.v.goldDown) { this.v.goldUp = this.v.goldDown = 0; setTimeout(() => e.goldChip.classList.remove('up', 'down'), 350); }
    this.set('gold', Math.round(this.goldShown), (g) => { e.gold.textContent = faNum(g); });
    // ---- health ----
    const hpF = info.maxHp ? clamp(info.hp / info.maxHp, 0, 1) : 1;
    this.set('hp', Math.round(hpF * 200), () => { e.hp.style.width = `${(hpF * 100).toFixed(1)}%`; e.hpbar.classList.toggle('low', hpF < 0.3); });
    // ---- level & title ----
    this.set('lvl', info.level, (l) => { e.lvlB.textContent = fa(l || 1); });
    this.set('xp', Math.round((info.xpFrac || 0) * 100), (p) => { e.lvl.style.setProperty('--p', `${p}%`); });
    this.set('title', info.title || '', (t) => { e.title.textContent = t; e.title.classList.toggle('hidden', !t); });
    // ---- time & weather ----
    this.set('tIcon', timeIcon(info.hour), (t) => { e.timeI.textContent = t; });
    this.set('tLabel', info.timeLabel || '', (t) => { e.timeL.textContent = t; });
    this.set('fps', info.fps == null ? -1 : info.fps, (v) => { e.fps.classList.toggle('hidden', v < 0); if (v >= 0) { e.fps.textContent = `${faNum(v)} FPS`; e.fps.classList.toggle('low', v < 30); } });
    this.set('wx', info.weather || 'sunny', (w) => { e.wx.textContent = WEATHER_ICON[w] || '☀️'; e.wx.title = WEATHER_NAME[w] || ''; });
    // ---- compass ----
    const yaw = info.viewYaw || 0;
    let cb = ((Math.PI - yaw) * DEG) % 360; if (cb < 0) cb += 360;
    if (this.compassC === null || Math.abs(wrapDeg(cb - this.compassC)) > 0.2) {
      this.compassC = cb;
      e.strip.style.transform = `translateX(${-(((cb + 180) / 720) * 100 - 12.5).toFixed(3)}%)`;
    }
    const qd = info.quest;
    if (qd && qd.x != null) {
      const dx = qd.x - info.playerX, dz = qd.z - info.playerZ; const dist = Math.hypot(dx, dz);
      const qb = Math.atan2(dx, -dz) * DEG; const rel = wrapDeg(qb - cb);
      const out = Math.abs(rel) > 88; const pos = clamp(50 + (rel / 90) * 50, 4, 96);
      const ps = Math.round(pos * 4) / 4;
      this.set('qMark', ps + (out ? (rel > 0 ? 'R' : 'L') : ''), () => { e.mark.style.left = `${ps}%`; e.mark.textContent = out ? (rel > 0 ? '▶' : '◀') : '❌'; e.mark.classList.toggle('edge', out); });
      this.set('qMarkOn', 1, () => e.mark.classList.remove('hidden'));
      this.set('qDist', dist >= 1000 ? Math.round(dist / 100) * 100 : Math.round(dist / 10) * 10, () => { e.dist.textContent = '📍 ' + fmtDist(dist); e.dist.classList.remove('hidden'); });
    } else {
      this.set('qMarkOn', 0, () => { e.mark.classList.add('hidden'); e.dist.classList.add('hidden'); this.v.qDist = null; });
    }
    // ---- quest tracker ----
    this.set('qTitle', qd ? (qd.title || '') : '', (t) => { e.quest.classList.toggle('hidden', !t); e.questT.textContent = t; });
    this.set('qSub', qd ? (qd.sub || qd.text || '') : '', (t) => { e.questD.textContent = t; e.questD.classList.toggle('hidden', !t); });
    // ---- boss ----
    const boss = info.boss;
    this.set('bossOn', !!boss, (on) => e.boss.classList.toggle('hidden', !on));
    if (boss) {
      this.set('bossN', boss.name, (n) => { e.bossN.textContent = n; });
      this.set('bossHp', Math.round(clamp(boss.hp / boss.max, 0, 1) * 300), (v) => { e.bossI.style.width = `${(v / 3).toFixed(1)}%`; });
    }
    // ---- island name (shown briefly on change) ----
    if (info.islandName !== this.v.isl) {
      const prev = this.v.isl; this.v.isl = info.islandName;
      const discovering = this.bannerEl && this.bannerEl.isConnected && this.bannerEl.textContent.includes(info.islandName || '\u0000');
      if (info.islandName && info.islandName !== prev && !discovering) {
        e.isl.innerHTML = '<small>🏝️ خوش آمدی به</small><b></b>'; e.isl.querySelector('b').textContent = info.islandName;
        e.isl.classList.remove('hidden', 'out'); void e.isl.offsetWidth; e.isl.classList.add('show');
        clearTimeout(this.islTimer); this.islTimer = setTimeout(() => { e.isl.classList.add('out'); setTimeout(() => e.isl.classList.add('hidden'), 600); }, 3200);
      }
    }
    // ---- dig / air ----
    this.set('dig', info.dig == null ? -1 : Math.round(info.dig * 100), (v) => { e.dig.classList.toggle('hidden', v < 0); if (v >= 0) e.digI.style.width = `${v}%`; });
    this.set('air', info.air == null ? -1 : Math.round(info.air * 100), (v) => { e.air.classList.toggle('hidden', v < 0); if (v >= 0) { e.airI.style.width = `${v}%`; e.air.classList.toggle('low', v < 25); } });
    // ---- speedometer (ship mode) ----
    const ship = info.mode === 'ship';
    this.set('mode', info.mode, () => { e.speedo.classList.toggle('hidden', !ship); e.compass.classList.toggle('foot', !ship); this.layer.classList.toggle('on-foot', !ship); });
    if (ship) {
      this.set('spd', Math.round((info.speed || 0) * 10), (v) => { e.kn.textContent = fa((v / 10).toFixed(1)).replace('.', '٫'); });
      this.set('sail', Math.round(clamp(info.sail || 0, 0, 1) * 3), (n) => { e.sails.forEach((s, i) => s.classList.toggle('on', i < n)); });
      this.set('anc', !!info.anchored, (a) => { e.anc.classList.toggle('on', a); });
      const rl = info.reload || { left: 1, right: 1 };
      this.set('rl', Math.round(clamp(rl.left, 0, 1) * 40), (v) => { e.relL.style.setProperty('--p', `${v * 2.5}%`); e.relL.classList.toggle('ready', v >= 40); });
      this.set('rr', Math.round(clamp(rl.right, 0, 1) * 40), (v) => { e.relR.style.setProperty('--p', `${v * 2.5}%`); e.relR.classList.toggle('ready', v >= 40); });
      const at = info.ammoType || 'normal'; const cnt = at === 'normal' ? -1 : ((info.ammo || {})[at] || 0);
      this.set('ammo', at + cnt, () => {
        const A = AMMO[at] || AMMO.normal; e.ammoI.textContent = A.i;
        e.ammoN.textContent = cnt < 0 ? '∞' : fa(cnt); e.ammo.title = A.n; e.ammo.classList.toggle('empty', cnt === 0);
      });
    }
    // ---- minimap ~10 Hz ----
    this.miniT -= dt;
    if (this.miniT <= 0 && this.visible) { this.miniT = 0.1; this.drawMini(info); }
    // ---- hint ring follows target ----
    if (this.hintEl) { this.hintT -= dt; if (this.hintT <= 0) { this.hintT = 0.25; this.placeHint(); } }
  }

  drawMini(info) {
    const cv = this.e.mini; const ctx = this.mctx;
    const css = cv.clientWidth; if (!css) return;
    const dpr = Math.min(2, devicePixelRatio || 1); const S = Math.round(css * dpr);
    if (cv.width !== S) { cv.width = cv.height = S; }
    if (!this.base) { try { this.base = worldCanvas(this.game.terrain, MAP_RES); } catch (err) { this.base = null; } }
    const R = S / 2; const px = info.playerX || 0, pz = info.playerZ || 0; const k = R / MINI_RANGE; // px per metre
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#6aa8b8'; ctx.fillRect(0, 0, S, S);
    if (this.base) {
      const B = this.base.width; const mpp = (WORLD_SIZE * 2) / B; // metres per base pixel
      const sx = (px - MINI_RANGE + WORLD_SIZE) / mpp, sy = (pz - MINI_RANGE + WORLD_SIZE) / mpp, sw = (MINI_RANGE * 2) / mpp;
      ctx.imageSmoothingEnabled = true; ctx.drawImage(this.base, sx, sy, sw, sw, 0, 0, S, S);
    }
    const to = (x, z) => [R + (x - px) * k, R + (z - pz) * k];
    const inside = (x, y, pad = 0) => (x - R) ** 2 + (y - R) ** 2 < (R - pad) ** 2;
    // range ring
    ctx.strokeStyle = 'rgba(80,50,20,.25)'; ctx.lineWidth = dpr; ctx.setLineDash([3 * dpr, 4 * dpr]); ctx.beginPath(); ctx.arc(R, R, R * 0.5, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const m of info.markers || []) { const [x, y] = to(m.x, m.z); if (!inside(x, y, 8 * dpr)) continue; ctx.font = emojiFont(13 * dpr); ctx.fillText(m.icon || '📍', x, y); }
    for (const s of info.ships || []) { const [x, y] = to(s.x, s.z); if (!inside(x, y, 5 * dpr)) continue; drawShipDot(ctx, x, y, s.kind, 4.2 * dpr); }
    const qd = info.quest;
    if (qd && qd.x != null) {
      let [x, y] = to(qd.x, qd.z);
      if (inside(x, y, 10 * dpr)) drawQuestX(ctx, x, y, 7 * dpr, performance.now() / 1000);
      else {
        const a = Math.atan2(y - R, x - R); const rr = R - 9 * dpr; x = R + Math.cos(a) * rr; y = R + Math.sin(a) * rr;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = '#e8321e'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 * dpr;
        ctx.beginPath(); ctx.moveTo(7 * dpr, 0); ctx.lineTo(-5 * dpr, -6 * dpr); ctx.lineTo(-2 * dpr, 0); ctx.lineTo(-5 * dpr, 6 * dpr); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      }
    }
    drawPlayerArrow(ctx, R, R, info.playerHeading || 0, 8.5 * dpr);
    // inner rim shading
    const g = ctx.createRadialGradient(R, R, R * 0.7, R, R, R); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(40,20,5,.45)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  }

  toast(text, kind = 'info') {
    const t = el('div', 'toast' + (kind && kind !== 'info' ? ' ' + kind : '')); t.textContent = text;
    const box = this.e.toasts; box.appendChild(t);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 420); }, 2600);
  }
  banner(title, sub) {
    const b = el('div', 'big-banner'); b.innerHTML = '<div class="t2"></div><div class="t1"></div>';
    b.querySelector('.t2').textContent = title || ''; const s = b.querySelector('.t1'); s.textContent = sub || ''; if (!sub) s.remove();
    if (this.bannerEl) this.bannerEl.remove(); this.bannerEl = b; this.layer.appendChild(b);
    // a big banner owns the centre of the screen: drop any island name plate still fading there
    clearTimeout(this.islTimer); this.e.isl.classList.remove('show', 'out'); this.e.isl.classList.add('hidden');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => { b.classList.add('out'); setTimeout(() => b.remove(), 500); }, 3000);
  }
  prompt(text, icon = '✋') {
    const e = this.e;
    this.set('prompt', text ? icon + '|' + text : null, () => {
      e.prompt.classList.toggle('hidden', !text);
      if (text) { e.promptI.textContent = icon || ''; e.promptT.textContent = text; }
    });
  }
  parrot(text, dur = 4) {
    const e = this.e; const st = this.game.state || {};
    e.parrotN.textContent = (st.parrotName || 'طوطی') + ':';
    e.parrotT.textContent = String(text || '').replace(/\{name\}/g, st.name || 'ناخدا').replace(/\{parrot\}/g, st.parrotName || 'طوطی');
    e.parrot.classList.remove('hidden', 'out'); e.parrot.style.animation = 'none'; void e.parrot.offsetWidth; e.parrot.style.animation = '';
    clearTimeout(this.parrotTimer);
    this.parrotTimer = setTimeout(() => { e.parrot.classList.add('out'); setTimeout(() => e.parrot.classList.add('hidden'), 400); }, dur * 1000);
  }
  /** Tutorial hint: pulsing ring around targetEl (e.g. a touch button) with a text bubble. hint(null) clears. */
  hint(text, targetEl = null) {
    const e = this.e;
    if (!text) { this.hintEl = null; e.ring.classList.add('hidden'); e.hintT.classList.add('hidden'); return; }
    e.hintTx.textContent = text; e.hintT.classList.remove('hidden');
    this.hintEl = targetEl || null; e.ring.classList.toggle('hidden', !targetEl);
    e.hintT.classList.toggle('free', !targetEl);
    this.placeHint();
  }
  placeHint() {
    const e = this.e; const t = this.hintEl; if (!t) return;
    if (!t.isConnected) { e.ring.classList.add('hidden'); return; }
    const r = t.getBoundingClientRect(); const L = this.layer.getBoundingClientRect();
    if (!r.width) { e.ring.classList.add('hidden'); return; }
    e.ring.classList.remove('hidden');
    const pad = 8; const cx = r.left + r.width / 2 - L.left, cy = r.top + r.height / 2 - L.top; const sz = Math.max(r.width, r.height) + pad * 2;
    Object.assign(e.ring.style, { left: `${cx - sz / 2}px`, top: `${cy - sz / 2}px`, width: `${sz}px`, height: `${sz}px` });
    // bubble above the target, kept on screen
    const bw = e.hintT.offsetWidth || 200, bh = e.hintT.offsetHeight || 40;
    let bx = clamp(cx - bw / 2, 8, L.width - bw - 8); let by = cy - sz / 2 - bh - 12;
    if (by < 8) by = cy + sz / 2 + 12;
    Object.assign(e.hintT.style, { left: `${bx}px`, top: `${by}px` });
  }
  setVisible(v) { this.visible = !!v; this.layer.classList.toggle('hud-off', !v); }
  flash(color = '#ff3b2f') {
    const f = this.e.flash; f.style.setProperty('--fc', color); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  }
}
