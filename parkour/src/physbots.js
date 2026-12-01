// «رقبای فیزیکی»: هر رقیب یک بازیکن واقعی (همان فیزیک تو) است که یک خلبان خودکار هدایتش می‌کند.
// قبل از هر پرش، خلبان همان پرش را در یک دنیای فیزیکی جداگانه «پیش‌بینی» می‌کند (همان قانون کنترل حل‌کنندهٔ مسیر)
// و فقط وقتی می‌پرد که پیش‌بینی موفق باشد؛ روی سکوهای متحرک صبر می‌کند تا زمان درست برسد.
// اشتباه‌ها عمدی‌اند (بر اساس مهارت)، و فیزیک واقعی تصمیم می‌گیرد که بیفتد یا نه.
import * as THREE from 'three';
import { PhysicsWorld } from './physics-world.js';
import { Player } from './player.js';
import { anchorWorld, laserOn, blinkOn } from './level.js';
import { PHYS } from './config.js';
import { clamp, lerp, wrapAngle } from './util.js';
import { MECH_TYPES, mechAim, mechSteer } from './mech-phys.js';

export const BOT_H = 1 / 60;
const JUMPS = new Set(['jump', 'bounce', 'wallrun', 'swing', 'zip', 'grapple', 'rail', 'fan', 'portal']);
const TIMERS = ['boostT', 'overT', 'hardT', 'stumbleT', 'comboT', 'grabCd', 'jumpBuf', 'trickBuf', 'grappleBuf', 'slideBuf', 'slideCd', 'wallCd', 'knockT', 'coyote', 'slideT', 'flow', 'combo', 'padT', 'padCd', 'railCd', 'portalCd', 'padSpeed', 'inFan', 'tpN'];
const _mo = { x: 0, z: 0 };
const TRICKS = ['front', 'back', 'spin', 'side'];
const VARIANTS_JUMP = (base) => [[1, 0.6, 0.5], [base, 0.6, 0.5], [1, 0.6, 0.28], [base * 0.85, 0.55, 0.5], [base, 0.5, 0.2], [1, 0.35, 0.5]];
const HOP_STAND = [[true, null], [true, 0.02], [true, 0.12], [true, 0.24], [true, 0.38]];
const HOP_ALL = [[false, null], [false, 0.02], [false, 0.12], [false, 0.22], [false, 0.32], [false, 0.45], ...HOP_STAND];
const VARIANTS_OTHER = (base) => [[1, 0.6, 0.5], [base, 0.6, 0.5], [base * 0.8, 0.5, 0.5]];

// ---------- قانون کنترل یک پرش (مشترک بین پیش‌بینی و اجرای واقعی) ----------
// ps: وضعیت پرش { e, cur, look, mag, jumpHold, released, graT, k, left, tAir }
function jumpInput(pl, ps, W, L, t, input, tw) {
  const e = ps.e;
  const col = W.colliders[ps.cur];
  const tp = L.platforms[e.b.p];
  const tcol = W.colliders[e.b.p];
  const grab = e.grab !== undefined ? W.grabs[e.grab] : null;
  const wallP = e.type === 'wallrun' ? W.colliders[e.wall] : null;
  anchorWorld(L, e.b, t, tw);
  let gx = tw.x, gz = tw.z;
  if (!pl.grounded && tcol && e.type !== 'zip') { gx = tcol.cx; gz = tcol.cz; }
  if (wallP && !pl.wall && !ps.released) {
    const w = pl.worldOf(wallP, e.side * (wallP.hx + 0.65), -wallP.hz + 2.6, ps._w || (ps._w = { x: 0, z: 0 }));
    gx = w.x; gz = w.z;
  }
  if (pl.zip) ps.released = true; // بعد از سوار شدن روی طناب، دیگر به ابتدای آن برنگرد
  if (e.type === 'zip' && !pl.zip && !ps.released && grab) { gx = grab.a.x + (grab.b.x - grab.a.x) * 0.06; gz = grab.a.z + (grab.b.z - grab.a.z) * 0.06; }
  // ریل، فن و دروازه (mech-phys.js)
  let still = 0;
  if (MECH_TYPES.has(e.type)) { still = mechSteer(pl, ps, W.mech, e, tw, tcol, _mo); gx = _mo.x; gz = _mo.z; }
  const ix = gx - pl.pos.x, iz = gz - pl.pos.z;
  const il = Math.hypot(ix, iz) || 1;
  const ux = ix / il, uz = iz / il;
  let mag = (il > 0.3 ? 1 : il / 0.3) * ps.mag;
  if (!pl.grounded && il < 0.9) mag = 0.15;
  if (pl.zip || pl.swing || still) mag = 0;
  // طول بردار ورودی = سرعت هدف (مثل دستهٔ آنالوگ)
  input.x = ux * mag; input.z = uz * mag; input.mag = mag;
  input.slide = false;
  // پرش در لبه (look بزرگ‌تر = زودتر پریدن، یعنی اشتباه)
  if (pl.grounded && pl.groundCol === col && col) {
    const ax = pl.pos.x + ux * ps.look, az = pl.pos.z + uz * ps.look;
    let go = !pl.supports(col, ax, az, 0);
    if (e.type === 'zip' && grab) go = Math.hypot(pl.pos.x - grab.a.x, pl.pos.z - grab.a.z) < 1.6 || go;
    if (e.type === 'bounce') go = false;
    if (go) { pl.jumpBuf = 0.1; ps.jumpHold = ps.hold; }
  }
  ps.jumpHold -= BOT_H;
  input.jumpHeld = ps.jumpHold > 0;
  if (pl.swing && pl.swing.theta > 0.55 && pl.swing.omega > 0) { pl.jumpBuf = 0.1; ps.released = true; }
  if (pl.hang) pl.jumpBuf = 0.1;
  if (e.type === 'grapple' && !pl.grounded && !pl.grap && !ps.released) {
    ps.graT += BOT_H;
    if (ps.graT > 0.22) pl.grappleBuf = 0.1;
  }
  if (pl.grap && grab && !grab.pull) {
    const fx = tw.x - grab.x, fz = tw.z - grab.z;
    const past = (pl.pos.x - grab.x) * fx + (pl.pos.z - grab.z) * fz;
    if (past > 0.5 && pl.vel.y > 0.5) { pl.jumpBuf = 0.1; ps.released = true; }
  }
  if (pl.grap === null && ps.graT > 0.3) ps.released = true;
  if (wallP && pl.wall && pl.wall.t < 0.55) { pl.jumpBuf = 0.1; ps.released = true; }
  if (wallP && pl.wall) { input.x = pl.wall.dir.x; input.z = pl.wall.dir.z; input.mag = 1; }
  return tp;
}

