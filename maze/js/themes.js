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
  { id: 'cosmic', name: 'ایستگاه ستاره‌ای', walls: ['panels'], wall: ['#2a2f5a', '#22264a', '#353b6e'], mortar: '#0c0e22', floorK: 'metal', floor: ['#262a4c', '#1d2040'], ceil: '#0a0b1a', torch: '#a88dff', fog: '#05061a', fogD: .04, amb: .38, props: ['orb', 'pipe'], fav: ['robot', 'cloud', 'firefly', 'slime'], stars: true, stripe: '#6ff0ff' },
  // ---- v7 places
  { id: 'toys', name: 'اتاق اسباب‌بازی‌ها', walls: ['wallpaper', 'tiles'], wall: ['#7fb8e6', '#ffe9a8', '#e88aa8'], wood: '#b07a48', mortar: '#3a5a78', floorK: 'parquet', floorKs: ['parquet', 'checker'], floor: ['#c48c56', '#a8723e', '#d6a06a'], ceil: '#2e3a5a', torch: '#ffd08a', fog: '#0a0c18', fogD: .04, amb: .42, props: ['toyblock', 'ball', 'crate'], fav: ['robot', 'slime', 'bee', 'cloud'], decor: ['paintings', 'rugs', 'fairy', 'trim', 'band'], motes: 'dust' },
  { id: 'persian', name: 'کاخ کاشی‌کاری', walls: ['mosaic', 'tiles'], wall: ['#1f8fa8', '#1c4fa0', '#f2efe6'], mortar: '#173452', stripe: '#e8c25a', floorK: 'mosaicF', floorKs: ['mosaicF', 'flag'], floor: ['#c9a25a', '#8a2a3a', '#f0e6d0'], ceil: '#14263e', ceilK: 'mosaic', torch: '#ffd08a', fog: '#05080f', fogD: .042, amb: .42, props: ['pot', 'column', 'lantern'], fav: ['golem', 'cloud', 'bee', 'cactus'], decor: ['rugs', 'lamps', 'banners', 'pillars', 'trim'], motes: 'dust' },
  { id: 'bamboo', name: 'جنگل بامبو', walls: ['bamboo'], wall: ['#7fae4a', '#6a9a3c', '#94c25a', '#a8b85a'], mortar: '#1a2a10', floorK: 'grass', floor: ['#4a6a2c', '#3e5c24', '#56783a'], ceil: '#000', torch: '#ffb070', fog: '#0a0812', fogD: .038, amb: .44, props: ['lantern', 'plant', 'rock'], fav: ['frog', 'bee', 'hedgehog', 'mushroom'], sky: true, decor: ['fairy', 'glow', 'vines'], motes: 'fireflies' },
  { id: 'cloudland', name: 'سرزمین ابرها', walls: ['clouds'], wall: ['#e8ecff', '#c8d0f5', '#f8f0ff', '#d8e4ff'], mortar: '#8a96c8', floorK: 'cloudF', floor: ['#dfe6ff', '#c2ccf2'], ceil: '#000', torch: '#fff0b0', fog: '#141a3a', fogD: .034, amb: .52, props: ['orb', 'flower', 'ball'], fav: ['cloud', 'firefly', 'bee', 'slime'], sky: true, stars: true, decor: ['fairy', 'glow', 'band'], motes: 'sparkles' },
  { id: 'choco', name: 'کارخانهٔ شکلات', walls: ['choco'], wall: ['#6a3a22', '#5a301a', '#7a4428'], mortar: '#2a140a', sprinkle: ['#e8a85a'], floorK: 'checker', floorKs: ['checker', 'tilesF'], floor: ['#f0dcc0', '#7a4428'], ceil: '#2a160c', torch: '#ffc27a', fog: '#0f0704', fogD: .044, amb: .38, props: ['lollipop', 'barrel', 'cane'], fav: ['slime', 'bee', 'cloud', 'frog'], decor: ['band', 'lamps', 'trim', 'fairy'], motes: 'dust' },
  { id: 'clock', name: 'برج ساعت‌ها', walls: ['gears'], wall: ['#6a5640', '#5a4834', '#7a6650'], mortar: '#20180f', stripe: '#e0b04a', floorK: 'parquet', floorKs: ['parquet', 'metal'], floor: ['#7a5a3a', '#6a4a2e', '#8a6844'], ceil: '#1e160e', ceilK: 'panels', torch: '#ffd9a0', fog: '#0a0704', fogD: .044, amb: .38, props: ['gear', 'pipe', 'crate'], fav: ['robot', 'golem', 'beetle', 'firefly'], beams: true, decor: ['lamps', 'pillars', 'band', 'paintings'], motes: 'dust' },
  { id: 'ship', name: 'کشتی دزدان دریایی', walls: ['logs', 'planks'], wall: ['#8a5a36', '#74482a', '#9a6a40'], mortar: '#2a180c', floorK: 'wood', floor: ['#8a6038', '#7a5430', '#966a40'], ceil: '#24160c', ceilK: 'planks', torch: '#ffb35a', fog: '#080608', fogD: .046, amb: .36, props: ['barrel', 'crate', 'anchor'], fav: ['crab', 'frog', 'slime', 'beetle'], beams: true, decor: ['lamps', 'trim', 'paintings', 'puddles', 'banners'], motes: 'dust' },
  { id: 'deep', name: 'اعماق اقیانوس', walls: ['scales', 'coral'], wall: ['#2a6a8a', '#1f5470', '#3a86a8', '#2a7a7a'], mortar: '#0a2232', sprinkle: ['#bff8ff', '#ffd6f0'], floorK: 'ripple', floor: ['#c8b888', '#b0a070'], ceil: '#06202e', torch: '#5ef2ff', fog: '#021624', fogD: .05, amb: .42, props: ['coral', 'shell', 'anchor'], fav: ['crab', 'slime', 'frog', 'cloud'], decor: ['glow', 'vines', 'fairy', 'drips'], motes: 'bubbles' },
  { id: 'snowy', name: 'دهکدهٔ برفی', walls: ['logs'], wall: ['#7a5236', '#6a4630', '#8a5e3e'], mortar: '#2a180c', snowTop: true, floorK: 'snowF', floor: ['#eef6ff', '#d8e8f8'], ceil: '#000', torch: '#ffd9a0', fog: '#0c1426', fogD: .036, amb: .5, props: ['snow', 'lantern', 'crate'], fav: ['snowman', 'hedgehog', 'cloud', 'bee'], sky: true, decor: ['fairy', 'glow', 'band'], motes: 'snow' },
  { id: 'circus', name: 'سیرک شاد', walls: ['stripes'], wall: ['#e84a5a', '#f6efe0', '#3a7ad8', '#f6efe0'], mortar: '#3a1a1a', stripe: '#ffd36b', floorK: 'checker', floorKs: ['checker', 'parquet'], floor: ['#3a2a5a', '#e8c25a'], ceil: '#2a1430', torch: '#ffe08a', fog: '#10060c', fogD: .042, amb: .42, props: ['ball', 'cane', 'toyblock'], fav: ['bee', 'slime', 'frog', 'cloud'], decor: ['banners', 'fairy', 'rugs', 'band'], motes: 'sparkles' },
  { id: 'ruins', name: 'ویرانه‌های صحرا', walls: ['blocks', 'sand'], wall: ['#c8a46a', '#b08c58', '#dab884'], mortar: '#6a5434', floorK: 'ripple', floorKs: ['ripple', 'flag'], floor: ['#d6b47a', '#c09c62'], ceil: '#000', torch: '#ffb347', fog: '#100a14', fogD: .036, amb: .46, props: ['column', 'rock', 'pot'], fav: ['cactus', 'beetle', 'crab', 'golem'], sky: true, decor: ['pillars', 'glow', 'vines', 'banners'], motes: 'dust' },
  { id: 'lab', name: 'آزمایشگاه رنگی', walls: ['tiles'], wall: ['#e8f2f4', '#d0e4e8', '#f4fafa'], mortar: '#8aa4aa', stripe: '#3ad8c0', floorK: 'tilesF', floor: ['#c8d8dc', '#aec4ca'], ceil: '#1c2a30', ceilK: 'panels', torch: '#b0ffef', fog: '#040a0c', fogD: .044, amb: .42, props: ['flask', 'orb', 'pipe'], fav: ['robot', 'slime', 'firefly', 'ghosty'], decor: ['lamps', 'band', 'trim', 'puddles', 'paintings'], motes: 'sparkles' },
  { id: 'blossom', name: 'باغ شکوفه‌ها', walls: ['hedge'], wall: ['#f2a6c8', '#e888b4', '#fac8de', '#ffffff'], mortar: '#5a2a40', floorK: 'grass', floor: ['#5a8a3a', '#4e7a32', '#6a9a44'], ceil: '#000', torch: '#ffd6e8', fog: '#0c0816', fogD: .036, amb: .48, props: ['flower', 'lantern', 'plant'], fav: ['bee', 'frog', 'hedgehog', 'firefly'], sky: true, flowers: ['#ffffff', '#ffd36b', '#ff8fb8'], decor: ['fairy', 'glow', 'vines'], motes: 'petals' }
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
  ghosty:   { name: 'آفتاب‌پرست نامرئی', unlock: 18, hp: 36, speed: 3.6, dmg: 9, r: .45, h: .62, move: 'walk', score: 18, invis: true, cols: ['#8ae07a', '#7ad0e0', '#e0a07a', '#c79aff'] },
  // v7: creatures that only live in the new modes (unlock 9999 keeps them out of the normal levels)
  lantern:  { name: 'فانوس‌ماهی',      unlock: 9999, hp: 26, speed: 2.6, dmg: 7,  r: .45, h: .7,  move: 'fly', fly: 1.7, score: 14, glow: true, ranged: { cd: 2.4, dmg: 7, speed: 9, col: '#ffe28a', size: .15 }, cols: ['#5ab0ff', '#ff8ac0', '#8affd0', '#c08aff'] },
  owl:      { name: 'جغد خواب‌آلود',    unlock: 9999, hp: 30, speed: 4.2, dmg: 8,  r: .45, h: .7,  move: 'fly', fly: 2.4, dive: true, score: 14, cols: ['#a8865a', '#c8b090', '#8a7a9a'] },
  fluff:    { name: 'پشمک سایه‌ای',     unlock: 9999, hp: 14, speed: 6.4, dmg: 5,  r: .32, h: .5,  move: 'walk', tiny: true, score: 9, cols: ['#6a5a8a', '#4a5a7a', '#8a6a9a'] },
  mole:     { name: 'موش‌کور کریستالی', unlock: 9999, hp: 36, speed: 3.4, dmg: 10, r: .5,  h: .6,  move: 'charge', score: 15, cols: ['#8a6a5a', '#a07a6a', '#6a5a5a'] },
  bat:      { name: 'خفاش پشمالو',      unlock: 9999, hp: 20, speed: 4.8, dmg: 7,  r: .4,  h: .5,  move: 'fly', fly: 2.6, dive: true, score: 13, cols: ['#6a4a8a', '#4a4a6a', '#8a5a7a'] },
  dragon:   { name: 'اژدهای کوچولو',    unlock: 9999, hp: 60, speed: 2.4, dmg: 10, r: .55, h: 1.1, move: 'walk', score: 20, ranged: { cd: 2.2, dmg: 9, speed: 11, col: '#ff9a3a', size: .18 }, cols: ['#6ad07a', '#ff7a6a', '#7aa8ff', '#c08aff'] },
  turtle:   { name: 'لاک‌پشت زره‌پوش',  unlock: 9999, hp: 90, speed: 2.0, dmg: 14, r: .65, h: .8,  move: 'charge', heavy: true, score: 22, cols: ['#5aa86a', '#8ab05a', '#4a9a8a'] },
  spider:   { name: 'عنکبوت پشمالو',    unlock: 9999, hp: 18, speed: 5.2, dmg: 6,  r: .38, h: .5,  move: 'walk', tiny: true, score: 12, ranged: { cd: 3, dmg: 5, speed: 9, col: '#f4f4ff', size: .12 }, cols: ['#4a3a5a', '#6a4a3a', '#3a4a6a'] },
  snake:    { name: 'مار فنری',         unlock: 9999, hp: 28, speed: 3.8, dmg: 8,  r: .42, h: .7,  move: 'hop', score: 12, cols: ['#ffcf4a', '#7ae07a', '#ff8ad0'] },
  penguin:  { name: 'پنگوئن سرسره‌ای',  unlock: 9999, hp: 34, speed: 3.2, dmg: 9,  r: .45, h: .9,  move: 'charge', score: 14, cols: ['#2a3040', '#30304a'] },
  bunny:    { name: 'خرگوش برفی',       unlock: 9999, hp: 16, speed: 5.8, dmg: 5,  r: .35, h: .7,  move: 'hop', tiny: true, score: 10, cols: ['#ffffff', '#f4e8ff', '#ffe8f0'] },
};
const CREATURE_ORDER = Object.keys(CREATURES);

