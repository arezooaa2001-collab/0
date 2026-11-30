// کنترل بازیکن + فیزیک: دویدن، پرش، پرش دوبل، سُر، دیواردوی، بالا رفتن از لبه، آویزان شدن،
// تاب روی میله، طناب سُرسُره، قلاب، پرش از مانع، غلت، حرکت نمایشی، نوار جریان، تمرکز و دش، قدرت‌ها
import * as THREE from 'three';
import { PHYS } from './config.js';
import { Character } from './character.js';
import { clamp, damp, dampAngle, lerp, wrapAngle, smoothstep } from './util.js';
import { laserOn } from './level.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
export const TRICK_TIME = 0.5;
const HANG_DROP = 2.02; // فاصلهٔ کف پا تا لبه هنگام آویزان بودن
const SWING_L = 2.0;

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
    return !!(this.mantle || this.hang || this.swing || this.zip || this.vault);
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
    if (input.slide) this.slideBuf = 0.35;
    const pu = this.pu;
    pu.jet = Math.max(0, pu.jet - h); pu.coin2 = Math.max(0, pu.coin2 - h); pu.magnet = Math.max(0, pu.magnet - h); pu.spring = Math.max(0, pu.spring - h);
    this.maxSpeed = this.baseSpeed * this.mods.speed * (this.boostT > 0 ? 1.25 : 1) * (this.overT > 0 ? 1.4 : 1) * (this.hardT > 0 ? 0.45 : 1) * (this.stumbleT > 0 ? 0.5 : 1);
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
    this.height = this.slideT > 0 || this.roll ? PHYS.slideHeight : PHYS.height;

    // شتاب
    const ice = this.grounded && kind === 'ice';
    let acc;
    if (this.grounded) acc = ice ? PHYS.iceAccel : input.mag > 0.05 || this.slideT > 0 || this.roll ? PHYS.groundAccel : PHYS.groundDecel;
    else acc = knocked ? 0 : PHYS.airAccel * (this.grap ? 0.5 : 1);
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
      if (dl <= mx) { Vv.x = tx; Vv.z = tz; }
      else if (dl > 0) { Vv.x += (dx / dl) * mx; Vv.z += (dz / dl) * mx; }
    }

    // حرکت نمایشی
    if (this.trickBuf > 0 && F.tricks && !this.grounded && !this.wall && !this.trick && !knocked && !this.grap && this.airT > 0.05) {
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
      if (w.t > PHYS.wallRunTime - 0.25) Vv.y = Math.max(Vv.y, 0.8);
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
        this.wall = { col: c, side, t: PHYS.wallRunTime, dir: axis.multiplyScalar(Math.sign(va)), n: new V3(c.cos * side, 0, -c.sin * side), speed: Math.abs(va) };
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
    if (this.grounded && kind === 'conveyor' && this.groundCol) {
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
      if (d > 16 || dy < 0.5) continue;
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
    if (this.grap) this.releaseGrapple(false);
    if (wasAir) {
      const drop = this.fallStartY - this.pos.y;
      if (c.kind === 'bounce') {
        this.vel.y = PHYS.bounceV * (this.pu.spring > 0 ? 1.15 : 1);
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
        this.stumbleT = 0.6;
        this.vel.x *= 0.35; this.vel.z *= 0.35;
        this.combo = 0;
        this.events.onTrickLand && this.events.onTrickLand(false, 0, 0);
      } else {
        if (this.trick) { this.airTricks++; }
        if (this.airTricks > 0) {
          good = true;
          this.combo = this.comboT > 0 ? Math.min(4, this.combo + 1) : 1;
          this.comboT = 2.6;
          this.boostT = 1.5;
          if (this.flags.flow) this.flow += 0.16 * this.combo + 0.04 * this.airTricks;
          this.events.onTrickLand && this.events.onTrickLand(true, this.combo, this.airTricks);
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
          this.hardT = 0.55;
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
    this.knockT = 0.7;
    this.slideT = 0;
    this.wall = null;
    this.hang = this.swing = this.zip = null;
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
    if (!this.mantle && !this.swing && !this.zip) this.yaw = dampAngle(this.yaw, targetYaw, this.grounded || this.hang ? 16 : 7, dt);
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
      grapple: !!this.grap,
      vault: this.vault ? this.vault.t : -1,
      roll: this.roll ? this.roll.t : -1,
      jet: this.pu.jet > 0 && !this.grounded,
    }));
  }
}
