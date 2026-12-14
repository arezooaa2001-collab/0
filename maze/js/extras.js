// extras.js — arsenal, workshop upgrades, outfits, coins, treasure chests, helper drone, power-ups,
// shield bubble, theme weather and floating damage numbers
'use strict';

// ---------------------------------------------------------------- arsenal
const WEAPONS = [
  { id: 'blaster', name: 'تفنگ نوری', short: 'نوری', unlock: 1, dmg: 10, cd: 0.15, mag: 16, reload: 1.15, speed: 72, life: 1.4, pellets: 1, spread: 0, knock: 1,
    col: '#9ffcff', glow: '#4ff0ff', body: '#2fb5a8', snd: 'shoot', muzzleZ: 0.44, kick: 0.005, recoil: 1 },
  { id: 'spread', name: 'تفنگ پخشی', short: 'پخشی', unlock: 3, dmg: 6.5, cd: 0.5, mag: 6, reload: 1.35, speed: 58, life: 0.42, pellets: 7, spread: 0.085, knock: 0.35,
    col: '#ffc4ee', glow: '#ff5ac8', body: '#c04a9a', snd: 'spread', muzzleZ: 0.53, kick: 0.02, recoil: 1.5 },
  { id: 'laser', name: 'لیزر رگباری', short: 'لیزر', unlock: 6, dmg: 4, cd: 0.07, mag: 40, reload: 1.6, speed: 110, life: 1.0, pellets: 1, spread: 0.016, knock: 0.25,
    col: '#d6ffa6', glow: '#7aff4a', body: '#4f9a34', snd: 'laser', muzzleZ: 0.73, kick: 0.0015, recoil: 0.35 },
  { id: 'bubble', name: 'حباب‌انداز', short: 'حباب', unlock: 10, dmg: 34, cd: 0.75, mag: 5, reload: 1.7, speed: 21, life: 2.6, pellets: 1, spread: 0, grav: 7, splash: 3.2, knock: 1.5,
    col: '#ffe9a0', glow: '#ffb02a', body: '#d08a2a', snd: 'bubble', muzzleZ: 0.52, kick: 0.012, recoil: 1.4 },
  // hits instantly and jumps on to the creatures nearest the first one
  { id: 'chain', name: 'صاعقهٔ زنجیره‌ای', short: 'صاعقه', unlock: 15, dmg: 15, cd: 0.36, mag: 10, reload: 1.5, speed: 0, life: 0, pellets: 1, spread: 0, knock: 0.45, hitscan: true, chain: 3, chainR: 7.5,
    col: '#eef4ff', glow: '#7aa8ff', body: '#3f5fb8', snd: 'zap', muzzleZ: 0.5, kick: 0.012, recoil: 1.1 },
  // a spinning disc that flies out, cuts through every creature in its way and comes back to you
  { id: 'disc', name: 'دیسک بومرنگی', short: 'دیسک', unlock: 22, dmg: 17, cd: 0.55, mag: 5, reload: 1.3, speed: 24, life: 3.2, pellets: 1, spread: 0, knock: 0.7, boomer: true, range: 15,
    col: '#ffe0c0', glow: '#ff8a3a', body: '#b8582a', snd: 'disc', muzzleZ: 0.46, kick: 0.008, recoil: 0.9 },
  // ---- v6: bought in the workshop with coins (buy = price)
  { id: 'water', name: 'تفنگ آب‌پاش', short: 'آب‌پاش', buy: 150, unlock: 1, dmg: 3.4, cd: 0.065, mag: 60, reload: 1.4, speed: 30, life: 0.55, pellets: 1, spread: 0.035, grav: 5, knock: 1.7, wet: true,
    col: '#c6f0ff', glow: '#3ab8ff', body: '#2f8ad8', snd: 'water', muzzleZ: 0.52, kick: 0.001, recoil: 0.25 },
  { id: 'beam', name: 'تفنگ لیزری', short: 'پرتو', buy: 300, unlock: 1, dmg: 2.8, cd: 0.05, mag: 90, reload: 1.9, speed: 0, life: 0, pellets: 1, spread: 0, knock: 0.12, hitscan: true, beam: true,
    col: '#ffd6f2', glow: '#ff3d8a', body: '#a8285c', snd: 'beam', muzzleZ: 0.6, kick: 0.0005, recoil: 0.12 },
  { id: 'bshot', name: 'شاتگان حباب', short: 'شاتگان', buy: 350, unlock: 1, dmg: 9, cd: 0.62, mag: 6, reload: 1.6, speed: 26, life: 0.75, pellets: 6, spread: 0.11, splash: 1.25, knock: 0.9, bubbles: true,
    col: '#e6f6ff', glow: '#7ad8ff', body: '#3a8fb0', snd: 'bshot', muzzleZ: 0.5, kick: 0.02, recoil: 1.5 },
  { id: 'sniper', name: 'تفنگ دقیق دوربین‌دار', short: 'دوربین‌دار', buy: 500, unlock: 1, dmg: 75, cd: 1.0, mag: 4, reload: 2.0, speed: 0, life: 0, pellets: 1, spread: 0, knock: 2.2, hitscan: true, pierce: 3, scope: true, casing: '#e8c060',
    col: '#fff6d0', glow: '#ffd23d', body: '#5a6a3a', snd: 'snipe', muzzleZ: 0.86, kick: 0.05, recoil: 2 },
  { id: 'confetti', name: 'نارنجک کنفتی', short: 'کنفتی', buy: 450, unlock: 1, dmg: 60, cd: 0.9, mag: 3, reload: 2.2, speed: 14, life: 1.5, pellets: 1, spread: 0, grav: 16, splash: 4.4, knock: 2.4, lob: true, confetti: true,
    col: '#ffffff', glow: '#ff7ad8', body: '#7a4ac8', snd: 'lob', muzzleZ: 0.5, kick: 0.02, recoil: 1.3 },
  { id: 'icegun', name: 'تفنگ یخ‌زن', short: 'یخ‌زن', buy: 600, unlock: 1, dmg: 6.5, cd: 0.2, mag: 16, reload: 1.5, speed: 55, life: 0.9, pellets: 1, spread: 0.01, knock: 0.2, chill: 0.34,
    col: '#e0fbff', glow: '#7ae8ff', body: '#4a9ac0', snd: 'frost', muzzleZ: 0.54, kick: 0.004, recoil: 0.5 },
  // ---- v7: bomb rounds are never sold: the game gives 200 of them once, ever, when you run dry in the middle of a level
  { id: 'bomb', name: 'تیر بمب', short: 'بمب', gift: true, unlock: 1, dmg: 30, cd: 0.34, mag: 10, reload: 1.3, speed: 34, life: 1.6, pellets: 1, spread: 0, grav: 6, splash: 2.7, knock: 1.5,
    col: '#ffd27a', glow: '#ff7a2a', body: '#7a4a2a', snd: 'bubble', muzzleZ: 0.5, kick: 0.012, recoil: 1.3 }
];
// v7: rounds are bought in the workshop. Coins per round for every gun (a magazine costs this times its size)
const AMMO_PRICE = { blaster: 0.1, spread: 0.3, laser: 0.05, bubble: 0.8, chain: 0.6, disc: 0.7, water: 0.03, beam: 0.025, bshot: 1, sniper: 2.5, confetti: 3, icegun: 0.3, bomb: 0 };
const AMMO_NAME = { blaster: 'تیر نوری', spread: 'تیر پخشی', laser: 'تیر لیزری', bubble: 'حباب انفجاری', chain: 'بار صاعقه', disc: 'دیسک', water: 'آب', beam: 'باتری پرتو', bshot: 'فشنگ حباب', sniper: 'تیر دوربین‌دار', confetti: 'نارنجک کنفتی', icegun: 'گلولهٔ یخ', bomb: 'تیر بمب' };
const WEAPON_DESC = {
  bomb: 'هدیهٔ یک‌باره: گلوله‌های انفجاری که دور و برشان را هم می‌زنند. فروشی نیست.',
  blaster: 'تفنگ همیشگی: سریع، دقیق و قابل اعتماد.', spread: 'هفت گلوله با هم: برای فاصلهٔ نزدیک عالی است.', laser: 'رگبار تند لیزری با خشاب بزرگ.',
  bubble: 'حباب بزرگی پرتاب می‌کند که می‌ترکد و دور و برش را هم می‌زند.', chain: 'صاعقه‌ای که از یک موجود به موجودهای کناری می‌پرد.', disc: 'دیسکی که از موجودات رد می‌شود و به دستت برمی‌گردد.',
  water: 'جریان آب که موجودات را عقب می‌راند و خیسشان می‌کند تا کُند شوند.', beam: 'پرتوی پیوسته؛ تا وقتی ماشه را نگه داری، آسیب می‌زند.',
  bshot: 'شش حباب پخش که هر کدام کمی می‌ترکند.', sniper: 'دوربین دارد (کلیک راست یا نگه داشتن دکمهٔ شلیک) و از چند موجود پشت‌سرهم رد می‌شود.',
  confetti: 'نارنجکی که قل می‌خورد و با انفجاری از کاغذرنگی می‌ترکد.', icegun: 'تیرهای یخی؛ چند ضربه موجود را چند ثانیه منجمد می‌کند.'
};
// per-weapon upgrades bought in the workshop
const WUPS = [
  { k: 'd', name: 'آسیب', desc: '۱۵٪ بیشتر', max: 5 },
  { k: 'r', name: 'سرعت شلیک', desc: '۱۰٪ تندتر', max: 5 },
  { k: 'm', name: 'خشاب', desc: '۲۰٪ بزرگ‌تر', max: 5 },
  { k: 'l', name: 'پر کردن', desc: '۱۰٪ سریع‌تر', max: 5 }
];
const wupCost = (w, lv) => Math.round((30 + (w.buy || w.unlock * 6) * 0.12) * Math.pow(1.6, lv));
// colour skins for the guns: buy once, put on any weapon
const SKINS = [
  { id: 'base', name: 'اصلی', cost: 0 },
  { id: 'gold', name: 'طلایی', cost: 200, shell: '#ffe7a0', body: '#d8a52a', dark: '#6a4a12', sw: ['#ffe7a0', '#d8a52a'] },
  { id: 'candy', name: 'آب‌نباتی', cost: 150, shell: '#fff0f6', body: '#ff6fae', dark: '#8a2a5a', sw: ['#fff0f6', '#ff6fae'] },
  { id: 'neon', name: 'نئونی', cost: 180, shell: '#1d1a3a', body: '#ff3df5', dark: '#0b0a1a', glowBody: true, sw: ['#1d1a3a', '#ff3df5'] },
  { id: 'frost', name: 'یخی', cost: 150, shell: '#eefaff', body: '#6ac8ff', dark: '#2a5a7a', sw: ['#eefaff', '#6ac8ff'] },
  { id: 'jungle', name: 'جنگلی', cost: 120, shell: '#d6e4b0', body: '#4f8a3a', dark: '#2a3a1a', sw: ['#d6e4b0', '#4f8a3a'] },
  { id: 'night', name: 'شب', cost: 150, shell: '#34344a', body: '#5a5a86', dark: '#111118', sw: ['#34344a', '#5a5a86'] },
  { id: 'rainbow', name: 'رنگین‌کمان', cost: 400, shell: '#ffffff', body: '#ff5a5a', dark: '#2c3338', rainbow: true, sw: ['#ff5a5a', '#5aff9a', '#5a8aff'] }
];
const METEOR = { id: 'meteor', speed: 15, life: 2.2, knock: 1.4, splash: 2.8, col: '#ffd0f4', glow: '#ff6ad8' };

