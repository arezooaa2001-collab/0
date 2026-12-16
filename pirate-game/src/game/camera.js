// Smooth third-person orbit camera with 4 modes, terrain/water avoidance, auto-follow, shake and cinematic overrides.
import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, wrapAngle } from '../core/util.js';

export const CAM_MODES = ['close', 'far', 'top', 'helm'];
export const CAM_NAMES = { close: 'نزدیک', far: 'دور', top: 'دید بالا', helm: 'دید سکان' };

export class CameraController {
  constructor(camera, game) {
    this.camera = camera; this.game = game;
    this.mode = 'close'; this.yaw = 0; this.pitch = 0.3; this.zoom = 1; this.idle = 0;
    this.target = new THREE.Vector3(); this.pos = new THREE.Vector3(0, 10, -20); this.look = new THREE.Vector3();
    this.shakeAmt = 0; this.shakeOff = new THREE.Vector3(); this.sens = 1; this.invertY = false;
    this.cinematic = null; this.fov = 55;
    this._dist = 20;
    // soft follow: the look target's height trails the hero a little (steps, jumps); a landing dips the camera on a spring;
    // at sea the horizon leans a little with the ship
    this._ty = null; this.kickY = 0; this.kickV = 0; this.roll = 0;
  }
  cycleMode(isShip) {
    const list = isShip ? CAM_MODES : ['close', 'far', 'top'];
    const i = list.indexOf(this.mode); this.mode = list[(i + 1) % list.length]; return this.mode;
  }
  input(dx, dy, dz) {
    if (dx || dy) { this.yaw -= dx * 0.005 * this.sens; this.pitch = clamp(this.pitch + dy * 0.004 * this.sens * (this.invertY ? -1 : 1), -0.25, 1.35); this.idle = 0; }
    if (dz) this.zoom = clamp(this.zoom * (1 + dz), 0.45, 2.6);
  }
  shake(a) { this.shakeAmt = Math.min(1.6, this.shakeAmt + a); }
  // a hard landing: the camera dips and springs back (k 0..1)
  kick(k) { this.kickV = Math.max(-3, this.kickV - clamp(k, 0, 1) * 2.4); }
  snapBehind(heading, pitch = 0.3) { this.yaw = heading; this.pitch = pitch; }

