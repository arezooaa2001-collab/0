// دادهٔ بخش اجتماعی (مربی، مسیر از روی متن، شکلک‌ها، رقبا، صدا) — دادهٔ خالص بدون import
// جای‌نگهدارها: {player} = نام بازیکن، {me} = نام ربات

// نام فارسی هر سگمنت level.js (برای مربی، پیش‌نمایش مسیر و پرامپت Claude)
export const SEGMENT_FA = {
  start: 'شروع',
  finish: 'خط پایان',
  hop: 'سکوهای پرشی',
  stairs: 'پله‌ها',
  pillars: 'ستون‌ها',
  turn: 'پیچ‌ها',
  moverX: 'سکوهای متحرک',
  beam: 'تیرهای باریک',
  moverZ: 'سکوهای رفت‌وبرگشتی',
  crumble: 'سکوهای فروریز',
  elevator: 'آسانسورها',
  bounce: 'فنرها',
  slidebar: 'میله‌های سُر',
  wallrun: 'دیواردوی',
  sweeper: 'جاروهای چرخان',
  conveyor: 'نوار نقاله',
  lasers: 'لیزرها',
  blink: 'سکوهای چشمک‌زن',
  hammers: 'چکش‌ها',
  spinner: 'سکوهای چرخان',
  ice: 'سکوهای یخی',
  gauntlet: 'دالان ترکیبی',
  vaults: 'موانع کوتاه',
  ledges: 'لبه‌های آویزان',
  swingbar: 'میله‌های تاب',
  zipline: 'زیپ‌لاین',
  grapple: 'قلاب',
  speedpad: 'پدهای سرعت',
  rail: 'ریل‌ها',
  updraft: 'فن‌های هوا',
  portal: 'دروازه‌های جادویی',
};

// توضیح کوتاه انگلیسی هر سگمنت برای پرامپت ساخت مسیر
export const SEGMENT_EN = {
  hop: 'simple platform jumps', stairs: 'stair-like rising platforms', pillars: 'narrow pillar tops', turn: 'curving path',
  moverX: 'sideways moving platforms', beam: 'thin balance beams', moverZ: 'back-and-forth moving platforms', crumble: 'crumbling platforms',
  elevator: 'elevator platforms', bounce: 'bounce pads', slidebar: 'bars to slide under', wallrun: 'wall-run walls',
  sweeper: 'spinning sweeper bars', conveyor: 'conveyor belts', lasers: 'timed laser gates', blink: 'blinking platforms',
  hammers: 'swinging hammers', spinner: 'rotating platforms', ice: 'slippery ice', gauntlet: 'hard combo (mover + crumble + long jump)',
  vaults: 'low obstacles to vault', ledges: 'high ledges to hang and climb', swingbar: 'swing bars', zipline: 'ziplines', grapple: 'grapple hook points',
  speedpad: 'speed pads before long jumps', rail: 'metal grind rails', updraft: 'updraft fans that lift you', portal: 'paired teleport portals',
};

export const ORDINALS = ['', 'اولین', 'دومین', 'سومین', 'چهارمین', 'پنجمین', 'ششمین', 'هفتمین', 'هشتمین', 'نهمین', 'دهمین'];

// سختی و طول برحسب واژه‌های LEVEL_FROM_TEXT
export const DIFF_VALUE = { easy: 0.12, normal: 0.38, hard: 0.62, insane: 0.85 };
export const LENGTH_VALUE = { short: 0.6, medium: 1, long: 1.6 };
export const DIFF_LABELS = [[0.25, 'آسان'], [0.5, 'معمولی'], [0.75, 'سخت'], [2, 'جهنمی']];
// سگمنت‌های همیشه‌مجاز که کنار سگمنت‌های خواسته‌شده می‌آیند (بر اساس سختی)
export const FILLERS = [
  [0.3, ['hop', 'stairs', 'turn', 'pillars']],
  [0.6, ['hop', 'pillars', 'turn', 'moverX', 'beam']],
  [2, ['hop', 'pillars', 'beam', 'moverX', 'crumble', 'moverZ']],
];
export const NIGHT_THEMES = ['neon', 'synth', 'space'];

