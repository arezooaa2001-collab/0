// Data for the «سرگرمی‌ها» features (dolphin rides, paraglider, spyglass, metal detector, fireworks, wishes,
// target practice, ziplines): items, achievements, market stock, touch buttons and keys. installFunData()
// merges everything into the shared tables once, at module load (before the UI and systems are built).
import { ITEMS, ACHIEVEMENTS, TREASURE_TABLES, TIPS } from '../../world/data.js';
import { SELLS } from '../actions.js';
import { KEYMAP } from '../input.js';
import { addButtons } from '../../ui/touch.js';

export const FUN_ITEMS = {
  // gadgets: bought once, don't take cargo space
  spyglass: { name: 'دوربین شکاری', icon: '🔭', value: 120, rarity: 2, kind: 'tool', gadget: true, note: '🔭 با دکمه‌ی «دیدبانی» (کلید L) جزیره‌ها، گنج‌ها و حیوان‌های کمیاب را از دور ببین.' },
  detector: { name: 'فلزیاب', icon: '📡', value: 160, rarity: 2, kind: 'tool', gadget: true, note: '📡 روشنش کن (کلید Y)؛ هرچه بوقش تندتر شد، به گنج زیر خاک نزدیک‌تری!' },
  paraglider: { name: 'چتر پرواز', icon: '🪂', value: 220, rarity: 2, kind: 'tool', gadget: true, note: '🪂 از یک جای بلند بپر و وسط هوا دوباره دکمه‌ی پرش را بزن!' },
  // consumable
  fireworks: { name: 'فشفشه‌ی آتش‌بازی', icon: '🎆', value: 12, rarity: 1, kind: 'tool', note: '🎆 شب‌ها با دکمه‌ی آتش‌بازی (کلید U) هوا کن!' },
  // little things the metal detector finds
  oldCoin: { name: 'سکه‌ی قدیمی', icon: '🪙', value: 14, rarity: 1, kind: 'treasure' },
  brassKey: { name: 'کلید برنجی', icon: '🗝️', value: 26, rarity: 1, kind: 'treasure' },
  silverRing: { name: 'انگشتر نقره', icon: '💍', value: 48, rarity: 2, kind: 'treasure' },
  medal: { name: 'مدال ناخدا', icon: '🎖️', value: 40, rarity: 2, kind: 'treasure' },
  pocketWatch: { name: 'ساعت جیبی', icon: '⏱️', value: 75, rarity: 2, kind: 'treasure', museum: true },
  tinBoat: { name: 'قایق حلبی اسباب‌بازی', icon: '🛶', value: 32, rarity: 1, kind: 'treasure' },
};

export const FUN_ACHIEVEMENTS = [
  { id: 'dolphinRide', name: 'دوست دلفین', desc: 'سوار دلفین شو', icon: '🐬' },
  { id: 'dolphinFar', name: 'سوارکار دریا', desc: 'روی دلفین ۵۰۰ متر بتاز', icon: '🌊' },
  { id: 'glide1', name: 'پرنده‌ی کوچولو', desc: 'با چتر پرواز پرواز کن', icon: '🪂' },
  { id: 'glideFar', name: 'بال‌های باد', desc: 'در یک پرواز ۲۰۰ متر جلو برو', icon: '🦅' },
  { id: 'spyRare', name: 'چشم عقاب', desc: 'با دوربین شکاری یک حیوان کمیاب ببین', icon: '🔭' },
  { id: 'spyFar', name: 'دیده‌بان', desc: 'جزیره‌ای را از بیش از ۱۲۰۰ متر دورتر ببین', icon: '🏝️' },
  { id: 'detect1', name: 'بوق‌بوق!', desc: 'با فلزیاب یک گنج کوچک پیدا کن', icon: '📡' },
  { id: 'detect10', name: 'استاد فلزیاب', desc: '۱۰ گنج کوچک با فلزیاب پیدا کن', icon: '🗝️' },
  { id: 'firework1', name: 'آسمان رنگی', desc: 'اولین فشفشه‌ات را هوا کن', icon: '🎆' },
  { id: 'festival', name: 'مهمان جشن', desc: 'در جشن شبانه‌ی بندر شرکت کن', icon: '🏮' },
  { id: 'wish1', name: 'آرزوی اول', desc: 'برای یک شهاب آرزو کن', icon: '🌠' },
  { id: 'wish5', name: 'ستاره‌چین', desc: '۵ آرزو کن', icon: '✨' },
  { id: 'target1', name: 'تیرانداز تازه‌کار', desc: 'یک دور تمرین تیراندازی را تمام کن', icon: '🎯' },
  { id: 'targetPro', name: 'توپچی ماهر', desc: 'در تمرین تیراندازی ۲۵۰ امتیاز بگیر', icon: '🦆' },
  { id: 'zip1', name: 'ویــــژ!', desc: 'با زیپ‌لاین سُر بخور', icon: '🚡' },
  { id: 'zipAll', name: 'سلطان زیپ‌لاین', desc: 'همه‌ی زیپ‌لاین‌ها را امتحان کن', icon: '🎢' },
];

