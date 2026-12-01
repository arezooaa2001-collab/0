// داده و منطق خالص «مسابقهٔ آیتمی» (بدون DOM و three؛ در Node هم آزمون می‌شود: tests/items-logic.mjs)
// - ITEMS: ده آیتم با وزن قرعه برای نفر اول (w[0]) و نفر آخر (w[1])؛ هرچه عقب‌تر، آیتم قوی‌تر (جبران عقب‌ماندگی)
// - rollItem: قرعهٔ آیتم بر اساس جایگاه در مسابقه
// - placeBoxes: جای ردیف‌های جعبهٔ «؟» روی سکوهای امن مسیر
// - portalTarget: سکوی امنِ چند قدم جلوتر برای «دریچهٔ میان‌بُر» (هیچ‌وقت از خط پایان و پرچم بعدی رد نمی‌شود)
// - botWants: تصمیم رقیب برای استفاده از آیتم بر اساس منش (cocky = تهاجمی، friendly = محتاط، funny = بی‌حساب)

// power: قدرت تقریبی آیتم (برای آزمون توازن)؛ minF: کمترین جایگاه نسبی (۰ = اول، ۱ = آخر) برای گرفتن آن
export const ITEMS = [
  { id: 'rocket', icon: '🎆', name: 'فشفشهٔ ردیاب', desc: 'دنبال نزدیک‌ترین رقیبِ جلویی می‌رود و گیجش می‌کند.', color: '#ff6a3d', w: [10, 14], power: 3 },
  { id: 'honey', icon: '🍯', name: 'عسل چسبناک', desc: 'پشت سرت چالهٔ عسل می‌ریزد؛ هر کس پایش برود کُند می‌شود.', color: '#ffb52e', w: [26, 4], power: 1 },
  { id: 'freeze', icon: '❄️', name: 'نفس یخی', desc: 'رقیب‌های نزدیکت چند ثانیه یخ می‌زنند و کُند می‌شوند.', color: '#7fe6ff', w: [8, 12], power: 2.5 },
  { id: 'shock', icon: '🥁', name: 'کوبهٔ طبل', desc: 'موج ضربه‌ای که تعادل رقیب‌های دور و برت را به هم می‌زند.', color: '#ffd23d', w: [14, 8], power: 2 },
  { id: 'ink', icon: '🦑', name: 'ابر مرکب', desc: 'روی همهٔ جلویی‌ها مرکب می‌پاشد: دیدشان تار و پایشان سست می‌شود.', color: '#8a5cff', w: [6, 12], power: 2.5 },
  { id: 'pepper', icon: '🌶️', name: 'فلفل آتشین', desc: 'چند ثانیه با سرعت آتشین بدو!', color: '#ff3d3d', w: [2, 16], power: 3.5 },
  { id: 'bubble', icon: '🔮', name: 'حباب بلورین', desc: 'دور تو حباب می‌سازد و یک ضربهٔ آیتم را دفع می‌کند.', color: '#9fe4ff', w: [22, 6], power: 1 },
  { id: 'heist', icon: '💸', name: 'دست‌بُرد', desc: 'چند سکه از نزدیک‌ترین رقیب می‌قاپد.', color: '#ffd700', w: [12, 8], power: 1.5 },
  { id: 'portal', icon: '🌀', name: 'دریچهٔ میان‌بُر', desc: 'تو را چند سکو جلوتر روی یک سکوی امن می‌برد.', color: '#c45cff', w: [0, 10], power: 4, minF: 0.25 },
  { id: 'thunder', icon: '🌩️', name: 'آذرخش', desc: 'روی سر همهٔ جلویی‌ها رعد کوچکی می‌زند.', color: '#b8a8ff', w: [0, 6], power: 4, minF: 0.5 },
];
export const ITEM_BY_ID = Object.fromEntries(ITEMS.map((it) => [it.id, it]));
// آیتم‌هایی که بدون رقیب به کاری نمی‌آیند
const NEEDS_RIVAL = new Set(['rocket', 'freeze', 'shock', 'ink', 'heist', 'thunder']);

