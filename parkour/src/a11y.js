// دسترسی‌پذیری و زبان (مورد ۲۱): اندازه و جای دکمه‌های لمسی + حالت چپ‌دست، الگوهای لرزش با شدت قابل تنظیم،
// حالت کوررنگی، اندازهٔ متن و زبان انگلیسی کنار فارسی. همهٔ گزینه‌ها در زبانهٔ «کنترل و دسترسی‌پذیری» تنظیمات‌اند
// (ui.js این ماژول را با game.a11y.langRow و game.a11y.settingsRows صدا می‌زند).
// API برای ماژول‌های دیگر: game.i18n.t(text) متن فارسی را در حالت انگلیسی ترجمه می‌کند (برای متن اشتراک،
// صدای گزارشگر و …)؛ game.i18n.lang زبان فعلی است.
import { createDomI18n } from './i18n.js';
import { BOT_PERSONAS } from './chat-data.js';
import { makeBanner } from './textures.js';
import { fa } from './util.js';
import { installHaptics } from './a11y-haptics.js';
import { installTouch } from './a11y-touch.js';
import { installColor } from './a11y-color.js';
import { A11Y_CSS } from './a11y-style.js';

const TEXT_MIN = 0.85, TEXT_MAX = 1.4;
// متن‌های تزئینی بزرگ و برچسب دکمه‌های لمسی (که با اندازهٔ دکمه بزرگ می‌شوند) با اندازهٔ متن عوض نمی‌شوند
const TS_SKIP = /\.tbtn|\.joy|#countdown|\.game-title|\.load-title/;

