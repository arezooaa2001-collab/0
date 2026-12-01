// نقشهٔ کوچک مسیر (آزمایشگاه: minimap): نمای از بالای اطراف بازیکن روی یک بوم دوبعدی گرد در HUD با طرح سکوها،
// خط مسیر پیش رو، پرچم‌ها، خط پایان، رقبا (نقطهٔ رنگی) و پیکان بازیکن رو به جهت حرکتش.
// - جهت نقشه در هر مرحله ثابت است («بالا» = سمت کلی مسیر از شروع به پایان)؛ فقط پیکان و نقطه‌ها جابه‌جا می‌شوند.
// - حدود ۱۵ بار در ثانیه کشیده می‌شود و در هر بار شیئی ساخته نمی‌شود.
// - جایش با اندازه‌گیری دکمه‌ها و نوارهای HUD و دکمه‌های لمسی انتخاب می‌شود تا روی هیچ‌کدام نیفتد (اگر جا نبود
//   پنهان می‌ماند)؛ با شروع مسابقه، تغییر اندازهٔ پنجره و هر چند ثانیه دوباره بررسی می‌شود.
// - لمس/کلیک (یا کلید M) اندازه را کوچک/بزرگ می‌کند.
import { clamp } from './util.js';
import { showStore } from './show-util.js';

const TAU = Math.PI * 2;
const HZ = 15;
const KIND = { finish: '#ffd24a', checkpoint: '#4dff8a', start: '#5c8dff', bounce: '#a6ff4d', ice: '#a8f2ff', crumble: '#d1a27a', blink: '#ff8af2', mover: '#7af2ff', elevator: '#7af2ff', spinner: '#7af2ff', conveyor: '#ffd27a', wall: '#ff9a3d', tower: '#5a5878' };

export const MINIMAP_CSS = `
.show-mm{position:absolute;left:0;top:0;z-index:2;padding:0;border-radius:50%;border:1.5px solid rgba(255,255,255,.22);background:rgba(9,8,22,.35);box-shadow:0 6px 22px rgba(0,0,0,.45),inset 0 0 0 1px rgba(0,0,0,.25);overflow:hidden;touch-action:manipulation;transition:width .2s,height .2s;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.show-mm canvas{display:block;width:100%;height:100%;pointer-events:none}
`;

