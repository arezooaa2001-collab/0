// آزمون منطق «⏱️ تایم تریل» و «📱 چالش‌های ترند» (بدون مرورگر):
// همهٔ مسیرها با حل‌کننده (فیزیک واقعی) رد می‌شوند، زمان مدال‌ها معقول است، کد روح دوست رفت‌وبرگشت دارد.
// اجرا: node tests/trials-logic.mjs
import { TRIAL_COURSES, TRIAL_TIERS, TRIAL_MEDALS, TREND_CHALLENGES, compileCourse, trialMedalTimes, trialMedalOf, featuredIndex, friendCourseId, friendRunOk, themeObj } from '../src/trials-data.js';
import { docToLevel, validateLevel, levelIssues, sanitizeDoc } from '../src/editor-doc.js';
import { generateValidLevel } from '../src/solver.js';
import { MODIFIERS, ACHIEVEMENTS, STAT_KEYS, ACH_CATEGORIES } from '../src/progression-data.js';
import { packData, unpackData } from '../src/codes.js';
import { makeTrack, pushFrame, poseBits, packRun, unpackRun } from '../src/replay-codec.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

// ---------- تایم تریل ----------
ok(TRIAL_COURSES.length >= 24 && TRIAL_COURSES.length <= 30, `${TRIAL_COURSES.length} trial courses (24–30)`);
ok(new Set(TRIAL_COURSES.map((c) => c.id)).size === TRIAL_COURSES.length && new Set(TRIAL_COURSES.map((c) => c.name)).size === TRIAL_COURSES.length, 'unique course ids and names');
ok(TRIAL_TIERS.length >= 3 && TRIAL_TIERS.length <= 4 && TRIAL_TIERS.every((t, i) => !i || t.need > TRIAL_TIERS[i - 1].need), 'tiers 3–4 with rising medal-point needs');
ok(TRIAL_TIERS.every((t, i) => TRIAL_COURSES.filter((c) => c.tier === i).length >= 5), 'every tier has 5+ courses');
// رده‌ها باید با مدال‌های رده‌های قبلی بازشدنی باشند
let reach = 0;
TRIAL_TIERS.forEach((t, i) => { ok(t.need <= reach, `tier ${i} need ${t.need} ≤ points reachable below it (${reach})`); reach += TRIAL_COURSES.filter((c) => c.tier === i).length * TRIAL_MEDALS[TRIAL_MEDALS.length - 1].pts; });
const NOT_ORIGINAL = /mario|mirror'?s edge|faith|luigi|it takes two|ماریو|میرورز/i;
ok(![...TRIAL_COURSES, ...TREND_CHALLENGES].some((c) => NOT_ORIGINAL.test(`${c.name} ${c.desc || ''}`)), 'original names (no borrowed game names)');

const devs = [];
let maxMs = 0;
const used = new Set();
for (const c of TRIAL_COURSES) {
  const doc = compileCourse(c);
  ok(JSON.stringify(sanitizeDoc(doc)) === JSON.stringify(doc), `${c.id}: compiled doc is already sanitized (stable share code)`);
  const t0 = performance.now();
  const L = docToLevel(doc);
  const r = validateLevel(L);
  maxMs = Math.max(maxMs, performance.now() - t0);
  const iss = levelIssues(L, r.fails);
  ok(r.ok && !L.editor.issues.length && !iss.length, `${c.id}: solver passes (${r.devTime.toFixed(1)} s, ${L.platforms.length} platforms)${iss.length ? ' — ' + iss.map((x) => x.msg).join(' | ') : ''}`);
  ok(r.devTime > 8 && r.devTime < 45, `${c.id}: ideal time ${r.devTime.toFixed(1)} s in 8–45 s`);
  devs.push(r.devTime);
  for (const it of doc.items) used.add(it.k);
  // دو بار ساختن همان مسیر = همان بذر (روح و کد دوست به آن وابسته‌اند)
  ok(docToLevel(compileCourse(c)).seed === L.seed, `${c.id}: deterministic seed`);
  // مدال‌ها: سازنده < طلا < نقره < برنز، همه بالاتر از زمان ایده‌آل
  const m = trialMedalTimes(r.devTime);
  ok(m.length === 4 && m[3] >= r.devTime && m[3] < m[2] && m[2] < m[1] && m[1] < m[0] && m[0] < r.devTime * 2, `${c.id}: medal times ${m.join(' / ')}`);
  ok(trialMedalOf(m[3], m) === 3 && trialMedalOf(m[2] + 0.01, m) === 1 && trialMedalOf(m[0] + 0.05, m) === -1 && trialMedalOf(m[1], m) === 1, `${c.id}: medal lookup at boundaries`);
}
console.log(`  slowest compile+solve: ${maxMs.toFixed(1)} ms`);
for (const k of ['rail', 'pad', 'fan', 'portal', 'hook', 'swing', 'zip', 'mover', 'crumble', 'blink', 'bounce', 'ice', 'laser', 'hammer', 'slide', 'vault']) ok(used.has(k), `courses use «${k}»`);
// سختی رو به بالا: میانگین زمان ایده‌آل رده‌ها
const avg = (i) => { const l = TRIAL_COURSES.map((c, j) => (c.tier === i ? devs[j] : null)).filter((x) => x !== null); return l.reduce((a, b) => a + b, 0) / l.length; };
ok(avg(3) > avg(0), `last tier is longer than the first (${avg(0).toFixed(1)} → ${avg(3).toFixed(1)} s)`);
// جایزه‌ها کوچک‌اند: همهٔ مدال‌های همهٔ مسیرها
const total = TRIAL_COURSES.reduce((s, c) => s + Math.round(TRIAL_MEDALS.reduce((a, m) => a + m.coins, 0) * TRIAL_TIERS[c.tier].mul), 0);
ok(total > 2000 && total < 9000, `all trial medals pay ${total} coins once (modest)`);

