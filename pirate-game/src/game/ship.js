// Ship entity: physics (wind, waves, heel, inertia), collisions with islands and rocks, cannons, damage.
import * as THREE from 'three';
import { clamp, lerp, wrapAngle, smoothstep, damp } from '../core/util.js';
import { ShipModel } from '../models/ship.js';
import { Wake } from '../fx/wake.js';
import { SHIPS } from '../world/data.js';

const _v = new THREE.Vector3(); const _sv = [0, 0, 0]; const SIDES = [1, -1];

export class Ship {
  constructor(game, type, custom = {}, opts = {}) {
    this.game = game; this.type = type; this.def = SHIPS[type]; this.custom = custom;
    this.isPlayer = !!opts.player; this.faction = opts.faction || 'player';
    this.model = new ShipModel(type, custom); this.group = this.model.group;
    game.scene.add(this.group);
    this.pos = new THREE.Vector3(opts.x || 0, 0, opts.z || 0); this.heading = opts.heading || 0;
    this.speed = 0; this.yawRate = 0; this.sailLevel = opts.sailLevel ?? 0; this.sailTarget = this.sailLevel; this.anchored = false;
    this.roll = 0; this.pitch = 0; this.bob = 0; this.steer = 0;
    // buoyancy springs (pitch / roll / heave velocities) and the deck tilt handed to whoever stands on it
    this.pitchV = 0; this.rollV = 0; this.bobV = 0; this.tilt = { roll: 0, pitch: 0 };
    this.upgrades = opts.upgrades || {};
    this.maxHp = Math.round(this.def.hp * (1 + 0.22 * (this.upgrades.hull || 0)) * (opts.hpMul || 1)); this.hp = opts.hp ?? this.maxHp;
    this.reload = { left: 0, right: 0 }; this.reloadTime = opts.reloadTime || 2.6;
    this.slow = 0; this.confused = 0; this.dead = false; this.grounded = 0;
    this.wake = new Wake(game.scene, game.ocean, { width: this.model.beam * 0.8, spread: 0.45, points: this.isPlayer ? 56 : 36 });
    this.wake.sternOffset = this.model.length * 0.42; this.wake.addCollar(game.scene, this.model.length * 1.02, this.model.beam * 1.05);
    this.hitRadius = Math.max(this.model.beam * 0.7, 1.4); this.halfLen = this.model.length * 0.5;
    this.colorTint = 0; this.flashT = 0;
  }
  get forward() { return _v.set(Math.sin(this.heading), 0, Math.cos(this.heading)); }
  get maxSpeed() { return this.def.speed * (1 + 0.08 * (this.upgrades.sails || 0)) * (this.speedMul || 1); }

