// «مسابقهٔ آیتمی» 🎁: حالت تازه در مرکز حالت‌ها + اصلاح‌گر «جعبه‌های آیتم» برای مسابقه‌های معمولی.
// جعبه‌های «؟» روی مسیر آیتم می‌دهند (هرچه عقب‌تر، قوی‌تر)؛ بازیکن با R / LT / دکمهٔ لمسی و رقبا با هوش ساده بر اساس منش استفاده می‌کنند.
// اثرها فقط وقتی روی رقیب اعمال می‌شوند که روی زمین و بیرون از پرش باشد (تا برنامهٔ پرش خلبان‌های فیزیکی درست بماند)؛
// وگرنه چند لحظه در صف می‌ماند. کُندی رقبای فیزیکی از راه ضریب mods.speed (همراه کش‌سانی) و گیجی از stumbleT است.
// API: game.items = { active, use(), give(id, who?), racers, hit(target, kind, src) } · آمار: itemsUsed, itemHits, itemBlocks, itemraceWins
import * as THREE from 'three';
import { ITEMS, ITEM_BY_ID, TUNE, rankFrac, rollItem, placeBoxes, portalTarget, STYLE, reactDelay, botWants, LINES } from './items-data.js';
import { ItemFx, sfx } from './items-fx.js';
import { ItemHud } from './items-hud.js';
import { PERSONA_KIND } from './social-data.js';
import { MODIFIERS } from './progression-data.js';
import { anchorWorld } from './level.js';
import { fa, faNum, clamp } from './util.js';

const V3 = THREE.Vector3;
const MODE_DEF = {
  name: 'مسابقهٔ آیتمی',
  desc: 'جعبه‌های «؟» را بگیر و با ده آیتم عجیب رقبا را غافل‌گیر کن؛ آن‌ها هم بیکار نمی‌نشینند! هرچه عقب‌تر باشی، آیتم‌های قوی‌تری می‌گیری.',
  icon: '🎁',
  unlockStars: 8,
  lengthMul: 1.2,
  // مسیر کمی آسان‌تر از مرحلهٔ فعلی تا شلوغی آیتم‌ها لذت‌بخش بماند
  level: (m) => clamp(Math.round(m.baseLevel() * 0.6), 6, 180),
};
// اصلاح‌گر (فهرست MODIFIERS در فروشگاه اصلاح‌گرها؛ همان قیمت و ضریب سکهٔ بقیه)
const MUTATOR = { id: 'items', name: 'جعبه‌های آیتم', desc: 'جعبه‌های «؟» روی مسیر پخش می‌شوند و همه — حتی رقبا — با آیتم به هم می‌زنند.', icon: '🎁', price: 350, coinMult: 1.1 };
const SAFE_KIN = new Set(['run', 'prejump', 'ride', 'next']);
const UNSTABLE = new Set(['crumble', 'bounce', 'blink']);
const TIMERS = ['bubble', 'freezeT', 'honeyT', 'inkT', 'thunderT', 'stunT', 'blindT', 'graceT', 'fireT', 'dizzyT'];
const _a = new V3(), _b = new V3(), _qi = new THREE.Quaternion(), _w = { x: 0, y: 0, z: 0 };

export function install(game) {
  const race = new ItemRace(game);
  game.items = race;
  if (game.modes) {
    game.modes.register('itemrace', MODE_DEF, () => race.modeHooks());
    // در مرکز حالت‌ها به ترتیب ستارهٔ لازم: بعد از دوئل (۵ ستاره)
    const o = game.modes.order, at = o.indexOf('duel');
    if (at >= 0) { o.splice(o.indexOf('itemrace'), 1); o.splice(at + 1, 0, 'itemrace'); }
  }
  if (!MODIFIERS.some((m) => m.id === MUTATOR.id)) MODIFIERS.push(MUTATOR);
  // حالت و اصلاح‌گر هر دو از همین رویدادها می‌آیند (حالت‌ها قبل از این ماژول نصب شده‌اند و cleanup را خودشان صدا می‌زنند)
  game.on('prepare', (L, extra) => race.onPrepare(L, extra));
  game.on('raceStart', () => race.active && race.start());
  game.on('frame', (dt, realDt, st) => race.active && race.frame(dt, realDt, st));
  game.on('fall', () => race.active && race.clearEffects(race.me));
  game.on('finishing', (ctx) => race.active && race.mutator && race.finishing(ctx));
  game.on('leave', () => race.stop());
  game.on('menu', () => race.stop());
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyR' || e.repeat || !race.active || game.state !== 'play' || game.ui.chatOpen) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    race.use();
  });
}

class ItemRace {
  constructor(game) {
    this.g = game;
    this.active = false;
    this.racers = [];
    this.hud = null;
  }