// نتیجهٔ پرش تا این لحظه: 'ok' | 'fail' | 'back' (برگشت روی همان سکو) | null (ادامه)
function jumpOutcome(pl, ps, W, L, landed, killY) {
  const e = ps.e, tp = L.platforms[e.b.p];
  if (!pl.grounded) ps.left = true;
  if (landed && landed.id === e.b.p && ps.k > 3) return 'ok';
  if ((pl.zip && e.type !== 'zip') || (pl.swing && e.type !== 'swing')) return 'ok';
  if (pl.grounded && pl.groundCol && pl.groundCol.p) {
    const gp = pl.groundCol.p;
    const cp = L.platforms[ps.cur];
    if (gp.id === e.b.p) return 'ok';
    if (!ps.synthetic && gp.order > cp.order + 0.4 && !gp.hidden && gp.id !== ps.cur) return 'ok';
    if (gp.id === ps.cur && ps.left && ps.k > 6) return 'back';
  }
  if (pl.pos.y < killY || pl.pos.y < W.groundY + 2) return 'fail';
  // فن و دروازه می‌توانند از خیلی پایین‌تر از سکوی هدف شروع شوند
  const low = e.type === 'fan' || e.type === 'portal' ? Math.min(tp.top, L.platforms[ps.cur].top) : tp.top;
  if (!pl.grounded && pl.vel.y < 0 && pl.pos.y < low - 5 && !pl.grap && !pl.zip && !pl.swing && pl.inFan < 0) return 'fail';
  return null;
}

function killYFor(L, seg) {
  return Math.min(L.killY[Math.min(L.killY.length - 1, seg)] ?? -60, L.killY[Math.min(L.killY.length - 1, seg + 1)] ?? -60);
}

// ---------- خلبان یک رقیب ----------
export class PhysPilot {
  constructor(mgr, b) {
    this.mgr = mgr;
    this.b = b;
    this.L = mgr.L;
    const pl = (this.pl = new Player(null, this.makeEvents(), { headless: true }));
    pl.char = b.char;
    pl.headless = false;
    pl.noJumpCut = false;
    this.input = { x: 0, z: 0, mag: 0, jumpHeld: false, slide: false, slideHeld: false, focusHeld: false };
    this.tw = { x: 0, y: 0, z: 0 };
    this.prev = new THREE.Vector3();
    this.landed = null;
  }
  makeEvents() {
    const mgr = this.mgr;
    return {
      onBounce: (p) => { this.landed = p; mgr.course.bouncePlat && mgr.course.bouncePlat(p); },
      onCrumbleTouch: (c) => mgr.course.touchCrumble(c),
      onZap: () => this.die(true),
      onKnock: () => { this.b.knocked = true; mgr.events.botKnocked && mgr.events.botKnocked(this.b); },
      onJump: (kind) => mgr.events.botJump && mgr.events.botJump(this.b, kind),
      onLand: () => mgr.events.botLanded && mgr.events.botLanded(this.b),
      onPortal: (idx) => mgr.events.botPortal && mgr.events.botPortal(this.b, idx),
      onSpeedPad: (idx) => mgr.events.botSpeedPad && mgr.events.botSpeedPad(this.b, idx),
    };
  }
  // مهارت -> سرعت (همان فرمول رقبای قبلی) با ارتقای سرعت معادل
  setup(speedMul) {
    const b = this.b, pl = this.pl;
    const m = clamp(speedMul, 0.78, 1.34);
    pl.setAbilities({ speed: (m - 1) / PHYS.speedPerUpgrade, jump: 0, doubleJump: 0, magnet: 0 }, { tricks: TRICKS, grapple: true, focus: false });
    pl.flags = { tricks: true, flow: b.skill > 0.6, moves: true, powerups: true };
    this.baseMul = m;
  }
  reset(localAnchor, yaw, t) {
    const pl = this.pl, b = this.b, L = this.L;
    const w = anchorWorld(L, localAnchor, t, {});
    pl.spawn(w, yaw);
    pl.mods.speed = 1;
    pl.cele = false;
    pl.groundCol = this.mgr.world.colliders[localAnchor.p];
    pl.lastGround = pl.groundCol;
    pl.grounded = true;
    this.prev.copy(pl.pos);
    this.i = 0;
    this.cur = localAnchor.p;
    this.ps = null;
    this.phase = 'idle';
    this.respawnEntry = 0;
    this.respawnPlat = localAnchor.p;
    this.lastProgressT = t;
    this.wait = 0;
    this.detour = null;
    this.usedShortcuts = new Set();
    this.deathsAt = new Map();
    this.shield = false;
    b.pos.copy(pl.pos);
    b.mode = 'idle';
    b.entry = 0;
    b.finished = false;
    b.knocked = false;
  }
  start(t) {
    this.phase = 'route';
    this.lastProgressT = t;
  }

