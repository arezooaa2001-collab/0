// پوشش ترجمهٔ انگلیسی: همهٔ متن‌های فارسی کد را استخراج می‌کند و با موتور ترجمه (src/i18n.js) امتحان می‌کند.
// اجرا: node tests/i18n-coverage.mjs [--tsv missing.tsv] [--min 90]
// خروجی: درصد پوشش و فهرست متن‌های ترجمه‌نشده. با --tsv فایلی «فارسی<TAB>» می‌سازد؛ ستون دوم را انگلیسی
// پر کن و با «node scripts/i18n-add.mjs missing.tsv» به واژه‌نامه اضافه کن.
// جواب‌های آمادهٔ ربات‌ها و دادهٔ غیرنمایشی (SKIP_DECLS در scripts/i18n-extract.mjs) عمداً فارسی می‌مانند.
import { writeFileSync } from 'node:fs';
import { extractAll, SKIP_DECLS } from '../scripts/i18n-extract.mjs';
import { Translator, FA_LETTER } from '../src/i18n.js';
import { BOT_PERSONAS } from '../src/chat-data.js';

const names = Object.fromEntries(BOT_PERSONAS.map((p) => [p.name, p.tag]));
const tr = new Translator(undefined, undefined, names);
// چند نمونهٔ ثابت برای موتور: عدد، الگو با نام، تکه‌های « · »، ایموجی دو طرف، چند جمله پشت هم
const SELF = [
  ['شروع مرحله ۱۲', 'Start level 12'],
  ['  ۰۰:۱۲.۳۴ ', '  00:12.34 '],
  ['حالت رو به جلو', 'Forward mode'],
  ['آرشام، نیکا در حال نوشتن…', 'Arsham, Nika is typing…'],
  ['🏅 سازنده: ۰۰:۱۲.۳۴ · +۳ بینش', '🏅 Author: 00:12.34 · +3 insight'],
  ['🎙️ سه، دو، یک... بریم!', '🎙️ Three, two, one... go!'],
  ['سرعتت توی بخش شروع افت کرد. وسط پرش هم دکمهٔ جلو رو ول نکن. اول نگاه کن، بعد بپر. {section} عجله لازم نداره.'.replace('{section}', 'دومین بخش لیزرها'),
    'Your speed dropped in the Start section. Don\'t let go of forward in mid-jump. Look first, then jump. the second lasers section doesn\'t need rushing.'],
];
const selfBad = SELF.filter(([fa, en]) => tr.translate(fa) !== en).map(([fa, en]) => `${fa} → ${tr.translate(fa)} (want ${en})`);
if (selfBad.length) console.log('engine self-check FAILED:\n  ' + selfBad.join('\n  '));
const list = extractAll();
const missing = [];
for (const e of list) {
  // جای‌نگه‌دارها با یک عدد نمونه پر می‌شوند (الگوهای متنی هم عدد را می‌پذیرند)
  const sample = e.text.replace(/\{\w*#?\}/g, '۷');
  const out = tr.translate(sample);
  if (FA_LETTER.test(out)) missing.push(e);
}
const pct = ((1 - missing.length / list.length) * 100).toFixed(1);
const byFile = {};
for (const e of missing) for (const f of e.files) { const k = f.split(':')[0]; byFile[k] = (byFile[k] || 0) + 1; }
console.log(`i18n coverage: ${list.length - missing.length}/${list.length} UI strings translated (${pct}%)`);
console.log(`kept in Persian on purpose: ${SKIP_DECLS.join(', ')}`);
if (missing.length) {
  console.log('untranslated by file:', Object.entries(byFile).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '));
  for (const e of missing.slice(0, 400)) console.log(`  ${e.files[0]}\t${e.text}`);
}
const ti = process.argv.indexOf('--tsv');
if (ti > 0) writeFileSync(process.argv[ti + 1], missing.map((e) => `${e.text}\t`).join('\n') + '\n');
const mi = process.argv.indexOf('--min');
const min = mi > 0 ? +process.argv[mi + 1] : 0;
process.exit(+pct < min || selfBad.length ? 1 : 0);
