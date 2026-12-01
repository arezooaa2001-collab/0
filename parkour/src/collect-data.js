// دادهٔ «گنجینه»: کلید و صندوقچه، آلبوم برچسب، لقب‌ها و تورنمنت هفتگی (دادهٔ خالص؛ منطق در collect-logic.js)
import { STORY_CHAPTERS } from './story-data.js';

// ───────────── کمیابی (رنگ کارت‌ها، گرد برچسب و هزینهٔ ساختن) ─────────────
// dust = گرد برچسبِ تکراری · craft = هزینهٔ ساختن برچسبی که نداری
export const RARITY = {
  common: { name: 'معمولی', color: '#cfd6e6', dust: 5, craft: 40 },
  rare: { name: 'کمیاب', color: '#4da3ff', dust: 12, craft: 100 },
  epic: { name: 'حماسی', color: '#b36bff', dust: 30, craft: 250 },
  legendary: { name: 'افسانه‌ای', color: '#ffc93d', dust: 80, craft: 600 },
};
export const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary'];
// نام کمیابی آیتم‌های ظاهری (COSMETICS) ← شناسهٔ کمیابی این‌جا
export const COSMETIC_RARITY = { 'معمولی': 'common', 'کمیاب': 'rare', 'حماسی': 'epic', 'افسانه‌ای': 'legendary' };

// ───────────── کلید و صندوقچه ─────────────
// coins = ضریب «پاداش پایهٔ یک مسابقه» (۱۰ + ۱٫۲۵ × بالاترین مرحله) تا سیل سکه نشود؛ بقیه احتمال‌اند.
// weights = وزن کمیابی برچسب‌ها · rarePlus = برچسب اول دست‌کم کمیاب · cosmetic = آیتم ظاهری فروشگاه (کمیاب/حماسی)
export const CHESTS = {
  wood: {
    name: 'صندوقچهٔ چوبی', key: 'کلید مسی', color: '#d08a4a', glow: '#ffb36b',
    coins: [0.3, 0.5], stickers: 1, extraSticker: 0.3, token: 0.1, insight: 0, insightN: [0, 0], cosmetic: 0, dust: [0, 0],
    weights: { common: 70, rare: 25, epic: 5, legendary: 0.6 },
  },
  silver: {
    name: 'صندوقچهٔ نقره‌ای', key: 'کلید نقره‌ای', color: '#dfe8f5', glow: '#9fd8ff',
    coins: [0.6, 0.9], stickers: 2, extraSticker: 0.3, token: 0.3, insight: 0.25, insightN: [1, 1], cosmetic: 0, dust: [5, 15],
    weights: { common: 50, rare: 36, epic: 12, legendary: 2 },
  },
  gold: {
    name: 'صندوقچهٔ طلایی', key: 'کلید طلایی', color: '#ffd23d', glow: '#fff07a',
    coins: [1.2, 1.8], stickers: 3, extraSticker: 0, token: 0.6, insight: 1, insightN: [1, 2], cosmetic: 0.25, dust: [15, 30], rarePlus: true,
    weights: { common: 30, rare: 42, epic: 22, legendary: 6 },
  },
};
export const CHEST_IDS = ['wood', 'silver', 'gold'];
// کلید فقط در حدود یک‌سوم مسیرها؛ در روز حداکثر perDay کلید (مزرعهٔ کلید نشود)
export const KEYS = { rate: 0.34, perDay: 5, seenCap: 150, pickR: 1.3 };

// ───────────── آلبوم برچسب ─────────────
// how (اختیاری) = راه گرفتن بدون صندوقچه: { stat, gte } آمار · { theme } پایان مسابقه در آن محیط ·
// { story } شکست رویارویی پایانی آن فصل داستان · { season } پایان مسابقه در آن فصل سال.
// برچسب‌های بدون how فقط از صندوقچه می‌آیند. svg = نقش ساده به‌جای ایموجی.
export const ALBUM_PAGES = [
  { id: 'rivals', name: 'رقیب‌ها', icon: '🏃', title: 'friends' },
  { id: 'worlds', name: 'جهان‌ها', icon: '🌍', title: 'globetrotter' },
  { id: 'persia', name: 'شهرهای ایرانی', icon: '🕌', title: 'citywalker' },
  { id: 'obstacles', name: 'موانع', icon: '🚧', title: 'breaker' },
  { id: 'moves', name: 'حرکت‌ها', icon: '🤸', title: 'mover' },
  { id: 'bosses', name: 'غول‌ها', icon: '👹', title: 'bosshunter' },
  { id: 'seasons', name: 'فصل‌ها', icon: '🍂', title: 'fourseasons' },
];

