// meta.js — things that span levels: missions per level, achievements, the daily lucky wheel, the survival arena recipe
'use strict';

// ---------------------------------------------------------------- where each level hides its golden creature and its vault
const goldenFloor = (L, F) => L >= 2 ? (L * 5 + 2) % F : -1;
const vaultFloor = (L, F) => L >= 3 ? (L * 3 + 1) % F : -1;

// ---------------------------------------------------------------- missions: three side goals per level, paid in coins
const MISSION_TEXT = {
  combo: m => 'کمبوی ×' + fa(m.n) + ' بساز',
  crit: m => fa(m.n) + ' ضربهٔ دوبرابر بزن',
  chest: m => m.n > 1 ? fa(m.n) + ' صندوق گنج باز کن' : 'یک صندوق گنج باز کن',
  coins: m => fa(m.n) + ' سکه جمع کن',
  super: m => m.n > 1 ? fa(m.n) + ' بار از قدرت ویژه استفاده کن' : 'از قدرت ویژه استفاده کن',
  golden: m => 'موجود طلایی' + (m.floors > 1 ? ' طبقهٔ ' + fa(m.f + 1) : '') + ' را بگیر',
  vault: m => 'صندوق افسانه‌ای' + (m.floors > 1 ? ' طبقهٔ ' + fa(m.f + 1) : '') + ' را باز کن',
  weapon: m => 'با ' + WEAPONS.find(w => w.id === m.w).name + ' ' + fa(m.n) + ' موجود را شکست بده'
};
function levelMissions(L, floors) {
  const rng = mulberry32(L * 48271 + 911), pool = [];
  pool.push({ id: 'combo', n: 3 + Math.min(9, Math.floor(L / 20) + Math.floor(floors / 3)) });
  pool.push({ id: 'crit', n: 2 + Math.min(16, Math.floor(L / 14)) + floors });
  pool.push({ id: 'chest', n: Math.max(1, Math.round(floors * 1.2)) });
  pool.push({ id: 'coins', n: Math.round((12 + L * 0.35) * floors) });
  pool.push({ id: 'super', n: floors >= 6 ? 2 : 1 });
  if (L >= 2) pool.push({ id: 'golden', n: 1, f: goldenFloor(L, floors) });
  if (L >= 3) pool.push({ id: 'vault', n: 1, f: vaultFloor(L, floors) });
  const open = WEAPONS.filter(w => w.unlock <= L && w.id !== 'blaster');
  if (open.length) pool.push({ id: 'weapon', w: R.pick(rng, open).id, n: 3 + Math.min(12, Math.floor(L / 25)) + Math.floor(floors / 2) });
  R.shuffle(rng, pool);
  const reward = Math.round(15 + L * 0.6);
  return pool.slice(0, 3).map((m, i) => Object.assign(m, { i, floors, reward: m.id === 'golden' || m.id === 'vault' ? reward + 10 : reward }));
}
// how far a mission has got, from the level's running tally
function missionValue(m, t) {
  switch (m.id) {
    case 'combo': return t.combo; case 'crit': return t.crits; case 'chest': return t.chests; case 'coins': return t.coins;
    case 'super': return t.supers; case 'golden': return t.golden; case 'vault': return t.vaults; case 'weapon': return t.wk[m.w] | 0;
  }
  return 0;
}
const newTally = () => ({ combo: 0, crits: 0, chests: 0, coins: 0, supers: 0, golden: 0, vaults: 0, wk: {} });

