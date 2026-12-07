// کنترل بازیکن + فیزیک: دویدن، پرش، پرش دوبل، سُر، دیواردوی، بالا رفتن از لبه، آویزان شدن،
// تاب روی میله، طناب سُرسُره، قلاب، پرش از مانع، غلت، حرکت نمایشی، نوار جریان، تمرکز و دش، قدرت‌ها،
// و سازوکارهای مسیر: سُر روی ریل، پد سرعت، فن هوا، دروازهٔ جادویی (داده و ثابت‌ها در mech-phys.js)
import * as THREE from 'three';
import { PHYS } from './config.js';
import { Character } from './character.js';
import { clamp, damp, dampAngle, lerp, wrapAngle, smoothstep } from './util.js';
import { laserOn } from './level.js';
import { MECH, railSeg, railPoint } from './mech-phys.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
export const TRICK_TIME = 0.5;
const HANG_DROP = 2.02; // فاصلهٔ کف پا تا لبه هنگام آویزان بودن
const SWING_L = 2.0;
// آب‌وهوای اثرگذار (cinema-wx.js): ضریب شتاب و اصطکاک زمین، سقف سرعت و باد پهلو در هوا؛ پیش‌فرض بی‌اثر.
// هر Player که باید هوا را حس کند (بازیکن، رقبا، حل‌کننده) یک env از cinema-wx می‌گیرد.
export const CALM = Object.freeze({ accel: 1, friction: 1, topSpeed: 1, windX: 0, windZ: 0 });

function stubChar() {
  return {
    root: { position: new V3(), rotation: { set() {} }, quaternion: new THREE.Quaternion(), scale: new V3(1, 1, 1) },
    triggerFlip() {}, triggerLand() {}, trick() {}, update() {}, updateScarf() {}, emote() {}, wave() {},
  };
}