export class Minimap {
  constructor(game) {
    this.g = game;
    this.acc = 0;
    this.placeT = 0;
    this.size = 0;
    this.dir = { x: 0, z: 1 };
    const el = (this.el = document.createElement('button'));
    el.type = 'button';
    el.id = 'showMinimap';
    el.className = 'show-mm';
    el.setAttribute('aria-label', 'نقشهٔ کوچک');
    el.title = 'نقشهٔ کوچک (لمس یا M: بزرگ/کوچک)';
    el.hidden = true;
    this.cv = document.createElement('canvas');
    el.appendChild(this.cv);
    this.ctx = this.cv.getContext('2d');
    this.hud = document.getElementById('hud');
    this.hud.appendChild(el);
    el.addEventListener('click', (e) => { e.stopPropagation(); this.toggle(); });
    addEventListener('keydown', (e) => {
      if (e.code !== 'KeyM' || e.repeat || !this.visible || /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '')) return;
      this.toggle();
    });
    addEventListener('resize', () => { this.placeT = 0; });
    game.on('prepare', (L) => this.setDir(L));
    game.on('levelLoaded', (L) => this.setDir(L));
    game.on('raceStart', () => { this.placeT = 0; this.acc = 1; });
    game.on('frame', (dt, realDt, st) => this.frame(realDt, st));
  }
  get big() {
    return !!showStore(this.g.save).mmBig;
  }
  get visible() {
    return !this.el.hidden;
  }
  toggle() {
    const st = showStore(this.g.save);
    st.mmBig = !st.mmBig;
    this.g.save.save();
    this.g.ui.click();
    this.placeT = 0;
    this.acc = 1;
  }
  // جهت ثابت نقشه: از شروع به پایان (یا جهت شروع اگر هر دو روی یک ستون باشند)
  setDir(L) {
    if (!L || !L.start || !L.finish) return;
    const s = L.platforms[L.start.plat];
    let dx = L.finish.x - s.x, dz = L.finish.z - s.z;
    const d = Math.hypot(dx, dz);
    if (d < 20) { dx = Math.sin(L.start.yaw); dz = Math.cos(L.start.yaw); } else { dx /= d; dz /= d; }
    this.dir.x = dx;
    this.dir.z = dz;
  }
  want(st) {
    const g = this.g;
    return g.save.lab('minimap') && (st === 'play' || st === 'countdown') && !g.split && !!g.L && !this.hud.hidden;
  }
  frame(dt, st) {
    const on = this.want(st);
    if (!on) { if (!this.el.hidden) this.el.hidden = true; return; }
    if (this.el.hidden) { this.el.hidden = false; this.placeT = 0; }
    this.placeT -= dt;
    if (this.placeT <= 0) { this.placeT = 2; this.place(); }
    if (this.el.hidden) return;
    this.acc += dt;
    if (this.acc < 1 / HZ) return;
    this.acc = 0;
    this.draw();
  }

  // ---------- جای نقشه ----------
  obstacles() {
    const out = [], me = this.el, W = innerWidth, H = innerHeight;
    const sel = '#hud .hud-top > *, #hud .hud-bars > *, #hud > *:not(.hud-top):not(.hud-bars):not(.trick-pop):not(.hint), #touch .tbtn, #ui > *:not(#hud):not(#touch):not(#tags):not(#screens):not(#countdown):not(#flash):not(#toasts):not(.overlay):not(#chat)';
    for (const el of document.querySelectorAll(sel)) {
      if (el === me || el.contains(me) || el.closest('[hidden]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || (r.width > W * 0.85 && r.height > H * 0.85)) continue;
      out.push(r);
    }
    return out;
  }
  place() {
    const g = this.g, W = innerWidth, H = innerHeight, big = this.big;
    const portrait = H > W;
    let size = g.isTouch ? (portrait ? (big ? 136 : 92) : (big ? 150 : 104)) : big ? 220 : 150;
    size = Math.round(Math.min(size, H * (big ? 0.42 : 0.3), W * 0.42));
    const obs = this.obstacles(), m = 8;
    const fits = (x, y) => {
      if (x < 4 || y < 4 || x + size > W - 4 || y + size > H - 4) return false;
      for (const o of obs) if (x < o.right + m && x + size > o.left - m && y < o.bottom + m && y + size > o.top - m) return false;
      return true;
    };
    // لمسی: گوشهٔ بالا زیر نوار HUD (اول سمت چپ)؛ رایانه: گوشهٔ پایین چپ
    const xs = [16, W - 16 - size];
    let px = -1, py = -1;
    for (const x of xs) {
      if (g.isTouch) { for (let y = 56; y + size < H * 0.72 && py < 0; y += 6) if (fits(x, y)) py = y; }
      else for (let y = H - size - 30; y > 56 && py < 0; y -= 6) if (fits(x, y)) py = y;
      if (py >= 0) { px = x; break; }
    }
    if (py < 0) { this.el.hidden = true; return; }
    const st = this.el.style;
    st.width = st.height = `${size}px`;
    st.transform = `translate(${px}px, ${py}px)`;
    const dpr = Math.min(2, devicePixelRatio || 1), pxs = Math.round(size * dpr);
    if (this.cv.width !== pxs) { this.cv.width = this.cv.height = pxs; }
    this.size = size;
    this.rect = { x: px, y: py, size };
  }

  // ---------- رسم ----------
  draw() {
    const g = this.g, c = this.ctx, S = this.cv.width, r = S / 2, dpr = S / Math.max(1, this.size);
    const L = g.L, cols = g.course && g.course.colliders, pl = g.player;
    if (!cols) return;
    const k = 2.9 * dpr, view = r / k; // ۲٫۹ پیکسل (CSS) برای هر متر
    const px = pl.pos.x, pz = pl.pos.z, py = pl.pos.y;
    const fx = this.dir.x, fz = this.dir.z, ux = -fz, uz = fx; // بالا = سمت مسیر، راست صفحه = راست دوربین
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath();
    c.arc(r, r, r, 0, TAU);
    c.clip();
    if (!this.bg || this.bgS !== S) {
      this.bgS = S;
      this.bg = c.createRadialGradient(r, r, r * 0.2, r, r, r);
      this.bg.addColorStop(0, 'rgba(22,20,48,.72)');
      this.bg.addColorStop(1, 'rgba(8,7,20,.82)');
    }
    c.fillStyle = this.bg;
    c.fillRect(0, 0, S, S);
    // حلقه‌های فاصله
    c.strokeStyle = 'rgba(255,255,255,.06)';
    c.lineWidth = dpr;
    c.beginPath();
    c.arc(r, r, r * 0.5, 0, TAU);
    c.stroke();
    // سکوها
    c.lineJoin = 'round';
    for (let i = 0; i < cols.length; i++) {
      const o = cols[i];
      if (!o.p && o.kind !== 'tower') continue;
      if (o.id === -1 || o.hidden || !o.solid) continue;
      const dx = o.cx - px, dz = o.cz - pz, lim = view * 1.45 + o.bound;
      if (dx * dx + dz * dz > lim * lim) continue;
      const dy = o.top - py;
      const a = o.kind === 'tower' ? 0.5 : dy > 2.5 ? clamp(1 - (dy - 2.5) / 16, 0.22, 1) : dy < -5 ? clamp(1 - (-dy - 5) / 30, 0.3, 1) : 1;
      const col = KIND[o.kind] || '#9fb0d6';
      c.globalAlpha = a * (KIND[o.kind] ? 0.85 : 0.72);
      c.fillStyle = col;
      c.beginPath();
      const sx = r + (dx * ux + dz * uz) * k, sy = r - (dx * fx + dz * fz) * k;
      if (o.shape === 'cyl') c.arc(sx, sy, Math.max(1.5 * dpr, o.r * k), 0, TAU);
      else {
        const hx = Math.max(o.hx, 0.25), hz = Math.max(o.hz, 0.25), cs = o.cos, sn = o.sin;
        for (let q = 0; q < 4; q++) {
          const lx = q === 0 || q === 3 ? -hx : hx, lz = q < 2 ? -hz : hz;
          const wx = dx + cs * lx + sn * lz, wz = dz - sn * lx + cs * lz;
          const X = r + (wx * ux + wz * uz) * k, Y = r - (wx * fx + wz * fz) * k;
          if (q) c.lineTo(X, Y); else c.moveTo(X, Y);
        }
        c.closePath();
      }
      c.fill();
      c.globalAlpha = a * 0.5;
      c.strokeStyle = 'rgba(255,255,255,.55)';
      c.lineWidth = dpr;
      c.stroke();
    }
    c.globalAlpha = 1;
    // مسیر پیش رو (از سکوی فعلی تا ۳۰ گام بعد)
    const route = L.route, map = g.bots && g.bots.platRoute;
    const gr = pl.lastGround && pl.lastGround.p;
    const i0 = gr && map && map.has(gr.id) ? map.get(gr.id) : 0;
    c.beginPath();
    c.moveTo(r, r);
    let n = 0;
    for (let i = i0; i < route.length && n < 30; i++) {
      const e = route[i], a = e.b || e.a;
      if (!a) continue;
      const o = cols[a.p];
      if (!o) continue;
      const wx = o.cx + o.cos * a.lx + o.sin * a.lz - px, wz = o.cz - o.sin * a.lx + o.cos * a.lz - pz;
      c.lineTo(r + (wx * ux + wz * uz) * k, r - (wx * fx + wz * fz) * k);
      n++;
    }
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(61,225,255,.22)';
    c.lineWidth = 4.5 * dpr;
    c.stroke();
    c.strokeStyle = '#7ef0ff';
    c.lineWidth = 1.6 * dpr;
    c.setLineDash([5 * dpr, 4 * dpr]);
    c.stroke();
    c.setLineDash([]);
    // پرچم‌ها
    const cpOrder = g.checkpoint ? g.checkpoint.order : -1;
    for (let i = 0; i < L.checkpoints.length; i++) {
      const p = L.platforms[L.checkpoints[i]], dx = p.x - px, dz = p.z - pz;
      if (dx * dx + dz * dz > view * view * 1.3) continue;
      const sx = r + (dx * ux + dz * uz) * k, sy = r - (dx * fx + dz * fz) * k;
      this.flag(sx, sy, dpr, p.order <= cpOrder ? '#4dff8a' : '#ffffff');
    }
    // خط پایان (اگر بیرون از دید است، روی لبه)
    {
      const dx = L.finish.x - px, dz = L.finish.z - pz;
      let sx = (dx * ux + dz * uz) * k, sy = -(dx * fx + dz * fz) * k;
      const d = Math.hypot(sx, sy), lim = r - 9 * dpr;
      const out = d > lim;
      if (out) { sx *= lim / d; sy *= lim / d; }
      this.finishMark(r + sx, r + sy, dpr, out);
    }
    // رقبا
    const bots = g.bots.bots;
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      if (b.out || !b.char.root.visible) continue;
      const dx = b.pos.x - px, dz = b.pos.z - pz;
      let sx = (dx * ux + dz * uz) * k, sy = -(dx * fx + dz * fz) * k;
      const d = Math.hypot(sx, sy), lim = r - 5 * dpr;
      const edge = d > lim;
      if (edge) { sx *= lim / d; sy *= lim / d; }
      c.globalAlpha = edge ? 0.55 : 1;
      c.beginPath();
      c.arc(r + sx, r + sy, (edge ? 2.6 : 3.6) * dpr, 0, TAU);
      c.fillStyle = b.color;
      c.fill();
      c.lineWidth = 1.2 * dpr;
      c.strokeStyle = '#0b0a1a';
      c.stroke();
    }
    c.globalAlpha = 1;
    // بازیکن: پیکان رو به جهت حرکت
    const hx = Math.sin(pl.yaw), hz = Math.cos(pl.yaw);
    const ax = hx * ux + hz * uz, ay = -(hx * fx + hz * fz);
    const s = 7.5 * dpr;
    c.beginPath();
    c.moveTo(r + ax * s * 1.3, r + ay * s * 1.3);
    c.lineTo(r - ax * s * 0.8 - ay * s * 0.85, r - ay * s * 0.8 + ax * s * 0.85);
    c.lineTo(r - ax * s * 0.35, r - ay * s * 0.35);
    c.lineTo(r - ax * s * 0.8 + ay * s * 0.85, r - ay * s * 0.8 - ax * s * 0.85);
    c.closePath();
    c.fillStyle = '#ff6a3d';
    c.fill();
    c.lineWidth = 1.6 * dpr;
    c.strokeStyle = '#ffffff';
    c.stroke();
    c.restore();
    // نشان «سمت مسیر» بالای حلقه
    c.beginPath();
    c.moveTo(r, 2 * dpr);
    c.lineTo(r - 4 * dpr, 8 * dpr);
    c.lineTo(r + 4 * dpr, 8 * dpr);
    c.closePath();
    c.fillStyle = 'rgba(126,240,255,.85)';
    c.fill();
  }
  flag(x, y, dpr, color) {
    const c = this.ctx;
    c.strokeStyle = '#0b0a1a';
    c.lineWidth = 3 * dpr;
    c.beginPath();
    c.moveTo(x, y + 4 * dpr);
    c.lineTo(x, y - 7 * dpr);
    c.stroke();
    c.strokeStyle = color;
    c.lineWidth = 1.4 * dpr;
    c.stroke();
    c.beginPath();
    c.moveTo(x, y - 7 * dpr);
    c.lineTo(x + 7 * dpr, y - 4.5 * dpr);
    c.lineTo(x, y - 2 * dpr);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }
  finishMark(x, y, dpr, edge) {
    const c = this.ctx, s = (edge ? 5 : 6.5) * dpr;
    c.beginPath();
    c.arc(x, y, s + 2 * dpr, 0, TAU);
    c.fillStyle = '#0b0a1a';
    c.fill();
    c.lineWidth = 1.5 * dpr;
    c.strokeStyle = '#ffd24a';
    c.stroke();
    // شطرنجی کوچک
    const q = s / 2;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      c.fillStyle = (i + j) % 2 ? '#ffffff' : '#ffd24a';
      if ((i - 1.5) ** 2 + (j - 1.5) ** 2 > 4.6) continue;
      c.fillRect(x - s + i * q, y - s + j * q, q, q);
    }
  }
}