// ---------------------------------------------------------------- super powers (charged by defeating creatures)
const SUPERS = [
  { id: 'nova', name: 'انفجار نور', desc: 'موج نوری بزرگی از تو پخش می‌شود، موجودات اطراف را پرت می‌کند و گلوله‌هایشان را پاک می‌کند.', cost: 0, col: '#ffe68a' },
  { id: 'freeze', name: 'یخ زمان', desc: 'همهٔ موجودات نزدیک برای چند ثانیه یخ می‌زنند و ضربه‌هایت به آن‌ها ۵۰٪ قوی‌تر است.', cost: 260, col: '#9fe8ff' },
  { id: 'meteor', name: 'باران ستاره', desc: 'ستاره‌های درخشان از بالا روی موجودات اطرافت می‌بارند و می‌ترکند.', cost: 420, col: '#ffb0f0' }
];
const DRONE_SHOT = { id: 'drone', speed: 46, life: 1, knock: 0.3, col: '#ffe68a', glow: '#ffc04a' };

// ---------------------------------------------------------------- workshop
const UPGRADES = [
  { id: 'dmg', name: 'قدرت شلیک', desc: 'آسیب همهٔ سلاح‌ها ۱۲٪ بیشتر', max: 6, base: 40 },
  { id: 'rate', name: 'ماشهٔ سریع', desc: 'سرعت شلیک ۱۰٪ بیشتر', max: 5, base: 45 },
  { id: 'hp', name: 'قلب قوی', desc: '۱۵ جان بیشتر', max: 6, base: 35 },
  { id: 'mag', name: 'خشاب بزرگ', desc: 'خشاب ۲۰٪ بزرگ‌تر و پر کردن سریع‌تر', max: 4, base: 30 },
  { id: 'speed', name: 'کفش سبک', desc: 'سرعت حرکت ۶٪ بیشتر', max: 4, base: 35 },
  { id: 'dash', name: 'جاخالی چابک', desc: 'جاخالی ۱۴٪ زودتر آماده می‌شود', max: 4, base: 30 },
  { id: 'magnet', name: 'آهنربای سکه', desc: 'سکه‌ها را از فاصلهٔ دورتر جذب کن', max: 3, base: 25 },
  { id: 'crit', name: 'چشم عقاب', desc: '۵٪ شانس بیشتر برای ضربهٔ دوبرابر', max: 4, base: 50 },
  { id: 'superc', name: 'شارژ سریع', desc: 'قدرت ویژه ۱۵٪ زودتر پر می‌شود', max: 4, base: 45 },
  { id: 'jump', name: 'فنر پرش', desc: 'پرش بلند زودتر آماده می‌شود و بلندتر است', max: 3, base: 40 },
  { id: 'shock', name: 'ضربهٔ قوی', desc: 'انفجار ضربه‌ای قوی‌تر و زودتر آماده می‌شود', max: 4, base: 45 },
  { id: 'lamp', name: 'چراغ‌قوهٔ بهتر', desc: 'نور چراغ‌قوه دورتر و پهن‌تر می‌رود', max: 3, base: 35 },
  { id: 'drone', name: 'دستیار پرنده', desc: 'ربات کوچکی که کنارت پرواز می‌کند و به موجودات شلیک می‌کند', desc2: 'دستیار قوی‌تر و سریع‌تر شلیک می‌کند', max: 3, base: 120 }
];
const upCost = (u, lvl) => Math.round(u.base * Math.pow(1.7, lvl));

