// استخراج رشته‌های فارسی از کد (src/*.js و src/template.html) برای لایهٔ ترجمهٔ انگلیسی
// اجرا: node scripts/i18n-extract.mjs [--out strings.json]
// خروجی: فهرست تکه‌متن‌هایی که در صفحه دیده می‌شوند؛ «{}» جای هر ${…} متنی و «{#}» جای ${…} عددی است
// و برچسب‌های HTML تکه‌ها را از هم جدا می‌کنند (درست مثل گره‌های متنی DOM).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');
export const HAS_FA = /[ء-يٱ-ۓ]/; // حروف فارسی/عربی (نه رقم)

// فایل‌هایی که متن نمایشی ندارند یا متنشان عمداً فارسی می‌ماند
// (جواب‌های آمادهٔ ربات‌ها، فهرست واژه‌های تحلیل متن، پالایش واژه‌های زشت)
export const SKIP_FILES = new Set(['i18n-en.js', 'i18n.js', 'a11y.js']);
// برچسب‌های بلوک داده که متنشان فارسی می‌ماند: «// i18n-skip-start» تا «// i18n-skip-end»
// و شناسه‌هایی که آرایه/شیء دادهٔ غیرنمایشی دارند (از روی نام متغیر شناخته می‌شوند)
export const SKIP_DECLS = ['REPLIES', 'SPECIFIC_REPLIES', 'EVENT_LINES', 'KEYWORDS', 'FALLBACK_REPLIES', 'LEVEL_FROM_TEXT', 'PROFANITY', 'PF_EQ', 'RIVAL_LINES'];
// رشته‌هایی که فقط در کد مقایسه می‌شوند و هیچ‌وقت نمایش داده نمی‌شوند
export const SKIP_TEXT = new Set(['لیزرهای {section}']);
// عبارت‌هایی که داخل ${…} عدد می‌سازند: جایشان «{#}» می‌نشیند (در ترجمه همان عدد با رقم لاتین)
const NUMERIC_EXPR = /^\s*(?:fa|faNum|formatTime)\(|^\s*[\d.]+\s*$|^\s*Math\.\w+\(/;

// ---------- توکن‌ساز سادهٔ جاوااسکریپت ----------
const REGEX_PREV = new Set(['', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^']);
const REGEX_WORDS = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'instanceof', 'yield', 'await']);

function unescapeJs(s) {
  return s.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/gs, (m, e) => {
    if (e[0] === 'u') return String.fromCodePoint(parseInt(e.replace(/[u{}]/g, ''), 16));
    if (e[0] === 'x') return String.fromCharCode(parseInt(e.slice(1), 16));
    return { n: '\n', t: '\t', r: '', '\n': '' }[e] ?? e;
  });
}

// همهٔ رشته‌های یک فایل JS: [{ text, line, decl }]
export function scanJs(src) {
  const out = [];
  let i = 0, prev = '';
  const declStack = []; // نام نزدیک‌ترین «const X =» برای حذف داده‌های غیرنمایشی
  let curDecl = '';
  const lineAt = (p) => src.slice(0, p).split('\n').length;
  const readQuoted = (q) => {
    const start = i;
    i++;
    let s = '';
    while (i < src.length && src[i] !== q) {
      if (src[i] === '\\') { s += src.slice(i, i + 2); i += 2; continue; }
      if (src[i] === '\n') break;
      s += src[i++];
    }
    i++;
    out.push({ text: unescapeJs(s), line: lineAt(start), decl: curDecl });
  };
  const readTemplate = () => {
    const start = i;
    i++;
    let s = '';
    while (i < src.length && src[i] !== '`') {
      if (src[i] === '\\') { s += src.slice(i, i + 2); i += 2; continue; }
      if (src[i] === '$' && src[i + 1] === '{') {
        i += 2;
        const e0 = i;
        scan('}');
        s += NUMERIC_EXPR.test(src.slice(e0, i)) ? '{#}' : '{}';
        i++;
        continue;
      }
      s += src[i++];
    }
    i++;
    out.push({ text: unescapeJs(s), line: lineAt(start), decl: curDecl });
  };
  const readRegex = () => {
    i++;
    let cls = false;
    while (i < src.length) {
      const c = src[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '\n') break;
      if (cls) { if (c === ']') cls = false; } else if (c === '[') cls = true;
      else if (c === '/') break;
      i++;
    }
    i++;
    while (/[a-z]/i.test(src[i] || '')) i++;
  };
  function scan(end) {
    let depth = 0;
    while (i < src.length) {
      const c = src[i], n = src[i + 1];
      if (end && depth === 0 && c === end) return;
      if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '/' && n === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue; }
      if (c === '\'' || c === '"') { readQuoted(c); prev = 'str'; continue; }
      if (c === '`') { readTemplate(); prev = 'str'; continue; }
      if (c === '/' && (REGEX_PREV.has(prev) || REGEX_WORDS.has(prev))) { readRegex(); prev = 're'; continue; }
      if (/[A-Za-z_$0-9]/.test(c)) {
        let w = '';
        while (i < src.length && /[A-Za-z_$0-9]/.test(src[i])) w += src[i++];
        // «const NAME =» در سطح بالا
        if ((prev === 'const' || prev === 'let' || prev === 'var') && depth === 0 && !end) { declStack.push(w); curDecl = w; }
        prev = w;
        continue;
      }
      if (c === '{' || c === '(' || c === '[') depth++;
      else if (c === '}' || c === ')' || c === ']') depth--;
      if (!/\s/.test(c)) prev = c;
      // پایان دستور سطح بالا
      if (!end && depth === 0 && c === ';') curDecl = '';
      i++;
    }
  }
  scan(null);
  return out;
}

