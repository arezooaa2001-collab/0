// افزودن ترجمه به واژه‌نامهٔ انگلیسی (src/i18n-en.js)
// اجرا: node scripts/i18n-add.mjs translations.tsv
// هر خط فایل ورودی: «متن فارسی<TAB>English». جای‌نگه‌دارها مثل خروجی i18n-extract:
//   {#} یا {n} یا {sec} = عدد؛ {} یا {name} = متن دیگری (نام، حالت، …)
// رشتهٔ بدون جای‌نگه‌دارِ متنی با کلید درهم‌سازی‌شده در EN می‌رود (متن فارسی فقط در توضیح می‌ماند؛
// توضیح‌ها در ساخت حذف می‌شوند) و بقیه به شکل الگو در EN_PATTERNS. در انگلیسی، عددها با {} به همان ترتیب
// یا {1}، {2} می‌آیند؛ در الگوها {} به ترتیب همهٔ جای‌نگه‌دارها، {1}… با شماره و {name} با نام.
// ورودی تکراری جای ترجمهٔ قبلی را می‌گیرد.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { i18nKey, skeleton } from '../src/i18n.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DICT_FILE = join(ROOT, 'src/i18n-en.js');
const NUM_PH = /\{(?:#|n|sec)\}/g;
const TEXT_PH = /\{(?!#\}|n\}|sec\})\w*\}/;

export function readDict(file = DICT_FILE) {
  const en = new Map(), pats = new Map();
  let src = '';
  try { src = readFileSync(file, 'utf8'); } catch (e) { return { en, pats }; }
  for (const line of src.split('\n')) {
    let m = line.match(/^\s*"([0-9a-z]+)": ("(?:[^"\\]|\\.)*"), \/\/ (.*)$/);
    if (m) { en.set(m[1], { v: JSON.parse(m[2]), fa: m[3] }); continue; }
    m = line.match(/^\s*(\[".*"\]),\s*$/);
    if (m) { const [fa, v] = JSON.parse(m[1]); pats.set(fa, v); }
  }
  return { en, pats };
}

// عددهای انگلیسیِ نام‌دار ({n}) به شمارهٔ جایشان در متن فارسی
function numberSlots(fa, en) {
  const slots = [];
  fa.replace(/\{(#|n|sec)\}|[0-9۰-۹]+(?:[.,:/٬٫][0-9۰-۹]+)*/g, (m, n) => { slots.push(n || '#'); return m; });
  return en.replace(/\{(n|sec)\}/g, (m, n) => { const i = slots.indexOf(n); return i >= 0 ? `{${i + 1}}` : m; });
}

export function addEntry(dict, fa, en) {
  fa = fa.replace(/\s+/g, ' ').trim();
  if (TEXT_PH.test(fa)) { dict.pats.set(fa, en); return 'pattern'; }
  const key = i18nKey(skeleton(fa.replace(NUM_PH, '0')));
  dict.en.set(key, { v: numberSlots(fa, en), fa });
  return 'key';
}

export function writeDict(dict, file = DICT_FILE) {
  const q = (s) => JSON.stringify(s);
  const lines = [
    '// واژه‌نامهٔ انگلیسی برای لایهٔ ترجمه (src/i18n.js) — با scripts/i18n-add.mjs ساخته و به‌روز می‌شود.',
    '// EN: کلید = i18nKey(skeleton(متن فارسی))؛ متن فارسی در توضیح همان خط است (توضیح‌ها در ساخت حذف می‌شوند).',
    '// در ترجمه، {} = عدد بعدی متن اصلی و {1}، {2} = عدد با شماره.',
    '/* eslint-disable */',
    'export const EN = {',
    ...[...dict.en.entries()].map(([k, e]) => `  ${q(k)}: ${q(e.v)}, // ${e.fa.replace(/\n/g, ' ')}`),
    '};',
    '// الگوهای دارای متن متغیر: {} یا {name} = هر متن (خودش هم ترجمه می‌شود)، {#} یا {n} = عدد',
    'export const EN_PATTERNS = [',
    ...[...dict.pats.entries()].map(([fa, en]) => `  ${q([fa, en])},`),
    '];',
    '',
  ];
  writeFileSync(file, lines.join('\n'));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = process.argv[2];
  if (!file) { console.error('usage: node scripts/i18n-add.mjs translations.tsv'); process.exit(1); }
  const dict = readDict();
  let n = 0;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const tab = line.indexOf('\t');
    if (tab < 0) continue;
    const fa = line.slice(0, tab), en = line.slice(tab + 1).trim();
    if (!fa.trim() || !en) continue;
    addEntry(dict, fa, en);
    n++;
  }
  writeDict(dict);
  console.log(`${n} entries merged → ${dict.en.size} keys, ${dict.pats.size} patterns`);
}