  // ---------- چرخهٔ مسابقه ----------
  modeHooks() {
    return { finishing: (ctx) => this.finishing(ctx), cleanup: () => this.stop() };
  }
  onPrepare(L, extra) {
    this.stop(false); // ضریب سرعت را اصلاح‌گرهای همین مرحله تازه تنظیم کرده‌اند
    const g = this.g;
    const kind = (extra && extra.kind) || 'normal';
    const mode = kind === 'itemrace';
    const mut = !mode && (g.extras.activeMods || []).includes(MUTATOR.id) && kind !== 'split' && !g.tutorial;
    if (mode || mut) this.begin(L, mut);
  }
  begin(L, mutator) {
    const g = this.g;
    this.active = true;
    this.mutator = mutator;
    this.L = L;
    this.fx = new ItemFx(g);
    if (!this.hud) this.hud = new ItemHud(g, () => this.use());
    this.boxes = placeBoxes(L).map((b) => ({ ...b, taken: false, respawn: 0, pop: 1 }));
    this.fx.buildBoxes(this.boxes);
    // جعبه‌های قدرت معمولی در این مسابقه غیرفعال‌اند تا با جعبه‌های «؟» قاطی نشوند
    for (const b of g.course.pw.powerups) { b.taken = true; b.respawn = 1e9; }
    this.rockets = [];
    this.honey = [];
    this.thunderCd = 0;
    this.stats = { used: 0, hits: 0, taken: 0, blocked: 0, stolen: 0, lost: 0 };
    this.chatT = 0;
    this.decideT = 0;
    this.rankT = 0;
    this.t = 0;
    this.padPrev = false;
    this.hudItem = null;
    this.placeT = 0;
    this.ended = false;
    this.needPlace = g.isTouch;
    this.baseSpeedMod = g.player.mods.speed;
    // دونده‌ها: بازیکن + رقبای در مسابقه
    const mk = (bot) => ({
      id: bot ? bot.persona.id : 'me', bot, kind: !bot ? 'player' : bot.pilot ? 'phys' : 'kin',
      style: bot ? STYLE[PERSONA_KIND[bot.persona.id]] || 'random' : null,
      item: null, roll: 0, rollPick: null, held: 0, useAt: 0,
      bubble: 0, freezeT: 0, honeyT: 0, inkT: 0, thunderT: 0, stunT: 0, blindT: 0, graceT: 0, fireT: 0, dizzyT: 0,
      pend: null, mul: 1, rank: 1, fxT: 0, stKey: '',
    });
    this.me = mk(null);
    this.racers = [this.me, ...g.bots.bots.filter((b) => !b.out).map(mk)];
    this.order = this.racers.slice();
    this.patchBots(g.bots);
    this.hud.show(true);
    this.refreshHud();
  }
  start() {
    const g = this.g;
    this.hud.place();
    g.ui.toast(g.isTouch ? '🎁 از جعبه‌های «؟» آیتم بگیر و با دکمهٔ آیتم استفاده کن!' : '🎁 از جعبه‌های «؟» آیتم بگیر و با R استفاده کن!', 'gold');
  }
  stop(restore = true) {
    if (!this.active) return;
    const g = this.g;
    this.active = false;
    this.unpatchBots();
    if (this.fx) { this.fx.dispose(); this.fx = null; }
    this.hud.show(false);
    for (const r of this.racers) if (r.bot) this.tagStatus(r, '');
    if (restore && g.player) g.player.mods.speed = this.baseSpeedMod ?? 1;
    this.racers = [];
    this.order = [];
    this.rockets = [];
    this.honey = [];
  }

  // کُندی رقبا: بعد از کش‌سانی، ضریب آیتم‌ها هم ضرب شود (فقط روی زمین و بیرون از پرش، مثل خود کش‌سانی)
  patchBots(bots) {
    const race = this;
    const orig = bots.updateRubber;
    this.patched = bots;
    bots.updateRubber = function (dt) {
      orig.call(this, dt);
      for (const r of race.racers) {
        const b = r.bot;
        if (!b) continue;
        if (b.pilot) {
          const pl = b.pilot.pl;
          if (pl.grounded && !(b.pilot.ps && b.pilot.ps.going)) pl.mods.speed = b.rubber * r.mul;
        } else if (b.baseSpeed) b.speed = b.baseSpeed * b.rubber * r.mul;
      }
    };
  }
  unpatchBots() {
    if (this.patched) delete this.patched.updateRubber; // برگشت به متد کلاس
    this.patched = null;
  }

  // ---------- وضعیت دونده‌ها ----------
  pos(r) { return r.bot ? r.bot.pos : this.g.player.pos; }
  prog(r) {
    const g = this.g;
    if (!r.bot) return g.finished ? 1e6 - g.raceTime : g.bots.playerProgress(g.player.lastGround ? g.player.lastGround.p : null);
    return r.bot.progress;
  }
  done(r) { return r.bot ? r.bot.finished || r.bot.out : this.g.finished; }
  alive(r) {
    const g = this.g, b = r.bot;
    if (!b) return !g.finished && !g.respawning && g.player.char.root.visible !== false;
    if (b.out || b.finished || !b.char.root.visible) return false;
    return b.pilot ? b.pilot.phase === 'route' || b.pilot.phase === 'assist' : b.mode !== 'respawn' && b.mode !== 'fall';
  }
  // روی زمین و آزاد (اثرها فقط این‌جا اعمال می‌شوند)
  safe(r) {
    const b = r.bot;
    if (!b) {
      const pl = this.g.player;
      return pl.grounded && !pl.busy && !pl.frozen && !this.g.respawning && !!pl.groundCol && !!pl.groundCol.p;
    }
    if (b.pilot) {
      const P = b.pilot, pl = P.pl;
      return P.phase === 'route' && pl.grounded && !pl.busy && !(P.ps && P.ps.going);
    }
    return SAFE_KIN.has(b.mode);
  }
  nextAhead(r) {
    const p = this.prog(r);
    let best = null, bp = Infinity;
    for (const o of this.racers) {
      if (o === r || !this.alive(o)) continue;
      const q = this.prog(o);
      if (q > p && q < bp) { bp = q; best = o; }
    }
    return best;
  }
  nextBehind(r) {
    const p = this.prog(r);
    let best = null, bp = -Infinity;
    for (const o of this.racers) {
      if (o === r || !this.alive(o)) continue;
      const q = this.prog(o);
      if (q <= p && q > bp) { bp = q; best = o; }
    }
    return best;
  }
  dist(a, b) { return this.pos(a).distanceTo(this.pos(b)); }
  updateRanks() {
    const o = this.order;
    o.sort((a, b) => this.prog(b) - this.prog(a));
    for (let i = 0; i < o.length; i++) o[i].rank = i + 1;
  }

