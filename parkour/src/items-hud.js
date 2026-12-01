// رابط «مسابقهٔ آیتمی»: خانهٔ آیتم (دکمهٔ لمسی یا کادر کنار نوار بالا)، گردونهٔ قرعه، وضعیت‌ها، فلش هشدار فشفشه و پردهٔ مرکب.
// روی صفحهٔ لمسی دکمه جایی کنار دکمه‌های دیگر گذاشته می‌شود که با هیچ‌کدام (حتی چیدمان دلخواه a11y) هم‌پوشانی نداشته باشد.
import { bounds } from './a11y-touch.js';

const CSS = `
.items-slot{position:absolute;z-index:3;width:62px;height:62px;border-radius:18px;border:2px solid rgba(255,255,255,.35);background:linear-gradient(145deg,rgba(255,95,210,.35),rgba(61,225,255,.28));backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color:#fff;display:grid;place-items:center;align-content:center;padding:0;line-height:1;pointer-events:auto;touch-action:none;box-shadow:0 6px 18px rgba(0,0,0,.35);font-family:inherit}
.items-slot .ic{font-size:30px;line-height:1;display:block;transition:transform .12s}
.items-slot .lb{font-size:10px;font-weight:800;margin-top:2px;opacity:.85}
.items-slot .key{position:absolute;bottom:-7px;left:50%;transform:translateX(-50%);font:800 10px/1 inherit;background:#17142b;border:1px solid rgba(255,255,255,.35);border-radius:6px;padding:2px 5px;color:#ffd27a;white-space:nowrap}
.items-slot.empty .ic{opacity:.45}
.items-slot.has{border-color:#ffe27a;box-shadow:0 0 0 2px rgba(255,210,61,.35),0 0 22px rgba(255,180,61,.55);animation:itemsGlow 1.1s ease-in-out infinite}
.items-slot.rolling .ic{animation:itemsSpin .14s linear infinite}
.items-slot.got .ic{animation:itemsPop .45s ease-out}
.items-slot.nope{animation:itemsNope .3s}
.items-slot.pressed{transform:scale(.92)}
@keyframes itemsGlow{50%{box-shadow:0 0 0 3px rgba(255,210,61,.5),0 0 30px rgba(255,150,61,.8)}}
@keyframes itemsSpin{50%{transform:translateY(-3px) scale(.9)}}
@keyframes itemsPop{0%{transform:scale(.3)}60%{transform:scale(1.35)}100%{transform:scale(1)}}
@keyframes itemsNope{25%{transform:translateX(-5px)}75%{transform:translateX(5px)}}
.items-slot.desk{left:max(16px,env(safe-area-inset-left));top:calc(max(12px,env(safe-area-inset-top)) + 62px * max(1,var(--a11y-ts,1)))}
.items-slot.desk .lb{display:none}
.items-slot.touch{width:calc(62px * var(--tb,1));height:calc(62px * var(--tb,1));border-radius:50%}
.items-slot.touch .ic{font-size:calc(28px * var(--tb,1))}
.items-slot.touch .key{display:none}
.items-side{position:absolute;display:flex;flex-direction:column;gap:4px;pointer-events:none;white-space:nowrap}
.items-slot.desk .items-side{left:calc(100% + 10px);top:2px;align-items:flex-start}
.items-slot.touch .items-side{bottom:calc(100% + 6px);left:50%;transform:translateX(-50%);align-items:center}
.items-nm{font-size:13px;font-weight:800;padding:3px 10px;border-radius:10px;background:rgba(10,8,24,.72);border:1px solid rgba(255,255,255,.16);opacity:0;transition:opacity .25s}
.items-nm.on{opacity:1}
.items-st{display:flex;gap:4px}
.items-st span{font-size:15px;padding:2px 6px;border-radius:9px;background:rgba(10,8,24,.62);border:1px solid rgba(255,255,255,.14)}
.items-warn{position:absolute;left:50%;top:50%;width:0;height:0;pointer-events:none;z-index:3}
.items-warn i{position:absolute;left:-17px;top:calc(-1 * min(34vh,34vw) - 17px);width:34px;height:34px;display:grid;place-items:center;font-style:normal;font-size:30px;color:#ff3d5a;text-shadow:0 0 12px #ff2040,0 2px 4px #000;animation:itemsBlink .35s ease-in-out infinite alternate}
.items-warn-lb{position:absolute;left:50%;top:22%;transform:translateX(-50%);padding:5px 14px;border-radius:999px;background:rgba(160,20,40,.82);color:#fff;font-weight:800;font-size:14px;pointer-events:none;z-index:3;white-space:nowrap;border:1px solid rgba(255,255,255,.25)}
@keyframes itemsBlink{to{opacity:.45;transform:scale(.85)}}
.items-ink{position:absolute;inset:0;pointer-events:none;z-index:2;opacity:0;background:
radial-gradient(circle at 22% 30%,rgba(18,6,34,.95) 0 9%,transparent 16%),
radial-gradient(circle at 74% 24%,rgba(18,6,34,.92) 0 7%,transparent 13%),
radial-gradient(circle at 66% 72%,rgba(18,6,34,.95) 0 10%,transparent 17%),
radial-gradient(circle at 30% 78%,rgba(18,6,34,.9) 0 6%,transparent 12%),
radial-gradient(ellipse at 50% 50%,transparent 26%,rgba(14,4,28,.9) 74%)}
.items-hit{position:absolute;inset:0;pointer-events:none;z-index:2;opacity:0;transition:opacity .35s;background:radial-gradient(ellipse at center,transparent 45%,rgba(255,170,40,.45))}
.items-hit.on{opacity:1;transition:none}
.items-tag{font-size:15px;line-height:1;filter:drop-shadow(0 1px 2px #000)}
`;

