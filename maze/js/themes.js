// themes.js — 16 environments, creature roster, and the recipe for each of the 400 levels
'use strict';

const THEMES = [
  { id: 'stone', name: 'سیاه‌چال سنگی', walls: ['bricks', 'blocks', 'cobble'], wall: ['#77716a', '#5f5a54', '#8a837a'], mortar: '#2b2724', floorK: 'flag', floor: ['#4d4843', '#3e3a36'], ceil: '#25211e', torch: '#ff9a3c', fog: '#0a0705', fogD: .05, amb: .32, props: ['barrel', 'crate', 'pot'], fav: ['slime', 'beetle', 'golem', 'robot'] },
  { id: 'ice', name: 'غار یخی', walls: ['ice', 'crystal'], wall: ['#6fa6c4', '#4f84a4', '#93c6de'], mortar: '#2f5f80', floorK: 'smooth', floor: ['#7fb0c8', '#5a8aa6'], ceil: '#2a4a66', torch: '#86ecff', fog: '#07131d', fogD: .045, amb: .34, props: ['crystal', 'snow'], fav: ['snowman', 'slime', 'cloud', 'frog'] },
  { id: 'jungle', name: 'معبد جنگلی', walls: ['blocks', 'bricks'], wall: ['#5f6f4c', '#4d5c3d', '#748459'], mortar: '#29311f', floorK: 'flag', floor: ['#526040', '#414d32'], ceil: '#1c2315', torch: '#ffd45a', fog: '#050904', fogD: .05, amb: .32, props: ['plant', 'pot'], fav: ['frog', 'bee', 'beetle', 'mushroom'], moss: '#4f8a3a' },
  { id: 'sand', name: 'تونل‌های شنی', walls: ['sand', 'blocks'], wall: ['#b8925a', '#a07a46', '#c8a670'], mortar: '#6a4f2c', floorK: 'dirt', floor: ['#ad8b58', '#957444'], ceil: '#4a3924', torch: '#ffb347', fog: '#130c05', fogD: .045, amb: .36, props: ['pot', 'rock'], fav: ['cactus', 'beetle', 'crab', 'hedgehog'] },
  { id: 'crystal', name: 'غار کریستالی', walls: ['crystal'], wall: ['#6a49a0', '#4a3678', '#8a66c2'], mortar: '#1f1633', floorK: 'smooth', floor: ['#3a2a5a', '#2a1f44'], ceil: '#170f26', torch: '#e584ff', fog: '#09050f', fogD: .045, amb: .36, props: ['crystal', 'orb'], fav: ['golem', 'firefly', 'slime', 'cloud'] },
  { id: 'mine', name: 'معدن قدیمی', walls: ['cobble', 'planks'], wall: ['#6b5a49', '#57483a', '#7e6b57'], mortar: '#241b14', floorK: 'dirt', floor: ['#5a4a3a', '#46392c'], ceil: '#2a1f16', torch: '#ffa040', fog: '#0a0603', fogD: .05, amb: .3, props: ['crate', 'barrel', 'rock'], fav: ['robot', 'golem', 'beetle', 'hedgehog'], beams: true },
  { id: 'shroom', name: 'باغ قارچ‌ها', walls: ['cobble', 'coral'], wall: ['#3f6b6a', '#2f5554', '#4f8280'], mortar: '#132322', floorK: 'grass', floor: ['#2f5a46', '#254a39', '#3b6d55'], ceil: '#0f1d1c', torch: '#9dff9a', fog: '#030a08', fogD: .05, amb: .34, props: ['shroom', 'plant'], fav: ['mushroom', 'frog', 'firefly', 'slime'] },
  { id: 'coral', name: 'قصر مرجانی', walls: ['coral', 'cobble'], wall: ['#3d7f99', '#2e6680', '#4e98b3'], mortar: '#173a4a', floorK: 'dirt', floor: ['#d8c79a', '#c2b183'], ceil: '#102d3d', torch: '#72f6e6', fog: '#04121a', fogD: .045, amb: .4, props: ['coral', 'shell'], fav: ['crab', 'slime', 'frog', 'cloud'], sprinkle: ['#ff9ec9', '#ffd27a', '#b0f5ff'] },
  { id: 'factory', name: 'کارخانه آهنی', walls: ['panels'], wall: ['#76828c', '#5f6a73', '#8b979f'], mortar: '#262b30', floorK: 'metal', floor: ['#4f575e', '#40474d'], ceil: '#1b1f23', torch: '#d5ebff', fog: '#06080a', fogD: .045, amb: .34, props: ['crate', 'barrel', 'pipe'], fav: ['robot', 'beetle', 'hedgehog', 'firefly'], stripe: '#e0b23c' },
  { id: 'volcano', name: 'گذرگاه آتشفشانی', walls: ['cobble'], wall: ['#4b403c', '#3a312e', '#5a4c46'], mortar: '#160f0c', floorK: 'dirt', floor: ['#3a2f2a', '#2c231f'], ceil: '#140d0a', torch: '#ff7b45', fog: '#120604', fogD: .045, amb: .34, props: ['rock', 'ember'], fav: ['golem', 'firefly', 'beetle', 'cactus'], glowCrack: '#ff8a3d' },
  { id: 'library', name: 'کتابخانه باستانی', walls: ['books'], wall: ['#7a2e2e', '#2e4a7a', '#2e6a46', '#7a5e2e', '#5a2e6a'], wood: '#5a3a22', mortar: '#24160c', floorK: 'carpet', floor: ['#6b2230', '#c79a4a'], ceil: '#22150c', torch: '#ffd082', fog: '#0a0603', fogD: .045, amb: .34, props: ['books', 'pot'], fav: ['cloud', 'robot', 'bee', 'slime'] },
  { id: 'autumn', name: 'باغ پاییزی', walls: ['hedge'], wall: ['#c4562a', '#d9862f', '#a8401f', '#e0a53c'], mortar: '#3a1a0c', floorK: 'grass', floor: ['#6a6a2a', '#585a24', '#7d7432'], leaves: ['#d9682a', '#e8a23a', '#b8401e'], ceil: '#000', torch: '#ffb35c', fog: '#0b0610', fogD: .038, amb: .4, props: ['pumpkin', 'leafpile'], fav: ['hedgehog', 'frog', 'bee', 'mushroom'], sky: true },
  { id: 'hedge', name: 'هزارتوی پرچین', walls: ['hedge'], wall: ['#3f7a35', '#2f6428', '#4f8f40', '#356e2d'], mortar: '#102208', floorK: 'grass', floor: ['#3d6a2c', '#335a25', '#487a35'], ceil: '#000', torch: '#fff0a0', fog: '#050a10', fogD: .036, amb: .42, props: ['flower', 'plant'], fav: ['bee', 'frog', 'hedgehog', 'slime'], sky: true, flowers: ['#ff8fb8', '#ffffff', '#b98cff', '#ffd36b'] },
  { id: 'candy', name: 'قصر آب‌نباتی', walls: ['bricks', 'blocks'], wall: ['#d987ad', '#c46e98', '#e6a2c3'], mortar: '#efd2df', floorK: 'checker', floor: ['#e2bfd0', '#a8507e'], ceil: '#5c2a46', torch: '#ff9ad5', fog: '#14060f', fogD: .044, amb: .36, props: ['lollipop', 'cane'], fav: ['slime', 'cloud', 'bee', 'frog'], sprinkle: ['#ffffff', '#7fd8ff', '#ffe36b', '#9cf09a'] },
  { id: 'gold', name: 'معبد طلایی', walls: ['blocks', 'bricks'], wall: ['#c9a24c', '#b08a38', '#dcbc72'], mortar: '#d8cdb2', floorK: 'flag', floor: ['#cbbd9c', '#b3a47f'], ceil: '#3d2f14', torch: '#ffe28a', fog: '#0d0904', fogD: .042, amb: .4, props: ['column', 'pot'], fav: ['golem', 'robot', 'cactus', 'crab'] },
  { id: 'cosmic', name: 'ایستگاه ستاره‌ای', walls: ['panels'], wall: ['#2a2f5a', '#22264a', '#353b6e'], mortar: '#0c0e22', floorK: 'metal', floor: ['#262a4c', '#1d2040'], ceil: '#0a0b1a', torch: '#a88dff', fog: '#05061a', fogD: .04, amb: .38, props: ['orb', 'pipe'], fav: ['robot', 'cloud', 'firefly', 'slime'], stars: true, stripe: '#6ff0ff' }
];