  // ---------- یک گام ثابت فیزیک ----------
  step(t) {
    const b = this.b, pl = this.pl, L = this.L, mgr = this.mgr, W = mgr.world;
    this.prev.copy(pl.pos);
    const input = this.input;
    input.x = 0; input.z = 0; input.mag = 0; input.jumpHeld = false; input.slide = false; input.slideHeld = false;
    if (this.phase === 'respawn') {
      this.respawnT -= BOT_H;
      if (this.respawnT <= 0) this.respawn(t);
      return;
    }
    if (b.out) return;
    if (this.phase === 'idle') {
      pl.step(BOT_H, input, mgr.adapter, t);
      return;
    }
    // قدرتی‌ها (جعبه‌هایی که رقیب برداشته)
    if (b.boostT > 0 && pl.boostT < b.boostT) pl.boostT = b.boostT;
    this.landed = null;
    if (this.phase === 'finish') this.finishWalk(t, input);
    else if (this.phase === 'assist') return this.assistStep(t);
    else this.routeStep(t, input);
    const tp0 = pl.tpN;
    pl.step(BOT_H, input, mgr.adapter, t);
    if (pl.tpN !== tp0) this.prev.copy(pl.pos); // دروازه: بدون درون‌یابی از این سر شکاف تا آن سر
    // نتیجهٔ پرش در حال اجرا
    if (this.ps && this.ps.going) {
      this.ps.k++;
      const seg = L.platforms[this.ps.cur].seg;
      const r = jumpOutcome(pl, this.ps, W, L, this.landed, killYFor(L, seg));
      if (r === 'ok') this.afterJump(t);
      else if (r === 'back') { this.ps = null; }
      else if (this.ps.k * BOT_H > (this.ps.e.type === 'jump' || this.ps.e.type === 'bounce' ? 3.2 : 4.8)) this.afterJump(t, true);
      // حرکت نمایشی در هوا وقتی زمان پرواز کافی است
      if (this.ps && this.ps.trick && !pl.grounded && this.ps.k === 6) pl.trickBuf = 0.25;
      // حرکت نمایشی روی ریل (رقبای ماهر)
      if (this.ps && this.ps.trick && pl.grind && pl.grind.t > 0.3 && !this.ps.railTrick && pl.grind.r.len - pl.grind.s > 6) { pl.trickBuf = 0.25; this.ps.railTrick = true; }
    }
    // افتادن
    const seg = pl.lastGround && pl.lastGround.p ? pl.lastGround.p.seg : 0;
    const killY = L.killY[Math.min(L.killY.length - 1, seg)] ?? -40;
    if (pl.pos.y < killY || pl.pos.y < W.groundY + 3) this.die(false);
    else if (this.phase === 'route' && t - this.lastProgressT > 14) this.die(false, true); // گیر کردن
  }

  routeStep(t, input) {
    const b = this.b, pl = this.pl, L = this.L, route = L.route;
    if (this.ps && this.ps.going) { jumpInput(pl, this.ps, this.mgr.world, L, t, input, this.tw); return; }
    // میانبر در حال اجرا
    const e = this.detour ? this.detour[0] : route[this.i];
    if (!e) { this.phase = 'finish'; return; }
    if (e.type === 'checkpoint') {
      this.respawnEntry = this.i + 1;
      this.respawnPlat = e.p;
      b.recentFalls = 0;
      this.advance(t);
      return this.routeStep(t, input);
    }
    if (e.type === 'finish') {
      if (pl.grounded && pl.groundCol && pl.groundCol.p && pl.groundCol.p.kind === 'finish') this.reachFinish(t);
      else this.advance(t);
      return;
    }
    if (e.type === 'ride') { this.advance(t); return this.routeStep(t, input); }
    if (e.type === 'run' || e.type === 'slide') return this.runStep(e, t, input);
    if (JUMPS.has(e.type)) return this.jumpStep(e, t, input);
    this.advance(t);
  }

  advance(t) {
    if (this.detour) {
      this.detour.shift();
      if (!this.detour.length) {
        this.i = this.detourResume;
        this.detour = null;
      }
    } else this.i++;
    this.b.entry = this.i;
    this.lastProgressT = t;
    this.wait = 0;
    this.planT = 0;
    this.firstPlan = true;
  }