const OUTFITS = [
  { id: 'teal', name: 'کاوشگر فیروزه‌ای', jacket: '#2b7470', jacketD: '#1d4f4c', pants: '#3a3448', cost: 0 },
  { id: 'red', name: 'جنگجوی سرخ', jacket: '#a83a3a', jacketD: '#6e2222', pants: '#2e2a33', cost: 80 },
  { id: 'blue', name: 'ناخدای آبی', jacket: '#2f56a8', jacketD: '#1f3a73', pants: '#2a2f40', cost: 80 },
  { id: 'forest', name: 'جنگلبان', jacket: '#4f7a32', jacketD: '#34521f', pants: '#4a3b2a', cost: 80 },
  { id: 'purple', name: 'جادوگر بنفش', jacket: '#6a3fa0', jacketD: '#472a6e', pants: '#2c2838', cost: 120 },
  { id: 'snow', name: 'کاوشگر برفی', jacket: '#dfe6ea', jacketD: '#a9b4bb', pants: '#4a5560', cost: 120 },
  { id: 'gold', name: 'قهرمان طلایی', jacket: '#c9a23a', jacketD: '#8a6a1e', pants: '#3a2a1a', cost: 250 }
];

const POWERS = {
  heart: { name: 'قلب' },
  star: { name: 'قدرت ×۲', dur: 12, col: '#ffd36b' },
  shield: { name: 'سپر', dur: 12, col: '#6ac8ff' },
  boots: { name: 'کفش سرعت', dur: 10, col: '#b8ff4a' },
  triple: { name: 'سه‌تایی', dur: 12, col: '#d0a0ff' },
  key: { name: 'کلید طلایی', col: '#ffd34a' },
  skey: { name: 'کلید در خروج', col: '#7ae8ff' },
  medkit: { name: 'جعبهٔ سلامت', col: '#ff7aa0' },
  radar: { name: 'رادار', dur: 25, col: '#5aff9a' },
  lamp: { name: 'چراغ‌قوهٔ قوی', dur: 30, col: '#fff2a0' }
};

