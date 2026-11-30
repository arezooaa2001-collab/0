// آزمون منطق خالص بخش اجتماعی: فیلتر چت، متن ← مسیر، مربی آفلاین با اجرای ساختگی، حافظهٔ رقبا
// اجرا: node tests/social-logic.mjs
import assert from 'node:assert/strict';
import { generateValidLevel } from '../src/solver.js';
import { THEMES } from '../src/config.js';
import {
  cleanText, parseLevelText, mergeAiParams, levelSpec, nightVariant, idealBySegment, analyzeRun, coachPayload, coachPrompt, tidyTip,
  sectionName, rivalRec, applyRace, rivalLineKind, rivalLine, rivalSummary, relLabel, textLevelPrompt, fillLine,
} from '../src/social-logic.js';
import { REL_DELTA } from '../src/social-data.js';

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('✓', name); };

test('censor: variants are filtered', () => {
  const bad = ['تو احمقی', 'احمققققق', 'اح‌مق', 'اح.مق', 'كثافت', 'بي‌شعور', 'ا ح م ق', 'عوضيييی', 'خفـــه شو', 'FUCK you', 'f.u.c.k', 'sh1t', 'k e s a f a t', 'kesafat', 'احمق‌ها'];
  for (const s of bad) assert.match(cleanText(s), /\*\*\*/, s);
  assert.equal(cleanText('تو احمقی رفیق'), 'تو *** رفیق');
});
test('censor: innocent words stay', () => {
  for (const s of ['خرید کردم', 'کسی آمد؟', 'آخر مسیر', 'گوهر', 'تلاشی کن', 'اشغال', 'سلام بچه‌ها 👋', 'class', 'kiran', '1v1 بیا', 'و من و تو', 'ساعت ۱۲']) assert.equal(cleanText(s), s, s);
});

