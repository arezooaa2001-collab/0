// Photo mode: freezes the world, free orbit/fly camera (joystick + drag + pinch), hides HUD, captures JPEG
// photos with a thumbnail gallery, detects rare animals in frame for the photographer side quest.
import * as THREE from 'three';
import { clamp, damp } from '../core/util.js';

const _v = new THREE.Vector3(), _f = new THREE.Frustum(), _m = new THREE.Matrix4();

export class Photo {
  constructor(game) { this.name = 'photo'; this.game = game; this.active = false; this.focus = new THREE.Vector3(); this.yaw = 0; this.pitch = 0.3; this.dist = 10; }
  enter() {
    const g = this.game; if (this.active || g.mode === 'title' || g.mode === 'cutscene') return; this.active = true;
    this.prevPaused = g.paused; g.paused = true; g.photoMode = true;
    this.focus.copy(g.cameraCtl.target); this.yaw = g.cameraCtl.yaw; this.pitch = g.cameraCtl.pitch; this.dist = g.camera.position.distanceTo(this.focus);
    g.touch.setHidden(true); g.ui.hud?.setVisible?.(false); g.audio.play('click');
  }
  exit() {
    const g = this.game; if (!this.active) return; this.active = false; g.photoMode = false; g.paused = this.prevPaused || false;
    g.touch.setHidden(false); g.ui.hud?.setVisible?.(true); g.cameraCtl.snapBehind(g.cameraCtl.yaw, g.cameraCtl.pitch);
  }
  // called every frame by Game while active (world frozen)
  updateCamera(dt) {
    const g = this.game; const I = g.input; const look = I.consumeLook();
    this.yaw -= look.dx * 0.005; this.pitch = clamp(this.pitch + look.dy * 0.004, -0.6, 1.45); this.dist = clamp(this.dist * (1 + look.zoom), 1.5, 120);
    const mv = I.move(); const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const sp = (6 + this.dist * 0.6) * dt;
    this.focus.x += (-Math.cos(this.yaw) * mv.x + fx * mv.y) * sp; this.focus.z += (Math.sin(this.yaw) * mv.x + fz * mv.y) * sp;
    if (I.held.has('jump') || I.held.has('space')) this.focus.y += sp; if (I.held.has('run')) this.focus.y -= sp;
    const cp = Math.cos(this.pitch), s = Math.sin(this.pitch);
    _v.set(this.focus.x - fx * cp * this.dist, this.focus.y + s * this.dist, this.focus.z - fz * cp * this.dist);
    if (!g.inInterior) { const gr = g.terrain.heightAt(_v.x, _v.z) + 0.4; if (_v.y < gr) _v.y = gr; }
    g.camera.position.lerp(_v, 1 - Math.exp(-dt * 12)); g.camera.lookAt(this.focus);
    void damp;
  }
  subjectsInView() {
    const g = this.game; const cam = g.camera; cam.updateMatrixWorld(); _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _f.setFromProjectionMatrix(_m);
    const out = new Set();
    for (const s of g.sys.wildlife?.subjects?.() || []) { if (s.pos.distanceTo(cam.position) > (s.range || 70)) continue; if (_f.containsPoint(s.pos)) out.add(s.kind); }
    return [...out];
  }
  async shoot() {
    const g = this.game; g.renderer.render(0);
    const src = g.canvas; let url = null;
    try { url = src.toDataURL('image/jpeg', 0.9); } catch { url = null; }
    // thumbnail for the in-game gallery (small, to fit in saves)
    let thumb = null;
    try { const c = document.createElement('canvas'); c.width = 240; c.height = Math.round(240 * src.height / src.width); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); thumb = c.toDataURL('image/jpeg', 0.7); } catch { thumb = null; }
    const S = g.state; if (thumb) { S.photos.unshift({ t: Date.now(), thumb }); if (S.photos.length > 12) S.photos.length = 12; }
    g.stat('photos'); g.audio.play('photo');
    const subj = this.subjectsInView(); if (subj.length) g.sys.quests?.onEvent?.('photo', subj);
    // try saving the full photo on Android / desktop
    this.lastSaved = false;
    if (url) { try { if (window.AndroidBridge?.savePhoto) this.lastSaved = !!window.AndroidBridge.savePhoto(url); } catch { /* ignore */ } }
    return url;
  }
  update() {}
}