const BOSS_CAPS = [
  'سال‌ها کاشی‌های گنبد را پایید؛ حالا آرام سر جایش نشسته.',
  'طوفانی که آخر کار فقط یک نسیم خنک بود.',
  'کوکش درست وقتی تمام شد که داشت به تو می‌رسید.',
  'پل لرزید و ترک برداشت، ولی پای دونده نلرزید.',
  'مه کنار رفت و چراغ بزرگ اوج دوباره روشن شد.',
];

export const STICKERS = [
  // رقیب‌ها
  { id: 'rv_arsham', page: 'rivals', icon: '😎', name: 'آرشام', rarity: 'rare', cap: 'هنوز به آینه می‌گوید سریع‌ترین دوندهٔ شهر است.' },
  { id: 'rv_nika', page: 'rivals', icon: '🌸', name: 'نیکا', rarity: 'common', cap: 'هر بار که بیفتی، اولین نفری است که تشویقت می‌کند.' },
  { id: 'rv_bardia', page: 'rivals', icon: '🤪', name: 'بردیا', rarity: 'common', cap: 'رکورددار افتادن، ولی رکورددار خندیدن هم هست!' },
  { id: 'rv_kian', page: 'rivals', icon: '🧘', name: 'کیان', rarity: 'rare', cap: 'قبل از پرش سه نفس عمیق، بعد یک فرود بی‌نقص.' },
  { id: 'rv_taraneh', page: 'rivals', icon: '🔥', name: 'ترانه', rarity: 'epic', cap: 'کری‌خوانی‌اش از دویدنش هم تندتر است.' },
  { id: 'rv_melika', page: 'rivals', icon: '🌱', name: 'ملیکا', rarity: 'common', cap: 'آرام می‌آید، مؤدب تشکر می‌کند و یک روز همه را جا می‌گذارد.' },
  { id: 'rv_win', page: 'rivals', icon: '🥇', name: 'سکوی اول', rarity: 'common', cap: 'اولین باری که همه پشت سرت بودند.', how: { stat: 'wins', gte: 1 } },
  { id: 'rv_duel', page: 'rivals', icon: '⚔️', name: 'تن‌به‌تن', rarity: 'rare', cap: 'یک مسیر، دو دونده و فقط یک لبخند پیروزی.', how: { stat: 'duelWins', gte: 1 } },
  // جهان‌ها
  { id: 'wd_sunset', page: 'worlds', icon: '🌇', name: 'غروب طلایی', rarity: 'common', cap: 'هر پرش، سایه‌ات را تا افق دراز می‌کند.', how: { theme: 'sunset' } },
  { id: 'wd_neon', page: 'worlds', icon: '🌃', name: 'شهر نئونی', rarity: 'common', cap: 'تابلوهای نئونی هم برای پرش‌هایت چشمک می‌زنند.', how: { theme: 'neon' } },
  { id: 'wd_morning', page: 'worlds', icon: '🌤️', name: 'آسمان صبح', rarity: 'common', cap: 'هوای تازه، بام‌های تمیز و یک صبحانهٔ نخورده.', how: { theme: 'morning' } },
  { id: 'wd_desert', page: 'worlds', icon: '🏜️', name: 'دره کویر', rarity: 'rare', cap: 'شن توی کفشت است، ولی چشمت به خط پایان.', how: { theme: 'desert' } },
  { id: 'wd_frozen', page: 'worlds', icon: '🏔️', name: 'قله‌های یخی', rarity: 'rare', cap: 'لیز خوردن هم این‌جا یک جور حرکت نمایشی است.', how: { theme: 'frozen' } },
  { id: 'wd_volcano', page: 'worlds', icon: '🌋', name: 'آتشفشان', rarity: 'epic', cap: 'زمین داغ است؛ پس زیاد رویش نمان!', how: { theme: 'volcano' } },
  { id: 'wd_space', page: 'worlds', icon: '🛰️', name: 'ایستگاه فضایی', rarity: 'epic', cap: 'جاذبه همان جاذبه است، ولی منظره پر از ستاره.', how: { theme: 'space' } },
  { id: 'wd_forest', page: 'worlds', icon: '🌲', name: 'جنگل جادویی', rarity: 'epic', cap: 'درخت‌ها پچ‌پچ می‌کنند: این یکی خیلی تند می‌دود!', how: { theme: 'forest' } },
  { id: 'wd_tropic', page: 'worlds', icon: '🏝️', name: 'جزیرهٔ استوایی', rarity: 'epic', cap: 'نارگیل‌ها تماشا می‌کنند؛ سعی کن توی آب نیفتی.', how: { theme: 'tropic' } },
  { id: 'wd_synth', page: 'worlds', icon: '🌆', name: 'سایبر سانست', rarity: 'legendary', cap: 'موسیقی رترو، خورشید بنفش و پرش‌هایی که تمام نمی‌شوند.', how: { theme: 'synth' } },
  // شهرهای ایرانی
  { id: 'ps_turquoise', page: 'persia', icon: '🕌', name: 'شهر فیروزه‌ای', rarity: 'common', cap: 'گنبدها آن‌قدر آبی‌اند که آسمان حسودی‌اش می‌شود.', how: { theme: 'persia1' } },
  { id: 'ps_windcatcher', page: 'persia', icon: '🌬️', name: 'شهر بادگیرها', rarity: 'rare', cap: 'بادگیرها شهر را خنک می‌کنند، تو داغ می‌دوی.', how: { theme: 'persia2' } },
  { id: 'ps_bazaar', page: 'persia', icon: '🏮', name: 'بازار سرپوشیده', rarity: 'rare', cap: 'از روی سقف بازار هم بوی زعفران می‌آید.', how: { theme: 'persia3' } },
  { id: 'ps_bridge', page: 'persia', icon: '🌉', name: 'پل‌های آجری', rarity: 'epic', cap: 'هر طاق یک پرش، هر پرش یک قصه.', how: { theme: 'persia4' } },
  { id: 'ps_garden', page: 'persia', icon: '🌷', name: 'باغ ایرانی', rarity: 'epic', cap: 'حوض، سرو و دونده‌ای که از روی جوی می‌پرد.', how: { theme: 'persia5' } },
  { id: 'ps_tile', page: 'persia', icon: '🔷', name: 'کاشی معرق', rarity: 'common', cap: 'هزار تکهٔ کوچک کنار هم، مثل یک اجرای بی‌نقص.' },
  { id: 'ps_samovar', page: 'persia', icon: '🫖', name: 'سماور جوشان', rarity: 'common', cap: 'قبل از مسابقه یک چای، بعد از رکورد دو تا.' },
  { id: 'ps_pomegranate', page: 'persia', svg: 'pomegranate', name: 'انار دانه‌دانه', rarity: 'rare', cap: 'هر دانه‌اش یک سکه، اگر از من بپرسی.' },
  { id: 'ps_carpet', page: 'persia', icon: '🧶', name: 'قالیچهٔ پرنده', rarity: 'rare', cap: 'اگر واقعاً پرواز می‌کرد، میانبر لازم نبود!' },
  { id: 'ps_lantern', page: 'persia', icon: '🪔', name: 'فانوس مسی', rarity: 'epic', cap: 'نور کوچکی که راه بام‌ها را نشانت می‌دهد.' },
  // موانع
  { id: 'ob_laser', page: 'obstacles', icon: '🚨', name: 'لیزر سرخ', rarity: 'rare', cap: 'تا خاموش شد بدو؛ تا روشن شد صبر کن.' },
  { id: 'ob_hammer', page: 'obstacles', icon: '🔨', name: 'چکش غول', rarity: 'rare', cap: 'تیک‌تاک می‌کند و منتظر یک دوندهٔ عجول است.' },
  { id: 'ob_sweeper', page: 'obstacles', icon: '🧹', name: 'جاروی چرخان', rarity: 'common', cap: 'همه‌چیز را جارو می‌کند، جز کسی که به‌موقع بپرد.' },
  { id: 'ob_crumble', page: 'obstacles', icon: '🪨', name: 'سکوی ترک‌خورده', rarity: 'common', cap: 'دو ثانیه فرصت داری؛ یکی‌اش را هم هدر نده.' },
  { id: 'ob_blink', page: 'obstacles', icon: '💡', name: 'سکوی چشمک‌زن', rarity: 'rare', cap: 'الان هست، الان نیست؛ ریتمش را بگیر.' },
  { id: 'ob_spinner', page: 'obstacles', icon: '🌀', name: 'صفحهٔ چرخان', rarity: 'common', cap: 'سرگیجهٔ رایگان، با هر دور.' },
  { id: 'ob_ice', page: 'obstacles', icon: '🧊', name: 'یخ لغزنده', rarity: 'rare', cap: 'ترمز؟ این‌جا ترمز معنی ندارد.' },
  { id: 'ob_conveyor', page: 'obstacles', icon: '🛤️', name: 'تسمهٔ نقاله', rarity: 'common', cap: 'زمین زیر پایت هم دارد با تو مسابقه می‌دهد.' },
  { id: 'ob_bounce', page: 'obstacles', icon: '🟢', name: 'پد پرتاب', rarity: 'common', cap: 'فنری که آدم را تا ابرها می‌فرستد.' },
  { id: 'ob_gauntlet', page: 'obstacles', icon: '☄️', name: 'دالان کابوس', rarity: 'legendary', cap: 'همهٔ موانع یک‌جا؛ فقط برای دونده‌های نترس.' },
  // حرکت‌ها
  { id: 'mv_wall', page: 'moves', icon: '🦎', name: 'دیواردو', rarity: 'rare', cap: 'جاذبه یک لحظه چشمش را بست.', how: { stat: 'wallruns', gte: 1 } },
  { id: 'mv_grapple', page: 'moves', icon: '🪝', name: 'قلاب‌انداز', rarity: 'epic', cap: 'یک طناب، یک نقطهٔ نورانی و یک پرواز.', how: { stat: 'grapples', gte: 1 } },
  { id: 'mv_zip', page: 'moves', icon: '🚡', name: 'سیم‌سوار', rarity: 'rare', cap: 'سریع‌ترین راه پایین رفتن، با کمترین زحمت.', how: { stat: 'ziplines', gte: 1 } },
  { id: 'mv_swing', page: 'moves', icon: '🐒', name: 'تاب‌باز', rarity: 'rare', cap: 'جلو، عقب، جلو… و رها!', how: { stat: 'swings', gte: 1 } },
  { id: 'mv_hang', page: 'moves', icon: '🧗', name: 'آویزان', rarity: 'common', cap: 'لبه را گرفتی؛ حالا خودت را بالا بکش.', how: { stat: 'hangs', gte: 1 } },
  { id: 'mv_roll', page: 'moves', icon: '🔄', name: 'غلت نجات', rarity: 'common', cap: 'فرود سخت؟ یک غلت و انگار نه انگار.', how: { stat: 'rolls', gte: 1 } },
  { id: 'mv_vault', page: 'moves', icon: '🚧', name: 'پرش از مانع', rarity: 'common', cap: 'مانع؟ کدام مانع؟', how: { stat: 'vaults', gte: 1 } },
  { id: 'mv_flip', page: 'moves', icon: '🤸', name: 'اولین پشتک', rarity: 'common', cap: 'دنیا یک دور کامل چرخید، تو هم!', how: { stat: 'tricks', gte: 1 } },
  { id: 'mv_perfect', page: 'moves', icon: '✨', name: 'فرود بی‌نقص', rarity: 'common', cap: 'پاها دقیقاً همان‌جا که باید.', how: { stat: 'tricksPerfect', gte: 1 } },
  { id: 'mv_over', page: 'moves', icon: '🚀', name: 'فوق‌سرعت', rarity: 'rare', cap: 'نوار جریان پر شد و باد پشت سرت جا ماند.', how: { stat: 'overdrives', gte: 1 } },
  // غول‌ها (پنج غول داستان از story-data)
  { id: 'bs_robot', page: 'bosses', icon: '🤖', name: 'ربات غول‌پیکر', rarity: 'epic', cap: 'قدم‌هایش زمین را می‌لرزاند، ولی تو زودتر رسیدی.', how: { stat: 'bossWins', gte: 1 } },
  { id: 'bs_drone', page: 'bosses', icon: '🛸', name: 'پهپاد تعقیب‌گر', rarity: 'rare', cap: 'تمام مسیر پشت سرت وزوز کرد و دستش نرسید.', how: { stat: 'chaseWins', gte: 1 } },
  ...STORY_CHAPTERS.map((ch, i) => ({ id: `bs_${ch.id}`, page: 'bosses', icon: ch.boss.icon, name: ch.boss.name, rarity: i === STORY_CHAPTERS.length - 1 ? 'legendary' : 'epic', cap: BOSS_CAPS[i] || '', how: { story: ch.id } })),
  // فصل‌ها: فصل سال (تقویم شمسی) و محیط‌های ویژهٔ فصل
  { id: 'sn_spring', page: 'seasons', icon: '🌸', name: 'بهار', rarity: 'common', cap: 'شکوفه‌ها هم برای پرش‌هایت دست می‌زنند.', how: { season: 'spring' } },
  { id: 'sn_summer', page: 'seasons', icon: '☀️', name: 'تابستان', rarity: 'common', cap: 'بام‌ها داغ‌اند؛ پس تندتر بدو!', how: { season: 'summer' } },
  { id: 'sn_autumn', page: 'seasons', icon: '🍁', name: 'پاییز', rarity: 'common', cap: 'برگ‌ها می‌ریزند و تو بالا می‌روی.', how: { season: 'autumn' } },
  { id: 'sn_winter', page: 'seasons', icon: '❄️', name: 'زمستان', rarity: 'common', cap: 'نفست بخار می‌شود و رکوردت می‌شکند.', how: { season: 'winter' } },
  { id: 'sn_nowruz', page: 'seasons', icon: '🌱', name: 'بهار نوروزی', rarity: 'epic', cap: 'سبزه گره زدی، رکورد هم زدی!', how: { theme: 'nowruz' } },
  { id: 'sn_desert', page: 'seasons', icon: '🍉', name: 'تابستان کویر', rarity: 'epic', cap: 'یک قاچ هندوانه بعد از دویدن روی تپه‌های شن.', how: { theme: 'summer' } },
  { id: 'sn_yalda', page: 'seasons', icon: '🕯️', name: 'شب یلدا', rarity: 'epic', cap: 'بلندترین شب سال، کوتاه‌ترین زمان تو.', how: { theme: 'yalda' } },
  { id: 'sn_snow', page: 'seasons', icon: '⛄', name: 'زمستان برفی', rarity: 'epic', cap: 'آدم‌برفی‌ها هم برایت کلاه از سر برداشتند.', how: { theme: 'winter' } },
];
// جایزهٔ کامل کردن هر صفحه (سکه = ضریب پاداش پایهٔ مسابقه) و کل آلبوم
export const PAGE_REWARD = { coins: 3, insight: 2 };
export const ALBUM_REWARD = { coins: 8, insight: 5, cosmetic: 'epic' };

