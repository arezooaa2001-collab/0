// «گردباد و گرداب» — storms at sea get dangerous: waterspouts (twisting grey funnels) wander with the wind and
// lean toward your ship — a hit spins the ship round and knocks some planks loose; slip past three of them for a
// badge. Sometimes a whirlpool opens in the sea: it drags the ship round and round toward its dark heart.
// Unfurl the sails and steer outward to escape (the sea throws you a reward when you do).
import * as THREE from 'three';
import { clamp, damp, wrapAngle } from '../../core/util.js';
import { puff, fa } from './util.js';
import { moreOf } from './more-data.js';

const SPOUT_H = 110, SPOUT_R = 12, WHIRL_R = 62;
const SPRAY = { tile: 6, color: 0xe8f1f6, size: 1.2, life: 1.3, grow: 2.4, alpha: 0.55, drag: 0.6 };
const FOAM = { tile: 12, color: 0xffffff, size: 1.6, life: 1.6, grow: 1.8, alpha: 0.5 };
const _v = new THREE.Vector3();

export class Hazards {
  constructor(fun) {
    this.fun = fun; this.g = fun.game; this.key = 'hazards'; this.btns = [];
    this.spouts = []; this.whirl = null; this.spoutT = 12; this.whirlT = 45; this.sndT = 0; this.frame = 0;
  }
  get D() { return moreOf(this.fun).storm; }
  // meshes are built on first use and reused afterwards
  build() {
    if (this.built) return; this.built = true; const g = this.g;
    // diagonal swirl stripes (alpha) for the funnels, a spiral for the whirlpool
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; const c = cv.getContext('2d');
    c.fillStyle = 'rgba(205,214,222,0.5)'; c.fillRect(0, 0, 64, 128); // the funnel's misty body
    for (let i = -4; i < 10; i++) { const gr = c.createLinearGradient(0, 0, 64, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.save(); c.translate(0, i * 16); c.transform(1, 0.5, 0, 1, 0, 0); c.fillRect(0, 0, 64, 7); c.restore(); }
    const fade = c.createLinearGradient(0, 0, 0, 128); fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.12, 'rgba(0,0,0,0)'); fade.addColorStop(0.85, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
    c.globalCompositeOperation = 'destination-out'; c.fillStyle = fade; c.fillRect(0, 0, 64, 128);
    const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(3, 1); this.spoutTex = tex;
    for (let i = 0; i < 2; i++) {
      const geo = new THREE.CylinderGeometry(SPOUT_R, 3.2, SPOUT_H, 16, 10, true); geo.translate(0, SPOUT_H / 2, 0);
      const base = Float32Array.from(geo.attributes.position.array);
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0x93a1ad, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(geo, mat); m.visible = false; m.frustumCulled = false; m.renderOrder = 4; g.scene.add(m);
      this.spouts.push({ m, base, on: false, x: 0, z: 0, vx: 0, vz: 0, t: 0, life: 0, fade: 0, hitCd: 0, min: 1e9, dodged: false, seed: i * 3.1, warned: false });
    }
    const wc = document.createElement('canvas'); wc.width = wc.height = 256; const w = wc.getContext('2d'); const img = w.createImageData(256, 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const dx = (x - 127.5) / 127.5, dy = (y - 127.5) / 127.5; const r = Math.hypot(dx, dy); const a = Math.atan2(dy, dx);
      const arms = 0.5 + 0.5 * Math.sin(a * 4 + Math.log(r + 0.02) * 7); const foam = Math.pow(arms, 3);
      const edge = r > 1 ? 0 : Math.min(1, (1 - r) * 4); const core = Math.max(0, 1 - r * 3.2);
      const i4 = (y * 256 + x) * 4; const k = 255 * (0.35 + 0.65 * foam) * (1 - core * 0.85);
      img.data[i4] = k * 0.92; img.data[i4 + 1] = k * 0.98; img.data[i4 + 2] = k; img.data[i4 + 3] = 255 * edge * (0.25 + 0.6 * foam + core * 0.7);
    }
    w.putImageData(img, 0, 0); const wt = new THREE.CanvasTexture(wc); wt.center.set(0.5, 0.5); this.whirlTex = wt;
    const rg = new THREE.RingGeometry(0.6, WHIRL_R, 40, 8); rg.rotateX(-Math.PI / 2);
    const wm = new THREE.MeshBasicMaterial({ map: wt, color: 0xd6eef5, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const whirlMesh = new THREE.Mesh(rg, wm); whirlMesh.visible = false; whirlMesh.frustumCulled = false; whirlMesh.renderOrder = 3; g.scene.add(whirlMesh);
    this.whirlMesh = whirlMesh; this.whirlBase = Float32Array.from(rg.attributes.position.array);
  }
  reset() { this.clear(); }
  load() { this.clear(); }
  clear() { for (const s of this.spouts) { s.on = false; s.m.visible = false; } this.whirl = null; if (this.whirlMesh) this.whirlMesh.visible = false; this.spoutT = 12; this.whirlT = 45; this.fun.setPill('whirl', null); }
  wants() { return false; }
  markers() {
    const out = []; for (const s of this.spouts) if (s.on && s.fade > 0.2) out.push({ x: s.x, z: s.z, icon: '🌪️', label: 'گردباد دریایی' });
    if (this.whirl) out.push({ x: this.whirl.x, z: this.whirl.z, icon: '🌀', label: 'گرداب' }); return out;
  }
  sailing() { const g = this.g; return (g.mode === 'ship' || g.mode === 'spy' || g.mode === 'board') && !g.inInterior; } // (not while singing: nobody steers)
  openSea(x, z, r = 90) { const g = this.g; const n = g.terrain.nearestIsland(x, z); const sw = g.world.stormWall; if (sw?.active && Math.hypot(x - sw.x, z - sw.z) < sw.r + 200) return false; return n.dist > r && g.ocean.heightAt(x, z) - g.terrain.heightAt(x, z) > 12; }

  spawnSpout(x, z) {
    this.build(); const s = this.spouts.find((q) => !q.on); if (!s) return null;
    Object.assign(s, { on: true, x, z, vx: 0, vz: 0, t: 0, life: 70 + Math.random() * 25, fade: 0, hitCd: 0, min: 1e9, dodged: false, warned: false }); s.m.visible = true; s.m.material.opacity = 0;
    return s;
  }
  spawnWhirl(x, z) {
    this.build(); if (this.whirl) return null; this.whirl = { x, z, t: 0, life: 85 + Math.random() * 30, fade: 0, min: 1e9, caught: false, hurtT: 0 };
    this.whirlMesh.visible = true; this.whirlMesh.material.opacity = 0; return this.whirl;
  }
  // a spot ahead of the ship, in open water
  ahead(minD, maxD, cone) {
    const s = this.g.ship;
    for (let k = 0; k < 10; k++) { const a = s.heading + (Math.random() - 0.5) * 2 * cone; const d = minD + Math.random() * (maxD - minD); const x = s.pos.x + Math.sin(a) * d, z = s.pos.z + Math.cos(a) * d; if (this.openSea(x, z, 70)) return { x, z }; }
    return null;
  }

  update(dt) {
    const g = this.g; const storm = g.weather.storm; const sail = this.sailing(); this.frame++;
    const calm = storm < 0.3 || g.inInterior;
    // spawning while sailing through a storm in open water
    if (sail && storm > 0.45 && !g.sys.combat?.inBattle?.() && this.openSea(g.ship.pos.x, g.ship.pos.z, 110)) {
      this.spoutT -= dt; this.whirlT -= dt;
      if (this.spoutT <= 0) { this.spoutT = 22 + Math.random() * 25; const p = this.ahead(170, 290, 1.1); if (p) this.spawnSpout(p.x, p.z); }
      if (this.whirlT <= 0) { this.whirlT = 80 + Math.random() * 70; const p = this.ahead(170, 230, 0.6); if (p) this.spawnWhirl(p.x, p.z); }
    }
    if (!this.built) return;
    this.spoutTex.offset.y = (this.spoutTex.offset.y - dt * 0.9) % 1; this.spoutTex.offset.x = (this.spoutTex.offset.x + dt * 0.25) % 1;
    for (const s of this.spouts) if (s.on) this.updateSpout(dt, s, calm, sail);
    if (this.whirl) this.updateWhirl(dt, calm, sail);
  }
  updateSpout(dt, s, calm, sail) {
    const g = this.g; const ship = g.ship; s.t += dt; s.hitCd = Math.max(0, s.hitCd - dt);
    const ending = calm || s.t > s.life; s.fade = clamp(s.fade + (ending ? -dt / 4 : dt / 3), 0, 1);
    if (ending && s.fade <= 0) { s.on = false; s.m.visible = false; return; }
    // drift with the wind, wander, and lean toward the ship
    const w = g.weather.wind; const dx = ship.pos.x - s.x, dz = ship.pos.z - s.z; const d = Math.hypot(dx, dz) || 1;
    const chase = sail && d < 260 ? 2.2 : 0;
    const tx = w.x * 4 + Math.sin(s.t * 0.3 + s.seed) * 3 + (dx / d) * chase, tz = w.z * 4 + Math.cos(s.t * 0.27 + s.seed) * 3 + (dz / d) * chase;
    s.vx = damp(s.vx, tx, 0.5, dt); s.vz = damp(s.vz, tz, 0.5, dt); s.x += s.vx * dt; s.z += s.vz * dt;
    if (g.terrain.heightAt(s.x, s.z) > -2) { s.life = Math.min(s.life, s.t); } // a waterspout falls apart over land
    const m = s.m; m.position.set(s.x, g.ocean.heightAt(s.x, s.z) - 1, s.z); m.material.opacity = s.fade * (0.78 + g.weather.storm * 0.17);
    // twist & lean the funnel (CPU, 187 vertices)
    const near = Math.abs(g.camera.position.x - s.x) + Math.abs(g.camera.position.z - s.z) < 2400;
    if (near && (this.frame & 1) === 0) {
      const pos = m.geometry.attributes.position; const a = pos.array, b = s.base; const lx = s.vx * 2.2, lz = s.vz * 2.2;
      for (let i = 0; i < a.length; i += 3) { const h = b[i + 1] / SPOUT_H; const tw = s.t * 1.4 + h * 5 + s.seed; a[i] = b[i] + lx * h * h + Math.sin(tw) * 3.2 * h; a[i + 1] = b[i + 1]; a[i + 2] = b[i + 2] + lz * h * h + Math.cos(tw * 0.9) * 2.6 * h; }
      pos.needsUpdate = true; m.rotation.y = s.t * 1.8;
    }
    // spray ring at the foot
    if (near && Math.random() < dt * 14 * g.particles.scale * s.fade) { const a = Math.random() * 6.28; const r = 3 + Math.random() * 4; const y = g.ocean.heightAt(s.x, s.z); puff(g.particles, SPRAY, s.x + Math.cos(a) * r, y + 0.5, s.z + Math.sin(a) * r, -Math.sin(a) * 7 + Math.cos(a) * 2, 3 + Math.random() * 4, Math.cos(a) * 7 + Math.sin(a) * 2); }
    if (!sail) return;
    // roar, warning, hit and dodge
    if (d < 200) { this.sndT -= dt; if (this.sndT <= 0) { this.sndT = 1.3; g.audio.play('funSpout', { pos: _v.set(s.x, 4, s.z), vol: s.fade }); } }
    if (!s.warned && d < 240 && s.fade > 0.5) { s.warned = true; if (!this.fun.tip('spout', 'مراقب باش! 🌪️ گردباد دریایی! ازش دور شو، کشتی رو می‌چرخونه و خرابش می‌کنه!', 6)) g.toast('🌪️ گردباد دریایی نزدیکه!', 'red'); }
    s.min = Math.min(s.min, d);
    const hitR = SPOUT_R * 0.75 + ship.model.beam * 0.5 + 1;
    if (d < hitR && s.fade > 0.5 && s.hitCd <= 0) {
      s.hitCd = 6; s.dodged = true; // a hit spoils the dodge
      const sideSign = (dx * Math.cos(ship.heading) - dz * Math.sin(ship.heading)) > 0 ? 1 : -1;
      ship.yawRate += 1.6 * sideSign; ship.speed *= 0.45; this.hurt(Math.round(ship.maxHp * 0.06));
      g.cameraCtl.shake(0.7); g.vibrate(60); g.audio.play('funSpout', { vol: 1.4 }); g.audio.play('bigSplash', { vol: 0.8 }); g.particles.bigSplash?.(_v.set(ship.pos.x, 1, ship.pos.z), 2);
      g.toast('🌪️ گردباد کشتی رو چرخوند!', 'red');
    } else if (!s.dodged && s.min < 45 && d > 75) {
      s.dodged = true; const D = this.D; D.dodged++; g.toast(`🌪️ از کنار گردباد رد شدی! (${fa(D.dodged)})`, 'green'); g.audio.play('cheer', { vol: 0.5 });
      if (D.dodged >= 3) this.fun.ach('spoutDodge');
    }
  }
  hurt(n) { const ship = this.g.ship; const floor = ship.maxHp * 0.25; if (ship.hp > floor) ship.hp = Math.max(floor, ship.hp - n); this.g.ui.hud?.flash?.('#7fb3ff'); }
  updateWhirl(dt, calm, sail) {
    const g = this.g; const W = this.whirl; const ship = g.ship; W.t += dt;
    const ending = calm || W.t > W.life; W.fade = clamp(W.fade + (ending ? -dt / 5 : dt / 4), 0, 1);
    if (ending && W.fade <= 0) { this.whirl = null; this.whirlMesh.visible = false; this.fun.setPill('whirl', null); return; }
    const m = this.whirlMesh; m.position.set(W.x, 0, W.z); m.material.opacity = W.fade * 0.85; this.whirlTex.rotation -= dt * 1.3;
    const camD = Math.abs(g.camera.position.x - W.x) + Math.abs(g.camera.position.z - W.z);
    if (camD < 2000 && (this.frame & 1) === 0) { // glue the disc to the waves
      const pos = m.geometry.attributes.position; const a = pos.array, b = this.whirlBase;
      for (let i = 0; i < a.length; i += 3) { const r = Math.hypot(b[i], b[i + 2]) / WHIRL_R; a[i + 1] = g.ocean.heightAt(W.x + b[i], W.z + b[i + 2]) + 0.35 - (1 - r) * 0.25; }
      pos.needsUpdate = true;
    }
    if (camD < 500 && Math.random() < dt * 10 * g.particles.scale * W.fade) { const a = Math.random() * 6.28, r = WHIRL_R * (0.2 + Math.random() * 0.7); const x = W.x + Math.cos(a) * r, z = W.z + Math.sin(a) * r; puff(g.particles, FOAM, x, g.ocean.heightAt(x, z) + 0.4, z, -Math.sin(a) * 6, 0.2, Math.cos(a) * 6); }
    if (!sail) { this.fun.setPill('whirl', null); return; }
    // drag the ship round (counter-clockwise) and in; open sails fight it
    const dx = ship.pos.x - W.x, dz = ship.pos.z - W.z; const d = Math.hypot(dx, dz) || 1;
    if (!W.warned && d < WHIRL_R + 120 && W.fade > 0.4) { W.warned = true; if (!this.fun.tip('whirl', 'یه گرداب بزرگ! 🌀 اگه کشتی رو گرفت، بادبان‌ها رو کامل باز کن و رو به بیرون فرمون بده!', 6)) g.toast('🌀 گرداب جلوی کشتیه!', 'red'); }
    if (d < WHIRL_R && W.fade > 0.3) {
      const k = 1 - d / WHIRL_R; const sail = ship.sailLevel; const nx = dx / d, nz = dz / d;
      const vt = 9.5 * Math.pow(k, 0.6) * W.fade, vin = (0.8 + 3.2 * k) * W.fade * (1 - 0.45 * sail);
      ship.pos.x += (-nz * vt - nx * vin) * dt; ship.pos.z += (nx * vt - nz * vin) * dt;
      ship.heading = wrapAngle(ship.heading + 0.38 * Math.pow(k, 1.5) * (1 - 0.6 * sail) * W.fade * dt);
      if (!W.caught && k > 0.15) { W.caught = true; g.toast('🌀 گرداب کشتی رو گرفت! بادبان‌ها رو باز کن!', 'red'); g.audio.play('funSpout', { vol: 1 }); }
      W.min = Math.min(W.min, d);
      if (d < 16) { W.hurtT -= dt; if (W.hurtT <= 0) { W.hurtT = 1; this.hurt(Math.round(ship.maxHp * 0.025)); g.cameraCtl.shake(0.25); g.vibrate(25); } }
      this.sndT -= dt; if (this.sndT <= 0) { this.sndT = 1.6; g.audio.play('funSpout', { vol: 0.4 + k * 0.6, pitch: 0.7 }); }
      const pct = Math.round(k * 100); if (pct !== this.whirlPct) { this.whirlPct = pct; this.fun.setPill('whirl', `🌀 گرداب! <span class="det-bar"><i style="width:${pct}%"></i></span> ⛵ بادبان‌ها رو باز کن!`, 'fp-whirl'); }
    } else {
      if (this.whirlPct != null) { this.whirlPct = null; this.fun.setPill('whirl', null); }
      // escaped from deep inside: the sea coughs up a reward
      if (W.caught && W.min < WHIRL_R * 0.55 && d > WHIRL_R + 6) {
        W.caught = false; W.min = 1e9; const D = this.D; D.escapes++; this.fun.ach('whirlEscape');
        g.addGold(120); g.addXP?.(50); g.audio.play('achievement'); g.sys.crew?.cheer?.(4);
        g.ui.hud?.banner?.('🌀 از گرداب فرار کردی!', 'یه بشکه‌ی شناور کنار کشتی بود: +۱۲۰ سکه');
      } else if (W.caught && d > WHIRL_R + 6) W.caught = false;
    }
  }
}
