// Game data: islands, ships, items, crew, quests, dialogue (Persian).
import { REGION_ISLANDS } from './regions/list.js';

export const WORLD_SIZE = 2400; // half extent

// type -> builder style. r = land radius, h = peak height
export const ISLANDS = [
  { id: 'port', name: 'بندر مرجان', type: 'port', x: 0, z: 420, r: 210, h: 26, seed: 11, music: 'port', desc: 'شهر اصلی؛ بازار، کافه، کارگاه کشتی‌سازی و موزه' },
  { id: 'palm', name: 'جزیره‌ی نخل طلایی', type: 'palm', x: -520, z: -260, r: 125, h: 11, seed: 21, desc: 'ساحل سفید و نخل‌های بلند' },
  { id: 'gull', name: 'صخره‌ی مرغان دریایی', type: 'stack', x: 380, z: -240, r: 42, h: 30, seed: 31, desc: 'صخره‌ای بلند پر از مرغ دریایی' },
  { id: 'monkey', name: 'جزیره‌ی میمون‌ها', type: 'monkey', x: -260, z: -1060, r: 160, h: 24, seed: 41, desc: 'میمون‌های شیطون و درخت‌های موز' },
  { id: 'skull', name: 'جزیره‌ی جمجمه‌ی خندان', type: 'skull', x: 840, z: -600, r: 145, h: 26, seed: 51, desc: 'صخره‌ای شبیه جمجمه که همیشه می‌خندد!' },
  { id: 'jungle', name: 'جنگل زمردین', type: 'jungle', x: -1460, z: 380, r: 250, h: 62, seed: 61, music: 'sail', desc: 'جنگل انبوه با آبشار بزرگ' },
  { id: 'volcano', name: 'کوه آتشین', type: 'volcano', x: 1560, z: 860, r: 235, h: 100, seed: 71, desc: 'آتشفشان کارتونی با گدازه‌ی درخشان' },
  { id: 'ice', name: 'جزیره‌ی یخی پنگوئن‌ها', type: 'ice', x: -1500, z: -1560, r: 195, h: 42, seed: 81, desc: 'برف، یخ و پنگوئن‌های بامزه' },
  { id: 'crystal', name: 'جزیره‌ی غار بلورها', type: 'crystal', x: -960, z: 1500, r: 175, h: 46, seed: 91, desc: 'غارهای پر از کریستال درخشان' },
  { id: 'wreck', name: 'گورستان کشتی‌ها', type: 'wreck', x: 760, z: 1660, r: 135, h: 9, seed: 101, desc: 'کشتی‌های غرق‌شده در آب کم‌عمق' },
  { id: 'temple', name: 'جزیره‌ی معبد خورشید', type: 'temple', x: 1860, z: -340, r: 205, h: 30, seed: 111, desc: 'معبدی قدیمی پر از معما' },
  { id: 'port2', name: 'بندر نسیم', type: 'port2', x: 1360, z: -1500, r: 145, h: 18, seed: 121, music: 'port', desc: 'بندر کوچک و دنج شرقی' },
  { id: 'secret', name: 'جزیره‌ی تاج طوفان', type: 'secret', x: 120, z: -2120, r: 150, h: 36, seed: 131, hidden: true, desc: 'جزیره‌ی افسانه‌ای پشت دیوار طوفان' },
  { id: 'turtle', name: 'جزیره‌ی لاک‌پشت‌ها', type: 'turtle', x: -860, z: 470, r: 82, h: 6, seed: 141, desc: 'ساحل آرام لاک‌پشت‌ها' },
  { id: 'twins', name: 'جزیره‌های دوقلو', type: 'twins', x: 500, z: 960, r: 95, h: 14, seed: 151, desc: 'دو جزیره‌ی کوچک کنار هم' },
  { id: 'flower', name: 'جزیره‌ی گل‌ها', type: 'flower', x: -520, z: 980, r: 95, h: 15, seed: 161, desc: 'پر از گل‌های رنگارنگ' },
  { id: 'crescent', name: 'جزیره‌ی هلالی', type: 'crescent', x: 2120, z: 420, r: 120, h: 12, seed: 171, desc: 'تالاب فیروزه‌ای در آغوش جزیره' },
  { id: 'cactus', name: 'جزیره‌ی کاکتوس', type: 'cactus', x: 960, z: 380, r: 95, h: 18, seed: 181, desc: 'جزیره‌ی خشک و آفتابی' },
  { id: 'mushroom', name: 'جزیره‌ی قارچ‌ها', type: 'mushroom', x: -2020, z: 1120, r: 105, h: 18, seed: 191, desc: 'قارچ‌های غول‌پیکر خال‌خالی' },
  { id: 'shell', name: 'جزیره‌ی صدف', type: 'shell', x: 2060, z: -1180, r: 85, h: 8, seed: 201, desc: 'ساحلی پر از صدف و مروارید' },
  { id: 'lonely', name: 'جزیره‌ی تک‌درخت', type: 'lonely', x: -200, z: 1560, r: 38, h: 4, seed: 211, desc: 'یک نخل تنها وسط دریا' },
  { id: 'whale', name: 'صخره‌ی نهنگ', type: 'whalerock', x: -1960, z: -520, r: 75, h: 22, seed: 221, desc: 'صخره‌ای به شکل نهنگ' },
  ...REGION_ISLANDS,
];

export const SHIPS = {
  rowboat: { name: 'قایق پارویی', price: 120, speed: 9, hp: 70, cannons: 1, cargo: 12, length: 6.5, masts: 0, turn: 1.25, desc: 'سبک، چابک و ارزان؛ برای گشت کنار ساحل' },
  sloop: { name: 'اسلوپ', price: 600, speed: 14, hp: 130, cannons: 2, cargo: 24, length: 13, masts: 1, turn: 1.0, desc: 'کشتی تک‌دکل سریع و قابل اعتماد' },
  brigantine: { name: 'بریگانتین', price: 2200, speed: 15.5, hp: 220, cannons: 4, cargo: 40, length: 19, masts: 2, turn: 0.85, desc: 'دو دکل، تعادل خوب بین سرعت و قدرت' },
  galleon: { name: 'گالیون', price: 5200, speed: 13.5, hp: 360, cannons: 6, cargo: 70, length: 26, masts: 3, turn: 0.62, desc: 'غول تجارت؛ انبار بزرگ و بدنه‌ی محکم' },
  warship: { name: 'کشتی جنگی', price: 8800, speed: 14.5, hp: 480, cannons: 8, cargo: 50, length: 28, masts: 3, turn: 0.6, desc: 'دو ردیف توپ؛ ترس دزدان رقیب!' },
  golden: { name: 'کشتی افسانه‌ای طلایی', price: 20000, speed: 19, hp: 640, cannons: 7, cargo: 90, length: 28, masts: 3, turn: 0.82, desc: 'بادبان‌های درخشان و بدنه‌ی طلاکوب', golden: true },
};
export const SHIP_ORDER = ['rowboat', 'sloop', 'brigantine', 'galleon', 'warship', 'golden'];