// واژه‌های اضافه برای محیط‌هایی که شاید بعداً به THEMES اضافه شوند (فقط اگر وجود داشته باشند اعمال می‌شوند)
export const EXTRA_TEXT_KEYWORDS = [
  { keywords: ['ایرانی', 'گنبد', 'کاشی', 'فیروزه', 'اصفهان', 'persian', 'iran', 'isfahan'], params: { theme: 'persia1' } },
  { keywords: ['بادگیر', 'یزد', 'کاهگل', 'yazd'], params: { theme: 'persia2' } },
  // زیست‌بوم‌های ۵.۰
  { keywords: ['ویران', 'ویرانه', 'خرابه', 'آخرالزمان', 'آخر الزمان', 'متروکه', 'ruins', 'ruined', 'apocalypse', 'wasteland'], params: { theme: 'ruins' } },
  { keywords: ['قلعه', 'قصر', 'دژ', 'فانتزی', 'افسانه', 'castle', 'fantasy', 'kingdom'], params: { theme: 'skycastle' } },
  { keywords: ['سیاره', 'سیارک', 'شهاب', 'planets', 'asteroid'], params: { theme: 'planets' } },
];

export const TEXT_EXAMPLES = [
  'یه مسیر شبانهٔ سخت با کلی لیزر و دیواردوی',
  'مسیر آروم ساحلی با زیپ‌لاین',
  'برج یخی طولانی با سکوهای لغزنده',
  'نینجای شبانه توی شهر نئونی',
  'شهربازی پر از فنر و سکوی چرخان',
  'معبد باستانی کویر با چکش',
  'تمرین کوتاه برای مبتدی‌ها',
  'آتشفشان خیلی سخت و کوتاه',
];

// چرخهٔ شکلک: ۸ ژست (انیمیشن‌های Character.poseEmote)
export const EMOTES = [
  { id: 'wave', emoji: '👋', label: 'سلام', dur: 1.6 },
  { id: 'clap', emoji: '👏', label: 'دست', dur: 1.8 },
  { id: 'laugh', emoji: '😂', label: 'خنده', dur: 2 },
  { id: 'taunt', emoji: '😏', label: 'کری', dur: 1.6 },
  { id: 'heart', emoji: '❤️', label: 'قلب', dur: 1.8 },
  { id: 'cheer', emoji: '🎉', label: 'هورا', dur: 2 },
  { id: 'cry', emoji: '😭', label: 'گریه', dur: 2.2 },
  { id: 'salute', emoji: '🫡', label: 'احترام', dur: 1.5 },
];

// منش هر رقیب برای واکنش‌ها و صدا
export const PERSONA_KIND = { arsham: 'cocky', taraneh: 'cocky', nika: 'friendly', melika: 'friendly', kian: 'friendly', bardia: 'funny' };
export const PERSONA_VOICE = { arsham: 'glassy', nika: 'airy', bardia: 'rounded', kian: 'buttery', taraneh: 'airy', melika: 'rounded' };

// جواب رقبا به شکلک بازیکن: ژست جوابی بر اساس منش
export const EMOTE_ANSWER = {
  wave: { cocky: 'salute', friendly: 'wave', funny: 'wave' },
  clap: { cocky: 'salute', friendly: 'heart', funny: 'clap' },
  laugh: { cocky: 'laugh', friendly: 'laugh', funny: 'laugh' },
  taunt: { cocky: 'taunt', friendly: 'clap', funny: 'laugh' },
  heart: { cocky: 'wave', friendly: 'heart', funny: 'heart' },
  cheer: { cocky: 'cheer', friendly: 'clap', funny: 'cheer' },
  cry: { cocky: 'laugh', friendly: 'heart', funny: 'cry' },
  salute: { cocky: 'salute', friendly: 'salute', funny: 'salute' },
};

