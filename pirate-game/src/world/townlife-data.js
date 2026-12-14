// Town life data: who does what, where and when, on each settlement (plain data, read by game/townlife.js).
//
// A town: { id, island, anchor?, r, homes?, exits?, gather?, acts: [...] }
//   island   island id (the town sleeps when the camera is farther than island r + 160 m)
//   anchor   optional local frame for `at` positions; without it positions are absolute world [x, z]:
//              { landmark: 'village' }            isl.landmarks[key] (x, z, yaw)
//              { shore: [dx, dz], inland: 6 }     shore point of the island seen from direction (dx, dz), moved inland;
//                                                 local +z points inland (towards the island centre), +x to the right
//              { center: true }                   island centre, local +z = north
//            local `at: [x, z]` is metres in that frame; `rot` is relative to the frame (0 = facing +z / inland)
//   homes    [[x, z], ...] doors people walk to when they go home (port towns also get every house door automatically)
//   exits    [[x, z], ...] where visitors leave (beach-goers walk back to the shore and fade out)
//   gather   [[x, z], ...] evening meeting points for strollers (tavern front, fountain, lamps...)
//   acts     activities; every act: { k: kind, at: [x, z], rot?, face?: [x, z], when?, rank?, cond?, ...kind params }
//              when: 'day' | 'daylong' | 'evening' | 'night' | 'always' | [fromHour, toHour]   (default 'daylong')
//              rank: 0..1 — the act exists only when rank < quality density (veryLow .3, low .5, medium .75, high 1)
//              cond: 'flag:name' — only after state.story.flags[name] is set (quest unlocks)
//
// Kinds: stroll (added by npcs.addTownsfolk), chat, musician, juggler, painter, sweeper, elder, tag, ball, jumprope, fisher,
//   porter, dogwalker, vendor, watchman, sunbather, swimmer, sandcastle, picnic, kite, snowman, campfire, watcher,
//   beachcomber, forager, toys, stand.
//
// Other islands (e.g. the add-on regions) can get town life in two ways:
//   1. a region module exports `townlife: { anchor, r, acts, homes?, exits?, gather? }` in regions/<type>.js; the island id
//      is filled in automatically for every island of that type, or
//   2. at load time: game.sys.townlife.addTown({ id, island, anchor, acts }) — call it from a system init(), not mid-game
//      (characters and props are pooled at load so nothing compiles or allocates while playing).
//   Example (a fishing village on a region island):
//      townlife: { anchor: { shore: [0, -1], inland: 8 }, acts: [
//        { k: 'fisher', at: [0, -7], rot: Math.PI }, { k: 'ball', at: [6, 2], n: 2 }, { k: 'elder', at: [-5, 3], act: 'knit' },
//        { k: 'musician', at: [2, 6], inst: 'ney', when: 'evening' }, { k: 'sunbather', at: [10, -2], when: 'day' } ] }

const P = Math.PI;

