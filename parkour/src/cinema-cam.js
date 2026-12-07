// 🎬 دوربین سینمایی: روی دیواردوی، پرش بزرگ، تاب و طناب، حرکت نمایشی و فرود عالی خودش زاویهٔ نمایشی می‌گیرد
// و نرم به دوربین تعقیب برمی‌گردد. CameraRig دست‌نخورده دوربین تعقیب را حساب می‌کند و rig.yaw همان جهت کنترل
// می‌ماند (input.read نسبت به آن است، یعنی نسبت به جهت دویدن)؛ این کلاس فقط بعدش (rig.post) جای دوربین را با زاویهٔ
// نمایشی ترکیب می‌کند. انصاف: هر نما کوتاه است و پیش از لحظه‌ای که باید نشانه گرفت (رها کردن دیوار، اوج پرش،
// انتهای طناب) به دوربین تعقیب برمی‌گردد؛ نماهای پرش از پشت سرند تا سکوی فرود دیده شود.
// در اول‌شخص، دونفره، کاهش حرکت، آموزش و حالت‌های overlay (بازپخش، عکاسی، ویرایشگر) خاموش است.
import * as THREE from 'three';
import { anchorWorld } from './level.js';
import { clamp } from './util.js';

const V3 = THREE.Vector3;
const IN = 0.3, OUT = 0.4; // ثانیهٔ واقعی ورود و خروج نما
const PRIO = { orbit: 1, hero: 2, crane: 2, wall: 2, land: 3 };
const FOV = { wall: 60, hero: 70, crane: 56, land: 50 };
const ORBIT_T = 0.65;
const ease = (x) => x * x * (3 - 2 * x);

export class CineCam {
  constructor(game) {
    this.g = game;
    this.shot = null; // { kind, t, out, ... }
    this.w = 0; // وزن نما (۰ تعقیب، ۱ نما)
    this.xk = 1; // پیشرفت گذار از نمای قبلی
    this.cool = 0;
    this.orbitCool = 0;
    this.heroCool = 0;
    this.side = 1;
    this.count = { wall: 0, hero: 0, crane: 0, orbit: 0, land: 0 };
    this.v = {}; // بردارهای از پیش ساخته (بدون تخصیص در هر فریم)
    for (const k of ['chase', 'look', 'pos', 'aim', 'xPos', 'xLook', 'last', 'a', 'b', 'c', 'anchor', 'fwd', 'right', 'saveT', 'saveC']) this.v[k] = new V3();
    this.fxOn = false;
    this.bars = div('cinema-bars');
    this.vig = div('cinema-vig');
    game.canvas.after(this.bars, this.vig);
    game.rig.post = (dt, pl) => this.post(dt, pl);
    game.on('player', (name, a) => this.onPlayer(name, a));
    game.on('frame', (dt, realDt, st, inp) => this.frame(realDt, inp));
    for (const e of ['fall', 'levelLoaded', 'leave', 'menu', 'finishing']) game.on(e, () => this.cut());
    // توقف (و عکاسی از صفحهٔ توقف) با دوربین تعقیب و بدون نوار سینمایی
    const pause = game.pause;
    game.pause = (...a) => { this.cut(); return pause.apply(game, a); };
  }

  get enabled() { const lab = this.g.save.s.lab; return !!(lab && lab.cinemaCam === true); }
  set enabled(on) { this.g.save.s.lab.cinemaCam = !!on; this.g.save.save(); if (!on) this.cut(); }
  allowed() {
    const g = this.g, s = g.save.s;
    return this.enabled && g.state === 'play' && !s.reduceMotion && !s.firstPerson && !g.split && !g.overlay && !g.tutorial && g.rig.mode === 'follow' && !g.finished;
  }
  // وضعیت برای آزمون‌ها: نوع نما، وزن، جهت نگاه دوربین و جهت کنترل
  state() {
    const cam = this.g.camera, d = cam.getWorldDirection(this.v.c);
    return { kind: this.shot ? this.shot.kind : null, out: !!(this.shot && this.shot.out), w: this.w, camYaw: Math.atan2(d.x, d.z), camPitch: Math.asin(clamp(d.y, -1, 1)), ctrlYaw: this.g.rig.yaw, count: { ...this.count } };
  }