export const UPGRADES = {
  sails: { name: 'بادبان سریع', icon: '⛵', desc: 'سرعت بیشتر در باد', prices: [300, 900, 2200] },
  hull: { name: 'بدنه‌ی فلزی', icon: '🛡️', desc: 'سلامت بیشتر کشتی', prices: [400, 1100, 2600] },
  cannons: { name: 'توپ‌های قوی‌تر', icon: '💣', desc: 'آسیب و برد بیشتر', prices: [350, 1000, 2400] },
  hold: { name: 'انبار بزرگ‌تر', icon: '📦', desc: 'ظرفیت بار بیشتر', prices: [250, 800, 1800] },
  anchor: { name: 'لنگر سریع', icon: '⚓', desc: 'توقف و حرکت سریع‌تر', prices: [200, 600, 1400] },
  lantern: { name: 'فانوس قوی‌تر', icon: '🏮', desc: 'نور بیشتر در شب', prices: [150, 500, 1200] },
};

export const HULL_COLORS = [
  { id: 'natural', name: 'چوب طبیعی', c: null },
  { id: 'red', name: 'قرمز', c: 0xb8322a },
  { id: 'navy', name: 'سرمه‌ای', c: 0x1f3c78 },
  { id: 'green', name: 'سبز', c: 0x2e7d4f },
  { id: 'black', name: 'مشکی', c: 0x2a2a2e },
  { id: 'teal', name: 'فیروزه‌ای', c: 0x1e8c8c },
  { id: 'purple', name: 'بنفش', c: 0x6a3d9a },
  { id: 'yellow', name: 'زرد', c: 0xd9a82b },
];
export const SAIL_COLORS = [
  { id: 'cream', name: 'کرم', c: 0xf3e6c8 },
  { id: 'white', name: 'سفید', c: 0xfbfaf4 },
  { id: 'red', name: 'قرمز', c: 0xd5463c },
  { id: 'black', name: 'مشکی', c: 0x3a3a40 },
  { id: 'blue', name: 'آبی', c: 0x4b7fd6 },
  { id: 'green', name: 'سبز', c: 0x58b368 },
  { id: 'striped', name: 'راه‌راه', c: 0xf3e6c8, stripes: 0xd5463c },
  { id: 'purple', name: 'ارغوانی', c: 0x9a5cc6 },
];
export const FLAGS = [
  { id: 'skull', name: 'جمجمه‌ی خندان' }, { id: 'swords', name: 'شمشیرها' }, { id: 'anchor', name: 'لنگر' }, { id: 'parrot', name: 'طوطی' },
  { id: 'star', name: 'ستاره' }, { id: 'heart', name: 'قلب' }, { id: 'wave', name: 'موج' }, { id: 'sun', name: 'خورشید' },
];
export const FIGUREHEADS = [
  { id: 'none', name: 'بدون مجسمه' }, { id: 'mermaid', name: 'پری دریایی' }, { id: 'lion', name: 'شیر' }, { id: 'dolphin', name: 'دلفین' }, { id: 'eagle', name: 'عقاب' }, { id: 'dragon', name: 'اژدهای بامزه' },
];

