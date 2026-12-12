import { THREE, G, PI, clamp, damp, faNum } from './core.js';
import { moveBody, GRAVITY } from './physics.js';
import { Audio } from './audio.js';
import { emit, FX } from './particles.js';
import { M, paint } from './materials.js';

// ---------------------------------------------------------------------------------------------
// The RC drone: launched from the player's hands, flown with the stick (up / down with jump and
// shift, or the ▲ ▼ buttons), the camera riding behind it. It picks up coins and golden helmets it
// flies through, lights a beam over golden helmets nearby, and flies itself home when the battery
// runs low or it goes too far.
// ---------------------------------------------------------------------------------------------
const RANGE = 150;
const _v = new THREE.Vector3();
const ach = (id) => G.game && G.game.achieve && G.game.achieve(id);

export class Drone {
  constructor(scene, game) {
    this.game = game; this.on = false; this.back = false;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.r = 0.38; this.h = 0.3; this.grounded = false; this.climbMax = 99;
    this.yaw = 0; this.bat = 1; this.tilt = { x: 0, z: 0 };
    const g = this.g = new THREE.Group(); g.visible = false; scene.add(g);
    const body = paint(0x23262b, 0.35, 0.5), acc = paint(0xff6a00, 0.4, 0.3);
    const add = (geo, m, x, y, z, sx, sy, sz, ry = 0) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.scale.set(sx, sy, sz); me.rotation.y = ry; me.castShadow = true; g.add(me); return me; };
    const box = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(1, 1, 1, 16), sph = new THREE.SphereGeometry(1, 14, 10);
    add(box, body, 0, 0, 0, 0.32, 0.1, 0.42);
    add(box, acc, 0, 0.06, 0.05, 0.22, 0.04, 0.2);
    add(sph, M.black || body, 0, -0.07, 0.17, 0.07, 0.07, 0.07);
    this.rotors = [];
    for (const [x, z] of [[0.36, 0.36], [-0.36, 0.36], [0.36, -0.36], [-0.36, -0.36]]) {
      add(box, body, x / 2, 0, z / 2, 0.05, 0.035, Math.hypot(x, z), Math.atan2(x, z));
      add(cyl, body, x, 0.04, z, 0.05, 0.08, 0.05);
      const r = add(box, paint(0x9aa0a6, 0.3, 0.6), x, 0.09, z, 0.36, 0.008, 0.04); this.rotors.push(r);
      const disc = add(cyl, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, depthWrite: false }), x, 0.09, z, 0.2, 0.002, 0.2);
      disc.castShadow = false;
    }
    // navigation lights: green on the right, red on the left, a white strobe at the back
    this.leds = [[0.18, 0x3dff6a], [-0.18, 0xff2a2a]].map(([x, c]) => add(sph, new THREE.MeshBasicMaterial({ color: c }), x, -0.03, 0.2, 0.025, 0.025, 0.025));
    this.strobe = add(sph, new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, 0.02, -0.22, 0.03, 0.03, 0.03);
    // beams over golden helmets near the drone
    this.beams = [];
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.8, 40, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd060, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      b.visible = false; b.renderOrder = 3; scene.add(b); this.beams.push(b);
    }
    this.hud = document.getElementById('droneHud'); this.hudT = document.getElementById('drT'); this.hudB = document.getElementById('drBar');
  }
  get lv() { return G.save.tools.drone || 0; }
  toggle() { if (this.on) this.recall(); else this.launch(); }
  launch() {
    const p = G.player;
    if (!this.lv) return;
    if (p.drive || p.perch || p.seated || p.seq || p.work || p.carry.n > 0 || !p.grounded) { Audio.play('deny'); G.ui.toast('پهپاد را روی زمین و با دست خالی پرواز بده.', '', null, 2400); return; }
    this.on = true; this.back = false;
    this.pos.set(p.pos.x + Math.sin(p.facing) * 0.8, p.pos.y + 1.2, p.pos.z + Math.cos(p.facing) * 0.8);
    this.vel.set(0, 3, 0); this.yaw = p.facing; this.bat = Math.min(1, this.bat + 0.0001); if (this.bat < 0.25) this.bat = 0.25;
    this.g.visible = true; this.low = false; this.seenT = false;
    p.vel.set(0, 0, 0); p.emote = null; p.glide = false; p.hover = false;
    this.game.cam.yaw = p.facing + PI;
    Audio.play('drone'); G.ui.el.hud.classList.add('dronemode'); this.hud && this.hud.classList.remove('hidden');
    G.ui.droneHud && G.ui.droneHud(true);
    G.save.stats.droneFlights = (G.save.stats.droneFlights || 0) + 1; ach('drone');
    G.game.prog && G.game.prog.bump('drone');
  }
  // fly back to the player and land in their hands
  recall() { if (!this.on) return; this.back = true; Audio.play('beep'); }
  land() {
    this.on = false; this.back = false; this.g.visible = false;
    for (const b of this.beams) b.visible = false;
    G.ui.el.hud.classList.remove('dronemode'); this.hud && this.hud.classList.add('hidden');
    G.ui.droneHud && G.ui.droneHud(false);
    const p = G.player; if (p) this.game.cam.yaw = p.facing + PI;
    Audio.play('pickup');
  }
  reset() { if (this.on) this.land(); }
  update(dt, inp, up, camYaw) {
    // the battery charges while it is in the pocket
    const dur = this.lv > 1 ? 180 : 90;
    if (!this.on) { this.bat = Math.min(1, this.bat + dt / 40); return; }
    const p = G.player;
    if (p.drive || p.seated || p.seq || G.state !== 'play') { this.land(); return; }
    this.bat -= dt / dur;
    if (this.bat < 0.15 && !this.low) { this.low = true; G.ui.toast('باتری پهپاد کم است! دارد برمی‌گردد.', 'warn', 'پهپاد', 2600); this.back = true; }
    const home = _v.set(p.pos.x, p.pos.y + 1.3, p.pos.z), dHome = this.pos.distanceTo(home);
    const sp = this.lv > 1 ? 17 : 12.5;
    let tx = 0, ty = 0, tz = 0;
    if (this.back || this.bat <= 0) {
      const d = Math.max(dHome, 0.01), k = Math.min(sp * 1.2, d * 3);
      tx = ((home.x - this.pos.x) / d) * k; ty = ((home.y + Math.min(8, d * 0.3) - this.pos.y) / d) * k; tz = ((home.z - this.pos.z) / d) * k;
      if (dHome < 1.2) { this.land(); return; }
    } else {
      const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
      tx = (fx * inp.y + rx * inp.x) * sp; tz = (fz * inp.y + rz * inp.x) * sp; ty = up * 7;
      // too far: an invisible leash pulls it back
      const hd = Math.hypot(this.pos.x - p.pos.x, this.pos.z - p.pos.z);
      if (hd > RANGE) { tx += ((p.pos.x - this.pos.x) / hd) * 8; tz += ((p.pos.z - this.pos.z) / hd) * 8; if (!this.farT || G.t - this.farT > 3) { this.farT = G.t; G.ui.toast('پهپاد از برد کنترل خارج می‌شود!', 'warn', null, 1800); } }
      if (this.pos.y > 70 && ty > 0) ty = 0;
    }
    this.vel.x = damp(this.vel.x, tx, 3.2, dt); this.vel.z = damp(this.vel.z, tz, 3.2, dt);
    this.vel.y = damp(this.vel.y, ty, 4, dt) + GRAVITY * (G.grav || 1) * dt;
    moveBody(this, dt, G.colliders);
    if (this.pos.y < -5) this.pos.y = 2;
    // body: faces where it flies, tilts into the motion, rotors spin
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs > 0.5) this.yaw += Math.atan2(Math.sin(Math.atan2(this.vel.x, this.vel.z) - this.yaw), Math.cos(Math.atan2(this.vel.x, this.vel.z) - this.yaw)) * Math.min(1, dt * 4);
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const fwd = this.vel.x * s + this.vel.z * c, side = this.vel.x * c - this.vel.z * s;
    this.tilt.x = damp(this.tilt.x, clamp(fwd * 0.03, -0.4, 0.4), 6, dt); this.tilt.z = damp(this.tilt.z, clamp(-side * 0.03, -0.4, 0.4), 6, dt);
    this.g.position.set(this.pos.x, this.pos.y + 0.15 + Math.sin(G.t * 3) * 0.03, this.pos.z);
    this.g.rotation.set(this.tilt.x, this.yaw, this.tilt.z, 'YXZ');
    for (const r of this.rotors) r.rotation.y += dt * 60;
    this.strobe.visible = (G.t % 1) < 0.08;
    if (this.grounded && hs < 0.5 && Math.random() < 0.3) emit.dust(this.pos.x, this.pos.y, this.pos.z, 1, 0.6);
    if ((this.sndT = (this.sndT || 0) - dt) <= 0) { this.sndT = 0.55; Audio.play('drone', 0.5); }
    // golden helmets within 40 m: a beam of light over each
    const K = G.zone, items = (K && K.gold && K.gold.items) || [];
    const near = items.map((it) => ({ it, d: Math.hypot(it.x - this.pos.x, it.z - this.pos.z) })).filter((q) => q.d < 40).sort((a, b) => a.d - b.d);
    this.beams.forEach((b, i) => { const q = near[i]; b.visible = !!q; if (q) { b.position.set(q.it.x, q.it.y + 20, q.it.z); b.material.opacity = 0.16 + Math.sin(G.t * 4 + i) * 0.06; } });
    if (near.length && !this.seenT) { this.seenT = true; G.ui.toast('پهپاد یک کلاه طلایی پیدا کرد! دنبال ستون نور برو.', 'good', 'پهپاد', 2800); Audio.play('ding'); }
    if (this.pos.y > 40) ach('dronehigh');
    // the HUD
    if ((this.hT = (this.hT || 0) + dt) > 0.15 && this.hud) {
      this.hT = 0;
      this.hudT.textContent = '🛸 باتری ' + faNum(Math.max(0, Math.round(this.bat * 100))) + '٪ · ارتفاع ' + faNum(Math.round(this.pos.y)) + ' م · فاصله ' + faNum(Math.round(dHome)) + ' م' + (this.back ? ' · برگشت...' : '');
      this.hudB.style.width = (clamp(this.bat, 0, 1) * 100).toFixed(0) + '%';
      this.hud.classList.toggle('low', this.bat < 0.2);
    }
  }
}
