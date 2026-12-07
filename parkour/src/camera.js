// دوربین سوم‌شخص نرم با فنر، تکان، تغییر FOV با سرعت، و حالت‌های سینمایی
import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, easeInOutCubic } from './util.js';

const V3 = THREE.Vector3;

export class CameraRig {
  constructor(camera) {
    this.cam = camera;
    this.yaw = 0;
    this.pitch = 0.3;
    this.dist = 6.3;
    this.target = new V3();
    this.look = new V3();
    this.shakeAmt = 0;
    this.fov = 62;
    this.manualT = 10;
    this.mode = 'follow';
    this.t = 0;
    this.orbitCenter = new V3();
    this.fly = null;
  }
  snap(pos, yaw) {
    this.yaw = yaw;
    this.target.set(pos.x, pos.y + 1.55, pos.z);
    this.place(1);
  }
  shake(a) {
    this.shakeAmt = Math.max(this.shakeAmt, a);
  }
  place(k = 1) {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const desired = new V3(this.target.x - fx * this.dist * cp, this.target.y + this.dist * sp, this.target.z - fz * this.dist * cp);
    this.cam.position.lerp(desired, k);
  }

  update(dt, player, input, opts) {
    this.t += dt;
    this.setHeadHidden(player, this.mode === 'follow' && !!opts.firstPerson);
    if (this.mode === 'orbit') return this.updateOrbit(dt);
    if (this.mode === 'fly') return this.updateFly(dt);
    if (opts.firstPerson) return this.updateFirst(dt, player, input, opts);
    const sens = opts.sens || 1;
    if (input && (Math.abs(input.camDX) > 0.01 || Math.abs(input.camDY) > 0.01)) {
      this.yaw -= input.camDX * 0.0042 * sens;
      this.pitch += input.camDY * 0.0034 * sens * (opts.invertY ? -1 : 1);
      this.manualT = 0;
    } else this.manualT += dt;
    const hs = Math.hypot(player.vel.x, player.vel.z);
    const sn = clamp(hs / player.maxSpeed, 0, 1.4);
    // همراستا شدن خودکار پشت بازیکن
    if (this.manualT > 1.4 && hs > 1.2 && player.knockT <= 0) {
      const mvYaw = Math.atan2(player.vel.x, player.vel.z);
      const rate = (player.wall ? 2.4 : 0.85) * Math.min(1, sn) * Math.min(1, (this.manualT - 1.4) * 1.2);
      this.yaw = dampAngle(this.yaw, mvYaw, rate, dt);
    }
    const basePitch = opts.mode === 'down' ? 0.42 : opts.mode === 'up' ? 0.22 : 0.3;
    if (this.manualT > 2.5) this.pitch = damp(this.pitch, basePitch, 0.8, dt);
    this.pitch = clamp(this.pitch, -0.45, 1.25);
    const falling = !player.grounded && player.vel.y < -12;
    const wantDist = 6.2 * (opts.camDist || 1) + sn * 0.9 + (falling ? 1.5 : 0);
    this.dist = damp(this.dist, wantDist, 3, dt);
    // هدف: کمی جلوتر از بازیکن
    const tx = player.pos.x + player.vel.x * 0.08, tz = player.pos.z + player.vel.z * 0.08;
    const ty = player.pos.y + 1.55 + (player.slideT > 0 ? -0.5 : 0);
    this.target.x = damp(this.target.x, tx, 16, dt);
    this.target.z = damp(this.target.z, tz, 16, dt);
    const yl = player.grounded ? 9 : player.vel.y < -6 ? 14 : 5;
    this.target.y = damp(this.target.y, ty, yl, dt);
    this.place(1);
    // جلوگیری از رفتن دوربین داخل دیوار و سکو
    if (opts.colliders) this.occlude(opts.colliders);
    // جلوگیری از رفتن دوربین زیر سکوی بازیکن
    if (player.grounded && this.cam.position.y < player.pos.y + 0.4) this.cam.position.y = player.pos.y + 0.4;
    // تکان
    if (this.shakeAmt > 0.001 && !opts.reduceMotion) {
      const s = this.shakeAmt;
      this.cam.position.x += (Math.sin(this.t * 61) + Math.sin(this.t * 37)) * 0.5 * s;
      this.cam.position.y += (Math.sin(this.t * 53) + Math.sin(this.t * 29)) * 0.5 * s;
    }
    this.shakeAmt = damp(this.shakeAmt, 0, 7, dt);
    this.look.copy(this.target);
    this.cam.lookAt(this.look);
    const fovT = 62 + (opts.reduceMotion ? 0 : sn * sn * 7 + (falling ? 6 : 0) + (player.slideT > 0 ? 4 : 0));
    this.fov = damp(this.fov, fovT, 4, dt);
    if (Math.abs(this.cam.fov - this.fov) > 0.01) {
      this.cam.fov = this.fov;
      this.cam.updateProjectionMatrix();
    }
    // دوربین سینمایی (cinema-cam.js): بعد از دوربین تعقیب، فقط جای خود دوربین را عوض می‌کند (yaw کنترل دست‌نخورده)
    if (this.post) this.post(dt, player, opts);
  }

