// UI-facing actions: market (fluctuating prices per port), shipyard (ships, upgrades, customization, repair),
// tavern (crew hiring, pets), museum donations, items, settings, waypoints, save slots.
import { ITEMS, SHIPS, SHIP_ORDER, UPGRADES, CREW_ROLES, CREW_NAMES, PETS, HULL_COLORS, SAIL_COLORS, FLAGS, FIGUREHEADS } from '../world/data.js';
import { rng, hashStr } from '../core/util.js';
import { defaultShipData, slotInfo, deleteSlot } from './state.js';

function fa(n) { return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]); }
const SELLS = {
  port: ['fruit', 'spice', 'tea', 'cocoa', 'banana', 'bait', 'meal', 'repairKit', 'chainShot', 'colorShot'],
  port2: ['silk', 'tea', 'spice', 'cocoa', 'bait', 'meal', 'repairKit', 'chainShot', 'colorShot'],
};
export { SELLS }; // feature modules add their stock
const BIAS = { port: { silk: 1.25, fruit: 0.85, banana: 0.8 }, port2: { spice: 1.3, fruit: 1.35, silk: 0.8, tea: 0.85 } };

export class Market {
  constructor(game) { this.game = game; this.walk = {}; this.t = 0; }
  portId() { return this.game.location().port || 'port'; }
  items() { return SELLS[this.portId()] || SELLS.port; }
  factor(id) {
    const S = this.game.state; const port = this.portId(); const day = S.world.day || 1;
    const base = rng(hashStr(port + id) + day * 7919)(); const w = this.walk[port + id] || 0;
    return (0.82 + base * 0.36 + w) * (BIAS[port]?.[id] || 1);
  }
  buyPrice(id) { const it = ITEMS[id]; if (!it) return 0; return Math.max(1, Math.round(it.value * 1.15 * this.factor(id))); }
  sellPrice(id) { const it = ITEMS[id]; if (!it || it.kind === 'quest') return 0; const k = it.kind === 'goods' || it.kind === 'food' ? this.factor(id) : 1; return Math.max(1, Math.round(it.value * 0.82 * k)); }
  trend(id) { const w = this.walk[this.portId() + id] || 0; return w > 0.04 ? 1 : w < -0.04 ? -1 : 0; }
  cargoUsed() { return this.game.cargoUsed(); }
  cargoMax() { return this.game.cargoMax(); }
  update(dt) { this.t -= dt; if (this.t > 0) return; this.t = 30; for (const p of ['port', 'port2']) for (const id of Object.keys(ITEMS)) { const k = p + id; this.walk[k] = Math.max(-0.15, Math.min(0.15, (this.walk[k] || 0) + (Math.random() - 0.5) * 0.04)); } }
}

export class Actions {
  constructor(game) { this.g = game; }
  // ----- game flow -----
  newGame(o) { return this.g.newGame(o); }
  continueGame() { return this.g.continueGame(); }
  saveInfo(slot) { return slotInfo(slot); }
  save(slot) { const r = this.g.save(slot); if (r.ok) this.g.audio.play('click'); return r; }
  load(slot) { return this.g.load(slot); }
  deleteSave(slot) { deleteSlot(slot); return { ok: true, msg: 'پاک شد' }; }
  resume() { this.g.ui.menus?.close(); this.g.pause(false); return { ok: true }; }
  setSetting(k, v) { return this.g.setSetting(k, v); }
  editLayout() {
    const g = this.g; g.ui.menus?.close(); g.pause(true); const prev = g.touch.mode;
    g.touch.startEdit(['ship', 'foot', 'swim', 'interior'], (layout) => { g.state.settings.layout = layout; g.applySettings(); g.pause(false); g.touch.setMode(prev); g.ui.menus?.open('settings'); });
    return { ok: true };
  }
  setParrotName(s) { s = String(s || '').trim().slice(0, 16); if (!s) return { ok: false, msg: 'یک اسم بنویس' }; this.g.state.parrotName = s; return { ok: true, msg: `اسم طوطی شد «${s}» 🦜` }; }
  track(id) { this.g.state.tracked = this.g.state.tracked === id ? null : id; return { ok: true }; }
  setWaypoint(x, z) { const S = this.g.state; S.waypoint = S.waypoint && Math.hypot(S.waypoint.x - x, S.waypoint.z - z) < 40 ? null : { x, z }; return { ok: true, msg: S.waypoint ? 'نقطه روی قطب‌نما علامت خورد 📍' : 'علامت برداشته شد' }; }
  dailyAvailable() { return this.g.sys.progress?.dailyAvailable() ?? false; }
  claimDaily() { return this.g.sys.progress?.claimDaily() ?? { ok: false }; }
  photoShoot() { return this.g.sys.photo?.shoot() ?? Promise.resolve(null); }
  photoSavedToGallery() { return !!this.g.sys.photo?.lastSaved; }
  photoExit() { this.g.sys.photo?.exit(); return { ok: true }; }
  photoEnter() { this.g.sys.photo?.enter(); return { ok: true }; }
  skipTutorial() { this.g.sys.progress?.skipTutorial(); return { ok: true }; }