  // control: { throttle 0..1 | null, rudder -1..1, reverse bool }
  physics(dt, ctl, wind) {
    const g = this.game; const storm = g.weather ? g.weather.storm : 0;
    if (ctl.sail !== undefined && ctl.sail !== null) this.sailTarget = ctl.sail;
    this.sailLevel = damp(this.sailLevel, this.anchored ? 0 : this.sailTarget, 1.5 + (this.upgrades.anchor || 0) * 0.6, dt);
    const fwd = this.forward;
    // wind factor
    const windDir = Math.atan2(wind.x, wind.z); const rel = Math.abs(wrapAngle(windDir - this.heading));
    let wf = this.type === 'rowboat' ? 0.85 : lerp(1.05, 0.32, smoothstep(0.8, 2.85, rel)) + 0.1 * Math.sin(Math.min(rel, Math.PI));
    wf *= 0.65 + 0.55 * clamp(wind.strength, 0, 1.2);
    this.windPower = wf * this.sailLevel;
    let target = this.maxSpeed * this.sailLevel * wf * (this.slow > 0 ? 0.45 : 1);
    if (ctl.reverse) target = -2.2;
    if (this.anchored) target = 0;
    const accel = (this.type === 'rowboat' ? 0.9 : 0.55 - this.model.length * 0.008) * (1 + (this.upgrades.anchor || 0) * 0.15);
    const k = target > this.speed ? accel : (this.anchored ? 1.4 + (this.upgrades.anchor || 0) * 0.6 : 0.35);
    this.speed = damp(this.speed, target, k, dt);
    // steering
    let rudder = clamp(ctl.rudder || 0, -1, 1);
    if (this.confused > 0) rudder = Math.sin(g.time * 3 + this.pos.x) * 0.9;
    this.steer = damp(this.steer, rudder, 4, dt);
    const turnRate = this.def.turn * 0.42 * (0.35 + 0.65 * clamp(Math.abs(this.speed) / 5, 0, 1)) * (this.anchored ? 0.25 : 1);
    let targetYaw = this.steer * turnRate;
    if (storm > 0.3) targetYaw += Math.sin(g.time * 0.7 + this.pos.z * 0.01) * storm * 0.08;
    this.yawRate = damp(this.yawRate, targetYaw, 2.0, dt);
    this.heading = wrapAngle(this.heading + this.yawRate * dt);
    // integrate position
    const nx = this.pos.x + fwd.x * this.speed * dt, nz = this.pos.z + fwd.z * this.speed * dt;
    // island collision: sample bow + sides; shallow = blocked
    const t = g.terrain; const bowX = nx + fwd.x * this.halfLen * 0.9, bowZ = nz + fwd.z * this.halfLen * 0.9;
    const draft = -Math.max(0.9, this.model.dm.D * 0.8);
    const hBow = t.heightAt(bowX, bowZ), hMid = t.heightAt(nx, nz);
    const sx = Math.cos(this.heading), sz = -Math.sin(this.heading);
    const hL = t.heightAt(nx + sx * this.model.beam * 0.5, nz + sz * this.model.beam * 0.5), hR = t.heightAt(nx - sx * this.model.beam * 0.5, nz - sz * this.model.beam * 0.5);
    let blocked = hBow > draft || hMid > draft;
    // rocks / static circles
    if (!blocked && g.world) { const hit = g.world.shipObstacle(bowX, bowZ, this.model.beam * 0.5) || g.world.shipObstacle(nx, nz, this.model.beam * 0.5); if (hit) blocked = true; }
    if (blocked) {
      if (this.grounded <= 0 && Math.abs(this.speed) > 3 && this.isPlayer) { g.onShipBump?.(this, Math.abs(this.speed)); }
      this.grounded = 0.3;
      this.speed = this.speed > 0 ? Math.min(this.speed, 0) - 0.6 : this.speed * -0.3;
      // slide along: push away from higher ground
      const gx = t.heightAt(this.pos.x + 2, this.pos.z) - t.heightAt(this.pos.x - 2, this.pos.z), gz = t.heightAt(this.pos.x, this.pos.z + 2) - t.heightAt(this.pos.x, this.pos.z - 2);
      const gl = Math.hypot(gx, gz) || 1; this.pos.x -= (gx / gl) * dt * 2; this.pos.z -= (gz / gl) * dt * 2;
    } else { this.pos.x = nx; this.pos.z = nz; this.grounded -= dt; }
    if (hL > draft) { this.pos.x -= sx * dt * 1.5; this.pos.z -= sz * dt * 1.5; }
    if (hR > draft) { this.pos.x += sx * dt * 1.5; this.pos.z += sz * dt * 1.5; }
    // world bounds (soft push back)
    const lim = 2300; const d = Math.hypot(this.pos.x, this.pos.z); if (d > lim) { this.pos.x *= lim / d; this.pos.z *= lim / d; }
    // buoyancy from waves
    const oc = g.ocean; const L = this.halfLen * 0.8, B = this.model.beam * 0.45;
    const hb = oc.heightAt(this.pos.x + fwd.x * L, this.pos.z + fwd.z * L), hs = oc.heightAt(this.pos.x - fwd.x * L, this.pos.z - fwd.z * L);
    const hl = oc.heightAt(this.pos.x + sx * B, this.pos.z + sz * B), hr = oc.heightAt(this.pos.x - sx * B, this.pos.z - sz * B);
    const sizeDamp = clamp(12 / this.model.length, 0.35, 1.2);
    const targetY = (hb + hs + hl + hr) * 0.25 - (this.sinking || 0);
    // the bow lifts a little with speed and squats at the stern while accelerating
    const tPitch = Math.atan2(hs - hb, L * 2) * sizeDamp * 1.2 - clamp(this.speed, -3, 12) * 0.004;
    const heel = this.yawRate * Math.abs(this.speed) * 0.03 - (this.windPower || 0) * Math.sign(wrapAngle(windDir - this.heading)) * 0.05 + storm * Math.sin(g.time * 1.3 + this.pos.x) * 0.05;
    const tRoll = clamp(Math.atan2(hl - hr, B * 2) * sizeDamp + heel, -0.45, 0.45);
    // the hull has weight: pitch, roll and heave follow the water on damped springs (slower and heavier for big
    // ships), so it overshoots a little, rocks back and settles instead of sliding along the wave slope
    const big = clamp(this.model.length / 14, 0.6, 2.2); const wP = 2.9 / Math.sqrt(big), wR = 2.4 / Math.sqrt(big), wH = 3.2 / Math.sqrt(big);
    for (let h = dt, n = 0; h > 1e-6 && n < 4; n++) {
      const st = Math.min(h, 0.034); h -= st;
      this.pitchV += ((tPitch - this.pitch) * wP * wP - this.pitchV * 2 * 0.55 * wP) * st; this.pitch += this.pitchV * st;
      this.rollV += ((tRoll - this.roll) * wR * wR - this.rollV * 2 * 0.42 * wR) * st; this.roll += this.rollV * st;
      this.bobV += ((targetY - this.bob) * wH * wH - this.bobV * 2 * 0.6 * wH) * st; this.bob += this.bobV * st;
    }
    if (!Number.isFinite(this.pitch + this.roll + this.bob)) { this.pitch = tPitch; this.roll = tRoll; this.bob = targetY; this.pitchV = this.rollV = this.bobV = 0; }
    this.roll = clamp(this.roll, -0.5, 0.5); this.tilt.roll = this.roll; this.tilt.pitch = this.pitch;
    this.slow = Math.max(0, this.slow - dt); this.confused = Math.max(0, this.confused - dt);
    for (const s of ['left', 'right']) this.reload[s] = Math.max(0, this.reload[s] - dt);
  }