// rarity: 1 common, 2 uncommon, 3 rare, 4 legendary ; museum: can be displayed
export const ITEMS = {
  ruby: { name: 'یاقوت سرخ', icon: '♦️', value: 60, rarity: 2, kind: 'gem', color: 0xe0245e },
  sapphire: { name: 'یاقوت کبود', icon: '🔷', value: 70, rarity: 2, kind: 'gem', color: 0x2b6cd6 },
  emerald: { name: 'زمرد', icon: '💚', value: 80, rarity: 2, kind: 'gem', color: 0x2fbf71 },
  amethyst: { name: 'آمتیست', icon: '🟣', value: 50, rarity: 1, kind: 'gem', color: 0x9b59d0 },
  diamond: { name: 'الماس', icon: '💎', value: 160, rarity: 3, kind: 'gem', color: 0xdff6ff, museum: true },
  pearl: { name: 'مروارید', icon: '⚪', value: 40, rarity: 1, kind: 'gem', color: 0xf5f0e6 },
  crown: { name: 'تاج جواهرنشان', icon: '👑', value: 420, rarity: 3, kind: 'treasure', museum: true },
  necklace: { name: 'گردنبند مروارید', icon: '📿', value: 170, rarity: 2, kind: 'treasure', museum: true },
  oldSword: { name: 'شمشیر قدیمی', icon: '🗡️', value: 130, rarity: 2, kind: 'treasure', museum: true },
  goblet: { name: 'جام طلایی', icon: '🏆', value: 230, rarity: 3, kind: 'treasure', museum: true },
  statue: { name: 'مجسمه‌ی طلایی', icon: '🗿', value: 320, rarity: 3, kind: 'treasure', museum: true },
  ancientMap: { name: 'نقشه‌ی باستانی', icon: '📜', value: 260, rarity: 3, kind: 'treasure', museum: true },
  compass: { name: 'قطب‌نمای عتیقه', icon: '🧭', value: 190, rarity: 2, kind: 'treasure', museum: true },
  mask: { name: 'نقاب طلایی', icon: '🎭', value: 300, rarity: 3, kind: 'treasure', museum: true },
  shellHorn: { name: 'شیپور صدفی', icon: '🐚', value: 110, rarity: 2, kind: 'treasure', museum: true },
  // fish
  sardine: { name: 'ساردین', icon: '🐟', value: 6, rarity: 1, kind: 'fish', heal: 6 },
  mackerel: { name: 'ماهی خال‌مخالی', icon: '🐟', value: 11, rarity: 1, kind: 'fish', heal: 8 },
  snapper: { name: 'ماهی سرخو', icon: '🐠', value: 17, rarity: 1, kind: 'fish', heal: 10 },
  clownfish: { name: 'دلقک‌ماهی', icon: '🐠', value: 22, rarity: 2, kind: 'fish', heal: 8 },
  puffer: { name: 'بادکنک‌ماهی', icon: '🐡', value: 26, rarity: 2, kind: 'fish', heal: 6 },
  squid: { name: 'ماهی مرکب', icon: '🦑', value: 24, rarity: 2, kind: 'fish', heal: 12 },
  tuna: { name: 'ماهی تن', icon: '🐟', value: 34, rarity: 2, kind: 'fish', heal: 18 },
  salmon: { name: 'قزل‌آلای یخی', icon: '🐟', value: 30, rarity: 2, kind: 'fish', heal: 16 },
  lobster: { name: 'لابستر', icon: '🦞', value: 48, rarity: 3, kind: 'fish', heal: 20 },
  swordfish: { name: 'شمشیرماهی', icon: '🐟', value: 60, rarity: 3, kind: 'fish', heal: 24 },
  goldfish: { name: 'ماهی طلایی افسانه‌ای', icon: '✨', value: 150, rarity: 4, kind: 'fish', heal: 40, museum: true },
  boot: { name: 'چکمه‌ی کهنه', icon: '🥾', value: 1, rarity: 1, kind: 'junk' },
  // goods
  spice: { name: 'ادویه', icon: '🌶️', value: 20, rarity: 1, kind: 'goods' },
  silk: { name: 'پارچه‌ی ابریشم', icon: '🧵', value: 32, rarity: 1, kind: 'goods' },
  fruit: { name: 'میوه‌ی استوایی', icon: '🥭', value: 9, rarity: 1, kind: 'goods' },
  tea: { name: 'چای', icon: '🍵', value: 16, rarity: 1, kind: 'goods' },
  cocoa: { name: 'کاکائو', icon: '🍫', value: 24, rarity: 1, kind: 'goods' },
  banana: { name: 'موز', icon: '🍌', value: 4, rarity: 1, kind: 'goods' },
  // consumables
  meal: { name: 'غذای دریایی', icon: '🍲', value: 30, rarity: 1, kind: 'food', heal: 45 },
  repairKit: { name: 'جعبه‌ابزار تعمیر', icon: '🧰', value: 40, rarity: 1, kind: 'tool', heal: 60 },
  bait: { name: 'طعمه', icon: '🪱', value: 3, rarity: 1, kind: 'tool' },
  chainShot: { name: 'گلوله‌ی زنجیری', icon: '⛓️', value: 8, rarity: 1, kind: 'ammo' },
  colorShot: { name: 'گلوله‌ی رنگی', icon: '🎨', value: 8, rarity: 1, kind: 'ammo' },
  // quest items
  letter: { name: 'نامه‌ی ناخدای طوفان', icon: '✉️', value: 0, rarity: 4, kind: 'quest' },
  journal: { name: 'دفترچه‌ی ناخدای طوفان', icon: '📔', value: 0, rarity: 4, kind: 'quest' },
  redGem: { name: 'گوهر سرخ طوفان', icon: '🔴', value: 0, rarity: 4, kind: 'quest' },
  greenGem: { name: 'گوهر سبز طوفان', icon: '🟢', value: 0, rarity: 4, kind: 'quest' },
  blueGem: { name: 'گوهر آبی طوفان', icon: '🔵', value: 0, rarity: 4, kind: 'quest' },
  templeMap: { name: 'نقشه‌ی معبد', icon: '🗺️', value: 0, rarity: 4, kind: 'quest' },
  crystalLantern: { name: 'فانوس بلورین', icon: '🏮', value: 0, rarity: 4, kind: 'quest' },
  stormCompass: { name: 'قطب‌نمای طوفان', icon: '🧭', value: 0, rarity: 4, kind: 'quest' },
  stormCrown: { name: 'تاج ناخدای طوفان', icon: '👑', value: 0, rarity: 4, kind: 'quest', museum: true },
  cargoCrate: { name: 'جعبه‌ی بار', icon: '📦', value: 0, rarity: 1, kind: 'quest' },
  // regions pack B
  candy: { name: 'آب‌نبات رنگی', icon: '🍭', value: 14, rarity: 1, kind: 'goods' },
  fossil: { name: 'فسیل دایناسور', icon: '🦴', value: 240, rarity: 3, kind: 'treasure', museum: true },
};

export const TREASURE_TABLES = {
  small: [['gold', 25, 70], ['pearl', 1, 2], ['amethyst', 1, 2], ['ruby', 0, 1]],
  medium: [['gold', 60, 160], ['ruby', 0, 2], ['sapphire', 0, 2], ['emerald', 0, 1], ['necklace', 0, 1], ['compass', 0, 1], ['oldSword', 0, 1]],
  big: [['gold', 150, 380], ['diamond', 0, 1], ['emerald', 1, 2], ['goblet', 0, 1], ['crown', 0, 1], ['statue', 0, 1], ['mask', 0, 1], ['ancientMap', 0, 1]],
  sunken: [['gold', 80, 220], ['pearl', 2, 4], ['shellHorn', 0, 1], ['sapphire', 1, 2], ['necklace', 0, 1]],
};

export const FISH_TABLES = {
  default: [['sardine', 30], ['mackerel', 26], ['snapper', 18], ['clownfish', 8], ['puffer', 6], ['tuna', 6], ['squid', 5], ['boot', 5], ['swordfish', 2], ['lobster', 2], ['goldfish', 0.8]],
  cold: [['salmon', 34], ['mackerel', 20], ['sardine', 20], ['squid', 10], ['tuna', 8], ['boot', 5], ['lobster', 3], ['goldfish', 1]],
  deep: [['tuna', 24], ['swordfish', 14], ['squid', 16], ['mackerel', 20], ['sardine', 14], ['lobster', 5], ['boot', 4], ['goldfish', 1.6]],
};

