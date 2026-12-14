// «آتش‌بازی و جشن شب» — fireworks bought at the market and launched at night from the beach or the ship
// (rockets, coloured bursts: peony, ring, heart, willow, crackle; bangs; cheering near ports), and the weekly
// «جشن بندر» night festival at the main port: lantern garlands on the quay and pier plus a fireworks show.
import * as THREE from 'three';
import { clamp, lerp } from '../../core/util.js';
import { puff, colorGeo, mtx, fa } from './util.js';

const PLAZA = { x: -35, z: 262 };
const BARGES = [[-96, 134], [-40, 117], [18, 128]];
const PALETTES = [[0xff4d6d, 0xffb3c1], [0x4cc9f0, 0xbde0fe], [0xffd60a, 0xfff3b0], [0x80ed99, 0xd8f3dc], [0xb388eb, 0xe0c3fc], [0xff8c42, 0xffd29d], [0xff5ec4, 0x9bf6ff]];
const PATTERNS = ['peony', 'peony', 'ring', 'heart', 'willow', 'crackle', 'peony', 'ring'];
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3();
const SPARK = { additive: true, tile: 0, color: 0xffffff, size: 1, life: 1.6, gravity: 3.5, drag: 1.1, alpha: 1, alphaEnd: 0.12 };
const TRAIL = { additive: true, tile: 3, color: 0xffc46b, size: 0.5, life: 0.45, gravity: -0.5, drag: 2, alpha: 0.9 };
const FLASH = { additive: true, tile: 0, color: 0xffffff, size: 18, life: 0.35, grow: 1.4, alpha: 0.85 };
const GRAV = 14;
const SMOKE = { tile: 1, color: 0x9aa3b5, size: 3, life: 2.5, grow: 2.4, alpha: 0.25, drag: 1, gravity: -0.3 };
export const FESTIVAL_EVERY = 7, FESTIVAL_DAY = 3; // day 3, 10, 17...

