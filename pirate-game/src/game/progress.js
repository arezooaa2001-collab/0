// Progression: island discovery, achievements, daily rewards, step-by-step tutorial, parrot chatter.
import { ACHIEVEMENTS, ISLANDS, PARROT_LINES, TIPS, ITEMS, CREW_ROLES } from '../world/data.js';

function fa(n) { return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]); }
const pickLine = (k) => { const l = PARROT_LINES[k]; return l ? l[Math.floor(Math.random() * l.length)] : ''; };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const DAILY = [{ gold: 60 }, { gold: 90, items: { bait: 5 } }, { gold: 120, items: { chainShot: 3 } }, { gold: 160, items: { meal: 2 } }, { gold: 200, items: { colorShot: 3 } }, { gold: 260, items: { repairKit: 1 } }, { gold: 400, items: { ruby: 1, sapphire: 1 } }];

// tutorial steps: { text, target (touch button id), mode, done(game) }
const TUTORIAL = [
  { text: 'سلام ناخدا {name}! من {parrot} هستم 🦜 با جوی‌استیک سمت چپ راه برو.', target: null, mode: 'foot', done: (g) => g.player.speed > 1.5 && (g._tutMove = (g._tutMove || 0) + 1) > 40 },
  { text: 'انگشتت رو روی صفحه بکش تا دوربین بچرخه 🎥 با دو انگشت زوم کن.', target: null, mode: 'foot', done: (g) => (g._tutLook = (g._tutLook || 0) + Math.abs(g.cameraCtl.yaw - (g._tutYaw ?? (g._tutYaw = g.cameraCtl.yaw)))) > 1.2 || g.tutT > 14 },
  { text: 'برای پریدن دکمه‌ی 🦘 رو بزن!', target: 'jump', mode: 'foot', done: (g) => !g.player.onGround || g.tutT > 12 },
  { text: 'ناخدا بهرام توی خونه‌اش منتظرته. دنبال فلش قطب‌نما برو 🧭', target: null, mode: 'foot', done: (g) => g.state.story.step > 0 || g.state.story.chapter > 1 },
  { text: 'حالا سوار کشتی شو! برو ته اسکله و ✋ رو بزن.', target: 'interact', mode: 'foot', done: (g) => g.mode === 'ship' },
  { text: 'با جوی‌استیک کشتی رو بچرخون. ⛵ بادبان‌ها رو باز و بسته می‌کنه.', target: 'sail', mode: 'ship', done: (g) => Math.abs(g.ship.speed) > 4 },
  { text: 'پرچم بالای دکل جهت باد رو نشون میده. با باد موافق تندتر میری! 🌬️', target: null, mode: 'ship', done: (g) => g.tutT > 9 },
  { text: 'نزدیک جزیره ⚓ لنگر بنداز و با 🚣 پیاده شو.', target: 'anchor', mode: 'ship', done: (g) => g.mode === 'foot' },
  { text: 'روی ضربدر قرمز ⛏️ حفاری کن تا گنج پیدا کنی!', target: 'dig', mode: 'foot', done: (g) => g.state.stats.digs > 0 },
];

