// Magic system: 130+ spells, each with animation, light flash, particles, shockwave and its own sound
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio, MUSIC_STYLES } from '../core/audio.js';
import { Engine } from '../core/engine.js';
import { B, fmt, parseBig, mulFloat, P10 } from '../core/bignum.js';
import { rand, pick, fa, faInt, esc, clamp, disposeTree, TAU } from '../core/util.js';
import { buildPot, animatePot } from '../entities/models.js';
import { MODELS } from '../entities/vehicles.js';
import { REGIONS } from '../dims/overworld.js';
import { stdMat, textTex } from '../world/textures.js';

export const CATS = [
  ['summon', 'احضار', '🪄'], ['build', 'ساخت‌وساز', '🏗️'], ['transform', 'تبدیل', '🌀'], ['self', 'خود قابلمه', '🍲'], ['people', 'مردم', '🧑‍🤝‍🧑'],
  ['weather', 'آب‌وهوا', '⛈️'], ['time', 'زمان', '⏰'], ['world', 'دنیا', '🌍'], ['money', 'پول', '💰'], ['food', 'غذا', '🍢'], ['show', 'نمایش', '🎆'], ['puzzle', 'معما', '🧩'],
];
const CAT_COL = { summon: 0x66ccff, build: 0xffc23a, transform: 0xff66cc, self: 0x8cff66, people: 0xff9966, weather: 0x99ccff, time: 0xfff099, world: 0x66ffcc, money: 0x55ff88, food: 0xff8855, show: 0xff44aa, puzzle: 0xb388ff };

// ---------------- helpers used inside spells
const P = () => G.player, S = () => G.S, W = () => G.S.world;
const toast = (t) => G.ui.toast(t);
const earth = () => G.dim.id === 'earth';
function place(t, at, o = {}, extra = {}) { const s = { t, x: at.x, y: at.y, z: at.z, ry: P().yaw + Math.PI, o, sc: extra.sc, temp: !earth() || extra.temp }; return G.spawned.make(s, true); }
function npcsNear(r = 60) { return G.crowd.inRadius(P().pos, r * Math.max(1, Math.sqrt(P().scale))); }
function setWeather(w) { W().weather = w; Events.emit('weather', w); }
function crowdAround(n, arche, o = {}) { let k = 0; for (const npc of G.crowd.npcs) { if (k >= n) break; if (npc.active || npc.i >= G.crowd.cap) continue; const a = rand(0, TAU), d = rand(4, 16) * Math.max(1, Math.sqrt(P().scale) * 0.5); const x = P().pos.x + Math.cos(a) * d, z = P().pos.z + Math.sin(a) * d; if (G.crowd.spawnOne(npc, P().pos, { at: { x, z, y: o.y ?? G.dim.heightAt(x, z) }, arche })) { k++; G.particles.emit(new THREE.Vector3(x, npc.y + 1, z), 10, { colors: [0xffffff, CAT_COL.summon], speed: 3, life: 0.8 }); if (o.state) { npc.state = o.state; npc.t = 8; } } } return k; }
function addPop(n) { S().stats.population = (B(S().stats.population || 0) + B(n)).toString(); }
function food(name, col) { const at = P().pos.clone().add(P().forward().multiplyScalar(2 * P().scale)).setY(P().pos.y + 1.2 * P().scale); G.particles.cubesBurst(at, 14, { colors: col, scale: P().scale, size: [0.25, 0.12, 0.25], speed: 3 }); G.particles.floatText(at.clone().setY(at.y + 1), name, '#ffe082'); Audio.sfx('eat'); S().stats.food = (S().stats.food || 0) + 1; Events.emit('eat', name); }
function goldNear(r, on = 1) { const d = G.dim; if (!d.buildings) return 0; let n = 0; const p = P().pos; for (const b of d.buildings) if (Math.hypot(b.x - p.x, b.z - p.z) < r) { if (on) W().gold[b.id] = 1; else delete W().gold[b.id]; n++; } d.refreshBuildings(); return n; }
function damageNear(at, r) { const d = G.dim; if (!d.buildings) return; let n = 0; for (const b of d.buildings) if (Math.hypot(b.x - at.x, b.z - at.z) < r && !W().shieldAll) { W().damaged[b.id] = 1; n++; } if (n) d.refreshBuildings(); return n; }