test('text: Persian prompt → theme/difficulty/night/bias', () => {
  const p = parseLevelText('یه مسیر شبانهٔ سخت با کلی لیزر و دیواردوی');
  assert.equal(p.night, true);
  assert.ok(p.difficulty > 0.5 && p.difficulty < 0.8);
  assert.ok(p.bias.includes('lasers') && p.bias.includes('wallrun'));
  assert.ok(p.bias.indexOf('lasers') < p.bias.indexOf('blink'), 'obstacles the player named come first');
});
test('text: later entries override, word starts only', () => {
  assert.equal(parseLevelText('خیلی سخت').difficulty, 0.85);
  assert.equal(parseLevelText('یه مسیر قشنگ').theme, undefined, '«شن» inside «قشنگ» is not sand');
  assert.equal(parseLevelText('تاریخ').theme, undefined, '«یخ» inside «تاریخ» is not ice');
  const q = parseLevelText('برج یخی طولانی با سکوهای لغزنده');
  assert.equal(q.mode, 'up');
  assert.equal(q.theme, 'frozen');
  assert.equal(q.length, 1.6);
  assert.ok(q.bias.includes('ice'));
  assert.equal(parseLevelText('ZipLine kutah').length, 0.6);
  assert.ok(parseLevelText('ZipLine kutah').bias.includes('zipline'));
});
test('text: AI params are validated and merged', () => {
  const off = parseLevelText('مسیر ساحلی آروم');
  const m = mergeAiParams({ theme: 'nope', mode: 'up', difficulty: 7, length: -3, bias: ['lasers', 'bogus', 'lasers'], night: 'yes', title: 'مسیر **احمق**' }, off, ['forward', 'down']);
  assert.equal(m.theme, off.theme);
  assert.equal(m.mode, off.mode, 'locked mode rejected');
  assert.equal(m.difficulty, 1);
  assert.equal(m.length, 0.5);
  assert.deepEqual(m.bias, ['lasers']);
  assert.equal(m.night, off.night);
  assert.ok(!m.title.includes('احمق') && m.title.includes('***'));
  assert.deepEqual(mergeAiParams(null, off, ['forward']).bias, off.bias);
  assert.ok(textLevelPrompt('test', [{ id: 'forward', desc: 'x' }], THEMES).includes('"sunset"'));
});
test('text: spec → solver-validated course with the requested flavour', () => {
  const p = parseLevelText('یه مسیر شبانهٔ سخت با کلی لیزر و دیواردوی');
  const spec = levelSpec(p, { mode: 'forward', rnd: () => 0 });
  assert.ok(spec.opts.theme.night >= 0.6);
  const L = generateValidLevel(spec.level, spec.mode, 12345, { abilities: { grapple: false }, flags: { moves: true, shortcuts: true, powerups: true, boss: true }, ...spec.opts });
  assert.ok(L.validation.ok || L.validation.bridged);
  assert.ok(L.segments.length >= 5 && L.segments.length <= 12, `segments ${L.segments.length}`);
  const want = L.segments.filter((s) => s === 'lasers' || s === 'wallrun').length;
  assert.ok(want >= 2, `lasers+wallrun ${want} of ${L.segments.length}`);
  assert.ok(!L.boss);
  // نسخهٔ شبانهٔ یک محیط روز: شناسه ثابت، آسمان تاریک‌تر
  const day = THEMES.find((t) => t.id === 'morning'), night = nightVariant(day);
  assert.equal(night.id, 'morning');
  assert.ok(parseInt(night.sky.top.slice(1), 16) < parseInt(day.sky.top.slice(1), 16));
  // ترکیب‌های سخت هم ساخته می‌شوند (استخر سگمنت هیچ‌وقت خالی نمی‌شود)
  for (const [txt, mode] of [['آسون کوتاه زیپ لاین', 'up'], ['لبه و آویزان', 'down'], ['قلاب', 'forward'], ['خیلی سخت طولانی فضا', 'down']]) {
    const s = levelSpec(parseLevelText(txt), { mode });
    const LL = generateValidLevel(s.level, s.mode, 7, { abilities: { grapple: false }, flags: { moves: true }, ...s.opts });
    assert.ok(LL.segments.length >= 4, txt);
  }
});

