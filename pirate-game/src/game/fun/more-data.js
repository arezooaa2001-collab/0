// Data for the second pack of «سرگرمی‌ها» (hot-air balloon, horse riding, whale watching, storm waterspouts &
// whirlpools, pearl diving, beach campfire, sea-shanty rhythm game, wakeboarding behind the ship): items, achievements, tips, guide steps,
// touch buttons and keys. installMoreData() merges them into the shared tables once, at module load.
import { ITEMS, ACHIEVEMENTS, TIPS } from '../../world/data.js';
import { KEYMAP } from '../input.js';
import { addButtons } from '../../ui/touch.js';
import { FUN_WHEN, FUN_GUIDE } from './data.js';

export const MORE_ITEMS = {
  pinkPearl: { name: 'مروارید صورتی', icon: '🌸', value: 90, rarity: 2, kind: 'gem', color: 0xffc4d6 },
  blackPearl: { name: 'مروارید سیاه', icon: '⚫', value: 170, rarity: 3, kind: 'gem', color: 0x2c2a35 },
  goldPearl: { name: 'مروارید طلایی', icon: '🟡', value: 420, rarity: 3, kind: 'gem', color: 0xffd45a, museum: true },
  grilledFish: { name: 'ماهی کبابی', icon: '🍢', value: 26, rarity: 1, kind: 'food', heal: 35 },
  ambergris: { name: 'عنبر نهنگ', icon: '🪨', value: 240, rarity: 3, kind: 'treasure', museum: true },
};

export const MORE_ACHIEVEMENTS = [
  { id: 'balloon1', name: 'آسمان‌پیما', desc: 'با بالن هوای گرم پرواز کن', icon: '🎈' },
  { id: 'balloonHigh', name: 'بالای ابرها', desc: 'با بالن به ارتفاع ۲۰۰ متری برس', icon: '☁️' },
  { id: 'skyStars', name: 'ستاره‌چین آسمان', desc: 'همه‌ی ستاره‌های آسمانی را با بالن جمع کن', icon: '🌟' },
  { id: 'balloonLand', name: 'فرود دوردست', desc: 'با بالن روی یک جزیره‌ی دیگر فرود بیا', icon: '🗺️' },
  { id: 'horse1', name: 'سوارکار', desc: 'سوار اسب شو', icon: '🐴' },
  { id: 'horseCourse', name: 'قهرمان پرش', desc: 'با اسب از همه‌ی موانع یک میدان بپر', icon: '🏇' },
  { id: 'horseFar', name: 'چهارنعل تا افق', desc: '۲ کیلومتر اسب‌سواری کن', icon: '🐎' },
  { id: 'whaleSeen', name: 'پرش غول‌آسا', desc: 'پرش یک نهنگ را از نزدیک ببین', icon: '🐋' },
  { id: 'whaleFriend', name: 'دوست نهنگ‌ها', desc: 'همراه گله‌ی نهنگ‌ها دریانوردی کن تا برایت آواز بخوانند', icon: '🎶' },
  { id: 'spoutDodge', name: 'گردبادگریز', desc: 'از کنار ۳ گردباد دریایی سالم رد شو', icon: '🌪️' },
  { id: 'whirlEscape', name: 'فرار از گرداب', desc: 'از دل یک گرداب بزرگ فرار کن', icon: '🌀' },
  { id: 'pearl1', name: 'غواص مروارید', desc: 'اولین صدف مروارید را باز کن', icon: '🦪' },
  { id: 'pearlBlack', name: 'مروارید سیاه', desc: 'یک مروارید سیاه پیدا کن', icon: '⚫' },
  { id: 'pearlAll', name: 'جواهرشناس دریا', desc: 'هر چهار رنگ مروارید را پیدا کن', icon: '💎' },
  { id: 'campfire1', name: 'آتش ساحلی', desc: 'شب کنار ساحل آتش روشن کن', icon: '🔥' },
  { id: 'sleepStars', name: 'خواب زیر ستاره‌ها', desc: 'کنار آتش ساحلی تا صبح بخواب', icon: '😴' },
  { id: 'chef', name: 'آشپز ساحل', desc: '۵ ماهی کنار آتش کباب کن', icon: '🍢' },
  { id: 'shanty1', name: 'آوازخوان عرشه', desc: 'یک آواز ملوانی را با خدمه تا آخر بخوان', icon: '🎵' },
  { id: 'shantyStar', name: 'ستاره‌ی عرشه', desc: 'در یک آواز ملوانی ۳ ستاره بگیر', icon: '⭐' },
  { id: 'wake1', name: 'موج‌سوار', desc: 'پشت کشتی اسکی روی آب کن', icon: '🏄' },
  { id: 'wakePro', name: 'استاد اسکی روی آب', desc: 'در یک دور اسکی روی آب ۶۰۰ امتیاز بگیر', icon: '🤙' },
];

