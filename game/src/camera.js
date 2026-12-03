// Camera rig: third person orbit with collision, first person from the character's eyes (body visible),
// vehicle chase cam and in-cabin first person with free look (look down to see your legs and hands).
import * as THREE from 'three';
import { G } from './ctx.js';
import { pointBlocked } from './physics.js';
import { heightAt } from './terrain.js';
import { clamp, damp, dampAngle, angleDiff, lerp } from './noise.js';

const _v = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

export class CameraRig {
  constructor(cam) {
    this.cam = cam; this.yaw = 0; this.pitch = 0.18; this.dist = 4.4; this.curDist = 4.4; this.pos = new THREE.Vector3();
    this.lookYaw = 0; this.lookPitch = 0; this.vehYaw = 0; this.shake = 0; this.target = new THREE.Vector3(); this.idleT = 0; this.zoom = 1;
    this.fpYaw = 0; this.fpPitch = 0;
  }
  setMode(m) {
    G.cameraMode = m; const p = G.player;
    p.human.setFirstPerson(m === 'fp');
    const lbl = document.getElementById('camLbl'); if (lbl) lbl.textContent = m === 'fp' ? 'اول‌شخص' : 'سوم‌شخص';
    this.fpYaw = p.yaw; this.fpPitch = 0; this.lookYaw = 0; this.lookPitch = 0;
    G.toast(m === 'fp' ? '👁 دید اول‌شخص' : '🎥 دید سوم‌شخص', 1100);
  }
  update(dt) {
    const p = G.player; const inp = G.input; const cam = this.cam;
    if (inp.camToggle) this.setMode(G.cameraMode === 'fp' ? 'tp' : 'fp');
    if (inp.zoom) this.zoom = clamp(this.zoom + inp.zoom * 0.1, 0.55, 2.2);
    const dx = inp.look.dx, dy = inp.look.dy; const looking = Math.abs(dx) + Math.abs(dy) > 0;
    if (looking) this.idleT = 0; else this.idleT += dt;
    const v = p.vehicle; const ride = p.mode === 'ride' && p.ride;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2);

