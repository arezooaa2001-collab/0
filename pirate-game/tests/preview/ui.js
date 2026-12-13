// UI preview: mock game facade + HUD / map / dialog / every menu panel.
// Query: ?panel=<name> | ?hud=1[&boss=1&dig=1&isl=1&hint=1&foot=1] | ?dialog=1[&choices=1] | ?map=1 | ?chapter=1 | ?real=1 (real Terrain)
import { HUD } from '../../src/ui/hud.js';
import { Menus } from '../../src/ui/menus.js';
import { Dialog } from '../../src/ui/dialog.js';
import { MapView, worldCanvas, MAP_RES } from '../../src/ui/map.js';
import { TouchUI } from '../../src/ui/touch.js';
import { ISLANDS, ITEMS, CHAPTERS, SIDE_QUESTS, SHIPS, UPGRADES, CREW_NAMES, CREW_ROLES, PETS, ACHIEVEMENTS, DIALOGS } from '../../src/world/data.js';
import { Noise, clamp, smoothstep } from '../../src/core/util.js';
import { Terrain } from '../../src/world/terrain.js';

const Q = new URLSearchParams(location.search);
const root = document.getElementById('ui');
root.setAttribute('dir', 'rtl');

// ------------------------------------------------------------ background (fake 3D scene)
function paintBg() {
  const c = document.getElementById('game'); c.width = innerWidth; c.height = innerHeight; const g = c.getContext('2d'); const W = c.width, H = c.height;
  const sky = g.createLinearGradient(0, 0, 0, H * 0.55); sky.addColorStop(0, '#5fa8e8'); sky.addColorStop(1, '#ffe2b0'); g.fillStyle = sky; g.fillRect(0, 0, W, H * 0.55);
  const sea = g.createLinearGradient(0, H * 0.55, 0, H); sea.addColorStop(0, '#3a9cc4'); sea.addColorStop(1, '#0d4e6e'); g.fillStyle = sea; g.fillRect(0, H * 0.55, W, H * 0.45);
  g.fillStyle = 'rgba(255,255,255,.18)'; for (let i = 0; i < 160; i++) { const x = (i * 97) % W, y = H * 0.56 + ((i * 53) % (H * 0.44)); g.fillRect(x, y, 18 + (i % 5) * 6, 2); }
  g.fillStyle = '#e9d6a0'; g.beginPath(); g.ellipse(W * 0.72, H * 0.56, W * 0.16, H * 0.03, 0, 0, 7); g.fill();
  g.fillStyle = '#4f9d3a'; g.beginPath(); g.ellipse(W * 0.72, H * 0.55, W * 0.12, H * 0.07, 0, Math.PI, 0); g.fill();
  g.fillStyle = 'rgba(255,255,255,.85)'; for (const [x, y, r] of [[0.2, 0.15, 40], [0.25, 0.13, 30], [0.6, 0.1, 36]]) { g.beginPath(); g.arc(W * x, H * y, r, 0, 7); g.fill(); }
  g.fillStyle = '#6b3f1f'; g.beginPath(); g.moveTo(W * 0.38, H * 0.74); g.lineTo(W * 0.62, H * 0.74); g.lineTo(W * 0.58, H * 0.82); g.lineTo(W * 0.42, H * 0.82); g.fill();
  g.fillStyle = '#f3e6c8'; g.beginPath(); g.moveTo(W * 0.5, H * 0.45); g.quadraticCurveTo(W * 0.56, H * 0.58, W * 0.5, H * 0.72); g.lineTo(W * 0.44, H * 0.72); g.quadraticCurveTo(W * 0.47, H * 0.58, W * 0.5, H * 0.45); g.fill();
}
paintBg();