export class Player {
  constructor(look, events, opts = {}) {
    this.headless = !!opts.headless;
    this.char = this.headless ? stubChar() : new Character(look, { scarf: false });
    this.events = events || {};
    this.pos = new V3();
    this.vel = new V3();
    this.yaw = 0;
    this.near = [];
    this.mods = { gravity: 1, speed: 1 };
    this.env = CALM;
    this.flags = { tricks: true, flow: true, moves: true, powerups: true };
    this.setAbilities({ speed: 0, jump: 0, doubleJump: 0, magnet: 0 }, null);
    this.reset();
    this._t = { a: new V3(), b: new V3(), c: new V3() };
  }
  setAbilities(u, owned) {
    this.baseSpeed = PHYS.baseSpeed * (1 + PHYS.speedPerUpgrade * (u.speed || 0));
    this.baseJump = PHYS.baseJump * (1 + PHYS.jumpPerUpgrade * (u.jump || 0));
    this.canDouble = !!u.doubleJump;
    this.magnet = (u.magnet || 0) * 0.9;
    this.tricksOwned = new Set((owned && owned.tricks) || ['front']);
    this.hasGrapple = !!(owned && owned.grapple);
    this.hasFocus = !!(owned && owned.focus);
    // تجهیزات (powers-data.js): لباس مقاوم، قلاب بلندتر، دستکش چسبنده؛ بدون آن‌ها همان فیزیک قبلی (حل‌گر و رقبا)
    this.armorK = 1 - 0.08 * (u.armor || 0);
    this.hookRange = 16 * (1 + 0.1 * (u.hookRange || 0));
    this.wallRunT = PHYS.wallRunTime * (1 + 0.08 * (u.grip || 0));
    this.maxSpeed = this.baseSpeed;
    this.jumpV = this.baseJump;
  }
  reset() {
    this.grounded = false;
    this.groundCol = null;
    this.lastGround = null;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.trickBuf = 0;
    this.grappleBuf = 0;
    this.slideBuf = 0;
    this.usedDouble = false;
    this.cutDone = true;
    this.slideT = 0;
    this.slideCd = 0;
    this.slideDir = new V3();
    this.slideSpeed = 0;
    this.wall = null;
    this.wallCd = 0;
    this.mantle = null;
    this.hang = null;
    this.swing = null;
    this.zip = null;
    this.grap = null;
    this.vault = null;
    this.roll = null;
    this.grabCd = 0;
    this.knockT = 0;
    this.height = PHYS.height;
    this.fallStartY = 0;
    this.visOffY = 0;
    this.frozen = false;
    this.cele = false;
    this.bank = 0;
    this.prevYaw = this.yaw || 0;
    this.trick = null;
    this.airTricks = 0;
    this.combo = 0;
    this.comboT = 0;
    this.boostT = 0;
    this.flow = 0;
    this.overT = 0;
    this.hardT = 0;
    this.stumbleT = 0;
    this.energy = 1;
    this.focusOn = false;
    this.pu = { jet: 0, shield: false, coin2: 0, magnet: 0, spring: 0 };
    this.lastSafe = null;
    this.airT = 0;
    // سازوکارهای مسیر
    this.grind = null;
    this.railCd = 0;
    this.padT = 0;
    this.padCd = 0;
    this.padSpeed = 0;
    this.padDir = new V3();
    this.padFly = false; // پرش با سرعت پد: تا فرود، سرعت آرام کم می‌شود
    this.portalCd = 0;
    this.tpN = 0; // شمارندهٔ عبور از دروازه (برای خلبان‌ها)
    this.inFan = -1;
  }
  spawn(p, yaw) {
    const keepPU = this.pu && this.pu.shield;
    const flow = this.flow;
    this.reset();
    this.flow = flow * 0.5;
    if (keepPU) this.pu.shield = true;
    this.pos.set(p.x, p.y + 0.02, p.z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.prevYaw = yaw;
    this.char.root.position.copy(this.pos);
    this.char.root.rotation.set(0, yaw, 0);
  }
  get busy() {
    return !!(this.mantle || this.hang || this.swing || this.zip || this.vault || this.grind);
  }

  // ---------- هندسه ----------
  localOf(c, x, z) {
    const dx = x - c.cx, dz = z - c.cz;
    return [c.cos * dx - c.sin * dz, c.sin * dx + c.cos * dz];
  }
  worldOf(c, lx, lz, out) {
    out.x = c.cx + c.cos * lx + c.sin * lz;
    out.z = c.cz - c.sin * lx + c.cos * lz;
    return out;
  }
  supports(c, x, z, margin) {
    if (!c.solid) return false;
    if (c.shape === 'cyl') {
      const dx = x - c.cx, dz = z - c.cz;
      return dx * dx + dz * dz < (c.r + margin) * (c.r + margin);
    }
    const [lx, lz] = this.localOf(c, x, z);
    return Math.abs(lx) < c.hx + margin && Math.abs(lz) < c.hz + margin;
  }

  // ---------- یک زیرگام فیزیک ----------
  step(h, input, course, t) {
    if (this.frozen) return;
    const P = this.pos, Vv = this.vel;
    const r = PHYS.radius;
    const near = course.nearby(P, 8, this.near);
    const F = this.flags;

    // زمان‌سنج‌ها
    this.boostT -= h; this.overT -= h; this.hardT -= h; this.stumbleT -= h; this.comboT -= h; this.grabCd -= h;
    this.jumpBuf -= h; this.trickBuf -= h; this.grappleBuf -= h; this.slideBuf -= h;
    this.slideCd -= h; this.wallCd -= h; this.knockT -= h;
    this.padT -= h; this.padCd -= h; this.railCd -= h; this.portalCd -= h;
    if (this.padT > 0 && !this.grounded) this.padFly = true;
    if (input.slide) this.slideBuf = 0.35;
    const pu = this.pu;
    pu.jet = Math.max(0, pu.jet - h); pu.coin2 = Math.max(0, pu.coin2 - h); pu.magnet = Math.max(0, pu.magnet - h); pu.spring = Math.max(0, pu.spring - h);
    this.maxSpeed = this.baseSpeed * this.mods.speed * (this.boostT > 0 ? 1.25 : 1) * (this.overT > 0 ? 1.4 : 1) * (this.hardT > 0 ? 0.45 : 1) * (this.stumbleT > 0 ? 0.5 : 1);
    if (this.grounded) this.maxSpeed *= this.env.topSpeed; // برف: دویدن کندتر، برد پرش همان
    this.jumpV = this.baseJump * (pu.spring > 0 ? 1.4 : 1);
    const G = PHYS.gravity * this.mods.gravity;

    // حمل توسط سکوی متحرک
    if (this.grounded && this.groundCol && (this.groundCol.dynamic || this.groundCol.local)) {
      const c = this.groundCol;
      if (c.dyaw) {
        const ox = P.x - (c.cx - c.dx), oz = P.z - (c.cz - c.dz);
        const cs = Math.cos(c.dyaw), sn = Math.sin(c.dyaw);
        P.x = c.cx + cs * ox + sn * oz;
        P.z = c.cz - sn * ox + cs * oz;
        this.yaw += c.dyaw;
      } else {
        P.x += c.dx;
        P.z += c.dz;
      }
      P.y += c.dy;
    }

    // حالت‌های ویژه (بدون فیزیک معمولی)
    if (this.mantle) return this.stepMantle(h);
    if (this.vault) return this.stepVault(h);
    if (this.hang) return this.stepHang(h, input);
    if (this.swing) return this.stepSwing(h, input, G);
    if (this.zip) return this.stepZip(h, input, G);
    if (this.grind) return this.stepGrind(h, input, G);
    const M = course.pw && course.pw.mech && course.pw.mech.any ? course.pw.mech : null;

    // نگه‌داشتن تماس با زمین
    if (this.grounded) {
      const c = this.groundCol;
      const ok = c && c.solid && this.supports(c, P.x, P.z, r * 0.55) && Math.abs(P.y - c.top) < 0.35;
      if (ok) P.y = c.top;
      else {
        let best = null;
        for (const o of near) {
          if (!o.solid || o.top > P.y + 0.05 || o.top < P.y - 0.32) continue;
          if (this.supports(o, P.x, P.z, r * 0.55) && (!best || o.top > best.top)) best = o;
        }
        if (best) { this.groundCol = best; P.y = best.top; }
        else {
          this.grounded = false;
          this.groundCol = null;
          this.coyote = PHYS.coyote;
          this.fallStartY = P.y;
          this.airT = 0;
        }
      }
    }
    if (!this.grounded) { this.coyote -= h; this.airT += h; }
    if (this.grounded && this.groundCol && this.groundCol.solid && !this.groundCol.dynamic && this.groundCol.kind !== 'crumble' && this.groundCol.kind !== 'bounce') {
      if (!this.lastSafe) this.lastSafe = { x: 0, y: 0, z: 0, col: null };
      this.lastSafe.x = P.x; this.lastSafe.y = P.y; this.lastSafe.z = P.z; this.lastSafe.col = this.groundCol;
    }

    const kind = this.groundCol ? this.groundCol.kind : '';
    let tx = input.x * this.maxSpeed, tz = input.z * this.maxSpeed;
    const knocked = this.knockT > 0;
    if (knocked) { tx = Vv.x; tz = Vv.z; }

    // غلت
    if (this.roll) {
      this.roll.t += h / 0.55;
      tx = this.roll.dx * this.roll.sp; tz = this.roll.dz * this.roll.sp;
      if (this.roll.t >= 1) this.roll = null;
    }

    // سُر خوردن
    if (input.slide && this.grounded && this.slideT <= 0 && this.slideCd <= 0 && !this.roll) {
      const hs = Math.hypot(Vv.x, Vv.z);
      if (hs > 2.5) {
        this.slideT = PHYS.slideTime;
        this.slideDir.set(Vv.x / hs, 0, Vv.z / hs);
        this.slideSpeed = Math.max(hs, this.maxSpeed) * PHYS.slideBoost;
        this.events.onSlide && this.events.onSlide();
      }
    }
    if (this.slideT > 0) {
      this.slideT -= h;
      if (input.mag > 0.1) {
        const ia = Math.atan2(input.x, input.z), sa = Math.atan2(this.slideDir.x, this.slideDir.z);
        const na = sa + clamp(wrapAngle(ia - sa), -1, 1) * h * 1.8;
        this.slideDir.set(Math.sin(na), 0, Math.cos(na));
      }
      const k = lerp(0.72, 1, this.slideT / PHYS.slideTime);
      tx = this.slideDir.x * this.slideSpeed * k;
      tz = this.slideDir.z * this.slideSpeed * k;
      if (this.slideT <= 0 && this.blockedAbove(near, P, r)) this.slideT = 0.08;
      if (this.slideT <= 0) this.slideCd = PHYS.slideCooldown;
    }
    // پد سرعت: پرتاب کوتاه و قوی در جهت فلش‌ها (روی زمین مثل سُر خوردن نگه داشته می‌شود)
    if (M && this.grounded && this.padCd <= 0 && M.pads.length && this.groundCol) this.checkPads(M);
    if (this.padT > 0 && this.grounded && !knocked) {
      if (input.mag > 0.1) {
        const ia = Math.atan2(input.x, input.z), sa = Math.atan2(this.padDir.x, this.padDir.z);
        const na = sa + clamp(wrapAngle(ia - sa), -1, 1) * h * 1.6;
        this.padDir.set(Math.sin(na), 0, Math.cos(na));
      }
      const k = lerp(0.8, 1, this.padT / MECH.padTime);
      tx = this.padDir.x * this.padSpeed * k;
      tz = this.padDir.z * this.padSpeed * k;
    }
    this.height = this.slideT > 0 || this.roll ? PHYS.slideHeight : PHYS.height;
    // آب‌وهوا: باد پهلو فقط در هوا، فقط مؤلفهٔ عمود بر جهت حرکت و متناسب با سرعت (مسیر پرواز را چند درجه کج می‌کند؛
    // هیچ‌وقت باد روبه‌رو که برد پرش را کم کند)
    const E = this.env;
    if (!this.grounded && (E.windX || E.windZ)) {
      const hs = Math.hypot(Vv.x, Vv.z);
      if (hs > 0.5) { const w = ((E.windX * Vv.z - E.windZ * Vv.x) / hs) * Math.min(1, hs / this.maxSpeed); tx += (Vv.z / hs) * w; tz -= (Vv.x / hs) * w; }
    }

    // شتاب
    const ice = this.grounded && kind === 'ice';
    let acc;
    if (this.grounded) acc = ice ? PHYS.iceAccel : input.mag > 0.05 || this.slideT > 0 || this.roll ? PHYS.groundAccel : PHYS.groundDecel;
    else acc = knocked ? 0 : PHYS.airAccel * (this.grap ? 0.5 : 1);
    if (this.grounded && !ice) acc *= input.mag > 0.05 || this.slideT > 0 || this.roll ? E.accel : E.friction; // زمین خیس
    if (this.wall) acc = 0;
    {
      const dx = tx - Vv.x, dz = tz - Vv.z;
      const dl = Math.hypot(dx, dz);
      const mx = acc * h;
      // در هوا سرعت بالاتر از حد (بعد از دش/طناب) را آرام کم کن
      if (!this.grounded && input.mag > 0.1) {
        const cur = Math.hypot(Vv.x, Vv.z);
        if (cur > this.maxSpeed * 1.02) {
          const dot = (Vv.x * input.x + Vv.z * input.z) / Math.max(cur, 1e-4);
          if (dot > 0.6) { tx = Vv.x / cur * Math.max(this.maxSpeed, cur - 3 * h); tz = Vv.z / cur * Math.max(this.maxSpeed, cur - 3 * h); }
        }
      }
      if (this.padFly && !this.grounded) this.padFlight(input, h, knocked);
      else if (dl <= mx) { Vv.x = tx; Vv.z = tz; }
      else if (dl > 0) { Vv.x += (dx / dl) * mx; Vv.z += (dz / dl) * mx; }
    }

    // حرکت نمایشی
    if (this.trickBuf > 0 && F.tricks && !this.grounded && !this.wall && !this.trick && !knocked && !this.grap && this.airT > 0.05) this.startTrick(input);
    if (this.trick) {
      this.trick.t += h / TRICK_TIME;
      if (this.trick.t >= 1) {
        this.airTricks++;
        this.events.onTrickDone && this.events.onTrickDone(this.trick.kind, this.airTricks);
        this.trick = null;
      }
    }

    // پرش‌ها
    if (this.jumpBuf > 0) {
      if (this.grap) {
        this.releaseGrapple(true);
        this.jumpBuf = 0;
      } else if (this.wall) {
        const w = this.wall;
        Vv.x = w.dir.x * this.maxSpeed + w.n.x * PHYS.wallJumpPush;
        Vv.z = w.dir.z * this.maxSpeed + w.n.z * PHYS.wallJumpPush;
        Vv.y = this.jumpV * 0.92;
        this.wall = null;
        this.wallCd = 0.3;
        this.jumpBuf = 0;
        this.usedDouble = false;
        this.cutDone = true;
        this.yaw = Math.atan2(Vv.x, Vv.z);
        this.events.onJump && this.events.onJump('wall');
      } else if (this.grounded || this.coyote > 0) {
        Vv.y = this.jumpV;
        if (this.slideT > 0) { this.slideT = 0; this.slideCd = PHYS.slideCooldown; }
        this.roll = null;
        this.grounded = false;
        this.groundCol = null;
        this.coyote = 0;
        this.jumpBuf = 0;
        this.cutDone = false;
        this.fallStartY = P.y;
        this.airT = 0;
        this.events.onJump && this.events.onJump('ground');
      } else if (this.canDouble && !this.usedDouble && !knocked && pu.jet <= 0) {
        Vv.y = this.jumpV * PHYS.doubleJumpMult;
        if (input.mag > 0.2) {
          const sp = Math.max(Math.hypot(Vv.x, Vv.z), this.maxSpeed * 0.9);
          Vv.x = input.x * sp; Vv.z = input.z * sp;
        }
        this.usedDouble = true;
        this.jumpBuf = 0;
        this.cutDone = true;
        this.fallStartY = Math.max(this.fallStartY, P.y);
        if (!this.trick) this.char.triggerFlip();
        this.events.onJump && this.events.onJump('double');
      }
    }
    if (!input.jumpHeld && !this.cutDone && Vv.y > 0 && !this.noJumpCut) {
      Vv.y *= PHYS.jumpCut;
      this.cutDone = true;
    }

    // قلاب
    if (this.grappleBuf > 0 && this.hasGrapple && F.moves) {
      this.grappleBuf = 0;
      if (this.grap) this.releaseGrapple(false);
      else if (!this.grounded) this.tryGrapple(course);
    }

    // تمرکز و دش
    if (this.hasFocus && F.moves) {
      const want = input.focusHeld && !this.grounded && this.energy > 0.04 && !this.wall;
      if (want) {
        this.focusOn = true;
        this.energy = Math.max(0, this.energy - h * 1.9);
      } else if (this.focusOn) {
        this.focusOn = false;
        if (!this.grounded && this.energy > 0.08) this.dash(input);
      }
      if (this.grounded) this.energy = Math.min(1, this.energy + h * (Math.hypot(Vv.x, Vv.z) > 2 ? 0.45 : 0.2));
    } else this.focusOn = false;

    // دیواردوی
    if (this.wall) {
      const w = this.wall;
      const c = w.col;
      w.t -= h;
      const [lx, lz] = this.localOf(c, P.x, P.z);
      const along = Math.max(this.maxSpeed * 1.05, w.speed);
      Vv.x = w.dir.x * along;
      Vv.z = w.dir.z * along;
      Vv.y -= G * PHYS.wallRunGravity * h;
      if (w.t > this.wallRunT - 0.25) Vv.y = Math.max(Vv.y, 0.8);
      Vv.y = Math.max(Vv.y, -2);
      if (F.flow) this.flow += 0.12 * h;
      if (w.t <= 0 || Math.abs(lz) > c.hz + 0.2 || P.y > c.top - 0.3 || P.y < c.bottom - 0.6) {
        this.wall = null;
        this.wallCd = 0.35;
      } else {
        const tlx = w.side * (c.hx + r + 0.03);
        const dlx = tlx - lx;
        P.x += c.cos * dlx;
        P.z += -c.sin * dlx;
      }
    } else if (!this.grounded && this.wallCd <= 0 && !knocked && !this.grap) {
      for (const c of near) {
        if (!c.wall) continue;
        const [lx, lz] = this.localOf(c, P.x, P.z);
        if (Math.abs(lz) > c.hz + 0.7 || P.y > c.top - 0.8 || P.y < c.bottom - 0.4) continue;
        const dist = Math.abs(lx) - c.hx;
        if (dist > r + 0.6 || dist < -c.hx - 0.3) continue;
        const axis = new V3(c.sin, 0, c.cos);
        const va = Vv.x * axis.x + Vv.z * axis.z;
        if (Math.abs(va) < 2.5) continue;
        const side = Math.sign(lx) || 1;
        this.wall = { col: c, side, t: this.wallRunT, dir: axis.multiplyScalar(Math.sign(va)), n: new V3(c.cos * side, 0, -c.sin * side), speed: Math.abs(va) };
        Vv.y = Math.max(Vv.y, 2.2);
        this.usedDouble = false;
        this.slideT = 0;
        this.trick = null;
        this.events.onWallrun && this.events.onWallrun();
        break;
      }
    }

    // گرانش / جت‌پک
    if (!this.grounded && !this.wall) {
      if (pu.jet > 0) {
        Vv.y = damp(Vv.y, input.jumpHeld ? 7.5 : 4.2, 6, h);
      } else {
        const g = G * (Vv.y < 0 ? PHYS.fallMult : 1);
        Vv.y = Math.max(Vv.y - g * h, -PHYS.maxFall);
      }
    }
    // قدرت‌های جادهٔ ستاره (powers-phys.js): بال‌پرواز، کوبش، جهش زنجیره‌ای؛ فقط بازیکن اصلی دارد
    if (this.powers) this.powers.air(this, h, input, G);
    // فن هوا: ستون باد رو به بالا
    if (M && (M.fans.length || this.inFan >= 0) && !this.wall) this.fanStep(M, h, G);

    // قلاب: کشیدن یا قید طناب
    if (this.grap) this.stepGrapple(h);

    // حرکت عمودی
    if (!this.grounded) {
      const ny = P.y + Vv.y * h;
      if (Vv.y <= 0) {
        let best = null;
        for (const c of near) {
          if (!c.solid || c.wall) continue;
          if (c.top > P.y + 0.06 + Math.max(0, c.dy) || c.top < ny - 0.001) continue;
          if (this.supports(c, P.x, P.z, r * 0.55) && (!best || c.top > best.top)) best = c;
        }
        if (best) {
          const impact = -Vv.y;
          P.y = best.top;
          this.setGround(best, impact, input);
        } else P.y = ny;
      } else {
        let hit = false;
        for (const c of near) {
          if (!c.solid) continue;
          const head = P.y + this.height;
          if (c.bottom >= head - 0.02 && c.bottom <= ny + this.height && this.supports(c, P.x, P.z, r * 0.5)) {
            P.y = c.bottom - this.height - 0.01;
            Vv.y = 0;
            hit = true;
            if (this.grap) this.releaseGrapple(false);
            break;
          }
        }
        if (!hit) P.y = ny;
      }
    }

    // حرکت افقی + برخورد با دیواره‌ها
    P.x += Vv.x * h;
    P.z += Vv.z * h;
    if (this.grounded && kind === 'conveyor' && this.groundCol && this.groundCol.p && this.groundCol.p.belt) {
      const p = this.groundCol.p;
      const cs = this.groundCol.cos, sn = this.groundCol.sin;
      const bx = cs * p.belt.x + sn * p.belt.z, bz = -sn * p.belt.x + cs * p.belt.z;
      P.x += bx * p.beltSpeed * h;
      P.z += bz * p.beltSpeed * h;
    }
    for (const c of near) {
      if (!c.solid || c === this.groundCol) continue;
      const feet = P.y, head = P.y + this.height;
      if (c.bottom >= head || c.top <= feet + 0.001) continue;
      let nx = 0, nz = 0, push = 0, lnx = 0, lnz = 0;
      if (c.shape === 'cyl') {
        const dx = P.x - c.cx, dz = P.z - c.cz;
        const d = Math.hypot(dx, dz);
        if (d >= c.r + r) continue;
        nx = d > 1e-6 ? dx / d : 1; nz = d > 1e-6 ? dz / d : 0;
        push = c.r + r - d;
      } else {
        const [lx, lz] = this.localOf(c, P.x, P.z);
        const qx = clamp(lx, -c.hx, c.hx), qz = clamp(lz, -c.hz, c.hz);
        const ex = lx - qx, ez = lz - qz;
        const d2 = ex * ex + ez * ez;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          lnx = ex / d; lnz = ez / d; push = r - d;
        } else {
          const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz);
          if (px < pz) { lnx = Math.sign(lx) || 1; lnz = 0; push = px + r; }
          else { lnx = 0; lnz = Math.sign(lz) || 1; push = pz + r; }
        }
        nx = c.cos * lnx + c.sin * lnz;
        nz = -c.sin * lnx + c.cos * lnz;
      }
      const rise = c.top - feet;
      const into = -(Vv.x * nx + Vv.z * nz);
      const wantInto = -(input.x * nx + input.z * nz);
      // پرش از روی مانع کوتاه
      if (c.kind === 'vault' && F.moves && rise > 0.35 && rise < 1.3 && Math.hypot(Vv.x, Vv.z) > 3 && into > 0.3) {
        const depth = c.shape === 'cyl' ? c.r * 2 : 2 * (Math.abs(lnx) > 0.5 ? c.hx : c.hz);
        this.vault = { t: 0, from: P.clone(), to: new V3(P.x - nx * (depth + 2 * r + 0.25), P.y, P.z - nz * (depth + 2 * r + 0.25)), peak: c.top + 0.25 - P.y, vx: Vv.x, vz: Vv.z };
        this.slideT = 0;
        this.events.onVault && this.events.onVault();
        return;
      }
      // پله
      if (rise <= PHYS.stepHeight && (this.grounded || Vv.y <= 0) && c.kind !== 'bar' && c.kind !== 'vault') {
        if (this.supports(c, P.x - nx * (r + 0.05), P.z - nz * (r + 0.05), r * 0.6)) {
          this.visOffY -= rise;
          P.y = c.top;
          this.setGround(c, 0, input);
          continue;
        }
      }
      const climbable = !this.grounded && !this.wall && !knocked && c.kind !== 'bar' && c.kind !== 'tower' && c.kind !== 'vault' && !c.wall && (into > 0.5 || wantInto > 0.4) && Vv.y < 7;
      // بالا رفتن از لبه
      if (climbable && rise >= PHYS.mantleMin && rise <= PHYS.mantleMax) {
        this.startMantle(c, nx, nz);
        return;
      }
      // آویزان شدن از لبهٔ بلندتر
      if (climbable && F.moves && rise > PHYS.mantleMax && rise <= 2.35 && c.shape === 'box' && !c.dynamic && this.grabCd <= 0) {
        if (this.startHang(c, nx, nz, lnx, lnz)) return;
      }
      P.x += nx * push;
      P.z += nz * push;
      const vn = Vv.x * nx + Vv.z * nz;
      if (vn < 0) { Vv.x -= vn * nx; Vv.z -= vn * nz; }
    }