// ---------------------------------------------------------------- achievements
const ACHIEVEMENTS = [
  { id: 'k1', name: 'اولین پیروزی', desc: 'اولین موجود را شکست بده', stat: 'kills', n: 1, coins: 10 },
  { id: 'k100', name: 'شکارچی جرقه', desc: '۱۰۰ موجود را شکست بده', stat: 'kills', n: 100, coins: 50 },
  { id: 'k1000', name: 'افسانهٔ هزارتو', desc: '۱۰۰۰ موجود را شکست بده', stat: 'kills', n: 1000, coins: 220 },
  { id: 'b1', name: 'تاج‌گیر', desc: 'اولین رئیس تاج‌دار را شکست بده', stat: 'bosses', n: 1, coins: 60 },
  { id: 'b10', name: 'شکارچی تاج', desc: '۱۰ رئیس تاج‌دار را شکست بده', stat: 'bosses', n: 10, coins: 250 },
  { id: 'g1', name: 'دست طلایی', desc: 'یک موجود طلایی بگیر', stat: 'golden', n: 1, coins: 40 },
  { id: 'g10', name: 'گنج‌یاب', desc: '۱۰ موجود طلایی بگیر', stat: 'golden', n: 10, coins: 160 },
  { id: 'v1', name: 'کلیددار', desc: 'یک صندوق افسانه‌ای باز کن', stat: 'vaults', n: 1, coins: 40 },
  { id: 'v10', name: 'خزانه‌دار', desc: '۱۰ صندوق افسانه‌ای باز کن', stat: 'vaults', n: 10, coins: 160 },
  { id: 'c10', name: 'ریتم آتش', desc: 'کمبوی ×۱۰ بساز', stat: 'combo', n: 10, coins: 40 },
  { id: 'c25', name: 'طوفان کمبو', desc: 'کمبوی ×۲۵ بساز', stat: 'combo', n: 25, coins: 140 },
  { id: 's1', name: 'نیروی پنهان', desc: 'اولین بار از قدرت ویژه استفاده کن', stat: 'supers', n: 1, coins: 15 },
  { id: 's25', name: 'قدرتمند', desc: '۲۵ بار از قدرت ویژه استفاده کن', stat: 'supers', n: 25, coins: 90 },
  { id: 'ch20', name: 'صندوق‌باز', desc: '۲۰ صندوق گنج باز کن', stat: 'chests', n: 20, coins: 60 },
  { id: 'm10', name: 'مأمور ویژه', desc: '۱۰ مأموریت انجام بده', stat: 'missions', n: 10, coins: 80 },
  { id: 'm50', name: 'قهرمان مأموریت', desc: '۵۰ مأموریت انجام بده', stat: 'missions', n: 50, coins: 220 },
  { id: 'L10', name: 'کاوشگر', desc: 'به مرحلهٔ ۱۰ برس', stat: 'level', n: 10, coins: 50 },
  { id: 'L50', name: 'ماجراجو', desc: 'به مرحلهٔ ۵۰ برس', stat: 'level', n: 50, coins: 150 },
  { id: 'L100', name: 'استاد هزارتو', desc: 'به مرحلهٔ ۱۰۰ برس', stat: 'level', n: 100, coins: 300 },
  { id: 'st30', name: 'ستاره‌باران', desc: '۳۰ ستاره جمع کن', stat: 'stars', n: 30, coins: 80 },
  { id: 'w5', name: 'جنگجوی میدان', desc: 'در میدان بقا موج ۵ را پاک کن', stat: 'wave', n: 5, coins: 60 },
  { id: 'w15', name: 'بازماندهٔ افسانه‌ای', desc: 'در میدان بقا موج ۱۵ را پاک کن', stat: 'wave', n: 15, coins: 200 },
  { id: 'spin', name: 'خوش‌شانس', desc: 'گردونهٔ شانس را بچرخان', stat: 'spins', n: 1, coins: 15 },
  { id: 'arm', name: 'زرادخانه', desc: 'همهٔ سلاح‌ها را باز کن', stat: 'level', n: 22, coins: 120 }
];