  // ----- market -----
  inPort() { return !!this.g.location().port; }
  buy(id, n = 1) {
    const g = this.g; const it = ITEMS[id]; if (!it) return { ok: false, msg: '؟' };
    if (!this.inPort()) return { ok: false, msg: 'فقط در بندر می‌شه خرید کرد' };
    if (it.gadget) { if ((g.state.inv[id] || 0) > 0) return { ok: false, msg: `${it.icon} این رو داری! یکی کافیه 😉` }; n = 1; }
    const cost = g.market.buyPrice(id) * n; if (g.state.gold < cost) return { ok: false, msg: 'سکه‌ی کافی نداری 🪙' };
    if (it.kind === 'ammo') { g.state.gold -= cost; g.state.ammo[id === 'chainShot' ? 'chain' : 'color'] += n; g.audio.play('buy'); return { ok: true, msg: `${it.icon} ×${fa(n)} خریدی` }; }
    if (g.cargoUsed() + n > g.cargoMax()) return { ok: false, msg: 'انبار کشتی جا ندارد 📦' };
    g.state.gold -= cost; g.addItem(id, n, false); g.audio.play('buy');
    return { ok: true, msg: `${it.icon} ${it.name} ×${fa(n)} خریدی` };
  }
  sell(id, n = 1) {
    const g = this.g; const it = ITEMS[id]; if (!it || it.kind === 'quest') return { ok: false, msg: 'این را نمی‌شه فروخت' };
    if (!this.inPort()) return { ok: false, msg: 'فقط در بندر می‌شه فروخت' };
    if ((g.state.inv[id] || 0) < n) return { ok: false, msg: 'به این تعداد نداری' };
    const gain = g.market.sellPrice(id) * n; g.removeItem(id, n); g.state.gold += gain; g.state.stats.sold += n; g.state.stats.earned += gain; g.audio.play('sell');
    g.sys.quests?.onEvent?.('sell', id); g.sys.progress?.check?.();
    return { ok: true, msg: `+${fa(gain)} 🪙` };
  }
  // ----- shipyard -----
  buyShip(type) {
    const g = this.g; const d = SHIPS[type]; if (!d) return { ok: false }; if (g.state.ships[type]) return { ok: false, msg: 'این کشتی را داری' };
    if (!this.inPort()) return { ok: false, msg: 'باید در بندر باشی' };
    if (g.state.gold < d.price) return { ok: false, msg: 'سکه‌ی کافی نداری 🪙' };
    g.state.gold -= d.price; g.state.ships[type] = defaultShipData(type); g.audio.play('buy');
    this.selectShip(type); g.ui.hud?.banner?.(`⛵ ${d.name}`, 'کشتی جدید مال توست!'); g.sys.progress?.check?.();
    return { ok: true, msg: `${d.name} خریداری شد!` };
  }
  selectShip(type) {
    const g = this.g; if (!g.state.ships[type]) return { ok: false, msg: 'این کشتی را نداری' };
    if (!this.inPort()) return { ok: false, msg: 'باید در بندر باشی' };
    const P = g.port(); const m = P ? P.mooringFor(type) : { x: g.ship.pos.x, z: g.ship.pos.z, heading: g.ship.heading };
    g.state.ships[g.state.ship].hp = Math.round(g.ship.hp);
    g.spawnPlayerShip(type, m); g.ship.anchored = true; g.audio.play('anchor');
    return { ok: true, msg: `${SHIPS[type].name} آماده است` };
  }
  upgradePrice(key) { const lvl = this.g.state.ships[this.g.state.ship].upgrades[key] || 0; return lvl >= 3 ? null : UPGRADES[key].prices[lvl]; }
  buyUpgrade(key) {
    const g = this.g; const sd = g.state.ships[g.state.ship]; const lvl = sd.upgrades[key] || 0; if (lvl >= 3) return { ok: false, msg: 'حداکثر سطح است ⭐' };
    if (!this.inPort()) return { ok: false, msg: 'باید در بندر باشی' };
    const price = UPGRADES[key].prices[lvl]; if (g.state.gold < price) return { ok: false, msg: 'سکه‌ی کافی نداری 🪙' };
    g.state.gold -= price; sd.upgrades[key] = lvl + 1; g.audio.play('unlock');
    const s = g.ship; s.upgrades = sd.upgrades; const ratio = s.hp / s.maxHp; s.maxHp = Math.round(s.def.hp * (1 + 0.22 * (sd.upgrades.hull || 0))); s.hp = Math.round(s.maxHp * ratio); s.reloadTime = g.reloadTime();
    if (key === 'lantern') g.sys.lights?.refresh?.();
    g.sys.quests?.onEvent?.('upgrade', key);
    return { ok: true, msg: `${UPGRADES[key].icon} ${UPGRADES[key].name} سطح ${fa(lvl + 1)}` };
  }
  setCustom(part, value) {
    const g = this.g; const sd = g.state.ships[g.state.ship];
    const valid = { hull: HULL_COLORS, sail: SAIL_COLORS, flag: FLAGS, figure: FIGUREHEADS }[part]; if (!valid?.some((v) => v.id === value)) return { ok: false };
    sd.custom[part] = value; sd.hp = Math.round(g.ship.hp);
    g.spawnPlayerShip(g.state.ship, { x: g.ship.pos.x, z: g.ship.pos.z, heading: g.ship.heading }); g.ship.anchored = true; g.audio.play('click');
    return { ok: true };
  }
  repairCost() { const s = this.g.ship; return Math.ceil((s.maxHp - s.hp) * 1.1); }
  repair() {
    const g = this.g; const c = this.repairCost(); if (c <= 0) return { ok: false, msg: 'کشتی سالم است ✨' };
    if (!this.inPort()) return { ok: false, msg: 'باید در بندر باشی' };
    if (g.state.gold < c) return { ok: false, msg: 'سکه‌ی کافی نداری 🪙' };
    g.state.gold -= c; g.ship.hp = g.ship.maxHp; g.audio.play('unlock'); return { ok: true, msg: 'کشتی مثل روز اول شد! 🔨' };
  }
  shipList() { return SHIP_ORDER.map((t) => ({ type: t, ...SHIPS[t], owned: !!this.g.state.ships[t], current: this.g.state.ship === t })); }
  // ----- tavern -----
  tavernCandidates() {
    const g = this.g; const day = g.state.world.day || 1; const r = rng(day * 131 + g.state.crew.length * 17);
    const roles = Object.keys(CREW_ROLES); const out = [];
    const free = roles.filter((ro) => !g.state.crew.some((c) => c.role === ro)); const pool = free.length ? free : roles;
    for (let i = 0; i < 3; i++) { const role = pool[(Math.floor(r() * pool.length) + i) % pool.length]; const level = 1 + Math.floor(r() * 3); out.push({ role, name: CREW_NAMES[Math.floor(r() * CREW_NAMES.length)], level, cost: 120 + level * 90 }); }
    return out;
  }
  hire(i) {
    const g = this.g; const c = this.tavernCandidates()[i]; if (!c) return { ok: false };
    if (g.state.crew.some((m) => m.role === c.role)) return { ok: false, msg: `${CREW_ROLES[c.role].name} داری! اول قبلی را مرخص کن` };
    if (g.state.gold < c.cost) return { ok: false, msg: 'سکه‌ی کافی نداری 🪙' };
    g.state.gold -= c.cost; g.state.crew.push({ id: Date.now() % 1e9, role: c.role, name: c.name, level: c.level, xp: 0 }); g.audio.play('buy');
    g.ship.reloadTime = g.reloadTime(); g.sys.crew?.refresh?.(); g.sys.progress?.check?.();
    return { ok: true, msg: `${CREW_ROLES[c.role].icon} ${c.name} به خدمه پیوست!` };
  }
  dismiss(id) { const g = this.g; g.state.crew = g.state.crew.filter((c) => c.id !== id); g.ship.reloadTime = g.reloadTime(); g.sys.crew?.refresh?.(); return { ok: true, msg: 'خداحافظ رفیق! 👋' }; }
  buyPet(id) {
    const g = this.g; const p = PETS[id]; if (!p) return { ok: false };
    if (g.state.pet === id) return { ok: false, msg: 'همین الان همراه توست 🐾' };
    if (id === 'monkey' && !g.state.story.flags.monkeyPiece) return { ok: false, msg: 'میمون‌ها فقط با دوستان شاه میمون‌ها میان! 🐒' };
    const owned = (g.state.petsOwned ||= []).includes(id); // a pet bought once stays yours: switching back is free
    if (!owned && g.state.gold < p.price) return { ok: false, msg: 'سکه‌ی کافی نداری 🪙' };
    if (!owned) { g.state.gold -= p.price; g.state.petsOwned.push(id); }
    g.state.pet = id; g.sys.pets?.refresh?.(); g.audio.play('buy');
    return { ok: true, msg: owned ? `${p.icon} ${p.name} دوباره همراهت شد!` : `${p.icon} ${p.name} حیوان خانگی کشتی شد!` };
  }
  // ----- museum -----
  donate(id) {
    const g = this.g; const it = ITEMS[id]; if (!it?.museum) return { ok: false, msg: 'این برای موزه مناسب نیست' };
    if (g.state.museum[id]) return { ok: false, msg: 'این در موزه هست' }; if (!g.removeItem(id, 1)) return { ok: false, msg: 'این را نداری' };
    g.state.museum[id] = Date.now(); const gold = Math.round(it.value * 0.4), xp = Math.round(it.value * 0.6 + 30);
    g.addGold(gold, false); g.addXP(xp); g.audio.play('achievement'); g.sys.museum?.refresh?.(); g.sys.progress?.check?.();
    return { ok: true, msg: `🏛️ ${it.name} در موزه قرار گرفت! +${fa(gold)} 🪙 +${fa(xp)} تجربه` };
  }
  // ----- items -----
  useItem(id) {
    const g = this.g; const it = ITEMS[id]; if (!it || !(g.state.inv[id] > 0)) return { ok: false, msg: 'این را نداری' };
    const s = g.ship;
    if (it.kind === 'food' || id === 'repairKit') { if (s.hp >= s.maxHp) return { ok: false, msg: 'کشتی سالم است ✨' }; g.removeItem(id, 1); s.hp = Math.min(s.maxHp, s.hp + it.heal); g.audio.play(id === 'repairKit' ? 'unlock' : 'eat'); return { ok: true, msg: id === 'repairKit' ? `🧰 کشتی تعمیر شد (+${fa(it.heal)})` : `🍲 خدمه سیر شدند و کشتی را وصله کردند (+${fa(it.heal)})` }; }
    if (it.kind === 'fish') {
      const cook = g.state.crew.find((c) => c.role === 'cook') || g.inInterior;
      if (cook) { g.removeItem(id, 1); g.addItem('meal', 1, false); g.audio.play('eat'); return { ok: true, msg: '🍳 آشپز یک غذای دریایی خوشمزه پخت! 🍲' }; }
      if (s.hp >= s.maxHp) return { ok: false, msg: 'برای پختن، آشپز استخدام کن 🍳' };
      g.removeItem(id, 1); s.hp = Math.min(s.maxHp, s.hp + (it.heal || 5)); g.audio.play('eat'); return { ok: true, msg: `🐟 ماهی خورده شد (+${fa(it.heal || 5)})` };
    }
    return { ok: false, msg: 'این وسیله قابل استفاده نیست' };
  }
}