  // پرتو از سر بازیکن تا دوربین؛ اگر به سکو یا دیوار خورد، دوربین جلوتر می‌آید
  occlude(colliders) {
    const t = this.target, c = this.cam.position;
    const dx = c.x - t.x, dy = c.y - t.y, dz = c.z - t.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.6) return;
    const ux = dx / len, uy = dy / len, uz = dz / len;
    const mx = (t.x + c.x) / 2, mz = (t.z + c.z) / 2;
    let best = len;
    for (const col of colliders) {
      if (!col.solid || col.hidden) continue;
      const ex = col.cx - mx, ez = col.cz - mz, rr = col.bound + len / 2 + 0.5;
      if (ex * ex + ez * ez > rr * rr) continue;
      const bottom = col.bottom, top = col.top;
      let tmin = 0, tmax = best;
      if (col.shape === 'cyl') {
        // دایرهٔ دوبعدی + بازهٔ ارتفاع
        const ox = t.x - col.cx, oz = t.z - col.cz;
        const a = ux * ux + uz * uz, b = 2 * (ox * ux + oz * uz), cc = ox * ox + oz * oz - col.r * col.r;
        if (a < 1e-6) { if (cc > 0) continue; }
        else {
          const disc = b * b - 4 * a * cc;
          if (disc < 0) continue;
          const sq = Math.sqrt(disc);
          tmin = Math.max(tmin, (-b - sq) / (2 * a));
          tmax = Math.min(tmax, (-b + sq) / (2 * a));
        }
      } else {
        // جعبهٔ چرخیده: پرتو را به فضای محلی ببر
        const ox = t.x - col.cx, oz = t.z - col.cz;
        const lox = col.cos * ox - col.sin * oz, loz = col.sin * ox + col.cos * oz;
        const lux = col.cos * ux - col.sin * uz, luz = col.sin * ux + col.cos * uz;
        for (const [o, u, h] of [[lox, lux, col.hx], [loz, luz, col.hz]]) {
          if (Math.abs(u) < 1e-6) { if (Math.abs(o) > h) { tmin = 1; tmax = 0; } continue; }
          let a = (-h - o) / u, b = (h - o) / u;
          if (a > b) { const q = a; a = b; b = q; }
          tmin = Math.max(tmin, a); tmax = Math.min(tmax, b);
        }
      }
      // بازهٔ ارتفاع
      if (Math.abs(uy) < 1e-6) { if (t.y < bottom || t.y > top) continue; }
      else {
        let a = (bottom - t.y) / uy, b = (top - t.y) / uy;
        if (a > b) { const q = a; a = b; b = q; }
        tmin = Math.max(tmin, a); tmax = Math.min(tmax, b);
      }
      if (tmin <= tmax && tmin > 0.05 && tmin < best) best = tmin;
    }
    if (best < len) {
      const k = Math.max(0.7, best - 0.3);
      c.set(t.x + ux * k, t.y + uy * k, t.z + uz * k);
      this.dist = Math.min(this.dist, k + 0.4);
    }
  }
  // اول‌شخص: دوربین در جای چشم، دست‌ها و پاها دیده می‌شوند
  setHeadHidden(player, on) {
    const ch = player.char;
    if (!ch || !ch.bones || this._headHidden === on) return;
    this._headHidden = on;
    ch.bones[5].scale.setScalar(on ? 0.001 : 1);
    this.cam.near = on ? 0.04 : 0.1;
    this.cam.updateProjectionMatrix();
  }
  updateFirst(dt, player, input, opts) {
    const sens = opts.sens || 1;
    if (input && (Math.abs(input.camDX) > 0.01 || Math.abs(input.camDY) > 0.01)) {
      this.yaw -= input.camDX * 0.0042 * sens;
      this.pitch += input.camDY * 0.0034 * sens * (opts.invertY ? -1 : 1);
      this.manualT = 0;
    } else this.manualT += dt;
    const hs = Math.hypot(player.vel.x, player.vel.z);
    if (this.manualT > 1.0 && hs > 1.2 && player.knockT <= 0) this.yaw = dampAngle(this.yaw, Math.atan2(player.vel.x, player.vel.z), player.wall ? 3 : 1.6, dt);
    this.pitch = clamp(this.pitch, -0.9, 1.2);
    const head = player.char.headWorld ? player.char.headWorld(this._hw || (this._hw = new V3())) : this._hw.set(player.pos.x, player.pos.y + 1.6, player.pos.z);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const p = 0.3 - this.pitch; // بالا = نگاه بالا
    this.cam.position.set(head.x + fx * 0.12, head.y + 0.04, head.z + fz * 0.12);
    if (this.shakeAmt > 0.001 && !opts.reduceMotion) this.cam.position.y += Math.sin(this.t * 53) * this.shakeAmt * 0.4;
    this.shakeAmt = damp(this.shakeAmt, 0, 7, dt);
    this.target.copy(player.pos).y += 1.55;
    this.look.set(this.cam.position.x + fx * Math.cos(p) * 5, this.cam.position.y + Math.sin(p) * 5, this.cam.position.z + fz * Math.cos(p) * 5);
    this.cam.lookAt(this.look);
    const fovT = 76 + (opts.reduceMotion ? 0 : clamp(hs / player.maxSpeed, 0, 1.4) * 6);
    this.fov = damp(this.fov, fovT, 4, dt);
    if (Math.abs(this.cam.fov - this.fov) > 0.01) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
  }

  startOrbit(center, radius = 9, height = 3.5, speed = 0.12) {
    this.mode = 'orbit';
    this.orbitCenter.copy(center);
    this.orbitR = radius;
    this.orbitH = height;
    this.orbitS = speed;
    this.orbitA = this.yaw + Math.PI;
  }
  updateOrbit(dt) {
    this.orbitA += dt * this.orbitS;
    const c = this.orbitCenter;
    const p = new V3(c.x + Math.sin(this.orbitA) * this.orbitR, c.y + this.orbitH + Math.sin(this.t * 0.3) * 0.6, c.z + Math.cos(this.orbitA) * this.orbitR);
    this.cam.position.lerp(p, 1 - Math.exp(-dt * 2.5));
    this.look.lerp(new V3(c.x, c.y + 1.2, c.z), 1 - Math.exp(-dt * 4));
    this.cam.lookAt(this.look);
    if (Math.abs(this.cam.fov - 55) > 0.05) { this.cam.fov = damp(this.cam.fov, 55, 3, dt); this.cam.updateProjectionMatrix(); }
  }
  // پرواز سینمایی روی مسیر قبل از شروع
  startFly(points, duration, onDone) {
    const pts = points.map((p) => new V3(p.x, p.y, p.z));
    this.fly = { curve: new THREE.CatmullRomCurve3(pts, false, 'centripetal'), T: duration, t: 0, onDone };
    this.mode = 'fly';
  }
  updateFly(dt) {
    const f = this.fly;
    f.t += dt;
    const k = easeInOutCubic(Math.min(1, f.t / f.T));
    const p = f.curve.getPointAt(k);
    const ahead = f.curve.getPointAt(Math.max(0, k - 0.06));
    const side = new V3().subVectors(p, ahead).normalize();
    const camPos = p.clone().add(new V3(side.z * 9, 7 + Math.sin(k * Math.PI) * 6, -side.x * 9));
    this.cam.position.lerp(camPos, f.t < 0.05 ? 1 : 1 - Math.exp(-dt * 5));
    this.look.lerp(p, f.t < 0.05 ? 1 : 1 - Math.exp(-dt * 6));
    this.cam.lookAt(this.look);
    if (Math.abs(this.cam.fov - 58) > 0.05) { this.cam.fov = 58; this.cam.updateProjectionMatrix(); }
    if (f.t >= f.T) {
      this.mode = 'follow';
      const cb = f.onDone;
      this.fly = null;
      cb && cb();
    }
  }
}