const MAX_LEVEL = 400;
const CYCLE_NAMES = ['', 'بخش پنهان', 'بخش عمیق', 'بخش گمشده', 'بخش قدیمی', 'بخش جادویی', 'بخش افسانه‌ای', 'بخش ستاره‌ای', 'بخش طلایی', 'بخش بی‌پایان'];
// rooms up the stairs per level (levels 1–5: one room, 6–10: two, … 251–400: sixteen), on top of the floor you start on
const ROOM_STEPS = [[5, 1], [10, 2], [20, 4], [50, 7], [150, 9], [250, 11], [400, 16]];
function floorCount(L) { for (const [m, n] of ROOM_STEPS) if (L <= m) return n + 1; return 17; }
const cycleName = c => c ? (CYCLE_NAMES[c] || ('بخش ' + fa(c + 1))) : '';
// a maze that only story mode visits: dark tiles crossed by glowing neon lines
const THEME_ORDER = ['stone', 'toys', 'ice', 'persian', 'jungle', 'bamboo', 'sand', 'choco', 'crystal', 'clock', 'mine', 'ship', 'shroom', 'cloudland', 'coral', 'deep', 'factory', 'lab', 'volcano', 'ruins', 'library', 'circus', 'autumn', 'snowy', 'hedge', 'blossom', 'candy', 'gold', 'cosmic'];
THEMES.sort((a, b) => THEME_ORDER.indexOf(a.id) - THEME_ORDER.indexOf(b.id));
// more variety for the original places: other floors, decorations and drifting motes per floor
Object.entries({
  stone: { floorKs: ['flag', 'stoneF', 'tilesF'], decor: ['trim', 'banners', 'pillars', 'drips', 'puddles', 'paintings'], motes: 'dust' },
  ice: { floorKs: ['smooth', 'snowF'], decor: ['drips', 'glow', 'band', 'fairy'], motes: 'snow' },
  jungle: { floorKs: ['flag', 'grass'], decor: ['vines', 'pillars', 'glow', 'puddles'], motes: 'fireflies' },
  sand: { floorKs: ['dirt', 'ripple'], decor: ['banners', 'pillars', 'trim', 'paintings'], motes: 'dust' },
  crystal: { floorKs: ['smooth', 'stoneF'], decor: ['drips', 'glow', 'fairy', 'band'], motes: 'sparkles' },
  mine: { floorKs: ['dirt', 'wood'], decor: ['lamps', 'trim', 'puddles', 'drips'], motes: 'dust' },
  shroom: { decor: ['glow', 'vines', 'fairy', 'puddles'], motes: 'fireflies' },
  coral: { floorKs: ['dirt', 'ripple'], decor: ['glow', 'vines', 'band', 'fairy'], motes: 'bubbles' },
  factory: { floorKs: ['metal', 'tilesF'], decor: ['lamps', 'band', 'trim', 'puddles', 'pillars'], motes: 'dust' },
  volcano: { floorKs: ['dirt', 'stoneF'], decor: ['glow', 'drips', 'trim', 'pillars'], motes: 'embers' },
  library: { floorKs: ['carpet', 'parquet'], decor: ['paintings', 'trim', 'rugs', 'lamps', 'banners'], motes: 'dust' },
  autumn: { decor: ['fairy', 'vines', 'glow'], motes: 'leaves' },
  hedge: { decor: ['fairy', 'glow', 'vines'], motes: 'fireflies' },
  candy: { floorKs: ['checker', 'tilesF'], decor: ['band', 'fairy', 'paintings', 'rugs', 'trim'], motes: 'sparkles' },
  gold: { floorKs: ['flag', 'mosaicF'], decor: ['banners', 'pillars', 'trim', 'band', 'rugs'], motes: 'sparkles' },
  cosmic: { floorKs: ['metal', 'grid'], decor: ['band', 'lamps', 'glow', 'trim'], motes: 'sparkles' }
}).forEach(([id, o]) => { const t = THEMES.find(x => x.id === id); if (t) Object.assign(t, o); });
const NEON_THEME = { id: 'neon', name: 'هزارتوی نئونی', decor: ['band', 'glow', 'fairy'], motes: 'sparkles', walls: ['neon'], wall: ['#1d1a3c', '#17142f', '#241f4a'], mortar: '#08061a', floorK: 'grid', floor: ['#13102a', '#0e0c20'], ceil: '#0a0818', torch: '#ff6af0', fog: '#07041a', fogD: .04, amb: .42, props: ['orb', 'pipe'], fav: ['robot', 'ghosty', 'firefly', 'zippy'], neon: ['#ff3df5', '#3df5ff', '#9dff3d', '#ffd23d'] };
function makeTheme(ti, cycle, L) { return makeThemeFrom(THEMES[ti], cycle, L); }
function makeThemeFrom(base, cycle, L) {
  const hue = cycle === 0 ? 0 : ((cycle * 37) % 40) - 20, lit = cycle === 0 ? 0 : (((cycle * 53) % 30) - 15) / 100;
  const sh = c => hueShift(c, hue, lit);
  return Object.assign({}, base, {
    wall: base.wall.map(sh), floor: base.floor.map(sh), mortar: sh(base.mortar),
    wallKind: base.walls[(cycle + L) % base.walls.length], floorK: (base.floorKs || [base.floorK])[(cycle + L * 3) % (base.floorKs || [base.floorK]).length],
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
    count: base.rest ? 1 : base.count + (rng() < 0.5 ? 0 : 1), boss: last && base.bossLevel, hearts: 2 + Math.floor(n / 3) + (base.rest ? 2 : base.horde ? (base.strong ? 6 : 3) : 0)
  });
}

