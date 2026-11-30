// منطق خالص بخش اجتماعی (بدون DOM و three): فیلتر چت، متن ← تنظیمات مسیر، تحلیل مربی، حافظهٔ رقبا
// در Node هم اجرا می‌شود (tests/social-*.mjs).
import { censorText, COACH_TIPS, LEVEL_FROM_TEXT, RIVAL_LINES } from './progression-data.js';
import { THEMES, MAX_LEVEL } from './config.js';
import { clamp, fa } from './util.js';
import {
  SEGMENT_FA, SEGMENT_EN, ORDINALS, DIFF_VALUE, LENGTH_VALUE, DIFF_LABELS, FILLERS, NIGHT_THEMES, EXTRA_TEXT_KEYWORDS,
  REL_LABELS, REL_LABELS_EN,
} from './social-data.js';

const pick = (arr, rng = Math.random) => arr[Math.floor(rng() * arr.length)];

// جای‌نگهدارها؛ عددها با رقم فارسی
export function fillLine(t, vars = {}) {
  return String(t).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : typeof vars[k] === 'number' ? fa(vars[k]) : vars[k]));
}

// ───────── فیلتر چت ─────────
// censorText اعراب، کشیده، نیم‌فاصلهٔ وسط کلمه، ی/ک عربی و حروف تکراری را می‌گیرد؛
// این‌جا دو ترفند دیگر هم گرفته می‌شود: نقطه/علامت وسط کلمه («اح.مق»، «f.u.c.k»، اعداد به‌جای حرف «sh1t»)
// و حروف جدا از هم («ا ح م ق»).
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };
const hasBad = (s) => !!s && censorText(s) !== s;
function squeeze(w) {
  let s = w.toLowerCase().replace(/[ـ\u064B-\u065F\u0670\u200C\u200D.,\-_*'"`~|^+]/g, '');
  if (/[a-z]/.test(s)) s = s.replace(/[013457@$]/g, (c) => LEET[c]);
  return s;
}
export function cleanText(text) {
  if (!text) return text;
  let out = censorText(String(text));
  out = out.replace(/(^|\s)((?:\p{L}[\s.\-_]+){2,}\p{L})(?=\s|$)/gu, (m, pre, run) => (hasBad(run.replace(/[\s.\-_]+/g, '')) ? `${pre}***` : m));
  return out.replace(/\S+/g, (tok) => (tok.includes('***') || !hasBad(squeeze(tok)) ? tok : '***'));
}

// ───────── متن ← تنظیمات مسیر ─────────
// یکسان‌سازی: کوچک‌حرف، نیم‌فاصله ← فاصله، ی/ک عربی، بدون اعراب و همزهٔ روی «ه»
export function normFa(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\u200C\u200D]/g, ' ')
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/ۀ/g, 'ه').replace(/[أإ]/g, 'ا')
    .replace(/[\u064B-\u065F\u0670ـ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
let kwTable = null;
function keywordTable() {
  if (kwTable) return kwTable;
  const themeIds = new Set(THEMES.map((t) => t.id));
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*');
  const extra = EXTRA_TEXT_KEYWORDS.filter((e) => themeIds.has(e.params.theme));
  kwTable = [...LEVEL_FROM_TEXT, ...extra].map((e) => ({
    e,
    // واژه باید از ابتدای یک کلمه شروع شود («شن» در «قشنگ» نه)؛ پسوند مجاز است («لیزرها»)
    re: new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${e.keywords.map((k) => esc(normFa(k))).join('|')})`, 'u'),
    obstacle: Object.keys(e.params).length === 1 && !!e.params.bias,
  }));
  return kwTable;
}
// خروجی: { theme?, mode?, difficulty?, length?, night?, bias[], matched[] } (difficulty/length به عدد)
export function parseLevelText(text) {
  const t = normFa(text);
  const out = { bias: [], matched: [] };
  const strong = [], weak = [];
  for (const { e, re, obstacle } of keywordTable()) {
    const m = t.match(re);
    if (!m) continue;
    out.matched.push(m[0].replace(/^[^\p{L}\p{N}]/u, ''));
    const p = e.params;
    if (p.theme) out.theme = p.theme;
    if (p.mode) out.mode = p.mode;
    if (p.difficulty) out.difficulty = DIFF_VALUE[p.difficulty];
    if (p.length) out.length = LENGTH_VALUE[p.length];
    if (p.night) out.night = true;
    if (p.bias) (obstacle ? strong : weak).push(...p.bias);
  }
  // اول مانع‌هایی که صریحاً خواسته شده‌اند، بعد سلیقهٔ محیط و سبک
  out.bias = [...new Set([...strong, ...weak])].slice(0, 6);
  return out;
}

// پاسخ Claude را محدود و معتبر می‌کند و با برداشت آفلاین ادغام می‌کند
export function mergeAiParams(ai, offline, allowedModes) {
  const out = { ...offline, bias: offline.bias.slice() };
  if (!ai || typeof ai !== 'object') return out;
  if (THEMES.some((t) => t.id === ai.theme)) out.theme = ai.theme;
  if (allowedModes.includes(ai.mode)) out.mode = ai.mode;
  const d = Number(ai.difficulty), len = Number(ai.length);
  if (Number.isFinite(d)) out.difficulty = clamp(d, 0, 1);
  if (Number.isFinite(len)) out.length = clamp(len, 0.5, 2);
  if (typeof ai.night === 'boolean') out.night = ai.night;
  if (Array.isArray(ai.bias)) {
    const ok = [...new Set(ai.bias.map(String).filter((id) => SEGMENT_EN[id]))].slice(0, 6);
    if (ok.length) out.bias = ok;
  }
  if (typeof ai.title === 'string' && ai.title.trim()) out.title = cleanText(ai.title.trim().replace(/["«»*#`]/g, '').slice(0, 32));
  out.ai = true;
  return out;
}

const mixHex = (a, b, k) => {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) * (1 - k) + ((pb >> s) & 255) * k);
  return '#' + ((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0');
};
// نسخهٔ شبانهٔ یک محیط روز (شناسه ثابت می‌ماند تا صدا و منظره همان باشد)
export function nightVariant(t) {
  const dark = '#05040f';
  return {
    ...t,
    name: `${t.name} (شب)`,
    sky: { top: mixHex(t.sky.top, dark, 0.85), horizon: mixHex(t.sky.horizon, dark, 0.6), bottom: mixHex(t.sky.bottom, dark, 0.8) },
    sun: { ...t.sun, intensity: t.sun.intensity * 0.45, color: mixHex(t.sun.color, '#9fb0ff', 0.5) },
    hemi: { ...t.hemi, intensity: t.hemi.intensity * 0.6 },
    exposure: t.exposure * 1.05,
    clouds: t.clouds * 0.6,
    stars: 1,
    night: 0.9,
  };
}

// سختی ← شمارهٔ مرحله (وارون difficulty در level.js)
export const levelForDifficulty = (d) => clamp(Math.round(8 * (Math.pow(1 + MAX_LEVEL / 8, clamp(d, 0, 1)) - 1)), 1, MAX_LEVEL);
// تعداد پایهٔ سگمنت‌ها برای یک مرحله (همان فرمول generateLevel)
const baseSegs = (level) => Math.max(4, Math.min(36, 7 + Math.floor(level * 0.22) + (level > 200 ? 3 : 0)));
export const difficultyLabel = (d) => DIFF_LABELS.find(([lim]) => d < lim)[1];

// پارامترها ← ورودی generateValidLevel. rnd برای انتخاب محیط شبانه.
export function levelSpec(p, { mode, defaultDifficulty = 0.3, rnd = Math.random } = {}) {
  const d = clamp(p.difficulty ?? defaultDifficulty, 0, 1);
  const level = levelForDifficulty(d);
  const target = clamp(Math.round(10 * (p.length ?? 1)), 5, 20);
  let theme = THEMES.find((t) => t.id === p.theme) || null;
  if (!theme && p.night) theme = THEMES.find((t) => t.id === pick(NIGHT_THEMES, rnd));
  if (theme && p.night && theme.night < 0.6) theme = nightVariant(theme);
  const opts = { difficultyOverride: d, lengthMul: target / baseSegs(level), custom: 'text', noBoss: true };
  if (theme) opts.theme = theme;
  if (p.bias && p.bias.length) {
    // bias وزن را ۳٫۵ برابر می‌کند؛ با only مسیر بیشتر از همان مانع‌ها ساخته می‌شود.
    // پرکننده‌ها همیشه مجازند تا استخر سگمنت هیچ‌وقت خالی نشود.
    const fill = FILLERS.find(([lim]) => d < lim)[1];
    opts.bias = p.bias.slice();
    opts.only = [...new Set([...p.bias, ...fill])];
  }
  return { level, mode, opts };
}

// ───────── مربی ─────────
const MOVING = new Set(['mover', 'elevator', 'blink', 'spinner']);
// زمان ایده‌آل هر بخش از روی مسیر حل‌کننده؛ بخش ۰ = سکوی شروع، N+1 = پایان
export function idealBySegment(L) {
  const secs = L.validation && L.validation.sections;
  if (!secs) return null;
  const n = L.segments.length + 2;
  const ideal = new Array(n).fill(0);
  const segOf = (pid) => clamp(L.platforms[pid] ? L.platforms[pid].seg : 0, 0, n - 1);
  for (const s of secs) {
    // هر حرکت به بخشی تعلق دارد که از آن شروع می‌شود (دویدن روی سکو / پریدن از سکو)
    const k = segOf(s.type === 'run' ? s.p : s.from);
    let t = s.time + (s.wait === 'laser' ? 0.9 : s.wait === 'hammer' ? 0.7 : 0);
    if (s.type !== 'run' && (MOVING.has((L.platforms[s.p] || {}).kind) || MOVING.has((L.platforms[s.from] || {}).kind))) t += 0.6;
    ideal[k] += t;
  }
  for (const e of L.route) if (e.type === 'ride') ideal[segOf(e.p)] += 1.6;
  return ideal;
}
export const segType = (L, k) => (k <= 0 ? 'start' : k > L.segments.length ? 'finish' : L.segments[k - 1]);

// نام بخش برای جمله‌ها؛ اگر همان نوع چند بار آمده، با ترتیبش («دومین بخش لیزرها»)
export function sectionName(L, k) {
  const type = segType(L, k);
  const base = SEGMENT_FA[type] || type;
  if (type === 'start' || type === 'finish') return `بخش ${base}`;
  const same = L.segments.filter((x) => x === type).length;
  if (same < 2) return `بخش ${base}`;
  const nth = L.segments.slice(0, k).filter((x) => x === type).length;
  return ORDINALS[nth] ? `${ORDINALS[nth]} بخش ${base}` : `بخش ${base} شمارهٔ ${fa(k)}`;
}

/**
 * run: { arrive[] (اولین رسیدن به هر بخش، −۱ = نرسید), idle[], falls[], late[], early[], time, wallruns, tricks,
 *        devTime?, prevBest?, newRecord?, mode }
 * خروجی: { spans[] مرتب بر اساس اتلاف، tips[] }
 */
export function analyzeRun(L, run, rng = Math.random) {
  const ideal = idealBySegment(L);
  const N = L.segments.length + 1;
  const arr = run.arrive.slice(0, N + 1);
  arr[0] = 0;
  arr[N] = run.time;
  const spans = [];
  let a = 0;
  for (let k = 1; k <= N; k++) {
    if (!(arr[k] >= 0) || arr[k] < arr[a]) continue;
    // از بخش a تا k (اگر میانبر بخشی را جا انداخت، چند بخش یکی می‌شوند)
    const s = { seg: a, type: segType(L, a), name: sectionName(L, a), you: arr[k] - arr[a], ideal: 0, idle: 0, falls: 0, late: 0, early: 0 };
    for (let j = a; j < k; j++) {
      if (ideal) s.ideal += ideal[j];
      s.idle += run.idle[j] || 0;
      s.falls += run.falls[j] || 0;
      s.late += run.late[j] || 0;
      s.early += run.early[j] || 0;
    }
    s.loss = ideal ? s.you - s.ideal : 0;
    spans.push(s);
    a = k;
  }
  spans.sort((x, y) => y.loss - x.loss);
  return { spans, tips: coachTips(L, run, spans, !!ideal, rng) };
}

function tipFor(s, run, rng) {
  const sec = (v) => Math.max(1, Math.round(v));
  let kind = 'slowRun', n = s.loss;
  if (s.falls >= 2) kind = 'fellOften';
  else if (s.idle > 1.2 && (s.type === 'lasers' || s.type === 'blink' || s.type === 'hammers')) { kind = 'waitedLasers'; n = s.idle; }
  else if (s.idle > 1.2 && /^(moverX|moverZ|elevator|spinner|gauntlet|crumble)$/.test(s.type)) { kind = 'waitedMovers'; n = s.idle; }
  else if (s.late > 0) kind = 'lateJump';
  else if (s.early > 0 && s.falls > 0) kind = 'earlyJump';
  else if (s.type === 'wallrun' && !run.wallruns) kind = 'noWallrun';
  else if (s.falls === 1) kind = 'fellOften';
  // «پشت لیزرهای {section}» با نام بخش («بخش لیزرها») تکراری می‌شود
  const pool = COACH_TIPS[kind].filter((x) => !x.includes('لیزرهای {section}'));
  return fillLine(pick(pool, rng), { section: s.name, sec: sec(n) });
}

export function coachTips(L, run, spans, hasIdeal, rng = Math.random) {
  const tips = [];
  // بدون مسیر حل‌کننده (مثلاً مسیر کددار قدیمی) فقط افتادن و ایستادن معیار است
  const bad = hasIdeal
    ? spans.filter((s) => s.loss > 0.8 && s.type !== 'finish')
    : spans.filter((s) => s.falls > 0 || s.idle > 1.5).sort((x, y) => y.falls * 5 + y.idle - (x.falls * 5 + x.idle));
  if (bad[0]) tips.push(tipFor(bad[0], run, rng));
  if (bad[1] && bad[1].loss > 1.5) tips.push(tipFor(bad[1], run, rng));
  if (!tips.length) {
    const best = spans.slice().sort((x, y) => x.loss - y.loss).find((s) => s.type !== 'start' && s.type !== 'finish');
    const toDev = run.devTime ? run.time - run.devTime : 0;
    let pool = COACH_TIPS.goodRun;
    if (!(toDev > 0.5)) pool = pool.filter((x) => !x.includes('{sec}'));
    tips.push(fillLine(pick(pool, rng), { section: best ? best.name : 'مسیر', sec: Math.max(1, Math.round(toDev)) }));
  }
  if (tips.length < 2 && run.newRecord && run.prevBest > run.time) {
    tips.push(fillLine(pick(COACH_TIPS.newRecord, rng), { section: (spans[spans.length - 1] || {}).name || 'مسیر', sec: Math.max(1, Math.round(run.prevBest - run.time)) }));
  } else if (tips.length < 2 && !run.tricks && L.segments.length >= 4) {
    const air = spans.find((s) => /^(hop|stairs|bounce|pillars)$/.test(s.type));
    tips.push(fillLine(pick(COACH_TIPS.noTricks, rng), { section: air ? air.name : 'مسیر' }));
  }
  return tips;
}

// دادهٔ فشرده برای پرامپت Claude
export function coachPayload(L, run, spans, extra = {}) {
  const r1 = (v) => Math.round(v * 10) / 10;
  return {
    mode: L.mode, level: L.level, time: r1(run.time), idealTotal: L.devTime ? r1(L.devTime) : null,
    rank: extra.rank, racers: extra.racers, falls: extra.falls, tricks: run.tricks || 0, wallruns: run.wallruns || 0,
    coins: extra.coins,
    worstSections: spans.filter((s) => s.type !== 'finish').slice(0, 4).map((s) => ({
      name: s.name, you: r1(s.you), ideal: r1(s.ideal), lost: r1(s.loss), waitedStill: r1(s.idle), falls: s.falls, lateJumps: s.late, earlyJumps: s.early,
    })),
  };
}
export function coachPrompt(payload) {
  return `You are a friendly parkour coach inside the Persian 3D racing game "پارکور اوج". The player just finished a race. Compare their run with the course solver's ideal route and give a concrete tip.
Data (JSON, times in seconds; "ideal" assumes no speed upgrades; "waitedStill" = seconds standing still; lateJumps = jumped after leaving the edge, earlyJumps = jumped far before the edge):
${JSON.stringify(payload)}

Write 2 or 3 short sentences in casual, warm Persian like an Iranian gamer friend, with correct half-spaces (نیم‌فاصله). Name the specific section using its Persian name from the data and give concrete numbers with Persian digits, e.g. «توی بخش لیزرها ۲ ثانیه بیشتر از لازم صبر کردی». Say exactly what to do differently next time. No greeting, no markdown, no lists, no quotes. Reply with only the tip.`;
}
// تمیز کردن متن مربی (بدون مارک‌داون، کوتاه، فیلترشده)
export function tidyTip(text) {
  let s = String(text || '').replace(/[*#`>_]+/g, '').replace(/^["«'\s]+|["»'\s]+$/g, '').replace(/\s+/g, ' ').trim();
  if (s.length > 320) {
    const cut = s.slice(0, 320);
    const end = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('؟'));
    s = end > 80 ? cut.slice(0, end + 1) : cut + '…';
  }
  return cleanText(s);
}

// ───────── ساخت مسیر با Claude ─────────
export function textLevelPrompt(text, modes, themes) {
  const segs = Object.entries(SEGMENT_EN).map(([id, d]) => `${id} (${d})`).join(', ');
  return `You turn a player's description into settings for the course generator of the Persian 3D parkour game "پارکور اوج".
Player's description (Persian or Finglish): ${JSON.stringify(String(text).slice(0, 240))}

Allowed values:
- theme: one of ${themes.map((t) => `"${t.id}" (${t.name})`).join(', ')}
- mode: one of ${modes.map((m) => `"${m.id}" (${m.desc})`).join(', ')}
- bias: 1 to 5 obstacle segment ids the course should feature, from: ${segs}
- difficulty: number from 0 (very easy) to 1 (insane)
- length: number from 0.5 (very short) to 2 (very long); 1 = normal (~10 sections)
- night: true for a night-time course
- title: a short catchy Persian name for the course (max 30 characters)

Reply with only JSON in exactly this shape: {"theme":"...","mode":"...","difficulty":0.5,"length":1,"bias":["..."],"night":false,"title":"..."}`;
}

// ───────── حافظهٔ رقبا ─────────
export function rivalRec(store, id) {
  const r = (store[id] = store[id] && typeof store[id] === 'object' ? store[id] : {});
  for (const [k, v] of Object.entries({ races: 0, playerWins: 0, botWins: 0, streak: 0, rel: 0, lastResult: '', lastDate: 0, lastGap: 0 })) if (typeof r[k] !== typeof v) r[k] = v;
  return r;
}
export const addRel = (rec, d) => { rec.rel = clamp(Math.round(rec.rel + d), -100, 100); };
// streak: + = برد پیاپی بازیکن، − = برد پیاپی ربات
export function applyRace(rec, playerWon, gap, now, delta) {
  rec.races++;
  if (playerWon) { rec.playerWins++; rec.streak = rec.streak > 0 ? rec.streak + 1 : 1; addRel(rec, delta.playerWon); }
  else { rec.botWins++; rec.streak = rec.streak < 0 ? rec.streak - 1 : -1; addRel(rec, delta.botWon); }
  if (Math.abs(gap) < 1.5) addRel(rec, delta.close);
  addRel(rec, delta.race);
  rec.lastResult = playerWon ? 'win' : 'loss';
  rec.lastGap = Math.round(Math.abs(gap) * 100) / 100;
  rec.lastDate = now;
}
export const relLabel = (rel) => REL_LABELS.find(([lim]) => rel >= lim);
export const relLabelEn = (rel) => REL_LABELS_EN.find(([lim]) => rel >= lim)[1];
const DAY = 86400000;
// کدام دسته از RIVAL_LINES برای خوشامد شروع مسابقه؟ { kind, n } یا null
export function rivalLineKind(rec, now) {
  if (!rec || !rec.races) return null;
  const days = Math.floor((now - rec.lastDate) / DAY);
  if (days >= 3) return { kind: 'longTimeNoSee', n: days };
  if (rec.streak >= 3) return { kind: 'playerWinStreak', n: rec.streak };
  if (rec.streak <= -3) return { kind: 'myWinStreak', n: -rec.streak };
  if (rec.lastGap > 0 && rec.lastGap < 1) return { kind: 'closeFinish', n: Math.max(1, Math.round(rec.lastGap * 100)) };
  if (rec.rel >= 40) return { kind: 'friendly', n: rec.races };
  if (rec.rel <= -40) return { kind: 'rivalry', n: rec.races };
  return { kind: rec.lastResult === 'win' ? 'playerBeatMeLast' : 'iBeatPlayerLast', n: rec.races };
}
// «جذاب‌ترین» حافظه‌ها اول (زنجیره، رابطهٔ قوی، تازه)
export const rivalInterest = (rec, now) => (rec && rec.races ? Math.abs(rec.streak) * 2 + Math.abs(rec.rel) / 20 + (now - rec.lastDate < DAY ? 2 : 0) + Math.min(3, rec.races / 3) : -1);
export function rivalLine(rec, vars, now, rng = Math.random) {
  const k = rivalLineKind(rec, now);
  if (!k) return null;
  let pool = RIVAL_LINES[k.kind];
  if (k.kind === 'friendly' && rec.races < 3) pool = pool.filter((x) => !x.includes('{n}'));
  return fillLine(pick(pool, rng), { ...vars, n: k.n });
}
// یک خط انگلیسی برای پرامپت چت Claude
export function rivalSummary(rec, botName, playerName, now) {
  if (!rec || !rec.races) return '';
  const days = Math.floor((now - rec.lastDate) / DAY);
  const when = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  const streak = rec.streak >= 2 ? `, ${playerName} has beaten ${botName} ${rec.streak} times in a row` : rec.streak <= -2 ? `, ${botName} has won the last ${-rec.streak} races against ${playerName}` : '';
  return `${botName}: ${rec.races} races together, ${playerName} won ${rec.playerWins}, ${botName} won ${rec.botWins}; last race (${when}) ${rec.lastResult === 'win' ? `${playerName} won` : `${botName} won`}${rec.lastGap < 1 ? ' by a tiny margin' : ''}${streak}; ${botName} sees ${playerName} as a ${relLabelEn(rec.rel)} (${rec.rel} on a -100 rival .. +100 friend scale).`;
}