// گاهی یک جملهٔ کوتاه هم همراه جواب
export const EMOTE_LINES = {
  wave: {
    cocky: ['سلام {player}، از جلو می‌بینمت 😎', 'دست تکون دادن قبول، ولی کم نمیارم!'],
    friendly: ['سلام {player} جان! 👋', 'سلااام! خوش اومدی 😊', 'سلام، چطوری؟'],
    funny: ['سلام! دستم خسته شد از بس افتادم 😂', 'هِلو! پیتزا داری؟ 🍕'],
  },
  clap: {
    cocky: ['می‌دونم، عالی بودم 😏', 'تشویقت قبول، {player}!'],
    friendly: ['مرسی {player}! تو هم عالی بودی 🌸', 'وای ممنون! 🙏'],
    funny: ['برای افتادنام دست می‌زنی؟ 😂', 'دست‌دست! منم بلدم 👏'],
  },
  laugh: {
    cocky: ['آره بخند، تا وقتی اول نشدی 😂', 'خنده‌ت قشنگه، ولی برد مال منه'],
    friendly: ['خخخ چی شد مگه؟ 😄', 'خنده‌ت مسریه {player} 😂'],
    funny: ['خخخخ منم دارم به خودم می‌خندم 😂', 'به من می‌خندی؟ حق داری 😂'],
  },
  taunt: {
    cocky: ['کری می‌خونی {player}؟ بیا جلو ببینم 😏', 'اوه اوه، یکی جوگیر شده! 🔥', 'باشه، تو خط پایان حرف می‌زنیم'],
    friendly: ['رقابت خوبه، ولی با رفاقت 😊', 'باشه قهرمان، بدو ببینم 😄'],
    funny: ['منو می‌ترسونی؟ من خودم می‌افتم 😂', 'کری نخون، می‌افتم ناراحت می‌شم 😅'],
  },
  heart: {
    cocky: ['باشه باشه، منم دوستت دارم... ولی می‌برم 😎', 'قلب قبول، ولی امتیاز نمی‌دم!'],
    friendly: ['قربونت {player} ❤️', 'وای چه مهربون! 🌸'],
    funny: ['اوه، عاشق پرش‌های من شدی؟ 😂❤️', 'منم دوستت دارم، مخصوصاً وقتی میفتی 😅'],
  },
  cheer: {
    cocky: ['جشن رو بذار برای وقتی منو بردی 😏', 'هورا برای من! 🎉'],
    friendly: ['هوراااا! 🎉', 'آفرین {player}! جشن بگیریم 🎊'],
    funny: ['جشن؟ کیک هم داریم؟ 🎂', 'هورا! من هنوز زنده‌م 😂'],
  },
  cry: {
    cocky: ['گریه نکن {player}، دفعهٔ بعد شاید ببری 😏', 'اشک‌هات قشنگه، ولی برد نمیاره'],
    friendly: ['ناراحت نباش عزیزم، دفعهٔ بعد بهتر می‌شه 💪', 'غصه نخور {player}، همه می‌افتن 🙂'],
    funny: ['بیا با هم گریه کنیم 😭😂', 'منم هر روز همین حالو دارم 😂'],
  },
  salute: {
    cocky: ['احترام متقابل، رقیب 🫡', 'به قهرمان آینده؟ نه، به خودم 😎'],
    friendly: ['احترام! 🫡', 'چه باکلاس! مرسی {player} 🙏'],
    funny: ['بله قربان! 🫡😂', 'خبردار! ...ولی باز افتادم 😂'],
  },
};

// واکنش رقبا به رویدادهای مسابقه
export const REACT_EMOJI = {
  overtaken: ['😤', '😩', '🙄', '😮'],
  laughFall: ['😂', '🤣', '😆'],
  cheer: ['🎉', '🏆', '🥇'],
};
// واکنش آرام‌تر برای دوستان (رقیب‌ها کری می‌خوانند)
export const FRIENDLY_FALL_EMOJI = ['😮', '🙈', '😬'];

// اثر چت و رویداد روی امتیاز رفاقت/رقابت (−۱۰۰ رقیب سرسخت … +۱۰۰ رفیق صمیمی)
export const REL_DELTA = {
  friendly: 2, // پیام دوستانه به همه
  friendlyNamed: 5, // پیام دوستانه با نام همان ربات
  taunt: -2,
  tauntNamed: -5,
  challenge: -1,
  emoteFriendly: 1,
  emoteTaunt: -2,
  playerWon: -2, // باختن به بازیکن حس رقابت می‌آورد
  botWon: -1,
  close: -1, // پایان نزدیک
  race: 1, // هر مسابقهٔ مشترک کمی آشنایی می‌آورد
};
export const FRIENDLY_CATS = ['greet', 'praise', 'thanks', 'encourage', 'sorry', 'team', 'happy', 'bye'];
export const RIVAL_CATS = ['taunt', 'angry'];
export const REL_LABELS = [[60, 'رفیق صمیمی', '🤝'], [20, 'رفیق', '🙂'], [-20, 'آشنا', '😐'], [-60, 'رقیب', '😤'], [-101, 'رقیب سرسخت', '🔥']];
export const REL_LABELS_EN = [[60, 'close friend'], [20, 'friendly'], [-20, 'neutral'], [-60, 'rival'], [-101, 'fierce rival']];