// ------------------------------------------------------------ mock terrain
const nz = new Noise(7);
const mockTerrain = {
  islands: ISLANDS,
  heightAt(x, z) {
    let y = -30;
    for (const d of ISLANDS) {
      const dx = x - d.x, dz = z - d.z; const dist = Math.hypot(dx, dz); if (dist > d.r * 2.3) continue;
      const a = Math.atan2(dz, dx); const wob = 1 + 0.18 * nz.n2(Math.cos(a) * 1.4 + d.seed, Math.sin(a) * 1.4) + 0.06 * Math.sin(a * 3 + d.seed);
      const t = dist / (d.r * wob);
      const h = t < 1 ? 0.3 + 1.2 * smoothstep(1, 0.85, t) + (d.h - 1.5) * Math.pow(smoothstep(0.9, 0.05, t), 1.3) * (0.7 + 0.3 * nz.n2(x * 0.01, z * 0.01)) : -30 * smoothstep(1, 2.2, t) - 0.1;
      if (h > y) y = h;
    }
    return y;
  },
};
let terrain = mockTerrain;
if (Q.get('real')) {
  const t0 = performance.now(); terrain = new Terrain(ISLANDS.map((i) => ({ ...i }))); terrain.precompute(); console.log('terrain precompute ms', Math.round(performance.now() - t0));
}

// ------------------------------------------------------------ mock state
function thumb(hue) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 200; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 200); gr.addColorStop(0, `hsl(${hue},70%,70%)`); gr.addColorStop(0.6, '#ffe2b0'); gr.addColorStop(0.61, '#3a9cc4'); gr.addColorStop(1, '#0d4e6e');
  g.fillStyle = gr; g.fillRect(0, 0, 320, 200); g.font = '60px "Noto Color Emoji"'; g.fillText(['🐋', '🐬', '🐧', '🐢'][hue % 4], 120, 150); return c.toDataURL('image/jpeg', 0.8);
}
const now = Date.now();
const state = {
  name: 'آرش', parrotName: 'کاکو', gold: 1240, xp: 3400, level: 6, ship: 'brigantine',
  ships: {
    sloop: { upgrades: { sails: 1, hull: 0, cannons: 0, hold: 0, anchor: 0, lantern: 0 }, custom: { hull: 'natural', sail: 'cream', flag: 'skull', figure: 'none' }, hp: 130 },
    brigantine: { upgrades: { sails: 2, hull: 1, cannons: 3, hold: 0, anchor: 1, lantern: 0 }, custom: { hull: 'navy', sail: 'striped', flag: 'parrot', figure: 'dolphin' }, hp: 96 },
  },
  inv: { ruby: 2, diamond: 1, crown: 1, goblet: 1, pearl: 6, tuna: 3, sardine: 8, goldfish: 1, spice: 10, silk: 4, meal: 2, repairKit: 1, bait: 12, letter: 1, journal: 1, boot: 2, chainShot: 12 },
  ammo: { chain: 12, color: 5 }, ammoType: 'chain',
  crew: [{ id: 1, role: 'gunner', name: 'رستم', level: 3, xp: 140 }, { id: 2, role: 'navigator', name: 'نرگس', level: 2, xp: 60 }, { id: 3, role: 'cook', name: 'بابک', level: 1, xp: 30 }],
  pet: 'cat', museum: { diamond: false, compass: true, necklace: true, statue: true }, found: { port: true, palm: true, gull: true, monkey: true, skull: true, turtle: true, twins: true, cactus: true, port2: true },
  story: { chapter: 3, step: 2 }, side: { delivery: { state: 'active', progress: 0 }, fishKian: { state: 'active', progress: 2 }, lostCat: { state: 'done' } }, tracked: null,
  ach: { firstTreasure: now - 864e5 * 3, firstFish: now - 864e5 * 2, firstWin: now - 864e5, gold1k: now - 3600e3, newShip: now - 7200e3, daily3: now - 1e6, dance: now - 5e6 },
  stats: { treasures: 7, fish: 14, enemies: 2 }, daily: { last: now - 864e5, streak: 3 },
  photos: [{ t: now - 5e6, thumb: thumb(10) }, { t: now - 4e6, thumb: thumb(200) }, { t: now - 3e6, thumb: thumb(301) }],
  settings: { quality: 'auto', master: 0.9, music: 0.6, sfx: 0.85, muted: false, vibrate: true, sens: 1.2, invertY: false, fps: false, btnAlpha: 0.85 },
  playTime: 7420, savedAt: now - 600e3,
};
const saves = { auto: { savedAt: now - 600e3, level: 6, gold: 1240, chapter: 3, playTime: 7420, name: 'آرش' }, 0: { savedAt: now - 864e5 * 2, level: 4, gold: 610, chapter: 2, playTime: 4100, name: 'آرش' }, 1: null, 2: null };
if (Q.get('fresh')) { saves.auto = null; saves[0] = null; }