  // ---------- هر فریم ----------
  frame(dt, realDt, st) {
    const fx = this.fx;
    if (!fx) return;
    const g = this.g;
    const playing = st === 'play' && !g.finished;
    this.t += playing ? dt : 0;
    for (const b of this.boxes) {
      if (b.taken && playing) { b.respawn -= dt; if (b.respawn <= 0) { b.taken = false; b.pop = 0; } }
      if (!b.taken && b.pop < 1) b.pop = Math.min(1, b.pop + realDt * 2.5);
    }
    fx.updateBoxes(this.boxes, g.t);
    fx.update(st === 'paused' ? 0 : realDt);
    if (g.finished && !this.ended) {
      this.ended = true;
      fx.hideTransient();
      this.rockets.length = 0;
      this.honey.length = 0;
      this.hud.warn(null);
      this.hud.ink(0);
    }
    // دکمهٔ لمسی: بعد از نمایش دکمه‌ها و هر چند ثانیه (چیدمان یا اندازهٔ دکمه‌ها ممکن است عوض شده باشد)
    if (g.isTouch && !document.getElementById('touch').hidden && (this.needPlace || (this.placeT = (this.placeT || 0) - realDt) <= 0)) {
      this.needPlace = false;
      this.placeT = 2;
      this.hud.place();
    }
    if (!playing) return;
    this.thunderCd -= dt;
    this.rankT -= dt;
    if (this.rankT <= 0) { this.rankT = 0.25; this.updateRanks(); }
    this.pickups();
    for (const r of this.racers) this.tickRacer(r, dt);
    this.updateRockets(dt);
    this.updateHoney(dt);
    this.decideT -= dt;
    if (this.decideT <= 0) { this.decideT = 0.25; for (const r of this.racers) if (r.bot) this.botThink(r); }
    this.pollPad();
    this.refreshHud();
  }

  pickups() {
    const R2 = TUNE.boxRadius * TUNE.boxRadius;
    for (const b of this.boxes) {
      if (b.taken) continue;
      for (const r of this.racers) {
        if (r.item || r.roll > 0 || !this.alive(r)) continue;
        const p = this.pos(r);
        const dx = b.x - p.x, dy = b.y - (p.y + 1), dz = b.z - p.z;
        if (dx * dx + dy * dy + dz * dz > R2) continue;
        b.taken = true;
        b.respawn = TUNE.boxRespawn;
        this.fx.boxBurst(b);
        this.startRoll(r);
        break;
      }
    }
  }
  startRoll(r) {
    const n = this.order.length;
    const solo = this.racers.every((o) => o === r || this.done(o));
    r.rollPick = rollItem(rankFrac(r.rank, n), Math.random, { solo, thunderCd: this.thunderCd > 0 });
    r.roll = TUNE.rollTime;
    r.held = 0;
    if (!r.bot) {
      this.rollTick = 0;
      this.rollK = 0;
      sfx(this.g.audio, 'tick');
      this.g.haptic(15);
    }
  }
  tickRacer(r, dt) {
    const g = this.g;
    // قرعه
    if (r.roll > 0) {
      r.roll -= dt;
      if (!r.bot) this.rouletteFrame(dt);
      if (r.roll <= 0) {
        r.item = r.rollPick;
        r.rollPick = null;
        if (r.bot) r.useAt = this.t + reactDelay(r.style);
        else {
          const it = ITEM_BY_ID[r.item];
          this.hud.got();
          this.hud.name(`${it.icon} ${it.name}`);
          sfx(g.audio, 'got');
          // بار اولِ هر آیتم: توضیح کوتاهش
          const d = g.save.data, seen = (d.itemsSeen = Array.isArray(d.itemsSeen) ? d.itemsSeen : []);
          if (!seen.includes(it.id)) { seen.push(it.id); g.save.save(); g.ui.hint(`${it.icon} <b>${it.name}</b> — ${it.desc}`, 5); }
        }
      }
    }
    if (r.item) r.held += dt;
    for (const k of TIMERS) if (r[k] > 0) r[k] -= dt;
    if (!this.alive(r)) {
      // افتاد یا رسید: اثرهای بد پاک شوند
      if (r.freezeT > 0 || r.honeyT > 0 || r.inkT > 0 || r.pend) this.clearEffects(r);
    } else if (r.pend) {
      r.pend.t -= dt;
      if (r.pend.t <= 0) r.pend = null;
      else if (this.safe(r)) { const p = r.pend; r.pend = null; this.apply(r, p.kind, p.src); }
    }
    let mul = 1;
    if (r.freezeT > 0) mul *= TUNE.freezeSlow;
    if (r.honeyT > 0) mul *= TUNE.honeySlow;
    if (r.inkT > 0) mul *= TUNE.inkSlow;
    if (r.thunderT > 0) mul *= TUNE.thunderSlow;
    if (r.stunT > 0) mul *= 0.2; // گیجی رقبای ساده (بدون فیزیک)
    r.mul = mul;
    if (!r.bot) {
      const pl = g.player, want = this.baseSpeedMod * mul;
      if (pl.mods.speed !== want) pl.mods.speed = want;
      this.routeIdx(r); // آخرین اندیس مسیرِ شناخته‌شده (روی میان‌بر مخفی هم معتبر بماند)
    }
    // جلوه‌های روی بدن
    const p = this.pos(r);
    const vis = r.bot ? r.bot.char.root.visible : true;
    this.fx.setBubble(r.id, r.bubble > 0 && vis && !this.done(r), p);
    const tick = (r.fxT -= dt) <= 0;
    if (tick) r.fxT = 0.12;
    if (tick && vis) {
      if (r.freezeT > 0) this.fx.frost(p, 3);
      if (r.honeyT > 0) g.particles.norm.spawn(p.x, p.y + 0.15, p.z, 0, -0.2, 0, 0.6, 0.22, 0.1, 1, 0.65, 0.1, 0.9, 1, 2);
      if (r.fireT > 0) { this.fx.flames(p); this.fx.flames(p); }
      if (r.inkT > 0 || (!r.bot && r.blindT > 0)) g.particles.norm.spawn(p.x, p.y + 1.6, p.z, 0, 0.3, 0, 0.6, 0.3, 0.6, 0.15, 0.05, 0.22, 0.7, -0.3, 2);
    }
    if (tick) {
      // نشان وضعیت‌ها (هر ۰٫۱۲ ثانیه): بالای سر رقیب یا کنار خانهٔ آیتم بازیکن
      if (r.bot) this.tagStatus(r, this.statusOf(r));
      else this.hud.setStatus(this.statusOf(r).replace('🎁', '').trim());
    }
    if (r.dizzyT > 0 && vis) this.fx.dizzy(p, this.t);
  }
  clearEffects(r) {
    r.freezeT = r.honeyT = r.inkT = r.thunderT = r.stunT = r.blindT = r.dizzyT = 0;
    r.pend = null;
    r.mul = 1;
  }
  statusOf(r) {
    let s = '';
    if (r.roll > 0) s += '🎁 ';
    if (r.bubble > 0) s += '🔮 ';
    if (r.freezeT > 0) s += '❄️ ';
    if (r.honeyT > 0) s += '🍯 ';
    if (r.inkT > 0 || r.blindT > 0) s += '🦑 ';
    if (r.dizzyT > 0) s += '💫 ';
    if (r.fireT > 0) s += '🌶️ ';
    return s.trim();
  }
  // نشان وضعیت بالای سر رقیب (کنار برچسب نام)
  tagStatus(r, s) {
    if (s === r.stKey) return;
    r.stKey = s;
    const t = this.g.ui.tags && this.g.ui.tags.get(r.id);
    if (!t) return;
    if (!t.itemsEl) {
      t.itemsEl = document.createElement('div');
      t.itemsEl.className = 'items-tag';
      t.el.insertBefore(t.itemsEl, t.nm);
    }
    t.itemsEl.textContent = s;
    t.itemsEl.hidden = !s;
  }

