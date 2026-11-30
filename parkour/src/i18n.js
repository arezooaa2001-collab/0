// لایهٔ ترجمهٔ زمان اجرا: متن‌های فارسیِ نوشته‌شده در کد را در حالت انگلیسی، در خودِ DOM ترجمه می‌کند.
// - واژه‌نامه (src/i18n-en.js) کلیدِ درهم‌سازی‌شدهٔ متن فارسی را نگه می‌دارد (نه خود متن) تا حجم بسته کم بماند؛
//   عددها در کلید به «#» تبدیل می‌شوند و در ترجمه جای {} یا {1}، {2} می‌نشینند.
// - الگوهای متنی (EN_PATTERNS) برای رشته‌هایی است که وسطشان نام یا متن دیگری می‌آید: «حالت {}» ← «{} mode».
// - در حالت انگلیسی یک MutationObserver فقط گره‌های تازه/تغییرکرده را ترجمه می‌کند؛ متن اصلی در WeakMap
//   می‌ماند تا برگشت به فارسی بدون بارگذاری دوباره ممکن باشد.
// موتور ترجمه به DOM وابسته نیست و در Node هم اجرا می‌شود (tests/i18n-coverage.mjs).
import { EN, EN_PATTERNS } from './i18n-en.js';

export const FA_LETTER = /[ء-يٱ-ۓ]/;
const DIGIT = '[0-9۰-۹٠-٩]';
const DIGIT_RUN = new RegExp(`${DIGIT}+(?:[.,:/٬٫]${DIGIT}+)*`, 'g');
// علامت‌های فارسی که در خروجی انگلیسی به معادل لاتین تبدیل می‌شوند
const LATIN = { '٬': ',', '٫': '.', '،': ',', '؛': ';', '؟': '?', '٪': '%', '«': '“', '»': '”' };
const LATIN_RE = /[۰-۹٠-٩٬٫،؛؟٪«»]/g;
const HAS_LATIN_CH = new RegExp(LATIN_RE.source); // بدون g تا test حالت نگه ندارد
const toLatinCh = (c) => {
  const k = c.charCodeAt(0);
  if (k >= 0x06f0 && k <= 0x06f9) return String(k - 0x06f0);
  if (k >= 0x0660 && k <= 0x0669) return String(k - 0x0660);
  return LATIN[c];
};
export const toLatin = (s) => s.replace(LATIN_RE, toLatinCh);

