// Menu panels: title, pause, settings, save/load, guide, achievements, inventory, quests, crew, market,
// shipyard, tavern, museum, daily reward, photo mode and shipwrecked. Panels are wood frames around
// parchment; the game is paused while any panel except 'photo' is open.
import { ITEMS, SHIPS, SHIP_ORDER, UPGRADES, HULL_COLORS, SAIL_COLORS, FLAGS, FIGUREHEADS, CREW_ROLES, PETS, ACHIEVEMENTS, SIDE_QUESTS, TIPS, DIALOGS, ISLANDS } from '../world/data.js';
import { fa, faNum, clamp } from '../core/util.js';
import { drawEmblem } from '../core/textures.js';
import { portraitHTML } from './dialog.js';
import { FUN_GUIDE } from '../game/fun/data.js';

// ------------------------------------------------------------------ helpers
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const coin = (n) => `<span class="price"><span class="coin"></span>${faNum(n)}</span>`;
const pbar = (f, cls = '') => `<div class="pbar ${cls}"><i style="width:${(clamp(f, 0, 1) * 100).toFixed(1)}%"></i></div>`;
const pct = (v) => `${fa(Math.round(v * 100))}٪`;
const hex = (c) => '#' + (c >>> 0).toString(16).padStart(6, '0');
const RARITY = { 1: 'معمولی', 2: 'غیرمعمول', 3: 'کمیاب', 4: 'افسانه‌ای' };
const KIND = { gem: 'جواهر', treasure: 'گنج', fish: 'ماهی', junk: 'خرت‌وپرت', goods: 'کالای تجاری', food: 'غذا', tool: 'ابزار', ammo: 'مهمات', quest: 'شیء مأموریت' };
const QUALITY = [['auto', 'خودکار ✨'], ['veryLow', 'خیلی کم'], ['low', 'کم'], ['medium', 'متوسط'], ['high', 'زیاد'], ['veryHigh', 'خیلی زیاد'], ['ultra', 'فوق‌العاده']];
const SHIP_ICON = { rowboat: '🛶', sloop: '⛵', brigantine: '⛵', galleon: '🚢', warship: '🚢', golden: '🌟' };
const FIG_ICON = { none: '🚫', mermaid: '🧜‍♀️', lion: '🦁', dolphin: '🐬', eagle: '🦅', dragon: '🐉' };
const CAPTAIN_NAMES = ['آرش', 'سارا', 'کاوه', 'نیلو', 'بردیا', 'مهسا', 'دارا', 'ترمه', 'پویا', 'یاسمن', 'رها', 'سام'];
const PARROT_NAMES = ['کاکو', 'پرپری', 'قاقالی', 'رنگین', 'زبل‌خان', 'کوکو', 'نارنج', 'فلفلی', 'جیک‌جیک'];
const DEFAULT_DAILY = [{ gold: 50 }, { gold: 80 }, { gold: 120, items: { bait: 5 } }, { gold: 160 }, { gold: 220, items: { repairKit: 1 } }, { gold: 300, items: { meal: 2 } }, { gold: 500, items: { diamond: 1 } }];
const SLOTS = ['auto', 0, 1, 2];