// ---------- چالش‌های ترند ----------
ok(TREND_CHALLENGES.length >= 18 && TREND_CHALLENGES.length <= 22, `${TREND_CHALLENGES.length} trend challenges`);
ok(new Set(TREND_CHALLENGES.map((c) => c.id)).size === TREND_CHALLENGES.length && new Set(TREND_CHALLENGES.map((c) => c.name)).size === TREND_CHALLENGES.length, 'unique challenge ids and names');
const RULES = new Set(['lava', 'speed', 'blind', 'mirror', 'giant', 'tiny', 'auto', 'tricks', 'landing', 'timer', 'onelife', 'upside', 'wallrun', 'fans', 'coins', 'style', 'finish', 'jumps', 'night', 'rails']);
ok(TREND_CHALLENGES.every((c) => RULES.has(c.rule) && c.desc && c.icon && (c.s || c.gen)), 'every challenge has a known rule, text and a course');
ok(['giant', 'night', 'lowGravity', 'mirror'].every((id) => MODIFIERS.some((m) => m.id === id)), 'reused modifiers exist');
for (const c of TREND_CHALLENGES) {
  let L, r;
  if (c.s) {
    L = docToLevel(compileCourse(c));
    r = validateLevel(L);
    ok(r.ok && !L.editor.issues.length, `trend ${c.id}: course passes (${r.devTime.toFixed(1)} s)`);
  } else {
    const q = c.gen;
    // همان گزینه‌های trials-trend.js (startLevel ← levelOpts)
    const opts = { abilities: { grapple: false }, flags: { moves: true, shortcuts: false, powerups: false, boss: false, mechanics: true }, lengthMul: q.lengthMul, sequence: q.sequence, theme: themeObj(c.theme, c.alt), custom: 'trend', noPowerups: true, noShortcuts: true, noBoss: true };
    L = generateValidLevel(q.level, q.mode, q.salt, opts);
    const L2 = generateValidLevel(q.level, q.mode, q.salt, opts);
    ok(L.validation.ok && !L.validation.bridged, `trend ${c.id}: generated course passes (${L.devTime.toFixed(1)} s, ${L.platforms.length} platforms)`);
    ok(L2.seed === L.seed && L2.platforms.length === L.platforms.length, `trend ${c.id}: same course for everyone`);
  }
  const dev = L.devTime;
  if (c.lim) ok(c.lim * dev >= dev * 1.5, `trend ${c.id}: time limit ${(c.lim * dev).toFixed(1)} s`);
  if (c.rule === 'timer') ok(c.n >= dev * 1.25, `trend ${c.id}: ${c.n} s limit vs ideal ${dev.toFixed(1)} s`);
  if (c.rule === 'coins') ok(L.coins.length >= c.n * 1.3 && c.t >= dev * 1.3, `trend ${c.id}: ${L.coins.length} coins for target ${c.n} in ${c.t} s (ideal run ${dev.toFixed(1)} s)`);
  if (c.rule === 'fans') ok(L.fans.length >= c.n, `trend ${c.id}: ${L.fans.length} fans ≥ ${c.n}`);
  if (c.rule === 'rails') ok(L.rails.length >= 3, `trend ${c.id}: ${L.rails.length} rails`);
  if (c.rule === 'wallrun') ok(L.route.filter((e) => e.type === 'wallrun').length >= c.n, `trend ${c.id}: ${L.route.filter((e) => e.type === 'wallrun').length} wallruns ≥ ${c.n}`);
  if (c.rule === 'lava') ok(L.mode === 'up' && L.finish.y - L.platforms[L.start.plat].top > 8, `trend ${c.id}: climbs ${(L.finish.y - L.platforms[L.start.plat].top).toFixed(0)} m`);
}
// چالش امروز: برای یک تاریخ ثابت، در بازه و برای روزهای پشت سر هم متنوع
const days = [];
for (let d = 1; d <= 28; d++) days.push(featuredIndex(`2027-02-${String(d).padStart(2, '0')}`));
ok(days.every((i) => i >= 0 && i < TREND_CHALLENGES.length) && featuredIndex('2027-02-03') === featuredIndex('2027-02-03'), 'featured index in range and stable');
ok(new Set(days).size >= 10, `featured challenges vary (${new Set(days).size} different in 28 days)`);