export const FUN_TIPS = [
  'نکته: وقتی شنا می‌کنی سوت بزن 🐬 تا یک دلفین مهربان سواریت بدهد!',
  'نکته: با چتر پرواز از بالای فانوس دریایی بپر و تا ساحل پرواز کن 🪂',
  'نکته: هر هفته یک شب جشن بزرگ در بندر مرجان برپاست 🏮🎆',
  'نکته: در شب‌های باران شهاب، روی ستاره‌ی دنباله‌دار بزن و آرزو کن 🌠',
  'نکته: کنار بندر میدان تمرین تیراندازی هست؛ اردک‌ها و بادکنک‌ها را بزن 🎯',
];

// steps for the guide's «سرگرمی‌ها» tab: [icon, title, text]
export const FUN_GUIDE = [
  ['🐬', 'سواری دلفین', 'وسط آب عمیق دکمه‌ی 🐬 سوت (کلید K) را بزن. با پرش 🐬 (Space) از روی موج بپر، با 💨 (Shift) تند برو و نزدیک ساحل یا کشتی با 🏝️ (G) پیاده شو.'],
  ['🪂', 'چتر پرواز', 'چتر را از بازار بخر. از یک جای بلند (فانوس دریایی یا صخره) بپر و وسط هوا دوباره پرش (Space) را بزن. روی کشتی هم دکمه‌ی 🪂 (کلید J) از بالای دکل پرواز می‌دهد. با جوی‌استیک بچرخ؛ باد هم هلت می‌دهد!'],
  ['🔭', 'دوربین شکاری', 'دکمه‌ی 🔭 دیدبانی (کلید L): با جوی‌استیک یا کشیدن انگشت نگاه کن، با ➕➖ یا دو انگشت (چرخ موس) بزرگ‌نمایی کن. گنج‌ها، جزیره‌ها و حیوان‌های کمیاب برچسب می‌گیرند.'],
  ['📡', 'فلزیاب', 'روی جزیره فلزیاب را روشن کن (کلید Y). بوق‌ها هرچه تندتر، گنج نزدیک‌تر! وقتی پشت‌سرهم بوق زد، حفاری کن ⛏️.'],
  ['🎆', 'آتش‌بازی و جشن', 'شب‌ها فشفشه هوا کن (کلید U). هر هفته یک شب، بندر مرجان جشن فانوس و آتش‌بازی دارد!'],
  ['🌠', 'باران شهاب', 'بعضی شب‌ها شهاب‌ها از آسمان می‌گذرند. روی شهاب بزن (یا کلید I) و آرزو کن؛ شاید آرزویت برآورده شود!'],
  ['🎯', 'تمرین تیراندازی', 'با کشتی کنار قایق 🎯 جلوی بندر مرجان برو و ✋ (کلید E) را بزن. در ۶۰ ثانیه اردک‌ها و بادکنک‌ها را با توپ بزن؛ اردک طلایی ۴۰ امتیاز دارد!'],
  ['🚡', 'زیپ‌لاین', 'در جنگل زمردین، جزیره‌ی میمون‌ها و کنار آتشفشان از سکو یا برج چوبی سوار زیپ‌لاین شو (✋ یا E). با 🙌 (Space) وسط راه رها کن!'],
];