export const CREW_ROLES = {
  gunner: { name: 'توپچی', icon: '💣', desc: 'پر کردن سریع‌تر توپ‌ها و آسیب بیشتر' },
  navigator: { name: 'ناوبر', icon: '🧭', desc: 'سرعت بیشتر و نشان دادن گنج‌ها روی نقشه' },
  carpenter: { name: 'نجار', icon: '🔨', desc: 'تعمیر خودکار کشتی در حین دریانوردی' },
  cook: { name: 'آشپز', icon: '🍳', desc: 'پختن غذای دریایی از ماهی‌ها' },
  lookout: { name: 'دیده‌بان', icon: '🔭', desc: 'دیدن دشمن‌ها و گنج‌های شناور از دور' },
};
export const CREW_NAMES = ['جمشید', 'سهراب', 'نرگس', 'بردیا', 'پریسا', 'فرهاد', 'شیرین', 'آرش', 'گلاره', 'کاوه', 'مهتاب', 'رستم', 'یاسمن', 'بابک', 'ستاره', 'داریوش', 'نیلوفر', 'سامان'];

export const PETS = {
  cat: { name: 'گربه', icon: '🐱', price: 150 },
  monkey: { name: 'میمون', icon: '🐒', price: 0 },
  parrot2: { name: 'طوطی دوم', icon: '🦜', price: 260 },
};

export const TITLES = [
  { level: 1, name: 'ملوان تازه‌کار' },
  { level: 5, name: 'ناخدای جوان' },
  { level: 10, name: 'دزد دریایی معروف' },
  { level: 15, name: 'سلطان دریاها' },
  { level: 20, name: 'افسانه‌ی ابدی' },
];

export const ACHIEVEMENTS = [
  { id: 'firstTreasure', name: 'اولین گنج', desc: 'اولین صندوق گنج را پیدا کن', icon: '💰' },
  { id: 'treasure10', name: 'گنج‌یاب حرفه‌ای', desc: '۱۰ صندوق گنج پیدا کن', icon: '🏴‍☠️' },
  { id: 'firstFish', name: 'اولین صید', desc: 'اولین ماهی را بگیر', icon: '🎣' },
  { id: 'fish20', name: 'ماهیگیر قهار', desc: '۲۰ ماهی بگیر', icon: '🐟' },
  { id: 'goldfish', name: 'ماهی افسانه‌ای', desc: 'ماهی طلایی افسانه‌ای را صید کن', icon: '✨' },
  { id: 'firstWin', name: 'اولین پیروزی', desc: 'یک کشتی رقیب را شکست بده', icon: '⚔️' },
  { id: 'win10', name: 'وحشت دریاها', desc: '۱۰ کشتی رقیب را شکست بده', icon: '💥' },
  { id: 'bosses', name: 'قهرمان سه‌گانه', desc: 'هر سه باس را شکست بده', icon: '🏅' },
  { id: 'explore10', name: 'کاشف', desc: '۱۰ جزیره کشف کن', icon: '🗺️' },
  { id: 'exploreAll', name: 'نقشه‌ی کامل', desc: 'همه‌ی جزیره‌ها را کشف کن', icon: '🌍' },
  { id: 'gold1k', name: 'جیب پر', desc: '۱٬۰۰۰ سکه داشته باش', icon: '🪙' },
  { id: 'gold10k', name: 'ثروتمند دریاها', desc: '۱۰٬۰۰۰ سکه داشته باش', icon: '💎' },
  { id: 'newShip', name: 'کشتی نو', desc: 'یک کشتی جدید بخر', icon: '⛵' },
  { id: 'goldenShip', name: 'افسانه‌ی طلایی', desc: 'کشتی افسانه‌ای طلایی را بخر', icon: '🌟' },
  { id: 'fullCrew', name: 'خدمه‌ی کامل', desc: 'هر پنج نقش خدمه را استخدام کن', icon: '👥' },
  { id: 'museum5', name: 'مجموعه‌دار', desc: '۵ گنج کمیاب در موزه بگذار', icon: '🏛️' },
  { id: 'chapter5', name: 'نیمه‌ی راه', desc: 'فصل ۵ داستان را تمام کن', icon: '📖' },
  { id: 'story', name: 'تاج طوفان', desc: 'داستان اصلی را تمام کن', icon: '👑' },
  { id: 'photo5', name: 'عکاس طبیعت', desc: 'از ۵ حیوان مختلف عکس بگیر', icon: '📸' },
  { id: 'raceGold', name: 'باد پا', desc: 'در مسابقه‌ی قایق‌رانی مدال طلا بگیر', icon: '🥇' },
  { id: 'nightSail', name: 'دریانورد شب', desc: 'شب زیر نور ماه دریانوردی کن', icon: '🌙' },
  { id: 'storm', name: 'طوفان‌دیده', desc: 'از یک طوفان جان سالم به در ببر', icon: '⛈️' },
  { id: 'dance', name: 'رقص ملوانی', desc: 'روی ساحل برقص', icon: '💃' },
  { id: 'daily3', name: 'وفادار', desc: '۳ روز پشت سر هم جایزه‌ی روزانه بگیر', icon: '📅' },
  { id: 'dive', name: 'غواص', desc: 'یک گنج زیر آب پیدا کن', icon: '🤿' },
  { id: 'lighthouse', name: 'نگهبان نور', desc: 'از فانوس دریایی بالا برو', icon: '🗼' },
];

export const PARROT_LINES = {
  idle: ['قار قار! گنج! گنج!', 'من بیسکویت می‌خوام!', 'ناخدا، باد موافقه!', 'دریا امروز چه آبیه!', 'یو هو هو! یه بطری... آب‌میوه!', 'پرهام رو باد به‌هم ریخت!', 'من از همه‌ی طوطی‌ها باهوش‌ترم!', 'دلفین‌ها دوستای منن!', 'یه روزی منم ناخدا می‌شم!', 'قار! نقشه رو گم نکنی!'],
  storm: ['وای وای! بادبان‌ها رو جمع کن!', 'پرهام خیس شد! قار!', 'این طوفان شوخی نداره ناخدا!'],
  night: ['شب بخیر ستاره‌ها!', 'فانوس‌ها رو روشن کن، چیزی نمی‌بینم!', 'جغدها بیدارن، من خوابم میاد...'],
  battle: ['آتش! آتش! قار!', 'نشونه بگیر ناخدا!', 'دشمن سمت چپه! نه... راست! قار!'],
  treasure: ['گنج! گنج! من اول دیدمش!', 'برق طلا! چشمام!', 'پولدار شدیم! قار قار!'],
  lowHp: ['کشتی داره آب می‌گیره! برگردیم بندر!', 'نجار! نجار کجاست؟!'],
  land: ['خشکی! بالاخره!', 'مواظب خرچنگ‌ها باش!', 'دنبال برق ماسه بگرد، شاید گنج باشه!'],
};

