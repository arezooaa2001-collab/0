// «سواری دلفین» — whistle while swimming in deep water and a friendly dolphin comes to give you a ride:
// steer with the joystick, leap over the waves, boost, and hop off near a beach or your ship.
import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, wrapAngle } from '../../core/util.js';
import { puff } from './util.js';

const SC = 1.8; // the wildlife dolphin is ~2.3 m long; a rideable one is a bit bigger
const GRAV = 13;
const _v = new THREE.Vector3(), _seat = new THREE.Vector3();
const SPLASH = { tile: 6, color: 0xffffff, size: 0.45, life: 0.7, gravity: 12, alpha: 0.9, grow: 1 };
const FOAM = { tile: 12, color: 0xffffff, size: 1.1, life: 0.9, grow: 2.2, alpha: 0.55, gravity: 0 };

export class DolphinRide {
  constructor(fun) {
    this.fun = fun; this.g = fun.game; this.mode = 'ride'; this.state = 'idle'; this.t = 0;
    this.pos = new THREE.Vector3(); this.heading = 0; this.speed = 0; this.vy = 0; this.yOff = 0; this.air = false; this.pitch = 0; this.roll = 0; this.spin = 0;
    this.boostT = 0; this.boostCd = 0; this.turn = 0; this.wake = 0; this.callT = 0; this.from = new THREE.Vector3(); this.rideDist = 0; this.leaps = 0;
  }
  init() {
    const A = this.g.opts.animals; if (!A?.Dolphin) return;
    const d = new A.Dolphin(0x58a6e0); d.group.scale.setScalar(SC); d.group.visible = false; this.g.scene.add(d.group); this.d = d;
  }
  reset() { this.hide(); }
  abort() { // forced out (cutscene, load...): drop the rider in the water, the dolphin swims off
    const p = this.g.player; p.group.rotation.set(0, p.heading, 0); if (this.zoomed) { this.g.cameraCtl.zoom /= 1.4; this.zoomed = false; }
    if (this.state === 'ride' || this.state === 'mount') this.state = 'leaving'; this.t = 0;
  }
  hide() { this.state = 'idle'; if (this.d) this.d.group.visible = false; }

  water(x, z) { return this.g.ocean.heightAt(x, z); }
  depth(x, z) { return this.water(x, z) - this.g.terrain.heightAt(x, z); }
  canWhistle() {
    const g = this.g; const p = g.player;
    return !!this.d && g.mode === 'foot' && !g.inInterior && p.state === 'swim' && this.state === 'idle' && this.depth(p.pos.x, p.pos.z) > 2.4 && !g.sys.combat?.inBattle?.();
  }

  // ---------- whistle & arrival ----------
  whistle() {
    const g = this.g; const p = g.player;
    if (!this.canWhistle()) {
      if (this.state !== 'idle') return;
      if (g.inInterior) return;
      if (p.state !== 'swim') g.toast(p.state === 'dive' ? 'اول بیا بالای آب 🌊 بعد سوت بزن!' : '🐬 دلفین‌ها فقط صدای شناگرها رو می‌شنون! برو توی آب عمیق.', 'info');
      else if (g.sys.combat?.inBattle?.()) g.toast('دلفین‌ها از صدای توپ می‌ترسن! 💣 بعد از نبرد صداشون کن.', 'red');
      else g.toast('اینجا آب کمه! 🐬 یه کم برو جای عمیق‌تر.', 'info');
      g.audio.play('error'); return;
    }
    // find deep open water ~36 m away, in front of the camera so the player sees it come
    const yaw = g.cameraCtl.yaw; let sx = 0, sz = 0, ok = false;
    for (let k = 0; k < 10 && !ok; k++) {
      const a = yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.45; const d = 36 - (k > 6 ? 12 : 0);
      sx = p.pos.x + Math.sin(a) * d; sz = p.pos.z + Math.cos(a) * d; ok = this.depth(sx, sz) > 3 && this.depth((sx + p.pos.x) / 2, (sz + p.pos.z) / 2) > 2;
    }
    if (!ok) { sx = p.pos.x - Math.sin(yaw) * 20; sz = p.pos.z - Math.cos(yaw) * 20; }
    this.pos.set(sx, this.water(sx, sz) - 0.6, sz); this.heading = Math.atan2(p.pos.x - sx, p.pos.z - sz); this.speed = 11; this.state = 'coming'; this.t = 0; this.callT = 0;
    this.yOff = -0.4; this.vy = 0; this.air = false; this.spin = 0; this.d.group.visible = true;
    p.doAction('wave', 1.1); g.audio.play('funWhistle'); g.vibrate(20);
    if (!this.fun.tip('dolphinCome', 'گوش کن! 🐬 یه دلفین مهربون داره میاد... یه لحظه صبر کن!', 3.5)) g.toast('🎵 سوت زدی... یه دلفین داره میاد!', 'info');
  }

