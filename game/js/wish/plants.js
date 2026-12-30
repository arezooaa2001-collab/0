// What a wish can let grow out of the ground. Every line: name for Claude, plant, colours and the like,
// and the words by which the quick reader knows it (already in the plain spelling of interp.js).
const FA = '(?<![\\u0600-\\u06ff])', FE = '(?: ?(?:ها|های|هایی|ای|ی|یی|رو|را|و|هاش|ا))?(?![\\u0600-\\u06ff])', G = '(?:گل ?(?:های)? ?)?', T = '(?:درخت ?(?:های)? ?)?';
const L = [
  ['glow_flower', 'bloom', { size: 1.4 }, 'گل ?(?:های)? (?:نورانی|درخشان|فضایی|بیگانه|شب ?تاب|جادویی)', '(?:glowing|alien|magic(?:al)?) flower'],
  ['glow_mushroom', 'fungi', { o: { c: [0x38e0d0, 0x58a8ff, 0xb070ff], glow: .9, stalk: 0x9ad8d8 }, size: 1.6 }, 'قارچ ?(?:های)? (?:نورانی|درخشان|شب ?تاب|جادویی|رنگی)', '(?:glowing|magic(?:al)?) mushroom'],
  ['lotus', 'lily', { size: 1.4 }, G + 'نیلوفر(?: ابی)?', 'lotus(?:es)?|water ?lil(?:y|ies)'],
  ['rose', 'rose', {}, 'گل ?(?:های)? (?:رز|سرخ|محمدی)|رز', 'rose'],
  ['tulip', 'tulip', {}, G + 'لاله', 'tulip'],
  ['poppy', 'poppy', {}, G + 'شقایق', 'popp(?:y|ies)'],
  ['narcissus', 'narcis', {}, G + 'نرگس', 'daffodil|narciss(?:us|i)'],
  ['sunflower', 'sunflower', {}, G + 'افتاب ?گرد[او]ن', 'sunflower'],
  ['jasmine', 'daisy', { o: { c: [0xfffdf4], eye: 0xf2e6a8, n: 14 }, size: .8 }, G + 'یاس', 'jasmine'],
  ['daisy', 'daisy', {}, G + '(?:بابونه|مینا|مروارید|داوودی|مارگریت)', 'dais(?:y|ies)|chamomile'],
  ['lavender', 'spike', { o: { c: [0x7a5fd0, 0x8f74e0, 0x6a50bc] } }, G + '(?:اسطو?خ?ودوس|لاوندر)', 'lavender'],
  ['hyacinth', 'spike', { o: { c: [0xe06aa6, 0x5a78e0, 0xf2eef6, 0x9a5fd0], h: .75 } }, G + 'سنبل', 'hyacinth|lupin(?:e)?'],
  ['iris', 'iris', {}, G + '(?:زنبق|سوسن|ارکیده)', 'iris(?:es)?|orchid|lil(?:y|ies)'],
  ['saffron', 'crocus', {}, G + 'زعفران', 'saffron|crocus(?:es)?'],
  ['hibiscus', 'hibiscus', {}, G + 'ختمی', 'hibiscus'],
  ['dandelion', 'puffs', {}, G + 'قاصدک', 'dandelion'],
  ['bluebell', 'bell', {}, G + 'استکانی', 'bluebell'],
  ['buttercup', 'gold', {}, null, 'buttercup'],
  ['mushroom', 'fungi', {}, 'قارچ', 'mushroom|toadstool'],
  ['coral', 'reef', { v: 6, size: 1.6 }, 'مرجان', 'coral'],
  ['shell', 'shells', { size: 1.4 }, 'صدف', '(?:sea ?)?shell'],
  ['cherry', 'sakura', { wood: 1 }, '(?:درخت|شکوفه) ?(?:های)? گیلاس', 'cherry (?:tree|blossom)|sakura'],
  ['palm', 'palm', { wood: 1 }, T + '(?:نخل|نارگیل|خرما)', 'palm(?: tree)?'],
  ['pine', 'pine', { wood: 1 }, T + '(?:کاج|صنوبر|سرو)', '(?:pine|christmas|fir|spruce|cypress)(?: tree)?'],
  ['cactus', 'cactus', { wood: 1 }, 'کاکتوس', 'cact(?:us(?:es)?|i)'],
  ['birch', 'birch', { wood: 1 }, T + '(?:توس|غان|سپیدار)', 'birch(?: tree)?'],
  ['maple', 'maple', { wood: 1 }, T + 'افرا|درخت ?(?:های)? پاییزی', 'maple(?: tree)?|autumn tree'],
  ['oak', 'oak', { wood: 1 }, T + 'بلوط', 'oak(?: tree)?'],
  ['acacia', 'acacia', { wood: 1 }, T + '(?:اقاقیا|اکاسیا)', 'acacia(?: tree)?'],
  ['dead_tree', 'dead', { wood: 1 }, 'درخت ?(?:های)? (?:خشک|مرده|بی ?برگ)', '(?:dead|bare|dry) tree'],
  ['fern', 'fern', { size: 1.2 }, 'سرخس', 'fern'],
  ['bush', 'bush', {}, 'بوته|درختچه', 'bush'],
  ['wheat', 'wheat', {}, 'گندم|گندمزار', 'wheat'],
  ['jungle', '+', { wood: 1, mix: [['jungle', .4], ['palm', .3], ['fern', 1.6]] }, 'جنگل ?(?:های)? (?:استوایی|بارانی|امازون)', 'jungle|rain ?forest'],
  ['forest', '+', { wood: 1, many: 1.6 }, 'جنگل|بیشه', 'forest|woods'],
  ['tree', '+', { wood: 1 }, 'درخت', 'tree'],
  ['flowers', '+', { mix: [['rose', .7], ['tulip', 1], ['daisy', 1.2], ['poppy', .9], ['iris', .7], ['hyacinth', .8], ['buttercup', 1]] }, 'گل|گلستان|گلزار|گل ?کاری', 'flower|blossom']
];
export const PLANTS = Object.fromEntries(L.map(([name, k, o]) => [name, { name, k, ...o }]));
const WORDS = L.map(([name, , , fa, en]) => [name, new RegExp([fa && `${FA}(?:${fa})${FE}`, `(?<!\\p{L})(?:${en})(?:s|es)?(?!\\p{L})`].filter(Boolean).join('|'), 'u')]);
// which tree is at home where
const HOME = { arctic: 'pine', alpine: 'pine', lut: 'palm', island: 'palm', pirate: 'palm', sakura: 'cherry', skyisles: 'cherry', swamp: 'birch', jurassic: 'jungle', volcano: 'dead_tree', moon: 'pine', mars: 'cactus', persepolis: 'pine', prairie: 'maple' };