// touch buttons: definitions, which modes show them, default places (in --u from bottom-right) and
// visibility predicates (`${mode}_${id}`) filled in by the Fun system once it exists
export const FUN_BTN = {
  whistle: { i: '🐬', l: 'سوت' },
  leap: { i: '🐬', l: 'پرش', size: 'big' }, boost: { i: '💨', l: 'سرعت' }, getoff: { i: '🏝️', l: 'پیاده' },
  fold: { i: '🪂', l: 'بستن چتر', size: 'big' }, mastJump: { i: '🪂', l: 'پرش از دکل', size: 'small' },
  spy: { i: '🔭', l: 'دیدبانی', size: 'small' }, spyIn: { i: '➕', l: 'نزدیک‌تر' }, spyOut: { i: '➖', l: 'دورتر' }, spyClose: { i: '✖️', l: 'بستن', size: 'big' },
  detector: { i: '📡', l: 'فلزیاب', size: 'small' }, firework: { i: '🎆', l: 'آتش‌بازی', size: 'small' },
  letgo: { i: '🙌', l: 'رها کن', size: 'big' },
};
const FUN_MODES = {
  foot: ['spy', 'detector', 'firework'], swim: ['whistle'], ship: ['interact', 'spy', 'firework', 'mastJump'],
  ride: ['leap', 'boost', 'getoff', 'cam'], glide: ['fold', 'cam'], zip: ['letgo', 'cam'], spy: ['spyClose', 'spyIn', 'spyOut'],
};
const FUN_LAYOUT = {
  foot_spy: { r: 15, b: 31, s: 1 }, foot_detector: { r: 25, b: 31, s: 1 }, foot_firework: { r: 35, b: 31, s: 1 },
  swim_whistle: { r: 30, b: 4, s: 1 },
  ship_interact: { r: 41, b: 15.5, s: 1 }, ship_spy: { r: 16, b: 31, s: 1 }, ship_firework: { r: 40, b: 28, s: 1 }, ship_mastJump: { r: 50, b: 28, s: 1 },
  ride_leap: { r: 3, b: 3, s: 1 }, ride_boost: { r: 18, b: 3.5, s: 1 }, ride_getoff: { r: 3.5, b: 18.5, s: 1 }, ride_cam: { r: 4, b: 31, s: 1 },
  glide_fold: { r: 3, b: 3, s: 1 }, glide_cam: { r: 4, b: 31, s: 1 },
  zip_letgo: { r: 3, b: 3, s: 1 }, zip_cam: { r: 4, b: 31, s: 1 },
  spy_spyClose: { r: 3, b: 3, s: 1 }, spy_spyIn: { r: 3.5, b: 18.5, s: 1 }, spy_spyOut: { r: 16, b: 17, s: 1 },
};
// predicates read FUN_WHEN.fn (set by the Fun system) so buttons start hidden until relevant
export const FUN_WHEN = { fn: null };
const when = {};
for (const m of ['foot', 'swim', 'ship']) for (const id of FUN_MODES[m]) when[`${m}_${id}`] = () => !!FUN_WHEN.fn?.(m, id);

// desktop keys (only free keys; never steal one another feature already uses)
const FUN_KEYS = { KeyK: 'whistle', KeyL: 'spy', KeyY: 'detector', KeyU: 'firework', KeyI: 'wish', Equal: 'spyIn', NumpadAdd: 'spyIn', Minus: 'spyOut', NumpadSubtract: 'spyOut' };

// every detector spot holds a few coins, old coins and one keepsake (weighted: common ones appear more often)
export const TRINKETS = ['brassKey', 'tinBoat', 'brassKey', 'medal', 'tinBoat', 'silverRing', 'pocketWatch'];
const trinketTable = (id) => [['gold', 8, 30], ['oldCoin', 1, 2], [id, 1, 1]];

let installed = false;
export function installFunData() {
  if (installed) return; installed = true;
  for (const [id, it] of Object.entries(FUN_ITEMS)) if (!ITEMS[id]) ITEMS[id] = it;
  for (const a of FUN_ACHIEVEMENTS) if (!ACHIEVEMENTS.some((x) => x.id === a.id)) ACHIEVEMENTS.push(a);
  for (const id of TRINKETS) if (!TREASURE_TABLES['trinket_' + id]) TREASURE_TABLES['trinket_' + id] = trinketTable(id);
  for (const t of FUN_TIPS) if (!TIPS.includes(t)) TIPS.push(t);
  const stock = ['fireworks', 'spyglass', 'detector', 'paraglider'];
  for (const p of ['port', 'port2']) if (SELLS[p]) for (const id of stock) if (!SELLS[p].includes(id)) SELLS[p].push(id);
  for (const [code, a] of Object.entries(FUN_KEYS)) if (!KEYMAP[code]) KEYMAP[code] = a;
  addButtons(FUN_BTN, FUN_MODES, FUN_LAYOUT, when);
}

export function funDefaults() {
  return {
    tips: {}, dolphinDist: 0, dolphinRides: 0, glides: 0, glideBest: 0, spied: {}, spyRare: {}, detFound: 0,
    fwLaunched: 0, festivalDay: 0, wishes: 0, wishDay: 0, wishN: 0, targetBest: 0, targetRounds: 0, zips: {},
  };
}