  // ---------- update ----------
  update(dt, blocked) {
    const g = this.g; if (!this.d) return; this.t += dt;
    const I = g.input; const p = g.player;
    // whistle (swim button / K key) while swimming
    if (!blocked && g.mode === 'foot' && I.pressed.has('whistle')) this.whistle();
    // first deep swim: tell the player about the whistle
    if (g.mode === 'foot' && p.state === 'swim' && !g.inInterior && this.state === 'idle' && !this.fun.S.tips.whistle && this.depth(p.pos.x, p.pos.z) > 3) {
      this.fun.tip('whistle', this.fun.touchy() ? 'وسط آب دکمه‌ی 🐬 «سوت» رو بزن تا یه دلفین بیاد سواریت بده!' : 'وسط آب کلید K رو بزن و سوت بزن تا یه دلفین بیاد سواریت بده! 🐬', 6);
      g.touch.setGlow('whistle', true); setTimeout(() => g.touch.setGlow('whistle', false), 6000);
    }
    if (this.state === 'idle') return;
    if (this.state === 'coming') this.updateComing(dt);
    else if (this.state === 'mount') this.updateMount(dt);
    else if (this.state === 'ride') { if (g.mode === this.mode) this.updateRide(dt, blocked); }
    else if (this.state === 'leaving') this.updateLeaving(dt);
    this.pose(dt);
  }
  updateComing(dt) {
    const g = this.g; const p = g.player;
    if (g.mode !== 'foot' || p.state !== 'swim') { this.state = 'leaving'; this.t = 0; return; }
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z; const d = Math.hypot(dx, dz);
    this.heading = dampAngle(this.heading, Math.atan2(dx, dz), 3, dt);
    this.speed = d > 8 ? 11 : lerp(2, 11, d / 8);
    this.pos.x += Math.sin(this.heading) * this.speed * dt; this.pos.z += Math.cos(this.heading) * this.speed * dt;
    this.callT += dt; if (this.callT > 1.4 && d > 12 && !this.air) { this.callT = 0; this.leap(6.5); }
    this.physY(dt);
    if (d < 3.4 && !this.air) this.startMount();
    if (this.t > 20) { this.state = 'leaving'; this.t = 0; }
  }
  startMount() {
    const g = this.g; const p = g.player; this.state = 'mount'; this.t = 0; this.from.copy(p.pos); this.speed = 0;
    // face the way the camera looks, so "forward" on the stick is forward on the dolphin
    this.heading = g.cameraCtl.yaw;
    this.fun.enterMode(this, 'ride'); this.state = 'mount';
    p.vel.set(0, 0); p.action = null; p.seq = null; p.char.play('jump', true); g.audio.play('dolphin', { pos: this.pos }); g.audio.play('jump');
    if (!this.zoomed) { g.cameraCtl.zoom *= 1.4; this.zoomed = true; }
  }
  updateMount(dt) {
    const g = this.g; const p = g.player; const u = clamp(this.t / 0.55, 0, 1);
    this.physY(dt); this.seatPos(_seat);
    p.pos.lerpVectors(this.from, _seat, u); p.pos.y += Math.sin(u * Math.PI) * 1.4; p.heading = dampAngle(p.heading, this.heading, 8, dt);
    p.char.update(dt, 0); p.group.position.copy(p.pos); p.group.rotation.set(0, p.heading, 0);
    if (u >= 1) {
      this.state = 'ride'; this.t = 0; this.rideDist = 0; this.leaps = 0; const S = this.fun.S; S.dolphinRides++;
      g.particles.splash(_v.set(this.pos.x, this.water(this.pos.x, this.pos.z), this.pos.z), 0.8); g.audio.play('splash');
      this.fun.ach('dolphinRide'); g.stat?.('dolphinRides');
      const tt = this.fun.touchy() ? 'یوهو! 🐬 با جوی‌استیک فرمون بده، با «پرش» از روی موج بپر، با 💨 تند برو. نزدیک ساحل یا کشتی دکمه‌ی 🏝️ رو بزن.' : 'یوهو! 🐬 با W A S D فرمون بده، Space بپر، Shift تند برو و نزدیک ساحل یا کشتی G رو بزن تا پیاده شی.';
      if (!this.fun.tip('dolphinRide', tt, 7)) g.toast('🐬 سوار شدی! بزن بریم!', 'green');
    }
  }
  updateRide(dt, blocked) {
    const g = this.g; const I = g.input; const p = g.player;
    let mx = 0, mz = 0, mag = 0;
    if (!blocked) { const mv = I.move(); const yaw = g.cameraCtl.yaw; mx = -Math.cos(yaw) * mv.x + Math.sin(yaw) * mv.y; mz = Math.sin(yaw) * mv.x + Math.cos(yaw) * mv.y; mag = mv.mag; }
    // steer toward the stick direction (camera relative, like walking)
    const prevH = this.heading;
    if (mag > 0.15) this.heading = dampAngle(this.heading, Math.atan2(mx, mz), this.air ? 0.8 : 2.4, dt);
    this.turn = damp(this.turn, wrapAngle(this.heading - prevH) / Math.max(dt, 1e-3), 6, dt);
    // boost
    this.boostCd = Math.max(0, this.boostCd - dt); this.boostT = Math.max(0, this.boostT - dt);
    if (!blocked && (I.pressed.has('boost') || I.pressed.has('run')) && this.boostCd <= 0) { this.boostT = 2.4; this.boostCd = 4.5; g.audio.play('dolphin', { pos: this.pos, vol: 0.7 }); g.audio.play('gust', { vol: 0.5 }); g.cameraCtl.shake(0.15); }
    g.touch.setCooldown('boost', 1 - this.boostCd / 4.5); g.touch.setOn('boost', this.boostT > 0);
    const boost = this.boostT > 0 ? 1.65 : 1;
    let target = (mag > 0.15 ? lerp(5, 11.5, mag) : 2.2) * boost;
    // shallow water ahead: slow down and offer to hop off
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const dAhead = this.depth(this.pos.x + fx * 4.5, this.pos.z + fz * 4.5);
    const shallow = dAhead < 1.9; if (shallow) target = Math.min(target, 0.6);
    this.speed = damp(this.speed, target, shallow ? 6 : 1.6, dt);
    if (shallow && this.depth(this.pos.x, this.pos.z) < 1.6) { this.pos.x -= fx * 2 * dt; this.pos.z -= fz * 2 * dt; }
    this.pos.x += fx * this.speed * dt; this.pos.z += fz * this.speed * dt;
    this.avoidShips(); this.stormWall(dt);
    g.outdoorSpace?.bounds?.(this.pos);
    // leap
    if (!blocked && (I.pressed.has('leap') || I.pressed.has('jump') || I.pressed.has('space')) && !this.air && !shallow) {
      this.leap(this.boostT > 0 ? 8.6 : 7.2); this.leaps++; if (this.boostT > 0 && Math.random() < 0.6) this.spin = 1;
      g.audio.play('dolphin', { pos: this.pos }); g.vibrate(18);
    }
    this.physY(dt);
    // rider
    this.seatPos(_seat); p.pos.copy(_seat); p.heading = this.heading; p.speed = this.speed; p.state = 'ground'; p.onGround = true;
    p.char.play('sit'); p.char.update(dt, 0); this.riderPose();
    p.group.position.copy(p.pos); p.group.rotation.set(-this.pitch * 0.8, this.heading, this.roll * 0.7, 'YXZ');
    // wake & spray
    this.wake -= dt; const wy = this.water(this.pos.x, this.pos.z);
    if (this.wake <= 0 && this.speed > 3 && !this.air) {
      this.wake = 0.07 / Math.max(0.35, g.particles.scale); const bx = this.pos.x - fx * 2.2, bz = this.pos.z - fz * 2.2; const sx = fz, sz = -fx;
      for (const s of [-1, 1]) puff(g.particles, SPLASH, this.pos.x + sx * s * 0.6 + fx, wy + 0.1, this.pos.z + sz * s * 0.6 + fz, sx * s * 2.4, 2 + this.speed * 0.25, sz * s * 2.4);
      puff(g.particles, FOAM, bx, wy + 0.05, bz, 0, 0.2, 0);
    }
    // distance & achievements
    this.rideDist += this.speed * dt; const S = this.fun.S; S.dolphinDist += this.speed * dt;
    if (S.dolphinDist >= 500) this.fun.ach('dolphinFar');
    // hop off: near the ship, near a beach, or anywhere (back into the water)
    const s = g.ship; const nearShip = Math.hypot(s.pos.x - this.pos.x, s.pos.z - this.pos.z) < s.halfLen + 11;
    const nearShore = shallow || this.depth(this.pos.x, this.pos.z) < 3.2;
    g.touch.setGlow('getoff', nearShip || nearShore);
    g.ui.hud?.prompt(nearShip ? 'سوار کشتی شو' : nearShore ? 'پیاده شو روی ساحل' : null, nearShip ? '⛵' : '🏝️');
    if (!blocked && (I.pressed.has('getoff') || I.pressed.has('disembark') || I.pressed.has('interact'))) this.dismount(nearShip, nearShore);
  }
  dismount(nearShip, nearShore) {
    const g = this.g; const p = g.player; const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    p.group.rotation.set(0, this.heading, 0); if (this.zoomed) { g.cameraCtl.zoom /= 1.4; this.zoomed = false; }
    this.state = 'leaving'; this.t = 0; this.speed = 6; this.heading += Math.PI * 0.6;
    if (nearShip) {
      const w = g.shipSideWater(); p.setPos(w.x, this.water(w.x, w.z) - 1.12, w.z, this.heading); p.state = 'swim';
      this.fun.exitMode('foot'); g.boardShip(true); g.toast('🐬 مرسی دلفین جون! خداحافظ!', 'green'); return;
    }
    let x = this.pos.x, z = this.pos.z;
    if (nearShore) for (let d = 0; d < 16; d += 0.8) { const tx = this.pos.x + fx * d, tz = this.pos.z + fz * d; if (this.depth(tx, tz) < 0.9) { x = tx; z = tz; break; } }
    const ground = g.terrain.heightAt(x, z), w = this.water(x, z);
    if (w - ground > 1.2) { p.setPos(x, w - 1.12, z, this.heading - Math.PI * 0.6); p.enterSwim(); }
    else { p.setPos(x, Math.max(ground, w - 1.1), z, this.heading - Math.PI * 0.6); g.particles.splash(_v.set(x, w, z), 0.6); g.audio.play('splash'); }
    this.fun.exitMode('foot'); g.audio.play('dolphin', { pos: this.pos, vol: 0.8 });
    g.toast('🐬 خداحافظ دلفین! هر وقت خواستی دوباره سوت بزن.', 'green');
  }
  updateLeaving(dt) {
    this.speed = damp(this.speed, 9, 1, dt); this.heading += Math.sin(this.t * 0.7) * dt * 0.4;
    this.pos.x += Math.sin(this.heading) * this.speed * dt; this.pos.z += Math.cos(this.heading) * this.speed * dt;
    if (this.t > 1.2 && this.t < 1.3 && !this.air) this.leap(7);
    this.physY(dt);
    if (this.t > 6 && !this.air) { this.yOff = damp(this.yOff, -3, 2, dt); if (this.t > 7.5) this.hide(); }
  }