// متن نمایشی: حداقل یک واژهٔ فارسی؛ کد شیدر، الگوی regex و پرامپت‌های انگلیسیِ هوش مصنوعی (با چند واژهٔ
// فارسیِ نمونه) کنار گذاشته می‌شوند
const FA_WORD = /[\u0621-\u063A\u0641-\u064A\u0671-\u06D3]{2}/;
export function isUiText(t) {
  if (!FA_WORD.test(t) || /gl_FragColor|void main|uniform |varying /.test(t)) return false;
  const fa = (t.match(/[\u0621-\u064A\u0671-\u06D3]/g) || []).length, lat = (t.match(/[A-Za-z]/g) || []).length;
  return fa >= lat * 0.6;
}
const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': '\'', '&nbsp;': ' ', '&#8203;': '' };
// یک رشتهٔ خام (شاید با HTML) → تکه‌های متنی که هر کدام یک گرهٔ متنی می‌شوند
export function fragments(text) {
  const res = [];
  const noTags = text.replace(/<[^<>]*>/g, '\u0001');
  for (let part of noTags.split('\u0001')) {
    part = part.replace(/&[#a-z0-9]+;/gi, (e) => ENT[e] ?? e).replace(/\s+/g, ' ').trim();
    if (part && isUiText(part)) res.push(part);
  }
  // مقدار ویژگی‌های نمایشی داخل HTML
  for (const m of text.matchAll(/\b(?:placeholder|aria-label|title)="([^"]*)"/g)) {
    const v = m[1].replace(/\s+/g, ' ').trim();
    if (isUiText(v)) res.push(v);
  }
  return res;
}

// template.html: متن بین برچسب‌ها و ویژگی‌های نمایشی
export function scanHtml(src) {
  return fragments(src).map((text) => ({ text, line: 0, decl: '' }));
}

export function extractAll() {
  const map = new Map(); // متن → { files:Set }
  const add = (text, where) => {
    let e = map.get(text);
    if (!e) map.set(text, (e = { files: new Set() }));
    e.files.add(where);
  };
  const files = readdirSync(SRC).filter((f) => f.endsWith('.js') && !SKIP_FILES.has(f)).sort();
  for (const f of files) {
    const src = readFileSync(join(SRC, f), 'utf8');
    // بلوک‌های علامت‌دار حذف می‌شوند
    const clean = src.replace(/\/\/ i18n-skip-start[\s\S]*?\/\/ i18n-skip-end/g, '');
    for (const s of scanJs(clean)) {
      if (!HAS_FA.test(s.text) || SKIP_DECLS.includes(s.decl)) continue;
      for (const fr of fragments(s.text)) if (!SKIP_TEXT.has(fr)) add(fr, `${f}:${s.line}`);
    }
  }
  for (const s of scanHtml(readFileSync(join(SRC, 'template.html'), 'utf8'))) add(s.text, 'template.html');
  return [...map.entries()].map(([text, e]) => ({ text, files: [...e.files] }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const list = extractAll();
  const oi = process.argv.indexOf('--out');
  const json = JSON.stringify(list, null, 1);
  if (oi > 0) writeFileSync(process.argv[oi + 1], json);
  else process.stdout.write(json + '\n');
  console.error(`${list.length} strings`);
}