// Non-scary, toy-like creatures. unlock = first level they may appear on
const CREATURES = {
  slime:    { name: 'ژله‌ای',       unlock: 1,  hp: 30,  speed: 3.3, dmg: 8,  r: .5,  h: .9,  move: 'hop',   score: 10, cols: ['#6fe39a', '#7cc8ff', '#ff9ad5', '#ffd36b', '#b89cff'] },
  beetle:   { name: 'سوسک دکمه‌ای', unlock: 2,  hp: 22,  speed: 5.0, dmg: 6,  r: .45, h: .55, move: 'walk',  score: 10, cols: ['#3fb6a8', '#e0584f', '#5a7cff', '#e8b33a'] },
  mushroom: { name: 'قارچ کوچولو',  unlock: 4,  hp: 40,  speed: 2.0, dmg: 7,  r: .5,  h: 1.1, move: 'walk',  score: 14, ranged: { cd: 2.6, dmg: 8, speed: 8, col: '#a8ff7a', size: .17 }, cols: ['#e5483c', '#5c8cff', '#ff9a3c', '#c56bff'] },
  bee:      { name: 'زنبور تپل',    unlock: 6,  hp: 18,  speed: 4.4, dmg: 7,  r: .42, h: .6,  move: 'fly', fly: 1.5, score: 12, cols: ['#ffd23f', '#ffb13b', '#c6f05a'] },
  frog:     { name: 'قورباغه پرشی', unlock: 8,  hp: 28,  speed: 4.2, dmg: 8,  r: .45, h: .7,  move: 'hop',   score: 12, cols: ['#62c94a', '#3fbfa8', '#e0d040', '#ff8c5a'] },
  crab:     { name: 'خرچنگ کج‌رو',  unlock: 11, hp: 38,  speed: 3.2, dmg: 12, r: .55, h: .6,  move: 'charge', score: 15, cols: ['#ff6a4a', '#ff9a4a', '#e5487a'] },
  hedgehog: { name: 'جوجه‌تیغی',    unlock: 14, hp: 32,  speed: 3.0, dmg: 12, r: .45, h: .7,  move: 'charge', score: 15, cols: ['#8a5a3a', '#a8774f', '#6e5a8a'] },
  cloud:    { name: 'ابرک بارانی',  unlock: 17, hp: 30,  speed: 2.4, dmg: 6,  r: .6,  h: .9,  move: 'fly', fly: 2.1, score: 14, ranged: { cd: 2.0, dmg: 6, speed: 9, col: '#7cd2ff', size: .14 }, cols: ['#ffffff', '#e6ecff', '#ffe9f4'] },
  cactus:   { name: 'کاکتوس گلدانی', unlock: 20, hp: 42,  speed: 1.8, dmg: 9,  r: .45, h: 1.3, move: 'hop',   score: 16, ranged: { cd: 2.2, dmg: 7, speed: 12, col: '#e9ff9a', size: .11 }, cols: ['#4caf50', '#6cc070', '#3f9a72'] },
  snowman:  { name: 'آدم‌برفی',     unlock: 23, hp: 48,  speed: 1.7, dmg: 8,  r: .5,  h: 1.5, move: 'walk',  score: 16, ranged: { cd: 2.8, dmg: 10, speed: 9, col: '#ffffff', size: .2 }, cols: ['#f4fbff'] },
  robot:    { name: 'ربات کوچک',    unlock: 27, hp: 55,  speed: 2.6, dmg: 9,  r: .5,  h: 1.2, move: 'walk',  score: 18, ranged: { cd: 1.8, dmg: 9, speed: 15, col: '#ff6a8a', size: .12 }, cols: ['#9fb3c2', '#f0c85a', '#7fd0c8'] },
  firefly:  { name: 'کرم شب‌تاب',   unlock: 31, hp: 14,  speed: 5.2, dmg: 5,  r: .32, h: .5,  move: 'fly', fly: 1.6, score: 10, cols: ['#e8ff6a', '#8affc8', '#ffd36b'] },
  golem:    { name: 'سنگ‌غول مهربان', unlock: 36, hp: 110, speed: 1.7, dmg: 18, r: .75, h: 1.9, move: 'walk',  score: 30, cols: ['#8a8378', '#9a8f7a', '#7c8a90'] },
  // v6 roster: tiny and quick, chubby and strong, a flyer that swoops, one you only see by its shadow, and a jelly that splits in two
  zippy:    { name: 'توپک تیزپا',    unlock: 5,  hp: 12,  speed: 7.0, dmg: 5,  r: .3,  h: .48, move: 'walk',  score: 9,  tiny: true, cols: ['#ffb3c7', '#9fe3ff', '#c7ff9a', '#ffe08a'] },
  splitter: { name: 'ژلهٔ دوقلو',     unlock: 7,  hp: 34,  speed: 3.0, dmg: 7,  r: .52, h: .9,  move: 'hop',   score: 12, split: true, cols: ['#7fe0d0', '#ff9ad5', '#b39cff', '#ffc46b'] },
  birdie:   { name: 'پرندهٔ پفکی',    unlock: 9,  hp: 20,  speed: 4.6, dmg: 7,  r: .4,  h: .58, move: 'fly', fly: 2.7, dive: true, score: 13, cols: ['#ffd36b', '#9fd8ff', '#ffa3c8', '#b6f08a'] },
  chub:     { name: 'خرس تپل',       unlock: 12, hp: 150, speed: 1.55, dmg: 18, r: .8, h: 1.4, move: 'walk',  score: 26, heavy: true, stomp: true, cols: ['#c89a6a', '#f2efe8', '#e8b0c0', '#a8c8e8'] },
  ghosty:   { name: 'آفتاب‌پرست نامرئی', unlock: 18, hp: 36, speed: 3.6, dmg: 9, r: .45, h: .62, move: 'walk', score: 18, invis: true, cols: ['#8ae07a', '#7ad0e0', '#e0a07a', '#c79aff'] }
};
const CREATURE_ORDER = Object.keys(CREATURES);