  // ---------- body ----------
  leap(vy) {
    this.vy = vy; this.air = true; const g = this.g; const w = this.water(this.pos.x, this.pos.z);
    g.particles.splash(_v.set(this.pos.x, w, this.pos.z), 0.7); g.audio.play('splash', { pos: this.pos, vol: 0.7 });
  }
  physY(dt) {
    const g = this.g; const w = this.water(this.pos.x, this.pos.z);
    if (this.air) {
      this.vy -= GRAV * dt; this.yOff += this.vy * dt;
      if (this.spin > 0) this.spin = Math.min(2, this.spin + dt * 1.6);
      if (this.yOff <= 0 && this.vy < 0) {
        this.air = false; this.yOff = 0; const big = this.vy < -7; this.vy = 0; this.spin = 0;
        g.particles.splash(_v.set(this.pos.x, w, this.pos.z), big ? 1.2 : 0.8); g.audio.play(big ? 'bigSplash' : 'splash', { pos: this.pos, vol: 0.8 });
        if (g.mode === this.mode) { g.cameraCtl.shake(0.12); g.vibrate(25); }
      }
    } else {
      const porpoise = this.speed > 8 ? Math.max(0, Math.sin(this.t * 3.4)) * 0.22 : 0;
      this.yOff = damp(this.yOff, Math.sin(this.t * 2.1) * 0.07 + porpoise, 5, dt);
    }
    this.pos.y = w - 0.12 * SC + this.yOff;
    const tp = this.air ? Math.atan2(this.vy, Math.max(4, this.speed)) : Math.cos(this.t * 3.4) * (this.speed > 8 ? 0.08 : 0.02);
    this.pitch = damp(this.pitch, tp, this.air ? 8 : 4, dt);
    this.roll = this.spin > 0 && this.spin < 2 ? -(this.spin - 1) * Math.PI * 2 : damp(this.roll, clamp(-this.turn * 0.35, -0.5, 0.5), 5, dt);
  }
  pose(dt) {
    const d = this.d; d._tick(dt);
    d.group.position.copy(this.pos); d.group.rotation.set(0, this.heading, 0);
    d.body.position.set(0, 0, 0); d.body.rotation.set(-this.pitch, 0, this.roll, 'YXZ');
    const beat = this.air ? 3 : 4 + this.speed * 0.55, amp = this.air ? 0.1 : 0.22 + Math.min(0.2, this.speed * 0.015);
    d.tail.rotation.x = Math.sin(d.t * beat) * amp; d.fluke.rotation.x = Math.sin(d.t * beat - 1) * amp * 0.8;
    d.blinker.apply(d.lids, dt);
  }
  seatPos(out) {
    const d = this.d; d.group.position.copy(this.pos); d.group.rotation.set(0, this.heading, 0); d.body.rotation.set(-this.pitch, 0, this.roll, 'YXZ');
    d.group.updateMatrixWorld(true); d.body.localToWorld(out.set(0, 0.25, 0.08));
    const ch = this.g.player.char; return out.setY(out.y - ch.dims.legLen * ch.scaleGroup.scale.y * 0.5 + 0.02);
  }
  riderPose() {
    const ch = this.g.player.char;
    // straddle the dolphin and hold on to the fin, leaning into the ride
    ch.hipL.rotation.z = 0.55; ch.hipR.rotation.z = -0.55; ch.kneeL.rotation.x = 1.1; ch.kneeR.rotation.x = 1.1;
    ch.spine.rotation.x = 0.3; ch.shL.rotation.x = -1.15; ch.shR.rotation.x = -1.15; ch.elL.rotation.x = -0.35; ch.elR.rotation.x = -0.35;
    if (this.air) { ch.shL.rotation.z = 1.2; ch.shR.rotation.z = -1.2; ch.shL.rotation.x = -0.4; ch.shR.rotation.x = -0.4; }
  }
  avoidShips() {
    const g = this.g; const list = [g.ship]; const en = g.sys.combat?.enemies; if (en) for (const e of en) list.push(e.ship);
    for (const s of list) {
      if (!s || s.dead) continue; const dx = this.pos.x - s.pos.x, dz = this.pos.z - s.pos.z; const r = s.halfLen + 1.5; const d = Math.hypot(dx, dz);
      if (d < r && d > 0.01) { const k = (r - d) / d; this.pos.x += dx * k; this.pos.z += dz * k; }
    }
  }
  stormWall(dt) {
    const s = this.g.world.stormWall; if (!s || !s.active || this.g.state.story.chapter >= 10) return;
    const dx = this.pos.x - s.x, dz = this.pos.z - s.z; const d = Math.hypot(dx, dz) || 1; const lim = s.r + 30; if (d > lim) return;
    const push = Math.min(lim - d, 40 * dt); this.pos.x += dx / d * push; this.pos.z += dz / d * push;
  }
  onBack() { return false; }
}