const ok = (msg) => ({ ok: true, msg });
const bad = (msg) => ({ ok: false, msg });
const cargoUsed = () => Object.keys(state.inv).reduce((a, k) => a + (ITEMS[k] && ITEMS[k].kind !== 'quest' ? state.inv[k] : 0), 0);
const game = {
  state, terrain, paused: false,
  audio: { play: (n) => { (window.__sfx = window.__sfx || []).push(n); } },
  pause(b) { this.paused = b; console.log('pause', b); },
  location: () => ({ port: 'port', inside: null, mode: 'ship' }),
  portrait: (id) => null,
  market: {
    items: () => ['spice', 'silk', 'fruit', 'tea', 'cocoa', 'meal', 'repairKit', 'bait', 'chainShot', 'colorShot'],
    buyPrice: (id) => Math.max(1, Math.round(ITEMS[id].value * 1.25)), sellPrice: (id) => Math.round(ITEMS[id].value * 0.8),
    trend: (id) => [...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 3 - 1, cargoUsed, cargoMax: () => 90,
  },
  questInfo() {
    const ch = CHAPTERS[state.story.chapter - 1];
    return {
      chapter: { num: ch.id, title: ch.title, desc: ch.intro, steps: ch.steps.map((s, i) => ({ text: s.text, done: i < state.story.step })) },
      side: Object.keys(state.side).map((id) => { const m = SIDE_QUESTS.find((x) => x.id === id); return { id, title: m.name, desc: m.desc, state: state.side[id].state, progress: state.side[id].progress || 0, goal: id === 'fishKian' ? 3 : 1, reward: m.reward }; }),
    };
  },
  mapInfo: () => ({ player: { x: -120, z: 250, heading: 2.5 }, ships: [{ x: 300, z: 0, kind: 'enemy' }, { x: 420, z: 90, kind: 'enemy' }, { x: 960, z: 560, kind: 'boss' }, { x: -300, z: 520, kind: 'friend' }],
    markers: [{ x: 0, z: 420, icon: '⚓', label: 'بندر مرجان' }, { x: -520, z: -260, icon: '💰', label: 'گنج' }, { x: 60, z: 560, icon: '🏛️', label: 'موزه' }], quest: { x: 840, z: -600, label: 'ضربدر نقشه' }, waypoint: Q.get('wp') ? { x: -800, z: -900 } : null }),
  museumReward: (id) => ({ xp: Math.round(ITEMS[id].value * 0.6), gold: Math.round(ITEMS[id].value * 0.4) }),
  actions: {
    newGame: (o) => { console.log('newGame', JSON.stringify(o)); return ok(); }, continueGame: () => ok(),
    saveInfo: (s) => saves[s] || null, save: (s) => { saves[s] = { savedAt: Date.now(), level: state.level, gold: state.gold, chapter: 3, playTime: state.playTime, name: state.name }; return ok(); },
    load: () => ok(), deleteSave: (s) => { saves[s] = null; return ok(); },
    buy: (id, n) => { const p = game.market.buyPrice(id) * n; if (p > state.gold) return bad('سکه‌ی کافی نداری!'); state.gold -= p; state.inv[id] = (state.inv[id] || 0) + n; return ok(`${ITEMS[id].name} ×${n} خریدی`); },
    sell: (id, n) => { if ((state.inv[id] || 0) < n) return bad('نداری!'); state.inv[id] -= n; state.gold += game.market.sellPrice(id) * n; return ok('فروخته شد!'); },
    buyShip: (t) => { if (state.gold < SHIPS[t].price) return bad('سکه‌ی کافی نداری!'); state.gold -= SHIPS[t].price; state.ships[t] = { upgrades: {}, custom: {}, hp: SHIPS[t].hp }; state.ship = t; return ok(); },
    selectShip: (t) => { state.ship = t; return ok('کشتی عوض شد'); },
    buyUpgrade: (k) => { const s = state.ships[state.ship]; const lv = s.upgrades[k] || 0; const p = UPGRADES[k].prices[lv]; if (state.gold < p) return bad('سکه‌ی کافی نداری!'); state.gold -= p; s.upgrades[k] = lv + 1; return ok(); },
    setCustom: (part, v) => { state.ships[state.ship].custom[part] = v; return ok(); },
    repairCost: () => { const s = state.ships[state.ship]; return Math.max(0, Math.round((SHIPS[state.ship].hp * 1.25 - s.hp) * 2)); }, repair: () => { state.ships[state.ship].hp = SHIPS[state.ship].hp * 1.25; state.gold -= 100; return ok(); },
    tavernCandidates: () => [{ role: 'carpenter', name: 'جمشید', level: 2, cost: 180 }, { role: 'lookout', name: 'ستاره', level: 1, cost: 120 }, { role: 'gunner', name: 'کاوه', level: 3, cost: 320 }],
    hire: (i) => ok(), dismiss: (id) => { state.crew = state.crew.filter((c) => c.id !== id); return ok(); }, buyPet: (id) => { state.pet = id; return ok(); },
    donate: (id) => { state.museum[id] = true; state.inv[id]--; return ok(); }, useItem: (id) => { state.inv[id]--; return ok('نوش جان! ❤️ +۲۰'); },
    claimDaily: () => { state.daily.streak++; state.daily.last = Date.now(); state.gold += 160; return { ok: true, gold: 160, items: {}, streak: state.daily.streak }; }, dailyAvailable: () => Date.now() - state.daily.last > 864e5 * 0.9,
    setSetting: (k, v) => { state.settings[k] = v; }, editLayout: () => console.log('editLayout'), setParrotName: (s) => { state.parrotName = s; }, track: (id) => { state.tracked = id; },
    photoShoot: () => new Promise((r) => setTimeout(() => r(thumb(Math.floor(Math.random() * 360))), 100)), photoExit: () => {}, setWaypoint: (x, z) => console.log('waypoint', x, z), resume: () => {},
  },
};
window.game = game;

// ------------------------------------------------------------ UI
const input = { joy: { x: 0, y: 0 }, press() {}, release() {} };
let touch = null;
if (Q.get('hud')) { touch = new TouchUI(root, input, {}); touch.setMode(Q.get('foot') ? 'foot' : 'ship'); touch.setCooldown('fireLeft', 0.6); }
const hud = new HUD(root, game);
const dialog = new Dialog(root, game);
const map = new MapView(root, game);
const menus = new Menus(root, game);
game.ui = { hud, menus, dialog, map };

const t0 = performance.now();
const wc = worldCanvas(terrain, MAP_RES);
console.log('worldCanvas ms', Math.round(performance.now() - t0), wc.width);

const info = {
  gold: state.gold, hp: 96, maxHp: 275, level: 6, xpFrac: 0.62, title: 'ناخدای جوان', hour: 17.6, timeLabel: '۵:۳۶ عصر', weather: 'cloudy',
  viewYaw: Math.PI - 0.6, playerX: -120, playerZ: 250, playerHeading: 2.5, mode: Q.get('foot') ? 'foot' : 'ship',
  quest: { title: 'سه کشتی دزدان رقیب را شکست بده', x: 840, z: -600 }, speed: 8.4, sail: 0.67, anchored: !!Q.get('anchor'), ammoType: 'chain', ammo: state.ammo,
  reload: { left: 0.45, right: 1 }, boss: Q.get('boss') ? { name: '🏴‍☠️ ناخدا ریش‌قرمز', hp: 620, max: 1000 } : null, air: Q.get('air') ? 0.4 : null, dig: Q.get('dig') ? 0.55 : null,
  islandName: null, fps: Q.get('fps') ? 58 : null, ships: [{ x: 120, z: 40, kind: 'enemy' }, { x: -300, z: 420, kind: 'friend' }, { x: 260, z: 380, kind: 'boss' }], markers: [{ x: 0, z: 420, icon: '⚓' }, { x: -350, z: 60, icon: '💰' }],
};
let last = performance.now(); let frames = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; frames++;
  if (Q.get('isl') && frames === 3) info.islandName = 'جزیره‌ی نخل طلایی';
  hud.update(dt, info);
  requestAnimationFrame(loop);
}
const panel = Q.get('panel');
if (Q.get('hud')) {
  hud.setVisible(true); requestAnimationFrame(loop);
  setTimeout(() => { info.gold += 250; hud.toast('💰 +۲۵۰ سکه پیدا کردی!', 'gold'); hud.toast('یک کشتی رقیب نزدیک است!', 'red'); }, 50);
  setTimeout(() => { hud.parrot('قار قار! گنج! گنج! من اول دیدمش!', 6); hud.prompt('لنگر بینداز و پیاده شو', '🚣'); }, 100);
  if (Q.get('hint')) setTimeout(() => hud.hint('این دکمه را بزن تا بادبان‌ها بالا بروند!', touch.els.sail), 150);
  if (Q.get('banner')) setTimeout(() => hud.banner('گنج پیدا شد!', 'تاج جواهرنشان'), 150);
  if (Q.get('flash')) setTimeout(() => hud.flash('#ff3b2f'), 1400);
} else hud.setVisible(false);
if (panel) setTimeout(() => {
  if (panel === 'shipwrecked') menus.open('shipwrecked', { lost: { spice: 4, silk: 2, tuna: 1 }, gold: 120 });
  else if (panel === 'gallery') { menus.open('photo'); menus.sub = 'gallery'; menus.refresh(); }
  else if (panel === 'newgame') { menus.open('title'); menus.sub = 'new'; menus.refresh(); }
  else if (panel.includes(':')) { const [p, t] = panel.split(':'); menus.tabs[p] = t; if (p === 'saveload' || p === 'settings') menus.open('pause'); menus.open(p); }
  else { if (['inventory', 'settings', 'quests'].includes(panel)) menus.open('pause'); menus.open(panel); }
  if (Q.get('confirm')) menus.confirm('روی این ذخیره، بازی فعلی نوشته شود؟', () => {}, { icon: '💾' });
}, 30);
if (Q.get('dialog')) setTimeout(() => {
  dialog.cutscene(!!Q.get('cine'), () => {});
  const lines = DIALOGS.bahram_intro2.map(([w, t]) => ({ who: w, text: t }));
  dialog.show(Q.get('who') ? [{ who: Q.get('who'), text: 'سلام {name}! من و {parrot} خیلی وقته منتظرت بودیم. بیا یه چای بخوریم و از دریا قصه بگیم!' }] : lines,
    { onDone: () => console.log('done'), choices: Q.get('choices') ? [{ text: 'بزن بریم!', icon: '⛵', onPick: () => {} }, { text: 'یه کم صبر کن', icon: '⏳', onPick: () => {} }] : null });
  if (Q.get('sub')) dialog.subtitle('سال‌ها پیش، ناخدای طوفان گنجش را پشت دیوار طوفان پنهان کرد...', 10);
}, 30);
if (Q.get('chapter')) setTimeout(() => dialog.chapterCard(3, 'دزدان دریای رقیب', 'خدمه‌ی ریش‌قرمز دور بندر کمین کرده‌اند...', 20), 30);
if (Q.get('map')) setTimeout(() => { map.open(); if (Q.get('zoom')) { map.zoomAt(map.W / 2, map.H / 2, +Q.get('zoom')); } }, 30);

setTimeout(() => { window.__ready = true; }, Q.get('dialog') ? 2600 : 900);