// اعداد بازی (ثانیه، متر، ضریب سرعت)
export const TUNE = {
  boxRespawn: 5, boxRadius: 1.35, rollTime: 1.15,
  rocketSpeed: [15, 26], rocketLife: 7, rocketStun: 1.1,
  honeySlow: 0.45, honeyTime: 2, honeyLife: 26, honeyRadius: 1.15, maxHoney: 6,
  freezeRadius: 10, freezeSlow: 0.55, freezeTime: 2.6,
  shockRadius: 6.5, shockStun: 0.7,
  inkRange: 45, inkTime: 3.2, inkSlow: 0.72,
  pepperTime: 3.2, bubbleTime: 18,
  heistRange: 18, heistCoins: [3, 6],
  portalSkip: [3, 7], portalEndGap: 4,
  thunderStun: 0.55, thunderSlow: 0.8, thunderTime: 1.5, thunderCooldown: 15,
  grace: 2.2, pendingLife: 2.5,
};

// جایگاه نسبی: ۰ = نفر اول، ۱ = نفر آخر
export function rankFrac(rank, n) {
  return n > 1 ? Math.min(1, Math.max(0, (rank - 1) / (n - 1))) : 0.5;
}

// وزن هر آیتم برای این جایگاه. opts: { solo: رقیبی نیست، thunderCd: آذرخش در حال خنک شدن }
export function itemWeights(f, opts = {}) {
  return ITEMS.map((it) => {
    if (opts.solo && NEEDS_RIVAL.has(it.id)) return 0;
    if (opts.thunderCd && it.id === 'thunder') return 0;
    if (it.minF !== undefined && f < it.minF) return 0;
    return Math.max(0, it.w[0] + (it.w[1] - it.w[0]) * f);
  });
}
export function rollItem(f, rng = Math.random, opts = {}) {
  const w = itemWeights(f, opts);
  let sum = 0;
  for (const x of w) sum += x;
  if (sum <= 0) return 'pepper';
  let r = rng() * sum;
  for (let i = 0; i < ITEMS.length; i++) { r -= w[i]; if (r < 0) return ITEMS[i].id; }
  return ITEMS[ITEMS.length - 1].id;
}

// ---------- مسیر ----------
const SAFE_KINDS = new Set(['static', 'checkpoint']);
function hazardPlats(L) {
  const s = new Set();
  for (const H of L.hazards || []) if (H.p !== undefined) s.add(H.p);
  return s;
}
// سکوی امن برای جعبه/دریچه: ثابت، پیدا، بدون مانع و به اندازهٔ کافی بزرگ
export function safePlat(L, p, haz = hazardPlats(L), minW = 1.6) {
  if (!p || !SAFE_KINDS.has(p.kind) || p.hidden || haz.has(p.id)) return false;
  if (p.shape === 'cyl') return p.r * 2 >= minW;
  return p.sx >= minW && p.sz >= minW;
}

// ردیف‌های جعبه: تقریباً هر «every» ورودی مسیر یک ردیف (پیش‌فرض: حدود ۷ ردیف در هر مسیر)، دور از شروع و پایان.
// خروجی: [{ x, y, z, p, idx }] (idx = اندیس ورودی مسیر)
export function placeBoxes(L, every = Math.min(9, Math.max(4, Math.round(L.route.length / 8)))) {
  const haz = hazardPlats(L);
  const R = L.route, out = [];
  let last = -99;
  const startAt = Math.min(4, Math.floor(R.length * 0.08));
  for (let i = startAt; i < R.length - 5; i++) {
    const e = R[i];
    if (e.type !== 'run' || !e.a || !e.b || i - last < every) continue;
    const p = L.platforms[e.b.p];
    if (!safePlat(L, p, haz, 1.9) || p.shape === 'cyl' || p.sz < 2.6) continue;
    // وسط بخش دویدن، عمود بر جهت حرکت
    const lz = (e.a.lz + e.b.lz) / 2;
    const half = p.sx / 2 - 0.55;
    const lanes = half >= 1.5 ? [-1.5, 0, 1.5] : half >= 0.8 ? [-half * 0.6, half * 0.6] : [0];
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    for (const lx of lanes) out.push({ x: p.x + c * lx + s * lz, y: p.top + 1.1, z: p.z - s * lx + c * lz, p: p.id, idx: i });
    last = i;
  }
  return out;
}