  sync(dt, wind, night) {
    this.group.position.set(this.pos.x, this.bob, this.pos.z); this.group.rotation.set(0, this.heading, 0);
    this.model.root.rotation.set(this.pitch, 0, this.roll, 'YXZ');
    const windDir = Math.atan2(wind.x, wind.z); const rel = wrapAngle(windDir - this.heading);
    const near = this.game.camera.position.distanceToSquared(this.pos) < (this.isPlayer ? 1e9 : 260 * 260);
    if (near || (this.game.frame % 4 === 0)) {
      this.model.update(near ? dt : dt * 4, { sailLevel: this.sailLevel, windSide: clamp(Math.sin(rel) * 1.2, -1, 1), windPower: clamp(this.windPower ?? 0.5, 0.15, 1), steer: this.steer, night, speed: this.speed, anchored: this.anchored, windLocalAngle: rel + Math.PI / 2, storm: this.game.weather?.storm || 0, anchorSpeed: 1.2 + (this.upgrades.anchor || 0) * 0.8 });
    }
    this.model.setDetail(near);
    if (this.isPlayer) {
      // whoever stands at the helm balances against the deck's roll (Character.deck)
      const pl = this.game.player; if (pl && pl.group.parent === this.model.root) pl.char.deck = this.tilt;
      // the anchor hits the water: a splash where it goes in
      const m = this.model; const under = !!m.anchorWet;
      if (under && !this._anchorIn && near && this.game.particles && dt > 0) { m.anchor.updateWorldMatrix(true, false); m.anchor.getWorldPosition(_v); this.game.particles.splash(_v.setY(this.bob + 0.1), 0.55); }
      this._anchorIn = under;
    }
    this.wake.update(dt, this.pos, this.heading, this.speed, !this.dead || this.speed > 0.5);
    this.spray(dt);
  }
  // bow spray at speed and a white slap when the bow plunges into a wave (only near the camera)
  spray(dt) {
    const g = this.game; const P = g.particles; if (!P || dt <= 0 || this.sinking) return;
    const dPitch = (this.pitch - (this._pitchPrev ?? this.pitch)) / dt; this._pitchPrev = this.pitch;
    const sp = Math.abs(this.speed); if (sp < 2.5) return;
    const c = g.camera.position; const dx = c.x - this.pos.x, dz = c.z - this.pos.z; if (dx * dx + dz * dz > 170 * 170) return;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading), sx = Math.cos(this.heading), sz = -Math.sin(this.heading);
    const L = this.halfLen * 0.78, B = this.model.beam * 0.4; const y = this.bob + 0.15; const k = Math.min(1.4, sp / 9);
    this._sprayT = (this._sprayT || 0) - dt * (sp - 2) * 1.6 * (g.quality?.particles ?? 1);
    while (this._sprayT < 0) {
      this._sprayT += 1;
      const side = Math.random() < 0.5 ? 1 : -1; const out = 2 + sp * 0.35;
      _sv[0] = fx * sp * 0.55 + sx * side * out; _sv[1] = 0; _sv[2] = fz * sp * 0.55 + sz * side * out;
      P.bowSpray(_v.set(this.pos.x + fx * L + sx * side * B, y, this.pos.z + fz * L + sz * side * B), _sv, k);
    }
    this._slapT = (this._slapT || 0) - dt;
    if (dPitch > 0.1 && sp > 4 && this._slapT <= 0) {
      this._slapT = 0.9; const sc = clamp(0.25 + dPitch * 0.9, 0.3, 0.75) * Math.min(1, sp / 8);
      for (const side of SIDES) P.splash(_v.set(this.pos.x + fx * L * 0.82 + sx * side * this.model.beam * 0.42, this.bob + 0.1, this.pos.z + fz * L * 0.82 + sz * side * this.model.beam * 0.42), sc);
    }
  }

  canFire(side) { return this.reload[side] <= 0 && !this.dead; }
  // returns list of muzzle info {pos, dir}
  fire(side) {
    if (!this.canFire(side)) return [];
    this.reload[side] = this.reloadTime;
    const out = []; const cannons = this.model.cannons[side];
    const sx = Math.cos(this.heading), sz = -Math.sin(this.heading); const s = side === 'left' ? 1 : -1;
    cannons.forEach((c, i) => {
      c.updateMatrixWorld(true);
      const muzzle = c.localToWorld(new THREE.Vector3(0, 0, 1.45));
      out.push({ pos: muzzle, dir: new THREE.Vector3(sx * s, 0, sz * s), delay: i * 0.12, index: i });
    });
    return out;
  }
  recoil(side, i) { const c = this.model.cannons[side][i]; if (c) c.userData.recoil = 1; }

  damage(amount) {
    if (this.dead) return; this.hp = Math.max(0, this.hp - amount); this.flashT = 0.25;
    if (this.hp <= 0) { this.dead = true; }
  }
  distanceTo(o) { return Math.hypot(o.x - this.pos.x, o.z - this.pos.z); }
  // world point -> is it inside the hull ellipse?
  hitTest(p, pad = 0) {
    const dx = p.x - this.pos.x, dz = p.z - this.pos.z; const f = this.forward; const lz = dx * f.x + dz * f.z; const lx = dx * f.z - dz * f.x;
    const a = this.halfLen + pad, b = this.model.beam * 0.5 + pad;
    return (lx * lx) / (b * b) + (lz * lz) / (a * a) < 1 && p.y < this.bob + this.model.dm.deck + this.model.dm.bulwark + 6 && p.y > this.bob - 3;
  }
  deckWorld(local, out = new THREE.Vector3()) { return this.model.root.localToWorld(out.copy(local)); }
  remove() { this.game.scene.remove(this.group); this.wake.dispose(this.game.scene); this.model.dispose(); }
}
