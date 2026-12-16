// «سرگرمی‌ها» — one gameplay system hosting the small fun features (dolphin rides, paraglider, spyglass,
// metal detector, fireworks & the weekly port festival, meteor-shower wishes, cannon target practice, ziplines).
// Features that take over the controls switch game.mode to their own mode ('ride', 'glide', 'zip', 'spy'),
// so the regular foot/ship logic pauses while they drive the player, camera and touch buttons.
import { installFunData, funDefaults, FUN_WHEN } from './data.js';
import { el } from './util.js';
import { damp } from '../../core/util.js';
import { DolphinRide } from './dolphin.js';
import { Glider } from './glider.js';
import { Spyglass } from './spyglass.js';
import { Detector } from './detector.js';
import { Fireworks } from './fireworks.js';
import { Meteors } from './meteors.js';
import { Targets } from './targets.js';
import { Zipline } from './zipline.js';
import { MORE_PARTS, MORE_WHEN_KEYS, fixMoreState } from './more.js';

installFunData();

export class Fun {
  constructor(game) {
    this.name = 'fun'; this.game = game; this.custom = null; this.hooked = false; this.vis = {}; this.visT = 0; this.visMode = null;
    this.dolphin = new DolphinRide(this); this.glider = new Glider(this); this.spy = new Spyglass(this); this.detector = new Detector(this);
    this.fireworks = new Fireworks(this); this.meteors = new Meteors(this); this.targets = new Targets(this); this.zip = new Zipline(this);
    this.parts = [this.dolphin, this.glider, this.spy, this.detector, this.fireworks, this.meteors, this.targets, this.zip];
    // second pack (balloon, horses, whales, storm hazards, pearls, campfire, shanty): this.balloon, this.horses...
    for (const P of MORE_PARTS) { const p = new P(this); this.parts.push(p); if (p.key && !(p.key in this)) this[p.key] = p; }
    // runs before the islands are decorated: features may reserve clear corridors (zipline cables)
    for (const p of this.parts) { try { p.plan?.(); } catch (e) { console.error('fun plan', e); } }
    FUN_WHEN.fn = (mode, id) => this.wants(mode, id);
  }
  get S() { const s = this.game.state; if (!s.fun) s.fun = funDefaults(); return s.fun; }
  async init() {
    const g = this.game; this.layer = g.ui.hud?.layer || g.uiRoot;
    // small status pill under the compass (detector meter, glide altitude...)
    this.pill = el('div', 'fun-pill hidden'); this.layer.appendChild(this.pill); this.pillKey = null;
    for (const p of this.parts) { try { await p.init?.(); } catch (e) { console.error('fun init', e); } }
    this.bias = 0; this.biasCur = 0; g.cameraCtl.override = (dt, ctx) => this.camera(dt, ctx);
  }
  // camera hook: the spyglass takes over; fireworks gently tilt the view up (a temporary pitch bias that is
  // taken off again next frame, so the player's own camera angle is never lost)
  camera(dt, ctx) {
    const c = this.game.cameraCtl; c.pitch -= this.bias; this.bias = 0;
    for (const p of this.parts) if (p.camCtx?.(dt, ctx)) { this.biasCur = 0; return true; } // a part may retarget (or take over) the view
    if (this.spy.camera(dt, ctx)) { this.biasCur = 0; return true; }
    const m = this.game.mode; const want = m === 'foot' || m === 'ship' ? this.fireworks.lookUp(dt) : 0;
    this.biasCur = damp(this.biasCur, want, want < this.biasCur ? 1.6 : 1, dt);
    const b = Math.min(0, Math.max(this.biasCur, -0.24 - c.pitch)); if (b < -1e-4) { this.bias = b; c.pitch += b; }
    return false;
  }
  reset() { this.game.state.fun = funDefaults(); this.dropCustom(); for (const p of this.parts) p.reset?.(); }
  load(S) { S.fun = { ...funDefaults(), ...(S.fun || {}) }; fixMoreState(S); this.dropCustom(); for (const p of this.parts) p.load?.(S); }
  save(S) { this.S; for (const p of this.parts) p.save?.(S); }
  onStart(isNew) {
    this.hook();
    for (const p of this.parts) p.onStart?.(isNew);
  }
  // Esc / Android back close a feature view first (spyglass); canvas taps reach the meteors
  hook() {
    if (this.hooked) return; this.hooked = true; const g = this.game; const I = g.input;
    const prev = I.onPress; I.onPress = (a) => { if (a === 'menu' && g.mode !== 'title' && !g.ui.menus?.isOpen?.() && !g.ui.dialog?.isOpen && this.custom?.onBack?.()) return; prev?.(a); };
    const pb = window.onAndroidBack; window.onAndroidBack = () => { if (g.mode !== 'title' && !g.ui.dialog?.isOpen && !g.ui.map?.isOpen && !g.ui.menus?.isOpen?.() && this.custom?.onBack?.()) return true; return pb ? pb() : false; };
    const pt = I.onCanvasTap; I.onCanvasTap = (e) => { if (!this.meteors.tap?.(e)) pt?.(e); };
  }