// ---------------- spell table: [id, name, icon, cat, desc, fn(at, o) -> false to cancel, extra]
const SP = [
  // ===== summon
  ['car', 'احضار ماشین لوکس', '🚗', 'summon', 'یک ماشین اسپرت یا لوکس جلوی قابلمه ظاهر می‌شه.', (at, o) => { if (!G.dim.allowCars) { toast('اینجا ماشین جا نمی‌شه! 🚫'); return false; } const mi = o.mi ?? Math.floor(rand(0, MODELS.length)); G.vehicles.spawn(mi, at.clone().setY(at.y + 2), P().yaw + Math.PI / 2, o.color); S().stats.carsSpawned = (B(S().stats.carsSpawned || 0) + 1n).toString(); Events.emit('spawnCar', 1); }, { dist: 7 }],
  ['superCar', 'ابرماشین طلایی', '🏎️', 'summon', 'سریع‌ترین ماشین دنیا با رنگ طلایی.', (at) => { if (!G.dim.allowCars) return false; G.vehicles.spawn(0, at.clone().setY(at.y + 2), P().yaw + Math.PI / 2, '#ffc23a'); S().stats.carsSpawned = (B(S().stats.carsSpawned || 0) + 1n).toString(); Events.emit('spawnCar', 1); }, { dist: 7 }],
  ['monster', 'ماشین هیولا', '🛻', 'summon', 'ماشین چرخ‌بزرگ برای له‌کردن جعبه‌ها (به‌صورت کارتونی).', (at) => { if (!G.dim.allowCars) return false; G.vehicles.spawn(MODELS.length - 1, at.clone().setY(at.y + 2), P().yaw + Math.PI / 2); Events.emit('spawnCar', 1); }, { dist: 8 }],
  ['carRain', 'باران ماشین', '🌧️', 'summon', '۱۰۰ ماشین از آسمان می‌بارن!', (at) => { G.vehicles.rain(at, 100); S().stats.carsSpawned = (B(S().stats.carsSpawned || 0) + 100n).toString(); Events.emit('spawnCar', 100); G.cam.shake(0.4); }, { dist: 30, r: 80 }],
  ['carMass', 'احضار انبوه ماشین (تا کوادریلیون)', '🚙', 'summon', 'هر تعداد ماشین بخوای! تعداد واقعی ثبت می‌شه و دستگاه هرچقدر بتونه نشون می‌ده.', (at) => { G.ui.prompt('چند ماشین؟ (مثلاً ۵۰۰۰ یا ۳ کوادریلیون یا 1e30)', '۱ کوادریلیون', v => { const n = parseBig(v); if (n <= 0n) return; S().stats.carsSpawned = (B(S().stats.carsSpawned || 0) + n).toString(); const c = earth() ? { x: P().pos.x + P().forward().x * 120, z: P().pos.z + P().forward().z * 120 } : P().pos; G.vehicles.carField(c, Number(n > 100000n ? 100000n : n)); Events.emit('spawnCar', n); G.ui.toast('🚗 ' + fmt(n) + ' ماشین ظاهر شد!'); G.magic.fx(new THREE.Vector3(c.x, P().pos.y, c.z), 0x66ccff, 6); }); }, { dist: 20 }],
  ['crowd', 'احضار مردم', '👥', 'summon', '۲۵ نفر از هیچ ظاهر می‌شن و تعجب می‌کنن.', (at) => { const k = crowdAround(25, null, { state: 'surprised' }); addPop(k); }, { dist: 3, r: 30 }],
  ['bodyguards', 'بادیگاردهای جادویی', '🕶️', 'summon', 'دو بادیگارد با کت‌وشلوار مشکی همراه قابلمه می‌شن.', () => { S().player.bodyguards = Math.min(6, (S().player.bodyguards || 0) + 2); G.chars.sync(); Events.emit('bodyguards', S().player.bodyguards); }, { dist: 3 }],
  ['dog', 'سگ با زره جادویی', '🐕', 'summon', 'سگ وفادار با زره درخشان.', () => { S().flags.dog = true; G.chars.sync(); Events.emit('dog'); }, { dist: 3 }],
  ['aliens', 'دعوت از فضایی‌ها', '👽', 'summon', 'یک بشقاب‌پرنده و چند فضایی دوستانه ظاهر می‌شن.', () => { crowdAround(12, 'alien', { state: 'cheer' }); G.chars.ufoFlyby?.(); }, { dist: 3, r: 30 }],
  ['robots', 'ارتش ربات‌های مهربان', '🤖', 'summon', 'ربات‌هایی که می‌رقصن و تعمیر می‌کنن.', () => { crowdAround(12, 'robot', { state: 'dance' }); }, { dist: 3, r: 30 }],
  ['moneyRain', 'باران پول', '💸', 'summon', 'از آسمان اسکناس می‌باره و پولت زیاد می‌شه.', (at) => { G.particles.cubesBurst(at.clone().setY(at.y + 30 * Math.max(1, P().scale)), 160, { colors: [0x43a047, 0x66bb6a, 0x2e7d32], size: [1, 0.03, 0.5], flutter: true, speed: 6, scale: Math.max(1, P().scale), life: 6, gravity: 3 }); G.econ.add(G.econ.scaled(20)); Audio.sfx('cash'); }, { dist: 5, r: 50 }],
  ['goldBars', 'شمش‌های طلا', '🥇', 'summon', 'یک کوه شمش طلا.', (at) => { place('goldBars', at); G.econ.add(G.econ.scaled(30)); Audio.sfx('cash'); }, { dist: 5 }],
  ['watermelon', 'هندوانه غول‌پیکر', '🍉', 'summon', 'هندوانه‌ای به اندازه خونه!', (at) => { place('watermelon', at); }, { dist: 14 }],
  ['fruitRain', 'باران توت‌فرنگی و طالبی', '🍓', 'summon', 'میوه‌های خوشمزه از آسمون!', (at) => { G.particles.cubesBurst(at.clone().setY(at.y + 25), 120, { colors: [0xe53935, 0xffa726, 0x43a047, 0xff7043], size: [0.4, 0.4, 0.4], speed: 7, life: 5 }); Audio.sfx('pop'); Events.emit('fruit'); }, { dist: 6, r: 40 }],
  ['phoneCar', 'ماشین‌گوشی', '📱', 'summon', 'گوشی‌ای که ماشینه و ماشینی که گوشیه! تم گوشی هم ماشینی می‌شه.', (at) => { place('phoneCar', at); S().player.phoneTheme = 'car'; Events.emit('phoneCar'); }, { dist: 8 }],
  ['giants', 'احضار غول کارتونی', '🗿', 'summon', 'غول‌های بامزه و عظیم وارد شهر می‌شن.', () => { S().flags.giants = true; G.chars.sync(); Events.emit('giants'); toast('غول‌ها وارد شدن! سمت شمال شهر رو ببین 🗿'); }, { dist: 5 }],
  // ===== build
  ['house', 'ساخت خانه', '🏠', 'build', 'یک خانه نقلی رنگی.', (at) => { place('house', at); }, { dist: 12 }],
  ['carHouse', 'خانه ماشینی', '🏡', 'build', 'ماشینی که خانه‌ست! (قابل‌دیدن از دور)', (at) => { place('carHouse', at); Events.emit('carHouse'); }, { dist: 22 }],
  ['building', 'ساخت ساختمان', '🏢', 'build', 'یک ساختمان چندطبقه.', (at) => { place('building', at); }, { dist: 26 }],
  ['skyscraper', 'آسمان‌خراش ۵۰۰ طبقه', '🏙️', 'build', 'برجی که تا ابرها می‌ره.', (at) => { place('skyscraper', at); G.cam.shake(0.3); }, { dist: 40 }],
  ['worldHotel', 'هتل جهانی', '🏨', 'build', 'بزرگ‌ترین هتل دنیا (یا یک هتل دیگر کنار تو).', (at) => { if (!S().flags.hotelBuilt) { S().flags.hotelBuilt = true; G.dim.refreshLandmarks?.(); Events.emit('hotelBuilt'); toast('🏨 هتل جهانی ساخته شد! (منطقه هتل در نقشه)'); if (G.dim.id === 'earth') G.magic.fx(new THREE.Vector3(250, 30, 900), 0xffc23a, 20); } else { S().stats.hotels = (S().stats.hotels || 1) + 1; place('hotel', at, { n: S().stats.hotels }); } }, { dist: 30 }],
  ['worldRestaurant', 'رستوران جهانی', '🍽️', 'build', 'رستورانی که کل دنیا توش غذا می‌خوره.', (at) => { if (!S().flags.restaurantBuilt) { S().flags.restaurantBuilt = true; G.dim.refreshLandmarks?.(); Events.emit('restaurantBuilt'); toast('🍽️ رستوران جهانی ساخته شد!'); if (G.dim.id === 'earth') G.magic.fx(new THREE.Vector3(-250, 20, 950), 0xffc23a, 15); } else { S().stats.restaurants = (S().stats.restaurants || 1) + 1; place('restaurant', at, { n: S().stats.restaurants }); } }, { dist: 22 }],
  ['castle', 'قصر جادویی', '🏰', 'build', 'قلعه با برج‌های آبی و تاج طلایی.', (at) => { place('castle', at); G.cam.shake(0.3); }, { dist: 45 }],
  ['parking', 'پارکینگ چندطبقه', '🅿️', 'build', '۵ طبقه پر از ماشین.', (at) => { place('parking', at); }, { dist: 32 }],
  ['factory', 'کارخانه پول کوچک', '🏭', 'build', 'درآمد کارخانه‌ها رو زیاد می‌کنه.', (at) => { place('factory', at); S().biz.miniFactories = (S().biz.miniFactories || 0) + 1; }, { dist: 25 }],
  ['stadium', 'استادیوم', '🏟️', 'build', 'برای جشن‌ها و مسابقه‌ها.', (at) => { place('stadium', at); }, { dist: 60 }],
  ['pyramid', 'هرم طلایی', '🔺', 'build', 'هرمی از طلای خالص.', (at) => { place('pyramid', at); }, { dist: 55 }],
  ['statue', 'مجسمه طلایی قابلمه', '🗽', 'build', 'برای اینکه همه یادشون بمونه کی جادوگر اصلیه.', (at) => { place('statue', at); }, { dist: 10 }],
  ['fountain', 'فواره رنگین‌کمانی', '⛲', 'build', 'آب رنگی بالا می‌پاشه.', (at) => { place('fountain', at); }, { dist: 10 }],
  ['bridge', 'پل رنگین‌کمانی', '🌈', 'build', 'پلی از رنگین‌کمان که می‌شه روش رفت.', (at) => { place('bridge', at); }, { dist: 20 }],
  ['newCity', 'ساخت شهر جدید', '🌆', 'build', 'یک شهر کامل با سبک تصادفی جلوی تو ساخته می‌شه.', (at, o) => { place('city', at, { seed: Math.floor(rand(1, 1e6)), size: o.size || 5, style: o.style || pick(['modern', 'gold', 'robot', 'candy', 'car']) }); G.cam.shake(0.5); S().stats.cities = (S().stats.cities || 0) + 1; Events.emit('newCity'); }, { dist: 110, r: 100 }],
  ['iceShop', 'بستنی‌فروشی', '🍨', 'build', 'مغازه بستنی سنتی.', (at) => { place('iceShop', at); }, { dist: 9 }],
  ['moneyTower', 'برج اسکناس', '💵', 'build', 'برجی از پول واقعی (بازی!).', (at) => { place('moneyTower', at); G.econ.add(G.econ.scaled(10)); }, { dist: 8 }],
  ['forest', 'جنگل فوری', '🌳', 'build', '۱۴ درخت در یک لحظه.', (at) => { place('trees', at); }, { dist: 30 }],
  ['carTower', 'برج ماشینی', '🚘', 'build', 'برجی که از ۶۰ ماشین ساخته شده.', (at) => { place('carTower', at); Events.emit('carBuilding'); }, { dist: 20 }],
  ['portal', 'دروازه بین دنیاها', '🌀', 'build', 'دروازه‌ای که به همه دنیاها راه داره.', (at) => { place('portal', at); }, { dist: 6 }],
  ['undo', 'جمع‌کردن آخرین سازه', '↩️', 'build', 'آخرین چیزی که ساختی ناپدید می‌شه.', () => { if (!G.spawned.removeLast()) { toast('چیزی برای جمع‌کردن نیست'); return false; } }, { dist: 3 }],
  // ===== transform
  ['goldBuildings', 'طلایی‌کردن همه ساختمان‌ها', '✨', 'transform', 'تمام ساختمان‌های دنیا طلا می‌شن!', () => { W().goldAll = true; G.dim.refreshBuildings?.(); Events.emit('goldAll'); }, { dist: 3, r: 200 }],
  ['goldNear', 'طلایی‌کردن ساختمان‌های اطراف', '🌟', 'transform', 'ساختمان‌های نزدیک طلایی می‌شن.', () => { const n = goldNear(220 * Math.max(1, P().scale / 5)); if (!n) { toast('ساختمانی نزدیک نیست!'); return false; } toast(faInt(n) + ' ساختمان طلایی شد!'); Events.emit('goldNear', n); }, { dist: 3, r: 200 }],
  ['ungold', 'برگرداندن ساختمان‌ها به حالت عادی', '🏚️', 'transform', 'طلاها برمی‌گردن به بتن.', () => { W().goldAll = false; W().gold = {}; W().goldRegions = []; G.dim.refreshBuildings?.(); }, { dist: 3 }],
  ['repair', 'تعمیر همه ساختمان‌ها', '🔧', 'transform', 'ترک‌ها و خرابی‌های کارتونی درست می‌شن.', () => { const n = Object.keys(W().damaged).length; W().damaged = {}; G.dim.refreshBuildings?.(); toast(n ? faInt(n) + ' ساختمان تعمیر شد 🔧' : 'همه‌چیز سالمه!'); Events.emit('repair', n); }, { dist: 3, r: 200 }],
  ['candyCity', 'شهر آب‌نباتی', '🍭', 'transform', 'ساختمان‌ها صورتی و آب‌نباتی می‌شن.', () => { W().cityStyle = 1; G.dim.U && (G.dim.U.uStyle.value = 1); }, { dist: 3, r: 200 }],
  ['crystalCity', 'شهر کریستالی', '💎', 'transform', 'همه ساختمان‌ها کریستال درخشان.', () => { W().cityStyle = 2; G.dim.U && (G.dim.U.uStyle.value = 2); }, { dist: 3, r: 200 }],
  ['rainbowCity', 'شهر رنگین‌کمانی', '🏳️‍🌈', 'transform', 'ساختمان‌ها رنگ‌به‌رنگ می‌شن.', () => { W().cityStyle = 3; G.dim.U && (G.dim.U.uStyle.value = 3); }, { dist: 3, r: 200 }],
  ['normalCity', 'شهر معمولی', '🏙️', 'transform', 'سبک ساختمان‌ها برمی‌گرده.', () => { W().cityStyle = 0; G.dim.U && (G.dim.U.uStyle.value = 0); }, { dist: 3 }],
  ['candyLand', 'زمین صورتی', '🌸', 'transform', 'زمین و تپه‌ها صورتی می‌شن (روشن/خاموش).', () => { W().candyLand = !W().candyLand; G.dim.rebuildChunks?.(); }, { dist: 3 }],
  ['pixelWorld', 'پیکسلی‌کردن محیط', '👾', 'transform', 'کل دنیا پیکسلی دیده می‌شه (روشن/خاموش).', () => { W().pixelView = !W().pixelView; Engine.setPixelMode(W().pixelView); Events.emit('pixelWorld', W().pixelView); }, { dist: 3 }],
  ['cubify', 'مکعبی‌کردن مردم', '🧊', 'transform', 'مردم اطراف ۴ ثانیه مکعب می‌شن و بعد برمی‌گردن.', () => { const L = npcsNear(40); if (!L.length) return false; const back = L.map(n => ({ x: n.x, y: n.y, z: n.z, a: n.arche })); L.forEach(n => G.crowd.poof(n)); G.magic.later(4, () => back.forEach(b => { const n = G.crowd.npcs.find(n => !n.active && n.i < G.crowd.cap); if (n) { G.crowd.spawnOne(n, P().pos, { at: b, arche: b.a }); n.state = 'surprised'; n.t = 2; G.particles.cubesBurst(new THREE.Vector3(b.x, b.y + 1, b.z), 8, { colors: [0xffffff, 0x80d8ff] }); } })); }, { dist: 3, r: 40 }],
  ['carsToHouses', 'تبدیل ماشین‌ها به خانه', '🚗➡️🏠', 'transform', 'ماشین‌های اطراف تبدیل به خانه‌ماشینی می‌شن.', () => { const L = G.vehicles.cars.filter(c => c !== P().car && !c.statue && c.pos.distanceTo(P().pos) < 80); if (!L.length) { toast('اول چند ماشین احضار کن!'); return false; } L.forEach(c => { const at = c.pos.clone(); at.y = G.dim.heightAt(at.x, at.z); G.vehicles.remove(c); place('carHouse', at, { mi: c.mi, color: c.color }); }); Events.emit('carHouse'); }, { dist: 3 }],
  ['peopleToPixel', 'پیکسلی‌کردن مردم', '🟩', 'transform', 'مردم اطراف به آدم‌های بلوکی تبدیل می‌شن.', () => { npcsNear(50).forEach(n => { n.blocky = true; n.colors.shirt = pick([0x4caf50, 0x2196f3, 0xffeb3b, 0xe91e63]); G.crowd.paint(n); G.particles.cubesBurst(new THREE.Vector3(n.x, n.y + 1, n.z), 6, { colors: [0x4caf50, 0x2196f3] }); }); }, { dist: 3, r: 50 }],
  // ===== self
  ['grow', 'بزرگ‌شدن ×۱۰', '⬆️', 'self', 'قابلمه ده برابر بزرگ‌تر می‌شه.', () => { P().setScale(P().targetScale * 10); }, { dist: 0 }],
  ['shrink', 'کوچک‌شدن ×۱۰', '⬇️', 'self', 'قابلمه ده برابر کوچیک‌تر می‌شه.', () => { P().setScale(P().targetScale / 10); }, { dist: 0 }],
  ['mega', 'هزار برابر غول', '🦖', 'self', 'قابلمه ۳۰ هزار برابر بزرگ می‌شه (هزار برابر یک غول!).', () => { P().setScale(30000); Events.emit('mega'); }, { dist: 0 }],
  ['normalSize', 'اندازه عادی', '🔄', 'self', 'برگشت به اندازه معمولی.', () => { P().setScale(1); }, { dist: 0 }],
  ['speed', 'سرعت جادویی', '⚡', 'self', 'سرعت دویدن سه برابر (روشن/خاموش).', () => { W().speedBoost = W().speedBoost > 1 ? 1 : 3; toast(W().speedBoost > 1 ? 'سرعت جادویی روشن ⚡' : 'سرعت عادی'); }, { dist: 0 }],
  ['superJump', 'پرش فضایی', '🦘', 'self', 'پرش ۶ برابر (روشن/خاموش).', () => { W().jumpMul = W().jumpMul > 1 ? 1 : 6; toast(W().jumpMul > 1 ? 'پرش فضایی روشن 🦘' : 'پرش عادی'); }, { dist: 0 }],
  ['invisible', 'نامرئی‌شدن', '👻', 'self', 'مردم تو رو نمی‌بینن (روشن/خاموش).', () => { P().setInvisible(!P().invisible); }, { dist: 0, quiet: true }],
  ['blink', 'تله‌پورت به جلو', '💫', 'self', 'قابلمه ۶۰ متر جلوتر ظاهر می‌شه.', () => { const p = P().pos.clone().add(P().forward().multiplyScalar(60 * Math.max(1, P().scale))); p.y = Math.max(p.y, G.dim.heightAt(p.x, p.z) + 0.2); G.magic.fx(P().pos.clone(), 0xb388ff); P().teleport(p); Audio.sfx('teleport'); Events.emit('teleport'); }, { dist: 0 }],
  ['home', 'تله‌پورت به خانه', '🏠', 'self', 'برگشت فوری به خانه قابلمه.', () => { G.world.travel('earth', 'home'); }, { dist: 0 }],
  ['clones', 'ارتش قابلمه‌های کپی', '🍲🍲', 'self', '۸ قابلمه کپی دور تو می‌رقصن (۲۰ ثانیه).', () => { G.magic.clones(8, 20); }, { dist: 0, r: 20 }],
  ['outfit', 'لباس تصادفی', '👗', 'self', 'ظاهر و لباس قابلمه عوض می‌شه.', () => { G.ui.randomOutfit(); }, { dist: 0 }],
  ['wardrobe', 'کمد لباس جادویی', '👔', 'self', 'انتخاب دقیق لباس، کلاه، رنگ و سبک.', () => { G.ui.wardrobe(); }, { dist: 0, quiet: true }],
  ['form', 'تبدیل انسان ↔ قابلمه', '🧍', 'self', 'عوض‌کردن شکل قابلمه.', () => { P().setForm(P().form === 'pot' ? 'human' : 'pot'); }, { dist: 0, quiet: true, always: true }],
  ['pixelSelf', 'قابلمه پیکسلی', '⬛', 'self', 'تبدیل به شخصیت پیکسلی و برگشت.', () => { P().setPixel(!P().pixel); }, { dist: 0, quiet: true }],
  ['aura', 'هاله رنگین‌کمانی', '🌈', 'self', 'دنباله‌ای از نور پشت قابلمه (روشن/خاموش).', () => { S().player.aura = !S().player.aura; }, { dist: 0 }],
  ['fly', 'پرواز', '🕊️', 'self', 'روشن/خاموش کردن پرواز.', () => { P().toggleFly(); }, { dist: 0, quiet: true }],
  ['heal', 'انرژی کامل', '💖', 'self', 'قابلمه پر از انرژی می‌شه.', () => { P().hp = 10; }, { dist: 0 }],
  // ===== people
  ['danceAll', 'همه برقصن!', '💃', 'people', 'مردم اطراف شروع به رقص می‌کنن.', () => { G.crowd.npcs.forEach(n => { if (n.active && n.state !== 'swim') { n.state = 'dance'; n.dance = Math.floor(rand(0, 4)); n.t = 20; } }); Events.emit('danceAll'); }, { dist: 3, r: 80 }],
  ['giveMagic', 'انتقال جادو به مردم', '🧙', 'people', 'مردم اطراف هم جادوگر می‌شن!', () => { const L = npcsNear(40); if (!L.length) { toast('کسی نزدیک نیست!'); return false; } L.forEach(n => { n.magic = true; n.colors.hat = 0x6a1b9a; G.crowd.paint(n); n.state = 'wizard'; n.t = 2; }); S().stats.wizards = (B(S().stats.wizards || 0) + B(L.length)).toString(); Events.emit('giveMagic', L.length); toast(faInt(L.length) + ' نفر جادوگر شدن 🧙'); }, { dist: 3, r: 40 }],
  ['wizardWorld', 'جادوگرکردن کل دنیا', '🌍🧙', 'people', 'همه ۸ میلیارد نفر جادوگر می‌شن! (آمار واقعی ثبت می‌شه)', () => { S().stats.wizards = S().stats.population; W().wizardHouses = true; G.crowd.npcs.forEach(n => { if (n.active) { n.magic = true; n.colors.hat = 0x6a1b9a; G.crowd.paint(n); } }); Events.emit('giveMagic', Number(B(S().stats.population) > 1000000000n ? 1e9 : B(S().stats.population))); Events.emit('wizardWorld'); }, { dist: 3, r: 300 }],
  ['takeMagic', 'پس‌گرفتن جادو از مردم', '🎩', 'people', 'جادوی مردم برمی‌گرده پیش قابلمه (با رضایت!).', () => { S().stats.wizards = '0'; W().wizardHouses = false; G.crowd.npcs.forEach(n => { if (n.magic) { n.magic = false; n.colors.hat = -1; G.crowd.paint(n); } }); }, { dist: 3 }],
  ['growPeople', 'بزرگ‌کردن مردم', '🔼', 'people', 'مردم اطراف سه برابر بزرگ می‌شن.', () => { npcsNear(40).forEach(n => n.scale = Math.min(12, n.scale * 3)); W().peopleScale = 3; }, { dist: 3, r: 40 }],
  ['shrinkPeople', 'کوچک‌کردن مردم', '🔽', 'people', 'مردم اطراف کوچولو می‌شن.', () => { npcsNear(40).forEach(n => n.scale = Math.max(0.1, n.scale * 0.33)); }, { dist: 3, r: 40 }],
  ['normalPeople', 'اندازه عادی مردم', '↕️', 'people', 'همه به اندازه عادی برمی‌گردن.', () => { G.crowd.npcs.forEach(n => n.scale = 1); W().peopleScale = 1; }, { dist: 3 }],
  ['freeze', 'فریز‌کردن همه', '🧊', 'people', 'همه سر جاشون خشک می‌شن (روشن/خاموش).', () => { W().freeze = !W().freeze; toast(W().freeze ? 'همه فریز شدن! 🧊' : 'همه دوباره حرکت می‌کنن'); }, { dist: 3, r: 100 }],
  ['sendAway', 'فرستادن مزاحم‌ها به دنیای کارتونی', '🚀', 'people', 'شخصیت‌های مزاحم به دنیای کارتونی ترسناک یا بی‌منطق فرستاده می‌شن.', () => { const L = G.crowd.npcs.filter(n => n.active && (n.annoying || Math.hypot(n.x - P().pos.x, n.z - P().pos.z) < 12)); if (!L.length) { toast('مزاحمی نیست! 😇'); return false; } L.forEach(n => { G.particles.emit(new THREE.Vector3(n.x, n.y + 1, n.z), 20, { colors: [0x7c4dff, 0x18ffff], speed: 4 }); n.active = false; }); S().stats.sentAway = (S().stats.sentAway || 0) + L.length; toast(faInt(L.length) + ' مزاحم به دنیای ' + pick(['کارتونی ترسناک 👻', 'بی‌منطق 🌀']) + ' فرستاده شد!'); Events.emit('sendAway', L.length); }, { dist: 3, r: 30 }],
  ['gather', 'جمع‌کردن همه برای جشن', '🎉', 'people', 'همه دور قابلمه جمع می‌شن و جشن می‌گیرن.', () => { const L = G.crowd.npcs.filter(n => n.active); L.forEach((n, i) => { const a = i / L.length * TAU, r = 6 + (i % 4) * 2.5; n.x = P().pos.x + Math.cos(a) * r * P().scale; n.z = P().pos.z + Math.sin(a) * r * P().scale; n.y = G.dim.heightAt(n.x, n.z); n.zone = null; n.state = 'dance'; n.t = 25; }); Events.emit('gather'); }, { dist: 3, r: 40 }],
  ['cheerAll', 'خوشحال‌کردن همه', '😄', 'people', 'همه تشویق می‌کنن و هدیه می‌دن.', () => { G.crowd.npcs.forEach(n => { if (n.active) { n.state = 'cheer'; n.t = 4; } }); G.econ.add(G.econ.scaled(2)); }, { dist: 3, r: 80 }],
  ['feedAll', 'غذادادن به همه', '🍛', 'people', 'برای همه چلوکباب ظاهر می‌شه.', () => { npcsNear(80).forEach(n => { G.particles.cubesBurst(new THREE.Vector3(n.x, n.y + 1.2, n.z), 3, { colors: [0xffcc80, 0x8d6e63], size: [0.2, 0.1, 0.2] }); n.state = 'cheer'; n.t = 2; }); Events.emit('feedAll'); }, { dist: 3, r: 80 }],
  ['mindAll', 'خواندن ذهن همه', '🧠', 'people', 'فکرهای مردم اطراف روی سرشون ظاهر می‌شه.', () => { const L = npcsNear(35).slice(0, 7); if (!L.length && !G.chars.nearest(P().pos, 30)) return false; L.forEach(n => G.crowd.say(n, G.crowd.thought(n), 6)); const c = G.chars.nearest(P().pos, 30); if (c) G.chars.mind(c); Events.emit('mindRead', 'all'); }, { dist: 3, r: 35 }],
  ['makeRich', 'پولدارکردن مردم', '🤑', 'people', 'به همه مردم دنیا یک میلیارد سکه می‌رسه.', () => { npcsNear(80).forEach(n => { n.state = 'cheer'; n.t = 3; G.particles.cubesBurst(new THREE.Vector3(n.x, n.y + 2, n.z), 4, { colors: [0x43a047], size: [0.5, 0.02, 0.25], flutter: true }); }); Events.emit('makeRich'); }, { dist: 3, r: 80 }],
  ['calm', 'دوست‌کردن هیولاها', '🤗', 'people', 'روح‌ها، زامبی‌ها و غول‌ها مهربون می‌شن.', () => { W().monstersFriendly = !W().monstersFriendly; toast(W().monstersFriendly ? 'همه هیولاها دوستت شدن 🤗' : 'هیولاها دوباره شیطون شدن 😈'); G.voxel?.calmMobs?.(W().monstersFriendly); }, { dist: 3, r: 80 }],
  // ===== weather
  ['clear', 'هوای آفتابی', '☀️', 'weather', 'آسمان صاف.', () => setWeather('clear'), { dist: 0, r: 0 }],
  ['rain', 'باران', '🌧️', 'weather', 'باران آرام.', () => setWeather('rain'), { dist: 0, r: 0 }],
  ['snow', 'برف', '❄️', 'weather', 'برف زمستانی.', () => setWeather('snow'), { dist: 0, r: 0 }],
  ['storm', 'طوفان و رعدوبرق', '⛈️', 'weather', 'رعد و برق کارتونی.', () => setWeather('storm'), { dist: 0, r: 0 }],
  ['fog', 'مه', '🌫️', 'weather', 'مه غلیظ.', () => setWeather('fog'), { dist: 0, r: 0 }],
  ['cloudy', 'ابری', '☁️', 'weather', 'ابرهای پف‌کرده.', () => setWeather('cloudy'), { dist: 0, r: 0 }],
  ['lightning', 'صاعقه نمایشی', '🌩️', 'weather', 'صاعقه درست جلوی تو (بی‌خطر).', (at) => { G.sky.strike(at); G.cam.shake(0.5); }, { dist: 30, r: 30 }],
  ['rainbow', 'رنگین‌کمان', '🌈', 'weather', 'رنگین‌کمان غول‌آسا.', (at) => { place('rainbow', at, {}, { temp: true }); setTimeout(() => {}, 0); }, { dist: 160, r: 0 }],
  ['sandwichRain', 'باران ساندویچ', '🥪', 'weather', 'از آسمون ساندویچ می‌باره!', () => setWeather('sandwich'), { dist: 0, r: 60 }],
  ['moneyWeather', 'هوای پولی', '💵', 'weather', 'آسمون پول می‌باره (هر چند ثانیه سکه!).', () => setWeather('money'), { dist: 0, r: 60 }],
  ['starfall', 'باران ستاره', '🌠', 'weather', 'ستاره‌های دنباله‌دار در آسمان.', (at) => { for (let i = 0; i < 30; i++) G.magic.later(i * 0.12, () => { const p = P().pos.clone().add(new THREE.Vector3(rand(-150, 150), rand(120, 200), rand(-150, 150))); G.particles.emit(p, 25, { colors: [0xffffff, 0xfff59d, 0x80d8ff], vel: new THREE.Vector3(rand(-30, 30), -40, rand(-30, 30)), spread: 1, speed: 2, life: 1.6, size: 3, gravity: 0 }); }); }, { dist: 0, r: 0 }],
  // ===== time
  ['morning', 'صبح', '🌅', 'time', 'ساعت ۷ صبح.', () => { W().time = 7; }, { dist: 0, r: 0 }],
  ['noon', 'ظهر', '🌞', 'time', 'ساعت ۱۲ ظهر.', () => { W().time = 12; }, { dist: 0, r: 0 }],
  ['sunset', 'غروب', '🌇', 'time', 'غروب نارنجی.', () => { W().time = 18.3; }, { dist: 0, r: 0 }],
  ['night', 'شب', '🌙', 'time', 'شب پرستاره.', () => { W().time = 22; }, { dist: 0, r: 0 }],
  ['fastTime', 'زمان سریع', '⏩', 'time', 'روز و شب ۲۰ برابر سریع‌تر (روشن/خاموش).', () => { S().sim.time = S().sim.time > 1 ? 1 : 20; toast('سرعت زمان: ×' + fa(S().sim.time)); }, { dist: 0, r: 0 }],
  ['slowTime', 'حرکت آهسته', '🐢', 'time', 'همه‌چیز آهسته (روشن/خاموش).', () => { W().slowmo = !W().slowmo; toast(W().slowmo ? 'حرکت آهسته 🐢' : 'سرعت عادی'); }, { dist: 0, r: 0 }],
  ['stopClock', 'توقف ساعت دنیا', '⏸️', 'time', 'روز ثابت می‌مونه (روشن/خاموش).', () => { W().clockStop = !W().clockStop; toast(W().clockStop ? 'ساعت دنیا متوقف شد ⏸️' : 'زمان دوباره حرکت می‌کنه'); }, { dist: 0, r: 0 }],
  ['skipDay', 'پرش به فردا', '📅', 'time', 'یک روز کامل جلو می‌ری.', () => { W().day++; W().time = 8; Events.emit('newDay', W().day); }, { dist: 0, r: 0 }],
  ['skipWeek', 'پرش یک هفته', '🗓️', 'time', 'هفت روز جلو (برای جشن‌های طولانی).', () => { W().day += 7; Events.emit('newDay', W().day); }, { dist: 0, r: 0 }],
  // ===== world
  ['lowGravity', 'جاذبه کم', '🪐', 'world', 'مثل ماه بپر!', () => { W().gravityMul = 0.25; }, { dist: 0 }],
  ['highGravity', 'جاذبه زیاد', '🏋️', 'world', 'همه‌چیز سنگین می‌شه.', () => { W().gravityMul = 2.5; }, { dist: 0 }],
  ['normalGravity', 'جاذبه عادی', '🌎', 'world', 'جاذبه معمولی.', () => { W().gravityMul = 1; }, { dist: 0 }],
  ['floatUp', 'جاذبه برعکس', '🎈', 'world', 'برای ۴ ثانیه همه‌چیز رو به بالا می‌ره.', () => { W().gravityMul = -0.4; P().vel.y = 8 * P().scale; G.magic.later(4, () => { W().gravityMul = 1; }); }, { dist: 0 }],
  ['cleanCity', 'تمیزکردن شهر', '🧹', 'world', 'آشغال‌های شهر ناپدید می‌شن.', () => { W().cleanCity = true; Events.emit('cleanCity'); }, { dist: 0, r: 200 }],
  ['cleanSea', 'تمیزکردن دریا', '🌊', 'world', 'دریا شفاف و تمیز می‌شه.', () => { W().cleanSea = true; Events.emit('cleanSea'); }, { dist: 0, r: 200 }],
  ['worldParty', 'جشن جهانی (۵ هفته)', '🥳', 'world', 'یک جشن ۳۵ روزه در کل دنیا شروع می‌شه.', () => { G.econ.startParty(35); }, { dist: 0, r: 200 }],
  ['quake', 'زلزله کارتونی', '🫨', 'world', 'زمین می‌لرزه و ساختمان‌ها ترک کارتونی برمی‌دارن (قابل تعمیر).', (at) => { G.cam.shake(1.2); damageNear(at, 220); G.crowd.npcs.forEach(n => { if (n.active) { n.state = 'surprised'; n.t = 3; } }); Audio.sfx('thunder'); Events.emit('quake'); }, { dist: 0, r: 200 }],
  ['meteor', 'شهاب آب‌نباتی', '☄️', 'world', 'شهاب‌سنگ‌های آب‌نباتی می‌افتن (بی‌خطر).', (at) => { for (let i = 0; i < 8; i++) G.magic.later(i * 0.35, () => { const p = at.clone().add(new THREE.Vector3(rand(-60, 60), 0, rand(-60, 60))); G.magic.meteor(p); }); }, { dist: 60, r: 100 }],
  ['shield', 'سپر ساختمان‌ها', '🛡️', 'world', 'یک گنبد محافظ؛ ساختمان‌ها دیگه آسیب نمی‌بینن.', (at) => { place('shield', P().pos.clone().setY(G.dim.heightAt(P().pos.x, P().pos.z)), { r: 60 * Math.max(1, P().scale) }); W().shieldAll = true; Audio.sfx('shield'); Events.emit('shield'); }, { dist: 0, r: 60 }],
  ['worlds', 'سفر به دنیاهای دیگر', '🪐', 'world', 'منوی همه دنیاها: مریخ، فضا، پیکسلی، آسمان ۹۰۰۰...', () => { G.ui.worldsMenu(); }, { dist: 0, quiet: true, always: true }],
  ['createWorld', 'ساخت دنیای جدید', '🌏', 'world', 'یک دنیای کاملاً تازه با قوانین خودت بساز.', () => { G.ui.createWorldMenu(); }, { dist: 0, quiet: true }],
  ['skyText', 'نوشتن روی آسمان', '✍️', 'world', 'یک جمله غول‌آسا در آسمان.', (at) => { G.ui.prompt('چی روی آسمون بنویسم؟', 'قابلمه اینجا بود ✨', v => { place('skyText', P().pos.clone().add(P().forward().multiplyScalar(250)), { text: String(v).slice(0, 40) }); }); }, { dist: 0, r: 0 }],
  ['randomTeleport', 'تله‌پورت تصادفی', '🎲', 'world', 'به یک منطقه تصادفی دنیا برو.', () => { const ids = Object.keys(G.pois).filter(k => G.pois[k].dim === 'earth'); G.world.travel('earth', pick(ids)); }, { dist: 0 }],
  ['sky9000', 'رفتن به آسمان ۹۰۰۰', '☁️', 'world', 'مستقیم به بالاترین لایه آسمان!', () => { G.world.switchDim('sky', { layer: 9000 }); }, { dist: 0 }],
  ['dayParty', 'تبدیل شب به مهمانی', '🪩', 'world', 'شهر پر از نور رقص و موسیقی می‌شه.', () => { W().partyMode = !W().partyMode; if (W().partyMode) Audio.setMusic('electro'); toast(W().partyMode ? 'کل شهر مهمونی شد! 🪩' : 'مهمونی تموم شد'); }, { dist: 0, r: 100 }],
  // ===== money
  ['printMoney', 'چاپ پول جادویی', '🖨️', 'money', 'پول زیادی ظاهر می‌شه.', () => { G.econ.add(G.econ.scaled(100)); }, { dist: 3 }],
  ['doubleMoney', 'دوبرابرکردن پول', '✖️', 'money', 'همه پولت دو برابر می‌شه.', () => { G.econ.add(G.econ.money); }, { dist: 3, cd: 5 }],
  ['x1000', 'هزار برابر پول', '💎', 'money', 'پولت ۱۰۰۰ برابر می‌شه! (هر ۳۰ ثانیه)', () => { G.econ.add(G.econ.money * 999n + 1000n); }, { dist: 3, cd: 30 }],
  ['lottery', 'بلیت بخت‌آزمایی جادویی', '🎰', 'money', 'همیشه برنده‌ای! فقط مقدارش معلوم نیست.', () => { const e = Math.floor(rand(6, 30)); const w = P10(e) * BigInt(Math.floor(rand(1, 9))); G.econ.add(w); toast('🎰 بردی: ' + fmt(w) + ' سکه!'); }, { dist: 3 }],
  ['infinite', 'حالت پول نامحدود', '♾️', 'money', 'پول بی‌نهایت (روشن/خاموش).', () => { G.econ.setInfinite(!S().econ.infinite); }, { dist: 3 }],
  ['investAll', 'ارتقای همه کسب‌وکارها', '📈', 'money', 'رستوران، هتل و کارخانه یک سطح بالاتر (رایگان!).', () => { const b = S().biz; b.restaurant = (b.restaurant || 1) + 1; b.hotel = (b.hotel || 1) + 1; b.factory = (b.factory || 1) + 1; toast('همه کسب‌وکارها ارتقا پیدا کردن 📈'); Events.emit('upgrade'); }, { dist: 3, cd: 10 }],
  // ===== food
  ['kebab', 'چلوکباب کوبیده', '🍢', 'food', 'چلوکباب با گوجه کبابی.', () => food('چلوکباب 🍢', [0xffcc80, 0x8d6e63, 0xff7043]), { dist: 2 }],
  ['ghormeh', 'قورمه‌سبزی', '🥘', 'food', 'خوش‌عطرترین غذای دنیا.', () => food('قورمه‌سبزی 🥘', [0x33691e, 0x5d4037, 0xffffff]), { dist: 2 }],
  ['tahdig', 'ته‌دیگ طلایی', '🍚', 'food', 'ته‌دیگ برشته که همه سرش دعوا می‌کنن.', () => food('ته‌دیگ 🍚', [0xffb300, 0xffe082]), { dist: 2 }],
  ['iceCream', 'بستنی سنتی', '🍨', 'food', 'بستنی زعفرونی با پسته.', () => food('بستنی سنتی 🍨', [0xfff59d, 0xffe082, 0x9ccc65]), { dist: 2 }],
  ['faloodeh', 'فالوده شیرازی', '🍧', 'food', 'خنک و ترش و شیرین.', () => food('فالوده 🍧', [0xffffff, 0xe1f5fe, 0xff5252]), { dist: 2 }],
  ['ash', 'آش رشته', '🍲', 'food', 'آش داغ با کشک و نعناع.', () => food('آش رشته 🍲', [0x8d6e63, 0xfff9c4, 0x2e7d32]), { dist: 2 }],
  ['goldFood', 'غذای طلاکوب', '🍽️', 'food', 'استیک با روکش طلای ۲۴ عیار (خیالی!).', () => food('غذای طلاکوب ✨', [0xffd54f, 0xffc107, 0xfff8e1]), { dist: 2 }],
  ['feast', 'ضیافت جهانی', '🎊', 'food', 'برای کل دنیا سفره پهن می‌شه.', (at) => { for (let i = 0; i < 12; i++) G.particles.cubesBurst(at.clone().add(new THREE.Vector3(rand(-20, 20), 2, rand(-20, 20))), 6, { colors: [0xffcc80, 0x8d6e63, 0xffeb3b, 0x43a047], size: [0.3, 0.15, 0.3] }); Events.emit('feast'); }, { dist: 10, r: 80 }],
  // ===== show
  ['fireworks', 'آتش‌بازی', '🎆', 'show', 'آتش‌بازی رنگارنگ در آسمان.', (at) => { G.magic.fireworks(at, 12); Events.emit('fireworks'); }, { dist: 10, r: 120 }],
  ['confetti', 'کاغذ رنگی', '🎊', 'show', 'باران کاغذ رنگی.', (at) => { G.particles.cubesBurst(at.clone().setY(at.y + 15 * Math.max(1, P().scale)), 200, { colors: [0xff1744, 0x2979ff, 0x00e676, 0xffea00, 0xff4081, 0xffffff], size: [0.3, 0.02, 0.2], flutter: true, speed: 8, scale: Math.max(1, P().scale), life: 5, gravity: 2 }); Audio.sfx('cheer'); }, { dist: 4, r: 50 }],
  ['lightShow', 'نمایش نور', '🔦', 'show', 'نورهای رنگی در آسمان می‌رقصن.', () => { G.magic.lightShow(15); }, { dist: 0, r: 100 }],
  ['laser', 'لیزر نمایشی', '🟥', 'show', 'پرتوهای لیزری رقصان.', () => { G.magic.lasers(12); }, { dist: 0, r: 100 }],
  ['hologram', 'هولوگرام غول قابلمه', '🔮', 'show', 'تصویر غول‌آسای قابلمه در آسمان (۳۰ ثانیه).', () => { G.magic.hologram(30); }, { dist: 0, r: 200 }],
  ['dj', 'عوض‌کردن آهنگ', '🎵', 'show', 'یک سبک موسیقی تصادفی (الکترونیک، فونک، ایرانی...).', () => { const st = pick(Object.keys(MUSIC_STYLES).filter(s => s !== Audio.style)); Audio.setMusic(st); S().settings.musicOverride = st; toast('🎵 سبک موسیقی: ' + MUSIC_STYLES[st]); }, { dist: 0, r: 30 }],
  ['samurai', 'نمایش سامورایی', '🥷', 'show', 'سری کامل حرکات نمایشی سامورایی.', () => { if (P().form === 'pot') P().setForm('human', true); for (let i = 0; i < 4; i++) G.magic.later(i * 1.2, () => P().acro()); }, { dist: 0, r: 20 }],
  ['danceFloor', 'سکوی رقص نورانی', '🕺', 'show', 'زیر پای همه سکوی رقص ظاهر می‌شه.', (at) => { G.magic.danceFloor(at, 25); }, { dist: 0, r: 40 }],
  ['bubbles', 'حباب‌های جادویی', '🫧', 'show', 'هزاران حباب رنگی.', (at) => { G.particles.emit(at.clone().setY(at.y + 2), 300, { colors: [0x80d8ff, 0xff80ab, 0xccff90], speed: 4, gravity: -1, life: 5, size: 1.2, drag: 0.97 }); }, { dist: 3, r: 30 }],
  // ===== puzzle
  ['autoSolve', 'حل خودکار معما', '🧠', 'puzzle', 'هر معمای باز با جادو حل می‌شه.', () => { if (!G.mini.autoSolve()) { toast('الان معمایی باز نیست! (به مرکز معماها برو یا یک معمای غول‌آسا بساز)'); return false; } }, { dist: 0, always: true }],
  ['find6', 'پیداکردن ۶ بین ۹ها', '6️⃣', 'puzzle', 'مسابقه پیداکردن تنها ۶ بین میلیون‌ها ۹.', () => { G.mini.find6(); }, { dist: 0, quiet: true }],
  ['giantPuzzle', 'ساخت معمای غول‌آسا', '🧩', 'puzzle', 'یک مکعب معمای عظیم در دنیا.', (at) => { place('puzzleCube', at, { size: 3 + Math.floor(rand(0, 3)), title: pick(['مکعب جادویی', 'پازل ۱ میلیارد تکه', 'معمای نورا']) }); }, { dist: 20 }],
  ['preAnswer', 'جواب قبل از سؤال', '⏪', 'puzzle', 'جواب امتحان رو قبل از اینکه سؤال بیاد بنویس!', () => { G.mini.exam(true); }, { dist: 0, quiet: true }],
  ['bigPage', 'صفحه بزرگ‌تر از دنیا', '📄', 'puzzle', 'یک برگه امتحان که از کل دنیا بزرگ‌تره!', (at) => { if (!earth()) { toast('این برگه فقط روی زمین جا می‌شه!'); return false; } if ((S().spawned || []).some(s => s.t === 'page')) { toast('برگه غول‌آسا قبلاً ظاهر شده! بالای سرت رو ببین'); return false; } place('page', new THREE.Vector3(0, 0, 0), {}, {}); Events.emit('bigPage'); G.cam.shake(0.6); }, { dist: 0, r: 500 }],
  ['exam', 'امتحان میلیارد صفحه‌ای', '📚', 'puzzle', 'شروع امتحان غول‌آسا.', () => { G.mini.examMenu(); }, { dist: 0, quiet: true }],
  ['riddle', 'معمای بی‌منطق', '❓', 'puzzle', 'یک معمای کاملاً بی‌منطق از نورا.', () => { G.mini.riddle(true); }, { dist: 0, quiet: true }],
  ['mind', 'خواندن ذهن', '🔮', 'puzzle', 'ذهن نزدیک‌ترین شخصیت رو بخون.', () => { const c = G.chars.nearest(P().pos, 30 * Math.max(1, P().scale)); if (c) { G.chars.mind(c); return; } const n = G.crowd.nearest(P().pos, 30); if (!n) { toast('کسی نزدیک نیست تا ذهنش رو بخونی'); return false; } G.crowd.say(n, G.crowd.thought(n), 6); Events.emit('mindRead', 'npc'); }, { dist: 0, quiet: true }],
];
// extra unique spells to diversify (all functional)
SP.push(
  ['magicOff', 'خاموش‌کردن جادو', '⭕', 'self', 'جادوی قابلمه به انتخاب خودت خاموش می‌شه (با J یا دکمه دوباره روشن می‌شه).', () => { G.magic.setEnabled(false); }, { dist: 0, quiet: true, always: true }],
  ['potRain', 'باران قابلمه', '🍲', 'summon', 'قابلمه‌های کوچولو از آسمون می‌بارن!', (at) => { G.particles.cubesBurst(at.clone().setY(at.y + 25), 90, { colors: [0xc7ccd4, 0xb0bec5, 0xffc23a], size: [0.5, 0.35, 0.5], speed: 6, life: 5 }); }, { dist: 6, r: 40 }],
  ['flowers', 'گل‌باران', '🌸', 'world', 'زمین اطراف پر از گل می‌شه.', (at) => { G.magic.flowers(at, 30); }, { dist: 0, r: 40 }],
  ['snowman', 'آدم‌برفی زنده', '⛄', 'summon', 'آدم‌برفی که سلام می‌کنه.', (at) => { place('snowman', at); }, { dist: 6 }],
  ['tornado', 'گردباد رنگی', '🌪️', 'weather', 'گردبادی از رنگ‌ها (بی‌خطر).', (at) => { G.magic.tornado(at, 8); }, { dist: 25, r: 40 }],
  ['blackout', 'روشن‌کردن همه چراغ‌های شهر', '💡', 'world', 'همه پنجره‌ها حتی روز روشن می‌شن.', () => { W().lightsAll = !W().lightsAll; G.dim.U && (G.dim.U.uLights.value = W().lightsAll ? 1 : 0); toast(W().lightsAll ? 'همه چراغ‌های شهر روشن شد 💡' : 'چراغ‌ها به حالت عادی برگشتن'); }, { dist: 0 }],
  ['echo', 'صدای غول‌آسا', '📢', 'self', 'قابلمه با صدای بلند حرف می‌زنه و همه برمی‌گردن.', () => { Audio.voice({ pitch: 90, wave: 'sawtooth', speed: 0.12, lp: 900 }, 8); G.cam.shake(0.3); G.crowd.npcs.forEach(n => { if (n.active) { n.state = 'surprised'; n.t = 2; } }); }, { dist: 0, r: 120 }],
);