export const MORE_TIPS = [
  'نکته: کنار بندر مرجان یک بالن هوای گرم 🎈 منتظر توست؛ با مشعل بالا برو و ستاره‌های آسمانی را جمع کن!',
  'نکته: در بندر مرجان، جزیره‌ی نخل و تپه‌های آسیاب بادی اسب 🐴 هست؛ سوار شو و از موانع بپر!',
  'نکته: در دریای باز گاهی نهنگ‌ها 🐋 کنار کشتی بالا می‌آیند. همراهشان برو تا برایت آواز بخوانند!',
  'نکته: در طوفان مراقب گردباد دریایی 🌪️ و گرداب 🌀 باش؛ برای فرار از گرداب بادبان‌ها را کامل باز کن!',
  'نکته: کنار جزیره‌ی صدف صدف‌های مروارید 🦪 زیر آب هست. شیرجه بزن و بازشان کن!',
  'نکته: شب‌ها روی ساحل شنی آتش 🔥 روشن کن؛ ماهی کباب کن، قصه بشنو و تا صبح بخواب.',
  'نکته: روی عرشه دکمه‌ی 🎵 را بزن و با خدمه آواز ملوانی بخوان؛ خدمه‌ی شاد کشتی را تندتر می‌برند!',
  'نکته: وقتی کشتی تند می‌رود دکمه‌ی 🏄 را بزن و پشت کشتی اسکی روی آب کن؛ از روی موج بپر و بچرخ!',
];