// ---------------------------------------------------------------- weapon looks
function buildWeaponParts(gun) {
  const { dark, glow } = gun.userData.mats, parts = {};
  const add = (grp, g, m, x, y, z, rx) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); if (rx) o.rotation.x = rx; grp.add(o); return o; };
  const tube = (r, l, r2) => { const g = new THREE.CylinderGeometry(r2 === undefined ? r : r2, r, l, 14); g.rotateX(Math.PI / 2); return g; };
  // spread: flared muzzle and twin side tubes
  let p = parts.spread = new THREE.Group();
  add(p, tube(0.045, 0.11, 0.078), new THREE.MeshStandardMaterial({ color: '#3a3f46', metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide }), 0, 0.08, 0.47);
  for (const s of [-1, 1]) add(p, tube(0.017, 0.22), dark, s * 0.056, 0.06, 0.3);
  add(p, new THREE.TorusGeometry(0.07, 0.01, 6, 18), glow, 0, 0.08, 0.52);
  // laser: long barrel with glowing coils and a scope
  p = parts.laser = new THREE.Group();
  add(p, tube(0.019, 0.34), dark, 0, 0.08, 0.56);
  for (const z of [0.46, 0.54, 0.62]) add(p, new THREE.TorusGeometry(0.031, 0.009, 6, 16), glow, 0, 0.08, z);
  add(p, tube(0.022, 0.12), dark, 0, 0.215, 0.12); add(p, tube(0.02, 0.006), glow, 0, 0.215, 0.183);
  // bubble launcher: glass tank on top and a wide barrel
  p = parts.bubble = new THREE.Group();
  add(p, new THREE.SphereGeometry(0.078, 16, 12), new THREE.MeshStandardMaterial({ color: '#cff6ff', transparent: true, opacity: 0.4, roughness: 0.05, metalness: 0.1 }), 0, 0.235, -0.03);
  add(p, new THREE.SphereGeometry(0.052, 12, 10), glow, 0, 0.225, -0.03);
  add(p, new THREE.CylinderGeometry(0.02, 0.02, 0.06, 10), dark, 0, 0.165, -0.03);
  add(p, tube(0.058, 0.09), dark, 0, 0.08, 0.46); add(p, new THREE.TorusGeometry(0.06, 0.012, 6, 18), glow, 0, 0.08, 0.505);
  // chain lightning: twin prongs with glowing tips and a coil
  p = parts.chain = new THREE.Group();
  for (const s of [-1, 1]) { const o = add(p, tube(0.012, 0.2, 0.02), dark, s * 0.032, 0.08, 0.5); o.rotation.y = -s * 0.12; add(p, new THREE.SphereGeometry(0.022, 10, 8), glow, s * 0.044, 0.08, 0.6); }
  for (const z of [0.3, 0.36, 0.42]) add(p, new THREE.TorusGeometry(0.036, 0.008, 6, 16), glow, 0, 0.08, z);
  add(p, new THREE.OctahedronGeometry(0.03), glow, 0, 0.2, 0.05);
  // disc launcher: a ring cradle on the barrel and a disc ready on top
  p = parts.disc = new THREE.Group();
  const cradle = add(p, new THREE.TorusGeometry(0.075, 0.014, 6, 22), dark, 0, 0.08, 0.44); cradle.rotation.x = Math.PI / 2;
  const d = add(p, new THREE.CylinderGeometry(0.1, 0.1, 0.018, 22), glow, 0, 0.215, 0.06); p.userData.disc = d;
  add(p, new THREE.CylinderGeometry(0.02, 0.02, 0.06, 8), dark, 0, 0.18, 0.06);
  // water squirter: a water tank on top and a fat nozzle
  const glass = o => new THREE.MeshStandardMaterial(Object.assign({ color: '#cff6ff', transparent: true, opacity: 0.45, roughness: 0.05, metalness: 0.1 }, o || {}));
  p = parts.water = new THREE.Group();
  add(p, new THREE.CylinderGeometry(0.07, 0.07, 0.2, 16), glass(), 0, 0.23, -0.04, Math.PI / 2); add(p, new THREE.CylinderGeometry(0.055, 0.055, 0.17, 14), new THREE.MeshStandardMaterial({ color: '#4ac0ff', emissive: '#1a80ff', emissiveIntensity: 0.6, transparent: true, opacity: 0.8 }), 0, 0.225, -0.04, Math.PI / 2);
  add(p, tube(0.034, 0.1, 0.02), dark, 0, 0.08, 0.47); add(p, new THREE.TorusGeometry(0.036, 0.01, 6, 16), glow, 0, 0.08, 0.43);
  // laser beam: a little dish emitter with rings
  p = parts.beam = new THREE.Group();
  add(p, tube(0.024, 0.24), dark, 0, 0.08, 0.46); const dish = add(p, new THREE.ConeGeometry(0.06, 0.06, 18, 1, true), new THREE.MeshStandardMaterial({ color: '#3a3f46', metalness: 0.6, roughness: 0.3, side: THREE.DoubleSide }), 0, 0.08, 0.58); dish.rotation.x = -Math.PI / 2;
  add(p, new THREE.SphereGeometry(0.022, 10, 8), glow, 0, 0.08, 0.57); for (const z of [0.36, 0.42]) add(p, new THREE.TorusGeometry(0.034, 0.008, 6, 16), glow, 0, 0.08, z);
  // bubble shotgun: two wide barrels and a bubble tank
  p = parts.bshot = new THREE.Group();
  for (const s2 of [-1, 1]) add(p, tube(0.034, 0.24), dark, s2 * 0.038, 0.08, 0.42);
  add(p, new THREE.SphereGeometry(0.06, 14, 10), glass({ color: '#e0f6ff' }), 0, 0.215, 0.02); for (let k = 0; k < 3; k++) add(p, new THREE.SphereGeometry(0.018, 8, 6), glow, (k - 1) * 0.022, 0.21 + (k % 2) * 0.02, 0.02);
  // scoped rifle: a long barrel, a big scope and a little stand
  p = parts.sniper = new THREE.Group();
  add(p, tube(0.016, 0.52), dark, 0, 0.08, 0.6); add(p, tube(0.024, 0.04), dark, 0, 0.08, 0.84);
  add(p, tube(0.03, 0.26), dark, 0, 0.215, 0.1); add(p, tube(0.038, 0.04, 0.03), dark, 0, 0.215, 0.24); add(p, tube(0.034, 0.006), glow, 0, 0.215, 0.262);
  for (const z of [0.02, 0.17]) add(p, new THREE.BoxGeometry(0.02, 0.05, 0.02), dark, 0, 0.17, z);
  // confetti launcher: a wide tube with a candy-striped drum
  p = parts.confetti = new THREE.Group();
  add(p, tube(0.06, 0.2), dark, 0, 0.08, 0.42); add(p, new THREE.TorusGeometry(0.062, 0.012, 6, 18), glow, 0, 0.08, 0.52);
  const drum = add(p, new THREE.CylinderGeometry(0.075, 0.075, 0.1, 6), new THREE.MeshStandardMaterial({ color: '#ffd23d', roughness: 0.4 }), 0, 0.0, 0.12); drum.rotation.z = Math.PI / 2;
  for (const [x, c2] of [[-0.03, '#ff5a8a'], [0.03, '#5ad8ff']]) add(p, new THREE.CylinderGeometry(0.077, 0.077, 0.02, 6), new THREE.MeshStandardMaterial({ color: c2 }), x, 0.0, 0.12).rotation.z = Math.PI / 2;
  // frost gun: icy crystals on the tip and frosty coils
  p = parts.icegun = new THREE.Group();
  add(p, tube(0.022, 0.2), dark, 0, 0.08, 0.44); const ice = new THREE.MeshStandardMaterial({ color: '#dff8ff', emissive: '#7ae8ff', emissiveIntensity: 0.8, transparent: true, opacity: 0.85, roughness: 0.1, flatShading: true });
  for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2; const cr = add(p, new THREE.OctahedronGeometry(0.03), ice, Math.cos(a) * 0.03, 0.08 + Math.sin(a) * 0.03, 0.55); cr.scale.set(0.7, 0.7, 1.8); }
  for (const z of [0.36, 0.42, 0.48]) add(p, new THREE.TorusGeometry(0.03, 0.008, 6, 16), glow, 0, 0.08, z);
  add(p, new THREE.OctahedronGeometry(0.035), ice, 0, 0.21, 0.04);
  for (const k in parts) { parts[k].visible = false; gun.add(parts[k]); }
  return parts;
}
function setWeaponLook(gun, parts, w, skin) {
  const m = gun.userData.mats, sk = skin && skin.id !== 'base' ? skin : null;
  m.teal.color.set(sk ? sk.body : w.body); m.glow.color.set(w.col); m.glow.emissive.set(w.glow);
  m.white.color.set(sk ? sk.shell : '#e9eef2'); m.dark.color.set(sk ? sk.dark : '#2c3338');
  m.teal.emissive = m.teal.emissive || new THREE.Color(); m.teal.emissive.set(sk && sk.glowBody ? sk.body : '#000000'); m.teal.emissiveIntensity = sk && sk.glowBody ? 0.7 : 1;
  for (const k in parts) parts[k].visible = k === w.id;
  gun.userData.muzzle.z = w.muzzleZ; gun.userData.rainbow = !!(sk && sk.rainbow);
}