// ───────────── لقب‌ها ─────────────
// cond: { def } همیشه باز · { stat, gte } آمار · { prestige } تولد دوباره · { page } صفحهٔ کامل آلبوم ·
// { album } کل آلبوم · { story } پایان فصل داستان (لقب همان جایزهٔ داستان است)
export const TITLES = [
  { id: 'rookie', icon: '🐣', name: 'دوندهٔ تازه‌نفس', cond: { def: true } },
  { id: 'wallking', icon: '🧱', name: 'سلطان دیواردوی', cond: { stat: 'wallruns', gte: 250 } },
  { id: 'dronehunter', icon: '🛸', name: 'شکارچی پهپاد', cond: { stat: 'chaseWins', gte: 5 } },
  { id: 'flipking', icon: '🌀', name: 'سلطان پشتک', cond: { stat: 'tricks', gte: 1000 } },
  { id: 'perfect', icon: '💯', name: 'کمال‌گرا', cond: { stat: 'tricksPerfect', gte: 500 } },
  { id: 'spider', icon: '🕸️', name: 'عنکبوت شهر', cond: { stat: 'grapples', gte: 100 } },
  { id: 'tarzan', icon: '🌴', name: 'تارزان', cond: { stat: 'swings', gte: 100 } },
  { id: 'cable', icon: '🚡', name: 'سیم‌سوار', cond: { stat: 'ziplines', gte: 100 } },
  { id: 'giantslayer', icon: '⚔️', name: 'غول‌کش', cond: { stat: 'bossWins', gte: 3 } },
  { id: 'champ', icon: '🎖️', name: 'قهرمان محله', cond: { stat: 'wins', gte: 50 } },
  { id: 'unbeatable', icon: '👑', name: 'شکست‌ناپذیر', cond: { stat: 'wins', gte: 200 } },
  { id: 'gravity', icon: '🍂', name: 'رفیق جاذبه', cond: { stat: 'falls', gte: 100 } },
  { id: 'tireless', icon: '🔋', name: 'خستگی‌ناپذیر', cond: { stat: 'levelsCompleted', gte: 200 } },
  { id: 'loyal', icon: '🔥', name: 'همیشه‌حاضر', cond: { stat: 'loginStreak', gte: 7 } },
  { id: 'challenger', icon: '🎯', name: 'چالش‌باز', cond: { stat: 'dailyDone', gte: 10 } },
  { id: 'seeker', icon: '🗝️', name: 'گنج‌یاب', cond: { stat: 'keysFound', gte: 25 } },
  { id: 'goldkey', icon: '🔑', name: 'کلیددار طلایی', cond: { stat: 'keysGold', gte: 5 } },
  { id: 'collector', icon: '📒', name: 'کلکسیونر', cond: { stat: 'stickers', gte: 30 } },
  { id: 'clock', icon: '⏱️', name: 'ساعت‌ساز', cond: { stat: 'splitRecords', gte: 10 } },
  { id: 'weekchamp', icon: '🏆', name: 'قهرمان هفته', cond: { stat: 'tourWins', gte: 1 } },
  { id: 'leaguelegend', icon: '💠', name: 'اسطورهٔ لیگ', cond: { stat: 'tourLeague', gte: 4 } },
  { id: 'phoenix', icon: '🪶', name: 'ققنوس', cond: { prestige: 1 } },
  { id: 'starborn', icon: '🌟', name: 'ستاره‌زاد', cond: { prestige: 5 } },
  { id: 'friends', icon: '🤝', name: 'یار همیشگی', cond: { page: 'rivals' } },
  { id: 'globetrotter', icon: '🌍', name: 'جهانگرد', cond: { page: 'worlds' } },
  { id: 'citywalker', icon: '🕌', name: 'شهرگرد', cond: { page: 'persia' } },
  { id: 'breaker', icon: '🚧', name: 'مانع‌شکن', cond: { page: 'obstacles' } },
  { id: 'mover', icon: '🤸', name: 'استاد حرکت', cond: { page: 'moves' } },
  { id: 'bosshunter', icon: '👹', name: 'غول‌شکار', cond: { page: 'bosses' } },
  { id: 'fourseasons', icon: '🍃', name: 'چهارفصل', cond: { page: 'seasons' } },
  { id: 'albumlegend', icon: '📚', name: 'افسانهٔ آلبوم', cond: { album: true } },
  ...STORY_CHAPTERS.filter((ch) => ch.reward && ch.reward.title).map((ch) => ({ id: `story_${ch.id}`, icon: ch.boss.icon, name: ch.reward.title, cond: { story: ch.id } })),
];

