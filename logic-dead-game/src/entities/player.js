// The Pot: human / pot / pixel forms, movement, flight, scale, swimming, cars, acrobatics
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Input } from '../core/input.js';
import { Audio } from '../core/audio.js';
import { Events } from '../core/events.js';
import { moveBody } from '../core/physics.js';
import { buildHumanoid, buildPot, animatePot, Animator } from './models.js';
import { clamp, lerp, damp, angDiff, rand, fa, disposeTree } from '../core/util.js';
import { stdMat } from '../world/textures.js';

export const FLY_SPEEDS = [10, 30, 90, 300, 1200, 5000];
const ACROS = [['backflip', 0.9], ['slash', 1.1], ['frontflip', 0.9], ['spin', 0.8], ['iai', 0.9], ['cartwheel', 1.0], ['tornado', 1.4], ['kata', 1.6]];
export const ACRO_NAMES = { backflip: 'پشتک', slash: 'سه ضربه شمشیر', frontflip: 'وارو جلو', spin: 'چرخش', iai: 'شمشیرکشی برق‌آسا', cartwheel: 'چرخ‌وفلک', tornado: 'گردباد سامورایی', kata: 'کاتای سامورایی' };

export class Player {
  constructor() {
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.scale = 1; this.targetScale = 1;
    this.body = { pos: this.pos, vel: this.vel, hw: 0.3, h: 1.8, step: 0.55, grounded: false };
    this.root = new THREE.Group(); this.state = 'ground'; this.car = null; this.acroIdx = 0; this.castT = 0; this.emote = null; this.stepT = 0; this.airT = 0;
    this.hp = 10; this.hurtT = 0; this.sitPos = null; this.danceStyle = 0;
    G.scene.add(this.root);
    const S = G.S.player; this.form = S.form || 'pot'; this.pixel = !!S.pixel; this.invisible = false; this.flying = false; this.flyIdx = 1; this.scale = this.targetScale = S.scale || 1;
    this.buildModels();
  }
  get S() { return G.S.player; }
  buildModels() {
    if (this.human) disposeTree(this.human.root); if (this.pot) disposeTree(this.pot.root); if (this.blocky) disposeTree(this.blocky.root); if (this.potPix) disposeTree(this.potPix);
    const o = this.S.outfit;
    const opts = { skin: o.skin, shirt: o.shirt, pants: o.pants, shoes: o.shoes, hair: o.hair, hairStyle: o.hairStyle, hat: o.hat, hatColor: o.hatColor, glasses: o.glasses, cape: o.cape, suit: o.style === 'suit', robe: o.style === 'robe', chain: o.chain, gloves: o.gloves };
    this.human = buildHumanoid(opts); this.anim = new Animator(this.human);
    this.blocky = buildHumanoid({ ...opts, blocky: true, hat: o.hat === 'pot' ? 'pot' : o.hat }); this.animB = new Animator(this.blocky);
    this.pot = buildPot({ color: o.potColor ?? 0xc7ccd4, hat: o.potHat, enamel: !!o.potEnamel, dots: !!o.potDots });
    this.potPix = new THREE.Group(); { const m = stdMat(o.potColor ?? 0xc7ccd4, { m: 0.8, r: 0.3, flat: true }); const b = new THREE.Mesh(new THREE.BoxGeometry(1, 0.8, 1), m); b.position.y = 0.55; this.potPix.add(b); const l = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.12, 1.15), m); l.position.y = 1.0; this.potPix.add(l); for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.05), stdMat(0xffffff)); e.position.set(s * 0.2, 0.7, 0.51); this.potPix.add(e); const pu = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.06), stdMat(0x111111)); pu.position.set(s * 0.2, 0.68, 0.52); this.potPix.add(pu); const h = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.1, 0.3), stdMat(0x111111)); h.position.set(s * 0.6, 0.8, 0); this.potPix.add(h); } this.potPix.traverse(c => c.isMesh && (c.castShadow = true)); }
    for (const m of [this.human.root, this.blocky.root, this.pot.root, this.potPix]) this.root.add(m);
    this.updateVisibility(); this.applyInvisible();
  }
  updateVisibility() {
    const fp = G.cam?.mode === 'first' && !this.car;
    this.human.root.visible = this.form === 'human' && !this.pixel && !fp; this.blocky.root.visible = this.form === 'human' && this.pixel && !fp;
    this.pot.root.visible = this.form === 'pot' && !this.pixel && !fp; this.potPix.visible = this.form === 'pot' && this.pixel && !fp;
  }
  applyInvisible() {
    const gm = this.ghostMat ||= new THREE.MeshStandardMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.12, depthWrite: false, emissive: 0x3366aa, emissiveIntensity: 0.4 });
    this.root.traverse(o => { if (!o.isMesh) return; if (this.invisible) { if (!o.userData.om) o.userData.om = o.material; o.material = gm; o.castShadow = false; } else if (o.userData.om) { o.material = o.userData.om; o.userData.om = null; o.castShadow = true; } });
  }
  forward(v = new THREE.Vector3()) { return v.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  get height() { return (this.form === 'pot' ? 1.3 : 1.8) * this.scale; }
  get eye() { return this.pos.clone().setY(this.pos.y + this.height * (this.form === 'pot' ? 0.75 : 0.92)); }
  teleport(p, yaw) { if (this.car) this.exitCarInstant(); this.pos.copy(p); this.vel.set(0, 0, 0); if (yaw !== undefined) this.yaw = yaw; this.state = 'ground'; this.sitPos = null; G.cam?.snap(); }
  setForm(f, silent) {
    if (this.form === f) return; this.form = f; this.S.form = f; this.updateVisibility();
    if (!silent) { G.magic.fx(this.pos.clone().setY(this.pos.y + 1 * this.scale), 0xffe066, 1.4); Audio.sfx('transform'); G.ui.toast(f === 'pot' ? 'قابلمه به حالت قابلمه برگشت! 🍲' : 'قابلمه به انسان تبدیل شد! 🧍'); }
    Events.emit('form', f); this.body.h = this.height;
  }
  setPixel(on) { this.pixel = on; this.S.pixel = on; this.updateVisibility(); G.particles.cubesBurst(this.pos.clone().setY(this.pos.y + 1), 30, { colors: [0x4caf50, 0x2196f3, 0xffeb3b, 0xe91e63], scale: this.scale, size: [0.2, 0.2, 0.2] }); Audio.sfx('pop'); Events.emit('form', on ? 'pixel' : this.form); G.ui.toast(on ? 'قابلمه پیکسلی شد! ⬛' : 'برگشت به حالت معمولی'); }
  setScale(s, silent) { s = clamp(s, 0.02, 30000); this.targetScale = s; this.S.scale = s; if (!silent) { Audio.sfx(s > this.scale ? 'grow' : 'shrink'); G.magic.fx(this.pos.clone().setY(this.pos.y + this.height / 2), 0x8cff66, Math.max(1, Math.sqrt(s))); } Events.emit('scale', s); }
  setInvisible(on) { this.invisible = on; this.applyInvisible(); G.ui.toast(on ? 'نامرئی شدی 👻 (مردم تو رو نمی‌بینن)' : 'دوباره دیده می‌شی!'); Audio.sfx(on ? 'whoosh' : 'pop'); Events.emit('invisible', on); }
  toggleFly() { if (this.car) return; this.flying = !this.flying; if (this.flying) { this.vel.y = 6 * Math.sqrt(this.scale); Audio.sfx('whoosh'); } G.ui.toast(this.flying ? `پرواز فعال ✈️ (سرعت ${fa(FLY_SPEEDS[this.flyIdx])} متر/ثانیه)` : 'پرواز غیرفعال'); G.ui.setFlyUI(this.flying); Events.emit('fly', this.flying); }
  cycleFly() { this.flyIdx = (this.flyIdx + 1) % FLY_SPEEDS.length; G.ui.toast('سرعت پرواز: ' + fa(FLY_SPEEDS[this.flyIdx]) + ' متر بر ثانیه' + (this.flyIdx === FLY_SPEEDS.length - 1 ? ' (سرعت جادویی!)' : '')); }
  sit(p, yaw) { if (this.car) return; this.sitPos = p.clone(); this.pos.copy(p); this.yaw = yaw ?? this.yaw; this.vel.set(0, 0, 0); this.state = 'sit'; this.flying = false; G.ui.setFlyUI(false); }
  acro() {
    if (this.car || this.state === 'swim') return;
    if (this.form === 'pot') { this.vel.y = 9 * Math.sqrt(this.scale); this.potSpin = 1; Audio.sfx('jump'); return; }
    const [name, dur] = ACROS[this.acroIdx++ % ACROS.length]; const a = this.pixel ? this.animB : this.anim; a.play(name, dur);
    const kat = (this.pixel ? this.blocky : this.human).props.katana; kat.visible = ['slash', 'iai', 'tornado', 'kata'].includes(name); this.katT = dur;
    if (['backflip', 'frontflip', 'tornado'].includes(name) && this.body.grounded) this.vel.y = 9 * Math.sqrt(this.scale);
    if (name === 'iai') { const f = this.forward(); this.vel.x += f.x * 18 * this.scale; this.vel.z += f.z * 18 * this.scale; }
    Audio.sfx(kat.visible ? 'slash' : 'whoosh'); if (kat.visible) setTimeout(() => Audio.sfx('slash'), 300);
    G.ui.toast('🥷 ' + ACRO_NAMES[name]); Events.emit('acro', name);
  }
  castAnim(t = 0.9) { this.castT = t; }
  emoteDance() { this.emote = 'dance'; this.danceStyle++; this.anim.danceStyle = this.animB.danceStyle = this.danceStyle; Events.emit('dance'); }
  // ---------------- car
  tryCar() {
    if (this.car) { this.beginExit(); return; }
    if (this.scale > 3 || this.scale < 0.3) { G.ui.toast(this.scale > 3 ? 'برای ماشین خیلی بزرگی! 😅' : 'برای رانندگی خیلی کوچیکی!'); return; }
    const c = G.vehicles.nearest(this.pos, 9); if (!c) { G.ui.toast('ماشینی نزدیک نیست. با جادو یکی ظاهر کن! 🚗'); return; }
    if (this.form === 'pot') this.setForm('human', true);
    this.enterT = 0; this.state = 'enter'; this.targetCar = c; this.flying = false; G.ui.setFlyUI(false); this.startPos = this.pos.clone();
  }
  doorPoint(c) { const f = c.forward(new THREE.Vector3()), left = new THREE.Vector3(f.z, 0, -f.x); return c.pos.clone().addScaledVector(left, (c.m.W / 2 + 0.7) * c.sc).addScaledVector(f, (c.seat.x + 0.1) * c.sc); }
  updateEnter(dt) {
    const c = this.targetCar; this.enterT += dt; const t = this.enterT, dp = this.doorPoint(c);
    if (t < 0.45) { this.pos.lerpVectors(this.startPos, dp, t / 0.45); this.yaw = Math.atan2(dp.x - this.startPos.x, dp.z - this.startPos.z); this.animState = 'walk'; }
    else if (t < 0.85) { c.doorOpen = (t - 0.45) / 0.4; this.yaw = damp(this.yaw, c.yaw - Math.PI / 2, 10, dt); this.animState = 'idle'; if (t - dt < 0.45) Audio.sfx('door'); }
    else if (t < 1.25) { const seat = c.inner.localToWorld(c.seat.clone()); this.pos.lerpVectors(dp, seat.setY(seat.y - 0.5), (t - 0.85) / 0.4); this.animState = 'sit'; }
    else if (t < 1.6) { c.doorOpen = Math.max(0, 1 - (t - 1.25) / 0.3); if (!this.car) this.attachCar(c); }
    else { c.doorOpen = 0; this.state = 'car'; Audio.sfx('door'); }
    c.update(0, null);
  }
  attachCar(c) {
    this.car = c; c.inner.add(this.root); this.root.position.copy(c.seat).setY(c.seat.y - 0.55); this.root.rotation.set(0, Math.PI / 2, 0); this.root.scale.setScalar(1 / c.sc);
    Audio.engineStart(c.m.eng); Events.emit('enterCar', c); G.ui.setCarUI(true); this.driveDist = 0;
  }
  beginExit() { if (this.state !== 'car') return; this.state = 'exit'; this.enterT = 0; this.car.speed *= 0.3; }
  updateExit(dt) {
    const c = this.car || this.targetCar; this.enterT += dt; const t = this.enterT;
    if (t < 0.35) { c.doorOpen = t / 0.35; if (t - dt <= 0) Audio.sfx('door'); }
    else if (this.car) { this.detachCar(); }
    if (t > 0.35 && t < 0.8) { const dp = this.doorPoint(c); const seat = c.inner.localToWorld(c.seat.clone()); this.pos.lerpVectors(seat.setY(seat.y - 0.5), dp, (t - 0.35) / 0.45); this.animState = 'walk'; }
    if (t >= 0.8) { c.doorOpen = Math.max(0, 1 - (t - 0.8) / 0.3); if (t > 1.1) { c.doorOpen = 0; this.state = 'ground'; this.pos.y = Math.max(this.pos.y, G.dim.heightAt(this.pos.x, this.pos.z)); Audio.sfx('door'); } }
    c.update(dt, null);
  }
  detachCar() { const c = this.car; G.scene.add(this.root); this.root.rotation.set(0, 0, 0); this.root.scale.setScalar(this.scale); this.yaw = c.yaw + Math.PI / 2; this.targetCar = c; this.car = null; Audio.engineStop(); G.ui.setCarUI(false); Events.emit('exitCar', c); }
  exitCarInstant() { if (!this.car) return; const c = this.car; this.detachCar(); c.doorOpen = 0; this.state = 'ground'; }
  // ---------------- main update
  update(dt) {
    // scale smoothing (log space)
    if (Math.abs(this.scale - this.targetScale) > 1e-4) { const ls = Math.log(this.scale), lt = Math.log(this.targetScale); this.scale = Math.exp(damp(ls, lt, 3, dt)); if (Math.abs(ls - lt) < 0.002) this.scale = this.targetScale; }
    const sc = this.scale, b = this.body; b.hw = (this.form === 'pot' ? 0.5 : 0.3) * sc; b.h = this.height; b.step = 0.55 * sc; b.noClip = sc > 40;
    if (!this.car) this.root.scale.setScalar(sc);
    this.potSpin = Math.max(0, (this.potSpin || 0) - dt);
    if (this.state === 'enter') { this.updateEnter(dt); this.finishVisual(dt); return; }
    if (this.state === 'exit') { this.updateExit(dt); this.finishVisual(dt); return; }
    if (this.state === 'car') { this.updateCar(dt); this.finishVisual(dt); return; }
    // input relative to camera
    const ax = Input.axis, cy = G.cam.yaw; const f = new THREE.Vector3(Math.sin(cy), 0, Math.cos(cy)), r = new THREE.Vector3(-Math.cos(cy), 0, Math.sin(cy));
    const wish = new THREE.Vector3().addScaledVector(f, ax.y).addScaledVector(r, ax.x); const mag = Math.min(1, wish.length());
    if (mag > 0.05) { this.emote = null; if (this.state === 'sit') { this.state = 'ground'; this.sitPos = null; } }
    if (Input.pressed('car')) { this.tryCar(); if (this.state === 'enter') { this.finishVisual(dt); return; } }
    if (this.state === 'sit') { this.vel.set(0, 0, 0); this.animState = 'sit'; if (Input.pressed('jump')) this.state = 'ground'; this.finishVisual(dt); return; }
    if (Input.pressed('fly')) this.toggleFly(); if (Input.pressed('flySpeed')) this.cycleFly();
    if (Input.pressed('acro')) this.acro();
    if (Input.pressed('transform')) this.setForm(this.form === 'pot' ? 'human' : 'pot');
    if (Input.pressed('pixel')) this.setPixel(!this.pixel);
    if (Input.pressed('invisible')) this.setInvisible(!this.invisible);
    const sim = G.S.sim, grav = G.dim.gravity * (sim.gravity ?? 1) * (G.S.world.gravityMul ?? 1) * sc;
    const zone = G.dim.zoneAt ? G.dim.zoneAt(this.pos) : null; const wl = zone?.water ?? G.dim.waterLevel;
    const swim = !this.flying && wl > -1e8 && this.pos.y < wl - 0.9 * sc && this.pos.y > wl - 60 * sc;
    if (this.flying) {
      const sp = FLY_SPEEDS[this.flyIdx] * Math.pow(sc, 0.75) * (Input.held('run') ? 2.5 : 1) * (G.S.world.speedBoost || 1);
      const pitch = G.cam.mode === 'first' || mag > 0.1 ? G.cam.pitch : 0;
      const target = wish.clone().multiplyScalar(sp * Math.cos(pitch * 0.8)); target.y = (-Math.sin(pitch) * ax.y * 0.8) * sp + ((Input.held('jump') ? 1 : 0) - (Input.held('down') ? 1 : 0)) * sp * 0.7;
      this.vel.x = damp(this.vel.x, target.x, 4, dt); this.vel.y = damp(this.vel.y, target.y, 4, dt); this.vel.z = damp(this.vel.z, target.z, 4, dt);
      this.state = 'fly'; this.animState = mag > 0.1 || Math.abs(this.vel.y) > 2 ? 'fly' : 'hover';
      if (this.pos.y > 2000 * Math.max(1, sc / 10) && G.dim.id === 'earth') { G.world.enterSky(); }
    } else if (swim) {
      const sp = 4 * sc; this.vel.x = damp(this.vel.x, wish.x * sp, 3, dt); this.vel.z = damp(this.vel.z, wish.z * sp, 3, dt);
      this.vel.y = damp(this.vel.y, ((wl - 1.1 * sc) - this.pos.y) * 3 + (Input.held('jump') ? 4 * sc : 0), 3, dt);
      this.state = 'swim'; this.animState = 'swim'; if (Math.random() < dt * 4) G.particles.emit(this.pos.clone().setY(wl), 2, { color: 0xffffff, speed: 1.5, life: 0.8, size: 0.4 * sc });
      if (!this._swam) { this._swam = 1; Events.emit('swim'); }
    } else {
      this._swam = 0;
      const run = Input.held('run'); const base = this.form === 'pot' ? 6.5 : run ? 9.5 : 4.2;
      const sp = base * Math.pow(sc, 0.85) * (sim.playerSpeed || 1) * (G.S.world.speedBoost || 1);
      const accel = b.grounded ? 12 : 3;
      this.vel.x = damp(this.vel.x, wish.x * sp, accel, dt); this.vel.z = damp(this.vel.z, wish.z * sp, accel, dt);
      this.vel.y -= grav * dt; if (this.vel.y < -60 * sc) this.vel.y = -60 * sc;
      if (Input.pressed('jump') && (b.grounded || this.airT < 0.12)) { this.vel.y = Math.sqrt(2 * grav * 1.3 * sc * (G.S.world.jumpMul || 1)); this.airT = 1; Audio.sfx('jump'); Events.emit('jump'); }
      this.state = b.grounded ? 'ground' : 'air';
      const hs = Math.hypot(this.vel.x, this.vel.z) / sc;
      this.animState = !b.grounded && this.airT > 0.15 ? (this.vel.y > 0 ? 'jump' : 'fall') : hs > 6 ? 'run' : hs > 0.5 ? 'walk' : 'idle';
      if (b.grounded && hs > 0.5) { this.stepT += dt * hs * 0.45; if (this.stepT > 1) { this.stepT = 0; Audio.sfx('step', Math.min(1, sc)); } }
    }
    if (G.dim.forceFly && !this.flying) { this.flying = true; G.ui.setFlyUI(true); }
    const wasGround = b.grounded, vy = this.vel.y;
    moveBody(b, dt);
    if (b.grounded) { if (!wasGround && vy < -6.5 * sc && !this.flying) { G.cam.dip?.(Math.min(0.35, -vy * 0.018) * sc, 0.32); if (sc <= 20) G.particles.emit(this.pos.clone().setY(this.pos.y + 0.05), 8 + Math.min(20, -vy | 0), { colors: [0xb9ab8f, 0xa89b80], speed: 1.6 * sc, life: 0.7, size: 0.45 * sc, gravity: 2 }); }
      if (!wasGround && vy < -12 * sc) { Audio.sfx('land', Math.min(2, -vy / 20 / sc)); if (sc > 20) { G.cam.shake(Math.min(2, sc / 400)); G.particles.emit(this.pos, 30, { color: 0xc8b88a, speed: 8 * sc, life: 1.5, size: 2 * sc }); } } this.airT = 0; if (this.flying && this.vel.y < 0 && Input.held('down')) { } }
    else this.airT += dt;
    if (this.flying && b.grounded && Input.held('down')) { this.flying = false; G.ui.setFlyUI(false); }
    if (G.dim.kill !== undefined && this.pos.y < G.dim.kill) this.respawn();
    if (this.pos.y < -500 && G.dim.heightAt(this.pos.x, this.pos.z) > -400) this.respawn();
    const hsp = Math.hypot(this.vel.x, this.vel.z); if (hsp > 0.3 * sc && mag > 0.05) this.yaw = this.yaw + angDiff(this.yaw, Math.atan2(this.vel.x, this.vel.z)) * Math.min(1, dt * 12);
    if (this.emote) this.animState = this.emote;
    this.finishVisual(dt);
  }
  respawn() { const s = G.dim.spawn; this.teleport(new THREE.Vector3(s.x, s.y + 1, s.z)); G.particles.emit(this.pos, 40, { colors: [0xff77ff, 0x77ffff], speed: 5 }); G.ui.toast('برگشتی به نقطه شروع! ✨'); this.hp = 10; }
  updateCar(dt) {
    const c = this.car, ax = Input.axis;
    if (Input.pressed('car') || Input.pressed('interact') && false) { this.beginExit(); }
    if (Input.pressed('horn')) Audio.sfx('horn');
    if (Input.pressed('lights')) { c.lightsOn = !c.lightsOn; G.ui.toast(c.lightsOn ? 'چراغ‌ها روشن 💡' : 'چراغ‌ها خاموش'); }
    if (Input.pressed('fly')) G.ui.toast('اول از ماشین پیاده شو تا پرواز کنی!');
    const p0 = c.pos.clone();
    c.update(dt, { throttle: ax.y, steer: -ax.x, handbrake: Input.held('jump') });
    const d = p0.distanceTo(c.pos); this.driveDist += d; G.S.stats.driven = (G.S.stats.driven || 0) + d; if (d > 0) Events.emit('drive', d);
    this.pos.copy(c.pos); this.yaw = c.yaw; this.animState = 'drive';
    // headlights for driven car
    const night = G.sky.night > 0.4 || G.dim.id === 'horror'; const want = c.lightsOn || night;
    if (want && !this.spot) { this.spot = new THREE.SpotLight(0xfff2d0, 600, 80, 0.5, 0.5, 1.5); this.spot.position.set(c.m.L / 2, c.m.clear + c.m.belt * 0.6, 0); this.spot.target.position.set(c.m.L / 2 + 10, 0, 0); }
    if (this.spot) { if (this.spot.parent !== c.inner) { c.inner.add(this.spot); c.inner.add(this.spot.target); } this.spot.visible = want; }
  }
  finishVisual(dt) {
    if (!this.car) { this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; }
    if (this.castT > 0) { this.castT -= dt; }
    const st = this.castT > 0 ? 'cast' : this.animState || 'idle';
    if (this.form === 'human') {
      const a = this.pixel ? this.animB : this.anim; a.update(dt, st, Math.hypot(this.vel.x, this.vel.z) / this.scale / 4);
      const J = this.pixel ? this.blocky : this.human; J.props.phone.visible = st === 'film';
      if (this.katT > 0) { this.katT -= dt; if (this.katT <= 0) J.props.katana.visible = false; else if (Math.random() < 0.6) { const tip = new THREE.Vector3(0, 0.95, 0); J.props.katana.localToWorld(tip); G.particles.emit(tip, 1, { color: 0x9fe6ff, speed: 0.2, life: 0.35, size: 0.35 * this.scale }); } }
    } else {
      const P = this.pixel ? null : this.pot; const moving = this.animState === 'walk' || this.animState === 'run';
      if (P) { animatePot(P, dt, G.time, moving, this.animState === 'run' ? 1.4 : 1, st === 'cast' ? 'cast' : this.emote === 'dance' ? 'dance' : st === 'fly' ? 'cheer' : 'idle'); P.body.rotation.y = this.potSpin > 0 ? (1 - this.potSpin) * Math.PI * 4 : P.body.rotation.y; if (st === 'fly') P.body.rotation.x = 0.5; else P.body.rotation.x = 0; }
      else { this.potPix.position.y = moving ? Math.abs(Math.sin(G.time * 9)) * 0.25 : 0; this.potPix.rotation.y = this.potSpin > 0 ? (1 - this.potSpin) * Math.PI * 4 : 0; }
    }
    if (this.invisible && this.ghostMat) this.ghostMat.opacity = 0.1 + Math.sin(G.time * 6) * 0.05;
  }
}