// ---------------------------------------------------------------- power-up models
const _pw = {};
function buildPowerup(kind) {
  if (!_pw.heart) {
    const heart = new THREE.Shape(); heart.moveTo(0, -0.25); heart.bezierCurveTo(-0.05, -0.15, -0.3, -0.05, -0.3, 0.1); heart.bezierCurveTo(-0.3, 0.28, -0.08, 0.32, 0, 0.18); heart.bezierCurveTo(0.08, 0.32, 0.3, 0.28, 0.3, 0.1); heart.bezierCurveTo(0.3, -0.05, 0.05, -0.15, 0, -0.25);
    const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.13 : 0.3, a = i / 10 * Math.PI * 2 + Math.PI / 2; i ? star.lineTo(Math.cos(a) * r, Math.sin(a) * r) : star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const bolt = new THREE.Shape(); [[0.07, 0.3], [-0.14, 0.0], [-0.01, 0.0], [-0.08, -0.3], [0.15, 0.05], [0.02, 0.05]].forEach(([x, y], i) => i ? bolt.lineTo(x, y) : bolt.moveTo(x, y));
    const ex = (s, d) => { const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 2 }); g.center(); return g; };
    _pw.heart = [ex(heart, 0.1), new THREE.MeshStandardMaterial({ color: '#ff4a6a', emissive: '#ff2a4a', emissiveIntensity: 0.6, roughness: 0.3 })];
    _pw.star = [ex(star, 0.08), new THREE.MeshStandardMaterial({ color: '#ffd34a', emissive: '#ffb02a', emissiveIntensity: 0.8, roughness: 0.25, metalness: 0.3 })];
    _pw.boots = [ex(bolt, 0.08), new THREE.MeshStandardMaterial({ color: '#c8ff5a', emissive: '#8aff2a', emissiveIntensity: 0.8, roughness: 0.3 })];
    _pw.shield = [new THREE.IcosahedronGeometry(0.25, 1), new THREE.MeshStandardMaterial({ color: '#7ad0ff', emissive: '#3aa0ff', emissiveIntensity: 0.7, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.8, flatShading: true })];
    _pw.triple = [new THREE.SphereGeometry(0.1, 14, 10), new THREE.MeshStandardMaterial({ color: '#d8a8ff', emissive: '#a05aff', emissiveIntensity: 0.9, roughness: 0.25 })];
    const kg = new THREE.Group(), km = new THREE.MeshStandardMaterial({ color: '#ffd34a', emissive: '#ffb02a', emissiveIntensity: 0.9, metalness: 0.7, roughness: 0.25 });
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.035, 8, 20), km); bow.position.y = 0.16; kg.add(bow);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.05), km); shaft.position.y = -0.08; kg.add(shaft);
    for (const [y, w] of [[-0.2, 0.12], [-0.12, 0.09]]) { const t = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, 0.05), km); t.position.set(w / 2, y, 0); kg.add(t); }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.045), new THREE.MeshBasicMaterial({ color: '#ffffff' })); gem.position.y = 0.16; kg.add(gem);
    _pw.key = kg;
    _pw.core = new THREE.MeshBasicMaterial({ color: '#ffffff' }); _pw.coreG = new THREE.SphereGeometry(0.09, 10, 8);
    _pw.ringG = new THREE.TorusGeometry(0.24, 0.025, 6, 24);
  }
  if (!_pw.medkit) buildPowerups6();
  if (kind === 'key' || kind === 'skey') { const g = new THREE.Group(), k = (kind === 'skey' ? _pw.skey : _pw.key).clone(); k.scale.setScalar(kind === 'skey' ? 1.5 : 1.25); g.add(k); return g; }
  if (_pw[kind] && _pw[kind].isObject3D) return _pw[kind].clone();
  const g = new THREE.Group(), [geo, m] = _pw[kind];
  if (kind === 'triple') { for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(geo, m); const a = i / 3 * Math.PI * 2 + Math.PI / 2; o.position.set(Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0); g.add(o); } g.add(new THREE.Mesh(_pw.ringG, m)); }
  else { g.add(new THREE.Mesh(geo, m)); if (kind === 'shield') g.add(new THREE.Mesh(_pw.coreG, _pw.core)); }
  return g;
}

function buildPowerups6() {
  const S = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.4 }, o || {}));
  const add = (g, geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x || 0, y || 0, z || 0); g.add(o); return o; };
  // health box: a white box with a pink heart on each side and a little handle
  let g = new THREE.Group(); add(g, new THREE.BoxGeometry(0.46, 0.34, 0.3), S('#f4f4f4', { roughness: 0.35 }));
  const hm = S('#ff5a8a', { emissive: '#ff2a6a', emissiveIntensity: 0.6 });
  for (const z of [-1, 1]) { const h = add(g, _pw.heart[0], hm, 0, 0, z * 0.16); h.scale.setScalar(0.42); h.scale.z = 0.25; if (z < 0) h.rotation.y = Math.PI; }
  const hd = add(g, new THREE.TorusGeometry(0.08, 0.022, 6, 14, Math.PI), S('#ff8fb0'), 0, 0.17, 0); hd.rotation.x = 0;
  _pw.medkit = g;
  // speed shoes: a little sneaker with wings
  g = new THREE.Group(); const sole = S('#ffffff'), shoe = S('#b8ff4a', { emissive: '#6aff2a', emissiveIntensity: 0.5 });
  add(g, new THREE.BoxGeometry(0.18, 0.06, 0.42), sole, 0, -0.1, 0.02); add(g, new THREE.SphereGeometry(0.15, 14, 10), shoe, 0, -0.01, 0.08).scale.set(0.95, 0.65, 1.35);
  add(g, new THREE.CylinderGeometry(0.1, 0.12, 0.2, 14), shoe, 0, 0.06, -0.1); for (const z of [0.0, 0.08]) add(g, new THREE.BoxGeometry(0.16, 0.02, 0.02), sole, 0, 0.08, z);
  for (const s of [-1, 1]) { const w = add(g, new THREE.SphereGeometry(0.11, 10, 8), S('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.4 }), s * 0.14, 0.1, -0.12); w.scale.set(0.25, 0.7, 1.1); w.rotation.z = -s * 0.5; }
  _pw.boots = g;
  // radar: a dish with a green screen
  g = new THREE.Group(); const metal = S('#c8d0d8', { metalness: 0.5, roughness: 0.3 });
  add(g, new THREE.CylinderGeometry(0.16, 0.18, 0.08, 16), metal, 0, -0.15, 0); const dish = add(g, new THREE.SphereGeometry(0.22, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2.4), S('#e8eef4', { side: THREE.DoubleSide, metalness: 0.3 }), 0, 0.06, 0); dish.rotation.x = -0.9;
  add(g, new THREE.CylinderGeometry(0.015, 0.015, 0.22, 8), metal, 0, 0.02, 0.06).rotation.x = 0.65; add(g, new THREE.SphereGeometry(0.035, 10, 8), S('#5aff9a', { emissive: '#2aff6a', emissiveIntensity: 1.4 }), 0, 0.12, 0.13);
  add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.14, 8), metal, 0, -0.08, 0);
  _pw.radar = g;
  // flashlight: a body, a wide head and a glowing lens
  g = new THREE.Group(); const fl = S('#ffcf4a', { metalness: 0.3 });
  const bd = add(g, new THREE.CylinderGeometry(0.07, 0.07, 0.3, 16), fl, 0, 0, -0.05); bd.rotation.x = Math.PI / 2;
  const hdd = add(g, new THREE.CylinderGeometry(0.12, 0.075, 0.12, 18), S('#3a3f46', { metalness: 0.5 }), 0, 0, 0.15); hdd.rotation.x = Math.PI / 2;
  const lens = add(g, new THREE.CircleGeometry(0.11, 20), new THREE.MeshBasicMaterial({ color: '#fff8d0' }), 0, 0, 0.212);
  const beam = add(g, new THREE.ConeGeometry(0.2, 0.5, 18, 1, true), new THREE.MeshBasicMaterial({ color: '#fff2a0', transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, 0, 0.47); beam.rotation.x = -Math.PI / 2;
  _pw.lamp = g;
  // the stage key of story mode: a big sky-blue key
  const km = S('#7ae8ff', { emissive: '#2ab8ff', emissiveIntensity: 0.9, metalness: 0.6, roughness: 0.25 }), kg = new THREE.Group();
  const bow = add(kg, new THREE.TorusGeometry(0.11, 0.035, 8, 20), km, 0, 0.16, 0); add(kg, new THREE.BoxGeometry(0.05, 0.34, 0.05), km, 0, -0.08, 0);
  for (const [y, w] of [[-0.2, 0.12], [-0.12, 0.09]]) add(kg, new THREE.BoxGeometry(w, 0.045, 0.05), km, w / 2, y, 0);
  add(kg, new THREE.OctahedronGeometry(0.05), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 0, 0.16, 0);
  _pw.skey = kg;
}

// ---------------------------------------------------------------- shield bubble around the hero
function buildShieldBubble() {
  const m = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, fade: { value: 1 }, col: { value: new THREE.Color('#6ac8ff') } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); vP=position; gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'uniform float time; uniform float fade; uniform vec3 col; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ float f=pow(1.0-abs(dot(vN,vV)),2.2); float band=0.5+0.5*sin(vP.y*14.0-time*4.0); float a=(f*0.85+0.05+band*f*0.35)*fade; gl_FragColor=vec4(col*a,1.0); }'
  });
  const o = new THREE.Mesh(new THREE.SphereGeometry(0.95, 28, 18), m); o.scale.set(1, 1.15, 1); o.renderOrder = 4; return o;
}