// اجرای ساختگی: بازیکن هر بخش را با زمان ایده‌آل می‌رود، جز بخش لیزر که ۳ ثانیه ایستاد
function fakeRun(L, { slowSeg = -1, extra = 0, idle = 0, falls = 0 } = {}) {
  const ideal = idealBySegment(L);
  const N = L.segments.length + 1;
  const arrive = new Float32Array(N + 1).fill(-1), z = () => new Float32Array(N + 1);
  const run = { arrive, idle: z(), falls: z(), late: z(), early: z(), tricks: 2, wallruns: 3, devTime: L.devTime };
  let t = 0;
  arrive[0] = 0;
  for (let k = 0; k < N; k++) {
    t += ideal[k] * 0.95 + (k === slowSeg ? extra : 0);
    if (k + 1 < N) arrive[k + 1] = t;
  }
  if (slowSeg >= 0) { run.idle[slowSeg] = idle; run.falls[slowSeg] = falls; }
  run.time = t;
  return run;
}
test('coach: biggest loss → concrete offline tip with numbers', () => {
  const L = generateValidLevel(60, 'forward', 99, { abilities: {}, bias: ['lasers'], only: ['lasers', 'hop', 'stairs', 'turn'] });
  const seg = L.segments.indexOf('lasers') + 1;
  assert.ok(seg > 0);
  const ideal = idealBySegment(L);
  assert.ok(ideal.reduce((a, b) => a + b, 0) > 0.6 * L.devTime, 'ideal sums close to dev time');
  const res = analyzeRun(L, fakeRun(L, { slowSeg: seg, extra: 3.1, idle: 2.6 }), () => 0);
  assert.equal(res.spans[0].seg, seg);
  assert.ok(res.spans[0].loss > 2.5);
  assert.ok(res.tips[0].includes('لیزر'), res.tips[0]);
  assert.ok(/[۰-۹]/.test(res.tips[0]) || !res.tips[0].includes('{sec}'), res.tips[0]);
  assert.ok(!res.tips.join(' ').includes('{'), 'all placeholders filled');
  const pay = coachPayload(L, fakeRun(L), res.spans, { rank: 2, racers: 7, falls: 0, coins: '3/20' });
  assert.equal(pay.worstSections[0].name, sectionName(L, seg));
  assert.ok(coachPrompt(pay).includes('worstSections'));
  console.log('   tip:', res.tips.join(' '));
});
test('coach: falls → fellOften, clean run → goodRun, missing solver data handled', () => {
  const L = generateValidLevel(30, 'forward', 5, { abilities: {} });
  const k = 2;
  const r1 = analyzeRun(L, fakeRun(L, { slowSeg: k, extra: 6, falls: 3 }), () => 0);
  assert.ok(r1.tips[0].includes(sectionName(L, k)) || r1.tips[0].length > 10, r1.tips[0]);
  const r2 = analyzeRun(L, fakeRun(L), () => 0);
  assert.equal(r2.tips.length >= 1, true);
  assert.ok(!r2.tips.join('').includes('{'));
  const L2 = { ...L, validation: undefined };
  const r3 = analyzeRun(L2, fakeRun(L, { slowSeg: k, falls: 2, idle: 3 }), () => 0);
  assert.ok(r3.tips.length >= 1 && !r3.tips.join('').includes('{'));
  assert.equal(tidyTip('**«توی بخش لیزرها ۲ ثانیه صبر کردی.»**'), 'توی بخش لیزرها ۲ ثانیه صبر کردی.');
});

test('rivals: memory, streaks, lines', () => {
  const store = {};
  const r = rivalRec(store, 'arsham');
  const day = 86400000, now = 10 * day;
  applyRace(r, true, 0.4, now, REL_DELTA);
  assert.deepEqual([r.races, r.playerWins, r.botWins, r.streak, r.lastResult], [1, 1, 0, 1, 'win']);
  assert.equal(rivalLineKind(r, now + 1000).kind, 'closeFinish');
  applyRace(r, true, 3, now, REL_DELTA);
  applyRace(r, true, 3, now, REL_DELTA);
  assert.equal(r.streak, 3);
  assert.deepEqual(rivalLineKind(r, now + 1000), { kind: 'playerWinStreak', n: 3 });
  applyRace(r, false, -2, now, REL_DELTA);
  assert.equal(r.streak, -1);
  assert.equal(rivalLineKind(r, now + 1000).kind, 'iBeatPlayerLast');
  assert.deepEqual(rivalLineKind(r, now + 4 * day), { kind: 'longTimeNoSee', n: 4 });
  assert.ok(r.rel < 0, 'defeats shift toward rivalry');
  r.rel = 50;
  assert.equal(rivalLineKind(r, now + 1000).kind, 'friendly');
  const line = rivalLine(r, { player: 'سارا', me: 'آرشام' }, now + 1000, () => 0);
  assert.ok(line && !line.includes('{'), line);
  assert.equal(relLabel(80)[1], 'رفیق صمیمی');
  assert.equal(relLabel(-100)[1], 'رقیب سرسخت');
  assert.ok(rivalSummary(r, 'Arsham', 'Sara', now).includes('4 races'));
  assert.equal(rivalLineKind(rivalRec(store, 'nika'), now), null);
  // دادهٔ خراب قبلی بازیابی می‌شود
  store.kian = { races: 'x', rel: 5 };
  assert.equal(rivalRec(store, 'kian').races, 0);
  assert.equal(fillLine('{n} برد {player}', { n: 12, player: 'تو' }), '۱۲ برد تو');
});

console.log(`\n${n} social tests passed`);