// ───────────── تورنمنت هفتگی ─────────────
// مسیر فقط از هفتهٔ ISO ساخته می‌شود. هر روز runsPerDay شروع «رسمی» است؛ بقیه تمرین.
// ۲۰ حریف مجازی با زمان‌هایی بر پایهٔ زمان سازندهٔ مسیر (devTime) × ضریب لیگ؛ promote نفر اول صعود و demote نفر آخر سقوط.
export const TOURNEY = { levels: [25, 140], modes: [['forward', 3], ['down', 1], ['up', 1]], runsPerDay: 3, opponents: 20, promote: 5, demote: 5, unlockLevel: 10, histCap: 8 };
// pace = بازهٔ ضریب زمان حریف‌ها نسبت به زمان سازنده · chest = صندوقچهٔ پایهٔ پایان هفته (۰ چوبی، ۱ نقره‌ای، ۲ طلایی)
export const LEAGUES = [
  { id: 'bronze', name: 'لیگ برنز', icon: '🥉', color: '#e0915a', pace: [1.45, 2.3], chest: 0 },
  { id: 'silver', name: 'لیگ نقره', icon: '🥈', color: '#d9e2ee', pace: [1.32, 1.95], chest: 0 },
  { id: 'gold', name: 'لیگ طلا', icon: '🥇', color: '#ffc93d', pace: [1.2, 1.7], chest: 1 },
  { id: 'diamond', name: 'لیگ الماس', icon: '💎', color: '#7af2ff', pace: [1.1, 1.45], chest: 1 },
  { id: 'legend', name: 'لیگ افسانه', icon: '👑', color: '#ff3dd9', pace: [1.03, 1.28], chest: 2 },
];
// نام حریف‌های مجازی (رقبای همیشگی هم با ضریب مهارتشان در جدول‌اند)
export const OPPONENT_NAMES = ['سارا', 'پویا', 'رها', 'امید', 'مهسا', 'آرمان', 'یاسمن', 'سینا', 'نگار', 'کاوه', 'آیدا', 'بهراد', 'شیدا', 'رامین', 'الناز', 'پارسا', 'هستی', 'سامان', 'دلارا', 'فرهاد', 'مانی', 'غزل', 'نیما', 'پریا', 'آرین', 'سپیده', 'کامران', 'لیلا', 'بابک', 'شیرین', 'مهتاب', 'نسیم', 'آرتین', 'ژینا', 'ترمه', 'فرزین'];