// درهم‌سازی ۵۳ بیتی (cyrb53) → base36؛ کلید واژه‌نامه
export function i18nKey(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
// شکل نرمال متن برای کلید: فاصله‌ها یکی، عددها «#»
export const normalize = (s) => s.replace(/\s+/g, ' ').trim();
export const skeleton = (s) => normalize(s).replace(DIGIT_RUN, '#');

// پیشوند/پسوند غیرحرفی (ایموجی، علامت، پرانتز) جدا می‌شود تا هستهٔ متن ترجمه شود
const CORE = /^([^\p{L}\d۰-۹]*)([\s\S]*?)([^\p{L}\d۰-۹]*)$/u;
// جای‌نگه‌دارهای نام: متنشان (اسم دلخواه بازیکن) بدون ترجمه هم پذیرفته می‌شود
const NAME_PH = new Set(['name', 'player', 'me', 'other']);
// جداکننده‌های فهرست‌ها و خلاصه‌ها؛ اگر کل متن پیدا نشد، تکه‌ها جدا ترجمه می‌شوند
const SPLITS = [[' · ', ' · '], ['، ', ', '], [' — ', ' — '], [' | ', ' | '], [' + ', ' + ']];

function compilePattern([fa, en]) {
  const names = [];
  let lit = '';
  const src = fa.split(/(\{[\w#]*\})/).map((part) => {
    const m = part.match(/^\{([\w#]*)\}$/);
    if (!m) { if (part.length > lit.length) lit = part; return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
    const num = m[1] === '#' || m[1] === 'n' || m[1] === 'sec';
    names.push({ name: m[1], num });
    return num ? `(${DIGIT}+(?:[.,:/٬٫]${DIGIT}+)*)` : '(.*?)'; // متن می‌تواند خالی باشد (بخش اختیاری آخر رشته)
  }).join('');
  return { re: new RegExp(`^${src}$`), names, en, lit };
}

export class Translator {
  constructor(dict = EN, patterns = EN_PATTERNS, extra = {}) {
    this.dict = dict;
    this.extra = extra; // متن کامل → ترجمه (مثلاً نام رقبا)
    this.patterns = patterns.map(compilePattern).sort((a, b) => b.lit.length - a.lit.length);
    this.cache = new Map();
    this.missing = new Set(); // متن‌های ترجمه‌نشده (برای آزمون و گزارش)
  }
  // ترجمهٔ یک رشتهٔ کامل؛ فاصله‌های دو طرف حفظ می‌شود. بدون حرف فارسی فقط رقم‌ها لاتین می‌شوند.
  translate(raw) {
    if (!FA_LETTER.test(raw)) return HAS_LATIN_CH.test(raw) ? toLatin(raw) : raw;
    let out = this.cache.get(raw);
    if (out !== undefined) return out;
    const lead = raw.match(/^\s*/)[0], trail = raw.slice(lead.length).match(/\s*$/)[0];
    const t = this.lookup(normalize(raw), 0);
    if (t == null) {
      if (this.missing.size < 2000) this.missing.add(normalize(raw));
      out = raw;
    } else out = lead + t + trail;
    if (this.cache.size > 4000) this.cache.clear();
    this.cache.set(raw, out);
    return out;
  }
  // متن نرمال → ترجمه یا null
  lookup(s, depth) {
    if (!FA_LETTER.test(s)) return toLatin(s);
    const hit = this.whole(s) ?? this.pattern(s, depth);
    if (hit != null) return hit;
    // بدون ایموجی/علامت اول، آخر یا هر دو (مثلاً «🎙️ …!» یا «… ✔»)
    const m = s.match(CORE);
    if (m && (m[1] || m[3]) && m[2]) {
      for (const [pre, core, post] of [[m[1], m[2] + m[3], ''], ['', m[1] + m[2], m[3]], [m[1], m[2], m[3]]]) {
        if (!pre && !post) continue;
        const c = this.whole(core) ?? this.pattern(core, depth);
        if (c != null) return toLatin(pre) + c + toLatin(post);
      }
    }
    if (depth >= 3) return null;
    for (const [sep, enSep] of SPLITS) {
      if (!s.includes(sep)) continue;
      const parts = s.split(sep).map((x) => this.lookup(x, depth + 1));
      if (parts.every((x) => x != null)) return parts.join(enSep);
    }
    // چند جملهٔ پشت هم (مثل چند نکتهٔ مربی): کوتاه‌ترین تقسیم به جمله‌های شناخته‌شده
    const sent = s.split(/(?<=[.!?؟…])\s+/);
    if (sent.length > 1 && sent.length < 12) {
      const best = [''];
      for (let i = 1; i <= sent.length; i++) {
        for (let k = 0; k < i && best[i] == null; k++) {
          if (best[k] == null) continue;
          const t = this.lookup(sent.slice(k, i).join(' '), depth + 1);
          if (t != null) best[i] = best[k] ? `${best[k]} ${t}` : t;
        }
      }
      if (best[sent.length] != null) return best[sent.length];
    }
    return null;
  }
  whole(s) {
    if (this.extra[s] !== undefined) return this.extra[s];
    const nums = [];
    const sk = s.replace(DIGIT_RUN, (d) => { nums.push(d); return '#'; });
    const v = this.dict[i18nKey(sk)];
    return v === undefined ? null : fill(v, nums.map(toLatin));
  }
  pattern(s, depth) {
    if (depth > 5) return null;
    for (const P of this.patterns) {
      if (P.lit && !s.includes(P.lit)) continue;
      const m = s.match(P.re);
      if (!m) continue;
      const vals = [];
      let ok = true;
      for (let i = 0; i < P.names.length; i++) {
        const v = m[i + 1];
        if (P.names[i].num) { vals.push(toLatin(v)); continue; }
        const t = this.lookup(v, depth + 1);
        // فقط نام‌ها ({name}، {player}، …) بدون ترجمه هم پذیرفته می‌شوند (اسم دلخواه بازیکن)
        if (t == null && !NAME_PH.has(P.names[i].name)) { ok = false; break; }
        vals.push(t == null ? v : t);
      }
      if (!ok) continue;
      return fillNamed(P.en, vals, P.names);
    }
    return null;
  }
}

// «{}» به ترتیب، «{2}» با شماره
function fill(v, nums) {
  let k = 0;
  return v.replace(/\{(\d*)\}/g, (_, i) => (i ? nums[+i - 1] : nums[k++]) ?? '');
}
function fillNamed(v, vals, names) {
  let k = 0;
  return v.replace(/\{(\w*|#)\}/g, (_, n) => {
    if (n === '' || n === '#') return vals[k++] ?? '';
    if (/^\d+$/.test(n)) return vals[+n - 1] ?? '';
    const i = names.findIndex((x) => x.name === n);
    return i >= 0 ? vals[i] : `{${n}}`;
  });
}

// ---------- لایهٔ DOM ----------
const ATTRS = ['placeholder', 'aria-label', 'title'];
// متن این عنصرها ترجمه نمی‌شود (ویژگی‌های textarea چرا)؛ translate="no" هم مثل استاندارد HTML رعایت می‌شود
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CANVAS', 'svg']);

// زبان رابط را در DOM عوض می‌کند؛ برگرداندن به فارسی متن‌های اصلی را بازمی‌گرداند
export function createDomI18n(extra) {
  const tr = new Translator(EN, EN_PATTERNS, extra);
  const textOrig = new WeakMap(); // گرهٔ متنی → { o: فارسی، t: انگلیسی }
  const attrOrig = new WeakMap(); // عنصر → { name: { o, t } }
  let obs = null, lang = 'fa';
  const titleFa = document.title;

  const skip = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      if (SKIP_TAGS.has(e.tagName) || e.getAttribute('translate') === 'no') return true;
    }
    return false;
  };
  const doText = (n) => {
    const cur = n.data;
    const rec = textOrig.get(n);
    if (rec && rec.t === cur) return;
    const t = tr.translate(cur);
    if (t !== cur) { textOrig.set(n, { o: cur, t }); n.data = t; }
  };
  const doAttr = (el, name) => {
    const cur = el.getAttribute(name);
    if (cur == null) return;
    let recs = attrOrig.get(el);
    const rec = recs && recs[name];
    if (rec && rec.t === cur) return;
    const t = tr.translate(cur);
    if (t === cur) return;
    if (!recs) attrOrig.set(el, (recs = {}));
    recs[name] = { o: cur, t };
    el.setAttribute(name, t);
  };
  const walk = (root, fn) => {
    if (root.nodeType === 3) { if (!skip(root.parentElement)) fn.text(root); return; }
    if (root.nodeType !== 1 || skip(root)) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        if (n.nodeType !== 1 || !(SKIP_TAGS.has(n.tagName) || n.getAttribute('translate') === 'no')) return NodeFilter.FILTER_ACCEPT;
        if (n.tagName === 'TEXTAREA') for (const a of ATTRS) if (n.hasAttribute(a)) fn.attr(n, a);
        return NodeFilter.FILTER_REJECT;
      },
    });
    for (let n = root; n; n = w.nextNode()) {
      if (n.nodeType === 3) fn.text(n);
      else for (const a of ATTRS) if (n.hasAttribute(a)) fn.attr(n, a);
    }
  };
  const forward = { text: doText, attr: doAttr };
  const back = {
    text: (n) => { const r = textOrig.get(n); if (r) { if (r.t === n.data) n.data = r.o; textOrig.delete(n); } },
    attr: (el, a) => { const rs = attrOrig.get(el), r = rs && rs[a]; if (r) { if (el.getAttribute(a) === r.t) el.setAttribute(a, r.o); delete rs[a]; } },
  };
  const onMut = (list) => {
    for (const m of list) {
      if (m.type === 'childList') for (const n of m.addedNodes) walk(n, forward);
      else if (m.type === 'characterData') { if (!skip(m.target.parentElement)) doText(m.target); }
      else if (!skip(m.target)) doAttr(m.target, m.attributeName);
    }
  };
  const setLang = (l) => {
    lang = l === 'en' ? 'en' : 'fa';
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === 'en' ? 'ltr' : 'rtl';
    html.classList.toggle('i18n-en', lang === 'en');
    if (lang === 'en') {
      document.title = tr.translate(titleFa);
      walk(document.body, forward);
      if (!obs) {
        obs = new MutationObserver(onMut);
        obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
      }
    } else {
      if (obs) { onMut(obs.takeRecords()); obs.disconnect(); obs = null; }
      document.title = titleFa;
      walk(document.body, back);
    }
  };
  return { setLang, translator: tr, t: (s) => (lang === 'en' ? tr.translate(s) : s), get lang() { return lang; } };
}