// steps appended to the guide's «سرگرمی‌ها» tab: [icon, title, text]
export const MORE_GUIDE = [
  ['🎈', 'بالن هوای گرم', 'کنار بندر مرجان (🎈 روی نقشه) سوار بالن شو. دکمه‌ی 🔥 مشعل (Space) را نگه دار تا بالا بروی، رها کن تا آرام پایین بیایی. با جوی‌استیک پروانه‌ی کوچک بالن را بچرخان؛ باد هم هلت می‌دهد. ستاره‌های طلایی 🌟 آسمان را جمع کن و روی هر خشکی فرود بیا (🏝️ یا E).'],
  ['🐴', 'اسب‌سواری', 'کنار اصطبل‌ها (🐴 روی نقشه) با ✋ سوار اسب شو. با جوی‌استیک برو، 🐎 چهارنعل (Shift) تند می‌تازد و 🦘 پرش (Space) از موانع می‌پرد. از همه‌ی موانع میدان پشت‌سرهم بپر تا قهرمان شوی! با 🛑 (E) پیاده شو.'],
  ['🐋', 'تماشای نهنگ', 'در دریای باز و عمیق گاهی گله‌ی نهنگ‌ها کنار کشتی بالا می‌آیند (🐋 روی نقشه‌ی کوچک). نزدیکشان بمان تا پرش‌هایشان را ببینی و برایت آواز بخوانند و هدیه بدهند.'],
  ['🌪️', 'گردباد و گرداب', 'در طوفان گردبادهای دریایی راه می‌افتند؛ از آن‌ها دوری کن. اگر گرداب 🌀 کشتی‌ات را گرفت، بادبان را کامل باز کن و رو به بیرون فرمان بده!'],
  ['🦪', 'صید مروارید', 'کنار جزیره‌ی صدف، جزیره‌ی هلالی و جزیره‌ی لاک‌پشت‌ها صدف‌های مروارید کف دریا هستند. شنا کن، شیرجه 🤿 بزن و کنار صدف ✋ (E) را بزن. صدف‌ها روز بعد دوباره مروارید دارند.'],
  ['🔥', 'آتش ساحلی', 'شب روی ساحل شنی دکمه‌ی 🔥 (کلید N) را بزن. کنار آتش ماهی کباب کن 🍢، قصه‌ی ملوان‌ها را بشنو 📜، آواز بخوان 🎵 یا تا صبح بخواب 😴.'],
  ['🏄', 'اسکی روی آب', 'وقتی کشتی با بادبان باز تند می‌رود، روی عرشه 🏄 (کلید ۸) را بزن. با جوی‌استیک چپ و راست برو؛ از روی موج پشت کشتی که رد شوی می‌پری (یا 🦘). وسط هوا جوی‌استیک را نگه دار تا بچرخی و صاف فرود بیا. از حلقه‌های طلایی رد شو! ✖️ (E) برمی‌گردی روی عرشه.'],
  ['🎵', 'آواز ملوانی', 'روی عرشه 🎵 (کلید O) را بزن. وقتی دایره‌ها به خط رسیدند، روی ستون خودشان بزن (یا کلیدهای ← ↓ →). هر چه بهتر بخوانی ستاره‌ی بیشتری می‌گیری و خدمه کشتی را تندتر می‌برند!'],
];

// touch buttons: definitions, which modes show them, default places (in --u from bottom-right)
export const MORE_BTN = {
  burner: { i: '🔥', l: 'مشعل', size: 'big' }, vent: { i: '💨', l: 'دریچه' }, bLand: { i: '🏝️', l: 'پیاده شو' },
  hJump: { i: '🦘', l: 'پرش', size: 'big' }, gallop: { i: '🐎', l: 'چهارنعل' }, hOff: { i: '🛑', l: 'پیاده' },
  camp: { i: '🔥', l: 'آتش', size: 'small' }, shanty: { i: '🎵', l: 'آواز', size: 'small' },
  cook: { i: '🍢', l: 'کباب ماهی' }, sing: { i: '🎵', l: 'آواز' }, story: { i: '📜', l: 'قصه' }, sleep: { i: '😴', l: 'خواب' }, campOff: { i: '🚶', l: 'بلند شو', size: 'big' },
  shantyQuit: { i: '✖️', l: 'بس', size: 'small' },
  wakeboard: { i: '🏄', l: 'اسکی روی آب', size: 'small' }, bJump: { i: '🦘', l: 'پرش', size: 'big' }, boardOff: { i: '⛵', l: 'برگشت به عرشه' },
};
const MORE_MODES = {
  foot: ['camp'], ship: ['shanty', 'wakeboard'],
  balloon: ['burner', 'vent', 'bLand', 'cam'], horse: ['hJump', 'gallop', 'hOff', 'cam'],
  camp: ['campOff', 'cook', 'sing', 'story', 'sleep', 'cam'], shanty: ['shantyQuit'], board: ['bJump', 'boardOff', 'cam'],
};
const MORE_LAYOUT = {
  foot_camp: { r: 45, b: 31, s: 1 }, ship_shanty: { r: 41, b: 15.5, s: 1 },
  balloon_burner: { r: 3, b: 3, s: 1 }, balloon_vent: { r: 18, b: 3.5, s: 1 }, balloon_bLand: { r: 3.5, b: 18.5, s: 1 }, balloon_cam: { r: 4, b: 31, s: 1 },
  horse_hJump: { r: 3, b: 3, s: 1 }, horse_gallop: { r: 18, b: 3.5, s: 1 }, horse_hOff: { r: 3.5, b: 18.5, s: 1 }, horse_cam: { r: 4, b: 31, s: 1 },
  camp_campOff: { r: 3, b: 3, s: 1 }, camp_cook: { r: 18, b: 3.5, s: 1 }, camp_sing: { r: 3.5, b: 18.5, s: 1 }, camp_story: { r: 16, b: 17, s: 1 }, camp_sleep: { r: 30, b: 4, s: 1 }, camp_cam: { r: 4, b: 31, s: 1 },
  shanty_shantyQuit: { r: 3, b: 31, s: 1 },
  ship_wakeboard: { r: 50, b: 28, s: 1 }, // (the mast jump's place: that one needs a stopped ship, this one a fast one)
  board_bJump: { r: 3, b: 3, s: 1 }, board_boardOff: { r: 3.5, b: 18.5, s: 1 }, board_cam: { r: 4, b: 31, s: 1 },
};
// visibility predicates of the contextual buttons in the regular modes (filled in by the Fun system)
export const MORE_WHEN_KEYS = { foot_camp: 1, ship_shanty: 1, ship_wakeboard: 1 };
const when = {};
for (const k of Object.keys(MORE_WHEN_KEYS)) { const [m, id] = k.split('_'); when[k] = () => !!FUN_WHEN.fn?.(m, id); }