// «دریچهٔ میان‌بُر»: از اندیس فعلی مسیر چند ورودی جلوتر، دورترین سکوی امن (بدون رد شدن از پرچم بعدی و نزدیک پایان).
// خروجی: { idx, p } یا null
export function portalTarget(L, fromIdx, skip = TUNE.portalSkip, endGap = TUNE.portalEndGap) {
  const R = L.route, haz = hazardPlats(L);
  const maxI = Math.min(R.length - 1 - endGap, fromIdx + skip[1]);
  let best = null;
  for (let k = Math.max(0, fromIdx + 1); k <= maxI; k++) {
    const e = R[k];
    if (e.type === 'finish') break;
    if (e.type === 'checkpoint') {
      // پرچم: همان‌جا فرود بیا (از پرچم رد نشو تا جای برگشت درست بماند)
      if (k - fromIdx >= 2 && safePlat(L, L.platforms[e.p], haz)) best = { idx: k, p: e.p };
      break;
    }
    if (e.type !== 'run' || !e.b || k - fromIdx < skip[0]) continue;
    const p = L.platforms[e.b.p];
    if (safePlat(L, p, haz)) best = { idx: k, p: p.id };
  }
  return best;
}

// ---------- هوش رقبا ----------
// منش → سبک استفاده از آیتم
export const STYLE = { cocky: 'aggressive', friendly: 'cautious', funny: 'random' };
// تأخیر واکنش پس از گرفتن آیتم (ثانیه) برای هر سبک
export function reactDelay(style, rng = Math.random) {
  if (style === 'aggressive') return 0.5 + rng() * 1.1;
  if (style === 'cautious') return 1.4 + rng() * 2.2;
  return 0.3 + rng() * 4;
}
// s: { ahead, behind (فاصلهٔ نزدیک‌ترین رقیب جلو/عقب، متر یا Infinity)، near6, near10 (تعداد رقیب در شعاع)، safe، held (ثانیه نگه داشتن)، rocketIn (فشفشه‌ای به طرفش می‌آید) }
export function botWants(item, style, s) {
  const late = s.held > 14; // خیلی نگه داشته: هر طور شده استفاده کن
  switch (item) {
    case 'rocket': return s.ahead < 70 || (late && s.behind < 40);
    case 'honey': return s.safe && (s.behind < (style === 'cautious' ? 14 : 24) || late);
    case 'freeze': return s.near10 >= (style === 'aggressive' || late ? 1 : 2) || (s.near10 >= 1 && s.held > 6);
    case 'shock': return s.near6 >= 1;
    case 'ink': return s.ahead < TUNE.inkRange;
    case 'pepper': return s.safe;
    case 'bubble': return style !== 'aggressive' || s.rocketIn || s.held > 6;
    case 'heist': return Math.min(s.ahead, s.behind) < TUNE.heistRange;
    case 'portal': return s.safe;
    case 'thunder': return s.ahead < 200;
    default: return false;
  }
}

// ---------- گفت‌وگو ----------
// وقتی رقیب به بازیکن می‌زند / وقتی بازیکن به رقیب می‌زند / وقتی حباب نجاتش می‌دهد
export const LINES = {
  hitPlayer: {
    cocky: ['ببخشید، عجله داشتم 😎', 'جعبه‌ها هم طرف منن 😏', 'از سر راه کنار برو!'],
    friendly: ['وای ببخشید! 🙈', 'تقصیر جعبه بود، نه من 😅', 'ناراحت نشی‌ها! 💛'],
    funny: ['😂 خورد! خورد!', 'هاها! آیتم‌بازی یعنی این', 'یکی طلبت 😜'],
  },
  gotHit: {
    cocky: ['این آخرین بار بود!', 'جوابش رو می‌گیری 😤', 'خوش‌شانس بودی…'],
    friendly: ['آخ! 😵', 'چرا من؟ 🥲', 'باشه، قبول، خوب زدی!'],
    funny: ['نامردی بود 😂', 'سرم گیج رفت 🌀', 'اوه اوه، ستاره می‌بینم ✨'],
  },
  blocked: {
    cocky: ['حبابم رو دیدی؟ 😎'],
    friendly: ['آخیش، حبابم نجاتم داد 🔮'],
    funny: ['بوم! حبابم ترکید ولی من سالمم 😂'],
  },
};