export const NPCS = {
  bahram: { name: 'ناخدا بهرام', role: 'ناخدای پیر', look: { skin: 0xe8b48a, beard: 0xeeeeee, hat: 'captain', coat: 0x26406e, shirt: 0xf2efe6, pants: 0x3b3b3b, belt: 0x5a3820, scarf: 0xb22a2a, size: 1.05, hair: 0xeeeeee, eyepatch: true, peg: false } },
  taraneh: { name: 'ترانه', role: 'نقشه‌کش', look: { skin: 0xf0c29a, hair: 0x5a2d16, hairStyle: 'braid', hat: 'beret', coat: 0x2f7d6d, shirt: 0xfff4dc, pants: 0x6b4a2a, skirt: true, belt: 0x8b5a2b, scarf: 0xf2b134, size: 0.88, glasses: true } },
  kian: { name: 'کیان', role: 'پسر ماهیگیر', look: { skin: 0xd99a6c, hair: 0x2b1a0e, hairStyle: 'messy', hat: 'straw', shirt: 0x5fa8d3, stripes: 0xffffff, pants: 0x8a6d3b, size: 0.72, kid: true } },
  rahim: { name: 'عمو رحیم', role: 'فروشنده‌ی بازار', look: { skin: 0xc98d62, beard: 0x3b2a1e, hat: 'turban', coat: 0x9b3d6b, shirt: 0xf6e7c1, pants: 0x4a3b2a, belt: 0xd4a33a, size: 1.15, fat: true } },
  jahangir: { name: 'استاد جهانگیر', role: 'کشتی‌ساز', look: { skin: 0xd8a27a, beard: 0x7a4a26, hat: 'bandana', bandana: 0x2e6fb0, shirt: 0xe9dcc0, coat: 0x8a5a2b, apron: 0x6b4a2a, pants: 0x3f3f46, size: 1.12, muscles: true } },
  goli: { name: 'خاله گلی', role: 'صاحب کافه', look: { skin: 0xeab38f, hair: 0x9a3b1e, hairStyle: 'bun', shirt: 0xf3f0e8, coat: 0xc84b4b, apron: 0xffffff, skirt: true, size: 0.95, fat: true } },
  niloofar: { name: 'دکتر نیلوفر', role: 'مسئول موزه', look: { skin: 0xf2caa6, hair: 0x1e1e1e, hairStyle: 'long', hat: 'none', coat: 0x5b4a8a, shirt: 0xffffff, pants: 0x2a2a35, skirt: true, size: 0.92, glasses: true } },
  yunes: { name: 'پدربزرگ یونس', role: 'نگهبان فانوس دریایی', look: { skin: 0xdfae86, beard: 0xd8d8d8, hat: 'beanie', beanie: 0xd4442e, coat: 0xf2c230, shirt: 0x1d3557, pants: 0x1d3557, size: 0.98 } },
  shirin: { name: 'بانو شیرین', role: 'تاجر بندر نسیم', look: { skin: 0xe2ad85, hair: 0x3a2214, hairStyle: 'long', hat: 'flower', coat: 0x1f8a70, shirt: 0xfff1d6, skirt: true, size: 0.95 } },
  monkeyKing: { name: 'شاه میمون‌ها', role: 'فرمانروای جزیره‌ی میمون‌ها', animal: 'monkeyKing' },
};

