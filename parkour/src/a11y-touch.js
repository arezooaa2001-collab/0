// دکمه‌های لمسی: اندازه (متغیر CSS ‏--tb)، چیدمان دلخواه برای هر جهت صفحه و ویرایشگر «جابه‌جا کردن دکمه‌ها».
// جای هر دکمه به شکل کسری از عرض/ارتفاع صفحه (مرکز دکمه، در چیدمان راست‌دست) در save.s.touchLayout ذخیره می‌شود:
//   { portrait: { jump: [fx, fy], … }, landscape: { … } }
// حالت چپ‌دست همان چیدمان را آینه می‌کند. دکمه‌ها همیشه داخل صفحه، زیر نوار بالای HUD و با فاصلهٔ کمینه از هم می‌مانند.
// دکمهٔ شکلک ماژول social (#socialEmote، اندازهٔ ثابت) هم اگر باشد جزو چیدمان است تا زیر دکمهٔ دیگری نرود.

export const TOUCH_KEYS = ['jump', 'slide', 'trick', 'grapple', 'focus'];
const IDS = { jump: 'tJump', slide: 'tSlide', trick: 'tTrick', grapple: 'tGrapple', focus: 'tFocus', emote: 'socialEmote' };
const EMOTE = 44; // دکمهٔ شکلک بالای دکمهٔ قلاب: right = R + 96×tb، bottom = B + 152×tb + 10 (a11y-style.js)
const BASE = { jump: 96, slide: 70, trick: 60, grapple: 60, focus: 60 }; // قطر در اندازهٔ ۱ (هم‌خوان با styles.css)
const GAP = 10; // فاصلهٔ کمینهٔ لبه تا لبه
const MARGIN = 8; // فاصله از لبهٔ صفحه
const HUD_BAND = 124; // نوار بالای HUD (رتبه، زمان، توقف، نوار جریان، هدف مدال)؛ با اندازهٔ متن بزرگ‌تر می‌شود

export const orientation = () => (innerWidth >= innerHeight ? 'landscape' : 'portrait');
const $ = (id) => document.getElementById(id);

// فاصلهٔ امن لبه‌ها (ناچ و نوار ناوبری) از env()
function safeArea() {
  const p = document.createElement('div');
  p.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(p);
  const cs = getComputedStyle(p);
  const r = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
  p.remove();
  return r;
}
export function bounds() {
  const sa = safeArea();
  const ts = Math.max(1, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--a11y-ts')) || 1);
  return { x0: MARGIN + sa.l, x1: innerWidth - MARGIN - sa.r, y0: Math.round(HUD_BAND * ts) + sa.t, y1: innerHeight - MARGIN - sa.b };
}

// دکمه‌ها را داخل محدوده نگه می‌دارد و از هم دور می‌کند. pinned = دکمه‌ای که تازه رها شده: فقط همان جابه‌جا می‌شود
// (اگر جا نبود، بقیه هم کمی کنار می‌روند). خروجی: آیا چیدمان بی‌هم‌پوشانی شد؟
export function resolveLayout(list, B, pinned = null) {
  const clamp = (a) => {
    a.x = Math.min(B.x1 - a.r, Math.max(B.x0 + a.r, a.x));
    a.y = Math.min(B.y1 - a.r, Math.max(B.y0 + a.r, a.y));
  };
  for (let it = 0; it < 80; it++) {
    const pin = it < 40 ? pinned : null;
    let bad = false;
    for (const a of list) clamp(a);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        let dx = b.x - a.x, dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        const min = a.r + b.r + GAP;
        if (d >= min - 0.5) continue;
        bad = true;
        if (d < 0.01) { dx = Math.cos(i + j); dy = Math.sin(i + j); d = 1; }
        const push = min - d + 0.5, ux = dx / d, uy = dy / d;
        const wa = pin ? (a.k === pin ? 1 : b.k === pin ? 0 : 0.5) : 0.5;
        a.x -= ux * push * wa; a.y -= uy * push * wa;
        b.x += ux * push * (1 - wa); b.y += uy * push * (1 - wa);
      }
    }
    if (!bad) return true;
  }
  for (const a of list) clamp(a);
  return list.every((a, i) => list.every((b, j) => j <= i || Math.hypot(b.x - a.x, b.y - a.y) >= a.r + b.r + GAP - 1));
}

