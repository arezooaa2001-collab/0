// مرحلهٔ باس: ربات غول‌پیکر پرنده که پشت سرت روی مسیر می‌آید
import * as THREE from 'three';
import { anchorWorld } from './level.js';
import { clamp, damp, lerp } from './util.js';

const V3 = THREE.Vector3;

export class Boss {
  constructor(game, L) {
    this.game = game;
    this.L = L;
    this.group = new THREE.Group();
    this.build();
    // مسیر چندضلعی از لنگرهای مسیر
    this.pts = [];
    this.platS = new Map();
    let s = 0, prev = null;
    const w = { x: 0, y: 0, z: 0 };
    const sp = L.platforms[L.start.plat];
    this.pts.push({ x: L.start.x, y: L.start.y, z: L.start.z, s: 0 });
    this.platS.set(sp.id, 0);
    prev = this.pts[0];
    for (const e of L.route) {
      if (!e.b) continue;
      anchorWorld(L, e.b, 0, w);
      s += Math.hypot(w.x - prev.x, w.y - prev.y, w.z - prev.z);
      const p = { x: w.x, y: w.y, z: w.z, s };
      this.pts.push(p);
      if (!this.platS.has(e.b.p)) this.platS.set(e.b.p, s);
      prev = p;
    }
    this.total = s;
    this.s = -28;
    this.active = false;
    this.delay = 2.5;
    this.speed = game.player.baseSpeed * (0.74 + L.d * 0.18);
    this.t = 0;
    this.warn = 0;
    game.scene.add(this.group);
    this.group.visible = false;
    this.stepT = 0;
  }
  build() {
    const g = this.group;
    const metal = new THREE.MeshStandardMaterial({ color: '#2b3142', metalness: 0.85, roughness: 0.35 });
    const plate = new THREE.MeshStandardMaterial({ color: '#c9d2e3', metalness: 0.7, roughness: 0.3 });
    const red = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2a3d').multiplyScalar(4) });
    const orange = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff8a2a').multiplyScalar(3) });
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.6, 3), plate);
    body.position.y = 6;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.8, 20, 14), red);
    core.position.set(0, 6.3, 1.55);
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.7, 2.2), metal);
    head.position.y = 9.2;
    this.eyes = [];
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.28, 0.1), red);
      eye.position.set(s * 0.6, 9.3, 1.12);
      g.add(eye);
      this.eyes.push(eye);
      const sh = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 12), metal);
      sh.position.set(s * 2.9, 7.6, 0);
      g.add(sh);
      const arm = new THREE.Group();
      arm.position.set(s * 2.9, 7.6, 0);
      const up = new THREE.Mesh(new THREE.BoxGeometry(0.9, 3.4, 0.9), plate);
      up.position.y = -1.8;
      const fist = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), metal);
      fist.position.y = -3.9;
      arm.add(up, fist);
      g.add(arm);
      (this.arms = this.arms || []).push(arm);
      const thr = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.6, 16, 1, true), orange);
      thr.rotation.x = Math.PI;
      thr.position.set(s * 1.2, 3.2, -0.4);
      g.add(thr);
      (this.thrusters = this.thrusters || []).push(thr);
    }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.5, 30, 12, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2a3d').multiplyScalar(2), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.geometry.translate(0, -15, 0);
    beam.position.set(0, 9.3, 1.2);
    this.beam = beam;
    g.add(body, core, head, beam);
    this.light = new THREE.PointLight('#ff3a3a', 12, 22, 1.8);
    this.light.position.set(0, 8, 2.5);
    g.add(this.light);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  at(s, out) {
    const P = this.pts;
    if (s <= 0) { const a = P[0], b = P[1] || P[0]; const d = Math.hypot(b.x - a.x, b.z - a.z) || 1; out.set(a.x + ((b.x - a.x) / d) * s, a.y, a.z + ((b.z - a.z) / d) * s); return out; }
    let i = 1;
    while (i < P.length - 1 && P[i].s < s) i++;
    const a = P[i - 1], b = P[i];
    const k = clamp((s - a.s) / Math.max(0.001, b.s - a.s), 0, 1);
    out.set(lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.z, b.z, k));
    return out;
  }
  playerS() {
    const pl = this.game.player;
    const lg = pl.lastGround && pl.lastGround.p ? pl.lastGround.p.id : this.L.start.plat;
    return this.platS.get(lg) ?? 0;
  }
  start() {
    this.active = true;
    this.group.visible = true;
    this.s = -28;
    this.delay = 2.5;
  }
  pushBack(fromS) {
    this.s = Math.min(this.s, fromS - 24);
    this.delay = 1.5;
  }
  update(dt) {
    if (!this.active) return;
    this.t += dt;
    const g = this.game;
    if (this.delay > 0) this.delay -= dt;
    else this.s += this.speed * dt;
    const pos = this._p || (this._p = new V3());
    const ahead = this._a || (this._a = new V3());
    this.at(this.s, pos);
    this.at(this.s + 3, ahead);
    const bob = Math.sin(this.t * 1.6) * 0.6;
    this.group.position.set(pos.x, pos.y - 2.5 + bob, pos.z);
    this.group.rotation.y = Math.atan2(ahead.x - pos.x, ahead.z - pos.z);
    this.arms.forEach((a, i) => (a.rotation.x = Math.sin(this.t * 3 + i * Math.PI) * 0.7 - 0.3));
    this.thrusters.forEach((th) => th.scale.set(1, 0.8 + Math.random() * 0.5, 1));
    this.beam.rotation.x = 0.9 + Math.sin(this.t * 1.3) * 0.35;
    this.beam.rotation.z = Math.sin(this.t * 0.9) * 0.4;
    this.eyes.forEach((e) => (e.scale.x = 0.8 + Math.sin(this.t * 12) * 0.2));
    if (Math.random() < 0.6) g.particles.trail({ x: pos.x + (Math.random() - 0.5) * 2, y: pos.y - 0.2 + bob, z: pos.z }, [3, 1.4, 0.4], 0.9);
    // تعقیب بازیکن
    const ps = this.playerS();
    const gap = ps - this.s;
    this.warn = clamp(1 - (gap - 6) / 18, 0, 1);
    const dist = pos.distanceTo(g.player.pos);
    if (dist < 22) g.rig.shake(0.015 * (1 - dist / 22));
    this.stepT -= dt;
    if (this.stepT <= 0 && dist < 40) { this.stepT = 0.55; g.audio.bossStep && g.audio.bossStep(); }
    if (g.state === 'play' && !g.respawning && !g.finished && gap < 1.5 && dist < 9) {
      if (this.onCatch) { this.onCatch(); return; }
      g.ui.toast('🤖 ربات گرفتت! از آخرین پرچم دوباره…');
      g.audio.bossRoar && g.audio.bossRoar();
      g.respawnPlayer(true);
      const cpS = this.platS.get(g.checkpoint.plat) ?? 0;
      this.pushBack(cpS);
    }
  }
  dispose() {
    this.game.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }
}