// Dialogue scripts: arrays of [speaker, text]. 'P' = player, 'Q' = parrot (name replaced)
export const DIALOGS = {
  bahram_intro: [
    ['bahram', 'به‌به! بالاخره اومدی جوون! من ناخدا بهرامم؛ پنجاه سال تو این دریاها پارو زدم.'],
    ['bahram', 'شنیدی افسانه‌ی «تاج ناخدای طوفان» رو؟ می‌گن هر کی پیداش کنه، دریا براش آروم می‌شه و طوفان‌ها بهش احترام می‌ذارن.'],
    ['bahram', 'من دیگه پیر شدم... ولی تو چشمات برق ماجراجویی می‌بینم. کشتی قدیمیم «مرغ دریایی» مال تو!'],
    ['bahram', 'این طوطی هم از امروز همسفرته. یه کم پرحرفه، ولی دلش طلاست!'],
  ],
  bahram_intro2: [
    ['Q', 'قار قار! سلام ناخدای جدید! من بهترین راهنمای دنیام!'],
    ['bahram', 'اولین کارت ساده‌ست: برو به «جزیره‌ی نخل طلایی»، جنوب‌غرب بندر. یه علامت ضربدر روی ماسه هست. اونجا رو بِکَن!'],
    ['bahram', 'کشتی کنار اسکله منتظرته. قطب‌نمای بالای صفحه راه رو نشونت می‌ده. برو به امید خدا!'],
  ],
  bahram_ch1_end: [
    ['bahram', 'نامه‌ی ناخدای طوفان؟! باورم نمی‌شه... یعنی افسانه واقعیه!'],
    ['bahram', 'نوشته: «نقشه‌ی من سه تکه است؛ یکی پیش نقشه‌کش، یکی در دل دریا، یکی در دست شاه میمون‌ها.»'],
    ['bahram', 'برو پیش ترانه، دختر نقشه‌کش. مغازه‌ش کنار بازاره.'],
  ],
  taraneh_ch2: [
    ['taraneh', 'سلام ناخدا! یه تکه نقشه‌ی خیلی قدیمی دارم که پدربزرگم از دریا پیدا کرده بود. بیا، مال تو!'],
    ['taraneh', 'تکه‌ی دوم احتمالاً تو یه بطری نزدیک «جزیره‌ی میمون‌ها» شناوره. تکه‌ی سوم هم... پیش شاه میمون‌هاست! اون عاشق موزه!'],
  ],
  monkeyKing_ask: [
    ['monkeyKing', 'اوو اوو آآ! تکه‌ی نقشه می‌خوای؟ اول سه تا موز برام بیار! موزها روی درخت‌های همین جزیره‌ان.'],
  ],
  monkeyKing_give: [
    ['monkeyKing', 'اوو آآ! موز! موز! بفرما این تکه‌ی کاغذ بی‌مزه رو. اصلاً خوشمزه نبود!'],
  ],
  map_complete: [
    ['Q', 'قار! نقشه کامل شد! ضربدر روی «جزیره‌ی جمجمه‌ی خندان»ـه!'],
  ],
  journal_found: [
    ['Q', 'یه دفترچه! بخونش ناخدا!'],
    ['P', '«تاج من پشت دیوار طوفان پنهان است. دروازه با سه گوهر باز می‌شود: سرخ، سبز و آبی...»'],
    ['P', '«...گوهر سرخ را ریش‌قرمز دزدید، گوهر سبز در معبد خورشید است و گوهر آبی در دل گورستان کشتی‌ها.»'],
  ],
  bahram_ch3: [
    ['bahram', 'دفترچه‌ی ناخدای طوفان! پس ریش‌قرمز گوهر سرخ رو داره... اون دزد بداخلاق!'],
    ['bahram', 'ولی اول باید آماده بشی. خدمه‌ی ریش‌قرمز دور بندر کمین کردن. برو کارگاه استاد جهانگیر، یه ارتقا بخر و بعد حسابشون رو برس!'],
  ],
  jahangir_hello: [
    ['jahangir', 'سلام ناخدا! اینجا کارگاه کشتی‌سازیه. کشتی می‌خری، ارتقا می‌دی، رنگش رو عوض می‌کنی... هر چی بخوای!'],
  ],
  ch3_done: [
    ['Q', 'هورا! سه تا کشتی رقیب فرار کردن! قار!'],
    ['Q', 'حالا نوبت خود ریش‌قرمزه! جاش رو روی نقشه علامت زدم!'],
  ],
  redbeard_taunt: [
    ['redbeard', 'هاها! یه بچه‌ملوان اومده گوهر منو بگیره؟ ریشم از خنده قرمزتر شد!'],
  ],
  redbeard_defeat: [
    ['redbeard', 'باشه باشه! تسلیمم! ریشم دود گرفت! این گوهر سرخ مال تو، فقط به کسی نگو از یه تازه‌کار باختم!'],
  ],
  taraneh_ch5: [
    ['taraneh', 'گوهر سرخ! عالیه! برای پیدا کردن معبد خورشید، نقشه‌ی معبد لازمه.'],
    ['taraneh', 'یه کاشف قدیمی اردوگاهش رو بالای آبشار «جنگل زمردین» زده بود. باید از طناب کنار صخره بالا بری!'],
  ],
  explorer_camp: [
    ['Q', 'یه چادر کهنه! و... نقشه‌ی معبد! قار قار!'],
    ['P', 'روی نقشه نوشته: «خورشیدها را رو به نقاشی بچرخان، از سنگ غلتان در تورفتگی‌ها پناه بگیر، سنگ‌های نشانه را به ترتیب نقاشی فشار بده و مشعل را بکش.»'],
  ],
  temple_enter: [
    ['Q', 'اینجا تاریکه! مواظب تله‌ها باش ناخدا!'],
    ['Q', 'سه مجسمه‌ی خورشید! نقاشی کنار دیوار نشون می‌ده هر کدوم باید به کدوم طرف نگاه کنه!'],
  ],
  temple_solved: [
    ['Q', 'دررر باز شد! گوهر سبز! چقدر برق می‌زنه!'],
  ],
  octopus_appear: [
    ['Q', 'وااای! یه اختاپوس غول‌پیکر! چه چشمای درشتی داره!'],
    ['Q', 'فکر کنم فقط می‌خواد بازی کنه... ولی بازیش خطرناکه! با توپ قلقلکش بده!'],
  ],
  octopus_defeat: [
    ['Q', 'اختاپوس خندید و رفت! حالا شیرجه بزن و گوهر آبی رو از کشتی غرق‌شده بیار!'],
  ],
  bluegem_found: [
    ['Q', 'گوهر آبی! حالا سه تا گوهر داریم! ولی دیوار طوفان رو چطوری رد کنیم؟'],
    ['bahram', 'قصه‌ها می‌گن فقط با «قطب‌نمای طوفان» می‌شه از دیوار طوفان رد شد. اون قطب‌نما دست کشتی ارواحه! ولی کشتی ارواح فقط با نور «فانوس بلورین» دیده می‌شه...'],
    ['bahram', 'فانوس بلورین تو «غار بلورها»ست. برو ناخدا!'],
  ],
  crystal_enter: [
    ['Q', 'چه غار قشنگی! کریستال‌ها رو بچرخون تا نور به در برسه!'],
  ],
  crystal_solved: [
    ['Q', 'فانوس بلورین! حالا شب‌ها می‌تونیم کشتی ارواح رو ببینیم! قار... یه کم می‌ترسم!'],
    ['Q', 'شوخی کردم! من از هیچی نمی‌ترسم! صبر کن شب بشه و برو سمت «صخره‌ی نهنگ».'],
  ],
  ghost_appear: [
    ['ghost', 'بووو! ووووو! ما ارواح ترسناکیم! ...ترسیدی؟ نترسیدی؟ اَه!'],
  ],
  ghost_defeat: [
    ['ghost', 'هاهاها! خیلی خوش گذشت! بیا این قطب‌نما مال تو. ما می‌ریم یه جای دیگه شوخی کنیم!'],
  ],
  final_ready: [
    ['Q', 'قطب‌نمای طوفان داره می‌چرخه... به سمت شمال! دیوار طوفان! بزن بریم ناخدا!'],
  ],
  final_gate: [
    ['Q', 'سه گوهر رو توی دروازه بذار!'],
  ],
  final_crown: [
    ['Q', 'تاااج! تاج ناخدای طوفان! ما افسانه شدیم! قار قار قار!'],
  ],
  ending: [
    ['bahram', 'می‌دونستم! از همون روز اول می‌دونستم! تو حالا یه افسانه‌ای، ناخدا!'],
    ['taraneh', 'اسمت رو روی همه‌ی نقشه‌هام می‌نویسم!'],
    ['kian', 'منم بزرگ شدم می‌خوام مثل تو بشم!'],
    ['Q', 'و من... مشهورترین طوطی دنیا! قار قار! ولی هنوز کلی جزیره و گنج مونده... ماجرا تموم نشده!'],
  ],
  kian_hello: [['kian', 'سلام ناخدا! من کیانم. ماهی گرفتن رو دوست داری؟ با دکمه‌ی 🎣 از روی اسکله یا کشتیِ لنگرانداخته ماهی بگیر!']],
  goli_hello: [['goli', 'خوش اومدی عزیزم! اینجا کافه‌ی منه. اگه خدمه‌ی کاربلد می‌خوای، اینجا بهترین ملوان‌ها رو پیدا می‌کنی!']],
  rahim_hello: [['rahim', 'بفرما بفرما! بهترین جنس‌های هفت دریا! قیمت‌ها هر روز یه کم فرق می‌کنه، حواست باشه!']],
  niloofar_hello: [['niloofar', 'به موزه‌ی دریایی خوش اومدی! گنج‌های کمیابت رو اینجا بذار تا همه ببینن و افتخارش برای تو باشه!']],
  yunes_hello: [['yunes', 'سلام پسرم! از پله‌های فانوس برو بالا؛ منظره‌ش از همه‌جای دنیا قشنگ‌تره!']],
  shirin_hello: [['shirin', 'به بندر نسیم خوش اومدی! اینجا ادویه و ابریشم ارزون‌تره... شاید تو بندر مرجان گرون‌تر بفروشی!']],
  townsfolk: ['امروز هوا عالیه!', 'شنیدی؟ یه نهنگ سفید دیدن!', 'ماهی امروز تازه‌ست!', 'هاها! چه کلاه قشنگی داری!', 'مواظب دزدان ریش‌قرمز باش!', 'طوطیت خیلی بامزه‌ست!', 'سلام ناخدا!', 'بوی نون تازه میاد!', 'دیشب شفق قطبی دیدم!', 'کی حوصله‌ی رقص داره؟'],
};