export const TOWNS = [
  // ------------------------------------------------------------------ بندر مرجان
  {
    id: 'port', island: 'port', r: 170,
    gather: [[38, 274], [33, 276], [44, 275], [-35, 258], [-29, 263], [-41, 263], [-10, 266], [-60, 266], [-35, 309]],
    acts: [
      // music & shows on the plaza
      { k: 'musician', at: [-46.5, 273], face: [-35, 278], inst: 'tar', seated: true, audience: 2, when: 'daylong', rank: 0.02 },
      { k: 'juggler', at: [-19, 280], face: [-35, 280], audience: 3, when: 'day', rank: 0.1 },
      { k: 'musician', at: [31, 271], face: [40, 286], inst: 'tombak', seated: true, audience: 0, when: 'evening', rank: 0.2 },
      { k: 'musician', at: [36.5, 269.5], face: [40, 286], inst: 'daf', when: 'evening', rank: 0.45 },
      // harbour work
      { k: 'porter', path: [[1.2, 199], [1.2, 232], [13.5, 238.5]], carry: 'crate', n: 2, when: 'day', rank: 0.05 },
      { k: 'porter', path: [[-81.2, 197], [-81.2, 232], [-88.5, 237]], carry: 'sack', n: 1, when: 'day', rank: 0.35 },
      { k: 'fisher', at: [-81.3, 189], rot: P, when: [5, 20], rank: 0.08 },
      { k: 'fisher', at: [-120, 231.6], rot: P, when: [6, 21], rank: 0.4 },
      { k: 'fisher', at: [-3.4, 205], rot: -P / 2, kid: true, when: 'day', rank: 0.7 },
      { k: 'vendor', at: [-30, 242.6], face: [-30, 252], goods: 'fish', when: 'day', rank: 0.12 },
      { k: 'vendor', at: [-57, 281], face: [-45, 281], goods: 'fruit', when: 'day', rank: 0.5 },
      { k: 'sweeper', path: [[-118, 244], [-62, 244.5], [-20, 245], [28, 245]], when: [6, 18], rank: 0.25 },
      // painter by the lighthouse path
      { k: 'painter', at: [-136, 243.5], face: [-160, 222], when: 'day', rank: 0.15 },
      // elders on the benches
      { k: 'elder', at: [-48, 262], bench: true, act: 'feed', pigeons: 7, when: 'daylong', rank: 0.03 },
      { k: 'elder', at: [-22, 262], bench: true, act: 'knit', when: 'daylong', rank: 0.3 },
      { k: 'elder', at: [-110, 248], bench: true, act: 'read', when: 'day', rank: 0.55 },
      // kids
      { k: 'tag', at: [-63, 274], r: 6, n: 3, when: 'day', rank: 0.06 },
      { k: 'ball', at: [-9, 255], r: 3.2, n: 2, kick: true, when: 'day', rank: 0.18 },
      { k: 'jumprope', at: [-52, 296], face: [-35, 296], when: 'day', rank: 0.38 },
      { k: 'kite', at: [-122, 266], when: 'day', cond: 'flag:tlKite', rank: 0 },
      { k: 'toys', at: [-25, 254.5], when: 'day', cond: 'flag:tlToys', rank: 0 },
      // dog walk round the fountain
      { k: 'dogwalker', path: [[-50, 256], [-52, 274], [-18, 276], [-17, 256]], coat: 0xb07a45, when: 'daylong', rank: 0.22 },
      { k: 'picnic', at: [-140, 276], face: [-150, 256], n: 2, when: 'day', rank: 0.6 },
      // neighbours chatting
      { k: 'chat', at: [-27.5, 259.5], n: 3, when: 'daylong', rank: 0.04 },
      { k: 'chat', at: [-47, 289], n: 2, when: 'day', rank: 0.14 },
      { k: 'chat', at: [-71, 244], n: 3, who: 'sailor', when: 'daylong', rank: 0.09 },
      { k: 'chat', at: [7, 289], n: 2, who: 'elder', when: 'day', rank: 0.33 },
      { k: 'chat', at: [-18, 296], n: 2, who: 'kid', props: 'ball', when: 'day', rank: 0.52 },
      { k: 'chat', at: [43, 276], n: 3, when: 'evening', rank: 0.16 },
      { k: 'chat', at: [-35, 260.5], n: 2, when: 'evening', rank: 0.36 },
      // after dark: the night watchman lights his way from lamp to lamp
      { k: 'watchman', path: [[-128, 241.6], [-88, 241.6], [-48, 241.6], [-8, 241.6], [32, 241.6], [10, 284], [-10, 270], [-35, 314], [-60, 270], [-80, 280]], when: 'night', rank: 0 },
      // the band (unlocked by Amu Nava's quest) plays by the tavern in the evening
      { k: 'musician', at: [27.5, 276.5], face: [33, 270], inst: 'ney', when: [16, 23], cond: 'flag:tlBand', rank: 0 },
      { k: 'musician', at: [29.5, 280], face: [33, 270], inst: 'daf', when: [16, 23], cond: 'flag:tlBand', rank: 0 },
    ],
  },
  // ------------------------------------------------------------------ بندر نسیم
  {
    id: 'port2', island: 'port2', r: 120,
    gather: [[1286, -1492], [1268, -1488], [1290, -1484]],
    acts: [
      { k: 'fisher', at: [1215.6, -1488.6], rot: -P / 2, when: [5, 20], rank: 0.05 },
      { k: 'porter', path: [[1236, -1488.4], [1262, -1488.4], [1274, -1494]], carry: 'barrel', n: 1, when: 'day', rank: 0.2 },
      { k: 'vendor', at: [1279.05, -1482], rot: P / 2, goods: 'fish2', when: 'day', rank: 0.1 },
      { k: 'ball', at: [1292, -1476], r: 3, n: 2, when: 'day', rank: 0.3 },
      { k: 'musician', at: [1287, -1501], face: [1280, -1490], inst: 'ney', when: 'daylong', rank: 0.15 },
      { k: 'elder', at: [1300, -1502], rot: -P / 2, act: 'knit', stool: true, when: 'daylong', rank: 0.45 },
      { k: 'watchman', path: [[1264, -1495], [1264, -1485], [1286, -1492], [1300, -1478], [1306, -1500]], when: 'night', rank: 0 },
      { k: 'chat', at: [1268, -1480], n: 2, who: 'sailor', when: 'daylong', rank: 0.25 },
      { k: 'chat', at: [1290, -1494], n: 3, when: 'evening', rank: 0.1 },
      { k: 'toys', at: [1296, -1490], when: 'day', cond: 'flag:tlToys', rank: 0 },
    ],
  },
  // ------------------------------------------------------------------ islands
  {
    id: 'palmBeach', island: 'palm', anchor: { shore: [-1, -0.2], inland: 7 }, r: 125, exits: [[0, -4]],
    acts: [
      { k: 'sunbather', at: [-6, 2], rot: P * 0.9, umbrella: true, when: 'day', rank: 0.05 },
      { k: 'sunbather', at: [-3.2, 2.6], rot: P * 1.1, when: 'day', rank: 0.4 },
      { k: 'swimmer', at: [0, -16], r: 6, when: 'day', rank: 0.1 },
      { k: 'swimmer', at: [7, -14], r: 4, float: true, when: 'day', rank: 0.5 },
      { k: 'sandcastle', at: [4, -1], rot: P, when: 'day', rank: 0.15 },
      { k: 'ball', at: [9, 3], r: 3.5, n: 2, beach: true, when: 'day', rank: 0.2 },
      { k: 'picnic', at: [-2, 9], rot: 0.3, n: 3, when: 'day', rank: 0.3 },
    ],
  },
  {
    id: 'iceVillage', island: 'ice', anchor: { landmark: 'village' }, r: 200, homes: [[0, 7], [-6.2, 3.1], [6.2, 3.1]],
    acts: [
      { k: 'snowman', at: [-3, -5], n: 2, when: 'day', rank: 0.05 },
      { k: 'fisher', at: [6, -8], rot: P, ice: true, seated: true, when: 'daylong', rank: 0.2 },
      { k: 'elder', at: [-7, -1], rot: 0.9, act: 'knit', stool: true, when: 'daylong', rank: 0.35 },
      { k: 'tag', at: [2, -12], r: 5, n: 2, when: 'day', rank: 0.6 },
    ],
  },
  {
    id: 'jungleCamp', island: 'jungle', anchor: { landmark: 'camp' }, r: 250, homes: [[3, 2]],
    acts: [
      { k: 'campfire', at: [0, 0], n: 2, when: 'always', rank: 0.05 },
      { k: 'forager', at: [-6, 8], r: 9, prop: 'butterflyNet', when: 'day', rank: 0.3 },
    ],
  },
  {
    id: 'monkeyVisit', island: 'monkey', anchor: { landmark: 'king' }, r: 160, exits: [[0, 18]],
    acts: [
      { k: 'watcher', at: [4, 9], face: [0, 0], tool: 'camera', when: 'day', rank: 0.1 },
      { k: 'watcher', at: [-5, 8], face: [0, 0], tool: 'spyglass', when: 'day', rank: 0.4 },
    ],
  },
  {
    id: 'crescentLagoon', island: 'crescent', anchor: { shore: [-0.7, -0.7], inland: 6 } /* the solid back of the ring (east is the lagoon mouth) */, r: 120, exits: [[0, -3]],
    acts: [
      { k: 'swimmer', at: [0, -14], r: 5, when: 'day', rank: 0.1 },
      { k: 'sunbather', at: [3, 2], rot: P, umbrella: true, when: 'day', rank: 0.3 },
    ],
  },
  {
    id: 'turtleBeach', island: 'turtle', anchor: { shore: [0.2, 1], inland: 6 }, r: 90, exits: [[0, -3]],
    acts: [
      { k: 'watcher', at: [6, 1], rot: P, tool: 'camera', when: 'day', rank: 0.15 },
      { k: 'beachcomber', at: [-4, 0], r: 10, when: 'day', rank: 0.35 },
    ],
  },
  {
    id: 'twinsShore', island: 'twins', anchor: { shore: [-0.3, -1], inland: 9 }, r: 100, exits: [[0, -5]],
    acts: [
      { k: 'kite', at: [0, 2], when: 'day', rank: 0.1 },
      { k: 'stand', at: [-2.5, 0.5], face: [0, 2], anim: 'point', when: 'day', rank: 0.2 },
    ],
  },
  {
    id: 'flowerMeadow', island: 'flower', anchor: { landmark: 'meadow' }, r: 100, exits: [[0, -14]],
    acts: [
      { k: 'painter', at: [7, -3], rot: -0.6, when: 'day', rank: 0.1 },
      { k: 'picnic', at: [-7, -4], rot: 0.5, n: 2, when: 'day', rank: 0.3 },
    ],
  },
  {
    id: 'shellBeach', island: 'shell', anchor: { shore: [-0.87, 0.5], inland: 5 } /* the side facing the world centre: the island's far side is past the 2350 m edge */, r: 90, exits: [[0, -3]],
    acts: [{ k: 'beachcomber', at: [0, 0], r: 12, when: 'day', rank: 0.1 }],
  },
  {
    id: 'cactusCamp', island: 'cactus', anchor: { shore: [0, 1], inland: 10 }, r: 100, exits: [[0, -6]],
    acts: [{ k: 'stand', at: [4, 2], rot: 0.5, anim: 'read', prop: 'map', when: 'day', rank: 0.2 }],
  },
  {
    id: 'mushroomWood', island: 'mushroom', anchor: { shore: [1, 0], inland: 12 }, r: 110, exits: [[0, -8]],
    acts: [{ k: 'forager', at: [0, 4], r: 10, prop: 'mushroomBasket', when: 'day', rank: 0.2 }],
  },
];

