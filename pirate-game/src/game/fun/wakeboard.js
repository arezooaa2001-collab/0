// «اسکی روی آب» — while the ship is under way (🏄 on deck) the hero jumps off the stern onto a wakeboard towed on
// a long rope. The crew holds the course (with a lazy weave); swing left and right across the ship's wake, hit
// the wake to launch into the air, hold the stick to spin, land straight for points, and fly through golden rings.
import * as THREE from 'three';
import { clamp, damp, wrapAngle } from '../../core/util.js';
import { colorGeo, mtx, fa, puff } from './util.js';
import { moreOf } from './more-data.js';

const ROPE = 17, LAT = 12, GRAV = 15, RINGS = 6;
const SPRAY = { tile: 6, color: 0xffffff, size: 0.45, life: 0.6, gravity: 10, alpha: 0.9 };
const FOAM = { tile: 12, color: 0xffffff, size: 0.9, life: 0.9, grow: 2.2, alpha: 0.5 };
const SHINE = { additive: true, tile: 11, color: 0xfff3a0, size: 0.8, life: 0.6, alpha: 1 };
const _v = new THREE.Vector3(), _a = new THREE.Vector3();

export class Wakeboard {
  constructor(fun) {
    this.fun = fun; this.g = fun.game; this.key = 'wakeboard'; this.mode = 'board'; this.btns = ['wakeboard'];
    this.on = false; this.pos = new THREE.Vector3(); this.rings = []; this.pillKey = null; this.hinted = false; this.slowT = 0;
  }
  get D() { return moreOf(this.fun).wake; }
  build() {
    if (this.board) return; const g = this.g; const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 });
    this.board = new THREE.Mesh(colorGeo([
      { geo: new THREE.CapsuleGeometry(0.32, 1.1, 4, 10), color: 0x2f8fd8, m: mtx(0, 0.06, 0, Math.PI / 2, 0, 0, 1, 1, 0.16) },
      { geo: new THREE.BoxGeometry(0.2, 0.03, 1.5), color: 0xffc93c, m: mtx(0, 0.12, 0) },
      { geo: new THREE.BoxGeometry(0.34, 0.1, 0.2), color: 0x2a2a2e, m: mtx(0, 0.16, 0.3) }, { geo: new THREE.BoxGeometry(0.34, 0.1, 0.2), color: 0x2a2a2e, m: mtx(0, 0.16, -0.3) },
    ]), mat); this.board.castShadow = true; this.board.visible = false; g.scene.add(this.board);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    this.rope = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xf3e6c8 })); this.rope.frustumCulled = false; this.rope.visible = false; g.scene.add(this.rope);
    const rg = new THREE.TorusGeometry(1.6, 0.16, 8, 24); const rm = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffa000, emissiveIntensity: 0.7, roughness: 0.3, metalness: 0.4 });
    for (let i = 0; i < RINGS; i++) { const m = new THREE.Mesh(rg, rm); m.visible = false; g.scene.add(m); this.rings.push({ m, on: false, x: 0, y: 0, z: 0, hy: 0 }); }
  }
  // sailing fast enough in open water (shares its spot with "jump from the mast", which needs a stopped ship)
  can() {
    const g = this.g; const s = g.ship; if (g.mode !== 'ship' || this.on || g.locks || s.anchored || Math.abs(s.speed) < 4.5) return false;
    if (g.sys.combat?.inBattle?.() || g.sys.fishing?.active || g.sys.fun.shanty?.active) return false; return this.clear(110);
  }
  clear(ahead) { const g = this.g; const s = g.ship; const fx = Math.sin(s.heading), fz = Math.cos(s.heading); for (const d of [0, ahead * 0.5, ahead]) { const x = s.pos.x + fx * d, z = s.pos.z + fz * d; if (g.terrain.heightAt(x, z) > -3.5) return false; } return true; }
  wants(mode, id) { return id === 'wakeboard' && mode === 'ship' && this.can(); }
  reset() { this.end(true); }
  load() { this.end(true); }
  abort(force) { this.end(true, !force); }
  onBack() { if (this.on && this.g.mode === this.mode) { this.end(false); return true; } return false; }
  markers() { return []; }

  start() {
    const g = this.g; if (!this.can()) { if (g.mode === 'ship') { g.toast(Math.abs(g.ship.speed) < 4.5 ? '🏄 اول بادبان‌ها رو باز کن و تند برو!' : '🏄 اینجا جای اسکی نیست؛ برو دریای باز!', 'info'); g.audio.play('error'); } return; }
    this.build(); const s = g.ship; const p = g.player;
    this.on = true; this.t = 0; this.lat = 0; this.latV = 0; this.y = 0; this.vy = 0; this.air = false; this.spin = 0; this.airT = 0; this.score = 0; this.combo = 1; this.wipeT = 0; this.side = 0; this.ringT = 1; this.slowT = 0; this.lean = 0; this.sprayT = 0;
    g.detachPlayer(); this.fun.enterMode(this, 'board'); p.vel.set(0, 0); p.action = null; p.seq = null; p.char.setTool?.(null); p.state = 'ground'; p.onGround = true;
    for (const r of this.rings) { r.on = false; r.m.visible = false; }
    this.board.visible = true; this.rope.visible = true; this.place(0);
    if (!this.zoomed) { g.cameraCtl.zoom *= 1.25; this.zoomed = true; } g.cameraCtl.snapBehind(s.heading, 0.2);
    g.audio.play('jump'); g.audio.play('splash'); g.particles.splash(_v.copy(this.pos), 1); g.vibrate(25);
    const D = this.D; D.rides++; this.fun.ach('wake1');
    const tt = this.fun.touchy() ? 'یوهوو! 🏄 با جوی‌استیک چپ و راست برو؛ از روی موج پشت کشتی که رد بشی می‌پری! وسط هوا جوی‌استیک رو نگه دار تا بچرخی. از حلقه‌های طلایی رد شو!' : 'یوهوو! 🏄 با A و D چپ و راست برو؛ از روی موج پشت کشتی بپر (یا Space). وسط هوا A یا D رو نگه دار تا بچرخی. E برمی‌گردی روی عرشه.';
    this.fun.tip('wakeboard', tt, 8);
  }
  // back on deck (or just clean up after a load / new game / another mode taking over)
  end(force, keepPlayer = false) {
    const g = this.g; if (!this.on) return; this.on = false;
    if (this.zoomed) { g.cameraCtl.zoom /= 1.25; this.zoomed = false; }
    if (this.board) { this.board.visible = false; this.rope.visible = false; for (const r of this.rings) { r.on = false; r.m.visible = false; } }
    this.fun.setPill('wake', null); this.pillKey = null; g.player.group.rotation.set(0, g.player.heading, 0);
    if (force || keepPlayer) return;
    // the crew hauls the hero back aboard
    this.fun.exitMode('ship'); g.attachPlayerToHelm(); g.cameraCtl.snapBehind(g.ship.heading, 0.3); g.audio.play('ladder');
    const D = this.D; const gold = Math.floor(this.score / 8); const best = this.score > D.best; if (best) D.best = this.score;
    if (gold > 0) g.addGold(gold); if (this.score >= 600) this.fun.ach('wakePro');
    if (this.score > 0) g.ui.hud?.banner?.(`🏄 امتیاز: ${fa(this.score)}`, best ? `🏆 رکورد تازه! (+${fa(gold)} سکه)` : `بهترین رکورد: ${fa(D.best)} — +${fa(gold)} سکه`);
  }

  update(dt, blocked) {
    const g = this.g; const I = g.input;
    if (g.mode === 'ship' && !blocked && (I.pressed.has('wakeboard'))) this.start();
    // first fast sail in open water: point the board out (once)
    if (!this.hinted && g.mode === 'ship' && !this.fun.S.tips.wakeHint && this.can() && Math.abs(g.ship.speed) > 6) { this.hinted = true; this.fun.tip('wakeHint', this.fun.touchy() ? 'چه سرعتی! 🏄 دکمه‌ی «اسکی روی آب» رو بزن تا پشت کشتی موج‌سواری کنی!' : 'چه سرعتی! 🏄 کلید ۸ رو بزن تا پشت کشتی اسکی روی آب کنی!', 6); }
    if (!this.on || g.mode !== this.mode) return;
    const s = g.ship; const p = g.player; this.t += dt;
    // the ride ends when the ship stops, land is ahead, or enemies show up
    if (Math.abs(s.speed) < 2.5) this.slowT += dt; else this.slowT = 0;
    if (this.slowT > 1.5) { g.toast('🏄 کشتی ایستاد؛ برگشتی روی عرشه.', 'info'); this.end(false); return; }
    if (!this.clear(80)) { g.toast('🏄 خشکی جلوی کشتیه! خدمه تو رو کشیدن بالا.', 'info'); this.end(false); return; }
    if (g.sys.combat?.inBattle?.()) { g.toast('💣 دشمن! همه روی عرشه!', 'red'); this.end(false); return; }
    // the crew keeps a lazy weave so the wake curves
    s.anchored = false; s.heading = wrapAngle(s.heading + Math.sin(this.t * 0.23) * 0.035 * dt);
    let sx = 0; if (!blocked) sx = I.move().x;
    if (this.wipeT > 0) { this.wipeT -= dt; sx = 0; }
    // swing across the wake (screen right = stick right)
    this.latV = damp(this.latV, sx * 10.5, this.air ? 0.6 : 3.2, dt); this.lat += this.latV * dt;
    if (Math.abs(this.lat) > LAT) { this.lat = Math.sign(this.lat) * LAT; this.latV *= -0.3; }
    const side = Math.sign(this.lat);
    if (!this.air && side && this.side && side !== this.side && Math.abs(this.latV) > 4 && this.wipeT <= 0) this.launch(3.4 + Math.abs(this.latV) * 0.42, true);
    if (side) this.side = side;
    if (!blocked && !this.air && this.wipeT <= 0 && (I.pressed.has('bJump') || I.pressed.has('jump') || I.pressed.has('space'))) this.launch(5.6, false);
    if (this.air) {
      this.airT += dt; this.vy -= GRAV * dt; this.y += this.vy * dt;
      if (Math.abs(sx) > 0.3) this.spin += Math.sign(sx) * 8.5 * dt;
      else if (this.spin) { // let go: the rider finishes the turn already started (or settles back if it has barely begun)
        const T = Math.PI * 2, turns = Math.abs(this.spin) / T, frac = turns - Math.floor(turns);
        const target = Math.sign(this.spin) * (frac < 0.12 ? Math.floor(turns) : Math.ceil(turns)) * T; const d = target - this.spin, st = 8.5 * dt;
        this.spin = Math.abs(d) <= st ? target : this.spin + Math.sign(d) * st;
      }
      if (this.y <= 0 && this.vy < 0) this.land();
    } else this.y = 0;
    this.lean = damp(this.lean, -this.latV * 0.05, 5, dt);
    this.place(dt);
    // spray from the board's tail, rings
    this.sprayT -= dt; if (!this.air && this.sprayT <= 0) { this.sprayT = 0.06 / Math.max(0.35, g.particles.scale); const fx = Math.sin(s.heading), fz = Math.cos(s.heading); const w = this.pos.y; puff(g.particles, SPRAY, this.pos.x - fx * 0.6, w + 0.1, this.pos.z - fz * 0.6, (Math.random() - 0.5) * 2 + this.latV * 0.2, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 2); if (Math.random() < 0.4) puff(g.particles, FOAM, this.pos.x - fx * 1.2, w + 0.05, this.pos.z - fz * 1.2, 0, 0.1, 0); }
    this.updateRings(dt);
    // status
    const key = this.score * 10 + Math.min(9, this.combo);
    if (key !== this.pillKey) { this.pillKey = key; this.fun.setPill('wake', `🏄 امتیاز ${fa(this.score)}${this.combo > 1 ? ` · زنجیره ×${fa(this.combo)}` : ''}`); }
    if (!blocked && (I.pressed.has('boardOff') || I.pressed.has('interact') || I.pressed.has('disembark'))) this.end(false);
  }
  launch(vy, wake) { const g = this.g; this.air = true; this.vy = vy; this.airT = 0; this.spin = 0; g.audio.play('jump'); g.vibrate(15); if (wake) g.particles.splash(_v.copy(this.pos), 0.8); }
  land() {
    const g = this.g; this.air = false; this.y = 0; this.vy = 0; const turns = Math.round(Math.abs(this.spin) / (Math.PI * 2));
    const straight = Math.abs(wrapAngle(this.spin)) < 0.95;
    g.particles.splash(_v.copy(this.pos), straight ? 0.9 : 1.4); g.audio.play(straight ? 'splash' : 'bigSplash', { vol: 0.8 });
    if (!straight) { this.combo = 1; this.wipeT = 1.1; this.latV *= 0.3; g.cameraCtl.shake(0.2); g.toast('🏄 شالاپ! تعادلت رو از دست دادی.', 'red'); this.spin = 0; return; }
    const pts = Math.round((20 + turns * 100 + this.airT * 30) * this.combo); this.score += pts; this.combo = Math.min(5, this.combo + (turns ? 1 : 0));
    this.fun.targets?.floatText?.(`+${fa(pts)}${turns ? ' 🌀'.repeat(Math.min(3, turns)) : ''}`, this.pos.x, this.pos.y + 2.5, this.pos.z);
    if (turns) { g.audio.play('cheer', { vol: 0.6 }); g.sys.crew?.cheer?.(2); }
    this.spin = 0;
  }
  // board / hero / rope from the ship's stern
  place(dt) {
    const g = this.g; const s = g.ship; const p = g.player; const fx = Math.sin(s.heading), fz = Math.cos(s.heading); const rx = -Math.cos(s.heading), rz = Math.sin(s.heading);
    const along = Math.sqrt(Math.max(1, ROPE * ROPE - this.lat * this.lat)); const ax = s.pos.x - fx * s.halfLen * 0.95, az = s.pos.z - fz * s.halfLen * 0.95;
    const x = ax - fx * along + rx * this.lat, z = az - fz * along + rz * this.lat; const w = g.ocean.heightAt(x, z);
    this.pos.set(x, w + this.y, z);
    const stance = s.heading + 0.9 + this.spin; const tilt = this.air ? 0 : this.lean;
    this.board.position.set(x, w + this.y + 0.02, z); this.board.rotation.set(0, s.heading + 1.25 + this.spin, tilt, 'YXZ'); // across the wake, like a real wakeboard
    // the hero: sideways stance, knees bent, both hands on the handle toward the ship
    p.pos.set(x, w + this.y + 0.2, z); p.heading = s.heading; p.speed = Math.abs(s.speed); p.state = 'ground'; p.onGround = true; p.vy = 0;
    p.char.play(this.wipeT > 0 ? 'hit' : 'idle'); p.char.update(dt, 0); const ch = p.char;
    if (this.wipeT <= 0) { ch.hipL.rotation.z = 0.32; ch.hipR.rotation.z = -0.32; ch.hipL.rotation.x = -0.45; ch.hipR.rotation.x = -0.45; ch.kneeL.rotation.x = 0.8; ch.kneeR.rotation.x = 0.8; ch.spine.rotation.x = -0.12; ch.shL.rotation.x = -1.35; ch.shR.rotation.x = -1.35; ch.shL.rotation.z = -0.35; ch.shR.rotation.z = 0.35; ch.elL.rotation.x = -0.15; ch.elR.rotation.x = -0.15; }
    p.group.position.copy(p.pos); p.group.rotation.set(0, stance - 0.45, tilt * 0.8, 'YXZ');
    // rope from the stern rail to the hero's hands
    const a = this.rope.geometry.attributes.position.array; s.deckWorld(_a.set(0, s.model.dm?.deck ?? 1.5, -s.model.length * 0.47), _a);
    a[0] = _a.x; a[1] = _a.y + 0.6; a[2] = _a.z; a[3] = x + fx * 0.45; a[4] = w + this.y + 1.15; a[5] = z + fz * 0.45; this.rope.geometry.attributes.position.needsUpdate = true;
  }
  updateRings(dt) {
    const g = this.g; const s = g.ship; const fx = Math.sin(s.heading), fz = Math.cos(s.heading); const rx = -Math.cos(s.heading), rz = Math.sin(s.heading);
    this.ringT -= dt;
    if (this.ringT <= 0) {
      this.ringT = 2.2 + Math.random() * 1.6; const r = this.rings.find((q) => !q.on);
      if (r) { let lat = (Math.random() * 2 - 1) * (LAT - 1); if (Math.abs(lat) < 3.5) lat = Math.sign(lat || 1) * 3.5; const d = 42 + Math.random() * 12; r.x = this.pos.x + fx * d + rx * (lat - this.lat); r.z = this.pos.z + fz * d + rz * (lat - this.lat); r.hy = Math.random() < 0.35 ? 3.2 : 1.1; r.on = true; r.m.visible = true; r.m.rotation.set(0, s.heading, 0); r.t = 0; }
    }
    for (const r of this.rings) {
      if (!r.on) continue; r.t += dt; const w = g.ocean.heightAt(r.x, r.z); r.y = w + r.hy; r.m.position.set(r.x, r.y + Math.sin(r.t * 2) * 0.1, r.z); r.m.scale.setScalar(Math.min(1, r.t * 3));
      const behind = (r.x - this.pos.x) * fx + (r.z - this.pos.z) * fz; if (behind < -8) { r.on = false; r.m.visible = false; continue; }
      if (Math.hypot(r.x - this.pos.x, r.y - (this.pos.y + 1), r.z - this.pos.z) < 2.1) {
        r.on = false; r.m.visible = false; const pts = 25 * this.combo; this.score += pts; g.audio.play('coin'); g.vibrate(12);
        for (let i = 0; i < 10; i++) puff(g.particles, SHINE, r.x + (Math.random() - 0.5) * 3, r.y + (Math.random() - 0.5) * 3, r.z + (Math.random() - 0.5) * 3, 0, 1, 0);
        this.fun.targets?.floatText?.(`+${fa(pts)} 💫`, r.x, r.y + 1.5, r.z);
      }
    }
  }
  save(S) { if (this.on && S.pos) S.pos.mode = 'ship'; }
}
