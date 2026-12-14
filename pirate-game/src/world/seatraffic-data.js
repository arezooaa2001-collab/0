// Friendly sea traffic (game/seatraffic.js): merchant ships sailing trade routes between islands and fishing
// boats working fishing grounds. Routes are lists of island ids; each leg aims for deep water just off the next
// island (checked against the terrain at load, so islands added later by region modules are respected).
// A region module can add traffic with `game.sys.seatraffic.addRoute(['port', 'myIsland', ...])` at load time,
// or fishing grounds with `addGrounds('myIsland', [dirX, dirZ])` (see the API at the top of seatraffic.js).

export const CAPTAINS = {
  capMehrdad: {
    name: 'ناخدا مهرداد', role: 'تاجر ابریشم', look: { skin: 0xd99a6c, hair: 0x1e1e1e, beard: 0x1e1e1e, hairStyle: 'short', hat: 'turban', coat: 0x16a085, shirt: 0xf6e7c1, pants: 0x3b3b3b, scarf: 0xf2c14e, fat: true },
    hello: ['سلام ای ناخدای جوان! 📯 ابریشم شرق، چای کوهستان، ادویه‌ی تند! هر چی بخوای دارم!', 'به‌به! باز هم تو! بیا جلو، امروز ابریشم‌هام از همیشه نرم‌ترن! 🧵'],
    news: ['شنیدم یه نقشه توی یه بطری پیدا شده... گنج زیر ماسه‌های یه جزیره! روی نقشه‌ت علامتش رو زدم. ❌', 'میگن دزدهای رقیب از رنگ می‌ترسن! گلوله‌ی رنگی همراهت باشه. 🎨'],
    sells: [['silk', 1.0], ['tea', 0.95], ['spice', 1.05]], buys: 'fish',
  },
  capSoosan: {
    name: 'بانو سوسن', role: 'تاجر میوه و کاکائو', look: { skin: 0xeab38f, hair: 0x9a3b1e, hairStyle: 'braid', hat: 'tricorn', coat: 0xd1442f, shirt: 0xffffff, skirt: true, pants: 0x2c3e50, scarf: 0x3fae5a },
    hello: ['آهای! کشتی شما چه قشنگه! 🥭 میوه‌ی تازه، کاکائوی شیرین... بفرمایید!', 'بازم سلام! امروز موزهام از شاه میمون‌ها هم خوشمزه‌ترن! 🍌'],
    news: ['شاه میمون‌ها موز خیلی دوست داره. اگه بهش موز بدی، شاید یه چیز باارزش بهت بده! 🐒', 'یه گنج زیر ماسه‌ها منتظرته! روی نقشه‌ت علامت زدم. ❌'],
    sells: [['fruit', 0.95], ['cocoa', 1.0], ['banana', 1.0]], buys: 'gems',
  },
  capJamshid: {
    name: 'ناخدا جمشید', role: 'تاجر ابزار و ادویه', look: { skin: 0xc98d62, hair: 0xeeeeee, beard: 0xeeeeee, hairStyle: 'bald', hat: 'captain', coat: 0x1d3557, shirt: 0xffffff, pants: 0x3b3b3b, eyepatch: true },
    hello: ['هو هو هو! 📯 یه کشتی دوست! جعبه‌ابزار، طعمه، ادویه... همه‌چی برای یه سفر خوب!', 'دوباره تو! دریا کوچیکه، نه؟ 😄 بیا ببین چی آوردم.'],
    news: ['شب‌ها نزدیک جزیره‌ی جمجمه نرو؛ کشتی ارواح شوخیش گل می‌کنه! 👻', 'یه نقشه‌ی قدیمی دارم... جای یه گنج! برات علامتش زدم. ❌'],
    sells: [['repairKit', 0.9], ['bait', 1.0], ['spice', 0.95], ['chainShot', 1.0]], buys: 'fish',
  },
  capFarideh: {
    name: 'بانو فریده', role: 'آشپز کشتی تجاری', look: { skin: 0xf2caa6, hair: 0x5a2d16, hairStyle: 'bun', hat: 'bandana', bandana: 0xf2c14e, coat: 0x6a3d9a, shirt: 0xfff1d6, skirt: true, pants: 0x3b3b3b, apron: 0xffffff },
    hello: ['سلام عزیزم! 🍲 غذای داغ داریم، چای تازه‌دم و گلوله‌ی رنگی برای شیطونی!', 'باز هم تو؟ گرسنه‌ای؟ معلومه که گرسنه‌ای! 😄'],
    news: ['قزل‌آلای یخی فقط توی آب‌های سرد جنوب پیدا می‌شه. ننه گلاب عاشقشه! 🐟', 'یه بطری شناور دیدم که برق می‌زد! روی نقشه‌ت علامت زدم. ❌'],
    sells: [['meal', 0.9], ['tea', 1.0], ['colorShot', 1.0]], buys: 'fish',
  },
};

// merchants: ship type, colours (HULL / SAIL / FLAGS ids from data.js; flagColor = flag cloth, never pirate black), captain, route (island ids, looped)
export const MERCHANTS = [
  { captain: 'capMehrdad', type: 'galleon', hull: 'natural', sail: 'cream', flag: 'anchor', flagColor: '#1f6fb5', route: ['port', 'cactus', 'temple', 'port2', 'skull', 'gull'], speed: 7 },
  { captain: 'capSoosan', type: 'brigantine', hull: 'yellow', sail: 'striped', flag: 'sun', flagColor: '#e8572e', route: ['port', 'turtle', 'jungle', 'mushroom', 'crystal', 'flower', 'twins'], speed: 7.5 },
  { captain: 'capJamshid', type: 'brigantine', hull: 'teal', sail: 'white', flag: 'star', flagColor: '#14866d', route: ['port2', 'shell', 'crescent', 'volcano', 'wreck', 'twins', 'cactus', 'temple'], speed: 8 },
  { captain: 'capFarideh', type: 'sloop', hull: 'purple', sail: 'cream', flag: 'heart', flagColor: '#8a4fc8', route: ['port', 'palm', 'whale', 'ice', 'monkey', 'gull'], speed: 8.5 },
];

// fishing boats: grounds = island + direction (from the island centre) to deep water nearby
export const FISHERS = [
  { type: 'sloop', hull: 'natural', sail: 'white', flag: 'wave', flagColor: '#2a8fd0', grounds: [['port', [-0.75, -0.65]], ['palm', [0.8, 0.5]]] },
  { type: 'rowboat', hull: 'red', grounds: [['port', [0.8, -0.6]], ['cactus', [-0.8, 0.3]]] },
  { type: 'sloop', hull: 'navy', sail: 'cream', flag: 'parrot', flagColor: '#f4f0e0', grounds: [['turtle', [0.7, -0.7]], ['flower', [0.5, -0.8]]] },
  { type: 'rowboat', hull: 'yellow', grounds: [['port2', [-0.8, 0.4]], ['shell', [-0.9, -0.2]]] },
];

export const SEA_TEXT = {
  wave: ['👋 سلام!', '⛵ سفر بخیر!', '😄 هوی!', '🐟 ماهی زیاده!', '📯 دوو دووو!'],
  fishers: ['🐟 امروز ماهی زیاده!', '🎣 تور پر شد!', '🐦 مرغ‌ها گرسنه‌ان!', '😄 سلام ناخدا!'],
  hailBusy: 'الان کشتی‌ها در حال جنگن! ⚔️ بعداً صدامون کن!',
  bye: ['باد موافق! ⛵', 'سفر بخیر ناخدا! 📯', 'دریا آروم باشه! 🌊'],
};