  // ---------- دویدن روی یک سکو ----------
  runStep(e, t, input) {
    const pl = this.pl, L = this.L, b = this.b, mgr = this.mgr;
    const pid = e.b.p;
    const col = mgr.world.colliders[pid];
    const ln = mgr.laneFor(b, pid) * 0.6;
    const a = this.runAnchor || (this.runAnchor = { p: 0, lx: 0, lz: 0 });
    a.p = pid; a.lx = e.b.lx + ln; a.lz = e.b.lz;
    anchorWorld(L, a, t, this.tw);
    const dx = this.tw.x - pl.pos.x, dz = this.tw.z - pl.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.5 || (pl.grounded && pl.groundCol === col && this.pastAnchor(col, a))) { this.cur = pid; this.advance(t); return; }
    // نزدیک انتهای دویدن، پرش بعدی را زودتر برنامه‌ریزی کن تا با سرعت از لبه بپرد
    const nx = this.detour ? null : this.L.route[this.i + 1];
    if (nx && JUMPS.has(nx.type) && nx.type !== 'bounce' && !e.wait && d < 2.6 && pl.grounded && pl.groundCol === col && !this.barAhead(col, pid, a)) { this.cur = pid; this.advance(t); return; }
    input.mag = d > 0.6 ? 1 : d / 0.6;
    // در هوا (مثلاً پرش از روی بازوی چرخان) آرام‌تر تا از سکو بیرون نپرد
    if (!pl.grounded) input.mag = clamp(d / 3, 0.15, 0.55);
    input.x = (dx / (d || 1)) * input.mag; input.z = (dz / (d || 1)) * input.mag;
    // اگر هنوز روی این سکو نیستیم (افتاده روی سکوی پایین‌تر) دوباره هم‌گام شو
    if (pl.grounded && pl.groundCol && pl.groundCol.p && pl.groundCol.p.id !== pid && pl.groundCol.p.id !== this.cur) this.resync(pl.groundCol.p, t);
    if (!pl.grounded || pl.groundCol !== col) return;
    // بعد از دو بار سقوط در همین تکه، با کمک رد شو
    if ((this.deathsAt.get(this.i) || 0) >= 2) return this.startAssist(e, t, 0.3);
    const [lx, lz] = pl.localOf(col, pl.pos.x, pl.pos.z);
    const fwd = Math.sign(a.lz - lz) || 1;
    // صبر برای لیزر و چکش: عبور را پیش‌بینی کن و اگر برخورد دارد، بایست
    if (e.wait === 'laser' || e.wait === 'hammer') {
      for (const H of mgr.course.hazards) {
        if (!H.plat || H.plat.id !== pid || (H.type !== 'laser' && H.type !== 'hammer')) continue;
        const ahead = (H.lz - lz) * fwd;
        if (ahead < (H.type === 'laser' ? -(PHYS.radius + 0.12) : -0.9) || ahead > 2.8) continue;
        if (this.hazardOnPath(H, col, lx, lz, fwd, t)) { input.mag = 0; input.x = 0; input.z = 0; break; }
      }
      // صبر خیلی طولانی: با کمک رد شو
      this.hazWait = input.mag === 0 ? (this.hazWait || 0) + BOT_H : 0;
      if (this.hazWait > 6) { this.hazWait = 0; return this.startAssist(e, t, 0.3); }
    }
    // سُر خوردن زیر میله (اگر پشت میله ایستاده‌ایم، کمی عقب برو تا سرعت بگیری)
    const hs = Math.hypot(pl.vel.x, pl.vel.z);
    for (const H of mgr.course.hazards) {
      if (H.type !== 'bar' || (H.plat && H.plat.id !== pid)) continue;
      const ahead = (H.lz - lz) * fwd;
      if (ahead > 0.3 && ahead < 1.5 && pl.slideT <= 0) input.slide = true;
      if (Math.abs(ahead) < 1.2) input.slideHeld = true;
      if (ahead > -0.2 && ahead < 0.9 && hs < 2.6 && pl.slideT <= 0) this.backupT = 0.3;
    }
    if (this.backupT > 0) {
      this.backupT -= BOT_H;
      input.x = -input.x; input.z = -input.z;
      input.slide = false;
    }
    // پریدن از روی بازوی چرخان: زمان پرش را با شبیه‌سازی پیدا کن
    if (e.hop) {
      const hp = this.hopPlan;
      if ((!hp || hp.e !== e || t > hp.until) && (mgr.planLeft() > 0 || !hp)) {
        const t0 = performance.now();
        this.hopPlan = this.planHop(e, a, t);
        mgr.planSpent += performance.now() - t0;
      }
      const P = this.hopPlan;
      if (P) {
        if (P.stand) { input.x = 0; input.z = 0; input.mag = 0; }
        if (P.at !== null && t >= P.at && !P.done) { pl.jumpBuf = 0.1; this.hopHold = P.hold; P.done = true; P.until = t + 0.5; }
      }
      this.hopHold = (this.hopHold || 0) - BOT_H;
      input.jumpHeld = this.hopHold > 0;
    }
    if (input.mag === 0) this.lastProgressT = Math.max(this.lastProgressT, t - 10);
  }
  // برنامهٔ پرش روی سکوی بازوی چرخان: [ایستادن؟، زمان پرش، مدت نگه داشتن]
  planHop(e, a, t0, standOnly = false) {
    const opts = standOnly ? HOP_STAND : HOP_ALL;
    for (const [stand, at] of opts) {
      const r = this.simulateRun(e, a, t0, stand, at, 0.22);
      if (r) return { e, stand, at: at === null ? null : t0 + at, hold: 0.22, until: t0 + (at === null ? 0.3 : at + 0.9), done: false };
    }
    return { e, stand: true, at: null, hold: 0, until: t0 + 0.1, done: false };
  }
  simulateRun(e, a, t0, stand, hopAt, hold) {
    const mgr = this.mgr, W = mgr.planWorld, L = this.L;
    const P = this.copyToPlanner(W);
    let hit = false;
    P.events = { onKnock: () => (hit = true), onZap: () => (hit = true) };
    const col = W.colliders[a.p];
    const inp = mgr.planInput, tw = mgr.planTw;
    W.update(t0 - BOT_H);
    let hh = 0;
    const hk = hopAt === null ? -1 : Math.round(hopAt / BOT_H);
    for (let k = 0; k < 1.3 / BOT_H; k++) {
      const t = t0 + k * BOT_H;
      W.update(t);
      anchorWorld(L, a, t, tw);
      const dx = tw.x - P.pos.x, dz = tw.z - P.pos.z, d = Math.hypot(dx, dz);
      let m = stand ? 0 : d > 0.6 ? 1 : d / 0.6;
      if (!P.grounded) m = stand ? 0 : clamp(d / 3, 0.15, 0.55);
      inp.x = (dx / (d || 1)) * m; inp.z = (dz / (d || 1)) * m; inp.mag = m;
      inp.slide = false; inp.slideHeld = false;
      if (k === hk && P.grounded) { P.jumpBuf = 0.1; hh = hold; }
      hh -= BOT_H;
      inp.jumpHeld = hh > 0;
      P.step(BOT_H, inp, mgr.planAdapter, t);
      if (hit) return false;
      if (P.pos.y < col.top - 1.5) return false;
      if (!stand && d < 0.5 && P.grounded) return true;
    }
    return P.grounded && P.groundCol === col;
  }
  // آیا با دویدن از همین حالا، مانع به ما می‌خورد؟
  hazardOnPath(H, col, lx, lz, fwd, t) {
    const vmax = Math.max(4, this.pl.maxSpeed);
    const v0 = Math.hypot(this.pl.vel.x, this.pl.vel.z);
    const r = PHYS.radius;
    const top = col.top;
    for (let tau = 0; tau <= 0.75; tau += 0.04) {
      // شتاب واقعی از سرعت فعلی تا بیشینه
      const ta = Math.max(0, (vmax - v0) / PHYS.groundAccel);
      const dist = tau < ta ? v0 * tau + 0.5 * PHYS.groundAccel * tau * tau : v0 * ta + 0.5 * PHYS.groundAccel * ta * ta + vmax * (tau - ta);
      const z = lz + fwd * Math.max(0, dist - 0.1);
      if (H.type === 'laser') {
        if (Math.abs(z - H.lz) < r + (tau > 0 ? 0.35 : 0.1) && laserOn(H, t + tau)) return true;
      } else {
        const th = Math.sin((t + tau) * H.speed + H.phase) * H.amp;
        const pivotY = col.cy + (H.pivotY || 0);
        const hx = Math.sin(th) * H.arm, hy = pivotY - Math.cos(th) * H.arm;
        const zc = clamp(z, H.lz - 0.75, H.lz + 0.75);
        const yc = clamp(hy, top + r, top + PHYS.height - r);
        if (Math.hypot(lx - hx, yc - hy, z - zc) < 0.62 + r + 0.25) return true;
      }
    }
    return false;
  }
  barAhead(col, pid, a) {
    const [, lz] = this.pl.localOf(col, this.pl.pos.x, this.pl.pos.z);
    for (const H of this.mgr.course.hazards) if (H.plat && H.plat.id === pid && (H.type === 'bar' || H.type === 'vault') && (H.lz - lz) * Math.sign(a.lz - lz) > -0.5) return true;
    return false;
  }
  pastAnchor(col, a) {
    // وقتی از لنگر رد شده‌ایم (نزدیک لبه) لازم نیست برگردیم
    const [, lz] = this.pl.localOf(col, this.pl.pos.x, this.pl.pos.z);
    return Math.abs(lz - a.lz) < 0.35;
  }

  // ---------- تصمیم و اجرای پرش ----------
  jumpStep(e, t, input) {
    const pl = this.pl, b = this.b, mgr = this.mgr, L = this.L;
    // پرش از روی پد فنری: همین حالا در هواییم
    if (e.type === 'bounce' && !pl.grounded) {
      this.ps = this.newJump(e, 1, 0.6);
      this.ps.going = true;
      jumpInput(pl, this.ps, mgr.world, L, t, input, this.tw);
      return;
    }
    if (pl.grounded && pl.groundCol && pl.groundCol.p && pl.groundCol.p.id !== this.cur && !this.detour) {
      const gp = pl.groundCol.p;
      if (gp.id === e.b.p) { this.advance(t); return; }
      this.cur = gp.id;
    }
    if (!pl.grounded || pl.busy) {
      // هنوز در هوا یا در حرکت ویژه (مثل بالا رفتن از لبه): به سمت وسط سکوی فعلی تا نیفتد
      this.safeInput(input, pl.lastGround, 0.5);
      return;
    }
    // میانبر: رقبای ماهر گاهی از مسیر مخفی می‌روند
    if (!this.detour && this.tryShortcut(t)) return this.routeStep(t, input);
    this.wait += BOT_H;
    if ((this.wait > 7 || (this.deathsAt.get(this.i) || 0) >= 2) && this.assistReady(e, t)) { this.startAssist(e, t); return; }
    // برنامه‌ریزی تدریجی: در هر گام چند گزینه تا جایی که بودجهٔ زمانی فریم اجازه دهد
    this.planT = (this.planT || 0) - BOT_H;
    if (this.planT <= 0 && mgr.planLeft() > 0) {
      const v = this.choose(e, t);
      if (v) {
        this.ps = v;
        v.going = true;
        jumpInput(pl, v, mgr.world, L, t, input, this.tw);
        b.mode = 'arc';
        return;
      }
      if (this.vi === 0) this.planT = 0.12; // همهٔ گزینه‌ها رد شدند: کمی صبر و دوباره
    }
    // برنامه‌ای پیدا نشد: برو عقب برای دورخیز و صبر کن
    this.goRunup(e, t, input);
    // روی سکوی بازوی چرخان، موقع صبر از روی بازو بپر
    if (mgr.sweeperOn.has(this.cur)) this.sweeperGuard(e, t, input);
  }
  sweeperGuard(e, t, input) {
    const pl = this.pl, col = this.mgr.world.colliders[this.cur];
    const hp = this.guardPlan;
    if (!hp || (t > hp.until && this.mgr.planLeft() > 0)) {
      const [lx, lz] = pl.localOf(col, pl.pos.x, pl.pos.z);
      const t0 = performance.now();
      this.guardPlan = this.planHop(e, { p: this.cur, lx, lz }, t, true);
      this.mgr.planSpent += performance.now() - t0;
    }
    const P = this.guardPlan;
    if (P.stand) { input.x = 0; input.z = 0; input.mag = 0; }
    if (P.at !== null && t >= P.at && !P.done) { pl.jumpBuf = 0.1; this.hopHold = P.hold; P.done = true; P.until = t + 0.5; }
    this.hopHold = (this.hopHold || 0) - BOT_H;
    input.jumpHeld = this.hopHold > 0;
  }
  safeInput(input, col, mag) {
    if (!col || !col.p) return;
    const pl = this.pl;
    const dx = col.cx - pl.pos.x, dz = col.cz - pl.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.3) return;
    const m = mag * Math.min(1, d / 1.2);
    input.x = (dx / d) * m; input.z = (dz / d) * m; input.mag = m;
  }
  newJump(e, mag, look, hold = 0.5) {
    return { e, cur: this.cur, look, mag, hold, jumpHold: 0, released: false, graT: 0, k: 0, left: false, going: false, trick: false, synthetic: !!e.synthetic };
  }
  // گزینه‌های پرش را یکی‌یکی پیش‌بینی کن (تا بودجهٔ فریم) و اولین موفق را برگردان
  choose(e, t) {
    const b = this.b, mgr = this.mgr;
    const rng = mgr.rng;
    if (this.chooseFor !== e) {
      this.chooseFor = e;
      this.vi = 0;
      // اشتباه عمدی (کم‌مهارت‌ها بیشتر؛ بعد از چند سقوط کمتر) — یک بار برای هر پرش
      const hard = e.hard ?? 0.3;
      const pf = clamp(hard * (1.05 - b.skill) * (0.2 + mgr.d * 0.6), 0.002, 0.1) * Math.pow(0.45, b.recentFalls || 0) * mgr.mistakeMul;
      if (e.type === 'jump' && rng() < pf) return this.newJump(e, 1, 1.1 + rng() * 0.9);
    }
    // گزینه‌ها: [شدت دویدن، فاصلهٔ پرش از لبه، مدت نگه داشتن پرش]
    const base = clamp(PHYS.baseSpeed / this.pl.maxSpeed, 0.5, 1);
    const list = e.type === 'jump' ? VARIANTS_JUMP(base) : VARIANTS_OTHER(base);
    for (; this.vi < list.length; this.vi++) {
      if (mgr.planLeft() <= 0) return null;
      const [mag, look, hold] = list[(this.vi + (this.lastVi || 0)) % list.length];
      const v = this.newJump(e, mag, look, hold);
      const t0 = performance.now();
      const res = this.simulate(v, t);
      mgr.planSpent += performance.now() - t0;
      // روی سکوی چشمک‌زن فقط وقتی فرود بیا که بعدش هنوز مدتی روشن بماند
      const tp = this.L.platforms[e.b.p];
      if (res.ok && tp.kind === 'blink' && !(blinkOn(tp, t + res.time + 0.25) && blinkOn(tp, t + res.time + Math.min(0.9, tp.period * 0.22)))) continue;
      if (res.ok) {
        v.trick = res.air > 0.85 && b.skill > 0.45 && rng() < 0.25 + b.skill * 0.5 && this.pl.flags.tricks;
        this.lastVi = (this.vi + (this.lastVi || 0)) % list.length; // گزینهٔ موفق را اول امتحان کن
        this.vi = 0;
        return v;
      }
    }
    this.vi = 0;
    // زیر پا امن نیست (چشمک‌زن در حال خاموش شدن یا فروریختنی): بهترین تلاش، بدون صبر
    const cp = this.L.platforms[this.cur];
    if (cp && ((cp.kind === 'blink' && !blinkOn(cp, t + 0.3)) || (cp.kind === 'crumble' && this.wait > 0.35))) return this.newJump(e, 1, 0.6, 0.5);
    return null;
  }
  // پیش‌بینی دقیق: همان گام‌ها، همان زمان‌ها، در دنیای پیش‌بینی
  simulate(v, t0) {
    const mgr = this.mgr, W = mgr.planWorld, L = this.L;
    const P = this.copyToPlanner(W);
    let landed = null;
    P.events = { onBounce: (p) => (landed = p) };
    const ps = { ...v, k: 0, jumpHold: v.jumpHold, released: false, graT: 0, left: false };
    W.update(t0 - BOT_H);
    const inp = mgr.planInput;
    const tw = mgr.planTw;
    const seg = L.platforms[v.cur].seg;
    const killY = killYFor(L, seg);
    const maxT = v.e.type === 'jump' || v.e.type === 'bounce' ? 3 : 4.5;
    let airT = 0;
    for (let k = 0; k < maxT / BOT_H; k++) {
      const t = t0 + k * BOT_H;
      W.update(t);
      landed = null;
      jumpInput(P, ps, W, L, t, inp, tw);
      P.step(BOT_H, inp, mgr.planAdapter, t);
      ps.k++;
      if (!P.grounded) airT += BOT_H;
      const r = jumpOutcome(P, ps, W, L, landed, killY);
      if (r === 'ok') return this.settled(P, W, t, ps.e.b.p, landed) ? { ok: true, time: k * BOT_H, air: airT } : { ok: false };
      if (r === 'fail' || r === 'back') return { ok: false };
    }
    return { ok: false };
  }
  // بعد از فرود پیش‌بینی‌شده، چند گام دیگر: آیا واقعاً روی سکو می‌ماند؟ (مثلاً لبهٔ سکوی متحرک)
  settled(P, W, t0, pid, landed) {
    if (landed || P.zip || P.swing || P.grap || !P.grounded) return true;
    const gc = P.groundCol;
    const inp = this.mgr.planInput;
    for (let k = 1; k <= 14; k++) {
      const t = t0 + k * BOT_H;
      W.update(t);
      const c = P.groundCol || gc;
      const dx = c.cx - P.pos.x, dz = c.cz - P.pos.z, d = Math.hypot(dx, dz) || 1;
      const m = d > 0.3 ? 0.6 : 0;
      inp.x = (dx / d) * m; inp.z = (dz / d) * m; inp.mag = m; inp.jumpHeld = false; inp.slide = false; inp.slideHeld = false;
      P.step(BOT_H, inp, this.mgr.planAdapter, t);
      if (P.busy) continue;
      if (!P.grounded && P.vel.y < -1) return false;
    }
    return P.grounded || P.busy;
  }
  // کپی وضعیت بازیکن واقعی در بازیکن پیش‌بینی
  copyToPlanner(W) {
    const P = this.mgr.planner, src = this.pl;
    P.reset();
    P.baseSpeed = src.baseSpeed; P.baseJump = src.baseJump; P.canDouble = false; P.maxSpeed = src.maxSpeed; P.jumpV = src.jumpV;
    P.tricksOwned = src.tricksOwned; P.hasGrapple = src.hasGrapple; P.flags = { ...src.flags, tricks: false };
    P.mods.speed = src.mods.speed; P.mods.gravity = src.mods.gravity;
    P.pos.copy(src.pos); P.vel.copy(src.vel); P.yaw = src.yaw; P.prevYaw = src.prevYaw;
    for (const k of TIMERS) if (typeof src[k] === 'number') P[k] = src[k];
    P.pu.spring = src.pu.spring; P.pu.jet = 0;
    P.padDir.copy(src.padDir);
    P.grounded = src.grounded;
    P.groundCol = src.groundCol ? W.colliders[src.groundCol.id] || null : null;
    P.lastGround = P.groundCol;
    return P;
  }
  goRunup(e, t, input) {
    const pl = this.pl, col = this.mgr.world.colliders[this.cur], L = this.L;
    if (!col) return;
    if (!(MECH_TYPES.has(e.type) && mechAim(this.mgr.world.mech, e, this.tw))) anchorWorld(L, e.b, t, this.tw);
    let dx = this.tw.x - pl.pos.x, dz = this.tw.z - pl.pos.z;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl; dz /= dl;
    // نقطه‌ای حدود ۲ متر عقب‌تر روی همین سکو (در مختصات سکو، تا روی سکوی متحرک هم درست بماند)
    if (!this.runupPt || this.runupFor !== e) {
      let best = null;
      for (let back = 2.2; back > 0.4; back -= 0.45) {
        const bx = pl.pos.x - dx * back, bz = pl.pos.z - dz * back;
        if (pl.supports(col, bx, bz, -0.4)) { const [lx, lz] = pl.localOf(col, bx, bz); best = { lx, lz }; break; }
      }
      this.runupPt = best || { lx: 0, lz: 0 };
      this.runupFor = e;
    }
    const R = pl.worldOf(col, this.runupPt.lx, this.runupPt.lz, this._rw || (this._rw = { x: 0, z: 0 }));
    {
      const rx = R.x - pl.pos.x, rz = R.z - pl.pos.z, rd = Math.hypot(rx, rz);
      if (rd > 0.25) { input.mag = Math.min(1, rd / 0.8) * 0.7; input.x = (rx / rd) * input.mag; input.z = (rz / rd) * input.mag; }
    }
    // رو به هدف بایست
    if (input.mag === 0) pl.yaw = Math.atan2(dx, dz);
  }

  afterJump(t, timeout = false) {
    const pl = this.pl, L = this.L, ps = this.ps;
    this.ps = null;
    this.needRunup = false;
    this.runupPt = null;
    this.b.mode = 'run';
    if (timeout && !pl.grounded) return;
    // کجا فرود آمدیم؟
    if (pl.swing || pl.zip) {
      const W = this.mgr.world;
      const g = (pl.swing || pl.zip).g;
      const gi = W.grabs.indexOf(g);
      const k = L.route.findIndex((r, idx) => idx >= this.i && r.grab === gi);
      if (k >= 0 && (!this.detour)) { this.i = k; this.b.entry = k; this.ps = this.newJump(L.route[k], 1, 0.6); this.ps.going = true; this.lastProgressT = t; return; }
    }
    const gp = pl.groundCol && pl.groundCol.p;
    if (gp && ps && gp.id === ps.e.b.p) { this.cur = gp.id; this.advance(t); return; }
    if (this.landed && ps && this.landed.id === ps.e.b.p) { this.cur = this.landed.id; this.advance(t); return; }
    if (gp) this.resync(gp, t);
  }
  // بعد از فرود روی سکوی غیرمنتظره، اندیس مسیر را پیدا کن
  resync(p, t) {
    if (p.hidden) return;
    const k = this.mgr.landIndex.get(p.id);
    if (k === undefined) return;
    this.detour = null;
    this.cur = p.id;
    if (k + 1 !== this.i) { this.i = k + 1; this.b.entry = this.i; this.lastProgressT = t; }
  }
  tryShortcut(t) {
    const chains = this.L.shortcutChains;
    if (!chains || !chains.length) return false;
    const b = this.b;
    for (const ch of chains) {
      if (ch.a !== this.cur || this.usedShortcuts.has(ch)) continue;
      this.usedShortcuts.add(ch);
      const know = b.skill > 0.55 && this.mgr.rng() < (b.skill - 0.4) * 0.9;
      if (!know) continue;
      const k = this.mgr.landIndex.get(ch.b);
      if (k === undefined) continue;
      this.detour = [...ch.steps, ch.b].map((pid) => ({ type: 'jump', b: { p: pid, lx: 0, lz: 0 }, h: 1, hard: 0.05, synthetic: true }));
      this.detourResume = k + 1;
      return true;
    }
    return false;
  }

  // ---------- کمک: اگر واقعاً گیر کرد، یک پرش قوسی مطمئن ----------
  // کمک روی سکوی چشمک‌زن فقط وقتی که هنگام رسیدن روشن است و مدتی روشن می‌ماند (وگرنه از میانش می‌افتد)
  assistReady(e, t) {
    const L = this.L, tp = L.platforms[e.b.p], cp = L.platforms[this.cur];
    if (tp.kind !== 'blink' || this.wait > 14) return true;
    if (cp && cp.kind === 'blink' && !blinkOn(cp, t + 0.25)) return true; // زیر پا خاموش می‌شود: همین حالا
    const w = anchorWorld(L, e.b, t + 1, this.tw);
    const T = clamp(Math.hypot(w.x - this.pl.pos.x, w.z - this.pl.pos.z) / 8, 0.4, 1.4);
    return blinkOn(tp, t + T) && blinkOn(tp, t + T + Math.min(1.1, tp.period * tp.onFrac * 0.7));
  }
  startAssist(e, t, hMin = 1.2) {
    const pl = this.pl;
    const from = pl.pos.clone();
    const to = anchorWorld(this.L, e.b, t + 1, {});
    const D = Math.hypot(to.x - from.x, to.z - from.z);
    this.assist = { e, from, T: clamp(D / 8, 0.4, 1.4), s: 0, h: Math.max(hMin, (to.y - from.y) * 0.6 + hMin * 0.8), t0: t };
    this.ps = null;
    this.phase = 'assist';
    this.b.mode = 'arc';
    pl.grounded = false;
    pl.groundCol = null;
  }
  assistStep(t) {
    const a = this.assist, pl = this.pl, L = this.L;
    a.s += BOT_H / a.T;
    const s = Math.min(1, a.s);
    const end = anchorWorld(L, a.e.b, t, this.tw);
    pl.pos.set(lerp(a.from.x, end.x, s), lerp(a.from.y, end.y, s) + 4 * a.h * s * (1 - s), lerp(a.from.z, end.z, s));
    pl.vel.set((end.x - a.from.x) / a.T, 0, (end.z - a.from.z) / a.T);
    if (s >= 1) {
      pl.pos.set(end.x, end.y + 0.02, end.z);
      pl.vel.set(0, 0, 0);
      pl.grounded = true;
      pl.groundCol = this.mgr.world.colliders[a.e.b.p];
      pl.lastGround = pl.groundCol;
      this.phase = 'route';
      this.cur = a.e.b.p;
      this.advance(t);
      this.b.mode = 'run';
    }
  }

  // ---------- پایان و سقوط ----------
  reachFinish(t) {
    const b = this.b, L = this.L, mgr = this.mgr;
    if (b.finished) return;
    b.finished = true;
    b.finishTime = mgr.raceTimeOf(t);
    this.phase = 'finish';
    b.mode = 'walkFinish';
    const p = L.platforms[L.finish.plat];
    this.slot = { p: p.id, lx: clamp((b.idx - 2.5) * 2, -p.sx / 2 + 1, p.sx / 2 - 1), lz: 1.5 + (b.idx % 2) * 1.5 };
    mgr.events.botFinished && mgr.events.botFinished(b);
  }
  finishWalk(t, input) {
    const pl = this.pl, b = this.b;
    if (!this.slot) return;
    anchorWorld(this.L, this.slot, t, this.tw);
    const dx = this.tw.x - pl.pos.x, dz = this.tw.z - pl.pos.z, d = Math.hypot(dx, dz);
    if (d > 0.25) { input.mag = Math.min(0.45, d); input.x = (dx / d) * input.mag; input.z = (dz / d) * input.mag; }
    else {
      b.mode = 'done';
      pl.cele = true;
      const fy = this.L.platforms[this.L.finish.plat].yaw + Math.PI;
      pl.yaw += wrapAngle(fy - pl.yaw) * 0.08;
    }
  }
  die(zap, stuck = false) {
    const b = this.b, pl = this.pl;
    if (this.phase === 'respawn' || b.finished) return;
    // سپر: نجات روی آخرین جای امن
    if (this.shield && pl.lastSafe && !stuck) {
      this.shield = false;
      const ls = pl.lastSafe;
      pl.spawn({ x: ls.x, y: ls.y, z: ls.z }, pl.yaw);
      pl.groundCol = ls.col; pl.lastGround = ls.col; pl.grounded = true;
      this.ps = null;
      return;
    }
    this.phase = 'respawn';
    this.respawnT = zap ? 0.8 : 1.1;
    this.ps = null;
    this.detour = null;
    b.falls = (b.falls || 0) + 1;
    b.recentFalls = (b.recentFalls || 0) + 1;
    this.deathsAt.set(this.i, (this.deathsAt.get(this.i) || 0) + 1);
    b.mode = 'respawn';
    b.char.root.visible = false;
    this.mgr.events.botFell && this.mgr.events.botFell(b);
  }
  respawn(t) {
    const b = this.b, pl = this.pl, L = this.L, mgr = this.mgr;
    const pid = this.respawnPlat;
    const lane = { p: pid, lx: mgr.laneFor(b, pid), lz: pid === L.start.plat ? -3 : 0 };
    const w = anchorWorld(L, lane, t, {});
    pl.spawn(w, L.platforms[pid].yaw);
    pl.groundCol = mgr.world.colliders[pid];
    pl.lastGround = pl.groundCol;
    pl.grounded = true;
    this.cur = pid;
    this.i = this.respawnEntry;
    b.entry = this.i;
    this.phase = 'route';
    this.lastProgressT = t;
    this.wait = 0;
    this.needRunup = false;
    b.knocked = false;
    b.mode = 'run';
    b.char.root.visible = !b.out;
    this.prev.copy(pl.pos);
    mgr.events.botRespawn && mgr.events.botRespawn(b);
  }

  // ---------- هر فریم: نمایش با درون‌یابی ----------
  visual(dt, alpha) {
    const b = this.b, pl = this.pl;
    if (this.phase === 'respawn') return;
    // رقبای دور: انیمیشن با نرخ کمتر (جزئیات کمتر برای روانی)
    this.lodAcc = (this.lodAcc || 0) + dt;
    if (!this.mgr.lodFar(b) || this.lodAcc > 0.1) { pl.updateVisual(this.lodAcc); this.lodAcc = 0; }
    const r = b.char.root;
    r.position.set(lerp(this.prev.x, pl.pos.x, alpha), lerp(this.prev.y, pl.pos.y, alpha) + pl.visOffY, lerp(this.prev.z, pl.pos.z, alpha));
    b.pos.copy(r.position);
    b.vel.copy(pl.vel);
    b.yaw = pl.yaw;
    if (this.phase === 'route' && b.mode !== 'arc') b.mode = pl.grounded ? 'run' : 'arc';
    const inAir = this.ps && this.ps.going ? Math.min(0.9, this.ps.k * BOT_H) : 0.1;
    b.progress = b.finished ? 1e6 - b.finishTime : this.i + inAir;
  }
}

// گروه‌بندی میانبرها برای خلبان‌ها: { a, b, steps[] }
export function shortcutChains(L) {
  if (L.shortcutChains) return L.shortcutChains;
  return [];
}

// ساخت دنیای فیزیکی رقبا و دنیای پیش‌بینی
export function makeBotWorlds(L, groundY) {
  return {
    world: new PhysicsWorld(L, { groundY, bind: false }),
    planWorld: new PhysicsWorld(L, { groundY, bind: false }),
  };
}