  // ---------- استفاده از آیتم ----------
  use() {
    const r = this.me;
    if (!this.active || !r || this.g.state !== 'play' || this.g.finished) return false;
    if (!r.item) { this.hud.nope(); return false; }
    return this.useItem(r);
  }
  // برای آزمون و ماژول‌های دیگر: آیتم بده (بدون قرعه)
  give(id, who = 'me') {
    const r = this.racers.find((x) => x.id === who);
    if (!r || !ITEM_BY_ID[id]) return false;
    r.item = id;
    r.roll = 0;
    r.held = 0;
    r.useAt = this.t;
    return true;
  }
  useItem(r) {
    const g = this.g, id = r.item;
    if (!id) return false;
    if (id === 'portal' && !this.safe(r)) { if (!r.bot) { this.hud.nope(); this.hud.name('🌀 اول روی یک سکو بایست'); } return false; }
    r.item = null;
    r.held = 0;
    if (!r.bot) {
      this.stats.used++;
      g.save.stat('itemsUsed', 1);
      this.hud.name('');
    }
    const P = this.pos(r);
    switch (id) {
      case 'rocket': {
        const target = this.nextAhead(r) || this.nextBehind(r);
        const m = target && this.fx.rocketMesh();
        if (!m) { sfx(g.audio, 'fizzle'); g.particles.poof(P, [1, 0.6, 0.3]); break; }
        const yaw = r.bot ? r.bot.yaw : g.player.yaw;
        const rk = { src: r, target, mesh: m, t: 0, pos: new V3(P.x, P.y + 1.4, P.z), vel: new V3(Math.sin(yaw) * 6, 7, Math.cos(yaw) * 6) };
        this.rockets.push(rk);
        sfx(g.audio, 'rocket');
        g.particles.burst(rk.pos, [1, 0.55, 0.2], 18, 4);
        if (!target.bot) sfx(g.audio, 'warn');
        break;
      }
      case 'honey': this.dropHoney(r); break;
      case 'freeze': {
        this.fx.wave(P, '#7fe6ff', TUNE.freezeRadius, 0.7);
        this.fx.frost(P, 40);
        sfx(g.audio, 'freeze');
        for (const o of this.racers) if (o !== r && this.dist(o, r) < TUNE.freezeRadius) this.hit(o, 'freeze', r);
        break;
      }
      case 'shock': {
        this.fx.wave(P, '#ffc93d', TUNE.shockRadius, 0.5);
        g.particles.ring(P, [1, 0.8, 0.3], 40, 9);
        sfx(g.audio, 'shock');
        if (!r.bot) g.rig.shake(0.15);
        for (const o of this.racers) if (o !== r && this.dist(o, r) < TUNE.shockRadius) this.hit(o, 'shock', r);
        break;
      }
      case 'ink': {
        sfx(g.audio, 'ink');
        const p = this.prog(r);
        let any = false;
        for (const o of this.racers) {
          if (o === r || this.prog(o) <= p || this.dist(o, r) > TUNE.inkRange) continue;
          any = true;
          this.fx.inkSplash(this.pos(o));
          this.hit(o, 'ink', r);
        }
        if (!any) this.fx.inkSplash(P);
        break;
      }
      case 'pepper': this.boost(r); break;
      case 'bubble':
        r.bubble = TUNE.bubbleTime;
        sfx(g.audio, 'bubble');
        g.particles.sparkle({ x: P.x, y: P.y + 1, z: P.z }, [0.6, 0.9, 1], 16);
        break;
      case 'heist': {
        let best = null, bd = TUNE.heistRange;
        for (const o of this.racers) { if (o === r || !this.alive(o)) continue; const d = this.dist(o, r); if (d < bd) { bd = d; best = o; } }
        if (!best) { sfx(g.audio, 'fizzle'); break; }
        this.hit(best, 'heist', r);
        break;
      }
      case 'portal': {
        const tg = portalTarget(this.L, this.routeIdx(r));
        if (!tg) { r.item = id; if (!r.bot) { this.hud.nope(); this.hud.name('🌀 جلوتر جای امنی نیست'); } return false; }
        this.teleport(r, tg);
        break;
      }
      case 'thunder': {
        this.thunderCd = TUNE.thunderCooldown;
        sfx(g.audio, 'thunder');
        if (g.world) g.world.flash = g.save.s.reduceMotion ? 0.3 : 0.8;
        const p = this.prog(r);
        for (const o of this.racers) {
          if (o === r || this.prog(o) <= p || !this.alive(o)) continue;
          this.fx.bolt(this.pos(o));
          this.hit(o, 'thunder', r);
        }
        break;
      }
      default: break;
    }
    if (r.bot && g.social && g.social.botGesture && Math.random() < 0.3) g.social.botGesture(r.bot, 'taunt', ITEM_BY_ID[id].icon);
    return true;
  }