const MAX_LEVEL = 400;
const CYCLE_NAMES = ['', 'بخش پنهان', 'بخش عمیق', 'بخش گمشده', 'بخش قدیمی', 'بخش جادویی', 'بخش افسانه‌ای', 'بخش ستاره‌ای', 'بخش طلایی', 'بخش بی‌پایان'];
// rooms up the stairs per level (levels 1–5: one room, 6–10: two, … 251–400: sixteen), on top of the floor you start on
const ROOM_STEPS = [[5, 1], [10, 2], [20, 4], [50, 7], [150, 9], [250, 11], [400, 16]];
function floorCount(L) { for (const [m, n] of ROOM_STEPS) if (L <= m) return n + 1; return 17; }
const cycleName = c => c ? (CYCLE_NAMES[c] || ('بخش ' + fa(c + 1))) : '';
// a maze that only story mode visits: dark tiles crossed by glowing neon lines
const NEON_THEME = { id: 'neon', name: 'هزارتوی نئونی', walls: ['neon'], wall: ['#1d1a3c', '#17142f', '#241f4a'], mortar: '#08061a', floorK: 'grid', floor: ['#13102a', '#0e0c20'], ceil: '#0a0818', torch: '#ff6af0', fog: '#07041a', fogD: .04, amb: .42, props: ['orb', 'pipe'], fav: ['robot', 'ghosty', 'firefly', 'zippy'], neon: ['#ff3df5', '#3df5ff', '#9dff3d', '#ffd23d'] };
function makeTheme(ti, cycle, L) { return makeThemeFrom(THEMES[ti], cycle, L); }
function makeThemeFrom(base, cycle, L) {
  const hue = cycle === 0 ? 0 : ((cycle * 37) % 40) - 20, lit = cycle === 0 ? 0 : (((cycle * 53) % 30) - 15) / 100;
  const sh = c => hueShift(c, hue, lit);
  return Object.assign({}, base, {
    wall: base.wall.map(sh), floor: base.floor.map(sh), mortar: sh(base.mortar),
    wallKind: base.walls[(cycle + L) % base.walls.length],
    torch: cycle === 0 ? base.torch : hueShift(base.torch, hue * 0.6, 0),
    fogD: base.fogD * (1 + ((cycle * 29) % 7 - 3) * 0.04)
  });
}
function pickTypes(rng, L, fav, k, avoid) {
  const pool = CREATURE_ORDER.filter(t => CREATURES[t].unlock <= L), types = [];
  k = Math.min(k, pool.length);
  while (types.length < k) {
    const w = pool.filter(t => !types.includes(t)).map(t => ({ t, w: (fav.includes(t) ? 5 : 1) * (1 + CREATURES[t].unlock / 40) * (avoid && avoid.includes(t) ? 0.35 : 1) }));
    let s = w.reduce((a, b) => a + b.w, 0) * rng(); for (const o of w) { s -= o.w; if (s <= 0) { types.push(o.t); break; } }
    if (s > 0) types.push(w[w.length - 1].t);
  }
  return types;
}
// every floor above the first: another environment, maze, creature mix and size
function floorConfig(base, f) {
  if (!f) return base;
  const L = base.L, rng = mulberry32(base.seed + f * 7907), bi = THEMES.findIndex(t => t.id === base.theme.id);
  let ti = (bi + 3 + f * 5 + Math.floor(rng() * 3)) % THEMES.length; if (ti === bi) ti = (ti + 1) % THEMES.length;
  const cycle = Math.floor((L - 1) / THEMES.length) + f, theme = makeTheme(ti, cycle, L + f);
  const n = clamp(base.n + (f % 3) - 1, 4, 15), k = base.types.length;
  const last = f === base.floors - 1;
  return Object.assign({}, base, {
    seed: base.seed + f * 7907, theme, n, floor: f, newest: [],
    types: pickTypes(rng, L, THEMES[ti].fav, k, base.types),
    name: THEMES[ti].name + (cycle ? ' — ' + cycleName(cycle) : ''),
    rooms: 1 + Math.floor(n / 5) + ((cycle + f) % 3), loops: 0.04 + ((L + f) % 5) * 0.025,
    count: base.count + (rng() < 0.5 ? 0 : 1), boss: last && base.bossLevel, hearts: 2 + Math.floor(n / 3)
  });
}