    if (ride && ride.camera) { ride.camera(cam, dt, dx, dy, this); this.finish(); return; }
    if (v) {
      if (G.cameraMode === 'fp') {
        // eye position from the driver's head bone; free look relative to the vehicle
        this.lookYaw = clamp(this.lookYaw - dx, -2.4, 2.4); this.lookPitch = clamp(this.lookPitch + dy, -0.6, 1.3);
        if (!looking && this.idleT > 2.5) { this.lookYaw = damp(this.lookYaw, v.steerAngle * 0.6, 2, dt); this.lookPitch = damp(this.lookPitch, 0.05, 2, dt); }
        p.human.headWorld(_v);
        v.group.getWorldQuaternion(_q);
        const fwd = _t.set(0, 0, 1).applyQuaternion(_q);
        cam.position.copy(_v).addScaledVector(fwd, 0.07); cam.position.y += 0.06;
        _e.set(-this.lookPitch, Math.PI + this.lookYaw, 0, 'YXZ'); const lq = new THREE.Quaternion().setFromEuler(_e);
        cam.quaternion.copy(_q).multiply(lq);
        this.yaw = v.yaw + this.lookYaw; G.camYaw = this.yaw;
        if (this.shake) cam.position.addScaledVector(_v.set(Math.random() - 0.5, Math.random() - 0.5, 0), this.shake * 0.05);
        // head follows look (body stays seated)
        p.human.lookY = clamp(this.lookYaw, -1.2, 1.2) * 0.8; p.human.lookP = clamp(this.lookPitch, -0.6, 0.8) * 0.75;
        this.finish(); return;
      }
      // chase camera
      this.lookYaw = this.lookYaw - dx; this.lookPitch = clamp(this.lookPitch + dy, -0.35, 1.1);
      if (!looking && this.idleT > 1.6) { this.lookYaw = damp(this.lookYaw, 0, 2.2, dt); this.lookPitch = damp(this.lookPitch, 0.0, 1.5, dt); }
      const back = Math.abs(v.speed) > 1 && v.speed < 0 && v.gear === -1 ? Math.PI : 0;
      this.vehYaw = dampAngle(this.vehYaw, v.yaw + (v.speed < -2 ? 0 : 0), v.isBike ? 6 : 4.5, dt);
      const yaw = this.vehYaw + this.lookYaw + back * 0;
      const D = (v.isBike ? 4.2 : v.camDist || 6.4) * this.zoom * (1 + Math.min(0.25, Math.abs(v.speed) / 120));
      const tgt = _t.copy(v.pos); tgt.y += v.camH || 1.5;
      const pitch = 0.17 + this.lookPitch;
      const want = _v.set(tgt.x - Math.sin(yaw) * Math.cos(pitch) * D, tgt.y + Math.sin(pitch) * D + 0.4, tgt.z - Math.cos(yaw) * Math.cos(pitch) * D);
      this.collide(tgt, want);
      this.pos.lerp(want, 1 - Math.exp(-dt * 14)); if (this.pos.distanceTo(want) > 30) this.pos.copy(want);
      cam.position.copy(this.pos);
      if (this.shake) cam.position.add(_v.set((Math.random() - 0.5) * this.shake * 0.3, (Math.random() - 0.5) * this.shake * 0.3, 0));
      cam.lookAt(tgt.x, tgt.y + 0.3, tgt.z);
      this.yaw = yaw; G.camYaw = yaw;
      const fovK = Math.min(1, Math.abs(v.speed) / 45); cam.fov = G.settings.fov + fovK * 10 + (v.nitroOn ? 6 : 0); cam.updateProjectionMatrix();
      this.finish(); return;
    }
    if (cam.fov !== G.settings.fov) { cam.fov = damp(cam.fov, G.settings.fov, 6, dt); cam.updateProjectionMatrix(); }
    if (G.cameraMode === 'fp' && p.mode !== 'sand') {
      this.fpYaw -= dx; this.fpPitch = clamp(this.fpPitch + dy, -1.35, 1.25);
      if (p.mode === 'seat') { /* free look */ }
      p.human.headWorld(_v);
      const fy = this.fpYaw;
      cam.position.set(_v.x + Math.sin(fy) * 0.09, _v.y + 0.08, _v.z + Math.cos(fy) * 0.09);
      if (p.swimming) cam.position.y = Math.max(cam.position.y, (G.water.surfaceAt(cam.position.x, cam.position.z)?.y ?? -99) + 0.12);
      _e.set(-this.fpPitch, fy + Math.PI, 0, 'YXZ'); cam.quaternion.setFromEuler(_e);
      this.yaw = fy; G.camYaw = fy;
      p.human.lookP = clamp(this.fpPitch, -0.6, 0.7) * 0.6;
      this.finish(); return;
    }
    // third person orbit
    this.yaw -= dx; this.pitch = clamp(this.pitch + dy, -0.6, 1.25);
    const moving = Math.hypot(p.vel.x, p.vel.z) > 0.5;
    if (!looking && moving && this.idleT > 1.2 && p.mode === 'walk' && !G.input.tank) this.yaw = dampAngle(this.yaw, p.yaw, 0.8, dt);
    if (G.input.tank && p.mode === 'walk') this.yaw = dampAngle(this.yaw, p.yaw, 3.5, dt);
    const tgt = _t.copy(p.pos); tgt.y += p.swimming ? 0.35 : p.mode === 'seat' ? 1.0 : 1.55;
    if (p.mode === 'sand') { tgt.y = p.pos.y + 1.0; }
    this.target.lerp(tgt, 1 - Math.exp(-dt * 18)); if (this.target.distanceTo(tgt) > 6) this.target.copy(tgt);
    const D = this.dist * this.zoom;
    const want = _v.set(this.target.x - Math.sin(this.yaw) * Math.cos(this.pitch) * D, this.target.y + Math.sin(this.pitch) * D, this.target.z - Math.cos(this.yaw) * Math.cos(this.pitch) * D);
    // shoulder offset
    const so = 0.35; want.x += -Math.cos(this.yaw) * so; want.z += Math.sin(this.yaw) * so;
    this.collide(this.target, want);
    cam.position.copy(want);
    cam.lookAt(this.target.x - Math.cos(this.yaw) * so, this.target.y, this.target.z + Math.sin(this.yaw) * so);
    G.camYaw = this.yaw;
    this.finish();
  }
  collide(from, to) {
    const steps = 14; let ok = 1;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps; const x = from.x + (to.x - from.x) * t, y = from.y + (to.y - from.y) * t, z = from.z + (to.z - from.z) * t;
      if (pointBlocked(x, y, z)) { ok = Math.max(0.08, (i - 1.4) / steps); break; }
    }
    this.curDist = damp(this.curDist, ok, ok < this.curDist ? 40 : 4, G.dt || 0.016);
    const k = Math.min(ok, this.curDist);
    to.set(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k, from.z + (to.z - from.z) * k);
    const g = heightAt(to.x, to.z) + 0.25; if (to.y < g) to.y = g;
  }
  finish() {
    const c = this.cam.position; const ws = G.water.surfaceAt(c.x, c.z);
    G.camUnder = !!ws && c.y < ws.y - 0.02;
  }
}