const h = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};

export class ItemHud {
  constructor(game, onUse) {
    this.g = game;
    const st = document.createElement('style');
    st.id = 'itemsCss';
    st.textContent = CSS;
    document.head.appendChild(st);
    const touch = game.isTouch;
    const b = (this.slot = h('button', `items-slot ${touch ? 'tbtn touch' : 'desk'} empty`));
    b.id = 'itemsSlot';
    b.type = 'button';
    b.setAttribute('aria-label', 'آیتم');
    b.title = 'آیتم (R)';
    b.innerHTML = `<span class="ic">؟</span><small class="lb">آیتم</small><kbd class="key">R · LT</kbd>`;
    this.ic = b.querySelector('.ic');
    const side = h('div', 'items-side');
    this.nm = h('div', 'items-nm');
    this.st = h('div', 'items-st');
    side.append(this.nm, this.st);
    b.appendChild(side);
    b.hidden = true;
    // لمس: همان لحظهٔ لمس (مثل دکمهٔ پرش)؛ موس: کلیک
    b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.add('pressed'); onUse(); }, { passive: false });
    const up = () => b.classList.remove('pressed');
    b.addEventListener('touchend', up);
    b.addEventListener('touchcancel', up);
    b.addEventListener('click', (e) => { e.preventDefault(); b.blur(); onUse(); });
    (touch ? document.getElementById('touch') : document.getElementById('hud')).appendChild(b);
    const ui = document.getElementById('ui');
    this.warnRing = h('div', 'items-warn', '<i>▲</i>');
    this.warnLb = h('div', 'items-warn-lb');
    this.inkEl = h('div', 'items-ink');
    this.hitEl = h('div', 'items-hit');
    this.warnRing.hidden = this.warnLb.hidden = true;
    ui.append(this.inkEl, this.hitEl, this.warnRing, this.warnLb);
    this._ink = 0;
    this._st = '';
    this._warn = null;
    this.onResize = () => { clearTimeout(this._rt); this._rt = setTimeout(() => this.place(), 60); };
    addEventListener('resize', this.onResize);
    addEventListener('orientationchange', this.onResize);
  }
  show(on) {
    this.slot.hidden = !on;
    if (!on) { this.warn(null); this.ink(0); this.setStatus(''); this.name(''); }
    else this.place();
  }

  // ---------- جای دکمهٔ لمسی ----------
  // دایره‌هایی دور دکمهٔ پرش را امتحان می‌کند (اول بالا-سمت داخل صفحه)؛ اولین جایی که با هیچ دکمه/نوار بالا هم‌پوشانی ندارد.
  place() {
    const b = this.slot;
    if (!this.g.isTouch || b.hidden) return;
    b.style.left = b.style.top = '';
    const W = innerWidth, H = innerHeight;
    const r = b.offsetWidth / 2 || 31;
    const B = bounds();
    const obs = [];
    for (const el of document.querySelectorAll('#touch .tbtn, #socialEmote, #hud .hud-top button, #hud .hud-bars, #skipSec')) {
      if (el === b || el.hidden || el.closest('[hidden]') || !el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
      const R = el.getBoundingClientRect();
      if (R.width && R.height) obs.push(R);
    }
    const jump = document.getElementById('tJump').getBoundingClientRect();
    const jx = jump.left + jump.width / 2, jy = jump.top + jump.height / 2, jr = jump.width / 2;
    const lefty = !!this.g.save.s.leftHanded;
    const GAP = 12;
    const free = (x, y) => {
      if (x - r < B.x0 || x + r > B.x1 || y - r < B.y0 || y + r > B.y1) return false;
      // سمت دکمه‌ها بمان (سمت دیگر جوی‌استیک حرکت است)
      if (lefty ? x + r > W * 0.5 : x - r < W * 0.5) return false;
      for (const R of obs) {
        const cx = Math.max(R.left, Math.min(x, R.right)), cy = Math.max(R.top, Math.min(y, R.bottom));
        if (Math.hypot(x - cx, y - cy) < r + GAP) return false;
      }
      return true;
    };
    const s = lefty ? -1 : 1;
    // زاویه‌ها نسبت به دکمهٔ پرش: ۹۰ = بالا، ۱۸۰ = به طرف وسط صفحه (برای چپ‌دست آینه می‌شود)
    const angles = [135, 150, 120, 165, 105, 180, 90, 75, 195, 60];
    let best = null;
    for (let d = jr + r + GAP; d < Math.max(W, H) && !best; d += 8) {
      for (const a of angles) {
        const rad = (a * Math.PI) / 180;
        const x = jx + s * Math.cos(rad) * d, y = jy - Math.sin(rad) * d;
        if (free(x, y)) { best = [x, y]; break; }
      }
    }
    if (!best) best = [lefty ? B.x0 + r : B.x1 - r, B.y0 + r];
    b.style.left = `${Math.round(best[0] - r)}px`;
    b.style.top = `${Math.round(best[1] - r)}px`;
  }

  // ---------- محتوا ----------
  setIcon(icon, cls, label) {
    if (this.ic.textContent !== icon) this.ic.textContent = icon;
    const b = this.slot;
    if (label) b.setAttribute('aria-label', label);
    b.classList.toggle('empty', cls === 'empty');
    b.classList.toggle('has', cls === 'has');
    b.classList.toggle('rolling', cls === 'rolling');
  }
  got() {
    const b = this.slot;
    b.classList.remove('got');
    void b.offsetWidth;
    b.classList.add('got');
  }
  nope() {
    const b = this.slot;
    b.classList.remove('nope');
    void b.offsetWidth;
    b.classList.add('nope');
  }
  name(text, sec = 2.2) {
    clearTimeout(this._nt);
    this.nm.textContent = text;
    this.nm.classList.toggle('on', !!text);
    if (text) this._nt = setTimeout(() => this.nm.classList.remove('on'), sec * 1000);
  }
  setStatus(str) {
    if (str === this._st) return;
    this._st = str;
    this.st.innerHTML = str ? [...str.matchAll(/\S+/g)].map((m) => `<span>${m[0]}</span>`).join('') : '';
  }
  // deg: زاویهٔ فشفشه نسبت به جلوی دوربین (۰ = بالا، ساعتگرد) یا null
  warn(deg, label) {
    const on = deg !== null && deg !== undefined;
    if (!on) {
      if (this._warn !== null) { this.warnRing.hidden = this.warnLb.hidden = true; this._warn = null; }
      return;
    }
    if (this._warn === null) { this.warnRing.hidden = this.warnLb.hidden = false; this.warnLb.textContent = label; }
    if (this._warn === null || Math.abs(deg - this._warn) > 1) this.warnRing.style.transform = `rotate(${deg.toFixed(0)}deg)`;
    this._warn = deg;
  }
  ink(k) {
    if (Math.abs(k - this._ink) < 0.02 && !(k === 0 && this._ink !== 0)) return;
    this._ink = k;
    this.inkEl.style.opacity = k.toFixed(2);
  }
  hit() {
    const e = this.hitEl;
    e.className = 'items-hit on';
    requestAnimationFrame(() => requestAnimationFrame(() => (e.className = 'items-hit')));
  }
}