export class Fireworks {
  constructor(fun) {
    this.fun = fun; this.g = fun.game; this.rockets = []; this.queue = []; this.showT = 0; this.finaleT = 30; this.cheerT = 0; this.attendT = 0; this.decorOn = false; this.announced = 0; this.morning = 0;
  }
  init() {
    const g = this.g;
    const rgeo = colorGeo([{ geo: new THREE.CylinderGeometry(0.09, 0.11, 0.7, 6), color: 0xd94a3a }, { geo: new THREE.ConeGeometry(0.12, 0.25, 6), color: 0xffd23f, m: mtx(0, 0.47, 0) }]);
    const rmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: 0x331100 });
    for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(rgeo, rmat); m.visible = false; g.scene.add(m); this.rockets.push({ m, on: false, pos: m.position, vel: new THREE.Vector3(), t: 0, fuse: 1.7, pat: 'peony', pal: 0, show: false, trail: 0 }); }
    this.buildFestival();
  }
  reset() { for (const r of this.rockets) { r.on = false; r.m.visible = false; } this.queue.length = 0; }

  // ---------- player fireworks ----------
  canLaunch() {
    const g = this.g; if ((g.state.inv.fireworks || 0) <= 0 || g.inInterior || g.sky.night < 0.45) return false;
    if (g.mode === 'ship') return !g.locks;
    return g.mode === 'foot' && !this.fun.swimming() && !g.player.busy();
  }
  launchPlayer() {
    const g = this.g; const p = g.player;
    if ((g.state.inv.fireworks || 0) <= 0) { g.toast('🎆 فشفشه نداری! از بازار بندر بخر.', 'info'); g.audio.play('error'); return; }
    if (g.sky.night < 0.45) { g.toast('آتش‌بازی مال شبه! 🌙 صبر کن هوا تاریک بشه.', 'info'); g.audio.play('error'); return; }
    if (!this.canLaunch()) { g.audio.play('error'); return; }
    let x, y, z; const ship = g.mode === 'ship';
    if (ship) { const s = g.ship; _v.set(0, s.model.dm.deck + 0.5, -s.model.length * 0.38); s.deckWorld(_v, _v); x = _v.x; y = _v.y; z = _v.z; }
    else { x = p.pos.x + Math.sin(p.heading) * 2; z = p.pos.z + Math.cos(p.heading) * 2; y = Math.max(p.groundAt(x, z, p.pos.y + 1), g.ocean.heightAt(x, z)); p.doAction('cheer', 2.2); }
    const r = this.launch(x, y, z, PATTERNS[Math.floor(Math.random() * PATTERNS.length)], Math.floor(Math.random() * PALETTES.length), false);
    if (!r) return;
    g.removeItem('fireworks', 1);
    // lob it out ahead of the camera so the burst lands in view (the camera also tilts up a little)
    const yaw = g.cameraCtl.yaw; const D = ship ? 64 : 56, H = ship ? 24 : 20; const f = r.fuse;
    r.vel.set(Math.sin(yaw) * D / f, (H + 0.5 * GRAV * f * f) / f, Math.cos(yaw) * D / f); this.lookT = f + 2.4;
    const S = this.fun.S; S.fwLaunched++; this.fun.ach('firework1'); g.stat?.('fireworks');
    this.fun.tip('firework', 'ووووش... بوم! 🎆 چه قشنگ! هر شب می‌تونی آتش‌بازی کنی. هفته‌ای یه بار هم بندر جشن بزرگ داره!', 5.5);
    g.touch.setCooldown('firework', 0);
  }
  launch(x, y, z, pat, pal, show) {
    const r = this.rockets.find((q) => !q.on); if (!r) return null;
    r.on = true; r.show = show; r.t = 0; r.fuse = show ? 1.9 + Math.random() * 0.7 : 1.55 + Math.random() * 0.25; r.pat = pat; r.pal = pal;
    r.pos.set(x, y + 0.4, z); r.vel.set((Math.random() - 0.5) * 3, 33, (Math.random() - 0.5) * 3); r.m.visible = true; r.m.rotation.set(0, 0, 0);
    this.sound('funRocket', r.pos, 0.8); return r;
  }
  updateRockets(dt) {
    const g = this.g;
    for (const r of this.rockets) {
      if (!r.on) continue; r.t += dt;
      r.vel.y -= GRAV * dt; r.pos.addScaledVector(r.vel, dt);
      const hv = Math.hypot(r.vel.x, r.vel.z); r.m.rotation.set(Math.atan2(hv, Math.max(0.1, r.vel.y)), Math.atan2(r.vel.x, r.vel.z), 0, 'YXZ');
      r.trail -= dt; if (r.trail <= 0) { r.trail = 0.025; puff(g.particles, TRAIL, r.pos.x, r.pos.y - 0.3, r.pos.z, (Math.random() - 0.5) * 1.5, -3, (Math.random() - 0.5) * 1.5); }
      if (r.t >= r.fuse) { r.on = false; r.m.visible = false; this.burst(r.pos.x, r.pos.y, r.pos.z, r.pat, r.pal, r.show); }
    }
    for (let i = this.queue.length - 1; i >= 0; i--) { const q = this.queue[i]; q.t -= dt; if (q.t <= 0) { this.queue.splice(i, 1); this.g.audio.play(q.name, { vol: q.vol, pan: q.pan }); } }
  }
  // bang: delayed by distance (sound is slower than light) and kept loud far away (it's a big boom)
  sound(name, pos, k = 1) {
    const g = this.g; const c = g.camera.position; const d = Math.hypot(pos.x - c.x, pos.y - c.y, pos.z - c.z);
    _a.setFromMatrixColumn(g.camera.matrixWorld, 0); const pan = d > 1 ? clamp(((pos.x - c.x) * _a.x + (pos.z - c.z) * _a.z) / d, -1, 1) * 0.7 : 0;
    const vol = k * clamp(1.25 - d / 650, 0.12, 1.1); if (d > 1100) return;
    if (this.queue.length < 24) this.queue.push({ t: Math.min(2.5, d / 340), name, vol, pan });
  }
  burst(x, y, z, pat, pal, show) {
    const g = this.g; const P = g.particles; const cols = PALETTES[pal % PALETTES.length];
    const cd = Math.hypot(x - g.camera.position.x, y - g.camera.position.y, z - g.camera.position.z);
    const sz = clamp(cd / 45, 1.3, 5); const k = Math.max(0.35, P.scale); let n = Math.round((show ? 80 : 70) * k);
    FLASH.color = cols[0]; FLASH.size = 16 * sz; puff(P, FLASH, x, y, z, 0, 0, 0);
    SPARK.size = 1.6 * sz; SPARK.life = 1.8; SPARK.gravity = 3.5; SPARK.drag = 1.1; SPARK.colorEnd = undefined; SPARK.tile = 0;
    const sp = 15 + Math.random() * 3;
    if (pat === 'ring' || pat === 'heart') {
      // a flat shape in a plane facing the camera (tilted a bit)
      _n.set(g.camera.position.x - x, 0, g.camera.position.z - z).normalize(); _a.set(-_n.z, 0, _n.x); _b.set(0, 1, 0).addScaledVector(_n, (Math.random() - 0.5) * 0.6).normalize();
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2; let u, w;
        if (pat === 'heart') { u = 16 * Math.pow(Math.sin(t), 3) / 17; w = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17; SPARK.color = i % 3 ? 0xff4d8d : 0xffb3d1; }
        else { u = Math.cos(t); w = Math.sin(t); SPARK.color = cols[i % 2]; }
        const vx = (_a.x * u + _b.x * w) * sp, vy = (_a.y * u + _b.y * w) * sp, vz = (_a.z * u + _b.z * w) * sp;
        SPARK.gravity = 1.5; puff(P, SPARK, x, y, z, vx, vy, vz);
      }
    } else if (pat === 'willow') {
      SPARK.life = 3; SPARK.gravity = 5.5; SPARK.drag = 0.7; SPARK.color = 0xffe08a; SPARK.colorEnd = 0xff7b00; n = Math.round(n * 0.9);
      for (let i = 0; i < n; i++) { rndDir(_v); puff(P, SPARK, x, y, z, _v.x * 11, _v.y * 11 + 2, _v.z * 11); }
    } else {
      for (let i = 0; i < n; i++) { rndDir(_v); SPARK.color = cols[i & 1]; puff(P, SPARK, x, y, z, _v.x * sp, _v.y * sp, _v.z * sp); }
      if (pat === 'crackle') { SPARK.tile = 11; SPARK.color = 0xffffff; SPARK.life = 2.2; SPARK.size = 1.0 * sz; for (let i = 0; i < n * 0.5; i++) { rndDir(_v); const s2 = 6 + Math.random() * 6; puff(P, SPARK, x, y, z, _v.x * s2, _v.y * s2, _v.z * s2); } }
    }
    // sparkly core + a little smoke
    SPARK.tile = 11; SPARK.color = 0xffffff; SPARK.life = 1.1; SPARK.size = 1.1 * sz; SPARK.gravity = 2; SPARK.colorEnd = undefined;
    for (let i = 0; i < 14 * k; i++) { rndDir(_v); puff(P, SPARK, x, y, z, _v.x * 7, _v.y * 7, _v.z * 7); }
    for (let i = 0; i < 3; i++) puff(P, SMOKE, x + (Math.random() - 0.5) * 4, y, z + (Math.random() - 0.5) * 4, 0, 0, 0);
    this.sound(pat === 'crackle' ? 'funCrackle' : 'funBang', _v.set(x, y, z), show ? 1 : 0.9);
    // people at a port cheer
    if (!show && g.location?.().port) { this.cheerT = 0; this.queue.push({ t: 1.2, name: 'cheer', vol: 0.6, pan: 0 }); }
  }

  // ---------- weekly festival ----------
  isFestivalDay(day) { return day > 0 && day % FESTIVAL_EVERY === FESTIVAL_DAY % FESTIVAL_EVERY; }
  festivalNight() { const g = this.g; const d = g.state.world.day || 1; const h = g.sky.hour; return (this.isFestivalDay(d) && h >= 19.3) || (this.isFestivalDay(d - 1) && h < 1); }
  decorTime() { const g = this.g; const d = g.state.world.day || 1; const h = g.sky.hour; return (this.isFestivalDay(d) && h >= 16) || (this.isFestivalDay(d - 1) && h < 2); }
  buildFestival() {
    const g = this.g; const T = g.terrain; const grp = new THREE.Group(); grp.visible = false; g.scene.add(grp); this.decor = grp;
    // garlands: along the quay between the lamp posts, and along both rails of the main pier
    const spans = []; const quayX = [-128, -108, -88, -68, -48, -28, -8, 12, 32];
    for (let i = 0; i < quayX.length - 1; i++) spans.push([quayX[i], 5.3, 239.5, quayX[i + 1], 5.3, 239.5]);
    for (const sx of [-41.85, -38.15]) for (let zz = 229; zz > 190; zz -= 11) spans.push([sx, 4.5, zz, sx, 4.5, zz - 11]);
    const poles = []; for (const sx of [-41.85, -38.15]) for (let zz = 229; zz >= 185; zz -= 11) poles.push([sx, zz]);
    const linePts = []; const lanterns = [];
    for (const [x1, y1, z1, x2, y2, z2] of spans) {
      const L = Math.hypot(x2 - x1, z2 - z1); const sag = L * 0.045; const N = 10;
      for (let i = 0; i < N; i++) { const t0 = i / N, t1 = (i + 1) / N; linePts.push(lerp(x1, x2, t0), lerp(y1, y2, t0) - sag * 4 * t0 * (1 - t0), lerp(z1, z2, t0), lerp(x1, x2, t1), lerp(y1, y2, t1) - sag * 4 * t1 * (1 - t1), lerp(z1, z2, t1)); }
      const nl = Math.max(3, Math.round(L / 3.2)); for (let i = 1; i < nl; i++) { const t = i / nl; lanterns.push([lerp(x1, x2, t), lerp(y1, y2, t) - sag * 4 * t * (1 - t) - 0.35, lerp(z1, z2, t)]); }
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
    grp.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x2a1c10 })));
    const lgeo = colorGeo([{ geo: new THREE.SphereGeometry(0.32, 10, 7), color: 0xffffff, m: mtx(0, 0, 0, 0, 0, 0, 1, 1.25, 1) }, { geo: new THREE.CylinderGeometry(0.14, 0.18, 0.1, 8), color: 0x5a3a20, m: mtx(0, 0.42, 0) }, { geo: new THREE.CylinderGeometry(0.16, 0.13, 0.08, 8), color: 0x5a3a20, m: mtx(0, -0.42, 0) }]);
    const lmat = new THREE.MeshBasicMaterial({ vertexColors: true }); const lm = new THREE.InstancedMesh(lgeo, lmat, lanterns.length);
    const LC = [0xff5d5d, 0xffb347, 0xffe25c, 0x7ee081, 0x5ec8ff, 0xd28cff, 0xff8fc8]; const c = new THREE.Color();
    lanterns.forEach(([x, y, z], i) => { lm.setMatrixAt(i, mtx(x, y, z, 0, i * 0.7, 0)); lm.setColorAt(i, c.set(LC[i % LC.length])); });
    lm.instanceMatrix.needsUpdate = true; lm.frustumCulled = false; grp.add(lm); this.lanternMesh = lm;
    const pgeo = new THREE.CylinderGeometry(0.07, 0.09, 2.6, 6); const pm = new THREE.InstancedMesh(pgeo, new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.9 }), poles.length);
    poles.forEach(([x, z], i) => pm.setMatrixAt(i, mtx(x, 2.0 + 1.25, z))); pm.instanceMatrix.needsUpdate = true; grp.add(pm);
    // three little launch rafts out in the harbour
    const rafts = []; for (const [x, z] of BARGES) { rafts.push({ geo: new THREE.BoxGeometry(4.2, 0.5, 4.2), color: 0x7a4a28, m: mtx(x, 0.05, z) }); for (let i = 0; i < 4; i++) rafts.push({ geo: new THREE.CylinderGeometry(0.22, 0.22, 1.1, 6), color: [0xd94a3a, 0x3a7bd9, 0xffd23f, 0x3ab54a][i], m: mtx(x - 0.9 + (i % 2) * 1.8, 0.8, z - 0.9 + (i >> 1) * 1.8, (i % 2 ? 0.2 : -0.2), 0, 0) }); }
    this.rafts = new THREE.Mesh(colorGeo(rafts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })); grp.add(this.rafts);
    void T;
  }
  updateFestival(dt) {
    const g = this.g; const day = g.state.world.day || 1; const h = g.sky.hour; const S = this.fun.S;
    const decor = this.decorTime() && !g.inInterior; if (decor !== this.decorOn) { this.decorOn = decor; this.decor.visible = decor; }
    if (decor) this.rafts.position.y = g.ocean.heightAt(BARGES[1][0], BARGES[1][1]) - 0.1;
    // announcements: in the morning and at dusk on festival day
    if (this.isFestivalDay(day) && g.mode !== 'cutscene' && !g.inInterior) {
      if (h >= 7 && h < 16 && this.morning !== day) { this.morning = day; g.toast('🏮 امروز روز جشن بندره! شب بیا بندر مرجان 🎆', 'gold'); }
      if (h >= 17.5 && h < 22 && this.announced !== day) { this.announced = day; g.ui.hud?.banner?.('🏮 جشن بندر!', 'امشب آتش‌بازی بزرگ در بندر مرجان 🎆'); this.fun.tip('festival', 'امشب جشن بندره! 🏮 بریم بندر مرجان آتش‌بازی تماشا کنیم! (روی نقشه فانوس 🏮 رو ببین)', 6); }
    }
    if (!this.festivalNight() || g.inInterior) return;
    const f = g.focusPoint(); const d = Math.hypot(f.x - PLAZA.x, f.z - PLAZA.z); if (d > 900) return;
    // the show
    this.showT -= dt; this.finaleT -= dt;
    if (this.showT <= 0) {
      this.showT = 0.9 + Math.random() * 1.6; const n = Math.random() < 0.3 ? 2 : 1;
      for (let i = 0; i < n; i++) { const b = BARGES[Math.floor(Math.random() * BARGES.length)]; this.launch(b[0] + (Math.random() - 0.5) * 3, g.ocean.heightAt(b[0], b[1]), b[1] + (Math.random() - 0.5) * 3, PATTERNS[Math.floor(Math.random() * PATTERNS.length)], Math.floor(Math.random() * PALETTES.length), true); }
    }
    if (this.finaleT <= 0) { this.finaleT = 28 + Math.random() * 10; BARGES.forEach((b, i) => { this.launch(b[0], 0, b[1], i === 1 ? 'heart' : 'peony', i * 2, true); this.launch(b[0] + 1, 0, b[1] + 1, 'willow', 2, true); }); }
    if (d < 260) { this.cheerT -= dt; if (this.cheerT <= 0) { this.cheerT = 5 + Math.random() * 5; g.audio.play('cheer', { vol: 0.45 }); } }
    // being there counts as attending
    if (d < 220 && S.festivalDay !== day && !(h < 1 && S.festivalDay === day - 1)) {
      this.attendT += dt;
      if (this.attendT > 6) {
        this.attendT = 0; S.festivalDay = h < 1 ? day - 1 : day; this.fun.ach('festival');
        if (g.addItem('fireworks', 2, false)) g.toast(`🏮 به جشن خوش اومدی! شهردار بهت ${fa(2)} فشفشه هدیه داد 🎆`, 'gold'); else g.toast('🏮 به جشن بندر خوش اومدی! 🎆', 'gold');
        g.audio.play('cheer');
      }
    }
  }
  // camera pitch bias wanted (negative = look up): after the player's own launch, or standing still at the show
  lookUp(dt) {
    const g = this.g; this.lookT = Math.max(0, (this.lookT || 0) - dt);
    if (this.lookT > 0) return -0.42;
    if (!this.festivalNight() || g.inInterior) { this.stillT = 0; return 0; }
    const f = g.focusPoint(); if (Math.hypot(f.x - PLAZA.x, f.z - PLAZA.z) > 320) { this.stillT = 0; return 0; }
    const moving = g.mode === 'ship' ? Math.abs(g.ship.speed) > 1 : g.player.speed > 0.4 || g.player.state !== 'ground';
    this.stillT = moving || g.cameraCtl.idle < 0.5 ? 0 : (this.stillT || 0) + dt;
    return this.stillT > 1.2 ? -0.36 : 0;
  }
  update(dt, blocked) {
    const g = this.g; const I = g.input;
    if (!blocked && I.pressed.has('firework') && (g.mode === 'foot' || g.mode === 'ship')) this.launchPlayer();
    this.updateRockets(dt);
    this.updateFestival(dt);
  }
  markers() {
    const g = this.g; if (!g.state?.world) return [];
    return this.decorTime() || this.isFestivalDay(g.state.world.day || 1) ? [{ x: PLAZA.x, z: PLAZA.z, icon: '🏮', label: 'جشن بندر' }] : [];
  }
}
function rndDir(v) { const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u); return v.set(s * Math.cos(a), u, s * Math.sin(a)); }