// Main story chapters
export const CHAPTERS = [
  { id: 1, title: 'ناخدای پیر', intro: 'یک ملوان جوان، یک کشتی قدیمی و یک افسانه...', steps: [
    { type: 'talk', npc: 'bahram', text: 'با ناخدا بهرام در خانه‌اش صحبت کن', dialog: 'bahram_intro', target: { npc: 'bahram' } },
    { type: 'board', text: 'سوار کشتی‌ات کنار اسکله شو', target: { ship: true } },
    { type: 'reach', island: 'palm', text: 'به «جزیره‌ی نخل طلایی» برو', target: { island: 'palm' } },
    { type: 'land', island: 'palm', text: 'لنگر بینداز و با 🚣 پیاده شو', target: { island: 'palm' } },
    { type: 'dig', spot: 'tut1', text: 'ضربدر روی ماسه را با ⛏️ حفاری کن', target: { spot: 'tut1' } },
    { type: 'talk', npc: 'bahram', text: 'به بندر برگرد و نامه را به ناخدا بهرام نشان بده', dialog: 'bahram_ch1_end', target: { npc: 'bahram' } },
  ] },
  { id: 2, title: 'نقشه‌ی سه‌تکه', intro: 'نامه‌ای مرموز از ناخدای طوفان، و نقشه‌ای که سه تکه شده...', steps: [
    { type: 'talk', npc: 'taraneh', text: 'با ترانه‌ی نقشه‌کش در بندر صحبت کن', dialog: 'taraneh_ch2', target: { npc: 'taraneh' } },
    { type: 'collect', item: 'mapPiece', count: 3, mapId: 'storm', text: 'تکه‌های نقشه را جمع کن', target: { island: 'monkey' } },
    { type: 'dig', spot: 'stormX', text: 'ضربدر نقشه روی «جزیره‌ی جمجمه‌ی خندان» را حفاری کن', target: { spot: 'stormX' } },
  ] },
  { id: 3, title: 'دزدان دریای رقیب', intro: 'خدمه‌ی ریش‌قرمز دور بندر کمین کرده‌اند...', steps: [
    { type: 'talk', npc: 'bahram', text: 'دفترچه را به ناخدا بهرام نشان بده', dialog: 'bahram_ch3', target: { npc: 'bahram' } },
    { type: 'upgrade', text: 'در کارگاه کشتی‌سازی یک ارتقا بخر', target: { npc: 'jahangir' } },
    { type: 'defeat', count: 3, text: 'سه کشتی دزدان رقیب را شکست بده', target: { enemies: true } },
  ] },
  { id: 4, title: 'ناخدا ریش‌قرمز', intro: 'بزرگ‌ترین و بداخلاق‌ترین دزد دریاها منتظر توست!', steps: [
    { type: 'boss', boss: 'redbeard', text: 'ناخدا ریش‌قرمز را نزدیک «جزیره‌ی کاکتوس» شکست بده', target: { island: 'cactus', offset: [140, 0] } },
    { type: 'pickup', item: 'redGem', text: 'گوهر سرخ را از روی آب بردار', target: { loot: true } },
  ] },
  { id: 5, title: 'جنگل زمردین', intro: 'آبشاری بلند، جنگلی انبوه و اردوگاهی فراموش‌شده...', steps: [
    { type: 'talk', npc: 'taraneh', text: 'با ترانه درباره‌ی معبد صحبت کن', dialog: 'taraneh_ch5', target: { npc: 'taraneh' } },
    { type: 'land', island: 'jungle', text: 'به «جنگل زمردین» برو و پیاده شو', target: { island: 'jungle' } },
    { type: 'interact', obj: 'explorerCamp', text: 'از طناب کنار آبشار بالا برو و اردوگاه کاشف را پیدا کن', target: { obj: 'explorerCamp' } },
  ] },
  { id: 6, title: 'معبد خورشید', intro: 'سنگ‌های خورشید، تله‌های بامزه و گوهری سبز...', steps: [
    { type: 'enter', interior: 'temple', text: 'وارد معبد خورشید شو', target: { obj: 'templeDoor' } },
    { type: 'puzzle', puzzle: 'sunTiles', text: 'مجسمه‌ها را بچرخان، از سنگ غلتان فرار کن، سنگ‌ها را به ترتیب نقاشی فشار بده (ماه، ستاره، خورشید، موج) و صندوق را باز کن', target: null },
  ] },
  { id: 7, title: 'اختاپوس غول‌پیکر', intro: 'چیزی بزرگ و صورتی زیر گورستان کشتی‌ها منتظر است...', steps: [
    { type: 'boss', boss: 'octopus', text: 'به «گورستان کشتی‌ها» برو و اختاپوس را قلقلک بده!', target: { island: 'wreck', offset: [0, -230] } },
    { type: 'dive', obj: 'blueGemChest', text: 'شیرجه بزن و صندوق زیر آب را باز کن', target: { obj: 'blueGemChest' } },
  ] },
  { id: 8, title: 'غار بلورها', intro: 'نوری که از دل کریستال‌ها می‌گذرد...', steps: [
    { type: 'enter', interior: 'crystal', text: 'وارد «غار بلورها» شو', target: { obj: 'crystalDoor' } },
    { type: 'puzzle', puzzle: 'crystals', text: 'کریستال‌ها را بچرخان تا نور به در برسد', target: null },
  ] },
  { id: 9, title: 'کشتی ارواح', intro: 'شب که شد، نوری سبز روی آب می‌رقصد...', steps: [
    { type: 'boss', boss: 'ghost', night: true, text: 'شب نزدیک «صخره‌ی نهنگ» کشتی ارواح را شکست بده', target: { island: 'whale', offset: [260, 0] } },
    { type: 'pickup', item: 'stormCompass', text: 'قطب‌نمای طوفان را بردار', target: { loot: true } },
  ] },
  { id: 10, title: 'تاج ناخدای طوفان', intro: 'از دل طوفان بگذر و افسانه شو!', steps: [
    { type: 'reach', island: 'secret', text: 'از دیوار طوفان رد شو و به «جزیره‌ی تاج طوفان» برس', target: { island: 'secret' } },
    { type: 'land', island: 'secret', text: 'روی جزیره پیاده شو', target: { island: 'secret' } },
    { type: 'interact', obj: 'stormGate', text: 'سه گوهر را در دروازه‌ی طوفان بگذار', target: { obj: 'stormGate' } },
    { type: 'dig', spot: 'crownSpot', text: 'گنج افسانه‌ای را حفاری کن!', target: { spot: 'crownSpot' } },
    { type: 'talk', npc: 'bahram', text: 'با تاج به بندر مرجان برگرد', dialog: 'ending', target: { npc: 'bahram' } },
  ] },
];