function fmtTime(sec) {
  sec = Math.max(0, sec | 0); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h ? `${fa(h)} ساعت و ${fa(m)} دقیقه` : `${fa(m)} دقیقه`;
}
function fmtDate(ts) {
  if (!ts) return '';
  try { return new Date(ts).toLocaleString('fa-IR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return fa(new Date(ts).toLocaleString()); }
}
const flagCache = new Map();
function flagURL(id) {
  if (flagCache.has(id)) return flagCache.get(id);
  const c = document.createElement('canvas'); c.width = 96; c.height = 64; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#2a2a2e'); gr.addColorStop(1, '#141416'); g.fillStyle = gr; g.fillRect(0, 0, 96, 64);
  g.fillStyle = 'rgba(255,255,255,.06)'; for (let y = 0; y < 64; y += 6) g.fillRect(0, y, 96, 2);
  drawEmblem(g, id, 48, 33, 22, '#ffffff', '#161616');
  const u = c.toDataURL(); flagCache.set(id, u); return u;
}

/** Cartoon side-view ship drawing (SVG) used in the shipyard. */
export function shipSVG(type, custom = {}, opts = {}) {
  const d = SHIPS[type] || SHIPS.sloop; const gold = !!d.golden;
  const hullC = gold ? '#d9a82b' : (HULL_COLORS.find((h) => h.id === custom.hull) || {}).c; const hull = hullC == null || custom.hull === 'natural' ? (gold ? '#d9a82b' : '#8a5a2b') : (typeof hullC === 'string' ? hullC : hex(hullC));
  const sailD = SAIL_COLORS.find((s) => s.id === custom.sail) || SAIL_COLORS[0]; const sail = gold ? '#fff3c4' : hex(sailD.c);
  const L = Math.min(214, 96 + d.length * 4.3); const x0 = 120 - L / 2, x1 = 120 + L / 2; const uid = 's' + Math.random().toString(36).slice(2, 7);
  const masts = d.masts; const mx = masts === 1 ? [0.5] : masts === 2 ? [0.36, 0.64] : masts === 3 ? [0.27, 0.5, 0.73] : [];
  let s = `<svg class="ship-svg" viewBox="0 0 240 170" xmlns="http://www.w3.org/2000/svg"><defs>
    <clipPath id="${uid}h"><path d="M${x0 - 4},94 C${x0 + 6},128 ${x0 + 20},140 ${x0 + 40},140 L${x1 - 26},140 C${x1 - 8},140 ${x1},124 ${x1 + 3},90 Z"/></clipPath>
    <pattern id="${uid}st" width="14" height="10" patternUnits="userSpaceOnUse"><rect width="14" height="10" fill="${hex(sailD.c)}"/><rect width="7" height="10" fill="${sailD.stripes ? hex(sailD.stripes) : sail}"/></pattern>
    <linearGradient id="${uid}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient></defs>`;
  s += `<path d="M0,138 Q30,130 60,138 T120,138 T180,138 T240,138 V170 H0 Z" fill="#4aa3c8" opacity=".9"/>`;
  // masts + sails behind hull
  const top = (i) => (i === Math.floor(mx.length / 2) ? 92 : 76) * (0.75 + d.length / 110);
  mx.forEach((f, i) => {
    const x = x0 + L * f; const H = Math.min(96, top(i)); const w = masts === 1 ? Math.min(66, L * 0.46) : L * (mx[1] - mx[0]) * 0.86;
    s += `<line x1="${x}" y1="96" x2="${x}" y2="${96 - H}" stroke="#5a3412" stroke-width="3.5" stroke-linecap="round"/>`;
    const sails = [[96 - H * 0.86, 96 - H * 0.44, w], [96 - H * 0.42, 96 - H * 0.08, w * 1.12]];
    for (const [t, b, ww] of sails) {
      s += `<path d="M${x - ww / 2},${t} Q${x},${t + 5} ${x + ww / 2},${t} L${x + ww / 2 + 3},${b} Q${x},${b + 9} ${x - ww / 2 - 3},${b} Z" fill="${sailD.stripes && !gold ? `url(#${uid}st)` : sail}" stroke="rgba(60,40,20,.55)" stroke-width="1.5"/>`;
      s += `<path d="M${x - ww / 2},${t} Q${x},${t + 5} ${x + ww / 2},${t} L${x + ww / 2 + 3},${b} Q${x},${b + 9} ${x - ww / 2 - 3},${b} Z" fill="url(#${uid}g)"/>`;
    }
    s += `<line x1="${x - w / 2 - 4}" y1="${96 - H * 0.86}" x2="${x + w / 2 + 4}" y2="${96 - H * 0.86}" stroke="#5a3412" stroke-width="2.5"/>`;
    if (i === Math.floor(mx.length / 2)) {
      s += `<line x1="${x}" y1="${96 - H}" x2="${x}" y2="${96 - H - 6}" stroke="#5a3412" stroke-width="2"/>`;
      s += `<image href="${flagURL(custom.flag || 'skull')}" x="${x + 1}" y="${96 - H - 6}" width="27" height="18" preserveAspectRatio="none"/>`;
    }
  });
  if (!masts) for (const [a, b] of [[0.34, -0.12], [0.66, 1.12]]) { const xa = x0 + L * a, xb = x0 + L * b; s += `<line x1="${xa}" y1="94" x2="${xb}" y2="132" stroke="#6b4520" stroke-width="3.5" stroke-linecap="round"/><ellipse cx="${xb}" cy="134" rx="7" ry="3.2" fill="#8a5a2b" stroke="#3a200c" stroke-width="1.2" transform="rotate(${b < 0.5 ? 40 : -40} ${xb} 134)"/>`; }
  // bowsprit
  if (masts) s += `<line x1="${x0 + 6}" y1="94" x2="${x0 - 20}" y2="78" stroke="#5a3412" stroke-width="3" stroke-linecap="round"/>`;
  // hull
  s += `<path d="M${x0 - 4},94 C${x0 + 6},128 ${x0 + 20},140 ${x0 + 40},140 L${x1 - 26},140 C${x1 - 8},140 ${x1},124 ${x1 + 3},90 Z" fill="${hull}" stroke="#3a200c" stroke-width="2.5"/>`;
  s += `<g clip-path="url(#${uid}h)" stroke="rgba(0,0,0,.22)" stroke-width="1.4"><line x1="0" y1="108" x2="240" y2="108"/><line x1="0" y1="119" x2="240" y2="119"/><line x1="0" y1="130" x2="240" y2="130"/><rect x="0" y="86" width="240" height="56" fill="url(#${uid}g)" stroke="none"/></g>`;
  if (masts >= 2) s += `<path d="M${x1 - L * 0.2},92 L${x1 - L * 0.2},82 L${x1 + 4},80 L${x1 + 3},92 Z" fill="${hull}" stroke="#3a200c" stroke-width="2"/><rect x="${x1 - L * 0.2 + 4}" y="84" width="${L * 0.2 - 6}" height="3" fill="#f5c542"/>`;
  s += `<path d="M${x0 - 3},95 L${x1 + 3},91" stroke="#f5c542" stroke-width="3.5" stroke-linecap="round"/>`;
  const ports = Math.ceil(d.cannons / 2); for (let i = 0; i < ports; i++) { const x = x0 + L * (0.25 + (0.5 * (i + 0.5)) / ports) - 4; s += `<rect x="${x}" y="101" width="8" height="7" rx="1.5" fill="#1d1208" stroke="#f5c542" stroke-width="1.3"/>`; }
  const fig = FIG_ICON[custom.figure]; if (fig && custom.figure !== 'none' && masts) s += `<text x="${x0 - 6}" y="102" font-size="16" text-anchor="middle">${fig}</text>`;
  if (opts.badge) s += `<text x="20" y="28" font-size="20">${opts.badge}</text>`;
  return s + '</svg>';
}

// ------------------------------------------------------------------ Menus
export class Menus {
  constructor(root, game) {
    this.root = root; this.game = game; this.stack = []; this.current = null; this.curOpts = {}; this.tabs = {}; this.sel = {}; this.qty = {};
    this.layer = document.createElement('div'); this.layer.className = 'menus-layer noev'; root.appendChild(this.layer);
    this.toastBox = document.createElement('div'); this.toastBox.className = 'menu-toasts'; this.layer.appendChild(this.toastBox);
    this.pausedByMe = false;
    document.addEventListener('keydown', (e) => {
      if (!this.current || e.code !== 'Escape') return;
      if (e.target && e.target.tagName === 'INPUT' && e.target.type === 'text') e.target.blur();
      e.preventDefault(); e.stopPropagation();
      if (this.modal) { this.closeModal(); return; }
      if (this.current === 'title') { if (this.sub) { this.sub = null; this.refresh(); } return; }
      if (this.current === 'photo') { this.act('exitPhoto'); return; }
      if (this.current === 'shipwrecked') return;
      this.back();
    }, true);
  }
  get A() { return this.game.actions || {}; }
  get S() { return this.game.state || {}; }
  sfx(n) { try { this.game.audio && this.game.audio.play(n); } catch (e) { /* ignore */ } }
  isOpen() { return !!this.current; }

  open(name, opts = {}) {
    if (name === 'map') {
      const back = this.current ? { name: this.current, opts: this.curOpts } : null;
      this.close(true);
      const ui = this.game.ui || {}; ui.map && ui.map.open({ onClose: back ? () => this.open(back.name, back.opts) : null });
      return;
    }
    if (!this['p_' + name]) { console.warn('menus: unknown panel', name); return; }
    if (this.current && this.current !== name && this.current !== 'title' && !opts.replace) this.stack.push({ name: this.current, opts: this.curOpts });
    if (this.current === 'title') this.stack.push({ name: 'title', opts: this.curOpts });
    this.current = name; this.curOpts = opts; this.sub = null; this.modal = null;
    if (name === 'photo') this.A.photoEnter && this.A.photoEnter();
    this.render(true); this.syncPause();
    this.sfx(name === 'title' ? 'click' : 'open');
  }
  back() {
    if (this.modal) { this.closeModal(); return; }
    if (this.current === 'photo' && this.game.photoMode) this.A.photoExit?.(); // leaving the photo panel always ends photo mode
    if (this.stack.length) {
      const p = this.stack.pop(); this.current = p.name; this.curOpts = p.opts; this.sub = null;
      this.render(true); this.syncPause(); this.sfx('close');
    } else this.close();
  }
  close(silent) {
    if (!this.current) return;
    if (this.current === 'photo' && this.game.photoMode) this.A.photoExit && this.A.photoExit(); // never leave photo mode on without its panel
    this.current = null; this.stack = []; this.sub = null; this.modal = null;
    if (this.overlay) { const o = this.overlay; o.classList.add('closing'); setTimeout(() => o.remove(), 160); this.overlay = null; }
    this.root.classList.remove('photo-mode');
    this.syncPause();
    if (!silent) this.sfx('close');
  }
  syncPause() {
    const want = !!this.current && this.current !== 'photo';
    if (want && !this.pausedByMe) { this.pausedByMe = true; this.game.pause && this.game.pause(true); }
    else if (!want && this.pausedByMe) { this.pausedByMe = false; this.game.pause && this.game.pause(false); }
  }
  toast(text, kind = 'info') {
    const t = document.createElement('div'); t.className = 'toast' + (kind !== 'info' ? ' ' + kind : ''); t.textContent = text;
    this.toastBox.appendChild(t); while (this.toastBox.children.length > 3) this.toastBox.firstChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 420); }, 2300);
  }
  result(r, okSound = 'buy', okText) {
    if (!r) return false;
    if (r.ok) { this.sfx(okSound); if (okText || r.msg) this.toast(okText || r.msg, 'green'); return true; }
    this.sfx('error'); this.toast(r.msg || 'نشد!', 'red'); return false;
  }

  // ---------------------------------------------------------------- rendering
  render(anim) {
    const name = this.current; const spec = this['p_' + name](this.curOpts || {});
    this.spec = spec;
    const keepScroll = !anim && this.overlay && this.overlay.dataset.panel === name ? (this.overlay.querySelector('.inner') || {}).scrollTop : 0;
    const prev = this.overlay; this.overlay = null;
    const o = document.createElement('div'); o.dataset.panel = name;
    if (spec.bare) { o.className = 'menu-bare ' + (spec.cls || ''); o.innerHTML = spec.html; }
    else {
      o.className = 'overlay menu-ov ' + (spec.ovCls || '');
      const backBtn = this.stack.length ? '<button class="mback" data-act="back" aria-label="بازگشت">➜</button>' : '';
      o.innerHTML = `<div class="panel wood ${spec.cls || ''} ${anim ? '' : 'noanim'}"><div class="ribbon">${spec.title}</div>${spec.noClose ? '' : '<button class="close" data-act="close" aria-label="بستن">✖</button>'}${backBtn}
        <div class="sheet paper">${spec.head ? `<div class="phead">${spec.head}</div>` : ''}<div class="inner">${spec.html}</div></div>${spec.foot ? `<div class="pfoot">${spec.foot}</div>` : ''}</div>`;
    }
    this.root.classList.toggle('photo-mode', name === 'photo');
    if (prev) prev.remove();
    this.layer.insertBefore(o, this.toastBox); this.overlay = o;
    const inner = o.querySelector('.inner'); if (inner && keepScroll) inner.scrollTop = keepScroll;
    o.addEventListener('click', (e) => this.onClick(e));
    o.addEventListener('input', (e) => this.onInput(e));
    o.addEventListener('change', (e) => this.onInput(e, true));
    if (spec.after) spec.after(o);
  }
  refresh() { if (this.current) this.render(false); }
  onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) { if (e.target === this.overlay && this.spec && !this.spec.bare && !this.spec.noClose) this.back(); return; }
    if (b.disabled || b.classList.contains('disabled')) { this.sfx('error'); return; }
    e.stopPropagation(); this.act(b.dataset.act, b, e);
  }
  onInput(e, final) {
    const t = e.target; const k = t.dataset && t.dataset.set; if (!k) return;
    const v = parseFloat(t.value); this.A.setSetting && this.A.setSetting(k, v);
    t.style.setProperty('--v', `${(((v - +t.min) / (+t.max - +t.min)) * 100).toFixed(1)}%`);
    const out = t.parentElement.querySelector('output'); if (out) out.textContent = t.dataset.fmt === 'x' ? `×${fa(v.toFixed(1)).replace('.', '٫')}` : pct(v);
    if (final && k === 'sfx') this.sfx('click');
  }
  act(a, b, e) {
    const A = this.A; const ds = (b && b.dataset) || {};
    const common = {
      close: () => this.close(), back: () => this.back(),
      go: () => { this.sfx('click'); this.open(ds.p); },
      tab: () => { this.sfx('click'); this.tabs[this.current] = ds.t; this.sel[this.current] = null; this.refresh(); const i = this.overlay.querySelector('.inner'); if (i) i.scrollTop = 0; },
      modalNo: () => { this.sfx('click'); this.closeModal(); },
      modalYes: () => { const f = this.modal && this.modal.yes; this.closeModal(); f && f(); },
    };
    const h = this.spec && this.spec.on && this.spec.on[a];
    if (h) { h(b, e); return; }
    if (common[a]) return common[a]();
    if (a === 'exitPhoto') { A.photoExit && A.photoExit(); this.close(); }
  }
  confirm(text, yes, { yesText = 'بله', noText = 'نه', danger = false, icon = '❓' } = {}) {
    this.closeModal();
    const m = document.createElement('div'); m.className = 'm-modal';
    m.innerHTML = `<div class="m-box paper"><div class="m-ic">${icon}</div><p></p><div class="m-btns"><button class="btn ${danger ? 'red' : 'green'}" data-act="modalYes">${yesText}</button><button class="btn wood-btn" data-act="modalNo">${noText}</button></div></div>`;
    m.querySelector('p').textContent = text;
    m.addEventListener('click', (e) => { if (e.target === m) { this.closeModal(); return; } this.onClick(e); });
    this.layer.appendChild(m); this.modal = { el: m, yes }; this.sfx('open');
  }
  closeModal() { if (this.modal) { this.modal.el.remove(); this.modal = null; } }
  celebrate(html) {
    const m = document.createElement('div'); m.className = 'm-modal celebrate';
    let coins = ''; for (let i = 0; i < 14; i++) coins += `<span class="burst" style="--a:${i * 25.7}deg;--d:${(i % 3) * 0.06}s"><span class="coin"></span></span>`;
    m.innerHTML = `<div class="m-box paper"><div class="bursts">${coins}</div>${html}<div class="m-btns"><button class="btn green" data-act="modalNo">عالیه! 🎉</button></div></div>`;
    m.addEventListener('click', (e) => this.onClick(e));
    this.closeModal(); this.layer.appendChild(m); this.modal = { el: m };
  }
  npcHead(id, text) {
    return `<div class="npc-head">${portraitHTML(this.game, id, 'medal-p sm')}<div class="say">${esc(text)}</div></div>`;
  }
  goldChip() { return `<div class="chip pchip">${coin(this.S.gold || 0)}</div>`; }
  cargoChip() {
    const m = this.game.market; if (!m || !m.cargoMax) return '';
    const u = m.cargoUsed(), x = m.cargoMax(); const f = x ? u / x : 0;
    return `<div class="chip pchip cargo ${f > 0.9 ? 'full' : ''}">📦 ${pbar(f)}<span>${fa(u)}/${fa(x)}</span></div>`;
  }
  tabBar(name, tabs) {
    const cur = this.tabs[name] || tabs[0][0]; this.tabs[name] = cur;
    return { cur, html: `<div class="tabs">${tabs.map(([k, l]) => `<button class="tab ${k === cur ? 'active' : ''}" data-act="tab" data-t="${k}">${l}</button>`).join('')}</div>` };
  }
  stepper(id, n, max) {
    return `<div class="stepper"><button class="mx" data-act="qty" data-id="${id}" data-d="max" ${n >= max ? 'disabled' : ''}>همه</button><button data-act="qty" data-id="${id}" data-d="-1" ${n <= 1 ? 'disabled' : ''} aria-label="کمتر">−</button><b>${fa(n)}</b><button data-act="qty" data-id="${id}" data-d="1" ${n >= max ? 'disabled' : ''} aria-label="بیشتر">+</button></div>`;
  }

  // ================================================================ PANELS
  p_title() {
    const A = this.A; let has = false; try { has = SLOTS.some((s) => A.saveInfo && A.saveInfo(s)); } catch (e) { has = false; }
    let body;
    if (this.sub === 'new') {
      const nm = this.newName || CAPTAIN_NAMES[Math.floor(Math.random() * CAPTAIN_NAMES.length)]; this.newName = nm;
      const pn = this.newParrot || PARROT_NAMES[Math.floor(Math.random() * PARROT_NAMES.length)]; this.newParrot = pn;
      body = `<div class="newgame paper">
        <h3>🏴‍☠️ ماجرای تازه</h3>
        <label>🧑‍✈️ اسم ناخدا</label><div class="inrow"><input class="name-input" id="ngName" maxlength="14" value="${esc(nm)}" autocomplete="off"><button class="btn small wood-btn" data-act="rnd" data-k="cap" aria-label="اسم تصادفی">🎲</button></div>
        <label>🦜 اسم طوطی</label><div class="inrow"><input class="name-input" id="ngParrot" maxlength="14" value="${esc(pn)}" autocomplete="off"><button class="btn small wood-btn" data-act="rnd" data-k="par" aria-label="اسم تصادفی">🎲</button></div>
        ${has ? '<small class="warn">⚠️ ذخیره‌ی خودکار قبلی با ماجرای تازه عوض می‌شود.</small>' : ''}
        <div class="row"><button class="btn wood-btn" data-act="cancelNew">↩ برگشت</button><button class="btn green" data-act="start">⛵ شروع ماجرا!</button></div>
      </div>`;
    } else {
      body = `<div class="btns">
        <button class="btn green" data-act="continue" ${has ? '' : 'disabled'}>▶️ ادامه‌ی ماجرا</button>
        <button class="btn" data-act="newgame">🏴‍☠️ بازی جدید</button>
        <div class="row2"><button class="btn wood-btn" data-act="go" data-p="saveload" ${has ? '' : 'disabled'}>💾 بارگذاری</button><button class="btn wood-btn" data-act="go" data-p="settings">⚙️ تنظیمات</button></div>
        <button class="btn wood-btn" data-act="go" data-p="guide">📖 راهنمای بازی</button>
      </div>`;
    }
    const readName = () => {
      const a = this.overlay.querySelector('#ngName'), b = this.overlay.querySelector('#ngParrot');
      if (a) this.newName = a.value.trim(); if (b) this.newParrot = b.value.trim();
    };
    return {
      bare: true, cls: 'title-screen',
      html: `<div class="t-sea"></div><div class="logo"><span class="logo-top">گنج‌های</span><span class="logo-main">دریای طوفانی</span><span class="logo-sub">⚓ ماجرای ناخدای جوان ⚓</span></div>
        <div class="t-side">${body}</div><div class="ver">نسخه‌ی ۱٫۰ · بدون اینترنت · برای همه‌ی سنین</div>`,
      on: {
        continue: () => { const r = A.continueGame && A.continueGame(); if (!r || r.ok) { this.sfx('open'); this.close(true); } else this.result(r); },
        newgame: () => { this.sfx('click'); this.sub = 'new'; this.refresh(); },
        cancelNew: () => { readName(); this.sfx('click'); this.sub = null; this.refresh(); },
        rnd: (b) => {
          readName(); this.sfx('click');
          if (b.dataset.k === 'cap') this.newName = CAPTAIN_NAMES[(CAPTAIN_NAMES.indexOf(this.newName) + 1 + Math.floor(Math.random() * 5)) % CAPTAIN_NAMES.length];
          else this.newParrot = PARROT_NAMES[(PARROT_NAMES.indexOf(this.newParrot) + 1 + Math.floor(Math.random() * 4)) % PARROT_NAMES.length];
          this.refresh();
        },
        start: () => {
          readName(); const name = (this.newName || 'آرش').slice(0, 14), parrotName = (this.newParrot || 'کاکو').slice(0, 14);
          const r = A.newGame && A.newGame({ name, parrotName });
          if (!r || r.ok) { this.sfx('unlock'); this.close(true); } else this.result(r);
        },
      },
      after: (o) => { const i = o.querySelector('#ngName'); i && i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); o.querySelector('#ngParrot').focus(); } }); },
    };
  }

  p_pause() {
    const S = this.S; const A = this.A; const loc = (this.game.location && this.game.location()) || {};
    const isl = loc.port ? ISLANDS.find((i) => i.id === loc.port) : null;
    const lvl = S.level || 1; const q = (this.game.questInfo && this.game.questInfo()) || {};
    let daily = false; try { daily = !!(A.dailyAvailable && A.dailyAvailable()); } catch (e) { daily = false; }
    const b = (act, p, e, l, cls = '') => `<button class="btn ${cls}" data-act="${act}" ${p ? `data-p="${p}"` : ''}><span class="e">${e}</span>${l}</button>`;
    return {
      title: '⏸️ استراحت ناخدا', cls: 'p-pause',
      html: `<div class="cap-card">${portraitHTML(this.game, 'player', 'medal-p')}
          <div class="cap-info"><div class="cap-name">ناخدا ${esc(S.name || '')}</div>
          <div class="kv"><span>⭐ سطح ${fa(lvl)}</span><span>${coin(S.gold || 0)}</span>${q.chapter ? `<span>📖 فصل ${fa(q.chapter.num)}</span>` : ''}${isl ? `<span>📍 ${isl.name}</span>` : ''}<span>⏱️ ${fmtTime(S.playTime || 0)}</span></div></div>
          <button class="btn green resume" data-act="resume">▶️ ادامه‌ی بازی</button></div>
        <div class="menu-grid">
          ${b('go', 'map', '🗺️', 'نقشه')}
          ${b('go', 'inventory', '🎒', 'انبار')}
          ${b('go', 'quests', '📜', 'مأموریت‌ها')}
          ${b('go', 'crew', '👥', 'خدمه')}
          ${b('go', 'achievements', '🏆', 'افتخارات')}
          ${b('go', 'photo', '📸', 'عکاسی')}
          ${b('go', 'daily', '🎁', 'جایزه‌ی روزانه' + (daily ? '<i class="dot"></i>' : ''), daily ? 'glow' : '')}
          ${b('go', 'saveload', '💾', 'ذخیره و بارگذاری', 'wood-btn')}
          ${b('go', 'settings', '⚙️', 'تنظیمات', 'wood-btn')}
          ${b('go', 'guide', '📖', 'راهنما', 'wood-btn')}
        </div>`,
      on: { resume: () => { this.sfx('click'); this.close(true); A.resume && A.resume(); } },
    };
  }

  p_settings() {
    const st = this.S.settings || {}; const A = this.A;
    const tg = (k, on) => `<button class="tgl ${on ? 'on' : ''}" data-act="tgl" data-k="${k}" role="switch" aria-checked="${!!on}"><i></i></button>`;
    const sl = (k, min, max, step, v, fmt) => `<div class="slider"><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-set="${k}" ${fmt ? `data-fmt="${fmt}"` : ''} style="--v:${(((v - min) / (max - min)) * 100).toFixed(1)}%"><output>${fmt === 'x' ? `×${fa((+v).toFixed(1)).replace('.', '٫')}` : pct(v)}</output></div>`;
    const q = st.quality || 'auto';
    return {
      title: '⚙️ تنظیمات', cls: 'p-settings',
      html: `<div class="set-grid">
        <section class="set-sec"><h4>🎨 گرافیک</h4>
          <div class="setting col"><span>کیفیت تصویر</span><div class="seg">${QUALITY.map(([k, l]) => `<button class="${k === q ? 'on' : ''}" data-act="seg" data-k="quality" data-v="${k}">${l}</button>`).join('')}</div>
          <small class="note">💡 «خودکار» کیفیت را با توان دستگاه جور می‌کند. «روانی خودکار» در هر کیفیتی وضوح تصویر را کمی کم و زیاد می‌کند تا بازی روان بماند.</small></div>
          <div class="setting"><span>🚀 روانی خودکار (وضوح پویا)</span>${tg('dynRes', st.dynRes !== false)}</div>
          <div class="setting"><span>🔋 قفل ۳۰ فریم (یکنواخت‌تر، باتری کمتر)</span>${tg('fpsCap30', st.fpsCap === 30)}</div>
          <div class="setting"><span>📈 نمایش FPS</span>${tg('fps', st.fps)}</div>
        </section>
        <section class="set-sec"><h4>🔊 صدا</h4>
          <div class="setting"><span>🔈 صدای کل</span>${sl('master', 0, 1, 0.05, st.master ?? 1)}</div>
          <div class="setting"><span>🎵 موسیقی</span>${sl('music', 0, 1, 0.05, st.music ?? 0.7)}</div>
          <div class="setting"><span>💥 جلوه‌های صوتی</span>${sl('sfx', 0, 1, 0.05, st.sfx ?? 0.9)}</div>
          <div class="setting"><span>🔇 بی‌صدا</span>${tg('muted', st.muted)}</div>
        </section>
        <section class="set-sec"><h4>🎮 کنترل</h4>
          <div class="setting"><span>📳 لرزش</span>${tg('vibrate', st.vibrate ?? true)}</div>
          <div class="setting"><span>🎥 حساسیت دوربین</span>${sl('sens', 0.5, 2, 0.1, st.sens ?? 1, 'x')}</div>
          <div class="setting"><span>↕️ وارونه کردن عمودی</span>${tg('invertY', st.invertY)}</div>
          <div class="setting"><span>👻 شفافیت دکمه‌ها</span>${sl('btnAlpha', 0.3, 1, 0.05, st.btnAlpha ?? 0.85)}</div>
          <div class="setting"><span>🕹️ چیدمان دکمه‌ها</span><button class="btn small blue" data-act="layout">✏️ ویرایش چیدمان</button></div>
        </section>
        <section class="set-sec"><h4>🦜 طوطی</h4>
          <div class="setting"><span>اسم طوطی</span><div class="inrow"><input type="text" class="txt-in" id="parrotName" maxlength="14" value="${esc(this.S.parrotName || '')}"><button class="btn small green" data-act="parrot">ذخیره</button></div></div>
        </section>
      </div>`,
      on: {
        tgl: (b) => { const k = b.dataset.k; const v = !b.classList.contains('on'); b.classList.toggle('on', v); b.setAttribute('aria-checked', v); A.setSetting && A.setSetting(k, v); this.sfx('click'); },
        seg: (b) => { A.setSetting && A.setSetting(b.dataset.k, b.dataset.v); this.sfx('click'); b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); },
        layout: () => { this.sfx('click'); this.close(true); A.editLayout && A.editLayout(); },
        parrot: () => { const v = this.overlay.querySelector('#parrotName').value.trim(); if (!v) { this.sfx('error'); return; } A.setParrotName && A.setParrotName(v); this.sfx('coin'); this.toast(`🦜 اسم طوطی شد «${v}»`, 'green'); },
      },
    };
  }

  p_saveload() {
    const A = this.A; const fromTitle = this.stack.some((s) => s.name === 'title');
    const cards = SLOTS.map((slot) => {
      let info = null; try { info = A.saveInfo && A.saveInfo(slot); } catch (e) { info = null; }
      const label = slot === 'auto' ? '🔄 ذخیره‌ی خودکار' : `💾 جایگاه ${fa(slot + 1)}`;
      return `<div class="card slot-card ${info ? '' : 'empty'}">
        <div class="row"><span class="badge ${slot === 'auto' ? 'auto' : ''}">${label}</span>${info ? `<small>🕒 ${fmtDate(info.savedAt)}</small>` : ''}</div>
        ${info ? `<div class="nm">🧑‍✈️ ناخدا ${esc(info.name || '')}</div><div class="kv sm"><span>⭐ سطح ${fa(info.level || 1)}</span><span>${coin(info.gold || 0)}</span><span>📖 فصل ${fa(info.chapter || 1)}</span><span>⏱️ ${fmtTime(info.playTime || 0)}</span></div>`
        : '<div class="empty-t">— خالی —</div>'}
        <div class="row btns">
          ${slot !== 'auto' && !fromTitle ? `<button class="btn small" data-act="save" data-s="${slot}">💾 ذخیره</button>` : ''}
          ${info ? `<button class="btn small green" data-act="load" data-s="${slot}">📂 بارگذاری</button>` : ''}
          ${info && slot !== 'auto' ? `<button class="btn small red icon" data-act="del" data-s="${slot}" aria-label="حذف">🗑️</button>` : ''}
        </div></div>`;
    }).join('');
    const sv = (b) => (b.dataset.s === 'auto' ? 'auto' : +b.dataset.s);
    return {
      title: '💾 ذخیره و بارگذاری', cls: 'p-save',
      html: `<div class="slots">${cards}</div><p class="note">🔄 بازی هر چند دقیقه و هنگام ورود به بندر خودکار ذخیره می‌شود.</p>`,
      on: {
        save: (b) => {
          const s = sv(b); const doit = () => { const r = A.save(s); if (this.result(r, 'coin', '💾 ذخیره شد!')) this.refresh(); };
          let has = null; try { has = A.saveInfo(s); } catch (e) { has = null; }
          if (has) this.confirm('روی این ذخیره، بازی فعلی نوشته شود؟', doit, { icon: '💾' }); else doit();
        },
        load: (b) => {
          const s = sv(b); const doit = () => { const r = A.load(s); if (r && r.ok) { this.sfx('open'); this.close(true); } else this.result(r); };
          if (fromTitle) doit(); else this.confirm('پیشرفت ذخیره‌نشده از دست می‌رود. بارگذاری شود؟', doit, { icon: '📂' });
        },
        del: (b) => { const s = sv(b); this.confirm('این ذخیره برای همیشه پاک شود؟', () => { const r = A.deleteSave(s); this.result(r, 'close', '🗑️ پاک شد'); this.refresh(); }, { danger: true, icon: '🗑️', yesText: 'پاک کن' }); },
      },
    };
  }

  p_guide() {
    const { cur, html: tabs } = this.tabBar('guide', [['controls', '🎮 کنترل‌ها'], ['sail', '⛵ دریانوردی'], ['dig', '⛏️ گنج'], ['fight', '💣 نبرد'], ['fish', '🎣 ماهیگیری'], ['fun', '🎪 سرگرمی‌ها'], ['tips', '💡 نکته‌ها']]);
    const steps = (arr) => `<div class="g-steps">${arr.map(([i, t, d]) => `<div class="g-step"><div class="g-ic">${i}</div><div><b>${t}</b><p>${d}</p></div></div>`).join('')}</div>`;
    const kb = (keys, d) => `<div class="krow"><span class="keys">${keys.split(' ').map((k) => `<kbd>${k}</kbd>`).join('')}</span><span>${d}</span></div>`;
    const tb = (i, d) => `<div class="krow"><span class="tbtn">${i}</span><span>${d}</span></div>`;
    let body = '';
    if (cur === 'controls') {
      body = `<div class="g-cols"><div class="g-col"><h4>📱 لمسی</h4>
        ${tb('🧭', 'جوی‌استیک چپ: راه رفتن و فرمان کشتی')}${tb('👆', 'کشیدن انگشت روی صفحه: چرخاندن دوربین')}${tb('🤏', 'دو انگشت: دور و نزدیک کردن دوربین')}
        ${tb('⛵', 'بادبان: سه درجه سرعت')}${tb('⚓', 'لنگر: ایستادن کنار ساحل')}${tb('🚣', 'پیاده یا سوار شدن')}${tb('💣', 'شلیک از پهلوی چپ یا راست')}
        ${tb('🦘', 'پرش')}${tb('✋', 'صحبت، برداشتن و باز کردن')}${tb('⛏️', 'حفاری گنج')}${tb('⚔️', 'شمشیر')}
        <p class="note">✏️ از «تنظیمات ← ویرایش چیدمان» می‌توانی جای دکمه‌ها را عوض کنی.</p></div>
        <div class="g-col"><h4>⌨️ صفحه‌کلید</h4>
        ${kb('W A S D', 'حرکت و فرمان (یا کلیدهای جهت)')}${kb('Shift', 'دویدن')}${kb('Space', 'پرش')}${kb('E', 'تعامل')}${kb('F', 'حفاری')}${kb('Q', 'شمشیر')}
        ${kb('R', 'بادبان')}${kb('X', 'لنگر')}${kb('G', 'پیاده / سوار شدن')}${kb('Z C', 'شلیک چپ / راست')}${kb('1 2 3', 'نوع گلوله')}${kb('T', 'ماهیگیری')}
        ${kb('B', 'رقص')}${kb('M', 'نقشه')}${kb('P', 'عکاسی')}${kb('V', 'نمای دوربین')}${kb('Esc', 'منو')}</div></div>`;
    } else if (cur === 'sail') body = steps([['⛵', 'بادبان‌ها', 'دکمه‌ی بادبان را بزن تا بادبان‌ها یکی‌یکی بالا بروند. بادبان بیشتر یعنی سرعت بیشتر!'], ['🧭', 'فرمان', 'جوی‌استیک را به چپ و راست بکش تا کشتی بچرخد. کشتی‌های بزرگ آرام‌تر می‌چرخند.'], ['🌬️', 'باد', 'پرچم بالای دکل جهت باد را نشان می‌دهد. با باد موافق مثل برق می‌روی!'], ['⚓', 'لنگر و ساحل', 'نزدیک ساحل لنگر بینداز و با 🚣 پیاده شو تا جزیره را بگردی.'], ['🗺️', 'نقشه و قطب‌نما', 'روی نقشه بزن تا مقصد بگذاری. قطب‌نمای بالای صفحه راه را نشانت می‌دهد.'], ['⛈️', 'طوفان', 'در طوفان بادبان‌ها را کم کن تا کشتی راحت‌تر فرمان بگیرد.']]);
    else if (cur === 'dig') body = steps([['❌', 'ضربدر روی ماسه', 'علامت ضربدر یعنی گنج بزرگی زیرش است!'], ['✨', 'برق ماسه', 'جاهایی که روی ماسه برق می‌زند گنج کوچکی دارند.'], ['⛏️', 'کندن', 'دکمه‌ی حفاری را بزن و صبر کن تا نوار طلایی پر شود.'], ['📜', 'نقشه‌ی گنج', 'تکه‌های نقشه را جمع کن تا جای گنج‌های افسانه‌ای معلوم شود.'], ['🍾', 'بطری‌های شناور', 'بطری‌های روی آب پیام و سرنخ دارند.'], ['🏛️', 'موزه', 'گنج‌های کمیاب را به موزه بده تا تجربه و جایزه بگیری.']]);
    else if (cur === 'fight') body = steps([['💣', 'شلیک از پهلو', 'توپ‌ها از کناره‌ی کشتی شلیک می‌کنند؛ دشمن را کنار کشتی بیاور و بزن!'], ['⏳', 'پر کردن توپ', 'دایره‌ی دور دکمه نشان می‌دهد توپ کی دوباره آماده است.'], ['⛓️', 'گلوله‌ها', '⚫ معمولی · ⛓️ زنجیری: دشمن را کند می‌کند · 🎨 رنگی: دشمن را گیج می‌کند.'], ['🔧', 'تعمیر', 'در کارگاه کشتی‌سازی کشتی را تعمیر کن یا جعبه‌ابزار بخر.'], ['⚔️', 'روی خشکی', 'با شمشیر خرچنگ‌های شیطون را فراری بده.'], ['🛟', 'غرق شدی؟', 'نگران نباش! ملوان‌های بندر نجاتت می‌دهند و دوباره شروع می‌کنی.']]);
    else if (cur === 'fish') body = steps([['🎣', 'شروع ماهیگیری', 'روی اسکله یا روی کشتیِ لنگرانداخته، دکمه‌ی ماهیگیری را بزن.'], ['💦', 'صبر کن...', 'وقتی چوب‌پنبه زیر آب رفت، سریع دکمه را بزن!'], ['🍲', 'غذا', 'ماهی‌ها را بخور یا با آشپز کشتی غذای خوشمزه بپز.'], ['💰', 'فروش', 'ماهی‌های اضافه را در بازار بفروش.'], ['🧊', 'آب‌های مختلف', 'در آب‌های سرد و عمیق ماهی‌های تازه‌ای پیدا می‌شود.'], ['✨', 'ماهی افسانه‌ای', 'ماهی طلایی خیلی کمیاب است. خوش‌شانس باشی!']]);
    else if (cur === 'fun') body = steps(FUN_GUIDE);
    else body = `<div class="tips">${TIPS.map((t) => `<div class="tip">💡 ${esc(t.replace(/^نکته:\s*/, ''))}</div>`).join('')}</div>`;
    return { title: '📖 راهنمای بازی', cls: 'p-guide', head: tabs, html: body };
  }

  p_achievements() {
    const got = this.S.ach || {}; const n = ACHIEVEMENTS.filter((a) => got[a.id]).length;
    return {
      title: '🏆 افتخارات', cls: 'p-ach',
      head: `<div class="sum"><b>${fa(n)}</b> از ${fa(ACHIEVEMENTS.length)} افتخار ${pbar(n / ACHIEVEMENTS.length, 'gold')}</div>`,
      html: `<div class="grid ach-grid">${ACHIEVEMENTS.map((a) => {
        const t = got[a.id];
        return `<div class="card ach ${t ? 'got' : 'locked'}"><div class="ic">${t ? a.icon : '🔒'}</div><div class="nm">${a.name}</div><div class="ds">${a.desc}</div>${t ? `<small class="when">✔ ${fmtDate(t)}</small>` : ''}</div>`;
      }).join('')}</div>`,
    };
  }

  p_inventory() {
    const S = this.S; const inv = S.inv || {}; const A = this.A;
    const groups = { all: null, treasure: ['gem', 'treasure'], food: ['fish', 'food'], goods: ['goods', 'junk'], tool: ['tool', 'ammo'], quest: ['quest'] };
    const { cur, html: tabs } = this.tabBar('inventory', [['all', 'همه'], ['treasure', '💎 گنج'], ['food', '🐟 ماهی و غذا'], ['goods', '📦 کالا'], ['tool', '🧰 ابزار'], ['quest', '📜 مأموریت']]);
    const ids = Object.keys(inv).filter((id) => inv[id] > 0 && ITEMS[id] && (!groups[cur] || groups[cur].includes(ITEMS[id].kind)))
      .sort((a, b) => ITEMS[b].rarity - ITEMS[a].rarity || ITEMS[b].value - ITEMS[a].value);
    let sel = this.sel.inventory; if (!ids.includes(sel)) sel = ids[0] || null; this.sel.inventory = sel;
    const slots = ids.map((id) => { const it = ITEMS[id]; return `<button class="slot r${it.rarity} ${id === sel ? 'sel' : ''}" data-act="pick" data-id="${id}" aria-label="${it.name}"><span class="si">${it.icon}</span><span class="cnt">${fa(inv[id])}</span></button>`; });
    for (let i = slots.length; i < 12; i++) slots.push('<div class="slot empty"></div>');
    let det = '<div class="det empty-d">🎒<p>انبار خالی است. برو گنج پیدا کن!</p></div>';
    if (sel) {
      const it = ITEMS[sel]; const hasCook = (S.crew || []).some((c) => c.role === 'cook'); let btn = '';
      if (it.kind === 'fish' && it.heal) btn = `<button class="btn green" data-act="use" data-id="${sel}">${hasCook ? '🍳 پختن و خوردن' : '🍽️ خوردن'}</button>`;
      else if (it.kind === 'food') btn = `<button class="btn green" data-act="use" data-id="${sel}">🍲 خوردن</button>`;
      else if (sel === 'repairKit') btn = `<button class="btn green" data-act="use" data-id="${sel}">🧰 تعمیر کشتی</button>`;
      const note = it.note ? it.note : it.kind === 'ammo' ? '💣 در نبرد با دکمه‌ی گلوله انتخابش کن.' : sel === 'bait' ? '🎣 موقع ماهیگیری خودکار استفاده می‌شود.' : it.kind === 'quest' ? '📜 برای داستان لازم است؛ فروختنی نیست.' : it.museum && !(S.museum || {})[sel] ? '🏛️ می‌توانی این را به موزه هدیه بدهی!' : '';
      det = `<div class="det r${it.rarity}"><div class="big">${it.icon}</div><div class="det-info"><div class="nm">${it.name}</div>
        <div class="tags"><span class="rar r${it.rarity}">${RARITY[it.rarity]}</span><span>${KIND[it.kind] || ''}</span></div>
        <div class="kv sm">${it.value ? `<span>ارزش ${coin(it.value)}</span>` : ''}${it.heal ? `<span>❤️ +${fa(it.heal)}</span>` : ''}<span>×${fa(inv[sel])}</span></div>
        ${note ? `<p class="note">${note}</p>` : ''}</div>${btn}</div>`;
    }
    const am = S.ammo || {};
    return {
      title: '🎒 انبار کشتی', cls: 'p-inv',
      head: `<div class="pbar-row">${this.cargoChip()}${this.goldChip()}<div class="chip pchip ammo-sum"><span>⚫ ∞</span><span>⛓️ ${fa(am.chain || 0)}</span><span>🎨 ${fa(am.color || 0)}</span></div></div>${tabs}`,
      html: `<div class="inv-wrap"><div class="slots-grid">${slots.join('')}</div>${det}</div>`,
      on: {
        pick: (b) => { this.sfx('click'); this.sel.inventory = b.dataset.id; this.refresh(); },
        use: (b) => { const r = A.useItem && A.useItem(b.dataset.id); this.result(r, 'coin', r && r.msg); this.refresh(); },
      },
    };
  }

  p_quests() {
    const q = (this.game.questInfo && this.game.questInfo()) || { chapter: null, side: [] }; const S = this.S; const A = this.A;
    const ch = q.chapter; const tracked = S.tracked;
    let story = '';
    if (ch) {
      const cur = ch.steps.findIndex((s) => !s.done);
      story = `<div class="q-story card"><div class="row"><span class="badge">📖 فصل ${fa(ch.num)}</span>${tracked ? '<button class="btn small" data-act="track" data-id="">📍 دنبال کن</button>' : '<span class="trk">📍 در حال دنبال کردن</span>'}</div>
        <div class="q-title">${esc(ch.title)}</div>${ch.desc ? `<p class="q-desc">${esc(ch.desc)}</p>` : ''}
        <ol class="q-steps">${ch.steps.map((s, i) => `<li class="${s.done ? 'done' : i === cur ? 'cur' : 'todo'}"><span class="ck">${s.done ? '✅' : i === cur ? '👉' : '⬜'}</span>${i > cur + 1 && cur >= 0 ? '؟ ؟ ؟' : esc(s.text)}</li>`).join('')}</ol></div>`;
    }
    const side = (q.side || []).map((s) => {
      const meta = SIDE_QUESTS.find((x) => x.id === s.id) || {}; const done = s.state === 'done'; const isT = tracked === s.id;
      return `<div class="card q-side ${done ? 'done' : ''} ${isT ? 'sel' : ''}"><div class="row"><span class="qi">${meta.icon || '⭐'}</span><b class="grow">${esc(s.title || meta.name)}</b>${done ? '<span class="badge ok">✔ انجام شد</span>' : isT ? '<span class="trk">📍 دنبال می‌کنی</span>' : `<button class="btn small" data-act="track" data-id="${s.id}">📍 دنبال کن</button>`}</div>
        <p class="ds">${esc(s.desc || meta.desc || '')}</p>
        <div class="row">${s.goal > 1 ? `<div class="prog">${pbar((s.progress || 0) / s.goal)}<small>${fa(s.progress || 0)}/${fa(s.goal)}</small></div>` : '<span></span>'}${s.reward ? `<span class="rw">🎁 ${coin(s.reward)}</span>` : ''}</div></div>`;
    }).join('');
    return {
      title: '📜 مأموریت‌ها', cls: 'p-quests',
      html: `<div class="q-cols"><div><h3>🧭 داستان اصلی</h3>${story || '<p>هیچ فصلی فعال نیست.</p>'}</div>
        <div><h3>⭐ مأموریت‌های فرعی</h3>${side || '<div class="card empty-card">🗣️ با مردم بندر صحبت کن تا مأموریت تازه بگیری!</div>'}</div></div>`,
      on: { track: (b) => { const id = b.dataset.id || null; A.track && A.track(id); this.sfx('click'); this.toast('📍 قطب‌نما حالا این مأموریت را نشان می‌دهد', 'green'); this.refresh(); } },
    };
  }

  p_crew() {
    const S = this.S; const A = this.A; const crew = S.crew || [];
    const list = crew.map((c) => {
      const r = CREW_ROLES[c.role] || { name: c.role, icon: '🧑', desc: '' }; const need = c.xpNext || 100 * (c.level || 1);
      return `<div class="item crew-item"><span class="medal-p sm role-${c.role}"><b>${r.icon}</b></span>
        <div class="grow"><div class="row"><b>${esc(c.name)}</b><span class="badge">${r.name}</span><span class="lvl-s">⭐ ${fa(c.level || 1)}</span></div>
        <small>${r.desc}</small><div class="xp">${pbar(((c.xp || 0) % need) / need, 'blue')}</div></div>
        <button class="btn small wood-btn" data-act="dismiss" data-id="${c.id}">👋 خداحافظی</button></div>`;
    }).join('');
    const pet = S.pet && PETS[S.pet];
    const roles = Object.keys(CREW_ROLES).map((k) => `<span class="role-chip ${crew.some((c) => c.role === k) ? 'on' : ''}">${CREW_ROLES[k].icon} ${CREW_ROLES[k].name}</span>`).join('');
    return {
      title: '👥 خدمه‌ی کشتی', cls: 'p-crew',
      head: `<div class="roles">${roles}</div>`,
      html: `<div class="list">${list || '<div class="item empty-card">🧑‍🤝‍🧑 هنوز خدمه‌ای نداری! در کافه‌ی خاله گلی ملوان استخدام کن ☕</div>'}</div>
        <h3>🐾 حیوان خانگی</h3>
        <div class="item pet-item">${pet ? `<span class="pet-ic">${pet.icon}</span><div class="grow"><b>${pet.name}</b><small> همیشه همراه توست و روی عرشه بازی می‌کند!</small></div>` : '<span class="pet-ic dim">🐾</span><div class="grow">هنوز حیوان خانگی نداری. در کافه می‌توانی یکی بخری!</div>'}</div>`,
      on: {
        dismiss: (b) => {
          const c = crew.find((x) => String(x.id) === b.dataset.id);
          this.confirm(`با ${c ? c.name : 'این ملوان'} خداحافظی کنی؟`, () => { const r = A.dismiss(c ? c.id : b.dataset.id); this.result(r, 'close', '👋 خداحافظ!'); this.refresh(); }, { icon: '👋', danger: true, yesText: 'خداحافظ' });
        },
      },
    };
  }

  p_market() {
    const S = this.S; const A = this.A; const M = this.game.market || {}; const inv = S.inv || {};
    const { cur, html: tabs } = this.tabBar('market', [['buy', '🛒 خرید'], ['sell', '💰 فروش']]);
    const trend = (id) => { const t = M.trend ? M.trend(id) : 0; return t > 0 ? '<span class="tr up" title="گران شده">▲</span>' : t < 0 ? '<span class="tr down" title="ارزان شده">▼</span>' : '<span class="tr flat">▬</span>'; };
    const free = M.cargoMax ? Math.max(0, M.cargoMax() - M.cargoUsed()) : 99;
    let rows = '';
    if (cur === 'buy') {
      const ids = (M.items && M.items()) || [];
      rows = ids.map((id) => {
        const it = ITEMS[id]; if (!it) return ''; const p = M.buyPrice(id); const room = it.kind === 'ammo' ? 99 : free; // ammo takes no cargo space
        const max = Math.max(1, Math.min(room, Math.floor((S.gold || 0) / Math.max(1, p)), 99));
        const n = clamp(this.qty[id] || 1, 1, max); this.qty[id] = n; const can = (S.gold || 0) >= p * n && room >= 1;
        return `<div class="mrow r${it.rarity}"><span class="mi">${it.icon}</span><div class="mn"><b>${it.name}</b><small>${KIND[it.kind] || ''}${inv[id] ? ` · داری ×${fa(inv[id])}` : ''}</small></div>
          <div class="mp">${coin(p)}${trend(id)}</div>${this.stepper(id, n, max)}<button class="btn small green buyb" data-act="buy" data-id="${id}" ${can ? '' : 'disabled'}>خرید ${coin(p * n)}</button></div>`;
      }).join('');
    } else {
      const ids = Object.keys(inv).filter((id) => inv[id] > 0 && ITEMS[id] && ITEMS[id].kind !== 'quest' && M.sellPrice && M.sellPrice(id) > 0);
      rows = ids.map((id) => {
        const it = ITEMS[id]; const p = M.sellPrice(id); const max = inv[id]; const n = clamp(this.qty['s' + id] || 1, 1, max); this.qty['s' + id] = n;
        return `<div class="mrow r${it.rarity}"><span class="mi">${it.icon}</span><div class="mn"><b>${it.name}</b><small>داری ×${fa(inv[id])}${it.museum && !(S.museum || {})[id] ? ' · 🏛️ موزه‌ای' : ''}</small></div>
          <div class="mp">${coin(p)}${trend(id)}</div>${this.stepper('s' + id, n, max)}<button class="btn small sellb" data-act="sell" data-id="${id}">فروش ${coin(p * n)}</button></div>`;
      }).join('') || '<div class="empty-card card">🎒 چیزی برای فروش نداری.</div>';
    }
    return {
      title: '⚖️ بازار', cls: 'p-market',
      head: `${this.npcHead('rahim', cur === 'buy' ? 'بفرما بفرما! بهترین جنس‌های هفت دریا! ▲ یعنی امروز گران‌تر، ▼ یعنی ارزان‌تر.' : 'چی آوردی ناخدا؟ قیمت خوب می‌خرم! ▲ یعنی امروز بیشتر می‌خرم.')}<div class="pbar-row">${this.goldChip()}${this.cargoChip()}</div>${tabs}`,
      html: `<div class="mlist">${rows || '<div class="empty-card card">امروز جنسی نداریم!</div>'}</div>`,
      on: {
        qty: (b) => {
          const id = b.dataset.id; const real = id.startsWith('s') && !ITEMS[id] ? id.slice(1) : id; const sell = id !== real;
          const max = sell ? inv[real] : Math.max(1, Math.min(ITEMS[real]?.kind === 'ammo' ? 99 : free, Math.floor((S.gold || 0) / Math.max(1, M.buyPrice(real))), 99));
          this.qty[id] = b.dataset.d === 'max' ? max : clamp((this.qty[id] || 1) + +b.dataset.d, 1, max); this.sfx('click'); this.refresh();
        },
        buy: (b) => { const id = b.dataset.id; const r = A.buy(id, this.qty[id] || 1); if (this.result(r, 'buy', r && r.msg)) this.qty[id] = 1; this.refresh(); },
        sell: (b) => { const id = b.dataset.id; const r = A.sell(id, this.qty['s' + id] || 1); if (this.result(r, 'sell', r && r.msg)) this.qty['s' + id] = 1; this.refresh(); },
      },
    };
  }

  p_shipyard() {
    const S = this.S; const A = this.A; const ships = S.ships || {}; const curT = S.ship || 'sloop'; const curS = ships[curT] || { upgrades: {}, custom: {} };
    const { cur, html: tabs } = this.tabBar('shipyard', [['ships', '🚢 کشتی‌ها'], ['up', '⬆️ ارتقا'], ['look', '🎨 ظاهر'], ['fix', '🔧 تعمیر']]);
    const maxS = { speed: 19, hp: 640, cannons: 8, cargo: 90 };
    let body = '';
    if (cur === 'ships') {
      body = `<div class="ship-grid">${SHIP_ORDER.map((t) => {
        const d = SHIPS[t]; const own = !!ships[t]; const isCur = t === curT;
        const stat = (k, i, l) => `<div class="st"><span>${i} ${l}</span>${pbar(d[k] / maxS[k], k)}</div>`;
        return `<div class="card ship-card ${isCur ? 'sel' : ''} ${d.golden ? 'golden' : ''}"><div class="svgw">${shipSVG(t, own ? ships[t].custom : {})}</div>
          <div class="row"><b class="nm">${d.name}</b>${isCur ? '<span class="badge ok">✔ کشتی تو</span>' : own ? '<span class="badge">مال توست</span>' : ''}</div>
          <div class="ds">${d.desc}</div>
          <div class="stats">${stat('speed', '💨', 'سرعت')}${stat('hp', '❤️', 'استحکام')}${stat('cannons', '💣', 'توپ')}${stat('cargo', '📦', 'انبار')}</div>
          <div class="row foot">${isCur ? '<span class="muted">در حال استفاده</span>' : own ? `<button class="btn small blue" data-act="select" data-t="${t}">⛵ انتخاب</button>` : `<button class="btn small green" data-act="buyship" data-t="${t}" ${(S.gold || 0) >= d.price ? '' : 'disabled'}>خرید ${coin(d.price)}</button>`}</div></div>`;
      }).join('')}</div>`;
    } else if (cur === 'up') {
      const ups = curS.upgrades || {};
      body = `<p class="note">⚙️ ارتقاها برای کشتی فعلی‌ات «${SHIPS[curT].name}» است.</p><div class="list">${Object.keys(UPGRADES).map((k) => {
        const u = UPGRADES[k]; const lv = ups[k] || 0; const price = u.prices[lv];
        return `<div class="item up-item"><span class="up-ic">${u.icon}</span><div class="grow"><b>${u.name}</b><small> — ${u.desc}</small>
          <div class="pips">${[0, 1, 2].map((i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}<small>سطح ${fa(lv)} از ۳</small></div></div>
          ${lv >= 3 ? '<span class="badge ok">✔ کامل</span>' : `<button class="btn small green" data-act="upgrade" data-k="${k}" ${(S.gold || 0) >= price ? '' : 'disabled'}>⬆️ ${coin(price)}</button>`}</div>`;
      }).join('')}</div>`;
    } else if (cur === 'look') {
      const c = curS.custom || {};
      const sw = (part, arr) => arr.map((o) => {
        const bg = o.id === 'natural' ? 'repeating-linear-gradient(90deg,#8a5a2b 0 6px,#a06a36 6px 12px)' : o.stripes ? `repeating-linear-gradient(90deg,${hex(o.c)} 0 6px,${hex(o.stripes)} 6px 12px)` : hex(o.c);
        return `<button class="swatch ${c[part] === o.id || (!c[part] && o === arr[0]) ? 'on' : ''}" style="background:${bg}" data-act="custom" data-p="${part}" data-v="${o.id}" title="${o.name}" aria-label="${o.name}"></button>`;
      }).join('');
      body = `<div class="look-wrap"><div class="look-prev">${shipSVG(curT, c)}<div class="nm">${SHIPS[curT].name}</div></div>
        <div class="look-opts">
          <h4>🎨 رنگ بدنه</h4><div class="sw-row">${sw('hull', HULL_COLORS)}</div>
          <h4>⛵ رنگ بادبان</h4><div class="sw-row">${sw('sail', SAIL_COLORS)}</div>
          <h4>🏴 طرح پرچم</h4><div class="sw-row">${FLAGS.map((f) => `<button class="flag-b ${(c.flag || 'skull') === f.id ? 'on' : ''}" data-act="custom" data-p="flag" data-v="${f.id}" aria-label="${f.name}"><img src="${flagURL(f.id)}" alt=""><small>${f.name}</small></button>`).join('')}</div>
          <h4>🗿 مجسمه‌ی دماغه</h4><div class="sw-row">${FIGUREHEADS.map((f) => `<button class="fig-b ${(c.figure || 'none') === f.id ? 'on' : ''}" data-act="custom" data-p="figure" data-v="${f.id}"><span>${FIG_ICON[f.id] || '❔'}</span><small>${f.name}</small></button>`).join('')}</div>
        </div></div>`;
    } else {
      const max = (this.game.shipMaxHp && this.game.shipMaxHp()) || Math.round(SHIPS[curT].hp * (1 + 0.25 * ((curS.upgrades || {}).hull || 0)));
      const hp = curS.hp == null ? max : curS.hp; const cost = A.repairCost ? A.repairCost() : 0;
      body = `<div class="fix-wrap"><div class="fix-ship">${shipSVG(curT, curS.custom || {})}${hp < max * 0.5 ? '<span class="bandage">🩹</span>' : ''}</div>
        <div class="fix-info"><h3>❤️ استحکام کشتی</h3>${pbar(hp / max, hp / max < 0.3 ? 'red' : 'green')}<div class="kv"><span>${fa(Math.round(hp))} / ${fa(max)}</span></div>
        ${cost > 0 ? `<button class="btn green big-b" data-act="repair" ${(S.gold || 0) >= cost ? '' : 'disabled'}>🔧 تعمیر کامل ${coin(cost)}</button>` : '<p class="ok-t">✨ کشتی‌ات مثل روز اول سالم است!</p>'}</div></div>`;
    }
    return {
      title: '🔨 کارگاه کشتی‌سازی', cls: 'p-yard',
      head: `${this.npcHead('jahangir', cur === 'look' ? 'یه رنگ تازه، یه پرچم باحال... کشتی‌ات باید مثل خودت خاص باشه!' : cur === 'fix' ? 'چکش و میخ آماده‌ست! سوراخ‌ها رو می‌گیرم.' : 'سلام ناخدا! هر کشتی‌ای بخوای برات می‌سازم!')}<div class="pbar-row">${this.goldChip()}</div>${tabs}`,
      html: body,
      on: {
        select: (b) => { this.result(A.selectShip(b.dataset.t), 'unlock'); this.refresh(); },
        buyship: (b) => { const d = SHIPS[b.dataset.t]; this.confirm(`«${d.name}» را با ${faNum(d.price)} سکه می‌خری؟`, () => { if (this.result(A.buyShip(b.dataset.t), 'buy', '🎉 مبارک باشه! کشتی نو!')) this.sfx('unlock'); this.refresh(); }, { icon: '🚢', yesText: 'بخر!' }); },
        upgrade: (b) => { this.result(A.buyUpgrade(b.dataset.k), 'unlock', '⬆️ ارتقا انجام شد!'); this.refresh(); },
        custom: (b) => { const r = A.setCustom(b.dataset.p, b.dataset.v); if (r && r.ok === false) this.result(r); else this.sfx('click'); this.refresh(); },
        repair: () => { this.result(A.repair(), 'coin', '🔧 کشتی تعمیر شد!'); this.refresh(); },
      },
    };
  }

  p_tavern() {
    const S = this.S; const A = this.A;
    const { cur, html: tabs } = this.tabBar('tavern', [['hire', '🧑‍🤝‍🧑 استخدام'], ['pets', '🐾 حیوان خانگی'], ['rumors', '🗣️ شایعه‌ها']]);
    let body = '';
    if (cur === 'hire') {
      if (!this.cands) { try { this.cands = (A.tavernCandidates && A.tavernCandidates()) || []; } catch (e) { this.cands = []; } }
      body = `<p class="note">👥 خدمه‌ی فعلی: ${fa((S.crew || []).length)} نفر — هر نقش یک مهارت ویژه به کشتی می‌دهد.</p><div class="grid cand-grid">${this.cands.map((c, i) => {
        const r = CREW_ROLES[c.role] || { name: c.role, icon: '🧑', desc: '' };
        return `<div class="card cand"><div class="row"><span class="medal-p sm role-${c.role}"><b>${r.icon}</b></span><div class="grow"><b class="nm">${esc(c.name)}</b><div><span class="badge">${r.name}</span> <span class="lvl-s">${'⭐'.repeat(clamp(c.level || 1, 1, 5))}</span></div></div></div>
          <div class="ds">${r.desc}</div><div class="row foot">${coin(c.cost)}<button class="btn small green" data-act="hire" data-i="${i}" ${(S.gold || 0) >= c.cost ? '' : 'disabled'}>🤝 استخدام</button></div></div>`;
      }).join('') || '<div class="empty-card card">امروز کسی دنبال کار نیست. فردا سر بزن!</div>'}</div>`;
    } else if (cur === 'pets') {
      body = `<div class="grid pet-grid">${Object.keys(PETS).map((k) => {
        const p = PETS[k]; const mine = S.pet === k;
        const free = (S.petsOwned || []).includes(k) || (p.price <= 0 && (k !== 'monkey' || S.story?.flags?.monkeyPiece)); // owned, or the monkey king's friend
        const btn = mine ? '<span class="badge ok">✔ همراه توست</span>' : free ? `<button class="btn small green" data-act="pet" data-id="${k}">🤝 همراه کن</button>` : p.price <= 0 ? '<small class="muted">🏝️ در جزیره‌ی میمون‌ها دوستش پیدا کن!</small>' : `<button class="btn small green" data-act="pet" data-id="${k}" ${(S.gold || 0) >= p.price ? '' : 'disabled'}>🏠 بخر ${coin(p.price)}</button>`;
        return `<div class="card pet-card ${mine ? 'sel' : ''}"><div class="ic bob">${p.icon}</div><div class="nm">${p.name}</div>${btn}</div>`;
      }).join('')}</div>`;
    } else {
      if (!this.rumors) {
        const pool = [...(DIALOGS.townsfolk || []), ...TIPS.map((t) => t.replace(/^نکته:\s*/, ''))];
        this.rumors = pool.sort(() => Math.random() - 0.5).slice(0, 4);
      }
      const faces = ['👨‍🦰', '👵', '🧔‍♂️', '👩‍🦱'];
      body = `<div class="rumors">${this.rumors.map((t, i) => `<div class="rumor"><span class="rf">${faces[i % 4]}</span><div class="bubble-p">${esc(t)}</div></div>`).join('')}</div>
        <div class="center"><button class="btn small wood-btn" data-act="more">🔄 حرف‌های تازه</button></div>`;
    }
    return {
      title: '☕ کافه‌ی خاله گلی', cls: 'p-tavern',
      head: `${this.npcHead('goli', 'خوش اومدی عزیزم! بهترین ملوان‌های بندر اینجا چای می‌خورن!')}<div class="pbar-row">${this.goldChip()}</div>${tabs}`,
      html: body,
      on: {
        hire: (b) => { const r = A.hire(+b.dataset.i); if (this.result(r, 'coin', '🤝 به خدمه خوش آمد!')) this.cands = null; this.refresh(); },
        pet: (b) => { this.result(A.buyPet(b.dataset.id), 'unlock', '🐾 یک دوست تازه!'); this.refresh(); },
        more: () => { this.rumors = null; this.sfx('click'); this.refresh(); },
      },
      after: () => { if (cur !== 'hire') this.cands = null; },
    };
  }

  p_museum() {
    const S = this.S; const A = this.A; const inv = S.inv || {}; const mus = S.museum || {};
    const ids = (this.game.museumSlots && this.game.museumSlots()) || Object.keys(ITEMS).filter((k) => ITEMS[k].museum);
    const n = ids.filter((k) => mus[k]).length;
    const reward = (id) => { const r = this.game.museumReward && this.game.museumReward(id); return r ? `${r.xp ? `⭐ +${fa(r.xp)}` : ''} ${r.gold ? coin(r.gold) : ''}` : '⭐ تجربه + 🎁'; };
    const cells = ids.map((id) => {
      const it = ITEMS[id]; const done = mus[id]; const have = !done && inv[id] > 0;
      return `<div class="m-slot ${done ? 'done' : have ? 'have' : 'miss'} r${it.rarity}"><div class="ped"><span class="mic">${it.icon}</span></div>
        <div class="nm">${done || have ? it.name : '؟ ؟ ؟'}</div>
        ${done ? '<small class="ok-t">✔ در ویترین</small>' : have ? `<small class="rwd">${reward(id)}</small><button class="btn small green" data-act="donate" data-id="${id}">🎁 اهدا</button>` : `<small class="muted">${RARITY[it.rarity]}</small>`}</div>`;
    }).join('');
    return {
      title: '🏛️ موزه‌ی دریایی', cls: 'p-museum',
      head: `${this.npcHead('niloofar', 'هر گنج کمیاب داستانی دارد! آن‌ها را اینجا بگذار تا همه ببینند و افتخارش برای تو باشد.')}<div class="sum">🏛️ <b>${fa(n)}</b> از ${fa(ids.length)} ویترین ${pbar(n / ids.length, 'gold')}</div>`,
      html: `<div class="m-grid">${cells}</div>`,
      on: { donate: (b) => { const it = ITEMS[b.dataset.id]; this.confirm(`«${it.name}» را به موزه هدیه می‌دهی؟`, () => { if (this.result(A.donate(b.dataset.id), 'achievement', `🏛️ ${it.name} در ویترین گذاشته شد!`)) this.refresh(); }, { icon: it.icon, yesText: 'هدیه بده' }); } },
    };
  }

  p_daily() {
    const S = this.S; const A = this.A; const table = this.game.dailyRewards || DEFAULT_DAILY;
    let avail = false; try { avail = !!(A.dailyAvailable && A.dailyAvailable()); } catch (e) { avail = false; }
    const streak = (S.daily && S.daily.streak) || 0; const today = avail ? streak % 7 : (streak - 1 + 7) % 7;
    const cards = table.map((r, i) => {
      const claimed = avail ? i < today : i <= today && streak > 0; const isToday = i === today;
      const items = Object.entries(r.items || {}).map(([id, c]) => `<span>${(ITEMS[id] || {}).icon || '🎁'}×${fa(c)}</span>`).join('');
      return `<div class="day ${claimed ? 'claimed' : ''} ${isToday && avail ? 'today' : ''} ${i === 6 ? 'big' : ''}"><div class="dn">روز ${fa(i + 1)}</div><div class="dg">${i === 6 ? '🎁' : '💰'}</div>${coin(r.gold)}<div class="di">${items}</div>${claimed ? '<div class="stamp">✓</div>' : ''}</div>`;
    }).join('');
    return {
      title: '🎁 جایزه‌ی روزانه', cls: 'p-daily',
      html: `<p class="lead">هر روز سر بزن و جایزه بگیر! هفت روز پشت سر هم = <b>گنج بزرگ</b> 🎁</p><div class="days">${cards}</div>
        <div class="center">${avail ? '<button class="btn green big-b glow" data-act="claim">🎉 جایزه‌ی امروز را بگیر!</button>' : '<p class="muted">✅ جایزه‌ی امروز را گرفتی. فردا برگرد!</p>'}<div class="streak">🔥 ${fa(streak)} روز پشت سر هم</div></div>`,
      on: {
        claim: () => {
          const r = A.claimDaily && A.claimDaily();
          if (!r || !r.ok) { this.result(r || { ok: false }); return; }
          this.sfx('coin'); setTimeout(() => this.sfx('achievement'), 250);
          const items = Object.entries(r.items || {}).map(([id, c]) => `<span class="ri">${(ITEMS[id] || {}).icon || '🎁'} ×${fa(c)}</span>`).join('');
          this.refresh();
          this.celebrate(`<div class="cel-t">🎉 جایزه‌ی روز ${fa(((r.streak || 1) - 1) % 7 + 1)}!</div><div class="cel-g"><span class="price"><span class="coin"></span>${faNum(r.gold || 0)}+</span></div><div class="cel-i">${items}</div>`);
        },
      },
    };
  }

  p_photo() {
    const S = this.S; const A = this.A; const photos = S.photos || []; const last = this.lastShot || (photos.length ? photos[photos.length - 1].thumb : null);
    if (this.sub === 'gallery') {
      return {
        title: '🖼️ آلبوم عکس‌ها', cls: 'p-gallery', ovCls: 'over-photo',
        html: photos.length ? `<div class="gal-grid">${photos.slice().reverse().map((p, i) => `<button class="gal-item" data-act="view" data-i="${photos.length - 1 - i}"><img src="${p.thumb}" alt=""><small>${fmtDate(p.t)}</small></button>`).join('')}</div>` : '<div class="empty-card card">📷 هنوز عکسی نگرفتی!</div>',
        on: { close: () => { this.sub = null; this.refresh(); }, view: (b) => { const p = photos[+b.dataset.i]; if (p) this.celebrateImg(p.thumb); } },
      };
    }
    return {
      bare: true, cls: 'photo-ui',
      html: `<div class="frame"><i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i><i class="grid3"></i></div>
        <div class="ph-top">📸 حالت عکاسی — صفحه را بکش تا دوربین بچرخد</div>
        <div class="bar">
          <button class="ph-gal" data-act="gallery" aria-label="آلبوم">${last ? `<img src="${last}" alt="">` : '🖼️'}${photos.length ? `<b>${fa(photos.length)}</b>` : ''}</button>
          <button class="ph-shoot" data-act="shoot" aria-label="عکس بگیر"><span>📸</span></button>
          <button class="ph-exit" data-act="exitPhoto" aria-label="خروج">✖</button>
        </div>`,
      on: {
        gallery: () => { this.sfx('open'); this.sub = 'gallery'; this.refresh(); },
        shoot: async (b) => {
          if (this.shooting || !A.photoShoot) return; this.shooting = true; b.classList.add('busy');
          try {
            const url = await A.photoShoot(); this.sfx('photo');
            if (url && A.photoSavedToGallery?.()) this.toast('📸 عکس در گالری گوشی ذخیره شد (پوشه‌ی StormySea)', 'green');
            const f = document.createElement('div'); f.className = 'photo-flash'; this.layer.appendChild(f); setTimeout(() => f.remove(), 600);
            if (url) {
              this.lastShot = url; const t = document.createElement('img'); t.className = 'photo-thumb'; t.src = url; this.layer.appendChild(t);
              setTimeout(() => { t.classList.add('fly'); setTimeout(() => { t.remove(); if (this.current === 'photo' && !this.sub) this.refresh(); }, 600); }, 1300);
            }
          } finally { this.shooting = false; b.classList.remove('busy'); }
        },
      },
    };
  }
  celebrateImg(url) {
    const m = document.createElement('div'); m.className = 'm-modal viewer';
    m.innerHTML = `<img src="${url}" alt=""><button class="btn small wood-btn" data-act="modalNo">✖ بستن</button>`;
    m.addEventListener('click', (e) => this.onClick(e) || (e.target === m && this.closeModal()));
    this.closeModal(); this.layer.appendChild(m); this.modal = { el: m };
  }

  p_shipwrecked(opts) {
    const A = this.A; const lost = opts.lost || {};
    const items = Object.entries(lost).filter(([, n]) => n > 0).map(([id, n]) => `<span class="lost-i">${(ITEMS[id] || {}).icon || '📦'} ×${fa(n)}</span>`).join('');
    const port = opts.port || 'بندر مرجان';
    return {
      title: '🛟 اوه! کشتی غرق شد', cls: 'p-wreck', noClose: true,
      html: `<div class="wreck-art"><svg class="wv back" viewBox="0 0 400 40" preserveAspectRatio="none"><path d="M0,20 Q25,8 50,20 T100,20 T150,20 T200,20 T250,20 T300,20 T350,20 T400,20 V40 H0 Z"/></svg>
        <div class="float"><span class="ring">🛟</span><span class="par">🦜</span></div>
        <svg class="wv front" viewBox="0 0 400 40" preserveAspectRatio="none"><path d="M0,20 Q25,30 50,20 T100,20 T150,20 T200,20 T250,20 T300,20 T350,20 T400,20 V40 H0 Z"/></svg><span class="sun">☀️</span><span class="gull">🕊️</span></div>
        <p class="lead">نگران نباش ناخدا! ملوان‌های مهربان بندر نجاتت دادند و کشتی‌ات را به <b>${esc(port)}</b> برگرداندند.</p>
        ${items || opts.gold ? `<div class="lost"><b>📦 چیزهایی که به دریا افتاد:</b><div class="lost-row">${opts.gold ? `<span class="lost-i">${coin(opts.gold)}</span>` : ''}${items}</div></div>` : '<p class="ok-t">✨ خوشبختانه چیزی گم نشد!</p>'}
        <p class="note">💡 دفعه‌ی بعد اگر نوار سلامت قرمز شد، برو بندر و کشتی را تعمیر کن.</p>
        <div class="center"><button class="btn green big-b" data-act="cont">⛵ ادامه‌ی ماجرا</button></div>`,
      on: { cont: () => { this.sfx('click'); const cb = opts.onContinue; this.close(true); if (cb) cb(); else A.resume && A.resume(); } },
    };
  }
}