// ---------------------------------------------------------------- coins
class Coins {
  constructor(scene) {
    this.scene = scene; this.list = []; this.pool = [];
    this.geo = new THREE.CylinderGeometry(0.13, 0.13, 0.035, 18); this.geo.rotateX(Math.PI / 2);
    this.mat = new THREE.MeshStandardMaterial({ color: '#ffcf3a', emissive: '#ff9a1a', emissiveIntensity: 0.55, metalness: 0.7, roughness: 0.3 });
  }
  burst(pos, n, power) {
    const k = power || 1;
    for (let i = 0; i < n; i++) {
      const m = this.pool.pop() || new THREE.Mesh(this.geo, this.mat), a = Math.random() * 6.283, s = (1.2 + Math.random() * 2.2) * k;
      m.position.set(pos.x, Math.max(0.3, pos.y), pos.z); this.scene.add(m);
      this.list.push({ m, v: new V3(Math.cos(a) * s, 3.5 + Math.random() * 3 * k, Math.sin(a) * s), age: -i * 0.02, spin: Math.random() * 6, mag: false });
    }
  }
  update(dt, p, radius, collect) {
    let k = 0;
    for (const c of this.list) {
      c.age += dt; const q = c.m.position, tx = p.x - q.x, ty = 1.0 - q.y, tz = p.z - q.z, d = Math.hypot(tx, tz);
      if (c.age > 0.5 && (c.mag || d < radius)) {
        c.mag = true; const L = Math.hypot(tx, ty, tz) || 1, sp = Math.min(18, 6 + c.age * 5);
        if (L < 0.5 || sp * dt >= L) { this.scene.remove(c.m); this.pool.push(c.m); collect(q); continue; }
        q.x += tx / L * sp * dt; q.y += ty / L * sp * dt; q.z += tz / L * sp * dt;
      } else {
        c.v.y -= 14 * dt; q.addScaledVector(c.v, dt);
        if (q.y < 0.14) { q.y = 0.14; c.v.y = Math.abs(c.v.y) > 1 ? -c.v.y * 0.45 : 0; c.v.x *= 0.7; c.v.z *= 0.7; }
        if (World.collide(q, 0.14)) { c.v.x *= -0.4; c.v.z *= -0.4; }
      }
      c.spin += dt * (c.mag ? 16 : 4); c.m.rotation.y = c.spin; c.m.rotation.z = 0;
      this.list[k++] = c;
    }
    this.list.length = k;
  }
  take() { const n = this.list.length; this.clear(); return n; }
  clear() { for (const c of this.list) { this.scene.remove(c.m); this.pool.push(c.m); } this.list.length = 0; }
}