// ------------------------------------------------------------------ speech bubbles (Persian, short)
export const TL_TEXT = {
  hello: ['سلام ناخدا! 👋', 'روز بخیر!', 'به‌به! ناخدای معروف!', 'سلام سلام! ⛵', 'چه کلاه قشنگی! 🎩', 'خوش اومدی!'],
  helloNight: ['شب بخیر ناخدا! 🌙', 'هوا خنک شده!', 'خواب‌های طلایی! ✨'],
  kidFollow: ['منم بیام؟! 😄', 'ناخدا! صبر کن!', 'منم دزد دریایی‌ام! 🏴‍☠️', 'گنج کجاست؟! 💰'],
  kidBye: ['مامانم صدام کرد! 👋', 'خداحافظ ناخدا!', 'فردا باز بازی کنیم!'],
  cheer: ['👏 آفرین!', 'هورا! 🎉', 'چه رقصی! 💃', 'دوباره! دوباره!', 'وای! 😍'],
  treasure: ['گنج آوردی؟! 🎉', 'هورا برای ناخدا! 🏆', 'چه برق قشنگی! 💎', 'آفرین ناخدا! 👏'],
  fish: ['ماهی تازه! ماهی تازه! 🐟', 'ساردین داغ داغ!', 'از دریا به سفره! 🐠'],
  fish2: ['ماهی نسیمی! 🐟', 'تازه‌تر از این نداریم!', 'خرچنگ‌های قلقلکی! 🦀'],
  fruit: ['انبه‌ی شیرین! 🥭', 'موز طلایی! 🍌', 'میوه‌ی جنگلی، تازه تازه!'],
  juggle: ['هوپ! هوپ! 🤹', 'سه تا توپ، یه دلقک!', 'ببینید! بدون دست! (شوخی کردم 😅)'],
  painter: ['این آبی‌ها رو ببین! 🎨', 'دریا امروز رنگ فیروزه‌ست!', 'یه کم طلایی برای خورشید...'],
  watch: ['ساعت دوازده و همه‌چی آرومه! 🔔', 'فانوس‌ها روشنه، بخوابید راحت! 🏮', 'شب بخیر بندر! 🌙'],
  sweep: ['جارو جارو، تمیز تمیز! 🧹', 'کی این همه پوست موز ریخته؟! 🍌'],
  tag: ['گرفتمت! 😆', 'تو گرگی! 🐺', 'نمی‌تونی بگیری! 😝'],
  fisher: ['آخ جون! گرفتم! 🐟', 'این یکی بزرگه!', 'یه چکمه‌ی دیگه؟! 🥾'],
  elder: ['بیاین کفترها، بیاین! 🕊️', 'جوون که بودم...', 'هوای بندر بهترین دواست!'],
  dog: ['هاپ هاپ! 🐶', 'آروم پسر، آروم! 😄'],
  porter: ['هوپ! یه جعبه‌ی دیگه! 📦', 'چقدر سنگینه! 😅', 'آخرین جعبه... شاید!'],
  beach: ['آب عالیه! 🌊', 'یه قلعه‌ی شنی دیگه! 🏰', 'آفتاب‌گیر یادت نره! ☀️'],
  campfire: ['یه داستان ترسناک... نه نه، خنده‌دار! 😄', 'سیب‌زمینی کبابی کیه؟ 🥔', 'صدای آبشار رو بشنو...'],
  ice: ['برف‌بازی! ⛄', 'دماغ هویجی کجاست؟! 🥕', 'پنگوئن‌ها دارن نگاه می‌کنن! 🐧'],
  watcher: ['هیس! میمون‌ها دارن می‌رقصن! 🐒', 'چه عکسی شد! 📸', 'اونجا رو ببین! 🔭'],
};