// ---------------------------------------------------------------- daily lucky wheel
const WHEEL = [
  { t: 'coins', v: 30, w: 18, label: '۳۰', col: '#ffbf63' },
  { t: 'super', w: 10, label: 'قدرت ویژه', col: '#d6a8ff' },
  { t: 'coins', v: 60, w: 14, label: '۶۰', col: '#7ff7ea' },
  { t: 'coins', v: 150, w: 6, label: '۱۵۰', col: '#ffd36b' },
  { t: 'coins', v: 40, w: 16, label: '۴۰', col: '#ff9ad5' },
  { t: 'shield', w: 10, label: 'سپر', col: '#8fd8ff' },
  { t: 'coins', v: 100, w: 9, label: '۱۰۰', col: '#b8ff6a' },
  { t: 'coins', v: 300, w: 3, label: '۳۰۰', col: '#ff8a5a' }
];
const today = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
function drawWheel(cv, rot) {
  const c = cv.getContext('2d'), S = cv.width, R0 = S / 2 - 6, n = WHEEL.length, a = Math.PI * 2 / n;
  c.clearRect(0, 0, S, S); c.save(); c.translate(S / 2, S / 2); c.rotate(rot);
  WHEEL.forEach((s, i) => {
    const a0 = -Math.PI / 2 + i * a - a / 2;
    c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R0, a0, a0 + a); c.closePath();
    const g = c.createRadialGradient(0, 0, R0 * 0.2, 0, 0, R0); g.addColorStop(0, shadeHex(s.col, 0.35)); g.addColorStop(1, shadeHex(s.col, -0.25));
    c.fillStyle = g; c.fill(); c.strokeStyle = 'rgba(42,20,6,.65)'; c.lineWidth = 3; c.stroke();
    c.save(); c.rotate(a0 + a / 2); c.translate(R0 * 0.64, 0); c.rotate(Math.PI / 2);
    c.fillStyle = '#2a1406'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'rtl';
    if (s.t === 'coins') { c.font = '900 ' + Math.round(S * 0.085) + 'px Vazirmatn, sans-serif'; c.fillText(s.label, 0, -S * 0.02); c.font = '700 ' + Math.round(S * 0.042) + 'px Vazirmatn, sans-serif'; c.fillText('سکه', 0, S * 0.05); }
    else { c.font = '800 ' + Math.round(S * 0.05) + 'px Vazirmatn, sans-serif'; const w = s.label.split(' '); w.forEach((t, k) => c.fillText(t, 0, (k - (w.length - 1) / 2) * S * 0.06)); }
    c.restore();
  });
  c.beginPath(); c.arc(0, 0, R0, 0, Math.PI * 2); c.strokeStyle = '#e8c25a'; c.lineWidth = 6; c.stroke();
  for (let i = 0; i < n; i++) { const t = -Math.PI / 2 + i * a - a / 2; c.beginPath(); c.arc(Math.cos(t) * R0, Math.sin(t) * R0, 5, 0, 7); c.fillStyle = '#fff3c0'; c.fill(); }
  c.restore();
  c.beginPath(); c.arc(S / 2, S / 2, S * 0.1, 0, 7); c.fillStyle = '#3a2412'; c.fill(); c.strokeStyle = '#e8c25a'; c.lineWidth = 4; c.stroke();
  c.fillStyle = '#ffd36b'; c.font = '900 ' + Math.round(S * 0.06) + 'px Vazirmatn, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('★', S / 2, S / 2 + 1);
}

// ---------------------------------------------------------------- survival arena: one wide-open maze, waves without end
function arenaConfig(Lb) {
  const base = levelConfig(Lb), ti = Math.floor(Math.random() * THEMES.length), theme = makeTheme(ti, Math.floor(Math.random() * 4), Lb);
  return Object.assign({}, base, {
    arena: true, seed: Math.floor(Math.random() * 1e9), theme, n: 6, loops: 0.9, rooms: 5, floors: 1, floor: 0, count: 0, newest: [], boss: false, bossLevel: false,
    name: 'میدان بقا • ' + THEMES[ti].name, types: pickTypes(Math.random, Lb, THEMES[ti].fav, Math.min(4, CREATURE_ORDER.filter(t => CREATURES[t].unlock <= Lb).length), null), hearts: 3
  });
}