// ---------------------------------------------------------------- treasure chest
function buildChest(vault) {
  const g = new THREE.Group();
  const wood = vault ? mat('#5a2f8a', { emissiveIntensity: 0.12, roughness: 0.45, metalness: 0.2 }) : mat('#8a5a30', { emissiveIntensity: 0.07, roughness: 0.75 });
  const woodD = vault ? mat('#3a1c5e', { emissiveIntensity: 0.08, roughness: 0.5 }) : mat('#5e3a1c', { emissiveIntensity: 0.05, roughness: 0.8 });
  const gold = mat('#ffcf4a', { metalness: 0.75, roughness: 0.3, emissiveIntensity: vault ? 0.55 : 0.3 });
  mesh(g, geo('chB', () => new THREE.BoxGeometry(0.9, 0.42, 0.6)), wood, 0, 0.27, 0);
  mesh(g, geo('chR', () => new THREE.BoxGeometry(0.96, 0.07, 0.66)), woodD, 0, 0.035, 0);
  for (const x of [-0.3, 0.3]) mesh(g, geo('chBand', () => new THREE.BoxGeometry(0.065, 0.43, 0.62)), gold, x, 0.27, 0);
  mesh(g, geo('chLock', () => new THREE.BoxGeometry(0.13, 0.15, 0.05)), gold, 0, 0.42, 0.31);
  mesh(g, geo('chKey', () => new THREE.BoxGeometry(0.03, 0.06, 0.02)), mat('#2a1a0c', { emissiveIntensity: 0 }), 0, 0.41, 0.34);
  const lid = new THREE.Group(); lid.position.set(0, 0.48, -0.3); g.add(lid);
  const lg = geo('chLid', () => { const c = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 18, 1, false, 0, Math.PI); c.rotateZ(Math.PI / 2); return c; });
  mesh(lid, lg, wood, 0, 0, 0.3);
  for (const x of [-0.3, 0.3]) { const b = mesh(lid, geo('chLB', () => new THREE.TorusGeometry(0.305, 0.03, 6, 18, Math.PI)), gold, x, 0, 0.3); b.rotation.y = Math.PI / 2; }
  const glow = mesh(g, geo('chGlow', () => { const p = new THREE.PlaneGeometry(0.8, 0.5); p.rotateX(-Math.PI / 2); return p; }),
    new THREE.MeshBasicMaterial({ color: '#ffd36b', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0.47, 0);
  const ring = mesh(g, geo('chRing', () => { const r = new THREE.RingGeometry(0.72, 0.86, 40); r.rotateX(-Math.PI / 2); return r; }),
    new THREE.MeshBasicMaterial({ color: vault ? '#d79bff' : '#ffcf4a', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0.02, 0);
  if (vault) { // a big glowing gem in the lock and a crown of studs
    mesh(g, geo('vGem', () => new THREE.OctahedronGeometry(0.09)), mat('#ff8ad8', { emissive: '#ff4ac0', emissiveIntensity: 1.6, roughness: 0.15 }), 0, 0.43, 0.36);
    for (const x of [-0.42, 0.42]) for (const z of [-0.28, 0.28]) mesh(g, SPH(0.05, 10, 8), gold, x, 0.5, z);
    g.scale.setScalar(1.3);
  }
  return { g, lid, glow, ring };
}
// a block of ice around a frozen creature
let _iceMat = null;
function buildIce() {
  if (!_iceMat) _iceMat = new THREE.MeshStandardMaterial({ color: '#bfefff', emissive: '#4fb8ff', emissiveIntensity: 0.35, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.55, flatShading: true, depthWrite: false });
  const m = new THREE.Mesh(geo('ice', () => new THREE.IcosahedronGeometry(1, 0)), _iceMat); m.renderOrder = 4; return m;
}

// ---------------------------------------------------------------- lightning bolts for the chain weapon
class Zaps {
  constructor(scene) {
    this.scene = scene; this.live = []; this.pool = [];
    this.geo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
    this.core = new THREE.MeshBasicMaterial({ color: '#f4f8ff', toneMapped: false, transparent: true, depthWrite: false });
    this.glow = new THREE.MeshBasicMaterial({ color: '#7aa8ff', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.age = 1; this._d = new V3();
  }
  bolt(a, b, glowCol) {
    if (glowCol) this.glow.color.set(glowCol);
    const L = a.distanceTo(b), n = clamp(Math.ceil(L / 0.9), 2, 14), side = new V3(), up = new V3(0, 1, 0), dir = b.clone().sub(a).normalize();
    side.crossVectors(dir, Math.abs(dir.y) > 0.9 ? new V3(1, 0, 0) : up).normalize(); const side2 = new V3().crossVectors(dir, side);
    let prev = a.clone();
    for (let k = 1; k <= n; k++) {
      const t = k / n, j = k === n ? 0 : Math.min(0.45, L * 0.08) * Math.sin(t * Math.PI);
      const p = a.clone().lerp(b, t).addScaledVector(side, (Math.random() - 0.5) * 2 * j).addScaledVector(side2, (Math.random() - 0.5) * 2 * j);
      this.seg(prev, p); prev = p;
    }
    this.age = 0;
  }
  seg(p, q) {
    let o = this.pool.pop();
    if (!o) { o = new THREE.Group(); const c = new THREE.Mesh(this.geo, this.core), g = new THREE.Mesh(this.geo, this.glow); c.scale.set(0.018, 1, 0.018); g.scale.set(0.085, 1, 0.085); o.add(c, g); }
    const d = this._d.copy(q).sub(p), L = d.length() || 0.01; o.position.copy(p).addScaledVector(d, 0.5);
    o.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.divideScalar(L)); o.scale.set(1, L, 1); o.userData.t = 0.13;
    this.scene.add(o); this.live.push(o);
  }
  update(dt) {
    this.age += dt; const f = clamp(1 - this.age / 0.13, 0, 1); this.core.opacity = f; this.glow.opacity = 0.5 * f;
    let k = 0; for (const o of this.live) { o.userData.t -= dt; if (o.userData.t <= 0) { this.scene.remove(o); this.pool.push(o); } else this.live[k++] = o; }
    this.live.length = k;
  }
  clear() { for (const o of this.live) { this.scene.remove(o); this.pool.push(o); } this.live.length = 0; }
}

// ---------------------------------------------------------------- helper drone (a round, friendly robot)
function buildDrone() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const white = mat('#eef3f6', { emissiveIntensity: 0.1, roughness: 0.3 }), teal = mat('#2fc4b4', { emissiveIntensity: 0.3 }), eye = mat('#9ffcff', { emissiveIntensity: 2.2 });
  mesh(body, SPH(0.19, 22, 16), white, 0, 0, 0);
  mesh(body, geo('dVis', () => new THREE.SphereGeometry(0.196, 22, 10, Math.PI / 2 - 0.85, 1.7, 1.12, 0.78)), mat('#18222e', { emissiveIntensity: 0, roughness: 0.12, metalness: 0.4 }), 0, 0, 0);
  const eyes = [-1, 1].map(s => mesh(body, SPH(0.032, 10, 8), eye, s * 0.062, 0.01, 0.185, 1, 1.25, 0.6));
  mesh(body, geo('dAnt', () => new THREE.CylinderGeometry(0.008, 0.008, 0.13, 6)), teal, 0, 0.24, 0);
  mesh(body, SPH(0.03, 10, 8), mat('#ffd36b', { emissiveIntensity: 1.6 }), 0, 0.31, 0);
  for (const s of [-1, 1]) { const e = mesh(body, geo('dEar', () => new THREE.CylinderGeometry(0.05, 0.05, 0.05, 14)), teal, s * 0.19, 0, 0); e.rotation.z = Math.PI / 2; }
  const ring = mesh(body, geo('dRing', () => new THREE.TorusGeometry(0.28, 0.018, 8, 32)), teal, 0, -0.04, 0); ring.rotation.x = Math.PI / 2;
  const fins = new THREE.Group(); ring.add(fins);
  for (let i = 0; i < 3; i++) { const f = mesh(fins, geo('dFin', () => new THREE.BoxGeometry(0.2, 0.012, 0.04)), white, 0, 0, 0); f.rotation.z = i * Math.PI / 3; }
  mesh(body, SPH(0.05, 12, 8), mat('#7ff3ff', { emissiveIntensity: 2 }), 0, -0.18, 0, 1, 0.5, 1);
  body.scale.setScalar(0.85);
  return { g, body, eyes, fins };
}

// ---------------------------------------------------------------- floating damage numbers (DOM, projected from 3D)
class FloatNums {
  constructor(el, camera) { this.el = el; this.cam = camera; this.items = []; this.pool = []; this.v = new V3(); }
  add(pos, text, cls) {
    if (this.items.length > 36) { const o = this.items.shift(); o.e.remove(); this.pool.push(o.e); }
    const e = this.pool.pop() || document.createElement('i'); e.textContent = text; e.className = cls || ''; e.style.opacity = 0; this.el.appendChild(e);
    this.items.push({ e, x: pos.x + (Math.random() - 0.5) * 0.35, y: pos.y + 0.2, z: pos.z + (Math.random() - 0.5) * 0.35, t: 0, life: cls === 'crit' ? 1.05 : 0.8 });
  }
  update(dt) {
    const W = innerWidth, H = innerHeight; let k = 0;
    for (const o of this.items) {
      o.t += dt; if (o.t >= o.life) { o.e.remove(); this.pool.push(o.e); continue; }
      this.v.set(o.x, o.y + o.t * 1.2, o.z).project(this.cam); const f = o.t / o.life;
      if (this.v.z > 1) o.e.style.opacity = 0;
      else { const s = f < 0.15 ? 0.6 + f / 0.15 * 0.6 : 1.2 - (f - 0.15) * 0.35; o.e.style.transform = `translate(${((this.v.x * 0.5 + 0.5) * W).toFixed(1)}px,${((-this.v.y * 0.5 + 0.5) * H).toFixed(1)}px) translate(-50%,-50%) scale(${s.toFixed(3)})`; o.e.style.opacity = f > 0.6 ? ((1 - f) / 0.4).toFixed(3) : 1; }
      this.items[k++] = o;
    }
    this.items.length = k;
  }
  clear() { for (const o of this.items) { o.e.remove(); this.pool.push(o.e); } this.items.length = 0; }
}

// ---------------------------------------------------------------- weather: a GPU-animated particle field that follows the camera
// shape 0 soft dot, 1 tumbling leaf, 2 bubble ring
const WEATHER = {
  stone: { col: ['#ffd9a0'], n: 220, size: 0.05, vel: [0.05, -0.05, 0.02], sway: 0.3, tw: 0.4, a: 0.45 },
  ice: { col: ['#ffffff', '#d6f2ff'], n: 440, size: 0.11, vel: [0.15, -0.9, 0.05], sway: 0.5, tw: 0, a: 0.8 },
  jungle: { col: ['#c4ff6a', '#f0ff8a'], n: 90, size: 0.085, vel: [0, 0.05, 0], sway: 0.9, tw: 1, a: 1 },
  sand: { col: ['#e8c890', '#f2d8a8'], n: 440, size: 0.045, vel: [1.7, -0.1, 0.4], sway: 0.2, tw: 0, a: 0.5 },
  crystal: { col: ['#e9a6ff', '#a8f0ff', '#ffffff'], n: 240, size: 0.06, vel: [0, 0.08, 0], sway: 0.3, tw: 1, a: 0.9 },
  mine: { col: ['#d0b090'], n: 260, size: 0.045, vel: [0.05, -0.12, 0], sway: 0.3, tw: 0, a: 0.45 },
  shroom: { col: ['#7affc8', '#9ab8ff', '#ff9ad5'], n: 200, size: 0.07, vel: [0, 0.25, 0], sway: 0.6, tw: 0.7, a: 0.9 },
  coral: { col: ['#c4f4ff', '#e6ffff'], n: 170, size: 0.12, vel: [0, 0.6, 0], sway: 0.25, tw: 0, a: 0.6, shape: 2 },
  factory: { col: ['#ffb04a', '#fff0a0'], n: 110, size: 0.05, vel: [0, -1.6, 0], sway: 0.1, tw: 1, a: 1 },
  volcano: { col: ['#ff7a2a', '#ffb04a', '#ff4a1a'], n: 300, size: 0.06, vel: [0.1, 0.7, 0], sway: 0.6, tw: 1, a: 1 },
  library: { col: ['#ffe0a0'], n: 200, size: 0.045, vel: [0.03, -0.03, 0.02], sway: 0.4, tw: 0.5, a: 0.55 },
  autumn: { col: ['#e8782a', '#d9862f', '#c4562a', '#e0a53c'], n: 170, size: 0.16, vel: [0.4, -0.7, 0.2], sway: 1.0, tw: 0, a: 0.95, shape: 1 },
  hedge: { col: ['#ffffff', '#ffe0f0', '#fff7a0'], n: 160, size: 0.06, vel: [0.3, -0.25, 0.1], sway: 0.8, tw: 0.3, a: 0.75 },
  candy: { col: ['#ff6aa8', '#7ad8ff', '#ffe36b', '#9aff8a'], n: 220, size: 0.06, vel: [0, -0.5, 0], sway: 0.5, tw: 0.5, a: 0.85 },
  gold: { col: ['#ffe08a', '#fff6c0'], n: 260, size: 0.05, vel: [0, -0.15, 0], sway: 0.4, tw: 1, a: 0.9 },
  cosmic: { col: ['#a8c8ff', '#ffffff', '#d0a8ff'], n: 260, size: 0.05, vel: [0.02, 0.02, 0], sway: 0.2, tw: 1, a: 1 }
};
class Weather {
  constructor(scene) { this.scene = scene; this.pts = null; this.uni = null; this.scale = 600; }
  build(theme, quality) {
    this.dispose(); const w = WEATHER[theme.id]; if (!w) return;
    const n = Math.round(w.n * (quality === 'low' ? 0.5 : 1)), B = 26, H = theme.sky ? 14 : WALL_H;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), rnd = new Float32Array(n), c = new THREE.Color();
    for (let i = 0; i < n; i++) { pos[i * 3] = Math.random() * B; pos[i * 3 + 1] = Math.random() * H; pos[i * 3 + 2] = Math.random() * B; c.set(w.col[i % w.col.length]); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; rnd[i] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));
    const leaf = w.shape === 1;
    this.uni = { time: { value: 0 }, cam: { value: new V3() }, box: { value: B }, height: { value: H }, vel: { value: new V3(...w.vel) }, sway: { value: w.sway }, size: { value: w.size },
      scale: { value: this.scale }, tw: { value: w.tw }, alpha: { value: w.a }, fogD: { value: theme.fogD }, shape: { value: w.shape || 0 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uni, transparent: true, depthWrite: false, vertexColors: true, blending: leaf ? THREE.NormalBlending : THREE.AdditiveBlending,
      vertexShader: `attribute float rnd; uniform float time,box,height,sway,size,scale,tw,alpha,fogD; uniform vec3 cam,vel; varying vec3 vC; varying float vA; varying float vR;
        void main(){ vec3 p=position+vel*time*(0.6+0.8*rnd);
          p.x+=sin(time*(0.7+rnd)+rnd*40.0)*sway; p.z+=cos(time*(0.6+rnd*0.8)+rnd*25.0)*sway;
          p.xz=mod(p.xz-cam.xz+box*0.5,box)-box*0.5+cam.xz; p.y=mod(p.y,height);
          vec4 mv=modelViewMatrix*vec4(p,1.0); float d=length(p.xz-cam.xz);
          float edge=1.0-smoothstep(box*0.3,box*0.5,d); float fog=exp(-fogD*fogD*dot(mv.xyz,mv.xyz)*0.6);
          float twk=1.0-tw*0.45*(1.0+sin(time*(2.0+rnd*4.0)+rnd*60.0));
          vA=alpha*edge*fog*twk*smoothstep(0.5,2.2,-mv.z); vC=color; vR=rnd; gl_PointSize=min(40.0,size*1.8*scale/max(-mv.z,0.1)); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform float shape,time; varying vec3 vC; varying float vA; varying float vR;
        void main(){ vec2 p=gl_PointCoord*2.0-1.0; float a;
          if(shape<0.5){ float d=length(p); a=d<1.0?exp(-d*d*3.5)-0.03:0.0; }
          else if(shape<1.5){ float g=vR*6.28+time*(0.6+vR*1.5); vec2 q=mat2(cos(g),-sin(g),sin(g),cos(g))*p; q.y*=2.3; a=smoothstep(1.0,0.75,length(q)); }
          else { float d=length(p); a=smoothstep(1.0,0.86,d)*smoothstep(0.5,0.82,d)+0.12*smoothstep(1.0,0.0,d)+smoothstep(0.35,0.0,length(p-vec2(-0.35,0.35)))*0.8; }
          a*=vA; if(a<0.01) discard;
          ${leaf ? 'gl_FragColor=vec4(vC*0.55,a);' : 'gl_FragColor=vec4(vC*a,1.0);'} }`
    });
    this.pts = new THREE.Points(g, m); this.pts.frustumCulled = false; this.pts.renderOrder = 3; this.scene.add(this.pts);
  }
  setScale(s) { this.scale = s; if (this.uni) this.uni.scale.value = s; }
  update(time, cam) { if (!this.uni) return; this.uni.time.value = time; this.uni.cam.value.copy(cam); }
  dispose() { if (this.pts) { this.scene.remove(this.pts); this.pts.geometry.dispose(); this.pts.material.dispose(); this.pts = null; this.uni = null; } }
}
