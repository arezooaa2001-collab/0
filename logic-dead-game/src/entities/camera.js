// Third / first person camera with wall collision, car chase/cockpit views and shake
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Input } from '../core/input.js';
import { clamp, damp, rand } from '../core/util.js';

export class CameraCtl {
  constructor() { this.yaw = Math.PI; this.pitch = 0.18; this.dist = 5.5; this.mode = 'third'; this.carMode = 'chase'; this.shakeA = 0; this.pos = new THREE.Vector3(); this.snapNext = true; this.dir = new THREE.Vector3(); }
  toggle() {
    if (G.player.car) { this.carMode = this.carMode === 'chase' ? 'cockpit' : 'chase'; G.ui.toast(this.carMode === 'chase' ? 'دوربین پشت ماشین' : 'دوربین داخل کابین 🚘'); }
    else { this.mode = this.mode === 'third' ? 'first' : 'third'; G.ui.toast(this.mode === 'third' ? 'دوربین سوم‌شخص' : 'دوربین اول‌شخص'); G.player.updateVisibility(); }
    G.S.settings.camMode = this.mode; this.snapNext = true;
  }
  shake(a) { this.shakeA = Math.max(this.shakeA, a); }
  snap() { this.snapNext = true; }
  update(dt) {
    const P = G.player, cam = G.camera, look = Input.consumeLook(), w = Input.consumeWheel();
    this.yaw -= look.dx; this.pitch = clamp(this.pitch + look.dy, -1.45, 1.45);
    if (w) this.dist = clamp(this.dist * Math.pow(1.12, w), 1.6, 40);
    if (Input.pressed('camera')) this.toggle();
    const car = P.car; const sc = car ? car.sc : P.scale;
    cam.near = clamp(0.08 * Math.sqrt(sc) * (sc > 100 ? Math.sqrt(sc / 100) : 1), 0.05, 400); cam.fov = G.S.settings.fov || 70;
    let target, desired;
    if (car && this.carMode === 'cockpit') {
      const eye = car.inner.localToWorld(car.seat.clone().add(new THREE.Vector3(0.05, 0.62, 0)));
      cam.position.copy(eye); const yaw = car.yaw + this.camOff(dt); const fwd = new THREE.Vector3(Math.sin(yaw) * Math.cos(this.pitch * 0.5), -Math.sin(this.pitch * 0.5) - 0.05, Math.cos(yaw) * Math.cos(this.pitch * 0.5));
      cam.lookAt(eye.clone().add(fwd)); cam.updateProjectionMatrix(); this.applyShake(dt); return;
    }
    if (car) {
      // chase cam follows car heading unless the player looks around
      if (Math.abs(look.dx) < 1e-4 && Math.abs(car.speed) > 2) this.yaw = this.yaw + Math.atan2(Math.sin(car.yaw - this.yaw), Math.cos(car.yaw - this.yaw)) * Math.min(1, dt * 2.5);
      target = car.pos.clone().setY(car.pos.y + 1.4 * sc);
    } else target = P.eye;
    const fwd = this.dir.set(Math.sin(this.yaw) * Math.cos(this.pitch), -Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    if (this.mode === 'first' && !car) {
      cam.position.copy(target); cam.lookAt(target.clone().add(fwd)); cam.updateProjectionMatrix(); this.applyShake(dt); return;
    }
    let d = (car ? Math.max(6, car.m.L * 1.3) : this.dist) * sc * (P.form === 'pot' && !car ? 0.9 : 1);
    if (G.dim.id === 'space') d *= 1.4;
    if (this.selfie && !car) { const f = P.forward(); const p = target.clone().addScaledVector(f, 2.4 * sc); p.y += 0.25 * sc; cam.position.copy(p); cam.lookAt(target); cam.updateProjectionMatrix(); P.root.visible = true; return; }
    // collision
    const back = fwd.clone().negate(); const hit = G.dim.raycast(target, back, d + 0.3 * sc);
    const dd = Math.min(d, Math.max(0.4 * sc, hit - 0.35 * sc));
    desired = target.clone().addScaledVector(back, dd);
    const gh = G.dim.floorAt ? G.dim.floorAt(desired.x, desired.z) : G.dim.heightAt(desired.x, desired.z); if (desired.y < gh + 0.3 * sc) desired.y = gh + 0.3 * sc;
    if (this.snapNext) { this.pos.copy(desired); this.snapNext = false; }
    else { const k = 1 - Math.exp(-dt * (dd < this.lastD - 0.05 ? 40 : 12)); this.pos.lerp(desired, k); }
    this.lastD = dd;
    cam.position.copy(this.pos); cam.lookAt(target); cam.updateProjectionMatrix();
    // hide player if camera is inside him
    const close = cam.position.distanceTo(target) < 0.7 * sc; if (P.root.visible === close) P.root.visible = !close;
    this.applyShake(dt);
  }
  camOff(dt) { return 0; }
  dip(a, d = 0.3) { this.dipA = a; this.dipD = d; this.dipT = d; }
  applyShake(dt) {
    const c0 = G.camera, P = G.player;
    // landing dip and (first person) head bob
    if (this.dipT > 0) { this.dipT = Math.max(0, this.dipT - dt); c0.position.y -= Math.sin(this.dipT / (this.dipD || 0.3) * Math.PI) * (this.dipA || 0); }
    if (this.mode === 'first' && P && !P.car && P.state === 'ground') { const hs = Math.hypot(P.vel.x, P.vel.z) / Math.max(1, P.scale); this.bobP = (this.bobP || 0) + dt * hs * 1.9; const a = Math.min(1, hs / 5) * 0.045 * Math.max(1, P.scale); c0.position.y += Math.abs(Math.sin(this.bobP)) * a; c0.position.addScaledVector(this.side ||= new THREE.Vector3(), 0); }
    if (this.shakeA > 0.001) { const c = G.camera; c.position.x += rand(-1, 1) * this.shakeA; c.position.y += rand(-1, 1) * this.shakeA; this.shakeA = damp(this.shakeA, 0, 5, dt); } }
}