// v7: crowded levels and quiet ones to catch your breath
const LEVEL_SPECIAL = { 18: 40, 19: 40, 20: 40, 21: 40, 22: 40, 40: 200, 50: 200, 52: 200, 53: 200, 23: 'rest', 24: 'rest', 54: 'rest', 55: 'rest' };
Object.keys(LEVEL_SPECIAL).forEach(k => { const v = LEVEL_SPECIAL[k]; LEVEL_SPECIAL[k] = v === 'rest' ? { k: 'rest', tag: 'استراحت', label: 'مرحلهٔ استراحت' } : { k: v === 200 ? 'mega' : 'horde', x: v, tag: '×' + fa(v), label: 'مرحلهٔ انبوه، ' + fa(v) + ' برابر' }; });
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
  return specialize({
    L, seed: L * 104729 + 7, theme, n, count, types, newest, name,
    rooms: 1 + Math.floor(n / 5) + (cycle % 3), loops: 0.04 + (L % 5) * 0.025,
    torchEvery: L > 200 ? 3 : 2, boss: L % 5 === 0 && floors === 1, bossLevel: L % 5 === 0, floors, floor: 0,
    hpMul: 1 + (L - 1) * 0.03, dmgMul: 1 + (L - 1) * 0.008, spdMul: 1 + Math.min(0.6, (L - 1) * 0.0025),
    aggro: Math.min(13, 6 + L / 35), rangedMul: 1 + Math.min(0.9, L * 0.003),
    gunMul: 1 + (L - 1) * 0.012, playerHp: Math.round(100 + (L - 1) * 0.5),
    hearts: 2 + Math.floor(n / 3)
  });
}
function specialize(c) { // crowded and rest levels
  const sp = LEVEL_SPECIAL[c.L]; if (!sp) return c;
  if (sp.k === 'rest') return Object.assign(c, { rest: true, count: 1, hpMul: c.hpMul * 0.35, dmgMul: c.dmgMul * 0.3, spdMul: c.spdMul * 0.8, rangedMul: c.rangedMul * 0.6, boss: false, bossLevel: false, hearts: c.hearts + 2 });
  return Object.assign(c, { horde: sp.x, strong: sp.k === 'mega', hpMul: c.hpMul * (sp.k === 'mega' ? 2.2 : 1), dmgMul: c.dmgMul * (sp.k === 'mega' ? 1.6 : 1), spdMul: c.spdMul * (sp.k === 'mega' ? 1.12 : 1), hearts: c.hearts + (sp.k === 'mega' ? 6 : 3) });
}