  // ctx: { target, heading, isShip, size, moving, under, eye (helm world pos), eyeHeading }
  update(dt, ctx) {
    const g = this.game; this.idle += dt;
    if (this.cinematic) return this.updateCinematic(dt);
    if (this.override && this.override(dt, ctx)) return; // feature cameras (spyglass...) may tweak ctx or take over
    const size = ctx.size || 1;
    let dist, pitchMin = -0.2, height = 1.4;
    if (ctx.isShip) { dist = 9 + size * 1.25; height = 3 + size * 0.15; } else { dist = ctx.interior ? 4.6 : 5.8; height = 1.5; }
    let mode = this.mode; if (!ctx.isShip && mode === 'helm') mode = 'close';
    if (mode === 'far') dist *= 1.9; else if (mode === 'top') dist *= 2.2;
    dist *= this.zoom;
    if (ctx.interior) dist = Math.min(dist, 7);
    // auto follow when idle and moving
    if ((ctx.moving || mode === 'helm') && this.idle > (mode === 'helm' ? 0.8 : 1.6) && mode !== 'top') this.yaw = dampAngle(this.yaw, ctx.heading, ctx.isShip ? 0.8 : 1.6, dt);
    let pitch = this.pitch;
    if (mode === 'top') pitch = Math.max(pitch, 1.05);
    let ty = ctx.target.y + height;
    if (!ctx.isShip && !ctx.snap && this._ty !== null && Math.abs(ty - this._ty) < 3) ty = this._ty = damp(this._ty, ty, 7, dt); else this._ty = ty;
    this.target.set(ctx.target.x, ty, ctx.target.z);
    if (mode === 'helm' && ctx.eye) {
      // first person from the helm
      const p = ctx.eye; this.pos.copy(p);
      const yaw = this.yaw;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      this.look.set(p.x + fx * 30, p.y - 2 + (0.3 - this.pitch) * 20, p.z + fz * 30);
    } else {
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      let d = dist; this._dist = damp(this._dist, d, 4, dt); d = this._dist;
      // pull in if terrain blocks the line of sight
      const T = g.terrain; const steps = 10; let minT = 1;
      if (!ctx.interior && T) for (let i = 2; i <= steps; i++) {
        const t = i / steps; const x = this.target.x - fx * cp * d * t, z = this.target.z - fz * cp * d * t, y = this.target.y + sp * d * t;
        if (T.heightAt(x, z) + 0.7 > y) { minT = Math.max(0.18, (i - 1) / steps); break; }
      }
      if (ctx.interior && ctx.clampDist) minT = Math.min(minT, ctx.clampDist(this.target, this.yaw, pitch, d) / d);
      else if (!ctx.isShip && ctx.colliders) minT = Math.min(minT, this.clampOutdoor(ctx.colliders, fx, fz, cp, sp, d) / d);
      d *= minT;
      let x = this.target.x - fx * cp * d, z = this.target.z - fz * cp * d, y = this.target.y + sp * d;
      if (!ctx.interior && T) {
        const ground = T.heightAt(x, z) + 0.6; if (y < ground) y = ground;
        if (!ctx.under) { const w = g.ocean.heightAt(x, z) + 0.7; if (y < w) y = w; }
      }
      const k = ctx.snap ? 1 : 1 - Math.exp(-dt * 10);
      this.pos.x += (x - this.pos.x) * k; this.pos.y += (y - this.pos.y) * k; this.pos.z += (z - this.pos.z) * k;
      this.look.copy(this.target);
      if (pitchMin) void 0;
    }
    // shake
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.2);
    const s = this.shakeAmt * this.shakeAmt * 0.6; const t = g.time;
    this.shakeOff.set(Math.sin(t * 47) * s, Math.sin(t * 59 + 1) * s, Math.sin(t * 53 + 2) * s);
    // landing dip: a damped spring
    if (dt > 0) { const h = Math.min(dt, 0.05); this.kickV += (-this.kickY * 70 - this.kickV * 12) * h; this.kickY += this.kickV * h; if (Math.abs(this.kickY) < 1e-4 && Math.abs(this.kickV) < 1e-3) this.kickY = this.kickV = 0; }
    this.camera.position.copy(this.pos).add(this.shakeOff); this.camera.position.y += this.kickY;
    this.camera.lookAt(this.look.x + this.shakeOff.x * 0.5, this.look.y + this.kickY * 1.6, this.look.z);
    // at sea the horizon leans a little with the ship (more from the helm)
    const rollT = ctx.isShip && g.ship ? clamp(g.ship.roll, -0.4, 0.4) * (mode === 'helm' ? 0.5 : 0.16) : 0;
    this.roll += (rollT - this.roll) * Math.min(1, dt * 4); if (Math.abs(this.roll) > 1e-4) this.camera.rotateZ(this.roll);
    // field of view opens with speed: sailing fast, or sprinting on foot
    const fov = ctx.isShip ? lerp(55, 62, clamp(Math.abs(ctx.speed || 0) / 20, 0, 1)) : 55 + clamp((Math.abs(ctx.speed || 0) / 0.4 - 3.8) / 3.4, 0, 1) * 4;
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = damp(this.camera.fov, fov, 2, dt); this.camera.updateProjectionMatrix(); }
  }

  // pull the camera in front of walls, roofs and big rocks (thin posts and trunks are ignored to avoid jitter)
  clampOutdoor(C, fx, fz, cp, sp, d) {
    const tg = this.target; const list = C.query(tg.x - fx * cp * d * 0.5, tg.z - fz * cp * d * 0.5, d * 0.5 + 1, this._q || (this._q = []));
    if (!list.length) return d;
    for (let t = 0.7; t <= d; t += 0.3) {
      const x = tg.x - fx * cp * t, z = tg.z - fz * cp * t, y = tg.y + sp * t;
      for (const o of list) {
        if (o.noCam || !o.enabled || (o.type === 'cyl' && o.r < 0.7)) continue;
        if (y > o.y0 - 0.25 && y < o.y1 + 0.25 && C.inside2D(o, x, z, 0.3)) return Math.max(1.4, t - 0.4);
      }
    }
    return d;
  }

  // Cinematic: { from, to, lookFrom, lookTo, dur, t, ease, onDone }
  play(shots, onDone) { this.cinematic = { shots, i: 0, t: 0, onDone }; }
  updateCinematic(dt) {
    const c = this.cinematic; const s = c.shots[c.i];
    c.t += dt; const u = clamp(c.t / s.dur, 0, 1); const e = u * u * (3 - 2 * u);
    const from = typeof s.from === 'function' ? s.from() : s.from, to = typeof s.to === 'function' ? s.to() : s.to;
    const lf = typeof s.lookFrom === 'function' ? s.lookFrom() : s.lookFrom, lt = typeof s.lookTo === 'function' ? s.lookTo() : (s.lookTo || lf);
    this.camera.position.lerpVectors(from, to, e); this.look.lerpVectors(lf, lt, e);
    this.camera.lookAt(this.look);
    this.pos.copy(this.camera.position);
    if (u >= 1) { c.i++; c.t = 0; if (c.i >= c.shots.length) { const d = c.onDone; this.cinematic = null; d && d(); } }
  }
}