  // ---------- helpers ----------
  owns(id) { return (this.game.state.inv[id] || 0) > 0; }
  ach(id) { this.game.sys.progress?.unlock?.(id); }
  key(k) { return this.game.input.usingTouch ? '' : ` (کلید ${k})`; }
  touchy() { return !!this.game.input.usingTouch; }
  // a parrot tip shown once per save
  tip(key, text, dur = 5.5) { const S = this.S; if (S.tips[key]) return false; S.tips[key] = 1; this.game.say(text, dur); return true; }
  outdoors() { return !this.game.inInterior; }
  swimming() { const s = this.game.player.state; return s === 'swim' || s === 'dive'; }
  // a part takes over the controls
  enterMode(part, mode) {
    const g = this.game; if (this.custom && this.custom !== part) { const c = this.custom; this.custom = null; c.abort?.(); }
    this.custom = part; part.mode = mode; g.mode = mode; g.touch.setMode(mode); g.ui.hud?.prompt(null); g.input.clear?.();
  }
  exitMode(to = 'foot') {
    const g = this.game; this.custom = null; g.mode = to;
    g.touch.setMode(to === 'ship' ? 'ship' : g.inInterior ? 'interior' : this.swimming() ? 'swim' : 'foot'); g.ui.hud?.prompt(null);
  }
  dropCustom() { const c = this.custom; this.custom = null; if (c) c.abort?.(true); }
  // status pill (one owner at a time); text null hides it
  setPill(owner, text, cls = '') {
    if (text == null) { if (this.pillKey === owner) { this.pillKey = null; this.pill.classList.add('hidden'); this.pillText = null; } return; }
    this.pillKey = owner; if (this.pillText !== text) { this.pillText = text; this.pill.innerHTML = text; }
    if (this.pillCls !== cls) { this.pillCls = cls; this.pill.className = 'fun-pill ' + cls; }
  }

  // contextual touch buttons
  wants(mode, id) {
    const g = this.game; if (!g.player || !g.state) return false;
    switch (id) {
      case 'whistle': return this.dolphin.canWhistle();
      case 'spy': return this.owns('spyglass') && this.outdoors() && (mode === 'ship' || !this.swimming());
      case 'detector': return this.owns('detector') && this.outdoors() && !this.swimming();
      case 'firework': return this.fireworks.canLaunch();
      case 'interact': return mode === 'ship' && !!g.shipInteract?.();
      case 'mastJump': return this.glider.canMastJump();
      default: for (const p of this.parts) if (p.btns?.includes(id)) return !!p.wants(mode, id); return true;
    }
  }
  syncButtons(dt) {
    const g = this.game; const tm = g.touch.mode; if (g.touch.editing) return;
    if (tm !== this.visMode) { this.visMode = tm; this.vis = {}; this.visT = 0; }
    this.visT -= dt; if (this.visT > 0) return; this.visT = 0.15;
    if (tm !== 'foot' && tm !== 'swim' && tm !== 'ship') return;
    this.newGadgetTip();
    for (const id in g.touch.els) {
      const k = tm + '_' + id; if (!(k in FUN_WHEN_KEYS)) continue;
      const v = this.wants(tm, id); if (this.vis[k] !== v) { this.vis[k] = v; g.touch.setVisible(id, v); }
    }
  }