  // ---------- رویدادها ----------
  onPlayer(name, a) {
    if (!this.allowed()) return;
    const pl = this.g.player, sh = this.shot;
    switch (name) {
      case 'onWallrun': if (pl.wall) this.start('wall'); break;
      case 'onSwing': this.start('crane', { swing: true }); break;
      case 'onZip': if (a) this.start('crane', { zip: true }); break;
      case 'onBounce': this.start('hero', { bounce: true }); break;
      case 'onFan': if (a !== false && !pl.grounded) this.start('hero', { bounce: true }); break;
      case 'onJump':
        if (sh && !sh.out && ((a === 'wall' && sh.kind === 'wall') || (a === 'swing' && sh.kind === 'crane'))) this.end();
        else if (a === 'ground' && this.bigJump()) this.start('hero', {});
        break;
      case 'onTrick': if (!sh && this.orbitCool <= 0) this.start('orbit'); break;
      case 'onTrickLand': if (a) this.start('land', { slow: true }); break;
      case 'onPortal': this.start('land', { slow: true, portal: true }); break;
    }
  }
  // پرش بزرگ: سرعت خیلی بیشتر از معمول یا شکاف بلند تا سکوی بعدی
  bigJump() {
    const g = this.g, pl = g.player, L = g.L;
    if (this.heroCool > 0) return false;
    if (Math.hypot(pl.vel.x, pl.vel.z) > pl.baseSpeed * 1.12) return true;
    const cur = pl.lastGround && pl.lastGround.p;
    const i = cur && g.bots ? g.bots.platRoute.get(cur.id) : undefined;
    if (i === undefined) return false;
    for (let k = i; k < Math.min(L.route.length, i + 3); k++) {
      const e = L.route[k];
      if (e.type === 'jump' && e.b && e.b.p !== cur.id) {
        const w = anchorWorld(L, e.b, g.t, this.v.c);
        return Math.hypot(w.x - pl.pos.x, w.z - pl.pos.z) > 7.5;
      }
    }
    return false;
  }
  frame(dt, inp) {
    this.cool -= dt; this.orbitCool -= dt; this.heroCool -= dt;
    if (!this.shot && this.w <= 0) return;
    if (!this.allowed()) return this.cut();
    // چرخاندن دستی دوربین = بازیکن کنترل دوربین را می‌خواهد: نما تمام و چند ثانیه نمای خودکار نمی‌آید
    if (inp && (Math.abs(inp.camDX) > 3 || Math.abs(inp.camDY) > 3)) { this.end(); this.cool = 2.5; this.orbitCool = 2.5; }
  }

  // ---------- شروع و پایان ----------
  start(kind, data) {
    const cur = this.shot;
    if (cur && !cur.out && PRIO[cur.kind] > PRIO[kind]) return;
    if ((!cur || cur.out) && this.cool > 0 && (kind === 'orbit' || kind === 'hero')) return;
    const pl = this.g.player, V = this.v;
    const sh = { kind, t: 0, out: false, ...data };
    // جهت جلو: سرعت افقی یا رو به بازیکن
    const hs = Math.hypot(pl.vel.x, pl.vel.z);
    if (hs > 0.5) V.fwd.set(pl.vel.x / hs, 0, pl.vel.z / hs); else V.fwd.set(Math.sin(pl.yaw), 0, Math.cos(pl.yaw));
    V.right.set(V.fwd.z, 0, -V.fwd.x);
    this.side = -this.side;
    sh.side = this.side;
    if (kind === 'hero') {
      // دوربین ثابت کنار لبهٔ پرش، کمی پشت سر و پایین: بازیکن از بالای قاب رد می‌شود و سکوی فرود جلوی چشم است
      const back = sh.bounce ? 1.0 : 1.5, out = sh.bounce ? 2.6 : 1.8;
      V.anchor.copy(pl.pos).addScaledVector(V.fwd, -back).addScaledVector(V.right, out * sh.side);
      V.anchor.y = pl.pos.y + 0.35;
      sh.ax = V.anchor.x; sh.ay = V.anchor.y; sh.az = V.anchor.z;
      sh.fx = V.fwd.x; sh.fz = V.fwd.z;
      this.heroCool = 3;
    } else if (kind === 'land') {
      // نمای پهلوی پایین و ثابت؛ بازیکن جلوی دوربین می‌دود (جهت دویدن روی صفحه افقی است)
      V.anchor.copy(pl.pos).addScaledVector(V.right, 3.4 * sh.side).addScaledVector(V.fwd, sh.portal ? 2.2 : 0.9);
      V.anchor.y = pl.pos.y + (sh.portal ? 1.0 : 0.75);
      sh.ax = V.anchor.x; sh.ay = V.anchor.y; sh.az = V.anchor.z;
      sh.fx = V.fwd.x; sh.fz = V.fwd.z;
      if (sh.slow) this.slowmo();
    } else if (kind === 'orbit') {
      this.orbitCool = 4;
    }
    // گذار نرم از هر نمای دیگری که الان دیده می‌شود
    if (this.w > 0.01) { V.xPos.copy(this.g.camera.position); V.xLook.copy(V.last); this.xk = 0; }
    if (kind === 'orbit' && this.w <= 0.01) this.w = 1; // چرخش از خود نمای تعقیب شروع می‌شود
    sh.init = true;
    this.shot = sh;
    this.count[kind]++;
  }
  end() {
    const sh = this.shot;
    if (!sh || sh.out) return;
    sh.out = true;
    this.cool = Math.max(this.cool, 0.6);
    if (sh.kind === 'orbit') { this.shot = null; this.w = 0; this.fx(0); }
  }
  cut() {
    this.shot = null;
    this.w = 0;
    this.xk = 1;
    this.fx(0);
  }
  // آهسته‌شدن کوتاه (۰.۳۵ ثانیهٔ واقعی) با همان سازوکار صحنه‌های آهستهٔ extras
  slowmo() {
    const ex = this.g.extras;
    if (!ex) return;
    ex.cinemaScale = 0.35;
    ex.cinema = Math.max(ex.cinema || 0, 0.35);
  }