// ---------- آمار و دستاوردها ----------
for (const k of ['timetrialWins', 'trialGolds', 'trialAuthors', 'trialFriendWins', 'trendWins', 'trendDistinct']) ok(STAT_KEYS.includes(k) && ACH_CATEGORIES.some((c) => c.stats.includes(k)), `stat ${k} registered with a category`);
ok(ACHIEVEMENTS.filter((a) => /^(tt|trend)_/.test(a.id)).length >= 6, 'trial and trend achievements');
ok(ACHIEVEMENTS.find((a) => a.id === 'tt_all').gte === TRIAL_COURSES.length && ACHIEVEMENTS.find((a) => a.id === 'trend_all').gte === TREND_CHALLENGES.length, '«all» achievements match the content size');

// ---------- کد روح دوست ----------
async function ghostFor(seed, time) {
  const dt = 0.05, tr = makeTrack(dt, 7.4, 64);
  for (let t = 0; t <= time + 1e-9; t += dt) pushFrame(tr, Math.sin(t) * 2, 1 + (t % 2), t * 6, 0, poseBits({ grounded: t % 2 < 1.4, speed: 7 }, false), 74, 0);
  return packRun({ seed, time, t0: 0, origin: { x: 0, y: 0, z: 0 }, tracks: [tr], events: [] }, { rivals: false });
}
{
  const c = TRIAL_COURSES[3];
  const L = docToLevel(compileCourse(c));
  const dev = validateLevel(L).devTime, seed = L.seed >>> 0;
  const data = await ghostFor(seed, dev * 1.3);
  const code = await packData('OUJG', { course: `T:${c.id}`, name: 'سارا', time: dev * 1.3, data });
  ok(/^OUJG[ZJ]:[A-Za-z0-9_-]+$/.test(code) && code.length < 60000, `friend code ${code.length} chars`);
  const obj = await unpackData('OUJG', ` ${code.slice(0, 30)}\n${code.slice(30)} `);
  ok(friendCourseId(obj) === c.id && obj.name === 'سارا', 'code → course id and name');
  const run = await unpackRun(obj.data);
  ok(run && run.seed === seed && Math.abs(run.time - dev * 1.3) < 0.01 && run.tracks[0].n > 10, 'ghost data round trip (seed, time, frames)');
  ok(friendRunOk(run, seed, dev), 'valid friend run accepted');
  ok(!friendRunOk(run, seed ^ 1, dev), 'ghost from another course rejected');
  ok(!friendRunOk({ ...run, time: dev * 0.4 }, seed, dev), 'impossibly fast time rejected');
  ok(friendCourseId({ ...obj, course: 'T:nope' }) === null && friendCourseId({ ...obj, course: 'XYZ' }) === null && friendCourseId(null) === null, 'unknown course / normal ghost code not taken as trial code');
  ok((await unpackData('OUJG', 'OUJGZ:@@@')) === null, 'broken code → null');
}

console.log(fails ? `✗ ${fails} trials checks failed` : '✓ all trials logic checks passed');
process.exit(fails ? 1 : 0);