  // just bought a gadget: the parrot explains how to use it (once)
  newGadgetTip() {
    const S = this.S; const g = this.game; if (g.ui.dialog?.isOpen || g.mode === 'cutscene') return;
    for (const id of GADGET_TIPS_ORDER) {
      if (S.tips['own_' + id] || !this.owns(id)) continue;
      const t = GADGET_TIPS[id]; this.tip('own_' + id, this.touchy() ? t[0] : t[1], 7); return;
    }
  }
  update(dt) {
    const g = this.game; if (g.mode === 'title' || g.mode === 'loading') return;
    const c = this.custom;
    if (c) {
      if (g.mode === c.mode) { if (g.touch.mode !== c.mode && !g.touch.editing) g.touch.setMode(c.mode); }
      else if (g.mode !== 'cutscene') { this.custom = null; c.abort?.(); }
    }
    const blocked = !!g.ui.dialog?.isOpen || g.mode === 'cutscene';
    for (const p of this.parts) p.update?.(dt, blocked);
    this.syncButtons(dt);
  }
  markers() { const out = []; for (const p of this.parts) if (p.markers) out.push(...p.markers()); return out; }
}
const FUN_WHEN_KEYS = { foot_spy: 1, foot_detector: 1, foot_firework: 1, swim_whistle: 1, ship_interact: 1, ship_spy: 1, ship_firework: 1, ship_mastJump: 1, ...MORE_WHEN_KEYS };
const GADGET_TIPS = {
  spyglass: ['دوربین شکاری گرفتی! 🔭 دکمه‌ی «دیدبانی» رو بزن و دوردست‌ها رو نگاه کن: جزیره‌ها، حیوون‌های کمیاب و گنج‌های قایم‌شده!', 'دوربین شکاری گرفتی! 🔭 کلید L رو بزن و دوردست‌ها رو نگاه کن: جزیره‌ها، حیوون‌های کمیاب و گنج‌های قایم‌شده! با + و - زوم کن.'],
  detector: ['فلزیاب گرفتی! 📡 روی جزیره‌ها دکمه‌ی 📡 رو بزن و دنبال بوق‌بوقش برو. هرچی تندتر بوق بزنه، به گنج نزدیک‌تری!', 'فلزیاب گرفتی! 📡 روی جزیره‌ها کلید Y رو بزن و دنبال بوق‌بوقش برو. هرچی تندتر بوق بزنه، به گنج نزدیک‌تری!'],
  paraglider: ['چتر پرواز گرفتی! 🪂 از یه جای بلند بپر و وسط هوا دوباره «پرش» رو بزن. روی کشتی هم با دکمه‌ی 🪂 از بالای دکل می‌پری!', 'چتر پرواز گرفتی! 🪂 از یه جای بلند بپر و وسط هوا دوباره Space رو بزن. روی کشتی هم کلید J تو رو از بالای دکل پرواز میده!'],
  fireworks: ['فشفشه داری! 🎆 شب که شد دکمه‌ی 🎆 رو بزن و آسمون رو رنگی کن!', 'فشفشه داری! 🎆 شب که شد کلید U رو بزن و آسمون رو رنگی کن!'],
};
const GADGET_TIPS_ORDER = ['paraglider', 'spyglass', 'detector', 'fireworks'];