// desktop keys (only codes no other feature uses)
const MORE_KEYS = { KeyN: 'camp', KeyO: 'shanty', Digit4: 'cook', Digit5: 'sing', Digit6: 'story', Digit7: 'sleep', Digit8: 'wakeboard' };

let installed = false;
export function installMoreData() {
  if (installed) return; installed = true;
  for (const [id, it] of Object.entries(MORE_ITEMS)) if (!ITEMS[id]) ITEMS[id] = it;
  for (const a of MORE_ACHIEVEMENTS) if (!ACHIEVEMENTS.some((x) => x.id === a.id)) ACHIEVEMENTS.push(a);
  for (const t of MORE_TIPS) if (!TIPS.includes(t)) TIPS.push(t);
  for (const s of MORE_GUIDE) if (!FUN_GUIDE.some((x) => x[1] === s[1])) FUN_GUIDE.push(s);
  for (const [code, a] of Object.entries(MORE_KEYS)) if (!KEYMAP[code]) KEYMAP[code] = a;
  addButtons(MORE_BTN, MORE_MODES, MORE_LAYOUT, when);
}

// save data of the pack, kept under state.fun.more (validated on load: a damaged field falls back to its default)
export function moreDefaults() {
  return {
    balloon: { flights: 0, best: 0, stars: {} },
    horse: { rides: 0, dist: 0, courses: {}, best: {} },
    whale: { pods: 0, friends: 0 },
    storm: { dodged: 0, escapes: 0 },
    pearl: { opened: {}, found: {}, count: 0 },
    camp: { fires: 0, cooked: 0, sleeps: 0, stories: 0 },
    shanty: { songs: {}, plays: 0, buffUntil: 0 },
    wake: { rides: 0, best: 0 },
  };
}
// the pack's save record (created on first use, repaired on load)
export function moreOf(fun) { const f = fun.S; if (!isObj(f.more)) f.more = moreDefaults(); return f.more; }
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export function fixMore(m) {
  const d = moreDefaults(); if (!isObj(m)) return d;
  for (const k of Object.keys(d)) {
    const dv = d[k], v = isObj(m[k]) ? m[k] : {}; const out = {};
    for (const f of Object.keys(dv)) {
      const def = dv[f], x = v[f];
      if (typeof def === 'number') { const n = Number(x); out[f] = Number.isFinite(n) ? n : def; } else out[f] = isObj(x) ? x : {};
    }
    m[k] = out;
  }
  return m;
}