export function installTouch(game, ui) {
  const s = game.save.s;
  const scale = () => Math.min(1.5, Math.max(0.7, +s.btnScale || 1));
  const layouts = () => (s.touchLayout && typeof s.touchLayout === 'object' ? s.touchLayout : {});
  const pos = (v) => Array.isArray(v) && v.length === 2 && v.every((x) => Number.isFinite(x));
  const valid = (lay) => lay && TOUCH_KEYS.every((k) => pos(lay[k]));
  // دکمهٔ شکلک فقط وقتی کنار دکمه‌های لمسی است (صفحهٔ باریک، position: fixed)؛ وگرنه در نوار بالای HUD است
  const emoteFloats = () => { const e = $(IDS.emote); return !!e && getComputedStyle(e).position === 'fixed'; };
  const keys = () => (emoteFloats() ? [...TOUCH_KEYS, 'emote'] : TOUCH_KEYS);
  const radius = (k) => (k === 'emote' ? EMOTE : BASE[k] * scale()) / 2;
  // جای پیش‌فرض دکمهٔ شکلک (هم‌خوان با CSS)
  const emoteDefault = () => {
    const sa = safeArea(), tb = scale();
    const x = innerWidth - (Math.max(28, sa.r) + 96 * tb) - EMOTE / 2, y = innerHeight - (Math.max(28, sa.b) + 152 * tb + 10) - EMOTE / 2;
    return { k: 'emote', x: s.leftHanded ? innerWidth - x : x, y, r: EMOTE / 2 };
  };
  // چیدمان ذخیره‌شده → مختصات صفحه (با آینهٔ چپ‌دست)
  const fromLayout = (lay) => keys().map((k) => (pos(lay[k]) ? { k, x: (s.leftHanded ? 1 - lay[k][0] : lay[k][0]) * innerWidth, y: lay[k][1] * innerHeight, r: radius(k) } : emoteDefault()));

  const applyScale = () => document.documentElement.style.setProperty('--tb', String(scale()));
  const apply = () => {
    applyScale();
    if (game.input) game.input.lefty = !!s.leftHanded;
    const lay = layouts()[orientation()];
    let list = null;
    if (valid(lay)) {
      list = fromLayout(lay);
      if (!resolveLayout(list, bounds())) list = null; // جا نیست (مثلاً دکمه‌های خیلی بزرگ): چیدمان پیش‌فرض
    }
    // همهٔ دکمه‌ها (شکلکِ داخل نوار بالا هم) تا جای درون‌خطی قدیمی پاک شود
    for (const k of [...TOUCH_KEYS, 'emote']) {
      const el = $(IDS[k]);
      if (!el) continue;
      const it = list && list.find((x) => x.k === k);
      el.style.left = it ? `${Math.round(it.x - it.r)}px` : '';
      el.style.top = it ? `${Math.round(it.y - it.r)}px` : '';
      el.style.right = it ? 'auto' : '';
      el.style.bottom = it ? 'auto' : '';
    }
  };
  addEventListener('resize', apply);
  addEventListener('orientationchange', apply);

  // ---------- ویرایشگر چیدمان ----------
  let ed = null;
  const open = () => {
    if (ed) return;
    applyScale();
    const ov = document.createElement('div');
    ov.className = 'a11y-lay';
    ov.id = 'a11yLayout';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', 'جابه‌جا کردن دکمه‌ها');
    ov.innerHTML = `<div class="a11y-lay-band"><div class="a11y-lay-bar">
        <button class="btn small ghost" data-act="reset">↺ پیش‌فرض</button>
        <button class="btn small" data-act="cancel">لغو</button>
        <button class="btn small primary" data-act="save">ذخیره ✔</button>
      </div><span class="a11y-lay-band-l">نوار بالای بازی — دکمه‌ها این‌جا نمی‌روند</span></div>
      <p class="a11y-lay-tip"><b class="a11y-lay-or"></b><br>هر دکمه را با انگشت بکش و رها کن؛ دکمه‌ها روی هم نمی‌افتند و از صفحه بیرون نمی‌روند. سمت دیگر صفحه برای جوی‌استیک حرکت است.</p>`;
    const btns = {};
    for (const k of keys()) {
      const real = $(IDS[k]);
      const b = document.createElement('div');
      b.className = k === 'emote' ? 'icon-btn a11y-lay-btn a11y-lay-emote' : `tbtn ${k} a11y-lay-btn`;
      b.dataset.k = k;
      b.innerHTML = real ? real.innerHTML : k;
      if (real && real.getAttribute('aria-label')) b.setAttribute('aria-label', real.getAttribute('aria-label'));
      ov.appendChild(b);
      btns[k] = b;
    }
    $('ui').appendChild(ov);
    ed = { ov, btns, list: [], or: '' };
    load();
    // کشیدن با انگشت یا موس (رویدادهای pointer)
    for (const k of Object.keys(btns)) {
      const b = btns[k];
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const it = ed.list.find((x) => x.k === k);
        ed.drag = { k, id: e.pointerId, dx: it.x - e.clientX, dy: it.y - e.clientY, B: bounds() };
        try { b.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        b.classList.add('pressed');
      });
      b.addEventListener('pointermove', (e) => {
        const d = ed && ed.drag;
        if (!d || d.k !== k || d.id !== e.pointerId) return;
        const it = ed.list.find((x) => x.k === k), B = d.B;
        it.x = Math.min(B.x1 - it.r, Math.max(B.x0 + it.r, e.clientX + d.dx));
        it.y = Math.min(B.y1 - it.r, Math.max(B.y0 + it.r, e.clientY + d.dy));
        place(it);
      });
      const up = (e) => {
        const d = ed && ed.drag;
        if (!d || d.k !== k || d.id !== e.pointerId) return;
        ed.drag = null;
        b.classList.remove('pressed');
        resolveLayout(ed.list, d.B, k);
        ed.list.forEach(place);
        game.haptic(12);
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
    }
    ov.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]');
      if (!act) return;
      ui.click();
      if (act.dataset.act === 'save') { commit(); close(); ui.toast('✔ جای دکمه‌ها ذخیره شد', 'good'); }
      else if (act.dataset.act === 'cancel') close();
      else { // پیش‌فرض همین جهت صفحه
        const all = { ...layouts() };
        delete all[ed.or];
        s.touchLayout = all;
        game.save.save();
        apply();
        load(true);
      }
    });
    ed.onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    ed.onResize = () => { if (ed && orientation() !== ed.or) load(); else if (ed) { resolveLayout(ed.list, bounds()); ed.list.forEach(place); } };
    addEventListener('keydown', ed.onKey, true);
    addEventListener('resize', ed.onResize);
  };
  const place = (it) => {
    const b = ed.btns[it.k];
    b.style.left = `${Math.round(it.x - it.r)}px`;
    b.style.top = `${Math.round(it.y - it.r)}px`;
    b.style.right = b.style.bottom = 'auto';
  };
  // جای فعلی: چیدمان ذخیره‌شده، وگرنه جای پیش‌فرض CSS (اندازه‌گیری روی همین دکمه‌های نمایشی)
  const load = (forceDefault = false) => {
    ed.or = orientation();
    ed.ov.querySelector('.a11y-lay-or').textContent = ed.or === 'portrait' ? '📱 چیدمان گوشی عمودی' : '📱 چیدمان گوشی افقی';
    ed.ov.querySelector('.a11y-lay-band').style.height = `${bounds().y0}px`;
    const lay = layouts()[ed.or];
    if (!forceDefault && valid(lay)) ed.list = fromLayout(lay);
    else {
      ed.list = Object.keys(ed.btns).map((k) => {
        if (k === 'emote') return emoteDefault();
        const b = ed.btns[k];
        b.style.left = b.style.top = b.style.right = b.style.bottom = '';
        const r = b.getBoundingClientRect();
        return { k, x: r.left + r.width / 2, y: r.top + r.height / 2, r: radius(k) };
      });
    }
    resolveLayout(ed.list, bounds());
    ed.list.forEach(place);
  };
  const commit = () => {
    const lay = {};
    for (const it of ed.list) {
      const fx = it.x / innerWidth;
      lay[it.k] = [+(s.leftHanded ? 1 - fx : fx).toFixed(4), +(it.y / innerHeight).toFixed(4)];
    }
    s.touchLayout = { ...layouts(), [ed.or]: lay };
    game.save.save();
    apply();
  };
  const close = () => {
    if (!ed) return;
    removeEventListener('keydown', ed.onKey, true);
    removeEventListener('resize', ed.onResize);
    ed.ov.remove();
    ed = null;
  };
  // آیا برای جهت فعلی چیدمان دلخواه ذخیره شده؟
  const custom = () => valid(layouts()[orientation()]);
  return { apply, applyScale, open, close, custom, isOpen: () => !!ed };
}