export class Progress {
  constructor(game) { this.name = 'progress'; this.game = game; this.chatT = 40; this.checkT = 0; this.stormT = 0; this.tutStep = -1; }
  onStart(isNew) {
    const g = this.game;
    if (isNew || !g.state.tutorial.done) { this.tutStep = g.state.tutorial.step || 0; g.tutT = 0; this.showTut(); }
    // the daily-reward popup: a stale timer from an earlier game never fires into this one, and it is only offered
    // if the reward is still unclaimed when the timer fires (the pause menu can claim it in the meantime)
    const gen = this.gen = (this.gen || 0) + 1; this.pendingDaily = false;
    if (this.dailyAvailable()) setTimeout(() => { if (gen === this.gen) this.offerDaily(); }, isNew ? 60000 : 2500);
  }
  offerDaily() {
    const g = this.game; if (!this.dailyAvailable() || g.mode === 'title' || g.mode === 'loading') { this.pendingDaily = false; return; }
    // never over a menu, a dialog, a cutscene or a ride (paraglider, zipline...): wait for plain play
    if (!g.ui.menus?.isOpen?.() && !g.ui.map?.isOpen && !g.ui.dialog?.isOpen && !g.locks && (g.mode === 'foot' || g.mode === 'ship' || g.mode === 'interior')) { this.pendingDaily = false; g.ui.menus?.open?.('daily'); }
    else this.pendingDaily = true;
  }
  cancel() { this.gen = (this.gen || 0) + 1; this.pendingDaily = false; }
  reset() { this.tutStep = 0; }
  // ---------- tutorial ----------
  showTut() {
    const g = this.game; const s = TUTORIAL[this.tutStep];
    if (!s) { g.state.tutorial.done = true; g.ui.hud?.hint?.(null); return; }
    const el = s.target ? g.touch.els?.[s.target] : null;
    g.ui.hud?.hint?.(s.text.replace('{name}', g.state.name).replace('{parrot}', g.state.parrotName), el || null);
  }
  skipTutorial() { this.game.state.tutorial.done = true; this.tutStep = TUTORIAL.length; this.game.ui.hud?.hint?.(null); }
  updateTut(dt) {
    const g = this.game; if (g.state.tutorial.done || this.tutStep < 0) return;
    const s = TUTORIAL[this.tutStep]; if (!s) return;
    if (g.ui.dialog?.isOpen || g.ui.menus?.isOpen?.()) return;
    g.tutT = (g.tutT || 0) + dt;
    const modeOk = s.mode === 'foot' ? g.mode === 'foot' || g.mode === 'interior' : g.mode === s.mode;
    if (!modeOk && !s.done(g)) { if (!this.hiddenHint) { this.hiddenHint = true; g.ui.hud?.hint?.(null); } return; }
    if (this.hiddenHint) { this.hiddenHint = false; this.showTut(); }
    if (s.done(g)) { this.tutStep++; g.state.tutorial.step = this.tutStep; g.tutT = 0; g.audio.play('click'); this.showTut(); }
  }
  // ---------- daily ----------
  dailyAvailable() { return this.game.state.daily.last !== today(); }
  claimDaily() {
    const g = this.game; const D = g.state.daily; if (!this.dailyAvailable()) return { ok: false, msg: 'جایزه‌ی امروز را گرفته‌ای! فردا برگرد 🌅' };
    const y = new Date(); y.setDate(y.getDate() - 1); const yest = `${y.getFullYear()}-${y.getMonth() + 1}-${y.getDate()}`;
    D.streak = D.last === yest ? D.streak + 1 : 1; D.last = today();
    const r = DAILY[(D.streak - 1) % DAILY.length]; g.addGold(r.gold);
    for (const [id, n] of Object.entries(r.items || {})) { if (id === 'chainShot') g.state.ammo.chain += n; else if (id === 'colorShot') g.state.ammo.color += n; else g.addItem(id, n, false); }
    g.audio.play('achievement'); this.check(); g.save('auto');
    return { ok: true, gold: r.gold, items: r.items || {}, streak: D.streak };
  }
  dailyTable() { return DAILY; }
  // ---------- achievements ----------
  unlock(id) {
    const g = this.game; if (g.state.ach[id]) return; const a = ACHIEVEMENTS.find((x) => x.id === id); if (!a) return;
    g.state.ach[id] = Date.now(); g.audio.play('achievement'); g.ui.hud?.toast?.(`🏆 دستاورد: ${a.name}`, 'gold'); g.addXP(40);
  }
  check() {
    const g = this.game; const S = g.state; const st = S.stats; const found = Object.keys(S.found).length;
    const c = (id, cond) => { if (cond && !S.ach[id]) this.unlock(id); };
    c('firstTreasure', st.treasures >= 1); c('treasure10', st.treasures >= 10); c('firstFish', st.fish >= 1); c('fish20', st.fish >= 20);
    c('firstWin', st.enemies >= 1); c('win10', st.enemies >= 10); c('bosses', st.bosses >= 3);
    c('explore10', found >= 10); c('exploreAll', ISLANDS.filter((i) => !i.hidden).every((i) => S.found[i.id]));
    c('gold1k', S.gold >= 1000); c('gold10k', S.gold >= 10000); c('newShip', Object.keys(S.ships).length >= 2); c('goldenShip', !!S.ships.golden);
    c('fullCrew', Object.keys(CREW_ROLES).every((r) => S.crew.some((m) => m.role === r))); c('museum5', Object.keys(S.museum).length >= 5);
    c('chapter5', S.story.chapter > 5); c('story', !!S.story.flags.finished); c('photo5', Object.keys(S.story.flags.photos || {}).length >= 5);
    c('daily3', S.daily.streak >= 3); c('dive', (st.dives || 0) >= 1 || !!g.sys.treasure?.sunken?.some((x) => S.opened[x.id])); c('dance', (st.beachDance || 0) >= 1); // dive: underwater chests only, not cave chests or the altar
    c('goldfish', (S.inv.goldfish || 0) > 0 || (st.goldfish || 0) > 0);
  }
  // ---------- discovery ----------
  discover(isl) {
    const g = this.game; const S = g.state; if (S.found[isl.id]) return; S.found[isl.id] = Date.now();
    g.audio.play('unlock'); g.ui.hud?.banner?.(`🏝️ ${isl.name}`, 'جزیره‌ی تازه کشف شد!'); g.addXP(35);
    g.sys.quests?.onEvent?.('discover', isl.id); this.check();
  }
  onLevel() { this.check(); }
  // ---------- update ----------
  update(dt) {
    const g = this.game; if (g.mode === 'title') return; const S = g.state;
    this.updateTut(dt);
    // discovery
    const p = g.mode === 'ship' ? g.ship.pos : g.player.pos;
    if (!g.inInterior) for (const isl of g.islands) { if (S.found[isl.id] || (isl.hidden && !isl.revealed)) continue; if (Math.hypot(p.x - isl.x, p.z - isl.z) < isl.r + 170) this.discover(isl); }
    // special achievements
    if (g.mode === 'ship' && g.sky.night > 0.7 && Math.abs(g.ship.speed) > 4) this.unlock('nightSail');
    if (g.mode === 'ship' && g.weather.storm > 0.7) this.stormT += dt; else if (this.stormT > 45 && g.weather.storm < 0.2) { this.unlock('storm'); this.stormT = 0; }
    if (g.player.char.anim === 'dance' && g.mode === 'foot' && g.world.surfaceAt(g.player.pos.x, g.player.pos.z, g.player.pos.y) === 'sand') { if (!S.stats.beachDance) { S.stats.beachDance = 1; this.check(); } }
    // periodic checks
    this.checkT -= dt; if (this.checkT <= 0) { this.checkT = 3; this.check(); if (this.pendingDaily) this.offerDaily(); }
    // parrot chatter
    this.chatT -= dt;
    if (this.chatT <= 0 && !g.ui.dialog?.isOpen) {
      this.chatT = 45 + Math.random() * 50;
      let k = 'idle'; if (g.weather.storm > 0.5) k = 'storm'; else if (g.sky.night > 0.6) k = 'night'; else if (g.sys.combat?.inBattle?.()) k = 'battle'; else if (g.ship.hp < g.ship.maxHp * 0.3) k = 'lowHp'; else if (g.mode === 'foot' && !g.inInterior) k = 'land';
      g.say(Math.random() < 0.25 ? TIPS[Math.floor(Math.random() * TIPS.length)] : pickLine(k), 4.5);
    }
    if (g.ship.hp < g.ship.maxHp * 0.25 && !this.warnedHp) { this.warnedHp = true; g.say(pickLine('lowHp'), 4); }
    if (g.ship.hp > g.ship.maxHp * 0.5) this.warnedHp = false;
  }
  treasureLine() { return pickLine('treasure'); }
}
export { DAILY, TUTORIAL };
void ITEMS; void fa;