  // اندیس فعلی مسیر برای دریچه
  routeIdx(r) {
    if (r.bot) return r.bot.pilot ? r.bot.pilot.i : r.bot.entry;
    const pl = this.g.player;
    const i = pl.lastGround && pl.lastGround.p ? this.g.bots.platRoute.get(pl.lastGround.p.id) : undefined;
    if (i !== undefined) r.lastIdx = i;
    return r.lastIdx || 0;
  }
  boost(r) {
    const g = this.g;
    r.fireT = TUNE.pepperTime;
    if (!r.bot) g.player.boostT = Math.max(g.player.boostT, TUNE.pepperTime);
    else r.bot.boostT = TUNE.pepperTime;
    sfx(g.audio, 'pepper');
    g.particles.burst(this.pos(r), [1, 0.35, 0.1], 26, 5);
  }
  dropHoney(r) {
    const g = this.g, L = this.L;
    // سکوی زیر پا (یا آخرین سکوی امن)؛ چاله در مختصات سکو تا با سکوی متحرک هم جابه‌جا شود
    let col = null, x, z;
    if (r.bot && !r.bot.pilot) {
      const a = r.bot.local, lp = L.platforms[a.p];
      if (!lp || lp.shape === 'cyl') return;
      this.addHoney(r, lp.id, a.lx, clamp(a.lz - 1.3, -lp.sz / 2 + 0.6, lp.sz / 2 - 0.6));
      sfx(g.audio, 'honey');
      return;
    }
    const pl = r.bot ? r.bot.pilot.pl : g.player;
    const gc = pl.groundCol;
    // روی سکوی فروریختنی/فنری/چشمک‌زن نه: آخرین جای امن
    if (pl.grounded && gc && gc.p && !UNSTABLE.has(gc.kind)) { col = gc; x = pl.pos.x - Math.sin(pl.yaw) * 1.3; z = pl.pos.z - Math.cos(pl.yaw) * 1.3; }
    else if (pl.lastSafe && pl.lastSafe.col && pl.lastSafe.col.p) { col = pl.lastSafe.col; x = pl.lastSafe.x; z = pl.lastSafe.z; }
    if (!col) return;
    if (!pl.supports(col, x, z, -0.2)) { x = pl.pos.x; z = pl.pos.z; }
    const [lx, lz] = pl.localOf(col, x, z);
    this.addHoney(r, col.p.id, lx, lz);
    sfx(g.audio, 'honey');
  }
  addHoney(owner, p, lx, lz) {
    if (this.honey.length >= TUNE.maxHoney) { const old = this.honey.shift(); old.mesh.visible = false; }
    const mesh = this.fx.honeyMesh();
    this.honey.push({ owner, p, lx, lz, t: 0, uses: 0, mesh });
  }
  updateHoney(dt) {
    const L = this.L, R2 = TUNE.honeyRadius * TUNE.honeyRadius;
    for (let i = this.honey.length - 1; i >= 0; i--) {
      const h = this.honey[i];
      h.t += dt;
      anchorWorld(L, h, this.g.t, _w);
      const grow = Math.min(1, h.t * 4), fade = clamp((TUNE.honeyLife - h.t) / 1.5, 0, 1);
      h.mesh.position.set(_w.x, _w.y + 0.03, _w.z);
      h.mesh.rotation.z = L.platforms[h.p].yaw;
      h.mesh.scale.setScalar(Math.max(0.01, grow * fade * (1 - h.uses * 0.3)));
      if (h.t > TUNE.honeyLife) { h.mesh.visible = false; this.honey.splice(i, 1); continue; }
      for (const r of this.racers) {
        if ((r === h.owner && h.t < 2) || r.honeyT > 0 || !this.safe(r)) continue; // از رویش پریدن = فرار
        const p = this.pos(r);
        const dx = p.x - _w.x, dz = p.z - _w.z;
        if (dx * dx + dz * dz > R2 || Math.abs(p.y - _w.y) > 0.7) continue;
        h.uses++;
        this.hit(r, 'honey', h.owner);
        if (h.uses >= 2) { h.mesh.visible = false; this.honey.splice(i, 1); break; }
      }
    }
  }
  updateRockets(dt) {
    const g = this.g;
    let warnDeg = null;
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const k = this.rockets[i];
      k.t += dt;
      if (!this.alive(k.target)) k.target = this.nextAhead(k.src) || this.nextBehind(k.src);
      const T = k.target;
      if (!T || k.t > TUNE.rocketLife) { this.explode(k, null); this.rockets.splice(i, 1); continue; }
      const tp = this.pos(T);
      _a.set(tp.x - k.pos.x, tp.y + 1.1 - k.pos.y, tp.z - k.pos.z);
      const d = _a.length();
      if (d < 1.05) { this.explode(k, T); this.rockets.splice(i, 1); continue; }
      const sp = TUNE.rocketSpeed[0] + (TUNE.rocketSpeed[1] - TUNE.rocketSpeed[0]) * Math.min(1, k.t / 1.2);
      _a.multiplyScalar(sp / d);
      // ابتدا کمی بالا می‌رود، بعد دنبال هدف (هرچه نزدیک‌تر، تیزتر)
      if (k.t < 0.3) _a.y += 6;
      const steer = 1 - Math.exp(-dt * (k.t < 0.3 ? 2.5 : d < 6 ? 12 : 5));
      k.vel.lerp(_a, steer);
      k.pos.addScaledVector(k.vel, dt);
      this.fx.placeRocket(k.mesh, k.pos, k.vel);
      if (!T.bot) warnDeg = this.screenAngle(k.pos);
    }
    this.hud.warn(warnDeg, '⚠️ 🎆 فشفشه پشت سرته!');
    if (warnDeg !== null) {
      this.beepT = (this.beepT || 0) - dt;
      if (this.beepT <= 0) { this.beepT = 0.55; sfx(g.audio, 'warn'); }
    }
  }
  // زاویهٔ یک نقطه نسبت به جلوی دوربین (درجه، ۰ = روبه‌رو/بالا، ساعتگرد)
  screenAngle(p) {
    const cam = this.g.camera;
    _b.copy(p).sub(cam.position).applyQuaternion(_qi.copy(cam.quaternion).invert());
    return (Math.atan2(_b.x, -_b.z) * 180) / Math.PI;
  }
  explode(k, T) {
    const g = this.g;
    k.mesh.visible = false;
    g.particles.burst(k.pos, [1, 0.5, 0.2], 40, 7);
    g.particles.sparkle(k.pos, [1, 0.85, 0.3], 14);
    sfx(g.audio, T ? 'boom' : 'fizzle');
    if (T) this.hit(T, 'rocket', k.src);
  }

  // ---------- اثرها ----------
  // نتیجه: 'blocked' | 'queued' | 'grace' | 'hit' | false
  hit(target, kind, src) {
    const g = this.g;
    if (!this.alive(target)) return false;
    if (kind !== 'honey' && target.graceT > 0) return 'grace';
    if (target.bubble > 0) {
      target.bubble = 0;
      const p = this.pos(target);
      g.particles.burst({ x: p.x, y: p.y + 1, z: p.z }, [0.6, 0.9, 1], 30, 5);
      sfx(g.audio, 'pop');
      if (!target.bot) { this.stats.blocked++; g.save.stat('itemBlocks', 1); g.ui.toast('🔮 حباب ضربه را دفع کرد!', 'good'); }
      else this.say(target, 'blocked', 0.6);
      return 'blocked';
    }
    if (kind === 'heist') { if (src) this.apply(target, kind, src); return src ? 'hit' : false; }
    if (!this.safe(target)) { target.pend = { kind, src, t: TUNE.pendingLife }; return 'queued'; }
    this.apply(target, kind, src);
    return 'hit';
  }
  apply(r, kind, src) {
    const g = this.g;
    if (!this.alive(r)) return;
    const P = this.pos(r);
    switch (kind) {
      case 'rocket': this.stun(r, TUNE.rocketStun, true); break;
      case 'shock': this.stun(r, TUNE.shockStun, false); this.push(r, src); break;
      case 'thunder': this.stun(r, TUNE.thunderStun, false); r.thunderT = TUNE.thunderTime; break;
      case 'freeze': r.freezeT = TUNE.freezeTime; this.fx.frost(P, 16); break;
      case 'ink': if (r.bot) r.inkT = TUNE.inkTime; else r.blindT = TUNE.inkTime; break;
      case 'honey': r.honeyT = TUNE.honeyTime; sfx(g.audio, 'sticky'); break;
      case 'heist': {
        const n = TUNE.heistCoins[0] + Math.floor(Math.random() * (TUNE.heistCoins[1] - TUNE.heistCoins[0] + 1));
        let got = n;
        if (!r.bot) { got = Math.min(n, g.picked); g.picked -= got; this.stats.lost += got; }
        if (!src.bot) { g.picked += got; this.stats.stolen += got; }
        this.fx.coinStream(() => (this.racers.includes(r) ? this.pos(r) : null), () => (this.racers.includes(src) ? this.pos(src) : null), got);
        sfx(g.audio, 'heist');
        if (!r.bot) g.ui.toast(got ? `💸 ${src.bot.name} ${faNum(got)} سکه‌ات را قاپید!` : `💸 ${src.bot.name} خواست سکه بدزدد، ولی جیبت خالی بود!`);
        else if (!src.bot) g.ui.toast(`💸 ${faNum(got)} سکه از ${r.bot.name} قاپیدی!`, 'gold');
        break;
      }
      default: break;
    }
    if (kind !== 'honey') r.graceT = TUNE.grace;
    if (!r.bot) {
      this.stats.taken++;
      if (kind !== 'heist') this.playerHurt(kind, src);
    } else if (src && !src.bot) {
      this.stats.hits++;
      g.save.stat('itemHits', 1);
    }
    if (r.bot && kind !== 'heist') this.say(r, 'gotHit', src && !src.bot ? 0.45 : 0.15);
    if (!r.bot && src && src.bot) this.say(src, 'hitPlayer', 0.45);
  }
  playerHurt(kind, src) {
    const g = this.g;
    const it = ITEM_BY_ID[kind];
    this.hud.hit();
    g.rig.shake(kind === 'rocket' ? 0.35 : 0.18);
    if (g.a11y && g.a11y.haptics) g.a11y.haptics.play(kind === 'rocket' || kind === 'thunder' ? 'knock' : 'trickBad');
    else g.haptic(60);
    if (it && src && src.bot && kind !== 'honey') g.ui.toast(`${it.icon} ${src.bot.name} با «${it.name}» زدت!`);
  }
  // گیجی: سرعت نصف و حالت «ضربه خورده»؛ بازیکن روی سکوی ثابت یک جهش کوچک هم می‌کند
  stun(r, dur, hop) {
    const g = this.g;
    r.dizzyT = Math.max(r.dizzyT, dur);
    const P = this.pos(r);
    g.particles.sparkle({ x: P.x, y: P.y + 1.8, z: P.z }, [1, 0.9, 0.3], 10);
    if (r.kind === 'kin') { r.stunT = Math.max(r.stunT, dur); return; }
    const pl = r.bot ? r.bot.pilot.pl : g.player;
    pl.stumbleT = Math.max(pl.stumbleT, dur);
    pl.vel.x *= 0.3;
    pl.vel.z *= 0.3;
    if (hop && !r.bot && pl.groundCol && !pl.groundCol.dynamic && !pl.groundCol.local) {
      pl.vel.y = 3.6;
      pl.grounded = false;
      pl.groundCol = null;
      pl.coyote = 0;
      pl.cutDone = true;
      pl.fallStartY = pl.pos.y;
      pl.airT = 0;
    }
  }
  // هل دادن کوچک به بیرون، فقط اگر جای پا روی همان سکو امن بماند (وگرنه به سمت وسط سکو یا هیچ)
  push(r, src) {
    if (r.kind === 'kin' || !src) return;
    const pl = r.bot ? r.bot.pilot.pl : this.g.player;
    const col = pl.groundCol;
    if (!col || !col.solid) return;
    const a = this.pos(src), P = pl.pos;
    let dx = P.x - a.x, dz = P.z - a.z, d = Math.hypot(dx, dz);
    if (d < 0.1) { dx = Math.sin(pl.yaw); dz = Math.cos(pl.yaw); d = 1; }
    dx /= d; dz /= d;
    const ok = (ux, uz) => pl.supports(col, P.x + ux * 1.4, P.z + uz * 1.4, -0.35);
    if (!ok(dx, dz)) {
      dx = col.cx - P.x; dz = col.cz - P.z; d = Math.hypot(dx, dz);
      if (d < 0.2) return;
      dx /= d; dz /= d;
      if (!ok(dx, dz)) return;
    }
    pl.vel.x += dx * 6;
    pl.vel.z += dz * 6;
  }
  teleport(r, tg) {
    const g = this.g, L = this.L;
    const e = L.route[tg.idx];
    const from = this.pos(r);
    this.fx.wave(from, '#c45cff', 1.6, 0.7, true, r.bot ? r.bot.yaw : g.player.yaw);
    g.particles.poof(from, [0.8, 0.5, 1]);
    sfx(g.audio, 'portal');
    const yaw = L.platforms[tg.p].yaw;
    if (!r.bot) {
      const a = { p: tg.p, lx: 0, lz: e.type === 'run' && e.a ? (e.a.lz + e.b.lz) / 2 : 0 };
      anchorWorld(L, a, g.t, _w);
      const pl = g.player;
      pl.pos.set(_w.x, _w.y + 0.02, _w.z);
      pl.vel.set(0, 0, 0);
      pl.groundCol = g.course.colliders[tg.p];
      pl.lastGround = pl.groundCol;
      pl.grounded = true;
      pl.yaw = yaw;
      pl.char.root.position.copy(pl.pos);
      g.rig.snap(pl.pos, yaw);
    } else if (r.bot.pilot) {
      // رقیب فیزیکی: روی ورودی دویدن همان سکو؛ جای برگشت فقط با پرچمی که از آن گذشت عوض شود
      const P = r.bot.pilot;
      let k = tg.idx;
      if (e.type === 'checkpoint' && L.route[k + 1] && L.route[k + 1].type === 'run') k++;
      let rp = P.respawnPlat, re = P.respawnEntry;
      for (let j = P.i; j <= k; j++) if (L.route[j] && L.route[j].type === 'checkpoint') { rp = L.route[j].p; re = j + 1; }
      g.bots.placeAt(r.bot, k);
      P.respawnPlat = rp;
      P.respawnEntry = re;
    } else {
      const b = r.bot;
      let k = tg.idx;
      if (e.type === 'checkpoint' && L.route[k + 1] && L.route[k + 1].type === 'run') k++;
      for (let j = b.entry; j <= k; j++) {
        const c = L.route[j];
        if (c && c.type === 'checkpoint') { b.respawnEntry = j + 1; b.respawnLocal = { p: c.p, lx: g.bots.laneFor(b, c.p), lz: 0 }; }
      }
      const run = L.route[k];
      const pid = run.b ? run.b.p : tg.p;
      b.local = { p: pid, lx: g.bots.laneFor(b, pid) * 0.6, lz: run.a ? run.a.lz : 0 };
      b.entry = k;
      b.mode = 'next';
      g.bots.placeAttached(b, g.t);
    }
    const to = this.pos(r);
    this.fx.wave(to, '#c45cff', 1.6, 0.7, true, yaw);
    g.particles.sparkle({ x: to.x, y: to.y + 1, z: to.z }, [0.8, 0.5, 1], 20);
  }

  // ---------- هوش رقبا ----------
  botThink(r) {
    if (!r.item || this.t < r.useAt || !this.alive(r)) return;
    const s = this._s || (this._s = { ahead: 0, behind: 0, near6: 0, near10: 0, safe: false, held: 0, rocketIn: false });
    const a = this.nextAhead(r), b = this.nextBehind(r);
    s.ahead = a ? this.dist(a, r) : Infinity;
    s.behind = b ? this.dist(b, r) : Infinity;
    s.near6 = 0; s.near10 = 0;
    for (const o of this.racers) {
      if (o === r || !this.alive(o)) continue;
      const d = this.dist(o, r);
      if (d < TUNE.shockRadius) s.near6++;
      if (d < TUNE.freezeRadius) s.near10++;
    }
    s.safe = this.safe(r);
    s.held = r.held;
    s.rocketIn = this.rockets.some((k) => k.target === r);
    if (botWants(r.item, r.style, s)) this.useItem(r);
  }
  // گفت‌وگو و ژست (با فاصلهٔ زمانی تا شلوغ نشود)
  say(r, kind, chance) {
    const g = this.g, b = r.bot;
    if (!b) return;
    const mood = PERSONA_KIND[b.persona.id] || 'funny';
    if (g.social && g.social.botGesture) g.social.botGesture(b, kind === 'hitPlayer' ? (mood === 'friendly' ? 'heart' : 'laugh') : kind === 'blocked' ? 'flex' : 'cry', kind === 'gotHit' ? '😵' : kind === 'blocked' ? '🔮' : '😜');
    if (g.save.s.botChat === false || Math.random() > chance) return;
    const now = performance.now() / 1000;
    if (now - this.chatT < 6 || now - (r.saidT || -99) < 15) return;
    this.chatT = now;
    r.saidT = now;
    const pool = (LINES[kind] && LINES[kind][mood]) || [];
    if (pool.length) g.chat.botSay(b.persona, pool[Math.floor(Math.random() * pool.length)], 0.2);
  }

  // ---------- ورودی دستهٔ بازی: LT یا جهت بالا ----------
  pollPad() {
    if (!navigator.getGamepads) return;
    let down = false;
    for (const gp of navigator.getGamepads()) {
      if (!gp) continue;
      if ((gp.buttons[6] && gp.buttons[6].pressed) || (gp.buttons[12] && gp.buttons[12].pressed)) down = true;
    }
    if (down && !this.padPrev) this.use();
    this.padPrev = down;
  }

  // ---------- HUD ----------
  rouletteFrame(dt) {
    this.rollTick -= dt;
    if (this.rollTick > 0) return;
    const left = Math.max(0, this.me.roll);
    this.rollTick = 0.06 + (1 - left / TUNE.rollTime) * 0.12; // کم‌کم آهسته‌تر
    this.rollK = (this.rollK + 1 + Math.floor(Math.random() * 3)) % ITEMS.length;
    this.hud.setIcon(ITEMS[this.rollK].icon, 'rolling');
    sfx(this.g.audio, 'tick');
  }
  refreshHud() {
    const r = this.me, hud = this.hud;
    if (!r) return;
    if (r.roll > 0) this.hudItem = null;
    else if (this.hudItem !== (r.item || '')) {
      this.hudItem = r.item || '';
      const it = ITEM_BY_ID[this.hudItem];
      hud.setIcon(it ? it.icon : '؟', it ? 'has' : 'empty', it ? `آیتم: ${it.name}` : 'آیتم');
    }
    hud.ink(r.blindT > 0 ? clamp(r.blindT / 0.5, 0, 1) * clamp((TUNE.inkTime - r.blindT) / 0.25, 0, 1) * 0.92 : 0);
  }

  // ---------- پایان ----------
  finishing(ctx) {
    const g = this.g, S = this.stats;
    if (!S) return;
    if (!this.mutator) {
      if (!ctx.lose && ctx.rank === 1) {
        ctx.title = '🎁 قهرمان مسابقهٔ آیتمی شدی!';
        ctx.rewardMul = (ctx.rewardMul || 1) * 1.3;
        g.save.stat('itemraceWins', 1);
      } else if (!ctx.title) ctx.title = `🎁 نفر ${fa(ctx.rank)} مسابقهٔ آیتمی`;
      // جایزهٔ کوچک برای ضربه‌های موفق
      if (S.hits) ctx.rewardMul = (ctx.rewardMul || 1) * (1 + Math.min(0.3, S.hits * 0.04));
    }
    ctx.lines.push(`🎁 آیتم‌ها: ${fa(S.used)} استفاده · ${fa(S.hits)} ضربه به رقیب‌ها · ${fa(S.taken)} ضربه خوردی`);
    if (S.blocked) ctx.lines.push(`🔮 حباب ${fa(S.blocked)} ضربه را دفع کرد`);
    if (S.stolen || S.lost) ctx.lines.push(`💸 سکه‌های قاپیده: +${faNum(S.stolen)} · از دست رفته: −${faNum(S.lost)}`);
    this.hud.warn(null);
    this.hud.ink(0);
  }
}