    // گرفتن میلهٔ تاب و طناب سُرسُره
    if (!this.grounded && F.moves && this.grabCd <= 0 && !knocked && course.pw) this.tryGrabs(course.pw.grabs);
    if (M) {
      // دروازه: عبور از صفحهٔ حلقهٔ ورود
      if (M.portals.length && this.portalCd <= 0) this.checkPortals(M, h);
      // ریل: فرود روی ریل یا پریدن رویش
      if (M.rails.length && !this.grounded && this.railCd <= 0 && !knocked && !this.grap && !this.wall && !this.swing && !this.zip) this.tryRails(M);
      if (this.grind) return;
    }

    // نوار جریان
    if (F.flow) {
      const hs = Math.hypot(Vv.x, Vv.z);
      if (hs < this.baseSpeed * 0.45 && this.grounded) this.flow = Math.max(0, this.flow - h * 0.05);
      if (this.flow >= 1 && this.overT <= 0) {
        this.flow = 0;
        this.overT = 4;
        this.events.onOverdrive && this.events.onOverdrive();
      }
    }

    this.checkHazards(course, t);
  }

  // شروع حرکت نمایشی؛ نوعش از جهت ورودی نسبت به رو به رو
  startTrick(input) {
    this.trickBuf = 0;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const fwd = input.x * fx + input.z * fz, side = input.x * fz - input.z * fx;
    let kind = 'front';
    if (input.mag > 0.4) {
      if (fwd < -0.5) kind = 'back';
      else if (side > 0.5) kind = 'spin';
      else if (side < -0.5) kind = 'side';
    }
    if (!this.tricksOwned.has(kind)) kind = this.tricksOwned.has('front') ? 'front' : [...this.tricksOwned][0];
    if (kind) {
      this.trick = { kind, t: 0 };
      this.char.trick(kind, TRICK_TIME);
      this.trickEvent = kind;
      this.events.onTrick && this.events.onTrick(kind);
    }
  }
  // فرود درست بعد از حرکت نمایشی: زنجیره، سرعت و نوار جریان
  rewardTricks() {
    this.combo = this.comboT > 0 ? Math.min(4, this.combo + 1) : 1;
    this.comboT = 2.6;
    this.boostT = 1.5;
    if (this.flags.flow) this.flow += 0.16 * this.combo + 0.04 * this.airTricks;
    this.events.onTrickLand && this.events.onTrickLand(true, this.combo, this.airTricks);
  }

  // ---------- سازوکارهای مسیر (mech-phys.js) ----------
  // ریل: کف پا نزدیک خط ریل و در حال پایین آمدن → سوار شو
  tryRails(M) {
    const P = this.pos, V = this.vel;
    if (V.y > MECH.railSnapVy) return;
    for (const R of M.rails) {
      const b = R.box;
      if (P.x < b.x0 || P.x > b.x1 || P.z < b.z0 || P.z > b.z1 || P.y < b.y0 || P.y > b.y1) continue;
      let best = -1, bu = 0, bd = MECH.railSnapR;
      for (let i = 0; i < R.n - 1; i++) {
        const p = R.pts[i], dx = R.tx[i] * R.sl[i], dy = R.ty[i] * R.sl[i], dz = R.tz[i] * R.sl[i];
        const L2 = dx * dx + dz * dz;
        const u = L2 > 1e-8 ? clamp(((P.x - p[0]) * dx + (P.z - p[2]) * dz) / L2, 0, 1) : 0;
        const dh = Math.hypot(P.x - p[0] - dx * u, P.z - p[2] - dz * u);
        const ddy = P.y - (p[1] + dy * u);
        if (dh < bd && ddy > -MECH.railSnapDown && ddy < MECH.railSnapUp) { bd = dh; best = i; bu = u; }
      }
      if (best < 0) continue;
      const s = R.cum[best] + bu * R.sl[best];
      const along = V.x * R.tx[best] + V.y * R.ty[best] + V.z * R.tz[best];
      const dir = along >= -0.5 ? 1 : -1;
      // نزدیک انتهای مسیر حرکت سوار نشو (بلافاصله پرت می‌شدی)
      if ((dir > 0 && s > R.len - 0.9) || (dir < 0 && s < 0.9)) continue;
      this.startGrind(R, s, dir, Math.abs(along), best);
      return;
    }
  }
  startGrind(R, s, dir, sp, i) {
    this.grind = { r: R, s, dir, i, t: 0, v: clamp(Math.max(sp, MECH.railEnter), MECH.railMin, MECH.railMax) };
    // حرکت نمایشی نزدیک به پایان هم فرود حساب می‌شود؛ نیمه‌کاره بی‌جریمه قطع می‌شود
    if (this.trick) { if (this.trick.t >= 0.82) this.airTricks++; this.trick = null; }
    if (this.airTricks > 0) this.rewardTricks();
    this.airTricks = 0;
    this.grounded = false;
    this.groundCol = null;
    this.wall = null;
    this.slideT = 0;
    this.roll = null;
    this.usedDouble = false;
    this.coyote = 0;
    this.padT = 0;
    this.padFly = false;
    railPoint(R, s, this.pos, i);
    this.events.onGrind && this.events.onGrind(true, R.idx);
  }
  stepGrind(h, input, G) {
    const g = this.grind, R = g.r, P = this.pos;
    g.t += h;
    g.i = railSeg(R, g.s, g.i);
    const slope = -R.ty[g.i] * g.dir;
    g.v = clamp(g.v + (G * MECH.railGrav * slope + MECH.railBuild) * h, MECH.railMin, MECH.railMax);
    g.s += g.v * h * g.dir;
    g.i = railPoint(R, g.s, P, g.i);
    const tx = R.tx[g.i] * g.dir, ty = R.ty[g.i] * g.dir, tz = R.tz[g.i] * g.dir;
    this.vel.set(tx * g.v, ty * g.v, tz * g.v);
    this.yaw = Math.atan2(tx, tz);
    if (this.flags.flow) this.flow += 0.08 * h;
    // حرکت نمایشی روی ریل: کامل شدنش مثل فرود درست است
    if (this.trickBuf > 0 && this.flags.tricks && !this.trick && g.t > 0.08) this.startTrick(input);
    if (this.trick) {
      this.trick.t += h / TRICK_TIME;
      if (this.trick.t >= 1) {
        this.airTricks++;
        this.events.onTrickDone && this.events.onTrickDone(this.trick.kind, this.airTricks);
        this.trick = null;
        this.rewardTricks();
        this.airTricks = 0;
      }
    }
    const end = g.dir > 0 ? g.s >= R.len - 0.02 : g.s <= 0.02;
    if (this.jumpBuf > 0 || end) this.leaveGrind(this.jumpBuf > 0 && !end);
  }
  // jump = پریدن از روی ریل؛ وگرنه پرتاب در انتهای ریل
  leaveGrind(jump) {
    const g = this.grind, V = this.vel, v = g.v;
    const tx = V.x / v, ty = V.y / v, tz = V.z / v;
    if (jump) V.set(tx * v, Math.max(ty * v, -2) + this.jumpV * MECH.railJumpK, tz * v);
    else V.set(tx * v, Math.max(0, ty * v) + MECH.railLaunchUp, tz * v);
    this.grind = null;
    this.jumpBuf = 0;
    this.railCd = MECH.railCd;
    this.grounded = false;
    this.fallStartY = this.pos.y;
    this.airT = 0.1;
    this.cutDone = !jump;
    this.usedDouble = false;
    this.events.onGrind && this.events.onGrind(false, g.r.idx, jump ? 'jump' : 'end');
    this.events.onJump && this.events.onJump('rail');
  }
  // پد سرعت زیر پا؟ (مختصات محلی سکو، تا روی سکوی متحرک هم درست باشد)
  checkPads(M) {
    const c = this.groundCol, list = M.padMap.get(c.id);
    if (!list) return;
    const P = this.pos, V = this.vel;
    const ox = P.x - c.cx, oz = P.z - c.cz, lx = c.cos * ox - c.sin * oz, lz = c.sin * ox + c.cos * oz;
    for (const q of list) {
      const dx = lx - q.lx, dz = lz - q.lz;
      if (Math.abs(q.cr * dx - q.sr * dz) > q.hw || Math.abs(q.sr * dx + q.cr * dz) > q.hl) continue;
      const ya = c.yaw + q.ry, ux = Math.sin(ya), uz = Math.cos(ya);
      const along = V.x * ux + V.z * uz;
      if (along < -1) continue; // عقب‌عقب از رویش رد شدن پرتاب نمی‌کند
      this.padSpeed = Math.max(along, this.maxSpeed) + MECH.padAdd;
      this.padDir.set(ux, 0, uz);
      this.padT = MECH.padTime;
      this.padCd = MECH.padCd;
      V.x = ux * this.padSpeed; V.z = uz * this.padSpeed;
      this.slideT = 0;
      this.roll = null;
      this.events.onSpeedPad && this.events.onSpeedPad(q.idx);
      return;
    }
  }
  // پرواز بعد از پد: سرعت زیاد آرام کم می‌شود و جهت با ورودی کمی می‌چرخد؛ ترمز (ورودی رو به عقب) = هوای معمولی
  padFlight(input, h, knocked) {
    const V = this.vel, cur = Math.hypot(V.x, V.z);
    const back = input.mag > 0.1 && (V.x * input.x + V.z * input.z) / (cur * input.mag + 1e-6) < 0.3;
    if (knocked || back || cur <= this.maxSpeed * 1.02) { this.padFly = false; return; }
    const sp = Math.max(this.maxSpeed, cur - 2.5 * h);
    let a = Math.atan2(V.x, V.z);
    if (input.mag > 0.1) a += clamp(wrapAngle(Math.atan2(input.x, input.z) - a), -1, 1) * 1.6 * h;
    V.x = Math.sin(a) * sp; V.z = Math.cos(a) * sp;
  }
  // فن هوا: درون ستون، شتاب رو به بالا تا سقف سرعت؛ نزدیک سقف ستون کم می‌شود تا شناور بمانی
  fanStep(M, h, G) {
    const P = this.pos, V = this.vel;
    let inside = -1, f = null;
    for (const q of M.fans) {
      const dx = P.x - q.x, dz = P.z - q.z;
      if (dx * dx + dz * dz > q.r * q.r || P.y < q.y0 - 0.4 || P.y > q.y1) continue;
      inside = q.idx; f = q;
      break;
    }
    // روی زمین فقط اگر درست روی دهانهٔ فن ایستاده‌ای
    if (f && this.grounded && P.y > f.y0 + 0.6) { inside = -1; f = null; }
    if (inside !== this.inFan) {
      if (this.inFan >= 0) this.events.onFan && this.events.onFan(false, this.inFan);
      this.inFan = inside;
      if (f) {
        this.cutDone = true;
        this.usedDouble = false;
        this.events.onFan && this.events.onFan(true, inside);
      }
    }
    if (!f) return;
    if (this.grounded) { this.grounded = false; this.groundCol = null; this.fallStartY = P.y; V.y = Math.max(V.y, 3); }
    const hover = f.y1 - MECH.fanHover;
    if (P.y > hover - MECH.fanFade) {
      // نزدیک سقف ستون: سرعت عمودی نرم به سمت شناور ماندن در ارتفاع hover (بدون بالا و پایین پریدن)
      if (this.pu.jet <= 0) V.y += G * (V.y < 0 ? PHYS.fallMult : 1) * h; // گرانش همین گام خنثی (باد وزن را نگه می‌دارد)
      V.y = damp(V.y, clamp((hover - P.y) * 3.5, -4, MECH.fanRise), 7, h);
    } else if (V.y < MECH.fanRise) V.y = Math.min(MECH.fanRise, V.y + (V.y < 0 ? MECH.fanCatch : MECH.fanLift) * h);
    this.fallStartY = P.y; // فرود بعد از شناور شدن «سقوط بلند» حساب نشود
    if (this.flags.flow) this.flow += 0.03 * h;
  }
  // دروازه: عبور از صفحهٔ حلقهٔ a (رو به جلو، درون شعاع) → بیرون آمدن از b با همان سرعت، چرخیده به جهت b
  checkPortals(M, h) {
    const P = this.pos, V = this.vel, body = MECH.portalBody;
    for (const q of M.portals) {
      const a = q.a;
      const cx = P.x - a.x, cy = P.y + body - a.y, cz = P.z - a.z;
      if (cx * cx + cz * cz > 9 || Math.abs(cy) > q.r) continue;
      const vf = V.x * a.fx + V.z * a.fz;
      if (vf <= 0) continue;
      const d1 = cx * a.fx + cz * a.fz;
      if (d1 < 0 || d1 - vf * h >= 0) continue;
      const lat = cx * a.rx + cz * a.rz;
      if (lat * lat + cy * cy > q.r * q.r) continue;
      const b = q.b, dyaw = b.yaw - a.yaw, c = Math.cos(dyaw), s = Math.sin(dyaw);
      const vx = V.x * c + V.z * s, vz = V.z * c - V.x * s;
      V.x = vx; V.z = vz;
      const out = V.x * b.fx + V.z * b.fz;
      if (out < MECH.portalMinOut) { V.x += b.fx * (MECH.portalMinOut - out); V.z += b.fz * (MECH.portalMinOut - out); }
      P.set(b.x + b.rx * lat + b.fx * (d1 + 0.05), b.y + cy - body, b.z + b.rz * lat + b.fz * (d1 + 0.05));
      this.yaw += dyaw;
      this.prevYaw += dyaw;
      for (const d of [this.slideDir, this.padDir]) { const x = d.x * c + d.z * s; d.z = d.z * c - d.x * s; d.x = x; }
      if (this.grounded) this.coyote = PHYS.coyote;
      this.grounded = false;
      this.groundCol = null;
      this.wall = null;
      this.fallStartY = P.y;
      this.portalCd = MECH.portalCd;
      this.tpN++;
      this.events.onPortal && this.events.onPortal(q.idx);
      return;
    }
  }

  // ---------- حالت‌های ویژه ----------
  startMantle(c, nx, nz) {
    const P = this.pos, r = PHYS.radius;
    this.mantle = { t: 0, col: c, from: P.clone(), to: new V3(P.x - nx * (r + 0.32), c.top, P.z - nz * (r + 0.32)) };
    this.yaw = Math.atan2(-nx, -nz);
    this.trick = null;
    this.events.onMantle && this.events.onMantle();
  }
  stepMantle(h) {
    const P = this.pos, m = this.mantle;
    m.t += h / PHYS.mantleTime;
    const k = Math.min(1, m.t);
    const ky = 1 - Math.pow(1 - smoothstep(0, 0.75, k), 2);
    const kxz = smoothstep(0.35, 1, k);
    P.x = lerp(m.from.x, m.to.x, kxz);
    P.z = lerp(m.from.z, m.to.z, kxz);
    P.y = lerp(m.from.y, m.col.top, ky);
    this.vel.set(0, 0, 0);
    if (k >= 1) {
      this.mantle = null;
      this.setGround(m.col, 0, null);
      this.vel.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(this.maxSpeed * 0.55);
    }
  }
  startVaultDone() {
    this.vault = null;
  }
  stepVault(h) {
    const P = this.pos, v = this.vault;
    v.t += h / 0.34;
    const k = Math.min(1, v.t);
    P.x = lerp(v.from.x, v.to.x, k);
    P.z = lerp(v.from.z, v.to.z, k);
    P.y = v.from.y + Math.sin(k * Math.PI) * Math.max(0.3, v.peak);
    this.vel.set(v.vx, 0, v.vz);
    if (k >= 1) {
      this.vault = null;
      P.y = v.from.y + 0.02;
      this.grounded = false;
      this.groundCol = null;
      this.fallStartY = P.y;
      if (this.flags.flow) this.flow += 0.06;
    }
  }
  startHang(c, nx, nz, lnx, lnz) {
    const P = this.pos, r = PHYS.radius;
    // نقطهٔ تماس روی لبه و امتداد آن
    const along = new V3(-nz, 0, nx);
    const halfAlong = Math.abs(lnx) > 0.5 ? c.hz : c.hx;
    // دو سر لبه در جهان
    const e1 = { x: 0, z: 0 }, e2 = { x: 0, z: 0 };
    if (Math.abs(lnx) > 0.5) { this.worldOf(c, Math.sign(lnx) * c.hx, -c.hz, e1); this.worldOf(c, Math.sign(lnx) * c.hx, c.hz, e2); }
    else { this.worldOf(c, -c.hx, Math.sign(lnz) * c.hz, e1); this.worldOf(c, c.hx, Math.sign(lnz) * c.hz, e2); }
    const base = new V3(P.x - nx * 0.0, c.top, P.z - nz * 0.0);
    const s1 = (e1.x - base.x) * along.x + (e1.z - base.z) * along.z;
    const s2 = (e2.x - base.x) * along.x + (e2.z - base.z) * along.z;
    const min = Math.min(s1, s2) + r + 0.1, max = Math.max(s1, s2) - r - 0.1;
    if (max - min < 0.05 || halfAlong < 0.4) return false;
    this.hang = { col: c, n: new V3(nx, 0, nz), along, base, s: clamp(0, min, max), min, max, shimmy: 0 };
    this.vel.set(0, 0, 0);
    this.yaw = Math.atan2(-nx, -nz);
    this.trick = null;
    this.usedDouble = false;
    this.events.onHang && this.events.onHang();
    return true;
  }
  stepHang(h, input) {
    const P = this.pos, hg = this.hang, r = PHYS.radius;
    const a = input.x * hg.along.x + input.z * hg.along.z;
    hg.s = clamp(hg.s + a * 1.7 * h, hg.min, hg.max);
    hg.shimmy = Math.abs(a);
    P.set(hg.base.x + hg.along.x * hg.s + hg.n.x * (r + 0.05), hg.col.top - HANG_DROP, hg.base.z + hg.along.z * hg.s + hg.n.z * (r + 0.05));
    this.vel.set(0, 0, 0);
    if (this.jumpBuf > 0) {
      this.jumpBuf = 0;
      const away = input.x * hg.n.x + input.z * hg.n.z;
      if (away > 0.5) {
        this.vel.set(hg.n.x * 5.5, this.jumpV * 0.85, hg.n.z * 5.5);
        this.hang = null;
        this.grabCd = 0.3;
        this.yaw = Math.atan2(hg.n.x, hg.n.z);
        this.fallStartY = P.y;
        this.events.onJump && this.events.onJump('wall');
      } else {
        this.hang = null;
        this.mantle = { t: 0, col: hg.col, from: P.clone(), to: new V3(P.x - hg.n.x * (r + 0.45), hg.col.top, P.z - hg.n.z * (r + 0.45)) };
        this.mantle.t = -0.35; // کمی بیشتر طول بکشد
        this.events.onMantle && this.events.onMantle();
      }
    } else if (input.slide) {
      this.hang = null;
      this.grabCd = 0.5;
      this.fallStartY = P.y;
    }
  }
  tryGrabs(grabs) {
    if (!grabs || !grabs.length) return;
    const P = this.pos, Vv = this.vel;
    const hx = P.x, hy = P.y + 1.95, hz = P.z;
    for (const g of grabs) {
      if (g.type === 'bar') {
        const ax = Math.cos(g.yaw), az = -Math.sin(g.yaw);
        const dx = hx - g.x, dy = hy - g.y, dz = hz - g.z;
        const along = dx * ax + dz * az;
        if (Math.abs(along) > g.len / 2) continue;
        const px = dx - ax * along, pz = dz - az * along;
        if (px * px + dy * dy + pz * pz > 0.8 * 0.8) continue;
        // جهت تاب: عمود بر میله، هم‌جهت با سرعت
        let fx = Math.sin(g.yaw), fz = Math.cos(g.yaw);
        if (Vv.x * fx + Vv.z * fz < 0) { fx = -fx; fz = -fz; }
        const rel = (P.x - g.x) * fx + (P.z - g.z) * fz;
        const theta = Math.atan2(rel, -(P.y - g.y));
        const tanX = fx * Math.cos(theta), tanY = Math.sin(theta), tanZ = fz * Math.cos(theta);
        const omega = (Vv.x * tanX + Vv.y * tanY + Vv.z * tanZ) / SWING_L;
        this.swing = { g, fx, fz, theta: clamp(theta, -1.2, 1.2), omega: Math.max(omega, 1.2), t: 0, along: clamp(along, -g.len / 2 + 0.3, g.len / 2 - 0.3) };
        this.trick = null;
        this.wall = null;
        this.usedDouble = false;
        this.events.onSwing && this.events.onSwing();
        return;
      }
      if (g.type === 'zip') {
        const dxs = g.b.x - g.a.x, dys = g.b.y - g.a.y, dzs = g.b.z - g.a.z;
        const len = Math.hypot(dxs, dys, dzs);
        const ux = dxs / len, uy = dys / len, uz = dzs / len;
        const qx = hx - g.a.x, qy = hy - g.a.y, qz = hz - g.a.z;
        const s = qx * ux + qy * uy + qz * uz;
        if (s < 0 || s > len - 1.5) continue;
        const ex = qx - ux * s, ey = qy - uy * s, ez = qz - uz * s;
        if (ex * ex + ey * ey + ez * ez > 0.9 * 0.9) continue;
        const v0 = Math.max(Vv.x * ux + Vv.y * uy + Vv.z * uz, 7);
        this.zip = { g, s, len, u: new V3(ux, uy, uz), v: v0 };
        this.trick = null;
        this.wall = null;
        this.usedDouble = false;
        this.events.onZip && this.events.onZip(true);
        return;
      }
    }
  }
  stepSwing(h, input, G) {
    const sw = this.swing, P = this.pos, g = sw.g;
    sw.t += h;
    const pump = (input.x * sw.fx + input.z * sw.fz) * 1.1;
    sw.omega += (-(G / SWING_L) * Math.sin(sw.theta) + pump * Math.cos(sw.theta) * 0.8) * h;
    sw.omega *= 1 - 0.05 * h;
    sw.theta = clamp(sw.theta + sw.omega * h, -1.9, 1.9);
    const ax = Math.cos(g.yaw), az = -Math.sin(g.yaw);
    const bx = g.x + ax * sw.along, bz = g.z + az * sw.along;
    P.set(bx + sw.fx * SWING_L * Math.sin(sw.theta), g.y - SWING_L * Math.cos(sw.theta) - 0.0, bz + sw.fz * SWING_L * Math.sin(sw.theta));
    P.y -= 0.0;
    const tv = sw.omega * SWING_L;
    this.vel.set(sw.fx * Math.cos(sw.theta) * tv, Math.sin(sw.theta) * tv, sw.fz * Math.cos(sw.theta) * tv);
    this.yaw = Math.atan2(sw.fx, sw.fz);
    if (this.flags.flow) this.flow += 0.05 * h;
    const release = this.jumpBuf > 0 || sw.t > 2.8;
    if (release) {
      this.jumpBuf = 0;
      this.vel.multiplyScalar(1.15);
      this.vel.y += 2.5;
      this.swing = null;
      this.grabCd = 0.35;
      this.grounded = false;
      this.fallStartY = P.y;
      this.airT = 0.1;
      this.cutDone = true;
      this.events.onJump && this.events.onJump('swing');
    }
  }
  stepZip(h, input, G) {
    const z = this.zip, P = this.pos, g = z.g;
    const slope = -z.u.y;
    z.v = clamp(z.v + (G * 0.7 * slope - 0.3) * h, 5, 19);
    z.s += z.v * h;
    P.set(g.a.x + z.u.x * z.s, g.a.y + z.u.y * z.s - HANG_DROP, g.a.z + z.u.z * z.s);
    this.vel.copy(z.u).multiplyScalar(z.v);
    this.yaw = Math.atan2(z.u.x, z.u.z);
    if (this.flags.flow) this.flow += 0.05 * h;
    this.events.onZipSpeed && this.events.onZipSpeed(z.v / 19);
    if (z.s >= z.len - 0.4 || this.jumpBuf > 0) {
      const early = this.jumpBuf > 0;
      this.jumpBuf = 0;
      this.vel.set(z.u.x * z.v, Math.max(0, z.u.y * z.v) + (early ? this.jumpV * 0.7 : 3), z.u.z * z.v);
      this.zip = null;
      this.grabCd = 0.45;
      this.grounded = false;
      this.fallStartY = P.y;
      this.airT = 0.1;
      this.cutDone = true;
      this.events.onZip && this.events.onZip(false);
    }
  }
  tryGrapple(course) {
    const grabs = course.pw ? course.pw.grabs : [];
    const P = this.pos;
    let best = null, bestD = 1e9;
    const fx = Math.hypot(this.vel.x, this.vel.z) > 1 ? this.vel.x : Math.sin(this.yaw);
    const fz = Math.hypot(this.vel.x, this.vel.z) > 1 ? this.vel.z : Math.cos(this.yaw);
    const fl = Math.hypot(fx, fz) || 1;
    for (const g of grabs) {
      if (g.type !== 'hook') continue;
      const dx = g.x - P.x, dy = g.y - P.y, dz = g.z - P.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > this.hookRange || dy < 0.5) continue;
      const fwd = (dx * fx + dz * fz) / (fl * Math.max(0.1, Math.hypot(dx, dz)));
      if (fwd < 0.1) continue;
      const score = d - fwd * 4;
      if (score < bestD) { bestD = score; best = g; }
    }
    if (!best) return false;
    const L = Math.hypot(best.x - P.x, best.y - P.y, best.z - P.z);
    this.grap = { g: best, L, target: Math.max(3, L * 0.68), t: 0 };
    this.trick = null;
    this.usedDouble = false;
    this.events.onGrapple && this.events.onGrapple(best);
    return true;
  }
  stepGrapple(h) {
    const gr = this.grap, g = gr.g, P = this.pos, Vv = this.vel;
    gr.t += h;
    const dx = g.x - P.x, dy = g.y + 0.2 - (P.y + 1.6), dz = g.z - P.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    if (g.pull) {
      const sp = 17;
      Vv.set((dx / d) * sp, (dy / d) * sp + 2, (dz / d) * sp);
      if (d < 2.4) { this.releaseGrapple(true); return; }
    } else {
      gr.L = gr.L > gr.target ? Math.max(gr.target, gr.L - h * 9) : Math.max(3, gr.L - h * 1.5);
      if (d > gr.L) {
        // قید طناب: جزء شعاعی رو به بیرون حذف می‌شود
        const nx = dx / d, ny = dy / d, nz = dz / d;
        const vr = Vv.x * nx + Vv.y * ny + Vv.z * nz;
        if (vr < 0) { Vv.x -= vr * nx; Vv.y -= vr * ny; Vv.z -= vr * nz; }
        P.x += nx * (d - gr.L); P.y += ny * (d - gr.L); P.z += nz * (d - gr.L);
        // کمی شتاب مماسی برای تاب خوش‌حس
        Vv.multiplyScalar(1 + 0.25 * h);
      }
    }
    if (this.flags.flow) this.flow += 0.06 * h;
    if (gr.t > 3.5) this.releaseGrapple(false);
  }
  releaseGrapple(jump) {
    if (!this.grap) return;
    if (jump) this.vel.y = Math.max(this.vel.y, 0) + 4.5;
    this.grap = null;
    this.grabCd = 0.3;
    this.fallStartY = this.pos.y;
    this.cutDone = true;
    this.events.onGrappleEnd && this.events.onGrappleEnd();
  }
  dash(input) {
    const Vv = this.vel;
    let dx = input.mag > 0.2 ? input.x : Math.sin(this.yaw), dz = input.mag > 0.2 ? input.z : Math.cos(this.yaw);
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    const sp = Math.max(Math.hypot(Vv.x, Vv.z), this.maxSpeed) + 6;
    Vv.x = dx * sp; Vv.z = dz * sp;
    Vv.y = Math.max(Vv.y, 3.5);
    this.energy = Math.max(0, this.energy - 0.2);
    this.yaw = Math.atan2(dx, dz);
    this.events.onDash && this.events.onDash();
  }

  blockedAbove(near, P, r) {
    for (const c of near) {
      if (!c.solid) continue;
      if (c.bottom > P.y + PHYS.slideHeight - 0.05 && c.bottom < P.y + PHYS.height && this.supports(c, P.x, P.z, r * 0.9)) return true;
    }
    return false;
  }

  setGround(c, impact, input) {
    const wasAir = !this.grounded;
    this.grounded = true;
    this.groundCol = c;
    this.lastGround = c;
    this.vel.y = 0;
    this.usedDouble = false;
    this.wall = null;
    this.coyote = 0;
    this.padFly = false;
    if (this.grap) this.releaseGrapple(false);
    if (wasAir) {
      const pk = this.powers ? this.powers.land(this, c, impact) : 1; // کوبش: ضریب فنر
      const drop = this.fallStartY - this.pos.y;
      if (c.kind === 'bounce') {
        this.vel.y = PHYS.bounceV * (this.pu.spring > 0 ? 1.15 : 1) * pk;
        this.vel.x *= 0.62;
        this.vel.z *= 0.62;
        this.grounded = false;
        this.groundCol = null;
        this.cutDone = true;
        this.fallStartY = this.pos.y;
        this.airT = 0;
        this.events.onBounce && this.events.onBounce(c.p);
        return;
      }
      // فرود حرکت نمایشی
      let good = false;
      if (this.trick && this.trick.t < 0.82) {
        this.stumbleT = 0.6 * this.armorK;
        this.vel.x *= 0.35; this.vel.z *= 0.35;
        this.combo = 0;
        this.events.onTrickLand && this.events.onTrickLand(false, 0, 0);
      } else {
        if (this.trick) { this.airTricks++; }
        if (this.airTricks > 0) {
          good = true;
          this.rewardTricks();
        }
      }
      this.trick = null;
      this.airTricks = 0;
      // غلت یا فرود سخت بعد از سقوط بلند
      if (!good && drop > 5 && impact > 15 && this.flags.moves) {
        const hs = Math.hypot(this.vel.x, this.vel.z);
        if (this.slideBuf > 0 || (input && input.slideHeld)) {
          const dx = hs > 0.5 ? this.vel.x / hs : Math.sin(this.yaw), dz = hs > 0.5 ? this.vel.z / hs : Math.cos(this.yaw);
          this.roll = { t: 0, dx, dz, sp: Math.max(hs, this.baseSpeed * 0.8) };
          this.slideBuf = 0;
          if (this.flags.flow) this.flow += 0.08;
          this.events.onRoll && this.events.onRoll();
        } else {
          this.hardT = 0.55 * this.armorK;
          this.events.onHardLand && this.events.onHardLand();
        }
      }
      if (impact > 2) {
        this.char.triggerLand(clamp((impact - 4) / 18, 0.2, 1) * (this.roll ? 0.2 : this.hardT > 0 ? 1.4 : 1));
        this.events.onLand && this.events.onLand(impact, drop);
      }
      if (this.flags.flow && Math.hypot(this.vel.x, this.vel.z) > this.baseSpeed * 0.7) this.flow += 0.02;
      if (this.knockT > -0.2) this.knockT = 0;
    }
    if (c.kind === 'crumble') this.events.onCrumbleTouch && this.events.onCrumbleTouch(c);
    if (c.kind === 'checkpoint' || c.kind === 'finish') this.events.onPad && this.events.onPad(c.p);
  }

  checkHazards(course, t) {
    const P = this.pos, r = PHYS.radius;
    for (const H of course.hazards) {
      if (H.type === 'bar' || H.type === 'vault') continue;
      const p = H.plat;
      const dxp = P.x - (p.col ? p.col.cx : p.x), dzp = P.z - (p.col ? p.col.cz : p.z);
      if (dxp * dxp + dzp * dzp > 400) continue;
      const c = p.col;
      const top = c.top;
      const [lx, lz] = this.localOf(c, P.x, P.z);
      if (H.type === 'sweeper') {
        const a = t * H.speed + H.phase;
        const ca = Math.cos(a), sa = Math.sin(a);
        const ax = ca * lx - sa * lz, az = sa * lx + ca * lz;
        const y0 = top + H.h - 0.2, y1 = top + H.h + 0.2;
        if (P.y > y1 || P.y + this.height < y0) continue;
        if (Math.abs(ax) < 0.17 + r && Math.abs(az) < H.len / 2) {
          const s = Math.sign(H.speed) * (az >= 0 ? 1 : -1);
          const wx = Math.cos(c.yaw + a), wz = -Math.sin(c.yaw + a);
          const out = new V3(dxp, 0, dzp).normalize();
          this.knock(new V3(wx * s * 7 + out.x * 4, 7.5, wz * s * 7 + out.z * 4));
        }
      } else if (H.type === 'hammer') {
        const th = Math.sin(t * H.speed + H.phase) * H.amp;
        const pivotY = c.cy + H.pivotY;
        const hx = Math.sin(th) * H.arm, hy = pivotY - Math.cos(th) * H.arm;
        const zc = clamp(lz, H.lz - 0.75, H.lz + 0.75);
        const yc = clamp(hy, P.y + r, P.y + this.height - r);
        const d = Math.hypot(lx - hx, yc - hy, lz - zc);
        if (d < 0.62 + r) {
          const omega = Math.cos(t * H.speed + H.phase) * H.amp * H.speed;
          const s = Math.sign(omega) || Math.sign(lx - hx) || 1;
          this.knock(new V3(c.cos * s * 10, 6.5, -c.sin * s * 10));
        }
      } else if (H.type === 'laser') {
        if (!laserOn(H, t)) continue;
        if (Math.abs(lz - H.lz) > r + 0.05 || Math.abs(lx) > H.w / 2 + 0.1) continue;
        for (const hh of H.heights) {
          const y = top + hh;
          if (P.y < y + 0.05 && P.y + this.height > y - 0.05) {
            if (this.pu.shield) { this.pu.shield = false; this.events.onShield && this.events.onShield(); this.vel.multiplyScalar(-0.3); this.pos.x += this.vel.x * 0.1; return; }
            this.events.onZap && this.events.onZap();
            return;
          }
        }
      }
    }
  }

  knock(v) {
    if (this.knockT > 0) return;
    if (this.pu.shield) {
      this.pu.shield = false;
      this.events.onShield && this.events.onShield();
      this.knockT = 0.4;
      return;
    }
    this.vel.copy(v);
    this.grounded = false;
    this.groundCol = null;
    this.knockT = 0.7 * this.armorK;
    this.slideT = 0;
    this.padT = 0;
    this.padFly = false;
    this.wall = null;
    this.hang = this.swing = this.zip = null;
    if (this.grind) { this.events.onGrind && this.events.onGrind(false, this.grind.r.idx, 'knock'); this.grind = null; }
    if (this.grap) this.releaseGrapple(false);
    this.trick = null;
    this.fallStartY = this.pos.y;
    this.events.onKnock && this.events.onKnock();
  }

  // ---------- به‌روزرسانی هر فریم (انیمیشن، جهت) ----------
  updateVisual(dt) {
    if (this.headless) return;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    let targetYaw = this.yaw;
    if (this.wall) targetYaw = Math.atan2(this.wall.dir.x, this.wall.dir.z);
    else if (this.slideT > 0) targetYaw = Math.atan2(this.slideDir.x, this.slideDir.z);
    else if (this.hang) targetYaw = Math.atan2(-this.hang.n.x, -this.hang.n.z);
    else if (hs > 0.6 && this.knockT <= 0 && !this.swing && !this.zip) targetYaw = Math.atan2(this.vel.x, this.vel.z);
    if (!this.mantle && !this.swing && !this.zip && !this.grind) this.yaw = dampAngle(this.yaw, targetYaw, this.grounded || this.hang ? 16 : 7, dt);
    const yawRate = wrapAngle(this.yaw - this.prevYaw) / Math.max(dt, 1e-4);
    this.prevYaw = this.yaw;
    this.bank = damp(this.bank, clamp(-yawRate * hs * 0.012, -0.35, 0.35) * (this.grounded ? 1 : 0.4), 10, dt);
    this.visOffY = damp(this.visOffY, 0, 18, dt);
    const ch = this.char;
    ch.root.position.set(this.pos.x, this.pos.y + this.visOffY, this.pos.z);
    ch.root.rotation.set(0, this.yaw, 0);
    let wallSide = 0;
    if (this.wall) {
      const left = this._t.a.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      wallSide = -(this.wall.n.x * left.x + this.wall.n.z * left.z) > 0 ? 1 : -1;
    }
    ch.update(dt, (this.pose = {
      speed: this.grounded ? hs : hs * 0.5,
      maxSpeed: this.maxSpeed,
      grounded: this.grounded && !this.vault,
      vy: this.vel.y,
      slide: this.slideT > 0,
      wall: wallSide,
      mantle: this.mantle ? Math.max(0, this.mantle.t) : -1,
      knock: this.knockT > 0 || this.stumbleT > 0.3,
      cele: this.cele,
      bank: this.bank,
      lean: this.overT > 0 ? 0.12 : 0,
      hang: !!this.hang,
      shimmy: this.hang ? this.hang.shimmy : 0,
      swing: this.swing ? this.swing.theta : null,
      zip: !!this.zip,
      grind: !!this.grind,
      grapple: !!this.grap,
      vault: this.vault ? this.vault.t : -1,
      roll: this.roll ? this.roll.t : -1,
      jet: (this.pu.jet > 0 || this.inFan >= 0 || !!(this.powers && this.powers.gliding)) && !this.grounded,
    }));
  }
}