export function install(game) {
  const s = game.save.s;
  const ui = game.ui;
  // تنظیمات قدیمی را با احتیاط بخوان
  if (typeof s.btnScale !== 'number') s.btnScale = 1;
  if (typeof s.textScale !== 'number') s.textScale = 1;
  if (!['none', 'protan', 'deutan', 'tritan'].includes(s.colorblind)) s.colorblind = 'none';
  if (s.lang !== 'en') s.lang = 'fa';

  const style = document.createElement('style');
  style.textContent = A11Y_CSS;
  document.head.appendChild(style);

  const haptics = installHaptics(game);
  const touch = installTouch(game, ui);
  const color = installColor(game);
  const i18n = createDomI18n(Object.fromEntries(BOT_PERSONAS.map((p) => [p.name, p.tag])));
  game.i18n = { t: (text) => i18n.t(text), get lang() { return i18n.lang; } };

  // ---------- اندازهٔ متن ----------
  // اندازهٔ قلم هر قاعدهٔ CSS (حتی استایل ماژول‌های دیگر) یک بار به calc(… × var(--a11y-ts)) تبدیل می‌شود
  const scaled = new WeakSet();
  const scaleRules = (rules) => {
    for (const r of rules) {
      if (r.style && r.selectorText && !TS_SKIP.test(r.selectorText)) {
        const fs = r.style.getPropertyValue('font-size');
        if (fs && !/var\(|(^|[^r])em\b|%|inherit|initial|unset/.test(fs)) r.style.setProperty('font-size', `calc(${fs} * var(--a11y-ts, 1))`, r.style.getPropertyPriority('font-size'));
      }
      if (r.cssRules && r.cssRules.length) scaleRules(r.cssRules);
    }
  };
  const scaleSheets = () => {
    for (const sh of document.styleSheets) {
      if (scaled.has(sh)) continue;
      let rules;
      try { rules = sh.cssRules; } catch (e) { continue; }
      scaled.add(sh);
      scaleRules(rules);
    }
  };
  const applyText = () => {
    const v = Math.min(TEXT_MAX, Math.max(TEXT_MIN, s.textScale || 1));
    if (v !== 1) scaleSheets();
    document.documentElement.style.setProperty('--a11y-ts', String(v));
  };
  // استایل‌هایی که بعداً اضافه می‌شوند (ماژول‌هایی که پنلشان را دیر می‌سازند)
  new MutationObserver(() => { if ((s.textScale || 1) !== 1) scaleSheets(); }).observe(document.head, { childList: true });

  // ---------- زبان ----------
  // تابلوی شروع/پایان مسیر روی بوم کشیده می‌شود؛ در حالت انگلیسی دوباره با متن انگلیسی ساخته می‌شود
  const bannerOrig = new WeakMap();
  const applyBanners = () => {
    const C = game.course, L = game.L;
    if (!C || !C.group || !L) return;
    const kinds = new Map(L.platforms.filter((p) => p.kind === 'start' || p.kind === 'finish').map((p) => [`${p.x.toFixed(2)},${p.z.toFixed(2)}`, p.kind]));
    const done = new Set();
    C.group.traverse((o) => {
      const m = o.isMesh && o.material, img = m && m.map && m.map.image;
      if (!img || img.width !== 1024 || img.height !== 256 || done.has(m) || !o.parent) return;
      const kind = kinds.get(`${o.parent.position.x.toFixed(2)},${o.parent.position.z.toFixed(2)}`);
      if (!kind) return;
      done.add(m);
      if (!bannerOrig.has(m)) bannerOrig.set(m, m.map);
      const o0 = bannerOrig.get(m);
      if (m.map !== o0) m.map.dispose();
      m.map = i18n.lang === 'en' ? makeBanner(kind === 'start' ? 'START' : 'FINISH', `Level ${L.level}`, kind === 'start' ? ['#3d7bff', '#3de1ff'] : undefined) : o0;
      m.needsUpdate = true;
    });
  };
  const setLang = (lang) => {
    s.lang = lang === 'en' ? 'en' : 'fa';
    i18n.setLang(s.lang);
    applyBanners();
    color.decorateDots();
  };
  game.on('levelLoaded', () => { if (i18n.lang === 'en') applyBanners(); });

  // ---------- ردیف‌های تنظیمات (زبانهٔ کنترل و دسترسی‌پذیری) ----------
  const el = (tag, attrs = {}, html = '') => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (html) e.innerHTML = html;
    return e;
  };
  const select = (opts, val, onChange, attrs = {}) => {
    const sel = el('select', attrs);
    for (const [v, label] of opts) { const o = el('option', { value: v }); o.textContent = label; sel.appendChild(o); }
    sel.value = val;
    sel.onchange = () => { ui.click(); onChange(sel.value); };
    return sel;
  };
  // اسلایدر با نمایش درصد؛ live = اعمال حین کشیدن (وگرنه هنگام رها کردن)
  const slider = (label, val, min, max, step, live, cb) => {
    const wrap = el('div', { class: 'a11y-ctl' });
    const out = el('span', { class: 'a11y-val' });
    const inp = el('input', { type: 'range', min, max, step, value: val, 'aria-label': label });
    const show = () => { out.textContent = `${fa(Math.round(+inp.value * 100))}٪`; inp.setAttribute('aria-valuetext', out.textContent); };
    show();
    inp.oninput = () => { show(); if (live) cb(+inp.value); };
    inp.onchange = () => cb(+inp.value);
    wrap.append(out, inp);
    return ui.row(label, '', wrap);
  };

  const langRow = () => {
    const sel = select([['fa', 'فارسی'], ['en', 'English']], s.lang, (v) => {
      setLang(v);
      game.save.save();
      ui.buildSettings();
    }, { id: 'a11yLang', translate: 'no', 'aria-label': 'Language' });
    const r = ui.row('زبان / Language', '', sel);
    r.firstChild.setAttribute('translate', 'no');
    return r;
  };

  const settingsRows = (body) => {
    body.appendChild(el('h4', { class: 'a11y-head' }, '♿ دسترسی‌پذیری'));
    // اندازه و جای دکمه‌های لمسی
    body.appendChild(slider('اندازهٔ دکمه‌های لمسی', s.btnScale, 0.7, 1.5, 0.05, true, (v) => { s.btnScale = v; game.save.save(); touch.apply(); }));
    const lay = el('button', { class: 'btn small', id: 'a11yLayoutBtn' }, '✋ جابه‌جا کردن دکمه‌ها');
    lay.onclick = () => { ui.click(); touch.open(); };
    body.appendChild(ui.row('جای دکمه‌های لمسی', touch.custom() ? 'چیدمان دلخواه برای همین جهت صفحه ذخیره شده است.' : game.isTouch ? 'چیدمان پیش‌فرض' : 'روی گوشی و تبلت به کار می‌آید.', lay));
    body.appendChild(ui.switchRow('حالت چپ‌دست (دکمه‌ها سمت چپ)', s.leftHanded, (v) => { s.leftHanded = v; game.save.save(); ui.updateTouchButtons(); }));
    // لرزش
    const hwrap = el('div', { class: 'a11y-ctl' });
    const hsel = select([['off', 'خاموش'], ['light', 'ملایم'], ['strong', 'قوی']], haptics.level(), (v) => {
      s.haptics = v !== 'off';
      if (v !== 'off') s.hapticLevel = v;
      game.save.save();
      haptics.play('test');
    }, { id: 'a11yHaptic', 'aria-label': 'شدت لرزش' });
    const htest = el('button', { class: 'btn small ghost', id: 'a11yHapticTest' }, '📳 امتحان');
    htest.onclick = () => { ui.click(); haptics.play('test'); };
    hwrap.append(hsel, htest);
    body.appendChild(ui.row('لرزش گوشی', 'هر رویداد الگوی خودش را دارد: پرش، پرش دوبل، فرود سخت، ضربه، پرچم و پایان.', hwrap));
    // کوررنگی
    const csel = select([['none', 'خاموش'], ['protan', 'قرمز‌کور (پروتانوپیا)'], ['deutan', 'سبز‌کور (دوترانوپیا)'], ['tritan', 'آبی‌کور (تریتانوپیا)']], s.colorblind, (v) => {
      s.colorblind = v;
      game.save.save();
      color.apply();
      ui.buildSettings();
    }, { id: 'a11yCb', 'aria-label': 'حالت کوررنگی' });
    body.appendChild(ui.row('حالت کوررنگی', 'رنگ لیزرها، پرچم‌ها، سکوی پرشی، مدال‌ها و رقبا عوض می‌شود و نشانهٔ شکلی می‌گیرند.', csel));
    if (s.colorblind !== 'none') body.appendChild(ui.switchRow('فیلتر اصلاح رنگ کل صفحه (کمی سنگین‌تر)', !!s.cbFilter, (v) => { s.cbFilter = v; game.save.save(); color.apply(); }));
    // اندازهٔ متن (هنگام رها کردن اعمال می‌شود تا زیر انگشت جابه‌جا نشود)
    body.appendChild(slider('اندازهٔ متن', s.textScale, TEXT_MIN, TEXT_MAX, 0.05, false, (v) => { s.textScale = v; game.save.save(); applyText(); touch.apply(); }));
  };

  game.a11y = { haptics, touch, color, i18n, setLang, langRow, settingsRows, applyText };

  applyText();
  touch.apply();
  if (s.colorblind !== 'none') color.apply();
  if (s.lang === 'en') setLang('en');
}