function levelConfig(L) {
  const rng = mulberry32(L * 7919 + 13);
  const ti = (L - 1) % THEMES.length, cycle = Math.floor((L - 1) / THEMES.length);
  const base = THEMES[ti];
  // colour variation per pass through the themes, so no two levels look alike
  const theme = makeTheme(ti, cycle, L);
  const floors = floorCount(L), drop = Math.max(0, Math.floor(Math.sqrt(floors) - 1));
  const n = Math.max(4, Math.min(15, 4 + Math.floor(Math.sqrt(L) * 0.6)) - drop);   // maze cells per side
  const total = Math.min(44, 3 + Math.floor(L * 0.1) + Math.floor(Math.sqrt(L) * 1.3));
  const count = floors > 1 ? Math.max(3, Math.round(total / Math.sqrt(floors))) : total;   // creatures per floor
  const unlocked = CREATURE_ORDER.filter(k => CREATURES[k].unlock <= L);
  const k = L < 3 ? 1 : L < 10 ? 2 : L < 40 ? 3 : 4;
  const newest = unlocked.filter(t => CREATURES[t].unlock === L);
  const pool = unlocked.slice(); const types = newest.slice();
  while (types.length < Math.min(k, pool.length)) {
    const w = pool.filter(t => !types.includes(t)).map(t => ({ t, w: (base.fav.includes(t) ? 5 : 1) * (1 + CREATURES[t].unlock / 40) }));
    let s = w.reduce((a, b) => a + b.w, 0) * rng(); for (const o of w) { s -= o.w; if (s <= 0) { types.push(o.t); break; } }
    if (s > 0) types.push(w[w.length - 1].t);
  }
  const name = base.name + (cycle ? ' — ' + cycleName(cycle) : '');
  return {
    L, seed: L * 104729 + 7, theme, n, count, types, newest, name,
    rooms: 1 + Math.floor(n / 5) + (cycle % 3), loops: 0.04 + (L % 5) * 0.025,
    torchEvery: L > 200 ? 3 : 2, boss: L % 5 === 0 && floors === 1, bossLevel: L % 5 === 0, floors, floor: 0,
    hpMul: 1 + (L - 1) * 0.03, dmgMul: 1 + (L - 1) * 0.008, spdMul: 1 + Math.min(0.6, (L - 1) * 0.0025),
    aggro: Math.min(13, 6 + L / 35), rangedMul: 1 + Math.min(0.9, L * 0.003),
    gunMul: 1 + (L - 1) * 0.012, playerHp: Math.round(100 + (L - 1) * 0.5),
    hearts: 2 + Math.floor(n / 3)
  };
}