export class Magic {
  constructor() {
    this.list = SP.map(([id, name, icon, cat, desc, fn, x = {}], i) => ({ id, name, icon, cat, desc, fn, i, ...x }));
    this.byId = {}; this.list.forEach(s => this.byId[s.id] = s);
    this.cd = {}; this.timers = []; this.fxObjs = [];
    // flash light & shock rings
    this.flash = new THREE.PointLight(0xffffff, 0, 60, 1.6); this.flashT = 0;
    this.rings = []; for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); m.visible = false; this.rings.push({ m, t: 1 }); }
    this.reattach();
  }
  /** remove every running effect (used when the world changes) */
  clearFx() { for (const o of this.fxObjs.splice(0)) { try { o.end?.(); } catch (e) { } if (o.m) { G.scene.remove(o.m); disposeTree(o.m); } } }
  reattach() { this.clearFx(); G.scene.add(this.flash); this.rings.forEach(r => G.scene.add(r.m)); }
  get count() { return this.list.length; }
  get enabled() { return G.S.player.magicOn !== false; }
  setEnabled(on) { G.S.player.magicOn = on; G.ui.toast(on ? 'جادو روشن شد ✨' : 'جادو خاموش شد ⭕ (به انتخاب خودت؛ هر وقت خواستی روشنش کن)'); Audio.sfx(on ? 'levelup' : 'shrink'); G.ui.refreshMagicBtn?.(); Events.emit('magicToggle', on); }
  locked() { return !!G.S.flags.magicLock; }
  lock(sec = 180) { G.S.flags.magicLock = true; G.S.flags.magicLockT = sec; G.ui.toast('⚠️ جادوی قابلمه موقتاً غیرفعال شد! (برمی‌گرده، نگران نباش)'); Audio.sfx('error'); G.ui.refreshMagicBtn?.(); }
  unlock(silent) { if (!G.S.flags.magicLock) return; G.S.flags.magicLock = false; if (!silent) { G.ui.toast('✨✨ جادوی قابلمه برگشت! قوی‌تر از همیشه!'); Audio.sfx('levelup'); this.fx(G.player.pos.clone().setY(G.player.pos.y + 1), 0xffe066, 3); } Events.emit('magicReturn'); G.ui.refreshMagicBtn?.(); }
  target(dist) {
    const p = G.player, sc = Math.max(1, p.scale); const f = p.forward(); const d = dist * (dist > 0 ? Math.max(1, sc) : 0);
    const at = p.pos.clone().addScaledVector(f, d); const h = G.dim.heightAt(at.x, at.z);
    at.y = (p.body.grounded && p.pos.y > h + 0.5 && dist < 15) ? p.pos.y : h; if (dist === 0) at.copy(p.pos);
    return at;
  }
  cast(id, free, o = {}) {
    const sp = this.byId[id]; if (!sp) { console.warn('no spell', id); return false; }
    if (!this.enabled && !sp.always && id !== 'magicOff' && !o.force) { G.ui.toast('جادو خاموشه! با دکمه ⭕/J روشنش کن.'); Audio.sfx('error'); return false; }
    if (this.locked() && !sp.always && !o.force) { G.ui.toast('🚫 جادو موقتاً غیرفعاله... (' + fa(Math.ceil(G.S.flags.magicLockT || 0)) + ' ثانیه یا تا پایان ماجرا)'); Audio.sfx('error'); return false; }
    const now = G.time; if ((this.cd[id] || 0) > now) { G.ui.toast('کمی صبر کن... ⏳'); return false; }
    const at = o.at ? o.at.clone() : this.target(sp.dist ?? 10);
    let r; try { r = G.dim.onSpell?.(sp, at, o); if (!r) r = sp.fn(at, o); else r = undefined; } catch (e) { console.error('spell', id, e); r = false; }
    if (r === false) return false;
    this.cd[id] = now + (sp.cd || 0.3);
    if (!o.quiet) G.player.castAnim();
    Audio.spell(sp.i, CATS.findIndex(c => c[0] === sp.cat));
    const col = CAT_COL[sp.cat] || 0xffffff;
    this.fx(at.clone().setY(at.y + 1 * Math.max(1, G.player.scale)), col, sp.r ? Math.max(1, Math.sqrt(sp.r) / 3) : 1);
    if (!o.quiet && !sp.quiet) G.ui.toast(sp.icon + ' ' + sp.name);
    const S = G.S; S.stats.spells = (S.stats.spells || 0) + 1; (S.magic.used ||= {})[id] = (S.magic.used[id] || 0) + 1;
    Events.emit('magicFx', { pos: at, radius: (sp.r ?? 45) * Math.max(1, G.player.scale), kind: id });
    Events.emit('cast', { id, cat: sp.cat });
    return true;
  }
  /** generic visual: particles + flash + ring */
  fx(pos, color = 0xffffff, scale = 1) {
    const c = new THREE.Color(color); const sc = scale * Math.max(1, Math.sqrt(G.player?.scale || 1));
    G.particles.emit(pos, Math.round(60 * Math.min(3, scale)), { colors: [color, 0xffffff, c.clone().offsetHSL(0.1, 0, 0).getHex()], speed: 6 * sc, life: 1.2, size: 0.7 * sc, gravity: -1 });
    this.flash.position.copy(pos).y += 2 * sc; this.flash.color.copy(c); this.flash.distance = 60 * sc; this.flashT = 1; this.flash.intensity = 80 * sc * sc;
    const r = this.rings.find(r => r.t >= 1) || this.rings[0]; r.t = 0; r.m.visible = true; r.m.position.copy(pos).y = pos.y - 0.6 * sc; r.m.material.color.copy(c); r.s = 14 * sc;
  }
  later(sec, fn) { this.timers.push({ t: sec, fn }); }
  // ----- special effects
  fireworks(at, n = 10) {
    for (let i = 0; i < n; i++) this.later(i * 0.3 + rand(0, 0.2), () => {
      const sc = Math.max(1, G.player.scale); const p = at.clone().add(new THREE.Vector3(rand(-30, 30) * sc, rand(35, 70) * sc, rand(-30, 30) * sc));
      G.particles.emit(at.clone().setY(at.y + 1), 10, { color: 0xffe0a0, vel: new THREE.Vector3(0, 40 * sc, 0), spread: 0.5, life: 0.6, gravity: 0, size: 0.8 * sc });
      this.later(0.6, () => { const h = Math.random(); G.particles.emit(p, 140, { colors: [new THREE.Color().setHSL(h, 1, 0.6).getHex(), new THREE.Color().setHSL((h + 0.15) % 1, 1, 0.7).getHex(), 0xffffff], speed: 22 * sc, life: 1.8, gravity: 6 * sc, size: 1.4 * sc, drag: 0.96 }); Audio.sfx('firework'); this.flash.position.copy(p); this.flash.color.setHSL(h, 1, 0.6); this.flash.distance = 200 * sc; this.flash.intensity = 300 * sc; this.flashT = 0.6; });
    });
  }
  meteor(p) {
    const sc = Math.max(1, G.player.scale); const start = p.clone().add(new THREE.Vector3(-60, 140, -40).multiplyScalar(sc)); const m = new THREE.Mesh(new THREE.IcosahedronGeometry(2.5 * sc, 0), stdMat(new THREE.Color().setHSL(Math.random(), 1, 0.6).getHex(), { e: 0xff4fd8, ei: 1.5 })); m.position.copy(start); G.scene.add(m);
    this.fxObjs.push({ m, t: 0, dur: 1.2, upd: (o, dt) => { const k = o.t / o.dur; m.position.lerpVectors(start, p, k); m.rotation.x += dt * 8; G.particles.emit(m.position, 4, { colors: [0xff80ab, 0xffe082, 0xffffff], speed: 2, life: 0.8, size: 1.5 * sc }); }, end: () => { G.particles.cubesBurst(p.clone().setY(p.y + 1), 40, { colors: [0xff80ab, 0x80d8ff, 0xfff59d, 0xb388ff], scale: 2 * sc, speed: 10 }); Audio.sfx('break'); G.cam.shake(0.4); damageNear(p, 30); Events.emit('magicFx', { pos: p, radius: 60, kind: 'meteor' }); } });
  }
  clones(n, dur) {
    const p = G.player; for (let i = 0; i < n; i++) {
      const P2 = buildPot({ color: new THREE.Color().setHSL(i / n, 0.6, 0.7).getHex(), hat: pick(['crown', 'wizard', 'cap', null]) }); P2.root.scale.setScalar(p.scale); G.scene.add(P2.root);
      const a = i / n * TAU; this.fxObjs.push({ m: P2.root, t: 0, dur, a, upd: (o, dt) => { o.a += dt * 0.6; const r = 4 * p.scale; P2.root.position.set(p.pos.x + Math.cos(o.a) * r, p.pos.y, p.pos.z + Math.sin(o.a) * r); P2.root.rotation.y = -o.a; animatePot(P2, dt, G.time + i, true, 1.2, 'dance'); }, end: () => G.particles.emit(P2.root.position.clone().setY(P2.root.position.y + 1), 20, { colors: [0xffffff, 0xb388ff], speed: 3 }) });
    }
    Events.emit('clones', n);
  }
  hologram(dur) {
    const P2 = buildPot({ color: 0x80d8ff, hat: 'crown' }); P2.root.traverse(o => { if (o.isMesh) { o.material = new THREE.MeshBasicMaterial({ color: 0x80d8ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }); } }); const s = 60 * Math.max(1, G.player.scale); P2.root.scale.setScalar(s); G.scene.add(P2.root);
    const base = G.player.pos.clone().add(G.player.forward().multiplyScalar(120 * Math.max(1, G.player.scale)));
    this.fxObjs.push({ m: P2.root, t: 0, dur, upd: (o, dt) => { P2.root.position.set(base.x, base.y + s * 0.5 + Math.sin(G.time) * 5, base.z); P2.root.rotation.y += dt * 0.4; animatePot(P2, dt, G.time, false, 1, 'dance'); P2.root.traverse(m => { if (m.isMesh) m.material.color.setHSL((G.time * 0.1) % 1, 0.8, 0.65); }); } });
  }
  lightShow(dur) { const L = []; for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffffff, 0, 150, 1.2); G.scene.add(l); L.push(l); } const c = G.player.pos.clone(); this.fxObjs.push({ m: null, t: 0, dur, upd: (o) => { L.forEach((l, i) => { const a = G.time * (1 + i * 0.3) + i * 1.6; l.position.set(c.x + Math.cos(a) * 30, c.y + 15 + Math.sin(G.time * 2 + i) * 6, c.z + Math.sin(a) * 30); l.color.setHSL((G.time * 0.3 + i / 4) % 1, 1, 0.55); l.intensity = 1500; if (Math.random() < 0.4) G.particles.emit(l.position, 3, { color: l.color.getHex(), speed: 1, life: 0.6, size: 2 }); }); }, end: () => L.forEach(l => { G.scene.remove(l); l.dispose(); }) }); }
  lasers(dur) { const g = new THREE.Group(); const c = G.player.pos.clone(); const sc = Math.max(1, G.player.scale); for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * sc, 0.15 * sc, 300 * sc, 6).translate(0, 150 * sc, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(i / 10, 1, 0.5), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })); m.position.set(c.x + Math.cos(i / 10 * TAU) * 20 * sc, c.y, c.z + Math.sin(i / 10 * TAU) * 20 * sc); g.add(m); } G.scene.add(g); this.fxObjs.push({ m: g, t: 0, dur, upd: () => g.children.forEach((m, i) => { m.rotation.z = Math.sin(G.time * 2 + i) * 0.6; m.rotation.x = Math.cos(G.time * 1.6 + i) * 0.5; }) }); }
  danceFloor(at, r) { const g = new THREE.Group(); const sc = Math.max(1, G.player.scale); const n = 12, s = r * 2 / n * sc; const tiles = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const m = new THREE.Mesh(new THREE.BoxGeometry(s * 0.95, 0.1 * sc, s * 0.95), new THREE.MeshBasicMaterial({ color: 0xffffff })); m.position.set(at.x + (i - n / 2 + 0.5) * s, at.y + 0.06, at.z + (j - n / 2 + 0.5) * s); g.add(m); tiles.push(m); } G.scene.add(g); this.fxObjs.push({ m: g, t: 0, dur: 40, upd: () => { const b = Math.floor(G.time * 4); tiles.forEach((m, k) => m.material.color.setHSL(((k * 7 + b * 3) % 12) / 12, 1, 0.5)); } }); G.crowd.npcs.forEach(n => { if (n.active && Math.hypot(n.x - at.x, n.z - at.z) < r) { n.state = 'dance'; n.t = 40; } }); }
  tornado(at, dur) { const sc = Math.max(1, G.player.scale); this.fxObjs.push({ m: null, t: 0, dur, upd: (o, dt) => { const c = at.clone().add(new THREE.Vector3(Math.sin(o.t * 0.7) * 20, 0, Math.cos(o.t * 0.5) * 20).multiplyScalar(sc)); for (let i = 0; i < 6; i++) { const h = Math.random() * 40 * sc, a = G.time * 6 + Math.random() * TAU, r = (2 + h * 0.3); G.particles.emit(new THREE.Vector3(c.x + Math.cos(a) * r, c.y + h, c.z + Math.sin(a) * r), 1, { color: new THREE.Color().setHSL(Math.random(), 1, 0.6).getHex(), vel: new THREE.Vector3(-Math.sin(a) * 8, 4, Math.cos(a) * 8).multiplyScalar(sc), spread: 0.2, life: 1, gravity: 0, size: 1.2 * sc }); } } }); Audio.sfx('whoosh'); }
  flowers(at, r) { const sc = Math.max(1, G.player.scale); const n = 400; const g = new THREE.InstancedMesh(new THREE.ConeGeometry(0.25, 0.4, 5).rotateX(Math.PI), new THREE.MeshLambertMaterial(), n); const m = new THREE.Matrix4(), c = new THREE.Color(); for (let i = 0; i < n; i++) { const a = rand(0, TAU), d = Math.sqrt(Math.random()) * r * sc, x = at.x + Math.cos(a) * d, z = at.z + Math.sin(a) * d; m.makeScale(sc, sc, sc); m.setPosition(x, G.dim.heightAt(x, z) + 0.35 * sc, z); g.setMatrixAt(i, m); g.setColorAt(i, c.setHSL(pick([0.95, 0.12, 0.8, 0.55, 0.0]), 0.9, 0.6)); } G.scene.add(g); this.fxObjs.push({ m: g, t: 0, dur: 120 }); }
  update(dt) {
    for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; t.t -= dt; if (t.t <= 0) { this.timers.splice(i, 1); try { t.fn(); } catch (e) { console.error(e); } } }
    for (let i = this.fxObjs.length - 1; i >= 0; i--) { const o = this.fxObjs[i]; o.t += dt; o.upd?.(o, dt); if (o.t >= o.dur) { this.fxObjs.splice(i, 1); o.end?.(); if (o.m) { G.scene.remove(o.m); disposeTree(o.m); } } }
    if (this.flashT > 0) { this.flashT -= dt * 2; this.flash.intensity *= Math.exp(-dt * 6); if (this.flashT <= 0) this.flash.intensity = 0; }
    for (const r of this.rings) if (r.t < 1) { r.t += dt * 1.6; const k = Math.min(1, r.t); r.m.scale.setScalar(0.5 + k * r.s); r.m.material.opacity = (1 - k) * 0.85; if (k >= 1) r.m.visible = false; }
    if (G.S.flags.magicLock) { G.S.flags.magicLockT = (G.S.flags.magicLockT ?? 180) - dt; if (G.S.flags.magicLockT <= 0) this.unlock(); }
    // aura trail
    if (G.S.player.aura && G.player && Math.random() < 0.7) { const p = G.player; G.particles.emit(p.pos.clone().setY(p.pos.y + p.height * 0.5), 2, { color: new THREE.Color().setHSL((G.time * 0.5) % 1, 1, 0.6).getHex(), speed: 0.4, life: 1.2, size: 0.6 * p.scale, gravity: 0 }); }
    // money weather
    if (G.S.world.weather === 'money' && G.dim.id === 'earth' && Math.random() < dt * 2) { const p = G.player.pos; G.particles.cubesBurst(new THREE.Vector3(p.x + rand(-20, 20), p.y + 25, p.z + rand(-20, 20)), 6, { colors: [0x43a047, 0x66bb6a], size: [1, 0.03, 0.5], flutter: true, speed: 1, life: 6, gravity: 2 }); if (Math.random() < 0.3) G.econ.add(G.econ.scaled(0.05)); }
    if (G.S.world.weather === 'sandwich' && Math.random() < dt * 3) { const p = G.player.pos; G.particles.cubesBurst(new THREE.Vector3(p.x + rand(-25, 25), p.y + 30, p.z + rand(-25, 25)), 3, { colors: [0xf5deb3, 0x8bc34a, 0xd32f2f, 0xffeb3b], size: [0.6, 0.25, 0.4], speed: 1, life: 5 }); }
  }
  // ----- spell menu
  openMenu(cat) {
    const q = G.S.magic.quick; cat = cat || this.lastCat || 'all'; this.lastCat = cat;
    const tabs = `<div class="tabs"><button data-cat="all" class="${cat === 'all' ? 'on' : ''}">همه (${fa(this.list.length)})</button><button data-cat="fav" class="${cat === 'fav' ? 'on' : ''}">⭐ دکمه‌های سریع</button>${CATS.map(c => `<button data-cat="${c[0]}" class="${cat === c[0] ? 'on' : ''}">${c[2]} ${c[1]}</button>`).join('')}</div>`;
    const lst = this.list.filter(s => cat === 'all' || s.cat === cat || (cat === 'fav' && q.includes(s.id)));
    const st = `<div class="row"><input id="spSearch" placeholder="🔎 جستجوی جادو..." style="flex:1"><button data-tog="1">${this.enabled ? '⭕ خاموش‌کردن جادو' : '✨ روشن‌کردن جادو'}</button></div>`;
    const body = `<div class="spells">${lst.map(s => `<div class="spell" data-id="${s.id}" data-n="${esc(s.name + ' ' + s.desc)}"><div class="si">${s.icon}</div><div class="sn">${esc(s.name)}</div><small>${esc(s.desc)}</small><div class="row"><button data-cast="${s.id}">اجرا ✨</button><button data-fav="${s.id}" title="افزودن به دکمه‌های سریع ۱ تا ۹">${q.includes(s.id) ? '★ ' + fa(q.indexOf(s.id) + 1) : '☆'}</button></div></div>`).join('')}</div>`;
    const p = G.ui.panel(`منوی جادو ✨ (${fa(this.list.length)} جادو) • استفاده‌شده: ${fa(Object.keys(G.S.magic.used || {}).length)}`, tabs + st + body, { wide: true });
    const inp = p.querySelector('#spSearch'); inp.oninput = () => { const v = inp.value.trim(); p.querySelectorAll('.spell').forEach(e => e.style.display = !v || e.dataset.n.includes(v) ? '' : 'none'); };
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.cat) { this.openMenu(b.dataset.cat); return; }
      if (b.dataset.tog) { this.setEnabled(!this.enabled); this.openMenu(cat); return; }
      if (b.dataset.cast) { G.ui.closeAll(); this.cast(b.dataset.cast); return; }
      if (b.dataset.fav) { const id = b.dataset.fav, i = q.indexOf(id); if (i >= 0) q.splice(i, 1); else { if (q.length >= 9) q.shift(); q.push(id); } G.ui.refreshQuick?.(); this.openMenu(cat); }
    };
  }
}