// the plant a text speaks of: its name and the words that name it, or null
export function plantIn(s) { for (const [name, re] of WORDS) { const m = re.exec(s); if (m) return { name, words: m[0] }; } return null; }
const one = ([n, q]) => [n === 'jungle' ? { name: n, k: 'jungle', wood: 1 } : PLANTS[n], q];
// a name → the list of what to sow, each with its share
export function plantsOf(name, world) {
  const k = String(name).toLowerCase().trim().replace(/[\s-]+/g, '_').replace(/^_|_$/g, ''), hit = PLANTS[k] ?? PLANTS[k.replace(/e?s$/, '')] ?? PLANTS[k.replace(/s$/, '')] ?? PLANTS[plantIn(String(name).toLowerCase())?.name] ?? PLANTS.flowers;
  if (hit.k !== '+') return { wood: !!hit.wood, L: [[hit, 1]] }; if (hit.mix) return { wood: !!hit.wood, L: hit.mix.map(one) };
  const own = PLANTS[HOME[world] ?? 'oak']; return { wood: true, many: hit.many, L: own.k === '+' ? own.mix.map(one) : hit.many && !HOME[world] ? [[PLANTS.oak, 1], [PLANTS.birch, .5], [PLANTS.bush, 1]] : [[own, 1]] };
}
