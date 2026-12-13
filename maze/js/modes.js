// modes.js — v6: story mode (20 stages in five mazes), the three-minute timed mode, ranks and local leaderboards
'use strict';

// ---------------------------------------------------------------- story mode
const STORY_WORLDS = [
  { theme: 'stone', name: 'هزارتوی سنگی', col: '#c9b89a', types: ['slime', 'beetle', 'zippy', 'mushroom'],
    intro: 'نقشهٔ ستاره‌ها تکه‌تکه شده و هر تکه پشت دری قفل‌دار است. از هزارتوی سنگی شروع کن: کلید هر مرحله را پیدا کن و در خروج را باز کن.' },
  { theme: 'ice', name: 'هزارتوی یخی', col: '#9fe0ff', types: ['snowman', 'splitter', 'birdie', 'slime', 'cloud'],
    intro: 'راه به غارهای یخی رسید. کف لیز است و موجودات برفی بازیگوش‌اند. مراقب پرنده‌های پفکی باش که از بالا شیرجه می‌زنند!' },
  { theme: 'jungle', name: 'هزارتوی جنگلی', col: '#9be07a', types: ['frog', 'bee', 'chub', 'mushroom', 'zippy'],
    intro: 'معبد جنگلی پر از برگ و پیچک است. خرس‌های تپل زمین را می‌کوبند؛ وقتی موج زمین آمد، بپر!' },
  { theme: 'neon', name: 'هزارتوی نئونی', col: '#ff6af0', types: ['robot', 'ghosty', 'firefly', 'zippy', 'splitter'],
    intro: 'دیوارهای نئونی می‌درخشند و آفتاب‌پرست‌های نامرئی فقط سایه‌شان پیدا است. چراغ‌قوه را رویشان بینداز!' },
  { theme: 'volcano', name: 'هزارتوی آتشفشانی', col: '#ff9a5a', types: ['golem', 'chub', 'ghosty', 'cactus', 'birdie'],
    intro: 'آخرین تکهٔ نقشه در دل آتشفشان است. غول بزرگ آخر منتظر توست. همه‌چیزهایی که یاد گرفتی را به کار ببر!' }
];
const STORY_N = 20;
const storyWorld = s => STORY_WORLDS[Math.min(4, Math.floor((s - 1) / 4))];
const storyBoss = s => s % 5 === 0;
// the four giants: one big friendly creature from the world it lives in
const STORY_BOSSES = { 5: ['snowman', 'آدم‌برفی غول‌پیکر'], 10: ['frog', 'قورباغهٔ غول‌پیکر'], 15: ['robot', 'ربات غول‌پیکر'], 20: ['golem', 'سنگ‌غول آتشفشان'] };
const STORY_BOSS_NAMES = Object.fromEntries(Object.entries(STORY_BOSSES).map(([k, v]) => [k, v[1]]));
function storyConfig(s) {
  const w = storyWorld(s), Leq = 2 + s * 3, base = levelConfig(Leq), rng = mulberry32(s * 4241 + 77);
  const tb = w.theme === 'neon' ? NEON_THEME : THEMES.find(t => t.id === w.theme), theme = makeThemeFrom(tb, (s - 1) % 4 ? 1 + ((s - 1) % 4) : 0, s);
  if (w.theme === 'neon') theme.wallKind = 'neon';
  const pool = w.types.slice(), k = Math.min(pool.length, 2 + Math.floor(((s - 1) % 4) / 2) + (s > 10 ? 1 : 0)), types = [];
  R.shuffle(rng, pool); for (const t of pool) if (types.length < k) types.push(t);
  const boss = storyBoss(s), n = clamp(5 + Math.floor(s / 3), 5, 11);
  return Object.assign({}, base, {
    story: s, seed: 990001 + s * 7919, theme, n, floors: 1, floor: 0, newest: [], types, rooms: 1 + Math.floor(n / 4), loops: 0.12 + (s % 4) * 0.05,
    count: boss ? 4 + Math.floor(s / 4) : 6 + Math.round(s * 0.85), boss, bossLevel: boss, giant: boss, hearts: 2 + Math.floor(n / 3),
    name: w.name + ' • مرحلهٔ ' + fa(s) + (boss ? ' • ' + STORY_BOSS_NAMES[s] : ''), torchEvery: 2, bossType: boss ? STORY_BOSSES[s][0] : null
  });
}

// ---------------------------------------------------------------- timed mode: three minutes, as many as you can
const TIMED_SEC = 180;
function timedConfig(Lb) {
  const c = arenaConfig(Lb); c.timed = true; c.arena = false; c.name = 'زمان‌دار • ' + c.name.split('• ')[1]; c.loops = 0.75; return c;
}

// ---------------------------------------------------------------- ranks
const RANKS = [
  { name: 'سرباز', xp: 0, col: '#b8c4cc', stars: 1 },
  { name: 'گروهبان', xp: 500, col: '#7ad8a0', stars: 2 },
  { name: 'کاپیتان', xp: 2000, col: '#6ab0ff', stars: 3 },
  { name: 'فرمانده', xp: 5500, col: '#c58aff', stars: 4 },
  { name: 'افسانه', xp: 12000, col: '#ffd34a', stars: 5 }
];
function rankOf(xp) { let i = 0; while (i + 1 < RANKS.length && xp >= RANKS[i + 1].xp) i++; return i; }
function rankProgress(xp) { const i = rankOf(xp), a = RANKS[i].xp, b = RANKS[i + 1] ? RANKS[i + 1].xp : a; return b > a ? (xp - a) / (b - a) : 1; }
function rankBadge(i, big) { const r = RANKS[i]; return `<span class="rank${big ? ' big' : ''}" style="--rc:${r.col}"><i>${'★'.repeat(r.stars)}</i>${r.name}</span>`; }

// ---------------------------------------------------------------- local leaderboards (on this device)
const LB_MODES = { arena: { name: 'میدان بقا', unit: 'موج' }, timed: { name: 'زمان‌دار', unit: 'موجود' } };
function lbAdd(save, mode, e) {
  const L = save.lb[mode] = Array.isArray(save.lb[mode]) ? save.lb[mode] : [];
  e.id = Date.now() + Math.random(); L.push(e); L.sort((a, b) => b.v - a.v || b.s - a.s); L.length = Math.min(L.length, 10);
  return L.some(x => x.id === e.id) ? e.id : null;   // the id marks your new row in the table, null if it did not make the top ten
}
function lbTable(save, mode, mark) {
  const L = Array.isArray(save.lb[mode]) ? save.lb[mode] : [], u = LB_MODES[mode].unit;
  if (!L.length) return '<p class="lbEmpty">هنوز رکوردی ثبت نشده. اولین رکورد را تو بزن!</p>';
  return '<table class="lb"><thead><tr><th>#</th><th>بازیکن</th><th>' + u + '</th><th>امتیاز</th><th>درجه</th><th>تاریخ</th></tr></thead><tbody>' +
    L.map((e, i) => `<tr class="${e.id === mark ? 'me' : ''}${i < 3 ? ' top' + (i + 1) : ''}"><td>${fa(i + 1)}</td><td>${escapeHTML(e.n || 'کاوشگر')}</td><td><b>${fa(e.v)}</b></td><td>${fa(e.s)}</td><td>${rankBadge(e.r | 0)}</td><td>${e.d || ''}</td></tr>`).join('') + '</tbody></table>';
}
const escapeHTML = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function faDate() { try { return new Date().toLocaleDateString('fa-IR', { month: 'short', day: 'numeric' }); } catch (e) { return ''; } }