export const SIDE_QUESTS = [
  { id: 'delivery', giver: 'rahim', name: 'بار برای بندر نسیم', desc: 'جعبه‌ی بار را ظرف ۸ دقیقه به بانو شیرین در «بندر نسیم» برسان.', reward: 320, xp: 80, icon: '📦', repeat: true },
  { id: 'rescue', giver: 'yunes', name: 'نجات ملوان', desc: 'یک ملوان روی «جزیره‌ی تک‌درخت» گیر افتاده. سوارش کن و به بندر برگردان.', reward: 260, xp: 90, icon: '🛟', repeat: true },
  { id: 'race', giver: 'kian', name: 'مسابقه‌ی قایق‌رانی', desc: 'از همه‌ی حلقه‌های شناور دور بندر عبور کن! زیر ۹۰ ثانیه = طلا', reward: 300, xp: 100, icon: '🏁', repeat: true },
  { id: 'timed', giver: 'taraneh', name: 'گنج زمان‌دار', desc: 'ترانه محل یک گنج را علامت زده؛ ظرف ۶ دقیقه پیدایش کن!', reward: 0, xp: 90, icon: '⏳', repeat: true },
  { id: 'photo', giver: 'niloofar', name: 'عکاس دریا', desc: 'از حیوانات کمیاب در حالت عکاسی 📸 عکس بگیر: نهنگ، دلفین، پنگوئن، لاک‌پشت طلایی و ماهی رنگین‌کمان.', reward: 600, xp: 200, icon: '📸' },
  { id: 'fishKian', giver: 'kian', name: 'ماهی برای کیان', desc: 'سه ماهی (هر نوعی) برای کیان بیاور.', reward: 90, xp: 50, icon: '🐟', repeat: true },
  { id: 'lostCat', giver: 'goli', name: 'گربه‌ی گمشده', desc: 'گربه‌ی خاله گلی در «جزیره‌ی گل‌ها» گم شده. پیدایش کن!', reward: 150, xp: 80, icon: '🐱' },
  { id: 'fruit', giver: 'goli', name: 'میوه برای کافه', desc: '۵ میوه‌ی استوایی برای کافه بیاور (از جنگل زمردین یا بازار).', reward: 140, xp: 60, icon: '🥭', repeat: true },
  { id: 'lighthouse', giver: 'yunes', name: 'روشن کردن فانوس', desc: 'شب از فانوس دریایی بالا برو و چراغ بزرگ را روشن کن.', reward: 180, xp: 70, icon: '🗼' },
];

export const RARE_ANIMALS = { whale: 'نهنگ', dolphin: 'دلفین', penguin: 'پنگوئن', goldTurtle: 'لاک‌پشت طلایی', rainbowFish: 'ماهی رنگین‌کمان', monkey: 'میمون', crab: 'خرچنگ' };

export const TIPS = [
  'نکته: باد موافق سرعت کشتی را زیاد می‌کند؛ پرچم جهت باد را نشان می‌دهد.',
  'نکته: برق‌های روی ماسه یعنی گنج کوچکی زیر خاک است!',
  'نکته: بطری‌های شناور پیام و سرنخ دارند.',
  'نکته: در طوفان بادبان‌ها را کم کن تا کنترل کشتی راحت‌تر شود.',
  'نکته: گلوله‌ی زنجیری سرعت دشمن را کم و گلوله‌ی رنگی او را گیج می‌کند.',
  'نکته: گنج‌های کمیاب را به موزه بده تا تجربه و افتخار بگیری.',
  'نکته: قیمت‌های بازار هر روز عوض می‌شود؛ ارزان بخر، گران بفروش!',
  'نکته: با دو انگشت روی صفحه زوم کن.',
];

export const WEATHER_TYPES = {
  sunny: { name: 'آفتابی', icon: '☀️' },
  cloudy: { name: 'ابری', icon: '⛅' },
  foggy: { name: 'مه‌آلود', icon: '🌫️' },
  rainy: { name: 'بارانی', icon: '🌧️' },
  storm: { name: 'طوفانی', icon: '⛈️' },
};