  // ---------- بعد از دوربین تعقیب (CameraRig.update → post) ----------
  post(dt, pl) {
    if (!this.shot && this.w <= 0) return;
    const g = this.g, cam = g.camera, V = this.v, sh = this.shot;
    V.chase.copy(cam.position);
    V.look.copy(g.rig.look);
    const chaseFov = cam.fov;
    let fov = chaseFov;
    if (sh) {
      sh.t += dt;
      if (!this.pose(sh, pl, dt) && !sh.out) this.end();
      if (!this.shot) return; // چرخش تمام شد: دوربین همان تعقیب است
      fov = FOV[sh.kind] || chaseFov;
    }
    this.w = sh && !sh.out ? Math.min(1, this.w + dt / IN) : Math.max(0, this.w - dt / OUT);
    if (sh && sh.out && this.w <= 0) { this.shot = null; this.xk = 1; this.fx(0); return; }
    const e = ease(this.w);
    cam.position.lerpVectors(V.chase, V.pos, e);
    V.c.lerpVectors(V.look, V.aim, e);
    if (this.xk < 1) {
      this.xk = Math.min(1, this.xk + dt / IN);
      const x = ease(this.xk);
      cam.position.lerpVectors(V.xPos, cam.position, x);
      V.c.lerpVectors(V.xLook, V.c, x);
    }
    cam.lookAt(V.c);
    V.last.copy(V.c);
    const f = chaseFov + (fov - chaseFov) * e;
    if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); }
    this.fx(e);
  }
  // جای دوربین (V.pos) و نقطهٔ نگاه (V.aim) هر نما؛ false یعنی وقت برگشت به تعقیب است
  pose(sh, pl, dt) {
    const V = this.v, P = pl.pos, k = sh.init ? 1 : 1 - Math.exp(-dt * 10);
    sh.init = false;
    let keep = true;
    if (sh.kind === 'wall') {
      const w = pl.wall;
      if (w) { sh.nx = w.n.x; sh.nz = w.n.z; sh.dx = w.dir.x; sh.dz = w.dir.z; }
      // کنار دیوار، سمت باز، کمی عقب: دویدن روی دیوار از پهلو و ادامهٔ مسیر جلوتر
      V.a.set(P.x + sh.nx * 4.3 - sh.dx * 1.6, P.y + 1.25, P.z + sh.nz * 4.3 - sh.dz * 1.6);
      V.pos.lerp(V.a, k);
      V.aim.set(P.x + sh.dx * 2.4, P.y + 1.0, P.z + sh.dz * 2.4);
      // نیم ثانیه قبل از تمام شدن دیوار برگرد تا جهت پرش از دیوار دیده شود
      keep = !!w && w.t > 0.45 && sh.t < 1.6;
    } else if (sh.kind === 'hero') {
      V.pos.set(sh.ax, sh.ay, sh.az);
      V.aim.set(P.x + sh.fx * 2, P.y + 0.7, P.z + sh.fz * 2);
      const far = Math.hypot(P.x - sh.ax, P.z - sh.az) > 9;
      // پد پرش: تا اوج؛ پرش بلند: تا ۰.۷ ثانیه یا فرود
      keep = !far && sh.t < (sh.bounce ? 1.2 : 0.7) && (sh.bounce ? pl.vel.y > 1 || sh.t < 0.25 : !pl.grounded || sh.t < 0.15);
    } else if (sh.kind === 'crane') {
      const s = pl.swing, z = pl.zip;
      if (sh.swing && s) {
        // بالای پشت میله: قوس تاب و سکوی بعدی هر دو در قاب
        const bx = s.g.x, by = s.g.y, bz = s.g.z;
        V.a.set(bx - s.fx * 3.2 + s.fz * 1.2, by + 5.8, bz - s.fz * 3.2 - s.fx * 1.2);
        V.pos.lerp(V.a, k);
        V.aim.set(bx + s.fx * 3.4, by - 1.6, bz + s.fz * 3.4);
        keep = sh.t < 1.4;
      } else if (sh.zip && z) {
        // از بالا روی طناب؛ نگاه به جلو و پایین (سکوی پایان پیداست)، کمی قبل از انتهای طناب برمی‌گردد
        V.a.set(P.x - z.u.x * 3 + z.u.z * 1.6, P.y + 7, P.z - z.u.z * 3 - z.u.x * 1.6);
        V.pos.lerp(V.a, k);
        V.aim.set(P.x + z.u.x * 4.5, P.y - 1.2, P.z + z.u.z * 4.5);
        keep = z.len - z.s > 9 && sh.t < 3;
      } else keep = false;
    } else if (sh.kind === 'orbit') {
      // چرخش کوتاه دور بازیکن، رفت و برگشت (شروع و پایانش خود نمای تعقیب است)
      const x = Math.min(1, sh.t / ORBIT_T), a = Math.sin(Math.PI * x) * 0.8 * sh.side;
      const T = this.g.rig.target, ca = Math.cos(a), sa = Math.sin(a);
      const ox = V.chase.x - T.x, oz = V.chase.z - T.z;
      V.pos.set(T.x + ox * ca + oz * sa, V.chase.y, T.z - ox * sa + oz * ca);
      V.aim.copy(V.look);
      if (x >= 1) { this.shot = null; this.w = 0; this.fx(0); return false; }
      return true;
    } else if (sh.kind === 'land') {
      V.pos.set(sh.ax, sh.ay, sh.az);
      V.aim.set(P.x + sh.fx * 1.6, P.y + 0.85, P.z + sh.fz * 1.6);
      keep = sh.t < (sh.portal ? 0.6 : 0.7);
    }
    this.occlude(P, V.pos);
    if (V.pos.y < P.y + 0.25) V.pos.y = P.y + 0.25;
    return keep;
  }
  // جلوگیری از رفتن دوربین در دیوار و سکو: همان پرتوی CameraRig.occlude از سر بازیکن تا دوربین
  occlude(P, pos) {
    const g = this.g, rig = g.rig, cam = g.camera, cols = g.course && g.course.colliders, V = this.v;
    if (!cols) return;
    V.saveT.copy(rig.target); V.saveC.copy(cam.position);
    const d = rig.dist;
    rig.target.set(P.x, P.y + 1.4, P.z);
    cam.position.copy(pos);
    rig.occlude(cols);
    pos.copy(cam.position);
    rig.target.copy(V.saveT); cam.position.copy(V.saveC);
    rig.dist = d;
  }
  // نوارهای سینمایی (همه‌جا)، سایه‌روشن لبه و دانهٔ فیلم (فقط کیفیت زیاد)
  fx(e) {
    const g = this.g, on = e > 0.05, hq = g.qualityKey === 'high' || g.qualityKey === 'ultra';
    if (on !== this.fxOn) {
      this.fxOn = on;
      this.bars.classList.toggle('on', on);
      this.vig.classList.toggle('on', on && hq);
    }
    const u = hq && g.grade && g.grade.uniforms.uGrain;
    if (u) u.value = 0.025 + 0.045 * clamp(e, 0, 1);
  }
}

function div(cls) {
  const d = document.createElement('div');
  d.className = cls;
  d.setAttribute('aria-hidden', 'true');
  return d;
}
